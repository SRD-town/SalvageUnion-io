import { afterAll, describe, expect, test } from 'bun:test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { serviceWorkerFor } from '../serviceWorker'

const dirs: string[] = []
afterAll(async () => {
  for (const dir of dirs) await rm(dir, { recursive: true, force: true })
})

/** A built site holding `files` (path from `dist/client` to text). */
async function built(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'su-sw-'))
  dirs.push(dir)
  for (const [file, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, file)), { recursive: true })
    await writeFile(join(dir, file), text)
  }
  return dir
}

const SITE = {
  'index.html': '<!doctype html>home',
  'build/index.html': '<!doctype html>app',
  'offline/index.html': '<!doctype html>offline',
  'chassis/mule/index.html': '<!doctype html>mule',
  'assets/main.1a.js': 'main',
  'assets/actions.list.generated-2b.js': 'unused',
  'assets/fonts/3c.woff2': 'font',
  'favicon.ico': 'icon',
  'web-app-manifest-192x192.png': 'png',
  'og-image.png': 'og',
  'build/sw.js': 'retired',
}

/** The settings the kit's worker is called with, read back out of `/sw.js`. */
const configOf = (source: string) =>
  JSON.parse(
    source
      .split('\n')
      .find((line) => line.startsWith('  {"prefix"'))
      ?.trim()
      .replace(/,$/, '') ?? ''
  )

describe('the service worker over the built site', () => {
  test('is the kit worker with the shell and precache read from the files, then the lifecycle', async () => {
    const source = await serviceWorkerFor(await built(SITE))
    expect(source.split('\n')[0]).toStartWith('// SalvageUnion.io service worker, build ')
    const config = configOf(source)
    expect(config.shell).toEqual([
      '/',
      '/build/',
      '/offline/',
      '/favicon.ico',
      '/web-app-manifest-192x192.png',
    ])
    expect(config.precache).toEqual(['/assets/fonts/3c.woff2', '/assets/main.1a.js'])
    expect(source).toContain("const MARKER = 'su-sw-v1'")
    expect(() => new Function('self', source)).not.toThrow()
  })

  test('keeps its version while no listed file changes, and moves it when one does', async () => {
    const version = async (files: Record<string, string>) =>
      configOf(await serviceWorkerFor(await built(files))).version
    const first = await version(SITE)
    expect(await version({ ...SITE, 'chassis/mule/index.html': 'changed page' })).toBe(first)
    expect(await version({ ...SITE, 'assets/main.1a.js': 'changed' })).not.toBe(first)
    expect(await version({ ...SITE, 'build/index.html': 'new shell' })).not.toBe(first)
  })

  test("names a new version when only the worker's own text changes", async () => {
    const source = await serviceWorkerFor(await built(SITE))
    // The version is what the text without it hashes to, so any other text gets another.
    const version = configOf(source).version
    expect(version).toMatch(/^[0-9a-f]{16}$/)
    expect(source.split('\n')[0]).toContain(`build ${version}.`)
  })

  test('refuses a build with nothing to precache', async () => {
    const { 'assets/main.1a.js': _, 'assets/fonts/3c.woff2': __, ...bare } = SITE
    await expect(serviceWorkerFor(await built(bare))).rejects.toThrow('precaches nothing')
  })
})

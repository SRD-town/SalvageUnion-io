/**
 * serviceWorker — `/sw.js`, written over the finished site by `./site.ts`: the
 * Kith Framework's worker (`kithtown/astro/sw`) with this site's settings
 * (`src/pwa.ts`), then `./sw-lifecycle.js`.
 *
 * The shell and precache lists are read from the built files, so they cannot
 * disagree with them. The worker's version is a hash of every listed file's
 * path and content and of the worker's own text: a build that changes none of
 * them writes the same `/sw.js`, so browsers install nothing new, and one that
 * changes any writes a new one, under a new version.
 */

import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { serviceWorkerSource } from 'kithtown/astro/sw'
import {
  isPrecacheFile,
  isShellFile,
  SHELL_PAGES,
  SITE_WORKER,
  strategyFor,
  workerConfig,
} from '../../src/pwa'

const LIFECYCLE = new URL('./sw-lifecycle.js', import.meta.url)

/** The dist file a shell page is (`/build/` is `build/index.html`). */
const pageFile = (page: string): string => `${page.slice(1)}index.html`

/** Every file under `dir`, as its path from it with forward slashes. */
async function builtFiles(dir: string): Promise<string[]> {
  const files: string[] = []
  for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue
    files.push(relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'))
  }
  return files.sort()
}

/** The text of `/sw.js` for the site built in `distDir`. */
export async function serviceWorkerFor(distDir: string): Promise<string> {
  const files = await builtFiles(distDir)
  const shellFiles = files.filter(isShellFile)
  const precached = files.filter(isPrecacheFile)
  if (precached.length === 0) throw new Error('[build] the service worker precaches nothing')
  const hash = createHash('sha256')
  for (const file of [...SHELL_PAGES.map(pageFile), ...shellFiles, ...precached]) {
    hash.update(`${file}\0`)
    hash.update(await readFile(join(distDir, file)))
  }
  const lifecycle = await readFile(LIFECYCLE, 'utf-8')
  const write = (version: string) =>
    `${serviceWorkerSource({
      site: 'SalvageUnion.io',
      config: workerConfig({
        version,
        shellFiles: shellFiles.map((file) => `/${file}`),
        precache: precached.map((file) => `/${file}`),
      }),
      strategyFor,
    })}\n${lifecycle}`
  // The worker's own text too (the kit's code, the routing, the settings): a new worker under
  // the same version would fill, and on a failed install delete, the caches the live one reads.
  hash.update(write(''))
  return write(hash.digest('hex').slice(0, 16))
}

/** Writes `/sw.js` into the built site. */
export async function writeServiceWorker(distDir: string): Promise<void> {
  await writeFile(join(distDir, SITE_WORKER.url.slice(1)), await serviceWorkerFor(distDir))
}

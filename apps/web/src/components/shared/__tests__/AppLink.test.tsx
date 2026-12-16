import { describe, expect, test } from 'bun:test'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { APP_BASE, appPath } from '../../../lib/appBase'
import { AppLink, SiteLink } from '../AppLink'

/** A router under the app's base, as `main.tsx` makes it, drawing `links` on its one route. */
function underRouter(links: ReactNode) {
  const root = createRootRoute({ component: Outlet })
  const home = createRoute({ getParentRoute: () => root, path: '/', component: () => links })
  const starter = createRoute({ getParentRoute: () => root, path: '/starter' })
  const router = createRouter({
    routeTree: root.addChildren([home, starter]),
    basepath: APP_BASE,
    history: createMemoryHistory({ initialEntries: [appPath('/')] }),
  })
  return <RouterProvider router={router} />
}

describe('SiteLink', () => {
  test('routes a path under the base; any other page is a plain anchor, query kept', async () => {
    render(
      underRouter(
        <>
          <SiteLink href={appPath('/starter/')}>Starter Set</SiteLink>
          <SiteLink href="/chassis/?view=list">Chassis</SiteLink>
        </>
      )
    )
    const starter = await screen.findByRole('link', { name: 'Starter Set' })
    expect(starter.getAttribute('href')).toBe(appPath('/starter'))
    expect(screen.getByRole('link', { name: 'Chassis' }).getAttribute('href')).toBe(
      '/chassis/?view=list'
    )
  })
})

describe('AppLink', () => {
  test('a query and a hash go to the router as its own, so the address is kept and only the open one is current', async () => {
    render(
      underRouter(
        <>
          <AppLink href="/?tab=crew#roster">Crew</AppLink>
          <AppLink href="/starter?tab=table">Table</AppLink>
        </>
      )
    )
    const crew = await screen.findByRole('link', { name: 'Crew' })
    expect(crew.getAttribute('href')).toBe(appPath('/?tab=crew#roster'))
    expect(crew.getAttribute('aria-current')).toBeNull()
    expect(screen.getByRole('link', { name: 'Table' }).getAttribute('href')).toBe(
      appPath('/starter?tab=table')
    )
  })
})

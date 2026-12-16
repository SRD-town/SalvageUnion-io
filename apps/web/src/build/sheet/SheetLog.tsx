/**
 * A writable sheet's Change Log, in both its places: the drawer (`⋯ › Change
 * Log`), mounted on its first opening, and the Log page (`?tab=log`), which
 * `LiveSheet` shows only where there is one. Each loads only when shown.
 */

import type { ReactNode } from 'react'
import { lazy, Suspense } from 'react'
import { useOpenedOnce } from '../../lib/useOpenedOnce'
import type { ChangeLogProps } from './ChangeLogDrawer'
import { SheetLogContext } from './sheetTab.model'

const ChangeLogDrawer = lazy(() =>
  import('./ChangeLogDrawer').then((m) => ({ default: m.ChangeLogDrawer }))
)
const ChangeLogPanel = lazy(() =>
  import('./ChangeLogDrawer').then((m) => ({ default: m.ChangeLogPanel }))
)

export function SheetLog({
  log,
  name,
  open,
  onOpenChange,
  children,
}: {
  /** Null on a sheet the viewer may not write: no drawer, no Log page. */
  log: ChangeLogProps | null
  name: string
  open: boolean
  onOpenChange: (open: boolean) => void
  children: ReactNode
}) {
  const mounted = useOpenedOnce(open)
  const page = log && (
    <Suspense fallback={null}>
      <ChangeLogPanel {...log} />
    </Suspense>
  )
  return (
    <>
      <SheetLogContext.Provider value={page}>{children}</SheetLogContext.Provider>
      {log && mounted && (
        <Suspense fallback={null}>
          <ChangeLogDrawer {...log} entityName={name} open={open} onOpenChange={onOpenChange} />
        </Suspense>
      )}
    </>
  )
}

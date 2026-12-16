import { GlobalRegistrator } from '@happy-dom/global-registrator'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
  var BASE_UI_ANIMATIONS_DISABLED: boolean
}

GlobalRegistrator.register()

// Tell React we're in a testing environment to enable act() warnings
// This is the standard way to configure React's testing behavior
globalThis.IS_REACT_ACT_ENVIRONMENT = true

// happy-dom past 20.11 implements `Element.getAnimations()`, so Base UI waits a
// microtask (or forever, for a dialog's exit) before unmounting a closed part.
// Base UI's own switch makes it unmount at once, as it does without the API.
globalThis.BASE_UI_ANIMATIONS_DISABLED = true

// A browser upgrades the elements already in the page when their definition
// arrives; happy-dom does not. `Segmented`, `Tabs`, `PopoverPanel`, `SearchBox`
// and `State` load the kit's elements after they render, so they are defined
// here, before any test renders one; so does `AccountMenu`.
await import('kithtown/ui/account-menu')
await import('kithtown/ui/segmented')
await import('kithtown/ui/tab-list')
await import('kithtown/ui/tabs')
await import('kithtown/ui/popover')
await import('kithtown/ui/search')
await import('kithtown/ui/state')
// `ModalShell` loads the kit's dialog as it mounts and renders once it is
// defined; here it is defined already, so a shell renders at once.
await import('kithtown/ui/dialog')
// `toast.ts` loads the toaster with its first post, and a new toast region
// settles before it is posted to; here it is loaded, and posts go in at once.
await import('kithtown/ui/toaster')
// The kit's `st-sheet` sets `compact` by measuring where its stats row is, and
// happy-dom has no layout, so it would clear it at once. A plain stand-in takes
// its tag (the kit skips a tag already defined): a test sets `compact` itself.
customElements.define('st-sheet', class extends HTMLElement {})
const { settleToasts } = await import('../src/components/containers/toast')
settleToasts(0)

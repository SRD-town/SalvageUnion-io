/**
 * The forms' no-React halves that a static page runs (`runtime/islands.client.ts`):
 * every list's chip lanes, a contentful Mini's overflow row and every head's
 * bottom-right chip fill, joined on the SSG's markup. Kept apart from the module's face (`index.ts`), which reaches React
 * components: the island entry ships at page load, so it stays free of React.
 */

export { watchStaticChipFill } from '../atoms/chipFillWatch'
export { watchStaticTokenOverflow } from './parts/chipFit'

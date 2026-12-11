/**
 * Defines `st-search` now, from the class the caller imported: called at the
 * top of an island that draws a `SearchBox`, so the element exists before
 * its field can be focused. The components barrel never imports the kit
 * itself, so the islands' shared chunk stays free of it.
 */
export function defineSearchBox(element: CustomElementConstructor): void {
  if (typeof customElements !== 'undefined' && !customElements.get('st-search')) {
    customElements.define('st-search', element)
  }
}

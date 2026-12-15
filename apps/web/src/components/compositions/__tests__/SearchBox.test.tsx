import { describe, expect, mock, test } from 'bun:test'
import { render } from '@testing-library/react'
import { defineSearchBox } from '../defineSearchBox'
import { SearchBox } from '../SearchBox'

function box(onSubmitQuery: () => boolean) {
  const onPick = mock((_index: number) => undefined)
  const { container, unmount } = render(
    <SearchBox onPick={onPick} onSubmitQuery={onSubmitQuery}>
      <input aria-label="Search" />
    </SearchBox>
  )
  const element = container.querySelector('st-search') as HTMLElement
  return { element, onPick, unmount }
}

describe('SearchBox', () => {
  test('the kit’s option event opens the row at its index, and is the host’s to handle', () => {
    const { element, onPick } = box(() => true)
    const event = new CustomEvent('st-option', { detail: { index: 2 }, cancelable: true })
    element.dispatchEvent(event)
    expect(onPick).toHaveBeenCalledWith(2)
    expect(event.defaultPrevented).toBe(true)
  })

  test('a submit the host takes is stopped; one it leaves goes on to the form', () => {
    const taken = box(() => true)
    const handled = new CustomEvent('st-submit', { cancelable: true })
    taken.element.dispatchEvent(handled)
    expect(handled.defaultPrevented).toBe(true)

    const left = box(() => false)
    const passed = new CustomEvent('st-submit', { cancelable: true })
    left.element.dispatchEvent(passed)
    expect(passed.defaultPrevented).toBe(false)
  })

  test('unmounting stops listening', () => {
    const { element, onPick, unmount } = box(() => true)
    unmount()
    element.dispatchEvent(new CustomEvent('st-option', { detail: { index: 0 }, cancelable: true }))
    expect(onPick).not.toHaveBeenCalled()
  })
})

describe('defineSearchBox', () => {
  test('leaves an element already defined as it is', () => {
    const before = customElements.get('st-search')
    defineSearchBox(class extends HTMLElement {})
    expect(customElements.get('st-search')).toBe(before)
  })
})

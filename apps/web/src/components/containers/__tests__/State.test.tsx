import { describe, expect, test } from 'bun:test'
import { render } from '@testing-library/react'
import { State } from '../State'

describe('State', () => {
  test('is the kit’s st-state of its kind, titled by the site, with no actions row unless given', () => {
    const { container } = render(<State kind="empty">Nothing yet.</State>)
    const element = container.querySelector('st-state') as HTMLElement
    expect((element as HTMLElement & { kind?: string }).kind ?? element.getAttribute('kind')).toBe(
      'empty'
    )
    expect(element.className).toBe('su-state')
    expect(element.textContent).toBe('Nothing yet.')
    expect(element.querySelector('[slot="actions"]')).toBeNull()
  })

  test('its actions go in the actions slot, laid out by their own class or by the parent', () => {
    const { container } = render(
      <>
        <State
          kind="offline"
          className="su-offline"
          actions={<a href="/">Home</a>}
          actionsClassName="su-offline__exits"
        >
          Offline.
        </State>
        <State kind="not-found" actions={<a href="/">Home</a>}>
          Not found.
        </State>
      </>
    )
    const [own, bare] = Array.from(container.querySelectorAll('st-state')) as HTMLElement[]
    expect(own?.className).toBe('su-state su-offline')
    const ownRow = own?.querySelector('[slot="actions"]') as HTMLElement
    expect(ownRow.className).toBe('su-offline__exits')
    expect(ownRow.style.display).toBe('')
    const bareRow = bare?.querySelector('[slot="actions"]') as HTMLElement
    expect(bareRow.style.display).toBe('contents')
  })
})

import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { RefEntity } from 'salvageunion-reference'
import { SalvageUnionReference } from 'salvageunion-reference'
import { rollTablePageData } from '../../../lib/rollTablePageData'
import { RollTableView } from '../../RollTableView'
import { RollTableIsland } from '../RollTableIsland'

const coreMechanic = () => {
  const table = SalvageUnionReference.RollTables.getByName('Core Mechanic') as RefEntity | undefined
  const data = table ? rollTablePageData(table) : null
  if (!data) throw new Error('fixture missing: Core Mechanic')
  return data
}

/** A die that shows these faces in turn, served the way `dieForTable` serves one. */
const dice = (...faces: number[]) => {
  let i = 0
  const die = () => faces[i++ % faces.length] ?? 1
  return async () => die
}

/** The table's one roll control: its Roll the Die button. */
const STAMP = 'Roll the die on Core Mechanic'

/** Press the button and let the (async) die land. */
async function roll(): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: STAMP }))
  })
}

describe('the roll-table page, before a roll (the server markup)', () => {
  test('prints every band for a crawler, under the ROLL THE DIE stamp', () => {
    const data = coreMechanic()
    render(<RollTableView data={data} roll={null} />)
    expect(screen.getByText('Roll the Die:')).toBeTruthy()
    const table = screen.getByRole('list', { name: 'Core Mechanic table' })
    expect(within(table).getAllByRole('listitem')).toHaveLength(data.rows.length)
    expect(within(table).getByText('11–19')).toBeTruthy()
  })

  test('is the shared instrument, banded in the page’s tone', () => {
    render(<RollTableView data={coreMechanic()} tone="var(--color-wk-line)" roll={null} />)
    const table = screen.getByRole('list', { name: 'Core Mechanic table' })
    const instrument = table.closest('.su-roll') as HTMLElement
    expect(instrument.style.getPropertyValue('--su-roll-band')).toBe(
      'color-mix(in srgb, var(--color-wk-line) 25%, var(--color-paper))'
    )
    const fills = within(table)
      .getAllByRole('listitem')
      .map((row) => row.style.backgroundColor)
    expect(fills.slice(0, 2)).toEqual(['var(--color-paper)', 'var(--su-roll-band)'])
  })

  test('has no button until the island mounts: the stamp is a plain label', () => {
    render(<RollTableView data={coreMechanic()} roll={null} />)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expect(screen.getByText('Roll the Die:').tagName).toBe('SPAN')
  })

  test('a dense table splits in two, ranges outside, and sets the page dense', () => {
    const table = SalvageUnionReference.RollTables.getByName('Mechapult') as RefEntity | undefined
    const data = table ? rollTablePageData(table) : null
    if (!data) throw new Error('fixture missing: Mechapult')
    const { container } = render(<RollTableView data={data} roll={null} />)
    expect(container.querySelector('.su-roll-page')?.getAttribute('data-density')).toBe('dense')
    const left = screen.getByRole('list', { name: 'Mechapult table' })
    const right = screen.getByRole('list', { name: 'Mechapult table, continued' })
    expect(right.getAttribute('data-side')).toBe('right')
    expect(within(left).getAllByRole('listitem')).toHaveLength(10)
    expect(within(right).getAllByRole('listitem')).toHaveLength(10)
  })

  test('a short table stays one column at the board’s setting', () => {
    const { container } = render(<RollTableView data={coreMechanic()} roll={null} />)
    expect(container.querySelector('.su-roll-page')?.getAttribute('data-density')).toBe('roomy')
    expect(screen.getAllByRole('list', { name: /^Core Mechanic table/ })).toHaveLength(1)
  })

  test('credits Randsum under the table', () => {
    render(<RollTableView data={coreMechanic()} roll={null} />)
    const credit = screen.getByRole('link', { name: 'Randsum.dev' })
    expect(credit.getAttribute('href')).toBe('https://randsum.dev')
  })

  test('draws no result panel: a roll’s result is its marked row', () => {
    render(<RollTableView data={coreMechanic()} roll={14} />)
    expect(screen.queryByRole('region', { name: 'You rolled' })).toBeNull()
    expect(screen.queryByText('Earlier rolls')).toBeNull()
  })
})

/**
 * Every row stands below the screen, so the roll lands out of sight. Spied on
 * `Element.prototype`, which owns the method: a spy on `HTMLElement.prototype`
 * restores by leaving an own copy there, which shadows every later file's
 * stub of `Element.prototype.getBoundingClientRect`.
 */
function rowsOffScreen() {
  return spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: Element
  ) {
    const below = this.hasAttribute('aria-current') ? window.innerHeight + 400 : 0
    return {
      top: below,
      bottom: below + 40,
      left: 0,
      right: 0,
      width: 0,
      height: 40,
      x: 0,
      y: below,
      toJSON: () => ({}),
    } as DOMRect
  })
}

describe('RollTableIsland', () => {
  let spy: ReturnType<typeof rowsOffScreen> | undefined
  afterEach(() => {
    spy?.mockRestore()
    spy = undefined
  })

  test('the Roll the Die button is its one roll control', () => {
    render(<RollTableIsland data={coreMechanic()} dieFor={dice(14)} />)
    const controls = screen.getAllByRole('button')
    expect(controls).toHaveLength(1)
    expect(controls[0]?.getAttribute('aria-label')).toBe(STAMP)
    expect(controls[0]?.textContent).toBe('Roll the Die')
  })

  test('a row on screen is the result, shown once: it is marked and no toast repeats it (RR6-16)', async () => {
    render(<RollTableIsland data={coreMechanic()} dieFor={dice(14)} />)
    await roll()
    const rolled = screen.getByText('Rolled 14').closest('li')
    expect(rolled?.getAttribute('aria-current')).toBe('true')
    expect(rolled?.textContent).toContain('Success')
    expect(screen.queryByText(/Core Mechanic: rolled 14/)).toBeNull()
  })

  test('a row off screen raises one short line: the roll and its range, no text', async () => {
    spy = rowsOffScreen()
    render(<RollTableIsland data={coreMechanic()} dieFor={dice(14)} />)
    await roll()
    const title = await screen.findByText('Core Mechanic: rolled 14 (11–19)')
    const toast = title.closest('[part="toast"]')
    expect(toast?.querySelector('[part="description"]')).toBeNull()
    expect(screen.getByText('Rolled 14').closest('li')?.getAttribute('aria-current')).toBe('true')
  })

  test('a roll is spoken in the page’s polite live region (RR7-05)', async () => {
    const { container } = render(<RollTableIsland data={coreMechanic()} dieFor={dice(14)} />)
    const live = container.querySelector('[aria-live="polite"]')
    expect(live?.textContent).toBe('')
    await roll()
    expect(live?.textContent).toMatch(/^Rolled 14: Success/)
  })

  test('rolls the die for this table, by its name', async () => {
    const asked: string[] = []
    const die = dice(14)
    render(
      <RollTableIsland
        data={coreMechanic()}
        dieFor={(tableName) => {
          asked.push(tableName)
          return die()
        }}
      />
    )
    await roll()
    expect(asked).toEqual(['Core Mechanic'])
    expect(screen.getByText('Rolled 14')).toBeTruthy()
  })

  test('pressing the button again replaces the toast rather than stacking another', async () => {
    spy = rowsOffScreen()
    render(<RollTableIsland data={coreMechanic()} dieFor={dice(7, 20)} />)
    await roll()
    await screen.findByText('Core Mechanic: rolled 7 (6–10)')
    await roll()
    await screen.findByText('Core Mechanic: rolled 20 (20)')
    expect(screen.queryByText('Core Mechanic: rolled 7 (6–10)')).toBeNull()
    expect(screen.getByText('Rolled 20').closest('li')?.getAttribute('aria-current')).toBe('true')
  })

  test('a roll landing on screen takes down the last roll’s toast (RR8-05)', async () => {
    spy = rowsOffScreen()
    render(<RollTableIsland data={coreMechanic()} dieFor={dice(7, 1)} />)
    await roll()
    await screen.findByText('Core Mechanic: rolled 7 (6–10)')
    spy.mockRestore()
    spy = undefined
    await roll()
    expect(screen.getByText('Rolled 1').closest('li')?.getAttribute('aria-current')).toBe('true')
    await waitFor(() => expect(screen.queryByText('Core Mechanic: rolled 7 (6–10)')).toBeNull())
  })
})

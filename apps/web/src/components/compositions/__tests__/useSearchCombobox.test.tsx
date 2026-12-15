/**
 * useSearchCombobox — shared combobox logic.
 * The shell's behaviour is covered by the SearchIsland tests; these pin the
 * hook contract.
 */
import { afterEach, beforeEach, describe, expect, jest, mock, test } from 'bun:test'
import { act, renderHook } from '@testing-library/react'
import { search } from 'salvageunion-reference'
import { schemaPluralLabel } from '../../../lib/schemaLabels'
import { must } from '../../__tests__/must'
import { useSearchCombobox } from '../useSearchCombobox'

/** The hook's own `debounceMs` default (see `useSearchCombobox.ts`). */
const DEBOUNCE_MS = 150

// The debounce is driven, not slept through: a fixed real-time margin over a
// real timer is a latent flake on a loaded runner and pure dead wall-clock
// everywhere else.
beforeEach(() => {
  jest.useFakeTimers()
})

afterEach(() => {
  jest.useRealTimers()
})

async function typeAndSettle(
  result: { current: ReturnType<typeof useSearchCombobox> },
  value: string
) {
  act(() => {
    result.current.handleInput(value)
  })
  await act(async () => {
    jest.advanceTimersByTime(DEBOUNCE_MS)
  })
}

describe('useSearchCombobox', () => {
  test('debounced input produces blended category + entity results', async () => {
    const onSubmit = mock(() => {})
    const { result } = renderHook(() => useSearchCombobox({ onSubmit }))

    await typeAndSettle(result, 'laser')

    expect(result.current.hasSearched).toBe(true)
    expect(result.current.results.length).toBeGreaterThan(0)
    expect(result.current.results.length).toBeLessThanOrEqual(10)
    expect(result.current.results.every((r) => r.kind === 'schema' || r.kind === 'entity')).toBe(
      true
    )
  })

  test('countAll: "See all N results" follows the list, and opens the page of every result (r8 G2)', async () => {
    const onSubmit = mock(() => {})
    const queries: string[] = []
    const { result } = renderHook(() =>
      useSearchCombobox({
        onSubmit,
        onSubmitQuery: (q) => queries.push(q),
        countAll: () => 42,
      })
    )
    await typeAndSettle(result, 'laser')

    expect(result.current.results).toHaveLength(11)
    const last = must(result.current.results.at(-1))
    expect(last.kind).toBe('more')
    expect(last.title).toBe('See all 42 results')

    act(() => result.current.submit(last))
    // The page of every result, never a row of it.
    expect(onSubmit).not.toHaveBeenCalled()
    expect(queries).toEqual(['laser'])
  })

  test('countAll: a list holding every match has no such row', async () => {
    const { result } = renderHook(() =>
      useSearchCombobox({ onSubmit: () => {}, countAll: () => 1 })
    )
    await typeAndSettle(result, 'mining laser')
    expect(result.current.results.some((r) => r.kind === 'more')).toBe(false)
  })

  test('one result listed: bare Enter opens it, not the page of every result (r8 G2)', async () => {
    const picked: string[] = []
    const queries: string[] = []
    const { result } = renderHook(() =>
      useSearchCombobox({
        onSubmit: (r) => picked.push(r.id),
        onSubmitQuery: (q) => queries.push(q),
        countAll: () => 19,
        searchFn: (options) => search(options).slice(0, 1),
      })
    )
    await typeAndSettle(result, 'mule')
    expect(result.current.results.map((r) => r.kind)).toEqual(['entity', 'more'])
    act(() => result.current.submitQuery())
    expect(picked).toEqual([must(result.current.results[0]).id])
    expect(queries).toEqual([])
  })

  test('multi-token queries match ("mining laser")', async () => {
    const { result } = renderHook(() => useSearchCombobox({ onSubmit: () => {} }))
    await typeAndSettle(result, 'mining laser')
    expect(result.current.results.some((r) => r.title.toLowerCase().includes('mining'))).toBe(true)
  })

  test('category rows and entity rows spell a schema the same way', async () => {
    const { result } = renderHook(() => useSearchCombobox({ onSubmit: () => {} }))
    await typeAndSettle(result, 'bay')

    const entityRows = result.current.results.filter((r) => r.kind === 'entity')
    expect(entityRows.length).toBeGreaterThan(0)
    for (const row of entityRows) {
      // The authored plural ('Crawler Bays'), never the raw kebab-case id.
      expect(row.group).toBe(schemaPluralLabel(row.schemaId))
      expect(row.group).not.toBe(row.schemaId)
    }

    const categoryRows = result.current.results.filter((r) => r.kind === 'schema')
    for (const category of categoryRows) {
      const sameSchema = entityRows.filter((r) => r.schemaId === category.schemaId)
      for (const row of sameSchema) expect(row.group).toBe(category.title)
    }
  })

  test('pick opens the highlighted result; bare Enter (submitQuery) opens the first', async () => {
    const picked: string[] = []
    const { result } = renderHook(() => useSearchCombobox({ onSubmit: (r) => picked.push(r.id) }))
    await typeAndSettle(result, 'laser')

    act(() => result.current.pick(1))
    expect(picked).toEqual([must(result.current.results[1]).id])
    act(() => result.current.submitQuery())
    expect(picked).toEqual([must(result.current.results[1]).id, must(result.current.results[0]).id])
  })

  test('with onSubmitQuery, bare Enter hands it the query; a highlighted row still opens (r5 E3)', async () => {
    const picked: string[] = []
    const queries: string[] = []
    const { result } = renderHook(() =>
      useSearchCombobox({
        onSubmit: (r) => picked.push(r.id),
        onSubmitQuery: (q) => queries.push(q),
      })
    )
    await typeAndSettle(result, ' laser ')
    act(() => result.current.submitQuery())
    expect(queries).toEqual(['laser'])
    expect(picked).toEqual([])

    act(() => result.current.pick(0))
    expect(picked).toEqual([must(result.current.results[0]).id])
    expect(queries).toHaveLength(1)
  })

  test('the count announced is the rows listed, then the page of every result (r8 G2)', async () => {
    const { result } = renderHook(() =>
      useSearchCombobox({ onSubmit: () => {}, countAll: () => 42 })
    )
    await typeAndSettle(result, 'laser')
    expect(must(result.current.results.at(-1)).kind).toBe('more')
    expect(result.current.announcement).toBe('10 results found, See all 42 results')
  })

  test('results stay hidden and announcement reads Searching while not ready (r4 F2)', async () => {
    const { result } = renderHook(() => useSearchCombobox({ ready: false, onSubmit: () => {} }))
    await typeAndSettle(result, 'laser')

    expect(result.current.results).toEqual([])
    expect(result.current.announcement).toBe('Searching…')
  })

  test('flipping ready re-runs the pending query', async () => {
    const { result, rerender } = renderHook(
      ({ ready }: { ready: boolean }) => useSearchCombobox({ ready, onSubmit: () => {} }),
      { initialProps: { ready: false } }
    )
    await typeAndSettle(result, 'laser')
    expect(result.current.results).toEqual([])

    act(() => {
      rerender({ ready: true })
    })
    expect(result.current.results.length).toBeGreaterThan(0)
    expect(result.current.announcement).toMatch(/results? found/)
  })

  test('clearing the query resets state and the empty announcement', async () => {
    const { result } = renderHook(() => useSearchCombobox({ onSubmit: () => {} }))
    await typeAndSettle(result, 'laser')
    await typeAndSettle(result, '')

    expect(result.current.hasSearched).toBe(false)
    expect(result.current.results).toEqual([])
    expect(result.current.announcement).toBeNull()
  })

  test('a pick past the list opens nothing', async () => {
    const picked: string[] = []
    const { result } = renderHook(() => useSearchCombobox({ onSubmit: (r) => picked.push(r.id) }))
    await typeAndSettle(result, 'laser')
    act(() => result.current.pick(99))
    expect(picked).toEqual([])
  })
})

import { describe, expect, test } from 'bun:test'
import { render } from '@testing-library/react'
import { StartHere } from '../StartHere'

describe('StartHere', () => {
  test("each step's frame wears its band's colour (R38)", () => {
    const { container } = render(<StartHere id="start" />)
    const frames = [...container.querySelectorAll<HTMLElement>('.su-entity-index__frame')]
    expect(frames).toHaveLength(3)
    for (const frame of frames) {
      const band = frame.querySelector<HTMLElement>('.su-entity-index__band')
      // Through `--su-compact-frame`, the hook R38's frame scan honours.
      expect(frame.style.getPropertyValue('--su-compact-frame')).toBe(
        // The band's paint, which its name's hole draws round itself.
        band?.style.getPropertyValue('--su-strip') ?? ''
      )
      expect(frame.style.borderColor).toBe('var(--su-compact-frame)')
    }
  })
})

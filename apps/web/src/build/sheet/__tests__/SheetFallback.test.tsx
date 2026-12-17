import { describe, expect, test } from 'bun:test'
import { render, screen } from '@testing-library/react'
import { SheetFallback } from '../SheetFallback'

function missing(sync: 'live' | 'signedOut', kind: 'pilot' | 'npc' = 'pilot') {
  return render(<SheetFallback kind={kind} status="missing" signedOut={sync === 'signedOut'} />)
}

describe('SheetFallback: a sheet that is not there', () => {
  test('signed in, it is not found, with the way back and no sign-in', () => {
    missing('live')
    expect(screen.getByRole('heading', { level: 1, name: 'pilot not found' })).toBeTruthy()
    expect(screen.getByText(/may have been deleted/)).toBeTruthy()
    expect(screen.getByRole('link', { name: /Training Bay/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Sign in' })).toBeNull()
  })

  test('signed out, it asks for the sign-in that would open it, never "deleted"', () => {
    missing('signedOut')
    expect(
      screen.getByRole('heading', { level: 1, name: 'Sign in to open this pilot' })
    ).toBeTruthy()
    expect(screen.queryByText(/deleted/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy()
    // The exit stays, second to the act.
    expect(screen.getByRole('link', { name: /Training Bay/ })).toBeTruthy()
  })

  test('signed out, an NPC reads the same way', () => {
    missing('signedOut', 'npc')
    expect(screen.getByRole('heading', { level: 1, name: 'Sign in to open this NPC' })).toBeTruthy()
  })
})

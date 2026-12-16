/**
 * RuleBrief render tests: the untitled rule box opening every wizard step —
 * rule text and the citation under it, composed through Box.
 */

import { describe, expect, test } from 'bun:test'
import { fireEvent, render, screen } from '@testing-library/react'
import { RuleBrief } from '../RuleBrief'
import { WizTaughtContext } from '../wizTaught.model'

describe('RuleBrief', () => {
  test('renders the rule text and the citation footer, with no title of its own', () => {
    render(
      <RuleBrief
        rule="Choose two pieces of Tech 1 Pilot Equipment."
        cite={{ source: 'Salvage Union Workshop Manual', page: [18, 19] }}
      />
    )
    expect(screen.queryByText('The Rule')).toBeNull()
    expect(screen.getByText('Choose two pieces of Tech 1 Pilot Equipment.')).toBeTruthy()
    expect(screen.getByText('Workshop Manual · pp.18–19')).toBeTruthy()
  })

  test('is a labelled region and omits the footer when no citation is given', () => {
    render(<RuleBrief rule="Check the build, then create." />)
    expect(screen.getByRole('region', { name: 'The rule' })).toBeTruthy()
    expect(screen.getByText('Check the build, then create.')).toBeTruthy()
    expect(screen.queryByText(/Workshop Manual/i)).toBeNull()
  })

  test('fold: a long rule folds to two lines on a phone, and its toggle opens it', () => {
    const long = 'Choose a class, then choose your first ability from its trees. '.repeat(3)
    render(<RuleBrief rule={long} fold />)
    const rule = screen.getByText(long.trim())
    expect(rule.classList.contains('su-wiz-rule--folded')).toBe(true)
    const toggle = screen.getByRole('button', { name: 'Read the rule' })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(toggle)
    expect(rule.classList.contains('su-wiz-rule--folded')).toBe(false)
    expect(screen.getByRole('button', { name: 'Fold the rule' })).toBeTruthy()
  })

  test('fold: a short rule has nothing to fold', () => {
    render(<RuleBrief rule="Check the build, then create." fold />)
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('RuleBrief, once the wizard has taught (r7 F10)', () => {
  const long = 'Choose a class, then choose your first ability from its trees. '.repeat(3)

  test('a long rule is one "Rules for this step" line that opens in place', () => {
    render(
      <WizTaughtContext.Provider value>
        <RuleBrief rule={long} cite={{ source: 'Salvage Union Workshop Manual', page: 18 }} fold />
      </WizTaughtContext.Provider>
    )
    expect(screen.queryByText(long.trim())).toBeNull()
    expect(screen.queryByText(/Workshop Manual/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Rules for this step' }))
    expect(screen.getByText(long.trim())).toBeTruthy()
    expect(screen.getByText('Workshop Manual · p.18')).toBeTruthy()
  })

  test('a short rule, and the ask a rule carries, still show', () => {
    render(
      <WizTaughtContext.Provider value>
        <RuleBrief rule="Name your Mech." fold />
        <RuleBrief rule={long} fold>
          <input aria-label="Callsign" />
        </RuleBrief>
      </WizTaughtContext.Provider>
    )
    expect(screen.getByText('Name your Mech.')).toBeTruthy()
    expect(screen.getByRole('textbox', { name: 'Callsign' })).toBeTruthy()
    expect(screen.queryByText(long.trim())).toBeNull()
  })
})

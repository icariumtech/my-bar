import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { ReconciliationField, deriveVerificationBadgeLabel } from './ReconciliationField.js'

describe('ReconciliationField', () => {
  it('renders no Alert when webValue is undefined', () => {
    render(
      <ReconciliationField
        fieldLabel="ABV"
        labelValue="45%"
        webValue={undefined}
        onChoose={vi.fn()}
      />,
    )

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('renders no Alert when webValue equals labelValue (case-insensitive, trimmed)', () => {
    render(
      <ReconciliationField
        fieldLabel="ABV"
        labelValue=" 45% "
        webValue="45%"
        onChoose={vi.fn()}
      />,
    )

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('renders a warning Alert with both values when webValue differs from labelValue', () => {
    render(
      <ReconciliationField
        fieldLabel="ABV"
        labelValue="43%"
        webValue="45.2%"
        onChoose={vi.fn()}
      />,
    )

    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByText('Label: 43%')).toBeInTheDocument()
    expect(screen.getByText('Web: 45.2%')).toBeInTheDocument()
  })

  it('renders the disagreement Alert even when labelValue is empty/undefined and webValue is present', () => {
    render(
      <ReconciliationField
        fieldLabel="Name"
        labelValue={undefined}
        webValue="Woodford Reserve Double Oaked"
        onChoose={vi.fn()}
      />,
    )

    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByText('Web: Woodford Reserve Double Oaked')).toBeInTheDocument()
  })

  it('clicking the "Web: ..." button calls onChoose("web") exactly once', () => {
    const onChoose = vi.fn()
    render(
      <ReconciliationField
        fieldLabel="ABV"
        labelValue="43%"
        webValue="45.2%"
        onChoose={onChoose}
      />,
    )

    fireEvent.click(screen.getByText('Web: 45.2%'))

    expect(onChoose).toHaveBeenCalledTimes(1)
    expect(onChoose).toHaveBeenCalledWith('web')
  })

  it('clicking the "Label: ..." button calls onChoose("label") exactly once', () => {
    const onChoose = vi.fn()
    render(
      <ReconciliationField
        fieldLabel="ABV"
        labelValue="43%"
        webValue="45.2%"
        onChoose={onChoose}
      />,
    )

    fireEvent.click(screen.getByText('Label: 43%'))

    expect(onChoose).toHaveBeenCalledTimes(1)
    expect(onChoose).toHaveBeenCalledWith('label')
  })
})

describe('deriveVerificationBadgeLabel', () => {
  it('returns "Verified online" when search ran, no error, and results were found', () => {
    expect(deriveVerificationBadgeLabel(true, undefined, true)).toBe('Verified online')
  })

  it('returns "Label only" when search ran but errored (results found is irrelevant)', () => {
    expect(deriveVerificationBadgeLabel(true, 'too_many_requests', true)).toBe('Label only')
    expect(deriveVerificationBadgeLabel(true, 'too_many_requests', false)).toBe('Label only')
  })

  it('returns "Label only" when search ran, no error, but no results were found', () => {
    expect(deriveVerificationBadgeLabel(true, undefined, false)).toBe('Label only')
  })

  it('returns null when search never ran, regardless of error/resultsFound', () => {
    expect(deriveVerificationBadgeLabel(false, undefined, false)).toBeNull()
    expect(deriveVerificationBadgeLabel(false, undefined, true)).toBeNull()
    expect(deriveVerificationBadgeLabel(false, 'too_many_requests', false)).toBeNull()
    expect(deriveVerificationBadgeLabel(false, 'too_many_requests', true)).toBeNull()
  })
})

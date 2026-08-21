import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { ScanBottleView } from './ScanBottleView.js'

function makeFixturePhoto() {
  return new File(['fake-bytes'], 'bottle.jpg', { type: 'image/jpeg' })
}

function renderView(overrides: Partial<Parameters<typeof ScanBottleView>[0]> = {}) {
  const props = {
    photo: makeFixturePhoto(),
    loading: false,
    onUsePhoto: vi.fn(),
    onRetake: vi.fn(),
    onBack: vi.fn(),
    ...overrides,
  }
  render(<ScanBottleView {...props} />)
  return props
}

describe('ScanBottleView', () => {
  it('renders the picked photo in an <img> with a blob: src', () => {
    renderView()

    const img = screen.getByAltText('Bottle preview')
    expect(img).toHaveAttribute('src', expect.stringMatching(/^blob:/))
  })

  it('clicking "Use this photo" calls onUsePhoto exactly once', () => {
    const props = renderView()

    fireEvent.click(screen.getByRole('button', { name: /Use this photo/ }))

    expect(props.onUsePhoto).toHaveBeenCalledTimes(1)
  })

  it('clicking "Retake" calls onRetake exactly once', () => {
    const props = renderView()

    fireEvent.click(screen.getByRole('button', { name: /Retake/ }))

    expect(props.onRetake).toHaveBeenCalledTimes(1)
  })

  it('with loading={true}, both buttons are disabled and shows "Recognizing bottle..."', () => {
    renderView({ loading: true })

    expect(screen.getByRole('button', { name: /Use this photo/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Retake/ })).toBeDisabled()
    expect(screen.getByText('Recognizing bottle...')).toBeInTheDocument()
  })

  it('clicking the header Back button calls onBack', () => {
    const props = renderView()

    fireEvent.click(screen.getByRole('button', { name: /Back/ }))

    expect(props.onBack).toHaveBeenCalledTimes(1)
  })
})

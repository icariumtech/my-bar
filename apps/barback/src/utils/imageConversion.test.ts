import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import heic2any from 'heic2any'
import piexif from 'piexifjs'
import { convertAndRotatePhoto, rotationDegreesForOrientation } from './imageConversion.js'

// BOTTLE-05: verifies HEIC→JPEG conversion and EXIF orientation correction
// happen entirely client-side before any network request. jsdom (see
// src/test/setup.ts) has no real canvas/Image support, so the
// rotation path is mocked at the browser-API boundary (getContext/toBlob/
// Image), while heic2any/piexifjs are mocked at the module boundary.

vi.mock('heic2any', () => ({
  default: vi.fn(),
}))

vi.mock('piexifjs', () => ({
  default: {
    load: vi.fn(),
    ImageIFD: { Orientation: 274 },
  },
}))

const mockedHeic2any = vi.mocked(heic2any)
const mockedPiexifLoad = vi.mocked(piexif.load)

function orientationExif(orientation: number) {
  return { '0th': { 274: [orientation] } }
}

function jpegFile(name = 'photo.jpg') {
  return new File(['jpeg-bytes'], name, { type: 'image/jpeg' })
}

function heicFile(name = 'photo.heic') {
  return new File(['heic-bytes'], name, { type: 'image/heic' })
}

describe('rotationDegreesForOrientation', () => {
  it.each([
    [1, 0],
    [3, 180],
    [6, 90],
    [8, 270],
    [99, 0],
  ])('maps orientation %i to %i degrees', (orientation, expected) => {
    expect(rotationDegreesForOrientation(orientation)).toBe(expected)
  })
})

describe('convertAndRotatePhoto', () => {
  let getContextSpy: ReturnType<typeof vi.spyOn>
  let toBlobSpy: ReturnType<typeof vi.spyOn>
  let ctx: { translate: ReturnType<typeof vi.fn>; rotate: ReturnType<typeof vi.fn>; drawImage: ReturnType<typeof vi.fn> }

  beforeEach(() => {
    ctx = { translate: vi.fn(), rotate: vi.fn(), drawImage: vi.fn() }
    getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
    toBlobSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'toBlob')
      .mockImplementation((cb: BlobCallback) => cb(new Blob(['fake-rotated'], { type: 'image/jpeg' })))

    // Mock the global Image constructor so `img.onload` fires synchronously
    // once `src` is assigned, with fixed dimensions — jsdom has no real
    // image decoder to trigger a genuine load event.
    class MockImage {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      naturalWidth = 100
      naturalHeight = 200
      set src(_value: string) {
        this.onload?.()
      }
    }
    vi.stubGlobal('Image', MockImage)
  })

  afterEach(() => {
    getContextSpy.mockRestore()
    toBlobSpy.mockRestore()
    vi.unstubAllGlobals()
    mockedHeic2any.mockReset()
    mockedPiexifLoad.mockReset()
  })

  it('resolves a JPEG file with orientation 1 without entering the canvas rotation path', async () => {
    mockedPiexifLoad.mockReturnValue(orientationExif(1))

    const result = await convertAndRotatePhoto(jpegFile())

    expect(typeof result).toBe('string')
    expect(result.startsWith('data:')).toBe(false)
    expect(getContextSpy).not.toHaveBeenCalled()
  })

  it('rotates a JPEG file with orientation 6 via canvas transform', async () => {
    mockedPiexifLoad.mockReturnValue(orientationExif(1))
    const unrotated = await convertAndRotatePhoto(jpegFile())

    mockedPiexifLoad.mockReturnValue(orientationExif(6))
    const rotated = await convertAndRotatePhoto(jpegFile())

    expect(ctx.rotate).toHaveBeenCalledWith(Math.PI / 2)
    expect(ctx.drawImage).toHaveBeenCalled()
    expect(toBlobSpy).toHaveBeenCalled()
    expect(rotated).not.toBe(unrotated)
    expect(rotated.startsWith('data:')).toBe(false)
  })

  it('converts a HEIC file via heic2any before reading EXIF orientation', async () => {
    mockedHeic2any.mockResolvedValue(new Blob(['converted-jpeg'], { type: 'image/jpeg' }))
    mockedPiexifLoad.mockReturnValue(orientationExif(1))

    const result = await convertAndRotatePhoto(heicFile())

    expect(mockedHeic2any).toHaveBeenCalledTimes(1)
    expect(mockedHeic2any.mock.invocationCallOrder[0]).toBeLessThan(
      mockedPiexifLoad.mock.invocationCallOrder[0],
    )
    expect(typeof result).toBe('string')
  })

  it('treats a missing/unreadable EXIF payload as orientation 1 rather than rejecting', async () => {
    mockedPiexifLoad.mockImplementation(() => {
      throw new Error('no exif segment')
    })

    await expect(convertAndRotatePhoto(jpegFile())).resolves.toEqual(expect.any(String))
    expect(getContextSpy).not.toHaveBeenCalled()
  })

  it('degrades to the unrotated base64 (never rejects) when canvas rotation fails via Image.onerror', async () => {
    mockedPiexifLoad.mockReturnValue(orientationExif(1))
    const unrotated = await convertAndRotatePhoto(jpegFile())

    class FailingImage {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      naturalWidth = 100
      naturalHeight = 200
      set src(_value: string) {
        this.onerror?.()
      }
    }
    vi.stubGlobal('Image', FailingImage)

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockedPiexifLoad.mockReturnValue(orientationExif(6))

    const result = await convertAndRotatePhoto(jpegFile())

    expect(result).toBe(unrotated)
    expect(consoleErrorSpy).toHaveBeenCalled()

    consoleErrorSpy.mockRestore()
  })
})

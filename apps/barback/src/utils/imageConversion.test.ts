import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import heic2any from 'heic2any'
import piexif from 'piexifjs'
import { computeResizedDimensions, convertAndRotatePhoto, rotationDegreesForOrientation } from './imageConversion.js'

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

describe('computeResizedDimensions', () => {
  it.each([
    [4000, 3000, 1800, { width: 1800, height: 1350 }],
    [100, 200, 1800, { width: 100, height: 200 }],
    [1800, 900, 1800, { width: 1800, height: 900 }],
  ])('computeResizedDimensions(%i, %i, %i) -> %o', (width, height, maxDimension, expected) => {
    expect(computeResizedDimensions(width, height, maxDimension)).toEqual(expected)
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
    // image decoder to trigger a genuine load event. naturalWidth/Height are
    // constructor-settable so individual tests can simulate both a small
    // (default) and large (freshly-captured camera) photo.
    class MockImage {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      naturalWidth: number
      naturalHeight: number
      constructor(naturalWidth = 100, naturalHeight = 200) {
        this.naturalWidth = naturalWidth
        this.naturalHeight = naturalHeight
      }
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

  it('resizes and re-encodes a JPEG file with orientation 1 through the canvas path even though no rotation is needed', async () => {
    mockedPiexifLoad.mockReturnValue(orientationExif(1))

    const result = await convertAndRotatePhoto(jpegFile())

    expect(typeof result).toBe('string')
    expect(result.startsWith('data:')).toBe(false)
    expect(getContextSpy).toHaveBeenCalled()
    expect(ctx.rotate).toHaveBeenCalledWith(0)
  })

  it('rotates a JPEG file with orientation 6 via canvas transform', async () => {
    // Both the no-rotation and rotation-needed cases now enter the same
    // mocked canvas path (which always resolves to the same static
    // toBlobSpy output), so a "rotated !== unrotated" comparison between two
    // separate calls is no longer meaningful under the unified resize+rotate
    // pipeline (quick task 260823-flt) — asserting the rotation mechanics
    // directly (ctx.rotate/drawImage/toBlob) is the correct check here.
    mockedPiexifLoad.mockReturnValue(orientationExif(6))
    const rotated = await convertAndRotatePhoto(jpegFile())

    expect(ctx.rotate).toHaveBeenCalledWith(Math.PI / 2)
    expect(ctx.drawImage).toHaveBeenCalled()
    expect(toBlobSpy).toHaveBeenCalled()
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
  })

  it('degrades to the pre-canvas base64 (never rejects) when canvas rotation fails via Image.onerror', async () => {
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

    // img.onerror fires before any canvas work happens in
    // resizeAndRotateBase64Jpeg, so the fallback resolves with the raw,
    // pre-canvas base64 — jpegFile() wraps the literal 'jpeg-bytes' and
    // blobToBase64 applies no transformation before this point.
    expect(result).toBe(btoa('jpeg-bytes'))
    expect(consoleErrorSpy).toHaveBeenCalled()

    consoleErrorSpy.mockRestore()
  })

  it('resizes a large photo down to fit the max dimension bound even when no rotation is needed', async () => {
    class LargeMockImage {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      naturalWidth = 4000
      naturalHeight = 3000
      set src(_value: string) {
        this.onload?.()
      }
    }
    vi.stubGlobal('Image', LargeMockImage)
    mockedPiexifLoad.mockReturnValue(orientationExif(1))

    const result = await convertAndRotatePhoto(jpegFile())

    expect(getContextSpy).toHaveBeenCalled()
    expect(ctx.drawImage).toHaveBeenCalledWith(expect.anything(), -900, -675, 1800, 1350)
    const canvasInstance = getContextSpy.mock.instances[0] as HTMLCanvasElement
    expect(canvasInstance.width).toBe(1800)
    expect(canvasInstance.height).toBe(1350)
    expect(typeof result).toBe('string')
  })

  it('does not upscale an already-small photo', async () => {
    mockedPiexifLoad.mockReturnValue(orientationExif(1))

    await convertAndRotatePhoto(jpegFile())

    expect(getContextSpy).toHaveBeenCalled()
    expect(ctx.drawImage).toHaveBeenCalledWith(expect.anything(), -50, -100, 100, 200)
    const canvasInstance = getContextSpy.mock.instances[0] as HTMLCanvasElement
    expect(canvasInstance.width).toBe(100)
    expect(canvasInstance.height).toBe(200)
  })

  it('resizes AND rotates a large photo in the same canvas pass when both are needed', async () => {
    class LargeMockImage {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      naturalWidth = 4000
      naturalHeight = 3000
      set src(_value: string) {
        this.onload?.()
      }
    }
    vi.stubGlobal('Image', LargeMockImage)
    mockedPiexifLoad.mockReturnValue(orientationExif(6))

    const result = await convertAndRotatePhoto(jpegFile())

    expect(ctx.rotate).toHaveBeenCalledWith(Math.PI / 2)
    expect(ctx.drawImage).toHaveBeenCalledWith(expect.anything(), -900, -675, 1800, 1350)
    const canvasInstance = getContextSpy.mock.instances[0] as HTMLCanvasElement
    // 90-degree rotation swaps the resized target dims for the canvas itself
    expect(canvasInstance.width).toBe(1350)
    expect(canvasInstance.height).toBe(1800)
    expect(typeof result).toBe('string')
  })
})

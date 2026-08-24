import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Owner-requested pivot: every stored product photo now comes from a photo
// the owner captured (scan flow, or retaking a photo from edit mode) rather
// than a web-search-discovered URL this server fetches itself — the
// SSRF-mitigation fetch machinery (private-IP blocking, DNS-rebinding
// checks, redirect revalidation, og:image page fallback) that used to live
// here is gone entirely, since there's no longer any server-initiated
// outbound fetch of an untrusted URL to defend against. processProductPhoto
// now just crops (via an injected AI bounding-box detector) and resizes a
// buffer the caller already has in hand.
describe('processProductPhoto', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.doUnmock('sharp')
  })

  it('resizes and recompresses an image buffer into a Buffer', async () => {
    vi.doMock('sharp', () => ({
      default: vi.fn(() => ({
        resize: vi.fn().mockReturnThis(),
        jpeg: vi.fn().mockReturnThis(),
        toBuffer: vi.fn().mockResolvedValue(Buffer.from('processed-jpeg')),
      })),
    }))

    const { processProductPhoto } = await import('./imageProcessing.js')
    const result = await processProductPhoto(Buffer.from('fake-image'))

    expect(result).toBeInstanceOf(Buffer)
    expect(result.toString()).toBe('processed-jpeg')
  })

  it('resizes with fit: contain and a black background, so aspect ratio is preserved and any gap is letterboxed', async () => {
    const resizeSpy = vi.fn().mockReturnThis()
    vi.doMock('sharp', () => ({
      default: vi.fn(() => ({
        resize: resizeSpy,
        jpeg: vi.fn().mockReturnThis(),
        toBuffer: vi.fn().mockResolvedValue(Buffer.from('processed-jpeg')),
      })),
    }))

    const { processProductPhoto } = await import('./imageProcessing.js')
    await processProductPhoto(Buffer.from('fake-image'))

    expect(resizeSpy).toHaveBeenCalledWith(
      expect.objectContaining({ fit: 'contain', background: { r: 0, g: 0, b: 0 } }),
    )
  })

  it('crops to the detected bounding box before resizing, when detectBoundingBox is supplied', async () => {
    const extractSpy = vi.fn().mockReturnThis()
    const resizeSpy = vi.fn().mockReturnThis()
    vi.doMock('sharp', () => ({
      default: vi.fn(() => ({
        metadata: vi.fn().mockResolvedValue({ width: 1000, height: 500 }),
        extract: extractSpy,
        resize: resizeSpy,
        jpeg: vi.fn().mockReturnThis(),
        toBuffer: vi.fn().mockResolvedValue(Buffer.from('processed-jpeg')),
      })),
    }))

    const { processProductPhoto } = await import('./imageProcessing.js')
    const detectBoundingBox = vi.fn().mockResolvedValue({ left: 0.25, top: 0.1, width: 0.5, height: 0.8 })
    const result = await processProductPhoto(Buffer.from('fake-image'), { detectBoundingBox })

    expect(result.toString()).toBe('processed-jpeg')
    expect(detectBoundingBox).toHaveBeenCalledTimes(1)
    expect(extractSpy).toHaveBeenCalledWith({ left: 250, top: 50, width: 500, height: 400 })
  })

  it('skips the crop and still resizes when detectBoundingBox resolves undefined (no bottle found)', async () => {
    const extractSpy = vi.fn().mockReturnThis()
    vi.doMock('sharp', () => ({
      default: vi.fn(() => ({
        metadata: vi.fn().mockResolvedValue({ width: 1000, height: 500 }),
        extract: extractSpy,
        resize: vi.fn().mockReturnThis(),
        jpeg: vi.fn().mockReturnThis(),
        toBuffer: vi.fn().mockResolvedValue(Buffer.from('processed-jpeg')),
      })),
    }))

    const { processProductPhoto } = await import('./imageProcessing.js')
    const detectBoundingBox = vi.fn().mockResolvedValue(undefined)
    const result = await processProductPhoto(Buffer.from('fake-image'), { detectBoundingBox })

    expect(result.toString()).toBe('processed-jpeg')
    expect(extractSpy).not.toHaveBeenCalled()
  })

  it('never calls detectBoundingBox when none is supplied', async () => {
    vi.doMock('sharp', () => ({
      default: vi.fn(() => ({
        resize: vi.fn().mockReturnThis(),
        jpeg: vi.fn().mockReturnThis(),
        toBuffer: vi.fn().mockResolvedValue(Buffer.from('processed-jpeg')),
      })),
    }))

    const { processProductPhoto } = await import('./imageProcessing.js')
    const result = await processProductPhoto(Buffer.from('fake-image'))

    expect(result.toString()).toBe('processed-jpeg')
  })

  it('rejects when the processed output exceeds PRODUCT_PHOTO_MAX_OUTPUT_BYTES', async () => {
    vi.doMock('sharp', () => ({
      default: vi.fn(() => ({
        resize: vi.fn().mockReturnThis(),
        jpeg: vi.fn().mockReturnThis(),
        toBuffer: vi.fn().mockResolvedValue(Buffer.alloc(600_000)),
      })),
    }))

    const { processProductPhoto } = await import('./imageProcessing.js')
    await expect(processProductPhoto(Buffer.from('fake-image'))).rejects.toThrow()
  })
})

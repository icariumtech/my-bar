import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// T-08-01/T-08-02: SSRF and storage-bloat mitigations for the first outbound
// fetch this codebase makes to a URL that could theoretically be influenced
// by web search results (08-RESEARCH.md Pattern 2, Pitfall 3).
describe('isFetchableProductPhotoUrl', () => {
  it('accepts http(s) URLs with a public hostname', async () => {
    const { isFetchableProductPhotoUrl } = await import('./imageProcessing.js')
    expect(isFetchableProductPhotoUrl('https://example.com/bottle.jpg')).toBe(true)
    expect(isFetchableProductPhotoUrl('http://example.com/bottle.jpg')).toBe(true)
  })

  it('rejects non-http(s) schemes', async () => {
    const { isFetchableProductPhotoUrl } = await import('./imageProcessing.js')
    expect(isFetchableProductPhotoUrl('file:///etc/passwd')).toBe(false)
    expect(isFetchableProductPhotoUrl('ftp://example.com/x')).toBe(false)
  })

  it('rejects localhost and private/link-local IP-literal hosts', async () => {
    const { isFetchableProductPhotoUrl } = await import('./imageProcessing.js')
    expect(isFetchableProductPhotoUrl('http://localhost/x')).toBe(false)
    expect(isFetchableProductPhotoUrl('http://127.0.0.1/x')).toBe(false)
    expect(isFetchableProductPhotoUrl('http://10.0.0.5/x')).toBe(false)
    expect(isFetchableProductPhotoUrl('http://172.16.0.5/x')).toBe(false)
    expect(isFetchableProductPhotoUrl('http://172.31.255.255/x')).toBe(false)
    expect(isFetchableProductPhotoUrl('http://192.168.1.5/x')).toBe(false)
    expect(isFetchableProductPhotoUrl('http://169.254.169.254/x')).toBe(false)
  })

  it('rejects malformed URLs instead of throwing', async () => {
    const { isFetchableProductPhotoUrl } = await import('./imageProcessing.js')
    expect(isFetchableProductPhotoUrl('not a url')).toBe(false)
  })
})

describe('fetchAndProcessProductPhoto', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    vi.resetModules()
  })

  afterEach(() => {
    global.fetch = originalFetch
    vi.restoreAllMocks()
    vi.doUnmock('sharp')
  })

  it('rejects before calling fetch when the URL is not fetchable (SSRF guard)', async () => {
    const fetchSpy = vi.fn()
    global.fetch = fetchSpy as unknown as typeof fetch
    const { fetchAndProcessProductPhoto } = await import('./imageProcessing.js')

    await expect(fetchAndProcessProductPhoto('http://localhost/x')).rejects.toThrow()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('fetches, blurs, and recompresses a valid photo URL into a Buffer', async () => {
    const mockImageBuffer = new ArrayBuffer(8)
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => null },
      arrayBuffer: () => Promise.resolve(mockImageBuffer),
    }) as unknown as typeof fetch

    vi.doMock('sharp', () => ({
      default: vi.fn(() => ({
        blur: vi.fn().mockReturnThis(),
        jpeg: vi.fn().mockReturnThis(),
        toBuffer: vi.fn().mockResolvedValue(Buffer.from('processed-jpeg')),
      })),
    }))

    const { fetchAndProcessProductPhoto } = await import('./imageProcessing.js')
    const result = await fetchAndProcessProductPhoto('https://example.com/bottle.jpg')

    expect(result).toBeInstanceOf(Buffer)
    expect(result.toString()).toBe('processed-jpeg')
  })

  it('rejects when the fetch response is not ok', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      headers: { get: () => null },
    }) as unknown as typeof fetch

    const { fetchAndProcessProductPhoto } = await import('./imageProcessing.js')
    await expect(fetchAndProcessProductPhoto('https://example.com/bottle.jpg')).rejects.toThrow()
  })

  it('rejects when Content-Length exceeds the configured max before ever reading the body', async () => {
    const arrayBufferSpy = vi.fn()
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: (name: string) => (name === 'Content-Length' ? '999999999' : null) },
      arrayBuffer: arrayBufferSpy,
    }) as unknown as typeof fetch

    const { fetchAndProcessProductPhoto } = await import('./imageProcessing.js')
    await expect(fetchAndProcessProductPhoto('https://example.com/bottle.jpg')).rejects.toThrow()
    expect(arrayBufferSpy).not.toHaveBeenCalled()
  })

  it('rejects when the processed output exceeds PRODUCT_PHOTO_MAX_OUTPUT_BYTES', async () => {
    const mockImageBuffer = new ArrayBuffer(8)
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => null },
      arrayBuffer: () => Promise.resolve(mockImageBuffer),
    }) as unknown as typeof fetch

    vi.doMock('sharp', () => ({
      default: vi.fn(() => ({
        blur: vi.fn().mockReturnThis(),
        jpeg: vi.fn().mockReturnThis(),
        toBuffer: vi.fn().mockResolvedValue(Buffer.alloc(600_000)),
      })),
    }))

    const { fetchAndProcessProductPhoto } = await import('./imageProcessing.js')
    await expect(fetchAndProcessProductPhoto('https://example.com/bottle.jpg')).rejects.toThrow()
  })
})

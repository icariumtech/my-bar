import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Builds a minimal Web-Streams-compatible `body` for a mocked fetch
// Response — CR-02's `readBodyWithSizeCap` reads via `body.getReader()`,
// not `response.arrayBuffer()`, so every mocked response below that should
// reach the body-reading step needs one.
function mockBody(bytes: Uint8Array) {
  let delivered = false
  return {
    getReader: () => ({
      read: async () => {
        if (delivered) return { done: true, value: undefined }
        delivered = true
        return { done: false, value: bytes }
      },
      cancel: async () => {},
    }),
  }
}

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

  it('rejects localhost and private/link-local IPv4-literal hosts', async () => {
    const { isFetchableProductPhotoUrl } = await import('./imageProcessing.js')
    expect(isFetchableProductPhotoUrl('http://localhost/x')).toBe(false)
    expect(isFetchableProductPhotoUrl('http://127.0.0.1/x')).toBe(false)
    expect(isFetchableProductPhotoUrl('http://10.0.0.5/x')).toBe(false)
    expect(isFetchableProductPhotoUrl('http://172.16.0.5/x')).toBe(false)
    expect(isFetchableProductPhotoUrl('http://172.31.255.255/x')).toBe(false)
    expect(isFetchableProductPhotoUrl('http://192.168.1.5/x')).toBe(false)
    expect(isFetchableProductPhotoUrl('http://169.254.169.254/x')).toBe(false)
  })

  // CR-02: the old prefix-list only blocked the literal string '127.0.0.1',
  // missing the rest of 127.0.0.0/8, 0.0.0.0, and CGNAT 100.64.0.0/10.
  it('rejects the full 127.0.0.0/8 range, 0.0.0.0, and CGNAT 100.64.0.0/10', async () => {
    const { isFetchableProductPhotoUrl } = await import('./imageProcessing.js')
    expect(isFetchableProductPhotoUrl('http://127.0.0.2/x')).toBe(false)
    expect(isFetchableProductPhotoUrl('http://127.1/x')).toBe(false)
    expect(isFetchableProductPhotoUrl('http://0.0.0.0/x')).toBe(false)
    expect(isFetchableProductPhotoUrl('http://100.64.0.1/x')).toBe(false)
    expect(isFetchableProductPhotoUrl('http://100.127.255.255/x')).toBe(false)
    expect(isFetchableProductPhotoUrl('http://100.63.255.255/x')).toBe(true)
  })

  // CR-02: IPv6 was entirely unhandled before this fix — a direct,
  // no-DNS-tricks-required bypass straight to the loopback interface.
  it('rejects IPv6 loopback, unique-local, link-local, and IPv4-mapped hosts', async () => {
    const { isFetchableProductPhotoUrl } = await import('./imageProcessing.js')
    expect(isFetchableProductPhotoUrl('http://[::1]/x')).toBe(false)
    expect(isFetchableProductPhotoUrl('http://[fc00::1]/x')).toBe(false)
    expect(isFetchableProductPhotoUrl('http://[fd12:3456:789a::1]/x')).toBe(false)
    expect(isFetchableProductPhotoUrl('http://[fe80::1]/x')).toBe(false)
    expect(isFetchableProductPhotoUrl('http://[::ffff:127.0.0.1]/x')).toBe(false)
    expect(isFetchableProductPhotoUrl('http://[2001:db8::1]/x')).toBe(true)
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
    // CR-02 (DNS rebinding): resolve every hostname to a public address by
    // default so existing happy-path tests don't depend on real network
    // access; individual tests override this to simulate rebinding.
    vi.doMock('node:dns', () => ({
      promises: {
        lookup: vi.fn().mockResolvedValue([{ address: '93.184.216.34', family: 4 }]),
      },
    }))
  })

  afterEach(() => {
    global.fetch = originalFetch
    vi.restoreAllMocks()
    vi.doUnmock('sharp')
    vi.doUnmock('node:dns')
  })

  it('rejects before calling fetch when the URL is not fetchable (SSRF guard)', async () => {
    const fetchSpy = vi.fn()
    global.fetch = fetchSpy as unknown as typeof fetch
    const { fetchAndProcessProductPhoto } = await import('./imageProcessing.js')

    await expect(fetchAndProcessProductPhoto('http://localhost/x')).rejects.toThrow()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  // CR-02 (DNS rebinding): a hostname that passes the string check but
  // resolves to an internal address must still be rejected.
  it('rejects when the hostname resolves to a private/loopback address', async () => {
    vi.doMock('node:dns', () => ({
      promises: {
        lookup: vi.fn().mockResolvedValue([{ address: '127.0.0.1', family: 4 }]),
      },
    }))
    const fetchSpy = vi.fn()
    global.fetch = fetchSpy as unknown as typeof fetch
    const { fetchAndProcessProductPhoto } = await import('./imageProcessing.js')

    await expect(fetchAndProcessProductPhoto('https://attacker-controlled.example.com/x')).rejects.toThrow()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('fetches, resizes, and recompresses a valid photo URL into a Buffer', async () => {
    const mockImageBuffer = new Uint8Array(8)
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: (name: string) => (name === 'Content-Type' ? 'image/jpeg' : null) },
      body: mockBody(mockImageBuffer),
    }) as unknown as typeof fetch

    vi.doMock('sharp', () => ({
      default: vi.fn(() => ({
        resize: vi.fn().mockReturnThis(),
        jpeg: vi.fn().mockReturnThis(),
        toBuffer: vi.fn().mockResolvedValue(Buffer.from('processed-jpeg')),
      })),
    }))

    const { fetchAndProcessProductPhoto } = await import('./imageProcessing.js')
    const result = await fetchAndProcessProductPhoto('https://example.com/bottle.jpg')

    expect(result).toBeInstanceOf(Buffer)
    expect(result.toString()).toBe('processed-jpeg')
  })

  it('crops to the detected bounding box before resizing, when detectBoundingBox is supplied', async () => {
    const mockImageBuffer = new Uint8Array(8)
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: (name: string) => (name === 'Content-Type' ? 'image/jpeg' : null) },
      body: mockBody(mockImageBuffer),
    }) as unknown as typeof fetch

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

    const { fetchAndProcessProductPhoto } = await import('./imageProcessing.js')
    const detectBoundingBox = vi.fn().mockResolvedValue({ left: 0.25, top: 0.1, width: 0.5, height: 0.8 })
    const result = await fetchAndProcessProductPhoto('https://example.com/bottle.jpg', { detectBoundingBox })

    expect(result.toString()).toBe('processed-jpeg')
    expect(detectBoundingBox).toHaveBeenCalledTimes(1)
    expect(extractSpy).toHaveBeenCalledWith({ left: 250, top: 50, width: 500, height: 400 })
    expect(resizeSpy).toHaveBeenCalledWith(
      expect.objectContaining({ fit: 'contain', background: { r: 0, g: 0, b: 0 } }),
    )
  })

  it('skips the crop and still resizes when detectBoundingBox resolves undefined (no bottle found)', async () => {
    const mockImageBuffer = new Uint8Array(8)
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: (name: string) => (name === 'Content-Type' ? 'image/jpeg' : null) },
      body: mockBody(mockImageBuffer),
    }) as unknown as typeof fetch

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

    const { fetchAndProcessProductPhoto } = await import('./imageProcessing.js')
    const detectBoundingBox = vi.fn().mockResolvedValue(undefined)
    const result = await fetchAndProcessProductPhoto('https://example.com/bottle.jpg', { detectBoundingBox })

    expect(result.toString()).toBe('processed-jpeg')
    expect(extractSpy).not.toHaveBeenCalled()
  })

  it('rejects when the fetch response is not ok', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      headers: { get: () => null },
    }) as unknown as typeof fetch

    const { fetchAndProcessProductPhoto } = await import('./imageProcessing.js')
    await expect(fetchAndProcessProductPhoto('https://example.com/bottle.jpg')).rejects.toThrow()
  })

  it('rejects when Content-Length exceeds the configured max before ever reading the body', async () => {
    const getReaderSpy = vi.fn()
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: {
        get: (name: string) => {
          if (name === 'Content-Type') return 'image/jpeg'
          if (name === 'Content-Length') return '999999999'
          return null
        },
      },
      body: { getReader: getReaderSpy },
    }) as unknown as typeof fetch

    const { fetchAndProcessProductPhoto } = await import('./imageProcessing.js')
    await expect(fetchAndProcessProductPhoto('https://example.com/bottle.jpg')).rejects.toThrow()
    expect(getReaderSpy).not.toHaveBeenCalled()
  })

  // CR-02 (unbounded read): a chunked response with no Content-Length must
  // still be capped — this simulates a body that keeps streaming past the
  // configured max with no Content-Length header ever announcing it.
  it('rejects a body that exceeds the max size while streaming with no Content-Length header', async () => {
    const { PRODUCT_PHOTO_MAX_CONTENT_LENGTH_BYTES } = await import('./imageProcessing.js')
    const bigChunk = new Uint8Array(PRODUCT_PHOTO_MAX_CONTENT_LENGTH_BYTES + 1)
    let delivered = false
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: (name: string) => (name === 'Content-Type' ? 'image/jpeg' : null) },
      body: {
        getReader: () => ({
          read: async () => {
            if (delivered) return { done: true, value: undefined }
            delivered = true
            return { done: false, value: bigChunk }
          },
          cancel: async () => {},
        }),
      },
    }) as unknown as typeof fetch

    const { fetchAndProcessProductPhoto } = await import('./imageProcessing.js')
    await expect(fetchAndProcessProductPhoto('https://example.com/bottle.jpg')).rejects.toThrow()
  })

  it('rejects when the processed output exceeds PRODUCT_PHOTO_MAX_OUTPUT_BYTES', async () => {
    const mockImageBuffer = new Uint8Array(8)
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: (name: string) => (name === 'Content-Type' ? 'image/jpeg' : null) },
      body: mockBody(mockImageBuffer),
    }) as unknown as typeof fetch

    vi.doMock('sharp', () => ({
      default: vi.fn(() => ({
        resize: vi.fn().mockReturnThis(),
        jpeg: vi.fn().mockReturnThis(),
        toBuffer: vi.fn().mockResolvedValue(Buffer.alloc(600_000)),
      })),
    }))

    const { fetchAndProcessProductPhoto } = await import('./imageProcessing.js')
    await expect(fetchAndProcessProductPhoto('https://example.com/bottle.jpg')).rejects.toThrow()
  })

  // Claude's web_search tool returns webpage results, not image search
  // results — productPhotoUrl is very often a retailer PRODUCT PAGE
  // (text/html) rather than a direct image file. A page's og:image meta tag
  // is the standard way sites declare their canonical product photo; this
  // fetches the page, extracts it, and fetches THAT as the real image.
  it('extracts and fetches og:image when productPhotoUrl resolves to an HTML page', async () => {
    const mockImageBuffer = new Uint8Array(8)
    const html =
      '<html><head><meta property="og:title" content="Bottle"><meta property="og:image" content="https://example.com/real-bottle.jpg"></head></html>'
    const fetchSpy = vi.fn().mockImplementation(async (url: string) => {
      if (url === 'https://example.com/product-page') {
        return {
          ok: true,
          status: 200,
          headers: { get: (name: string) => (name === 'Content-Type' ? 'text/html; charset=utf-8' : null) },
          body: mockBody(new TextEncoder().encode(html)),
        }
      }
      if (url === 'https://example.com/real-bottle.jpg') {
        return {
          ok: true,
          status: 200,
          headers: { get: (name: string) => (name === 'Content-Type' ? 'image/jpeg' : null) },
          body: mockBody(mockImageBuffer),
        }
      }
      throw new Error(`unexpected fetch: ${url}`)
    })
    global.fetch = fetchSpy as unknown as typeof fetch

    vi.doMock('sharp', () => ({
      default: vi.fn(() => ({
        resize: vi.fn().mockReturnThis(),
        jpeg: vi.fn().mockReturnThis(),
        toBuffer: vi.fn().mockResolvedValue(Buffer.from('processed-jpeg')),
      })),
    }))

    const { fetchAndProcessProductPhoto } = await import('./imageProcessing.js')
    const result = await fetchAndProcessProductPhoto('https://example.com/product-page')

    expect(result).toBeInstanceOf(Buffer)
    expect(result.toString()).toBe('processed-jpeg')
    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })

  it('resolves a relative og:image URL against the page it was found on', async () => {
    const mockImageBuffer = new Uint8Array(8)
    const html = '<meta property="og:image" content="/images/real-bottle.jpg">'
    const fetchSpy = vi.fn().mockImplementation(async (url: string) => {
      if (url === 'https://example.com/product-page') {
        return {
          ok: true,
          status: 200,
          headers: { get: (name: string) => (name === 'Content-Type' ? 'text/html' : null) },
          body: mockBody(new TextEncoder().encode(html)),
        }
      }
      if (url === 'https://example.com/images/real-bottle.jpg') {
        return {
          ok: true,
          status: 200,
          headers: { get: (name: string) => (name === 'Content-Type' ? 'image/jpeg' : null) },
          body: mockBody(mockImageBuffer),
        }
      }
      throw new Error(`unexpected fetch: ${url}`)
    })
    global.fetch = fetchSpy as unknown as typeof fetch

    vi.doMock('sharp', () => ({
      default: vi.fn(() => ({
        resize: vi.fn().mockReturnThis(),
        jpeg: vi.fn().mockReturnThis(),
        toBuffer: vi.fn().mockResolvedValue(Buffer.from('processed-jpeg')),
      })),
    }))

    const { fetchAndProcessProductPhoto } = await import('./imageProcessing.js')
    const result = await fetchAndProcessProductPhoto('https://example.com/product-page')
    expect(result.toString()).toBe('processed-jpeg')
  })

  it('rejects an HTML page with no og:image/twitter:image meta tag', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: (name: string) => (name === 'Content-Type' ? 'text/html' : null) },
      body: mockBody(new TextEncoder().encode('<html><head><title>No image here</title></head></html>')),
    }) as unknown as typeof fetch

    const { fetchAndProcessProductPhoto } = await import('./imageProcessing.js')
    await expect(fetchAndProcessProductPhoto('https://example.com/product-page')).rejects.toThrow(
      /no og:image/,
    )
  })

  // Bounds the page->image chase to exactly one hop — an og:image that is
  // itself (incorrectly) another HTML page must not be chased further.
  it('does not chase a second HTML hop when the extracted og:image is itself HTML', async () => {
    const fetchSpy = vi.fn().mockImplementation(async (url: string) => {
      if (url === 'https://example.com/product-page') {
        return {
          ok: true,
          status: 200,
          headers: { get: (name: string) => (name === 'Content-Type' ? 'text/html' : null) },
          body: mockBody(
            new TextEncoder().encode('<meta property="og:image" content="https://example.com/another-page">'),
          ),
        }
      }
      if (url === 'https://example.com/another-page') {
        return {
          ok: true,
          status: 200,
          headers: { get: (name: string) => (name === 'Content-Type' ? 'text/html' : null) },
          body: mockBody(new TextEncoder().encode('<html>still not an image</html>')),
        }
      }
      throw new Error(`unexpected fetch: ${url}`)
    })
    global.fetch = fetchSpy as unknown as typeof fetch

    const { fetchAndProcessProductPhoto } = await import('./imageProcessing.js')
    await expect(fetchAndProcessProductPhoto('https://example.com/product-page')).rejects.toThrow(
      /unexpected Content-Type/,
    )
    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })

  // CR-02 (redirect bypass): a URL that passes the initial check must not
  // be allowed to 30x-redirect to an internal address unchecked.
  it('rejects a redirect Location that points at a private/loopback address', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: false,
      status: 302,
      headers: { get: (name: string) => (name === 'Location' ? 'http://169.254.169.254/latest/meta-data' : null) },
    })
    global.fetch = fetchSpy as unknown as typeof fetch

    const { fetchAndProcessProductPhoto } = await import('./imageProcessing.js')
    await expect(fetchAndProcessProductPhoto('https://example.com/redirect')).rejects.toThrow()
    // Only the first hop should ever be attempted — the redirect target
    // must be rejected by the static check before a second fetch call.
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })
})

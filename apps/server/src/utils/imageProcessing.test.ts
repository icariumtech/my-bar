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

  it('fetches, blurs, and recompresses a valid photo URL into a Buffer', async () => {
    const mockImageBuffer = new Uint8Array(8)
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => null },
      body: mockBody(mockImageBuffer),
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
      headers: { get: (name: string) => (name === 'Content-Length' ? '999999999' : null) },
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
      headers: { get: () => null },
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
      headers: { get: () => null },
      body: mockBody(mockImageBuffer),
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

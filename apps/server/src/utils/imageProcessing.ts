import sharp from 'sharp'

// T-08-01 (SSRF)/T-08-02 (storage bloat): the server-side analog to
// apps/barback/src/utils/imageConversion.ts (08-PATTERNS.md role-match) —
// this is the first outbound fetch in this codebase to a URL that could
// theoretically be influenced by web search results (a Claude-reported
// productPhotoUrl), so it gets the same defense-in-depth treatment as any
// other untrusted input.
export const PRODUCT_PHOTO_FETCH_TIMEOUT_MS = 5000
export const PRODUCT_PHOTO_MAX_CONTENT_LENGTH_BYTES = 10_000_000
export const PRODUCT_PHOTO_MAX_OUTPUT_BYTES = 500_000
export const PRODUCT_PHOTO_BLUR_SIGMA = 10
export const PRODUCT_PHOTO_JPEG_QUALITY = 80

const PRIVATE_HOSTNAME_PREFIXES = ['10.', '172.16.', '172.17.', '172.18.', '172.19.', '172.20.',
  '172.21.', '172.22.', '172.23.', '172.24.', '172.25.', '172.26.', '172.27.', '172.28.',
  '172.29.', '172.30.', '172.31.', '192.168.', '169.254.']

// T-08-01: rejects non-http(s) schemes and localhost/private/link-local
// IP-literal hosts before any fetch is ever attempted — the SSRF mitigation
// runs synchronously, ahead of the network call, not as an after-the-fact
// response check.
export function isFetchableProductPhotoUrl(url: string): boolean {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return false
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false
  }

  const hostname = parsed.hostname.toLowerCase()
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return false
  }
  if (PRIVATE_HOSTNAME_PREFIXES.some((prefix) => hostname.startsWith(prefix))) {
    return false
  }

  return true
}

// Never catches its own errors internally — the caller (bottles.ts's
// extractBottleViaVisionAndWeb) decides whether to degrade (D-03), mirroring
// imageConversion.ts's "throws, caller degrades" split (08-PATTERNS.md).
export async function fetchAndProcessProductPhoto(photoUrl: string): Promise<Buffer> {
  if (!isFetchableProductPhotoUrl(photoUrl)) {
    throw new Error('Refusing to fetch product photo: URL failed isFetchableProductPhotoUrl check')
  }

  const response = await fetch(photoUrl, {
    signal: AbortSignal.timeout(PRODUCT_PHOTO_FETCH_TIMEOUT_MS),
  })

  if (!response.ok) {
    throw new Error('Product photo fetch failed: non-OK response')
  }

  const contentLength = response.headers.get('Content-Length')
  if (contentLength !== null && Number(contentLength) > PRODUCT_PHOTO_MAX_CONTENT_LENGTH_BYTES) {
    throw new Error('Product photo fetch rejected: Content-Length exceeds max')
  }

  const imageBuffer = await response.arrayBuffer()

  // D-05: blur + recompress before this ever leaves the server — the
  // owner's own scan snapshot is never stored (unchanged from Phase 6); a
  // fetched product photo is deliberately degraded, not a sharp original.
  const processed = await sharp(Buffer.from(imageBuffer))
    .blur(PRODUCT_PHOTO_BLUR_SIGMA)
    .jpeg({ quality: PRODUCT_PHOTO_JPEG_QUALITY, progressive: true })
    .toBuffer()

  if (processed.length > PRODUCT_PHOTO_MAX_OUTPUT_BYTES) {
    throw new Error('Product photo processing rejected: output exceeds max size')
  }

  return processed
}

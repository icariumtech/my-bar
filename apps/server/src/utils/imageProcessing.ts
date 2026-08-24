import { promises as dns } from 'node:dns'
import { isIP } from 'node:net'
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
export const PRODUCT_PHOTO_JPEG_QUALITY = 85
// Every stored photo is normalized to the same square canvas regardless of
// the source image's size/aspect ratio, so the thumbnail (IngredientRow) and
// detail view (IngredientDetailView) are always working from consistent
// source material — resized with `fit: 'contain'` (preserves aspect ratio,
// never distorts) onto a black-padded PRODUCT_PHOTO_MAX_DIMENSION_PX square.
export const PRODUCT_PHOTO_MAX_DIMENSION_PX = 1024
const PRODUCT_PHOTO_MAX_REDIRECTS = 5
// Claude's web_search tool returns webpage results, not direct image URLs —
// the model's `productPhotoUrl` guess is very often a retailer PRODUCT PAGE
// (text/html), not an image file. Rather than silently failing (the only
// prior behavior), extract the page's og:image/twitter:image meta tag — the
// standard way retailer/brand sites declare their canonical product photo —
// and fetch THAT as the real image. Capped to exactly one page->image hop
// (no further HTML-to-HTML chasing) to keep this bounded.
const PRODUCT_PHOTO_HTML_MAX_BYTES = 2_000_000

// CR-02: full RFC1918 + loopback + CGNAT ranges, checked against the parsed
// dotted-quad octets rather than string prefixes — the old prefix-list only
// blocked the literal string '127.0.0.1', missing the rest of 127.0.0.0/8
// (e.g. 127.0.0.2, 127.1), 0.0.0.0, and CGNAT 100.64.0.0/10.
function isPrivateOrLoopbackIPv4(octets: number[]): boolean {
  const [a, b] = octets
  if (a === 127) return true // 127.0.0.0/8 (loopback)
  if (a === 0) return true // 0.0.0.0/8 ("this network")
  if (a === 10) return true // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true // 100.64.0.0/10 (CGNAT)
  if (a === 172 && b >= 16 && b <= 31) return true // 172.16.0.0/12
  if (a === 192 && b === 168) return true // 192.168.0.0/16
  if (a === 169 && b === 254) return true // 169.254.0.0/16 (link-local)
  return false
}

function parseIPv4(ip: string): number[] | null {
  const parts = ip.split('.')
  if (parts.length !== 4) return null
  const octets = parts.map(Number)
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null
  return octets
}

// CR-02: expands a (possibly `::`-compressed) IPv6 literal into its 8
// hextets so the loopback/unique-local/link-local/mapped checks below can
// operate on the numeric value rather than a string prefix — `::1`,
// `0:0:0:0:0:0:0:1`, and any other equivalent spelling all normalize to the
// same 8-hextet form.
function expandIPv6(address: string): number[] | null {
  const bare = address.split('%')[0] // strip a zone id, e.g. `fe80::1%eth0`
  let addr = bare
  if (addr.includes('::')) {
    const doubleColonCount = (addr.match(/::/g) ?? []).length
    if (doubleColonCount > 1) return null
    const [head, tail] = addr.split('::')
    const headParts = head ? head.split(':') : []
    const tailParts = tail ? tail.split(':') : []
    const missing = 8 - headParts.length - tailParts.length
    if (missing < 0) return null
    addr = [...headParts, ...Array(missing).fill('0'), ...tailParts].join(':')
  }
  const parts = addr.split(':')
  if (parts.length !== 8) return null
  const values = parts.map((part) => parseInt(part, 16))
  return values.some((v) => Number.isNaN(v) || v < 0 || v > 0xffff) ? null : values
}

// CR-02: covers IPv6 loopback (`::1`), unique-local (`fc00::/7`), link-local
// (`fe80::/10`), and IPv4-mapped/compatible forms (`::ffff:127.0.0.1`,
// `::ffff:7f00:1`, `::127.0.0.1`) by decoding the embedded IPv4 address and
// re-checking it against the IPv4 ranges above. Malformed input fails
// closed (treated as private/unfetchable) rather than being let through.
function isPrivateOrLoopbackIPv6(address: string): boolean {
  const hextets = expandIPv6(address)
  if (!hextets) return true

  const [h0, h1, h2, h3, h4, h5, h6, h7] = hextets

  if (hextets.every((v) => v === 0)) return true // `::` unspecified — not routable
  if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0 && h6 === 0 && h7 === 1) {
    return true // `::1` loopback
  }
  if ((h0 & 0xfe00) === 0xfc00) return true // fc00::/7 unique-local
  if ((h0 & 0xffc0) === 0xfe80) return true // fe80::/10 link-local

  // IPv4-mapped (`::ffff:a.b.c.d`) or IPv4-compatible (`::a.b.c.d`).
  if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0 && (h5 === 0 || h5 === 0xffff)) {
    const octets = [(h6 >> 8) & 0xff, h6 & 0xff, (h7 >> 8) & 0xff, h7 & 0xff]
    return isPrivateOrLoopbackIPv4(octets)
  }

  return false
}

// CR-02: single entry point for "is this literal IP address private,
// loopback, link-local, or otherwise non-routable" — used both for
// IP-literal hostnames in the URL itself, and for every address a hostname
// resolves to at fetch time (the DNS-rebinding check).
function isPrivateOrLoopbackAddress(address: string): boolean {
  const bare = address.split('%')[0]
  const family = isIP(bare)
  if (family === 4) {
    const octets = parseIPv4(bare)
    return octets ? isPrivateOrLoopbackIPv4(octets) : true
  }
  if (family === 6) {
    return isPrivateOrLoopbackIPv6(bare)
  }
  return false // not an IP literal (a hostname) — caller must resolve + recheck
}

function stripBrackets(hostname: string): string {
  return hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname
}

// T-08-01: rejects non-http(s) schemes and localhost/private/link-local
// IP-literal hosts before any fetch is ever attempted — the SSRF mitigation
// runs synchronously, ahead of the network call, not as an after-the-fact
// response check. This is the first (string-only) layer of defense; a
// hostname that isn't an IP literal is re-validated against its *resolved*
// address in `assertResolvesToPublicAddress` below, since this check alone
// cannot catch DNS rebinding.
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

  const hostname = stripBrackets(parsed.hostname.toLowerCase())
  if (hostname === 'localhost') {
    return false
  }
  if (isPrivateOrLoopbackAddress(hostname)) {
    return false
  }

  return true
}

// CR-02 (DNS rebinding): resolves the hostname and validates every returned
// address, not just the string in the URL — closes the gap where a
// hostname passes the string check above but resolves (at fetch time,
// potentially after Claude's web-search snapshot) to an internal address.
// A no-op for IP-literal hosts, which `isFetchableProductPhotoUrl` already
// validated directly.
async function assertResolvesToPublicAddress(hostname: string): Promise<void> {
  const bare = stripBrackets(hostname.toLowerCase())
  if (isIP(bare)) {
    return
  }

  let addresses: { address: string }[]
  try {
    addresses = await dns.lookup(bare, { all: true })
  } catch {
    throw new Error('Product photo fetch rejected: DNS resolution failed')
  }

  if (addresses.length === 0 || addresses.some((a) => isPrivateOrLoopbackAddress(a.address))) {
    throw new Error('Product photo fetch rejected: resolved to a non-routable address')
  }
}

// CR-02 (redirect bypass): `fetch`'s default `redirect: 'follow'` would
// let a URL that passes the initial checks 30x-redirect to an internal
// address with no re-validation. This fetches with `redirect: 'manual'`
// and re-runs the full SSRF check (scheme/hostname allowlist + DNS
// resolution) against each `Location` target before following it, up to a
// bounded number of hops.
async function fetchWithRevalidatedRedirects(initialUrl: string): Promise<Response> {
  let currentUrl = initialUrl

  for (let hop = 0; hop <= PRODUCT_PHOTO_MAX_REDIRECTS; hop++) {
    if (!isFetchableProductPhotoUrl(currentUrl)) {
      throw new Error('Refusing to fetch product photo: URL failed isFetchableProductPhotoUrl check')
    }
    const parsed = new URL(currentUrl)
    await assertResolvesToPublicAddress(parsed.hostname)

    const response = await fetch(currentUrl, {
      signal: AbortSignal.timeout(PRODUCT_PHOTO_FETCH_TIMEOUT_MS),
      redirect: 'manual',
      // Node's fetch sends no User-Agent by default, which some retailer
      // sites' bot-detection treats as automated traffic and rejects
      // outright — a plain browser-like UA is enough for most sites (not
      // ones behind more aggressive bot protection, which no header alone
      // gets past; that's an expected, not a fixed, limitation).
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      },
    })

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('Location')
      if (!location) {
        throw new Error('Product photo fetch rejected: redirect with no Location header')
      }
      currentUrl = new URL(location, currentUrl).toString()
      continue
    }

    return response
  }

  throw new Error('Product photo fetch rejected: too many redirects')
}

// CR-02 (unbounded read): the previous implementation only capped the size
// of a response that advertised a `Content-Length` header — a chunked
// response with no `Content-Length` skipped the guard entirely and
// `response.arrayBuffer()` would buffer an arbitrarily large body into
// memory. This streams the body and aborts as soon as the running total
// exceeds the cap, regardless of whether `Content-Length` was present.
async function readBodyWithSizeCap(response: Response, maxBytes: number): Promise<Buffer> {
  const body = response.body
  if (!body) {
    // No readable stream exposed (unusual for a real fetch Response, but
    // possible for a minimal test double) — fall back to a single read,
    // still enforcing the cap on the result.
    const buffer = await response.arrayBuffer()
    if (buffer.byteLength > maxBytes) {
      throw new Error('Product photo fetch rejected: body exceeds max size')
    }
    return Buffer.from(buffer)
  }

  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0

  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (value) {
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel()
        throw new Error('Product photo fetch rejected: body exceeds max size while streaming')
      }
      chunks.push(value)
    }
  }

  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)))
}

// Attribute-order-agnostic <meta> match — real-world pages write
// `<meta property="og:image" content="...">` and
// `<meta content="..." property="og:image">` both, plus single/double
// quotes. Deliberately a regex, not a full HTML parser: this codebase has
// no HTML-parsing dependency, and a targeted meta-tag scan is sufficient
// for the standard, well-established og:image/twitter:image convention
// without taking on a new dependency for one narrow extraction.
function extractOgImageUrl(html: string): string | undefined {
  const metaTags = html.match(/<meta\s+[^>]*>/gi) ?? []
  for (const tag of metaTags) {
    const isProductImageTag = /(?:property|name)\s*=\s*["'](?:og:image(?::secure_url)?|twitter:image)["']/i.test(
      tag,
    )
    if (!isProductImageTag) continue
    const contentMatch = tag.match(/content\s*=\s*["']([^"']*)["']/i)
    if (contentMatch && contentMatch[1]) {
      return contentMatch[1]
    }
  }
  return undefined
}

// Fractional (0-1) crop region around the product/bottle within the fetched
// photo, as detected by an AI vision call the caller supplies — this module
// has no Anthropic dependency of its own (bottles.ts owns that), so the
// detection step is injected as a callback rather than called directly here.
export interface ProductPhotoBoundingBox {
  left: number
  top: number
  width: number
  height: number
}

export interface FetchAndProcessProductPhotoOptions {
  allowPageFallback?: boolean
  detectBoundingBox?: (imageBuffer: Buffer) => Promise<ProductPhotoBoundingBox | undefined>
}

const clampFraction = (n: number): number => Math.min(1, Math.max(0, n))

// Never catches its own errors internally — the caller (bottles.ts's
// extractBottleViaVisionAndWeb) decides whether to degrade (D-03), mirroring
// imageConversion.ts's "throws, caller degrades" split (08-PATTERNS.md).
// allowPageFallback bounds the "page -> og:image -> image" chase to exactly
// one hop: the recursive call for the extracted og:image URL passes false,
// so a page whose own og:image is (incorrectly) another HTML page fails
// instead of chasing further.
export async function fetchAndProcessProductPhoto(
  photoUrl: string,
  options: FetchAndProcessProductPhotoOptions = {},
): Promise<Buffer> {
  const { allowPageFallback = true, detectBoundingBox } = options

  if (!isFetchableProductPhotoUrl(photoUrl)) {
    throw new Error('Refusing to fetch product photo: URL failed isFetchableProductPhotoUrl check')
  }

  const response = await fetchWithRevalidatedRedirects(photoUrl)

  if (!response.ok) {
    throw new Error('Product photo fetch failed: non-OK response')
  }

  const contentType = response.headers.get('Content-Type') ?? ''

  // Claude's web_search tool returns webpage results, not image search
  // results — productPhotoUrl is frequently a retailer product PAGE rather
  // than a direct image file. Extract the page's declared product image
  // (og:image/twitter:image) and fetch that instead of failing outright.
  if (!contentType.startsWith('image/')) {
    if (!allowPageFallback || !contentType.startsWith('text/html')) {
      throw new Error(`Product photo fetch rejected: unexpected Content-Type "${contentType}"`)
    }

    const htmlBuffer = await readBodyWithSizeCap(response, PRODUCT_PHOTO_HTML_MAX_BYTES)
    const ogImageUrl = extractOgImageUrl(htmlBuffer.toString('utf-8'))
    if (!ogImageUrl) {
      throw new Error('Product photo fetch rejected: page has no og:image/twitter:image meta tag')
    }

    // Resolve a relative og:image URL (e.g. "/images/product.jpg") against
    // the page it was found on.
    const resolvedImageUrl = new URL(ogImageUrl, photoUrl).toString()
    return fetchAndProcessProductPhoto(resolvedImageUrl, { allowPageFallback: false, detectBoundingBox })
  }

  const contentLength = response.headers.get('Content-Length')
  if (contentLength !== null && Number(contentLength) > PRODUCT_PHOTO_MAX_CONTENT_LENGTH_BYTES) {
    throw new Error('Product photo fetch rejected: Content-Length exceeds max')
  }

  const imageBuffer = await readBodyWithSizeCap(response, PRODUCT_PHOTO_MAX_CONTENT_LENGTH_BYTES)

  let pipeline = sharp(imageBuffer)

  // Owner-requested: rather than a plain resize, an AI pass detects the
  // bottle's bounding box in the raw fetched photo so the crop keeps the
  // product filling as much of the frame as possible (best-effort — a
  // detection failure or "no box" result just skips the crop and falls
  // through to the plain resize+pad below, never blocks the photo).
  if (detectBoundingBox) {
    const boundingBox = await detectBoundingBox(imageBuffer)
    if (boundingBox) {
      const metadata = await sharp(imageBuffer).metadata()
      const { width, height } = metadata
      if (width && height) {
        const left = Math.round(clampFraction(boundingBox.left) * width)
        const top = Math.round(clampFraction(boundingBox.top) * height)
        const cropWidth = Math.min(
          Math.round(clampFraction(boundingBox.width) * width),
          width - left,
        )
        const cropHeight = Math.min(
          Math.round(clampFraction(boundingBox.height) * height),
          height - top,
        )
        if (cropWidth > 0 && cropHeight > 0) {
          pipeline = pipeline.extract({ left, top, width: cropWidth, height: cropHeight })
        }
      }
    }
  }

  // D-05: normalize + recompress before this ever leaves the server — the
  // owner's own scan snapshot is never stored (unchanged from Phase 6). An
  // earlier version of this blurred the whole image (not just the
  // background), which just made every stored photo look smeared — dropped
  // in favor of a crop (above, when detected) + aspect-preserving resize
  // onto a fixed black-padded canvas, so every stored photo is the same
  // shape for the thumbnail and detail view regardless of source aspect
  // ratio, without ever stretching or forcing a lossy crop.
  const processed = await pipeline
    .resize({
      width: PRODUCT_PHOTO_MAX_DIMENSION_PX,
      height: PRODUCT_PHOTO_MAX_DIMENSION_PX,
      fit: 'contain',
      background: { r: 0, g: 0, b: 0 },
    })
    .jpeg({ quality: PRODUCT_PHOTO_JPEG_QUALITY, progressive: true })
    .toBuffer()

  if (processed.length > PRODUCT_PHOTO_MAX_OUTPUT_BYTES) {
    throw new Error('Product photo processing rejected: output exceeds max size')
  }

  return processed
}

import { resolve4, resolve6 } from 'node:dns/promises'

// T-07-01/T-07-02 (07-01-PLAN.md threat model): the owner-supplied recipe
// URL crosses into server-side network code that fetches on the server's
// own behalf — a classic SSRF surface. Every constant/function below exists
// to make that fetch safe: reject private/reserved/metadata targets before
// ever connecting, bound how long a hung request can block, and re-validate
// every redirect hop rather than trusting the original hostname's
// resolution for a request that ends up somewhere else entirely.

export const REDIRECT_HOP_LIMIT = 5
export const FETCH_TIMEOUT_MS = 10_000
export const MAX_RESPONSE_BYTES = 5_000_000

const IPV4_PATTERN = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/
const IPV4_MAPPED_IPV6_PATTERN = /^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i

function isPrivateOrReservedIpv4(ip: string): boolean {
  const match = ip.match(IPV4_PATTERN)
  if (!match) return false
  const a = Number(match[1])
  const b = Number(match[2])

  if (a === 10) return true // 10.0.0.0/8
  if (a === 172 && b >= 16 && b <= 31) return true // 172.16.0.0/12
  if (a === 192 && b === 168) return true // 192.168.0.0/16
  if (a === 127) return true // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true // 169.254.0.0/16 (link-local + cloud metadata 169.254.169.254)
  if (a === 0) return true // 0.0.0.0/8 "this network"
  if (ip === '255.255.255.255') return true // broadcast

  return false
}

/**
 * Pure range-check, no I/O. Handles IPv4 (RFC1918 + loopback + link-local/
 * metadata + this-network + broadcast) and IPv6 (::1 loopback, fc00::/7
 * unique-local, fe80::/10 link-local, and ::ffff:-mapped IPv4 addresses,
 * recursively unwrapped to the IPv4 check above — CVE-2026-44232 showed an
 * IPv6-mapped-IPv4 bypass is a documented, exploited SSRF vector when this
 * unwrap step is skipped).
 */
export function isPrivateOrReservedIp(ip: string): boolean {
  const mapped = ip.match(IPV4_MAPPED_IPV6_PATTERN)
  if (mapped) {
    return isPrivateOrReservedIpv4(mapped[1])
  }

  if (IPV4_PATTERN.test(ip)) {
    return isPrivateOrReservedIpv4(ip)
  }

  const normalized = ip.toLowerCase()
  if (normalized === '::1' || normalized === '0:0:0:0:0:0:0:1') return true
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true // fc00::/7
  if (/^fe[89ab]/.test(normalized)) return true // fe80::/10

  return false
}

/**
 * Resolves `hostname` to every A/AAAA record it has and reports whether ANY
 * of them is private/reserved. An unresolvable hostname is treated as
 * unsafe (`true`) — this function never lets a DNS failure fall through to
 * "assume public and fetch anyway".
 */
export async function resolveHostIsPrivate(hostname: string): Promise<boolean> {
  const [v4Result, v6Result] = await Promise.allSettled([resolve4(hostname), resolve6(hostname)])

  const addresses: string[] = []
  if (v4Result.status === 'fulfilled') addresses.push(...v4Result.value)
  if (v6Result.status === 'fulfilled') addresses.push(...v6Result.value)

  if (addresses.length === 0) {
    // Neither lookup resolved anything — never fetch on a DNS failure.
    return true
  }

  return addresses.some((addr) => isPrivateOrReservedIp(addr))
}

/**
 * SSRF-safe fetch: parses the URL, rejects non-http(s) schemes, resolves and
 * checks the hostname before ever connecting, then fetches with a bounded
 * timeout using `redirect: 'manual'` so every 3xx response is inspected
 * (never auto-followed by the runtime's own fetch implementation).
 *
 * Redirects are followed manually, recursively, via `hopsRemaining`
 * (defaults to `REDIRECT_HOP_LIMIT`, decremented on every hop) — critically,
 * each recursive call re-runs the FULL validation (URL parse, scheme check,
 * `resolveHostIsPrivate`) against the redirect target, never trusting the
 * original hostname's resolution for a request that ends up somewhere else
 * entirely (T-07-01). `hopsRemaining <= 0` refuses before ever issuing that
 * next fetch — a chain longer than `REDIRECT_HOP_LIMIT` hops is rejected
 * without ever reaching its final hop.
 *
 * The response body is read incrementally via `response.body.getReader()`
 * and decoded as it arrives; the moment the running byte count exceeds
 * `MAX_RESPONSE_BYTES` the reader is cancelled and `undefined` is returned —
 * the oversized remainder is never buffered, decoded, or read (T-07-02).
 */
export async function fetchUrlSafe(
  urlString: string,
  logger?: { warn: (obj: unknown, msg?: string) => void },
  hopsRemaining: number = REDIRECT_HOP_LIMIT,
): Promise<string | undefined> {
  if (hopsRemaining <= 0) {
    logger?.warn({ urlString }, 'Redirect hop limit exceeded fetching URL for recipe extraction')
    return undefined
  }

  let url: URL
  try {
    url = new URL(urlString)
  } catch (err) {
    logger?.warn({ err, urlString }, 'Invalid URL provided for recipe extraction')
    return undefined
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    logger?.warn({ urlString, protocol: url.protocol }, 'Rejected non-http(s) URL scheme for recipe extraction')
    return undefined
  }

  const isPrivate = await resolveHostIsPrivate(url.hostname)
  if (isPrivate) {
    logger?.warn({ hostname: url.hostname }, 'Rejected private/reserved/unresolvable host for recipe extraction')
    return undefined
  }

  let response: Response
  try {
    response = await fetch(url, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      redirect: 'manual',
    })
  } catch (err) {
    logger?.warn({ err, urlString }, 'Failed to fetch URL for recipe extraction')
    return undefined
  }

  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get('location')
    if (!location) {
      logger?.warn({ urlString, status: response.status }, 'Redirect response missing Location header')
      return undefined
    }

    let redirectUrl: URL
    try {
      redirectUrl = new URL(location, url)
    } catch (err) {
      logger?.warn({ err, location }, 'Invalid redirect Location header')
      return undefined
    }

    // Recurses through the SAME full validation path above — the redirect
    // target's own hostname is resolved and checked fresh, never inheriting
    // the original hostname's "public" verdict.
    return fetchUrlSafe(redirectUrl.toString(), logger, hopsRemaining - 1)
  }

  if (!response.ok) {
    logger?.warn({ status: response.status, urlString }, 'Non-2xx response fetching URL for recipe extraction')
    return undefined
  }

  const reader = response.body?.getReader()
  if (!reader) {
    return ''
  }

  const decoder = new TextDecoder()
  let text = ''
  let totalBytes = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      totalBytes += value.byteLength
      if (totalBytes > MAX_RESPONSE_BYTES) {
        await reader.cancel()
        logger?.warn({ urlString, totalBytes }, 'Response exceeded max size fetching URL for recipe extraction')
        return undefined
      }

      text += decoder.decode(value, { stream: true })
    }
  } catch (err) {
    logger?.warn({ err, urlString }, 'Failed reading response body fetching URL for recipe extraction')
    return undefined
  }

  text += decoder.decode()
  return text
}

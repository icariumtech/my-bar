import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resolve4, resolve6 } from 'node:dns/promises'
import {
  fetchUrlSafe,
  isPrivateOrReservedIp,
  MAX_RESPONSE_BYTES,
  REDIRECT_HOP_LIMIT,
  resolveHostIsPrivate,
} from './ssrfValidation.js'

vi.mock('node:dns/promises', () => ({
  resolve4: vi.fn(),
  resolve6: vi.fn(),
}))

describe('isPrivateOrReservedIp', () => {
  it.each([
    ['10.0.0.5', true, '10.0.0.0/8'],
    ['172.16.0.1', true, '172.16.0.0/12 lower bound'],
    ['172.31.255.255', true, '172.16.0.0/12 upper bound'],
    ['172.32.0.1', false, 'just outside 172.16.0.0/12'],
    ['192.168.1.1', true, '192.168.0.0/16'],
    ['127.0.0.1', true, '127.0.0.0/8 loopback'],
    ['169.254.169.254', true, 'cloud metadata endpoint'],
    ['169.254.1.1', true, '169.254.0.0/16 link-local'],
    ['0.0.0.5', true, '0.0.0.0/8 this-network'],
    ['255.255.255.255', true, 'broadcast'],
    ['93.184.216.34', false, 'a real public IPv4'],
    ['8.8.8.8', false, 'a real public IPv4 (Google DNS)'],
  ])('%s -> %s (%s)', (ip, expected) => {
    expect(isPrivateOrReservedIp(ip)).toBe(expected)
  })

  it.each([
    ['::1', true, 'IPv6 loopback'],
    ['fc00::1', true, 'fc00::/7 unique-local (fc)'],
    ['fd12:3456::1', true, 'fc00::/7 unique-local (fd)'],
    ['fe80::1', true, 'fe80::/10 link-local'],
    ['::ffff:127.0.0.1', true, '::ffff:-mapped loopback'],
    ['::ffff:10.0.0.5', true, '::ffff:-mapped RFC1918'],
    ['::ffff:93.184.216.34', false, '::ffff:-mapped public IPv4'],
    ['2606:4700:4700::1111', false, 'a real public IPv6'],
  ])('%s -> %s (%s)', (ip, expected) => {
    expect(isPrivateOrReservedIp(ip)).toBe(expected)
  })
})

describe('resolveHostIsPrivate', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('returns true when a resolved A record is private', async () => {
    vi.mocked(resolve4).mockResolvedValue(['10.0.0.5'])
    vi.mocked(resolve6).mockRejectedValue(new Error('no AAAA record'))

    await expect(resolveHostIsPrivate('internal.example.test')).resolves.toBe(true)
  })

  it('returns false when every resolved address is public', async () => {
    vi.mocked(resolve4).mockResolvedValue(['93.184.216.34'])
    vi.mocked(resolve6).mockRejectedValue(new Error('no AAAA record'))

    await expect(resolveHostIsPrivate('example-recipes.test')).resolves.toBe(false)
  })

  it('treats an unresolvable hostname as unsafe (never fetches on a DNS failure)', async () => {
    vi.mocked(resolve4).mockRejectedValue(new Error('ENOTFOUND'))
    vi.mocked(resolve6).mockRejectedValue(new Error('ENOTFOUND'))

    await expect(resolveHostIsPrivate('does-not-exist.test')).resolves.toBe(true)
  })
})

describe('fetchUrlSafe', () => {
  beforeEach(() => {
    vi.mocked(resolve4).mockReset()
    vi.mocked(resolve6).mockReset()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  function mockDns(byHostname: Record<string, string[]>) {
    vi.mocked(resolve4).mockImplementation(async (hostname: string) => {
      const addrs = byHostname[hostname]
      if (!addrs) throw new Error(`ENOTFOUND ${hostname}`)
      return addrs
    })
    vi.mocked(resolve6).mockRejectedValue(new Error('no AAAA record'))
  }

  it('re-validates a redirect target and rejects it when it resolves to a private IP', async () => {
    mockDns({
      'public-host.test': ['93.184.216.34'],
      'internal-host.test': ['10.0.0.5'],
    })

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(null, {
        status: 301,
        headers: { location: 'https://internal-host.test/secret' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const result = await fetchUrlSafe('https://public-host.test/recipe')

    expect(result).toBeUndefined()
    // Exactly one fetch happened (the redirect itself) — the private
    // redirect target was rejected by resolveHostIsPrivate before any
    // second fetch call.
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('rejects a redirect chain longer than REDIRECT_HOP_LIMIT before the final hop is ever fetched', async () => {
    // Every hostname in the chain resolves to a public IP — only the hop
    // count itself should cause the rejection.
    mockDns({
      'hop0.test': ['93.184.216.1'],
      'hop1.test': ['93.184.216.2'],
      'hop2.test': ['93.184.216.3'],
      'hop3.test': ['93.184.216.4'],
      'hop4.test': ['93.184.216.5'],
      'hop5.test': ['93.184.216.6'],
      'hop6.test': ['93.184.216.7'],
    })

    // A chain of 6 redirects: hop0 -> hop1 -> ... -> hop6 -> (would resolve,
    // but must never be fetched).
    const fetchMock = vi.fn().mockImplementation(async (input: URL | string) => {
      const url = typeof input === 'string' ? input : input.toString()
      const match = url.match(/hop(\d)\.test/)
      const hop = match ? Number(match[1]) : -1
      if (hop >= 6) {
        throw new Error('should never fetch the 6th redirect target')
      }
      return new Response(null, {
        status: 302,
        headers: { location: `https://hop${hop + 1}.test/` },
      })
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await fetchUrlSafe('https://hop0.test/')

    expect(result).toBeUndefined()
    // REDIRECT_HOP_LIMIT (5) total fetches happen (hop0..hop4 responses,
    // each redirecting onward) — the 6th (which would fetch hop5's target,
    // hop6) never happens.
    expect(fetchMock).toHaveBeenCalledTimes(REDIRECT_HOP_LIMIT)
  })

  it('cancels the reader and returns undefined once the response exceeds MAX_RESPONSE_BYTES, without ever buffering the full body', async () => {
    mockDns({ 'big-response.test': ['93.184.216.34'] })

    const chunkSize = 1_000_000
    const totalChunksAvailable = 20
    let chunksProduced = 0
    let cancelled = false

    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (cancelled || chunksProduced >= totalChunksAvailable) {
          controller.close()
          return
        }
        chunksProduced += 1
        controller.enqueue(new Uint8Array(chunkSize).fill(97))
      },
      cancel() {
        cancelled = true
      },
    })

    const fetchMock = vi.fn().mockResolvedValue(new Response(stream, { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await fetchUrlSafe('https://big-response.test/huge-page')

    expect(result).toBeUndefined()
    expect(cancelled).toBe(true)
    // MAX_RESPONSE_BYTES (5_000_000) / chunkSize (1_000_000) = 5 chunks
    // fully accepted, the 6th pushes the running total over the limit and
    // triggers cancellation — the remaining 14 available chunks are never
    // produced/read.
    expect(chunksProduced).toBeLessThan(totalChunksAvailable)
    expect(chunksProduced * chunkSize).toBeGreaterThan(MAX_RESPONSE_BYTES)
  })
})

import { JSDOM } from 'jsdom'
import { Readability } from '@mozilla/readability'

// Readability.parse() only returns `null` when the document body is
// genuinely empty — for any non-empty body (confirmed against a real
// nav-only fixture: a handful of link labels with no article markup) it
// still falls back to returning WHATEVER text it found, however trivial.
// This minimum-length guard is what actually makes a "no article-like
// content" page (07-01-PLAN.md Task 3's behavior) degrade to `undefined`
// rather than a near-empty string of nav-link labels — chosen well below
// any real recipe's extracted length (the shortest realistic recipe article
// text easily clears several hundred characters) and well above a page's
// worth of nav-link labels alone.
const MIN_ARTICLE_TEXT_LENGTH = 200

// Regression fix for youtube-url-import-fails (.planning/debug/resolved/):
// YouTube watch pages are heavily client-hydrated — Readability finds no
// article-shaped visible text on them at all (only nav/player chrome), so a
// recipe living in the video description was never reachable via the
// Readability-only path below. YouTube embeds the full description as a JSON
// literal (`videoDetails.shortDescription`) inside a `var
// ytInitialPlayerResponse = {...};` <script> tag for client hydration — this
// IS present in the same already-fetched HTML, just not as DOM text content.
const YOUTUBE_HOSTNAMES = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'www.youtu.be',
])

/**
 * Returns true if `urlString`'s hostname is a known YouTube host. Never
 * throws — an unparseable URL string is treated as "not YouTube" (the
 * Readability path is always a safe fallback).
 */
export function isYouTubeUrl(urlString: string): boolean {
  try {
    return YOUTUBE_HOSTNAMES.has(new URL(urlString).hostname.toLowerCase())
  } catch {
    return false
  }
}

const YT_PLAYER_RESPONSE_MARKER = 'ytInitialPlayerResponse'

/**
 * Scans forward from `startIndex` (which must point at an opening `{`) and
 * returns the index of its matching closing `}`, tracking JSON string state
 * (quotes and backslash-escapes) so braces/semicolons inside quoted string
 * values never affect the depth count. This is deliberately NOT a regex or a
 * split-on-`;`/`}` approach — a video description can itself contain literal
 * `{`, `}`, and `;` characters that would truncate a naive text search early.
 * Returns -1 if no match is found before the end of the string.
 */
function findMatchingBraceEnd(text: string, startIndex: number): number {
  let depth = 0
  let inString = false
  let escaped = false

  for (let i = startIndex; i < text.length; i++) {
    const char = text[i]

    if (inString) {
      if (escaped) {
        escaped = false
      } else if (char === '\\') {
        escaped = true
      } else if (char === '"') {
        inString = false
      }
      continue
    }

    if (char === '"') {
      inString = true
    } else if (char === '{') {
      depth++
    } else if (char === '}') {
      depth--
      if (depth === 0) return i
    }
  }

  return -1
}

/**
 * Extracts the video description from a YouTube watch page's already-fetched
 * HTML by locating and JSON-parsing the `ytInitialPlayerResponse` object
 * literal (see module-level comment above) and reading
 * `videoDetails.shortDescription`. Never throws — any missing marker, parse
 * failure, or missing/empty field degrades to `undefined`, letting the
 * caller fall back to Readability.
 */
export function extractYouTubeDescription(html: string): string | undefined {
  try {
    const markerIndex = html.indexOf(YT_PLAYER_RESPONSE_MARKER)
    if (markerIndex === -1) return undefined

    const braceStart = html.indexOf('{', markerIndex)
    if (braceStart === -1) return undefined

    const braceEnd = findMatchingBraceEnd(html, braceStart)
    if (braceEnd === -1) return undefined

    const parsed = JSON.parse(html.slice(braceStart, braceEnd + 1)) as {
      videoDetails?: { shortDescription?: unknown }
    }

    const description = parsed.videoDetails?.shortDescription
    return typeof description === 'string' && description.length > 0 ? description : undefined
  } catch {
    return undefined
  }
}

/**
 * Extracts readable article text from a fetched HTML page. Readability
 * (Firefox Reader View's own algorithm) detects the actual article/recipe
 * content by text density, link distance, and byline detection — no custom
 * DOM-traversal heuristics are hand-rolled here (07-RESEARCH.md's "Don't
 * Hand-Roll" table). A nav-only/no-article page or a parse failure both
 * degrade to `undefined`, never an empty string — the caller (recipes.ts's
 * POST /extract-from-url handler) treats `undefined` as a hard extraction
 * failure (T-07-04).
 *
 * When `sourceUrl` identifies a YouTube host, the video description (where a
 * recipe often lives) is tried first — see extractYouTubeDescription above —
 * falling back to Readability only if that yields nothing of usable length.
 * A non-YouTube or omitted `sourceUrl` sees zero behavior change from before.
 */
export function extractRecipeTextFromHtml(
  html: string,
  sourceUrl?: string,
  logger?: { warn: (obj: unknown, msg?: string) => void },
): string | undefined {
  if (sourceUrl && isYouTubeUrl(sourceUrl)) {
    const description = extractYouTubeDescription(html)
    if (description && description.trim().length >= MIN_ARTICLE_TEXT_LENGTH) {
      return description
    }
  }

  try {
    const dom = new JSDOM(html, { url: 'https://example.com' })
    const article = new Readability(dom.window.document).parse()

    if (!article?.textContent || article.textContent.trim().length < MIN_ARTICLE_TEXT_LENGTH) {
      logger?.warn({}, 'Readability found no article content')
      return undefined
    }

    return article.textContent
  } catch (err) {
    logger?.warn({ err }, 'Failed to parse HTML via Readability')
    return undefined
  }
}

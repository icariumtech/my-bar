import { describe, expect, it } from 'vitest'
import { extractRecipeTextFromHtml } from './htmlToText.js'

describe('extractRecipeTextFromHtml', () => {
  it('extracts the article body text from a page with a real recipe article', () => {
    const html = `
      <html>
        <head><title>Margarita Recipe</title></head>
        <body>
          <nav><a href="/">Home</a></nav>
          <article>
            <h1>Margarita</h1>
            <p>
              A classic margarita is a bright, balanced cocktail of tequila, lime
              juice, and orange liqueur, shaken hard with ice and strained into a
              salt-rimmed glass. It has been a staple of the American bar scene
              for decades and remains one of the most requested tequila cocktails
              anywhere on any drink menu you might find.
            </p>
            <p>Ingredients: 2 oz tequila, 1 oz fresh lime juice, 0.5 oz triple sec.</p>
            <p>Shake all ingredients vigorously with ice, then strain into a chilled, salt-rimmed glass.</p>
          </article>
        </body>
      </html>
    `

    const text = extractRecipeTextFromHtml(html)

    expect(text).toBeDefined()
    expect(text).toContain('tequila')
    expect(text).toContain('salt-rimmed glass')
  })

  it('returns undefined (not an empty string) for a bare nav-only page with no article content', () => {
    const html = `
      <html>
        <head><title>Site Navigation</title></head>
        <body>
          <nav>
            <a href="/">Home</a>
            <a href="/about">About</a>
            <a href="/contact">Contact</a>
          </nav>
        </body>
      </html>
    `

    const text = extractRecipeTextFromHtml(html)

    expect(text).toBeUndefined()
  })

  it('degrades to undefined (never throws) on a non-HTML input coerced to trivial content', () => {
    // JSDOM coerces a non-string input to its string form ("null") rather
    // than throwing — this exercises the minimum-length guard rejecting
    // that trivial result, the same path a genuinely malformed/near-empty
    // page takes.
    const text = extractRecipeTextFromHtml(null as unknown as string)

    expect(text).toBeUndefined()
  })

  // Regression tests for youtube-url-import-fails (.planning/debug/): YouTube
  // watch pages are heavily client-hydrated — Readability finds no
  // article-shaped visible text on them at all (confirmed empirically
  // against a live page during debugging), so a recipe living in the video
  // description was never reachable via the Readability-only path above.
  // The description text IS present in the same already-fetched HTML,
  // embedded as a JSON literal (`videoDetails.shortDescription`) inside a
  // `var ytInitialPlayerResponse = {...};` <script> tag for client
  // hydration — these tests exercise a YouTube-aware extraction branch that
  // reads it directly, keyed off the page's source URL.
  describe('YouTube watch-page description extraction', () => {
    const recipeDescription =
      'How to make a Whiskey Sour at home. Ingredients: 2 oz bourbon, 1 oz fresh lemon juice, ' +
      '0.75 oz simple syrup, 1 egg white (optional). Method: dry shake all ingredients without ' +
      'ice for 15 seconds, then add ice and shake again for another 15 seconds. Strain into a ' +
      'rocks glass over fresh ice and garnish with an orange twist and a maraschino cherry.'

    function buildYouTubeFixture(description: string): string {
      // Shaped like a real YouTube watch page: nav-only visible body (no
      // <article>), with the description embedded as JSON in a script tag —
      // this is the exact page shape confirmed against a live YouTube fetch
      // during debugging, reproduced here offline (no network dependency).
      return `
        <html>
          <head><title>Whiskey Sour Recipe - YouTube</title></head>
          <body>
            <nav><a href="/">YouTube</a><a href="/about">About</a><a href="/upload">Upload</a></nav>
            <div id="player"></div>
            <script>
              var ytInitialPlayerResponse = {"videoDetails":{"videoId":"abc123","title":"Whiskey Sour Recipe","shortDescription":"${description}"}};
            </script>
            <script>var ytInitialData = {"contents":{}};</script>
          </body>
        </html>
      `
    }

    it('extracts the video description as recipe text for a youtube.com watch URL', () => {
      const html = buildYouTubeFixture(recipeDescription)

      const text = extractRecipeTextFromHtml(html, 'https://www.youtube.com/watch?v=abc123')

      expect(text).toBeDefined()
      expect(text).toContain('bourbon')
      expect(text).toContain('orange twist')
    })

    it('extracts the video description for a shortened youtu.be URL', () => {
      const html = buildYouTubeFixture(recipeDescription)

      const text = extractRecipeTextFromHtml(html, 'https://youtu.be/abc123')

      expect(text).toBeDefined()
      expect(text).toContain('bourbon')
    })

    it('correctly extracts a description containing literal braces and semicolons (a naive regex/split-on-`;` truncation would cut it short)', () => {
      const trickyDescription =
        `${recipeDescription} Notes: mix well; garnish with a twist {optional}; serve immediately.`
      const html = buildYouTubeFixture(trickyDescription)

      const text = extractRecipeTextFromHtml(html, 'https://www.youtube.com/watch?v=abc123')

      expect(text).toBeDefined()
      expect(text).toContain('serve immediately')
    })

    it('does not treat a too-short description (below the article minimum length) as valid recipe text', () => {
      // Boundary neighbor just under MIN_ARTICLE_TEXT_LENGTH (200) — the
      // fixture has no other article content, so falling through to
      // Readability must also yield undefined, same as the existing
      // nav-only-page test above.
      const tooShort = 'x'.repeat(199)
      const html = buildYouTubeFixture(tooShort)

      const text = extractRecipeTextFromHtml(html, 'https://www.youtube.com/watch?v=abc123')

      expect(text).toBeUndefined()
    })

    it('leaves non-YouTube URLs on the existing Readability-only path (no behavior change for blog URLs)', () => {
      // Same nav-only body as the too-short-description case above, but for
      // a non-YouTube host — must still be undefined, exactly like the
      // pre-existing "bare nav-only page" test, proving the new YouTube
      // branch is scoped to YouTube hosts only.
      const html = buildYouTubeFixture(recipeDescription)

      const text = extractRecipeTextFromHtml(html, 'https://example.com/some-other-page')

      expect(text).toBeUndefined()
    })
  })
})

# Bottle Eval Reference Dataset

`bottle-eval-set.json` is a **scaffold**, not real eval data (08-AI-SPEC.md
Section 5 "Reference Dataset") — every `expected` field is an obvious
placeholder (`REPLACE_WITH_REAL_*`) until the owner fills it in.

## Setup

1. Photograph 15 real bottles from your own inventory, matching this
   composition: 5 clear-label happy-path, 4 abbreviated/ambiguous labels,
   3 worn/damaged labels, 2 discontinued/gray-market bottles (expected zero
   web results), 1 non-bottle/garbage photo.
2. Save each photo as `scripts/fixtures/photos/<id>.jpg`, matching the
   `id`/`photoPath` values already in `bottle-eval-set.json`. This
   `photos/` directory is gitignored — real bottle photos are never
   committed to the repo (T-08-10).
3. Edit `bottle-eval-set.json` and replace every `REPLACE_WITH_REAL_*`
   placeholder with the real values read directly off the physical bottle.
4. Run `pnpm --filter server eval:bottles`.

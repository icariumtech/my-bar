---
quick_id: 261230-lgd
status: complete
date: 2026-12-30
commits: [ecf81e9, 44fd645, 3fd63eb]
---

# Quick Task 261230-lgd: Party menu — Summary

Recipes can be starred in Barback, and `/party/` lists exactly the starred ones.

- **Server:** `recipes.starred` (migration `0001_recipe_starred.sql`), `PUT /api/recipes/:id/star`, `POST /api/recipes/clear-stars`. Starred recipes are orderable whatever their makeable status. `/party` redirects to `/party/`.
- **Barback:** star toggle per row, menu count, and a confirmed "Clear menu".
- **Party page:** served from the Patron bundle; no dimming, missing callout, tags rail or availability filter.

## Verification
- `pnpm build` and all four app test suites pass.
- On a throwaway database: baseline data survived the migration, re-running it was a no-op, and an unstocked recipe went from order-rejected to order-accepted once starred.

## Notes
- Executed inline rather than via planner/executor subagents.
- Starred recipes are also orderable through the API from `/patron/`, but that screen still hides its order button when a drink isn't makeable.
- Bartender still shows the usual stock badge on party orders.
- Not pushed or deployed.

## Follow-up fix
- `max-w-3xl` resolved to 64px because the Patron theme redefines `--spacing-3xl`; replaced with an explicit `48rem`.
- Re-verified in headless Chrome at 390px: star, live update, order, confirmation, clear.

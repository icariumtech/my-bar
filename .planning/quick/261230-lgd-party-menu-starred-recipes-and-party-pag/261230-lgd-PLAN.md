---
quick_id: 261230-lgd
title: Party menu — starred recipes and /party/ page
date: 2026-12-30
---

# Quick Task 261230-lgd: Party menu

**Goal:** The owner stars recipes in Barback; `/party/` shows exactly those recipes, orderable regardless of stock.

## Decisions
- `/party/` serves the existing Patron bundle, which picks its view from the URL path. No new app or Docker change.
- A starred recipe is orderable even when not green; the server checks the stored star, never a client flag.
- `/patron/` and `/bartender/` keep their current behavior.

## Task 1: Server and shared contract
- **Files:** packages/shared/src/recipe.ts, apps/server/src/{db/schema.ts,db/test-helpers.ts,index.ts,routes/recipes.ts,routes/orders.ts}, apps/server/drizzle/
- **Action:** Add `recipes.starred` with a generated migration, `PUT /api/recipes/:id/star`, `POST /api/recipes/clear-stars`, the order exemption, and `/party/` static serving.
- **Verify:** `pnpm --filter server test`; migrate a baseline database that already has data.

## Task 2: Barback
- **Files:** apps/barback/src/api/useRecipes.ts, apps/barback/src/components/{RecipeRow,RecipeList}.tsx
- **Action:** Star toggle per row; count and confirmed "Clear menu".
- **Verify:** `pnpm --filter barback test`

## Task 3: Party page
- **Files:** apps/patron/src/App.tsx, apps/patron/src/components/{PartyMenu,RecipeCard,RecipeDetail}.tsx
- **Action:** Starred-only list and detail with no stock logic.
- **Verify:** `pnpm --filter patron test`, `pnpm build`, live check of `/party/`.

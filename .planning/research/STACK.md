# Technology Stack: v1.2 Bar Intelligence New Features

**Project:** My Bar  
**Milestone:** v1.2 Bar Intelligence  
**Researched:** 2026-09-03  
**Confidence:** HIGH

## Executive Summary

The v1.2 Bar Intelligence milestone adds 8 new features to the existing stack with minimal new dependencies. **No changes to the core Fastify/Drizzle/React/Claude stack are required.** The key additions are:

1. **MCP Server** for chat-driven access to the recipe/ingredient API — the only new major library, with deployment flexibility (stdio subprocess vs. Fastify plugin embedding)
2. **Drizzle ORM patterns** (self-referencing FK for hierarchies, many-to-many for substitutes) — both are existing Drizzle capabilities, just applied to new tables; no library upgrade needed
3. **Claude Vision/API refinements** to tasting-notes extraction — achieved via prompt engineering, no library changes
4. **Alphabetical sorting** — implemented at the database query level (ORDER BY) plus client-side sorting as fallback; no new library

**Bottom line:** One new npm package (@modelcontextprotocol/sdk), applied to an existing Fastify backend. Everything else composes from existing capabilities.

---

## New Features & Stack Implications

### 1. Hierarchical Ingredient Categories (parent/child structure)

**What:** Categories gain parent/child relationships (e.g., `Apple Brandy` and `Pear Brandy` as children under `Brandy`, or `Amaro` as a sibling under `Liqueur`). Recipe lines calling a parent category now accept any child; recipes calling a specific child stay precise.

**Database Schema:**

```typescript
// In apps/server/src/db/schema.ts (Drizzle)
import { sql, type AnySQLiteColumn } from 'drizzle-orm';

export const categories = sqliteTable('categories', {
  id: integer('id').primaryKey(),
  name: text('name').notNull().unique(),
  parentId: integer('parent_id').references((): AnySQLiteColumn => categories.id),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
});

// Relations for traversal
export const categoriesRelations = relations(categories, ({ one, many }) => ({
  parent: one(categories, {
    fields: [categories.parentId],
    references: [categories.id],
    relationName: 'children',
  }),
  children: many(categories, {
    relationName: 'children',
  }),
}));
```

**Library Impact:** None — Drizzle 0.45.x already supports self-referencing foreign keys via `AnySQLiteColumn`. This is a standard pattern; see [Drizzle constraints docs](https://orm.drizzle.team/docs/indexes-constraints).

**Migration:** `drizzle-kit migrate` handles the `ALTER TABLE` to add `parent_id` column on the existing `categories` table.

**Why Drizzle's approach:** TypeScript's type inference requires explicit `AnySQLiteColumn` return type annotation to allow the column to reference itself. Alternative: standalone `foreignKey()` operator in the table definition's constraint block for clearer intent.

### 2. Recipe-Line Preferred Pick

**What:** A category-level recipe line (which is already substitutable via category match) can optionally lock to a preferred specific ingredient, informational only—doesn't restrict makeable status.

**Database Schema:**

```typescript
export const recipeIngredients = sqliteTable('recipe_ingredients', {
  id: integer('id').primaryKey(),
  recipeId: integer('recipe_id').notNull().references(() => recipes.id, { onDelete: 'cascade' }),
  ingredientId: integer('ingredient_id').notNull().references(() => ingredients.id),
  categoryId: integer('category_id').notNull().references(() => categories.id),
  preferredIngredientId: integer('preferred_ingredient_id').references(() => ingredients.id),
  // ... existing fields (amount, unit, notes, etc.)
});
```

**Library Impact:** None — adds one nullable FK to an existing table schema.

**Why this is separate from category:** Recipes may call `"category=Brandy"` (accepting any child or parent match), but the bartender's usual go-to is a specific brand. The preferred pick is editorial, not a constraint on makeable status.

### 3 & 4. Ingredient Substitution Metadata & AI-Assisted Substitution Suggestions

**What:** Each ingredient carries a flat list of substitute ingredients (e.g., St. Agrestis Inferno → Campari). When a recipe is missing a required ingredient, AI suggests a reasonable substitute from stock. Optional per-recipe-line override for recipes that explicitly forbid substitution.

**Database Schema:**

```typescript
// Junction table for many-to-many substitution relationships
export const ingredientSubstitutes = sqliteTable(
  'ingredient_substitutes',
  {
    id: integer('id').primaryKey(),
    ingredientId: integer('ingredient_id').notNull().references(() => ingredients.id, { onDelete: 'cascade' }),
    substituteId: integer('substitute_id').notNull().references(() => ingredients.id, { onDelete: 'cascade' }),
    notes: text('notes'), // e.g., "lighter flavor profile"
    createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    uniqueIndex('ingredient_substitutes_unique').on(table.ingredientId, table.substituteId),
  ]
);

// For recipe-line override (allows forbidding a normally-allowed substitute)
export const recipeIngredients = sqliteTable('recipe_ingredients', {
  // ... existing fields
  allowSubstitution: integer('allow_substitution', { mode: 'boolean' }).default(true),
  forbiddenSubstituteIds: text('forbidden_substitute_ids'), // JSON array, parsed at query time
});

// Drizzle relations
export const ingredientSubstitutesRelations = relations(ingredientSubstitutes, ({ one }) => ({
  ingredient: one(ingredients, {
    fields: [ingredientSubstitutes.ingredientId],
    references: [ingredients.id],
  }),
  substitute: one(ingredients, {
    fields: [ingredientSubstitutes.substituteId],
    references: [ingredients.id],
  }),
}));
```

**Library Impact:** None — Drizzle's many-to-many pattern via `relations()` and junction table is standard. See [Drizzle relations docs](https://orm.drizzle.team/docs/relations).

**Claude API Enhancement:**

When a recipe is missing an ingredient (e.g., no Campari in stock, but recipe calls for it), the Barback app calls:

```typescript
// apps/server/src/routes/recipes.ts
const response = await anthropic.messages.create({
  model: 'claude-sonnet-5',
  max_tokens: 512,
  messages: [
    {
      role: 'user',
      content: `
Recipe: Negroni
Missing ingredient: Campari (Italian bitter aperitif, ABV 28%)
Available substitutes in our current stock:
- St. Agrestis Inferno Bitter (Italian, ABV 28.5%)
- Luxardo Fernet-Branca (Italian herbal bitter, ABV 39%)
- Aperol (Italian aperitif, ABV 11%)

Based on the recipe's balance and our available stock, recommend the best substitute.
Explain why in 1-2 sentences. If none are suitable, say "No good substitute available".
Format: "RECOMMENDATION: [ingredient name] - [reason]"
      `,
    },
  ],
});
```

**Why @anthropic-ai/sdk unchanged:** The existing `client.messages.create()` call already supports message-based text generation with proper temperature defaults. No new API patterns needed.

**Confidence:** The substitute metadata schema is straightforward; the AI suggestion logic reuses the existing Claude Sonnet 5 client.

### 5. AI Bottle-Recognition Improvements (Tasting Notes)

**What:** Improve the extraction of tasting notes from bottle labels to be closer to what Google AI Overview or a sommelier would surface (e.g., "bright citrus, herbal finish" instead of generic "bitter drink").

**Changes to Existing Claude Vision Call:**

In `apps/server/src/routes/ingredients.ts` (existing `POST /api/ingredients/recognize-photo` endpoint):

```typescript
const response = await anthropic.messages.create({
  model: 'claude-sonnet-5',
  max_tokens: 1024,
  messages: [
    {
      role: 'user',
      content: [
        {
          type: 'image',
          source: {
            type: 'base64',
            media_type: 'image/jpeg',
            data: imageBase64,
          },
        },
        {
          type: 'text',
          text: `You are a professional sommelier and bartender. Examine this bottle photo and extract:
1. Bottle name / brand
2. Alcohol category (e.g., "Single Malt Scotch", "Pinot Noir", "London Dry Gin")
3. ABV (if visible)
4. Bottle size / volume (if visible)
5. Tasting notes: Extract 3-5 specific sensory descriptors from any visible tasting-notes section, label, or back panel. Examples: "bright citrus", "herbal finish", "vanilla oak", "peppery spice". Do NOT guess; only extract what's actually written on the label. If tasting notes are not visible, respond with "Not visible on label".

IMPORTANT: For tasting notes, be very specific. Include adjectives and flavor families. Examples of GOOD notes: "bright lemon and grapefruit with herbal finish", "vanilla oak and caramel undertones". Examples of BAD notes: "bitter", "smooth", "complex" (too generic).

Return a JSON object:
{
  "name": "string",
  "category": "string",
  "abv": "number or null",
  "volumeSize": "string or null",
  "tastingNotes": "string",
  "confidence": { "name": 0.95, "category": 0.90, "abv": 0.80, "volumeSize": 0.75, "tastingNotes": 0.85 }
}
Confidence scores (0-1) reflect your certainty for each field.`,
        },
      ],
    },
  ],
});
```

**Web Search Integration (Unchanged):**

The existing Phase 8 implementation already uses `web_search_20250305` tool in the same Claude Vision call to cross-check the label read against product databases. No change needed; this is already the gold standard for verification.

**Library Impact:** None — `@anthropic-ai/sdk@0.116.x` already supports Vision + web_search in the same call via `tools` parameter.

**Confidence:** This is pure prompt engineering (more specific extraction instructions + confidence flags). The model capability is proven in Phase 8; the improvement is in asking the right questions.

---

## 6. Category Backfill Pass

**What:** Owner-triggered bulk re-categorization of existing ~50–100 inventoried bottles into the new hierarchical taxonomy.

**Implementation:** Same UX pattern as the existing Phase 8 web-lookup backfill:
- Barback shows a "Recategorize Inventory" button
- For each ingredient with an old flat category, shows the old category and a multi-select dropdown of new hierarchical categories
- Owner reviews and saves; updates all ingredients in one pass
- Uses existing Drizzle update patterns

**Library Impact:** None — uses existing Drizzle ORM and React UI patterns.

---

## 7. MCP Server for Chat-Driven Access

### Overview

**What:** Expose the existing REST API (recipes, ingredients, categories, glassware CRUD) as MCP tools so Claude Code users can create recipes from pasted links/text/YouTube videos, or add/edit ingredients, without opening the Barback UI.

**Example flow:**
- Owner: "Add a bottle of Amaro Montenegro to my bar."
- Claude Code → MCP server → `POST /api/ingredients` → saves to SQLite
- Owner: "Create a recipe from this link: [cocktail URL]"
- Claude Code → MCP server → calls your existing `/api/recipes/from-url` → returns prefilled recipe

### Library Choice: @modelcontextprotocol/sdk v1.11.x (stable) or v2

**Current Production Standard:** `@modelcontextprotocol/sdk@1.11.x`

Status as of May 2026: ~63,000 dependent projects run v1.11.x; this is the proven, stable line.

New projects may prefer: `@modelcontextprotocol/sdk@2.x` (released 2026-07-28, implements the latest spec).

**Installation:**

```bash
npm install @modelcontextprotocol/sdk@1.11.x
# OR for latest
npm install @modelcontextprotocol/sdk@2.x
```

**Why not both?** They're different major versions; use one or the other per project.

### Deployment Options

#### Option A: Standalone MCP Server Process (stdio transport) — RECOMMENDED for MVP

A separate Node process (independent of Fastify) that communicates via subprocess pipes (stdin/stdout). Claude Desktop, Claude Code, or Cursor connects to it via a config entry.

**Pros:**
- Clean separation of concerns
- No interference with Fastify uptime
- Straightforward stdio protocol
- Easy to develop/test independently

**Cons:**
- Extra process to manage/deploy
- No shared server state (would need to call REST API back to Fastify, which already exists, so this is fine)

**Recommendation:** Start with Option A (stdio). If deployment burden becomes a problem, revisit Option B later. The stdio approach is what Claude Desktop / Cursor expect natively.

### Tools to Expose

Map existing REST endpoints to MCP tools:

| MCP Tool | Fastify Endpoint | Purpose |
|----------|------------------|---------|
| `add-ingredient` | `POST /api/ingredients` | Add a new bottle to inventory |
| `edit-ingredient` | `PUT /api/ingredients/:id` | Edit an existing ingredient |
| `list-ingredients` | `GET /api/ingredients` | Browse current inventory |
| `create-recipe` | `POST /api/recipes` | Manual recipe entry |
| `create-recipe-from-url` | `POST /api/recipes/from-url` | Parse a cocktail URL into a recipe (existing Phase 7) |
| `create-recipe-from-image` | `POST /api/recipes/from-image` | Parse a recipe photo (existing Phase 7) |
| `list-recipes` | `GET /api/recipes` | Browse all recipes |
| `get-recipe-detail` | `GET /api/recipes/:id` | Full recipe + makeable status |
| `list-categories` | `GET /api/categories` | Browse categories (now hierarchical) |
| `list-glassware` | `GET /api/glassware` | Browse glassware types |

**Schema Validation:** Reuse the Zod schemas already defined in `packages/shared` (e.g., `IngredientSchema`, `RecipeSchema`) so MCP tool input validation stays in sync with Fastify route validation.

---

## 8. Alphabetical Sorting

**What:** Bottle/ingredient list and recipe list sorted alphabetically across Barback, Bartender, and Patron apps.

**Implementation:**

**Database Level (preferred):**

```typescript
// In apps/server/src/routes/ingredients.ts
export async function getIngredients() {
  return db.query.ingredients.findMany({
    orderBy: (ingredients, { asc }) => asc(ingredients.name),
  });
}

// In apps/server/src/routes/recipes.ts
export async function getRecipes() {
  return db.query.recipes.findMany({
    orderBy: (recipes, { asc }) => asc(recipes.name),
  });
}
```

**React Level (client-side fallback if API doesn't sort):**

```typescript
// apps/patron/src/hooks/useIngredients.ts
import { useQuery } from '@tanstack/react-query';

export function useIngredients() {
  const query = useQuery({
    queryKey: ['ingredients'],
    queryFn: async () => {
      const res = await fetch('/api/ingredients');
      const data = await res.json();
      // Sort alphabetically as a safety net
      return data.sort((a, b) => a.name.localeCompare(b.name));
    },
  });
  return query;
}
```

**Library Impact:** None — uses existing TanStack Query + native JS array sorting.

**Rationale:** Sorting at the database level is more efficient (1 pass) than sorting on every client; client-side sort is a safety net if the API doesn't guarantee order.

---

## Stack Summary: NEW Libraries Only

| Library | Version | Purpose | Why | Integration |
|---------|---------|---------|-----|-------------|
| @modelcontextprotocol/sdk | 1.11.x OR 2.x | MCP server SDK for chat-driven API access | Official MCP SDK; widely adopted; Zod schema support built-in | Standalone stdio process; calls existing `/api/*` REST endpoints |

**All other features reuse existing stack:**
- Drizzle 0.45.x (self-referencing FK, many-to-many relations)
- @anthropic-ai/sdk 0.116.x (Claude Vision + web_search)
- better-sqlite3 13.x (database)
- React 19.x, Fastify 5.x (UI/backend)

---

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Drizzle hierarchical categories (parent_id FK) | HIGH | Pattern is well-documented in Drizzle ecosystem. |
| Drizzle many-to-many (junction table + relations) | HIGH | Standard Drizzle pattern used in production. |
| MCP server SDK (stdio transport) | HIGH | Official SDK v1.11.x proven across 63k+ projects. |
| Claude Vision tasting-notes improvements | HIGH | Prompt engineering best practices; leverages existing Phase 8 Vision + web_search. |
| Alphabetical sorting | HIGH | Simple ORDER BY at DB level, no new dependencies. |

---

## What NOT to Add

| Avoid | Why | Alternative |
|-------|-----|-------------|
| Separate HTTP server for MCP | Stdio transport is standard for local use; HTTP adds complexity. | Use stdio transport (Option A). |
| GraphQL layer | REST is sufficient; GraphQL benefits don't apply to LAN-only low-volume app. | Stick with REST API exposed via MCP tools. |
| Separate Postgres | SQLite is sufficient for ~100-200 rows; hierarchical queries work fine in SQLite. | Keep better-sqlite3; add indexes on `parent_id` if needed. |
| Redis cache layer | Socket.IO + TanStack Query already handles staleness; overhead outweighs benefit. | Current in-memory invalidation is sufficient. |
| Langchain / LlamaIndex | Existing @anthropic-ai/sdk with direct prompts is lighter and more transparent. | Continue direct SDK use; improve prompts as documented. |

---

## Installation Instructions

### Adding MCP Server to the Monorepo

```bash
# Create new workspace app
mkdir -p apps/mcp-server/src
mkdir -p apps/mcp-server/__tests__

# Update pnpm-workspace.yaml to include "apps/mcp-server"

# Install MCP SDK
pnpm --filter mcp-server add @modelcontextprotocol/sdk@1.11.x
```

### pnpm-workspace.yaml

```yaml
packages:
  - 'apps/*'
  - 'packages/*'
  # MCP server goes into apps/mcp-server (new)
```

### apps/mcp-server/package.json

```json
{
  "name": "@my-bar/mcp-server",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "build": "tsc",
    "dev": "tsx src/server.ts",
    "test": "vitest"
  },
  "dependencies": {
    "@modelcontextprotocol/sdk": "1.11.x",
    "zod": "^4.x"
  },
  "devDependencies": {
    "typescript": "^5.x",
    "tsx": "^4.x",
    "vitest": "^1.x"
  }
}
```

---

## Drizzle ORM Patterns

### Self-Referencing Foreign Key (Hierarchical Categories)

Reference: [Drizzle Indexes & Constraints](https://orm.drizzle.team/docs/indexes-constraints)

```typescript
import { integer, text, sqliteTable, type AnySQLiteColumn } from 'drizzle-orm/sqlite-core';

export const categories = sqliteTable('categories', {
  id: integer('id').primaryKey(),
  name: text('name').notNull().unique(),
  parentId: integer('parent_id').references((): AnySQLiteColumn => categories.id),
});

// Query hierarchies
const brandies = await db.query.categories.findMany({
  where: eq(categories.name, 'Brandy'),
  with: {
    children: true, // Direct children only
  },
});
```

**Why AnySQLiteColumn:** TypeScript can't auto-resolve forward references in the same table definition. The explicit return type `(): AnySQLiteColumn => categories.id` tells the compiler to trust the forward reference.

### Many-to-Many Relationships (Ingredient Substitutes)

Reference: [Drizzle Relations](https://orm.drizzle.team/docs/relations-schema-declaration)

```typescript
import { integer, text, uniqueIndex, sqliteTable, relations } from 'drizzle-orm/sqlite-core';

export const ingredients = sqliteTable('ingredients', {
  id: integer('id').primaryKey(),
  name: text('name').notNull(),
});

export const ingredientSubstitutes = sqliteTable(
  'ingredient_substitutes',
  {
    id: integer('id').primaryKey(),
    ingredientId: integer('ingredient_id')
      .notNull()
      .references(() => ingredients.id, { onDelete: 'cascade' }),
    substituteId: integer('substitute_id')
      .notNull()
      .references(() => ingredients.id, { onDelete: 'cascade' }),
    notes: text('notes'),
  },
  (table) => [
    uniqueIndex('ingredient_substitutes_unique').on(table.ingredientId, table.substituteId),
  ]
);

export const ingredientsRelations = relations(ingredients, ({ many }) => ({
  substitutes: many(ingredientSubstitutes),
}));

export const ingredientSubstitutesRelations = relations(ingredientSubstitutes, ({ one }) => ({
  ingredient: one(ingredients, {
    fields: [ingredientSubstitutes.ingredientId],
    references: [ingredients.id],
  }),
  substitute: one(ingredients, {
    fields: [ingredientSubstitutes.substituteId],
    references: [ingredients.id],
  }),
}));

// Query with relations
const campariSubstitutes = await db.query.ingredients.findFirst({
  where: eq(ingredients.name, 'Campari'),
  with: {
    substitutes: {
      with: {
        substitute: true,
      },
    },
  },
});
```

---

## Claude Vision Best Practices

**Prompt Improvements for Tasting Notes:**

1. **Explicit extraction:** Tell Claude exactly what to extract, not just "describe the bottle"
2. **Negative examples:** Show what NOT to extract (generic adjectives like "smooth", "complex")
3. **Format specification:** Return JSON with per-field confidence scores
4. **Few-shot examples:** Provide examples of GOOD vs. BAD notes
5. **Uncertainty handling:** Instruct Claude to say "Not visible" rather than hallucinate

**Current v1.1 already uses:**
- `web_search_20250305` tool in the Vision call for verification
- Per-field confidence scores
- Reconciliation UI when label and web disagree

**For v1.2:** Refine prompt instructions (more specific flavor descriptors, explicit examples) — no API or library changes.

**Warning:** Do NOT set `temperature`, `top_p`, or `top_k` on Claude Sonnet 5 / Opus 5 / Haiku 4.5 — these are rejected with 400 error. Steer output via clearer instructions, few-shot examples, or `output_config.effort`.

---

## Version Compatibility Matrix

| Package | Compatible | Notes |
|---------|------------|-------|
| @modelcontextprotocol/sdk@1.11.x | Node 22.x, TS 5.x | Stable line. Uses `@modelcontextprotocol/server` subpackage. |
| @modelcontextprotocol/sdk@2.x | Node 22.x, TS 5.x | Latest (2026-07-28 spec). |
| Drizzle 0.45.x | better-sqlite3@13.x, Node 22.x | No upgrade needed. |
| @anthropic-ai/sdk@0.116.x | Node 22.x, TS 5.x | Vision + web_search already supported. |

---

## Sources

- [Drizzle ORM Indexes & Constraints](https://orm.drizzle.team/docs/indexes-constraints)
- [Drizzle ORM Relations](https://orm.drizzle.team/docs/relations-schema-declaration)
- [Model Context Protocol TypeScript SDK](https://ts.sdk.modelcontextprotocol.io/v2/)
- [Official MCP Repository](https://github.com/modelcontextprotocol/typescript-sdk)
- [Claude API Prompting Best Practices](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices)

---

**Last Updated:** 2026-09-03  
**Researched By:** Claude Research Agent  
**Ready for Roadmap Phase Planning**

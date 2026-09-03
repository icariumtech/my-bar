# Architecture Patterns: v1.2 Bar Intelligence Integration

**Domain:** Home bar management system, existing pnpm monorepo (Fastify + React SPAs + SQLite)  
**Researched:** 2026-09-03  
**Confidence:** HIGH (based on codebase review + existing schema patterns + requirement context)

## Executive Summary

The 8 v1.2 features require four additive schema changes (hierarchical categories, ingredient substitutes, recipe-line preferred picks, per-recipe-line substitute overrides), one refactored computation engine (computeMakeable with category hierarchy support), three new REST endpoints (substitutes, preferred-picks, category backfill triggers), and two new architectural components (MCP server as in-process Fastify route handler + Socket.IO subscriber, plus a new admin endpoint for the backfill operation). The single-container Docker deployment model stays unchanged; the MCP server runs within the existing Fastify process and reaches the same SQLite database (no separate DB connection or authentication barrier needed for LAN-only access). Build order is hierarchical categories first (blocks 5 downstream features), then substitutes/preferred-picks/backfill in parallel, then sorting, then MCP server last.

## Recommended Architecture

### Question A: Hierarchical Categories — Self-Referencing vs. Closure Table

**Recommendation:** Self-referencing `parent_id` column on the existing `categories` table, **not** a separate closure table.

#### Rationale

1. **Query simplicity for v1.2 scope:** Hierarchical queries in this app stay 2–3 levels deep (Brandy → Apple Brandy → Calvados, or Amaro → Herbal Liqueur) and queries only need to match "this category OR any of its descendants" when computing makeable status. SQLite's recursive CTE (`WITH RECURSIVE`) handles this cleanly in a single query — no join-table sprawl needed. Closure tables shine for deep hierarchies (10+ levels) or frequent sibling/path queries; this app doesn't need either.

2. **Matches existing schema philosophy:** The `categories` table already enforces `unique(name)` to prevent typo-drift; adding a `parent_id` FK is a natural additive extension (same pattern as how `recipeIngredients.ingredientId` was added as an optional FK in Phase 2.1 without touching the existing structure).

3. **Simpler edit/category-reassignment UX:** Moving a category under a new parent (e.g., "Bourbon" from top-level to under "Whiskey") is a single UPDATE. With a closure table, every ancestor/descendant edge would need recomputation.

4. **Smaller runtime footprint:** No extra join table, no migration-time closure-table backfill step — just one nullable column add, one recursive CTE in one query site.

5. **SQLite's recursive CTE is well-tested:** `WITH RECURSIVE ... UNION ALL` is standard SQL (SQLite 3.8.3+, released 2014 — far older than any runtime target). Drizzle ORM's raw-query escape hatch (`db.sql`) lets you call it inline without needing a stored proc or application-side graph traversal.

#### Schema Change

```typescript
export const categories = sqliteTable('categories', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  parentId: text('parent_id').references(() => categories.id, { onDelete: 'set null' }),
})
```

**Migration:** Single `ALTER TABLE categories ADD COLUMN parent_id TEXT REFERENCES categories(id) ON DELETE SET NULL`. No backfill needed initially — all existing categories start as top-level (null parent).

#### Impact on computeMakeable()

**Before (Phase 2.1):** A recipe ingredient line references a category ID; `computeMakeable()` does an exact-match lookup on `ingredients.categoryId`.

**After (v1.2):** A recipe ingredient line still references a category ID, but now that category can have descendants. The new logic:

1. When fetching in-stock ingredients for a line's category, expand to include descendants (recursive query).
2. If a recipe line references a parent category (e.g., "Brandy"), it matches ANY in-stock ingredient in Brandy or any child (Apple Brandy, Pear Brandy, etc.).
3. If a recipe line uses `requiresSpecific` to lock to a specific ingredient, the category hierarchy is irrelevant — the lock is absolute (existing logic unchanged).
4. The tri-state (green/yellow/red) logic is unchanged; only the category-membership check expands from exact to hierarchical.

**Implementation pattern:**

```typescript
// Pseudo-code; actual implementation uses Drizzle SQL builder + recursive CTE
const getHierarchicalCategoryMembers = (categoryId: string, inStockRows: IngredientRow[]): IngredientRow[] => {
  // 1. Fetch the category and all descendants (recursive query)
  const allCategoryIds = db.sql`
    WITH RECURSIVE category_tree AS (
      SELECT id FROM categories WHERE id = ${categoryId}
      UNION ALL
      SELECT c.id FROM categories c
      INNER JOIN category_tree ct ON c.parent_id = ct.id
    )
    SELECT id FROM category_tree
  `.all()

  // 2. Filter inStockRows to only those matching any of these category IDs
  return inStockRows.filter(row => allCategoryIds.includes(row.categoryId))
}
```

### Question B: Ingredient Substitutes & Recipe-Line Preferred Picks — Schema & Endpoints

**Recommendation:** Two additive join tables plus one metadata column on `recipeIngredients`, three new REST endpoints.

#### Schema Changes

##### 1. Ingredient Substitutes (New Table)

```typescript
export const ingredientSubstitutes = sqliteTable(
  'ingredient_substitutes',
  {
    id: text('id').primaryKey(),
    // The ingredient that CAN BE USED (the substitute)
    substituteIngredientId: text('substitute_ingredient_id')
      .notNull()
      .references(() => ingredients.id, { onDelete: 'cascade' }),
    // The ingredient this is a substitute FOR (the primary)
    primaryIngredientId: text('primary_ingredient_id')
      .notNull()
      .references(() => ingredients.id, { onDelete: 'cascade' }),
    // Asymmetric: "primaryIngredientId → substituteIngredientId" means
    // "if recipe wants primary, can use substitute".
  },
  (table) => [
    // Prevent duplicate substitution entries
    unique().on(table.primaryIngredientId, table.substituteIngredientId),
  ],
)
```

**Rationale for structure:**
- Asymmetric: "A → B" means "if recipe wants A, can use B." This is realistic.
- If bidirectional (Campari ↔ Aperol), add two rows.
- No category enforcement at DB level — validation at route level.

##### 2. Recipe-Line Preferred Pick (Column on recipeIngredients)

```typescript
export const recipeIngredients = sqliteTable('recipe_ingredients', {
  // ... existing columns ...
  // NEW: optional pointer to a specific ingredient when the line is category-based.
  // Interpretation: "prefer this specific ingredient IF it's in stock."
  // NULL = no preference. Ignored if requiresSpecific is true (locked lines have demands, not preferences).
  preferredIngredientId: text('preferred_ingredient_id')
    .references(() => ingredients.id, { onDelete: 'set null' }),
})
```

**Rationale:**
- Per-recipe-line override, separate from hard locks.
- Settable only when `requiresSpecific` is false.

##### 3. Per-Recipe-Line Substitute Override (New Join Table)

```typescript
export const recipeIngredientSubstituteOverrides = sqliteTable(
  'recipe_ingredient_substitute_overrides',
  {
    id: text('id').primaryKey(),
    recipeIngredientId: text('recipe_ingredient_id')
      .notNull()
      .references(() => recipeIngredients.id, { onDelete: 'cascade' }),
    substituteIngredientId: text('substitute_ingredient_id')
      .notNull()
      .references(() => ingredients.id, { onDelete: 'cascade' }),
    // When true, this recipe line will NOT accept this substitute,
    // even though the global rules would allow it.
    disallowed: integer('disallowed', { mode: 'boolean' }).notNull().default(false),
  },
  (table) => [
    unique().on(table.recipeIngredientId, table.substituteIngredientId),
  ],
)
```

**Rationale:** Allows per-recipe exceptions (e.g., "Campari → Aperol normally OK, but not for THIS Negroni").

#### New REST Endpoints

##### 1. POST `/api/ingredients/:id/substitutes` → Add Substitute

```typescript
// Request
{
  "primaryIngredientId": "campari-id",
  "substituteIngredientId": "aperol-id"
}

// Response
{
  "id": "subst-1",
  "primaryIngredientId": "campari-id",
  "substituteIngredientId": "aperol-id",
  "primaryIngredient": { "name": "Campari", "categoryId": "..." },
  "substituteIngredient": { "name": "Aperol", "categoryId": "..." }
}
```

Validation: Both ingredients must exist, both in same or adjacent categories.

##### 2. GET `/api/recipes/:recipeId/substitutions` → Compute Suggestions

```typescript
// Response
{
  "recipeId": "negroni-id",
  "lines": [
    {
      "recipeIngredientId": "line-1",
      "status": "red", // or "yellow"
      "missing": { "id": "campari-id", "name": "Campari", "categoryId": "aperitivo-id" },
      "suggestions": [
        {
          "ingredientId": "aperol-id",
          "name": "Aperol",
          "inStock": true,
          "isSubstitute": true,
          "isOverridden": false,
          "reason": "Global substitute rule (Campari → Aperol exists)"
        }
      ]
    }
  ],
  "overallStatus": "yellow"
}
```

**Purpose:** Informational only — computes available substitutions for red/yellow lines, called when displaying a recipe.

##### 3. POST `/api/admin/categories/backfill` → Trigger Re-categorization

```typescript
// Request
{
  "ingredientIds": ["id1", "id2", ...], // omit to backfill ALL
  "dryRun": false
}

// Response
{
  "processed": 42,
  "changed": 18,
  "results": [
    {
      "ingredientId": "vodka-1",
      "name": "Ketel One Vodka",
      "oldCategoryId": "spirits-id",
      "newCategoryId": "vodka-id",
      "confidence": 0.95,
      "reason": "Photo recognition + web search confirmed Vodka subcategory"
    }
  ]
}
```

**Logic:** For each ingredient with a `productPhoto`, call Claude Vision with the photo + prompt to categorize into the hierarchical taxonomy.

### Question C: MCP Server Architecture — In-Process vs. Separate Package

**Recommendation:** In-process MCP server, running as a Fastify route handler + Socket.IO subscriber, within the existing single-container deploy.

#### Rationale

1. **No separate authentication needed:** MCP exposes the same REST API surface. Since the app runs on a trusted LAN with no login, the MCP server sits at the same trust boundary.

2. **Shared SQLite database:** In-process access is zero-overhead (both REST routes and MCP handler share the same `db` object).

3. **Single-container deployment unchanged:** The Docker image already runs one Node process. Adding an MCP server as a route + event handler keeps it at one process.

4. **Simplifies Socket.IO sync:** When the MCP server modifies inventory, the same Socket.IO hub automatically notifies all three frontends. A separate process would need to poll or reach back into the main process.

5. **Reuses Fastify's Zod validation pipeline:** Request/response contracts are identical to REST endpoints (same Zod schemas). No new validation layer.

#### Implementation Pattern

##### 1. MCP Server as a Fastify Plugin

Create `apps/server/src/mcp/server.ts`:

```typescript
import Anthropic from "@anthropic-ai/sdk";
import type { FastifyInstance } from "fastify";
import { db } from "../db/client.js";
import {
  CreateRecipeSchema,
  CreateIngredientSchema,
} from "@my-bar/shared";

export async function registerMcpServer(app: FastifyInstance) {
  const client = new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY,
  });

  // Tool definitions
  const tools = [
    {
      name: "add-ingredient",
      description: "Add a new ingredient to the bar inventory",
      input_schema: CreateIngredientSchema.describe("New ingredient details"),
    },
    {
      name: "create-recipe",
      description: "Create a new cocktail recipe",
      input_schema: CreateRecipeSchema.describe("Recipe details"),
    },
    // ... more tools
  ];

  // MCP route: Claude Code or any MCP client calls this
  app.post<{ Body: { toolName: string; toolInput: unknown } }>(
    "/api/mcp/tool",
    async (request, reply) => {
      const { toolName, toolInput } = request.body;

      switch (toolName) {
        case "add-ingredient": {
          const validated = CreateIngredientSchema.parse(toolInput);
          const result = await ingredientsRoutes.createIngredient(validated, db);
          app.io.emit("ingredient:added", result);
          return reply.send(result);
        }
        case "create-recipe": {
          const validated = CreateRecipeSchema.parse(toolInput);
          const result = await recipesRoutes.createRecipe(validated, db);
          app.io.emit("recipe:added", result);
          return reply.send(result);
        }
        // ... handle other tools
      }
    },
  );
}
```

##### 2. Socket.IO Event Propagation

```typescript
// Already established pattern: ingredient/recipe changes emit events
// MCP tool handlers tap the same emit path
app.io.emit("inventory:changed", {
  ingredientId: result.id,
  inStock: result.inStock,
  timestamp: new Date(),
});

// All three frontends already subscribed, invalidate TanStack Query caches
```

##### 3. Bootstrap in index.ts

```typescript
import { registerMcpServer } from "./mcp/server.js";

export function buildApp() {
  const app = Fastify({ logger: true });
  // ... existing setup ...
  registerSocketHub(app); // Must come first
  app.register(ingredientsRoutes, { prefix: "/api/ingredients" });
  // ... other routes ...
  app.register(registerMcpServer); // Register MCP server as plugin

  return app;
}
```

#### MCP Tool Catalog

| Tool | Input | Returns | Notes |
|------|-------|---------|-------|
| `list-ingredients` | None (optional: `inStock`, `categoryId` filter) | Array of ingredients + categories | |
| `list-recipes` | None (optional: tag/category filter) | Array of recipes + makeable status | |
| `get-recipe` | `recipeId` | Full recipe + ingredients + makeable status + substitution suggestions | |
| `create-recipe` | Recipe details (name, ingredients, method, glassware, garnish, description) | Persisted recipe object | |
| `add-ingredient` | Ingredient details + optional bottle photo | Persisted ingredient object | Can use Claude Vision on photo |
| `edit-ingredient` | `ingredientId` + fields to update | Updated ingredient object | |
| `list-categories` | None | Full category tree (hierarchical) | Useful for category pickers |
| `get-category` | `categoryId` | Category + descendants + all ingredients in this tree | |
| `delete-ingredient` | `ingredientId` | `{ deleted: true }` | Fails if locked in any recipe line |

### Question D: Changes to computeMakeable() & Socket.IO Event Model

#### computeMakeable() Refactor

**Current behavior:** Exact category match + specific-ingredient lock logic.

**New behavior:**

1. **Expand category membership to hierarchy:**
   ```typescript
   function getHierarchicalCategoryMembers(
     categoryId: string,
     inStockRows: IngredientRow[],
     db: typeof defaultDb,
   ): IngredientRow[] {
     const allCategoryIdsInTree = db.sql`
       WITH RECURSIVE cat_tree AS (
         SELECT id FROM categories WHERE id = ${categoryId}
         UNION ALL
         SELECT c.id FROM categories c
         INNER JOIN cat_tree ct ON c.parent_id = ct.id
       )
       SELECT id FROM cat_tree
     `.all() as Array<{ id: string }>;

     const categoryIds = new Set(allCategoryIdsInTree.map((c) => c.id));
     return inStockRows.filter((row) => categoryIds.has(row.categoryId));
   }
   ```

2. **Tri-state logic (green/yellow/red) per line, unchanged:**
   - Green: exact match or any category member available
   - Yellow: locked ingredient unavailable, but alternatives exist
   - Red: locked ingredient unavailable, no alternatives

3. **Return enhanced LineStatus:**
   ```typescript
   export interface LineStatus {
     id: string;
     status: TriStateStatus;
     alternativeIngredientName: string | null;
     suggestedSubstitutes?: Array<{
       ingredientId: string;
       name: string;
       reason: "global_substitute" | "category_match";
     }>;
     preferredIngredientId?: string | null;
   }
   ```

#### Socket.IO Event Model Additions

**New events, broadcast on any inventory/recipe change:**

| Event | Payload | Trigger | Subscribers |
|-------|---------|---------|-------------|
| `recipe:makeable-changed` | `{ recipeId, overallStatus, lines }` | Ingredient stock change, category hierarchy change, substitute rule change | Patron/Bartender |
| `ingredient:substitutes-changed` | `{ ingredientId, substitutes: [...] }` | Substitute rule added/removed | Barback, Bartender (if showing recipe detail) |
| `category:hierarchy-changed` | `{ categoryId, parentId, ... }` | Category assigned new parent | All 3 (refetch category list) |
| `inventory:sync` | Full makeable state for all recipes | On connection/reconnection | Patron/Bartender on Socket.IO `connect` |

**Implementation pattern:**

```typescript
app.put<{ Params: { id: string } }>("/api/ingredients/:id", async (request, reply) => {
  const updated = await db.update(ingredients).set(...).where(...).returning().get();
  
  app.io.emit("ingredient:updated", updated);

  // Fetch all recipes using this ingredient's category (or descendants)
  const affectedRecipes = await db
    .select({ id: recipes.id })
    .from(recipes)
    .innerJoin(recipeIngredients, eq(recipes.id, recipeIngredients.recipeId))
    .where(isInCategoryHierarchy(recipeIngredients.categoryId, updated.categoryId))
    .all();

  // Recompute makeable for each affected recipe and emit
  for (const recipe of affectedRecipes) {
    const makeable = computeMakeable(recipe.lines);
    app.io.emit("recipe:makeable-changed", {
      recipeId: recipe.id,
      ...makeable,
    });
  }

  return reply.send(updated);
});
```

## Data Flow & Component Boundaries

### New Components

| Component | Location | Responsibility | Interface |
|-----------|----------|-----------------|-----------|
| **Hierarchical Category Resolver** | `apps/server/src/services/categoryHierarchy.ts` | Compute ancestor/descendant relationships; return flattened category IDs | `getHierarchicalCategoryMembers(categoryId: string): string[]` |
| **Substitution Engine** | `apps/server/src/services/substitutionEngine.ts` | Fetch global substitute rules + recipe-line overrides; compute available substitutes | `getSubstitutes(primaryId: string, recipeLineId: string): Ingredient[]` |
| **MCP Server** | `apps/server/src/mcp/server.ts` | Expose recipe/ingredient/category CRUD as MCP tools | Plugin registration + `/api/mcp/tool` endpoint |
| **Backfill Worker** | `apps/server/src/services/categoryBackfiller.ts` | Call Claude Vision on ingredient photos; suggest new categories | `backfillCategories(ingredientIds?: string[], dryRun?: boolean): BackfillResult[]` |

### Modified Components

| Component | Change | Rationale |
|-----------|--------|-----------|
| `apps/server/src/db/schema.ts` | Add `categories.parentId`, `recipeIngredients.preferredIngredientId`, + 2 new join tables | Schema evolution for hierarchical categories + substitute metadata |
| `apps/server/src/services/makeableEngine.ts` | Rewrite category-membership check to use recursive CTE; add substitution logic | Support hierarchical matching + return substitute options |
| `apps/server/src/routes/ingredients.ts` | Add POST/DELETE routes for `/api/ingredients/:id/substitutes` | Manage substitute rules |
| `apps/server/src/routes/recipes.ts` | Add GET `/api/recipes/:recipeId/substitutions` endpoint; emit Socket.IO events | Surface substitution suggestions; sync all screens |
| `apps/server/src/routes/categories.ts` | Extend fetch to return hierarchy; add POST `/api/admin/categories/backfill` | Support hierarchical UI + backfill operation |
| `apps/server/src/index.ts` | Register MCP plugin | Bootstrap the MCP server |
| `packages/shared/src/schemas.ts` | Extend recipe/ingredient/category Zod schemas | Validate new fields across REST + MCP |
| All 3 frontend apps | Display substitution suggestions; show category hierarchy; sort alphabetically | UX manifestation of new data |

## Build Order & Phase Dependencies

```
Phase 1: Hierarchical Categories (blocks features 3, 4, 5, 6)
├─ Schema: add parentId to categories
├─ computeMakeable(): expand category matching to hierarchy
├─ Barback UI: category tree picker for ingredient add/edit
└─ Bartender UI: show category hierarchy in recipe browser

Phase 2a: Ingredient Substitutes (parallel, depends on #1)
├─ Schema: ingredientSubstitutes join table
├─ Routes: POST/DELETE /api/ingredients/:id/substitutes
└─ Barback UI: manage substitute rules per ingredient

Phase 2b: Recipe-Line Preferred Picks (parallel, depends on #1)
├─ Schema: recipeIngredients.preferredIngredientId
├─ Routes: extend recipe save/edit to include preferred pick
├─ Barback UI: optional preferred-ingredient picker on recipe lines
└─ Bartender UI: show preferred pick as hint in recipe detail

Phase 2c: Substitution Suggestions (parallel, depends on 2a + 2b)
├─ computeMakeable(): fetch and return substitute options for yellow lines
├─ Route: GET /api/recipes/:recipeId/substitutions
├─ Bartender UI: show suggestions when hovering/tapping yellow line
└─ Patron UI: show suggestions when browsing yellow recipe

Phase 3: Category Backfill Pass (depends on #1, 2a, 2c)
├─ Service: categoryBackfiller.ts (Claude Vision + category matching)
├─ Route: POST /api/admin/categories/backfill
└─ Barback UI: trigger button + progress/results view

Phase 4: AI Bottle-Recognition Improvements (depends on #1, 3)
├─ Extend bottlesRoutes to call Claude with hierarchical category list
├─ Prompt tells Claude to pick specific child category, not just parent
├─ Route: POST /api/bottles/recognize (existing, enhanced)
└─ Barback UI: no change (uses existing add-ingredient flow)

Phase 5: Alphabetical Sorting (independent, can run parallel to #1–3)
├─ Backend: Drizzle orderBy(asc(name)) in queries
└─ Frontend: sort bottles/recipes by name in all 3 apps

Phase 6: MCP Server (depends on all above)
├─ Fastify plugin + /api/mcp endpoint
├─ Tool handlers wrap existing route handlers
└─ Tests: verify MCP tool calls produce same results as direct API calls
```

## Integration Points Summary

### Schema Changes

| Change | Scope | Rationale |
|--------|-------|-----------|
| `categories.parentId` | Add nullable text column, FK self-reference | Self-referential hierarchy (recursive CTE in queries) |
| `ingredientSubstitutes` | New table | Flat list of substitution rules (asymmetric direction) |
| `recipeIngredientSubstituteOverrides` | New table | Per-recipe-line exception handling |
| `recipeIngredients.preferredIngredientId` | Add nullable text column, FK to ingredients | UI hint for bartender (not a hard lock) |

### New Routes

| Method | Path | Purpose | Phase |
|--------|------|---------|-------|
| GET | `/api/categories` | Fetch full hierarchy (each category includes children) | 1 |
| PUT | `/api/categories/:id` | Update category (e.g., reassign parent) | 1 |
| POST | `/api/ingredients/:id/substitutes` | Add substitute rule | 2a |
| DELETE | `/api/ingredients/:id/substitutes/:substituteId` | Remove substitute rule | 2a |
| GET | `/api/recipes/:recipeId/substitutions` | Compute current suggestions | 2c |
| POST | `/api/admin/categories/backfill` | Trigger re-categorization | 3 |
| POST | `/api/mcp/tool` | MCP tool invocation | 6 |

### Frontend Changes

| Screen | Change | Phase |
|--------|--------|-------|
| Barback | Category tree picker (add/edit ingredient) | 1 |
| Barback | Substitute rule manager (edit ingredient detail) | 2a |
| Barback | Preferred-ingredient picker on recipe lines | 2b |
| Barback | Backfill trigger button + results view | 3 |
| Bartender | Category hierarchy display | 1 |
| Bartender | Substitution suggestions on yellow recipes | 2c |
| Patron | Substitution suggestions on yellow recipes | 2c |
| All | Alphabetical sort on bottle/recipe lists | 5 |

## Patterns to Follow

### Pattern 1: Hierarchical Queries — Recursive CTE

```typescript
// Whenever category membership must expand to descendants:
const allCategoryIds = db.sql`
  WITH RECURSIVE cat_tree AS (
    SELECT id FROM categories WHERE id = ${rootId}
    UNION ALL
    SELECT c.id FROM categories c
    INNER JOIN cat_tree ct ON c.parent_id = ct.id
  )
  SELECT id FROM cat_tree
`.all();
```

**When:** Anytime you're matching against a category and descendants (ingredient filtering, recipe makeable checks).

### Pattern 2: Socket.IO Broadcast on Mutation

```typescript
// After any PUT/POST/DELETE that changes inventory/recipes/categories:
app.io.emit("inventory:changed", { entityType: "ingredient", id: result.id, ... });
```

**When:** Every ingredient/recipe/category/order mutation.

### Pattern 3: MCP Tool Handler = Wrapped Route Handler

```typescript
// Tool and route handler share the same validation + persistence logic:
export async function addIngredient(input: CreateIngredientSchema, db: Database) {
  // Logic here
}

// In route:
app.post("/api/ingredients", async (req) => {
  const result = await addIngredient(CreateIngredientSchema.parse(req.body), db);
  app.io.emit("ingredient:added", result);
  return reply.send(result);
});

// In MCP tool:
case "add-ingredient":
  const result = await addIngredient(CreateIngredientSchema.parse(toolInput), db);
  app.io.emit("ingredient:added", result);
  return result;
```

**When:** Any operation that should be available via both REST and MCP.

### Pattern 4: Per-Line Tri-State Rollup

```typescript
// computeMakeable() returns per-line status, then rolls up:
const overallStatus = lineStatuses.some(s => s.status === 'red')
  ? 'red'
  : lineStatuses.some(s => s.status === 'yellow')
    ? 'yellow'
    : 'green';
```

**When:** Anytime you're computing a recipe-level status from per-line states.

## Anti-Patterns to Avoid

### Anti-Pattern 1: Storing Computed Substitutes in the Ingredient Record

**Bad:** Save `ingredient.suggestedSubstitutes` as a JSON array every time a rule changes.

**Why bad:** Every time you add a substitute rule (A → B), you'd need to UPDATE ingredient A. If a category hierarchy changes, all descendants' lists could become stale.

**Instead:** Compute substitutes on-the-fly in `computeMakeable()` or via `/api/recipes/:recipeId/substitutions`, query the join tables live.

### Anti-Pattern 2: Embedding Hierarchical Paths in the Category Name

**Bad:** Store "Whiskey > Bourbon > Buffalo Trace" in the category name.

**Why bad:** Names become verbose, typo-prone, and immovable.

**Instead:** Use `parentId` FK + recursive queries to traverse the hierarchy.

### Anti-Pattern 3: Separate Closure Table Without a Clear Depth Limit

**Bad:** Use a closure table (ancestor/descendant relationships stored explicitly) for a 2–3 level hierarchy.

**Why bad:** Overkill for shallow hierarchies; adds a join table, migration complexity, and a backfill step on every hierarchy change.

**Instead:** Use self-referencing `parentId` column + recursive CTE (simpler, sufficient for this app's scope).

### Anti-Pattern 4: Bidirectional Substitute Rules Without Explicit Direction

**Bad:** Store only one row per substitution (A ↔ B is "bidirectional" by default).

**Why bad:** Most substitutions are asymmetric in practice (Campari → Aperol is OK, but Aperol → Campari might not match flavor profiles).

**Instead:** Store rules directionally. Add a second row if bidirectional substitution is actually desired.

### Anti-Pattern 5: Storing Suggested Substitutes in the Order/Recipe Record

**Bad:** When creating an order, compute suggestions and store them on the order record for history.

**Why bad:** Suggestions become stale if inventory changes post-order; every order carries redundant data.

**Instead:** Suggestions are ephemeral, computed at render time from current inventory.

## Scalability Considerations

| Concern | At 100 Ingredients | At 1,000 Ingredients | At 10,000 Ingredients |
|---------|-------------------|----------------------|----------------------|
| Hierarchical category membership checks | Recursive CTE is O(depth), typically 2–3 levels → negligible | Still O(depth), no change | Still O(depth), no change |
| Substitute rule lookups per recipe | O(lines × substitutes), typically 5 lines × 3 rules → negligible | O(5 × 3) still; doesn't grow with ingredient count | Same — substitutes are curated per ingredient |
| Socket.IO broadcast volume | ~10 events/min (stock changes, order updates) | ~20 events/min | Still reasonable; scale with user actions, not data size |
| SQLite query performance | All queries sub-millisecond (in-process) | Still sub-millisecond | SQLite scales to tens of millions of rows; this app will never exceed low thousands |

**Conclusion:** No scaling concerns for this app's size. Hierarchical categories via recursive CTE and join-table substitutes remain efficient even at 10x current ingredient estimates.

## Sources

- **Codebase review:** `/home/gjohnson/src/my-bar/apps/server/src/db/schema.ts` (current schema), `makeableEngine.ts` (tri-state logic), `index.ts` (Fastify bootstrapping)
- **Drizzle ORM docs (context from CLAUDE.md):** Better-sqlite3 driver support, recursive CTE integration
- **SQLite documentation:** `WITH RECURSIVE` support (3.8.3+), recursive query performance
- **Existing v1.1 patterns:** Socket.IO event broadcasting (Phase 3/4), Zod schema reuse across REST + frontends (Phase 7/8), Claude Vision for image analysis (Phase 6/7/8)

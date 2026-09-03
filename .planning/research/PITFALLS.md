# Domain Pitfalls: Adding Hierarchical Categories, Substitutions, AI Re-categorization, and MCP to My Bar v1.2

**Domain:** Home bar management system with hierarchical ingredient categories, substitution logic, AI-driven re-categorization, and unauthenticated MCP server
**Researched:** 2026-09-03
**Overall Confidence:** MEDIUM (HIGH for database migration patterns and substitution logic; MEDIUM for AI data governance and LAN MCP security specifics)

---

## Critical Pitfalls

Mistakes that cause rewrites or major issues.

### Pitfall 1: Hierarchical Category Migration Orphaning Existing Recipe Lines

**What goes wrong:**

You have an existing `categories` table with flat category IDs: `id: 1, name: "Bourbon"`. Existing recipe lines reference this ID directly (`recipes_lines.categoryId = 1`). You retrofit the schema to add a `parent_id` column to categories, making it self-referential: some categories become children (e.g., "Kentucky Bourbon" with `parent_id = 1`), while the parent "Bourbon" gets `parent_id = NULL`.

During migration, you create new parent category records but forget to update the `recipes_lines` table to point to the new parent IDs. Now a recipe line that called for `categoryId = 1` (Bourbon) still references the old flat record, but the app's category lookup logic now only knows about hierarchical parent/child relationships. The makeable computation breaks because it can't resolve the ingredient category.

Alternatively, you add the `parent_id` column without a NOT NULL constraint, then later recipes reference a category that has been orphaned (its parent was deleted, or it was reassigned to a different parent). The recipe still has a valid categoryId in the DB, but the hierarchical traversal logic skips it entirely.

**Why it happens:**

- Hierarchical schema changes are complex: adding a self-referential foreign key to an existing table that has child records pointing to it creates a bidirectional dependency
- Migration scripts often assume existing data is "good enough" and don't validate that all references remain consistent after the schema change
- The app's `computeMakeable()` logic may be rewritten to traverse the hierarchy (parent → children), silently skipping records that don't fit the new tree shape
- Testing the migration with a full production dataset is often skipped; a small test dataset doesn't surface these gaps

**Consequences:**

- Recipes silently become "unmakeable" (missing ingredients) even though the ingredients are in stock
- The Patron screen shows drinks as unavailable when they should be available
- Bartender/Barback screens show incorrect missing-ingredient lists
- `computeMakeable()` crashes or returns null/undefined if it assumes all categoryIds have a parent/child relationship
- A rollback is required; data loss (manually-reassigned categories) is possible if not carefully backed up

**Prevention:**

1. **Design the migration in three phases (following SQL best practices):**
   ```sql
   -- Phase 1: Add parent_id column WITHOUT NOT NULL constraint
   ALTER TABLE categories ADD COLUMN parent_id INTEGER REFERENCES categories(id);
   
   -- Phase 2: Separate migration script: identify root categories and keep them as NULL
   -- (they remain valid, can still be referenced by recipe_lines)
   -- For truly hierarchical categories, create new parent records and update child refs
   UPDATE categories SET parent_id = (SELECT id FROM categories WHERE name = 'Brandy') 
   WHERE name IN ('Apple Brandy', 'Pear Brandy');
   
   -- Phase 3: Validate that all recipe_lines.categoryId references still exist
   SELECT DISTINCT recipe_lines.categoryId 
   FROM recipe_lines 
   LEFT JOIN categories ON recipe_lines.categoryId = categories.id 
   WHERE categories.id IS NULL; -- Should return zero rows
   ```
   Only after validation passes, make `parent_id` nullable and deploy the app.

2. **Implement a backward-compatible category lookup:**
   ```typescript
   // Even after adding parent/child structure, respect old flat category IDs
   async function resolveCategory(categoryId: string, categoryParentId?: string) {
     const category = await db.query.categories.findFirst({
       where: eq(schema.categories.id, categoryId)
     });
     
     if (!category) {
       throw new Error(`Category ${categoryId} not found`);
     }
     
     // If this category has children, return both the category and its children
     // If it has a parent, return the hierarchy starting from the root
     // This works regardless of whether the schema is flat or hierarchical
     return { category, childCategories: await getChildCategories(categoryId) };
   }
   ```

3. **Update `computeMakeable()` to handle both flat and hierarchical references:**
   ```typescript
   // Instead of assuming hierarchy, check if the recipe line references a category
   // that exists (whether it's a parent, child, or standalone flat category)
   function matchesCategory(recipeLineCategory: string, inventoryCategory: string) {
     if (recipeLineCategory === inventoryCategory) return true; // Direct match
     
     // Check if inventoryCategory is a child of recipeLineCategory
     return isChildOf(inventoryCategory, recipeLineCategory);
   }
   ```

4. **Add a data validation step as part of the migration:**
   ```typescript
   // After schema migration, run this check
   const orphanedLines = await db.execute(
     sql`SELECT recipe_lines.id, recipe_lines.recipeId, recipe_lines.categoryId 
         FROM recipe_lines 
         LEFT JOIN categories ON recipe_lines.categoryId = categories.id 
         WHERE categories.id IS NULL`
   );
   
   if (orphanedLines.length > 0) {
     throw new Error(`Migration failed: ${orphanedLines.length} recipe lines reference non-existent categories`);
   }
   ```

5. **Test the migration on a full production data dump:**
   - Run the migration script locally against a copy of the production DB
   - Verify that `computeMakeable()` still returns the same results before/after
   - Check that no recipes become unmakeable due to category orphaning

**Detection:**

- Patron screen shows drinks as unavailable when the Barback confirms all ingredients are in stock
- `computeMakeable()` crashes with "Cannot read property 'children' of undefined" when traversing categories
- Recipes that worked before the migration now have incorrect missing-ingredient lists
- Log shows: `[CATEGORY] Category ID 42 not found (orphaned reference)`
- Database query returns orphaned `recipe_lines.categoryId` values

---

### Pitfall 2: AI-Driven Re-Categorization Silently Overwriting Owner's Manual Assignments

**What goes wrong:**

The owner triggers the category backfill pass, which runs Claude on existing ingredients to re-categorize them into the new hierarchical taxonomy. Claude provides a new category for each ingredient, and the backfill script saves it directly to the DB without any review or confirmation step.

Later, the owner realizes that Claude mis-categorized 50 ingredients (e.g., all green liqueurs as "Herbal Liqueur" instead of distinguishing "Vermouth" as a separate child category), and all their manual corrections from v1.0/v1.1 (which took hours) are now overwritten and lost. There's no way to see what the previous values were (no audit log), and rolling back means re-running the whole backfill, which might hit different results due to web search variability.

Alternatively, Claude suggests a new hierarchical category for an ingredient, but the owner's choice was actually contextual — they had it classified as "Aperitivo" because they use it that way, but Claude reclassified it as "Amaro" based on the bottle's formal classification. The app now shows it in a different place in the Patron menu, breaking the owner's mental model of the inventory.

**Why it happens:**

- AI models can be confident but wrong; Claude's tasting-notes extraction and category suggestion is probabilistic, not deterministic
- Without a side-by-side reconciliation UI (like the existing Phase 8 bottle web-lookup backfill), the backfill script treats the new value as authoritative and saves it immediately
- No audit trail means you can't see what changed, when, or why
- The backfill process is all-or-nothing — if Claude provides a new category, it's assumed to be better and replaces the old one
- Testing the backfill on a few ingredients doesn't surface the systematic bias (e.g., Claude consistently over-categorizes or mislabels a specific liqueur type)

**Consequences:**

- Owner's curated inventory taxonomy is lost, requiring manual re-correction
- Recipes/cocktails that relied on the old categorization now behave differently
- Patron menu reorganizes unexpectedly (drinks no longer grouped the way the owner intended)
- No way to see the history of category changes; audit logs are missing
- Trust in AI-assisted features is damaged; owner disables the backfill feature permanently
- Re-running the backfill later might give different results (web search is not deterministic), making the situation worse

**Prevention:**

1. **Implement a two-step backfill with mandatory human review (matching Phase 8's web-lookup pattern):**
   ```typescript
   // Step 1: Claude suggests new categories, but don't save yet
   async function suggestCategorizationBackfill(ingredients: Ingredient[]) {
     const suggestions = [];
     for (const ingredient of ingredients) {
       const suggested = await claude.messages.create({
         model: 'claude-opus-5',
         max_tokens: 200,
         messages: [{
           role: 'user',
           content: `Recategorize this ingredient into the new hierarchical taxonomy (parent/child structure). Current: ${ingredient.category}. Name: ${ingredient.name}, Tasting notes: ${ingredient.tastingNotes}. Return JSON: { suggestedCategory, confidence: 0-100, reason }.`
         }]
       });
       suggestions.push({ ingredientId: ingredient.id, suggested });
     }
     return suggestions;
   }
   
   // Step 2: Show reconciliation UI to the owner
   // Render side-by-side: [Old Category] vs [Suggested Category]
   // Owner clicks "Keep," "Use New," or "Manual Pick" for each
   // Only save the ones the owner approves
   async function applyRecategorization(approvedChanges: { ingredientId, newCategory }[]) {
     for (const { ingredientId, newCategory } of approvedChanges) {
       await db.update(schema.ingredients)
         .set({ categoryId: newCategory })
         .where(eq(schema.ingredients.id, ingredientId));
     }
   }
   ```

2. **Add comprehensive audit logging:**
   ```typescript
   async function logCategoryChange(
     ingredientId: string,
     oldCategoryId: string,
     newCategoryId: string,
     source: 'manual' | 'ai_backfill',
     aiConfidence?: number,
     reason?: string
   ) {
     await db.insert(schema.auditLog).values({
       timestamp: new Date(),
       operation: 'category_change',
       entityId: ingredientId,
       oldValue: oldCategoryId,
       newValue: newCategoryId,
       source,
       aiConfidence,
       reason,
       userId: getCurrentUserId() // Or 'backfill_process' if autonomous
     });
   }
   ```

3. **Include confidence scores and reasoning in Claude's output:**
   ```typescript
   output_config: {
     format: 'json_schema',
     json_schema: z.object({
       suggestedCategory: z.string(),
       confidence: z.number().min(0).max(100),
       reason: z.string(), // e.g., "Label identifies this as Amaro Averna"
       alternativeCategory: z.string().optional() // In case of ambiguity
     })
   }
   ```
   Show low-confidence suggestions (< 70%) with a "Review carefully" badge.

4. **Never batch-overwrite without confirmation:**
   - If running the backfill on 100 ingredients, show the top 10 suggestions first
   - Let the owner approve/reject those before proceeding to the next batch
   - This prevents one systematic error (e.g., Claude mislabels all Italian liqueurs) from affecting the entire inventory

5. **Provide a "Revert to Previous" option:**
   ```typescript
   // If the owner later realizes the backfill was wrong, show them the audit trail
   async function revertCategoryChanges(ingredientIds: string[]) {
     const auditRecords = await db.query.auditLog.findMany({
       where: and(
         inArray(schema.auditLog.entityId, ingredientIds),
         eq(schema.auditLog.operation, 'category_change'),
         eq(schema.auditLog.source, 'ai_backfill')
       ),
       orderBy: desc(schema.auditLog.timestamp)
     });
     
     // Show the chain of changes; let owner pick a point to revert to
     return auditRecords;
   }
   ```

6. **Test the backfill on a subset and compare results:**
   - Before running the full backfill, test on 10 randomly selected ingredients
   - Compare Claude's suggestions to the owner's manual categorization
   - Calculate agreement rate; if < 85%, pause and ask the owner to review the backfill logic

**Detection:**

- Owner reports: "All my categories got reset/changed after the backfill"
- Audit log shows bulk category changes but no user confirmation step
- Database query reveals categories with very high churn (many changes in a short time)
- Patron/Bartender screens reorganize unexpectedly after backfill
- Owner manually re-categorizes ingredients back to previous values
- Log shows: `[BACKFILL] Changed 50 categories without approval`

---

### Pitfall 3: Circular Substitution References in Flat Substitutes List

**What goes wrong:**

The ingredient schema now allows a flat list of substitute ingredient IDs:
```json
{
  "id": "uuid-for-campari",
  "name": "Campari",
  "substitutes": ["uuid-for-cappelletti", "uuid-for-inferno-bitter"]
}
```

During data entry or via AI-assisted population, a circular reference is created:
- Campari has Cappelletti as a substitute
- Cappelletti has St. Agrestis as a substitute
- St. Agrestis has Campari as a substitute (cycle!)

When the Bartender asks for substitution suggestions, the app's substitute-finding logic traverses the list:
```typescript
function findSubstitutes(ingredientId: string, visited = new Set()): Ingredient[] {
  if (visited.has(ingredientId)) return []; // No cycle check initially!
  visited.add(ingredientId);
  
  const ingredient = db.getIngredient(ingredientId);
  const directSubstitutes = ingredient.substitutes.map(id => db.getIngredient(id));
  const transitiveSubstitutes = directSubstitutes.flatMap(sub => 
    findSubstitutes(sub.id, visited) // This recurses!
  );
  
  return [...directSubstitutes, ...transitiveSubstitutes];
}
```

Without proper cycle detection, this recurses infinitely or until the stack overflows, crashing the API. Even with cycle detection, the circular reference creates confusing UX:
- The Bartender looks for a substitute for Campari and sees [Cappelletti, St. Agrestis]
- Later, they ask for a substitute for St. Agrestis and see [Campari, Cappelletti, St. Agrestis] (Campari is suggested as a substitute for itself, transitively)

**Why it happens:**

- Substitutes are typically one-directional in real life (A can substitute for B, but B might not substitute for A)
- The flat list structure doesn't enforce a DAG (directed acyclic graph); it's just a list of IDs
- If the substitutes list is populated via AI or bulk import, no validation checks for cycles
- A circular reference might even be semantifally correct for some ingredients (e.g., two bitter liqueurs can substitute for each other), but the app treats it as a mistake

**Consequences:**

- API crash (stack overflow) when asking for substitutes
- Bartender screen gets stuck in a loop while loading substitution suggestions
- Incorrect makeable status if the substitution logic is used in `computeMakeable()` (a recipe requiring Campari could use St. Agrestis, which could use Campari, creating a circular "oh it's makeable because of this cycle" logic)
- Silent incorrect suggestions if cycle detection is rudimentary (Campari suggested as a substitute for itself)

**Prevention:**

1. **Implement robust cycle detection in the substitutes graph:**
   ```typescript
   function findSubstitutes(ingredientId: string, visited: Set<string> = new Set()): Ingredient[] {
     if (visited.has(ingredientId)) {
       return []; // Prevent infinite recursion
     }
     
     visited.add(ingredientId);
     const ingredient = db.getIngredient(ingredientId);
     
     if (!ingredient.substitutes) return [];
     
     const directSubstitutes = ingredient.substitutes
       .map(id => db.getIngredient(id))
       .filter(sub => sub && !visited.has(sub.id)); // Skip already-visited
     
     const transitiveSubstitutes = directSubstitutes.flatMap(sub =>
       findSubstitutes(sub.id, new Set(visited)) // Pass a copy of visited to each branch
     );
     
     return [...directSubstitutes, ...transitiveSubstitutes];
   }
   ```

2. **Validate the substitutes graph at write time (when saving an ingredient):**
   ```typescript
   // Before saving an ingredient's substitutes list, validate no cycles exist
   async function validateSubstitutesNoCycle(ingredientId: string, substitutes: string[]) {
     const visited = new Set<string>();
     
     async function hasCycle(id: string): Promise<boolean> {
       if (visited.has(id)) return true; // Cycle detected
       visited.add(id);
       
       const ing = await db.getIngredient(id);
       for (const subId of ing.substitutes || []) {
         if (await hasCycle(subId)) return true;
       }
       
       visited.delete(id); // Backtrack for other paths
       return false;
     }
     
     const cycleDetected = await hasCycle(ingredientId);
     if (cycleDetected) {
       throw new Error(`Circular substitution reference detected for ${ingredientId}`);
     }
   }
   ```

3. **Document substitution direction explicitly:**
   ```typescript
   interface SubstituteLink {
     ingredientId: string;
     canSubstituteFor: string; // The ID of the ingredient this can replace
     confidence: number; // 0-100, how confident is the substitution
     reason?: string; // e.g., "Similar ABV and flavor profile"
   }
   ```
   This makes it clear: "Cappelletti can substitute for Campari," not a symmetric relationship.

4. **Limit substitution depth to prevent accidental deep chains:**
   ```typescript
   const MAX_SUBSTITUTION_DEPTH = 2; // Only traverse 2 levels deep
   
   function findSubstitutes(ingredientId: string, depth: number = 0): Ingredient[] {
     if (depth > MAX_SUBSTITUTION_DEPTH) return [];
     // ... rest of logic
   }
   ```

5. **Test substitution logic with a graph-based test suite:**
   ```typescript
   // Unit tests for substitution cycles
   it('should not infinitely recurse on cyclic substitutes', () => {
     // Create: A → B → C → A (cycle)
     const subs = findSubstitutes('A');
     expect(subs.length).toBeLessThan(10); // Reasonable limit
     expect(subs).not.toContain(expect.objectContaining({ id: 'A' })); // No self-substitution
   });
   ```

**Detection:**

- API crashes with "Maximum call stack size exceeded" when fetching substitutes
- Bartender screen hangs indefinitely while loading substitution suggestions
- Makeable computation returns incorrect results for recipes using substitutes
- Database query reveals circular references (e.g., ingredient X has Y in substitutes, Y has Z, Z has X)
- Log shows: `[SUBSTITUTES] Cycle detected: A → B → C → A`

---

### Pitfall 4: MCP Server Exposed on Home Network with No Authentication

**What goes wrong:**

You deploy an MCP server on the home Pi, exposing the REST API as MCP tools (create recipe, add ingredient, edit category, delete inventory). The server binds to `0.0.0.0:3001` (all network interfaces) with no authentication, trusting that the home network is private and safe.

A few weeks later:
- The owner's phone is on the home wifi, and a malicious app installed from the app store makes a request to `http://192.168.1.100:3001` and starts creating junk recipes
- A visitor on the home wifi networks the bar system and uses the MCP API to delete all recipes
- The home network is later connected to a guest wifi, and someone with network access tools scans for open ports and finds the MCP server

The MCP server has no rate limiting, no audit trail, and no authentication. By the time the owner notices the damage (junk data, missing recipes, ingredients deleted), the attacker is long gone.

**Why it happens:**

- MCP servers default to no authentication (the specification doesn't mandate it)
- "Home network" is assumed to be trusted, which is weaker than it seems (shared with devices, guests, other family members, smart home devices)
- Binding to `0.0.0.0` means the server listens on all network interfaces, including ones reachable by any device on the network
- No rate limiting is implemented because the app is small and "won't be hit with 10,000 requests/second"
- An audit trail is deferred because "it's just for me and trusted users"

**Consequences:**

- Database corrupted with junk or deleted data
- No way to trace who made changes (no audit log)
- MCP feature is disabled permanently because it's untrusted
- Owner has to restore from backup or manually re-enter data
- Privacy violation if the attacker reads API responses (e.g., lists of recipes, ingredient details)

**Prevention:**

1. **Bind the MCP server to localhost only:**
   ```typescript
   // Instead of 0.0.0.0, bind to 127.0.0.1 or ::1
   const mcpServer = createServer((req, res) => {
     // MCP handler
   });
   
   mcpServer.listen(3001, '127.0.0.1', () => {
     console.log('MCP server listening on 127.0.0.1:3001 (local only)');
   });
   ```
   This ensures the MCP server is only reachable from the same machine, not from other devices on the network.

2. **If remote access from Claude Desktop/Claude Code on another machine is needed, use a reverse proxy with authentication:**
   ```bash
   # Use a reverse proxy like Caddy or nginx with basic auth or token auth
   # Example: /etc/caddy/Caddyfile
   mcp.local {
     basicauth / {
       barowner password-hash
     }
     reverse_proxy http://127.0.0.1:3001
   }
   ```

3. **Implement rate limiting on MCP write operations:**
   ```typescript
   const rateLimiter = new Map<string, { count: number; resetAt: number }>();
   
   function checkRateLimit(clientId: string, limit: number = 10, windowMs: number = 60000) {
     const now = Date.now();
     const record = rateLimiter.get(clientId) || { count: 0, resetAt: now + windowMs };
     
     if (now > record.resetAt) {
       record.count = 0;
       record.resetAt = now + windowMs;
     }
     
     record.count++;
     rateLimiter.set(clientId, record);
     
     if (record.count > limit) {
       throw new Error(`Rate limit exceeded: ${limit} writes per minute`);
     }
   }
   
   mcpServer.post('/tools/create-recipe', (req, res) => {
     checkRateLimit(req.ip, 5); // Max 5 recipes per minute from this IP
     // ... create recipe
   });
   ```

4. **Add audit logging for all MCP operations:**
   ```typescript
   async function auditMcpOperation(
     operation: string,
     clientId: string,
     input: unknown,
     result: unknown,
     error?: Error
   ) {
     await db.insert(schema.auditLog).values({
       timestamp: new Date(),
       operation: `mcp_${operation}`,
       clientId,
       inputData: JSON.stringify(input),
       resultData: JSON.stringify(result),
       errorMessage: error?.message,
       success: !error
     });
   }
   
   mcpServer.post('/tools/create-recipe', async (req, res) => {
     const { body } = req;
     try {
       const result = await createRecipe(body);
       await auditMcpOperation('create_recipe', req.ip, body, result);
       res.json(result);
     } catch (error) {
       await auditMcpOperation('create_recipe', req.ip, body, null, error as Error);
       res.status(400).json({ error: error instanceof Error ? error.message : 'Unknown error' });
     }
   });
   ```

5. **Separate read and write permissions:**
   ```typescript
   // Read operations (list recipes, get ingredient) → allowed without limits
   // Write operations (create, edit, delete) → require rate limiting + audit logging
   mcpServer.get('/recipes', (req, res) => {
     // No rate limit, no auth required
     res.json(getAllRecipes());
   });
   
   mcpServer.post('/recipes', (req, res) => {
     checkRateLimit(req.ip, 5); // Rate limit writes
     // ... create recipe
   });
   ```

6. **Document the trust model explicitly:**
   - "MCP server is for trusted home network use only; it has no authentication. If you need to expose it outside the home network, use a reverse proxy with authentication."
   - Add a warning in the config: "MCP server binds to localhost by default. If you change this to 0.0.0.0, understand the security implications."

**Detection:**

- Database has sudden influx of junk recipes/ingredients created rapidly
- Audit log shows large batch of operations from an unknown source
- User reports: "My MCP recipes are gone / have been altered"
- Scan network ports reveals MCP server listening on 0.0.0.0
- Claude Desktop/Code connects to MCP server from outside the home network without any auth challenge

---

## Moderate Pitfalls

### Pitfall 5: Substitutes Belonging to Incompatible Categories Breaking Makeable Status

**What goes wrong:**

A recipe line calls for "Lime Juice" (a category: Citrus Juice). The substitutes list for "Lime Juice" includes "Lemon Juice" (also Citrus Juice) — reasonable.

But the owner or AI populates the substitutes list incorrectly, adding "Grenadine" (a Syrup) as a substitute for "Lime Juice." When the Bartender asks for substitution suggestions, the app suggests "Grenadine" as a substitute for "Lime Juice" in a cocktail recipe.

The Bartender, trusting the suggestion, makes the drink with Grenadine instead of lime juice. The result is undrinkable.

More subtly, if the substitution logic is wired into `computeMakeable()`, a recipe requiring lime juice might be marked as "makeable" if Grenadine is in stock, which is wrong — the recipe's taste would be destroyed.

**Why it happens:**

- Substitutes are validated by ID only; there's no category check ensuring the substitute belongs to a compatible category
- AI-generated substitutes might include plausible-sounding but incompatible options (Grenadine is a liqueur/syrup, lime juice is an acid; they don't substitute)
- The flat substitutes list doesn't enforce semantic compatibility
- Testing assumes all substitutes are correct; edge cases are skipped

**Consequences:**

- Bartender uses incompatible substitute, ruins the drink
- Recipe makeable status is wrong (appears makeable when it's not, or vice versa)
- Patron orders are fulfilled incorrectly
- Owner's trust in the substitution suggestions is damaged

**Prevention:**

1. **Require substitutes to belong to the same category (or a compatible parent category):**
   ```typescript
   interface Ingredient {
     id: string;
     name: string;
     categoryId: string;
     substitutes: {
       ingredientId: string;
       compatibility: 'exact' | 'partial' | 'emergency'; // Semantic tag
     }[];
   }
   
   async function validateSubstitute(originalId: string, substituteId: string) {
     const original = await db.getIngredient(originalId);
     const substitute = await db.getIngredient(substituteId);
     
     // Both must be in the same category (or one in the parent of the other)
     const compatibleCategory = 
       original.categoryId === substitute.categoryId ||
       (await isChildOf(substitute.categoryId, original.categoryId)) ||
       (await isChildOf(original.categoryId, substitute.categoryId));
     
     if (!compatibleCategory) {
       throw new Error(
         `Cannot substitute ${substitute.name} (category: ${substitute.category}) for ${original.name} (category: ${original.category})`
       );
     }
   }
   ```

2. **Add a compatibility tag to each substitution link:**
   ```typescript
   enum CompatibilityLevel {
     Exact = 'exact',         // 1:1 swap, no changes needed
     Partial = 'partial',     // Similar but may affect taste/texture
     Emergency = 'emergency'  // Last resort; breaks the recipe intent
   }
   
   interface SubstituteLink {
     ingredientId: string;
     compatibility: CompatibilityLevel;
   }
   
   // When suggesting substitutes, filter based on need:
   // - Bartender asks: "What can I use?" → show Exact + Partial
   // - Recipe is unmakeable: "Is there any alternative?" → show Emergency
   ```

3. **Show compatibility warnings in the UI:**
   ```typescript
   // In Bartender substitution UI
   <SubstituteOption>
     <Name>Grenadine</Name>
     <CompatibilityBadge level="emergency">
       ⚠️ Emergency only — will significantly change the drink's taste
     </CompatibilityBadge>
   </SubstituteOption>
   ```

4. **Never use incompatible substitutes in `computeMakeable()`:**
   ```typescript
   // Don't mark a recipe as makeable via an incompatible substitute
   function computeMakeable(recipe: Recipe, inventory: Ingredient[]): MakeableStatus {
     for (const line of recipe.ingredients) {
       const inStock = inventory.find(i => i.id === line.ingredientId);
       
       if (inStock) continue; // Exact ingredient available
       
       // Check substitutes, but only "exact" and "partial" compatibility
       const validSubstitutes = line.substitutes?.filter(s => 
         s.compatibility !== 'emergency'
       ) || [];
       
       const hasSubstitute = validSubstitutes.some(s =>
         inventory.find(i => i.id === s.ingredientId)
       );
       
       if (!hasSubstitute) {
         return { makeable: false, missingIngredient: line };
       }
     }
     
     return { makeable: true };
   }
   ```

5. **Validate substitutes at import/AI population time:**
   ```typescript
   // When Claude suggests substitutes, validate them
   async function validateClaudeSubstitutes(suggestions: { originalId: string; substituteId: string }[]) {
     const invalid = [];
     
     for (const { originalId, substituteId } of suggestions) {
       try {
         await validateSubstitute(originalId, substituteId);
       } catch (e) {
         invalid.push({ originalId, substituteId, reason: (e as Error).message });
       }
     }
     
     if (invalid.length > 0) {
       console.warn('Invalid substitutes rejected:', invalid);
       return suggestions.filter(s => !invalid.find(i => 
         i.originalId === s.originalId && i.substituteId === s.substituteId
       ));
     }
     
     return suggestions;
   }
   ```

**Detection:**

- Bartender uses an incompatible substitute and the drink tastes wrong
- Recipe marked as "makeable" but Bartender can't actually make it with the suggested substitute
- Database query reveals substitutes from different categories
- User reports: "The app suggested Syrup for Juice, which doesn't make sense"

---

### Pitfall 6: Claude Web-Search Tool Rate Limits Causing Incomplete Categorization Backfill

**What goes wrong:**

The owner triggers the category backfill pass on 150 ingredients. For each ingredient, the app calls Claude with the `web_search_20250305` tool to cross-check the bottle's tasting notes and assign it to the new hierarchical category.

After processing 60 ingredients, Claude returns an error: `error_code: "too_many_requests"`. The rate limit for the organization's web search is 10 searches per minute (or similar), and the app just hit it.

The backfill script catches the error, logs it, and silently skips the remaining 90 ingredients. The owner assumes all 150 were backfilled, but only 60 were categorized. The other 90 still have old flat categories, creating an inconsistent state where some ingredients are in the new hierarchy and some are in the old flat system.

Later, recipes that use the 90 un-backfilled ingredients behave unexpectedly.

**Why it happens:**

- Claude's web_search tool has per-organization rate limits (throttled in Batches API to protect shared capacity)
- The backfill script doesn't implement exponential backoff; it assumes the rate limit won't be hit
- Error handling is rudimentary: catch, log, continue (silently skip)
- No user notification when the backfill is paused due to rate limit
- The owner doesn't know which ingredients were processed and which weren't

**Consequences:**

- Partial backfill leaves the database in an inconsistent state
- 90 ingredients still reference old flat categories, breaking the hierarchical structure
- Recipe queries for "give me all Brandy recipes" might miss ingredients in the old flat system
- Backfill has to be re-run, incurring more API costs
- Owner doesn't know which ingredients are "fixed" and which still need backfilling

**Prevention:**

1. **Implement exponential backoff and retry logic:**
   ```typescript
   async function backfillWithRetry(ingredient: Ingredient, maxRetries: number = 3) {
     for (let attempt = 0; attempt < maxRetries; attempt++) {
       try {
         const categorized = await claude.messages.create({
           model: 'claude-opus-5',
           max_tokens: 200,
           messages: [{
             role: 'user',
             content: `Recategorize ${ingredient.name} into the hierarchical taxonomy...`
           }],
           tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 1 }]
         });
         return categorized;
       } catch (error) {
         if (error instanceof Error && error.message.includes('too_many_requests')) {
           const backoffMs = 1000 * Math.pow(2, attempt); // 1s, 2s, 4s
           console.log(`Rate limited. Waiting ${backoffMs}ms before retry...`);
           await new Promise(r => setTimeout(r, backoffMs));
         } else {
           throw error;
         }
       }
     }
     throw new Error(`Failed after ${maxRetries} retries`);
   }
   ```

2. **Batch the backfill and respect rate limits:**
   ```typescript
   async function backfillIngredients(ingredients: Ingredient[]) {
     const batchSize = 5; // Process 5 at a time, respecting the org's rate limit
     const processed: Ingredient[] = [];
     const failed: Ingredient[] = [];
     
     for (let i = 0; i < ingredients.length; i += batchSize) {
       const batch = ingredients.slice(i, i + batchSize);
       
       for (const ingredient of batch) {
         try {
           const categorized = await backfillWithRetry(ingredient);
           processed.push(categorized);
           
           // Save immediately (don't batch saves)
           await db.update(schema.ingredients)
             .set({ categoryId: categorized.newCategoryId })
             .where(eq(schema.ingredients.id, ingredient.id));
         } catch (error) {
           failed.push(ingredient);
           console.error(`Failed to categorize ${ingredient.name}:`, error);
         }
       }
       
       // Wait before the next batch to spread out API calls
       await new Promise(r => setTimeout(r, 6000)); // 6 seconds between batches
     }
     
     return { processed, failed };
   }
   ```

3. **Track progress and notify the owner:**
   ```typescript
   async function backfillWithProgress(ingredients: Ingredient[]) {
     const progress = {
       total: ingredients.length,
       processed: 0,
       failed: 0,
       failedIds: [] as string[]
     };
     
     for (const ingredient of ingredients) {
       try {
         await backfillWithRetry(ingredient);
         progress.processed++;
       } catch (error) {
         progress.failed++;
         progress.failedIds.push(ingredient.id);
       }
       
       // Emit progress update (e.g., via Socket.IO to the Barback UI)
       emitProgressUpdate(progress);
     }
     
     // Final summary
     return {
       success: progress.failed === 0,
       summary: `Backfilled ${progress.processed}/${progress.total}. Failed: ${progress.failed}.`,
       failedIngredients: progress.failedIds
     };
   }
   ```

4. **Allow resuming a partial backfill:**
   ```typescript
   async function resumeBackfill() {
     // Find ingredients still in old flat categories
     const uncategorized = await db.query.ingredients.findMany({
       where: not(eq(schema.ingredients.categoryId, null))
       // Filter by old schema markers or a "backfilled" flag
     });
     
     console.log(`Resuming backfill for ${uncategorized.length} remaining ingredients...`);
     return backfillWithProgress(uncategorized);
   }
   ```

5. **Estimate API costs upfront:**
   ```typescript
   // Before starting the backfill, show the owner the cost
   function estimateCost(ingredientCount: number): string {
     const searchesNeeded = ingredientCount;
     const costPer1000Searches = 10; // $10 per 1,000 searches (as of 2026)
     const estimatedCost = (searchesNeeded / 1000) * costPer1000Searches;
     
     return `This backfill will perform ~${searchesNeeded} web searches, costing ~$${estimatedCost.toFixed(2)}. Continue?`;
   }
   ```

**Detection:**

- Backfill completes with a "success" message, but only 60/150 ingredients were actually updated
- Database query shows mixed old and new category IDs
- Owner manually checks a few ingredients and sees they're still in old categories
- Log shows: `[BACKFILL] Rate limit hit after 60 ingredients`
- Audit log shows a gap in timestamps (long pause during the backfill)

---

### Pitfall 7: Stale or Wrong Web Search Results Mismatching Bottles During Backfill

**What goes wrong:**

Claude is re-categorizing ingredients using the `web_search` tool. For "Pimm's No. 1," Claude searches the web and finds:
- Official Pimm's website: "gin-based liqueur, herbal"
- A random blog: "Pimm's is a fruit juice mixer"
- A bartending forum: "Pimm's is an aperitif/digestif"

Claude, seeing multiple results, might choose the wrong one or hallucinate a synthesis. Alternatively, the web search returns a result for "Pimm's Energy Drink" (an unrelated product) instead of "Pimm's No. 1," and Claude categorizes the bottle as an "Energy Drink" in the database.

The owner doesn't notice until later when the Patron menu shows "Pimm's" under "Soft Drinks" instead of "Aperitivos."

**Why it happens:**

- Web search results are time-dependent and context-dependent
- Similar product names can lead to mismatches (Pimm's vs. Pimm's Energy)
- Claude's `web_search` tool returns multiple results; if the top result is wrong or outdated, Claude might use it
- No validation checks whether the search result is actually about the product in question
- A low-confidence search is still saved without flagging it to the owner

**Consequences:**

- Wrong category assignments in the database
- Patron menu is misleading (Pimm's under "Soft Drinks")
- Recipes expecting Pimm's as an aperitif don't work as intended
- Owner has to manually recategorize bottles later
- Trust in AI-assisted features is damaged

**Prevention:**

1. **Include the product label/tasting notes in the web search query to disambiguate:**
   ```typescript
   // Instead of just "Pimm's"
   const query = `${ingredient.name} ${ingredient.tastingNotes || ''} liqueur category`;
   // This increases the chance of finding the correct product
   ```

2. **Require manual confirmation for any categorization based on web search:**
   ```typescript
   async function backfillWithWebSearch(ingredient: Ingredient) {
     const result = await claude.messages.create({
       model: 'claude-opus-5',
       max_tokens: 300,
       messages: [{
         role: 'user',
         content: `Search for "${ingredient.name}" and categorize it. Also return sources/URLs for your answer.`
       }],
       tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 2 }]
     });
     
     // Don't auto-save; return the suggestion for manual review
     return {
       ingredientId: ingredient.id,
       suggestedCategory: result.category,
       sources: result.sources,
       confidence: result.confidence
     };
   }
   
   // Show reconciliation UI to owner
   // "[Ingredient] Category suggestion: [Suggested] Sources: [URLs] [Review] [Accept] [Reject]"
   ```

3. **Add source tracking to category assignments:**
   ```typescript
   interface IngredientCategory {
     ingredientId: string;
     categoryId: string;
     source: 'manual' | 'ai_web_search';
     sourceUrl?: string;
     searchQuery?: string;
     confidence?: number;
     timestamp: Date;
   }
   
   // If later someone questions the category, you can see where it came from
   ```

4. **Validate web search results against known products:**
   ```typescript
   // After web search, cross-check against a known product database
   async function validateSearchResult(ingredient: Ingredient, searchResult: string): Promise<boolean> {
     // Check: does the search result mention the correct ABV, brand, origin?
     const relevantKeywords = [ingredient.abv, ingredient.brand, ingredient.origin].filter(Boolean);
     const hasKeywords = relevantKeywords.some(kw => searchResult.includes(kw as string));
     
     if (!hasKeywords) {
       console.warn(`Search result for "${ingredient.name}" may be mismatched`);
       return false; // Reject the categorization
     }
     
     return true;
   }
   ```

5. **Cap web search calls and alert on partial completion:**
   ```typescript
   // Using Batches API with max_uses to limit searches per ingredient
   tools: [{
     type: 'web_search_20250305',
     name: 'web_search',
     max_uses: 2 // Only 2 searches per ingredient to avoid over-researching
   }]
   ```

**Detection:**

- Owner checks a few ingredients post-backfill and finds wrong categories
- Audit log shows web search URLs that don't match the product
- Patron menu shows incorrect categories (e.g., alcohol under "Soft Drinks")
- User reports: "The backfill categorized Pimm's as an Energy Drink"

---

## Minor Pitfalls

### Pitfall 8: Alphabetical Sorting Breaking Insertion-Order Assumptions in Existing Code

**What goes wrong:**

The Barback inventory list was previously unsorted or insertion-order (newest first). Frontend and backend code assume this order:
```typescript
// Existing code in apps/bartender/routes/recipes.ts
const ingredients = await getIngredients();
// Assumption: ingredients[0] is the most recently added or the first one
const lastAdded = ingredients[0];
```

After implementing alphabetical sorting on the backend, `getIngredients()` now returns them sorted A-Z. The UI displays the list correctly, but the internal logic that assumes insertion-order breaks:
- "Last added ingredient" is no longer ingredients[0]
- Any code that indexes into the array by position is now wrong
- Pagination or slicing logic that worked before is off

**Why it happens:**

- Sorting is implemented on the server side, changing the API response order without updating clients
- Frontend code relies on implicit ordering assumptions (not documented)
- No migration guide for code that depended on the old ordering
- Testing is done manually; automated tests didn't catch this

**Consequences:**

- Barback UI shows the right list (sorted), but internal logic fails
- Pagination shows the wrong subset of ingredients
- "Quick access" or "recent" features break
- Performance regressions if code now has to search through a sorted list instead of accessing by position

**Prevention:**

1. **Implement sorting on the client side, not the server:**
   ```typescript
   // Server returns unsorted
   const ingredients = await db.query.ingredients.findMany();
   res.json(ingredients); // Not sorted
   
   // Client sorts it for display
   const Ingredients = () => {
     const [ingredients, setIngredients] = useState([]);
     
     useEffect(() => {
       const sorted = ingredients.sort((a, b) => a.name.localeCompare(b.name));
       setIngredients(sorted);
     }, []);
     
     return <IngredientList items={ingredients} />;
   };
   ```
   This way, backend APIs don't change, and code relying on insertion order still works.

2. **If server-side sorting is necessary, add an explicit `sort` parameter:**
   ```typescript
   // API endpoint
   GET /ingredients?sort=name&order=asc
   GET /ingredients?sort=dateAdded&order=desc
   
   // Client chooses the sort order, not a global change
   ```

3. **Add a `sortBy` field to the Ingredient schema to make sorting explicit:**
   ```typescript
   interface Ingredient {
     id: string;
     name: string;
     dateAdded: Date;
     // ... other fields
     _sortKey?: string; // Populated by API based on sort param
   }
   ```

4. **Update any code that relies on insertion order to use explicit queries:**
   ```typescript
   // Before: assumes ingredients[0] is the most recent
   // const mostRecent = ingredients[0];
   
   // After: explicit query
   const mostRecent = await db.query.ingredients.findFirst({
     orderBy: desc(schema.ingredients.dateAdded),
     limit: 1
   });
   ```

5. **Test that internal logic doesn't break when list order changes:**
   ```typescript
   it('should work with ingredients in any order', () => {
     const unsorted = [{ name: 'Zinfandel' }, { name: 'Bourbon' }];
     const sorted = [{ name: 'Bourbon' }, { name: 'Zinfandel' }];
     
     expect(getLastAdded(unsorted)).toEqual(getLastAdded(sorted)); // Should give same result
   });
   ```

**Detection:**

- Barback UI displays sorted list but pagination is off
- "Last added" feature shows wrong ingredient
- Unit tests pass, but manual testing reveals issues after sorting is deployed
- Performance regression (code now has to search instead of accessing by index)

---

### Pitfall 9: Backward Compatibility Break When Adding Substitution Support to Existing Recipe Lines

**What goes wrong:**

Existing recipe lines in the database have a schema like:
```typescript
{
  recipeId: uuid,
  categoryId: uuid,  // The line can use any ingredient in this category
  ingredientId?: uuid // Optional: if set, this specific ingredient is required (no substitution)
}
```

You add substitution support, which means a category-level recipe line now has an optional substitutes list. But the migration doesn't add the `substitutes` field to existing recipe lines; they all get `substitutes: undefined`.

Later, new recipe lines have `substitutes: [...]` populated, but old ones are missing it. The UI or API code that assumes all recipe lines have a substitutes field breaks:
```typescript
// Broken: assumes substitutes exists
const canSubstitute = line.substitutes.some(s => inventory[s.ingredientId]);
// → TypeError: Cannot read property 'some' of undefined
```

**Why it happens:**

- The migration script adds the column but doesn't populate it for existing rows
- New code is written assuming all recipe lines have the field
- No backward-compatibility check (e.g., `line.substitutes || []`)
- Testing uses only newly-created recipe lines, missing the edge case

**Consequences:**

- Existing recipes crash when loading or fetching substitutes
- Patron/Bartender screens show errors when displaying old recipes
- Backfill is needed to populate the substitutes field on all existing recipe lines
- Code has to be defensive (`?.` operators, fallbacks) to avoid crashes

**Prevention:**

1. **Default to an empty array if the field is missing:**
   ```typescript
   interface RecipeLine {
     recipeId: string;
     categoryId: string;
     ingredientId?: string;
     substitutes: { ingredientId: string; compatibility: string }[] = [];
   }
   
   // In queries/serializers
   const line = await db.query.recipeLines.findFirst(...);
   return {
     ...line,
     substitutes: line.substitutes || [] // Fallback for old records
   };
   ```

2. **Run a migration to populate the substitutes field:**
   ```sql
   -- migration.sql
   UPDATE recipe_lines 
   SET substitutes = '[]'::jsonb 
   WHERE substitutes IS NULL;
   ```

3. **Add NOT NULL constraint only after migration:**
   ```sql
   -- After the UPDATE above completes
   ALTER TABLE recipe_lines 
   ALTER COLUMN substitutes SET NOT NULL;
   ```

4. **Test with both old and new recipe lines:**
   ```typescript
   it('should handle old recipe lines without substitutes field', () => {
     const oldLine = { recipeId: '1', categoryId: 'bourbon' }; // No substitutes
     const newLine = { recipeId: '2', categoryId: 'bourbon', substitutes: [] };
     
     expect(() => getSubstitutions(oldLine)).not.toThrow();
     expect(getSubstitutions(oldLine)).toEqual([]);
   });
   ```

**Detection:**

- Existing recipes crash when loading in the UI: "Cannot read property 'some' of undefined"
- Patron screen shows error for old recipes
- Database query shows `substitutes IS NULL` for many rows
- New recipes work fine, but old ones are broken

---

## Phase-Specific Warnings

| Phase Topic | Likely Pitfall | Mitigation |
|-------------|---------------|------------|
| **Category Migration** | Orphaned recipe lines referencing flat categories that no longer exist after hierarchy is added | Use NOT VALID FK constraint, validate all references persist, test `computeMakeable()` before/after with production data |
| **AI Category Backfill** | Silently overwrites owner's manual category assignments with AI suggestions | Implement two-step backfill with reconciliation UI (matching Phase 8 web-lookup pattern); add audit logging; show confidence scores |
| **Substitution Schema** | Circular references in substitutes graph causing infinite recursion in substitution-finding logic | Implement cycle detection; validate no cycles when saving substitutes; limit recursion depth; test with graph-based unit tests |
| **Substitution UX** | Incompatible substitutes (e.g., Grenadine for Lime Juice) used in recipes or makeable computation | Require substitutes to match category; tag by compatibility level (Exact/Partial/Emergency); validate at write time; never use Emergency in makeable status |
| **MCP Server Deployment** | MCP server binds to 0.0.0.0 with no auth, allowing any device on home network to create/delete recipes | Bind to localhost only by default; use reverse proxy with auth if remote access needed; add rate limiting + audit logging; document trust model |
| **Web Search Rate Limits** | Claude web_search tool hits org rate limit mid-backfill; partial backfill leaves DB inconsistent | Implement exponential backoff + retry; batch requests with delays; track progress; allow resuming; estimate cost upfront |
| **Web Search Mismatches** | Wrong product matched in web search (e.g., Pimm's Energy instead of Pimm's No. 1); wrong category saved silently | Include label/tasting notes in search query; require manual confirmation before saving; track sources; validate against known ABV/brand |
| **Alphabetical Sorting** | Code assumes insertion order; sorting breaks pagination, "last added" features, or indexing logic | Sort client-side instead of server-side; use explicit sort parameters; update code that depends on insertion order; test with any order |
| **Backward Compatibility** | New recipe lines have `substitutes` field; old ones are NULL, causing "Cannot read property" crashes | Populate substitutes with empty array for all existing records; default to `[]` in queries; test with both old and new records |

---

## Sources

### Database Migration and Referential Integrity

- [Preserve Referential Integrity in Database Model Diagrams - Microsoft Office](https://support.microsoft.com/en-us/office/preserve-referential-integrity-in-database-model-diagrams-80f60e10-1238-48f7-ab59-2bd31b2f047a)
- [Data Validation During Migrations: Best Practices - digna](https://www.digna.ai/data-validation-during-migrations-best-practices)
- [Adding a Foreign Key to an Existing SQL Table - Baeldung on SQL](https://www.baeldung.com/sql/add-new-foreign-key)
- [SQLite How To Corrupt An SQLite Database File - SQLite Official Docs](https://www.sqlite.org/howtocorrupt.html)

### AI-Driven Data Re-categorization and Data Governance

- [When AI Fails, What Works? A Data-Driven Taxonomy of Real-World AI Risk Mitigation Strategies - arXiv](https://arxiv.org/pdf/2603.04259)
- [How to Categorize Data with AI in 30 Minutes - Numerous.ai](https://numerous.ai/blog/using-ai-to-categorize-data)

### MCP Server Security

- [MCP Security Risks & Best Practices: Enterprise Guide - TrueFoundry](https://www.truefoundry.com/blog/mcp-security-risks-best-practices)
- [Plug, Play, and Prey: The Security Risks of the Model Context Protocol - Microsoft Defender Cloud Blog](https://techcommunity.microsoft.com/blog/microsoftdefendercloudblog/plug-play-and-prey-the-security-risks-of-the-model-context-protocol/4410829)
- [MCP Security: Network-Exposed Servers Are Backdoors to Your Private Data - Trend Micro](https://trendmicro.com/vinfo/us/security/news/cybercrime-and-digital-threats/mcp-security-network-exposed-servers-are-backdoors-to-your-private-data)
- [MCP Security: Risks, Best Practices & How to Secure MCP Servers - StackHawk](https://www.stackhawk.com/blog/mcp-server-security-best-practices/)
- [MCP Security: Key Risks, Controls & Best Practices Explained - Reco](https://www.reco.ai/learn/mcp-security)
- [Agentic MCP Security Best Practices Guide - Cloud Security Alliance](https://labs.cloudsecurityalliance.org/agentic/agentic-mcp-security-best-practices-v1/)

### Ingredient Substitution Logic

- [Food Recipe Ingredient Substitution Ontology Design Pattern - ResearchGate](https://www.researchgate.net/publication/358255074_Food_Recipe_Ingredient_Substitution_Ontology_Design_Pattern)
- [Food Recipe Ingredient Substitution Ontology Design Pattern - PMC/NIH](https://pmc.ncbi.nlm.nih.gov/articles/PMC8837940/)
- [Frontiers in AI: Recipe Complexity and Substitution Logic](https://www.frontiersin.org/journals/artificial-intelligence/articles/10.3389/frai.2020.621766/full)

### Claude API Web Search Tool

- [Web Search Tool - Claude Platform Docs](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool)
- [Claude Pricing - Claude Platform Docs](https://platform.claude.com/docs/en/about-claude/pricing)
- [Rate Limits - Claude Platform Docs](https://platform.claude.com/docs/en/api/rate-limits)
- [Claude Code: Rate Limits, Pricing, and Alternatives - Northflank](https://northflank.com/blog/claude-rate-limits-claude-code-pricing-cost)

---

## Summary

v1.2's new features each introduce specific failure modes:

1. **Hierarchical Categories:** Retrofitting a parent/child structure onto existing flat references risks orphaning recipe lines or breaking `computeMakeable()`.
2. **AI-Driven Re-categorization:** Without a reconciliation UI and audit trail, AI suggestions silently overwrite owner's manual work.
3. **Substitution Logic:** Circular references, incompatible categories, and UX surprises can break recipes and makeable computation.
4. **MCP Server:** No authentication on a home LAN is riskier than it seems; rate limiting and audit logging are non-optional.
5. **Web Search Tool:** Rate limits, stale results, and partial backfills can leave the DB in an inconsistent state.
6. **Alphabetical Sorting:** Changing sort order breaks code with implicit insertion-order assumptions.

**Key prevention strategies:**
- Design migrations in phases (add column → validate → enforce constraint)
- Require two-step AI operations with human review (never silent overwrites)
- Validate substitutes graph for cycles and category compatibility at write time
- Bind MCP server to localhost; use reverse proxy with auth if remote access needed
- Implement exponential backoff for rate-limited API calls; batch and monitor progress
- Sort client-side or use explicit sort parameters; update code that depends on order
- Default gracefully to empty collections/fallback values for backward compatibility

None of these are insurmountable, but all require explicit preventive action during implementation. Skipping these will result in data loss, silent corruption, unreliable features, or broken deployments.

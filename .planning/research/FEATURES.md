# Feature Landscape: My Bar v1.2 "Bar Intelligence"

**Domain:** Home bar management with AI-assisted inventory and recipe systems
**Researched:** 2026-09-03
**Confidence:** MEDIUM-HIGH (industry sources + published APIs; MEDIUM on commercial apps due to limited documentation)

---

## Table Stakes

Features users expect in a home bar or cocktail recipe app. Missing these feels incomplete.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **Ingredient inventory tracking** | Core UX — patron/bartender need to know what's available right now | Low | My Bar v1.0 already ships this (via makeable tri-state) |
| **Recipe lookup by name** | "I want to make a Martini" — users search recipes | Low | v1.0 ships this |
| **Browse recipes by category** | Icon rails for Cocktails/Wine/Spirit type — discoverable browsing | Low | v1.0 ships this on Patron/Bartender |
| **Makeable/not-makeable status** | Central to trust — users must know if a drink can be made *right now* | Medium | v1.0 ships tri-state (green/yellow/red) with per-line substitution flags |
| **Search recipes by ingredient** | "What can I make with whiskey?" — common query pattern | Low | v1.0 ships this |
| **Alphabetical sorting** | Expected in any list-based app; users expect A-Z order on bottle/recipe lists | Low | **v1.2 active feature** — currently missing |

## Differentiators & Planned Features (v1.2)

Features that set the app apart or add significant value. Not universally expected, but valued by power users.

| Feature | Value Proposition | Complexity | Status | Notes |
|---------|-------------------|------------|--------|-------|
| **Ingredient substitution metadata** | "I don't have Campari, but I have St. Agrestis Inferno Bitter." — Barback can tag substitutable ingredients per bottle; AI recommendations use this data. | Medium | **v1.2 active** | Property of the *substitute* ingredient (symmetric or flat list). Real bartenders substitute based on flavor/body/bitterness profile, not strict category. Per-recipe-line override for rare exceptions (e.g., "this recipe needs *exactly* Campari, no substitutes") |
| **AI-assisted substitution suggestions** | When Patron/Bartender sees a drink is missing an ingredient, AI recommends a makeable alternative from what's in stock, ranked by fit. | High | **v1.2 active** | Depends on #1 (substitution metadata) + AI reasoning (Claude). Bartender/Barback can accept/dismiss; not auto-substituting (see Pitfalls). |
| **Recipe-line preferred pick (brand pointer)** | "The Negroni recipe line calls for Sweet Vermouth (category), but the owner prefers Carpano." — Optional informational pointer on category-level recipe lines, doesn't affect makeable status. | Low | **v1.2 active** | Differentiator, not table stakes. TheCocktailDB and most open DBs don't model this; only Cocktail Party app (custom notes) touches it. |
| **Hierarchical ingredient categories** | Current: flat list (Brandy, Vermouth, Amaro). Proposed: Brandy → [Apple Brandy, Pear Brandy, Cognac]. Recipe line calling for parent category accepts any child; line calling for specific child stays precise. | High | **v1.2 active** | Industry standard in bartending literature (spirits taxonomy) but rare in open cocktail DBs. This is a major schema change; impacts both makeable computation and UI browse/filter. |
| **Category-level browsing** | Click Brandy → see all brandy bottles + recipes that can be made with any brandy. Currently: recipes call out specific category only, no hierarchical roll-up. | Medium | **v1.2 active** (depends on hierarchical categories) | Follows from hierarchical categories; enables more flexible recipe browsing on Patron. |
| **AI bottle-recognition improvements** | Better tasting-notes extraction from label photos; AI-driven assignment into new granular category taxonomy on import. | Medium | **v1.2 active** | Phase 6 (bottle-recognition) validated; Phase 8 (web-lookup verification) validated. This is refinement + new taxonomy integration. |
| **Category backfill pass** | Owner-triggered re-categorization of existing ~50-100 already-inventoried bottles into the new hierarchical taxonomy, using same AI + web-lookup pattern as Phase 8. | Medium | **v1.2 active** | One-time admin task; owner initiates, AI proposes, owner confirms per bottle. Pattern already validated in Phase 8 (web-lookup backfill). |
| **MCP server** | Standalone MCP server exposing recipe/ingredient/category/glassware REST API to Claude Code / Claude Desktop. Owner can paste a recipe URL, photo, or YouTube video and have a recipe created, or add/edit ingredients, entirely from chat — no need to open Barback UI. | Medium | **v1.2 active** | Descoped from v1.1 Phase 7 (in-app recipe creation took priority); pulled into v1.2. Not many apps expose this; it's a differentiator. |

## Anti-Features

Features to explicitly NOT build or patterns to avoid.

| Anti-Feature | Why Avoid | What to Do Instead |
|--------------|-----------|-------------------|
| **Automatic substitution without user confirmation** | Silent substitution breaks trust — bartender looks at recipe, thinks "missing ingredient," then notices the system substituted without asking. Especially dangerous if the substitution changes flavor profile significantly (e.g., swapping Campari for dry vermouth). | Always show substitution as a suggestion/option, not automatic. Bartender/Patron explicitly accepts or rejects before the drink is made. |
| **Upfront substitution decisions for all inventory items** | Grocery delivery apps discovered: asking users to pick substitution options for each cart item causes 76% friction/abandonment, upwards of 10 minutes to complete. Applies equally to "choose substitutes for all bottles you own" flows. | Ask substitution only when needed — when a recipe is missing an ingredient and the bartender is looking for alternatives. Lazy evaluation, not upfront. |
| **Brand recommendations as a locked/required choice** | Conflicts with the "makeable" contract — if a recipe prefers a brand, and the user has a different brand of the same category, the drink should still be makeable. Over-constraining the recipe limits flexibility. | Preferred brand is informational only: "This recipe is best with Carpano, but you have Noilly Prat." Makeable status is independent. |
| **Mixing ingredient substitution with category hierarchy** | A recipe calling for "Brandy" should match any Brandy child (Apple Brandy, Pear Brandy, Cognac). But substitution is a separate relationship ("I ran out of Cognac, but I have Armagnac"). Conflating them in the data model creates ambiguity and breaks makeable computation. | Keep separate: category hierarchy is structural (parent-child), substitution is relational (ingredient A can substitute for ingredient B). Each recipe line references a category (+ optional locked ingredient), and substitution is looked up independently. |
| **Un-ranked or arbitrary substitution suggestion order** | If a recipe is missing Campari, and the user has both St. Agrestis Inferno Bitter and Fernet Branca in stock, the order matters. Fernet is way more medicinal; Inferno is closer to Campari's profile. Unranked lists frustrate bartenders. | Use AI reasoning or human-curated substitution metadata with implicit ranking (first/top is best fit). E.g., St. Agrestis Inferno Bitter is listed first as substitute for Campari because flavor match is higher. |
| **Three-way split of substitution ownership (ingredient, recipe, UI)** | If substitution metadata lives on the ingredient, and recipe-line override lives on the recipe line, and the UI has to merge both with live inventory checks, the surface area for bugs is huge. Three sources of truth = stale/inconsistent substitution suggestions. | Centralize: ingredient carries flat list of substitutes (one source of truth). Recipe line can override/deny a general substitute for a specific case (per-recipe exception). Substitution suggestion flow queries this data in one place. |

## Feature Dependencies

```
Alphabetical Sorting (no dependencies)

Ingredient Substitution Metadata (no dependencies)
  ↓
AI-assisted Substitution Suggestions (requires Substitution Metadata)

Recipe-line Preferred Pick (no dependencies, but benefits from Hierarchical Categories for UI clarity)

Hierarchical Ingredient Categories (no dependencies)
  ↓
Category-level Browsing (requires Hierarchical Categories)
  ↓
AI bottle-recognition improvements (requires Hierarchical Categories for assignment)
  ↓
Category Backfill Pass (requires Hierarchical Categories + AI improvements)

MCP Server (no dependencies, but benefits from all stable CRUD APIs)
```

## MVP Recommendation for v1.2

**Phase structure:** Recommend sequencing in this order to minimize rework:

### Phase 1: Foundations (Hierarchical Categories + Substitution Metadata)
**Why first:** These are the schema and data model changes that everything else depends on. Better to get the shape right before building UX/AI around it.

- Hierarchical ingredient categories: schema + migrations + makeable computation update
- Ingredient substitution metadata: schema + Barback UI for adding/editing substitutes
- Alphabetical sorting: low-hanging fruit, ship together with schema changes

**Complexity:** High (schema migration, makeable logic rewrite)  
**Risk:** Data migration for existing bottles; makeable computation must still handle legacy bottles with parent categories during backfill

### Phase 2: AI & Suggestions (Substitution AI + Bottle Recognition Improvements)
**Why second:** Builds on the foundation from Phase 1; AI can now reference the new metadata.

- AI-assisted substitution suggestions: Bartender/Barback UX for "suggest a substitute"
- AI bottle-recognition improvements: tasting-notes quality + hierarchical category assignment
- Category backfill pass: admin flow to re-categorize existing bottles into new taxonomy

**Complexity:** Medium (AI integration + backfill UX)  
**Risk:** AI hallucination on category assignment (needs verification step); backfill must be repeatable/resumable

### Phase 3: Optional Enhancements (Preferred Pick + MCP)
**Why third:** Nice-to-have features that don't affect core makeable/substitution flow.

- Recipe-line preferred pick: optional pointer on category-level recipe lines
- MCP server: standalone API server for Claude Desktop/Code integration
- Category-level recipe browsing: UI updates to surface hierarchical structure

**Complexity:** Medium (MCP is moderate; preferred pick is low)  
**Risk:** MCP scope creep if not scoped tightly to existing recipe/ingredient/category/glassware CRUD

## Table Stakes vs. Differentiators Summary

### Table Stakes (Expected, Missing = Feels Incomplete)
- Ingredient inventory tracking ✓ (v1.0)
- Recipe lookup by name ✓ (v1.0)
- Browse recipes by category ✓ (v1.0)
- Makeable/not-makeable status ✓ (v1.0)
- Search recipes by ingredient ✓ (v1.0)
- **Alphabetical sorting** (v1.2)

### Differentiators (Nice-to-Have, Valued by Power Users)
- Ingredient substitution metadata (v1.2)
- AI-assisted substitution suggestions (v1.2)
- Hierarchical ingredient categories (v1.2)
- AI bottle-recognition improvements (v1.2)
- Category backfill pass (v1.2)
- Recipe-line preferred pick (v1.2)
- MCP server integration (v1.2)

---

## Category Taxonomy Reference (Derived from Industry Standards)

Real bartending literature uses a multi-level hierarchy. Here's the reference structure for My Bar's v1.2 taxonomy:

### Level 1: Spirit Type
- **Whiskey** (Bourbon, Scotch, Irish, Rye, Japanese, etc.)
- **Brandy/Cognac** (Cognac, Armagnac, Pisco, Grappa, etc.)
- **Rum** (Light, Dark, Spiced, Rhum Agricole, Cachaca, etc.)
- **Tequila** (Blanco, Reposado, Añejo, Mezcal, etc.)
- **Gin** (London Dry, Old Tom, Genever, etc.)
- **Vodka**
- **Liqueurs** (see Level 2 below)
- **Wine** (Red, White, Sparkling, Fortified)
- **Vermouth** (Dry, Sweet, Bianco)

### Level 2: Liqueur Sub-Categories
- **Amaro/Digestif Bitter** (Fernet Branca, Averna, Cynar, etc.)
- **Aperitivo Bitter** (Campari, St. Agrestis Inferno, Cappelletti, etc.)
- **Herbal & Botanical** (Chartreuse, Bénédictine, Drambuie, etc.)
- **Fruit Liqueurs** (Cointreau, Grand Marnier, Crème de Cassis, etc.)
- **Nut & Seed Liqueurs** (Frangelico, Amaretto, etc.)
- **Coffee & Chocolate Liqueurs** (Kahlúa, Crème de Cacao, etc.)
- **Cream Liqueurs** (Baileys, etc.)
- **Anise & Licorice** (Pastis, Sambuca, Ouzo, etc.)

### Level 3: Brand-Specific (Ingredient Records)
- St. Agrestis Inferno Bitter (Aperitivo Bitter category)
- Carpano Antica Formula (Sweet Vermouth category)
- Chartreuse Green (Herbal & Botanical category)
- etc.

**Why this hierarchy matters:**
- A recipe calling for "Liqueurs → Amaro" accepts *any* amaro in stock
- A recipe calling for "Liqueurs → Amaro → Digestif Bitter" is more specific
- A recipe calling for locked ingredient "Carpano Antica Formula" only matches that exact bottle
- Substitution suggestions can be ranked: "Campari is missing, but you have [St. Agrestis (closer), Cappelletti (decent), Fernet (medicinal, last resort)]"

---

## Substitution Modeling: Recommended Approach

### Data Model
**Ingredient record carries a flat list of substitutes:**
```
Ingredient {
  id: string
  name: string
  category: Category (with parent/child hierarchy)
  substitutes: [
    { ingredient_id: string, confidence: "high" | "medium" | "low" }?
  ]  // flat list, no ranking required (UI or AI can rank)
}
```

**Recipe line can override substitutes for that specific recipe:**
```
RecipeLine {
  id: string
  recipe_id: string
  ingredient_or_category: Category | LockedIngredient
  substitutes_excluded: [ingredient_id]?  // "don't use X as substitute for this line"
}
```

**Why this approach:**
- Ingredient owns the general truth about what can substitute for it (symmetric, owner/AI curated)
- Recipe can opt-out of a general substitute for a specific case (rare edge case)
- No triple-source-of-truth problem (ingredient + recipe + UI logic)

### Real-World Example
- **Ingredient: Campari** → `substitutes: [St. Agrestis Inferno Bitter, Cappelletti, Fernet Branca]` (flat list, confidence scores optional)
- **Recipe: Negroni** → regular recipe line `Aperitivo Bitter` category → Campari matches, subs apply
- **Recipe: Custom "No-Substitute Negroni"** → recipe line with `substitutes_excluded: [Fernet Branca]` → if AI suggests Fernet, UI can show it as "excluded for this recipe"

---

## Confidence Assessment

| Area | Confidence | Reason |
|------|------------|--------|
| Table stakes features | **HIGH** | Validated across multiple cocktail apps (Cocktail Flow, Cocktail Party, TheCocktailDB); v1.0 already ships most of them |
| Substitution modeling | **MEDIUM** | FoodOn and patent research show symmetric substitution; but cocktail apps themselves have minimal public documentation on how they model this. Recommendation is informed by ontology best practices + bartending literature. |
| Category taxonomy | **MEDIUM-HIGH** | Multiple independent sources (Diffords, LiqueurAuthority, Bartending For Dummies, Tales of the Cocktail) agree on 2-3 level hierarchy. Amaro/Aperitivo distinction is consistent across all sources. |
| Preferred brand feature | **MEDIUM** | Only Cocktail Party publicly documents this (custom notes); most other apps don't expose it as first-class feature. It's likely valued internally by power users but isn't well-researched in published docs. |
| Substitution UX pitfalls | **HIGH** | Grocery delivery research (Baymard Institute) is rigorous; applies directly to cocktail context. "Ask only when needed, avoid upfront decisions" is consistent across recipe app UX literature. |
| BeerJSON / TheCocktailDB specifics | **LOW-MEDIUM** | APIs are documented but don't explain *why* design choices were made. TheCocktailDB explicitly has no substitution field; BeerJSON's SUBSTITUTES field exists for hops but isn't detailed in search results. |

---

## Gaps to Address in Phase-Specific Research

- **Substitution ranking/confidence:** How do real bartenders score "fit"? (Flavor profile matching? Mouthfeel/body? ABV parity?) — needs domain expert input or deeper literature review
- **Category backfill accuracy:** When AI re-categorizes existing bottles, what's the false-positive rate? (If the AI puts Cognac into "Amaro" by mistake, how noticeable is it?) — needs Phase 2 UAT testing
- **MCP server scope:** How much of the Barback UI should the MCP server expose? (Just CRUD, or also AI features like bottle recognition?) — needs design decision before build
- **Brand preference UX:** Where/how should "Prefer Carpano" appear in the UI? (Recipe detail page? Bartender's ingredient selector?) — needs design mockup/iteration

---

## Sources

- [FoodOn: Food Substance Analog Relation & Ingredient Substitution Ontology](https://www.mdpi.com/1424-8220/22/3/1095)
- [A Survey on Food Ingredient Substitutions](https://arxiv.org/pdf/2501.01958)
- [Diffords Guide: Beer, Wine and Spirits - Liqueurs](https://www.diffordsguide.com/beer-wine-spirits/liqueurs)
- [Tales of the Cocktail: Amaro Demystifies Beloved Spirit Category](https://talesofthecocktail.org/amaro-demystifies-beloved-sometimes-baffling-spirit-category/)
- [CocktailWonk: A Basic Spirits Taxonomy](https://cocktailwonk.com/2013/09/a-basic-spirits-taxonomy.html)
- [LiqueurAuthority: Liqueur Types and Categories: A Complete Classification](https://liqueurauthority.com/liqueur-types-and-categories)
- [Cocktail Party App](https://cocktailpartyapp.com/)
- [Baymard Institute: Online Grocery UX — Substitution Best Practices](https://baymard.com/blog/grocery-substitutions)
- [UXmatters: Follow the Recipe](https://www.uxmatters.com/mt/archives/2009/05/follow-the-recipe.php)
- [TheCocktailDB API Documentation](https://www.thecocktaildb.com/api.php)
- [BeerJSON GitHub Repository](https://github.com/beerjson/beerjson)
- [Bartender Tips: Organize Your Spirits Shelf](https://www.barschool.net/blog/balancing-your-spirits-shelves)
- [The Distilled Guide to Classic Cocktails (PDF)](https://distilleduk.com/wp-content/uploads/2019/01/J000244-Book_All_Digital_1.0-1.0-1.pdf)
- [Cocktail Ingredient Swaps - Wine Enthusiast](https://www.wineenthusiast.com/culture/spirits/cocktail-ingredient-swaps-vermouth/)
- [Tips for Substituting Ingredients Behind the Bar](https://cocktailwhisperer.com/tips-for-substituting-ingredients-behind-the-bar/)


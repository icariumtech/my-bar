# Requirements: My Bar v1.2 "Bar Intelligence"

**Defined:** 2026-09-03
**Core Value:** The inventory must be the single source of truth: at any moment, the Patron and Bartender screens must correctly show which drinks are makeable right now, and which are missing ingredients.

## v1 Requirements

Requirements for this milestone. Each maps to roadmap phases.

### Substitution

- [ ] **SUBST-01**: Owner can add/edit a flat list of substitute ingredients on any ingredient record (e.g. Campari's substitutes: St. Agrestis Inferno Bitter, Cappelletti)
- [ ] **SUBST-02**: A recipe line can exclude one or more of an ingredient's general substitutes for that specific recipe only (per-recipe-line override)
- [ ] **SUBST-03**: When a recipe line is missing its ingredient (yellow/red status), the app surfaces a reasonable substitute from what's currently in stock, using the substitute metadata
- [ ] **SUBST-04**: Substitution suggestions are never auto-applied to makeable status — the bartender/barback must explicitly accept a suggestion before it affects anything

### Preferred Pick

- [ ] **PICK-01**: A category-level (not locked-to-specific) recipe line can carry an optional pointer to a preferred specific ingredient
- [ ] **PICK-02**: The preferred pick is informational only — it never restricts or changes the recipe line's makeable status

### Category Hierarchy

- [ ] **CATH-01**: Categories support an optional parent category (parent/child structure), migrated additively from the existing flat category table
- [ ] **CATH-02**: A recipe line naming a parent category (e.g. "Brandy") accepts any ingredient in a descendant category (e.g. Apple Brandy, Pear Brandy) in makeable computation
- [ ] **CATH-03**: A recipe line naming a specific child category (e.g. "Apple Brandy") matches only that child, not sibling categories (e.g. not Pear Brandy)
- [ ] **CATH-04**: Patron, Bartender, and Barback can browse by a parent category and see all ingredients/recipes in its descendant categories, not just an exact-match subset
- [ ] **CATH-05**: Owner-triggered backfill pass re-categorizes existing inventory into the new taxonomy — AI proposes a category per bottle, owner reviews/confirms per bottle, never a silent overwrite (mirrors the existing Phase 8 web-lookup backfill pattern)

### Bottle Recognition

- [ ] **TASTE-01**: Bottle recognition's tasting-notes extraction is improved to reliably surface notes comparable to a good web search summary, using Claude's web-search tool
- [ ] **TASTE-02**: Bottle recognition assigns the most specific applicable child category in the new hierarchy (e.g. "Apple Brandy," not just "Brandy") rather than only the top-level type

### MCP Server

- [ ] **MCP-01**: A standalone MCP server exposes the recipe/ingredient/category/glassware REST API as MCP tools to any MCP client (e.g. Claude Code, Claude Desktop)
- [ ] **MCP-02**: Owner can create a recipe from a pasted link, pasted text, or YouTube video URL through an MCP client, without opening the Barback UI
- [ ] **MCP-03**: The MCP server runs inside the existing single-container deployment and binds to localhost only — never exposed unauthenticated across the LAN

### UI

- [ ] **UI-01**: Barback's bottle (ingredient) list is sorted alphabetically
- [ ] **UI-02**: Recipe lists are sorted alphabetically across Barback, Bartender, and Patron

## Future Requirements

Deferred to a future release. Tracked but not in this milestone's roadmap.

### Recommendations

- **RECOMMEND-01**: AI-assisted patron recommendations — when a requested/desired drink can't be made, suggest a makeable alternative the patron would likely enjoy

## Out of Scope

Explicitly excluded from v1.2. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| Automatic/silent substitution (changing makeable status without confirmation) | Breaks trust — always surfaced as a suggestion the bartender/barback explicitly accepts (see SUBST-04) |
| Upfront substitution configuration for every bottle owned | Grocery-app UX research shows heavy friction/abandonment when users are forced to pre-configure substitutes; substitution is surfaced lazily, only when a recipe is actually missing an ingredient |
| Ranked/weighted substitute lists | Flat list only for this milestone, per explicit scoping decision — revisit only if flat lists prove insufficient in practice |
| MCP server exposed beyond localhost / LAN-wide with no auth | This app's no-auth model is predicated on trusted local devices reaching the REST API through the existing frontends; an MCP server is a new, more powerful write surface and stays localhost-only until a real auth story exists |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| SUBST-01 | Phase 10 | Pending |
| SUBST-02 | Phase 10 | Pending |
| SUBST-03 | Phase 10 | Pending |
| SUBST-04 | Phase 10 | Pending |
| PICK-01 | Phase 10 | Pending |
| PICK-02 | Phase 10 | Pending |
| CATH-01 | Phase 9 | Pending |
| CATH-02 | Phase 9 | Pending |
| CATH-03 | Phase 9 | Pending |
| CATH-04 | Phase 9 | Pending |
| CATH-05 | Phase 11 | Pending |
| TASTE-01 | Phase 11 | Pending |
| TASTE-02 | Phase 11 | Pending |
| MCP-01 | Phase 12 | Pending |
| MCP-02 | Phase 12 | Pending |
| MCP-03 | Phase 12 | Pending |
| UI-01 | Phase 9 | Pending |
| UI-02 | Phase 9 | Pending |

**Coverage:**
- v1 requirements: 18 total
- Mapped to phases: 18
- Unmapped: 0 ✓

---
*Requirements defined: 2026-09-03*
*Last updated: 2026-09-03 after ROADMAP.md creation — 18/18 requirements mapped across Phases 9-12, 100% coverage*

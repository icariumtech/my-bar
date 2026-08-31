# Quick Task 260827-n4d: Fix picker seed-text priority, add generic-ingredient denylist, bump extraction effort - Context

**Gathered:** 2026-08-27
**Status:** Ready for planning

<domain>
## Task Boundary

Follow-up fixes from real-usage testing of quick task 260826-uw4's specific-ingredient matching feature (same "21st Century" recipe test case). Three distinct issues:

1. **Picker seed-text bug (confirmed root cause)**: `IngredientPicker.tsx`'s lazy `useState` initializer and its sync `useEffect` both unconditionally display the committed category's name once `categoryId` is set, completely ignoring `suggestedText` (which may carry a more specific `suggestedIngredientName` like "Lillet Blanc"). Since `mapExtractionToPrefill` sets `categoryId` from a successful *category* match even when the *specific-ingredient* guess separately failed to match, a row can have both a real `categoryId` (so the picker shows the category name, e.g. "Liqueur") AND a `suggestedIngredientName` that never gets shown, even though nothing specific has actually been selected (`ingredientId` is still `null`). The "Not in inventory" badge is unaffected by this (it reads its own independent state correctly) — only the picker's displayed/seed text is wrong.

2. **"Simple Syrup"-type generic items inconsistently classified by Claude**: the extraction prompt (added in 260826-uw4) explicitly names "Simple Syrup" as the canonical generic-item example that should never get a `suggestedIngredientName`/badge, but real usage showed Claude's per-run classification isn't reliably consistent (uses `output_config: { effort: 'low' }`, a fast/cheap reasoning tier). There's currently no server-side guardrail — `mapExtractionToPrefill` trusts whatever Claude outputs with zero validation.

3. **Low-confidence flags on correctly-matched items (Lychee Foam, Simple Syrup)**: confirmed architecturally unrelated to matching — driven purely by Claude's own per-line `confidence` score and/or `unitIsInexactMapping`, independent of category/ingredient match results. This is not something to "fix" as a bug; it's the model's own uncertainty signal on unusual items/units. No action item for this one — documenting it here for completeness, not asking for a fix.

</domain>

<decisions>
## Implementation Decisions

### Generic-item classification hardening
- Do both: add a server-side denylist safety net AND bump the extraction call's `output_config.effort` from `'low'` to `'medium'`.
- Denylist: a small, explicit list of extremely common generic bar-prep terms (simple syrup, lemon juice, lime juice, orange juice, ice, soda water/club soda, tonic water, egg white, egg yolk, and reasonable close variants) that always suppresses `suggestedIngredientName`/the "not in inventory" badge for that line, regardless of what Claude's raw output says — deterministic backstop, not a replacement for the prompt.
- Effort bump: `apps/server/src/routes/recipes.ts`'s recipe-extraction call only (bottles.ts's `effort: 'low'` calls for bottle recognition/web verification are a separate, deliberate cost-conscious choice from Phase 6/8 and are NOT in scope — do not touch them).

### Picker seed-text fix
- No explicit discussion needed beyond the confirmed root cause: the picker's committed-category-name display must not override `suggestedText` when nothing specific (`ingredientId`) has actually been selected yet. Fix `IngredientPicker.tsx`'s priority logic so an unresolved row with a `suggestedIngredientName` shows that name, not the auto-matched category's name, until the owner actually picks something.

### Claude's Discretion
- Exact denylist entries and matching approach (case-insensitive exact match vs. substring — lean toward exact/near-exact per the existing project-wide conservative-matching convention from 260826-uw4's own locked decision).
- Where the denylist check happens (client-side in `IngredientListForm`'s `needsCreation`/`ingredientUnmatched` logic vs. server-side in `mapExtractionToPrefill` before `suggestedIngredientName` is even set) — prefer server-side, consistent with keeping "is this a specific product" as a server-computed signal the client just renders.
- Exact new priority logic in `IngredientPicker.tsx`'s `useState` initializer and `useEffect` — must not regress the existing, deliberately-tested behavior for a row where a specific ingredient IS already committed (`ingredientId` set) or where no `suggestedText` was ever provided (manual add) — those must continue showing the committed value/category name as today. Existing test `'ignores suggestedText once a value is already committed'` in `IngredientPicker.test.tsx` may need updating to reflect the corrected scope (i.e., "committed" should mean `ingredientId` is set, not merely `categoryId`) — update it rather than deleting the coverage.

</decisions>

<specifics>
## Specific Ideas

Same real recipe as before ("21st Century"): Lillet Blanc and White Creme de Cacao should show their own names in the picker (not "Liqueur") while flagged "Not in inventory." Simple Syrup and Lemon Juice should never get the "Not in inventory" badge regardless of Claude's per-run output, once the denylist backstop is in place.

</specifics>

<canonical_refs>
## Canonical References

`.planning/quick/260826-uw4-recipe-extraction-match-specific-ingredi/260826-uw4-SUMMARY.md` (the feature this task hardens/fixes); `.planning/quick/260826-uw4-recipe-extraction-match-specific-ingredi/260826-uw4-PLAN.md` Task 2 (the original prompt wording and CONTEXT.md's "Claude's Discretion" note that first flagged this as an unguarded risk).

</canonical_refs>

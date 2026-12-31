---
quick_id: 261231-knn
title: Scroll indicator on the party page
date: 2026-12-31
---

# Quick Task 261231-knn: Party scroll indicator

**Goal:** Make it obvious on `/party/` that there are more drinks below the screen edge.

- **Files:** apps/patron/src/components/PartyMenu.tsx, new MoreBelow.tsx, PartyMenu.test.tsx, apps/patron/src/index.css
- **Action:** Fade the bottom of the screen and show a tappable down arrow; hide both once the last drink is fully visible, or if everything already fits.
- **Verify:** Patron tests and build; browser check at iPad and phone sizes, at the top and at the end of the list.

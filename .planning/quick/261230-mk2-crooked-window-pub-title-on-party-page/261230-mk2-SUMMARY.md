---
quick_id: 261230-mk2
status: complete
date: 2026-12-30
commits: [fedfdb6]
---

# Quick Task 261230-mk2: Party page title — Summary

`/party/` now opens with a glowing "Crooked Window Pub" title and the tagline "Good drinks. Good company. Crooked by design."

- Font: Cormorant Garamond (SIL Open Font License, license file bundled), 23 KB.
- The background fades behind the title so the painted sign doesn't clash with it.
- Verified: Patron tests and build pass; centered with no overflow at 320, 390, 768 and 1024 px in headless Chrome. Not checked in Safari.
- Executed inline rather than via subagents. Not pushed or deployed.

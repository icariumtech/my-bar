---
quick_id: 261231-knn
status: complete
date: 2026-12-31
commits: [5efea06]
---

# Quick Task 261231-knn: Party scroll indicator — Summary

`/party/` fades out at the bottom of the screen with a glowing down arrow while there are more drinks below. Both disappear at the end of the list, or when everything fits. Tapping the arrow scrolls down.

- Verified: Patron tests (76) and build pass; behaviour checked in headless Chrome at 768x1024, 1024x768 and 390x844. Not checked in Safari.
- Executed inline rather than via subagents. Not pushed or deployed.

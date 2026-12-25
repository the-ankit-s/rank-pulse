---

name: final-key-diff-rescore
description: Ingest revised or final answer keys via Hono/Drizzle, preview impacted roll numbers, freeze tentative snapshots, execute chunked idempotent batch re-scoring with rank diffs, and verify atomic rollback. Do NOT use for crowdsourced wrong-question detection or HTML parsing.
---

# Final Answer-Key Ingestion & Score Diff Skill

## When to Use

Use when building or operating the Admin Final Key Uploader, batch re-scoring worker, and candidate Live Tentative-to-Final Score Diff view.

## Workflow

1. **Validate Final Key Payload (`zod`):** Verify all `question_id` and shift mappings against the exam cycle's question bank and allowed transitions (`RIGHT`, `BONUS`, `DROPPED`).
2. **Dry-Run Impact Preview:** Query non-quarantined submissions to preview exact counts of impacted roll numbers per flip (`Wrong -> Right`, `Right -> Bonus`, `Wrong -> Dropped`, `Right -> Wrong`).
3. **Freeze Tentative Snapshots:** Confirm `tentative_snapshot` rows (raw score, section marks, raw/normalized ranks, per-question statuses) are persisted and cached before writing `final_snapshot`.
4. **Chunked Idempotent Re-Score:** Re-score saved roll numbers in indexed Postgres batches using fixed-point math, refresh `ioredis` rank/distribution caches, and store per-candidate net mark change (`+2.5`, `-0.5`, `0.0`), updated raw/normalized ranks, and flipped question records.
5. **Verify Rollback & Audit:** Log the release in `audit_logs` and verify rolling back the final-key release ID cleanly restores candidate views to `tentative_snapshot` and refreshes `ioredis` caches.

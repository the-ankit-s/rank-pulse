---

trigger: glob
globs:

- "**/parser/**"
- "**/ingestion/**"
- "**/submission/**"
- "**/quarantine/**"
  description: Hono + ofetch ingestion security, ioredis rate limiting, unstorage profile caching, full student data retention, and anti-spoofing quarantine rules.

---

# Response-Sheet Ingestion & Parser Rules

## Submission Boundaries (Hono + ofetch + ioredis)

- Protect submission, HTML upload, and roll-number login routes with `hono-rate-limiter` backed by `ioredis` (keyed by IP + exam cycle / roll number).
- **URL Ingestion (SSRF Defense):** Fetch official response-sheet URLs using `ofetch` ONLY after validating the hostname against the exam cycle's admin-managed `allowed_hosts` allowlist. Block private/loopback IP ranges, disable or re-validate redirects against `allowed_hosts`, and enforce configured timeouts and request headers via `ofetch` options.
- **HTML File Upload:** Enforce a strict `2 MB` body limit in Hono middleware, verify `.html`/`.htm` content, and parse with an inert DOM parser (never render untrusted uploaded HTML in an unsandboxed browser context).
- **Roll Number Login:** Authenticate returning candidates using `roll_number` + optional `password` via `better-auth` credentials or Bun's native Argon2id password hashing (`Bun.password.hash` / `Bun.password.verify`). Never return password hashes in API payloads.

## Declarative Parser Engine & Full Student Data Retention

- Load active parser JSON profiles (`v1, v2, ...`) through `unstorage` + in-memory cache; invalidate immediately across all API instances using `ioredis` pub/sub when an admin publishes or rolls back a version.
- Validate every parser profile with `zod` before saving or caching.
- **Preserve All Student Fields:** Extract and store complete candidate metadata (`name`, `roll_number`, `dob`, `exam_date`, `exam_time`, `venue`, `exam_subject`) intact—never strip, mask, or drop student fields.
- Execute ordered **fallback selector chains** (CSS/XPath) per field, linear-time/bounded-timeout regexes (ReDoS-safe), configurable **token maps** (`Right`, `Wrong`, `Unattempted` such as `--` or `Not Attempted`, `Bonus`, `Dropped`), section normalizers (`Subject-1`..`Subject-4`), and option text normalizers (trim, collapse whitespace, strip dynamic prefixes) for shuffled-paper matching.

## Failure Capture & Anti-Spoofing Quarantine

- Track rolling 5-minute parse failure counters per exam cycle in `ioredis`. When failure rate exceeds the configured threshold (default `2%`), store the **complete, unstripped `.html` upload** (retaining all student details and markup for recovery/debugging) in private internal storage accessible only to authorized admin roles—never share externally.
- Route submissions into the Postgres `quarantine` table (excluded from shift averages, normalization stats, and leaderboards while retaining the full submitted payload for admin review) if any check trips:
  1. Tampered HTML structural checksum/signature mismatch.
  2. Impossible score or attempt counts outside exam schema bounds.
  3. Duplicate `roll_number` submitted with conflicting answer payloads.

---
name: code-review-verification
description: >-
  Mandatory 5-step verification gate before claiming completion, committing,
  or pushing in the HSE monorepo: php -l syntax checks, frontend TypeScript +
  Vite build, dist/ sync check, MySQL/regression verification, and evidence-based
  reporting. Use before every commit, push, or final completion report.
---

# Code Review & Verification Gate

Adapted from `obra/superpowers` (`verification-before-completion`) for the **HSE PT Widatra Bhakti** monorepo (`backend/` + `frontend/`).

## The Iron Law

```text
NO COMPLETION CLAIMS WITHOUT FRESH VERIFICATION EVIDENCE
```

Never state tests pass, builds succeed, or bugs are fixed using words like *"should"*, *"probably"*, or *"seems to"*, and never rely on an earlier run after editing files.

## Mandatory 5-Step Protocol

Before claiming work is done, committing, or pushing to `dev` / `main`:

1. **IDENTIFY** every changed component and the exact command that proves correctness:
   - Backend PHP touched $\rightarrow$ `php -l <file>` for every touched PHP file (plus `php backend/artisan route:list` / targeted test if routes or services changed).
   - Database migrations touched $\rightarrow$ check MySQL syntax/guards (`Schema::`, driver checks) and confirm safe rollback/idempotency for aaPanel production MySQL.
   - Frontend touched $\rightarrow$ `Set-Location frontend; npm run build; Set-Location ..` (`tsc && vite build`).
2. **RUN** the full verification command(s) fresh after your final edit.
3. **READ** the complete output and check exit codes (`0`) and error/warning counts.
4. **VERIFY Anti-Regression & Deployment Readiness**:
   - Inspect `git status` and `git diff`: ensure no unintended edits, leftover debug logs, or untracked junk files.
   - Check core HSE flows weren't broken by the diff:
     - 4-level permit lifecycle (`pemohon` $\rightarrow$ `pic_vendor` $\rightarrow$ `hse` $\rightarrow$ `ga_dept_head` $\rightarrow$ `ga_div_head`).
     - Public QR verification & APAR/K3 scan routes.
     - Role isolation (`CheckRole`) & GIS geofence checks.
   - If `frontend/src/` changed for release/deploy, verify `frontend/dist/` was rebuilt cleanly (`npm run build`) so aaPanel deployment stays in sync.
5. **CLAIM WITH EVIDENCE**: Report only file paths, symbols, behaviors, and exact command outputs actually observed in this session. Clearly state any check skipped (e.g., if local XAMPP MySQL service is offline so live DB migration could not run).

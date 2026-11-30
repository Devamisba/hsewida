---
name: ponytail-anti-bloat
description: >-
  Keep changes minimal, practical, and free of AI slop or over-engineering:
  YAGNI, reuse existing HSE helpers/libraries, clean code comment hygiene, and
  consistent Indonesian K3 UI terminology. Use on any coding, refactoring, UI,
  or dependency-selection task.
---

# Ponytail & Anti-Slop

Synthesized from `DietrichGebert/ponytail` ("lazy senior dev mode") and `miqdadbadjuber/anti-slop` (`antislop-code`), tailored for **HSE PT Widatra Bhakti**.

## Core Mindset

The best code is the code never written. Solve the whole problem with the **smallest complete diff**—never cut validation at trust boundaries, security, data-loss guards, or requested behavior, and never add unrequested features, config flags, or speculative abstractions.

## 1. Anti-Bloat & YAGNI Rules

1. **Check before writing**: Inspect callers, helpers, services, and components already in the repo. Reuse `WorkPermitService`, `apiRequest` (`frontend/src/services/api.ts`), `resolveImageUrl` (`frontend/src/utils/imageUrl.ts`), and existing modals/utilities instead of creating parallel wrappers.
2. **No unnecessary dependencies**: Never run `npm install` or `composer require` for something a few lines or an existing package already handles. Check `frontend/package.json` (`lucide-react`, `recharts`, `leaflet`, `html5-qrcode`, `qrcode`, `exceljs`, `jspdf`, `clsx`, `tailwind-merge`, `date-fns`) and `backend/composer.json` first.
3. **No premature abstraction**: One-off logic stays inline until real duplication appears. Keep values in the shape Laravel/React already provides instead of inventing extra mapper layers.
4. **Root-cause fixes**: When fixing a bug, grep callers first and fix it once at the source rather than patching symptoms across three files.

## 2. Anti-Slop Code & Comment Hygiene

Strip typical AI-generated noise without altering working logic or deleting useful existing docs:
- **No decorative banners or emoji comments**: Never write `// ====== AUTH ======`, `// ✅ Validate`, or `} // end if`.
- **No obvious narration**: Never write `// Initialize state`, `// Return response`, or step-by-step narration above self-explanatory code.
- **No empty labels or vague TODOs**: Never write `// Main logic`, `// Helper function`, or `// TODO: improve this later`. Keep a `TODO` only if it names a concrete task and reason.
- **Keep real comments short (1–2 lines max)**: Explain *why* a non-obvious constraint, workaround, security rule, or business policy exists (e.g., Widatra 6-day permit expiry rule or aaPanel `.user.ini` constraint).
- **No fake stubs or mixed UI slop**: Never ship placeholder mock data in production paths or generic English AI filler strings inside Indonesian PT Widatra Bhakti UI labels.
- **Concise reporting**: End complex changes cleanly—what changed, how it was verified, and any unverified risk in 1–2 lines.

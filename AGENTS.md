# HSE Digital Work Permit & Safety Monitoring System (PT Widatra Bhakti)

Monorepo for **SIM-K3 PT Widatra Bhakti**: Contractor Work Permit (4-level approval + public QR verification) and K3 Safety Facility Monitoring (APAR, Hydrant, P3K, Eye Wash, Spill Kit, Pintu Darurat, GIS geofencing).

## Tech Stack

- **Backend (`backend/`)**: Laravel 11 (`PHP ^8.2`), MySQL (`hse_db` prod / `hse_proddev` dev), Laravel Sanctum (`^4.0` Bearer token auth), Eloquent ORM, RBAC via `CheckRole` middleware (`pemohon`, `pic_vendor`, `hse`, `pick3`, `ga_dept_head`, `ga_div_head`, `admin`).
- **Frontend (`frontend/`)**: React 19.2, TypeScript 5, Vite 6, Tailwind CSS v4 (`@tailwindcss/vite`), React Router v7.
- **Installed Frontend Libraries (reuse before adding packages)**: `lucide-react`, `recharts`, `leaflet`, `html5-qrcode`, `qrcode`, `exceljs`, `jspdf`, `html2canvas`, `clsx`, `tailwind-merge`, `date-fns`.
- **Hosting & Deployment (aaPanel Nginx)**:
  - Production (`main`): `hse.widatra.com` (frontend `/frontend`) + `api.hse.widatra.com` (`/backend/public`).
  - Development (`dev`): `hsedev.widatra.com:9686` + `api.hsedev.widatra.com:9787`.
  - `frontend/dist/` is tracked in Git so aaPanel can deploy compiled assets directly. Rebuild (`cd frontend && npm run build`) whenever `frontend/src/` changes for release.

## Workspace Skills (`.agents/skills/`)

- `laravel-eloquent-guardian` — Laravel architecture, FormRequest validation, N+1 prevention, `DB::transaction`.
- `security-audit-scanner` — 7-role RBAC isolation, Sanctum, IDOR, public QR & file upload security.
- `react-mobile-responsive-guardian` — Mobile-first React + Tailwind v4 UI for Security Gate, PIC K3 / Safety Officer, and Vendor.
- `code-review-verification` — Mandatory 5-step verification gate (`php -l`, `npm run build`, anti-regression) before claiming completion.
- `ponytail-anti-bloat` — Minimal diff, YAGNI, dependency discipline, and anti-slop code/comment hygiene.

---
name: security-audit-scanner
description: >-
  Audit Laravel + React security boundaries for HSE PT Widatra Bhakti: 7-role
  RBAC isolation, Laravel Sanctum auth, IDOR prevention, public QR endpoint
  exposure, file upload safety, and input/XSS hygiene. Use when reviewing or
  modifying auth, routes, controllers, uploads, or permission logic.
---

# Security Audit Scanner

Adapted from `sickn33/agentic-awesome-skills` (`laravel-security-audit`) for the **HSE PT Widatra Bhakti** 7-role RBAC & public QR architecture.

## Role & Threat Model

Think like an attacker, report like a security engineer. Classify real findings accurately (`Critical`, `High`, `Medium`, `Low`, `Informational`) without exaggerating severity or inventing issues.

Always evaluate:
1. Unauthenticated attacker hitting public QR or API routes.
2. Authenticated privilege escalation across the 7 HSE roles:
   `pemohon` (Vendor), `pic_vendor` (PIC Internal Widatra), `hse` (Safety Officer), `pick3` (PIC K3 Lapangan), `ga_dept_head`, `ga_div_head`, `admin`.
3. Cross-vendor IDOR (a contractor viewing, extending, or resubmitting another contractor's `WorkPermit`).

## HSE-Specific Audit Checklist

### 1. Authorization & RBAC (`backend/routes/api.php` & `CheckRole.php`)
- Verify routes under `auth:sanctum` enforce appropriate `role:...` middleware or explicit controller/policy checks—especially `/master/*`, `/vendors`, `/permits/*`, `/monitoring/*`, and user management endpoints.
- Enforce strict state-machine and ownership checks on `WorkPermit`:
  - Only permit creator (or `admin`) may extend or resubmit a permit.
  - Only the active stage's designated approver role (or `admin` if permitted) may call `approve` / `reject`.
- Enforce `$fillable` / `$guarded` on all Eloquent models; never pass `$request->all()` into `create()` or `update()`.

### 2. Public QR & Mobile Scan Endpoints
- Check public routes (`/permits/verify/{token}`, `/monitoring/scan/{code}`, public inspection endpoints) to ensure:
  - No sensitive PII (passwords, tokens, private internal notes, unrelated worker ID photos) leaks in unauthenticated responses.
  - Inspection submissions require valid authentication/session as configured (`19d3aea` login requirement for K3 scan) and validate GPS geofence bounds server-side, not only in React.

### 3. File Upload & Storage Safety
- Validate MIME types, extensions (`mimes:jpg,jpeg,png,pdf`), and max file size server-side for worker ID cards (`KTP`), JSA attachments, company branding logos, and inspection/CAPA evidence photos.
- Generate safe filenames via Laravel storage (`store(...)`), never trust client-supplied filenames or paths.

### 4. Sanctum, Config & Frontend XSS
- Verify `APP_DEBUG=false` for production guidance, no `.env` secrets committed, and Sanctum logout revokes tokens properly.
- Avoid `dangerouslySetInnerHTML` in React (`frontend/src/`) unless sanitized; validate dynamic image/storage URLs (`frontend/src/utils/imageUrl.ts`).

## Output Format (When Auditing)
For each verified finding, report: **Issue**, **Risk Level**, **Location (`file:line`)**, **Exploit Scenario**, and **Minimal Recommended Fix**.

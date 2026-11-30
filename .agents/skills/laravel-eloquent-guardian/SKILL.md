---
name: laravel-eloquent-guardian
description: >-
  Enforce Laravel 11 + Eloquent architecture best practices in backend/: slim
  controllers, FormRequest validation, eager loading to prevent N+1 queries,
  and DB::transaction for multi-table writes. Use whenever creating, editing,
  reviewing, or refactoring Laravel controllers, services, models, migrations,
  or API endpoints.
---

# Laravel Eloquent Guardian

Synthesized from `laravel/boost` (`laravel-best-practices`) and `AsyrafHussin/agent-skills`, tailored for the **HSE PT Widatra Bhakti** Laravel 11 + MySQL backend (`backend/`).

## 1. Consistency First

- Inspect sibling files in `backend/app/Http/Controllers/Api/`, `backend/app/Services/`, and `backend/app/Models/` before adding a new pattern.
- Reuse `WorkPermitService` or add domain services in `backend/app/Services/` when orchestrating multi-step business logic (approval workflow, permit extension, refill queues) rather than bloating `WorkPermitController` or `MonitoringController`.

## 2. Slim Controllers & FormRequest Validation

- Keep controllers focused on HTTP orchestration: authorize $\rightarrow$ validate $\rightarrow$ delegate to service/model $\rightarrow$ return structured JSON (`success`, `message`, `data`).
- Place validation rules for new or refactored write endpoints in dedicated `FormRequest` classes under `backend/app/Http/Requests/` instead of inline `$request->validate(...)` blocks or raw `$request->all()`.
- Validate arrays, nested worker/JSA items, file MIME types, and size limits explicitly.

## 3. Eloquent & N+1 Query Prevention

- Always define explicit relationship return types (`HasMany`, `BelongsTo`, `HasOne`) and `casts()` / `$casts` on models (`WorkPermit`, `PermitApproval`, `SafetyFacility`, `FacilityInspection`, `FacilityChecklistTemplate`, `User`, `Role`).
- Eager load required relations (`->with([...])`) before returning collections or looping over items (especially permits + approvals/workers/location/permitType, and facilities + inspections/refill logs).
- Prefer model-aware queries and local scopes (`scope...` / `#[Scope]`) over scattered `DB::table(...)` or duplicated `where` closures.
- Select only needed columns or paginate large listings (`SafetyFacility`, `FacilityInspection`, `WorkPermit`) to avoid memory spikes.
- Never reference application models inside database migrations (`backend/database/migrations/`); use `Schema::` and explicit table names, and guard MySQL-specific `ALTER TABLE` statements cleanly.

## 4. Database Transactions & Integrity

- Wrap every multi-table state mutation inside `DB::transaction(function () { ... })`—especially:
  - 4-level Work Permit approval / rejection / extension (`WorkPermit` + `PermitApproval` + notifications).
  - K3 facility inspection submission + facility condition/expiry update + automatic refill queue creation.
  - Checklist reordering or master template updates.
- Keep file uploads/deletes safe relative to transaction commits so failed transactions do not leave corrupted state.

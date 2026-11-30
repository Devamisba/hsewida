---
name: react-mobile-responsive-guardian
description: >-
  Enforce mobile-first React 19 + Tailwind CSS v4 UI layout quality for field
  users (Security Gate, Safety Officer / PIC K3 Lapangan, and Vendor) on
  360px-1440px+ viewports: zero horizontal overflow, >=44px tap targets,
  proper grid collapse, and clean accessibility. Use when creating or editing
  React pages, modals, tables, or QR/inspection forms in frontend/src/.
---

# React Mobile Responsive Guardian

Synthesized from `vercel-labs/agent-skills` (`web-design-guidelines`) and `miqdadbadjuber/anti-slop` (`antislop-layoutmobile`), adapted for **React 19 + TypeScript + Tailwind CSS v4** in `frontend/src/`.

## Field Users & Priority Screens
Design and verify mobile ergonomics first for on-site smartphone use:
- **Security Gate (`PublicQrVerify.tsx`)**: Fast readability in sunlight, clear active/expired badge, zero horizontal scrolling when checking worker lists.
- **Safety Officer / PIC K3 (`AparScanPage.tsx`, `InspectionPage.tsx`, `InspectionModal.tsx`)**: One-handed thumb operation during physical walks (camera QR scan, 21-item P3K checklist, inline damage notes, GPS geofence status, photo upload).
- **Vendor / Approvers (`CreateRequest.tsx`, `MyRequests.tsx`, `ReviewRequests.tsx`, `WorkPermitDetailModal.tsx`)**: Smooth 4-step wizard and quick approval actions on phone or desktop.

## Mandatory Layout & Tailwind v4 Rules

1. **Reflow Across Breakpoints (Mobile-First)**
   - Style base classes for narrow phones (`360px`–`430px`), then expand with `sm:`, `md:`, `lg:`.
   - Multi-column grids (`grid-cols-2`, `grid-cols-3`, `grid-cols-4`) must collapse cleanly (`grid-cols-1 sm:grid-cols-2 lg:...`) so text and cards never collide.
   - Modals and drawers must fit `max-h-[90dvh]` with `overflow-y-auto` and `overscroll-contain`; avoid `100vh` (use `min-h-dvh`).

2. **Zero Horizontal Overflow Leaks**
   - Flex and grid children holding text, file paths, or permit titles need `min-w-0` + `truncate` or `break-words`.
   - Wide data tables (`InspectionDataTable`, `History`, `MyRequests`, `ReviewRequests`) must live inside an explicit `overflow-x-auto` wrapper or switch to stacked mobile cards on `< md`—never push `<body>` wider than the viewport.

3. **Field-Ready Tap Targets & Forms**
   - Interactive buttons, icon buttons, checklist toggles, and tabs must have at least `44x44px` hit area (`min-h-[44px] min-w-[44px]` or adequate padding) with clear gaps (`gap-2` / `gap-3`) between adjacent actions.
   - Never rely on hover-only tooltips or dropdowns to reveal essential actions; ensure tap/click works and keep `:active` feedback visible.
   - Use proper mobile input types (`inputMode="numeric"`, `type="tel"`, `type="email"`, `type="date"`) and clickable `<label htmlFor=...>`.

4. **Accessibility & Visual Discipline**
   - Use semantic `<button type="button|submit">` for actions and `<Link>`/`<a>` for navigation—never `<div onClick>`.
   - Icon-only buttons require `aria-label`; decorative icons use `aria-hidden="true"`.
   - Keep `focus-visible:ring-*` visible (never strip focus without replacement) and preserve PT Widatra Bhakti Indonesian K3 terminology consistently.

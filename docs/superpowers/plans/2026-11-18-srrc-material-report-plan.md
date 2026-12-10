# SRRC Report Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or task-by-task Micro-Steps under `GEMINI.md` Approval-First rules) to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the SRRC Report web application for managing Concrete Orders, Material Requisitions, Warehouse Stock, A4 Original+Copy Printing, Executive Dashboards, and Daily/Monthly Backup & Offline Archive Viewing.

**Architecture:** A React + Vite + Tailwind CSS single-page application using a Dual-Mode data layer (`Supabase PostgreSQL + Cloud Storage` when configured, with automatic `LocalStorage` fallback for instant offline/demo use). Automated daily and monthly backups run via GitHub Actions storing private Workflow Artifacts, while users can also export/archive periods locally and inspect/reprint archived JSON backups in Backup Viewer mode.

**Tech Stack:** React 19, Vite, Tailwind CSS v4, Lucide React, `@supabase/supabase-js`, `xlsx` (SheetJS), `vitest` + `@testing-library/react` (note: on Windows PowerShell use `npm.cmd` / `npx.cmd`).

**Spec:** `docs/superpowers/specs/2026-11-18-srrc-material-report-design.md`

## Global Constraints
- All UI text, labels, dates (พ.ศ. 2-digit / Thai months), and print layouts must be in Thai.
- `GEMINI.md`: Work in Micro-Steps — ask for `"Pass"` before each task/step, do not commit/push to git unless explicitly instructed.
- Excluded from Dashboard totals and stock deduction: `cancelled`, `revised`, and `hold_no_issue` items.
- Archiving/purging old slips must preserve cumulative totals in `projects` and `archived_monthly_summaries`.
- Steel formulas: `DB25=3.86`, `DB20=2.47`, `DB16=1.58`, `DB12=0.89`, `RB9=0.50`, `RB6=0.23` kg/m; plates 1.2×2.4m (3–25mm: 70..583 kg).

## Review Focus
1. **Double-counting on revision:** Creating a revised slip marks the original `revised`, reverses any stock it deducted, and excludes `revised` from all totals.
2. **Double stock deduction:** Approving an already-`approved` slip must be idempotent and never deduct stock twice.
3. **Post-purge totals & order numbering:** Purging old slips must add their totals into `archived_monthly_summaries` + `projects.archived_*` and preserve order-number collision avoidance.
4. **A4 Print pagination:** Original (top half) + Copy with diagonal red watermark `สำเนาใบเบิก` (bottom half) must fit cleanly on 1 A4 page with 12 fixed table rows.
5. **Dual-mode parity:** All core flows (create, approve, cancel, revise, stock adjust, export/import backup, seed import) work identically in Local Mode and Supabase Mode.

---

### Task 1: Project Scaffolding, Supabase Schema & Seed Data
**Files:**
- Create: `package.json`, `vite.config.js`, `index.html`, `src/index.css`, `src/main.jsx`, `src/App.jsx`, `.gitignore`
- Create: `supabase/schema.sql`, `supabase/SETUP_GUIDE.md`
- Create: `src/data/seed2569.js` (parsed from the user's 2569 concrete & material slips + initial stock/projects)
- Test: `src/data/__tests__/seed2569.test.js`

- [ ] **Step 1:** Initialize Vite + React + Tailwind CSS + Lucide + Supabase + SheetJS + Vitest (`npm.cmd install`).
- [ ] **Step 2:** Create `supabase/schema.sql` with all 8 tables (`projects`, `archived_monthly_summaries`, `materials`, `requisitions`, `requisition_items`, `stock_movements`, `app_settings`, `backup_snapshots`) and `srrc-slip-photos` storage bucket policies + `supabase/SETUP_GUIDE.md`.
- [ ] **Step 3:** Create `src/data/seed2569.js` containing normalized 2569 concrete & material slips, projects, and initial stock items, plus a Vitest test verifying concrete totals (`309.25` m³ / parsed slips) and zero duplicate `order_no`.

---

### Task 2: Core Domain Logic (Steel Calculator, Order Numbering, Stock & Revision Rules)
**Files:**
- Create: `src/lib/steelCalc.js`
- Create: `src/lib/orderNumber.js`
- Create: `src/lib/thaiDate.js`
- Test: `src/lib/__tests__/domain.test.js`

- [ ] **Step 1:** Write failing Vitest tests for `calcRebarWeightKg`, `calcPlateWeightKg`, `formatThaiShortDate` (`12 พ.ย. 69`), and `generateNextOrderNo` (`DD-MM-YY-A1` / `B1`).
- [ ] **Step 2:** Implement `steelCalc.js`, `orderNumber.js`, and `thaiDate.js` using exact Excel formulas from the spec.
- [ ] **Step 3:** Run `npx.cmd vitest run` and verify all tests pass.

---

### Task 3: Dual-Mode Data Engine (`src/lib/api.ts` / `api.js`)
**Files:**
- Create: `src/lib/supabaseClient.js`
- Create: `src/lib/api.js` (Projects, Materials, Requisitions CRUD, Approve/Cancel/Revise with atomic stock movements, Autocomplete history in `app_settings`, Image Canvas compression & Storage upload, Export/Archive & Purge)
- Test: `src/lib/__tests__/api.test.js`

- [ ] **Step 1:** Write Vitest tests for Local Mode workflows: create pending vs approved slip, approve (idempotent stock deduction), cancel (stock return), revise (marks original `revised` + returns stock + creates child), and archive/purge preserving `archived_monthly_summaries`.
- [ ] **Step 2:** Implement `src/lib/supabaseClient.js` and `src/lib/api.js`.
- [ ] **Step 3:** Run `npx.cmd vitest run` and verify all tests pass.

---

### Task 4: App Shell, Navigation & Executive Dashboard (`/`)
**Files:**
- Create: `src/components/Layout.jsx` (Sidebar + Mobile header + Cloud/Local status badge)
- Create: `src/components/ComboboxInput.jsx` (Free-text + remembered dropdown history)
- Create: `src/pages/DashboardPage.jsx`
- Modify: `src/App.jsx`

- [ ] **Step 1:** Build `Layout.jsx` and `ComboboxInput.jsx`.
- [ ] **Step 2:** Build `DashboardPage.jsx` with KPI cards (Yearly Concrete m³, Rebar kg/tons, Pending slips, Low stock alerts), Project summary table (active + archived), Monthly breakdown chart, and filters (Year, Month, Project, Slip Type).

---

### Task 5: Requisition Form (`/new-slip`, `/edit/:id`) & Orders Registry (`/orders`)
**Files:**
- Create: `src/pages/RequisitionFormPage.jsx`
- Create: `src/pages/OrdersPage.jsx`

- [ ] **Step 1:** Build `RequisitionFormPage.jsx` supporting Concrete vs Material mode, dynamic item rows, live stock indicator, auto rebar weight calculation, fulfillment type (`stock`, `purchase_new`, `direct_concrete`, `hold_no_issue`), `ComboboxInput` for personnel, Canvas-compressed multi-photo upload, and "Save & Approve Now" vs "Save as Pending".
- [ ] **Step 2:** Build `OrdersPage.jsx` with search/filters, 1-click Approve, Create Revision, Cancel (with stock return), Photo lightbox, and Print A4 button.

---

### Task 6: A4 Print View — Original + Copy (`/print/:id`)
**Files:**
- Create: `src/pages/PrintSlipPage.jsx`
- Modify: `src/index.css` (`@media print` A4 rules)

- [ ] **Step 1:** Build `PrintSlipPage.jsx` matching the exact uploaded A4 template: top half (`ต้นฉบับ`, orange-tinted `เลขที่ใบสั่ง`, 12 fixed rows, 3 signature boxes), center cut line, bottom half (`สำเนา` with diagonal red-outlined `สำเนาใบเบิก` watermark). Support printing from both live DB and Backup Viewer state.

---

### Task 7: Stock Management, Steel Weight Calculator (`/stock`) & Settings/Seed Import (`/settings`)
**Files:**
- Create: `src/pages/StockPage.jsx`
- Create: `src/pages/SettingsPage.jsx`

- [ ] **Step 1:** Build `StockPage.jsx` with stock levels, low-stock highlights, Stock-In / Adjust modal, movement history log, and interactive Rebar + Steel Plate Weight Calculator tab.
- [ ] **Step 2:** Build `SettingsPage.jsx` with Supabase URL/Anon Key configuration, optional PIN toggle, and 1-click "นำเข้าข้อมูลปี 2569 (Seed Data)" button.

---

### Task 8: Backup Center, Archive & Purge, Offline Backup Viewer (`/backup`) & GitHub Workflows
**Files:**
- Create: `src/pages/BackupPage.jsx`
- Create: `.github/workflows/deploy.yml` (GitHub Pages auto-build & deploy)
- Create: `.github/workflows/daily-backup.yml` (Scheduled daily/monthly Supabase export to private GitHub Actions Artifacts)
- Create: `scripts/backup_supabase.mjs` (Used by GitHub Actions to export all tables to JSON/CSV)

- [ ] **Step 1:** Build `BackupPage.jsx` with Export `.json`/`.xlsx`, "ปิดงวด & ล้างข้อมูลออนไลน์ (Archive & Purge)" flow (forces `.json` download first, updates `projects` & `archived_monthly_summaries`), and **Offline Backup Viewer** (drag-and-drop `.json` file to browse, filter, and print A4 slips offline).
- [ ] **Step 2:** Create `.github/workflows/deploy.yml`, `.github/workflows/daily-backup.yml`, and `scripts/backup_supabase.mjs`.
- [ ] **Step 3:** Run full `npx.cmd vitest run` and `npm.cmd run build` to verify zero errors.

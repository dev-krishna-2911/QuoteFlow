# Sales Executive Module: implementation tracker

## Project overview

|                         |                                                                                                                                                                        |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Project                 | Sales Executive Module                                                                                                                                                 |
| Reference prototype     | `MVP1sale_exceutive/` (plain HTML/JS, browser storage only)                                                                                                            |
| Quotation documentation | `MVP1sale_exceutive/newquotation.md`. The brief names `MVP1sale_exceutive/samples/newquotation.md`, but no such file exists; the samples folder holds only test files. |
| Supporting docs         | `MVP1sale_exceutive/add item.md` (Items library), `MVP1sale_exceutive/README.md`, `sales_exceutive.md` (what the real module does today)                               |
| Main technology         | Laravel 12 + Inertia + React + SQLite                                                                                                                                  |
| Project status          | In Progress                                                                                                                                                            |
| Current phase           | Phase 4: Create Quotation (core)                                                                                                                                       |
| Last updated            | 2026-12-09                                                                                                                                                             |

## Phase tracking

| Phase | Description                           | Status                                                                                    | Completion date |
| ----- | ------------------------------------- | ----------------------------------------------------------------------------------------- | --------------- |
| 1     | Existing application audit            | Completed                                                                                 | 2026-12-09      |
| 2     | Prototype and documentation analysis  | Completed                                                                                 | 2026-12-09      |
| 3     | Navigation and shared UI integration  | Completed                                                                                 | 2026-12-09      |
| 4     | Create Quotation                      | Completed (steps 1–9, 12, 15, 17)                                                         | 2026-12-10      |
| 5     | Manage Quotations                     | Completed (history step 11, approver list step 9; quotation archive not in the prototype) | 2026-12-10      |
| 6     | Lead Management                       | Completed (step 10)                                                                       | 2026-12-10      |
| 7     | Follow-ups Management                 | Completed (step 11)                                                                       | 2026-12-10      |
| 8     | Backend, database and API integration | Completed (alongside phases 4–7)                                                          | 2026-12-10      |
| 9     | Testing and quality assurance         | Completed (371 tests, 369 passed, 2 skipped)                                              | 2026-12-10      |
| 10    | Final verification                    | Completed (step 16, step 17 browser check)                                                | 2026-12-10      |

---

## Phase 1: Existing application audit

**Objective:** know what already exists before changing anything. No files were modified in this phase.

### Files inspected

- **Routes:**
    - `routes/sales-executive.php`
    - `routes/web.php`
    - `routes/settings.php`
    - `routes/department-admin.php` (quotation-related lines)
- **Controllers:** `app/Http/Controllers/SalesExecutive/*`
    - Customer, Dashboard, FollowUp, Integration, Product, Profile, PublicQuotation, Quotation and Report
    - plus the dead `SalesExecutiveController`
- **Actions:** `app/Actions/SalesExecutive/*`
    - CompanyProfile
    - QuotationCalculator
    - QuotationPdfRenderer
    - QuotationWorkflow
    - SalesExecutiveContext
    - SalesExecutivePermissions
- **Shared actions:** `app/Actions/SuperAdmin/RecordAuditLog.php`, `FeatureEntitlementService.php`
- **Middleware and features:** `app/Http/Middleware/EnsureSalesExecutive.php`, `app/Support/Feature.php`
- **Models:**
    - Customer
    - Product
    - Quotation
    - QuotationItem
    - QuotationAdditionalCharge
    - QuotationFollowUp
    - QuotationLink
    - QuotationViewLog
- **Migrations:**
    - `2026_12_02_100000_create_sales_executive_module_tables.php`
    - `2026_12_02_122427_extend_sales_executive_quotation_module.php`
    - `2026_12_03_035401_add_customer_snapshot_to_quotations.php`
- **Frontend:**
    - `resources/js/layouts/sales-executive/sales-executive-layout.tsx`
    - every page in `resources/js/pages/sales-executive/`
    - `resources/js/components/sales-executive/*`
    - `resources/js/pages/print/quotation.tsx`, `resources/js/pages/public/quotation.tsx`, `resources/views/pdf/quotation.blade.php`
- **Tests:** `tests/Feature/SalesExecutiveTest.php` (47 tests)

### Architecture summary

| Area                 | What exists today                                                                                                                                                                                                                                                                                                      |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Module routes        | `/sales-executive/*`, behind `auth`, `verified`, `sales_executive` and `department_operational`. The public link is `/q/{token}`, with its PDF at `/q/{token}/pdf` and the download at `/q/{token}/pdf/download` (rate-limited). Approve and reject routes sit **outside** the `sales_executive` gate.                 |
| Authorization        | Every check goes through `SalesExecutiveContext::authorize()`, which calls `FeatureEntitlementService::can()` (user active → membership → department operational → feature → employee override → permission). Gated actions also carry `feature_enabled:<FEATURE>` on the route.                                       |
| Department isolation | The department comes from the user's lowest-id active sales-executive membership, server-side. Records from another department answer 404.                                                                                                                                                                             |
| Permissions          | `SalesExecutivePermissions`: dashboard.view, quotations.view, quotations.create, quotations.update, customers.view, customers.create, customers.update, customers.import, customers.export, products.view, follow_ups.view, follow_ups.update, reports.view, reports.export, quotation_links.manage, integrations.erp. |
| Feature switches     | MANUAL_QUOTATION_CREATION and EMPLOYEE_MANAGEMENT are ON by default. SECURE_QUOTATION_LINKS, CSV_IMPORT, CSV_EXPORT and ERP_API_INTEGRATION are OFF by default.                                                                                                                                                        |
| Audit log            | `RecordAuditLog` is invoked with an action, actor, target, department, result and metadata. Quotation create, save, update and approve are audited, and so is follow-up complete.                                                                                                                                      |
| Layout               | `sales-executive-layout.tsx`: navy sidebar (Dashboard, Create New Quotation, Customers, Products & Services, Follow-ups, Reports, My Profile), a top bar with breadcrumbs, and a mobile sheet. It is selected by page-name prefix in `app.tsx`.                                                                        |
| Tracking in git      | The module is committed (`abb03a7`); `QuotationController.php` and `quotation-form.tsx` are tracked. `MVP1sale_exceutive/` and `sales_exceutive.md` are untracked.                                                                                                                                                     |

### Database: Sales Executive tables

| Table                          | Main columns                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `customers`                    | department_id, name, email, phone, company, contact_person, billing_address, tax_number, country, state, city, postal_code, created_by                                                                                                                                                                                                                     |
| `products`                     | department_id, name, sku, description, category, specifications (text), unit_price, currency (default USD), unit, tax_rate, max_discount_percent (default 25), status                                                                                                                                                                                      |
| `quotations`                   | department_id, customer_id, created_by, assigned_to, quotation_number (unique), title, status, currency, issue_date, valid_until, subtotal, discount_total, additional_charges_total, additional_tax_total, tax_total, total, notes, terms, payment_terms, delivery_terms, warranty_terms, approved_at, accepted_at, plus 11 `customer_*` snapshot columns |
| `quotation_items`              | quotation_id, product_id (nullable), name, sku, description, specifications, currency, unit, unit_price, quantity, discount_percent, tax_rate, line_subtotal, line_discount, line_tax, line_total                                                                                                                                                          |
| `quotation_additional_charges` | quotation_id, department_id, name, description, amount, tax_treatment, tax_rate, line_tax, sort_order                                                                                                                                                                                                                                                      |
| `quotation_follow_ups`         | quotation_id (**required**), department_id, user_id, note, follow_up_at, status (pending or completed)                                                                                                                                                                                                                                                     |
| `quotation_links`              | quotation_id, token (SHA-256 hash), expires_at, revoked_at, created_by                                                                                                                                                                                                                                                                                     |
| `quotation_view_logs`          | quotation_id, quotation_link_id, department_id, action, ip_address, user_agent                                                                                                                                                                                                                                                                             |

There are **no** tables for leads, lead activities, items with spec tables, spec templates, fields, layouts, quotation images, quotation groups, sales profiles or emails.

### Pages that exist today

| Page                    | Route                                         | What it does                                                                                                                                        |
| ----------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dashboard               | `/sales-executive`                            | Profile and department cards, status counts, accepted value, trends chart, and the **quotation list** (search, status filter, 10 per page)          |
| Create / Edit quotation | `quotations/create`, `quotations/{id}/edit`   | `quotation-form.tsx` (1,989 lines): customer search and quick add, catalog product picker, qty, discount, charges, terms, notes, valid until, title |
| Quotation detail        | `quotations/{id}`                             | Status actions (submit, approve, reject with optional reason, send, accept, reopen, duplicate), print, PDF, secure links, history                   |
| Customers               | `customers`                                   | List, search, add, edit, CSV import and export (feature-gated)                                                                                      |
| Products & Services     | `products`                                    | Read-only catalog list                                                                                                                              |
| Follow-ups              | `follow-ups`                                  | Open quotations with their latest follow-up; record a note and date, optionally move the status; complete                                           |
| Reports                 | `reports`                                     | Figures and CSV export (feature-gated)                                                                                                              |
| My Profile              | `profile`                                     | Account, department and membership details                                                                                                          |
| ERP integration         | `integrations/erp`                            | Honest placeholder, feature-gated                                                                                                                   |
| Print / public / PDF    | `quotations/{id}/print`, `/q/{token}`, dompdf | Three separate designs of the same document                                                                                                         |

### Findings

1. **Dashboard, Reports and My Profile already exist inside the module** (`pages/sales-executive/dashboard.tsx`, `reports/index.tsx`, `profile/index.tsx`). They will be kept and reused as they are; no new versions will be made.
2. **There is no quotation list page.** `/sales-executive/quotations` has no index route; the list lives on the Dashboard.
3. **Only catalog lines are possible.** `QuotationController::normalizeItems()` keeps only `product_id`, `quantity` and `discount_percent`, and `QuotationCalculator` rebuilds every line from `products`. Typed, priced lines (the prototype's core) need a deliberate change to this invariant.
4. **There is no product or item write path** anywhere; the catalog is filled only by seeders.
5. **Department Admins cannot open a quotation.** The approve and reject routes allow them, but the quotation page that shows those buttons is behind the `sales_executive` middleware, and the Department Admin "quotations" page renders `unavailable`. Today only a user who is both a Sales Executive and an approver can approve from the UI.
6. **Follow-ups require a quotation** (`quotation_follow_ups.quotation_id` is not nullable), so they cannot belong to a lead or a customer yet.
7. **No email is sent anywhere.** "Send" only changes the status.
8. **Money defaults to USD** (`products.currency`, `quotations.currency`), and `formatCurrency()` hardcodes USD. The prototype is INR with GST.
9. **The quotation document has three independent designs** (Blade PDF, print page, public page). Any visual change must be made in all three unless they are unified.
10. `SalesExecutiveController.php` is dead code.

### Testing performed

The full test suite was run once to record a baseline (result in [Test baseline](#test-baseline)).

**Status: Completed** (2026-12-09).

---

## Phase 2: Prototype and documentation analysis

**Objective:** list every feature the prototype really has and compare it with the real module.

### Files inspected

- `MVP1sale_exceutive/newquotation.md`: the page-by-page spec (P1–P14, E1–E6), rewritten today from the prototype code.
- `MVP1sale_exceutive/add item.md` and `README.md`.
- Prototype code:
    - `js/app.js`
    - `js/store.js`
    - `js/library.js`
    - `js/items.js`, `js/items-extra.js`
    - `js/import.js`, `js/images.js`
    - `js/document.js`, `js/design.js`, `js/word.js`, `js/handedit.js`
    - `js/pages/*.js`
- The prototype's own browser tests: about 230 checks passing (listed in `newquotation.md`, "Tests run on the prototype").

### Mapping the brief's pages to the prototype

| Brief page                | Prototype pages (newquotation.md)                                                                                                             | Note                                                                                                                                     |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Dashboard (shared, keep)  | P2                                                                                                                                            | Prototype extras such as the approval table and the leads card are **not** planned, because the brief says not to rebuild the Dashboard. |
| Reports (shared, keep)    | P11                                                                                                                                           | Same: keep the existing page.                                                                                                            |
| My Profile (shared, keep) | P12                                                                                                                                           | Same. The prototype's _quotation_ profile (P5: company, terms, signature) is a different thing; see decision D-A.                        |
| Create Quotation          | P3, P4, E1, E4–E6                                                                                                                             | The largest part of the work                                                                                                             |
| Manage Quotations         | **Conflict**: the brief describes a quotation list; the prototype's "Manage Quotation" is a settings hub (profile, customers, items, layouts) | See decision D-A                                                                                                                         |
| Lead Management           | P9                                                                                                                                            |                                                                                                                                          |
| Follow-ups Management     | P10                                                                                                                                           | The brief asks for more than the prototype has (type, time, reschedule, link to a lead, customer or quotation)                           |

### Feature comparison

Legend: ✅ exists · 🟡 partial · ❌ missing.

| Feature                                                                                                                             | Real app                                                       | Prototype reference    | Required change                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| **Quotation fields** (number, title, dates, terms, notes)                                                                           | ✅                                                             | P3.4, P3.11            | Add validity in days, "other terms" and a quotation-level discount summary                                                |
| **Customer select and auto-fill**                                                                                                   | ✅ search, quick add, snapshot                                 | P3.5                   | Add the auto-save of a typed customer (D11) with match by phone                                                           |
| **Catalog product selection**                                                                                                       | ✅                                                             | P3.7                   | Keep as it is                                                                                                             |
| **Typed lines** (any name, unit, price, GST)                                                                                        | ❌                                                             | P3.7, N9, N10          | Change `normalizeItems()` and `QuotationCalculator`; needs decision D-C                                                   |
| **Groups** (heading with priced items and subtotal)                                                                                 | ❌                                                             | P3.8, N11, N12         | New `quotation_groups` table and columns on items                                                                         |
| **Items library** (spec tables, sub-products, templates, fields)                                                                    | ❌ (read-only products)                                        | P7, `add item.md`      | New tables and a write path; part of decision D-D                                                                         |
| **Dynamic product info / spec rows on a line**                                                                                      | 🟡 text `specifications`                                       | P3.7, P3.10            | JSON spec rows on `quotation_items`                                                                                       |
| **Discounts and taxes**                                                                                                             | ✅ per line, capped                                            | P3.6 "All lines", P3.7 | Add "All lines" and per-line limits for typed lines                                                                       |
| **Additional charges**                                                                                                              | ✅ (up to 20)                                                  | P3.11                  | Keep                                                                                                                      |
| **External data / CSV import of lines**                                                                                             | ❌ (customers only)                                            | E5                     | CSV and pasted rows with no new dependency; `.xlsx` needs a library (decision D-D)                                        |
| **Images** (product photo, group picture, one-click remove, hide all)                                                               | ❌                                                             | E6, N1–N3, N12, N13    | Private storage, `image_path`, `quotation_images`; uploads re-saved with PHP's image tools                                |
| **Quotation templates (layouts)**                                                                                                   | ❌                                                             | P8                     | `quotation_layouts` table plus a snapshot on the quotation                                                                |
| **Live preview**                                                                                                                    | ❌                                                             | P3.13                  | Shared React document component (E1)                                                                                      |
| **Auto-save draft**                                                                                                                 | ❌ (manual Save)                                               | P3.3                   | JSON auto-save endpoint                                                                                                   |
| **PDF**                                                                                                                             | ✅ dompdf                                                      | P14                    | Must reflect the new lines, groups and images (in all three designs, or unify them as E1)                                 |
| **Edit quotation**                                                                                                                  | ✅ draft only                                                  | P3, P4                 | Keep the draft-only rule; revisions for sent quotations are optional                                                      |
| **Approval submission**                                                                                                             | ✅ submit, approve, reject                                     | P4                     | Choose the approver and add Return with comment (D6); fix the Department Admin access gap (finding 5)                     |
| **Statuses**                                                                                                                        | ✅ draft, pending_approval, approved, rejected, sent, accepted | P4                     | "Expired" will be derived from `valid_until`, not stored                                                                  |
| **Secure sharing**                                                                                                                  | ✅ hashed token, 15 days, revoke, view log                     | P13                    | Keep                                                                                                                      |
| **Duplicate quotation**                                                                                                             | ✅                                                             | D7 (open)              | Keep                                                                                                                      |
| **Quotation list page** (search, filter, sort, paginate)                                                                            | 🟡 on the Dashboard only                                       | P2                     | New Manage Quotations list (decision D-A)                                                                                 |
| **Quotation history**                                                                                                               | 🟡 audit log                                                   | P3.15                  | Show the audit history on the quotation                                                                                   |
| **Archive or delete**                                                                                                               | 🟡 delete draft only                                           | P3.17                  | Keep delete for drafts only; archive is optional                                                                          |
| **Leads** (create, edit, list, search, source, status, notes, activity, follow-up date, convert to quotation)                       | ❌                                                             | P9                     | New `leads` and `lead_activities` tables. The brief adds **priority** and **assignment**, which are not in the prototype. |
| **Follow-ups** (create, date and time, type, link to lead, customer or quotation, pending, completed, overdue, reschedule, history) | 🟡 quotation only, note and date, pending or completed         | P10                    | Extend the existing table (decision D-E)                                                                                  |
| **Email** (to the approver, to the customer)                                                                                        | ❌                                                             | P4                     | Out of scope until SMTP is configured; the prototype only records emails                                                  |
| **Word templates, your own PDF format, Edit manually**                                                                              | ❌                                                             | E2, E3, E4             | Each needs new dependencies; proposed as later and optional (decision D-D)                                                |

**Status: Completed** (2026-12-09).

---

## Decisions (answered 2026-12-09)

| ID  | Question                                         | Decision                                                                                                                                                                                                                                                                        |
| --- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D-A | What is "Manage Quotations"?                     | **A quotation list page with tabs.** Tabs: Quotations, Customers and Products & Services, with Items and Layouts to come.                                                                                                                                                       |
| D-B | Existing Customers and Products & Services pages | **Moved inside Manage Quotations as tabs.** Their addresses (`/sales-executive/customers`, `/sales-executive/products`) are unchanged, so nothing breaks.                                                                                                                       |
| D-C | Typed lines priced by the sales executive        | **Allowed.** Catalog lines keep the catalog price and discount cap; the server still recalculates every total.                                                                                                                                                                  |
| D-D | First-build scope of Create Quotation            | **Core first:** typed lines, groups, charges, terms, live preview, auto-save, CSV and pasted-row import, images with one-click remove, basic layouts. No new packages. The Items library comes next. Excel, Word, own PDF format and Edit manually only after package approval. |
| D-E | Follow-up storage                                | **Not asked; the recommendation is taken:** extend `quotation_follow_ups` rather than add a duplicate table. Say so if this should change before Phase 7.                                                                                                                       |
| D-F | How approvers review quotations                  | **Open the quotation page to approvers** in the same department, read-only, with Approve and Reject, and list pending quotations for them.                                                                                                                                      |

---

## Decisions (answered 2026-12-10)

The user asked for **every prototype feature to work in the real app**, email included, with security, continuing automatically without a "continue" per step.

| ID  | Question                                   | Decision                                                                                                                                                                                                               |
| --- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D-G | Pictures from JPEG photos (GD has no JPEG) | **Convert in the browser** to an 800 px PNG; the server checks and re-saves with GD.                                                                                                                                   |
| D-H | New Composer packages                      | **`phpoffice/phpspreadsheet` approved** (Excel import of lines and items). **`phpoffice/phpword` and `symfony/html-sanitizer` not approved.**                                                                          |
| D-I | New npm packages                           | **`pdfjs-dist` approved** (PDF letterheads and datasheets turned into page pictures in the browser). **`docx-preview` not approved.**                                                                                  |
| D-J | Word fill-in templates (E3)                | **Left out**: PHPWord was not approved. Download Word, Word markers and the Word preview are not built.                                                                                                                |
| D-K | Edit manually (E4), security               | **Built without HTML**: typed changes are stored as plain text runs with only bold / italic / underline marks, so React escapes everything and no sanitizer package is needed. No HTML from the client is ever stored. |
| D-L | Hand-typed totals                          | **Always re-approve.** Any hand edit needs approval; the approver sees the typed page next to the server's own totals with differences flagged; editing after approval sends it back for approval.                     |
| D-M | Email                                      | **Real queued emails**, sent through Laravel's mail settings. `.env` stays on the log mailer until the user adds SMTP details.                                                                                         |

### Build order for everything that is left

Each step: migration with a database backup, server checks through `SalesExecutiveContext`, tests, the TypeScript check, lint, build, a browser check on a database copy, then this tracker.

1. **Phase 4, step 8, layouts:** `quotation_layouts` (title, heading, sections and order, columns, spec options, default, version, archived), the Layouts tab in Manage Quotations, **Change layout** on Create, a snapshot on each quotation, and the document and PDF following it.
2. **Phase 4, step 8b, your own format (E2):** a PNG, JPG or PDF letterhead (PDF pages turned into pictures with `pdfjs-dist`), page uses, writing area in mm, colour, "print company details", printed behind the quotation in the preview, print, public link and PDF.
3. **Phase 4, step 9, approval:** approvers open the quotation page (D-F), choose the approver on submit (no self-approval, D13), **Return with comment** (D6), the remembered approver, and revisions when a sent quotation is edited.
4. **Email (D-M):** approval request, approved and returned notices, **Send to customer** with the link; queued, recorded in the quotation's history.
5. **Phase 5:** history on the quotation page, the approver's list, archive.
6. **Items library (P7):** items with spec tables, sub-products (included and optional), spec templates, fields and values, find by spec, archive and delete with undo, variants; on Create: the line spec panel, optional extras as numbered sub-lines, **Update this line**, fixed-price items, the comparison table, datasheets.
7. **Excel import** (`phpoffice/phpspreadsheet`) of quotation lines with pictures in the sheet, and of Items with Specs and Sub-products sheets.
8. **Create page time-savers:** typed customer saved automatically with a match by phone (D11), customer from the import file, price memory, one-click items, repeat past items, All lines, line tools, terms presets with **Save as my default**, quotation title suggestion, **Continue draft**, currency consistency.
9. **Customer requirement (P3.12):** **Paste customer message**, the checklist and the warnings in Checks.
10. **Phase 6, Leads (P9)**, then Lead Management in the menu.
11. **Phase 7, Follow-ups (P10)**, on leads and quotations.
12. **Edit manually (E4)** under D-K and D-L.
13. **Phases 9–10:** full testing and final verification against every prototype page.

## Phase 3: Navigation and shared UI integration

**Objectives:**

- Build the 7-item menu from the brief.
- Reuse Dashboard, Reports and My Profile unchanged.
- Add Manage Quotations as a real page.
- Keep every existing address working.

### Tasks

- [x] Back up the database to `storage/backups/database.before-phase3.sqlite`. The folder is git-ignored by its own `.gitignore`.
- [x] Group the sidebar.
    - _Workspace:_ Dashboard, Reports, My Profile.
    - _Sales:_ Create Quotation, Manage Quotations, Follow-ups Management.
- [x] Highlight Manage Quotations for the list, each quotation, Customers and Products. Highlight Create Quotation only on the create page.
- [x] Breadcrumbs: _Manage Quotations › Customers_, _Manage Quotations › Products & Services_, _Create Quotation_.
- [x] New Manage Quotations list: `GET /sales-executive/quotations`, route `sales-executive.quotations.index`.
    - **Filters:** status chips with counts (All, Draft, Pending Approval, Approved, Rejected, Sent, Accepted, Expired), search (number, title, customer name, company or email, from the snapshot or the customer), owner (whole department or created by me), issue date from and to.
    - **Sorting:** last updated, created, issue date, valid until, number, amount or status, ascending or descending; the column list is a server whitelist.
    - **Pagination:** 15 a page.
    - **Row actions:** View, Edit (draft), PDF, and a ⋯ menu with Duplicate (needs the create feature) and Delete draft.
- [x] "Expired" is **worked out, not stored:** `valid_until` is before today and the status is draft, pending approval, approved or sent.
- [x] Deleting a draft from the list returns to the list (`return_to=manage`). Every other delete still returns to the Dashboard, as before.
- [x] Tabs on the Customers and Products pages.
- [x] **Lead Management in the menu:** added in step 10 (Phase 6) with its page, after Manage Quotations.

### Files

| Created                                                              | Modified                                                                                                    |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `app/Http/Controllers/SalesExecutive/ManageQuotationsController.php` | `routes/sales-executive.php` (one route and its import)                                                     |
| `resources/js/pages/sales-executive/quotations/index.tsx`            | `app/Http/Controllers/SalesExecutive/QuotationController.php` (`destroy()`: optional `return_to=manage`)    |
| `resources/js/components/sales-executive/manage-tabs.tsx`            | `resources/js/layouts/sales-executive/sales-executive-layout.tsx` (grouped menu, active rules, breadcrumbs) |
| `storage/backups/.gitignore`                                         | `resources/js/pages/sales-executive/customers/index.tsx` and `products/index.tsx` (tabs only)               |
|                                                                      | `tests/Feature/SalesExecutiveTest.php` (7 new tests)                                                        |

**Not changed:**

- Dashboard, Reports and My Profile pages and controllers
- the database schema
- login

### Testing performed

- **New feature tests (7):**
    - department isolation and counts
    - search by title, customer and number
    - status, expired, owner and date filters, with unknown values ignored
    - sort whitelist
    - row actions follow status and the create feature
    - guests, Department Admins and inactive departments are refused
    - delete returns to the list
- **Full suite:** 291 tests, 289 passed, 2 skipped, 2501 assertions. That is the baseline plus the 7 new tests.
- **Code checks:**
    - PHPStan on the changed PHP: 0 errors
    - Pint: passed
    - TypeScript: no errors
    - lint and format on the changed files: passed
    - production build: OK
- **Browser check** (headless Chrome, signed in as the demo sales executive, against a _copy_ of the database with a temporary password):
    - the menu groups and highlighted item are correct on the list, a filtered list, Customers, Products and Create
    - the tabs and breadcrumbs are correct
    - the ⋯ menu shows Duplicate and Delete draft
    - no browser errors
    - the table fits a 1440 px screen without scrolling sideways

### Issues found and resolved

1. **Tabs:** a stray scroll control appeared beside them, because the underline overflowed. Resolved: the underline is now drawn inside the tab bar.
2. **Table:** it was too wide, so the actions wrapped and the customer column was squeezed. Resolved:
    - the issue and expiry dates are merged into one column
    - Duplicate and Delete moved into a ⋯ menu
    - the Updated column was removed ("Last updated" is still a sort option)
3. **Formatter scope (process issue):** `npm run check:fix` formats the **whole repository**. It re-wrapped the untracked prototype files (`MVP1sale_exceutive/**`) and `sales_exceutive.md`.
    - It changed formatting only: all 136 prototype browser checks still pass.
    - It cannot be undone through git.
    - From now on, only the changed files are formatted (`npx vp fmt <files>`).
    - The 17 super-admin and department-admin files that were already modified before this session may also have been touched.
    - Suggested, not done: add `MVP1sale_exceutive/**` and `*.md` to the `fmt` and `lint` ignore lists in `vite.config.ts`.

### Completion criteria

All met, except the Leads menu item, which is moved to Phase 6 on purpose.

**Status: Completed** (2026-12-09).

---

## Phases 4–10

Each phase gets the full record (objectives, tasks, files inspected, created and modified, features, tests, issues found and resolved, remaining tasks, completion criteria, final status) when it starts.

## Phase 4: Create Quotation (core): In Progress

### Step 1: Custom (typed) lines. **Done 2026-12-09.**

- **Database:** migration `2026_12_10_000001_add_line_type_to_quotation_items.php` adds `quotation_items.line_type`, either `catalog` or `custom`, defaulting to `catalog`. It is additive and reversible. Every other field a typed line needs (name, description, unit, unit price, tax) already had a column. Backup taken first: `storage/backups/database.before-phase4-step1.sqlite`.
- **Calculator** (`QuotationCalculator`):
    - **Catalog lines:** unchanged. The catalog sets the name, price and tax, and discounts are capped at min(product cap, 25 %).
    - **Custom lines:** keep their own name (up to 160 characters), description (500), unit (40), unit price (above 0, up to 100,000,000) and tax (0–100 %). Discounts are allowed from 0 to 100 %.
    - **Every amount is recalculated on the server**, and client totals are ignored.
    - A custom line takes the quotation's currency, and never links to a product, even when a `product_id` is sent.
    - A quotation is capped at 50 lines.
- **Controller** (`QuotationController`):
    - New validation rules for each line type.
    - `normalizeItems()` keeps only the fields each type may send.
    - The quotation's currency is passed to the calculator.
    - `line_type` is carried through Duplicate and into the page data.
- **Form** (`quotation-form.tsx`):
    - An **Add custom line** button beside **Add catalog item**.
    - Custom-line fields: name, unit with suggestions, quantity, unit price, discount %, tax % and description, each showing its server error.
    - The live line total and summary include custom lines.
    - The line total now shows the quotation's currency.
    - A department with no catalog starts with a custom line.
- **Edit page:** loads custom lines back into the form.
- **Quotation page:** a **Custom price** tag on typed lines, so approvers can see which prices were typed.
- **Tests:** 5 new feature tests.
    - A custom line keeps its own values while the totals are recalculated.
    - Catalog and custom lines can be mixed, each with its own discount limit.
    - Server validation: name, price, tax, discount, quantity and type.
    - A custom line never links to a product.
    - Custom lines survive Edit and Duplicate.
- **Full suite:** 296 tests, 294 passed, 2 skipped, 2558 assertions. PHPStan, Pint, the TypeScript check and lint all pass.
- **Browser check** on a copy of the database:
    1. Added a custom line next to a catalog line.
    2. The preview showed 1,062.00, the same figure the server saved.
    3. The quotation page shows the "Custom price" tag.
    4. The PDF returns 200.
    5. Edit reloads the typed line.
    6. No browser errors.
- **Issue found:** a server started with `php -S` ignores the `DB_DATABASE` override, so it read the real database. Only one failed test sign-in happened against it; it left one guest session row and no audit entry. Always use `php artisan serve` for browser checks.
- **Not yet changed:** the print page, public page and PDF show typed lines through the existing name, unit and price fields, so they need no change now. They get the "custom" styling in step 5 (one shared document).

### Step 2: Groups. **Done 2026-12-10.**

- **Database:** migration `2026_12_10_000002_create_quotation_groups_table.php` adds a `quotation_groups` table (quotation_id, name, sort_order) and a nullable `quotation_items.group_id`. Deleting a group sets its lines' `group_id` to null. The migration is additive and reversible. Backup taken first: `storage/backups/database.before-phase4-step2.sqlite`.
- **Models:**
    - New `QuotationGroup`, with a limit of 20 groups.
    - `Quotation::groups()` returns groups in order.
    - `Quotation::groupSubtotals()` adds up each group's saved line totals.
    - `QuotationItem::group()`.
    - `Quotation::items()` now returns lines in a fixed order (by id).
- **Controller** (`QuotationController`):
    - The form sends `groups: [{key, name}]` and a `group_key` on each line.
    - `normalizeGroups()` checks the groups. Up to 20 are allowed, each with a name of up to 120 characters and a distinct key. A line that names an unknown group is rejected with "This line belongs to a group that no longer exists."
    - `syncLines()` saves each group's lines together, at the position of the group's first line. A group with no lines is dropped.
    - Groups are copied by Duplicate, replaced on Edit, and included in the page data with their subtotals.
- **Totals:** groups never change any totals. A subtotal is only the sum of its lines, shown for reading.
- **Three quotation designs:** the PDF (Blade), print page and public page each show a group heading row before the group's first line, indent its lines, and add a "{name} subtotal" row after its last line. The quotation page shows the same. Shared helper: `resources/js/lib/quotation-groups.ts`.
- **Form** (`quotation-form.tsx`):
    - An **Add group** button.
    - A panel for each group: name, "{n} lines · subtotal", **Ungroup** (keeps the lines), and **Remove group and its lines** (asks to confirm and always keeps at least one line).
    - A **Group** picker on every line.
- **Edit page:** loads the groups and each line's group back into the form.
- **Tests:** 3 new feature tests.
    - Lines are saved with each group's lines together, and the subtotals are right.
    - Validation: an unknown group key, an empty name, a duplicate key, and more than 20 groups.
    - Groups are replaced by Edit and copied by Duplicate, and they appear in the PDF view ("Laptops subtotal"), the print page and the public page.
- **Full suite:** 299 tests, 297 passed, 2 skipped, 2619 assertions. PHPStan, Pint, the TypeScript check, lint and the build all pass.
- **Browser check** on a copy of the database:
    1. Added the group "Phones" and put 2 custom lines in it.
    2. Saved the quotation.
    3. The quotation page and print page show the heading and "Phones subtotal $500.00". The grand total is unchanged at $7,211.50.
    4. Edit reloads the group and each line's group.
    5. No browser errors.
- **Issues found and resolved:**
    - A Blade compile error caused by mixing a `@php ... @endphp` block with the view's existing inline `@php()`. Fixed by using inline `@php()` only.
    - A scripted edit left a broken row key on the public page. Fixed by hand, and the page was checked again.
    - The group rows on the quotation page now use tints that work in both light and dark themes.

### Step 3: Quotation fields (other terms, validity in days). **Done 2026-12-10.**

- **Checked first, nothing duplicated:**
    - **Other terms:** already existed as `quotations.terms`, labelled "Other terms & conditions" in the form, and shown in all three designs. No change was needed; the tests now confirm it is saved and copied by Duplicate.
    - **Validity:** `valid_until` already exists, and the expiry filter on Manage Quotations uses it. A `validity_days` column would store the same thing twice, so there is **no migration** in this step. The number of days is worked out from `issue_date` and `valid_until`.
- **Server:**
    - `Quotation::MAX_VALIDITY_DAYS = 365` and `Quotation::validityDays()`, the whole days from the issue date to the valid-until date, or null when there is no date.
    - `QuotationController` accepts an optional `validity_days` (whole number, 1–365). When it is sent, the server sets `valid_until = issue_date + days` itself; otherwise `valid_until` is used as before.
    - Duplicate keeps the original's validity period, counted from today. It used to always use 14 days, which is still the fallback when the original had no date.
    - The quotation page, print page and public page receive `validity_days`.
- **Three designs:**
    - **PDF, print page and public page:** the "Valid until" row reads "{date} ({n} days)", and the terms section gets a **Validity** entry: "{n} days from the issue date (until {date})". It only appears when there is a date.
    - **Quotation page:** the header line shows "Valid until {date} ({n} days)".
    - Shared helper: `resources/js/lib/quotation-validity.ts` (presets, day maths, "1 day" / "n days").
- **Form** (`quotation-form.tsx`): a **Valid for (days)** row under the dates.
    - A number box (1–365) and shortcuts for 7, 15, 30 and 45 days. The active shortcut is highlighted.
    - Each one sets the valid-until date from the issue date. The date field stays editable, and the days follow it.
    - Changing the issue date keeps the same number of days.
    - An out-of-range number shows "Enter a whole number of days from 1 to 365." and leaves the date unchanged. Emptying the box clears the date, meaning no expiry.
- **Tests:** 3 new feature tests.
    - `validity_days` sets `valid_until` on the server (it wins over a sent date) and appears on the quotation page, print page and public link, and in the PDF ("2026-12-25 (15 days)" and the Validity entry).
    - Validation: 0, 366, 1.5 and "soon" are rejected. A quotation with no date has `validity_days` null and no Validity entry.
    - Duplicate keeps a 30-day period from today, and keeps the other terms.
- **Full suite:** 302 tests, 300 passed, 2 skipped, 2679 assertions. PHPStan (app files), Pint, the TypeScript check, lint and the build all pass.
- **Browser check** on a copy of the database:
    1. Defaults to 14 days. The 30-day shortcut sets the date and highlights.
    2. Typing 400 shows the error and keeps the date. Typing 45 sets the date.
    3. Moving the issue date by a day moves the valid-until date by a day.
    4. Saved with an other-terms text. The quotation page shows "(45 days)".
    5. The print page shows "Jan 23, 2027 (45 days)", the Validity entry and the other terms.
    6. Edit reloads 45 days with its shortcut highlighted.
    7. No browser errors.
- **Found, not changed (already there before this step):** `config/app.php` uses the UTC timezone, so between midnight and 05:30 India time the issue date defaults to the previous day. Changing the app timezone affects every stored date, so it needs your decision.

### Step 4: Auto-save. **Done 2026-12-10.**

- **Database:** no change. An auto-saved quotation is an ordinary draft.
- **Routes** (both JSON, both `feature_enabled:MANUAL_QUOTATION_CREATION` and `throttle:60,1`):
    - `POST /sales-executive/quotations/autosave` (`quotations.autosave.store`): creates the draft. Returns 201 with `{id, number, status, saved_at, total, currency}`.
    - `PUT /sales-executive/quotations/{quotation}/autosave` (`quotations.autosave.update`): updates it. Returns 200.
- **Controller** (`QuotationController`):
    - The same permission and feature checks as Save (`QUOTATIONS_CREATE` / `QUOTATIONS_UPDATE` with `MANUAL_QUOTATION_CREATION`), the same validation, department checks and server-side money.
    - Auto-save **never submits and never makes a link**, even if those flags are sent.
    - A quotation that is no longer a draft is refused with **409** and left unchanged, so an auto-save can never undo a submission. Another department's quotation gives 404.
    - Validation errors come back as 422 JSON.
    - **Audit:** creating a draft by auto-save is recorded as `quotation.created` with `autosave: true`. Later auto-saves are not recorded one by one, so the log does not fill with entries every few seconds; a manual Save still records `quotation.updated` and `quotation.draft_saved`.
    - **Refactor, behaviour unchanged:** store, update and both auto-save actions now share `prepareDraft()` (validate, check customer and assignee, recompute money, check groups) and `draftAttributes()` (the quotation columns). This removed two copies of the same column list.
- **Form** (`quotation-form.tsx`):
    - Saves 3 seconds after the last change, only once the user has changed something. Opening the create page does not create anything, even though it starts with a customer and a product filled in.
    - Waits until there is a customer and every line is complete (a catalog line has a product; a custom line has a name and a price above 0).
    - One save at a time. A change made during a save is saved afterwards.
    - The first auto-save creates the draft; every later save, and the **Save draft / Generate link / Submit** buttons, update that same draft. The buttons wait for a running auto-save first, so a quotation is never created twice.
    - A note above the buttons: "Auto-save starts after your first change", "Unsaved changes. Saving in a moment…", "Unsaved changes. Auto-save waits for a customer and complete lines.", "Saving draft…", "Draft {number} saved at {time}", "Not saved: {reason}", or, for a quotation that is no longer a draft, the server's message (auto-save then stops).
    - Works on the edit page too (drafts only, as before).
- **Tests:** 3 new feature tests.
    - Auto-save creates one draft and then updates it. Client prices and totals are ignored, and submit and link flags are ignored. Groups are saved. Only the creation is audited.
    - Validation errors are returned as JSON, including a customer from another department, and nothing is saved.
    - 409 for a quotation that is not a draft; 404 for another department; 401 for a guest; 403 when the feature is off, for both create and update.
- **Full suite:** 305 tests, 303 passed, 2 skipped, 2713 assertions. PHPStan, Pint, the TypeScript check, lint and the build all pass.
- **Browser check** on a copy of the database (quotation count read from the copy):
    1. Opening the create page and waiting: no draft created.
    2. Typing a title: "Unsaved changes…", then one draft is created after the pause.
    3. A second change updates the same draft; the count stays the same.
    4. An empty custom line: "Auto-save waits for … complete lines". Filling it in: saved.
    5. **Save draft** goes to the same quotation; no second quotation was created.
    6. On the edit page an auto-saved title survives a reload.
    7. No browser errors.
- **Issues found and resolved:**
    - A scripted replacement also matched the body of the new `prepareDraft()` and made it call itself. PHPStan flagged the unused methods straight away; the body was restored and checked against a backup.
    - The status note kept showing "saved" while there were newer unsaved changes. An "Unsaved changes" state was added.
    - The `mode` prop of the form is no longer needed for saving, because the target is now "the draft, once there is one". It stays in the props for the pages.
- **Note:** after an auto-save on the create page, the address bar still shows `/create`. Reloading starts a new form; the auto-saved draft is in Manage Quotations.

### Step 5: Live preview with one shared document. **Done 2026-12-10.**

- **Database:** no change.
- **One shared document:** new `resources/js/components/sales-executive/quotation-document.tsx` (`QuotationDocument`).
    - It draws the whole quotation: header and logo, "Prepared for" with the city/state line, title, dates and validity, sales executive, lines with group headings and subtotals, totals, additional charges, terms (including Validity), notes, signature lines and footer.
    - Two sizes: `page` (fixed A4 width, as printed) and `screen` (responsive, for phones).
    - The **print page** (`page`) and the **public link** (`screen`) now both use it, so they can no longer drift apart. Each page keeps its own frame (toolbar and auto-print; dark frame, link expiry and PDF buttons). Their props are unchanged.
    - Visible changes from unifying: the print page gains the signature lines (the public page already had them). The public page's document heading is an h2, because that page already has its own h1.
- **Live preview in the form** (new `quotation-preview.tsx`, `QuotationPreviewCard`):
    - A **Live preview** card under the Summary on Create and Edit. It shows the shared document scaled to the card and is redrawn on every change.
    - It can be folded. **Full size** opens it at real size in a dialog, because an unsaved form has no print page yet.
    - It is fed by the form itself: the selected customer, the assigned executive, lines (catalog details or the typed custom fields), groups in the order the server stores them, charges, terms and validity.
    - Amounts are the form's existing browser estimate, and the card says the server confirms them on save.
    - It shows "Not saved yet" and "Draft (not saved yet)" until there is a draft. After an auto-save it shows the draft number.
    - The right-hand column now scrolls on its own when it is taller than the window, so the sticky column never hides anything.
- **Server:** create and edit now also send `company` (the existing company profile) for the preview.
- **PDF (Blade) brought in line:**
    - Dates in the same format as the pages ("Dec 25, 2026").
    - The customer's city, state, postal code and country line.
    - The same signature lines.
    - Still different, on purpose: the PDF has no logo, because dompdf would have to fetch it from a URL, and it shows amounts without a currency symbol, because the currency is printed in the header.
- **Custom lines on customer documents:** not marked. "Custom price" is an internal note for approvers and stays only on the quotation page. This replaces the plan noted in step 1.
- **Shared helper widened:** `groupEdges` and `QuotationGroupInfo` accept text group keys as well as numeric ids, because the preview uses the form's group keys.
- **Tests:** 2 new feature tests, and 2 existing ones updated for the new PDF date format.
    - Create and edit send what the preview needs (`company`, and the draft number on edit).
    - The PDF has the locality line, both signature lines with the executive's name, and readable dates.
- **Full suite:** 307 tests, 305 passed, 2 skipped, 2739 assertions. PHPStan, Pint, the TypeScript check, lint and the build all pass.
- **Browser check** on a copy of the database:
    1. The preview appears on Create, and its grand total equals the Summary ($6,711.50).
    2. After adding a title, a custom line and a group "Service", the preview shows them, with the "Service subtotal" row and the new total ($7,011.50).
    3. **Full size** opens the A4 page (794 px wide) with the group.
    4. Folding hides the preview.
    5. The print page renders the shared document with its signatures.
    6. The public link at 390 px wide has no page-level side scrolling.
    7. No browser errors.
- **Issues found and resolved:**
    - On the A4 size, the dates block wrapped under the customer box because the row had both `flex-wrap` and `flex-nowrap`. Fixed; checked again on the print page.
    - A test failed because the random executive name contained an apostrophe that the PDF escapes correctly. The test now compares against the escaped name.
- **Note for `CLAUDE.md`:** it still says the three designs are independent. The print and public pages now share one component; only the Blade PDF is separate.

### Step 6: Import lines from a file or pasted rows. **Done 2026-12-10.**

- **Database:** no change. Import saves nothing; it only fills the form.
- **Permission:** the existing `CSV_IMPORT` department feature ("upload CSV files and execute CSV import operations", already used by the customer import), plus manual quotation creation with the create or update permission.
    - The route has `feature_enabled:CSV_IMPORT`, `feature_enabled:MANUAL_QUOTATION_CREATION` and `throttle:30,1`, and the controller repeats the checks through `SalesExecutiveContext`.
    - The **Import** button only shows when allowed (`abilities.importLines` on Create and Edit).
    - This answers the prototype's open question (E5) with the department setting; change it if import should always be on.
- **Server:**
    - New `App\Actions\SalesExecutive\QuotationLineImporter`, a PHP parser with no new package.
    - New invokable `QuotationLineImportController` at `POST /sales-executive/quotations/import-lines` (JSON).
    - **Input:** a CSV/TSV/TXT file (up to 1 MB) or pasted text. Excel files (`.xls`, `.xlsx`, `.xlsm`, `.ods`) are refused with "Excel files cannot be read yet. Save the sheet as CSV, or copy the rows and paste them." Reading Excel needs a package and waits for approval.
    - **Encodings:** UTF-8 with or without a BOM, and older Windows-1252 files.
    - **Separators:** comma, semicolon or tab (spreadsheet paste), detected automatically.
    - **Columns:**
        - Guessed from the headings: Item, Model/SKU/code, Description, Qty/Quantity/Nos, Unit/UOM, Rate/Price, Disc %, GST/Tax/VAT %.
        - Without a heading row they are read as item, quantity, unit, price, discount %, tax %.
        - The user can change or ignore any column, and the rows are read again.
    - **Row statuses:**
        - **Catalog match:** SKU first, then the exact name, among the department's active products. It keeps the catalog price and tax. The discount is capped at the product limit, and the reason is shown ("catalog price kept; discount limited to 8%").
        - **New line:** becomes a custom line with the file's price, unit and tax.
        - **Needs attention:** the reason is shown, for example no quantity, a quantity that is not a number, no price, or a bad tax or discount.
        - **Skipped:** total rows (Total, Grand total, GST, …). Empty rows are dropped.
    - **Numbers:** `1,25,000`, `₹ 1,25,000.00`, `$1,250.50`, `18%`, `1.25 L` (lakh) and `2 Cr` (crore). Quantities like `2 nos` (the unit is kept) and `two`. Text is never guessed into a number, and a cell like `=SUM(A1)` stays plain text.
    - **Limits:** 500 rows are read, and the result says when a file was cut off. Up to 30 columns.
    - Only the user's own department's catalog is ever matched.
- **Form:**
    - The **Import** button (Items card) opens `QuotationImportDialog` with two tabs, **Choose a file** and **Paste rows**, then **Read rows**.
    - The dialog shows the counts, a dropdown per column, and a table with a tick box per usable row. Ticks are limited to the room left before 50 lines.
    - **Show {n} in one click** turns the ticked rows into chips under **Add in one click · {source}**. Nothing is added until a chip is clicked.
    - One click adds that line; **Add all {n}** adds the rest; **Clear list** removes the chips. When all are added: "All {n} items from {source} are on the quotation."
    - An empty starting custom line is replaced, not left behind.
    - Imported lines are normal lines: fully editable, and recalculated by the server on save.
- **Tests:** 3 new feature tests.
    - A CSV with a BOM, a SKU match with the catalog price kept and the discount capped, `₹ 1,25,000.00` with "2 nos", `1.25 L`, no quantity, an unreadable quantity and a total row. Another department's product is never matched, and nothing is saved.
    - Pasted tab rows without headings, a Windows-1252 file, a formula-like cell kept as text, and a changed column mapping.
    - Permissions and refusals: guest 401; 403 while `CSV_IMPORT` is off and when manual creation is off; the `importLines` ability; the Excel message; empty input; "No rows were found".
- **Full suite:** 310 tests, 308 passed, 2 skipped, 2816 assertions. PHPStan, Pint, the TypeScript check, lint and the build all pass.
- **Browser check** on a copy of the database (`CSV_IMPORT` was already on for that department; nothing changed):
    1. Pasted 4 rows: one new line, one catalog match on the department's real SKU `DEMO-SERVICE-AMC` (catalog price kept, discount limited to the product's 8%), one "No quantity" and one skipped total.
    2. Ignoring the Disc % column re-read the rows.
    3. Two chips appeared. Clicking each added a real line; the custom line kept its name. Then "All 2 items … are on the quotation."
    4. Uploading `enquiry.csv` through the file picker gave a new line, a catalog match and a skipped "Grand total", and **Add all 2** added both.
    5. No browser errors.
- **Issues found and resolved:**
    - The dialog used light-theme colours on the dialog's dark-mode surface, so text was hard to read. Both new dialogs (Import and Full size preview) now set the theme's white card colours explicitly, like the app's other themed dialog.
    - Two test problems: invalid UTF-8 cannot travel in a JSON body, so the Windows-1252 case moved to a file upload. The browser script's regexes also needed rewriting.
- **Found, not changed (already there before this step):**
    - With the browser in dark mode, form labels and older dialogs (such as New customer) use colour tokens that turn faint on the white cards.
    - **Excel import** waits for package approval.
    - **Not built from the prototype:** "Use the customer from the file", "Keep the file as the customer requirement", the import history entry, and pictures. These depend on later steps or features.

### Step 7: Pictures on lines and groups. **Done 2026-12-10.**

- **Decision:** PHP's GD on this machine reads PNG, GIF and BMP but **not JPEG or WebP**. Chosen option: **convert in the browser**. The browser shrinks any photo (JPEG, WebP, HEIC where the browser can read it) to at most 800 px and sends a PNG; the server checks it and re-saves it with GD. No new package.
- **Database** (backup: `storage/backups/database.before-phase4-step7.sqlite`; rollback tested on a copy):
    - New `quotation_images` table: department, uploader, path, width, height, size.
    - `image_id` on `quotation_items` and `quotation_groups` (nullable; the picture row going away clears it).
    - `quotations.hide_images` (default off).
- **Server:**
    - New `QuotationImage` model and `App\Actions\SalesExecutive\QuotationImageStore`:
        - accepts only real PNG/GIF/BMP pictures (checked by content, not by name), at most 5 MB and 8000 px a side
        - re-draws the picture with GD (drops metadata and anything hidden in the file), shrinks it to 800 px, keeps transparency, saves a PNG
        - stores it on the **private** `local` disk under `quotation-images/{department}/`
    - `POST /sales-executive/quotation-images`: create or update permission plus manual quotation creation (route middleware and controller), `throttle:30,1`.
    - `GET /sales-executive/quotation-images/{image}`: view permission, own department only (404 otherwise), `nosniff`, private cache.
    - `GET /q/{token}/images/{image}`: public link pictures. Only with a working link, only pictures on that quotation, never when **Hide all pictures** is on. Sent with `no-cache` so a hidden picture or closed link stops showing at once.
    - Saving checks every `image_id` belongs to the department ("This picture is not available. Add it again."). Edit keeps or moves pictures; Duplicate copies them and the hide setting.
    - The PDF embeds pictures as data URIs (48 px on lines, 22 px on group headings) unless hidden.
- **Form:** **Add picture** on every line (catalog and custom) and every group, with a thumbnail and × to remove; **Hide all pictures** appears once a picture exists. The live preview, show, print and public pages show them; hidden pictures are kept, not deleted.
- **Tests (5 new):** upload shrinks to 800 px PNG in the department; fake, JPEG and empty uploads refused; feature off → 403; own-department serving only; save/edit/duplicate keep pictures and the hide setting; another department's picture refused; public link URL, unused picture 404, wrong link 404, hidden 404, expired 404, `no-cache`; PDF embeds and hides.
- **Full suite:** 315 tests, 313 passed, 2 skipped, 2905 assertions. PHPStan, Pint, the TypeScript check, lint and the build all pass.
- **Browser check** on a copy of the database: a 2400×1600 JPEG made in the browser went through the line's file picker and came back as an 800×533 PNG; a group picture too. Preview showed both; Hide all removed them and un-hiding brought them back. Saved; the show, print and public pages loaded the pictures and the PDF held 2 images. Hiding on Edit removed them everywhere and the public picture URL then answered 404. No browser errors.
- **Issue found and resolved:** the public picture URL kept answering from the browser's one-day cache after hiding. Public pictures are now `no-cache`.
- **Known limits:**
    - Pictures uploaded but never saved on a quotation stay on disk (no clean-up job yet).
    - Originals over 15 MB are refused in the browser.
    - No undo after ×; add the picture again.
    - Approvers see pictures once step 9 opens the quotation page to them.

### Step 8: Layouts (basic). **Done 2026-12-10.**

- **Database** (backup: `storage/backups/database.before-phase4-step8.sqlite`):
    - New `quotation_layouts` table (department, title, heading, accent colour, sections, columns, options, default, version, author, archived).
    - `quotations.layout_id` (nullable) and `quotations.layout_snapshot` (JSON).
- **Who:** layouts are shared by the department (D4). Anyone with the create-quotation permission and manual quotation creation may add or change them (route middleware and controller); everyone with view permission sees the list. Every change is audited (`quotation_layout.*`).
- **Server:**
    - `QuotationLayout::normalize()` is the single gate for every stored or sent layout: unknown sections and columns are dropped, the item table is always on, columns always start with Item and end with Amount, a missing section is added after its usual neighbour, the colour must be `#rrggbb` (so nothing can be injected into the PDF's CSS), the heading is at most 40 characters.
    - Layouts list, new, edit, **Set as default**, **Duplicate**, **Delete** (archives; the default moves to another layout) and **Restore** (refused while another active layout has the same title). At most 30 per department; titles unique among active layouts.
    - A layout gets a new **version** only when its printed design changes.
    - Saving a quotation: no layout sent → a new quotation takes the department default, a saved one keeps its snapshot; empty → the built-in Standard design; another layout → its snapshot (only active layouts of the department; a draft may keep its own deleted layout); `refresh_layout` → the latest version. Duplicate copies the snapshot.
- **Printing:** the shared React document and the Blade PDF follow the snapshot: heading, colour, section order, which sections print (the number and dates always print), and the item columns (a Description column takes the description out from under the name). Without a layout they look exactly as before.
- **Pages:** Manage Quotations → **Layouts** tab (cards with sections and columns, author, version, how many quotations use it, deleted layouts with Restore) and a layout editor with a live preview on made-up data. On Create and Edit: a **Layout** picker (the default is preselected; "Use the latest version" when the layout changed after the draft was saved), and the live preview follows it.
- **Not in this step:** spec placement, key specs, the Included list and unchosen extras are stored with defaults but have no controls until the Items library exists. "Your own format" is step 8b.
- **Tests (5 new):** layout CRUD, validation (duplicate title, item table off, column order, unknown column, colour injection), versions, other department 404, feature off; duplicate, default, delete moves the default, restore clash; snapshots on create, edit, latest version, duplicate, built-in; PDF heading, colour and columns; print and public payloads; another department's layout and a deleted layout refused, own deleted layout kept; normalising old snapshots.
- **Full suite:** 320 tests, 318 passed, 2 skipped, 3030 assertions. PHPStan, Pint, the TypeScript check, lint and the build all pass.
- **Browser check** on a copy of the database: an empty Layouts tab; a new layout made in the editor (TECHNO-COMMERCIAL OFFER, teal, Description column moved first, Tax off, Signature off) updated the preview at once and saved as the default; the Create page picked it and its preview followed; switching to Standard changed the preview back; the saved quotation's print page and PDF used it. No browser errors.
- **Issues found and resolved:** the Create page passes its own starting values, so the default layout was not preselected; the form now falls back to the default. The breadcrumb on "New layout" said "Create Quotation".

### Step 8b: Your own format (E2). **Done 2026-12-10.**

- **Package:** `pdfjs-dist` 6.5.438 (Apache-2.0, approved as D-I). It is a separate build file loaded only when a PDF is chosen; pdf.js 6 never runs code from the file, and XFA forms are off.
- **Database** (backup: `storage/backups/database.before-phase4-step8b.sqlite`): `quotation_images.purpose` (`photo` or `design_page`) and `quotation_layouts.design` (JSON).
- **How a letterhead gets in:** the browser turns a PDF (first 6 pages), PNG, JPG or WebP into A4 page pictures (1240 x 1754), finds the writing area (biggest empty band between header and footer; full-height side stripes become side margins) and the main colour, and uploads each page through the picture endpoint with `purpose=design_page`. The server checks and re-draws each page with GD, as for photos (up to 10 MB and 1754 px). Nothing from the original file is stored. **Try a sample design** draws a demo letterhead.
- **Layout editor:** **Page design** card: upload or drop, page uses (background all pages, page 1, page 2 on, add after quotation, don't use), writing area in mm with **Detect again**, **Show the writing area in the preview** (dashed box), **Also print our company name and address**, **Remove the design**.
- **Security:** a layout may only use design pages of its own department (checked on save); a design page cannot be a line photo, and a photo cannot be a design page; uses and margins are validated and clamped; the public link serves a design page only when it is in that quotation's layout snapshot (even with photos hidden), and nothing else.
- **PDF (exact pages):** `@page` margins are the writing area; the "page 2 on" picture is a fixed background on every page, page 1's picture covers it on the first page, added pages come after the quotation, each on its own page; the table header repeats; **every PDF now has "Page n of m"** (stamped by dompdf). The company block prints only when asked.
- **Browser views:** the A4 document shows the letterhead behind the content with the writing-area padding (page 1 picture, then the "page 2 on" picture repeated). The print page of an own-format quotation shows the PDF itself (exact page breaks) with **Open PDF**; the live preview says the exact breaks are in the PDF. The phone-friendly public page keeps the clean design; its PDF has the letterhead.
- **Tests (2 new):** design-page upload size and purpose; photo, other department, bad use and impossible margin refused; snapshot shape; page URLs in the editor; new version when margins change; design page refused as a line photo; PDF HTML has the margins, both backgrounds and the added page, no company block; the PDF renders; public link serves design pages with photos hidden and refuses an unrelated page.
- **Full suite:** 322 tests, 320 passed, 2 skipped, 3079 assertions. PHPStan, Pint, the TypeScript check, lint and the build all pass.
- **Browser check** on a copy of the database: a 2-page letterhead PDF (made for the test) was read into 2 pages (page 1, page 2 on), the writing area came out as 53.8 mm top and 31.4 mm bottom (matching its header and footer bands), the colour #7c2d12 was taken from it, and the editor preview showed the letterhead with the dashed writing area. Saved; the Create preview used it; the print page showed the PDF. A 31-line quotation printed on 3 pages: full letterhead on page 1, the "continued" letterhead on pages 2–3, the header row repeated, "Page n of 3". No browser errors.
- **Issues found and resolved:** dompdf drew the letterhead over the text (negative `z-index` puts it behind); CSS page counters gave "Page 1 of 0" (now stamped after rendering); `document` was shadowed in the PDF reader.
- **Known limits:** one writing area for all pages (the prototype has the same); the browser's A4 view does not split pages (the PDF does, and print uses the PDF); old design pictures stay on disk when a design is replaced, because saved quotations may still use them.

### Step 9: Approval and revisions (P4, D-F, D6, D13). **Done 2026-12-10.**

- **Database** (backup: `storage/backups/database.before-phase4-step9.sqlite`): on `quotations`, `approver_id`, `submitted_by`, `submitted_at`, `submit_message`, `approved_by`, `returned_by`, `returned_at`, `return_comment`, `revision_of`, `revision`, plus an index on department, status and approver.
- **Workflow** (`QuotationWorkflow`):
    - `submit` records the approver, the submitter and the message, and clears an old approval and return comment.
    - New `returnToDraft`: Pending → Draft, with a required comment.
    - New `unlock`: Pending or Approved → Draft; an approval is cleared.
    - `approve`, `reject` and `returnToDraft` refuse the creator or the submitter: "You created this quotation, so you cannot approve it." (D13).
    - Reject stays for old rows, but the page now offers Return with comment instead (D6).
- **Submit for approval:**
    - A dialog. **To** lists active users of the department who pass the approval check of the shared funnel (`QuotationApprovers`), never the creator or the submitter.
    - The approver chosen last time is preselected (taken from your last submitted quotation; no new column).
    - The message is prefilled "Please review {number} for {customer}." and is limited to 2,000 characters.
    - The Send button locks on the first click.
    - The server checks the chosen approver against the same list.
    - **Submit for approval on the form** now saves the draft and opens this dialog on the quotation page (`?submit=1`), so nothing reaches Pending without an approver.
- **Approvers:**
    - **Department Admin → Quotations** is a real page, no longer "unavailable": **Waiting for your approval** (ones sent to you first; your own are marked and cannot be approved) and **Your recent decisions**.
    - **Review** opens the same quotation page under the Department Admin layout, read-only. It has View and Download PDF, **Approve** (asks "Approve {number} for {customer}, total …?") and **Return with comment**.
    - Its pictures come from a review route that serves only pictures that quotation uses.
    - A Sales Executive who is also an approver gets the same **Waiting for your approval** table on the Dashboard.
    - The Department Admin dashboard's "pending" count looked for status `pending` and is now fixed to `pending_approval`.
- **Banners (P3.14):**
    - "Returned by {approver} {time}: "{comment}"" on the draft page and the Edit page.
    - "Submitted to {approver} by {salesman} {time}." with the message.
    - "Approved by {name}."
    - "You created this quotation, so you cannot approve it."
    - A locked-status banner that says how to unlock.
    - "You are viewing as an approver."
- **Edit on a locked quotation:**
    - Pending: "withdraws it from approval".
    - Approved: "the approval is cleared".
    - Both go back to Draft and open the editor.
    - **Sent: Edit (new revision)** creates `{root number}-R{n}`, a draft with everything copied (lines, groups, pictures, charges, terms, layout snapshot, customer snapshot) and today's issue date. The link, the approval and the return comment are not copied, and the sent version is unchanged.
    - If an open revision exists, it is opened instead of making another.
    - The heading shows "· Rev n". **Versions** chips ("Original · Sent to Customer", "Rev 1 · Draft") link each version.
    - Accepted quotations cannot be changed.
- **Audit:** `quotation.submitted` (with the approver), `quotation.returned` (with the comment), `quotation.unlocked`, `quotation.revised`.
- **Tests (6 new, 2 changed):**
    - The approver list excludes yourself, inactive users, colleagues without the permission and other departments, and remembers the last approver.
    - Message length.
    - No self-approval or self-return.
    - Return with comment: salesman forbidden, blank comment refused, banner data, resubmit clears it, then approve.
    - Department Admin review: list, read-only actions, pictures only of that quotation, PDF, other department 404, salesman 403, and closed when the permission is removed.
    - Unlock from Approved, and the revision chain R1 and R2 with the open revision reused.
    - The Dashboard approval table is empty for a plain salesman.
    - The changed tests: the form's submit now stays Draft and redirects with `?submit=1`; the workflow test passes an approver.
- **`phpunit.xml`:** tests now run with `memory_limit` 512M. The letterhead test draws full A4 pages with GD, and the whole file passed 128 MB once more tests ran before it.
- **Full suite:** 328 tests, 326 passed, 2 skipped. PHPStan, Pint, the TypeScript check, lint and the build all pass.
- **Browser check** on a copy of the database, as the salesman (le1) and the Department Admin (rahul):
    1. Show page with `?submit=1` opened the dialog with Rahul preselected and the message filled in, and sent it ("Submitted to Rahul by …", locked banner).
    2. Rahul's Quotations page listed it first with "Sent to you".
    3. Review showed only View PDF, Download PDF, Approve and Return with comment.
    4. Return with comment moved it to Draft; the salesman's Edit page showed "Returned by Rahul …: "Please add the chiller…"".
    5. After resubmitting, Approve asked "Approve QTN-… for Apex Precision Works Pvt Ltd, total $6,711.50?" and showed "Approved by Rahul.".
    6. Marked sent; **Edit (new revision)** opened `QTN-…-R1 · Rev 1`, with the versions "Original · Sent to Customer / Rev 1 · Draft".
    7. No browser errors.
- **Not in this step:** emails (next step); approval history on the page (Phase 5).

### Step 10: Email (D-M, D5). **Done 2026-12-10.**

- **Database** (backup: `storage/backups/database.before-phase4-step10.sqlite`): new `quotation_emails` table: department, quotation, kind, recipient, subject, message, attachment (none, pdf or link), the link used, status (queued, sent or failed), a short error, sender, sent time.
- **New feature `QUOTATION_EMAIL`** ("Quotation Email"). It is off by default like the other keys; the Super Admin turns it on per department, and an employee override can take it away. It is listed in the Super Admin feature pages; the two feature-count tests now expect 8.
- **How sending works:**
    - `QuotationMailer` writes the row first, then queues `SendQuotationEmail` after the database commit.
    - The job's payload is **encrypted** on the queue (`ShouldBeEncrypted`), because it can carry a customer link.
    - The job sends a `QuotationMail` and marks the row Sent. On a real queue it retries up to 3 times; then, or at once on the sync queue, it marks the row Failed with only the error class (details go to the log).
    - A mail failure never breaks the page that queued it.
    - `.env` still has `MAIL_MAILER=log` and `QUEUE_CONNECTION=database`, so a queue worker must run (`composer dev` runs one). Emails go to the log until SMTP is set.
- **The emails:**
    - **Approval request** to the chosen approver. A Department Admin gets the review page link; a Sales Executive approver gets the quotation page link. It has the salesman's message, and the PDF if **Attach the quotation PDF** is ticked (the default).
    - **Approved** and **Returned** notices to the submitter (or creator), never to the approver. The returned notice has the comment.
    - **Send to customer** (new `POST quotations/{id}/email`, `feature_enabled:QUOTATION_EMAIL`, 10 a minute):
        - To (pre-filled from the customer snapshot, `email:rfc`) and the message (pre-filled "Dear {contact}, Please find our quotation {number} for your review. It is valid until {date}. Regards, {salesman}", up to 2,000 characters).
        - **Quotation PDF** or **Secure link (valid 15 days)**. The link is offered only with the secure-link feature and permission; it creates a new hashed link.
        - Approved becomes Sent; Sent and Accepted can be **emailed again** without changing status. Drafts are refused.
        - Reply-To is the salesman.
        - **Mark as sent (sent another way)** stays for quotations sent outside the app.
- **Security:**
    - People's text is printed escaped (`e()` with line breaks) in the HTML email and is never Markdown.
    - Header values (subject, names) have control characters removed.
    - Recipient addresses are validated: a CR/LF injection attempt is refused.
    - Everything is scoped to the department, and each customer email is audited (`quotation.emailed` with recipient and attachment; `quotation.sent` when it moved the status).
- **Page:** an **Email history** card on the quotation page (type, recipient, PDF or link, status Queued / Sent / Failed, who, when). Approvers see it too.
- **New files:** `app/Mail/QuotationMail.php`, `app/Jobs/SendQuotationEmail.php`, `app/Actions/SalesExecutive/QuotationMailer.php`, `app/Models/QuotationEmail.php`, `resources/views/mail/quotation.blade.php` and `quotation-text.blade.php`. These are the first Blade views besides `app.blade.php` and the PDF.
- **Tests (3 new):**
    - Workflow emails: the approval request with the PDF, the review link and Reply-To; the message escaped in the HTML; the returned notice with the comment; no PDF when unticked; the approved notice; history on the page.
    - Send to customer: feature off is 403; a bad address, CR/LF injection, an unknown attachment and an empty message are refused; a link without the link feature is 403; the PDF email moves Approved to Sent with audits; email again with a link keeps Sent and the emailed token matches the stored hash; drafts refused; other department 404; employee override 403.
    - A failed send is marked Failed with only the error class, and the job is encrypted.
- **Full suite:** 332 tests, 330 passed, 2 skipped. PHPStan, Pint, the TypeScript check, lint and the build all pass.
- **Browser check** on a copy of the database (feature turned on for department 3, sync queue, log mailer):
    - **Email again** on a sent quotation showed the customer's address and the message prefilled; **Secure link** chosen; "Emailed to procurement@apex-precision.test."
    - Email history showed "To the customer · Sent · Secure link".
    - The logged email had "Reply-To: LayerEmpoyee", the subject "Quotation QTN-… from SLTL Quoation" and a `/q/…` link that opened (200; a changed token gave 404).
    - No browser errors.

### Step 11: History on the quotation page (Phase 5, P3.15). **Done 2026-12-10.**

- **History card** on the quotation page, also shown to approvers: the last 12 events from the audit log for that quotation and department, newest first, with who and when.
- **Events shown:** draft created (or created as a copy, or by auto-save), changes saved, submitted for approval to {approver}, returned with the comment, approved, rejected, withdrawn from approval or approval cleared, sent, emailed to {address} with the PDF or a secure link, accepted, reopened, revision {n} created, secure link generated or revoked, follow-ups.
- **Left out:** PDF views and downloads, plain draft saves, and back-to-back saves by the same person (they count once).
- No new table: the audit log was already written for every move. Text from people (the return comment) is shortened to 160 characters and shown as text, never HTML.
- **Approver list** was step 9 (Department Admin → Quotations). **Archive** is not built: the prototype has no archive for quotations, only for items and layouts (layouts have it).
- **Tests (1 new):** history order, names and the comment; PDF views and another quotation's events are left out.
- **Full suite:** 333 tests, 331 passed, 2 skipped. PHPStan, Pint, the TypeScript check, lint and the build all pass.
- **Browser check:** quotation 22 on the copy listed, newest first: emailed with a secure link, link generated, sent, approved by Rahul, submitted to Rahul, returned with "Please add the chiller…", submitted, draft created. No browser errors.

### Step 12a: Items library (P7, add item.md phases 1–3, library side). **Done 2026-12-10.**

- **Database** (backup: `storage/backups/database.before-phase4-step12.sqlite`): `items` (soft deletes, archive, version, family for variants), `item_spec_rows`, `item_sub_products`, `spec_templates` + `spec_template_rows`, `spec_fields` + `spec_field_values`. All carry or join through `department_id`.
- **Server** (`ItemLibrary`, `ItemController`, `ItemSettingsController`): every save is checked on the server.
    - Name and model unique among active items; price and GST are numbers.
    - Only an approver can fix a price (max discount 0–25%).
    - Photo and datasheet pages must be the department's own uploads.
    - Spec rows: a blank section continues the one above; a value needs a parameter; no repeated parameter in a section; at most 4 key specs and 150 rows.
    - Sub-products: department items or catalog products only, never itself or a loop; included rows always have price 0; at most 50.
    - The version goes up only when something real changed.
    - Every write is audited (`item.*`, `spec_template.*`, `spec_field.*`).
    - Reading needs `PRODUCTS_VIEW`; writing sits in the `MANUAL_QUOTATION_CREATION` route group and checks the manage ability in the controller.
- **Pages** (Manage Quotations → **Items** tab, with sub-tabs Items / Spec templates / Fields and values):
    - **Items list:**
        - Search by words or spec ("power >= 2 kw", "10 mm"), with chips for the spec filters; filters for category, type, "incomplete only" and archived.
        - Per row: photo, Variant / Fixed price / Incomplete chips, key specs, specs filled x/y, "n included · m optional", price or "On quotation".
        - Row actions: Edit, Duplicate as variant, Archive/Restore, Delete. **Delete all / Delete n shown** confirms first and warns when an item is another item's sub-product; Undo comes straight after.
    - **Item editor:**
        - A new item starts from a kind (general, bottle, laptop, service) or the department's templates, or blank.
        - Tabs: Basic details, Technical specs, Sub-products, Photo and datasheet.
        - Spec grid: Enter moves to the next row; parameter and value suggestions come from Fields and values. Tools: Load template (typed values kept), Paste a table (tabs or "Parameter: value"), Copy from another item, Save rows as a template.
        - Sub-products: Included and Optional lists, filled from items or catalog products, or typed.
        - Photo: shrunk in the browser. Datasheet: up to 4 pages from a PDF or pictures (pdfjs).
        - A sticky footer shows completeness and unsaved changes, with Save and add another.
    - **Spec templates:** a list, a dialog editor and **Add starter templates**.
    - **Fields and values:** fields with their values and how many items use each; archive and restore.
- **Not here yet** (item 7): Excel import of items. That button is not shown until it works. (The **Use** button, items on quotations, specs, the comparison table and datasheets came in 12b and 12c.)
- **Tests (4):** save rules; fixed price only by an approver; archive, delete with undo, variants (editor prefilled, another department 404), sub-product use count and find by spec; templates and fields scoped to the department and gated by the feature.
- **Full suite:** 337 tests, 335 passed, 2 skipped, 3510 assertions. PHPStan, Pint, the TypeScript check, lint and the build all pass.
- **Browser check** on a copy of the database as `le1@sltl.com`:
    - Added the 3 starter templates.
    - Created "Fiber laser 3015 UI" from the laser template (12 rows) and pasted 2 more rows; saved as version 1.
    - Created "Exhaust blower UI" and added it to the laser as an optional extra from the picker; the laser went to version 2.
    - The list showed "0 included · 1 optional". "power >= 2 kw" found 1 of 2 items.
    - Deleting the blower warned that it is a sub-product; Undo brought it back.
    - The variant opened prefilled as "… (variant)" and saved.
    - A field "Laser power" with the value 3 was added.
    - No browser errors.
- **Fixed during the check:**
    - Key specs come from the server as one string.
    - The price used the browser's number format and broke hydration; it now uses en-US like `formatMoney`.
    - The item picker did not load its first results when opened from a button.
    - Pasted rows went to the top of the grid; they now go to the bottom.

### Step 12b: Items on quotations (add item.md section 7, A3–A6, A8, A10, A11). **Done 2026-12-10.**

- **Database** (backup: `storage/backups/database.before-phase4-step12b.sqlite`): `quotation_items` gains:
    - `item_id`, `item_version`
    - `line_role` (main, included or optional), `parent_id`, `is_chosen`, `follows_main`, `per_main`, `sub_label`, `note`, `fixed_price`
    - `spec_rows`, `spec_standard`, `spec_changes`
- **Server money rules** (`QuotationCalculator`, new line type `item`):
    - An item line is priced like a typed line (A8). A **fixed-price** item takes the item's price and GST, and the discount is capped at the item's own maximum (at most 25%).
    - **Included** sub-lines are never priced or counted. Their quantity follows the main quantity, or is fixed.
    - **Optional extras** count only when ticked. A fixed-price child item keeps its own price.
    - Another department's item or product is refused. A deleted item unlinks the line, which keeps its copy.
    - Spec rows are cleaned (at most 150 rows and 4 key specs).
    - The **standard** each line is compared with comes from the server, never the form. A version already on the draft keeps its standard; "Update this line" moves to the item's current version. `spec_changes` counts changed, added and removed rows.
- **Saving:** the form sends one entry per item; the server writes the main row, then its sub-rows with `parent_id` in the same group. Copy and revise keep the sub-rows under their own main line.
- **Create and Edit:**
    - **Add item** opens the item search. It searches by spec ("power >= 3 kw") and shows the photo, key specs, "n included · m optional" and fixed price.
    - The item card shows key specs, the fixed-price cap, the Included chips (removable for this quotation) and Optional extras with tick boxes and prices.
    - **Specs (n)** opens the line's own spec table: changed values get an amber dot and "Standard: …", with **Reset to standard**.
    - An item changed later shows "This item was updated (version n)" with **Update this line**, which lists the changes first, or **Keep as is**.
    - The live total and preview include the ticked extras.
- **Printing in all three designs** (React document for preview, print and public link; Blade PDF), following the layout options:
    - Key specs on the item row.
    - "Included: Water chiller (2), …" under the item.
    - Ticked extras as numbered rows 1.1, 1.2.
    - Specs in a **Technical specifications** section after the totals, **under each item**, or not at all.
    - Unticked extras in "Optional extras (not included in the total)" when the layout asks for it.
    - Rows with Print off never print. The public link does not even receive them, and gets line positions instead of database ids and no standard.
- **Quotation page:** "Included · not priced" and "Optional extra · added / not added" labels, "n spec values changed", and an amber banner for the approver (A11).
- **Items list:** **Use** starts a new quotation with the item (only an active item of the department). The editor shows "Used on n quotations".
- **Tests (4 new):** pricing, sub-lines and totals, the standard kept until Update, copy, foreign and deleted items; fixed price and cap; the PDF in both spec placements and the public link without hidden rows; Use and the used-on count.
- **Full suite:** 341 tests, 339 passed, 2 skipped, 3646 assertions. PHPStan, Pint, the TypeScript check, lint and the build all pass.
- **Browser check** on the copy:
    - **Use** on "Fiber laser 3015 UI" opened Create with the item; ticking the blower made the line total $2,236,100.00 "(with extras)".
    - Changing a spec showed "Standard: S&A CWFL" and "1 changed from standard". Saved as quotation 25.
    - The quotation page showed the banner and "Optional extra · added".
    - The print (own-format PDF) showed "1.1 Exhaust blower UI", "3 kW · 3000 x 1500" and the specs on page 2. The React preview had TECHNICAL SPECIFICATIONS and "Item 1 – Fiber laser 3015 UI". The PDF answered 200.
    - Editing the item to version 3 showed the update banner on the draft; **Update this line** listed "1 spec row changed…", applied 4 kW and kept the line's own change.
    - No browser errors.

### Step 12c: Comparison table and datasheet pages (A12, A14). **Done 2026-12-10.**

- **Migration** `2026_12_10_000010_add_comparison_and_datasheets_to_quotations` (backup `storage/backups/database.before-phase4-step12c.sqlite`):
    - `quotations.show_comparison` (default off).
    - `quotation_items.item_category`, `attach_datasheet` (default off) and `datasheet` (picture ids).
- **Comparison table (A12):**
    - The form shows **Add comparison table** once two item lines share a category.
    - It prints after the technical specifications in all three designs (React document, Blade PDF, public link). Parameters run down and items across; rows whose values differ are marked amber; a unit with no value prints "—".
    - Built by `Quotation::comparisons()` (PHP) and `comparisonTables()` in `resources/js/lib/quotation-item-lines.ts`, which follow the same rules.
- **Datasheet pages (A14):**
    - An item with a datasheet shows **Add datasheet after the quotation (n pages)** on its line.
    - The pages always come from the department's own item at save time, never from the form. A line whose item has no datasheet cannot be ticked.
    - The pages print after the quotation, after the layout's own added pages (as the prototype spec says). In the PDF each page is sized in mm to fit the printable area; without that, dompdf left a blank page with own-format letterheads.
    - Security: `Quotation::usesImage()` allows a datasheet picture only while its line is ticked. Then the customer's link can load it even with **Hide all pictures** on. Unticked or foreign pictures return 404.
    - The detail page shows a **Datasheet attached · n pages** badge.
- **Copy** keeps both settings.
- **Tests:** one new feature test covering pricing-neutral flags, the server-owned datasheet, the comparison rows and differences, the PDF output, the public link URLs, image access while ticked and after unticking, and switching off.
- **Browser check** on a copy of the database: datasheet tick, comparison offered after adding a second item of the category, preview, save, detail badge, edit keeps both ticks, PDF in both the own-format and Standard layouts, and the React print page. No JS errors.

### Step 8a (build order item 8): Quotation profile and terms time-savers (P5, P3.4, P3.11). **Done 2026-12-10.**

- **Why P5 is here:** "Save as my default" needs somewhere to keep the default terms, and the prototype keeps them in the salesman's quotation profile (P5), which did not exist.
- **Migration** `2026_12_10_000011_create_sales_profiles_table` (backup `storage/backups/database.before-step8a.sqlite`): one row per salesman per department (unique). It holds:
    - name on quotations, designation, contact email, phone
    - company name, address, GST number, industry
    - signature image id (column only; upload and printing come in 8a2)
    - default payment, delivery and warranty terms, and default validity in days
- **Server:** `SalesProfile` model and `SalesProfileController`.
    - `GET /sales-executive/quotation-profile` (quotations-create permission).
    - `PUT …/quotation-profile` and `PUT …/quotation-profile/terms` (JSON, throttled) also need `MANUAL_QUOTATION_CREATION`, on the route and in the controller.
    - Always the signed-in salesman's own profile in their own department. A `user_id` or `department_id` sent by the client is ignored. The login account is never changed. Both writes are audited.
    - A new profile is filled from the login (name, email) and the platform company settings (name, address) until it is saved.
    - Validation: valid email; phone of digits, spaces, `+ - ( ) .` only; validity 1–365; text limits.
- **Manage Quotations → Quotation profile** tab:
    - Summary card "n of 9 filled", with an amber chip per empty item and a warning when the company name, your name or the email is missing.
    - **Edit**, then **Cancel** and **Save changes**, with the confirm "New quotations will use these details. Quotations you already made keep their own copy."
    - Salesman, Company and Default terms cards; term presets are clickable while editing.
- **Create page:**
    - New quotations start with the profile's payment, delivery and warranty terms, and its validity (14 days when none is set).
    - Payment, Delivery and Warranty each have one-click presets (P3.11).
    - **Save as my default** asks first, then saves the three terms and the current validity in days to the profile. It is on Create and Edit when allowed.
    - **Use "Quotation for {first line} and n more items"** fills the title (at most 120 characters) once a line has a name.
- **Tests:** one new feature test covering:
    - the unsaved profile filled from the login
    - validation, and the ignored `user_id` and `department_id`
    - the audit
    - Save as my default writing only the terms
    - Create's defaults for this salesman and another one
    - 403 on both writes with manual creation off (reading still works), and 401 for a guest
- **Browser check** on a copy of the database:
    - The profile page and tab, and the summary going from 3 to 6 of 9 after saving.
    - The confirm dialog.
    - Create started with "30 days credit" and valid until 2027-01-09 (30 days).
    - A delivery preset, the title suggestion, and Save as my default, which showed on the profile.
    - No JS errors.
- **Found and fixed:** in a browser set to dark mode the new page's labels, inputs and outline buttons were faint (the shared colour tokens). The page now sets its colours explicitly, and the breadcrumb reads Manage Quotations › Quotation profile.

### Step 8a2: The "From" part and signature on quotations (P5, P3.11). **Done 2026-12-10.**

- **Migration** `2026_12_10_000012_add_profile_snapshot_to_quotations` (backup `storage/backups/database.before-step8a2.sqlite`): `quotations.profile_snapshot` (JSON) and `signature_on` (default on).
- **Copy, not a join:**
    - A new quotation (Save, auto-save, Duplicate) copies the creator's saved quotation profile.
    - A revision keeps its source's copy.
    - Editing the profile later never changes a quotation already made.
    - Until a profile is saved, nothing is copied and the company settings print as before.
- **Printing** (React document for preview, print and link; Blade PDF), through `Quotation::fromDetails()`:
    - Header: the profile's company name and address (falling back to company settings) and "GSTIN: …".
    - Details: "Sales executive: {name}, {designation}" and a "Contact" row with phone and email.
    - Signature block: the signature picture above "For {company}, authorised signatory" and the name.
- **Signature:**
    - Uploaded on the Quotation profile page: PNG, JPG or WebP, up to 1 MB, through the existing picture pipeline (shrunk in the browser, re-saved by GD).
    - The server accepts only a picture **this salesman uploaded in this department**.
    - The customer's link can load it only while the quotation's **Print signature** is on.
- **Form:** a From line (name, designation, company, contact, link to the profile).
    - **Print signature** shows when the layout has a Signature section and the copy has a signature; otherwise the chip "No signature image: name prints instead" shows.
    - The live preview follows the switch.
- **Tests:** one new feature test covering:
    - someone else's picture refused as a signature
    - Create's `from` prop
    - the copy on save, unchanged after a later profile edit
    - the PDF header, contact and signature
    - the link's `from` and the signature picture allowed only while on, with no raw snapshot in the link
    - the PDF without the signature when off
    - Duplicate taking the current profile
- **Browser check** on a copy of the database:
    - Signature upload and save.
    - The From line on Create.
    - With the department's own-format layout (Signature section off) the switch is rightly hidden.
    - With Standard: switch shown, GSTIN, Contact row, signature in the preview, removed when switched off.
    - Saved draft, print with the signature loaded, PDF 200. No JS errors.
- **Not built:** the prototype's **Edit for this quotation** (changing the From details for one quotation only). The copy is the profile as it was when the quotation was made.

### Step 8b: Line tools and All lines (P3.6, P3.7). **Done 2026-12-10.**

- **Database:** no change.
- **Line tools** (a "Line tools" menu on every catalog, typed and Items line): **Move up**, **Move down**, **Duplicate** (respects the 50-line limit), and either:
    - **Open in Items** (Items line), opening the item's editor in a new tab, or
    - **Save to Items for reuse** (typed line).
- **Save to Items:**
    - New `POST /sales-executive/items/from-line` (JSON, throttled; quotations-create permission and `MANUAL_QUOTATION_CREATION` on the route and in the controller).
    - Only name, unit, price, GST, description and code are taken. Fixed price, discount caps or a department id sent by the client are ignored. The usual item save rules apply, including the per-department limit and unique names.
    - It is audited as `item.created` with `from_quotation_line`.
    - On success the line becomes an Items line, keeping its quantity, discount, group and picture. A refusal (for example "Another item already has this name.") is shown as a message.
- **All lines** dialog: one Discount % and/or GST % (0–100) for every filled line.
    - Each line is capped at its own discount limit: catalog min(product max, 25), fixed-price item its max, otherwise 100.
    - Catalog and fixed-price lines keep their own GST.
    - The message says how many lines were capped and how many kept their GST. The server still re-checks everything on save.
- **Tests:** one new feature test for Save to Items: validation, only basic fields taken, department, audit, the `saveToItems` ability, 403 with manual creation off.
- **Browser check** on a copy of the database:
    - Move up and Duplicate gave the expected order.
    - All lines at 30 % and 12 % GST: "1 line was capped at its discount limit. 1 catalog or fixed-price line kept its own GST."
    - Save to Items refused a duplicate name with the server's message, then saved a new name and turned the line into an Items line (its menu then offered Open in Items).
    - No JS errors.

### Step 8c: Price memory and Repeat past items (P3.6, P3.7). **Done 2026-12-10.**

- **Database:** no change.
- **Server:** three read-only JSON routes. Each is throttled and needs the quotations-create permission and `MANUAL_QUOTATION_CREATION` (route and controller), and each reads only the user's own department.
    - `GET quotations/price-memory?name=&customer_id=&except=`: the last price of a typed or Items main line with that name (case ignored), this customer's quotations first, then any. It returns the price, currency, quotation number, date and whether it was this customer.
    - `GET quotations/repeat-sources?search=&customer_id=&except=`: up to 20 quotations that have lines, this customer's first. Search covers number, title and customer.
    - `GET quotations/{quotation}/repeat-lines`: the lines in the Edit page's shape (`quotationPayload`). Catalog lines whose product is no longer active are left out and counted. Another department's quotation gives 404.
- **Form:**
    - **Price hint** on a typed line: "Last quoted $200.00 to this customer on QTN-…" with **Use this price**. It is looked up once per name, 0.7 s after typing stops, and hidden when the price already matches.
    - **Repeat past items** opens a searchable list (number, "This customer" chip, title, customer, date, status, line count, total). Picking one adds its lines at the prices quoted then (catalog lines take today's catalog price on save) and replaces an empty starting line. It respects the 50-line limit and fills the customer when none is chosen yet. The message says "Check the prices are still right." and how many lines did not fit or were left out.
    - The Edit page and Repeat now share `formLinesFromSaved()` (moved out of `quotations/edit.tsx`).
- **Tests:** one new feature test covering the price memory (this customer first, then any, none), a foreign department never read, repeat sources (order, line count), repeat lines (shape, inactive product dropped, nothing saved), the foreign 404, and 403 with manual creation off.
- **Browser check** on a copy of the database: the hint on "mi phone" and Use this price set 200; Repeat listed 20 quotations and added 2 lines with the message. No JS errors.

### Step 8d: Customer matched by phone, Continue draft, one currency (D11, P2, CLAUDE.md trap). **Done 2026-12-10.**

- **Database:** no change.
- **Customer matched by phone (D11):**
    - Adding a customer (the Create page's New customer dialog, the Customers page, and the JSON endpoint) first looks for a customer **in the same department** whose phone has the same digits (7 or more; spaces, dashes, brackets and + ignored).
    - If one exists, it is used instead of creating a duplicate: "{name} already has this phone, so the saved customer is used." The JSON answer says `matched: true`.
    - Otherwise the message is now "{name} was added to Customers."
- **Continue draft (P2):** the dashboard shows "Continue your draft {number}", with title, customer, total and when it changed, for the salesman's most recently changed **own** draft, with a **Continue draft** button to its edit page. Shown only when the user may create quotations.
- **One currency per quotation:**
    - `QuotationCalculator` refuses a catalog line whose product is priced in another currency than the quotation: "{product} is priced in EUR, but this quotation is in USD. Use one currency per quotation." Before, the numbers were summed as if they were the same money.
    - Typed and Items lines are priced in the quotation's own currency, so they are unaffected.
    - A new quotation starts in the catalog's currency when every active product of the department shares one currency; otherwise the platform setting.
    - The form shows the product's own currency in the picker and on the line, with a red note when it differs from the quotation's.
- **Tests:** two new feature tests. One covers the phone match (store and JSON, formatting ignored, another department not matched, short numbers never matched) and Continue draft (none, own latest, not someone else's). The other covers the currency refusal and success, and the starting currency.
- **Browser check** on a copy of the database: Continue draft linked to the latest own draft; New customer with "+49 (30) 555-0119" reused "Northline Fabrication" with the message. No JS errors.
- **Item 8 is complete** except "customer from the import file", which waits for item 7 (Excel import).

### Step 9: Customer requirement, Paste customer message, Checks (P3.12, P3.16, P3.11). **Done 2026-12-10.**

- **Database** (backup `storage/backups/database.before-step9.sqlite`): `quotations.requirement_text` (text, at most 4,000 characters) and `requirement_source` (`typed`, `pasted`, `file`, `lead`). Copied by Duplicate and revisions. **Never printed**: not in the PDF, the print page or the public link.
- **Reading a message on the server** (`App\Actions\SalesExecutive\RequirementReader`, route `quotations/read-message`, JSON, saves nothing):
    - Needs `QUOTATIONS_CREATE` and `MANUAL_QUOTATION_CREATION` in the controller and on the route; throttled 30 a minute; text at most 4,000 characters.
    - Reads only the user's own department: its customers, active items with their spec rows, active catalog products and spec field values.
    - Finds the phone (10–13 digits), the email, and a saved customer by phone, then email, then company or name written in the text.
    - One point per line, bullet, `;`, "and also", "also need" or "plus". Each point has its quantity ("2 nos", "qty 3", "3 x", "need 2", "two") and the specs asked: numbers with a unit ("6 kW", "up to 10 mm", "max 3 kW") and the department's text spec values and keywords ("ms" is Mild steel).
    - A point names an item (by code, or a distinctive name word; several hits are settled by the specs asked), an item category, or a catalog product (by SKU or a distinctive name word). Generic words such as laser, machine, system or cutting never name anything alone.
    - A point with only specs ("3 kW, 10 mm MS") suggests the item whose spec rows meet them.
    - **Adapted to this app:** the prototype matched against its own spec value lists. Here, items keep free-text spec rows, so numbers and units are compared with the rows directly, and spec field values are used when the department has them.
- **Paste customer message dialog:** from the requirement panel, and from **Paste customer message** on the dashboard (`/sales-executive/quotations/create?paste=1`, shown when the user may make manual quotations). **Read message** shows the customer found and each point with a tick box, what it becomes (Item, Catalog or Typed line) and an editable quantity. **Fill quotation** then:
    - adds the ticked lines: the item with its specs and sub-products, the catalog product, or a typed line priced from price memory when the name was quoted before
    - replaces the untouched starting line of a new quotation
    - respects the 50-line limit
    - sets the customer only when the salesman has not chosen one (the Create page's first-customer preselection does not count)
    - keeps the message as the customer requirement.
- **Customer requirement panel** (right column, under Summary):
    - **Empty state:** **Paste customer message** and **Type it instead**.
    - **When filled:** the text, its source chip, and "{done} of {total} on the quotation" with a bar and **All covered**.
    - **Each point:** ✓ green with its line and quantity; ⚠ amber with the differences ("Qty: asked 2, quoted 1", "Laser power: asked 6 kW, quoted 3 kW", "Material: asked Mild steel, not on the line"); or ✗ red with **Add it**.
    - **Spec matching:** power is exact; "max", thickness, capacity and "up to" mean at least, with "20 mm covers the 10 mm asked".
    - **Lines nobody asked for:** "Not asked for: Line 3 (…). Fine if you are suggesting it."
    - **Changing the text:** **Paste another message**, and **Edit text**, which reads the text again on save.
    - **Where it shows:** the checklist runs in the browser over the live lines (`lib/quotation-requirement.ts`). The quotation page and the approver's page show the same panel read-only.
- **Checks card** (end of the form). Each check scrolls to and focuses its field or line.
    - _Must fix before saving:_ no customer, no line, a line without a name, product or whole quantity, a discount above its limit, a catalog line in another currency.
    - _Needed to send:_ the customer's email missing or not valid.
    - _Heads-up:_ a 100% discount, no price yet, empty printed spec values, identical lines, a customer phone not 7–15 digits, the quotation profile missing company name, your name or email, and requirement points missing or different.
    - The server still checks everything on save.
- **Not built yet:** "Also save it as a lead" and the lead chip wait for item 10 (Leads). "Keep the file as the customer requirement" waits for item 7 (Excel import).
- **Tests:** two new feature tests.
    - **Reading:** phone, email, customer by phone and by company, quantities, specs with "up to", the spec-value keyword, item chosen by the specs asked, SKU, and generic SKU words ignored. Also covers department isolation, the 4,000-character limit, nothing saved, and the feature switch.
    - **Storing:** trimmed text and source, points on Edit, the quotation page and the approver's page, never in the PDF or print page, an unknown source refused, kept by Duplicate, and cleared when emptied.
- **Browser check** on a copy of the database:
    - Dashboard → dialog open → message read with Apex Precision Works found by phone → 2 of 3 points filled, customer set.
    - The unticked point showed red; **Add it** reached "All covered". Changing a quantity showed "Qty: asked 2, quoted 1".
    - Saved; the Edit and quotation pages show the same checklist. No JS errors.
    - Fixed during the check: a catalog SKU's generic part ("DEMO-**LASER**-100") had matched machine messages.

### Step 10: Leads and Lead Management (P9, Phase 6). **Done 2026-12-10.**

- **Database** (backup `storage/backups/database.before-step10.sqlite`):
    - **`leads`:** department, customer, created by, assigned to, requirement (at most 4,000 characters), source, status, priority, lost reason, next follow-up date and note, closed at, archived at.
    - **`lead_activities`:** type, body, by, at.
    - **`quotations`:** new `lead_id` (null on delete) and `sent_at` (set the first time a quotation becomes Sent, whatever path sent it).
    - **Permissions:** `sales_executive.leads.view` and `sales_executive.leads.manage`, granted to the Sales Executive role by the same additive pattern as the existing permissions migration.
- **Who may do what:**
    - Leads are visible to the whole department. Reading needs `leads.view`; every change needs `leads.manage`. The department always comes from the user's membership.
    - A lead of another department is a 404. A customer of another department is refused, and so is an owner who is not an active member of the department.
    - Changes are throttled (60 a minute) and audited as `lead.created`, `lead.updated`, `lead.status`, `lead.follow_up` and `lead.follow_up_done`.
- **Leads page** (`/sales-executive/leads`, menu item **Lead Management** after Manage Quotations):
    - **Heading** with **New lead**.
    - **Four cards:** New leads, Drafts waiting to be sent, Sent this month (from `sent_at`), and Won this month with "{n} won in total".
    - **Filters:** search customer or requirement, status, source, salesman (starts on **Mine**), and from and to dates. The hint says leads are visible to the whole department.
    - **Table:** customer with the salesman and a High chip, the one-line requirement with the searched words highlighted, source, date, status, next follow-up ("Overdue · {date}" in amber), and an action.
    - **Actions by status:** Create quotation (New), Open draft (Draft), View and Revise (Complete or Follow-up, Revise only on a Sent quotation), View (Won). Clicking a row opens the lead, and `?open={id}` opens it directly.
- **New lead dialog:**
    - Name\*, Phone\*, Company and Email. Typing shows matching saved customers; picking one shows its card with **Change**. A typed phone that belongs to a saved customer offers **Use {name}**.
    - **Server rules:** a saved customer with the same phone is used. Otherwise a new customer is added, only when the user may add customers.
    - Requirement\* with **Find fields in the text** (chips from the server's message reader), plus source, priority, salesman and next follow-up (not in the past).
- **Lead drawer:**
    - Status, source and priority chips; "Saved {date} by {user} · salesman {name}"; the lost reason; the customer card; and the requirement with its chips.
    - **Buttons:** Create quotation (New), Open latest quotation, Follow-up, Won, Lost ("Why was this lead lost?", a reason is required), and **Reopen** for Won or Lost.
    - **Follow-up:** date and note, with **Save follow-up** and **Mark done**. Mark done adds "Follow-up done: {note}" and clears both.
    - **Quotations:** chips "{number} · {status}".
    - **Activity:** add a Call, Email or Note ("What happened?"), and a timeline of every call, email, note, quotation and status change.
- **Status follows the quotations** (`App\Actions\SalesExecutive\LeadStatus`, called from Quotation model events, so every path is covered: save, autosave, workflow, revise, duplicate, delete):
    - **Rules:** no quotation → New; draft, pending, approved or rejected → Draft; sent → Complete (a hand-set Follow-up, Won or Lost is kept); accepted → Won.
    - **Set by hand:** Won and Lost stay until **Reopen**, which lets the quotations decide again. An accepted quotation still makes the lead Won.
    - Every change is written to the activity; hand changes are also audited.
- **From a lead to a quotation:**
    - **Create quotation** opens `quotations/create?lead={id}`. The server checks the lead belongs to the department and is not archived. The form fills itself once: the lead's customer, the requirement (source `lead`), and one line per point (item, catalog product, or a typed line priced from memory). The toast says "Added n lines from the lead."
    - The quotation keeps `lead_id`; a foreign lead id is refused. Revisions and Duplicate stay with the lead.
    - The requirement panel shows the chip **Lead · {source} · {date}**, which opens the lead, on Create, Edit and the quotation page.
- **Also save it as a lead** in Paste customer message:
    - Shown to users with `leads.manage` while the quotation has no lead, with the source (WhatsApp, Email, Phone, Walk-in, Website).
    - The server makes the lead when the quotation is first saved, because only then is the customer certain. It uses the quotation's customer and the message, and links it. Later saves never make a second lead.
- **Also:** the phone match (D11) moved to `Customer::withSamePhone()` and `Customer::phoneDigits()`, shared by Customers and Leads.
- **Tests:** three new feature tests.
    - **Leads:** saving with a matched or new customer, owner and priority, validation, "Mine" and "All", search, the drawer JSON, department isolation, and both permissions.
    - **Status and timeline:** Create from a lead, a foreign lead refused, the lead chip, Draft → Complete → a kept Follow-up → Won with `sent_at` and `closed_at`, the month counts, Lost needing a reason, Lost kept after the quotation is deleted, Reopen, follow-up set and done, typed activity, a forged activity type refused, and the audit count.
    - **Save as a lead:** made once over autosave create and update, and refused without `leads.manage`.
- **Browser check** on a copy of the database (no JS errors):
    - **New lead and drawer:** a new customer is added, the chips are found, the drawer opens; a call and a follow-up are added.
    - **Create from the lead:** 2 of 2 lines and the customer are filled, with the lead chip. After saving, the list shows Draft with **Open draft**.
    - **Paste with Also save it as a lead (Email):** the lead was made with Meridian, found by phone, and linked.
    - **Lost:** refused without a reason, then saved with one.
    - **Fixed during the check:** outline buttons in the new components rendered black under the dark-mode colour tokens; they now set a white background.
- **Left for item 11:** the Follow-ups page still lists quotation follow-ups only. Lead follow-ups (overdue, today, upcoming) join it in step 11.

### Step 11: Follow-ups Management (P10, Phase 7). **Done 2026-12-10.**

- **Database** (backup `storage/backups/database.before-step11.sqlite`): `quotation_follow_ups` gains `type` (call, email, meeting or visit; default call) and `completed_at`. Decision D-E holds: quotation follow-ups stay in that table, and lead follow-ups stay on the lead (`next_follow_up_at`, `follow_up_note`).
- **Due follow-ups** (`App\Actions\SalesExecutive\FollowUpDueList`), at the top of `/sales-executive/follow-ups`:
    - **What is listed:** leads with a follow-up date, and pending quotation follow-ups, in date and time order (at most 200).
    - **Left out:** Won, Lost and archived leads; quotations already accepted or rejected; other departments.
    - Lead rows appear only for users with `leads.view`.
    - **Three cards:** Overdue, Today and Upcoming, with counts. Clicking a card shows only that group; clicking it again shows all.
    - **Table:** customer with phone; a Lead or "Quotation · {type}" tag, the requirement or quotation number, and the note; status; date and time (red with "Overdue", or "Today"); salesman.
    - **Row actions:**
        - **Open lead** opens the drawer through `?open={id}`; **Open quotation** opens the quotation page.
        - **Reschedule:** a date not in the past; a time too for quotation follow-ups.
        - **Done:** on a lead, adds "Follow-up done: {note}" and clears the date; on a quotation follow-up, marks it completed with `completed_at`.
        - Actions show only with `leads.manage` (lead rows) or `follow_ups.update` (quotation rows).
- **Record follow-up** (the existing queue below) now takes a **type** and an optional **time** as well as the date.
- **Server rules:**
    - **New route:** `POST follow-ups/{followUp}/reschedule`, throttled to 60 a minute and audited as `quotation.follow_up_rescheduled` with the old and new times.
    - Only a pending follow-up can be moved or completed. Completing twice is refused.
    - A follow-up of another department is a 404.
- **Menu badge:** **Follow-ups Management** shows the overdue count in red. It is a shared Inertia prop (`followUpsOverdue`), computed only on Sales Executive pages, only with `follow_ups.view`, and never throws.
- **Tests:** two new feature tests.
    - **Grouping:** the groups and counts, with Won, archived, no-date, accepted-quotation and foreign rows left out; type and time saved, and a forged type refused.
    - **Reschedule:** a past date refused, a foreign follow-up a 404, the audit written.
    - **Done:** works on both kinds; Done twice and moving a completed follow-up are refused.
    - **Permissions:** lead rows and the badge count hidden without `leads.view`.
- **Browser check** on a copy of the database (no JS errors):
    - **Start:** an overdue lead showed Overdue 1, and the menu badge showed 1.
    - **Record:** a follow-up at 15:30 today moved Today to 1.
    - **Reschedule:** moved to Dec 12, 10:00, it showed under Upcoming. The Upcoming card filtered to it alone.
    - **Done** on the lead: Overdue 0, and the badge disappeared.

### Step 12: Edit manually (E4, decisions D-K and D-L). **Done 2026-12-10.**

- **Database** (backup `storage/backups/database.before-step12.sqlite`): `quotations.manual_edits` (JSON), `manual_edited_at` and `manual_edited_by`.
- **What is stored (D-K):**
    - Plain text runs per spot on the page, each with only bold, italic and underline marks (`App\Support\HandEdits`).
    - Also the item rows taken off the page, and the empty rows typed in after a row.
    - No HTML from the browser is kept.
    - **The server cleans again on save:**
        - Unknown fields, marks and keys are dropped, and control characters are removed.
        - Limits: at most 600 spots, 4,000 characters per spot, 60,000 in all, and 20 added rows after one line.
        - Rows must exist on the quotation.
    - Anything malformed in the column reads back as "no edits".
- **Spots are named by position** (for example `t.grand`, `r0.qty`, `c1.total`, `terms.notes`; row `r{n}` is the n-th printed line), so the React document and the PDF mean the same place. The form is locked while hand edits exist, so positions cannot move.
- **Where it shows:**
    - The shared `QuotationDocument` (print page, public link, live preview, the typed-page viewer) and the dompdf PDF replace each typed spot. React escapes the runs; the PDF goes through `HandEdits::text()`, which escapes and adds only `<strong>`, `<em>` and `<u>`.
- **The editor** (`hand-edit-dialog.tsx`):
    - Opens from **Edit manually** on a draft's page, or next to **Full size** on the Edit form's preview (unsaved changes must be saved first).
    - Shows the page as it prints with each typed spot outlined.
    - **Toolbar:** Undo, Redo, Bold, Italic, Underline, **+ Row** (an empty row under the one the caret is in), and **− Row** (takes a row off; again puts it back; an added row is deleted).
    - **Typing rules:** pasted text comes in as plain words, Enter is a line break, and dropping content is blocked.
    - Cancel and Escape ask before throwing typing away. Saving with nothing typed closes and keeps the form.
- **After saving:**
    - **"Edited by hand"** shows beside the status: on the quotation page, the dashboard, Manage Quotations and the approver's list.
    - The **Edit** action disappears, the Edit page redirects to the quotation page, and update and auto-save are refused (409).
    - **Back to the form** (after asking) removes the edits and opens the form.
    - Duplicate and revisions start from the form; hand edits are never copied.
    - The history shows "Edited by hand" and "Hand edits removed (back to the form)". Both actions are audited.
- **Approval (D-L):**
    - Only drafts can be typed on, so every hand edit goes through approval before sending. Clearing an approval to make changes already returns it to draft.
    - **The "Edited by hand" card** on the quotation page (the approver's view too) shows:
        - who typed it and when
        - **See the typed page**
        - a table of every typed amount next to the server's calculated one, with **Differs** flagged
        - the rows taken off and typed in, and how many other texts were typed over
- **Routes:** `PUT` and `DELETE quotations/{id}/hand-edits`. They need `quotations.update` and `MANUAL_QUOTATION_CREATION` (in the controller and on the route), are throttled to 30 a minute, and work on drafts of the user's own department only.
- **Not built, on purpose:**
    - The prototype's "Word layout" mode (E3, PHPWord not approved).
    - Free typing anywhere on the page: only the outlined spots are editable, which keeps D-K's "no HTML" rule.
- **Tests:** two new feature tests.
    - **Refused input:** bad keys, out-of-range rows, too many added rows, overlong text and empty saves.
    - **Cleaning:** a stored payload keeps only clean runs, with forged fields, a script tag kept as text, and control characters removed.
    - **Lock:** the Edit page, update and auto-save are refused.
    - **Display:** the show, print and dashboard flags, and the history entry.
    - **PDF:** escaped and marked text and the added row.
    - **Duplicate and Back to the form:** Duplicate starts clean; Back to the form clears the edits, with audits.
    - **Access:** refused on pending quotations and in other departments, rubbish in the column ignored, and the approver's list flag.
- **Browser check** on a copy of the database (no JS errors):
    - **Typing:** 27 outlined spots. The grand total was typed as $5,000.00.
    - **Paste:** pasting HTML with a script kept only the plain words.
    - **Rows:** + Row added a row, and the earlier typing survived the redraw. The row was filled with "Installation and training · $300.00".
    - **After saving:** the card showed Grand total $5,000.00 against $48,550.13 calculated, marked **Differs**, plus the typed row. The Edit button was gone, and the Edit page redirected.
    - **PDF:** printed the typed name, the added row and $5,000.00.
    - **Back to the form:** opened the Edit form, which offers Edit manually on its preview.

### Step 13: Customers (P6): notes, archive and restore, filter, strict phone, safe export. **Done 2026-12-10.**

- **Database** (backup `storage/backups/database.before-step13.sqlite`): `customers.notes` (text) and `customers.archived_at`, indexed with the department.
- **Customers page** (Manage Quotations → Customers):
    - **Header:** Export CSV, Import CSV and **Add customer**.
    - **Filter:** Active (n), Archived (n) or All, starting on Active.
    - **Search:** name, company, phone, email, contact, GST, city and state.
    - **Table:** customer (with the company and an Archived chip), phone, email ("No email"), location / GST, notes, quotations, total value and last activity.
    - **Actions:** **New quotation** (labelled "New quotation for {name}", only with quotation-create rights, not on archived rows), **Edit**, and **Archive** or **Restore**.
- **Add / Edit dialog:**
    - **Fields:** Customer name\*, Phone\*, Company, Email, Address, City, State, GST number and Notes.
    - **Validation, shown under each field:** the phone is required and needs 7 to 15 digits. It may not belong to another **active** customer of the department ("Already used by {name} ({company})").
    - Saving an edit asks first: "New quotations will use the new details. Existing quotations keep their own copy."
- **Archive and restore** (`POST customers/{id}/archive`, `/restore`):
    - **Rules:** need `customers.update`, a customer of another department is a 404, throttled to 60 a minute, and audited as `customer.archived` and `customer.restored`.
    - **Archive** asks first. An archived customer is hidden from every search:
        - the customer search on the quotation form
        - the D11 phone match
        - the paste-message reader
        - the quotation form's customer list (except on the draft that already uses that customer)
        - Old quotations keep their own copy.
    - **Restore** is refused while an active customer uses the same phone.
- **Two kinds of adding:**
    - **The Customers page** sends `directory`, which makes the rules above strict.
    - **The quotation form's quick add** keeps D11: a saved customer with the same phone is reused, with no error.
- **Export CSV:**
    - **Columns:** Name, Company, Phone, Email, Address, City, State, GST, Notes and Status, then Contact person, Country, Postal code and Quotations.
    - A cell starting with `=`, `+`, `-`, `@`, tab or return is written with a leading `'`, so spreadsheets never run it as a formula. Phones starting with `+` therefore show the `'` too, as the prototype's rule asks.
- **Tests:** one new feature test, and one existing test updated (editing a customer now needs a phone).
    - **Phone rules:** required, the digit range, and the duplicate message on add and edit.
    - **Notes:** saved on add and edit.
    - **Archive and restore:** a foreign customer is a 404. An archived customer is hidden from search, the phone match and the create form, but kept on its draft's edit form. Restore is refused while the phone is taken. Both are audited.
    - **Filters and counts:** Active, Archived and All, with the counts and the city search.
    - **Export:** the columns, other departments left out, and formula cells written as text.
    - **Quick add:** D11 reuse is still kept.
- **Browser check** on a copy of the database (no JS errors):
    - **Add:** a duplicate phone showed "Already used by Apex Precision Works (Apex Precision Works Pvt Ltd)." under the field. Northwind Labs was then added with city, state, GST and notes.
    - **Archive:** moved it to Archived (1). **Restore** brought it back.
    - **Fixed during the check:** the dialog rendered dark under the dark-mode colour tokens; it is now white and wider.

### Step 14: Reports (P11). **Done 2026-12-10.**

- **Revisions counted once:** every figure uses only the latest version of each quotation (no later revision in the same chain). The Quotations card also says "{n} including revisions".
- **New cards and tables:**
    - **Open pipeline:** value and count of pending, approved and sent quotations.
    - **Lead win rate:** won ÷ (won + lost). It needs `leads.view`; without it the card shows the conversion rate.
    - **Quotations by status:** now with the value of each status.
    - **By salesman:** grouped by the assignee, or the creator when no assignee. Columns: Quotations, Sent, Accepted, Accepted value.
    - **Leads by source:** leads and won per source. Needs `leads.view`.
- **Money:** shown in the department's most-used currency through `formatMoney`, not the USD-only `formatCurrency`.
- **Export:** still behind `CSV_EXPORT`, latest versions only. New columns: Salesman, Currency, Customer email, Issue date, Valid until, Revision, Accepted at. Formula-like cells are written as text (`CustomerController::csvCell`).
- **Tests:** 1 new ("reports count revisions once and show the pipeline, leads by source, win rate and by salesman"). The old reports test still passes.
- **Browser check:** 33 quotations, "34 including revisions", pipeline $13,623.00 (one pending plus one sent), by salesman and leads by source shown, no JS errors.

### Step 15: "Edit for this quotation" of the From details (P3.11, item 8 leftover). **Done 2026-12-10.**

- **Where:** the From card on Create and Edit has **Edit for this quotation** next to Quotation profile. It opens a white dialog with Name, Designation, Email, Phone, Company name, GST number, Company address and Industry.
- **What it changes:** the quotation's own `profile_snapshot` only. The quotation profile is never written. The chip **Edited for this quotation** shows on the card, and the live preview, print, PDF and public link all use the new details.
- **Use my profile again:** copies the current profile back (`from_reset`).
- **Security:**
    - Only the eight text fields can be sent (`array:` rule). The signature picture always stays the profile's own.
    - Same limits as the profile: valid email, phone in digits and `+ ( ) - .`, length caps.
    - Control characters are removed; line breaks are kept for the address.
    - Same feature switch, permission, draft-only and department checks as any save.
- **Kept on:** later saves without `from_details` keep the quotation's own details; Revise keeps them too. Duplicate starts from the profile again.
- **Tests:** 1 new (wrong email, phone and an injected `signature_image_id` refused; saved; profile unchanged; edit payload; print; kept on save; reset).
- **Browser check:** the dialog refused "bad" as an email, saved Ravi Kumar, the chip and preview updated, and it was still there after reload. No JS errors.

### Step 16: Final verification against every prototype page (item 13). **Done 2026-12-10.**

Every "To build" list in `newquotation.md` (P1–P14, E1–E6), "What the prototype only simulates" and "Still open for the real app" was checked against the code. These gaps were found and closed:

- **P1 leave guard:**
    - Leaving the Create or Edit page with unsaved changes first auto-saves, then leaves.
    - When the quotation cannot be saved yet (no customer or an incomplete item), it asks before leaving. It also asks when the auto-save fails.
    - The browser asks on reload or close.
    - Submits, prefetches, partial reloads and same-page visits are not stopped.
- **P2 Dashboard:**
    - Rows show **Rev n**, **Lead** and the title under the number.
    - The customer is now the saved snapshot, not the live customer record (quotation invariant 2).
    - The amount uses the quotation's own currency.
    - Search also finds the title and the saved customer name or company.
    - **Leads to quote** card: new leads (not archived) and "{n} sent this month" (quotations emailed to the customer this month). It links to Leads and needs `leads.view`.
- **P12 My Profile:** a **Quotation details** card explains that what customers see lives in the quotation profile, with **Edit quotation details**. Approvers without `quotations.create` don't see the button.
- **Tests:** 1 new (row fields from the snapshot, search by title, the leads card counting only New, not archived, this department, and one per quotation; the profile ability).
- **Browser check:**
    - Leads to quote card shown.
    - Rev and Lead chips shown.
    - Profile card shown.
    - Leave guard tested three ways: a saveable form auto-saved and left; a form with quantity 0 asked and stayed on No and left on Yes.
    - No JS errors.

**Confirmed as already built or decided:** sidebar order and old addresses (P1), approval table and Continue draft (P2), every P3 sub-page, the P4 workflow with return, unlock, revisions and emails, P5–P11, the public link, print and PDF on one design (P13, P14), and E1, E2, E4, E5 (CSV and pasted rows) and E6.

**Not built, by decision or blocker:**

- **E3 Word templates:** left out (PHPWord not approved, D-J).
- **Excel import (E5, P7.7, item 7):** built in step 17 without PhpSpreadsheet.

### Step 17: Excel import, built in-house (item 7). **Done 2026-12-10.**

PhpSpreadsheet could not be installed (see Known bugs or blockers), so on the user's instruction a small built-in reader does the job with PHP's own zip and XML tools. No new package was added.

- **`App\Support\XlsxReader`** reads `.xlsx` / `.xlsm`:
    - Lists the sheets (hidden ones marked); the first visible sheet is the default.
    - Streams rows, with shared strings, inline strings, numbers and dates (date formats turn into `Y-m-d`).
    - Formulas are never run; only the value Excel saved is used.
    - Pictures per row: pictures placed in a cell (Excel's newer "Place in cell") and floating pictures, by the row they start on.
    - Safety: `.xls` and non-zip files are refused with a plain message; DOCTYPE/ENTITY is refused (no XXE); no network; every part has a size cap (zip bombs); paths outside the zip and external links are ignored; a picture must really be PNG, JPEG, GIF or WebP; caps of 60 pictures, 5 MB each, 25 MB in all.
- **`App\Support\XlsxWriter`** writes the two sample files.
- **E5 line import (Create/Edit quotation → Import):**
    - Accepts Excel up to 10 MB, with a sheet chooser.
    - Rows matching a saved **Item** (by code, then name) become **Saved item** lines (blue). They load the item's specs and supply. A fixed-price item's discount is capped.
    - Pictures in the sheet come with their row and show as thumbnails. A **Photo** column can name pictures chosen in the dialog. All pictures go through the normal picture upload, which redraws them.
    - **Use the customer from the file** (name, company, phone, email columns). A saved customer of the department is matched by phone, then email, then company, and selected; otherwise the New customer dialog opens filled in.
    - **Keep the file as the customer requirement** puts the rows into the requirement checklist ("From the import file").
    - **Download sample file** link.
- **P7.7 Items import (Items page → Import from Excel):**
    - Sheets: **Items**, and optional **Specs** and **Sub-products**, found by name; a CSV is read as the Items sheet only.
    - **Skip** or **Update** for items that already exist (same code, or same name). An update is saved as a new version and keeps what the file does not mention (photo, datasheet, keywords, and sub-products when the file lists none).
    - The preview saves nothing. Each row shows New / Update / Skip / Problem with its reasons, plus spec and sub-product counts. File-level problems (a spec or sub-product row for an unknown item) are listed.
    - A sub-product is linked, in order, to: an item in the same file, a saved item, a catalog product, otherwise kept as a typed name.
    - Refused: an item inside itself, two items inside each other, bad numbers, unknown item types, and fixed prices from someone who is not an approver. Every row goes through the same save rules as the item editor (`ItemLibrary::normalize`).
    - Import runs in one transaction and is audited (`item.imported`). Caps: 300 items, 5000 spec or sub-product rows.
    - **Download sample file**.
- **Access:** both imports need `quotations.create` with Manual quotation creation, plus the department's **CSV import** feature (checked in the controller and on the route; the employee override still narrows it).
- **Bug found and fixed while testing:** a sub-product pointing to another row of the same file that is an existing item (updated or skipped) lost its link. Existing rows are now linked by their own id.
- **Tests:** 5 unit tests for the reader (reading, dates, pictures, refusals, zip bomb), 1 for the Excel line import, 4 for the Items import (preview and import with specs, sub-products, update and skip; approver and fixed price; feature gate, override, CSV and bad input; sample files open and import cleanly).
- **Browser check (database copy):**
    - Items: an .xlsx with Items, Specs and Sub-products imported 2 items with 2 specs and 2 sub-products (one linked to the other new item); a bad price was shown as a Problem and not saved. Re-reading the same file showed Skip.
    - Quotation: an .xlsx with a floating picture and customer columns. The picture thumbnail showed; the saved customer matched by phone was selected; the requirement was filled from the file; **Add all** added both lines, with the picture uploaded on the first.
    - The Items import dialog was first dark on the dark theme (unreadable names). It now uses the same light card as the other dialogs.

### Step 18: Create page laid out like the prototype, Download PDF. **Done 2026-12-10.**

Asked by the user with a screenshot of the prototype's Create page.

- **Status strip** above the form: the number (or "Not saved yet"), Draft, the layout, Issued and Valid until (click to jump), **Import from file**, **Save and send** (jumps to the buttons) and **Back to dashboard**.
- **Left column, in the prototype's order:** Quotation title (with assigned Sales Executive, currency and layout), **1 Customer**, **2 Items**, **Freight and other charges**, **3 Terms** (issue date, valid until and validity now live here), **From and signature** (moved out of Items into its own card), **Checks**.
- **Right column:** Customer requirement, Live preview, then **Summary and actions** under the preview: totals, auto-save note, Save draft, Generate quotation link, Submit for approval, **Download PDF** (new) and Cancel. The column is no longer a sticky scroll box, so the buttons follow the preview.
- **Download PDF:** saves the quotation as a draft first (also on a new page nobody changed yet), then downloads the PDF from the existing `quotations/{id}/pdf/download` route (department-checked, audited). If it cannot be saved yet, it is disabled or says what is missing.
- Nothing was removed; only the order and the cards changed. No PHP changed.
- **Checks:** types, lint, build. Browser on a database copy: full-page screenshot matches the prototype order; Download PDF on an untouched new page saved draft QTN-20261210-FOB817 and downloaded a real 97 KB PDF; the strip then showed the number.
- **Not copied from the prototype:** the Activity card (email history and history stay on the quotation's own page) and the strip's **More** menu (Print and View PDF stay on the quotation page).

### Step 19: Create page matched to the prototype screenshot. **Done 2026-12-10.**

Asked by the user with the prototype's full-page screenshot ("create like this UI").

- **Heading:** "Three steps: customer, items, terms…", with **Import from file** and **Change layout** beside it (the form now renders the heading; Create and Edit pass title, description and their own buttons; Edit passes its approval banners).
- **Action bar:** number or "Not saved yet", Draft, department, Layout (opens Change layout), Issued and Valid until, an amber **Fix before submitting (n)** that jumps to Checks. Second row: **Back to dashboard**, **More** (Save draft, Generate quotation link, Download PDF, Totals and all actions) and **Submit for approval**.
- **Title card:** "optional, printed under “QUOTATION”", plus assigned Sales Executive and currency. The layout picker moved into the **Change layout** dialog.
- **1 Customer:** one search box (name, company, phone or email; a phone or email is searched the precise way). Below it **Customer name\***, **Phone\***, Company, Email and **Address and GST**. Leaving those fields with a name and a phone saves the customer to Customers and picks it (D11: a saved customer with the same phone is used instead), through the existing `customers/json` endpoint. **Use this customer** does the same by click. A new quotation now starts with no customer, as in the prototype.
- **2 Items:** the add buttons sit under the description as light buttons; **Import** is now **Import from file**.
- **3 Terms:** a summary (Payment, Delivery, Warranty, Valid for, and Notes/Other terms when filled) with **Change**, which opens the dates and the editors (**Save as my default** shows there). Errors in those fields open it automatically.
- **From and signature:** switches **Hide all images** (moved out of Items; disabled without pictures), **Print signature** (disabled without a signature image) and **Edit for this quotation** (on opens the dialog, off goes back to the profile), and a profile chip with initials and the signature.
- **Checks:** red **Fix before submitting or sending**, blue **Needed before sending**, amber **Heads-up (not blocking)** boxes.
- **Right column:** Customer requirement, Live preview, Summary and actions (kept under the preview, as asked in step 18), and a new **Activity** card (email history and history; filled on Edit from the existing payload).
- **No PHP changed.** Types, lint and build pass.
- **Browser check (database copy):** full page matches the screenshot's order; typed customer "Kiran Patel" was added to Customers and picked, Checks and the Fix chip updated; Terms Change/Done; Change layout dialog; Edit for this quotation switch opened its dialog; More → Download PDF downloaded the PDF; the Edit page showed its buttons and the Activity history. No JS errors.

### Step 20: Import from file laid out like the prototype (before and after). **Done 2026-12-10.**

Asked by the user with three prototype screenshots: the empty dialog, the dialog after a file is read, and the Create page after "Show N items in one click".

- **Before a file:** "Import items from a file", a dashed **drop zone** (drag a file onto it, or **Choose file**; the file is read straight away), **Download sample file**, and **Or paste rows copied from Excel or Google Sheets** with **Read pasted rows**. The tabs are gone.
- **After reading:** the file chip, the **sheet** picker, the row count and **Choose another file**; then
    1. **Match the columns:** a table of *Column in your file / Example / Use it as*, and **The first row holds the column names** (new server option `header`: on, off or guessed). Column choices are **remembered in the browser** for files with the same headings and applied on the next read.
    2. **Check the rows:** tick, row, item with its status chip and "Photo from the Excel sheet", an **editable quantity** (1–100000), price and photo; plus the Photo-column picture picker.
    3. **Options:** use the customer from the file (with Saved/New customer), keep the file as the requirement, and how Add in one click works.
- **Footer:** Cancel and **Show N items in one click**.
- **After, on the Create page:** the chips sit in one row (**Add in one click: file:** with picture thumbnails, **+ Add all N**, **× Clear list**); the chosen customer is a compact card (initials, name - company, phone · email, **Saved customer**, **Details**, **Change**); **Activity** notes "N items from file ready to add in one click".
- **Server:** `QuotationLineImporter::parseRecords()` takes `?bool $header` and returns an `example` per column (first filled cell, up to 60 characters). `header` is validated as a boolean.
- **Tests:** 1 new (guessed heading with examples; told there is no heading, so the first row becomes a line; a bad `header` value is refused).
- **Browser check (database copy):** the empty dialog and the read dialog match the screenshots; lines.xlsx was read on choosing it; the quantity changed to 6 in the dialog arrived as "6 × Steel bottle 1 L"; the customer matched by phone (Northwind Labs) was picked as a compact card; Activity showed the import. No JS errors.

### Step 21: Items card laid out like the prototype. **Done 2026-12-10.**

Asked by the user with a prototype screenshot of the Items card. Front end only; no PHP changed.

- **Header:** "Type any item: a bottle, a pen, a machine, a service. A new empty line appears as you fill one. **Add group** puts items under one heading…". The toolbar has plain buttons: **New library item**, **Import from file**, **Add group**, **Repeat past items** and **All lines**. Add catalog item, Add item and Add custom line are gone.
- **New library item** opens the Items-library picker ("Add from the Items library"). Its new footer links to **Create a new library item** in a new tab, which needs the same permission as creating a quotation. `ItemPicker` gained an optional `footer`.
- **Add in one click** is always shown. Before an import it reads "Import the customer's CSV or Excel file and its items show up here." with **Import from file**.
- **One line** (`CustomLineFields`), laid out top to bottom:
    - a number badge, the name ("Item name: anything, e.g. Glass bottle 500 ml, ball pen, laser machine") and a bin icon;
    - one row of Qty, Unit (suggestions, "nos"), Unit price (currency), Disc. % and Amount ("—" until priced);
    - **› Details** (Description and GST %, opened by itself on an error), a **GST n%** chip, and the line's picture, group and tools.
- **Typing a name suggests** saved items (`/items/search`) and catalog products (`/products/search`). Both searches are department-scoped on the server. Picking an item turns the line into an Items line with its specs and sub-products. Picking a product turns it into a catalog line. Quantity and group are kept.
- **An empty line always waits at the end.** It is drawn after the lines, not kept in the form, so it never reaches autosave, validation or the preview. Typing into it adds a real line, and focus stays in the field. It is hidden when the last line is already empty or the quotation has 50 lines.
- A new quotation now starts with one empty typed line instead of the first catalog product. The "no active catalog items" note is gone.
- **Browser check (database copy):** header, toolbar and the empty Add in one click row match the screenshot. Typing "Glass bottle 500 ml" brought up line 2 with focus kept. Price 120 gave Amount $120.00. "Laser" suggested 3 library items and 3 catalog products, and picking a product made a catalog line. Details opened. The bin removed a line. New library item opened the picker with the create link. No JS errors. Types, lint and build are clean.

### Step 22: Live preview beside the Items card. **Done 2026-12-10.**

Asked by the user: keep the preview next to the items, so each line added or removed can be checked straight away.

- On wide screens (`xl`, at least 1280 px) the right column follows the page (`sticky`, top 80 px). It is at most one screen tall and scrolls by itself.
- **Live preview** is now first in the column, above Customer requirement, Summary and actions, and Activity.
- Narrower screens are unchanged.
- **Browser check (1600×900, database copy):** scrolled to the lines, the column held at 80 px with the preview in view. Typing "Glass bottle 500 ml" at 120 and "Ball pen" at 15 showed both rows and the $135.00 total in the preview. No JS errors. Types, lint and build are clean.

### Step 23: Submit for approval to several people. **Done 2026-12-10.**

Asked by the user: send for approval to more than one person. The user chose "several approvers + any email".

- **Approvers:** the dialog lists the department's approvers as tick boxes, with the last one chosen ticked. You may tick up to 10. Each gets the approval request, and **any of them can approve, reject or return it**. Approval was already open to every approver in the department, so no schema change was needed. The first one ticked is stored as `approver_id`, the main approver who shows "for you" on the dashboard.
- **Also send a copy to:** you may add up to 10 email addresses, each a chip removable with ×. An address typed but not added is still sent. A copy has the new kind `approval_copy`, labelled "Approval request (copy)". It carries the message and the optional PDF, plus the note "… asked {approvers} to approve this quotation. This copy is for your information." It has **no review link**. An approver's own address is not copied again.
- **Gate:** copies leave the approver list, so they need the same right as Send to customer: `QUOTATIONS_UPDATE` with `QUOTATION_EMAIL`. Without it the field is hidden (`approval.can_copy`) and copies are refused.
- **Server:** `approver_ids[]` and `cc[]` are new. The old `approver_id` still works. Every id must be one of the offered approvers; otherwise the error is on `approver_id`. The audit records `approver_ids` and `copies`. The toast names everyone, e.g. "Sent to A and B for approval. A copy went to 1 other address."
- **Tests:** 1 new. It covers no copies without the feature, a non-approver in the list, an empty list, a bad address, more than 10 copies, two approvers plus a copy with the approver's own address dropped, a copy with no link, and the second approver approving.
- **Browser check (database copy):** the dialog showed Rahul ticked; "bad" was refused; manager@ was added as a chip and owner@ was left typed. Sending made quotation 46 Pending approval with emails to rahul@ (request) and to manager@ and owner@ (copies, PDF). No JS errors.

### Step 24: Typed customer saved only with the quotation; bigger live preview. **Done 2026-12-10.**

Asked by the user: do not save the customer details on their own, just put them on the quotation; and make the side preview larger and easier to read. For the customer the user chose "save only with quotation".

- **Typed customer:** typing a new customer no longer saves anything. Gone: the save when you leave the fields, the "Use this customer" button and the `/customers/json` call from the form. The values sit in the form as `new_customer`, show in the preview under "Prepared for", and count for auto-save readiness: a name plus a 7–15 digit phone.
- **Server (`prepareDraft`, used by store, update and both auto-saves):** when no `customer_id` is picked and `new_customer` has something typed, the typed fields are validated first (errors as `new_customer.*`) and need `CUSTOMERS_CREATE`; without it the error is on `customer_id`. The customer is saved **only after** the payload and the lines pass, so a failed save leaves no stray customer. A saved customer with the same phone digits is used instead (D11). Otherwise a customer is created and audited as `customer.created` with `from: quotation`. A picked customer always wins, and all-blank typed fields give the usual `customer_id` error.
- **Auto-save answer:** `customer: {matched, data}`. The form then picks that customer, shows the compact card and clears the typed fields; on a match it shows a toast saying the saved customer is used.
- **Preview:** the columns are now 1.35 : 1 (was 1.65 : 1). On wide screens the preview box is the screen height minus 15 rem, with sideways overflow hidden.
- **Tests:** 1 new. It covers nothing typed, a bad phone, a bad line saving nothing, creation on first save with the snapshot and audit, a phone match on a later Save draft, a picked customer winning, and no customer permission.
- **Browser check (database copy):** after typing Meera Pillai / phone / company and leaving the fields, nothing was saved and the preview showed the name and company. The first auto-save created one customer and switched to the Saved customer card. A second run with the same phone matched it (toast), and the customer count stayed at 1. The preview box measured 477×660 with no horizontal scroll. No JS errors.

### Step 25: Edit on the page from the live preview; approval email to any address. **Done 2026-12-10.**

Asked by the user: from the live preview, edit anything on the quotation and save; and in Submit for approval, a text field to email anyone.

- **Edit on the page:** the Live preview card always shows **Edit on the page** (blue), on Create and on Edit.
    - It saves the draft first, as Download PDF does. If the customer or a complete line is missing, a toast asks for them.
    - Then it opens the existing Edit manually editor (`/quotations/{id}?hand=1`, E4). In it any outlined text can be typed over (bold, italic, underline, + Row and − Row), and **Save hand edits** saves.
    - "Back to the form" (`dropHandEdits`) still removes the hand edits.
- **Approval email to anyone:** this reverses Step 23's gate, at the user's request. **Also send to (any email address)** now always shows, and copies no longer need `QUOTATION_EMAIL`. `can_copy` is always true. Copies still carry no review link, and only the ticked approvers can approve.
- **Tests:** the multi-approver test was updated (copies allowed without the feature).
- **Browser check (database copy):** clicking with nothing filled showed the "add the customer and one complete line" toast. After typing a customer and a line, Edit on the page saved the draft and opened the editor with 21 editable spots. "Steel tank 500 L" became "Steel tank 500 L (food grade)", and Save gave "Hand edits saved". No JS errors.

### Step 26: "To" is a text field for any email address. **Done 2026-12-10.**

Asked by the user: in Submit for approval, To should be a text field so the request can go to anyone.

- **Dialog:** **To** is one chip box.
    - Type any address and press Enter, comma or space (or leave the box) to add it. Backspace removes the last chip. A typed address not yet added is still sent.
    - Department approvers are one-click chips under the box (**Approvers:**). A picked approver shows as a blue chip with a shield.
    - Typing an approver's own email picks them as an approver.
    - Send needs at least one person.
- **Server (`submit`):** `approver_id` is no longer required.
    - Typed addresses that belong to an offered approver become approvers, with the review link. The others get the `approval_copy` email.
    - Sending only to typed addresses is allowed: the quotation is Pending approval with `approver_id` null, and any department approver can act on it. This is refused when the department has no approver at all.
    - Nobody at all gives "Add at least one person to send it to."
    - The toast reads "Sent for approval to A and b@x.com."
- **Tests:** 1 new: nobody is refused; a typed address only gives Pending with no approver and one copy; return works; an approver typed by email becomes the approver.
- **Browser check (database copy, quotation 49):** typed buyer@client.example and rahul@sltl.com. The first became an email chip, and the second became the Rahul approver chip. Sending gave "Sent for approval to Rahul and buyer@client.example." No JS errors.

### Step 27: A typed customer stays on the quotation; Save customer; refresh keeps the form; Clear form. **Done 2026-12-10.**

Asked by the user: do not put a typed customer into Customers when the quotation saves. Saving to Customers needs a **Save customer** button; the quotation carries the details itself. Also: a refresh must not lose the form, and a **Clear form** button is needed. Auto-save is unchanged.

- **Migration `2026_12_10_152051_make_customer_optional_on_quotations`:** `quotations.customer_id` is nullable. The foreign key to customers is kept. Before it ran, the database was backed up to `storage/backups/database.before-nullable-customer-20261210-205049.sqlite`; the scratch copy was checked first (FKs and rows intact).
- **Server (`prepareDraft`):** a typed customer (`new_customer`, no `customer_id`) fills only the quotation's `customer_*` snapshot, with `customer_id` null. No Customers row is made and no customer permission is needed.
    - A picked customer links as before.
    - `saveTypedCustomer` and the auto-save `customer` answer were removed, along with Step 24's create-on-save.
    - `draftAttributes()` takes the customer columns (`linkedCustomer()` / `typedSnapshot()`).
    - A lead is not made from a pasted message when the quotation has no saved customer, because leads need one.
    - The Reports CSV email falls back to the snapshot.
- **Form:** the typed fields show for everyone and stay on screen after auto-save. **Save customer** shows only with `CUSTOMERS_CREATE`, and is enabled once there is a name and a 7–15 digit phone. It posts to `/customers/json` (with D11 phone match), then picks the saved customer. The Edit page refills the typed fields from the snapshot when the quotation has no linked customer.
- **Refresh keeps the form (Create and Edit):** the form, currency, picked customer and auto-saved draft id are written to this tab's `sessionStorage` (`quoteflow.quotation-form.{user}.{id|new}`) 300 ms after each change. They are put back on load (toast "Your unsaved changes were put back."), but only for the same URL query. Leaving the page in the app (unmount), a successful Save draft / Submit / Generate link, and Clear form remove it. The browser still asks "Leave site?" on refresh when there are unsaved changes.
- **Clear form (Create page, red, beside Change layout):** it asks first, and mentions that an auto-saved draft stays in Manage Quotations. Then it removes the stored copy and reloads an empty form.
- **Tests:** the typed-customer test was rewritten. It covers no customer created on auto-save or Save draft; the snapshot kept, `customer_id` null; Edit, show and PDF working; a picked customer linking; typing needing no customer right while customers/json is 403 without it.
- **Browser check (database copy):** "Quote Only Two" + phone + line auto-saved as quotation 52 with `customer_id` null, no customer was made, and the typed fields stayed. Save customer saved it ("… was saved to Customers.") and switched to the Saved customer card. Next, the name and a half-typed line were entered and the page refreshed: both came back with the toast. Clear form asked, then emptied the form, and a refresh stayed empty. No JS errors.

### Step 28: Add item inside a group; import dialog: header row, sheet, Skip customer, clearer wording. **Done 2026-12-10.**

Asked by the user:
- Each group should be able to take items directly (e.g. group "Laptop" → LOQ with qty, unit, price).
- In the import dialog: explain "Cover"; let them choose where the column names are; explain the "customer requirement" option; and add a Skip for a new customer from the file.

**Groups**
- Each group card has **Add item** and **Saved item**.
- **Add item** adds a typed line already in that group, right after the group's last line, and puts the cursor on its name. An empty line in that group is reused instead. If the group has no lines yet, a spare empty ungrouped line is moved into it.
- **Saved item** opens the Items library picker; the picked item goes into that group.
- An untouched empty line (one added to a group and left empty) is left out of every save, auto-save and the "ready to auto-save" check, as long as other lines exist (`savedLines()`).

**Import: which row has the column names**
- The checkbox is now a **Column names are in** select: "No row", or "Row N: first cells…" for each of the opening 10 non-empty rows. Rows above the chosen row (a title or a note) are not read as items.
- On the server this is `header_row` (0–10), and the reply adds `header_row` and `header_choices`. The old `header` boolean still works.
- When nothing is chosen, the first of the opening 10 rows that reads as column names is used. Before this change only row 1 was checked.
- The CSV/TSV separator is now read from the opening 10 lines, not only line 1, so a title line no longer breaks tab-separated rows.

**Import: which sheet opens first**
- An Excel file now opens on the first visible sheet whose opening rows read as item column names (`itemsSheet()`), so a "Cover" or notes sheet is skipped. Otherwise it opens on the first visible sheet as before.
- The select is labelled **Sheet**, with a line explaining that a workbook has several sheets (tabs).

**Import: customer in the file**
- A **Use on this quotation / Skip** choice replaces the checkbox.
- A new (unsaved) customer from the file now fills the typed customer fields, as in Step 27. It is not saved to Customers until Save customer. Before, it opened the new-customer dialog.
- A saved match is picked as before.

**Import: wording**
- "Keep the file as the customer requirement, to tick it off on the right" now reads "Also show these rows as a checklist (Customer requirement, beside the form)", with a note that it adds no lines.

**Tests and checks**
- New test: cover sheet skipped; title row above the column names; header row chosen by hand (none, row 1, out of range → 422).
- Browser check (database copy):
    - Group: a "Laptop" group's Add item made line 2 in Laptop with the cursor on it; the preview printed the Laptop heading, LOQ 15 and the Laptop subtotal.
    - Import: a workbook with Cover + Items sheets opened on Items, with "Row 2: Item · Qty · Unit · Unit price". The new customer showed Use/Skip, and Skip showed "The customer on the form is left as it is."
    - No JS errors.

### Step 29: No "cannot be saved yet" question when leaving Create Quotation. **Done 2026-12-10.**

The user reported that leaving Create Quotation always asked "This quotation cannot be saved yet… Leave and lose these changes?", even with nothing real on the form.

**What changed**
- **Only real content counts (`hasContent()`):** the leave guard and the browser's leave warning act only when the form has a non-empty line, a customer (picked or any typed field), a title, a requirement or a charge. Default dates and terms, or a field typed into and then emptied, no longer count.
- **An unfinished new quotation is kept, not asked about:**
    - Leaving a new quotation that cannot be saved yet (no customer or no complete line) leaves without a question. The form is stored in this tab (`storeNowRef`), and the copy is not removed on leaving (`keepOnLeaveRef`).
    - Opening Create Quotation again puts it back, with the toast "Your unfinished quotation was put back. Clear form starts a new one."
    - **Clear form** throws it away.
- **Unchanged:**
    - A form that can be saved is still auto-saved before leaving, and its stored copy is then removed.
    - The Edit page still asks before dropping changes that cannot be saved.

**Browser check (database copy)**
- Typing into a line then emptying it, then clicking Dashboard: left with no question.
- With a customer name and a half line: left with no question; Create Quotation brought both back.
- Clear form, then Dashboard, then Create: empty.
- No JS errors. Lint and types are clean.

### Step 30: New item starts blank or from your own categories; Add category. **Done 2026-12-10.**

Asked by the user: the New item start screen should offer only **Start blank** and an **Add category** option, so people add the kinds of item they actually sell.

**Start screen (`items/edit.tsx`, new item only)**
- The cards are now **Start blank**, **Add category**, then the department's own categories (its spec templates).
- Each category card lists its first spec rows, or "No spec rows yet".
- The four built-in kinds (General product, Bottle, Laptop, Service) are no longer shown there. The `kinds` prop is still used by the editor's template menu.

**Add category**
- A dialog with:
    - a **Category name**, e.g. Laptop;
    - optional **Spec rows**, one per line or comma separated, up to 150.
- **Save and start the item** posts to the existing `spec-templates.store` with the name used as both template name and category. Same rights as creating items (QUOTATIONS_CREATE + MANUAL_QUOTATION_CREATION), same 422 rules.
- On success it opens the item editor with that category and those spec rows. The category is kept for next time; it also appears under Items → Spec templates and in the category list.
- A duplicate name shows "You already have a category with this name. Pick it on this page."

**Checks**
- Browser check (database copy):
    - The start screen showed Start blank, Add category, Accessory, Laser cutting machine and Laser welding machine.
    - "Gaming laptop" with "Processor, RAM / Graphics card" opened the editor with category Gaming laptop and Technical specs 0/3.
    - "gaming LAPTOP" again showed the duplicate message.
    - No JS errors.
- Item and template tests pass. No server change.

### Step 31: Delete all drafts on Manage Quotations. **Done 2026-12-10.**

Asked by the user: delete all quotations at once. Only drafts can be deleted (quotation invariant 4), so this is **Delete all drafts**.

**Server**
- `POST /sales-executive/quotations/delete-drafts` → `ManageQuotationsController::destroyDrafts` (`quotations.drafts.destroy`, throttle 10/min).
- Needs QUOTATIONS_UPDATE, the same right as deleting one draft, and works in the executive's own department only.
- It deletes every **draft** matching the list's search, owner (Created by me), issue dates and status (Draft or Expired only; any other status matches nothing).
- `expected` must equal the current count, otherwise 422 "The list changed…", so nothing unseen is deleted.
- Rows are deleted one by one in a transaction (same as a single delete). One audit row, `quotation.drafts_deleted`, records the count and up to 200 numbers.
- The page redirects back to the list with the same filters and the toast "N draft quotations deleted."
- The list's filters moved into `matching()`, shared by the list and the delete. The page gets `drafts.deletable`, `drafts.others` (drafts made by colleagues) and `abilities.deleteDrafts`.

**Page**
- A red **Delete all drafts (N)** button sits beside Reset when there is something to delete.
- It opens a confirm dialog. The dialog says it cannot be undone, gives how many were made by others (with a hint to pick "Created by me" first), and says that pending, approved, sent, accepted and rejected quotations are kept.

**Checks**
- Test: own and colleague drafts are counted; a Sent filter gives 0; a wrong or missing count gives 422; a search deletes only the match; pending and sent quotations and another department's draft stay; the audit row is written.
- Browser check (database copy): 44 drafts were deleted at once; All went 49 → 5; Pending Approval 3 stayed; the button went away. No JS errors.
- After step 31: 377 tests, 375 passed, 2 skipped, 4755 assertions.

### Phase 4 plan: Create Quotation (core, decision D-D)

Each step is its own migration, tests and browser check.

1. **Typed lines (D-C).**
    - `quotation_items` gets `line_type`, a `unit` value, and a manual price and GST for typed lines.
    - `normalizeItems()` and `QuotationCalculator` accept typed lines, with limits: GST 0–100, discount 0–100, price above 0, qty 1–100000, at most 50 lines.
    - Catalog rules are unchanged.
2. **Groups:** a `quotation_groups` table and `group_id` on items; a subtotal per group.
3. **Quotation fields:** "other terms", and validity in days alongside `valid_until`.
4. **Auto-save:** a JSON endpoint that saves a draft once it has a customer name, a valid phone and one line.
5. **Live preview:** one shared React document component used by the form preview and the print page. The public page and the Blade PDF are updated to match.
6. **Import:** CSV and pasted rows (a PHP parser, no new package), shown as "Add in one click" chips. The server re-checks every row.
7. **Images:**
    - Private disk, one photo per line and one per group.
    - The server re-saves each upload with PHP's image tools (strips metadata, rejects fake images), up to 5 MB, shrunk to 800 px.
    - × to remove; Hide all images.
8. **Layouts (basic):** a `quotation_layouts` table (sections, order, columns), a default per department, and a snapshot on each quotation.
9. **Approver access (D-F):** let approvers open the quotation page, with tests.

---

## Test baseline

- **Expected clean-tree result** (from `CLAUDE.md`): 284 tests, 282 passed, 2 skipped (Fortify 2FA), 2327 assertions.
- **Result on 2026-12-09, before any change:** 284 tests, 282 passed, 2 skipped, 2327 assertions. This matches.
- **After Phase 3:** 291 tests, 289 passed, 2 skipped, 2501 assertions.
- **After Phase 4, step 1:** 296 tests, 294 passed, 2 skipped, 2558 assertions.
- **After Phase 4, step 2:** 299 tests, 297 passed, 2 skipped, 2619 assertions.
- **After Phase 4, step 3:** 302 tests, 300 passed, 2 skipped, 2679 assertions.
- **After Phase 4, step 4:** 305 tests, 303 passed, 2 skipped, 2713 assertions.
- **After Phase 4, step 5:** 307 tests, 305 passed, 2 skipped, 2739 assertions.
- **After Phase 4, step 6:** 310 tests, 308 passed, 2 skipped, 2816 assertions.
- **After Phase 4, step 7:** 315 tests, 313 passed, 2 skipped, 2905 assertions.
- **After Phase 4, step 8:** 320 tests, 318 passed, 2 skipped, 3030 assertions.
- **After Phase 4, step 8b:** 322 tests, 320 passed, 2 skipped, 3079 assertions.
- **After Phase 4, step 9:** 328 tests, 326 passed, 2 skipped.
- **After Phase 4, step 10 (email):** 332 tests, 330 passed, 2 skipped, 3365 assertions.
- **After step 11 (history):** 333 tests, 331 passed, 2 skipped, 3380 assertions.
- **After step 12a (Items library):** 337 tests, 335 passed, 2 skipped, 3510 assertions.
- **After step 12b (items on quotations):** 341 tests, 339 passed, 2 skipped, 3646 assertions.
- **After step 12c (comparison, datasheets):** 342 tests, 340 passed, 2 skipped, 3679 assertions.
- **After step 8a (quotation profile, terms):** 343 tests, 341 passed, 2 skipped, 3744 assertions.
- **After step 8a2 (From part, signature):** 344 tests, 342 passed, 2 skipped, 3784 assertions.
- **After step 8b (line tools, All lines):** 345 tests, 343 passed, 2 skipped, 3803 assertions.
- **After step 8c (price memory, Repeat):** 346 tests, 344 passed, 2 skipped, 3825 assertions.
- **After step 8d (phone match, Continue draft, currency):** 348 tests, 346 passed, 2 skipped, 3861 assertions.
- **After step 9 (customer requirement, paste message, Checks):** 350 tests, 348 passed, 2 skipped, 3935 assertions.
- **After step 10 (leads):** 353 tests, 351 passed, 2 skipped, 4076 assertions.
- **After step 11 (follow-ups):** 355 tests, 353 passed, 2 skipped, 4147 assertions.
- **After step 12 (Edit manually):** 357 tests, 355 passed, 2 skipped, 4256 assertions.
- **After step 13 (Customers):** 358 tests, 356 passed, 2 skipped, 4335 assertions.
- **After steps 14–15 (Reports, From details):** 360 tests, 358 passed, 2 skipped, 4421 assertions.
- **After step 16 (final verification):** 361 tests, 359 passed, 2 skipped, 4452 assertions.
- **After step 17 (Excel import, built-in reader):** 371 tests, 369 passed, 2 skipped, 4596 assertions.
- **After step 20 (import dialog like the prototype):** 372 tests, 370 passed, 2 skipped, 4610 assertions.
- **After step 23 (several approvers, copies):** 373 tests, 371 passed, 2 skipped, 4651 assertions.
- **After step 24 (typed customer with the quotation):** 374 tests, 372 passed, 2 skipped, 4685 assertions.
- **After step 25 (edit on the page, approval email to anyone):** 374 tests, 372 passed, 2 skipped, 4675 assertions.
- **After step 26 (To as a text field):** 375 tests, 373 passed, 2 skipped, 4687 assertions.
- **After step 27 (typed customer stays on the quotation):** 375 tests, 373 passed, 2 skipped, 4691 assertions.
- **After step 28 (group Add item, import header row):** 376 tests, 374 passed, 2 skipped, 4717 assertions.

---

## Current progress and continuation instructions

- **Completed phases:** all, 1–10.
- **Last completed task:** step 17 (Excel import with the built-in reader), verified. Every build order item (1–13) is done.
- **Task in progress:** none.
- **Pending tasks:** none. Left out by decision: E3 Word templates (D-J) and an archive for quotations (not in the prototype; drafts can be deleted).
- **Known bugs or blockers:**
    - No SMTP yet: emails are written to the log (`MAIL_MAILER=log`) and need a queue worker (`QUEUE_CONNECTION=database`).
    - PhpSpreadsheet is approved (2026-12-10) but not installed: `composer require phpoffice/phpspreadsheet` fails inside Composer 2.9.5's advisory fetch ("Undefined array key \"url\"" in CurlDownloader). **No longer needed:** Excel import uses the built-in `XlsxReader` (step 17). Old `.xls` and `.ods` files are refused with a "save as .xlsx" message. Word stays unsupported (PHPWord was not approved).
    - The app runs in UTC, so the default issue date can be a day behind India time before 05:30. **Decided 2026-12-10: keep UTC.**
    - CSV exports put `'` before values starting with `= + - @`, phone numbers included. **Decided 2026-12-10: keep it** (formula-injection safety).
    - In a browser set to dark mode, form labels and older dialogs turn faint on white cards (the theme's colour tokens; not caused by this work).
- **Exact next task:** none. Everything in the prototype is built, except E3 Word templates (left out by decision D-J).

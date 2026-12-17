# Sales Executive Module

**What this file is:** the reference for the Sales Executive module as it is built today, page by page.
**Last updated:** 2026-12-15. Sections 1 to 9 were written on 2026-12-09 and not re-checked page by page; where they disagree with [What changed since 2026-12-09](#what-changed-since-2026-12-09), that section is right. The other role is in [department_admin.md](department_admin.md).
Items, leads, layouts and email described as planned in section 11 have since been built.

## What changed since 2026-12-09

**Create Quotation** (2026-12-16)
- The details row (number, layout, dates) scrolls away; a slim bar with the Customer, Items and Terms steps, the fix-before-submitting warning and Submit stays on screen.
- **Change logo** on the live preview (PNG, JPG or WebP) saves the salesman's own logo (`sales_profiles.logo_image_id`), copied onto each new quotation. **Company logo** switches back to the department or platform logo. Quotations already made keep their copy.
- Terms and validity typed on a new quotation are saved as your default automatically. Editing an old quotation does not change the default.
- **Annexure:** search the department library by name, View it, then Add; or upload pages for this quotation only (up to 10 pages in total). The pages print after the quotation in the preview, PDF, print view and customer link. Column `quotations.annexure`.

**Annexures** (`/sales-executive/annexures`, shared with Department Admins)
- Save a named PDF or picture once; search, View and reuse it on any quotation in the department. Table `annexures`.
- Only the person who added it or the department admin can delete it. Quotations that already use it keep their pages.

**Items library** (`/sales-executive/items`)
- Products, accessories, spare parts and consumables with a specification table and sub-products. Import from Excel, CSV or a ZIP with pictures.
- **Brands:** the Brands box on the item editor holds several brands, each with an extra price (0 for the cheapest). With two or more, the salesman picks one on the quotation, for main lines and consumables. Brand is also an optional search filter.
- **Price range:** an item and each priced choice can have a lowest and highest price. The server refuses a unit price, or a price after discount, outside the range. Items with a fixed price have no range.
- **Pictures:** can be hidden per quotation line, including consumables.

**Messages** (`/sales-executive/messages`): a conversation with the department admin; the header bell shows unread messages.

**Permissions:** a department admin can revoke features for one employee (see [department_admin.md](department_admin.md)).

**Navigation now:** Dashboard, Reports, Messages, My Profile; then Create Quotation, Manage Quotations (quotations, customers, items, products, layouts, quotation profile), Lead Management, Follow-ups.

**Security (2026-12-15):** every web response sends frame, content-type, referrer and permissions headers; public `/q/` pages send no referrer. `SecurityIsolationTest.php` calls every record address from another department.

## Contents

1. [Overview](#1-overview)
2. [Access and security](#2-access-and-security)
3. [Data model](#3-data-model)
4. [Quotation lifecycle](#4-quotation-lifecycle)
5. [Navigation](#5-navigation)
6. [Pages](#6-pages)
    - 6.1 [Dashboard](#61-dashboard)
    - 6.2 [Create New Quotation](#62-create-new-quotation)
    - 6.3 [Edit Quotation](#63-edit-quotation)
    - 6.4 [Quotation Detail](#64-quotation-detail)
    - 6.5 [Customers](#65-customers)
    - 6.6 [Products & Services](#66-products--services)
    - 6.7 [Follow-ups](#67-follow-ups)
    - 6.8 [Reports](#68-reports)
    - 6.9 [My Profile](#69-my-profile)
    - 6.10 [ERP / API Integration](#610-erp--api-integration)
    - 6.11 [Print view](#611-print-view)
    - 6.12 [PDF](#612-pdf)
    - 6.13 [Public customer link](#613-public-customer-link)
7. [JSON endpoints](#7-json-endpoints)
8. [Audit log events](#8-audit-log-events)
9. [Known gaps and bugs](#9-known-gaps-and-bugs)
10. [Files, tests and commands](#10-files-tests-and-commands)
11. [Roadmap: Manage Quotation v3 plan (not built)](#11-roadmap-manage-quotation-v3-plan-not-built)

---

## 1. Overview

The Sales Executive module is where a salesman builds quotations for customers, sends them for approval, shares them, and tracks follow-ups. It is one of three role modules in a single Laravel 13 + Inertia v3 + React 19 + TypeScript + Tailwind v4 app on SQLite.

| Item              | Value                                                                                            |
| ----------------- | ------------------------------------------------------------------------------------------------ |
| URL prefix        | `/sales-executive` (plus public `/q/{token}`)                                                    |
| Routes            | 41 under `sales-executive`, 3 public under `q/`                                                  |
| Route file        | `routes/sales-executive.php`                                                                     |
| Controllers       | `app/Http/Controllers/SalesExecutive/` (9 live + 1 dead)                                         |
| Business logic    | `app/Actions/SalesExecutive/`                                                                    |
| Pages             | `resources/js/pages/sales-executive/`, `pages/print/quotation.tsx`, `pages/public/quotation.tsx` |
| Shared components | `resources/js/components/sales-executive/`                                                       |
| Layout            | `resources/js/layouts/sales-executive/sales-executive-layout.tsx`                                |
| Tests             | `tests/Feature/SalesExecutiveTest.php` (46 tests)                                                |

**Core rules, true on every page:**

1. **Everything is department-scoped.** The department always comes from the logged-in user's active Sales Executive membership. A department id from the browser is never trusted.
2. **The server recomputes all money.** Prices, tax and discount limits come from the department's own product catalog.
3. **Saved quotations are snapshots.** Customer details and item name, price and tax are copied in when the quotation is saved. Editing a customer or product later never changes an old quotation.
4. **Status changes only through `QuotationWorkflow`.** Only drafts can be edited or deleted.
5. **A record from another department returns 404**, so its existence is never revealed.

Current local data: 4 departments, 12 customers, 20 products (all USD), 4 quotations (3 draft, 1 pending approval).

---

## 2. Access and security

### 2.1 Route groups

| Group    | Middleware                                                      | Contains                                                  |
| -------- | --------------------------------------------------------------- | --------------------------------------------------------- |
| Main     | `auth`, `verified`, `sales_executive`, `department_operational` | Every Sales Executive page and action                     |
| Approval | `auth`, `verified`, `department_operational` (no role gate)     | `approve`, `reject`, so a Department Admin can approve    |
| Public   | `throttle:60,1` (page), `throttle:30,1` (PDFs)                  | `/q/{token}`, `/q/{token}/pdf`, `/q/{token}/pdf/download` |

### 2.2 How a request is authorised

Every controller goes through `SalesExecutiveContext` (`app/Actions/SalesExecutive/SalesExecutiveContext.php`):

- `membership()` finds the user's **lowest-id** active Sales Executive membership in an active department, or returns 403.
- `can(permission, feature)` / `authorize(...)` call `FeatureEntitlementService::can()`, which checks in this order: user active → active membership → department operational → department feature → employee override (can only remove access) → role permission.
- `featureEnabled(feature)` checks the feature without a permission.
- `canApprove(user, department)` checks `department_admin.quotations.approve`.

Gated actions are checked twice: `context->authorize(...)` in the controller **and** `feature_enabled:<FEATURE>` on the route.

### 2.3 Permissions

From `SalesExecutivePermissions`:

| Permission                               | Used by                                                             |
| ---------------------------------------- | ------------------------------------------------------------------- |
| `sales_executive.dashboard.view`         | Dashboard, My Profile                                               |
| `sales_executive.quotations.view`        | Detail, print, PDF                                                  |
| `sales_executive.quotations.create`      | Create, duplicate                                                   |
| `sales_executive.quotations.update`      | Edit, delete, submit, send, accept, reopen, follow-up status change |
| `sales_executive.customers.view`         | Customers page, customer search                                     |
| `sales_executive.customers.create`       | New customer                                                        |
| `sales_executive.customers.update`       | Edit customer                                                       |
| `sales_executive.customers.import`       | CSV import                                                          |
| `sales_executive.customers.export`       | CSV export                                                          |
| `sales_executive.products.view`          | Products page, product search                                       |
| `sales_executive.follow_ups.view`        | Follow-ups page                                                     |
| `sales_executive.follow_ups.update`      | Record / complete follow-up                                         |
| `sales_executive.reports.view`           | Reports page                                                        |
| `sales_executive.reports.export`         | Reports CSV                                                         |
| `sales_executive.quotation_links.manage` | Generate / revoke secure links                                      |
| `sales_executive.integrations.erp`       | ERP page and sync                                                   |
| `department_admin.quotations.approve`    | Approve / reject (held by the Department Admin role)                |

### 2.4 Feature switches

| Feature key                 | Default | Gates                                                     |
| --------------------------- | ------- | --------------------------------------------------------- |
| `MANUAL_QUOTATION_CREATION` | **ON**  | Create, edit, duplicate quotations                        |
| `SECURE_QUOTATION_LINKS`    | OFF     | Generate / revoke links, "Generate quotation link" button |
| `CSV_IMPORT`                | OFF     | Customer import                                           |
| `CSV_EXPORT`                | OFF     | Customer export, report export                            |
| `ERP_API_INTEGRATION`       | OFF     | ERP page and sync                                         |

"Default" means the value when the department has no entitlement row. `departments.status` decides if a department is operational; a deactivated department blocks every page and every public link.

---

## 3. Data model

| Table                          | Key columns                                                                                                                                                                                                                                                                                                                                  | Notes                                                                                     |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `customers`                    | department_id, name, email, phone, company, contact_person, billing_address, tax_number, country, state, city, postal_code, created_by                                                                                                                                                                                                       | Shared by every salesman in the department. No archive or delete.                         |
| `products`                     | department_id, name, sku, description, category, specifications, unit_price, currency, unit, tax_rate, max_discount_percent, status (`active` / `inactive`)                                                                                                                                                                                  | Read-only in the app. Filled by seeders only.                                             |
| `quotations`                   | department_id, customer_id, 11 `customer_*` snapshot columns, created_by, assigned_to, quotation_number, title, status, currency, issue_date, valid_until, subtotal, discount_total, additional_charges_total, additional_tax_total, tax_total, total, notes, terms, payment_terms, delivery_terms, warranty_terms, approved_at, accepted_at | Numbers look like `QTN-20261209-GAJVEP` (date + 6 random capitals, retried until unique). |
| `quotation_items`              | quotation_id, product_id, name, sku, description, specifications, currency, unit, unit_price, quantity, discount_percent, tax_rate, line_subtotal, line_discount, line_tax, line_total                                                                                                                                                       | Snapshot of the product at save time. Rebuilt on every save.                              |
| `quotation_additional_charges` | quotation_id, department_id, name, description, amount, tax_treatment (`taxable` / `non_taxable`), tax_rate, line_tax, sort_order                                                                                                                                                                                                            | Rebuilt on every save.                                                                    |
| `quotation_links`              | quotation_id, token (SHA-256 hash), expires_at, revoked_at, created_by                                                                                                                                                                                                                                                                       | Plain token shown once. Expires after 15 days (`QuotationLink::EXPIRY_DAYS`).             |
| `quotation_view_logs`          | quotation_id, quotation_link_id, department_id, action (`viewed` / `pdf_viewed` / `pdf_downloaded`), ip_address, user_agent                                                                                                                                                                                                                  | One row per public view.                                                                  |
| `quotation_follow_ups`         | quotation_id, department_id, user_id, note, follow_up_at, status (`pending` / `completed`)                                                                                                                                                                                                                                                   | Always tied to a quotation.                                                               |

### Money rules (`QuotationCalculator`)

| Rule                    | Value                                                                                                            |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Lines per quotation     | 1 to 50                                                                                                          |
| Quantity                | whole number, 1 to 100,000                                                                                       |
| Discount per line       | 0 to `min(product.max_discount_percent, 25)` %                                                                   |
| Unit price and tax rate | always the product's, never the browser's                                                                        |
| Additional charges      | at most 20; amount 0 to 1,000,000; tax 0–100 % only when taxable                                                 |
| Line maths              | subtotal = price × qty; discount = subtotal × disc%; tax = (subtotal − discount) × tax%; all rounded to 2 places |
| Grand total             | item totals + charge amounts + charge tax                                                                        |

From the browser, `QuotationController::normalizeItems()` keeps only `product_id`, `quantity` and `discount_percent`. Everything else in the line is discarded.

---

## 4. Quotation lifecycle

```
                ┌──────── reject (approver) ────────┐
                │                                   v
draft ──submit──> pending_approval ──approve──> approved ──mark sent──> sent ──mark accepted──> accepted
  ^                                                 ^
  │                                                 │
  └──── reopen ──── rejected ──── approve ──────────┘
```

| Transition                  | Method    | Who                                              | Where in the UI                                           |
| --------------------------- | --------- | ------------------------------------------------ | --------------------------------------------------------- |
| draft → pending_approval    | `submit`  | Salesman (`quotations.update`)                   | Form "Submit for approval", Detail page, Follow-up dialog |
| pending_approval → approved | `approve` | Approver (`department_admin.quotations.approve`) | Detail page                                               |
| rejected → approved         | `approve` | Approver                                         | Detail page                                               |
| pending_approval → rejected | `reject`  | Approver; optional reason (max 500)              | Detail page                                               |
| rejected → draft            | `reopen`  | Salesman                                         | Detail page "Reopen as draft"                             |
| approved → sent             | `send`    | Salesman                                         | Detail page "Mark as sent", Follow-up dialog              |
| sent → accepted             | `accept`  | Salesman                                         | Detail page "Mark accepted", Follow-up dialog             |

- An invalid move returns a validation error: "This quotation cannot move from X to Y."
- `approve` sets `approved_at`; `accept` sets `accepted_at`.
- **Only drafts** can be edited or deleted (403 otherwise).
- "Mark as sent" only changes the status. **No email is sent anywhere in the module.**

Status labels: Draft, Pending Approval, Approved, Rejected, Sent to Customer, Accepted.

---

## 5. Navigation

Sidebar (`sales-executive-layout.tsx`), in order:

| Item                 | URL                                  |
| -------------------- | ------------------------------------ |
| Dashboard            | `/sales-executive`                   |
| Create New Quotation | `/sales-executive/quotations/create` |
| Customers            | `/sales-executive/customers`         |
| Products & Services  | `/sales-executive/products`          |
| Follow-ups           | `/sales-executive/follow-ups`        |
| Reports              | `/sales-executive/reports`           |
| My Profile           | `/sales-executive/profile`           |

The header user menu links to My Profile and `/settings/security`. The ERP page is **not** in the sidebar; it is reachable only by URL.

There is **no quotations list page**: `/sales-executive/quotations` does not exist. The list lives on the Dashboard.

URLs are hard-coded strings in the pages (`form.post('/sales-executive/quotations')`). The Wayfinder helpers that the build generates are not used, so renaming a route will not fail the build.

---

## 6. Pages

Every page uses the Sales Executive layout, white cards (`rounded-2xl border-slate-200 bg-white shadow-sm`), blue-600 primary buttons and the shadcn components in `@/components/ui`. Success messages come back as flash toasts.

### 6.1 Dashboard

|            |                                                            |
| ---------- | ---------------------------------------------------------- |
| URL        | `GET /sales-executive` (also `/sales-executive/dashboard`) |
| Controller | `DashboardController` (invokable)                          |
| Page       | `pages/sales-executive/dashboard.tsx`                      |
| Permission | `dashboard.view`                                           |

**Purpose:** the salesman's home page and the only list of quotations.

**Sections, top to bottom:**

1. **Heading:** "Welcome back, {first name}", department name and code. "Create New Quotation" button if the user may create.
2. **Eight stat cards:** Total Quotations, Draft, Pending Approval, Approved, Rejected, Sent to Customers, Accepted, Total Quotation Value (with accepted value as a hint). All counts cover the **whole department**, not only this salesman.
3. **Monthly Quotation Trends:** chart of created and accepted quotations over the last 6 months, with a conversion-rate badge (accepted ÷ total).
4. **Status Distribution:** one bar per status.
5. **Recent Quotations:**
    - Filters: search (number, customer name or email), status, from date, to date (on issue date).
    - Table: Number, Customer (name and email), Date, Amount, Status, Actions.
    - Row actions: **View**; **Edit** and **Delete** (drafts only, Delete asks first); **PDF** (opens the print view in a new tab); **Duplicate** (asks first).
    - 10 per page, page parameter `quotation_page`.

**Notes:** amounts use `formatCurrency()`, which always shows USD. The page also receives memberships, recent audit activity and feature flags that it does not display.

---

### 6.2 Create New Quotation

|            |                                                                                                               |
| ---------- | ------------------------------------------------------------------------------------------------------------- |
| URL        | `GET /sales-executive/quotations/create`, saves with `POST /sales-executive/quotations`                       |
| Controller | `QuotationController@create`, `@store`                                                                        |
| Page       | `pages/sales-executive/quotations/create.tsx` → `components/sales-executive/quotation-form.tsx` (1,989 lines) |
| Permission | `quotations.create` + feature `MANUAL_QUOTATION_CREATION`                                                     |

**Layout:** two columns on wide screens (form on the left, sticky Summary on the right).

**Cards:**

1. **Quotation details**
    - Quotation title (optional, max 160).
    - **Customer search:** three boxes (Company Name, Email Address, Phone Number). Search by any one. Results appear after a 300 ms pause, up to 12. Phone search ignores formatting and matches by trailing digits; a full international number matches exactly. Picking a result shows a "Selected customer" box with a Clear button.
    - "No matching customers found" offers **Create new customer**.
    - **New customer** dialog: name, company, contact person, email, phone, GST / tax number, billing address, country, state, city, postal code. Saved straight away and selected.
    - Issue date (default today), Valid until (optional, default today + 14 days, not before issue date).
    - Assigned Sales Executive (any active member of the department; default the current user).
    - Currency: USD, EUR, GBP, AED, SAR, INR, PKR (default from platform settings).
2. **Products & services**
    - One row per line: product search (by name, code, category or description; 250 ms pause), Quantity, Discount %.
    - Under each line: description, specifications, unit price per unit, tax %, maximum discount, and line total.
    - "Add item" (up to 50), "Remove" per line.
    - If the department has no active products, a warning says quotations cannot be made.
3. **Additional charges:** "Add charge" (up to 20). Each has name, amount, description, tax treatment (Non-taxable / Taxable) and tax rate.
4. **Notes & terms:** Payment terms, Delivery terms, Warranty terms, Notes, Terms & conditions (free text).
5. **Summary (right, sticky):** Subtotal, Item discounts, Additional charges, Additional tax, Tax, Grand total. Labelled as a preview: the server recalculates on save.

**Buttons (in Summary):**

| Button                  | Does                                                                       |
| ----------------------- | -------------------------------------------------------------------------- |
| Save draft              | Saves as `draft`                                                           |
| Generate quotation link | Saves, then creates a 15-day secure link (shown only if links are allowed) |
| Submit for approval     | Saves, then moves to `pending_approval`                                    |
| Cancel                  | Back to the dashboard                                                      |

After saving, the user lands on the Quotation Detail page. Server validation errors appear under the matching field.

**Server checks on save:** customer belongs to the department; assignee is an active member of the department; every product is active and in the department; discount within the product's cap; at least one line.

---

### 6.3 Edit Quotation

|            |                                                                                                |
| ---------- | ---------------------------------------------------------------------------------------------- |
| URL        | `GET /sales-executive/quotations/{id}/edit`, saves with `PUT /sales-executive/quotations/{id}` |
| Controller | `QuotationController@edit`, `@update`                                                          |
| Page       | `pages/sales-executive/quotations/edit.tsx` → same `quotation-form.tsx`                        |
| Permission | `quotations.update` + `MANUAL_QUOTATION_CREATION`                                              |

Same form as Create, pre-filled, titled "Edit {number}". **Drafts only** (403 otherwise). Saving rebuilds every line and charge from the current catalog, refreshes the customer snapshot, and can also submit or generate a link in the same step.

---

### 6.4 Quotation Detail

|            |                                             |
| ---------- | ------------------------------------------- |
| URL        | `GET /sales-executive/quotations/{id}`      |
| Controller | `QuotationController@show`                  |
| Page       | `pages/sales-executive/quotations/show.tsx` |
| Permission | `quotations.view`                           |

**Purpose:** read-only view of one quotation and the place where every status action happens.

**Header:** "Back to dashboard", number, title, status badge, then action buttons shown only when allowed:

| Button                  | Shown when                                 | Does                                                    |
| ----------------------- | ------------------------------------------ | ------------------------------------------------------- |
| Edit                    | draft                                      | Opens Edit                                              |
| Print                   | always                                     | Opens print view in a new tab                           |
| View PDF / Download PDF | always                                     | Server PDF inline / as a file                           |
| Submit for approval     | draft                                      | → pending_approval                                      |
| Approve                 | approver, and pending_approval or rejected | → approved                                              |
| Reject                  | approver, and pending_approval             | Asks for an optional reason (browser prompt) → rejected |
| Mark as sent            | approved                                   | → sent                                                  |
| Mark accepted           | sent                                       | → accepted                                              |
| Reopen as draft         | rejected                                   | → draft                                                 |
| Delete                  | draft                                      | Asks first, then deletes and returns to the dashboard   |

**Main column:**

- **Line items:** item, unit price, quantity, discount, tax, total (from the snapshot).
- **Additional charges:** name, description, "Taxable at X%", amount including tax.
- **Term cards:** Payment terms, Delivery terms, Warranty terms, Terms & conditions, Notes ("Not recorded." when empty).

**Side column:**

- **Customer:** the snapshot details.
- **Totals:** Subtotal, Item discounts, Additional charges, Additional charges tax, Tax, Grand total.
- **Secure link** (if links are allowed): "Generate secure link". A new link's URL appears once with a Copy button. The list shows each link's created and expiry dates, state, and **Revoke**.
- **Follow-ups:** this quotation's follow-ups, with "Open queue" to the Follow-ups page.
- **Duplicate as new draft:** copies the quotation into a new draft (today's date, valid 14 days, assigned to the current user) and opens its Edit page.

---

### 6.5 Customers

|            |                                                                        |
| ---------- | ---------------------------------------------------------------------- |
| URL        | `GET /sales-executive/customers`                                       |
| Controller | `CustomerController@index`, `@store`, `@update`, `@import`, `@export`  |
| Page       | `pages/sales-executive/customers/index.tsx`                            |
| Permission | `customers.view` (+ create / update / import / export for the buttons) |

**Purpose:** the department's shared customer directory.

**Sections:**

1. **Heading buttons:** Export CSV (`CSV_EXPORT`), Import CSV (`CSV_IMPORT`), New customer.
2. **All customers:**
    - Search across name, email, phone, company, contact person and tax number. Search / Reset.
    - Table: Name, Contact, Company, Quotations (count), Total value, Last activity (last quotation, or last update), Actions.
    - Row actions: **Quote** (link to Create New Quotation with `?customer=id`), **Edit**.
    - 15 per page, sorted by name. Empty state offers "New customer".
3. **New / Edit customer dialog:** Name (required), Email, Phone, Company. (The server accepts all 11 customer fields; this dialog shows 4. The dialog inside the quotation form shows all 11.)
4. **Import customers from CSV dialog:** one CSV file.

**Rules:**

| Area       | Rule                                                                                                                                                                                                                                                      |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Name       | required, max 255                                                                                                                                                                                                                                         |
| Email      | optional, valid, stored lowercase                                                                                                                                                                                                                         |
| Phone      | optional, max 32, any format                                                                                                                                                                                                                              |
| CSV import | `.csv` or `.txt`, max 2 MB, max 1,000 rows, header must include `name`; reads only name, email, phone, company; refuses an email that already exists in the department or twice in the file; all rows or nothing; shows up to 20 errors with line numbers |
| CSV export | name, company, contact_person, email, phone, billing_address, tax_number, country, state, city, postal_code, quotations, created_at                                                                                                                       |

No delete or archive exists.

---

### 6.6 Products & Services

|            |                                            |
| ---------- | ------------------------------------------ |
| URL        | `GET /sales-executive/products`            |
| Controller | `ProductController@index`                  |
| Page       | `pages/sales-executive/products/index.tsx` |
| Permission | `products.view`                            |

**Purpose:** read-only view of the department catalog that quotations draw from.

- Filters: search (name, SKU, description, category, specifications), availability (All items / Active / Inactive).
- Table: Product / service, SKU, Unit price, Tax, Availability.
- 15 per page, sorted by name.

**Nobody can add or edit products in the app.** `canManagePricing` is always false. The catalog comes from seeders.

---

### 6.7 Follow-ups

|            |                                                                                         |
| ---------- | --------------------------------------------------------------------------------------- |
| URL        | `GET /sales-executive/follow-ups`; `POST /follow-ups`; `POST /follow-ups/{id}/complete` |
| Controller | `FollowUpController`                                                                    |
| Page       | `pages/sales-executive/follow-ups/index.tsx`                                            |
| Permission | `follow_ups.view`; `follow_ups.update` to record; `quotations.update` to change status  |

**Purpose:** a queue of quotations waiting for approval or a customer reply.

**Follow-up queue:**

- Shows quotations in Pending approval, Approved or Sent.
- Filters: search (number, customer name or email), status (All open statuses / Pending approval / Approved / Sent to customer), "Overdue only", Search.
- Table: Quotation, Customer, Amount, Status, Valid until (red "Overdue" badge when past and not accepted or rejected), Latest follow-up (note and date, or "No follow-up yet"), Actions.
- Row actions: **View**, **Record**, **Done** (marks the latest follow-up completed).
- Sorted by valid-until date. 15 per page.

**Record follow-up dialog:** Note (required, max 2,000), Follow-up date (required), and an optional status change: Keep current status / Submit for approval / Mark as sent / Mark as accepted. The status change goes through `QuotationWorkflow`.

---

### 6.8 Reports

|            |                                                                                   |
| ---------- | --------------------------------------------------------------------------------- |
| URL        | `GET /sales-executive/reports`; CSV at `GET /reports/export` (also `GET /export`) |
| Controller | `ReportController`                                                                |
| Page       | `pages/sales-executive/reports/index.tsx`                                         |
| Permission | `reports.view`; export needs `reports.export` + `CSV_EXPORT`                      |

**Sections:**

1. **Heading:** Export CSV (uses the same filters).
2. **Filters:** From, To (issue date), Status. Apply / Reset.
3. **Four stat cards:** Quotations, Total value, Accepted, Conversion rate.
4. **Monthly trend (last six months):** created and accepted bars per month.
5. **Status breakdown.**
6. **Top customers:** top 5 by value; Customer, Quotes, Accepted, Value.
7. **Sales performance:** top 10 creators by value; Executive, Quotes, Value.

**CSV columns:** quotation_number, customer, customer_email, status, issue_date, valid_until, total, accepted_at.

All figures cover the whole department.

---

### 6.9 My Profile

|            |                                                                |
| ---------- | -------------------------------------------------------------- |
| URL        | `GET /sales-executive/profile`, `PUT /sales-executive/profile` |
| Controller | `ProfileController`                                            |
| Page       | `pages/sales-executive/profile/index.tsx`                      |
| Permission | `dashboard.view`                                               |

**Cards:**

1. **Personal details:** Name and Email, the only editable fields. Changing the email clears email verification.
2. **Account & access:** account status, role, department, membership, department status, member since.
3. **Your numbers:** quotations this user created, and how many were accepted.
4. **Security:** links to Change password (`/settings/security`) and Account settings (`/settings/profile`).

There is no company, designation, phone, signature or default-terms profile. Company details on quotations come from the Super Admin's platform settings (`CompanyProfile`).

---

### 6.10 ERP / API Integration

|            |                                                                        |
| ---------- | ---------------------------------------------------------------------- |
| URL        | `GET /sales-executive/integrations/erp`, `POST /integrations/erp/sync` |
| Controller | `IntegrationController`                                                |
| Page       | `pages/sales-executive/integrations/erp.tsx`                           |
| Permission | `integrations.erp` + `ERP_API_INTEGRATION`                             |

A placeholder. It honestly reports Feature enabled = yes, Configured = no, Connected = no, and the last sync attempt. **Attempt sync** records a failed audit entry and shows an error toast. No ERP connection exists. Not linked from the sidebar.

---

### 6.11 Print view

|            |                                              |
| ---------- | -------------------------------------------- |
| URL        | `GET /sales-executive/quotations/{id}/print` |
| Page       | `pages/print/quotation.tsx`                  |
| Permission | `quotations.view`                            |

A printable A4-style page: company header, "QUOTATION", "Prepared for" customer block, item table (Product / service, Unit price, Qty, Disc., Tax, Line total), totals, additional charges table, term blocks and notes. Opens the browser print dialog automatically after 350 ms. Has "Back to dashboard" and "Print" buttons that are hidden when printing.

---

### 6.12 PDF

|          |                                                                                 |
| -------- | ------------------------------------------------------------------------------- |
| URL      | `GET /quotations/{id}/pdf` (inline), `GET /quotations/{id}/pdf/download` (file) |
| Renderer | `QuotationPdfRenderer` (dompdf, A4, DejaVu Sans, remote files off)              |
| Template | `resources/views/pdf/quotation.blade.php`                                       |

Same content as the print view. Uses the saved totals and never recalculates. File name `quotation-{number}.pdf`. Sent with `no-store` caching. Viewing and downloading are audited.

---

### 6.13 Public customer link

|            |                                                                          |
| ---------- | ------------------------------------------------------------------------ |
| URL        | `GET /q/{token}`, `/q/{token}/pdf`, `/q/{token}/pdf/download` (no login) |
| Controller | `PublicQuotationController`                                              |
| Page       | `pages/public/quotation.tsx`                                             |

What the customer sees when given a secure link: company and department, quotation number, "This link expires on {date}", **Download PDF** and **View / print** buttons, then the same quotation document (customer, items, totals, charges, terms, notes, assigned salesman's name).

**Rules:**

- The token is hashed and looked up by its hash.
- An unknown, expired or revoked token returns **404** ("invalid or has expired").
- A link whose department is deactivated returns 404; the link row is kept.
- Every view, PDF view and download writes a `quotation_view_logs` row and an audit entry.
- Rate limits: 60 page views and 30 PDF requests per minute.
- The public payload has no internal ids.

> **The quotation document exists in three separate designs:** the print page, the public page and the PDF Blade view. They share no code. A change to how a quotation looks must be made in all three.

---

## 7. JSON endpoints

Used by the search boxes in the quotation form. All are department-scoped.

| Endpoint                                                             | Permission         | Returns                                    |
| -------------------------------------------------------------------- | ------------------ | ------------------------------------------ |
| `GET customers/search?company_name=&email=&phone=&search=&per_page=` | `customers.view`   | Up to 20 customers + paging meta           |
| `GET customers/{id}/json`                                            | `customers.view`   | One customer                               |
| `POST customers/json`                                                | `customers.create` | The new customer (201)                     |
| `GET products/search?search=&per_page=`                              | `products.view`    | Up to 20 **active** products + paging meta |
| `GET products/{id}/json`                                             | `products.view`    | One active product, else 404               |

---

## 8. Audit log events

Recorded through `RecordAuditLog` with the user, department and IP.

| Area       | Events                                                                                                                                        |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Customers  | `customer.created`, `customer.updated`, `customer.imported`                                                                                   |
| Quotations | `quotation.created`, `quotation.draft_saved`, `quotation.updated`, `quotation.deleted`, `quotation.duplicated`                                |
| Status     | `quotation.submitted`, `quotation.approved`, `quotation.rejected` (with reason), `quotation.sent`, `quotation.accepted`, `quotation.reopened` |
| Documents  | `quotation.pdf_viewed`, `quotation.pdf_downloaded`, `quotation.viewed` (public)                                                               |
| Links      | `quotation.link_generated`, `quotation.link_revoked`                                                                                          |
| Follow-ups | `quotation.follow_up_recorded`, `quotation.follow_up_completed`                                                                               |
| Profile    | `sales_executive.profile_updated`                                                                                                             |
| ERP        | `integration.erp.sync_attempted` (always a failure)                                                                                           |

---

## 9. Known gaps and bugs

Found while verifying this document. None are fixed yet.

| #   | Where                     | Problem                                                                                                                                                                                                                                                            |
| --- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Customers → Quote         | The link adds `?customer={id}`, but the Create page ignores it. The customer is not pre-selected.                                                                                                                                                                  |
| 2   | Currency                  | The quotation currency is a free choice (7 codes), but product prices are stored in their own currency (all USD) and never converted. Choosing INR shows USD numbers labelled INR. `QuotationCalculator` also does not check that all products share one currency. |
| 3   | Dashboard amounts         | `formatCurrency()` always shows USD. `formatMoney(value, currency)` exists and should be used.                                                                                                                                                                     |
| 4   | Dashboard "PDF"           | Opens the print view, not the server PDF.                                                                                                                                                                                                                          |
| 5   | Follow-ups "Overdue only" | Widens the list instead of narrowing it: it adds overdue drafts to the open quotations rather than showing only overdue ones.                                                                                                                                      |
| 6   | Approval                  | An approver can approve a quotation they created. A rejected quotation can be approved directly without reopening.                                                                                                                                                 |
| 7   | Reject reason             | Stored only in the audit log; not shown on the quotation.                                                                                                                                                                                                          |
| 8   | Email                     | Nothing is emailed. "Mark as sent" only changes status. `MAIL_MAILER=log`.                                                                                                                                                                                         |
| 9   | Expired link              | Shows a plain 404 rather than a friendly "link expired" page.                                                                                                                                                                                                      |
| 10  | Customers dialog          | Collects only 4 of the 11 customer fields; CSV import reads only 4 columns.                                                                                                                                                                                        |
| 11  | Customer phone            | Optional, no format check, no duplicate check.                                                                                                                                                                                                                     |
| 12  | Products                  | No way to add or edit products anywhere in the app.                                                                                                                                                                                                                |
| 13  | Duplicate                 | Copies the old totals; they are recalculated only when the new draft is saved.                                                                                                                                                                                     |
| 14  | ERP page                  | Not linked from the sidebar. "Last sync attempt" reads all departments' audit logs, not only this department's.                                                                                                                                                    |
| 15  | Which department          | A user in several departments always acts in the lowest-id one; there is no switcher. The demo Sales Executive lands in department 3.                                                                                                                              |
| 16  | Dead code                 | `SalesExecutiveController.php` has no route and an incorrect docblock. Do not copy it.                                                                                                                                                                             |

---

## 10. Files, tests and commands

### Backend

| File                                                      | Job                                                                               |
| --------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `routes/sales-executive.php`                              | All routes                                                                        |
| `Http/Controllers/SalesExecutive/DashboardController.php` | Dashboard                                                                         |
| `.../QuotationController.php` (1,004 lines)               | Create, edit, show, delete, status, duplicate, print, PDF, links, approve, reject |
| `.../CustomerController.php`                              | Customers page, search, CSV                                                       |
| `.../ProductController.php`                               | Catalog page and search                                                           |
| `.../FollowUpController.php`                              | Follow-ups                                                                        |
| `.../ReportController.php`                                | Reports and CSV                                                                   |
| `.../ProfileController.php`                               | My Profile                                                                        |
| `.../IntegrationController.php`                           | ERP placeholder                                                                   |
| `.../PublicQuotationController.php`                       | Public link                                                                       |
| `Actions/SalesExecutive/SalesExecutiveContext.php`        | Department and permission checks                                                  |
| `Actions/SalesExecutive/SalesExecutivePermissions.php`    | Permission list                                                                   |
| `Actions/SalesExecutive/QuotationCalculator.php`          | All money                                                                         |
| `Actions/SalesExecutive/QuotationWorkflow.php`            | All status changes                                                                |
| `Actions/SalesExecutive/QuotationPdfRenderer.php`         | PDF                                                                               |
| `Actions/SalesExecutive/CompanyProfile.php`               | Company details from platform settings                                            |
| `Support/Feature.php`                                     | Feature keys                                                                      |

### Frontend

| File                                                                               | Job                                                      |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `components/sales-executive/quotation-form.tsx`                                    | Create / Edit form, customer search, new customer dialog |
| `components/sales-executive/stat-card.tsx`, `status-badge.tsx`, `trends-chart.tsx` | Dashboard and reports widgets                            |
| `components/sales-executive/page-heading.tsx`, `pagination.tsx`, `empty-state.tsx` | Page chrome                                              |
| `lib/format.ts`                                                                    | `formatCurrency` (USD only), `formatMoney`               |

UI changes must follow `.ai/rules/frontend-ui-theme.md`, reuse `@/components/ui`, and add no new packages without approval.

### Tests and commands

```bash
php artisan test --compact tests/Feature/SalesExecutiveTest.php   # core tests of this module
composer test                                                      # Pint + PHPStan level 7 + all tests
composer ci:check                                                  # what CI runs
vendor/bin/pint --dirty --format agent                             # format changed PHP
npm.cmd run types:check; npm.cmd run check; npm.cmd run build      # frontend checks (Windows)
```

Baseline on 2026-12-15: **417 tests, 415 passed, 2 skipped** (the 2 skips are Fortify 2FA). There is no frontend test runner.

Demo data: `SalesExecutiveDemoDataSeeder` puts the same customers and USD laser products into every department.

---

## 11. Roadmap: Manage Quotation v3 plan (not built)

From _Manage Quotation: Feature Plan, Version 3_ (PDF), planned on 2026-12-06. **Nothing below exists in the code.** No phase starts without approval.

### 11.1 What it adds

1. **Manage Quotation** page with four tabs: My Profile (company, designation, phone, GST, industry, signature, default terms), Customers (moved here, plus notes and archive), Items and Fields (field and value library with keywords, item builder, saved items and templates), Layouts (sections, column choice, default, preview).
2. **Create New Quotation rebuilt:** live preview, Change layout, custom lines, auto-save, revisions (Rev 1, Rev 2), checks panel, locked statuses, quick paste box, approval and customer email, email history.
3. **Leads** page: saved customer requirements with status New / Draft / Complete / Follow-up / Won / Lost.
4. **One shared quotation document** drawn by preview, print, public link and PDF.

### 11.2 Decisions

| #   | Decision                   | Answer                                                                                                                                       | Status      |
| --- | -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| D1  | Who sets line prices?      | Hybrid: catalog lines keep server prices and caps; custom lines take the salesman's price, discount and GST 0–100 %; approval is the control | **Decided** |
| D2  | Who sees a customer?       | Department-wide, as today                                                                                                                    | **Decided** |
| D3  | Who approves?              | Logged-in department approvers only; email links to the quotation                                                                            | **Decided** |
| D4  | Library and layout sharing | Within the department                                                                                                                        | **Decided** |
| D5  | Feature switches           | Use `MANUAL_QUOTATION_CREATION`; new `QUOTATION_EMAIL` (default OFF)                                                                         | Recommended |
| D6  | Statuses                   | Keep stored statuses; Return with comment → draft; Edit on sent creates a revision                                                           | Recommended |
| D7  | Duplicate quotation        | Remove (keep Duplicate line)                                                                                                                 | Recommended |
| D8  | Company details            | Per-salesman profile, pre-filled from platform settings                                                                                      | Recommended |
| D9  | Sidebar                    | Dashboard, Create, Manage Quotation, Leads, Follow-ups, Reports, My Profile                                                                  | Recommended |
| D10 | Build order                | Data and APIs first, then Create, then Manage Quotation screens                                                                              | Recommended |
| D11 | Hand-typed customers       | Saved to Customers on first save; phone match reuses an existing one                                                                         | Recommended |
| D12 | Discount and GST           | Per line, with "apply to all"                                                                                                                | Recommended |
| D13 | Self-approval              | Not allowed                                                                                                                                  | Recommended |

### 11.3 Build phases

| Phase | Builds                                                                             |
| ----- | ---------------------------------------------------------------------------------- |
| 0     | Backup, migrations (10 new tables, new nullable columns), permissions, seed fields |
| 1     | Profile, library, saved items, layouts, search ranking; JSON routes                |
| 2     | Create New Quotation rebuild with shared document and preview                      |
| 3     | Manage Quotation screens                                                           |
| 4     | Approval email, return with comment, send to customer, revisions                   |
| 5     | Quick paste                                                                        |
| 6     | Leads                                                                              |

### 11.4 Still open

- D5 to D13 to be accepted or changed.
- SMTP details (without them email goes to the log file).
- Starting fields and values for each department.
- Industry: free text or a fixed list.
- Signature shown on the customer link and PDF by default or not.
- Whether the business is India-only (GST, rupees); today the default is USD.

A separate prototype for importing items and pictures is described in `MVP1sale_exceutive/newquotation.md` (decisions N1–N13).

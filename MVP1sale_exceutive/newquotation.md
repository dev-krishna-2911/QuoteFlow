# New quotation: the MVP1 Sales Executive prototype, page by page

**Status:** describes the prototype in `MVP1sale_exceutive/` as it is on 9 December 2026.
**Purpose:** a complete reference for moving the prototype into the real Sales Executive module (`/sales-executive`, Laravel + Inertia + React). Each page has its own section. Pick the pages to build in the [selection table](#2-choose-what-to-build).
**Related files:**

- `README.md`: how to run and try the prototype.
- `add item.md`: the full plan for Items (decisions A1–A14).
- `../sales_exceutive.md`: what the real module does today.
- `samples/README.md`: test files and step-by-step tests.

Nothing in the prototype touches the real app. The prototype is plain HTML, CSS and JavaScript, keeps everything in the browser's `localStorage`, and has no server, login, email or database.

---

## Contents

1. [How to read this document](#1-how-to-read-this-document)
2. [Choose what to build](#2-choose-what-to-build)
3. [Rules that hold on every page](#3-rules-that-hold-on-every-page)
4. [P1 · App shell: sidebar, top bar, routes](#p1--app-shell-sidebar-top-bar-routes)
5. [P2 · Dashboard](#p2--dashboard)
6. [P3 · Create / Edit Quotation](#p3--create--edit-quotation)
7. [P4 · Approval and the quotation lifecycle](#p4--approval-and-the-quotation-lifecycle)
8. [P5 · Manage Quotation → My Profile](#p5--manage-quotation--my-profile)
9. [P6 · Manage Quotation → Customers](#p6--manage-quotation--customers)
10. [P7 · Manage Quotation → Items](#p7--manage-quotation--items)
11. [P8 · Manage Quotation → Layouts](#p8--manage-quotation--layouts)
12. [P9 · Leads](#p9--leads)
13. [P10 · Follow-ups](#p10--follow-ups)
14. [P11 · Reports](#p11--reports)
15. [P12 · My Profile (login account)](#p12--my-profile-login-account)
16. [P13 · Public customer link](#p13--public-customer-link)
17. [P14 · Print, View PDF and Download](#p14--print-view-pdf-and-download)
18. [E1–E6 · Shared engines used by several pages](#e1e6--shared-engines-used-by-several-pages)
19. [Decisions](#decisions)
20. [What the prototype only simulates](#what-the-prototype-only-simulates)
21. [Still open for the real app](#still-open-for-the-real-app)
22. [Tests run on the prototype](#tests-run-on-the-prototype)
23. [Prototype files](#prototype-files)

---

## 1. How to read this document

Every page section has the same parts:

| Part                         | What it says                                                                                                        |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **Route**                    | The prototype's address (`#/…`) and the suggested real address under `/sales-executive`.                            |
| **Purpose**                  | What the page is for, in one or two lines.                                                                          |
| **Layout**                   | What is on the page, top to bottom.                                                                                 |
| **Controls and behaviour**   | Every button, field and dialog, and what it does.                                                                   |
| **Rules**                    | Validation, limits and locking.                                                                                     |
| **Data**                     | What it reads and writes.                                                                                           |
| **Real app today**           | What the real module already has for this page.                                                                     |
| **To build in the real app** | Tables, routes, permissions and screens needed. These are proposals, so each one needs approval before it is built. |
| **Depends on**               | The pages or engines that must exist first.                                                                         |

Words used throughout:

- **Salesman** means the Sales Executive user.
- **Approver** means a department user with approval permission (a Department Admin in the demo).
- **Line** means one item row on a quotation.
- **Snapshot** means a copy taken when the quotation is saved, which later edits never change.

---

## 2. Choose what to build

Tick the pages to build. The "Size" is a rough guide to the work in the real app: S is a few days, M is about one to two weeks, L is several weeks.

| ✔   | ID  | Page                                         | Size                           | Real app today                                                 | Depends on         |
| --- | --- | -------------------------------------------- | ------------------------------ | -------------------------------------------------------------- | ------------------ |
| [ ] | P1  | App shell: sidebar, top bar, routes          | S                              | Sidebar exists with a different menu                           | none               |
| [ ] | P2  | Dashboard                                    | S                              | Exists, simpler                                                | P1                 |
| [ ] | P3  | Create / Edit Quotation                      | **L**                          | Exists, much simpler (catalog lines only)                      | P1, P5, P6, P8, E1 |
| [ ] | P4  | Approval and lifecycle                       | M                              | Statuses exist; no email, no revisions, no return with comment | P3                 |
| [ ] | P5  | Manage → My Profile                          | S                              | A profile page exists, without company, terms or signature     | P1                 |
| [ ] | P6  | Manage → Customers                           | S                              | Customers page exists, without archive or notes                | P1                 |
| [ ] | P7  | Manage → Items                               | **L**                          | Products are read-only, seeded only                            | P1                 |
| [ ] | P8  | Manage → Layouts                             | M (L with own format and Word) | Not built                                                      | P1, E1             |
| [ ] | P9  | Leads                                        | M                              | Not built                                                      | P1, P6             |
| [ ] | P10 | Follow-ups                                   | S                              | Exists, tied to quotations, not leads                          | P9                 |
| [ ] | P11 | Reports                                      | S                              | Exists                                                         | P2                 |
| [ ] | P12 | My Profile (login account)                   | S                              | Exists (Fortify settings)                                      | P1                 |
| [ ] | P13 | Public customer link                         | S                              | Exists (`/q/{token}`)                                          | E1                 |
| [ ] | P14 | Print, View PDF, Download                    | M                              | Print page and dompdf PDF exist                                | E1                 |
| [ ] | E1  | Quotation document (one renderer)            | M                              | Three separate designs today                                   | none               |
| [ ] | E2  | Your own format (PDF / image background)     | L                              | Not built                                                      | E1, P8             |
| [ ] | E3  | Word fill-in template                        | L                              | Not built                                                      | E1, P8             |
| [ ] | E4  | Edit manually (type on the page)             | M                              | Not built                                                      | E1, P3             |
| [ ] | E5  | Import from file (CSV / Excel / pasted rows) | M                              | Customer CSV import only                                       | P3                 |
| [ ] | E6  | Pictures (product, group, quotation images)  | M                              | Not built                                                      | P3, E1             |

**A sensible order** if everything is wanted: P1 → P5 → P6 → E1 → P8 (sections and columns only) → P3 (without import, pictures or hand edits) → P4 → P2 → P7 → P9 → P10 → P11 → P13 → P14 → E6 → E5 → E4 → E2 → E3.

---

## 3. Rules that hold on every page

These come from the real module and the prototype keeps them. Any page built from this document must keep them too.

1. **Department scope.** Every record belongs to one department. The real app takes the department from the logged-in user's Sales Executive membership, never from the browser. A record from another department answers 404.
2. **The server recomputes money.**
    - In the prototype, totals are worked out in the browser for the preview.
    - In the real app, the server rebuilds every line and total on save.
    - Catalog lines keep the catalog price, GST and discount cap (decision D1).
    - Custom and Items lines take the salesman's price, which approval then checks.
3. **Snapshots.** A saved quotation keeps its own copy of the customer, the salesman's profile, the layout, each item's name, price, GST, specs and sub-products, and the pictures. Editing the source later never changes an old quotation.
4. **Status changes only through one workflow** (P4). Only a Draft can be edited or deleted. Pending Approval, Approved, Sent and Accepted are locked.
5. **Archive, don't erase.** Customers, layouts, fields and values are archived and can be restored. Items can be archived, or deleted for good with Undo (P7).
6. **Nothing is decided for the salesman.** Pasting a message, importing a file or repeating past items only fills the form. Every value stays editable, and nothing is sent without the salesman seeing it.
7. **Undo instead of "Are you sure?"** for small removals: a photo, a line, an included item, a group. A message with **Undo** shows for about 8 seconds. Larger actions (delete a draft, delete all items, archive a layout) ask first.
8. **Money format.** The demo department uses INR with Indian grouping (₹1,25,000.00). The real app's `formatCurrency()` hardcodes USD, so use `formatMoney(value, currency)` instead.

**Demo data** (all fictional):

- **Department:** Laser industry (code LSR, INR).
- **Salesmen:** Priya Nair and Arjun Mehta.
- **Approvers:** Rahul Verma and Sneha Iyer, both Department Admin.
- **Company:** Lumen Laser Systems Pvt. Ltd.
- **Library:** 23 laser products as items, 9 machine types, and a small catalog with a chiller, a fume extractor, a nozzle kit and AMC.

---

## P1 · App shell: sidebar, top bar, routes

**Route:** every page except the public link (P13).

**Purpose:** navigation that matches decision D9, and a guard against losing unsaved work.

### Layout

**Sidebar (navy)**, in this order:

| Item                           | Prototype route    | Suggested real route                 | Note                                                                |
| ------------------------------ | ------------------ | ------------------------------------ | ------------------------------------------------------------------- |
| Dashboard                      | `#/`               | `/sales-executive`                   |                                                                     |
| Create New Quotation           | `#/quotations/new` | `/sales-executive/quotations/create` | Hidden for approvers                                                |
| Manage Quotation (badge "New") | `#/manage/profile` | `/sales-executive/manage/profile`    | Four tabs: profile, customers, items, layouts. Hidden for approvers |
| Leads (badge "New")            | `#/leads`          | `/sales-executive/leads`             |                                                                     |
| Follow-ups (count of overdue)  | `#/followups`      | `/sales-executive/follow-ups`        |                                                                     |
| Reports                        | `#/reports`        | `/sales-executive/reports`           |                                                                     |
| My Profile                     | `#/account`        | `/sales-executive/profile`           |                                                                     |

- The department name shows above the menu, for example "LASER INDUSTRY".
- The bottom of the sidebar shows the user card (initials, name, role), **Reset demo data** (prototype only) and **Log out**.

**Top bar:**

- A ☰ button that folds the sidebar.
- Breadcrumbs, for example _Manage Quotation / Items_.
- A **PROTOTYPE · DEMO DATA** badge (prototype only).
- A **View as** switch: _Priya Nair (Sales Executive)_ or _Rahul Verma (Approver)_. This is prototype only; the real app uses the logged-in user.

### Controls and behaviour

- **Old addresses redirect:**
    - `#/customers` goes to Manage → Customers.
    - `#/products` goes to Manage → Items.
    - `#/manage` goes to Manage → My Profile.
    - `#/quotations` goes to the Dashboard, because there is no quotation list page (the list is on the Dashboard, as in the real app).
- **Leave guard:** leaving the Create page with unsaved changes first tries to auto-save. If the quotation cannot be saved yet (no customer name, valid phone and one item), it asks before leaving.
- **Address after the first save:** the address changes from `#/quotations/new` to `#/quotations/{id}` without reloading.

### To build in the real app

- Change the sidebar in `sales-executive-layout.tsx` to the D9 order.
- Redirect the old Customers and Products pages into Manage Quotation.
- Add the leave guard with Inertia's `router.on('before')`.

**Depends on:** nothing.

---

## P2 · Dashboard

**Route:** `#/` → `/sales-executive`.

**Purpose:** the quotation list, the counts that need action, and quick starts.

### Layout

1. **Heading:** "Dashboard", with "Welcome back, Priya. Quotations for Laser industry."
2. **Quick buttons** (salesman only):
    - **Continue draft: {customer}** opens your latest draft. It shows only when you have one.
    - **Paste customer message** opens Create with the paste dialog open (`?paste=1`).
    - **Create New Quotation**.
3. **Waiting for your approval** (approver only): a table of Pending Approval quotations created by someone else, with Quotation, Customer, Requested by, Total and **Review**. When the table is empty it says "Nothing waiting. All caught up."
4. **Four count cards:**
    - Drafts ("Not yet submitted")
    - Pending approval ("With an approver")
    - Approved ("Ready to send")
    - Leads to quote: new leads, with "{n} sent this month". This card links to Leads.
5. **Quotations table:**
    - **Search** by number, customer or title.
    - **Status filter:** all, Draft, Pending Approval, Approved, Sent, Accepted.
    - **Columns:** Number (with chips **Rev n**, **Lead** and **Edited by hand**, and the title under it), Customer (company, then contact), Status, Layout, Salesman, Total, Updated ("2 hours ago").
    - Sorted by last update. Every version is listed, and revisions show "Rev n".
    - Clicking a row opens the quotation.

### Rules

- The total in the list is worked out from the quotation's lines and charges.
- The search finds several words in any order and accepts the beginning of a word.

### Data

- **Reads:** quotations, leads and users.
- **Writes:** nothing.

### Real app today

- The Dashboard has the list, paginated as the `quotations` prop by `DashboardController`.
- It has none of these: the approval table, Continue draft, the paste shortcut, the leads count, the title column, the Rev and Lead chips.

### To build

- Add `title`, `rev`, `lead_id` and `manual_at` (edited by hand) to what the list returns.
- Add the approval table for users who can approve.
- Count leads with status `new`.

**Depends on:** P1. For the leads card, P9. For revisions, P4.

---

## P3 · Create / Edit Quotation

**Route:**

- `#/quotations/new`, with optional `?lead={id}`, `?customer={id}`, `?item={id}` or `?paste=1`.
- `#/quotations/{id}` for a saved quotation.
- Suggested real routes: `/sales-executive/quotations/create` and `/sales-executive/quotations/{id}/edit`. The real app already has both.

**Purpose:** build a quotation in three steps (Customer, Items, Terms), with the customer's requirement and a live preview always in view.

The page title reads **Create New Quotation** (new), **Edit Quotation** (saved draft) or **Quotation** (locked status).

### P3.1 Page layout

The page has two columns.

**Left column (form)**, top to bottom:

1. Page head: title, the line "Three steps: customer, items, terms…", and the buttons **Import from file** and **Change layout**.
2. Banners: Returned with comment, Edited by hand, Locked, and the Word-help box (see P3.14).
3. **Action bar** (P3.2).
4. **Quotation title** card.
5. **1 Customer** card.
6. **2 Items** card.
7. **Freight and other charges** card.
8. **3 Terms** card. It is hidden when the layout has the Terms section off.
9. **From and signature** card. It is hidden when the layout has both Company header and Signature off.
10. **Checks** card.

**Right column (side):**

1. **Customer requirement** (P3.12).
2. **Live preview**, which can be folded, with **Edit manually** and **Full size** (P3.13).
3. **Activity:** versions, email history and history (P3.15).

When the quotation is locked, the whole form is disabled (a `fieldset disabled`).

### P3.2 Action bar

**Left side:** **Back to dashboard**.

**Middle (facts about the quotation):**

- the number, for example `QTN-20261209-PAFTYA · Rev 1`, or "Not saved yet"
- the status badge
- the industry tag
- "Layout: {title}"
- "Issued {date}" and "Valid until {date}"
- **Edited by hand**, when the page was typed by hand
- "Link valid until {date}", when a link is active
- "{n} to fix before submitting", on a draft with blocking checks
- the save state: "Auto-saved just now", "Saving…", or "Not saved yet: needs a customer name, phone and one item"

**Right side (depends on status and user):**

| Button                                                                                        | Shown when                                          |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| **Print and download ▾** (Print, View PDF, Download PDF, and Download Word for a Word layout) | The quotation is saved                              |
| **Edit**                                                                                      | Salesman, status Pending Approval, Approved or Sent |
| **Generate link** / **Revoke link**                                                           | Salesman, status Approved, Sent or Accepted         |
| **Submit for approval**                                                                       | Salesman, Draft                                     |
| **Approve** and **Return with comment**                                                       | Approver, Pending Approval, and not the creator     |
| **Send to customer**                                                                          | Salesman, Approved                                  |
| **Customer accepted**                                                                         | Salesman, Sent                                      |
| **More ▾** (New quotation, and Delete draft or Discard)                                       | Salesman                                            |

If the approver created the quotation, they see "You created this quotation, so you cannot approve it" instead of the buttons (D13).

### P3.3 Auto-save

- **When it saves:** a quotation saves itself once it has a customer name, a phone with 7 to 15 digits, and at least one filled line. It saves 1.2 seconds after the last change. Before that, the save state explains what is missing.
- **First save:**
    - The quotation gets its number, `QTN-{YYYYMMDD}-{6 random capitals}`, which is the same format as the real app.
    - History records "Draft created".
    - The address changes to the saved quotation.
- **A typed customer is added to Customers automatically on the first save (D11):**
    - If a saved customer already has the same phone, that customer is used instead.
    - A message says "{name} was added to Customers."
- A locked quotation never auto-saves.

### P3.4 Quotation title card

- An optional **Quotation title**, up to 120 characters, printed under the heading (for example QUOTATION) in every layout.
- Once a line is filled, one click on **Use "Quotation for Future X … and 2 more items"** fills a suggestion.
- The dashboard shows the title and can search by it.

### P3.5 Customer card (step 1)

**Header chip:** "Saved customer" (green) or "New: saved to Customers automatically" (amber).

**Before a customer is picked:**

- A search box: "Search saved customers by name, company, phone or email". It needs at least 2 letters, shows up to 8 matches, and ends with **Type this customer by hand**.
- **Name**\* and **Phone**\*, Company and Email.
- A fold-out **Address and GST** section: Address, City, State and GST number. It opens by itself when any of them is filled.

**After a saved customer is picked:**

- One line shows avatar, name · company, and phone · email · city, state.
- **Edit** changes the details for this quotation only. A hint says the saved customer is not changed, and **Done** closes the editor.
- **Change** clears the customer so another can be picked.

If the layout does not print customer details, a note says they are still needed to send the quotation.

**Filled automatically from:**

- a lead (`?lead=`)
- a customer (`?customer=`)
- Paste customer message
- Repeat past items, when no customer is chosen yet
- Import from file, when "Use the customer from the file" is ticked

### P3.6 Items card (step 2)

**Header description:** "Type any item: a bottle, a pen, a machine, a service. A new empty line appears as you fill one."

**Header buttons:**

| Button                | What it does                                                                                                                                                                           |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **New library item**  | Opens the Add item editor (P7). On save, the item goes into Items and onto this quotation.                                                                                             |
| **Import from file**  | E5                                                                                                                                                                                     |
| **Add group**         | Adds a group heading (P3.8)                                                                                                                                                            |
| **Repeat past items** | Picks an earlier quotation, with this customer's first. Adds its items at the prices quoted then. Fills the customer if none is chosen yet. Toast: "Check the prices are still right." |
| **All lines**         | Sets one Discount % and/or GST % on every line. Catalog and fixed-price lines are capped at their limit, and the toast says how many were capped.                                      |

**Add in one click row** (decision N7):

- Before any import, it shows a hint and **Import from file**.
- After an import, each imported row becomes a chip showing qty × name · price, with the photo if any. One click adds that line. **Add all {n}** and **Clear list** sit at the end of the row.
- A removed line brings its chip back.
- When every row has been added, the row reads "All {n} items from {file} are on the quotation."

**Compare bar:** shows when 2 or more items of one category have specs. See P3.9.

**Photo bar:**

- Shows a count of pictures, with **Remove all product photos**.
- When **Hide all images** is on, it says how many pictures are hidden.

**Lines:**

- Lines are numbered 1, 2, 3. An optional extra takes its item's number, as 1.1 and 1.2.
- An empty line always waits at the end.

### P3.7 One item line

Every line is the same plain line, for anything from a bottle to a pen, a machine or a service (decision N10).

**Line head:**

- the line number
- the photo button (E6)
- the **name** box, with the hint "Item name: anything, e.g. Glass bottle 500 ml, ball pen, laser machine"
- chips: **Optional extra** (a chosen add-on), **Catalog · max n% off**, or **Fixed price · max n% off**
- **⋯ menu:** Move up, Move down, Duplicate, Add items inside (make a group), and either **Open in Items** (for an Items line) or **Save to Items for reuse** (for a typed line)
- **Remove:** a bin icon, or × for an optional extra

**Money row:**

| Field              | Rule                                                                                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Qty**            | A whole number, 1 or more. An extra that follows its main item is read-only and moves with the main quantity.                                                |
| **Unit**           | Free text with suggestions: nos, set, pcs, kg, m, sq m, hours, days, visit, lot, job. A number typed here moves to Qty.                                      |
| **Unit price (₹)** | Read-only for catalog and fixed-price lines.                                                                                                                 |
| **Disc. %**        | 0 to the line's limit. A catalog line's limit is min(product max, 25). A fixed-price item's limit is its own max, at most 25. Any other line's limit is 100. |
| **Amount**         | qty × price − discount + GST, worked out live.                                                                                                               |

**Price hint**, for a non-catalog line: "Last quoted ₹… to this customer on {number}", with **Use this price**. This is the price memory, which searches this customer's quotations first and then all quotations.

**Kit panel**, for a line from Items:

- **Specs (n)** opens the line's own copy of the spec table (P3.10).
- The key specs show beside it.
- Counts show for empty values and for values changed from the item's standard (marked ●).
- **Included** shows chips such as "Bamboo cap × 1". Each chip has × with Undo, and **+ add** adds an included item for this quotation. Quantities follow the main quantity.
- **Datasheet:** "Print the datasheet after the quotation (n pages)". Shown only when the item has one.
- **Optional extras:** a tick box for each extra, showing price × qty. Ticking one adds a priced child line under the item (1.1).
- **Update notice:** when the item changed in Items after it was quoted, a draft shows "{item} was updated in Items (version n; this line has version m)" with **Update this line** and **Keep as is**.

**Details** (folded), with chips for spec values and the GST:

- **Description**: up to 500 characters, "Optional: size, colour, what is included".
- **GST %**: 0–100. Read-only for catalog lines.

**Typing a name searches** saved items and catalog products:

- Several words match in any order ("steel bottle" finds "Steel water bottle 1 L").
- Spec filters also work (P7.5): `power >= 5 kw`, `10 mm`, `material ms`.
- Each result shows its key specs, its price, "n included · m optional", and "used n×".
- The list ends with **New library item "{text}", with specs and sub-products**.

**Picking a saved item copies:**

- name, description, price, GST, unit, code, HSN and category
- the spec table, in the same rows and order as the item (and its template)
- Included and Optional extras, with the default-on extras ticked
- the photo, the datasheet and the fixed-price rule

**Picking a catalog product** makes the line a catalog line: the name, price and GST are fixed, and the discount is capped.

**Optional extra lines** (child lines):

- They move, group, duplicate and are removed together with their item.
- **When the extra is itself an Items item**, its line also brings that item's spec table, code, HSN and photo.
- It never brings that item's own sub-products, so there is only one level.
- **Update this line** on an extra refreshes only its specs and keeps its price.

**Removing a line:**

- An empty line goes at once.
- A filled line asks first ("This line has content…"), says how many extras go with it, then shows Undo for 8 seconds.

### P3.8 Groups (items inside an item)

Decisions N11 and N12.

- **Making a group:** **Add group** in the Items card, or **Add items inside (make a group)** on a line's ⋯ menu, makes a heading such as _Phones_. Each item inside it, such as _MI phone_ or _Redmi phone_, has its own qty, unit, price, discount and GST.
- **Heading:**
    - It has a picture button at the front (N12), a name box that can be renamed, and "n items · subtotal ₹…".
    - Its ⋯ menu offers **Ungroup** (the items stay) and **Remove the group and its items**, both with Undo.
- An empty line inside the group adds the next item to it.
- Every item counts in the grand total.
- **Printing:** a heading row (with the group picture at the left), the items indented under it, then a "{group} subtotal" row.
- **Word:** each item carries `{group}`. The group's first item also carries `{group_start}` and `{%group_photo}`.

### P3.9 Comparison table

From `add item.md` 8.5.

- Shown when the quotation has 2 or more items of the same category with specs. Category comes from the item's category, or else its Machine Type.
- The bar reads "Print a comparison table of 2 × Metal laser cutting machine…".
- It is one switch per quotation, saved with the quotation.
- **Printing:**
    - The comparison prints after the item table: parameters down, items across, and rows that differ highlighted in amber.
    - A heading "Comparison: {category}" and a line "Highlighted rows (n) differ between the options" sit above it.
    - Compared items' specs then print only in the comparison, not again in Technical specifications.
- Not in Word files.

### P3.10 Line spec panel

Opened from **Specs (n)** on a line.

- The same spreadsheet-style table as the item editor (P7.3): section, parameter, value, unit, note, ★ key, and Print.
- Changes apply to this quotation only (A11). A changed value is marked ●, and Checks lists it for the approver.
- **Save to item** writes the values back to the item in Items, which makes a new item version.
- Read-only when the quotation is locked.

### P3.11 Charges, Terms, From and signature, Checks

**Freight and other charges:**

- **Add charge** adds a row with Charge name ("e.g. Freight"), Amount (₹), **Taxable**, and GST % (only when taxable), plus a bin to remove it.
- Charges are added on top of the items. The real app allows at most 20.

**3 Terms:**

- **Folded**, it shows a summary of Payment, Delivery, Warranty, Valid for (n days, until {date}), and Notes and Other terms when set, with a **Change** button.
- **Open**, each term has one-click presets and a text box:
    - **Payment:** 100% advance; 50% advance, balance before dispatch; 30% advance, 70% against proforma; 30 days credit.
    - **Delivery:** ex-stock; 2–3 weeks; 4–6 weeks; 8–10 weeks.
    - **Warranty:** three ready sentences.
    - **Validity:** 7, 15, 30 or 45 days, or 1–365 typed.
    - **Notes (printed)** and **Other terms and conditions**.
- **Save as my default** asks first, then makes these the terms every new quotation starts with. It changes My Profile (P5).
- They start from My Profile's default terms.

**From and signature:**

- **Closed**, it is one line: avatar, name · designation, company · email · phone.
- **Switches:**
    - **Hide all images** (N13) hides every picture in preview, print, PDF, link and Word, without deleting any.
    - **Print signature**, shown when the layout has the Signature section.
    - **Edit for this quotation** opens the profile fields for this quotation only: Name, Designation, Email, Phone, Company name, GST number, Company address and Industry.
- A warning shows when the profile is missing the company name, your name or the email.
- Without a signature image, the chip "No signature image: name prints instead" shows.

**Checks:**

_Blocking checks_ stop Submit and Send:

- Customer name is required.
- Phone is required and must have 7 to 15 digits.
- The email, if given, must be valid.
- At least one item line.
- Each line needs a name, a quantity of 1 or more, and a price above zero.
- A catalog or fixed-price discount must be within its limit.
- To **send**: a valid customer email.

_Warnings_ never block:

- a 100% discount
- empty spec values
- spec values changed from the standard
- an item updated in Items
- lines that look identical
- the profile missing details, so the header may print blank
- no customer email
- a Word layout that fills nothing in, or is missing in this browser
- a design file missing in this browser
- a small photo that may look blurry
- a Word layout without `{%photo}` or `{#images}` when pictures exist
- the Images section switched off while quotation images exist
- requirement points missing or different (P3.12)

Each check links to its field. Clicking it scrolls there and focuses it.

### P3.12 Customer requirement panel

What the customer asked for. It is never printed.

- **Empty:** shows **Paste customer message** and **Type it instead**.
- **Filled from:**
    - a lead (chip "Lead · WhatsApp · {date}", which opens the lead)
    - a pasted message
    - a file (when the import's "Keep the file as the customer requirement" is ticked)
    - typing
- **Checklist.** Each request found in the text becomes a point:
    - ✓ **green:** on the quotation, with the item number and qty.
    - ⚠ **amber:** on the quotation but different, for example "Qty: asked 2, quoted 1", or "Power: asked 5 kW, quoted 6 kW".
    - ✗ **red:** not on the quotation yet, with **Add it**.
- **Spec matching** (`add item.md` 8.7):
    - Power must match exactly.
    - "Max …", thickness, capacity and "up to" parameters count as "at least". A 20 mm machine for 10 mm asked passes with the note "20 mm covers the 10 mm asked".
- **Progress:** "{done} of {total} on the quotation", with a bar and **All covered**.
- **Not asked for:** lines nobody asked for are listed as "Not asked for: Item 3 (…). Fine if you are suggesting it."
- **Paste another message** appears at the end of the panel.
- The approver sees the same panel, read-only.

### P3.13 Live preview and Edit manually

- **Live preview:** the real quotation document (E1), redrawn on every change. It can be folded.
- **Full size** opens the print window (P14).
- **× on pictures:** every picture in the preview has a × that removes it, with Undo. There is no × when the quotation is locked or printed.
- **Edit manually** (E4) is available once saved and not locked. It opens the page exactly as it prints, ready to type on.

### P3.14 Banners

| Banner                                                                     | When                                                                                                                                                                         |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Returned by {approver} {time}: "{comment}"**                             | A draft that was returned with a comment                                                                                                                                     |
| **Edited by hand {time} by {user}**                                        | The page was typed by hand. Offers **Edit manually** and **Back to the form**; the form is locked.                                                                           |
| **This quotation is {waiting for approval / approved / sent / accepted}…** | A locked status. Says how to unlock: **Edit** moves it to Draft, or on Sent creates a revision. Accepted cannot be changed.                                                  |
| **You are viewing as {approver}**                                          | Approver mode                                                                                                                                                                |
| **No layouts yet**                                                         | No active layout; links to Layouts                                                                                                                                           |
| **Word help**                                                              | A Word layout whose file has its own placeholders: **Auto-fill my Word file** or **I'll edit it myself** (E3). After the layout was converted: **Use the converted layout**. |

### P3.15 Activity

- **Versions:** chips "Original · Sent" and "Rev 1 · Draft", each opening that version.
- **Email history:** each recorded email, with its type, recipient, time and whether a PDF or a link was attached.
- **History:** the last 8 events, such as "Draft created", "Submitted for approval to Rahul Verma", "Layout changed to …" or "Secure link generated".

### P3.16 Dialogs on the Create page

| Dialog                                 | Opened by                                 | What it does                                                                                                                                                                                                                                                                                                        |
| -------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Paste customer message**             | Requirement panel, Dashboard (`?paste=1`) | See below.                                                                                                                                                                                                                                                                                                          |
| **Import from file**                   | Page head, Items card                     | E5                                                                                                                                                                                                                                                                                                                  |
| **Repeat items from a past quotation** | Items card                                | P3.6                                                                                                                                                                                                                                                                                                                |
| **Set for all lines**                  | Items card                                | P3.6                                                                                                                                                                                                                                                                                                                |
| **Change layout**                      | Page head                                 | Lists active layouts with their sections, columns and design summary. **Preview with this quotation** shows it on the right, and **Use this layout** applies it. On the current layout, **Re-apply latest version** shows when the layout was edited since. Everything entered is kept. History records the change. |
| **Submit for approval**                | Action bar                                | P4                                                                                                                                                                                                                                                                                                                  |
| **Send to customer**                   | Action bar                                | P4                                                                                                                                                                                                                                                                                                                  |
| **Secure link created**                | Generate link                             | Shows the link (read-only) with **Copy link** and **Open as customer**.                                                                                                                                                                                                                                             |
| **Return with comment**                | Approver                                  | P4                                                                                                                                                                                                                                                                                                                  |
| **Add item / Edit item**               | New library item, Open in Items           | P7.3                                                                                                                                                                                                                                                                                                                |
| **Line specs**                         | Specs (n)                                 | P3.10                                                                                                                                                                                                                                                                                                               |

**Paste customer message**, in detail:

1. Paste a WhatsApp message, an email or call notes, up to 4,000 characters.
2. **What it finds:** the phone (10–13 digits), the email, and a saved customer (by phone, then email, then company or name in the text). It also finds each product line with its model, machine type, kW, mm, material and quantity ("2 nos", "qty 3", "two"), and catalog items such as the chiller or AMC.
3. **Tick what to use:**
    - Each found line has a tick box and a quantity.
    - The customer is used only if none is chosen yet.
    - **Also save it as a lead** saves the message as a lead (P9) and links it to the quotation.
4. **Fill quotation** adds the lines, fills the customer, and sets the message as the customer requirement. Price memory fills prices it knows.

### P3.17 Rules

- At most **50** lines per quotation. Every way of adding lines respects this, with the message "A quotation holds at most 50 lines."
- A line's quantity is a whole number of 1 or more. The real app caps it at 100,000.
- Locked when:
    - the status is Pending Approval, Approved, Sent or Accepted
    - an approver is viewing
    - the page was edited by hand

    Import from file and Change layout are disabled then too.

- **Delete draft:** asks, then deletes. Only drafts can be deleted.
- **Discard:** for an unsaved quotation; asks, then clears it.

### P3.18 Data a quotation holds

| Part     | Contents                                                                                                                                                                                                                                                                                                                                                                                     |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Header   | `id`, `number`, `rev`, `revisionOf`, `status`, `leadId`, `title`, `issueDate`, `created_by`, `created_at`, `updated_at`                                                                                                                                                                                                                                                                      |
| Customer | `customerId`, and a `customer` snapshot: name, company, email, phone, address, city, state, gst                                                                                                                                                                                                                                                                                              |
| From     | a `profile` snapshot (P5 fields), `profileEdited`, `signatureOn`                                                                                                                                                                                                                                                                                                                             |
| Layout   | `layoutId`, a `layout` snapshot (sections, columns, field names, design, word, spec options), `layoutVersion`                                                                                                                                                                                                                                                                                |
| Lines    | `uid`, `type` (`custom` or `catalog`), `productId`, `savedItemId`, `name`, `description`, `qty`, `unit`, `price`, `discount`, `tax`, `image`, `group`, `parent` and `offer` (for an optional extra), `fileItem`, and from Items: `specRows`, `specs`, `included`, `offers`, `itemVersion`, `keepVersion`, `code`, `hsn`, `category`, `fixedPrice`, `maxDiscount`, `datasheet`, `datasheetOn` |
| Groups   | `uid`, `name`, `image`                                                                                                                                                                                                                                                                                                                                                                       |
| Charges  | `uid`, `name`, `amount`, `taxable`, `rate`                                                                                                                                                                                                                                                                                                                                                   |
| Terms    | `payment`, `delivery`, `warranty`, `validity_days`, `notes`, `other`                                                                                                                                                                                                                                                                                                                         |
| Pictures | `images` (up to 4 quotation images, each with a caption), `hideImages`                                                                                                                                                                                                                                                                                                                       |
| Extras   | `requirement`, `requirementSource`, `compare`, `fileItems` (the import's chips), `manual` (hand edits)                                                                                                                                                                                                                                                                                       |
| Workflow | `emails[]`, `link` (token, created, expires, revoked, views), `history[]`, `returnComment`, `returnedBy`, `returnedAt`, `deleted`                                                                                                                                                                                                                                                            |

### Real app today

- Create and Edit pages exist with **catalog lines only**: a product picker, qty and discount.
- Charges, terms, notes and the customer snapshot exist.
- None of these exist: custom lines, units, groups, items with specs, pictures, title, requirement, preview, auto-save, layouts, hand edits or import.
- `QuotationController::normalizeItems()` keeps only `product_id`, `quantity` and `discount_percent`.

### To build in the real app

- **Custom lines (D1):**
    - Accept name, unit, price, discount and GST 0–100 % for lines without `product_id`.
    - Keep the catalog rules for catalog lines.
    - The server still recalculates every total.
- **New columns on `quotation_items`:** `line_type`, `unit`, `saved_item_id`, `group_uid`, `parent_line_id`, `offer_uid`, `spec_rows` (JSON snapshot), `included` (JSON), `item_version`, `code`, `hsn`, `image_path`, `datasheet_path`, `print_datasheet`.
- **New on `quotations`:**
    - `title`, `revision_of`, `rev`, `lead_id`, `layout_id`, `layout_snapshot` (JSON), `profile_snapshot` (JSON)
    - `signature_on`, `hide_images`, `compare`
    - `requirement_text`, `requirement_source`
    - `manual_page` (hand edits), `return_comment`, `returned_by`, `returned_at`
- **New table:** `quotation_groups`.
- **New JSON routes:** autosave, item search, price history, parse message.
- **Feature switch:** keep `MANUAL_QUOTATION_CREATION` on the routes and in the controller (`$this->context->authorize(...)` plus `feature_enabled:` on the route).

**Depends on:** P5 (profile and terms), P6 (customers), P8 (layouts), E1 (document). For library lines, P7.

---

## P4 · Approval and the quotation lifecycle

**Route:** inside P3. The approver's list is on P2.

**Purpose:** move a quotation from Draft to Accepted, with an approver in between and email records.

### Statuses and moves

```
draft ──submit──> pending_approval ──approve──> approved ──send──> sent ──accept──> accepted
  ^                   │       │                    │                 │
  │                   │       └─return (comment)─┐ │                 └─Edit → creates Rev n+1 (new draft)
  │                   └──Edit (withdraw)────────┐│ │
  └─────────────────────────────────────────────┴┴─┘ Edit on Approved also moves it back to Draft
```

| Move                                 | Who                             | Button                  | Effect                                                                                                                      |
| ------------------------------------ | ------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| draft → pending_approval             | Salesman                        | **Submit for approval** | Blocking checks first, then the approval email dialog                                                                       |
| pending_approval → approved          | Approver, not the creator (D13) | **Approve**             | Asks "Approve {number} for {customer}, total ₹…?"                                                                           |
| pending_approval → draft             | Approver                        | **Return with comment** | A comment is required. It shows as a banner on the draft (D6, in place of Rejected).                                        |
| pending_approval or approved → draft | Salesman                        | **Edit**                | Asks: "withdraws it from approval" or "the approval is cleared; it will need approval again".                               |
| approved → sent                      | Salesman                        | **Send to customer**    | Blocking checks plus a valid customer email, then the customer email dialog                                                 |
| sent → accepted                      | Salesman                        | **Customer accepted**   | Asks. The linked lead becomes Won.                                                                                          |
| sent → Rev n+1                       | Salesman                        | **Edit**                | Creates a new draft revision numbered `{root number}-R{n}`, or opens the open revision. The sent version is kept unchanged. |

- **An invalid move** gives the error "This quotation cannot move from {status} with "{action}"."
- **Every move** is added to history and to the audit log.
- **A linked lead's status updates** with each move (P9).

**Revisions:**

- A revision copies everything, including pictures.
- It clears the email history, the link and the return comment.
- It gets today's issue date.
- Hand edits do not carry over, because the typed page carries the old number and date. History says so.

### Submit for approval dialog

- **To (approver):**
    - A dropdown of active department users with approval permission, never the quotation's creator (D3, D13).
    - Your last approver is chosen for you.
- **Description:** "Please review {number} for {customer}." (editable, up to 2,000 characters).
- **Attach:** Quotation PDF or 15-day link.
- **Send:** locks on the first click, so a double click cannot send twice.
- **Result:**
    - The status becomes Pending Approval.
    - The email is recorded in Email history.
    - The toast reads "Sent to {name} for approval."

### Send to customer dialog

- **To (customer email):** pre-filled and checked.
- **Description:** "Dear {name}, Please find our quotation {number} attached. It is valid until {date}. Regards, {salesman}" (editable).
- **Attach:**
    - **Quotation PDF**, or
    - **15-day link**, which creates a link at the same time.
- **Result:**
    - The status becomes Sent.
    - The email is recorded.
    - The lead activity gets "{number} emailed to the customer."

### Secure link

- **Generate link:** offered on Approved, Sent and Accepted.
- **The link in the prototype:**
    - The token is 24 random characters.
    - It is valid 15 days.
    - History records "Secure link generated (valid 15 days)".
    - The action bar shows "Link valid until {date}".
- **Revoke link** asks first. The customer then sees "not available" (P13).
- **Real app:**
    - The token is shown once.
    - Only its SHA-256 hash is stored.
    - Expiry is `QuotationLink::EXPIRY_DAYS = 15`.

### Approver view

- With **View as → Rahul Verma (Approver)**, the Dashboard shows "Waiting for your approval".
- An opened quotation is read-only, with Approve and Return.
- The requirement panel and Checks are visible, including changed spec values.

### Real app today

- `QuotationWorkflow` has draft → pending_approval → approved → sent → accepted, plus pending_approval → rejected and rejected → draft.
- "Mark as sent" only changes the status. **No email is sent anywhere.**
- There are no revisions and no comment on reject.

### To build

- Add `return` (pending → draft, with a comment) and `unlock` to `QuotationWorkflow`, keeping `rejected` or retiring it per D6.
- Revisions: `revision_of` and `rev` columns. "Edit" on sent copies the quotation and its items.
- **Approval email** to the chosen approver, linking to the quotation.
- **Customer email** with the PDF or link (new `QUOTATION_EMAIL` feature, D5). Needs SMTP.
- **`quotation_emails` table:** to, kind, message, attachment type, sent_at, status.
- The approver list: active members with `department_admin.quotations.approve`, never the creator.

**Depends on:** P3. For links, P13. For "Attach PDF", P14.

---

## P5 · Manage Quotation → My Profile

**Route:** `#/manage/profile` → `/sales-executive/manage/profile`.

**Purpose:** the salesman's quotation profile: what customers see in the "From" part and the terms. It is separate from the login account (D8).

### Layout

1. **Summary card:**
    - "{n} of 9 filled", with an amber chip for each empty item: Your name, Email, Phone, Designation, Company name, Company address, GST number, Industry, Default terms.
    - A warning when the company name, your name or the email is missing.
    - **Edit**, which becomes **Cancel** and **Save changes** while editing.
2. **Salesman card:** Name on quotations, Designation, Email, Phone.
3. **Company card:** Company name, Address, GST number, and Industry (shown in the top bar). The hint says it is first filled from the Super Admin's company settings.
4. **Default terms card:** Payment terms, Delivery time, Quotation validity (days), Warranty.
5. **Signature or stamp card** (optional): an image with **Upload image** and **Remove**.

### Rules

- The email, if given, must be valid.
- Validity must be a whole number from 1 to 365.
- **The signature:**
    - PNG, JPG or WebP
    - at most 1 MB and 2000 × 2000 pixels
    - must be a readable image
- **Save** asks: "New quotations will use these details. Quotations you already made keep their own copy."

### Data

- One profile per salesman.
- Each quotation takes a snapshot of it when created.
- "Save as my default" on the Create page (P3.11) writes the default terms here.

### Real app today

The profile page edits name, email and password (Fortify), with no company, designation, terms or signature.

### To build

- **A `sales_profiles` table:** `user_id`, `department_id`, display_name, designation, contact_email, phone, company_name, company_address, company_gst, industry, signature_path, default_payment_terms, default_delivery_terms, default_warranty_terms, default_validity_days.
- Pre-fill it from the platform company settings.
- Store the signature privately, and re-save it with PHP's image tools.

**Depends on:** P1.

---

## P6 · Manage Quotation → Customers

**Route:** `#/manage/customers` → `/sales-executive/manage/customers`. The old `/sales-executive/customers` redirects here.

**Purpose:** customers typed once and picked on every quotation. They are shared by the whole department (D2).

### Layout

- **Header buttons:**
    - **Import CSV** is disabled in the prototype and stays as in today's app (`CSV_IMPORT`).
    - **Export CSV**.
    - **Add customer**.
- **Search:** name, company, phone, email or city.
- **Filter:** Active, Archived or All.
- **Table:**
    - Customer (name, then company)
    - Phone
    - Email ("No email" when empty)
    - Location / GST (city, state and GST)
    - Notes
    - Quotations (a count)
    - Actions: **New quotation for {name}**, **Edit** and **Archive**, or **Restore** when archived

### Add / Edit customer dialog

- **Fields:**
    - Customer name\* and Phone\*
    - Company and Email
    - Address, City, State and GST number
    - Notes
- **Validation**, shown under each field:
    - The name is required.
    - The phone is required and has 7 to 15 digits.
    - The phone is not used by another **active** customer ("Already used by {name} ({company})").
    - The email must be valid.
- **Saving an edit** asks: "New quotations will use the new details. Existing quotations keep their own copy."

### Rules

- **Archive** asks first: "Archived customers are hidden from search. Old quotations keep their own copy."
- **Restore** is refused when an active customer already uses the phone.
- **Export CSV** gives Name, Company, Phone, Email, Address, City, State, GST, Notes and Status. Cells that start with `=`, `+`, `-` or `@` are written as text.
- **Customers are also created by:**
    - the first save of a quotation with a typed customer (D11)
    - New lead (P9)
    - Paste customer message with "Also save it as a lead"

### Real app today

- The Customers page exists, department-wide, with search and CSV import and export behind features.
- It has no archive, no notes and no phone uniqueness.
- Its fields differ: contact_person, billing_address, tax_number, country and postal_code.

### To build

- Add `notes` and `archived_at` to `customers`.
- Enforce unique phone among active customers per department.
- Map `tax_number` to GST and `billing_address` to address.
- Move the page under Manage Quotation.

**Depends on:** P1.

---

## P7 · Manage Quotation → Items

**Route:** `#/manage/items` → `/sales-executive/manage/items`. The old `/sales-executive/products` redirects here.

**Purpose:** each product or service entered once, with its details, a technical specification table and what comes with it. Picking it on a quotation brings everything along.

The full plan, decisions A1–A14, phases and checks are in **`add item.md`**. This section summarises what the prototype does.

The page has three sub-tabs: **Items** (with a count), **Spec templates** (with a count) and **Fields and values**.

### P7.1 Items list

- **Header buttons:**
    - **Delete all**, or **Delete {n} shown** when a search or filter is on.
    - **Import from Excel**.
    - **Add item**.
- **Search** (P7.5): name, model, keyword, spec values, or spec filters such as `power >= 5 kw`, `10 mm` or `material ms`. Spec filters show as chips.
- **Filters:** All categories, All types, **Incomplete only**, **Archived**.
- **Table:**
    - **Photo:** add a photo, or change it, with × to remove.
    - **Item:** the name links to the editor. Chips: Preset, Sample, Variant. Under it: code · category · type.
    - **Key specs**, for example "6 kW · Raycus · 1500 x 3000 mm".
    - **Specs:** values filled of rows, coloured green, amber or grey.
    - **Comes with:** "4 included · 4 optional".
    - **Price**, or "On quotation". Shows a **fixed** chip for a fixed-price item.
    - **Used:** how many quotations used it.
    - **Actions:**
        - **Use** starts a quotation with this item.
        - Edit.
        - Duplicate as a variant.
        - Archive.
        - **Delete** (red bin).
        - Archived items show Restore and Delete.
- The footer reads "{n} of {m} items. Specs = values filled of rows."

**Delete:**

- **Confirmation:** it asks first, and the message names how many quotations used the item and which items have it as a sub-product.
- **What changes:**
    - Quotations keep their copy.
    - Where the item is a sub-product of another item, it becomes a typed line with the same name and price.
- **Undo** for 8 seconds.
- **Delete all** deletes every item the list shows, after one confirmation with the count, with Undo for 10 seconds. Archive only hides an item.

### P7.2 What are you adding? (new item)

A new item starts with one-click kinds:

- General product
- Bottle or container
- Laptop or computer
- Service
- the department's own templates, for example Laser cutting machine, Laser welding machine and Accessory

One click sets the category, unit and type (Service sets the type Service and the unit job) and loads that kind's spec rows. Skipping it is fine: an item needs only a name.

### P7.3 Add item / Edit item editor

The header shows the photo, the name, code · category · type, and the version with "used in n quotations". Its chips show "x of y specs" (live), "n included · m optional", "no photo" and "datasheet".

**Four tabs:**

1. **Basic details:**
    - Item name\* (any product or service)
    - Model / code
    - Category (suggestions; choosing one with a spec template loads its rows)
    - Item type: Product, Accessory, Spare part, Consumable or Service
    - Unit
    - Price (₹), where 0 means it is typed on the quotation
    - GST %
    - **Fixed price** (only a Department Admin can save one), with Max discount % (fixed price only, at most 25)
    - HSN / SAC code
    - Keywords (comma separated)
    - Short description

2. **Technical specs:**
    - A spreadsheet-style table: # · Section · Parameter · Value · Unit · Note · ★ Key · Print, plus row up, row down and remove.
    - Tab moves to the next box, and Enter moves to the row below. A blank Section continues the section above.
    - Parameter names are suggested from Fields and other items, and new names are allowed.
    - **Toolbar:**
        - **Load a spec template…**
        - **Paste a table**: reads rows copied from Excel, Word or a brochure, splitting on tab, colon or two or more spaces. "3 kW" splits into value and unit, while "1500 x 3000 mm" stays whole.
        - **Copy from another item**: add or replace rows, and optionally its sub-products.
        - **Save rows as a template**.
    - An empty table shows **Start from** buttons with the templates.
    - The footer reads "Completeness: 4 of 11 values filled · missing: …".

3. **Sub-products:**
    - **Included:** standard supply, no price, never in the total.
    - **Optional extras:** each has its own price and can be ticked by default.
    - Each row shows the sub-product (from Items, the catalog, or typed), Label (Accessory, Spare part, Consumable or Service), Qty, "per main item" (the qty follows the main qty), Price and Default (optional only), Note and remove.
    - An "Add …" search box covers Items and the catalog, or adds a typed name.
    - There is only one level: a sub-product's own sub-products are not pulled in.

4. **Photo and datasheet:**
    - **Photo:** add, change or remove. It comes along onto new quotations.
    - **Datasheet:** **Upload PDF or picture** (the first 4 pages are kept), **Make a sample datasheet** (draws one page from the specs) and **Remove**.
    - On a quotation, the line's **Print datasheet** tick prints these pages after the quotation.

**Footer buttons:**

- Cancel
- **Save and add another**, for a new item; it keeps the category and type
- **Save as a variant**, for an existing item; it copies specs and sub-products under a new name and opens the copy
- **Save item** or **Save changes**

**Saving an existing item:**

- It asks first: "Quotations already made keep their copy. Open drafts that use it will offer Update this line."
- The version goes up by 1.

**Save rules:**

- The name is required.
- The name and the model / code are unique among active items.
- Every row with a value needs a parameter.
- Section + parameter is not repeated.
- At most 4 key specs.
- At most 150 rows and 50 sub-products.
- No item inside itself, and no loop.
- Price and GST are numbers.
- Only a Department Admin can save a fixed-price item.
- If browser storage is full, a datasheet cannot be kept. In the real app this becomes a file-size limit.

### P7.4 Spec templates

- **Table:** Template · Loads for category · Parameters · Items in category · Actions (Edit, Delete). **New template** sits in the header.
- **Template dialog:** Template name\*, Category it loads for, and the parameter rows (section, parameter, unit, key). There are no values.
- Editing a template never changes existing items. The item editor offers "Load them" for missing rows.
- **Starting templates:**
    - General product
    - Bottle or container
    - Laptop or computer
    - Service
    - Laser cutting machine
    - Laser welding machine
    - Accessory
- Data saved before the four general templates existed gets them once.

### P7.5 Find by spec

From `add item.md` 8.6.

It works in the Items list and in the line search on the Create page:

- **`param >= n unit`**, with `>`, `<`, `<=` or `=`, for example `power >= 5 kw` or `ram >= 16 gb`.
- **A number with a field's unit**, for example `10 mm`. For "Max …" fields it means "at least".
- **A field name followed by one of its values**, for example `material ms` or `bed 1500 x 3000`. A number after "x" is part of a size.
- Only items matching every filter are shown. With a filter, catalog products are not listed, because they have no specs.

### P7.6 Fields and values

- **Fields list:**
    - Columns: Field · Type · Keywords · Values. **New field** sits in the header.
    - Fields are shared by the department (D4). Examples: Machine Type, Model, Power (kW), Laser Source, Bed Size, Max Thickness (mm), Material.
- **The values of the selected field:**
    - Each value has its keywords (typing "ms" finds Mild steel), and the list is sorted by most used.
    - Values can be added, archived and restored.
    - **Edit field** and **Archive field** sit on the field.
    - A **Show archived values** switch.
- Fields feed the layout's item-table columns (P8) and the parameter names in spec tables.

### P7.7 Import items from Excel

From `add item.md` 8.8.

- **The file:** one file with three sheets:
    - **Items:** Item name, Model / code, Category, Item type, Unit, Price, GST %, HSN / SAC, Description, Keywords, Fixed price, Max discount %.
    - **Specs:** Item code, Section, Parameter, Value, Unit, Note, Key, Print.
    - **Sub-products:** Main code, Sub code or name, Role, Label, Qty, Per main item, Price, GST %, Default on, Note.
- **Download sample file** gives these headings. Heading synonyms are understood. A CSV is read as the Items sheet only.
- **Items that already exist** (same code or name): **Skip them** or **Update them** (a new version; quotations keep their copy).
- **Preview:** each item shows as new, update, skip or error with the reason. Nothing is saved until **Import**.
- **Sub-products are matched in this order:** an item in the same file, an item already in Items, a catalog product (by SKU or name), or else a typed name.
- **Problems reported:**
    - a row with no name
    - bad numbers
    - an item inside itself
    - two items that contain each other
    - an unknown item code in Specs or Sub-products
    - the usual save rules
- At most 300 item rows.
- It does not read photos or datasheets.

### Data

**Item:**

- `id`, `name`, `code`, `category`, `itemType`, `unit`, `price`, `tax`, `hsn`, `description`, `keywords`, `fixedPrice`, `maxDiscount`
- `specRows[]`: section, name, value, unit, note, key, print
- `subItems[]`: ref to an item or catalog product, or a typed name; role, label, qty, follows, defaultOn, price, tax, unit, note
- `image`, `datasheet`, `version`, `family` (for variants), `usage`, `lastUsed`, `archived_at`

### Real app today

**There is no product write path anywhere.** `products` are seeded and `ProductController` is read-only.

### To build

- **Tables:** `items`, `item_spec_rows`, `item_sub_products`, `spec_templates`, `spec_template_rows`, `fields`, `field_values` (with keywords).
- Department-scoped CRUD routes, with Department Admin permission for fixed prices.
- Private file storage for the photo and datasheet.
- Excel import on the server (PhpSpreadsheet, which needs approval) or in the browser as in the prototype.
- See `add item.md` sections 10–12.

**Depends on:** P1.

---

## P8 · Manage Quotation → Layouts

**Route:** `#/manage/layouts` → `/sales-executive/manage/layouts`.

**Purpose:** decide how a quotation looks, once, and reuse it. There are three kinds:

1. A **normal layout**: sections and columns on a clean page.
2. **Your own format** (E2): the quotation printed inside your PDF or image letterhead.
3. A **Word fill-in template** (E3): your own Word quotation with markers.

### P8.1 Layouts list

- **Header buttons:** **Upload my format**, **Word template** and **New layout**.
- **One card per layout:**
    - the title, a **Default** chip, the version and the author
    - a design summary: page-1 thumbnail, file, pages, writing area and added pages; or "Word fill-in template · n markers"
    - **Sections, in order**, as numbered chips
    - **Item table columns**, as chips
    - **Actions:** Edit, Preview (with sample data), Duplicate, **Set as default**, and Delete (which archives)
- **Deleted layouts (archived)** have **Restore**. Restore is refused when an active layout has the same title. When no layout is the default, the restored one becomes it.
- **Deleting the default** makes another active layout the default.

### P8.2 Layout editor

The form is on the left and a live preview with sample data is on the right.

- **Title\***: unique among active layouts.
- **Page design:** a drop box for PDF, PNG or JPG. **Try a sample design** makes a demo letterhead, and a `.docx` dropped here starts a Word template. Settings are in E2.
- **Heading printed on the quotation:** QUOTATION, OFFER, TECHNO-COMMERCIAL OFFER, and so on.
- **Use as the default for new quotations.**
- **Sections and order:** a tick box and up/down for each section:
    - Company header (shown as "Heading, number and dates" when your design already shows the company)
    - Customer details
    - Item table (required)
    - Totals
    - Images
    - Technical specifications
    - Terms
    - Signature
- **Item table columns:** up to 12, each with up/down and remove.
    - Built-in columns: Item, Description, Qty, Unit price, Discount %, GST %, Amount.
    - Field columns from P7.6, for example Model or Power (kW).
    - Add more with **Add a column…**.
    - A field column that no line fills is left out of the printed table.
- **Technical specs and what comes with an item:**
    - **Where the spec tables print:**
        - In their own section after the prices
        - Under each item, in the price table
        - Not printed (key specs only)
    - **Key specs on the item line**, for example "6 kW · 1500 x 3000 mm".
    - **"Included:" list under each item.**
    - **List optional extras the customer did not choose, with their prices.**
- **Errors:**
    - no title
    - a duplicate title
    - no Item table
    - no columns, or more than 12 columns
    - the file is still being read
    - design-file problems

### Rules

- Layouts are shared by the department (D4).
- A quotation keeps a **snapshot** of its layout, so editing the layout never changes old quotations.
- An open draft offers **Re-apply latest version** in Change layout (P3.16).
- Upgrading old data adds the Images and Technical specifications sections in a sensible place.

### Real app today

Not built. The quotation design is fixed in three places: the dompdf Blade view, the print page and the public page.

### To build

- **A `quotation_layouts` table:** title, heading, sections (JSON), columns (JSON), spec options, is_default, version, design file, word file, archived_at.
- A snapshot on each quotation.
- One shared renderer (E1).

**Depends on:** P1, E1. For field columns, P7.6.

---

## P9 · Leads

**Route:** `#/leads` (`?open={id}` opens a lead) → `/sales-executive/leads`.

**Purpose:** every saved customer requirement, and which quotations still have to be made and sent.

### Layout

1. **Heading** with **New lead**.
2. **Four count cards:**
    - New leads ("No quotation yet")
    - Drafts waiting to be sent ("Quotation made, not emailed")
    - Sent this month
    - Won this month (with "{n} won in total")
3. **Filters:**
    - search customer or requirement
    - All statuses (New, Draft, Complete, Follow-up, Won, Lost)
    - All sources (Phone, WhatsApp, Email, Walk-in, Website)
    - Salesman, which starts on "Mine"
    - From date and To date

    A hint says leads are visible to the whole department.

4. **Table:**
    - Customer (with the salesman under it)
    - Requirement (one line, search words highlighted)
    - Source
    - Date
    - Status
    - Next follow-up (an amber "Overdue · {date}" when past)
    - Action:
        - **Create quotation** (New)
        - **Open draft** (Draft)
        - **View** and **Revise** (Complete or Follow-up)
        - **View** (Won)

    Clicking a row opens the lead.

### New lead dialog

- **Customer\*:**
    - Name\*, Phone\*, Company and Email are always shown.
    - Typing a name, company or phone that matches a saved customer shows a short list. Picking one shows their card with **Change**.
    - If the typed phone belongs to a saved customer, the dialog offers **Use {name}** so no duplicate is made.
    - Otherwise a new customer is added to Customers when the lead is saved.
- **Requirement\***: up to 2,000 characters, for example "Customer needs a 5 kW laser machine that cuts 5 mm mild steel". **Find fields in the text** shows the matched values as chips.
- **Source** and **Next follow-up** (optional).

### Lead drawer (opens from the side)

- **Top row:** status and source chips, and "Saved {date} by {salesman}".
- **Customer card.**
- **Requirement**, with the matched field chips.
- **Buttons:**
    - **Create quotation** (when New): opens Create with the customer and the requirement filled, and the lines built from the text.
    - **Open latest quotation**.
    - **Follow-up**.
    - **Won**.
    - **Lost**: asks "Why was this lead lost?". A reason is required, for example "Price too high, bought elsewhere", and it shows on the lead.
- **Follow-up:** Next follow-up date and Note, with **Save follow-up** and **Mark done**.
- **Quotations:** chips "{number} · {status}".
- **Activity:**
    - Add a Call, Email or Note ("What happened?").
    - A timeline of all activity: calls, emails, notes, quotation versions and status changes.

### Rules: lead status follows its quotations

| Latest quotation           | Lead status                                 |
| -------------------------- | ------------------------------------------- |
| none                       | New (unless Won or Lost)                    |
| draft, pending or approved | Draft                                       |
| sent                       | Complete (Follow-up, Won and Lost are kept) |
| accepted                   | Won                                         |

Follow-up, Won and Lost are also set by hand. Each change is added to the activity and the audit log.

### Data

**Lead:**

- `id`, `customerId`, `ownerId`
- `text`, `matched` (field values), `source`
- `status`, `lostReason`
- `nextFollowUp`, `followNote`
- `activities[]`: type, body, at, by
- `created_at`, `archived_at`

A quotation keeps `leadId`.

### Real app today

Not built.

### To build

- **Tables:** `leads` and `lead_activities`.
- Department-scoped, visible to the whole department.
- Status sync when quotations move.
- The message reader (`parseMessage`) on the server or in the browser.

**Depends on:** P1, P6. For Create quotation, P3.

---

## P10 · Follow-ups

**Route:** `#/followups` → `/sales-executive/follow-ups`.

**Purpose:** the leads with a follow-up date, in three groups.

### Layout

- **Three cards:** **Overdue**, **Today** and **Upcoming**, each with a count.
- **Table:**
    - Customer (with the phone)
    - Requirement and note
    - Lead status
    - Date (red when overdue)
    - Salesman
    - **Open lead** and **Done**
- Leads that are Won, Lost or archived are left out.

### Rules

**Done** adds "Follow-up done: {note}" to the lead's activity and clears the date and the note.

### Real app today

- Follow-ups exist, tied to **quotations** (`quotation_follow_ups`: note, follow_up_at, status pending or completed).
- They can submit, send or accept from the follow-up dialog.

### To build

Decide whether follow-ups stay on quotations, move to leads, or both. The prototype puts them on leads only. This is still open.

**Depends on:** P9.

---

## P11 · Reports

**Route:** `#/reports` → `/sales-executive/reports`.

**Purpose:** summaries of the department's quotations and leads. Revisions count once, using the latest version.

### Layout

- **Four count cards:**
    - Quotations ("{n} including revisions")
    - Open pipeline (Pending, approved and sent value)
    - Accepted value (with the number accepted)
    - Lead win rate (won ÷ won-or-lost)
- **Quotations by status:** Status · Count · Value.
- **Leads by source:** Source · Leads · Won.
- **By salesman:** Salesman · Quotations · Sent · Accepted · Accepted value.
- **Export CSV:** Number, Customer, Status, Salesman, Total (INR), Updated.

### Real app today

A Reports page exists, with export behind `CSV_EXPORT`.

### To build

- Add the leads tables and the revision rule (latest version only).
- Keep the export behind `CSV_EXPORT`.

**Depends on:** P2. For the lead figures, P9.

---

## P12 · My Profile (login account)

**Route:** `#/account` → `/sales-executive/profile`.

**Purpose:** the login account, kept separate from what prints on quotations (D8).

### Layout

- **Login account card:** Name, Login email, Role and Department (name and code).
- A note says password and two-factor settings are unchanged.
- **Quotation details card:** explains that what customers see lives in Manage Quotation → My Profile, with **Edit quotation details**. Approvers don't see this button.

### Real app today

Exists, with Fortify name, email, password and two-factor.

### To build

Add only the link card to P5.

**Depends on:** P1.

---

## P13 · Public customer link

**Route:** `#/q/{token}` → `/q/{token}`. There is no app shell and no login.

**Purpose:** the customer's own view of the quotation.

### Layout

- **Top:** the logo, "Quotation {number}" and "Link valid until {date}".
- **Buttons:** **Print** and **Download PDF**.
- The full quotation document (E1), including hand edits, pictures, comparison and datasheets.

**Not available page:** a link that is unknown, revoked or expired shows "This quotation link is not available. The link has expired or was withdrawn. Please contact the person who sent it for a new link." The real app answers 404 and does not say which case it was.

### Rules

- Each view counts (`views`, `last_viewed_at`).
- Demo links:
    - `#/q/demo-northline-7Kp2xQ9vLm` is active.
    - `#/q/demo-deccan-expired-3Hq8` is expired.

### Real app today

- Exists, with a hashed token, 15-day expiry, `quotation_view_logs` (viewed, pdf_viewed, pdf_downloaded) and a 404 when the department is deactivated.

### To build

Draw the page with the shared document (E1), so it matches the preview and PDF, including pictures.

**Depends on:** E1.

---

## P14 · Print, View PDF and Download

**Route:** a new browser window from the **Print and download** menu, from **Full size**, or from the public page.

**Purpose:** the printable quotation.

### Behaviour

| Menu item                             | Prototype                                                         | Real app                                    |
| ------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------- |
| **Print**                             | Opens the document in a new window and opens the print dialog     | The print page                              |
| **View PDF**                          | Opens the same window without printing                            | A server PDF (dompdf), shown in the browser |
| **Download PDF**                      | Same window and print dialog, with the toast "Choose Save as PDF" | A server PDF download                       |
| **Download Word** (Word layouts only) | Gives the filled `.docx`, with any hand edits                     | A server-filled `.docx` (PHPWord)           |

- **Normal layout:** on a light page, up to 860 px wide.
- **Your own format:** exact A4 pages, already split, printed edge to edge. Choose A4 and margins "None".
- **Datasheet pages:** start on a new page.
- **Blocked pop-up:** the toast reads "Your browser blocked the new window. Allow pop-ups for this page."

### Real app today

- `pages/print/quotation.tsx` and the dompdf view `pdf/quotation.blade.php` exist.
- With `pages/public/quotation.tsx`, that makes three separate designs of the same quotation.

### To build

One renderer (E1), used by the print page, the public page and the PDF. Otherwise the three drift.

**Depends on:** E1.

---

## E1–E6 · Shared engines used by several pages

### E1 · The quotation document (one renderer)

The prototype draws every output from two functions: `buildDocument(q)` makes one payload, and `renderDocument(doc)` draws it.

They are used by:

- the live preview and the layout preview
- Print, View PDF and Download
- the public link
- Word data

**Sections, in the layout's order:**

| Section                  | Prints                                                                                                                                                                                                                                                                                                           |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Company header           | A dark bar (industry · layout title), the company name, address and GST, the salesman's name, designation, email and phone, the heading (QUOTATION) with number, issue date and valid until, and the quotation title under it. With your own format and "print company" off, only the heading, number and dates. |
| Customer details         | "Quotation for": the company, contact and address. "Contact": phone and email.                                                                                                                                                                                                                                   |
| Item table               | Photo column (when any line has a photo), the layout's columns, group headings and subtotals, add-on rows indented and tagged, key specs and "Included: …" under the name, spec tables under each item (when chosen), the optional extras not chosen (when chosen), then the comparison tables                   |
| Totals                   | Subtotal, Discount, GST, each charge (+GST), **Grand total**                                                                                                                                                                                                                                                     |
| Images                   | Up to 4 quotation images, 2 per row, with captions                                                                                                                                                                                                                                                               |
| Technical specifications | One table per item with specs, with section rows, numbered "Item 1: {name} ({code})". Compared items are left out.                                                                                                                                                                                               |
| Terms                    | Payment terms, Delivery, Warranty, Validity ("n days from the issue date (until …)"), Notes, Other terms                                                                                                                                                                                                         |
| Signature                | The signature image (or blank space), the name, designation and company                                                                                                                                                                                                                                          |

- **After the sections:** datasheet pages, one per page, for lines with **Print datasheet** ticked.
- **Hand edits:** a page typed by hand (E4) replaces the generated page everywhere.

**To build:** one React component plus one Blade (or HTML-to-PDF) view fed from the same server payload. Or render the PDF from the React page with a headless browser, which needs a decision.

### E2 · Your own format (PDF or image background)

- **Upload:** a PDF, PNG or JPG, up to 15 MB, at most 6 pages used. **Try a sample design** is also available.
- **Page use, per page of the file:**
    - Background, all pages
    - Background, page 1
    - Background, page 2 on
    - Add after quotation, for example a terms page or a company profile
    - Don't use
- **Writing area:**
    - Top, bottom, left and right in millimetres. It is found automatically as the biggest empty band between header and footer.
    - **Detect again** reruns the detection.
    - **Show the writing area in the preview** shows it as a dashed box.
- **Also print our company name and address:** leave it off when the design shows them.
- **Colour for headings and table lines:** taken from the design, or picked by hand.
- **Paging:**
    - Blocks flow into A4 pages, and a block that doesn't fit moves to the next page.
    - The item table and the terms continue on the next page, with the table header repeated.
    - Pages are numbered "Page n of m".
    - Pictures are never cut in half.
    - Datasheet pages come after the design's added pages.
- **Prototype:** PDF pages become images in the browser with PDF.js 3.11.174.
- **Real app:** dompdf cannot draw onto an existing PDF, so this needs a decision (for example, images as backgrounds, or another PDF library).

### E3 · Word fill-in template

1. **Download starter template:** a ready Word quotation with every marker in place.
2. **Design it in Word**, keeping the markers in curly brackets.
3. **Upload the `.docx`** (up to 5 MB). The prototype lists the markers it recognised and warns about:
    - a misspelled marker, which would print empty
    - a missing bracket
    - a missing item row
    - an old `.doc` file
4. **Choose it on a quotation.** A saved quotation then has **Download Word**.

**Markers** (the **Marker guide** lists them all; click one to copy it):

- **Quotation:** `{number}`, `{date}`, `{valid_until}`, `{validity_days}`, `{heading}`, `{title}`.
- **Customer:** `{customer_name}`, `{customer_company}`, `{customer_phone}`, `{customer_email}`, `{customer_address}`, `{customer_city}`, `{customer_state}`, `{customer_gst}`.
- **Company and salesman:** `{company_name}`, `{company_address}`, `{company_gst}`, `{salesman}`, `{designation}`, `{salesman_phone}`, `{salesman_email}`.
- **Item row:** one table row with `{#items}` in its first cell and `{/items}` in its last cell. Inside it:
    - `{%photo}`, `{no}`, `{group}`, `{group_start}`, `{%group_photo}`
    - `{name}`, `{description}`, `{specs}`, `{qty}`, `{unit}`, `{price}`, `{discount}`, `{gst}`, `{net}`, `{amount}`
    - `{code}`, `{key_specs}`, `{included}`, `{#is_addon}`, `{#tech_specs}{spec_section}{spec_name}{spec_value}{/tech_specs}`
    - a marker for each spec field, such as `{model}` or `{power}`
- **Technical specifications:** `{#has_products}{#products}{product_no}{product_name}{product_code}{#product_specs}{spec_section}{spec_name}{spec_value}{/product_specs}{/products}{/has_products}`.
- **Charges:** `{#charges}{name}{amount}{/charges}`.
- **Quotation images:** `{#images}`, `{%image}` and `{/images}`, each on its own line.
- **Totals:** `{subtotal}`, `{discount_total}`, `{gst_total}`, `{grand_total}`, `{grand_total_words}` (Indian words: "Rupees … Lakh … Only"), `{#has_discount}…{/has_discount}`.
- **Terms:** `{payment_terms}`, `{delivery}`, `{warranty}`, `{notes}`, `{other_terms}`.

**A Word file with its own placeholders**, such as `[Client name]`, `EST-0001` or fixed totals, fills nothing in. A yellow box then offers two choices. It appears in the layout editor and at the top of the Create page.

- **Auto-fill my Word file:**
    - It finds the placeholders and suggests a marker for each one, and each suggestion can be changed.
    - What it finds: `[bracket]` text, numbers and dates, totals rows, the item table (a header row with Description, Qty, Price or Amount), and fixed rates in total labels such as "(0%)", which it removes.
    - **Convert and use it** makes "… (QuoteFlow).docx". In that copy, the example rows become one repeating row and empty rows are removed. The design, logo and fonts stay.
    - The layout saves as a new version. Open drafts offer **Use the converted layout**, and **Download converted file** is available.
    - An "Amount" column without a GST column becomes **Amount before GST**.
    - A damaged file is refused.
- **I'll edit it myself** lists each place with the marker to type there.

**Prototype libraries:** docxtemplater 3.71.1, the free image module 1.1.1, PizZip 3.2.0, JSZip 3.10.1 and docx-preview 0.3.7, loaded from CDNs.

**Print, PDF and the link** show the browser's copy of the filled file. The content matches, but fonts and spacing can differ slightly, and a Word header may print only on page 1.

**Real app:** fill on the server with PHPWord, and make an exact PDF, for example with LibreOffice. Both need approval.

**Picture add-on quirks** (decision N6), tested on 9 December 2026 with docxtemplater 3.71.1 in Node and in Chrome:

- **It needs a text key, not the picture bytes.** Each value is a text key such as `photo:12`, and the add-on's `getImage` looks the bytes up from that key.
- **It names every picture `.png`.** So each photo is converted to a small PNG (at most 180 px wide for a product photo) before the Word file is filled.
- **It cannot repeat a picture inside one line.** `{#images}`, `{%image}` and `{/images}` must each be on their own line in Word.
- **It was written for Node's XML library, not a browser's.** In a browser it crashes, and it would write the picture links without their namespace. A small shim corrects both, only while a file is being filled.
- **It expects the file to declare the `wp:` drawing prefix.** Files saved by Word always do. For files from other tools, the declaration is added after filling.
- The add-on has had no updates since 2017 and bundles xmldom 0.1.x, which has a known security issue (CVE-2021-21366). In the prototype it only reads the department's own template, inside the browser. The real app would use PHPWord's `TemplateProcessor::setImageValue()` instead.

### E4 · Edit manually (type on the page)

- **Where:** **Edit manually**, next to **Full size** above the live preview. It needs a saved quotation that is not locked.
- **By layout:**
    - **Normal layouts:** the whole page is editable. The toolbar has Undo, Redo, Bold, Italic, Underline, and add or remove a table row.
    - **Your own format:** you type in the writing area of each page, and the pages are split again on save.
    - **Word layouts:** each line of the Word body is editable. Only the changed characters are replaced, so fonts, bold and colours stay. The header and footer are greyed out. **Download Word** includes the edits.
- **Saving:**
    - Pasted text comes in as plain words.
    - Escape and Cancel ask before throwing typing away.
    - Saving with nothing changed keeps the form.
- **After saving:**
    - "Edited by hand" shows on the page, in the dashboard list and to the approver.
    - **Totals you type are not recalculated.**
    - The form is locked so the two can't disagree.
    - **Back to the form** removes the hand edits, after asking.
    - A revision starts from the form again.
- **Security:** typed pages are cleaned before showing. Scripts, frames, forms, event attributes and `javascript:` links are removed.
- **Real app:** the server must clean hand-typed pages before customers see them. The approval rules must decide whether a hand-typed total is allowed.

### E5 · Import from file (CSV, Excel, pasted rows)

Decisions N4, N5, N7 and N8.

**Step 1: Give the file.**

- Drop or choose:
    - CSV or TSV, up to 1 MB
    - Excel `.xlsx`, up to 10 MB, read with SheetJS 0.20.3 loaded on demand; a workbook with several sheets lets you choose the sheet
    - rows pasted from Excel or Google Sheets
- Old `.xls` is refused with a plain message.
- **Download sample file:** Item, Model, Description, Qty, Unit, Unit price, Disc %, GST %, Image, and a column for every spec field.
- UTF-8 files (with or without a BOM) and older Windows-encoded files are both read correctly.

**Step 2: Match the columns.**

- Columns are guessed from the headings: "Qty", "Quantity" and "Nos" mean quantity, and "Rate" and "Price" mean unit price. A heading that matches a spec field fills that spec.
- Each column has a dropdown with **Ignore this column**.
- Choices are remembered for files with the same headings.

**Step 3: Check the rows.**

| Status                      | Meaning                                                              |
| --------------------------- | -------------------------------------------------------------------- |
| **Catalog match** (green)   | Keeps the catalog price and discount cap, whatever the file says     |
| **Saved item** (blue)       | Found in Items                                                       |
| **New line** (grey)         | A free line with the file's price and unit                           |
| **Needs attention** (amber) | The reason is shown, for example no quantity or an unreadable number |
| **Skipped**                 | An empty or total row ("Total", "GST", "Grand total")                |

- Numbers like `1,25,000`, `₹ 1,25,000.00` and `1.25 L` mean 125000. Quantities like "2 nos" and "two" are read.
- Text is never guessed into a number.
- Every row has a tick box and an editable quantity.
- At most 500 rows are read and 50 lines per quotation are allowed. Extra rows show but can't be ticked.

**Step 4: Show in one click.**

- No lines are added. The ticked rows become chips under **Add in one click** (P3.6). A new import replaces the chips.
- **Use the customer from the file:** a saved customer is matched by phone first.
- **Keep the file as the customer requirement.**
- History records "12 items from enquiry.csv ready to add in one click".

**Pictures:**

- A Photo or Image column is matched by file name to pictures added in the dialog.
- Pictures inside the Excel file are attached to their row automatically, whether floating over the row or placed in a cell (N8).
- A picture from the sheet wins over a file-name match.
- Web links are not downloaded.

**Safety:** a cell starting with `=`, `+`, `-` or `@` is text, never a formula.

**Real app:**

- Behind the existing `CSV_IMPORT` feature (or always on; still open).
- The server still recalculates prices, so an imported price is only a faster way of typing it.

### E6 · Pictures

Decisions N1, N2, N3, N12 and N13.

- **Product photo:**
    - One per line, at the left of the item row (N2), in a narrow Photo column that appears only when a line has one.
    - Add it with the picture button at the front of the line: choose a file, drop or paste a picture, or use a sample photo.
    - A saved item's photo comes along onto new quotations.
- **Group picture:** one per group heading, printed at the left of the heading row.
- **Quotation images:**
    - Up to 4, with captions, in the Images section.
    - The Images card was removed from the Create page (N13). Images already saved still print, and their × on the preview removes them.
- **Removing:**
    - **×** on the form and on the preview removes one picture, with Undo for 8 seconds.
    - **Remove all product photos** removes every product photo and group picture at once, with Undo.
    - Removing never changes the saved item's photo.
- **Hide all images:** hides every picture everywhere without deleting any.
- **Size:**
    - PNG, JPG or WebP files up to 5 MB.
    - Shrunk to at most 800 px and re-saved as JPEG.
    - A picture under 300 px gets a "may look blurry" heads-up in Checks, which never blocks.
- **History:**
    - Pictures are copied into the quotation on save, like prices.
    - A revision starts with the pictures of the version it came from.
- **Locked quotations:** no ×.
- **Pages edited by hand:** pictures are part of the typed page.
- **Word:** see E3.
- **Real app:**
    - Store pictures privately, per department.
    - Re-save each upload with PHP's image tools, which strips location data and rejects fake images.
    - Show them on the customer link only through its checked link.
    - Read them from the server's own disk for the PDF.
    - Needs new columns: `quotation_items.image_path` and a `quotation_images` table.

---

## Decisions

### N1–N13: import, manual entry and pictures (9 December 2026)

| #   | Question                         | Decision                                                                                                                                                                                                                               |
| --- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| N1  | Where do pictures go?            | **Both.** A product photo on each item line, and up to 4 general quotation images.                                                                                                                                                     |
| N2  | Product photo position           | **At the left, at the front of the item row:** the first column of the item table.                                                                                                                                                     |
| N3  | Removing photos                  | A **×** on every photo removes that one. **Remove all product photos** removes every product photo at once. Both are one click, with **Undo**.                                                                                         |
| N4  | Import file types                | **CSV, rows pasted from a spreadsheet, and Excel `.xlsx`.** SheetJS is loaded only when an Excel file is chosen.                                                                                                                       |
| N5  | Customer in the file             | **Yes, as an option.** A tick box. A saved customer is matched by phone first.                                                                                                                                                         |
| N6  | Pictures in Word layouts         | **They must print.** The prototype uses the free add-on `docxtemplater-image-module-free` 1.1.1 (MIT).                                                                                                                                 |
| N7  | What "Add in one click" shows    | **Only the items of the imported file.** Importing adds no lines; each ticked row becomes a chip, and one click adds that line. A new import replaces the chips.                                                                       |
| N8  | Pictures inside an Excel file    | **Attached to their row automatically**, whether floating over a row or placed in a cell. A picture from the sheet wins over a file-name match.                                                                                        |
| N9  | Items that are not machines      | **Free lines** with any name, a unit, a price, a description and GST. A file row that matches nothing becomes a free line.                                                                                                             |
| N10 | One generic line for everything  | **Every line is the same plain line:** name, qty, unit, unit price, discount and amount, with Description and GST under _Details_. An empty line always waits at the end. A spec column that no line fills is left out of the print.   |
| N11 | Items inside an item             | **Groups, where the main item is only a heading**, each item with its own price. All items count in the total, and the heading shows the subtotal. **Ungroup** and **Remove the group and its items**, with Undo. Word gets `{group}`. |
| N12 | A picture for a group            | **One picture per group heading**, printed at the left of the heading row, with × and Undo. In Word, `{%group_photo}` and `{#group_start}…{/group_start}` print on the group's first item.                                             |
| N13 | Images card, and hiding pictures | **The Images card is removed.** **Hide all images**, under _From and signature_, hides every picture everywhere without deleting any.                                                                                                  |

### A1–A14: Items

See `add item.md` section 9. The prototype follows the recommended answer to each, and none was answered one by one.

### D1–D13: Manage Quotation v3 plan

See `../sales_exceutive.md` section 11.2. The prototype follows them:

- **D1:** catalog lines keep the catalog price and a cap of up to 25 %; other lines are priced by the salesman.
- **D2:** customers are department-wide.
- **D3:** only logged-in department approvers approve.
- **D4:** libraries and layouts are shared within the department.
- **D6:** Return with comment goes to Draft, and Edit on a sent quotation creates a revision.
- **D8:** the profile is per salesman.
- **D9:** the new sidebar.
- **D11:** hand-typed customers are saved automatically.
- **D12:** discount and GST are per line, with "All lines".
- **D13:** no self-approval.

**D7** (remove Duplicate quotation) is open. _Repeat past items_ (P3.6) copies items into the current draft and does not create a new quotation. Keep it, or drop it, when D7 is decided.

---

## What the prototype only simulates

| Area                  | Prototype                                                                        | Real app needs                                                   |
| --------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Login and people      | **View as** switch                                                               | Logged-in user and memberships                                   |
| Storage               | Browser `localStorage`; pictures and files in their own key, so space is limited | Database and private file storage                                |
| Email                 | Recorded in history, never sent                                                  | Queued mail with SMTP (today the mail setting writes to the log) |
| PDF                   | Print window, "Save as PDF"                                                      | dompdf (or another engine) on the server                         |
| Money                 | Worked out in the browser                                                        | Server recalculates on save                                      |
| Links                 | Token stored in plain text                                                       | SHA-256 hash, shown once, 15-day expiry                          |
| Excel and PDF reading | SheetJS, JSZip and PDF.js in the browser, from CDNs                              | Server or browser, with approval                                 |
| Word                  | docxtemplater and others in the browser                                          | PHPWord on the server, and maybe LibreOffice for exact PDFs      |

---

## Still open for the real app

1. **Images feature:** a new feature that a Super Admin turns on per department, or always on?
2. **Import permission:** follow the existing `CSV_IMPORT` feature, or always on for sales executives?
3. **Follow-ups:** on leads (prototype), on quotations (real app today), or both?
4. **D5–D13** to be accepted or changed, **D7** in particular.
5. **SMTP details**, without which email goes to the log file.
6. **Your own format:** how to print onto an uploaded PDF on the server.
7. **Word:** PHPWord and an exact PDF engine need approval.
8. **Hand-typed totals:** allowed after approval, or must approval see the form's totals?
9. **Currency:** India-only (GST, ₹), or multi-currency? The real app defaults to USD today, and `QuotationCalculator` does not check that one quotation uses one currency.
10. **New Composer or npm packages** (PhpSpreadsheet, PHPWord) each need approval.

---

## Tests run on the prototype

All tests ran in headless Chrome against the prototype. The only browser error in every run is a missing favicon on the test server.

| Test                  | Checks | Covers                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Import and pictures   | 90     | Product photos, × and Undo, Remove all, quotation images, Excel import (cover sheet skipped, guessed columns, "2 nos", "₹ 32,50,000", "1.25 L", total row skipped, catalog price kept, photos by file name, customer and requirement from the file), Add in one click, pictures inside Excel, free lines and units, groups and group pictures, Hide all images, CSV and pasted rows, Word with photos, saving and reload |
| Items phases 1–2      | 60     | Templates, editor, spec sheet, paste a table, sub-products, kits on a quotation, numbering 1 and 1.1, groups with add-ons, "Update this line", Word data, layout spec options                                                                                                                                                                                                                                            |
| Items phase 3         | 35     | Find by spec, Excel import of items (new, skip, update, errors), datasheets (plain and own format), comparison, requirement match                                                                                                                                                                                                                                                                                        |
| Items for any product | 11     | Bottle, laptop and service quick start; spec search on a laptop; old data gets the new templates                                                                                                                                                                                                                                                                                                                         |
| Item → quotation flow | 12     | Real search box, the template rows copied in order, included and optional sub-products, an extra item's own specs, print, update on an extra line                                                                                                                                                                                                                                                                        |
| Delete and Delete all | 8 + 11 | Confirm text, sub-product becomes typed, quotations unchanged, Undo, filtered delete                                                                                                                                                                                                                                                                                                                                     |
| Smoke and upgrade     | 3 + 2  | Every page and every demo quotation opens without errors, every quotation renders and builds Word data, old saved data upgrades                                                                                                                                                                                                                                                                                          |

**Not tested:**

- an `.xlsx` saved by real Microsoft Excel with pictures in it
- opening a downloaded Word file in Microsoft Word itself
- the page split of the Images section in your own format
- uploading a real PDF datasheet through the file chooser
- the print window itself

---

## Prototype files

```
index.html                    entry point
problems-and-solutions.html   the three problems and how the prototype solves them, as diagrams
css/styles.css                QuoteFlow theme (navy sidebar, slate content, white cards, blue-600)
js/core.js                    helpers, icons, modal, confirm, autocomplete, toast (with Undo), CSV
js/data.js                    demo data (fictional), spec templates, sample item specs
js/store.js                   state, localStorage, workflow transitions, snapshots, revisions, lead status sync
js/library.js                 search and ranking, keywords, message reading, requirement checklist, totals, checks
js/items.js                   Items: editor, spec table, paste a table, templates, sub-products, line spec panel   (P7, P3.7)
js/items-extra.js             find by spec, requirement match, comparison, datasheets, Excel import of items       (P7, P3.9)
js/images.js                  pictures: store, picker, sample photo, PNGs for Word                                 (E6)
js/import.js                  Import from file: CSV, pasted rows, Excel, column guessing, row checks                (E5)
js/document.js                the one quotation document                                                          (E1)
js/design.js                  your own format: reading PDF and images, writing area, A4 pages                      (E2)
js/word.js                    Word template: markers, starter, filling, preview, auto-fill, Download Word          (E3)
js/handedit.js                Edit manually                                                                        (E4)
js/pages/dashboard.js         P2
js/pages/builder.js           P3, P4
js/pages/manage.js            P5, P6, P7 list, P8
js/pages/leads.js             P9
js/pages/other.js             P10, P11, P12, P13
js/app.js                     P1: sidebar, top bar, router, leave guard
samples/                      test files: CSV, Excel with pictures, pictures, rows to paste, Word template
```

# Add item: products, technical specifications and sub-products

**Status:** phases 1, 2 and 3 are built in the prototype (9 December 2026), following the recommended answer to every decision A1 to A14 (section 9). These can still change. The real app is not changed.

**Built differently from this plan, or not yet:**

- The Word starter template does not yet include a specs table. The markers exist and are listed in the Marker guide (8.10).
- Word marker names differ from 8.10. In the item row they are `{#tech_specs}{spec_section}{spec_name}{spec_value}{/tech_specs}`, `{key_specs}`, `{included}` (one line of text) and `{#is_addon}`. The top level has `{#products}{product_no}{product_name}{product_code}{#product_specs}…{/product_specs}{/products}`. There is no separate unit marker: `spec_value` includes the unit.
- Included items are a list on the main line, printed as "Included: …", not separate lines. Chosen optional extras are real priced lines numbered 1.1, 1.2.
- A spec table taller than one A4 page is not split across pages; whole tables move to the next page (`data-split`).
- "Used in" shows only a count, in the editor header.
- Find by spec (8.6) filters on every spec row, not only key specs, and shows only items that match every filter. It does not rank partial matches.
- Requirement match (8.7) treats Power as an exact match: "asked 5 kW, quoted 6 kW" is flagged too, not only a lower power. "Max …", thickness, capacity and "up to" parameters are "at least".
- The comparison (8.5) is one switch per quotation, **Print a comparison table**, not a per-group button. It compares the items of each category that has 2 or more. Not in Word files.
- Datasheets (8.9) are stored with the item (first 4 pages) and ticked per line with **Print datasheet**. Not in Word files or hand-edited pages. A sample datasheet can be drawn from the specs to try the feature.
- Excel import (8.8) does not read item photos or datasheets.
- A chosen optional extra that is itself an item brings that item's spec table, code, HSN and photo to its line (added 9 December 2026). Its own sub-products are not pulled in (one level, 6.x).
- Items can also be **deleted** (asked for on 9 December 2026), not only archived as 8.11 says. Quotations keep their copy; where the item is a sub-product of another item it becomes a typed line with the same name and price. Undo for 8 seconds. **Delete all** deletes every item the list shows (or only the ones a search or filter shows), with one confirmation and Undo for 10 seconds.
  **Scope:** the clickable prototype in `MVP1sale_exceutive/` first. The real Laravel app changes only after the prototype is approved (section 11).
  **Related:** `newquotation.md` (import, pictures, generic lines N10, groups N11), `README.md` (Items and Fields library), `../sales_exceutive.md` (the real module today).

## Contents

1. [The idea in short](#1-the-idea-in-short)
2. [What exists today](#2-what-exists-today)
3. [What an item holds](#3-what-an-item-holds)
4. [The Add item screen](#4-the-add-item-screen)
5. [Technical specifications table](#5-technical-specifications-table)
6. [Sub-products](#6-sub-products)
7. [Using items on a quotation](#7-using-items-on-a-quotation)
8. [Features that make it work well](#8-features-that-make-it-work-well)
9. [Decisions needed](#9-decisions-needed)
10. [Building it in the prototype](#10-building-it-in-the-prototype)
11. [How it fits the real app later](#11-how-it-fits-the-real-app-later)
12. [Checks to run when built](#12-checks-to-run-when-built)

---

## 1. The idea in short

The salesman, or the office, enters each product **once**: its name and price, its **technical specifications as a table**, and its **sub-products**. A sub-product is something that comes with the product, such as a chiller, a nozzle kit, a stabiliser, installation or a spare part.

When a quotation is made, picking the product brings everything along:

- the product line with its price
- the included sub-products, listed under it
- the optional extras, ready to tick
- the technical specification table, printed for that product

So a full techno-commercial quotation takes a few clicks instead of retyping specs from a brochure every time.

Everything can be typed by hand. Nothing is fetched from outside. Every value stays editable on the quotation, and changing it there never changes the saved item.

**It works for any product,** not only machines. A laser cutter, an office chair, a pump or a software licence each get their own spec table and sub-products.

---

## 2. What exists today

### In the prototype

| Exists                         | Where                               | What it does                                                                     | What this plan changes                                                                  |
| ------------------------------ | ----------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| **Fields and values**          | Manage Quotation → Items and Fields | Spec names (Power, Material, Bed Size…) with units, keywords and dropdown values | Kept. They become the suggestions for spec parameter names.                             |
| **Saved items**                | Same tab                            | Name, description, price, GST, a few spec values, template flag                  | Grows into the full item (section 3). Existing saved items keep working.                |
| **23 Industrial Laser models** | Saved items                         | Name and category only; specs and price left empty                               | Ready to have their spec tables and sub-products filled in.                             |
| **Catalog products**           | Demo data                           | Chiller, nozzle kit, installation, AMC… with fixed prices                        | Can be used as sub-products.                                                            |
| **Generic item line (N10)**    | Create page                         | Name, qty, unit, price, discount, GST on one plain line                          | Kept. Specs open behind a button instead of boxes on the line.                          |
| **Groups (N11)**               | Create page                         | A heading with priced items under it                                             | Kept for free grouping. A product with sub-products is a different block (decision A6). |
| **Spec columns in layouts**    | Layouts                             | A spec field can be a column of the item table                                   | Kept for short specs. The full table prints in its own section (decision A3).           |

### In the real app

The `products` table has one plain-text `specifications` column, no sub-products, and **no screen to add or edit products**. The catalog is filled by seeders only. See section 11.

---

## 3. What an item holds

An **item** is one product or service in the department's library. Every item has four parts.

### 3.1 Basic details

| Field             | Example                                             | Rule                                                         |
| ----------------- | --------------------------------------------------- | ------------------------------------------------------------ |
| Item name         | Future X Metal Laser Cutting Machine                | Required, unique in the department (ignoring case)           |
| Model / code      | FX-3015-3KW                                         | Optional, unique if given                                    |
| Category          | Metal laser cutting machine                         | From the Machine Type values, or typed                       |
| Item type         | Product, Accessory, Spare part, Consumable, Service | Used for filters and for sub-product labels                  |
| Unit              | nos, set, kg, m, hours, days, lot                   | Same list as free lines (N9)                                 |
| Price             | 28,50,000                                           | Optional. Default price on a quotation (decision A8)         |
| Fixed price       | on / off                                            | On: catalog rules apply, the salesman cannot change it (D1)  |
| Max discount %    | 5                                                   | Only for fixed-price items                                   |
| GST %             | 18                                                  | 0 to 100                                                     |
| HSN / SAC code    | 8456                                                | Optional; prints if the layout asks for it                   |
| Short description | Fiber laser cutter with automatic focus head        | One or two lines, printed under the item name                |
| Keywords          | cutter, fiber, fx, 3015                             | Help the search find it                                      |
| Photo             | future-x.jpg                                        | Same picture rules as `newquotation.md`                      |
| Datasheet         | future-x-brochure.pdf                               | Optional PDF, can be added after the quotation (feature 8.9) |

### 3.2 Technical specifications

A table of rows: section, parameter, value, unit and note. See section 5.

### 3.3 Sub-products

A list of other items, or typed lines, that come with this item: included or optional. See section 6.

### 3.4 Status and history

Active or archived, created by, last changed by and when, a version number that goes up on every save, and a **Used in** list of quotations.

---

## 4. The Add item screen

**Where:** Manage Quotation → **Items**. There is an **+ Add item** button at the top of the list. The same button sits in the item search on the Create page, so a missing product can be added without leaving the quotation (decision A1).

The item list shows photo, name, model, category, price, spec rows filled, sub-product count, and a completeness badge. Filters: category, item type, archived, and "incomplete only".

**The editor is one full page with four tabs.** The tab names show counts, so it is clear what is filled.

```
┌──────────────────────────────────────────────────────────────────────────┐
│ ← Items     Future X Metal Laser Cutting Machine         [Save] [Cancel] │
│             FX-3015-3KW · Metal laser cutting machine · v4                │
├──────────────────────────────────────────────────────────────────────────┤
│  Basic details │ Technical specs (18) │ Sub-products (4 + 3) │ Photo & files │
├──────────────────────────────────────────────────────────────────────────┤
│  Spec template: [Laser cutting machine ▾]   [Paste a table]  [Copy from…] │
│                                                                          │
│  Section        Parameter            Value             Unit    Key  Print │
│  ─────────────────────────────────────────────────────────────────────── │
│  Laser source   Laser power          3                 kW      ★     ✓   │
│                 Laser source make    Raycus                          ✓   │
│  Machine        Working area         1500 x 3000       mm      ★     ✓   │
│                 Max cutting (MS)     12                mm      ★     ✓   │
│                 Positioning accuracy ±0.03             mm            ✓   │
│  Electrical     Power supply         415 V, 3 phase, 50 Hz           ✓   │
│  ┄┄┄┄┄┄┄┄┄┄┄┄   [type a parameter…]                                       │
│                                                                          │
│  Completeness: 17 of 18 values filled · missing: Machine weight          │
└──────────────────────────────────────────────────────────────────────────┘
```

**Saving:**

- **Save** checks the rules in section 8.12, then asks "Save changes to Future X? Quotations already made keep their copy."
- **Save and add another** clears the form but keeps the category and spec template.
- **Save as a variant** copies the item under a new name (feature 8.3).
- Leaving with unsaved changes asks first, as the Create page already does.

---

## 5. Technical specifications table

### 5.1 The table

Every item has one spec table. Each row has:

| Column     | Meaning                                           | Example                                     |
| ---------- | ------------------------------------------------- | ------------------------------------------- |
| Section    | Optional heading that groups rows                 | Laser source, Machine, Electrical, Software |
| Parameter  | What is measured                                  | Laser power                                 |
| Value      | Text or a number                                  | 3, or "415 V, 3 phase"                      |
| Unit       | Optional                                          | kW, mm, m/min                               |
| Note       | Optional, small text                              | "at 1 mm SS"                                |
| Key spec ★ | Short summary on the item line and in comparisons | Up to 4 per item                            |
| Print ✓    | Off keeps an internal row off the quotation       | "Supplier lead time"                        |

**Typing it should feel like a spreadsheet:**

- **Tab** moves to the next cell. **Enter** on the last row adds a new row.
- An empty row always waits at the bottom, as on the Create page.
- Rows can be dragged to reorder. A ⋯ menu offers Move up, Move down, Duplicate row, Delete row, and Insert section heading.
- **Parameter** suggests names from the Fields library using its keywords (decision A2). Typing "kw" suggests _Power (kW)_ and fills the unit. A new name can be added to the library from the same box.
- **Value** suggests the field's saved values, for example _Mild steel_ for Material.
- **Unit** suggests common units, and the field's unit when the parameter comes from the library.

### 5.2 Spec templates

A **spec template** is the list of parameters a category always has, with empty values. Examples: _Laser cutting machine_ (18 rows), _Laser welding machine_ (12 rows), _Chiller_ (6 rows).

- Choosing a category on a new item loads its template, so the salesman only fills the values.
- All items of one category then have the same rows in the same order. That makes comparisons (8.5) and spec search (8.6) work.
- Templates are made in Manage Quotation → Items → **Spec templates**, or from any item with **Save these rows as a template**.
- Changing a template never changes existing items. Each item can still add or remove its own rows.

### 5.3 How specs print

Decided by the layout (decision A3). Three choices:

1. **Technical specifications section** (recommended default). After the price table, one table per product, titled to match the item row: "Item 1 – Future X Metal Laser Cutting Machine". Section headings become shaded rows. This is how most techno-commercial offers look.
2. **Under each item.** A compact two-column table directly under the item's row in the price table.
3. **Hidden.** Only key specs print, in the item's description line.

In every choice, the **key specs** (★) can also print on the item line, for example "3 kW · 1500 x 3000 mm · up to 12 mm MS". Rows with **Print** off never print.

```
TECHNICAL SPECIFICATIONS

Item 1 – Future X Metal Laser Cutting Machine (FX-3015-3KW)
┌───────────────────────────────┬──────────────────────────────┐
│ LASER SOURCE                                                   │
├───────────────────────────────┼──────────────────────────────┤
│ Laser power                   │ 3 kW                         │
│ Laser source make             │ Raycus                       │
├───────────────────────────────┴──────────────────────────────┤
│ MACHINE                                                        │
├───────────────────────────────┬──────────────────────────────┤
│ Working area                  │ 1500 x 3000 mm               │
│ Max cutting thickness (MS)    │ 12 mm                        │
└───────────────────────────────┴──────────────────────────────┘
```

_The values above are sample values for the plan, not real Future X data._

---

## 6. Sub-products

### 6.1 What a sub-product is

A sub-product is another item (or a typed line) attached to a main item, with a **role** (decision A4):

| Role         | Meaning                                 | Price         | On the quotation                                                                                 |
| ------------ | --------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------ |
| **Included** | Standard supply, part of the main price | None          | Listed under the main item as "Included", no price, not in the total                             |
| **Optional** | Offered extra the customer may choose   | Its own price | Offered as a tick box. Ticked: becomes a priced line under the main item and counts in the total |

Each sub-product also has:

- **Label:** Accessory, Spare part, Consumable or Service. Used to group the list ("Optional accessories", "Recommended spares").
- **Quantity per main item:** for example 2 protective lenses per machine.
- **Quantity follows the main item:** on (default), so 2 machines bring 4 lenses; off, so it is a fixed quantity such as "1 installation visit".
- **Ticked by default:** for optional extras that are usually sold, such as a stabiliser. The salesman can untick.
- **Note:** for example "Required for 3-phase sites".

### 6.2 The sub-products tab

```
Sub-products of Future X Metal Laser Cutting Machine

INCLUDED (part of the machine price)
  Water chiller 3 kW             1 per machine    Accessory
  Fume extraction unit           1 per machine    Accessory
  CypCut CNC software licence    1 per machine    Service
  Installation and training      2 days, fixed    Service
  [+ add included item]

OPTIONAL (customer may choose)                         Price     Default
  Servo stabiliser 30 kVA        1 per machine   ₹1,85,000    ☑
  Nozzle kit (20 nozzles)        1 per machine   ₹   12,500   ☐
  Protective lens pack           2 per machine   ₹    4,800   ☐
  Annual maintenance contract    1 per machine   ₹   95,000   ☐
  [+ add optional item]
```

- **+ add** opens a search over all items. The same search can add a **typed line** that is not in the library, or create a new item on the spot.
- A sub-product that is itself a library item keeps its own price, GST, photo and spec table. Its price shows here but is changed on its own item, unless it is a typed line.
- **Depth:** one level only (decision A9). A sub-product's own sub-products are not pulled in. An item can never contain itself, and two items can never contain each other. Both are refused on save.

### 6.3 How sub-products print

```
#  Item                                            Qty   Unit price      Amount
1  Future X Metal Laser Cutting Machine              1  28,50,000.00  28,50,000.00
   3 kW · 1500 x 3000 mm · up to 12 mm MS
     Included: Water chiller 3 kW (1), Fume extraction unit (1),
     CypCut CNC software licence (1), Installation and training (2 days)
   1.1 Servo stabiliser 30 kVA                       1   1,85,000.00   1,85,000.00
   1.2 Nozzle kit (20 nozzles)                       1      12,500.00      12,500.00
```

- **Included** items print as one "Included:" line under the main item (recommended), or as indented rows marked "Included" in the amount column. This is a layout choice.
- **Chosen optional** items print as numbered priced rows (1.1, 1.2) under their main item. They count in the total.
- **Optional items not chosen** can print in their own section, "Optional extras (not included in the total)", if the layout turns it on (decision A5). Off by default.

---

## 7. Using items on a quotation

### 7.1 Picking an item

Typing a name on an item line (the existing N10 line) shows suggestions with photo, model, key specs and "4 included · 3 optional". Picking one:

1. Fills the line: name, model, unit, price, GST, short description and photo.
2. Lists the **included** sub-products under the line, quantities scaled to the line's quantity.
3. Opens a small **Optional extras** panel under the line with tick boxes, prices and "Add 2 ticked". Items marked "ticked by default" are already ticked.
4. Copies the **spec table** into the quotation line. It is now this quotation's copy.

Changing the main quantity updates the included and chosen optional quantities that follow it. One click on **Remove** removes the main item and its sub-products together, with Undo.

### 7.2 Changing specs for one quotation

Each line has a **Specs (18)** button that opens the line's spec table in a side panel, in the same grid as the Add item screen.

- Any value can be changed, any row hidden or added, for this quotation only.
- A changed value gets an amber dot and "Standard: 3 kW". **Reset to standard** puts the saved value back.
- The approver sees "3 spec values changed from standard" on the quotation (decision A11).
- **Save to item** offers to write the changes back to the library item, for people allowed to edit items. It asks first.

### 7.3 When the saved item changes later

The quotation keeps its own copy (decision A10). This follows the same rule as prices and customer details today.

- A **sent** quotation never changes.
- An open **draft** whose item was changed shows a heads-up: "Future X was updated on 12 Dec (v5). **Update this line** / Keep as is". Update shows what will change before applying it.

### 7.4 Locked and hand-edited quotations

The same rules as today apply. Submitted, approved and sent quotations are locked until **Edit**. If the page was edited by hand, the specs are part of the typed page.

---

## 8. Features that make it work well

These features turn the idea into something faster than typing. Each is marked with the phase it belongs to (section 10).

| #    | Feature                                        | What it does                                                                                                                                                                                                                                                                          | Phase |
| ---- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| 8.1  | **Spec templates per category**                | Same rows for every item in a category; only values to fill (5.2)                                                                                                                                                                                                                     | 1     |
| 8.2  | **Paste a table**                              | Paste rows copied from Excel, Word or a PDF brochure. Each line is split on a tab, a colon, or two or more spaces into parameter and value; "3 kW" splits into value and unit. A preview shows the rows before adding them.                                                           | 1     |
| 8.3  | **Copy from another item / Save as a variant** | Start a 6 kW model from the 3 kW one: specs and sub-products are copied, then only the changed values are edited. Variants are linked as a family, such as Future X 3 / 6 / 12 kW.                                                                                                    | 1     |
| 8.4  | **Completeness badge**                         | "17 of 18 specs · no photo · no price" on the item and in the list. **Incomplete only** filter. On a quotation, Checks warns "Item 1 has an empty spec: Machine weight". This is a heads-up, not a block.                                                                             | 1     |
| 8.5  | **Comparison table**                           | When a quotation has 2 or more items of the same category, **Add comparison** prints a side-by-side table: parameters down, models across, differences highlighted. Useful for "Option A / Option B" offers.                                                                          | 3     |
| 8.6  | **Find by spec**                               | The item search accepts spec filters: "power ≥ 3 kW", "material MS", "bed 1500 x 3000". It ranks items whose key specs match.                                                                                                                                                         | 3     |
| 8.7  | **Customer requirement match**                 | The existing requirement checklist also compares against spec values: "asked 5 kW, quoted 3 kW" shows amber; "asked MS up to 10 mm" shows green when Max cutting (MS) ≥ 10.                                                                                                           | 3     |
| 8.8  | **Import items from Excel**                    | One file with three sheets: _Items_, _Specs_ (item code, section, parameter, value, unit) and _Sub-products_ (main code, sub code or name, role, qty). Same column matching and row checks as the quotation import in `newquotation.md`. **Download sample file** gives the headings. | 3     |
| 8.9  | **Datasheet after the quotation**              | An item's PDF brochure can be added after the quotation pages with one tick. The prototype already does this with "Add after quotation" pages in `design.js`.                                                                                                                         | 3     |
| 8.10 | **Word markers**                               | `{#specs}{spec_section}{spec_name}{spec_value}{spec_unit}{/specs}` inside a product loop; `{key_specs}` on the item row; `{#included}{name} ({qty}){/included}`; `{#optional_extras}…{/optional_extras}`. Listed in the Marker guide.                                                 | 2     |
| 8.11 | **Used in, and archive**                       | An item shows the quotations that used it. Items are archived, never deleted: hidden from search, still printed on old quotations, and can be restored.                                                                                                                               | 1     |
| 8.12 | **Rules on save**                              | Name required; no duplicate name or model; parameter required on any row that has a value; no two rows with the same section and parameter; up to 4 key specs; at most 150 spec rows and 50 sub-products; no item inside itself or a loop; price and GST are numbers.                 | 1     |
| 8.13 | **Undo everywhere**                            | Removing a spec row, a sub-product or an item with its sub-products shows **Undo** for 8 seconds, as photos do today.                                                                                                                                                                 | 1–2   |

---

## 9. Decisions needed

Each has a recommendation. The plan follows the recommendation until you choose otherwise. They will be asked **one at a time**, starting with A1.

| #       | Question                                                          | Recommendation                                                                                                                               | Why it matters                                                                      |
| ------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| **A1**  | Where do items live?                                              | Manage Quotation → **Items** tab (Fields stay as a sub-section), plus **+ Add item** inside the Create page search                           | Decides the navigation                                                              |
| **A2**  | Spec parameter names: free text, or only from the Fields library? | **Suggested from Fields, new names allowed** and added to the library                                                                        | Free text is flexible; the library keeps names consistent for comparison and search |
| **A3**  | Where does the spec table print?                                  | **Own section after the price table**, one table per product; layout can switch to "under each item" or "hidden"; key specs on the item line | Decides how every quotation looks                                                   |
| **A4**  | Sub-product roles                                                 | **Included** (no price) and **Optional** (priced, tick to add), labelled Accessory, Spare part, Consumable or Service                        | Covers standard supply, extras and spares without more roles                        |
| **A5**  | Optional extras the customer did not choose                       | **Not printed by default**; a layout switch prints them as "Optional extras (not included in the total)"                                     | Some customers like to see choices; others want a clean offer                       |
| **A6**  | Product with sub-products vs groups (N11)                         | **Both exist.** A product block has a **priced main row** and sub-products under it. An N11 group has an **unpriced heading**.               | N11 made the heading unpriced; a machine needs its own price                        |
| **A7**  | Who may add and edit items?                                       | **Everyone in the department** (as D4). Price and max discount of **fixed-price** items only by approvers.                                   | Wrong specs or prices reach customers                                               |
| **A8**  | Item price on a quotation                                         | **Default price, editable** (a custom line under D1), unless the item is marked **Fixed price**, which follows catalog rules                 | Keeps D1's hybrid pricing                                                           |
| **A9**  | How deep can sub-products go?                                     | **One level**                                                                                                                                | Deeper nesting makes printing and quantities confusing                              |
| **A10** | Item changed after it was quoted                                  | **Quotation keeps its copy**; open drafts offer **Update this line**                                                                         | Same snapshot rule as prices today                                                  |
| **A11** | Changing specs on one quotation                                   | **Allowed**, marked as changed, shown to the approver                                                                                        | A sales promise of "6 kW" on a 3 kW machine must be seen before approval            |
| **A12** | Comparison table                                                  | **Available** when 2 or more items share a category, switched on per quotation                                                               | Not every quotation needs it                                                        |
| **A13** | Bulk import of items with specs                                   | **Yes, in phase 3**, with the 3-sheet Excel file                                                                                             | Entering 23 models by hand is slow                                                  |
| **A14** | Datasheet PDF after the quotation                                 | **Yes, in phase 3**, one tick per item                                                                                                       | Customers often ask for the brochure                                                |

---

## 10. Building it in the prototype

### 10.1 Phases

| Phase                   | Builds                                                                                                                                                                                                                           | Done when                                                                                     |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| **1. Item master**      | Items tab, list with filters, Add item editor (4 tabs), spec grid with sections, spec templates, paste a table, copy and variants, sub-products tab, completeness, archive, Used in, save rules                                  | A full item with 18 specs and 7 sub-products can be entered by hand and found again           |
| **2. On the quotation** | Item suggestions with key specs, included lines, Optional extras panel, quantities that follow, line spec panel with changed markers, specs section in the document, sub-product printing, Word markers, "item changed" heads-up | Picking Future X builds the full block and prints specs in preview, print, PDF, link and Word |
| **3. Helpers**          | Comparison table, find by spec, requirement match on specs, Excel import of items, datasheet after quotation                                                                                                                     | Each helper works on the demo data                                                            |

### 10.2 Files

| File                  | Change                                                                                                                                                                                                                                                                             |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `js/data.js`          | Items gain `code`, `category`, `itemType`, `unit`, `hsn`, `fixedPrice`, `maxDiscount`, `specRows`, `subItems`, `version`. New `specTemplates`. Sample specs and sub-products for 2–3 demo items, marked as samples. Existing saved items are converted on load with safe defaults. |
| `js/store.js`         | Item save, version, archive and restore; loop check for sub-products; copying specs and sub-products onto a quotation line; "item changed" detection on drafts                                                                                                                     |
| `js/pages/manage.js`  | Items tab: list, Add item editor, spec grid, templates, sub-products tab, paste dialog                                                                                                                                                                                             |
| `js/library.js`       | Parameter and unit suggestions; paste-a-table reader; find by spec; requirement match on spec values; completeness; save rules                                                                                                                                                     |
| `js/pages/builder.js` | Suggestions with key specs, included lines, Optional extras panel, line spec panel, changed markers, comparison switch, Update this line                                                                                                                                           |
| `js/document.js`      | Technical specifications section, key specs on the item line, included line, numbered optional rows, optional extras section, comparison table                                                                                                                                     |
| `js/word.js`          | New markers and Marker guide entries; starter template gains a specs table                                                                                                                                                                                                         |
| `js/import.js`        | Items, Specs and Sub-products sheets (phase 3)                                                                                                                                                                                                                                     |
| `js/design.js`        | Spec tables never split a row across A4 pages; the section heading repeats on a new page                                                                                                                                                                                           |
| `css/styles.css`      | Spec grid, section rows, changed-value dot, extras panel                                                                                                                                                                                                                           |
| `README.md`           | New section describing the feature                                                                                                                                                                                                                                                 |

No new library is needed. Phase 3 Excel import reuses SheetJS, which is already loaded on demand.

---

## 11. How it fits the real app later

Nothing below is built. All of it needs approval first, because it adds tables and changes existing rules.

- **First product write path.** The real app has no screen to add or edit products today (`ProductController` is read-only). This would be the first. It needs a new permission, for example `sales_executive.items.manage`, with both a controller check and a `feature_enabled:` route check, through `FeatureEntitlementService::can()`.
- **New tables** (sketch): `items` (or new columns on `products`), `item_spec_rows` (item, section, parameter, value, unit, note, is_key, is_printed, sort_order), `item_sub_items` (parent, child or typed name, role, label, qty, follows_parent, default_on, sort_order), `spec_templates` and their rows. All carry `department_id` and use `archived_at`.
- **Quotation snapshot.** `quotation_items` gains `parent_item_id` (for sub-lines), `line_role` (`main` / `included` / `optional`) and a `spec_rows` JSON copy. Editing an item never changes a saved quotation.
- **Money stays on the server.** The server recalculates every priced line. An **included** line is forced to price 0 and is never counted, whatever the browser sends. Optional lines follow the item's price rule (fixed or custom, decision A8).
- **No HTML.** Spec text is stored and shown as plain text. React and Blade escape it.
- **Three renderers.** The specs section and sub-product rows must be added to the PDF Blade view, the print page and the public page. Otherwise they will look different.
- **Import.** Follows the existing `CSV_IMPORT` feature, as the customer import does.
- **Files.** Photos and datasheets are stored privately per department and re-saved by the server, as planned for pictures in `newquotation.md`.

---

## 12. Checks to run when built

**Phase 1:**

- A new item in a category loads its spec template.
- Tab and Enter move through the grid, and an empty row always waits at the end.
- Pasting 10 lines from a brochure gives 10 rows, with "3 kW" split into value and unit.
- A duplicate name or model is refused.
- A loop (A contains B, B contains A) is refused.
- A variant copies specs and sub-products.
- Archiving hides an item from search but keeps it on old quotations.

**Phase 2:**

- Picking Future X adds the main line, 4 included lines and 1 pre-ticked optional.
- Quantity 2 doubles the quantities that follow.
- Remove takes the whole block, and Undo brings it back.
- Changing a spec on the quotation marks it and leaves the item unchanged.
- Changing the item afterwards shows **Update this line** on a draft and nothing on a sent quotation.
- The specs section prints in the preview, print, PDF, customer link and Word, with section rows and no rows marked "don't print".
- Included lines never change the total.

**Phase 3:**

- Comparison shows 3 models side by side with differences highlighted.
- "power ≥ 5 kW" finds only matching items.
- Requirement "5 kW" against a 3 kW line shows amber.
- A 3-sheet Excel file creates items with specs and sub-products.
- A datasheet prints after the quotation.

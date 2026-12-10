# MVP1 Sales Executive: clickable prototype

A plain HTML, CSS and JavaScript prototype of the plan in `../sales_exceutive.md`. It shows how the Sales Executive module should look and behave before any Laravel or React code is written.

**Nothing here touches the real app.** There is no server, database, login or email. All data is temporary demo data, kept only in this browser's `localStorage`.

## Open it

Double-click `index.html`. It runs straight from the file system; no build and no server are needed.

The page loads one web font from `fonts.bunny.net`, the same font the real app uses. Offline, the browser uses a system font instead.

To start again from the original demo data, click **Reset demo data** at the bottom of the sidebar.

## Product library

The Items library (Manage Quotation → **Items**) holds the full **Industrial Laser** range:

- **Machine Type** holds the 9 product categories.
- **Model** holds the 23 products, each linked to its category: Future X, Infinity F1, Vector, Prime, IntegreX, X5, Tube Cutting Machine, Rapid-G 2D+Tube Cutting, SLF, REX, ELITE, Flexy, NEO, Ultra, OptiFly, Carbon, LD Pumped Q-switched IR Laser, Opti Store, FIBO CELL, Laser Cleaning Machine, Nova, ENZO and Hertz.

Each product is also a saved item, so typing "future", "weld" or "rapid" in an item line finds it.

Specs and prices are left empty. The salesman types the price on the quotation, and the checks stop a quotation with a zero price from being submitted. Product lines print with a **Model** column in the Standard and Detailed layouts.

## Items: technical specs and sub-products

The plan and decisions A1–A14 are in `add item.md`. Phases 1, 2 and 3 are built, following the plan's recommended answers. Phase 3 is described under **Phase 3** below.

**Manage Quotation → Items** has three parts: **Items**, **Spec templates**, and **Fields and values** (the old library, unchanged).

- The items list has search (it also finds spec values such as "raycus" or "6 kW"), category, type, **Incomplete only** and **Archived** filters. It shows key specs, how many spec values are filled, and what comes with each item.
- Items are for **anything you sell**: a bottle, a laptop, a machine or a service. A new item starts with **What are you adding?**: General product, Bottle or container, Laptop or computer, Service, or one of the machine templates. One click sets the category, unit and type and loads that kind's spec rows; rows can be renamed, removed or added. Skipping it is fine: an item needs only a name.
- **Add item** opens an editor with four tabs:
    - **Basic details:** name, model / code, category, type, unit, price, GST, Fixed price with max discount, HSN, keywords, description. Choosing a category that has a spec template loads its rows.
    - **Technical specs:** a spreadsheet-like table of section, parameter, value, unit, note, ★ key spec (up to 4) and Print. Parameter names are suggested from Fields and from other items; new names are allowed. **Paste a table** reads rows copied from Excel, Word or a brochure. **Copy from another item** and **Save rows as a template** are here too.
    - **Sub-products:** **Included** (standard supply, no price) and **Optional extras** (own price, can be ticked by default). Each comes from Items, from the catalog, or is typed.
    - **Photo and datasheet**.
- **Delete** (red bin in the list, also on archived items) removes an item for good. Quotations keep their copy. Where it is a sub-product of another item, it stays there as a typed line with the same name and price. **Undo** for 8 seconds. **Archive** only hides it from search.
- **Delete all** (top of the Items list) deletes every item the list shows, in one go. With a search or filter it becomes **Delete N shown** and deletes only those. It asks once, then **Undo** for 10 seconds.
- **Save as a variant** (or the copy button in the list) copies an item with its specs and sub-products.
- Saving checks: name and model / code unique, a parameter on every row with a value, no repeated section + parameter, up to 4 key specs, at most 150 rows and 50 sub-products, no item inside itself or a loop. Only a Department Admin can save a fixed-price item (switch **View as** to try it).

**Future X** and **Nova** carry _sample_ specs and sub-products (marked "Sample"). The values are made up for the demo, not real product data.

**On the Create page:**

- The item search shows key specs and "4 included · 4 optional". **New library item** (in the Items card, or at the end of the search list) adds an item to Items and puts it on the quotation.
- A library item's line shows a small panel:
    - **Specs (n):** the line's own copy of the spec table. Changes stay on this quotation and are marked ●; Checks lists them for the approver. **Save to item** writes them back.
    - **Included:** chips, removable for this quotation, with quantities that follow the main quantity.
    - **Optional extras:** tick one and it becomes a priced line under the item, numbered 1.1, 1.2. It moves, groups, duplicates and is removed together with its item. When the extra is itself an item in Items, its line brings that item's own spec table, code, HSN and photo, and prints its own spec table; it has no sub-products of its own (one level). **Update this line** on it refreshes only its specs and keeps its price.
- An item made from a spec template keeps the template's rows in the same order, and the quotation line copies exactly those rows and values.
- The item search finds several words in any order: "steel bottle" finds "Steel water bottle 1 L".
- When the item is changed in Items after it was quoted, a draft shows **Update this line** / **Keep as is**. Sent and approved quotations keep their copy.
- A **fixed-price** item keeps its price, and its discount is capped like a catalog line.

**Printing:** key specs and "Included: …" print under the item name. The **Technical specifications** section prints one table per item, with section rows. In **Layouts**, each layout chooses where specs print (own section / under each item / not printed), whether key specs and the Included list print, and whether to list optional extras the customer did not choose. Word templates have new markers: `{code}`, `{key_specs}`, `{included}`, `{#is_addon}`, `{#tech_specs}…{/tech_specs}` in the item row, and a `{#products}…{#product_specs}…{/product_specs}{/products}` loop. The Word starter template is not updated yet.

### Phase 3

- **Find by spec.** The item search on the Create page and the Items list in Manage read spec filters: `power >= 5 kw`, `power <= 2 kw`, `10 mm` (a number with a field's unit; for "Max …" fields it means "at least"), `material ms`, `bed 1500 x 3000`. Only items that match every filter are shown, and the filters show as chips. With a filter, catalog products are not listed, because they have no specs.
- **Requirement match on specs.** The customer requirement checklist compares what was asked with the line's spec table. Power must match exactly: "asked 5 kW, quoted 6 kW" is flagged. "Max …", thickness, capacity and "up to" parameters count as "at least": a 20 mm machine for 10 mm asked passes with the note "20 mm covers the 10 mm asked".
- **Comparison table.** When a quotation has 2 or more items of the same category with specs, the Items card offers **Print a comparison table**. It is saved with the quotation. The table prints after the item table: parameters down, items across, rows that differ highlighted. Those items' specs then print only in the comparison, not again in Technical specifications. Not in Word files.
- **Import items from Excel.** Manage Quotation → Items → **Import from Excel**. One file with three sheets: **Items**, **Specs** (by item code) and **Sub-products** (main code, then the sub-product's code or name). **Download sample file** gives the headings. A sub-product is matched to an item in the same file, an item already in Items, a catalog product (by SKU or name), or kept as a typed name. A preview lists each item as new, update, skip or error before anything is saved. Items that already exist (same code or name) are skipped or updated, as chosen; an update makes a new version and quotations keep their copy. Reported: a row with no name, bad numbers, an item inside itself, two items that contain each other, and the usual save rules.
- **Datasheet after the quotation.** In the item editor, the **Photo and datasheet** tab takes a PDF or picture (the first 4 pages are kept), or **Make a sample datasheet** draws one page from the item's specs to try it. On a quotation, the item's panel has **Print datasheet**; when it is ticked, the pages print after the quotation, each on a new page. With your own format they come after the design's pages. Not in Word files or hand-edited pages. The file is kept in browser storage; if the storage is full, saving the item says so.

## Customer requirement checklist

The Create page shows **Customer requirement** on the right, next to the form. It holds what the customer actually asked for, so whoever builds or approves the quotation can check it against the request. It is never printed.

- It fills itself from a lead (**Create quotation**) or from **Paste customer message**. You can also type it with **Type it instead**.
- Each request in the message becomes a point:
    - ✓ green: on the quotation, with the item number and quantity.
    - ⚠ amber: on the quotation but different, for example "Qty: asked 2, quoted 1" or a different material.
    - ✗ red: not on the quotation yet. **Add it** adds the line.
- A bar shows "X of Y on the quotation". Lines that nobody asked for are listed under the checklist.
- Missing or different points also appear in **Checks** as warnings. They do not block submitting.
- The approver sees the same panel, read-only.

## A simpler Create page

- **Three numbered steps:** 1 Customer, 2 Items, 3 Terms. Freight and other charges sit between Items and Terms.
- **Customer:** after you pick a saved customer, it shows as one line with **Edit** and **Change**. Address and GST stay folded away until needed.
- **Items:** each line shows only the name, Qty, Unit price, Disc. % and Amount. Click **Details** for specs, name, description and GST. The **⋯** menu holds Move up, Move down, Duplicate and Save for reuse.
- **Terms:** a short summary with a **Change** button. Presets and **Save as my default** are in the editor.
- **From and signature:** one line at the bottom, taken from My Profile.
- **Live preview** can be folded away to save space.

## Your own quotation format

In **Manage Quotation → Layouts**, click **Upload my format** to print quotations inside your own letterhead or quotation design.

1. **Upload.** Upload a PDF, PNG or JPG, or drop it on the box. **Try a sample design** makes a demo letterhead if you have no file at hand. The title is filled from the file name.
2. **Pages.** Each page of the file gets a use:
    - _Background, all pages_
    - _Background, page 1_ and _Background, page 2 on_: use these when the first page looks different
    - _Add after quotation_: for a terms page or a company profile
    - _Don’t use_
3. **Writing area.** The prototype finds the empty space between your header and footer, then sets the top, bottom, left and right margins in mm. Check the dashed box in the preview, and change the numbers or click **Detect again** if needed.
4. **Company details.** Leave **Also print our company name and address** off when your design already shows them. The quotation then prints only the heading, number and dates.
5. **Colour.** The colour for headings and table lines is taken from your design. Pick another one if you want.
6. **Heading.** Set the **Heading printed on the quotation**, for example QUOTATION or TECHNO-COMMERCIAL OFFER.

On a quotation, choose the format with **Change layout**, or set it as the default. Long quotations continue on the next page with the table header repeated, and pages are numbered. Print, View PDF, Download PDF and the customer link all show the same A4 pages.

## Your own Word quotation (fill-in template)

Use this when your quotation is already designed in Word. In **Manage Quotation → Layouts**, click **Word template**. You can also drop a `.docx` on **Upload my format**.

1. Click **Download starter template**. It is a ready Word quotation with every marker already in place.
2. Open it in Word and design it your way: add your logo, change the fonts, colours, wording and table. Keep the markers in curly brackets, such as `{customer_company}` or `{grand_total}`, where the values should go.
    - **Item rows:** one table row holds `{#items}` in its first cell and `{/items}` in its last cell. That row repeats once for every item.
    - **Other markers:** the **Marker guide** lists every marker. Click one to copy it. Spec fields have their own markers, such as `{model}` and `{power}`, and `{specs}` prints all of them on one line.
    - **Your own extras:** `{grand_total_words}` prints the amount in Indian words ("Rupees … Lakh … Only"). `{#has_discount}…{/has_discount}`, `{#notes}…{/notes}` and `{#title}…{/title}` print only when there is something to show.
3. Upload the `.docx`. The prototype lists how many markers it recognised and warns about anything to fix:
    - a misspelled marker, which would print empty
    - a marker with a missing bracket
    - a missing item row
    - an old `.doc` file
      The preview shows your file filled with sample data, and the item-line fields on the Create page follow the markers you used.
4. Choose it on a quotation with **Change layout**, or set it as the default. A saved quotation then has a **Download Word** button, which gives your exact Word file, filled in.

Print, View PDF, Download PDF and the customer link show the browser's copy of the same filled file. The content matches, but fonts and spacing can differ slightly. In a long quotation, a Word header may print only on the first page.

**A Word file with its own placeholders.** Ready-made Word templates use their own placeholders, such as `[Client name]`, `Estimate No.: EST-0001` or fixed totals like `$1,775.00`. The prototype can't guess that these mean the customer or the total, so it fills in nothing. When that happens, a yellow box offers two choices. It appears in the layout editor and at the top of the Create page, so you can fix it while you're creating the quotation:

- **Auto-fill my Word file** finds these places and suggests what goes in each one, based on the words around it. You can change any suggestion before converting:
    - `[bracket]` text
    - quotation numbers and dates
    - totals rows and lines
    - the item table: a header row with words like Description, Qty, Price or Amount
    - fixed rates in total labels, such as "(0%)", which are removed because rates differ per item

    **Convert and use it** makes a copy, "… (QuoteFlow).docx", with markers in those places. In that copy, the example item rows become one repeating row and the empty rows are removed. Your design, logo and fonts stay as they are. The layout saves as a new version for everyone in the department. Older quotations keep their copy, and an open draft offers **Use the converted layout**. **Download converted file** gives you the copy to check in Word.

- **I'll edit it myself** lists the same places with the marker to type in each one. Click a marker to copy it. Then upload the edited file again.

An "Amount" column in a table without a GST column becomes **Amount before GST**, so the rows add up to the Subtotal. GST is added below the Subtotal. A damaged file is refused rather than saved half-converted.

**Quotation title.** Every quotation has an optional **Quotation title** at the top of the Create page, printed under the heading, in any layout. One click fills a suggestion from the items, such as "Quotation for Future X – Metal Laser Cutting Machine and 2 more items". The dashboard shows the title and can search by it.

Old quotations keep the design they were made with. Replacing the file in a layout does not change them.

## Edit manually (type on the page)

On the Create page, **Edit manually** sits next to **Full size** above the live preview. It opens the quotation exactly as it prints, and you can type anything on it: names, descriptions, prices, terms, totals.

- **Normal layouts:** you can edit the whole page. The toolbar has Undo, Redo, Bold, Italic and Underline, and can add or remove a table row.
- **Your own format (PDF/image background):** you type in the writing area of each page. The pages are split again when you save.
- **Word layouts:** you can edit each line of the Word body. Your text goes back into the filled Word file, and only the changed characters are replaced, so fonts, bold and colours stay. **Download Word** gives the file with your edits. The header and footer come from the template and are greyed out.

What you type is saved with the quotation. The preview, Print, PDF, the customer link and Download Word all show it.

**Edited by hand** then appears on the page, in the dashboard list and to the manager who approves. **Totals you type are not recalculated.** The form is locked so the typed page and the form can't disagree. **Back to the form** removes the hand edits after asking. Pasted text comes in as plain words. Escape and Cancel ask before throwing typing away. A new revision of a sent quotation starts from the form again, because the typed page carries the old number and date.

In the real app, the server must clean hand-typed pages before showing them to customers, and the approval rules must decide whether a hand-typed total is allowed.

**Roomier Create page:** wider gaps and padding. Print, View PDF, Download PDF and Download Word are now in one **Print and download** menu, and New quotation and Delete draft in **More**. "Add in one click" shows 4 items.

## Import from a file, and pictures

The full idea and the decisions (N1–N9) are in `newquotation.md`.

**Import from file** is at the top of the Create page, next to **Change layout**, and in the Items card. It reads:

- a CSV or TSV file
- an Excel `.xlsx` file, up to 10 MB. Pictures in the sheet, floating over a row or placed in a cell, are attached to their row automatically.
- rows copied from Excel or Google Sheets

**Download sample file** gives the headings to use. Ready test files (CSV, Excel with pictures inside, product pictures, rows to paste and a Word template) are in `samples/`, with step-by-step tests in `samples/README.md`.

1. **Match the columns.** Columns are guessed from the headings, such as Qty, Rate, GST % or Power (kW). Change any guess if needed. The choices are remembered for files with the same headings.
2. **Check the rows.** Each row shows how it was matched:
    - **Catalog match:** keeps the catalog price and discount limit, whatever the file says.
    - **Saved item**, or **New line**.
    - **Needs attention:** the row cannot be added as it is, and the reason is shown.
    - **Skipped:** a total row. The quotation works out its own totals.

    Quantities like "2 nos" or "two", and prices like "₹ 32,50,000" or "1.25 L", are read for you.

3. **Show in one click.** No lines are added yet. The ticked rows become chips under **Add in one click** in the Items card. Click a chip to add that line, or **Add all**. A removed line brings its chip back. A new import replaces the chips. Before any import, that row only shows an **Import from file** button.
    - A Photo column is matched by file name to pictures you add in the dialog.
    - Optionally, take the customer from the file.
    - Optionally, keep the rows as the customer requirement.

**Generic item lines:** every line is the same plain line for anything, such as a bottle, a pen, a machine or a service. It has a name, a unit (nos, kg, m, hours…), a price, a discount, and under _Details_ a description and GST. It has no laser fields. An empty line always waits at the end, and typing a name suggests saved items and catalog products. Spec columns that no line fills are left out of the printed table.

**Groups (items inside an item):** **Add group** in the Items card, or **Add items inside** in an item's ⋯ menu, makes a heading such as _Phones_. Each item inside it, such as _MI phone_ or _Redmi phone_, has its own qty, unit, price, discount and GST. The heading shows the group subtotal, and every item counts in the total. The quotation prints the heading, the items indented under it, and a subtotal row. The heading's ⋯ menu has **Ungroup** and **Remove the group and its items**, with Undo. In Word layouts, `{group}` gives each item's heading.

**Group picture:** the picture button at the front of a group heading adds one picture for the whole group, such as a photo of the phone range. It prints at the left of the group's heading row. Remove it with its **×**, on the form or the preview, with Undo. **Remove all product photos** removes it too. In Word layouts, put `{%group_photo}` in the item row to print it on the group's first item. The unit prints after the quantity, and as `{unit}` in Word layouts. A file row that matches nothing becomes a free line too.

**Product photos:**

- A product photo prints at the left, at the front of its item row.
- Add one with the picture button at the front of an item line. Choose a file, drop or paste a picture, or use a sample photo.
- A saved item can carry a photo, set in Manage Quotation → Items, and it comes along when the item is added.

**Hide all images:** the **Hide all images** switch, under **From and signature** next to _Print signature_, hides every picture at once: product photos, group pictures and any quotation images. They disappear from the preview, print, PDF, link and Word file, but nothing is deleted. Switch it off and they all come back. The separate Images card was removed (decision N13).

**Removing pictures:**

- Every picture has a **×**, both on the form and on the live preview. One click removes it from this quotation, and **Undo** shows for 8 seconds.
- **Remove all product photos** takes every product photo off the quotation at once.
- Removing a photo from a quotation never changes the saved item's photo.

**Word layouts** print pictures too:

- `{%photo}` goes in the first cell of the item row, right after `{#items}`.
- `{#images}`, `{%image}` and `{/images}` each go on their own line.
- The starter template already has both.
- This uses the free community add-on `docxtemplater-image-module-free` 1.1.1, which needs internet like the other Word libraries.

Pictures are shrunk to at most 800 px and re-saved as JPEG, and kept in their own browser storage key. A small picture gets a "may look blurry" heads-up in Checks.

## Less manual work

These features are in addition to the plan. Every field stays editable by hand.

| Feature                                                | What it saves                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Paste customer message** (Create page and Dashboard) | Paste a WhatsApp message, an email or call notes. The prototype finds the customer (by phone, email or company name), every product, model, kW, mm, material and quantity ("2 nos", "qty 3", "two"), and catalog items such as the chiller, nozzle kit or AMC. Tick what to use, then click **Fill quotation**. The message becomes the customer requirement. Tick **Also save it as a lead** to keep it in Leads too. |
| **Price memory**                                       | A product without a fixed price takes the price it was last quoted at, to this customer first. A hint under the line shows the last price with **Use this price**.                                                                                                                                                                                                                                                     |
| **One click** item buttons                             | The most-used items sit above the lines. One click adds the item.                                                                                                                                                                                                                                                                                                                                                      |
| **Repeat past items**                                  | Adds the items and prices of an earlier quotation, with this customer's quotations first. The customer is filled too if none is chosen.                                                                                                                                                                                                                                                                                |
| **All lines**                                          | Sets one discount and/or GST on every line. Catalog limits are respected.                                                                                                                                                                                                                                                                                                                                              |
| **Line tools** (⋯ menu)                                | Move a line up or down, duplicate it, or save it as a reusable item.                                                                                                                                                                                                                                                                                                                                                   |
| **Terms presets**                                      | One-click payment, delivery, warranty and validity wording. **Save as my default** applies it to every new quotation.                                                                                                                                                                                                                                                                                                  |
| **Remembered approver**                                | Submitting for approval pre-selects your last approver.                                                                                                                                                                                                                                                                                                                                                                |
| **Continue draft** (Dashboard)                         | Reopens your latest draft.                                                                                                                                                                                                                                                                                                                                                                                             |

"Repeat past items" is close to the _Duplicate quotation_ button that decision D7 removes. It copies items into the current draft and does not create a new quotation. Keep it, or drop it, when D7 is decided.

## Suggested walkthrough

1. **Dashboard:** shows quotations in every status, plus a count of leads that still need a quotation.
2. **Create New Quotation:**
    - Type "fib" or "ms" in an item line and pick a saved item or template, or build the line field by field.
    - Type a new customer's name and phone number by hand.
    - The draft auto-saves once it has a customer name, a valid phone number and one item, and the customer is added to Customers.
    - Try **Paste customer message**, then change a quantity or remove a line and watch the **Customer requirement** checklist.
    - Try **Change layout** and the live preview.
3. **Submit for approval:**
    - Choose an approver. The list never includes the quotation's creator.
    - Then switch **View as** (top right) to _Rahul Verma (Approver)_. Open the quotation from the dashboard and click **Approve** or **Return with comment**.
4. **Switch back** to Priya:
    - Click **Send to customer** and **Generate link**, then open the link.
    - **Edit** on a sent quotation creates _Rev 1_ and keeps the sent version.
5. **Manage Quotation:** My Profile, Customers, Items (items with specs and sub-products, spec templates, and the field and value library with keywords), and Layouts (section order, columns, default, **Upload my format** and **Word template**).
6. **Leads:**
    - Save a requirement with **New lead**, then use **Create quotation**.
    - **Customer in New lead:**
        - Name, Phone, Company and Email are always shown. Nothing pops up until you type.
        - When the name, company or phone you type matches a saved customer, a short list appears. Pick one to use them: their details show as a card with a **Change** button.
        - Otherwise just keep typing. The new customer is added to Customers when the lead is saved.
        - If a typed phone belongs to a saved customer, the dialog offers **Use** that customer instead, so no duplicate is made.
    - Open a lead to set a follow-up, add activity, or mark it Won or Lost.
7. **Follow-ups, Reports, My Profile:** simple versions of the existing pages.

Demo customer links:

- `#/q/demo-northline-7Kp2xQ9vLm`: active
- `#/q/demo-deccan-expired-3Hq8`: expired, so it shows the "not available" page

## Decisions the prototype follows

| Decision                 | Prototype behaviour                                                                                                                                   |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1 Hybrid pricing        | Catalog lines keep the catalog price and a discount cap of up to 25%. Saved items and custom lines are priced by the salesman.                        |
| D2 Customers             | Customers are shared across the whole department.                                                                                                     |
| D3 Approval              | Only logged-in department approvers can approve, from inside the app.                                                                                 |
| D4 Libraries and layouts | Shared within the department.                                                                                                                         |
| D5–D12                   | The plan's recommendations: the new sidebar, Duplicate quotation removed, revisions, auto-adding hand-typed customers, and per-line discount and GST. |
| D13                      | A creator cannot approve their own quotation.                                                                                                         |

## What is simulated

- **Email:** approval requests and customer emails are recorded on the quotation and its activity. Nothing is sent.
- **PDF:** "View PDF" and "Download PDF" open the same document in a print window; save it from there as a PDF. The real app renders the PDF on the server with dompdf, from the same layout.
- **Your own format:** PDF pages are turned into images in the browser with PDF.js (version 3.11.174, loaded from cdnjs only when a PDF is uploaded; needs internet). The page images are kept in this browser's storage, so very large files may not fit. In the real app the file would be stored on the server and the PDF made there. dompdf cannot draw onto an existing PDF, so this needs a decision before it is built.
- **Excel import:** `.xlsx` files are read with SheetJS 0.20.3, loaded from cdn.sheetjs.com only when an Excel file is chosen, so it needs internet. Pictures inside the file are read with JSZip. CSV and pasted rows need nothing.
- **Pictures:** kept in this browser's storage next to the demo data, so only a few dozen fit. In the real app they would be stored privately on the server, per department.
- **Word template:** filling and showing the Word file use docxtemplater 3.71.1, the free image module 1.1.1, PizZip 3.2.0, JSZip 3.10.1 and docx-preview 0.3.7, loaded from cdnjs and jsDelivr when first needed, so they need internet. In the real app the server would fill the file and turn it into an exact PDF (for example with LibreOffice), which needs a decision before it is built.
- **Links:** the token is stored in plain text here. The real app stores only a SHA-256 hash, and links expire after 15 days.
- **Money:** totals are worked out in the browser for the preview. The real server recalculates every total on save.
- **People and permissions:** the "View as" switch stands in for logging in as a different user.

## Files

```
index.html          entry point
problems-and-solutions.html   the three problems and how the prototype solves them, as diagrams
css/styles.css      QuoteFlow theme (navy sidebar, slate content, white cards, blue-600)
js/core.js          helpers, icons, modal, confirm, autocomplete, toast (with Undo), CSV
js/images.js        pictures: store, picker, sample photo, PNGs for Word
js/import.js        Import from file: CSV, pasted rows and Excel, column guessing, row checks
js/data.js          temporary demo data (fictional names, dates relative to today)
js/store.js         state, localStorage, workflow transitions, snapshots, lead status sync
js/library.js       field/value search, keywords, message reading, requirement checklist, totals, checks
js/items.js         Items: item editor, spec table, paste a table, spec templates, sub-products, a line's spec panel
js/items-extra.js   Items phase 3: find by spec, requirement match, comparison, datasheets, Excel import of items
js/document.js      the one quotation document used by preview, print, PDF and public link
js/design.js        your own format: reading PDF/images, writing-area detection, splitting into A4 pages
js/word.js          Word fill-in template: markers, starter template, filling, preview, Download Word
js/handedit.js      Edit manually: type on the printed page; kept with the quotation
js/pages/*.js       dashboard, builder (Create/Edit), manage, leads, follow-ups, reports, account, public link
js/app.js           sidebar, topbar, hash router, leave guard
```

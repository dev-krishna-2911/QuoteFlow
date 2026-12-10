# Sample files for testing

Ready-made files for trying out the prototype. They use everyday products, such as a bottle, a pen and phones, to show that a quotation can be for anything.

| File                          | What it is                                                                                                                                                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `products.csv`                | 6 products with Description, Qty, Unit, Unit price, Disc %, GST % and an **Image** column of file names. The customer is on the first row. A **Total** row at the end is skipped on purpose.                       |
| `products-with-pictures.xlsx` | The same products in Excel, **with the pictures inside the file**. The bottle and pen pictures float over their rows, and the two phones are placed in cells. A **Cover** sheet comes first and is skipped.        |
| `pictures/`                   | `bottle.png`, `pen.png`, `mi-phone.png`, `redmi-phone.png` and `phone-cover.png` go with the CSV. `phones-group.png` is for a group heading. `shop-front.png` is a spare picture you can use as any product photo. |
| `paste-rows.txt`              | 3 rows to copy and paste, tab-separated as if copied from Excel.                                                                                                                                                   |
| `quotation-template.docx`     | A Word template: the app's starter template plus group markers.                                                                                                                                                    |

## How to test

Open `index.html`, then click **Create New Quotation**.

**1. CSV with pictures**

1. In the Items card, click **Import from file**. Choose `samples/products.csv`.
2. In the dialog, add pictures: select all files in `samples/pictures/`. Five rows get a photo, matched by file name.
3. Leave **Use the customer from the file** ticked. Click **Show 6 items in one click**.
4. The items wait as chips under **Add in one click**. Click one to add it, or **Add all**. Ravi Mehta is filled in as the customer.

**2. Excel with pictures inside**

1. Click **Import from file** and choose `samples/products-with-pictures.xlsx`.
2. The **Items** sheet opens, not the Cover sheet. Four rows show "Photo from the Excel sheet". You do not add any picture by hand.
3. Click **Show … items in one click**, then **Add all**. The lines read "1000 pcs", "1 job" and so on.

**3. Pasted rows**

1. Open `paste-rows.txt` in Notepad and copy everything (Ctrl+A, Ctrl+C).
2. Click **Import from file**, paste the rows into the paste box, and click **Read pasted rows**. Three rows appear.

**4. A group with a picture**

1. Click **Add group** and name it `Phones`. Type `MI phone`, with qty 2, unit pcs and price 12000.
2. Click **+ Add item inside Phones** and type `Redmi phone`, with qty 1, unit pcs and price 9000.
3. Click the picture button at the front of the **Phones** heading. Choose `pictures/phones-group.png`.
4. The preview shows the heading row with the picture, both phones indented, and "Phones subtotal ₹38,940.00".

**5. Hide all images at once**
Under **From and signature**, switch on **Hide all images**. Every picture leaves the preview, and the photo bar in the Items card says they are hidden. Switch it off and they all come back. Nothing is deleted.

**6. Word template**

1. Go to **Manage Quotation → Layouts → Word template** and upload `quotation-template.docx`.
2. Use that layout on a quotation that has a group, then click **Print and download → Download Word**.
3. In the Word file, the first phone reads "Phones: MI phone". The group picture sits under that item's photo, and units print after the qty.

**Removing pictures:** every picture has a **×**, on the form and on the preview, with **Undo**. **Remove all product photos** clears item and group pictures at once.

## Good to know

- **Use any file of your own:** the importer reads the column headings, so the order and exact names do not matter. "Rate", "Price" or "Unit price" all work, and so do "Qty", "Quantity" or "Nos". Correct any guess in the dialog.
- **Size limits:** CSV up to 1 MB, Excel up to 10 MB, pictures up to 5 MB each. PNG, JPG and WebP are accepted.
- **Excel needs internet:** the Excel reader and the Word libraries load from the internet the first time they are needed. CSV and pasted rows work offline.
- **How the sample files were made:** they were built by a script, not saved from Microsoft Excel or Word. The app reads them correctly, as checked automatically. If Excel or Word ever complains when opening one, save it again from that program and upload the re-saved file.
- **Groups do not come from a file:** a file has no group column, so make groups on the Create page.

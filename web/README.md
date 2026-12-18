# ELECTRO-LMESTOUR: credit app (Next.js PWA)

A web app to manage customer credit, stored in a Google Sheet. It opens in the
browser on a PC or laptop and installs on an Android phone like a normal app.
It works offline and syncs when the connection comes back.

Each customer has **one running account**: everything they bought (1 to 20+
purchases a year: appliances, chargers, a phone repair…) minus everything they
paid, with **one instalment** (الطريطة) that you raise when the debt grows.

What it does:

- **Customers who owe** are listed first; search by name or phone (`0661…`,
  `+212 661…` and `661…` all match). Also search among customers who have paid,
  everyone, or the **archive**.
- **Filter** by status (late, today, tomorrow, upcoming), next payment date and
  amount owed, and sort.
- **Customer account**: totals, instalment and months left, every purchase with
  what is left on it, every payment, and the history of instalment changes.
- **New purchase** for an existing customer, with a down payment, and a
  suggested new instalment (logged with the reason).
- **Payment**: amount, date and time (can be changed), the item it is for (a
  list; by default the oldest item not fully paid), next payment date.
- **Fix mistakes**: edit a purchase or a payment, **move a payment recorded on the
  wrong customer**, or delete; edits and deletes ask for confirmation.
- **Receipts** for the thermal printer: one payment, or the **whole account**
  (كشف الحساب) with all items and payment dates.
- **Archive**: customers who finished paying more than 3 months ago are archived
  with one button; they can be found in the archive and brought back.
- **Remind late customers** on WhatsApp through WATI, with one button.

## The Google Sheet

The app works in these tabs (it creates them; see *First start* below):

| Tab | One row per |
|---|---|
| `الزبناء` | customer: number (C-…), name, phone, instalment, period, next payment date, notes, the totals bought / paid / remaining (written by the app), and «أرقام أخرى»: the customer's other numbers, one per line |
| `المشتريات` | purchase: customer, date, item, selling price (the buying price will live in the future stock section) |
| `الدفعات` | payment: receipt number (P-…), customer, date, time, amount, تسبيق/دفعة, item |
| `تغييرات الطريطة` | instalment change: old and new amount and period, reason |
| `أرشيف الزبناء`, `أرشيف المشتريات`, `أرشيف الدفعات` | archived customers and their history |
| `سجل التذكيرات` | WhatsApp reminder sent |

**Several phone numbers:** a customer has one main number («الهاتف», the one
WhatsApp messages and reminders go to) and up to 10 others («أرقام أخرى»), added
with **＋ زيد رقم آخر** when creating or editing the customer. Searching finds a
customer by any of their numbers. In the account, the other numbers are folded
behind a small «+N ▾» button next to the main number; tap it to see them and
call one. Older sheets get the «أرقام أخرى» column title on their own.

Customers, purchases and payments are linked by their numbers (`C-…`, `S-…`,
`P-…`), so moving or sorting rows by hand doesn't break anything. You can read
and fix things in the sheet directly, but **don't change the numbers in the
first columns**.

Size: about 1000 active customers and 3000 a year make roughly 25,000 rows a
year, far below Google Sheets' limit (10 million cells). Archiving keeps the
active tabs small, so the app stays fast.

### First start: moving the old sheet

The first time the app opens on a sheet without these tabs, it shows
**«زيد الأوراق ونقل الزبناء»**. That creates the tabs and moves every customer of
the old `Feuille 1` (one row per customer, items and payments joined with `+`):
each item becomes a purchase with its date and price, each payment a payment
with its date and time. `Feuille 1` is left as it was, as a backup.

### Excel backup

In the **⚙️ menu** (top of the page): **«⬇️ تحميل Excel»** downloads
`electro-lmestour-backup-YYYY-MM-DD.xlsx`: a copy of every tab of the Google
Sheet (customers, purchases, payments, instalment changes, archive, reminder
log…), one Excel sheet per tab. Phones stay text (leading 0 kept), amounts
stay numbers. It needs internet; changes made offline are in it only once
they have synced. The file opens in Excel or LibreOffice, or can be imported
back into Google Sheets (File > Import).

**Daily backup on WhatsApp.** Every 24 hours the app asks to send the file
to WhatsApp **0662275062** (`BACKUP_PHONE` in `src/lib/backup.ts`); «من بعد»
asks again 3 hours later. It is also in the menu: «📤 صيفط Excel فواتساب».
WhatsApp links can't attach a file, so sending takes a tap or two:

- **Phone:** the share menu opens with the file attached; choose WhatsApp,
  then the chat with 0662275062.
- **PC:** the file is downloaded and WhatsApp Web opens the chat with
  0662275062; drop the file in it (📎).

The 24 hours are counted per device (phone and PC each remember their last
backup).

### The old Apps Script (code.gs) is no longer used

The app replaces everything `code.gs` did (menu, WhatsApp links, late list,
invoice). It was removed from this repository, but it still lives in
the sheet itself. To stop it:

1. Open the sheet > **Extensions > Apps Script**.
2. **Triggers** (clock icon, left): delete every trigger (`onEditInstalled`,
   `runDailyMorningAutomation`).
3. Back in the editor, delete the code (or the whole project) and save.

## The shop: sales, stock, cash drawer, reports

Five sections (bottom bar on the phone, tabs on a PC): **الكريدي**, **البيع**,
**المخزون**, **الصندوق**, **التقارير**. Everything works offline and syncs later,
like the credit ledger.

**New tabs** (created on their own the first time the app opens a sheet that
was set up before them):

| Tab | One row per |
|---|---|
| `المخزون` | product: name, family, new/used, cost, price, quantity, IMEI/serial |
| `الفئات` | product family, its target margin and its icon (5 families to start with) |
| `المبيعات` | line sold, cash or credit: cost, price, profit, seller, customer |
| `حركات المخزون` | quantity changed by hand (delivery, count, loss…) and why |
| `الصندوق اليومي` | drawer closing: cash in, expenses, expected, counted, difference |

- **البيع (sale):** 💵 cash (no customer) or 📒 credit (a customer's account, with
  an optional advance). Big buttons for the product families (🧊 📱 🔌 🛠️ 🍳):
  tap one to list its products in stock (and «حاجة أخرى» for something not in
  stock, like a repair), or search as you type (`ip 11` finds `iPhone 11 64GB`). The price can be changed (discount); the
  cost and profit are shown, and a price under cost is refused. «شراء جديد» in a
  customer's account uses the same form, so every sale is in the reports.
  A cash sale prints a «وصل البيع» ticket.
- **Several codes per product (one per supplier):** the same product bought
  from different suppliers comes with different QR codes / barcodes / S/N. All
  of them go in the product's «الأكواد» box (one per line) and all lead to the
  same product; sales don't use codes up. Scanning a code that leads to no
  product asks «سلعة جديدة» or an existing product from a new supplier: the code
  is then added to it with the delivery (logged in حركات المخزون). A code can
  belong to one product only. Sheet: «الكود» (first code) and «أكواد أخرى
  (موردين آخرين)» (one per line) in المخزون, «أكواد جديدة» in حركات المخزون.
- **📷 Scanning (barcode):** «📷 سكاني» in المخزون opens the camera. A
  code already in stock asks how many arrived (+1); a new code opens «سلعة
  جديدة» with it filled in. 📷 in the البيع search bar puts the scanned product
  in the sale. The codes are kept in the «الكود» / «أكواد أخرى» columns. The
  camera reads product barcodes (**EAN-13, EAN-8, UPC-A, UPC-E**), and also
  **QR codes** (QR, Data Matrix) and **serial numbers** (Code 128, Code 39,
  Code 93, ITF, Codabar). For a QR or S/N it says «⚠️ هادا ماشي باركود (QR / S/N)»
  over the camera and tags it «ماشي باركود» in the list; the code is still used.
  The code can also be typed. A QR code must fit inside the guide rectangle.
- **Scanner engine (`src/scanner/`):**
  - Reader: the browser's own `BarcodeDetector` when it reads all product
    barcode formats (Chrome on Android), else ZXing-C++ in WebAssembly called directly
    (`zxing-wasm`: iPhone, PCs). The `.wasm` (~0.9 MB) is served by the app from
    `/scanner/zxing_reader.wasm` (copied from `node_modules` by
    `scripts/copy-zxing-wasm.mjs` on install / dev / build, not committed), kept
    by the service worker for offline use, and reachable before login.
  - Only the guide rectangle (80% × 35% of the camera box) is decoded, in a Web
    Worker (main-thread fallback), one frame at a time (frames are dropped while
    one is decoded), driven by `requestVideoFrameCallback`.
  - Camera: rear, 1280×720 (at most 1920×1080). On phones with several rear
    lenses the main one (continuous focus, not ultra-wide) is chosen and saved
    on the device. Then, when the camera has them: continuous focus, 2× zoom
    (hold the phone farther, in focus), focus / exposure on the centre, exposure
    −⅓ EV against lamp glare, and a 🔦 torch button.
  - **Progressive decoding** (`effort.ts`): normal frames are read fast (ZXing's
    extra passes off: measured 3–5× faster per frame than the old all-on reading).
    After 0.7 s without a read, one frame in three tries hard on a centred square:
    rotations (a barcode held **upright** now reads), inverted colours, downscaled
    copies. Fast frames continue in between.
  - A code counts after 2 identical reads; EAN / UPC check digits are verified.
    After 3 s without a read a hint shows (`SCAN_HINT` in `BarcodeScanner.tsx`).
  - Clear messages for: no HTTPS, permission refused, no camera, camera busy.
- **Camera scanning, one after the other:** the camera opens once and keeps
  reading until **✓ ساليت (N)**. Each read beeps: high = good, low double =
  not good (unknown in a sale, already in the list, used by another product),
  and the phone vibrates. The last codes read are listed under the camera.
  - البيع: each code adds its product (same code again = +1).
  - Product form 📷: each code goes on its own line.
  - المخزون 📷: the camera waits behind the window a code opens (quantity /
    new product) and reads again when it is closed.
  - A code held in front of the camera is read once; the same code is read
    again after it has been out of view for 1.5 s (e.g. the next unit).
- **USB / Bluetooth barcode scanner:** no need to click anything first. In
  البيع a scan puts the product in the sale (scan twice = quantity 2); in
  المخزون it asks «شحال وصلات منها؟» for a known product or opens «سلعة جديدة»
  with the code. Works on AZERTY (French) PCs too: the app reads the physical
  keys, and repairs codes scanned into a field («é&ç…» → «219…»). A scan is
  ignored while a window (receipt, form) is open, and its Enter never presses
  a button. Scanners must end each code with Enter (the factory default).
- **Families (🗂️ الفئات in المخزون):** add or change a family, with an emoji or
  a picture (photo or file). Pictures are cropped and shrunk to 96×96 and saved
  as text in the «الأيقونة» column (about 1–5 KB, well under a cell's limit), so
  they need no other storage. «＋ فئة جديدة…» in the product form opens the same
  window. Sheets made before this column get its title added on their own.
- **المخزون (stock):** a sale takes the product out of stock; cancelling it
  (in التقارير) puts it back. Quantity changes by hand are differences
  (+3 delivered, −1 lost), so counts from two phones add up, and each one is
  logged with its reason.
- **الصندوق (cash drawer):** money in for the day = cash sales + credit advances
  + instalments. «إغلاق الصندوق» records the expenses and the cash actually
  counted; the sheet keeps the expected amount and the difference, so the owner
  can check every evening. Payments typed in that day with an earlier date are
  listed apart.
- **التقارير (reports):** today / week / month / year / custom, by family or
  product name: revenue, net profit (price − cost; lines without a known cost
  are counted apart), cash vs credit, units sold per product, chart per day or
  month. A credit sale counts on the day it is sold.

No name to type: the seller column stays empty until worker accounts are added
(`currentSeller()` in `src/lib/shop.ts`).

**New customer (+ زبون جديد)** takes 3 short steps: name and phone only →
«واش بغيتي تزيد ليه بيعة دابا؟» → the sale, for that customer, from one input:
the family buttons or the search bar. A
customer without an instalment gets one with their first sale (amount suggested
over ~10 months, period, next due date). «لا، من بعد» opens the customer's
account; until they buy something they are under «الكل».

## 1. Google Sheets access (once)

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create a
   project.
2. **APIs & Services > Library**, search **Google Sheets API** and click **Enable**.
3. **IAM & Admin > Service Accounts > Create service account**. Give it a name and
   no role.
4. Open it, go to **Keys > Add key > Create new key > JSON**. A file downloads.
5. **Share the Google Sheet** with the `client_email` from that file, as
   **Editor** (the app writes to the sheet).
6. Put `client_email` in `GOOGLE_SERVICE_ACCOUNT_EMAIL` and `private_key` in
   `GOOGLE_PRIVATE_KEY`. Keep this key secret: it can edit the sheet.

## 2. WATI (for the reminder button)

WhatsApp only lets businesses message customers who haven't written in the
last 24 hours with a **template approved by WhatsApp**.

1. In WATI: **Broadcast > Your templates > New template message**.
   - Name: `debt_reminder_ar`, category **Utility**, language **Arabic**.
   - Body. WATI fills `{{1}}`…`{{5}}` **in this order**: name, items still being paid, due
     date, remaining amount, instalment.

     ```
     السلام عليكم {{1}}، نذكركم من متجر ELECTRO-LMESTOUR بأن موعد الدفعة بخصوص ({{2}}) قد حل بتاريخ {{3}}.
     ⏳ المبلغ المتبقي: {{4}} درهم
     📌 الطريطة المتفق عليها: {{5}}
     المرجو التواصل معنا عبر رقمنا التجاري 0663336760 وشكراً.
     ```
   - Submit it and wait until it shows **Approved**. WATI refuses templates
     that are pending or rejected.
2. Set these variables:
   - `WATI_API_ENDPOINT`: `https://live-mt-server.wati.io/<tenant ID>`. The
     tenant ID is the number in the WATI dashboard address
     (`live.wati.io/10281911/…` gives `10281911`).
   - `WATI_ACCESS_TOKEN`: a WATI API key (`wati_…`) with at least one of the
     permissions `api`, `wati_integration:write` or `messagetemplate:write`.
   - `WATI_CHANNEL_NUMBER`: the shop's WhatsApp number connected in WATI, without
     `+` (e.g. `212658869574`).
   - `WATI_TEMPLATE_NAME`: the template's exact name.

The app uses WATI's `POST /{tenantId}/api/v1/sendTemplateMessage`. WATI answering
"sent" means it accepted the message; delivery happens a few seconds later.
WATI refuses messages when the trial's broadcast quota is used up.

The reminder button lists every customer whose payment date has passed and who
still owes money. You can untick anyone, then confirm. Customers with a bad
phone number or already reminded today are shown but not selected. WATI's
answer for each customer (sent / failed and why) is shown in the list and saved
in the `سجل التذكيرات` tab.

## 3. Run on your computer

You need Node.js 20 or newer.

```bash
cd web
npm install
cp .env.example .env.local   # then fill it in
npm run dev                  # http://localhost:3000
```

## 4. Put it online (needed to install it on the phone)

Installing a PWA needs HTTPS, so host it. [Vercel](https://vercel.com) is free
for this:

1. Push the repository to GitHub (already done).
2. On Vercel: **Add New > Project**, pick this repository, and set **Root
   Directory** to `web`.
3. Add every variable from `.env.example` under **Environment Variables**,
   including the Upstash Redis ones (see «The sheet's write lock» below).
4. Deploy. You get an address like `https://electro-lmestour.vercel.app`.

### The sheet's write lock (Upstash Redis): required

Every save to the Google Sheet (a phone's changes, archive, restore, first setup,
accounts) takes a lock shared by all of Vercel's server instances, so two devices
can never write over each other. The lock lives in a small Redis database at
Upstash (free plan is enough). **Without it the app still opens and shows the
data, but every save is refused** (the phones keep their changes and send them
once it is set up). Set it up **before** deploying this version:

1. Create the database: Vercel > your project > **Storage > Create > Upstash for
   Redis** (it adds the variables by itself), or
   [console.upstash.com](https://console.upstash.com) > **Redis > Create database**
   (any region close to Vercel's), then **REST API**: copy the URL and the token.
2. Vercel > **Settings > Environment Variables** (Production, and Preview if you use
   it): `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (or the
   `KV_REST_API_URL` / `KV_REST_API_TOKEN` the integration made). Locally: the same
   two lines in `web/.env.local`.
3. Deploy (or **Redeploy**). On the first load the app adds a last column
   «ممسوح» to every tab of the sheet: only the title row is written, the records
   are not touched. If that column already holds something typed by hand, the app
   stops with a message naming the column; empty it and reload.
4. Check: make a change on a phone (it reaches the sheet), and in Upstash's
   **Data Browser** the key `sheet-lock:<sheet id>` appears during a save and is gone
   right after. Save from two phones at once: both arrive; the same customer edited
   on both: one saves, the other shows «تعارض».

**Deleted records keep their row.** Deleting a customer, a purchase, a payment, a
product… writes the date in its «ممسوح» cell instead of removing the row (rows
then never move while a phone saves). The app ignores those rows; the Excel backup
shows them with their date. Rows deleted more than 90 days ago can be removed for
real with `POST /api/maintenance/cleanup` and `{"confirm": true}` (owner logged in).
To do it every month by itself: set `CRON_SECRET` (16+ random characters) in
Vercel and add a Vercel Cron for `GET /api/maintenance/cleanup` (Vercel sends
`Authorization: Bearer <CRON_SECRET>`), e.g. in `web/vercel.json`:
`{"crons": [{"path": "/api/maintenance/cleanup", "schedule": "0 3 1 * *"}]}`.

## 5. Install the app

- **Android (Chrome):** open the address, log in, then **⋮ menu > Install app**
  (or "Add to Home screen"). It gets its own icon and opens full screen.
- **PC / laptop (Chrome or Edge):** open the address and click the install icon
  at the right of the address bar. Or just keep using it in the browser.

## Printing receipts (thermal printer)

After you record a payment, the receipt (**وصل الأداء**) opens by itself with a
**🖨️ طبع** button. In a customer's account, **وصل** next to any payment prints it
again, and **كشف الحساب** prints the whole account. It works offline too.

- **Payment receipt:** shop, receipt number (`P-…`), date and time, customer and
  number, the item it was for, the amount, and the account right after that
  payment (total, paid so far, remaining, next date, instalment).
- **Account statement:** every purchase with its date, price and what is left on
  it, every payment with its date, totals and instalment. For a long history,
  tick "only the last 12 payments" (the older ones are printed as one total).
- **Account statement on WhatsApp:** always the full detail, even when only the
  last 12 payments are printed. It lists each purchase (date, price, notes),
  every payment made for it (date, time, تسبيق or دفعة, notes), its share of the
  general payments, what is paid and left on it, then the general payments and a
  summary. For a very long account, use the copy button if the WhatsApp link
  doesn't open with the text.

Choose **58 mm** or **80 mm** paper in the receipt window; the app remembers it on
that device.

- **PC / laptop (USB printer):** install the printer's driver (Xprinter, Epson
  TM, Rongta…), then in the print window choose the printer, **Margins: None**,
  **Scale: 100**, and the paper size of your roll (e.g. 80 × 297 mm or "Roll").
  Turn off *Headers and footers*.
- **Android phone (Bluetooth or USB printer):** Android needs a print service for
  the printer. Install the printer maker's print plugin, or a general one such as
  **RawBT**, enable it in *Settings > Connected devices > Printing*, then press
  **طبع الوصل** and choose the printer.

Do a test print once to check the width; if the right side is cut, choose 58 mm.

## Shop barcode stickers (باركود المحل)

Each product can get the shop's own barcode, so the same item bought from
different suppliers carries one label with one name and one price.

- **Make and print:** in **المخزون**, press **🏷️ باركود**. Tick the products (or
  **ختار هادو كاملين**: one sticker per unit in stock), change the number of
  stickers if needed, and press **🖨️ طبع**. From a product's edit window,
  **🏷️ طبع باركود المحل** opens it with that product already chosen.
- **The code:** an EAN-13 that starts with **2**. Codes starting with 2 are
  reserved for in-store use, so they never match a factory barcode. It is saved
  with the product's other codes (column «أكواد أخرى (موردين آخرين)») the first time you print,
  and stays the same at every reprint. Scanning it in **البيع** or **المخزون**
  finds the product like a supplier's code.
- **Sticker:** on a roll, the lines chosen in **ضبط الطابعة** (by default:
  small product name, bold price, barcode without digits). On A4: shop name,
  product name, price (untick **نطبعو الثمن** to leave it out), barcode and digits.
- **Paper:** a roll of stickers (**50 × 40**, **40 × 30**, **50 × 30** in one tap,
  or any size typed in the setup) or an **A4** sheet of 24 stickers (3 × 8,
  70 × 37 mm). The barcode is drawn with each bar a whole number of dots of a
  203 dpi printer, so it prints evenly on small stickers.
- After changing a price, print new stickers for the units on the shelf.

### New product, new number, barcode image

- **New product without any code:** pressing **زيد** asks «🏷️ ما زدتيش باركود»:
  **صاوب باركود** (saves it with a shop barcode), **🖨️ صاوب باركود وطبع
  الملصقات دابا** (same, then opens the sticker window with it ticked), or
  **لا، بلا باركود**.
- **In the product form**, under the codes: **🏷️ صاوب باركود ديال المحل** puts
  a shop barcode in the codes; once there, **🔄 رقم جديد للباركود** swaps it for
  another random number (as many times as you like, saved with **حفظ**), and
  **⬇️ تحميل الباركود (صورة)** downloads it as a PNG (the sticker, see below);
  a product with only a supplier's EAN-13 barcode can be downloaded too.
- **Next to the sticker preview** (sticker window): **🔄** changes the shown
  product's barcode to a new number, **⬇️** downloads it as a PNG (the new
  code is saved first, so the image always scans as the product).
- **In the sticker window**, each product has **🔄** (new number, saved when
  printing) and **⬇️** (PNG image). A new number on a product that already had
  a shop barcode replaces it: its old stickers no longer scan, print new ones.
- **The image is the sticker** as set in **ضبط الطابعة**: its size, margins,
  rotation, the ticked lines and their sizes, bold price, space between lines,
  bar height and digits (not the printer shift / gap). Drawn at 16 px per mm.
  The file is named after the product: `<product name>.png`.

### ⚙️ ضبط الطابعة (printer setup)

Under the preview, saved on each device (each PC has its own printer). The
preview draws the sticker's edge (red dashes) and the space inside the margins.

- **شنو هي الطابعة؟**
  - **طابعة التيكي 80mm** (a normal receipt printer): it cannot see the gaps
    between stickers, so the app places each sticker itself every
    *height + gap* mm, all on one long page (cut in pages of at most 100 stickers).
  - **طابعة الملصقات** (HPRT N41…): one page per sticker, the printer finds the gaps; gap 0.
- **قد الملصق:** width, height, **الفراغ** (gap between two stickers, 0.1 mm
  steps) and **عرض الورقة** (paper width sent to the printer; 0 = sticker width,
  try 72 or 80 if the driver shrinks or cuts the sticker).
- **حجم الورقة:** **قد الملصق** (default: the app sends the exact page size) or
  **من الطابعة (driver)**: no page size is sent, the stickers start at the top
  of the paper chosen in the printer's settings. For printers that don't take
  the page size from the app. Paysage is hidden in this mode.
- **اتجاه الورقة للطابعة:** **Portrait** (default) or **Paysage**: the page is
  sent in landscape (width and height swapped, stickers drawn turned 90°), for
  drivers that print the sticker sideways or shrunk. If it comes out upside
  down, set **الدوران** to 180°.
- **الهوامش:** empty space inside the sticker: top (header), bottom (footer), right, left.
- **التحريك:** moves the whole sticker right/left and down/up.
- **شنو نطبعو:** tick each line to print, top to bottom: shop name (off by
  default), product name (7 pt, small), price (14 pt, **bold** on/off), the
  barcode (bar height in mm, digits under it off by default), and the space
  between lines (mm). On an A4 sheet the price is ticked in the window itself.
- **الدوران:** turn the content 0°/90°/180°/270° (e.g. a 40 × 50 roll fed sideways).
- **طبع 5 ديال التجربة بالإطار:** prints 5 stickers with their edges drawn,
  saves no barcode. Then:
  1. Each frame lower than the one before → lower **الفراغ** by 0.1; higher → raise it.
  2. All frames off by the same amount → use **التحريك**.
  3. Print window: **Margins: None**, **Scale: 100**, **Headers and footers** off.
  4. Receipt printer driver (*Printing preferences*): turn off the automatic
     cut and the paper feed after printing.

### 💼 الميزانية

The cash drawer (💰 الصندوق) and the reports (📊 التقارير) are one tab,
«💼 الميزانية», with a switch at the top (only the parts the account may open).

### 🔧 الإصلاح (repairs)

A separate tab for devices customers bring to be repaired. In **＋ إصلاح جديد**,
type the phone number first: if it is a customer's (any of their numbers, any
format) or someone who brought a repair before, their name fills in by itself
(from the data on the device, no internet needed; a name you typed is never
replaced, a «استعمل» link offers it instead). The form:
📷 photo of the device (shrunk to fit one sheet cell), owner's name and phone,
the device, the problem, the repair price and the advance (التسبيق), date and
time (now by default). Each repair gets **its own barcode** (EAN-13 starting with
2, never the same as a product or another repair): **🖨️ طبع الملصق** prints it
with the shop's default sticker look, **⬇️ صورة** saves it as an image. Stick it
on the device; scanning it (USB scanner or 📷 سكاني) opens the repair.
Statuses: 📥 مستلم → 🔧 فالإصلاح → ✅ واجد → 🤝 تسلم (or ❌ ما تصلحش).
**🤝 تسلم** asks when the owner collected it, the **final price** (the first
estimate may be wrong), **what they paid then** (counted in that day's cash
drawer) and the **shop's costs** (parts or extra work not charged to the
customer); the repair then shows what is left, and the profit (received − costs)
for accounts that see costs, and «📲 وصل التسليم» sends the owner the receipt.
Moving a collected device back to another status asks first and takes the
delivery payment back out of the drawer. WhatsApp
buttons send the owner a drop-off receipt («📲 وصل الاستلام») and, when ready,
«📲 خبرو أنه واجد» with what is left to pay. The list shows what is in the shop
(default), what is ready, or everything; search by name, phone, device or
barcode. Repair advances count in the day's cash drawer (الصندوق), on the day
the device was brought («🔧 تسبيقات الإصلاح»). Saved in the sheet tab «الإصلاح». Service **🔧 الإصلاح** in the users
window: without it a seller doesn't see the tab, and the server doesn't send
repairs (customers' phones) to their device.

### 📝 الكناش (the shop's notebook)

A main tab that looks like the paper notebook next to the till, for every account
(owner, sellers, stock manager).

- Write a line at once at the top of the page: «📝 ملاحظة» (anything to remember)
  or «🙋 طلب زبون» (what a customer asked for). Add the customer if it's about one:
  typing the phone fills the name from الزبناء (or earlier repairs), from the data
  already on the device. Date, time and who wrote it are kept.
- Pages per day («اليوم», «البارح», then the date), newest first. Tick ✓ when it's
  done (who and when are kept). Search by word, customer or phone; filters
  «🙋 طلبات باقية», «ما تداروش», «✓ تدارو». 📞 calls the customer.
- Tap a line to change it. Only the owner can delete a line.
- The number of customer requests not done yet shows on the tab.
- Sheet tab «الكناش» (created on first use).
- **⏰ Reminders** (so a promise to a customer isn't forgotten under pressure):
  when writing a line, tap «⏰ ذكّرني»: the phone's date-and-time picker opens,
  choose when to be reminded. No time is set by itself; «✕ بلا تذكير» removes it.
  The time shows on the button and on the line («⏰ 25/11 16:30»). When it comes and the line isn't ticked off:
  - a red bar on top of every tab «⏰ N تذكير فالكناش: «…»» (tap → الكناش), and a
    red number on the الكناش tab;
  - a popup in the app, and a phone notification if the app is in the background
    (notifications turned on, see below);
  - a red box «⏰ وقت التذكير» on top of the notebook: «✓ تدار», «⏰ +ساعة», «⏰ غدا»
    (postpone), 📞 and 💬 to reach the customer.
  It's shown on every account's device; the filter «⏰ بالتذكير» lists the lines
  with a reminder. Kept in the last columns of «الكناش» («تاريخ التذكير», «ساعة التذكير»).
- **Like notifications**: what another account writes, ticks off or changes in the
  notebook is news for you until you open الكناش on that device. The tab shows the
  number in blue; elsewhere in the app a popup says it («🙋 Said كتب طلب زبون: …»);
  in the notebook a box «🔔 جديد من آخر مرة» lists it and the lines are highlighted.
  Your own changes are never news. The app checks for news every minute while open.
- **Phone notifications**: press «🔔 فعّل الإشعارات ديال الكناش فهاد الجهاز» once on each
  phone / PC. While the app is open in the background, the news comes as a phone
  notification; tapping it opens الكناش. When the app is fully closed nothing
  arrives (that needs a push server, not set up); on iPhone only the installed app
  can show notifications.

### 🛒 Faster sale screen

- The search and 📷 stay at the top while the page scrolls; the big category
  buttons are under them, as before.
- A category opens its own full-screen page (no app header): a menu at the top to
  switch category, a search that stays in the category, filters «✅ متوفر», «جديد»,
  «مستعمل», and the products as cards (in stock and best sellers first). Tapping a
  card adds it to the sale (🛒 shows how many), and the page stays open for the
  next one; the bottom bar shows the cart and goes back. Long categories load as
  you scroll. The phone's back button closes the page.
- «عطاك» (cash given): quick amounts («✓ المبلغ كامل» and round notes), then the
  change to give back («🔁 رد ليه …») or «✓ خالص». If it's short, «📒 الباقي كريدي على
  زبون» turns the sale into a credit sale with what was given as the advance. In a
  credit sale, an advance that covers everything offers «💵 سجلها بيع كاش».

### 🚚 Suppliers (الموردين)

⚙️ → «🚚 الموردين» (owner and stock accounts): the list of the shop's suppliers
(name, optional phone with 📞, notes), add / edit / delete. It is a shop setting
(tab الإعدادات, key `suppliers`, JSON), the same on every device.

A family asks for the supplier when «🚚 طلب اسم المورد فـ هاد الفئة» is ticked in
its form (🗂️ الفئات; sheet: last column of الفئات «طلب المورد (1 نعم، 0 لا)»,
«نعم» works too). Then the product form shows «المورد»: choose from the list or
type a new name («＋ زيد … للائحة الموردين» puts it in the list). In the other
families the field is hidden and no supplier is saved. The name goes in the last
column of المخزون, «المورد». In the stock list a product shows «🚚 name», the
«🚚 جميع الموردين» menu next to the count keeps one supplier's products, and the
search finds products by their supplier too.

### ↕️ Order of the main tabs

⚙️ → «↕️ ترتيب الأقسام»: move each main tab (الكريدي, البيع, المخزون, الإصلاح,
الميزانية, الكناش) up or down with ↑ / ↓. The bar follows at once; the **first**
tab is the one the app opens on. The order is kept on the device (each phone /
PC its own, localStorage `tab-order`); «↩️ الترتيب العادي» goes back to the
default. An account only sees and orders the tabs it may open; a tab added in a
later version comes after the chosen ones.

### 💬 Reminder texts and voice messages

⚙️ → «💬 رسائل التذكير» (accounts that send reminders):

- **Written texts**, shared by every device (sheet tab الإعدادات, key
  `reminder-templates`). Write the message as you like and put between brackets
  what the app fills for each customer: [الاسم], [الباقي], [تاريخ الدفعة],
  [شحال فات], [السلعة], [الطريطة], [المجموع], [المدفوع], [المحل], [هاتف المحل].
  The buttons insert them where the cursor is; a preview shows the message for a
  real customer; an unknown [word] is flagged. A line whose values are all empty
  (e.g. no instalment) is left out. «التذكير العادي» is the built-in text.
- **Voice messages**, kept on this device only: «🎤 سجل» (up to 2 minutes) or
  «📁 اختار ملف صوتي», then listen or delete.

In «تذكير المتأخرين», choose the text and (optionally) the voice message; the
choice is remembered on the device. «💬 واتساب» opens the chat with the chosen text.
«🎤 صوت»: on a phone the share menu opens → WhatsApp → pick the customer (WhatsApp
can't receive a sound through a link); on a PC the file is downloaded, to drag
into the customer's chat.

### 🔄 New version of the app

An app window left open (or opened on a slow network, from the copy saved on
the device) keeps the version it started with. When a newer version is online,
a blue bar «🔄 كاينة نسخة جديدة ديال التطبيق» appears with «حدّث دابا», which loads
it. It never reloads by itself, so a half-filled sale or form isn't lost.

### 📲 Reminding late customers one by one

«تذكير المتأخرين» lists the late customers from the data on the device (also
without internet). Each one has «📞 اتصل» and «💬 واتساب»: WhatsApp opens on their
number with the reminder typed (due date, unpaid product, what is left, the
instalment); nothing is sent until you press send. No API or WATI needed. A
customer reminded today from this device shows «✓ … اليوم». If WATI is set up on
the server, ticking customers still sends to several at once through it.

### 🏭 After-sales requests in الكريدي

For accounts with «🏭 خدمة الشركة», the الكريدي page shows the requests to the brands
like the late payers: a card next to «متأخرين» with the open requests; when some
passed 48 hours it turns red («⏰ عند الشركة») and a red bar says how many, with
«شوف ←». Both open the list of requests (late ones first) over the screen. In the
customer list, ⏰ marks a customer with a late request, 🏭 one with an open request.

### 🔧 A customer's repairs and after-sales requests on their page

In الكريدي, the customer's page has «🔧 الإصلاح وخدمة الشركة»: their requests to the
brands (by account or phone) and their repairs (by any of their numbers), open
ones first, with status and «⏰ معطل». Tap one to follow it right there (remind the
brand, change status, deliver…); «🏭 ريكلاماسيون» and «🔧 إصلاح جديد» (name and phone
already filled) are in the same section.

### ⭐ Special customers and who follows them

- The tab الزبناء has a last column «نوع الزبون (0 عادي، 1 خاص)»: **0** = normal
  (the default, also for older rows), **1** = special. Special customers show ⭐ in
  the list and «⭐ زبون خاص» on their page.
- Only the owner sets it: «⭐ زبون خاص (نوع 1)» in «زبون جديد» and «تعديل المعلومات»
  (or type 1 directly in the sheet).
- In ⚙️ → المستخدمين, each **seller** account has «الزبناء لي كيتبع»:
  «👥 جميع الزبناء» (default) or «⭐ غير الخاصين». An account set to special only
  sees just the special customers and their credit (also in reminders and the
  archive), can't change anything on the others (the server refuses it), and the
  customers it adds are special. Its cash sales and the notebook are unchanged.
  Saved in the last column of «المستخدمين» («الزبناء لي كيتبع»).

### ⏳ Sellers' credit changes wait for the owner (طلبات الموافقة)

Whatever a **seller** account changes about credit (new customer, credit sale,
payment / instalment, change of الطريطة, edits and deletions) is not written to
the customers' tabs. It is kept in the tab «طلبات الموافقة» until the owner decides.

- Meanwhile the app counts it, marked ⏳: the customer's receipt and WhatsApp
  message already show the lower amount left, and the cash drawer counts the
  money the seller took. The sheet itself does not change.
- **Owner**: in الكريدي the bar «⏳ N زبون عندهم … تعديل كيتسنى الموافقة ديالك»
  opens the list, grouped by customer: «✓ قبول», «✕ رفض» (with a reason), «✓ قبل الكل».
  Accepting a payment of a new customer also accepts the customer and the sale it
  needs; refusing the customer also refuses what was built on it. A customer's page
  shows the same banner; the owner can't edit a record a seller changed until deciding.
- **Seller**: sees what still waits, and the changes refused in the last 7 days with the reason.
- **Notes**: on a waiting change of their own the seller can write «📝 ملاحظة للمالك»
  (e.g. «خلص نص اليوم والباقي السبت»), shown to the owner in the list and on the
  customer's page. The owner can accept with a note too («📝 قبول بملاحظة»); the
  seller sees it for 7 days (bar in الكريدي and customer's page). Both are kept in
  the tab «طلبات الموافقة» («ملاحظة البائع», «ملاحظة المالك / سبب الرفض»).
- A refused payment no longer counts in the cash drawer: if the drawer was already
  closed that day, it shows as a difference.

### 🏭 خدمة الشركة (after-sales requests to the brands)

A product the shop sold (a fridge…) has a fault that the brand's own service
must repair. The request is sent to that service on WhatsApp and followed here,
in الإصلاح ← «🏭 خدمة الشركة».

- **⚙️ ← خدمة العملاء**: save each brand's after-sales WhatsApp number once
  (shared by every device through the sheet, setting `service-contacts`).
- **New request**: «🏭 ريكلاماسيون» on a customer's page (choose one of their
  purchases), or «＋ طلب جديد» in the tab (any sale, cash or credit, or a
  product typed by hand). Choose the brand's service, check the customer's name
  and number (filled from the app's data, both can be changed), write the fault.
  «📲 سجل وصيفط فواتساب» saves the request and opens WhatsApp on the service's
  number with the message ready (device, sale date, fault, customer to call).
- **Following**: statuses «تصيفط», «كيتصلح», «تحل». A request still open 48 hours
  after the last message sent (Sundays and holidays included) is «⏰ معطل»: red
  in the list, counted on the الإصلاح tab, and flagged on the purchase in the
  customer's page. «🔔 ذكّر الشركة فواتساب» opens a reminder asking them to call
  the customer; it is counted, and the 48 hours start again.
- Sheet tab «خدمة الشركة» (created on first use). Own permission «🏭 خدمة الشركة»
  in the accounts table; accounts without it don't receive the requests.

### Who changed a product, and refused changes

Every change says which account made it (stamped by the server) and from which
device («📱 Android · Chrome · #K3F9»: system, browser, a short id kept on the
device). Products keep the last ones in the المخزون columns «آخر تعديل من» and
«الجهاز». When an edit is refused because the product changed meanwhile, the
red box in the sync bar says who changed it, from which device and when, and
for each field what you wanted and what the sheet has now; then **طبقو**
(apply on the current version) or **تجاهل**. A seller only sees refused changes
for the services their account has (and no buy prices without cost rights),
even if another account used the same device.

### 💾 The shop's default sticker look

Under the sticker preview a line says whether this is the shop's default look.
**💾 حفظ كإعداد عادي** saves the current look (size, margins, rotation, lines,
sizes, bold price, bar height / width, digits, spacing, finger moves) in the
sheet tab «الإعدادات»: every device then uses it, for printing and for every
barcode image download (sticker window and product form). Changing the
sticker afterwards is a draft on that device («✏️ تبديلات ما تسجلاتش»), until
saved again or undone with **↺ رجع للعادي**. A default saved on another device
replaces the draft. The printer settings (gap, paper width, shift, printer
type, Paysage, driver page) stay each device's own. Owner and stock manager
can save the default.

### ✋ Editing the sticker with the fingers (like Canva)

The sticker preview in the sticker window is an editor, zoomed to the screen width:

- **One finger** (or the mouse) on a line (shop name, product name, price,
  barcode): selects it (dashed frame) and **moves** it anywhere on the sticker.
- **Two fingers** spread / pinched: the selected line gets **bigger / smaller**
  (text: its size in pt; barcode: its width and bar height together).
  On a PC: the **mouse wheel**. The **− / +** buttons do the same.
- **↺ رجع البلايص** puts every line back in its place.
- Saved on the device with the other sticker settings; printing and the
  downloaded image use the same positions and sizes. Nothing shows outside
  the margins.

### HPRT N41 (label printer, 203 dpi), once on the PC

1. Install the HPRT driver for the N41 from the HPRT website, and connect it by USB.
2. Load **direct thermal** 50 × 40 mm labels (no ribbon needed), then calibrate
   so it finds the gaps (see the printer's manual; usually hold the feed button).
3. *Printers > HPRT N41 > Printing preferences*: paper **50 × 40 mm**, media
   **labels with gaps**, orientation **portrait**. Start with darkness around
   the middle and a slower speed, and raise the darkness if the bars are grey.
4. In the app choose **طابعة الملصقات**; in the print window choose the N41,
   **Margins: None**, **Scale: 100**, no headers and footers. Print 2–3 stickers
   and scan them with the phone or USB scanner before printing a big batch.

## Working without internet

After the app has been opened once with internet on a device, it also works
**offline** on that device:

- It opens and shows the customers as they were at the last sync (the bar at
  the top says when).
- You can **add, edit, record payments and delete**. Each change is saved on the
  device right away and marked **ما تزامنش** (not synced yet).
- When the connection comes back, the changes are sent to the Google Sheet **by
  themselves, in the order you made them**. This happens as soon as the phone is
  back online, when you open the app, and every 30 seconds while changes wait.
  The app must be open for this; a closed app syncs the next time it's opened.
- **Reminders need internet** and wait until every change has been sent, so a
  customer who paid offline never gets a reminder by mistake.

What makes syncing safe:

- **Nothing is applied twice.** Every change has its own number; if the phone
  sends it again (the connection dropped before the answer), the server sees it
  is already there.
- **Rows can move.** Everything is found by its number (C-…, S-…, P-…), not by
  its row.
- **One save at a time.** The server holds the sheet's lock (Upstash Redis) while
  it reads the sheet, checks the changes and writes them, so two phones saving at
  the same second are handled one after the other. A phone that finds the sheet
  busy for more than 15 s gets a «busy» answer and simply sends again later.
- **Other people's changes are never overwritten.** If a customer, purchase or
  payment was changed on another device while you edited it offline, your change
  is refused and listed under ⚠️ at the top: **طبقو** (apply it anyway, on the
  current version) or **تجاهل** (drop it).
- **Few requests:** a whole batch of changes is saved with about 5 Google
  requests, so a long offline day syncs in one go.
- **Archive and restore need internet**, and wait until every change is synced.
- The changes waiting on a device live in that browser's storage. Clearing the
  browser data, or uninstalling the app, before they're synced loses them.

## Employee accounts and permissions

- **Owner (المالك):** logs in with the name `owner` and `APP_PASSWORD` (sessions
  from before accounts count as the owner's). Sees and does everything, and
  manages accounts in ⚙️ → «👥 المستخدمين والصلاحيات». Other owner accounts can
  be created there too.
- **Seller (البائع):** sees every customer and their debt; everything else is
  ticked by the owner: cash sale, credit sale, payments, add customer, edit
  (customers, purchases, payments), delete/archive customers, cancel sales,
  reminders, stock management, cash drawer, reports, Excel backup. Discounts are
  free.
- **Stock manager (مسؤول المخزون):** only المخزون: add products, add deliveries
  (+), scan and search. No customers, sales, quantities out, edits or deletions.
- **Buy prices and profit:** visible to an employee only if the owner ticks
  «يشوف ثمن الشراء والربح». Otherwise the server never sends them (an employee
  can still enter the cost of a new product). «مجموع الكريدي» and «قيمة المخزون»
  are for the owner only.
- Accounts live in the sheet tab «المستخدمين»: name, login, role, services, cost
  visibility, active, and the password **hashed** (scrypt, at least 8
  characters). This tab is never in the Excel backup.
- **The server enforces it:** each route checks the permission, each change
  synced from a phone is refused if not allowed, and the server writes who made
  each sale, stock change and drawer closing (and fills in the cost of a sale
  made by an employee who can't see it). Disabling an account or changing its
  password signs it out at once; 5 wrong passwords in 10 minutes block the
  login for a while.
- On a shared phone or PC: logging out waits for unsent changes, then removes
  that user's copy of the data; when another person logs in, the previous
  person's offline data is cleared.

## DEV ONLY: «مسح جميع المعلومات» (empty the sheet while testing)

With `ALLOW_DATA_RESET=true` in Vercel (then Redeploy), the ⚙️ menu shows
«🧪 مسح جميع المعلومات (تطوير)». It downloads an Excel backup (ticked by
default), asks to type «مسح», then empties every app tab of the Google Sheet
(titles stay, the default families come back, `Feuille 1` is not touched) and
forgets this device's unsent changes. Without the variable the button is hidden
and `/api/dev/reset` answers 403. Other phones should reload the app after a
reset, or their unsent changes could come back.

**Before going live:** delete `ALLOW_DATA_RESET` in Vercel. To remove the code:
`src/lib/dev-reset.ts`, `src/app/api/dev/`, `src/components/DevReset.tsx`, and
the lines marked `DEV ONLY` (env.ts, api/data, useLedger.ts, TopMenu.tsx,
Dashboard.tsx).

## Security

- One shop password (`APP_PASSWORD`). After 30 days you need to log in again.
- Every page and API call requires login. Requests from other websites are refused.
- Google and WATI keys stay on the server and are never sent to the phone.
- Use a long password. Anyone with it can see and change customer debts.

## Development

```bash
npm test          # ledger rules, migration, receipts, dates, amounts, phones
npm run lint      # TypeScript check
npm run build
```

Code map:

| Path | What |
|---|---|
| `src/lib/ledger.ts` | Customers, purchases, payments, instalment changes; every change as an operation (`applyOp`, used on the phone and on the server); account summaries |
| `src/lib/ledger-sheet.ts` | Tabs and columns in the sheet; moving the old `Feuille 1` |
| `src/lib/store.ts` | Server: read the tabs, save changes (only the rows that changed), setup, archive, restore |
| `src/lib/sheets.ts` | Google Sheets API calls (batched) and the reminder log |
| `src/lib/receipt.ts` | Payment receipt and account statement |
| `src/lib/sheet-logic.ts` | Dates, amounts, phone numbers |
| `src/lib/wati.ts` | WATI template message |
| `src/app/api/…` | Server routes: `data`, `sync`, `setup`, `archive`, `reminders` |
| `src/components/useLedger.ts` | Data on the device (IndexedDB), unsent changes, sync |
| `src/components/` | Screens: list, account, forms, receipts, archive, reminders |
| `src/proxy.ts` | Login check on every request |
| `public/sw.js` | Service worker: keeps the app itself on the device so it opens offline |

# POS design

## Brief

- **Subject:** the order screen of a karak and meals cafeteria in Dubai, an
  industrial district of warehouses, workshops and garages. Customers are mostly
  drivers, mechanics and workers on a short break. Karak costs a dirham or two
  and the queue moves fast.
- **Audience:** the cashier. They stand at a touch-only POS screen (around 15",
  landscape, 1024×768 to 1366×768), in a bright and sometimes hot shop, often
  with wet or greasy fingers. They may read English, Arabic or neither well.
- **Primary job:** ring up an order in a few taps, take payment and print the
  receipt (and a kitchen ticket later), without the screen ever making them wait.

## Tokens

### Color

| Name | Hex | Role |
|---|---|---|
| Concrete | `#CDD2C9` | The app's ground: the cool grey-green of warehouse floors. Quiet, low glare. |
| Tile | `#F4F5F1` | Item tiles and buttons: a matte panel on the concrete. |
| Paper | `#FFFFFF` | The receipt strip only: real thermal-paper white. |
| Ink | `#213A31` | All text: a deep pine ink, clearly green, not a stand-in for black. |
| Saffron | `#F2A20C` | **Money moves only:** Charge and Complete sale. Saffron is in the karak and in the safety yellow of the district. |
| Chili | `#C23B2E` | Destructive actions only: remove a line, clear an order. |

Category signage colors are used as an 8 DIP band at the top of each tile, never
as a fill, so text contrast never changes:

| Category | Name | Hex |
|---|---|---|
| Tea and karak | Cardamom | `#5F8A3A` |
| Meals | Harbour | `#2F6690` |
| Snacks and bread | Plum | `#7B4B94` |
| Cold drinks | Teal | `#1E8A83` |

Muted ink for secondary text is `#56675F` (4.6:1 on Tile).

### Type

One family: **Readex Pro** (SIL OFL), which covers both Latin and Arabic with
matching color and wide, clear numerals. It was designed for legibility, which
suits a screen read at arm's length.

Scale (from the classic typographic scale): 14 · 16 · 18 · 21 · 24 · 36 · 48.

| Use | Size | Weight |
|---|---|---|
| Meta (order number, time, page count) | 14 | Regular |
| Body, receipt lines | 16 | Regular |
| Tile item name | 18 | Medium |
| Prices on tiles, buttons | 21 | Medium |
| Numpad keys | 24 | Medium |
| Order total | 36 | Bold |
| Change due | 48 | Bold |

Every amount uses tabular figures (`tnum`) so columns of prices line up.

### Layout

Two zones: a **menu wall** on the left and the **receipt strip** on the right.

```
┌──────────────────────────────────────────────┬────────────────────┐
│ Tea and karak   Meals   Snacks   Drinks  ⚙ 12:41│ Order T1-012       │
├──────────────────────────────────────────────┤ ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄ │
│ ▀▀▀▀▀▀▀▀ ▀▀▀▀▀▀▀▀ ▀▀▀▀▀▀▀▀ ▀▀▀▀▀▀▀▀           │ 2  Karak chai  2.00│
│ Karak    Saffron  Ginger   Masala             │ 1  Chicken     14.00│
│ chai     karak    karak    chai               │    biryani         │
│ شاي كرك  كرك زعفران ...                        │                    │
│ 1.00     2.00     1.50     1.50               │                    │
│ (4 × 3 tiles per page)                        │ ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄ │
│                                               │ Total    AED 16.00 │
│ [ Previous ]      Page 1 of 2      [ Next ]   │ [ Charge AED 16.00 ]│
└──────────────────────────────────────────────┴─◠◠◠◠◠◠◠◠◠◠◠◠◠◠◠◠◠◠─┘
```

- Text is left-aligned; amounts are right-aligned in the receipt and sit at the
  bottom left of each tile.
- The menu wall never scrolls: 12 tiles a page, with Previous and Next. This also
  sidesteps MyGo's Windows one-finger scroll bug.
- Touch targets: tiles at least 120×120 DIPs, numpad keys 72 DIPs tall, other
  buttons at least 56 DIPs tall.
- Payment opens as a sheet over the menu wall, with a numpad, quick cash
  amounts and the change due. The receipt stays visible beside it.

### Principles

1. **Saffron means money moves.** Only Charge and Complete sale use it, so a
   cashier's eye finds them without looking.
2. **The order panel is the receipt.** The strip on the right reads exactly as
   the printout will: the same lines, the same order, the same totals. It is the
   one bold element, drawn as a sheet of thermal paper with a perforated bottom
   edge. Everything else is quiet.
3. **Category colour is signage, not paint.** A band at the top of each tile, as
   on cafeteria lightbox menus, never a fill behind text.
4. **Touch first.** No hover-only states. A pressed tile darkens and drops 2 DIPs
   so a tap is felt. No scrolling on the main screens.
5. **Bilingual by default.** English name first, Arabic beneath it, both in the
   same family.

## Review against generic defaults

| Default it could have drifted into | Check | Change made |
|---|---|---|
| Cream background with a terracotta accent | The ground is a cool green-grey; the accent is a yellow saffron, not clay. | None needed. |
| Near-black UI with one bright accent | The UI is light, for a bright shop and screen glare. | None needed. |
| SaaS card kit: identical rounded cards, one radius, soft shadows | The first draft had shadowed, 12 DIP rounded tiles. | Tiles became flat (no shadow, 4 DIP radius) with a signage band. Only the receipt strip, the hero, gets a shadow; the Charge button gets a larger 10 DIP radius to mark its rank. |
| Tinted near-black text | The first draft used `#1B1F1D`. | Ink became `#213A31`, a deliberate pine green. |
| Monospace for data labels | A receipt invites monospace. | Kept Readex Pro with tabular figures instead; the paper look comes from the strip, not the font. |
| All-caps labels, middle-dot meta strings, arrows on buttons | — | None used: sentence case, plain button labels ("Next", "Charge AED 16.00"). |
| A generic blue POS with a dark sidebar | — | The category bar is a row of plain tabs on the concrete, not a sidebar. |

## Critique pass (from rendered screens)

The screens were rendered at 1366×768 and 1024×768 with MyGo's tester
(`TestSnapshots`) and reviewed. Changes made:

- **Category tabs** use short names (Tea, Meals, Snacks, Drinks) so the bar
  fits at 1024 wide. The selected tab is a tile with its 4 DIP signage band;
  MyGo's `Selected` state had filled it with the ink accent, hiding the band, so
  it now only tells assistive technology (`AccessSelected`).
- **Tile grid** is 4 × 3 on wide screens and 3 × 4 below 1200 DIPs, so a page
  still holds 12 items and long names no longer truncate.
- **Change** is set at 48 in the payment sheet: it's the number the cashier
  reads out. The quick-cash buttons sit in a 2 × 2 grid so they fit at 1024.
- **Buttons on tile panels** (the payment sheet, the Checks screen) are paper
  with a hairline rule. Tile-coloured buttons vanished there.
- **Empty order**: the total is greyed and the button just says "Charge".

## Phase 1 screens

Same tokens and principles. What each new screen does, and how:

| Screen | Layout | Notes |
|---|---|---|
| **Lock** | Concrete ground. Left: shop name at 36, the day's state below it ("Day open since 07:02"). Right: a tile panel with four PIN dots and a paper numpad. | A 4-digit PIN unlocks at the fourth digit, so there is no Unlock button. A wrong PIN shakes the dots once (motion that answers an action) and clears them. |
| **Start the day** | Only for a till's first day. One centered tile panel: "Cash in the drawer", the amount at 36, a numpad, and "Start the day" in ink. | Not saffron: no sale takes place. After it, days start with their first sale, so there is no screen between signing in and selling. |
| **Till menu** | A sheet over the menu wall, opened from the cashier's name at the top right. Paper rows, each with a label and one muted line saying what it does. | Replaces the Phase 0 Checks button. |
| **Options for a line** | A sheet over the menu wall: the item's name, then each modifier group as a row of choice buttons, with the chosen one filled with ink. Price changes show as "+1.00". "Done" in ink. | Tapping a tile adds the item with its default options at once, so a plain karak stays one tap. Options are changed from the selected receipt line. |
| **Orders** | The order screen's two zones: a list of orders on the left, and on the right **the selected order drawn as its receipt strip**, with Reprint, Refund and Void below it. | The receipt-strip principle again: you look at the receipt you would reprint. |
| **Refund** | A sheet over the list: each line with − and + for the quantity to refund, a reason, then "Refund AED 2.00" in saffron. | Saffron: money moves. |
| **Day report** | Left: the report as the paper strip it prints as. Right: "Cash in or out", "Print day report", then closing: an optional count on a numpad, the difference as it is typed, and the button in ink, "Close without counting" until a count is typed, then "Close the day". | The button's label says which close it is, so a close without a count is never a mistake. |
| **Cash in or out** | A sheet over the day report: "Take out" or "Put in", the reason as buttons (Banked, Paid a supplier, Taken by the owner, Other; Change added, Other), the amount on a numpad, and "Take out AED 85.50" in ink. | Ink, not saffron: no sale takes place. Needs a manager. |
| **Settings** | Plain panels, as on the Checks screen: shop, receipt printer, kitchen printer, staff, backups. | Text is typed on an on-screen keyboard sheet, since the POS has no keyboard. |
| **Manager PIN** | A small centered sheet over everything: what needs approval ("Void T1-004"), PIN dots, a numpad. | Skipped when a manager is already signed in. |

Print problems show as one chili line at the top of the receipt strip with a
Retry button. They never block a sale.

### Review against defaults

- The new screens reuse the two-zone layout, the paper strip and the numpad,
  so nothing new competes with the receipt strip as the bold element.
- No modal dialogs with OK/Cancel. Sheets cover only the zone they act on, and
  the receipt stays in view.
- Saffron stays reserved for money: Charge, Complete sale, Refund. Starting
  and closing the day, voids and settings use ink, chili or plain buttons.
- Button labels say what happens: "Void T1-004", "Refund AED 2.00",
  "Close the day". None is a bare "OK" or "Confirm".

## Admin (Phase 2)

**Brief.** The admin is a web page for the owner or a manager, on a laptop or a
phone. Its first job is the menu: categories, items, prices and options.
Terminals, staff and reports come next.

**Tokens.** The same palette and Readex Pro (served by the admin itself, not a
font CDN), and the same type scale. Body text is 16. Web additions:

| Name | Hex | Role |
|---|---|---|
| Field | `#FFFFFF` with a `#AEB7AA` hairline | Text inputs: paper, so typed text sits on what it becomes |
| Focus | Ink, 3 px ring, 2 px out | Keyboard focus on every control |

**Layout.** The menu page is the till's own menu wall, at the same proportions:
category tabs, then tiles with their signage band, English and Arabic names,
and price. **The tile is the preview.** Clicking one opens its editor in a tile
panel on the right, and the tile updates as you type. The till's receipt strip
becomes the editing panel, in the same place.

```
┌ Cafedesk  Downtown ──────────── Menu   Options ──────── Owner  Sign out ┐
│ ■ Tea  ■ Meals  ■ Snacks  ■ Drinks   + Category                          │
├────────────────────────────────────────────────┬────────────────────────┤
│ ▀▀▀▀▀▀ ▀▀▀▀▀▀ ▀▀▀▀▀▀ ▀▀▀▀▀▀                     │ Edit item              │
│ Karak  Saffron Ginger Masala                    │ Name  [Karak chai    ] │
│ شاي كرك ...                                     │ Arabic [شاي كرك     ] │
│ 1.00   2.00   1.50   1.50                       │ Price [1.00]           │
│ [+ Item]                                        │ Options ☑ Sugar        │
│                                                 │ ☐ Kitchen ticket       │
│                                                 │ [Save item] [Delete]   │
└─────────────────────────────────────────────────┴────────────────────────┘
```

- Under 900 px wide: tiles in two columns, tabs scroll sideways, and the editor
  opens as a full-screen sheet.
- Left-aligned text. Labels sit above fields, in sentence case.
- Reordering is with "Move earlier" and "Move later" buttons, not dragging, so
  it works with a keyboard and a thumb.

**Principles.** The till's principles carry over: what the admin shows is what
the till shows; no saffron (no money moves in the admin); chili only for
deleting; every button says what it does ("Save item", "Delete category").

**Review against defaults.** The default admin would be a left sidebar, white
cards with shadows, a blue primary button and a data table of items. Instead:
navigation is two words in the top bar, the ground is concrete, and the menu is
shown as tiles, not a table. Tables come later for reports, where they belong.

**Critique pass.** Screenshots at 1366, 1024 and 390 wide (a phone), taken in
headless Edge, led to these changes: the top bar's links had kept the
browser's blue and purple; the editor's preview tile on a phone vanished into
the sheet's tile color, so it is paper there; and the signed-in name is hidden
on phones to keep the top bar on one line with Sign out.

### Staff, Tills and pairing

- **Admin Staff and Tills** follow the Options page: a list on the left, the
  editor on the right. A pairing code is set at 44 in a paper panel, split
  4 and 4 to read aloud, with the minutes it has left.
- **The till's pairing sheet** reuses the PIN pad, with eight dots.
- **Sync on the till** is quiet when all is well: nothing shows. "Offline",
  "Unpaired" or "Sync stopped" shows by the clock in chili only when something
  needs a look, and the till menu and Settings give the sentence.

### Sales

**Who and why.** The owner, in the evening or at the end of the week, asks
two things first: how much did we take, and does the cash add up? Then:
what sold, when it was busy, and on which till and by whom.

**The memorable thing: the slip.** The editor's place on the right, where
the till keeps its receipt strip, holds the report's totals as the till
prints its day report: paper, label left and amount right, rules between
groups. Net sales leads at 48, in the same Readex Pro, with proportional
figures. It replaces a row of stat cards, which would be the generic answer.

```
┌ Menu Options Staff Tills Sales ─────────────────────────────────────────┐
│ Sales  [Today] [Yesterday] [Last 7 days] [This month] [Last month] from–to│
├─────────────────────────────────────────────┬───────────────────────────┤
│ Sales by hour            [By day] [By hour] │ ░ paper slip ░            │
│  ┃     ┃ ┃                                  │ Sat 14 Nov                │
│  ┃ ┃ ┃ ┃ ┃ ┃                                │ Net sales                 │
│ ─┸─┸─┸─┸─┸─┸─ 7  8  9 …                     │ AED 1,234.50              │
│ Show as a table                             │ 86 orders, 14.35 average  │
│                                             │ ───────────────────────── │
│ Cash counts  (each till's day: start,       │ Sales               1,334 │
│   expected, counted, short or over)         │ Refunds (2)          -100 │
│ What sold    (ranked, a thin bar per row)   │ Cash / Card               │
│ Tills | Staff                               │ Voided, not counted (1)   │
└─────────────────────────────────────────────┴───────────────────────────┘
```

- **Filters**: one row above everything, presets first, then the two dates.
  The range lives in the address, so a reload or a shared link keeps it.
  Dates are the shop's business dates, in its time zone.
- **The chart**: one series, one color. Cardamom `#1E7B57`, a green kin to
  ink, passes the dataviz checks on tile and paper (ink itself reads as gray
  at chart size). Columns at most 24 wide, 4 px rounded tops, square at the
  baseline; hairline grid in `--rule`; amounts in whole dirhams on the axis.
  Each column shows its value and orders on hover and on keyboard focus, and
  the same numbers are a table one button away. One day is by hour; a range
  is by day, with by hour one tap away. While a new range loads, the old one
  stays, dimmed.
- **Short and over**: "50.00 short" in chili, with the word, never the color
  alone. Over and exact stay ink.
- **Honesty**: a till that hasn't been in touch for 15 minutes is named under
  the slip, as its later sales aren't in yet.
- Phones: the slip comes first, full width, then the rest.

### Purchases

**Who and why.** Whoever copies the week's wholesale invoice in, once a
week, with the paper beside them; and the owner, asking where the money went
and whether the kitchen's spending fits its sales.

**The memorable thing: the editor is the invoice.** Where the till keeps its
receipt strip, the editor reads like the paper being copied: lines of product,
quantity, unit price and amount, a running total at the foot, and a box for
the invoice's own total that says whether the lines match it. A typo shows
before it is saved, not at the month's end.

```
┌ Sales Purchases Menu … ───────────────────────────────────────────────────┐
│ Purchases  [This week] [Last week] [This month] [Last month] from–to [Add] │
├─────────────────────────────────────────────┬─────────────────────────────┤
│ Where the money went                        │ New purchase                │
│  Counter    1,240  of 9,800 counter sales 13%│ Date [12 Nov]  Supplier [  ]│
│  Kitchen    2,900  of 6,200 kitchen sales 47%│ Invoice no.                 │
│  Packaging    180                           │ ┌ Evaporated milk 48×170 g ┐│
│  Other         25                           │ │ Counter  2 × 105.00 210.00││
│  All        4,345  of 16,000 sales      27% │ └──────────────────────────┘│
│                                             │ + Add a line                │
│ 12 Nov  Demo Wholesale  INV-1043   2,840.00 │ Total              2,840.00 │
│ 10 Nov  Bought nearby               61.00   │ Invoice total [2,840.00] ✓  │
└─────────────────────────────────────────────┴─────────────────────────────┘
```

- The share is plain words: "47% of kitchen sales". Packaging and other
  serve all sales and say so. A share is only as good as the dates: a weekly
  invoice makes single days meaningless, so the page opens on this month.
- A known product fills in its area and last price; "Copy the last invoice"
  starts a supplier's new invoice from its previous lines, prices kept and
  quantities empty, so the week's work is the quantities.
- No colors beyond the tokens; no chart: four areas read best as a table.
- Each line starts with the supplier's item code, as the invoice does, then
  the description. With "Prices are before 5% VAT", the columns read as the
  invoice's: rate before VAT, amount with VAT; the total says how much is VAT.
- The overdue invoice is the one warning that heads a page: paper, a chili
  rule at its edge, its fact in bold, and its choices as buttons.

### Ingredients

**Who and why.** The owner, sorting what the shop buys into what recipes
use, now and then: after a new product first appears on an invoice.

**Layout.** The wall lists what needs doing first: **Not sorted yet**, the
products that belong to no ingredient. Then the ingredients, each a tile-strip
row with its price per kg, litre or piece set large, and its products under it
in small type with their pack sizes. The editor takes either: a product
(name, area, ingredient, how much one holds) or an ingredient (name, unit).

- The pack size field takes "48 x 170" as typed off the label, and says
  "= 8,160 g", with the price that makes at the product's last price.
- Prices per unit are per kg, per litre or per piece, never per gram: 12.87
  per kg reads; 0.01287 per g doesn't.
- The editor's "New ingredient" sits inside the product's, so sorting a new
  product is one save.

### Recipes

**Who and why.** The owner, with the chef, writing down once what goes into
each item and into the big cook, then looking at what each item makes.

**Layout.** The wall reads like the menu board with a cost line under each
price: items by category, each row its name, its price, what it costs and
what it makes, and where the cost comes from (a recipe, typed, or none yet).
**Batches** follow, marked optional, as many shops make everything to order:
each with its cost per portion, how many portions a batch makes, and the
items that use it. **Options** come last. The wording is for any small shop:
no chef or curry assumed, examples from several kinds of kitchen.
The editor is the recipe card: lines of an ingredient or batch, an amount in
its unit, and that line's cost at today's prices; under them, what the item
costs and makes, as you type.

- Lines name their unit after the amount ("40 g", "1 portion"), so a gram is
  never mistaken for a kilo.
- A line whose ingredient has no price says so in place, and the total says
  "No cost yet" rather than a number that leaves it out.
- An option's amounts may be below 0, and the hint says what that means:
  "No sugar" is -10 g of sugar.

### Sales, in tabs (Phase 4)

**Who and why.** The owner, at the end of a day or a week, in a shop that
keeps its prices low on purpose: which items bring the money in, which to
re-price, when two people are needed at the counter, what sells together,
and who refunds and voids.

**Layout.** Sales keeps its two zones and its slip; the wall gets tabs beside
the title, drawn as the till's category tabs with an ink band: Overview,
Items, Busy times, Cash, Staff and tills. Each tab has its own address
(`/sales/items`), and the dates in the address carry over between tabs. The
slip is the same on every tab, and says how the range compares with the
days before ("5% more than 14 Oct to 12 Nov, when it was 44,493.00"); one
day is compared with the same weekday a week before. Cash shows "1 short"
on its tab, so a short count is seen from any tab.

```
┌ Sales  [Overview] Items  Busy times  Cash 1 short  Staff and tills ┬ slip ┐
│ [Today] [Yesterday] [Last 7 days] … from–to                        │      │
│ How each item does                                                 │      │
│ ┌ Sells well, good margin ┐ ┃ Sells well, low margin ┐             │      │
│ │ ■ Karak chai  534, 76%  │ ┃ ■ Lemon tea   584, 74% │             │      │
│ ├ Sells less, good margin ┤ ├ Sells less, low margin ┤             │      │
│ By category · What sold · Bought together · Options · Didn't sell  │      │
└────────────────────────────────────────────────────────────────────┴──────┘
```

- **The memorable thing: the menu, sorted onto a board of four.** No
  scatter plot: each quadrant is a paper panel listing the items by name
  with their category swatch, how many sold and their margin. An item is
  placed against the others in its category, as karak and biryani can't be
  compared: selling well is at least 70% of the category's average number
  sold (the usual menu rule), a good margin is the category's own margin
  or better. So a shop with low margins everywhere still gets four useful
  groups, with no target to set. "Sells well, low margin", where a small
  price rise pays off most, carries the ink rule. Selling below cost is the
  one chili notice, as a short count is.
- **Busy times** is the one new chart: weekdays down, hours across, one hue
  from light to dark in five steps of the chart's cardamom (`#cfe5d7`
  `#9ccbaf` `#5faa82` `#1e7b57` `#155c41`, each about 12 points of
  lightness from the next), no orders in the panel's pressed tile. Hours
  start after the longest quiet stretch, so a shop open past midnight reads
  6 am to 2 am. A cell is the average for that weekday, as a month has four
  or five of each. One line above the grid names the busiest hour and, on
  hover, the hour pointed at; the same numbers are a table one button away.
- **Profit by day** is a switch on the day chart (Sales, Profit), one
  series at a time, never two axes.
- **The trajectory, month by month.** The same chart groups by days, weeks
  or months; a range over two months opens on months, and "Last 12 months"
  is a preset. A week or month only partly in the dates says so above the
  chart, as its column undersells it. Under the chart, a range over two
  months gets a table of its months: orders, sales, sales a day, the change
  in sales a day against the month before, profit and margin. Sales a day
  is what makes a month still running comparable. The slip won't compare
  with days before the shop had sales: it says there were too few.
- **What sold** sorts by any figure from its headings, and shows each item
  against the days before ("+12%", "New").
- **Bought together** names each pair and how often: "In 42% of the orders
  with Parotta", counted on the one of the two in fewer orders.
- Tables, not pies, for categories and options: a meter per row, as on
  What sold.

## Not designed yet

The Checks screen of Phase 0 is a diagnostic page, styled with the same tokens
but kept plain. It goes away or moves into settings after Phase 0.

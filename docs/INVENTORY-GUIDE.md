# Parts inventory: how to use it

For the admin, managers and the office. How it was built is in [INVENTORY-TECHNICAL.md](INVENTORY-TECHNICAL.md).

## The idea

1. You buy parts from a vendor, for one order or just for the shelf. Everything you buy goes into **stock**.
2. A part leaves the stock when it is put on an order or a bill. **The customer pays only for the parts on the bill.**
3. Bought but not used? Nothing to do. It simply stays in stock, ready for another bike.
4. The system remembers what each part cost you, so it can show the **profit**.

You find it under **Parts Inventory**: in the website menu for the admin, under *Workshop* for staff, and in the menu of the Console app.

## First-time setup

| Step | Where |
|---|---|
| 1. Decide who may see it | Website → Roles & Access. See the table below. |
| 2. Enter each vendor's discount | Parts Inventory → Vendor discounts |
| 3. Enter the parts already on your shelf | Parts Inventory → Stock → Add a part |

For step 3 you need the name, the selling price (MRP), how many you have, and what one of them cost you. If you do not know the exact cost, enter your best estimate. A wrong cost gives a wrong profit.

### Who may see what

| Permission | Allows |
|---|---|
| See parts stock | What is in stock, how many, on which shelf, and the selling price. **Not** what you paid. |
| Manage parts and purchases | Also adding parts, recording purchases, vendor discounts and stock corrections. Sees purchase prices. |
| Parts profit report | Sees cost, sales and profit. |

The admin can do everything. The standard Manager and Operational Manager roles get the first two. **Nobody except the admin sees the profit report until you tick it.** If you have ever edited the Manager role yourself, your version is kept, so tick the new boxes there.

Mechanics need no new permission: they can choose parts from stock on their own orders, but they never see what a part cost you. Customers and vendors do not see the inventory.

## Daily work

### Parts must be bought for an order

1. Open the order. Website: **Manage → Vendor, Parts & Jobs**. Console app: the order page, **Parts and stock**.
2. Press **Record parts bought**.
3. Choose the vendor. Not in the list? Choose *Another shop* and type its name.
4. For every part enter:
   - **Bought**: how many you bought
   - **Used on this bike**: how many go on this bike. **Bought but not used? Enter 0.** The part goes into your stock and the customer does not pay for it.
   - **MRP of one**: the price the customer pays
   - **Our price for one**: what you pay the vendor. It is filled in from the tie-up discount; change it if the bill says something else.
5. Save.

> **Example.** You buy 3 brake shoes with MRP ₹200. The vendor gives you 40% off, so you pay ₹120 each. One is used.
> The customer pays ₹200, your profit is ₹80, and 2 brake shoes stay in your stock.

If the vendor already entered prices for this order in the vendor panel, the form is filled in from that list.

You can also record the purchase **after** the bill is made. The bill does not change; the system only learns what the part cost. If the bill already took the part from your stock, the new one goes into stock and you get a message.

### Use a part you already have

Start typing the part name on the order, on the bill, or on a manual invoice. A list shows matching parts and how many are left. Parts that fit that bike come first. **Choose it from the list**; "From stock" appears under the name.

If you only type the name and do not choose it, the part is *not* taken from stock and its profit is not known.

### A part was not used after all

Remove it from the order (**Change parts**), or leave it out of the bill. It goes back into stock by itself. The bill always decides what was really used.

### An order or invoice is cancelled

All its parts go back into stock by themselves. If a part is already fitted and cannot be reused, correct the stock afterwards.

### Buy parts just for the shelf

Parts Inventory → **Record a purchase**.

### The shelf and the system do not match

Parts Inventory → **Correct stock** (website), or tap the part (app). Enter how many you counted and why, for example "1 damaged". Lost parts are shown separately in the profit report.

### An unused part goes back to the vendor

Parts Inventory → Purchases → **Return to vendor** (website). It leaves your stock and the purchase gets cheaper. If the vendor was already paid, ask for the money back.

### A purchase price was typed wrong

Parts Inventory → Purchases → **Correct price** (website). The stock value and the profit of bills with these parts are corrected too.

### Delete a part

Parts Inventory → Stock → the bin (website). If there is still stock, you are told what it is worth, and it is shown as *written off* in the profit report. If a cancelled order gives such a part back later, it is in the list again.

### A purchase was entered by mistake

Parts Inventory → Purchases → **Cancel purchase** (website). Only possible while its parts are not used yet.

## Vendor tie-up prices

- **One discount for all parts of a vendor**: Parts Inventory → Vendor discounts. With 20%, a part with MRP ₹500 is filled in at ₹400.
- **A fixed price for one part**: edit the part → Agreed vendor prices. This wins over the discount. It is used at the **next** purchase; parts you already bought keep the price you paid.

*Purchases* shows how much less than MRP you paid, and which vendors are not paid yet. Mark a purchase as paid when you pay the vendor.

## The profit report

Parts Inventory → **Profit**. Choose the period at the top.

| Shown | Meaning |
|---|---|
| Customers were billed | Parts on bills of this period. A discount on the part itself is taken off. A discount or coupon on the whole bill is **not**; it is shown on its own line. |
| These parts cost | What you paid for exactly those parts |
| Profit from parts | The difference |
| Bought from vendors | Purchases in this period, also parts still on the shelf |
| Typed by hand | Parts on bills that were not chosen from stock. **Their cost is unknown, so they are not in the profit.** |

Good to know:

- A bill counts on its bill date, also when the customer has not paid yet. The unpaid amount is shown.
- Prices are used as entered, with GST. The profit is before GST and other costs.
- If the same part was bought at different prices, the **average cost** is used. 2 at ₹40 and 2 at ₹60 means ₹50 each.
- Bills from before the inventory existed have no cost, so their parts count as "typed by hand".

## Questions

**"Only 1 pcs in stock, 2 needed."** The system does not let you use parts you do not have. Record the purchase first, or correct the stock.

**A part is missing in the list while typing.** Without a search text only parts that are in stock and fit the bike are shown. Type part of its name to find the others.

**Where do I get a list for Excel?** Parts Inventory → Stock → Excel (website).

**What can only be done on the website?** Adding a part by hand, editing a part, vendor discounts, deleting a part, correcting, returning or cancelling a purchase, and the Excel file.

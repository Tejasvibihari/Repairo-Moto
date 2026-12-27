# Parts inventory: what was built and how it is integrated

For developers. How to use it is in [INVENTORY-GUIDE.md](INVENTORY-GUIDE.md).

## Before

Parts were only names typed on an order. There was no stock, no purchase, and no record of what a part cost, so a profit could not be calculated.

## How it works

An order or manual invoice keeps its `partsUsed` list. A line can now carry a `partId`, which means "taken from the inventory". One function, `setUsage()` in `server/services/stockService.js`, compares that list with what was already taken for that order and moves only the difference:

- line added → stock goes down
- line removed, or fewer → stock goes back up
- same list saved again → nothing happens
- order cancelled, invoice cancelled or deleted → everything goes back

Unused parts need no action, because they never left the stock.

### New collections

| Model | Holds |
|---|---|
| `Part` | Name (unique, ignores upper/lower case), selling price, bikes it fits, shelf, quantity, stock value, agreed vendor prices |
| `PartPurchase` | One purchase: vendor, optional order, lines with MRP and our cost, vendor paid or not |
| `PartUse` | How many of a part an order or invoice holds now, **and their cost** |
| `StockMovement` | The stock book: one line per change, never edited |

New fields: `partId` on `Order.partsUsed` and `ManualInvoice.partsUsed`, `partsDiscount` on `Vendor`. No migration is needed; old orders have no `partId` and behave as before.

### Decisions

- **Cost is not on the order.** Customers, mechanics and vendors can read the order, so cost is only in `PartUse`. `Vendor.partsDiscount` is `select: false`, because all staff can load the vendor list.
- **Average cost**, fixed at the moment a part is taken. Later purchases do not change the profit of old bills.
- **No database transactions**, since they need a replica set. Every step is one conditional update that repeats if someone else changed the part. If a later step fails, the earlier ones are undone. Two people cannot take the same last part.
- **Installed app versions keep working.** They send names without `partId`. A line that keeps its name keeps its link.

### Connected places

| Place | What changed |
|---|---|
| `orderController.updateItems` | Parts edited on an order move the stock |
| `orderController.updateOrderandGenerateInvoice` | The bill is the final word on what was used |
| `orderController.updatePartsPrice` | See "Fixed on the way" |
| `orderModel` post-save hook | A cancelled order gives its parts back, a re-opened one takes them again. If they were used elsewhere meanwhile, the lines stay but lose their link. |
| `manualInvoiceController` | Create, edit, cancel and delete move the stock. Drafts take nothing. |
| `userController` (account deletion) | Parts of unfinished bookings go back |
| `permissions.js` | `inventory.view`, `inventory.manage`, `inventory.profit` |

### API: `/api/admin/inventory`

| Request | Permission |
|---|---|
| `GET /parts`, `GET /parts/:id/history`, `GET /orders/:orderId` | `inventory.view` |
| `GET /parts/pick` (choose a part, never with cost) | `inventory.view`, `orders.assigned`, `orders.manage` or `invoices.manage` |
| `POST /parts`, `PUT` and `DELETE /parts/:id`, `POST /parts/:id/adjust` | `inventory.manage` |
| `GET` and `POST /purchases`, `PATCH /purchases/:id`, `POST /purchases/:id/cancel` | `inventory.manage` |
| `POST /purchases/:id/price`, `POST /purchases/:id/return` (one line of a purchase) | `inventory.manage` |
| `DELETE /parts/:id?writeOff=1` (needed when there is stock) | `inventory.manage` |
| `GET /vendors`, `PUT /vendors/:id` | `inventory.manage` |
| `GET /report` | `inventory.profit` |

### Profit

`server/services/partsReportService.js`. Sales are the billed part lines after line discounts. The discount or coupon on the whole bill is reported apart as `discount`, never taken off the parts. The dashboard split by service does the same (`breakdown.discount`). Cost comes from `PartUse`. Only orders with status Invoice Generated or Completed and invoices with status paid or unpaid count, on their bill date (Indian time). Parts without a known cost are reported as `untracked`, never guessed.

### Correcting a purchase price

`correctPurchaseCost()` goes through the stock book from that purchase on and works out how much of the difference is still on the shelf and how much went to which order or invoice. Both are corrected. Parts lost in a stock count in between keep their old value.

## Website (`client/src`)

- `pages/dashboard/Inventory.jsx` and `components/inventory/`: Stock, Purchases, Vendor discounts, Profit
- `components/inventory/OrderPartsCard.jsx`: parts panel in the order window
- `components/inventory/PartNameInput.jsx`: type or choose from stock. Used in the order, bill, manual invoice and mechanic forms

## Console app

- `screens/inventory/InventoryScreen.js`, `components/inventory/`, `services/inventoryService.js`
- `components/admin/order/OrderPartsCard.js` on the order page
- Stock suggestions in the part forms of the mechanic's order page, the bill and the manual invoice

## Customer app

No change. It shows the parts of an order, and that list kept its shape and contains no cost.

## Fixed on the way

- **Vendor prices deleted parts.** When a vendor saved prices, the order's whole parts list was replaced by the vendor's list, so a part the mechanic had added meanwhile disappeared. Now only the prices of matching parts change.

## Tests

`e2e/tests/inventory.api.spec.js` (rules, prices that must stay hidden, ten people taking the last part at once) and `e2e/tests/inventory.spec.js` (website). `inventory-fixes.spec.js` covers the bugs reported on 27 Dec 2026.

## Release order

1. Server and website. New collections and indexes are created by themselves.
2. Console app update. Until then the installed version works as before, without choosing from stock.
3. Tick the new permissions for roles that were edited before.

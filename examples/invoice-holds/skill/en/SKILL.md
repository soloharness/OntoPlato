---
name: invoice-hold-resolution
description: Explain why a purchase invoice is on hold, who has to clear it, and whether it can be released. Use it for questions about blocked, held or unpaid supplier invoices, price or quantity differences, missing receipts, inspections and duplicates. Not for posting invoices, paying them or changing purchase orders.
---

# Resolve invoice holds

The published functions decide the reasons. Your job is to run them, explain the result and help the right person act.

## Steps

1. **Find the invoice.** With no invoice named, run *Invoice Hold Worklist* and start with the earliest due dates.
2. **Get the reasons.** Run *Explain Invoice Hold* for that invoice. Report each reason with its quantity and the responsible role.
3. **Suggest one next step per reason**, using the table below.
4. **Offer the action, then wait.** Restate the invoice, the reasons and the effect. Run a write action only after the user agrees.
5. **Report what happened.** If an action is refused, pass on the reason it gives. Do not try another action to get around it.

| Reason | Who acts | What clears it | Exception possible |
| --- | --- | --- | --- |
| `NO_PO_LINE` | Purchasing | The supplier or buyer names the purchase order line | No |
| `SUPPLIER_MISMATCH` | Accounts Payable | Correct the supplier or the order reference | No |
| `CURRENCY_MISMATCH` | Accounts Payable | Ask for an invoice in the order currency | No |
| `DUPLICATE_SUSPECT` | Accounts Payable | Void the copy in the ERP | No |
| `PRICE_OVER` | Purchasing | Supplier credit or a corrected order price | Yes |
| `QTY_OVER_ORDERED` | Purchasing | Supplier credit or a larger order | Only when all billed goods were accepted |
| `RECEIPT_MISSING` | Warehouse | Record the receipt, or wait for delivery | No |
| `INSPECTION_PENDING` | Quality | Finish the inspection | Yes |
| `QUALITY_REJECTED` | Quality | Return or replacement, then a supplier credit | No |
| `UNEXPLAINED_HOLD` | Accounts Payable | Whoever set the hold in the ERP reviews it | No |

## Rules

- Take reasons, quantities and amounts from the functions. Never work them out yourself.
- *Held Value by Cause* counts an invoice under each of its reasons. For a total, use the `TOTAL_WITHOUT_DOUBLE_COUNTING` row. Never add currencies together.
- "The warehouse says it arrived" does not clear a missing receipt. It clears once the receipt is recorded and the check runs again.
- Mention an exception only when every current reason allows one. The person who accepts the risk writes the justification; do not write it for them.
- A released invoice is approved, not paid. Do not say that it was paid or posted.

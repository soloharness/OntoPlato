# ontomato-python:2
import json
from hold_rules import OWNERS, analyse_held, codes
from records import read, read_in

held = analyse_held()
names = {s["id"]: s["name"] for s in read_in("supplier", ["id", "name"], "id", [i["supplier_id"] for i in held])}
tasks = read("resolution_task", ["id", "invoice_id"], ("status", "=", "open"))
rows = [{
    "invoice_id": i["id"], "invoice_number": i["invoice_number"], "supplier": names.get(i["supplier_id"]),
    "currency": i["currency"], "total_amount": i["total_amount"], "due_on": str(i["due_on"])[:10],
    "reason_codes": ", ".join(codes(i)) or "READY_TO_RELEASE",
    "owner_roles": ", ".join(sorted({OWNERS[c] for c in codes(i)})) or "Accounts Payable",
    "open_tasks": sum(t["invoice_id"] == i["id"] for t in tasks),
} for i in held]
print(json.dumps({"answer": sorted(rows, key=lambda r: (r["due_on"], r["invoice_id"]))}, ensure_ascii=False))

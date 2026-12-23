"""Preconditions shared by the release actions. This module never writes."""
from query_runtime import identity
from hold_rules import analyse_one


def releasable(invoice_id):
    user = identity.get("loginCode")
    if not user:
        raise ValueError("The current user is unknown, so separation of duties cannot be checked")
    invoice = analyse_one(invoice_id)
    if invoice["status"] != "held":
        raise ValueError("The invoice is not on hold; its status is " + str(invoice["status"]))
    if not invoice["entered_by"]:
        raise ValueError("The invoice does not say who entered it, so separation of duties cannot be checked")
    if str(invoice["entered_by"]).lower() == user.lower():
        raise ValueError("The person who entered an invoice cannot release it")
    return invoice, user

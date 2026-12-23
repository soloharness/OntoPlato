# ontomato-python:2
import json
from query_runtime import parameters
from attribution import Facts, the_year
from records import as_date, number, policy, sum_by_currency

rules = policy()
year, facts, rows = the_year(parameters["year"], rules["today"]), Facts(rules), []
currency = rules["prompt_currency"]
limit = {name: number(rules["prompt_" + name]) for name in (
    "min_signed", "min_new_customers", "min_deal_share", "taken_over_share", "lead_share", "min_leads", "max_lead_deals", "min_deals", "channel_share")}


def share(part, whole):
    return 100 * number(part) / number(whole) if whole else number(0)


for seller, person in sorted(facts.employees.items()):
    if person["kind"] != "person" or person["role"] != "sales" or (person["left_on"] and as_date(person["left_on"]) <= facts.today):
        continue
    signings = [(c, facts.signing(c)["group"]) for c in facts.contracts if c["seller"] == seller and as_date(c["signed_on"]).year == year]
    counted = [(number(c["amount"]), group) for c, group in signings if c["currency"] == currency]
    signed, other = sum(a for a, _ in counted), len(signings) - len(counted)
    taken_over = sum(a for a, group in counted if group == "taken_over")
    opened = list(facts.opened_customers(seller, year))
    outbound = [c for c in opened if c["source"] == "outbound"]
    valid, from_leads = sum(c["valid"] for c in opened), sum(c["valid"] for c in opened if c["source"] == "company_lead")
    with_deal = sum(c["deals"] > 0 for c in outbound)
    leads = [facts.lead_result(lead, seller) for lead in facts.leads_of.get(seller, []) if as_date(lead["inquiry_on"]).year == year]
    lead_deals = sum(any(m["deals"] for m in r) for r in leads)
    created = [d for d in facts.deals if d["stage"] != "lead" and (d["accepted_by"] or d["created_by"]) == seller
               and as_date(d["accepted_on"] or d["created_on"]).year == year]
    visits = [v for v in facts.visits if v["seller"] == seller and as_date(v["held_on"]).year == year]
    channel = sum(v["counterpart"] == "channel" for v in visits)
    commits = [d for d in facts.deals if d["owner"] == seller and d["status"] == "active" and d["forecast_category"] == "commit"
               and d["close_on"] and as_date(d["close_on"]).year == year]
    new = sum(c["valid"] for c in outbound)
    prompts = [
        ("low_signings", signed < limit["min_signed"], "Signed %s %s, plus %d contracts in other currencies. Look at the commits due this year first: %s"
         % (currency, format(signed, ".2f"), other, sum_by_currency(commits) or "none")),
        ("few_new_customers", new < limit["min_new_customers"], "%d valid new customers from own outreach" % new),
        ("new_customers_without_deals", len(outbound) >= limit["min_new_customers"] and share(with_deal, len(outbound)) < limit["min_deal_share"],
         "%d of %d new customers have a deal" % (with_deal, len(outbound))),
        ("mostly_taken_over", signed > 0 and share(taken_over, signed) >= limit["taken_over_share"] and with_deal == 0,
         "%d%% of the signed amount comes from customers opened by others, and no new customer has a deal" % share(taken_over, signed)),
        ("depends_on_leads", from_leads > 0 and share(from_leads, valid) >= limit["lead_share"], "%d of %d valid new customers came from company leads" % (from_leads, valid)),
        ("leads_without_deals", len(leads) >= limit["min_leads"] and lead_deals <= limit["max_lead_deals"], "%d leads, %d deals" % (len(leads), lead_deals)),
        ("no_new_deal_won", len(created) >= limit["min_deals"] and not any(d["status"] == "won" for d in created), "%d new deals, none won" % len(created)),
        ("mostly_channel_visits", bool(visits) and share(channel, len(visits)) >= limit["channel_share"], "%d of %d visits were with channel partners" % (channel, len(visits))),
    ]
    rows += [{"seller": seller, "prompt": key, "figures": figures, "rule_version": rules["id"]} for key, applies, figures in prompts if applies]
print(json.dumps({"answer": rows}, ensure_ascii=False))

import re, json, sys

SRC = r"C:\Users\ngiog\Desktop\Projects\kicko-app\design\review-notes.md"
OUT = sys.argv[1]
md = open(SRC, encoding="utf-8").read()

# ---------- parse ----------
items, keeps = [], []
sec = None
for line in md.splitlines():
    m = re.match(r"^## (.+)$", line)
    if m:
        sec = m.group(1).strip()
        continue
    if not sec or not line.startswith("|") or line.startswith("| #") or line.startswith("|---"):
        continue
    cells = [c.strip() for c in line.strip().strip("|").split("|")]
    if len(cells) < 3:
        continue
    code, text, st = cells[0], " | ".join(cells[1:-1]), cells[-1]
    text = re.sub(r"\*\*(.+?)\*\*", r"\1", text).replace("**Requirement from Glenn:** ", "")
    sm = re.match(r"^([0-9]+[a-z]?|[POMA][0-9]+)\.\s*(.+)$", sec)
    screen = sm.group(2) if sm else sec
    screen = re.sub(r"\s*\(.*?\)\s*", " ", screen).strip()
    role = {"P": "Player", "O": "Owner", "M": "Manager", "A": "Admin"}.get(code[0], "Public")
    if st == "keep":
        keeps.append({"code": code, "screen": screen, "text": text, "role": role})
    elif st in ("open", "agreed"):
        items.append({"code": code, "screen": screen, "text": text, "role": role, "agreed": st == "agreed"})

def S(s): return set(x.strip() for x in s.split(","))
money = S("A4.1,A4.2,A4.3,A5.2,A5.4,A6.2,A8.2,A8.3,A8.5,A9.3,A9.5,A9.6,A1.3,O1.7,O7.2,O9.2,O11.1,P3.6,P3.7,O4.2,O4.3")
matchday = S("O1.4,O6.3,M1.5,M2.2,O4.5,O4.6,O10.2,O10.5,O10.6,O10.8,O11.2,O11.3,M1.8,M1.3,M1.4,M3.1,M3.2,M4.1,A9.7,A10.6,P5.7,O3.2,O1.5,O2.3,A12.1")
trust = S("8.1,5.5,O10.3,A2.11,A9.2,O10.4,2.2,2.3,3.1,A2.1,A2.2,A2.3,1.13,10.1,9.1,7.1,6.2,5.4,4.3,1.11,A9.8,3.6,P8.4")
copy = S("1b.1,1b.2,1b.3,1.7,1.8,1.10,1c.1,1c.2,1c.3,2.6,3.5,5.3,O5.3,A10.4,A10.5,P1.4,P2.2,P8.7,P9.2,P9.4,P10.2,O9.1,O9.3,O11.5,A12.2,A3.3")
player_pilot = S("P3.2,P3.4,P3.8,P4.4,P4.5,P5.1,P5.3,P9.1,3.3,3.4,5.2")
layout_re = re.compile(r"cut off|right edge|run(s)? off|wrap|capitals|written twice|twice \(|emoji|US date|US-style|US format|12-hour|half width|half-width|narrower and much taller|stat cards|squeez|overlap|empty space|empty gap|large empty|gap between|Layout bug|lowercase|/Hr|without a comma|different styles|teal|crowded|stays stuck|Times are written|tab title|cramped|wider than", re.I)

for it in items:
    c = it["code"]
    if c in money: w = "money"
    elif c in matchday: w = "matchday"
    elif c in trust: w = "trust"
    elif c in copy: w = "copy"
    elif layout_re.search(it["text"]): w = "layout"
    elif it["role"] in ("Owner", "Manager"): w = "matchday"
    elif it["role"] == "Admin": w = "admin"
    else: w = "player"
    it["ws"] = w
    it["pilot"] = w in ("money", "matchday", "trust", "copy", "layout") or c in player_pilot

you = [
    ("U6", "Decide how money moves: Paystack for the pilot (M-Pesa payments only, cards turned off) or wait for direct M-Pesa. Claude's recommendation: Paystack now, direct M-Pesa later, with the code kept swappable"),
    ("U7", "Ask Paystack: can a player dispute or reverse an M-Pesa payment made through you? Do you hold a reserve or delay payouts for new businesses? Fees on M-Pesa payments and on transfers to M-Pesa and banks? Can cards be turned off?"),
    ("U8", "Apply for direct M-Pesa (Daraja) now so the clock starts, including approval to pay out to owners from your own account"),
    ("U1", "Get Paystack approval and the live keys (collections and transfers). Biggest risk to the dates"),
    ("U2", "Real details for Twin Turf, Destiny 11-aside and Triple 7: pitches, prices, peak hours, opening hours, photos and payout numbers"),
    ("U3", "Read and approve the Terms and Privacy text once Claude drafts it"),
    ("U4", "Book a test day at one venue before launch and play a real game through Kicko"),
    ("U5", "Decide: launch with Twin Turf alone first if several-pitches work runs late"),
]
for c, t in you:
    items.append({"code": c, "screen": "Your part", "text": t, "role": "You", "agreed": False, "ws": "you", "pilot": True})

WS = [
    {"id": "money", "name": "Money", "size": "4–6 days", "pilot": "Yes", "what": "Pay owners, Paystack, payouts, refunds, fees and finance labels"},
    {"id": "matchday", "name": "Running a matchday", "size": "5–7 days", "pilot": "Yes", "what": "Today board per pitch, match code, walk-ins, several pitches per venue, managers"},
    {"id": "trust", "name": "Trust and data", "size": "1–2 days", "pilot": "Yes", "what": "Terms and Privacy, autofill and phone checks, test data out, Syokimau venues in"},
    {"id": "you", "name": "Your part", "size": "Outside the code", "pilot": "Yes", "what": "Things only you can do; they can hold up the dates"},
    {"id": "copy", "name": "Wording for the pilot", "size": "About 1 day", "pilot": "Yes", "what": "Courts to pitches, Syokimau, outdated answers, promised features"},
    {"id": "layout", "name": "Phone layout and consistency", "size": "3–4 days", "pilot": "Mostly", "what": "Text off the edge, cards, headers, dates and times, icons, labels"},
    {"id": "player", "name": "Player flow", "size": "2–3 days", "pilot": "Partly", "what": "Paying, splitting, bookings, match page after the game"},
    {"id": "admin", "name": "Admin polish", "size": "2–3 days", "pilot": "After", "what": "Dashboard money, transaction and session details, email templates"},
]
order = {w["id"]: i for i, w in enumerate(WS)}
TOP = ["A4.1","A5.2","A4.2","A9.5","A9.6","O1.7","A8.2","O1.4","O6.3","M1.5","M2.2","O4.5","O4.6","O10.8","O11.2","O11.3","P5.7","A9.7","8.1","5.5","O10.3","A2.11","A9.2","O10.4","2.2","A2.1","1.13","9.1","P3.4","P3.8","P4.4","P4.5","P5.3","P5.1","1b.2","1b.3","A10.4","1.1","1.6","5.1","O1.3","A1.2"]
rank = {c: i for i, c in enumerate(TOP)}
items.sort(key=lambda x: (order[x["ws"]], rank.get(x["code"], 999), 0 if x["pilot"] else 1))
for w in WS:
    w["count"] = sum(1 for i in items if i["ws"] == w["id"])

data = json.dumps({"items": items, "ws": WS, "keeps": keeps}, ensure_ascii=False).replace("<", "\\u003c")
tpl = open(__import__("os").path.join(__import__("os").path.dirname(__file__), "tracker_template.html"), encoding="utf-8").read()
open(OUT, "w", encoding="utf-8").write(tpl.replace("__DATA__", data))
print(len(items), {w["id"]: w["count"] for w in WS}, "pilot", sum(i["pilot"] for i in items), "keeps", len(keeps))

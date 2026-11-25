import re, html, sys, datetime

SRC = r"C:\Users\ngiog\Desktop\Projects\kicko-app\design\review-notes.md"
OUT = sys.argv[1]

md = open(SRC, encoding="utf-8").read()

def inline(t):
    t = html.escape(t)
    t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
    t = re.sub(r"`(.+?)`", r"<code>\1</code>", t)
    return t

# ---- parse sections ----
sections = []  # (group, code, title, intro_paras, rows, notes)
group = "Public pages"
cur = None
for line in md.splitlines():
    if line.startswith("# Private pages"):
        group = "Signed-in pages"
        continue
    m = re.match(r"^## (.+)$", line)
    if m:
        cur = {"group": group, "title": m.group(1).strip(), "intro": [], "rows": [], "notes": []}
        sections.append(cur)
        continue
    if cur is None:
        continue
    if line.startswith("| #") or line.startswith("|---"):
        continue
    if line.startswith("|"):
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) >= 3:
            cur["rows"].append((cells[0], " | ".join(cells[1:-1]), cells[-1]))
        continue
    if line.strip() in ("---", ""):
        continue
    if line.startswith("Decisions:") or line.startswith("- (none yet)"):
        continue
    if cur["rows"]:
        cur["notes"].append(line.strip())
    else:
        cur["intro"].append(line.strip())

def role(sec):
    t = sec["title"]
    if t.startswith("P"): return "Player"
    if t.startswith("O"): return "Owner"
    if t.startswith("M"): return "Manager"
    if t.startswith("A"): return "Admin"
    return "Public"

counts = {}
for s in sections:
    r = role(s)
    c = counts.setdefault(r, {"open": 0, "keep": 0, "agreed": 0, "info": 0})
    for _, _, st in s["rows"]:
        c[st] = c.get(st, 0) + 1
total_open = sum(c["open"] for c in counts.values())
total_keep = sum(c["keep"] for c in counts.values())

# ---- summary content (written from the review) ----
priorities = [
    ("Money", [
        ("Owners have never been paid", "Admin shows KES 18,620 collected from players and KES 6,800 refunded, but KES 0 paid out to owners. Two payouts have been “pending” since August and some paid bookings have no payout at all, while “Needs attention” says 0.", "A4.1, A4.2, A5.2"),
        ("Refund loophole", "A booking made the same day always refunds 100%, even if cancelled 5 minutes before kick-off, while a booking made a week ahead gets 70%.", "A9.5"),
        ("Five minutes to pay", "Once an open game is full, players get only 5 minutes to pay their share on M-Pesa.", "A9.6"),
        ("Misleading finance labels", "“Total revenue” is really player money (mostly the venues’). “Platform profit” ignores payment charges. “Net payout after Kicko’s fee” suggests owners pay the fee.", "A8.2, A8.3, O1.7"),
    ]),
    ("What the pilot needs that isn’t there", [
        ("No “today” view for owners and managers", "Nobody at the venue can see what’s booked on each pitch today, who arrives next, add a walk-in, block time or enter a match code.", "O1.4, O6.3, M1.5, M2.2"),
        ("One venue = one pitch", "Twin Turf and Triple 7 have several pitches each; the venue form allows only one. Peak hours are never defined.", "O4.5, O4.6"),
        ("One manager per venue", "Agreed requirement: an owner can give one manager several venues, or all of them. Today the form takes one venue, and the manager can’t switch between venues.", "O10.8, M1.8"),
        ("Bugs in manager assignment", "After King was assigned to Padel Courts, the venue still says “You run this venue” and the “Manager-run” filter is empty.", "O11.2, O11.3"),
        ("Booking page after the game", "A game from August still says “Game on, see you on the pitch”. No match code, directions, cancel or report on the page.", "P5.3, P5.7"),
        ("Paying takes a long scroll", "After picking a slot, the “Continue to pay with M-Pesa” box is at the very bottom, below the reviews. Split with friends doesn’t say what each person pays.", "P3.4, P3.8"),
    ]),
    ("Trust and safety", [
        ("Terms and Privacy are empty", "Both say “This page hasn’t been written yet”, yet people tick “I agree” at sign-up and payments start with the pilot.", "8.1, 5.5"),
        ("Passwords autofilled into staff forms", "Chrome puts your own saved password into “Temporary password” when inviting a manager or admin, and your phone or email into the wrong fields.", "O10.3, A2.11, A9.2"),
        ("Phone numbers aren’t checked", "A manager was saved with an 11-digit number (07123456789).", "O10.4"),
        ("Test data everywhere", "Players browse test venues (Kicko Padel Courts, Test Turf…). Most of the 25 accounts are test accounts; one admin has no name; one owner looks like spam.", "2.2, A2.1–A2.3"),
        ("Hidden admin link", "The small dot in the public footer links to the admin sign-in.", "1.13, 10.1"),
    ]),
    ("Phone layout, site-wide", [
        ("Text and buttons run off the right edge", "Subtitles, filter chips and buttons are cut off on Bookings, Open Sessions, Teams, Venues, Payments, Users, Managers; admin tables hide their right-hand columns.", "P4.1, P4.2, O2.1, O8.2, A3.2, A5.3"),
        ("Half-width tall cards", "On owner Home, admin Dashboard and Payments one stat card is half width and twice as tall, leaving an empty block.", "O1.3, A1.2, A4.3"),
        ("Stat cards first, content later", "Nearly every page opens with 4–6 stacked number cards before the thing the person came for.", "P1.2, P4.3, O1.2, O2.2, A2.5"),
        ("Crowded header on the landing page", "Three rows of header take a third of the first screen and stay stuck while scrolling.", "1.1, 1.6"),
        ("Sign-up layout bug", "The logo sits on top of “Back to Kicko”.", "5.1"),
    ]),
]

patterns = [
    "The page name is shown twice: in the top bar and again as the big title (Home, Bookings, Settings…).",
    "Dates in US format (8/17/2026, 9/2/2026) next to “24 September 2026”; times as 6:00, 06:00 and 6:00 AM.",
    "Emoji used as icons (🔔 ⚡ 🔑 🔍 🏟 👥 🌐 🔒) next to line icons.",
    "Small labels in capitals with wide spacing (EMAIL, PHONE, QUESTIONS, OWNERS ASK MOST).",
    "Help Center and Documentation are greyed out in every profile menu.",
    "Copy written for “courts” and “every sport” while the pilot is football in Syokimau; Nairobi examples (Kilimani, Parklands).",
    "Profile circles in three styles (photo, teal G, brass K); a teal switch knob outside the palette.",
    "Features promised but missing: loyalty games, price drops on saved venues, tournaments (the links go back to Home), a booking QR code in emails.",
]

keeps = [
    "Picking a slot on the venue page: brass highlight, clear hint, price updates live.",
    "The sign-in form and the forgot-password page.",
    "The owner’s Edit venue form, the Add venue checklist and the KES 500 photo help.",
    "The Managers page layout and the manager’s short profile menu.",
    "Role protection: managers trying owner or player pages are sent back.",
    "Admin settings hub, cancellation refund tiers with preview, revenue by venue.",
    "Bottom navigation for players, footer layout on the public site.",
]

# ---- render ----
today = datetime.date(2026, 11, 25).strftime("%-d %B %Y") if sys.platform != "win32" else "25 November 2026"

def status_tag(st):
    labels = {"open": "Open", "keep": "Keep", "agreed": "Agreed", "info": "Info"}
    return f'<span class="st st-{st}">{labels.get(st, st)}</span>'

prio_html = ""
for title, items in priorities:
    prio_html += f'<h3 class="ptitle">{html.escape(title)}</h3><ol class="plist">'
    for h, body, refs in items:
        prio_html += f'<li><b>{html.escape(h)}.</b> {html.escape(body)} <span class="ref">{html.escape(refs)}</span></li>'
    prio_html += "</ol>"

count_rows = "".join(
    f'<tr><td>{r}</td><td class="n">{c["open"]}</td><td class="n">{c.get("agreed",0)}</td><td class="n">{c["keep"]}</td><td class="n">{c["info"]}</td></tr>'
    for r, c in counts.items())

detail = ""
last_group = None
for s in sections:
    if s["group"] != last_group:
        detail += f'<h2 class="group">{s["group"]}</h2>'
        last_group = s["group"]
    detail += f'<section class="sec"><h3>{inline(s["title"])}</h3>'
    for p in s["intro"]:
        detail += f'<p class="intro">{inline(p)}</p>'
    if s["rows"]:
        detail += '<table><thead><tr><th class="c1">#</th><th>What we see</th><th class="c3">Status</th></tr></thead><tbody>'
        for code, text, st in s["rows"]:
            detail += f'<tr class="r-{st}"><td class="c1">{html.escape(code)}</td><td>{inline(text)}</td><td class="c3">{status_tag(st)}</td></tr>'
        detail += "</tbody></table>"
    for p in s["notes"]:
        detail += f'<p class="note">{inline(p)}</p>'
    detail += "</section>"

doc = f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Kicko site review · {today}</title>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<style>
@page {{ size: A4; margin: 18mm 16mm 18mm 16mm; }}
* {{ box-sizing: border-box; }}
body {{ margin: 0; font: 400 10pt/1.5 Inter, 'Segoe UI', Arial, sans-serif; color: #1E2126; }}
h1, h2, h3 {{ font-family: Fraunces, Georgia, serif; font-weight: 600; margin: 0; }}
.cover {{ height: 255mm; display: flex; flex-direction: column; justify-content: space-between; padding: 8mm 0; page-break-after: always; }}
.logo {{ font: 600 20pt Fraunces, Georgia, serif; }} .logo span {{ color: #C08A3E; }}
.cover h1 {{ font-size: 40pt; line-height: 1.05; margin-top: 50mm; }}
.cover .sub {{ font-size: 13pt; color: #5A5F66; margin-top: 6mm; max-width: 140mm; }}
.cover .meta {{ border-top: 1px solid #E0D7C8; padding-top: 5mm; color: #5A5F66; font-size: 9.5pt; display: flex; gap: 14mm; }}
.cover .meta b {{ display: block; color: #1E2126; font: 600 22pt Fraunces, Georgia, serif; }}
.page {{ page-break-before: always; }}
h2 {{ font-size: 20pt; margin-bottom: 4mm; }}
h2.group {{ page-break-before: always; font-size: 22pt; border-bottom: 2px solid #C08A3E; padding-bottom: 2mm; margin-bottom: 6mm; }}
.lead {{ color: #5A5F66; font-size: 10.5pt; margin: 0 0 6mm; max-width: 165mm; }}
.ptitle {{ font-size: 13pt; margin: 6mm 0 2mm; color: #1E2126; }}
.plist {{ margin: 0; padding-left: 5mm; }}
.plist li {{ margin: 0 0 2.4mm; padding-left: 1mm; page-break-inside: avoid; }}
.ref {{ color: #8a5a14; font-size: 8.5pt; white-space: nowrap; }}
.box {{ background: #F7F4EF; border-radius: 3mm; padding: 4mm 5mm; margin: 4mm 0; page-break-inside: avoid; }}
.box ul {{ margin: 2mm 0 0; padding-left: 5mm; }} .box li {{ margin-bottom: 1.4mm; }}
.box h3 {{ font-size: 12pt; }}
table {{ width: 100%; border-collapse: collapse; margin: 2mm 0 3mm; font-size: 9pt; }}
th {{ text-align: left; font: 500 8pt Inter, Arial, sans-serif; color: #5A5F66; border-bottom: 1px solid #E0D7C8; padding: 1.6mm 2mm; }}
td {{ border-bottom: 1px solid #EFE9DF; padding: 1.8mm 2mm; vertical-align: top; }}
tr {{ page-break-inside: avoid; }}
.c1 {{ width: 15mm; white-space: nowrap; color: #5A5F66; font-variant-numeric: tabular-nums; }}
.c3 {{ width: 18mm; text-align: right; }}
.st {{ display: inline-block; padding: 0.4mm 2mm; border-radius: 1.5mm; font-size: 7.5pt; font-weight: 600; }}
.st-open {{ background: rgba(192,138,62,.16); color: #8a5a14; }}
.st-keep {{ background: rgba(60,122,92,.14); color: #2f6b4c; }}
.st-agreed {{ background: #1E2126; color: #fff; }}
.st-info {{ background: #EFE9DF; color: #5A5F66; }}
.sec {{ margin-bottom: 5mm; }}
.sec h3 {{ font-size: 12.5pt; margin: 5mm 0 1mm; page-break-after: avoid; }}
.intro, .note {{ color: #5A5F66; font-size: 9pt; margin: 1mm 0 1.5mm; }}
.counts td, .counts th {{ font-size: 9.5pt; }} .n {{ text-align: right; font-variant-numeric: tabular-nums; }}
code {{ font-size: 8.5pt; background: #F3EFE6; padding: 0 1mm; border-radius: 1mm; }}
.two {{ display: grid; grid-template-columns: 1fr 1fr; gap: 6mm; }}
</style></head><body>

<div class="cover">
  <div class="logo">Kick<span>o</span></div>
  <div><h1>What we found on <span style="white-space:nowrap">kicko-app.co.ke</span></h1>
    <p class="sub">A screen-by-screen review of the live site on a phone: public pages, players, venue owners, managers and admins. Nothing was changed on the site during the review.</p></div>
  <div class="meta"><div><b>{total_open}</b>open items</div><div><b>{total_keep}</b>things that work well</div><div><b>{len(sections)}</b>screens and states</div><div><b>5</b>roles reviewed</div><div style="margin-left:auto;text-align:right">Reviewed {today}<br>Mobile view, live site</div></div>
</div>

<h2>The short version</h2>
<p class="lead">Kicko already has the bones of a working booking system: venues, slots, split payments, match sessions, managers, admin controls and settings. Before the Syokimau pilot, four things matter most: owners are not being paid, the venue side has no way to run a matchday, the legal pages are empty, and a lot of the layout breaks on a phone.</p>
{prio_html}

<div class="page"></div>
<h2>Patterns across the whole site</h2>
<p class="lead">These show up on many screens. Fixing each one once fixes dozens of items in the detailed list.</p>
<div class="box"><ul>{"".join(f"<li>{html.escape(p)}</li>" for p in patterns)}</ul></div>
<div class="two">
<div class="box"><h3>Worth keeping</h3><ul>{"".join(f"<li>{html.escape(k)}</li>" for k in keeps)}</ul></div>
<div class="box"><h3>Items by role</h3><table class="counts"><thead><tr><th>Role</th><th class="n">Open</th><th class="n">Agreed</th><th class="n">Keep</th><th class="n">Info</th></tr></thead><tbody>{count_rows}</tbody></table>
<p class="intro">“Agreed” means we’ve decided what to do. “Info” is context, not a problem.</p></div>
</div>
<div class="box"><h3>How to read the detailed list</h3><p class="intro" style="margin:2mm 0 0">Each screen has its own table. The code in the first column (for example O4.5) is how we’ll refer to an item when we decide on it. Codes starting with a number are public pages; P is player, O owner, M manager, A admin. Buttons that change live data (verify, suspend, delete, save, send) were deliberately not pressed.</p></div>

{detail}
</body></html>"""
open(OUT, "w", encoding="utf-8").write(doc)
print(len(sections), total_open, total_keep, counts)

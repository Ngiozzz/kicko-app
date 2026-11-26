# Kicko site review notes

Going through the live site (https://www.kicko-app.co.ke) one screen at a time with Glenn.

Progress: public pages reviewed 2026-11-25 (sections 1–10). Private pages: player done (P1–P10), owner done (O1–O11), manager done (M1–M5), admin done (A1–A12). Whole site reviewed; next: go through the notes together.
Nothing is changed until we agree on it. Each finding gets a status: **open**, **agreed**, **done** or **dropped**.

---

## 1. Landing page, mobile view (For owners tab)

Seen 2026-11-25 in Chrome's mobile view (dark theme).

| # | What we see | Status |
|---|---|---|
| 1.1 | The top area is crowded: three rows (logo; the For players / For owners / For managers tabs; Browse venues + Sign in + Create your account) take about a third of the first screen before any content | done |
| 1.2 | The "Create your account" button in the header touches the right edge of the screen, with no space on its right, so it looks cut off | done |
| 1.3 | The circle of brass icons shown on desktop is hidden on mobile, so the hero is text and buttons only | done |
| 1.4 | The hero works: Fraunces headline, brass "Zero spreadsheets", two buttons big enough to tap | keep |
| 1.5 | Small labels in capitals with wide letter spacing ("NOW ONBOARDING EARLY VENUES", "QUESTIONS, OWNERS ASK MOST") are hard to read on a phone | done |

Rest of the page, scrolled on mobile:

| # | What we see | Status |
|---|---|---|
| 1.6 | The three-row header stays stuck to the top while scrolling, so it covers about a fifth of the screen the whole time. Content slides under it (the "QUESTIONS, OWNERS ASK MOST" label gets cut off behind it) | done |
| 1.7 | The page is short: hero, 4 questions, footer. Nothing shows how it works for an owner (match code, getting paid), and nothing shows the venues or what a booking looks like | done |
| 1.8 | The FAQ opens and closes cleanly. The first question is open by default; the answers are very short (e.g. "Listing is free while Kicko is in early access.") | done |
| 1.9 | There's a large empty gap between the last question and the footer | done |
| 1.10 | Footer tagline says "Multi-sport venue booking, one dashboard", while the pilot is football pitches in Syokimau | done |
| 1.11 | Footer has Instagram, X and Facebook icons. To check: do they link to real Kicko accounts? | done |
| 1.12 | Footer column labels "PRODUCT" and "LEGAL" are in capitals (same as 1.5) | done |
| 1.13 | A small grey dot sits at the bottom right of the footer, next to the copyright. It's a hidden link to /admin (the admin sign-in) | done |
| 1.14 | Footer layout is tidy: logo, tagline, icons, two link columns, copyright | keep |

Decisions (2026-11-26):
- Header: one short row on tablet and phone (logo, Sign in, menu); role tabs move into the hero. Laptop keeps the full row.
- Icon circle shown on every size, scaled down on tablet and phone.
- New "How it works" section, 3 steps per role tab.
- Owner FAQ rewritten (free listing, full slot price, match code, M-Pesa payouts; the old answer wrongly said Paystack).
- Footer tagline stays multi-sport. Social icons removed (no accounts yet). Hidden /admin dot removed.
- Small labels: normal case, no wide letter spacing.
- Browse venues is the headline button (header + hero). "Create your account" removed from the landing page so visitors can look around freely; sign-up is only asked for when they go to book a slot. Owners keep "List your venue". Sign in is in the menu on phone/tablet, top right on laptop.
- Hooks per tab: players → Browse venues; owners → "See the owner dashboard" (/demo: the real owner screens on a sample venue, Greenfield Turf, nothing saved, banner with List your venue / Exit demo); managers → Manager sign in + "Send Kicko to your owner" (WhatsApp message linking to /?for=owners).

---

## 1b. Landing page, For players tab

| # | What we see | Status |
|---|---|---|
| 1b.1 | The page opens on the For owners tab by default. Players, the biggest group, have to switch tabs | done |
| 1b.2 | Headline "Find a court. Pick a slot. Get playing." and label "MULTI-SPORT VENUE BOOKING" talk about courts and every sport; the pilot is football pitches in Syokimau | done |
| 1b.3 | The first answer says "Kicko is in early development … booking features are rolling out next". That will be wrong once the pilot launches | done |
| 1b.4 | FAQ: Is Kicko live yet? / What sports does Kicko support? / How will I book a court? / Can I list my own venue instead? | info |

Done 2026-11-26: page now opens on For players; headline "Find a venue. Pick a slot. Get playing." (multi-sport kept); FAQ rewritten (browse without an account, M-Pesa, splitting, match code, cancelling, sports).

## 1c. Landing page, For managers tab

| # | What we see | Status |
|---|---|---|
| 1c.1 | Headline "Run the day-to-day. Without owning the account." breaks badly on a phone: "day-to-" on one line, "day." on the next | done |
| 1c.2 | Label "ADDED BY YOUR VENUE OWNER, NOT SIGNED UP DIRECTLY" is long and wraps to two lines in capitals | done |
| 1c.3 | The header shows both "Sign in" and "Manager sign in", which do nearly the same thing | done |
| 1c.4 | Buttons: Manager sign in, Help your owner get started. FAQ explains managers can't sign up themselves | info |

Done 2026-11-26: headline "Run match day. Check games in. No paperwork."; label shortened to "Added by your venue owner"; second button is now "Send Kicko to your owner" (WhatsApp); FAQ rewritten (phone sign-in, check-in with match code, what the owner keeps). 1c.3: Sign in is only in the menu on phones now, so it no longer sits next to "Manager sign in".

## 2. Browse venues (/venues)

| # | What we see | Status |
|---|---|---|
| 2.1 | Header here is different from the landing page: logo, Browse venues, Sign in (no role tabs, no Create account). Simpler, and it fits on one row | done |
| 2.2 | The 5 venues are test ones: Kicko Padel Courts, Kicko Tennis Club, Kicko Rugby Grounds, Kicko Arena Basketball, Test Turf. Anyone can see them. The Syokimau pilot venues aren't listed yet | open |
| 2.3 | Venue cards use a brass gradient with an icon instead of a photo. Basketball has a stock stadium photo ("ACE ARENA") | done |
| 2.4 | The same amenity is written two ways: "Floodlights" on most cards, "Floodlit" on Test Turf | done |
| 2.5 | Sport filter (All, Padel, Tennis, Rugby, Basketball, Football) wraps onto two lines on a phone | done |
| 2.6 | Search placeholder says 'Search by area, e.g. "Kilimani"' (a Nairobi area, not Syokimau) | done |
| 2.7 | Price, Amenities, Date & time filters and the sort menu are there; cards show sport, area, "From KES …/hr" and View venue | info |

Rebuilt 2026-11-26: same header as the landing page; day strip (Today, Tomorrow, …) leads the page; every card shows that day's free times (evening first), tapping one opens the venue on that day; "No more times today → See tomorrow" late in the day; sports in one scrolling row with the new icons; one Filters button (sort, price, amenities; a bottom sheet on phones); cards show off-peak–peak price, rating, top 2 amenities (names merged: Floodlit = Floodlights). 2.2 (test venues public) still open: user's call.

## 3. Venue page (Test Turf)

| # | What we see | Status |
|---|---|---|
| 3.1 | Photo area is three empty gradient boxes (no photos) | open |
| 3.2 | Rating row "2 (1 Review)" squeezes next to the area and sport and wraps awkwardly | open |
| 3.3 | Every slot is greyed out and can't be tapped, including today's slots that have already passed (6:00, 7:00 … while it's evening). A signed-out player can't tell which slots are actually free | open |
| 3.4 | The price box "Book this venue, KES 2,000 / hour, Sign in to book" is at the very bottom on a phone, below the reviews | open |
| 3.5 | The venue list says "From KES 1,500/hr" but this page says "KES 2,000 / hour", with no word on peak and off-peak | open |
| 3.6 | Review date is in US format (8/17/2026); the reviewer is a test account called "Session Organizer" | open |
| 3.7 | Times are written 6:00 here but 06:00 elsewhere | open |

## 4. Sign in (player, owner, manager)

| # | What we see | Status |
|---|---|---|
| 4.1 | Clean, simple form: Back to Kicko, title, email, password, Forgot password, Sign in, Continue with Google, Create an account | keep |
| 4.2 | No way to switch role on the page: if you land on Owner sign in by mistake you have to go back to the landing page | open |
| 4.3 | Manager sign in asks for a phone number, but Chrome fills a saved email into it, so the field isn't marked as a phone field | open |
| 4.4 | Field labels in capitals (EMAIL, PASSWORD, PHONE NUMBER) | open |
| 4.5 | Big empty space above the form on a phone; the form sits low | open |
| 4.6 | Browser tab title is just "Kicko" on all sign-in, sign-up and password pages | open |

## 5. Sign up (player, owner)

| # | What we see | Status |
|---|---|---|
| 5.1 | Bug: the Kicko logo sits on top of "← Back to Kicko"; the two overlap at the top of the page on a phone | done |
| 5.2 | Phone is marked "optional", but players pay with M-Pesa and owners get paid to M-Pesa | open |
| 5.3 | Player sign-up says "Find courts, join games…" (courts again, see 1b.2) | open |
| 5.4 | /sign-up?role=manager quietly shows the owner sign-up form instead of saying managers are added by their owner | open |
| 5.5 | Terms checkbox links to Terms and Privacy pages that are empty (see 8.1) | open |

## 6. Forgot password and new password

| # | What we see | Status |
|---|---|---|
| 6.1 | Forgot password: simple and clear (email, Send reset link, Back to sign in) | keep |
| 6.2 | The new-password page opens and shows the form even without a reset link, so someone can fill it in and only then find out it won't work | open |
| 6.3 | Same big empty space above the form as 4.5 | open |

## 7. Squad invite link (/join-session)

| # | What we see | Status |
|---|---|---|
| 7.1 | A wrong or expired link shows "Link not valid" in a box, with no logo and no button to go anywhere (dead end) | open |

## 8. Terms and Privacy

| # | What we see | Status |
|---|---|---|
| 8.1 | Both pages say "This page hasn't been written yet — check back once Kicko is closer to launch." People tick "I agree to the Terms" at sign-up, and payments are coming in the pilot, so these need real text before launch | open |

## 9. Page not found

| # | What we see | Status |
|---|---|---|
| 9.1 | A wrong address shows the framework's default page: black, "Unmatched Route", blue "Go back · Sitemap" links. Not in Kicko's style, and "Sitemap" lists the app's internal pages | open |

## 10. Admin sign in (/admin)

| # | What we see | Status |
|---|---|---|
| 10.1 | Reachable from the hidden dot in the footer (1.13). Shows "Admin sign in" with Continue with Zoho or email and password. It's protected by sign-in, but there's no need to link it from the public footer | open |

---

# Private pages (signed in)

## P1. Player · Home (/player)

Seen 2026-11-25, mobile view, signed in as a player.

| # | What we see | Status |
|---|---|---|
| P1.1 | "Home" is written twice: in the top bar and again as the big page title right under it | open |
| P1.2 | Four stat cards stacked full width fill the whole first screen: Available nearby 5 venues, Active bookings 1, Player status, Loyalty games 0 played | open |
| P1.3 | The brass "Player status: Active Player" card is the loudest thing on the screen but tells the player nothing they can use | open |
| P1.4 | "Loyalty games 0 played": there's no loyalty programme a player can see, so it's unclear what this counts | open |
| P1.5 | "Active bookings 1 games": grammar ("1 game"), and the home screen never shows the booking itself (where, which day, what time) | open |
| P1.6 | Spotlight card (Kicko Padel Courts) has an empty brown photo area. A floating brass "+" button sits on top of it; what it does isn't labelled | open |
| P1.7 | Spotlight price says "From KES 1,200/Hr" with a capital H; everywhere else it's "/hr" | open |
| P1.8 | "Trending near you" lists the same test venues as Explore, all in Nairobi, with empty photo boxes (except the basketball stock photo) | open |
| P1.9 | Icons are a mix of emoji and symbols (🔔 bell, ⚡ Quick actions, a coloured 🔍, ↻, ⚙) next to line icons in the bottom nav | open |
| P1.10 | Quick actions repeat the bottom nav: Browse venues = Explore, My bookings = Bookings. Only Edit profile is new | open |
| P1.11 | Recent activity "Test Turf · KES 2,100 · Paid" has no date or time | open |
| P1.12 | Bottom nav (Home, Explore, Bookings, Open Sessions, Teams) fits on a phone, with the active tab in brass. The profile photo in the top bar works | keep |
| P1.13 | Empty space at the bottom of the page under Recent activity | open |

## P2. Player · Explore (/player/explore)

| # | What we see | Status |
|---|---|---|
| P2.1 | Same page as the public Browse venues (section 2), inside the app with the bottom nav. All the section 2 notes apply: test venues, gradient boxes for photos, "Floodlights"/"Floodlit", Kilimani search hint, sport filter on two lines | open |
| P2.2 | "Find your next game" title under a top bar that says "Explore" | open |

## P3. Player · Venue and booking (/player/explore/[venue])

Checked with Test Turf. I picked a slot to see the price; nothing was booked.

| # | What we see | Status |
|---|---|---|
| P3.1 | Same top half as the public venue page (section 3): gradient boxes for photos, rating row wraps, 6:00 time format, US review date | open |
| P3.2 | Late in the day every slot for today is greyed out, so a player who opens the page in the evening sees nothing bookable until they switch to Tomorrow | open |
| P3.3 | Picking a slot works well: it turns brass, the hint says "1 hour selected — click an edge slot to extend", and the price box updates (Slot KES 2,000 + Booking fee KES 100 = KES 2,100) | keep |
| P3.4 | The price box with "Continue to pay with M-Pesa" is at the very bottom, below the review form and reviews. After picking a slot the player has to scroll past all of it to pay | open |
| P3.5 | The price box says "Pick one or more slots on the left", but on a phone the slots are above, not on the left. The hint says "click", on a phone it's tap | open |
| P3.6 | With no slot picked the box shows "Slot (0 hrs) KES 0, Booking fee KES 10, Total KES 10" | open |
| P3.7 | Slots don't show their price. Peak and off-peak aren't explained (the list says "From KES 1,500", this page says KES 2,000) | open |
| P3.8 | "Split with friends" changes the box to Home & Away sides, Private/Open and "Start a match session", but doesn't show what each player will pay | open |
| P3.9 | The "You played here — leave a review" form comes before the price box, on a page whose main job is booking | open |

## P4. Player · Bookings (/player/bookings)

| # | What we see | Status |
|---|---|---|
| P4.1 | Subtitle is cut off at the right edge ("…past and upcoming" runs off screen) | open |
| P4.2 | Filter chips (All, Upcoming, Completed, Cancelled) run off the right edge; "Cancelled" is half hidden | open |
| P4.3 | Two big stat cards (Upcoming 1, Total bookings 3) take the first screen before the list | open |
| P4.4 | "Upcoming 1", but all three bookings are from August (past). The confirmed one from Sat 22 Aug is still counted as upcoming | open |
| P4.5 | While loading, the page shows "Upcoming 0, Total bookings 0" for a moment before the real numbers. Looks like you have no bookings | open |
| P4.6 | Booking cards are cramped on a phone: "Test / Turf" breaks over two lines, the "MATCH SESSION" badge wraps, price and area wrap | open |
| P4.7 | Every booking is labelled "MATCH SESSION", including ones that were just split bookings | open |

## P5. Player · Booking / match page (/player/sessions/[id])

Opened from the confirmed booking (Sat 22 Aug, Test Turf).

| # | What we see | Status |
|---|---|---|
| P5.1 | Tapping a booking jumps to the Open Sessions tab in the bottom nav, not Bookings | open |
| P5.2 | Top bar title is "Match Success" | open |
| P5.3 | The game was in August, but the page still says "Game on. Everyone's paid their share — see you on the pitch." Nothing changes once the game is over | open |
| P5.4 | Big celebration card: glowing ring with a tick, light cream ticket on the dark page, a glow under the "View my bookings" button. It's the loudest screen in the app | open |
| P5.5 | "Squad 2 players" in the ticket, but the Home roster shows only 1 (you) and Away says "1 accepted — roster hidden until you're on this side" | open |
| P5.6 | "Collected KES 2,100" includes the KES 100 fee; the venue gets 2,000. Unclear which number this is | open |
| P5.7 | No match code, no venue directions, no cancel or report option on the page | open |
| P5.8 | Lock emoji (🔒) for the hidden roster | open |

## P6. Player · Open Sessions (/player/sessions)

| # | What we see | Status |
|---|---|---|
| P6.1 | Subtitle cut off at the right edge ("…join directly, no invite needed" runs off screen), same as P4.1 | open |
| P6.2 | Empty state is clear: "No open games right now" with an Explore venues button. Uses a 🌐 emoji as the icon | open |
| P6.3 | Your own match sessions don't appear here, only other people's open ones, so the tab looks empty even when you have games | open |

## P7. Player · New session (/player/sessions/new)

| # | What we see | Status |
|---|---|---|
| P7.1 | Clean list: "Start an open session, pick a venue", then venue rows with price | keep |
| P7.2 | Only 3 of the 5 venues are offered (Rugby, Basketball, Test Turf); padel and tennis are left out with no explanation | open |
| P7.3 | Prices here are the off-peak "from" price (Test Turf KES 1,500/hr) | open |

## P8. Player · Teams (/player/teams) and a team (/player/teams/[id])

| # | What we see | Status |
|---|---|---|
| P8.1 | Teams subtitle cut off at the right edge ("…tournaments an"), same as P4.1 | open |
| P8.2 | Team list row: name, sport, "CAPTAIN" badge. Fine | keep |
| P8.3 | On the team page, you're shown as "Glenn Ngio CAPTAIN" and underneath "Member", which contradict each other | open |
| P8.4 | Invite by phone only works for people who already have a Kicko account; there's no share link for friends who don't | open |
| P8.5 | No way to rename, leave or delete the team | open |
| P8.6 | Large empty gap between the invite card and the roster card | open |
| P8.7 | The subtitle promises tournaments, but /player/tournaments sends you back to Home | open |

## P9. Player · Settings (/player/settings)

| # | What we see | Status |
|---|---|---|
| P9.1 | Phone is empty in your profile, but booking asks for an M-Pesa number every time. Saving it here could fill it in at checkout | open |
| P9.2 | "Playing preferences: let venues and teammates know what you play and where", but you can only pick sports, not where. Sports list includes Volleyball, which no venue offers | open |
| P9.3 | Notification switches have a teal knob, the only teal in the app | open |
| P9.4 | "Price drops: alerts when a saved venue lowers pricing", but there's no way to save a venue | open |
| P9.5 | Dark mode is a "Toggle" button instead of a switch like the ones above it. This is where the dark theme comes from | open |
| P9.6 | Three separate save buttons (Save changes, Save preferences, the switches save instantly) | open |
| P9.7 | Field labels in capitals (FULL NAME, EMAIL, PHONE, SPORT) | open |

## P10. Player · Bell and profile menu

| # | What we see | Status |
|---|---|---|
| P10.1 | Bell opens a small "Notifications: No notifications yet" panel. The bell is an emoji (🔔), not an icon | open |
| P10.2 | Profile menu: your name, "Player", Settings, Help Center, Documentation, Sign out. Help Center and Documentation are greyed out and do nothing | open |
| P10.3 | Sign out only lives in this menu; it's not on the Settings page | open |

---

## O1. Owner · Home (/owner)

Seen 2026-11-25, mobile view, signed in as an owner with 4 test venues (padel, tennis, rugby, basketball). No bookings or money on this account.

| # | What we see | Status |
|---|---|---|
| O1.1 | "Home" written twice (top bar and page title), same as P1.1 | open |
| O1.2 | Four stat cards fill the first screen: My venues 4 listed, Awaiting payment 0, Confirmed this month 0, Total earnings KES 0 | open |
| O1.3 | Layout bug: the "Awaiting payment" card is half width and much taller than the others, leaving an empty block on the right | open |
| O1.4 | Nothing about today: no list of today's games, no "who's arriving next", no match code entry | open |
| O1.5 | "My venues" shows 3 of the 4 venues; the 4th only appears under "See all" | open |
| O1.6 | Earnings trend has an empty chart (grey dashes, no labels) under "Gross bookings KES 0" and "Net payout KES 0" | open |
| O1.7 | "Net payout: after Kicko's fee", but players pay Kicko's fee on top, so the owner shouldn't lose anything. The wording suggests the fee comes out of the owner's money | open |
| O1.8 | "Pending bookings: No pending bookings." is plain text, not a card like the rest | open |
| O1.9 | Quick actions (Add a venue, Assign a manager) use emoji 🏟 👥 and ⚡; "My managers" card repeats the Managers page | open |
| O1.10 | Bell shows a red 6. All 6 are old: "Venue verified" (Basketball twice) and "Venue photos updated", 69–84 days ago | open |
| O1.11 | Profile picture is a teal circle with "G" (the player account shows a photo). Teal isn't in the palette | open |
| O1.12 | Bottom nav: Home, Venues, Bookings, Payments. Managers and Settings are only reachable from Home or the profile menu | open |

## O2. Owner · My Venues (/owner/venues)

| # | What we see | Status |
|---|---|---|
| O2.1 | Filter row (All, Self-run, Manager-run, + Add venue) runs off the right edge; "+ Add venue" is cut off | open |
| O2.2 | Four stat cards again (My venues 4, Bookings today 0, Avg rating —, Pending approvals 0) before the venue list | open |
| O2.3 | "Pending approvals: bookings awaiting review". Bookings don't need the owner's approval in the app, so it's unclear what this counts | open |
| O2.4 | Venue cards: empty photo box with "Floodlights" tag, name, "Verified", "🔑 You run this venue", 0 bookings today, ★ —, price, Manage. Clear enough, but the key emoji and empty photo box stand out | open |

## O3. Owner · Venue page (/owner/venues/[id])

Checked with Kicko Arena Basketball.

| # | What we see | Status |
|---|---|---|
| O3.1 | Only four stat cards (Total bookings 0, Revenue collected KES 0, Rating —, Peak/off-peak 2,000 / 1,500) and two links (Reviews, Edit venue) | open |
| O3.2 | No photo, opening hours, list of upcoming bookings, or "see it as a player" link | open |
| O3.3 | "Added 9/2/2026" is a US-style date; it could be read as 9 February or 2 September | open |

## O4. Owner · Edit venue (/owner/venues/[id]/edit)

| # | What we see | Status |
|---|---|---|
| O4.1 | Good, complete form: photos (5, first is cover), name, location, sport, peak and off-peak rate, opening and closing time, payout details, amenities, Save, a preview card, "Can't add photos? Pay KES 500 and our team will add them", and Delete venue | keep |
| O4.2 | Payout warning "No payout method set — bookings will pile up unpaid until you add one below" sits under the Save button, but the payout choice it refers to is above it | open |
| O4.3 | Payout options are three chips (Personal number, Paybill, Till number) with no number field visible until you pick one | open |
| O4.4 | Opening and closing time in 12-hour format (06:00 AM, 10:00 PM); the rest of the app uses 24-hour | open |
| O4.5 | One venue = one pitch. No way to add several pitches (needed for Twin Turf and Triple 7) | open |
| O4.6 | Peak hours aren't defined anywhere; the owner sets a peak price without knowing when it applies | open |
| O4.7 | Preview shows "From KES 1500/hr" without a comma | open |
| O4.8 | Field labels in capitals | open |

## O5. Owner · Reviews and Add venue

| # | What we see | Status |
|---|---|---|
| O5.1 | Reviews: "No reviews yet." as plain text on an empty page. No way to reply to reviews | open |
| O5.2 | Add venue: same form as Edit, with "Submit for review" and a clear "Before you submit" list (reviewed before going live, add photos, KES 500 photo help) | keep |
| O5.3 | Add venue placeholders are Nairobi examples ("Parklands Turf", "Parklands, Nairobi") | open |

## O6. Owner · Bookings (/owner/bookings)

| # | What we see | Status |
|---|---|---|
| O6.1 | Filter chips run off the right edge ("Compl…" cut off), same as P4.2 | open |
| O6.2 | Four stat cards (Awaiting payment, Confirmed, Completed this month, Cancelled) before the list | open |
| O6.3 | No day or calendar view: an owner can't see what's booked today on each pitch, or add a walk-in or block time | open |
| O6.4 | Subtitle "Requests and sessions across every venue you own" | info |

## O7. Owner · Payments (/owner/payments)

| # | What we see | Status |
|---|---|---|
| O7.1 | Subtitle cut off at the right edge ("…across the venu") | open |
| O7.2 | Only a filter row (All, Needs attention, Payouts, Refunds) and "No transactions match this filter". No totals, no "paid to you this week", no payout number shown | open |

## O8. Owner · Managers (/owner/managers)

| # | What we see | Status |
|---|---|---|
| O8.1 | Clear structure: Active managers 0, Venues managed 0 of 4, Your managers, Unmanaged venues with "+ Assign manager" per venue | keep |
| O8.2 | "+ Assign manager" buttons poke out past the right edge of their cards on a phone | open |

## O9. Owner · Settings, tournaments

| # | What we see | Status |
|---|---|---|
| O9.1 | Same settings as the player minus Playing preferences. "Price drops: alerts when a saved venue lowers pricing" makes no sense for an owner | open |
| O9.2 | Phone is empty in the owner's profile, while payouts go to M-Pesa | open |
| O9.3 | /owner/tournaments sends you back to Home (no tournaments for owners yet) | open |

## O10. Owner · Add a manager ("+ Assign manager" on /owner/managers)

Opened the form and closed it with Cancel; nothing was sent. Since the first look, one manager now exists: "King", 07123456789, Kicko Padel Courts.

| # | What we see | Status |
|---|---|---|
| O10.1 | Opens as a panel from the right: "Invite a manager" with Full name, Phone number, Email (optional), Temporary password, Assign to venue, then Cancel and Send invite | info |
| O10.2 | The owner makes up a temporary password and has to pass it on themselves ("Share the phone number and password with them directly"). Nothing is sent to the manager by SMS, despite the button saying "Send invite" | open |
| O10.3 | Chrome autofills the form wrongly: the owner's saved phone number goes into "Email" and the owner's own saved password goes into "Temporary password". An owner could hand out their own password without noticing. The fields need to be marked so browsers don't autofill them | open |
| O10.4 | "King" was saved with phone 07123456789, which is 11 digits; a Kenyan mobile number is 10 (07XX XXX XXX). The phone field doesn't check the number | open |
| O10.5 | The text says managers can "approve bookings", but bookings don't need approval anywhere else in the app | open |
| O10.6 | After adding, the manager shows under "Your managers" with name, phone, venue and a red "Remove". No way to reset their password or pause them | open |
| O10.7 | Labels in capitals (FULL NAME, PHONE NUMBER…) | open |
| O10.8 | **Requirement from Glenn:** an owner should be able to assign the same manager to several venues, or to all of them. Up to the owner. Today the form takes exactly one venue per manager | agreed |

## O11. Owner · Second pass: buttons, filters and menus

| # | What we see | Status |
|---|---|---|
| O11.1 | Edit venue payout: picking Paybill shows "Paybill number" and "Account number / reference" plus a Clear chip. Works. Payout is set per venue, so an owner with 4 venues enters it 4 times. No bank option ("Mobile money only for now") | open |
| O11.2 | Bug: My Venues "Manager-run" filter shows "No venues match this filter", although King manages Kicko Padel Courts | open |
| O11.3 | Bug: Kicko Padel Courts still says "🔑 You run this venue" after King was assigned to it | open |
| O11.4 | "Awaiting payment" link from Home opens Bookings with the "Awaiting payment" filter on. Works | keep |
| O11.5 | Profile menu: name, "Owner", Managers, Settings, Help Center (greyed out), Documentation (greyed out), Sign out | open |

Not opened on purpose (they change data): Remove manager, Delete this venue, Ask admin to add photos (KES 500), Mark all read, Save changes, photo upload, Send invite.
Not possible to see on this account (no data): booking detail, payment and payout rows, refunds, reviews with text.

---

## M1. Manager · Home (/manager)

Seen 2026-11-25, mobile view, signed in as manager "King" (Kicko Padel Courts, no bookings).

| # | What we see | Status |
|---|---|---|
| M1.1 | Venue card at the top: empty photo box, name, Verified, "Padel · Westlands, Nairobi · KES 1,200–1,800/Hr", "Open 6:00 AM – 10:00 PM". Shows the price range, which no other screen does | keep |
| M1.2 | "Home" twice again (top bar and title), with the venue name as subtitle | open |
| M1.3 | Four stat cards (Total bookings, Confirmed, Cancelled, Total revenue) fill the screen. A gate manager mostly needs "who's playing next and when" | open |
| M1.4 | "Total revenue: this venue's own cut, all-time" shows money to the manager; the owner may not want staff to see revenue | open |
| M1.5 | Nothing for today: no list of today's games, no way to check players in or enter a match code, no walk-ins | open |
| M1.6 | "/Hr" with a capital H and 12-hour times (6:00 AM), unlike the rest | open |
| M1.7 | Bottom nav has only Home and Bookings, spread wide apart | open |
| M1.8 | Only one venue is shown. Ties in with O10.8: if a manager runs several venues, they need a way to switch between them | open |

## M2. Manager · Bookings (/manager/bookings)

| # | What we see | Status |
|---|---|---|
| M2.1 | Same layout as the owner's Bookings (O6): filter chips run off the right edge, four stat cards, then "No bookings match this filter" | open |
| M2.2 | No day view or per-pitch view, same as O6.3 | open |

## M3. Manager · Settings (/manager/settings)

| # | What we see | Status |
|---|---|---|
| M3.1 | Profile with Full name and Phone, plus "Your phone number is how you sign in — ask your venue owner if it needs to change". But the phone box still looks editable | open |
| M3.2 | No way for the manager to change their own password (the owner chose it, see O10.2) | open |
| M3.3 | Dark mode "Toggle" button, same as P9.5 | open |

## M4. Manager · Bell and profile menu

| # | What we see | Status |
|---|---|---|
| M4.1 | Bell: "No notifications yet". A manager isn't told about new bookings at their venue | open |
| M4.2 | Profile menu: King, Manager, Settings, Sign out. Shorter than the others (no greyed-out Help Center and Documentation), which is better | keep |
| M4.3 | Profile circle is brass with "K" (the owner's was teal, the player's a photo). Three different styles | open |

## M5. Manager · Access

| # | What we see | Status |
|---|---|---|
| M5.1 | Opening owner pages (/owner/payments) or player pages (/player) as a manager sends you back to /manager. Correct | keep |

---

## A1. Admin · Dashboard (/admin-dashboard)

Seen 2026-11-25, mobile view, signed in as CEO/admin. Only looked; no button that changes data was pressed.

| # | What we see | Status |
|---|---|---|
| A1.1 | Stat cards: Total venues 5, Total users 25 (12 players · 7 owners), Pending review 0, Verified venues 5, Errors (last hour) 0 | info |
| A1.2 | Layout bug: "Pending review" and "Errors (last hour)" cards are narrower and much taller than the others, leaving empty blocks (same as O1.3) | open |
| A1.3 | Nothing about money on the dashboard: no money in today, nothing about payouts waiting or held, no Paystack balance | open |
| A1.4 | Recent venues, Users by role (Players 12, Owners 7, Managers 2, Admins 3, CEOs 1), Venues by status, Sign-ins by device (Mobile 16, Desktop 18). Clear lists | keep |
| A1.5 | The page asks the server for fresh stats every few seconds (/api/admin/stats shows in the logs every 5–15 seconds) | open |
| A1.6 | Bottom nav: Dashboard, Users, Venues, Payments, Finance. Settings only from the profile menu | open |

## A2. Admin · Users (/admin-dashboard/users)

| # | What we see | Status |
|---|---|---|
| A2.1 | 25 accounts, most of them test accounts (Test Player, Test Owner, Test Admin, an "Unnamed" admin, Session Organizer, Away Captain, Review Test, e2e test accounts) mixed with real people. Needs a clean-up before the pilot | open |
| A2.2 | A second admin account has no name ("Unnamed", "?" avatar) | open |
| A2.3 | One owner account looks like spam: odd email domain, 10-digit non-Kenyan phone, 0 venues | open |
| A2.4 | Filter chips (All, Players, Owners, Managers, Admins, CEOs) run off the right edge | open |
| A2.5 | Six stat cards (one per role) before the list, repeating the dashboard | open |
| A2.6 | Each card shows Suspend; admins also get a red Delete. Your own CEO card also shows Suspend | open |
| A2.7 | Role badges in five colours (manager grey, admin red, player brass, CEO purple, owner green) | open |
| A2.8 | US dates on the cards (11/25/2026) but "24 September 2026" in the details panel | open |
| A2.9 | Tapping a user opens "User details": email, phone, joined, user ID, activity (bookings, total spent, sessions organised), recent bookings. No actions inside the panel | open |
| A2.10 | Table view: the phone column is cut off at the right edge | open |
| A2.11 | "+ Add admin" form (opened and closed, nothing created): Admin/CEO switch, name, email, phone (optional), temporary password. Same autofill problem as O10.3: Chrome puts the saved email into Phone and the saved password into Temporary password | open |
| A2.12 | No search box | open |

## A3. Admin · Venues (/admin-dashboard/venues) and a venue

| # | What we see | Status |
|---|---|---|
| A3.1 | Filter chips run off the right edge ("Suspended", "Photo help requested" hidden) | open |
| A3.2 | Four stat cards, then a table that's cut off on a phone: Price, Status and Manage are off screen to the right | open |
| A3.3 | Table shows the peak price (Padel KES 1,800/hr) while players see "From KES 1,200" | open |
| A3.4 | "Photo help requested" filter works (no venues) | keep |
| A3.5 | Venue page (Test Turf): Unverify, Suspend and Delete squeeze the venue name into a narrow column, so the name and "football · Kilimani, Nairobi · Submitted by Test Owner" wrap word by word | open |
| A3.6 | Sport in lowercase ("football") | open |
| A3.7 | Admin can't see the venue's payout details (M-Pesa number, paybill, till) or its bookings here | open |
| A3.8 | Admin can add photos (the KES 500 service) and remove reviews; owner name, email, phone shown | info |
| A3.9 | US date "Submitted 8/17/2026", 12-hour hours | open |

## A4. Admin · Payments (/admin-dashboard/payments)

| # | What we see | Status |
|---|---|---|
| A4.1 | **Total collected KES 18,620, Refunded KES 6,800, Paid out to owners KES 0.** About KES 11,000 was taken from players and never paid to a venue | open |
| A4.2 | "Needs attention 0" while payouts from August are still pending (A5.2): stuck payouts don't count as needing attention | open |
| A4.3 | Same half-width tall card bug on "Needs attention" | open |
| A4.4 | Links to Transactions, M-Pesa STK push reliability and Match sessions, each with a clear one-line explanation | keep |

## A5. Admin · Transactions

| # | What we see | Status |
|---|---|---|
| A5.1 | 8 payments, all at Test Turf: venue, date, player, amount, service fee, payout, refund | info |
| A5.2 | Payouts "KES 6,000 · pending" (23 Aug) and "KES 2,000 · pending" (19 Aug) have been pending for 3 months. Other paid bookings show no payout at all ("—"), e.g. the confirmed one on 22 Aug | open |
| A5.3 | On a phone the 7 columns are squeezed: names and amounts wrap word by word, the Refund column is cut off | open |
| A5.4 | Rows can't be opened (no receipt number, phone, booking ID) | open |
| A5.5 | Filter chips run off the right edge; subtitle cut off | open |

## A6. Admin · M-Pesa STK push reliability

| # | What we see | Status |
|---|---|---|
| A6.1 | Every number is "—" and "No STK push data yet": payments still go through the test stand-in, not real M-Pesa | info |
| A6.2 | Built around Safaricom STK push and callback lag; with Paystack the measures will differ | open |

## A7. Admin · Match sessions

| # | What we see | Status |
|---|---|---|
| A7.1 | Total 8, success rate 25%, funded 2, cancelled 6, then a table | info |
| A7.2 | "Filled 2/80" on every row: 80 comes from the 40-a-side maximum, not the real game size | open |
| A7.3 | Rows aren't in date order | open |
| A7.4 | "More →" panel: date, host, filled, status, created, session ID, cancellation reason. No players, what they paid, or whether they were refunded | open |

## A8. Admin · Finance and Revenue by venue

| # | What we see | Status |
|---|---|---|
| A8.1 | Total revenue KES 18,620, Platform profit KES 620, Paid to venues KES 0, Refunded KES 6,800 | info |
| A8.2 | "Total revenue" is really money collected from players (mostly the venues' money); Kicko's revenue is the KES 620 in fees | open |
| A8.3 | "Platform profit" doesn't subtract payment charges, so it will overstate profit once real payments start | open |
| A8.4 | Revenue by venue: Test Turf, 7 bookings, KES 18,620, profit KES 620. Clear | keep |
| A8.5 | Nothing about the Paystack balance or float | open |

## A9. Admin · Settings (from the profile menu)

| # | What we see | Status |
|---|---|---|
| A9.1 | Settings hub: Profile, Service fees, Cancellation refunds, Match windows, Email templates, Server logs, each with a one-line explanation | keep |
| A9.2 | Profile has a Password section; Chrome fills the saved password into "New password" | open |
| A9.3 | Service fees: 4 tiers, values 99.99 / 999.99 / 1999.99 are awkward to read. The preview shows 100, 500, 1500 but not the KES 2,000+ case (+100) that most pitch bookings hit | open |
| A9.4 | Cancellation refunds: 5 tiers (24h 100%, 12h 90%, 6h 80%, 2h 75%, 0h 70%) with a coloured preview | keep |
| A9.5 | "Walk-in bookings (made same-day) always refund at 100%": a player who books on the day can cancel 5 minutes before and get everything back, while someone who booked a week ahead gets 70% | open |
| A9.6 | Match windows: join 15 min, pay 5 min, decision grace 10 min, max 40 a side. Five minutes to pay is very short for a squad on M-Pesa | open |
| A9.7 | No settings for the match code (show before, entry window, hold), though the database already has them | open |
| A9.8 | "Changes apply platform-wide, immediately" with no confirm step | open |

## A10. Admin · Email templates

| # | What we see | Status |
|---|---|---|
| A10.1 | 18 templates; every one says "EDITED", so the label tells you nothing | open |
| A10.2 | Each row shows the name twice (title and subtitle identical) | open |
| A10.3 | Editor: subject, raw HTML, banner & footer switch, placeholders, Save, Upload template, Add image, Send me a test, Reset to default, live preview. Powerful, but the cards are wider than the phone screen | open |
| A10.4 | "Booking confirmed" email says "Show this email or your booking QR at the gate"; there's no QR code in the app | open |
| A10.5 | Design guide says "Eight templates"; there are 18 | open |
| A10.6 | No template yet for "your match code is ready" or "payout held after a report" | open |

## A11. Admin · Server logs

| # | What we see | Status |
|---|---|---|
| A11.1 | Top bar says "Dashboard" instead of "Server logs" | open |
| A11.2 | Request paths are cut off on a phone | open |
| A11.3 | 200 entries: 0 errors, 1 warning, 199 info; most are the dashboard polling stats | info |
| A11.4 | Logs reset on every restart (the page says so) | info |

## A12. Admin · Bell and profile menu

| # | What we see | Status |
|---|---|---|
| A12.1 | Bell: "No notifications yet". Admin isn't told about reports, failed payouts or new venues in the app | open |
| A12.2 | Profile menu: name, CEO, Settings, Help Center (greyed out), Documentation (greyed out), Sign out | open |

Not pressed on purpose (they change live data): Unverify, Suspend, Delete (venues and users), Remove review, Add admin, every Save, Send me a test, Upload template, Reset to default, Refresh logs.

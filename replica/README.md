# Kicko frontend replica (HTML)

A plain-HTML copy of every screen in the web frontend (`frontend/web`), built
so the design can be changed here quickly and then ported back to the real
app. Open any `.html` file directly in a browser. No build step, no server.

**Start at `screens.html`.** It links to every screen in every section,
including the interesting states (each match-session phase, pending vs
suspended venues, split bookings, and so on).

## The database: `data/db.js`

Every logged-in screen (and the public venue pages) reads from
`data/db.js`. It's plain JSON wrapped in `window.KICKO_DB = …`, because
browsers won't let a page opened from disk load a separate `.json` file.
Edit it like JSON:

- `session`: which account each section is signed in as.
- `users`, `venues`, `bookings`, `booking_participants`, `sessions`,
  `session_participants`, `teams`, `team_members`, `reviews`,
  `notifications`, `settings`, `email_templates`, `logs`, `devices`.
- The five Kicko venues are the real ones from the live site; everything
  else is sample data. `settings` holds the platform defaults from the
  `platform_settings` migration (fees, refund tiers, match windows).
- Dates are written around `meta.now` (26 Oct 2026). Pages shift them by
  whole days so they always sit around today. Match-session deadlines shift
  to the exact minute, so countdowns always look live.

Buttons that would change data (pay, cancel, approve…) update the screen
for the demo but don't write back to `db.js`; reload to reset.

## Files

| Folder / file | What |
|---|---|
| `index.html`, `venues.html`, `venue.html`, `sign-*.html`, `*-password.html`, `join-session.html`, `terms.html`, `privacy.html` | Public section |
| `player/` | Home, Explore, venue booking, Bookings, booking, Open Sessions, new session, match session, Teams, team, Settings |
| `owner/` | Home, My Venues, venue, add / edit venue, reviews, Bookings, Payments, Managers, Settings |
| `manager/` | Home, Bookings, Settings |
| `admin/` | Dashboard, Users, Venues, venue, Payments (+ transactions, STK reliability, match sessions), Finance (+ by venue), Settings (profile, fees, refunds, windows, email templates + editor + guide, logs) |
| `assets/kicko.css` / `kicko.js` | Colours (light + dark), fonts, public pages, shared pieces, floating nav, public nav (`PUBLIC_NAV`) |
| `assets/dashboard.css` / `dashboard.js` | Logged-in header row + floating nav for every section (`SECTIONS` lists each section's nav items) |
| `assets/ui.js` | Database lookups, en-KE formatting, sport icons, pricing / refund rules |
| `assets/browse.js`, `venue.js`, `venue-form.js` | Shared venue browse, venue detail / booking, and owner venue form |

Colours, fonts, sizes and spacing are copied from the React Native styles;
each block of CSS names the app file it came from. `sign-in.html` /
`sign-up.html` take `?role=player|owner|manager` like the app. Dark mode
uses the same `kicko-theme` localStorage key as the app.

## Design changes so far (vs the live app)

- **Floating bottom nav** on every section (public, player, owner, manager,
  admin) instead of the left sidebar / top links. Icons only on phones;
  icon + name from 820px wide (admin's six items from 960px). 52px items,
  22px icons, 14px names. On public pages Home / Browse venues / Sign in /
  Create account move into the bar; sign-in/up keep their split layout.
- **No top bar on logged-in pages**: each page opens with a header row
  (greeting on Home, page title elsewhere) holding the bell and avatar.
  Each page's main title moved into that row, so it isn't repeated.
- **Landing header**: logo left, bigger role tabs with icons centred
  (Players / Owners / Managers on phones).
- **FAQ section** widened from 880px to 1160px to line up with the hero.
- Admin's five settings links are grouped under one **Settings** item, and
  owner **Managers** moved from the sidebar into the bar.

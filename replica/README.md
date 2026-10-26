# Kicko frontend replica (HTML)

A plain-HTML copy of the current web frontend (`frontend/web`), built so the
design can be changed here quickly and then ported back to the real app.
Open any `.html` file directly in a browser. No build step.

Colours, fonts, sizes and spacing are copied from the React Native styles, and
each block of `assets/kicko.css` names the source file it came from.

## Sections

| Section | Pages | Status |
|---|---|---|
| Public | `index.html` (landing), `venues.html`, `venue.html`, `sign-in.html`, `sign-up.html`, `forgot-password.html`, `reset-password.html`, `terms.html`, `privacy.html` | done |
| Player (logged in) | `player/home.html` (+ new floating bottom nav, `assets/player.js`) | in progress |
| Owner | | later |
| Manager | | later |
| Admin | | later |

## Notes

- `sign-in.html` / `sign-up.html` take `?role=player|owner|manager` like the app.
- The landing page's role tabs swap the hero, FAQ and nav button in place.
- Venue data is the real list from `/api/public/venues` as of 26 Oct 2026.
- Dark mode uses the same `kicko-theme` localStorage key as the app.

## Design changes so far

- **Floating bottom nav (public):** landing, venues and venue pages. Top bar keeps only the logo (+ role tabs on the landing page); Home / Browse venues / Sign in / Create account move into the bar. Items in `PUBLIC_NAV` in `assets/kicko.js`. Sign-in/up pages keep their split layout.
- **Floating bottom nav (player):** replaces the left sidebar at every screen size. Icons only below 780px wide; icon + name side by side from 780px up. Items are listed once in `assets/player.js` (`NAV`). Both bars share the `.float-nav` styles in `assets/kicko.css`.
- **No player top bar:** each player page opens with a header row (Home: "Hi Glenn 👋 / Ready for your next game?"; other pages: the page title) with the bell and avatar on the right. Set via `data-greeting` / `data-title` on `<body>`.
- **Landing header:** logo left, role tabs centred (they stack under the logo on phones).

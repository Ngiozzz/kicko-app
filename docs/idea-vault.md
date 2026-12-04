# Idea vault

Ideas Glenn wants to come back to and build on. Not a to-do list: each entry
says what exists today, so the next step starts from there.

---

## Telegram: more than alerts (added 2026-12-04)

**What exists today**
- **@KickoAppBot** (production) sends booking confirmations, game reminders,
  refunds and other alerts to people who connected it, but only when a web
  push notification couldn't reach them (Settings → Notifications →
  Connect Telegram). Free, no per-message cost.
- **Verify my number:** the bot's "Share my number" button saves the
  player's phone as ✓ Verified (Telegram vouches for it), and it's then
  pre-selected at M-Pesa checkout.
- **Kicko Dev bot** for local testing, so the live bot is never touched.
- Code: `backend/src/services/telegram.service.ts`, Settings row
  `frontend/web/src/components/TelegramRow.tsx`.

**Where it could go next**
- **Buttons that do things, not just links:** "Confirm I'm coming", "I can't
  make it", "Pay my share" right from the reminder message.
- **Team / game group chats:** add the bot to a team's Telegram group so the
  whole squad sees the booking, who's paid, and the match code.
- **"Find me a game" from Telegram:** `/games tonight Kilimani` lists open
  sessions with a Join button.
- **Owner alerts:** new bookings and payouts for owners and managers, with
  "View booking" buttons, as a free alternative to SMS.
- **Telegram Mini App:** Kicko opening inside Telegram itself, signed in
  through Telegram.
- **Sign in with Telegram** as another option next to Google.
- **Broadcasts** (careful, opt-in only): weekend open sessions near you.

**Limits to remember**
- A bot can only message people who tapped Start first.
- Few Kenyans use Telegram compared with WhatsApp, so it's an extra
  channel, not a replacement for SMS (KICKO sender ID, KES 14,100) or push.
- The blue verified tick is Telegram's to give, for notable brands only.

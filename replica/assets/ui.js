// Shared helpers for replica pages that read from data/db.js.
// Mirrors the app's formatting (en-KE dates, "KES 1,500"), its pricing rules
// (src/lib/settingsApi.ts) and sport wording (src/content/sportContent.ts).

(function () {
  const DB = window.KICKO_DB;
  // Shift every stored date by whole days so the sample data always sits
  // around "today" with its times intact (a 7 PM game stays at 7 PM).
  const ref = new Date(DB.meta.now);
  const today = new Date();
  const DAYS = Math.round((Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) - Date.UTC(ref.getFullYear(), ref.getMonth(), ref.getDate())) / 86400000);
  const SHIFT = DAYS * 86400000;
  // Countdown deadlines shift to the exact moment instead, so timers on
  // match sessions always look live whenever the page is opened.
  const EXACT = Date.now() - Date.parse(DB.meta.now);

  const byId = (list, id) => DB[list].find((x) => x.id === id) || null;

  const K = {
    DB,
    now: () => Date.now(),
    date: (iso) => (iso ? new Date(Date.parse(iso) + SHIFT) : null),
    deadline: (iso) => (iso ? new Date(Date.parse(iso) + EXACT) : null),
    param: (name) => new URLSearchParams(location.search).get(name),

    // ---------- lookups ----------
    user: (id) => byId('users', id),
    venue: (id) => byId('venues', id),
    booking: (id) => byId('bookings', id),
    session: (id) => byId('sessions', id),
    team: (id) => byId('teams', id),
    me: (section) => byId('users', DB.session[section]),

    // ---------- formatting ----------
    esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    kes: (n) => `KES ${Number(n || 0).toLocaleString()}`,
    num: (n) => Number(n || 0).toLocaleString(),
    time: (d) => d.toLocaleTimeString('en-KE', { hour: 'numeric', minute: '2-digit' }),
    day: (d) => d.toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short' }),
    dayTime: (d) => d.toLocaleString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }),
    shortDate: (d) => d.toLocaleDateString(),
    timeAgo(d) {
      const s = Math.max(0, (Date.now() - d.getTime()) / 1000);
      if (s < 60) return 'just now';
      if (s < 3600) return `${Math.floor(s / 60)}m ago`;
      if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
      return `${Math.floor(s / 86400)}d ago`;
    },
    cap: (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : ''),
    initial: (name) => (name || '?').charAt(0).toUpperCase(),

    // ---------- icons ----------
    sportIcon(sport, size = 36) {
      const shapes = {
        football: '<polygon points="200,80 298,140 298,260 200,320 102,260 102,140"/>',
        basketball: '<polygon points="200,72 328,200 200,328 72,200"/>',
        padel: '<rect x="102" y="102" width="196" height="196"/>',
        tennis: '<polygon points="200,90 310,200 200,310 90,200"/>',
        volleyball: '<polygon points="200,72 261,111 328,132 328,268 261,289 200,328 139,289 72,268 72,132 139,111"/>',
        rugby: '<ellipse cx="200" cy="200" rx="112" ry="68" transform="rotate(-28 200 200)"/>',
      };
      return `<svg class="sport-icon" width="${size}" height="${size}" viewBox="0 0 400 400" fill="none" stroke="currentColor" stroke-width="20" stroke-linejoin="round" aria-hidden="true"><circle cx="200" cy="200" r="128"/>${shapes[sport] || shapes.football}<circle cx="200" cy="200" r="46"/></svg>`;
    },
    stars(value, size = 13) {
      const r = Math.round(value);
      return `<span class="stars" style="font-size:${size}px">${[1, 2, 3, 4, 5].map((n) => `<span${n <= r ? ' class="on"' : ''}>★</span>`).join('')}</span>`;
    },
    thumb(venue, cls = '') {
      return venue.photos[0] ? `<img class="${cls}" src="${K.esc(venue.photos[0])}" alt="">` : '';
    },

    // ---------- sport wording (src/content/sportContent.ts) ----------
    sportContent(sport) {
      const FOOTBALL = { venueWord: 'pitch', sideNames: { home: 'Home', away: 'Away' }, positions: ['Goalkeeper', 'Defender', 'Midfielder', 'Forward'], bookingMode: 'squad', pairFormats: [], sessionFormats: [] };
      const map = {
        football: FOOTBALL,
        basketball: { venueWord: 'court', sideNames: { home: 'Team A', away: 'Team B' }, positions: ['Point Guard', 'Shooting Guard', 'Small Forward', 'Power Forward', 'Center'], bookingMode: 'squad', pairFormats: [], sessionFormats: [] },
        tennis: { venueWord: 'court', sideNames: { home: 'Home', away: 'Away' }, positions: [], bookingMode: 'pair', pairFormats: [{ key: 'singles', label: 'Singles', totalPlayers: 2 }, { key: 'doubles', label: 'Doubles', totalPlayers: 4 }], sessionFormats: [] },
        padel: { venueWord: 'court', sideNames: { home: 'Home', away: 'Away' }, positions: [], bookingMode: 'pair', pairFormats: [{ key: 'doubles', label: 'Doubles', totalPlayers: 4 }, { key: 'singles', label: 'Singles', totalPlayers: 2 }], sessionFormats: [] },
        rugby: {
          venueWord: 'pitch', sideNames: { home: 'Home', away: 'Away' },
          positions: ['Prop', 'Hooker', 'Lock', 'Flanker', 'Number 8', 'Scrum-half', 'Fly-half', 'Centre', 'Wing', 'Fullback'],
          bookingMode: 'squad', pairFormats: [],
          sessionFormats: [
            { key: 'sevens', label: 'Sevens (7s)', description: "7-a-side, fast-paced — Kenya's signature format (Shujaa, Safari Sevens)." },
            { key: 'fifteens', label: 'Union 15s', description: 'Traditional 15-a-side rugby union, the full-contact original.' },
            { key: 'touch', label: 'Touch / Social', description: 'Low-contact and casual — no scrums, no tackling, just touch.' },
          ],
        },
      };
      return map[sport] || { ...FOOTBALL, positions: [], sessionFormats: [] };
    },
    formatLabel(sport, key) {
      const f = K.sportContent(sport).sessionFormats.find((x) => x.key === key) || K.sportContent(sport).pairFormats.find((x) => x.key === key);
      return f ? f.label : key ? K.cap(key) : '';
    },

    // ---------- pricing (src/lib/settingsApi.ts) ----------
    serviceFee(subtotal) {
      return DB.settings.service_fee_tiers.find((t) => t.max === null || subtotal <= t.max).fee;
    },
    sessionSplit(subtotal, headcount) {
      if (headcount <= 0) return { perPersonShare: 0, totalTarget: 0 };
      const base = +(subtotal / headcount).toFixed(2);
      const share = +(base + K.serviceFee(base)).toFixed(2);
      return { perPersonShare: share, totalTarget: +(share * headcount).toFixed(2) };
    },
    refundPct(hours) {
      const t = [...DB.settings.refund_tiers].sort((a, b) => b.min_hours - a.min_hours).find((x) => hours >= x.min_hours);
      return t ? t.pct : 0;
    },

    // ---------- slots (src/lib/slots.ts) ----------
    dateOptions() {
      const out = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date();
        d.setDate(d.getDate() + i);
        const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        out.push({ date, label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short' }) });
      }
      return out;
    },
    hourSlots(open, close) {
      const out = [];
      for (let h = Number(open.slice(0, 2)); h < Number(close.slice(0, 2)); h++) out.push(h);
      return out;
    },
    slotRange(date, hour) {
      const start = new Date(`${date}T${String(hour).padStart(2, '0')}:00:00`);
      return { start, end: new Date(start.getTime() + 3600000) };
    },
    // everything holding time at a venue: bookings + live match sessions
    bookedSlots(venueId) {
      const b = DB.bookings.filter((x) => x.venue_id === venueId && x.status !== 'cancelled').map((x) => ({ start: K.date(x.start_at), end: K.date(x.end_at) }));
      const s = DB.sessions.filter((x) => x.venue_id === venueId && x.phase !== 'cancelled').map((x) => ({ start: K.date(x.start_at), end: K.date(x.end_at) }));
      return [...b, ...s];
    },
    overlaps: (start, end, booked) => booked.some((b) => start < b.end && end > b.start),

    // ---------- derived ----------
    venueReviews(venueId) {
      const list = DB.reviews.filter((r) => r.venue_id === venueId).sort((a, b) => b.created_at.localeCompare(a.created_at));
      const avg = list.length ? Math.round((list.reduce((s, r) => s + r.rating, 0) / list.length) * 10) / 10 : 0;
      return { list, average: avg, count: list.length };
    },
    bookingStatusLabel(b) {
      if (b.status === 'cancelled') return 'Cancelled';
      if (b.status === 'completed') return 'Completed';
      if (b.payment_status === 'paid') return 'Paid';
      return 'Awaiting payment';
    },
    sessionParticipants: (id) => DB.session_participants.filter((p) => p.session_id === id && p.status !== 'removed' && p.status !== 'declined'),
    sessionAccepted: (id) => DB.session_participants.filter((p) => p.session_id === id && p.status === 'accepted'),
    pName: (p) => (p.user_id ? K.user(p.user_id).name : p.display_name || 'Guest'),

    // render helper: fill an element by id with HTML
    put(id, html) {
      const el = document.getElementById(id);
      if (el) el.innerHTML = html;
    },
  };

  window.K = K;
})();

/* Kicko · Kit day — shared helpers for every mock screen. Reads window.KICKO from data.js. */
(function () {
  const D = window.KICKO;
  const K = (window.K = {});

  /* ---------- Icons (lucide-style, 1.5 stroke) ---------- */
  const P = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="2"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 20a6.5 6.5 0 0 0-3-5.5"/>',
    trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    wallet: '<path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
    sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    chevR: '<path d="m9 6 6 6-6 6"/>', chevL: '<path d="m15 6-6 6 6 6"/>', chevD: '<path d="m6 9 6 6 6-6"/>',
    check: '<path d="M20 6 9 17l-5-5"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>',
    star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9L12 3Z"/>',
    phone: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4.5M12 16h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.3-9.3M17 6l3 3M14 9l2 2"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    chart: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>',
    receipt: '<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2V3Z"/><path d="M9 8h6M9 12h6"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15"/>',
    flag: '<path d="M4 22V4M4 4h13l-2 4 2 4H4"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 15.5-6.3L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.3L3 16M3 21v-5h5"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    building: '<rect x="4" y="2.5" width="16" height="19" rx="1.5"/><path d="M9 21.5v-4h6v4M8 6.5h.01M12 6.5h.01M16 6.5h.01M8 10.5h.01M12 10.5h.01M16 10.5h.01M8 14.5h.01M12 14.5h.01M16 14.5h.01"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    ball: '<circle cx="12" cy="12" r="9"/><path d="m12 7.5 4 2.9-1.5 4.6h-5L8 10.4Z"/><path d="M12 3v4.5M16 10.4l4.4-1.6M14.5 15l2.6 4M9.5 15l-2.6 4M8 10.4 3.6 8.8"/>',
    pitch: '<rect x="2.5" y="5" width="19" height="14" rx="1.5"/><path d="M12 5v14"/><circle cx="12" cy="12" r="2.5"/><path d="M2.5 9h3v6h-3M21.5 9h-3v6h3"/>',
    filter: '<path d="M3 5h18l-7 8.5V20l-4-2v-4.5Z"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    arrowR: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    cash: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>',
    send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    hourglass: '<path d="M6 2h12M6 22h12M7 2v4a5 5 0 0 0 10 0V2M7 22v-4a5 5 0 0 1 10 0v4"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
    percent: '<path d="M19 5 5 19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
    timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M10 2h4"/>',
    upload: '<path d="M12 15V3M7 8l5-5 5 5"/><path d="M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4"/>',
    dots: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    whistle: '<path d="M10 9h11v4l-6 2a5 5 0 1 1-5-6Z"/><circle cx="9" cy="14" r="1.5"/><path d="M10 9V6"/>'
  };
  K.icon = (n, cls) => `<svg class="i${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true">${P[n] || ''}</svg>`;
  K.google = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.6 12.3c0-.8-.1-1.5-.2-2.3H12v4.3h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8Z"/><path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23Z"/><path fill="#FBBC05" d="M5.8 14.2a6.6 6.6 0 0 1 0-4.3V7H2.1a11 11 0 0 0 0 9.9l3.7-2.8Z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.6l3.2-3.2A11 11 0 0 0 2.1 7l3.7 2.9C6.7 7.3 9.1 5.4 12 5.4Z"/></svg>';

  /* ---------- Look-ups ---------- */
  K.D = D;
  K.qs = (k) => new URLSearchParams(location.search).get(k);
  K.venue = (id) => D.venues.find((v) => v.id === id);
  K.pitchOf = (v, pid) => (typeof v === 'string' ? K.venue(v) : v).pitches.find((p) => p.id === pid);
  K.user = (id) => D.users[id] || { name: 'Unknown' };
  K.name = (id) => K.user(id).name;
  K.first = (id) => K.user(id).name.split(' ')[0];
  K.short = (id) => { const p = K.user(id).name.split(' '); return p[0] + (p[1] ? ' ' + p[1][0] + '.' : ''); };
  K.ini = (id) => K.user(id).name.split(' ').map((s) => s[0]).slice(0, 2).join('');
  K.av = (id, cls) => `<span class="av${cls ? ' ' + cls : ''}">${K.ini(id)}</span>`;
  K.me = (role) => D.session[role];
  K.booking = (id) => D.bookings.find((b) => b.id === id);
  K.game = (id) => D.games.find((g) => g.id === id);
  K.team = (id) => D.teams.find((t) => t.id === id);
  K.tour = (id) => D.tournaments.find((t) => t.id === id);

  /* ---------- Dates ---------- */
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  K.date = (day, at) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + day); if (at) { const [h, m] = at.split(':'); d.setHours(+h, +m); } return d; };
  K.dname = (day) => DAYS[K.date(day).getDay()];
  K.dnum = (day) => K.date(day).getDate();
  K.dmon = (day) => { const d = K.date(day); return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`; };
  K.dlabel = (day) => (day === 0 ? 'Today' : day === 1 ? 'Tomorrow' : day === -1 ? 'Yesterday' : K.dmon(day));
  K.dlow = (day) => ([0, 1, -1].includes(day) ? K.dlabel(day).toLowerCase() : K.dmon(day));
  K.month = (day) => { const d = K.date(day || 0); return `${['January','February','March','April','May','June','July','August','September','October','November','December'][d.getMonth()]} ${d.getFullYear()}`; };
  K.endAt = (at, hours) => { const [h, m] = at.split(':').map(Number); const t = (h * 60 + m + Math.round(hours * 60)) % 1440; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
  K.isWeekend = (day) => [0, 6].includes(K.date(day).getDay());

  /* ---------- Money ---------- */
  K.n = (x) => Math.round(x).toLocaleString('en-KE');
  K.kes = (x) => 'KES ' + K.n(x);
  K.isPeak = (day, at) => K.isWeekend(day) || +at.split(':')[0] >= 17;
  K.rate = (v, day, at) => (K.isPeak(day, at) ? v.peak : v.offPeak);
  K.fee = (amount) => D.settings.feeTiers.find((t) => t.max === null || amount <= t.max).fee;
  K.sub = (b) => K.rate(K.venue(b.venue), b.day, b.at) * b.hours;
  K.gameShare = (g) => Math.ceil(K.sub(g) / (g.perSide * 2));
  K.splitShare = (b) => Math.ceil(K.sub(b) / (b.squad && b.squad.length ? b.squad.length : 1));
  K.refundPct = (hoursBefore) => D.settings.refundTiers.find((t) => hoursBefore >= t.h).pct;

  /* ---------- The pitch, drawn in code ---------- */
  K.pitch = (opts = {}) => {
    const W = 400, H = 220, m = 14;
    const stripes = Array.from({ length: 10 }, (_, i) => `<rect x="${i * 40}" y="0" width="40" height="${H}" fill="${i % 2 ? '#2a7240' : '#2f7d47'}"/>`).join('');
    const big = opts.size === '11-a-side';
    const bw = big ? 58 : 44, bh = big ? 120 : 96, sw = big ? 20 : 16, sh = big ? 56 : 48, cr = big ? 30 : 26;
    const L = 'stroke="rgba(255,255,255,0.86)" stroke-width="2" fill="none"';
    let marks = '';
    if (opts.mark) marks += `<g transform="translate(${opts.mark[0]},${opts.mark[1]})"><circle r="13" fill="#d62d20"/><circle r="13" fill="none" stroke="#fff" stroke-width="2.5"/></g>`;
    if (opts.dots) {
      const pts = opts.dots;
      marks += pts.map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="7" fill="${c === 'a' ? '#141414' : c === 'o' ? 'rgba(255,255,255,0.25)' : '#d62d20'}" stroke="#fff" stroke-width="2"/>`).join('');
    }
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${stripes}
      <rect x="${m}" y="${m}" width="${W - 2 * m}" height="${H - 2 * m}" ${L}/>
      <path d="M${W / 2} ${m}V${H - m}" ${L}/>
      <circle cx="${W / 2}" cy="${H / 2}" r="${cr}" ${L}/><circle cx="${W / 2}" cy="${H / 2}" r="2.5" fill="#fff"/>
      <rect x="${m}" y="${(H - bh) / 2}" width="${bw}" height="${bh}" ${L}/><rect x="${W - m - bw}" y="${(H - bh) / 2}" width="${bw}" height="${bh}" ${L}/>
      <rect x="${m}" y="${(H - sh) / 2}" width="${sw}" height="${sh}" ${L}/><rect x="${W - m - sw}" y="${(H - sh) / 2}" width="${sw}" height="${sh}" ${L}/>
      <rect x="${m - 6}" y="${H / 2 - 14}" width="6" height="28" fill="none" stroke="#fff" stroke-width="2"/><rect x="${W - m}" y="${H / 2 - 14}" width="6" height="28" fill="none" stroke="#fff" stroke-width="2"/>
      ${marks}</svg>`;
  };
  /* Players spread over the pitch: home in red on the left, away in ink on the right, open spots faint */
  K.lineup = (homeN, awayN, perSide) => {
    const spots = (n, left) => {
      const cols = perSide > 7 ? [0.1, 0.22, 0.34, 0.45] : [0.12, 0.27, 0.42];
      const out = []; const per = Math.ceil(perSide / cols.length);
      let k = 0;
      cols.forEach((cx) => { for (let r = 0; r < per && k < perSide; r++, k++) { const y = 30 + ((r + 0.5) * 160) / per; out.push([left ? cx * 400 : 400 - cx * 400, y + (r % 2 ? 6 : 0)]); } });
      return out.map((p, i) => [p[0], p[1], i < n ? (left ? 'h' : 'a') : 'o']);
    };
    return [...spots(homeN, true), ...spots(awayN, false)];
  };

  /* ---------- Shells ---------- */
  const DOCK = {
    player: [['home', 'home.html', 'Home', 'home'], ['explore', 'explore.html', 'Explore', 'search'], ['book', 'explore.html?book=1', 'Book', 'plus', 1], ['games', 'games.html', 'Games', 'ball'], ['teams', 'teams.html', 'Teams', 'users']],
    owner: [['home', 'home.html', 'Home', 'home'], ['bookings', 'bookings.html', 'Bookings', 'calendar'], ['code', 'code.html', 'Code', 'key', 1], ['payments', 'payments.html', 'Payments', 'wallet'], ['venues', 'venues.html', 'Venues', 'pitch']],
    manager: [['home', 'home.html', 'Today', 'home'], ['bookings', 'bookings.html', 'Bookings', 'calendar'], ['code', 'code.html', 'Code', 'key', 1], ['settings', 'settings.html', 'Profile', 'user']]
  };
  K.dock = (role, active) => {
    const nav = document.createElement('nav');
    nav.className = 'dock'; nav.setAttribute('aria-label', 'Main');
    nav.innerHTML = DOCK[role].map(([k, href, label, ic, main]) => `<a href="${href}" class="${main ? 'main' : ''}${k === active ? ' on' : ''}"${k === active ? ' aria-current="page"' : ''}>${K.icon(ic)}<span>${label}</span></a>`).join('');
    document.body.appendChild(nav);
  };
  const PROFILE = { player: 'settings.html', owner: 'settings.html', manager: 'settings.html' };
  K.topbar = (role, { over, title, back, extra = '' }) => {
    const me = K.me(role);
    return `${back ? `<a class="back" href="${back[0]}">${K.icon('chevL', 'sm')}${back[1]}</a>` : ''}
    <header class="top"><div class="grow"><p class="over">${over || ''}</p><h1>${title}</h1></div>
      <div class="top-actions">${extra}<a class="icon-btn" href="${role === 'player' ? 'alerts.html' : 'alerts.html'}" aria-label="Notifications">${K.icon('bell')}<span class="dot"></span></a>
      <a class="me" href="${PROFILE[role]}" aria-label="Profile">${K.ini(me)}</a></div></header>`;
  };
  K.logo = (href = 'index.html') => `<a class="logo" href="${href}"><span class="mark">${K.pitchMark}</span>Kicko</a>`;
  K.pitchMark = '<svg viewBox="0 0 16 16" fill="none" stroke="#fff" stroke-width="1.6"><rect x="1.5" y="3" width="13" height="10" rx="1"/><path d="M8 3v10"/><circle cx="8" cy="8" r="2"/></svg>';

  const ADMIN_NAV = [
    ['Overview', [['dashboard', 'dashboard.html', 'Dashboard', 'grid']]],
    ['Operations', [['venues', 'venues.html', 'Venues', 'pitch'], ['users', 'users.html', 'Users', 'users'], ['sessions', 'sessions.html', 'Open games', 'ball']]],
    ['Money', [['payouts', 'payouts.html', 'Payouts', 'send', '2'], ['payments', 'payments.html', 'Payments', 'receipt'], ['reliability', 'reliability.html', 'M-Pesa reliability', 'chart'], ['finance', 'finance.html', 'Finance', 'wallet'], ['finance-venues', 'finance-venues.html', 'Finance by venue', 'building']]],
    ['Settings', [['fees', 'fees.html', 'Service fees', 'percent'], ['refunds', 'refunds.html', 'Refunds', 'refresh'], ['windows', 'windows.html', 'Time windows', 'timer'], ['emails', 'emails.html', 'Emails', 'mail'], ['logs', 'logs.html', 'Logs', 'file'], ['profile', 'profile.html', 'Your account', 'user']]]
  ];
  K.admin = (active, { title, actions = '' }) => {
    const page = document.getElementById('page');
    const side = ADMIN_NAV.map(([g, items]) => `<p class="grp">${g}</p>` + items.map(([k, h, l, ic, ct]) => `<a href="${h}" class="${k === active ? 'on' : ''}">${K.icon(ic)}${l}${ct ? `<span class="ct">${ct}</span>` : ''}</a>`).join('')).join('');
    const shell = document.createElement('div');
    shell.className = 'adm';
    shell.innerHTML = `<aside class="side"><div class="brand">${K.logo('dashboard.html')}<span class="tiny muted" style="margin-left:6px">Admin</span></div>${side}</aside>
      <div><div class="adm-mtop">${K.logo('dashboard.html')}<button class="icon-btn" aria-label="Menu" onclick="K.adminMenu()">${K.icon('menu')}</button></div>
      <main class="adm-main"><div class="inner"><div class="adm-top"><h1 style="font-size:28px">${title}</h1><div class="row-flex">${actions}<span class="av">GN</span></div></div><div id="adm-body"></div></div></main></div>`;
    document.body.prepend(shell);
    shell.querySelector('#adm-body').appendChild(page);
  };
  K.adminMenu = () => {
    K.modal('<h2>Admin</h2><div class="mt16 list">' + ADMIN_NAV.flatMap(([, items]) => items).map(([, h, l, ic]) => `<a class="item" style="min-height:48px" href="${h}">${K.icon(ic)}<span class="grow">${l}</span></a>`).join('') + '</div>');
  };

  /* ---------- Sheets and toasts ---------- */
  K.modal = (html) => {
    let s = document.querySelector('.scrim');
    if (!s) {
      s = document.createElement('div'); s.className = 'scrim';
      s.innerHTML = '<div class="modal" role="dialog" aria-modal="true"></div>';
      s.addEventListener('click', (e) => { if (e.target === s || e.target.closest('[data-close]')) K.close(); });
      document.body.appendChild(s);
    }
    s.querySelector('.modal').innerHTML = html;
    requestAnimationFrame(() => s.classList.add('open'));
  };
  K.close = () => { const s = document.querySelector('.scrim'); if (s) s.classList.remove('open'); };
  K.toast = (msg) => {
    let t = document.querySelector('.toast');
    if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('show');
    clearTimeout(K._tt); K._tt = setTimeout(() => t.classList.remove('show'), 2400);
  };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') K.close(); });
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-toast]'); if (t) { e.preventDefault(); K.toast(t.dataset.toast); }
    const c = e.target.closest('.chips .chip, .seg > *, .tabs > button');
    if (c && !c.getAttribute('href')) { [...c.parentElement.children].forEach((x) => x.classList.remove('on')); c.classList.add('on'); }
  });

  /* ---------- Shared bits ---------- */
  K.stars = (n) => `<span class="row-flex" style="gap:2px;color:var(--text)">${K.icon('star', 'sm')}<b style="font-weight:500">${n.toFixed(1)}</b></span>`;
  K.vcard = (v, href, times = []) => `<a class="vcard" href="${href}">
      <div class="pitch">${K.pitch({ size: v.pitches[0].size })}<span class="badge">${v.pitches.length > 1 ? v.pitches.length + ' pitches · ' : ''}${v.pitches[0].size}</span></div>
      <div class="vcard-body"><div class="row-flex between"><span class="t">${v.name}</span>${K.stars(v.rating)}</div>
        <div class="m"><span class="row-flex" style="gap:4px">${K.icon('pin', 'sm')}${v.area}</span><span>Open ${v.open}–${v.close}</span></div></div>
      <div class="vcard-foot"><div><span class="from">From</span><div class="fig fig-xs">${K.kes(v.offPeak)}<span class="tiny muted" style="font-family:var(--sans);font-weight:400"> /hr</span></div></div>
        <div class="times">${times.map((t) => `<span class="slot-mini">${t}</span>`).join('')}</div></div></a>`;
  K.codeLabel = {
    shown: ['Code ready', 's-red'], later: ['Code 15 min before', 's-muted'], entered: ['Code entered', 's-good'],
    hold: ['In 30-min hold', 's-warn'], no_code: ['No code entered', 's-bad'], reported: ['Problem reported', 's-bad'], none: ['Walk-in, no code', 's-muted']
  };
})();

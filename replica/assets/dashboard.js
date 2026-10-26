// Logged-in shell for every section (player, owner, manager, admin):
// page header row + floating bottom nav, injected so each section's nav
// lives in ONE place — edit SECTIONS below to rename, reorder or add items.
//
// A page declares:  <body data-section="owner" data-nav="venues" ...>
//   data-title="Bookings"   → heading text, or
//   data-greeting           → "Hi Glenn 👋" + the section's default sub-text
//                             (data-greeting="custom sub-text" overrides it)

(function () {
  const ICON = (paths) =>
    `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

  // Icon paths from src/components/owner/icons.tsx
  const I = {
    home: ICON('<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V20a1 1 0 0 0 1 1H9a1 1 0 0 0 1-1v-4.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1V20a1 1 0 0 0 1 1h2.5a1 1 0 0 0 1-1V9.5"/>'),
    search: ICON('<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4-4"/>'),
    bookings: ICON('<rect x="3.5" y="5" width="17" height="16" rx="2"/><path d="M8 3v4M16 3v4M3.5 10h17"/>'),
    sessions: ICON('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M12 3.5c2.5 2.3 3.8 5.3 3.8 8.5s-1.3 6.2-3.8 8.5c-2.5-2.3-3.8-5.3-3.8-8.5S9.5 5.8 12 3.5Z"/>'),
    people: ICON('<circle cx="9" cy="8" r="3.2"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><circle cx="17" cy="8.5" r="2.4"/><path d="M16 14.2c2.7.4 4.5 2.4 4.5 5.3"/>'),
    venues: ICON('<rect x="4.5" y="3.5" width="10" height="17" rx="1"/><path d="M14.5 9.5H19a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1h-4.5"/><path d="M8 7.5h.01M11 7.5h.01M8 11h.01M11 11h.01M8 14.5h.01M11 14.5h.01"/>'),
    payments: ICON('<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3 10h18"/><path d="M7 14.5h4"/>'),
    finance: ICON('<path d="M3.5 18 9 11.5l4 3L20.5 6"/><path d="M15 6h5.5v5.5"/>'),
    settings: ICON('<circle cx="12" cy="12" r="3"/><path d="M19.4 13a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V19a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H4a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H10a1.65 1.65 0 0 0 1-1.51V4a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V10c.63.24 1.16.7 1.51 1.29"/>'),
  };

  // Items match each shell's nav in the live app (PlayerShell, OwnerShell,
  // ManagerShell, AdminShell). The sidebar-only items now live in the bar
  // too, since the sidebar is gone.
  const SECTIONS = {
    player: {
      role: 'Player',
      greeting: 'Ready for your next game?',
      nav: [
        { key: 'home', label: 'Home', href: 'home.html', icon: I.home },
        { key: 'explore', label: 'Explore', href: 'explore.html', icon: I.search },
        { key: 'bookings', label: 'Bookings', href: 'bookings.html', icon: I.bookings },
        { key: 'sessions', label: 'Open Sessions', href: 'sessions.html', icon: I.sessions },
        { key: 'teams', label: 'Teams', href: 'teams.html', icon: I.people },
      ],
      menu: [{ label: 'Settings', href: 'settings.html' }, { label: 'Help Center' }, { label: 'Documentation' }],
    },
    owner: {
      role: 'Owner',
      greeting: 'Here’s what’s happening at your venues.',
      nav: [
        { key: 'home', label: 'Home', href: 'home.html', icon: I.home },
        { key: 'venues', label: 'Venues', href: 'venues.html', icon: I.venues },
        { key: 'bookings', label: 'Bookings', href: 'bookings.html', icon: I.bookings },
        { key: 'payments', label: 'Payments', href: 'payments.html', icon: I.payments },
        { key: 'managers', label: 'Managers', href: 'managers.html', icon: I.people },
      ],
      menu: [{ label: 'Settings', href: 'settings.html' }, { label: 'Help Center' }, { label: 'Documentation' }],
    },
    manager: {
      role: 'Manager',
      greeting: 'Here’s today at the venues you manage.',
      nav: [
        { key: 'home', label: 'Home', href: 'home.html', icon: I.home },
        { key: 'bookings', label: 'Bookings', href: 'bookings.html', icon: I.bookings },
        { key: 'settings', label: 'Settings', href: 'settings.html', icon: I.settings },
      ],
      menu: [{ label: 'Settings', href: 'settings.html' }],
    },
    admin: {
      role: 'Admin',
      greeting: 'Platform overview.',
      nav: [
        { key: 'home', label: 'Dashboard', href: 'home.html', icon: I.home },
        { key: 'users', label: 'Users', href: 'users.html', icon: I.people },
        { key: 'venues', label: 'Venues', href: 'venues.html', icon: I.venues },
        { key: 'payments', label: 'Payments', href: 'payments.html', icon: I.payments },
        // CEO only in the live app — plain admins never see it
        { key: 'finance', label: 'Finance', href: 'finance.html', icon: I.finance },
        { key: 'settings', label: 'Settings', href: 'settings.html', icon: I.settings },
      ],
      menu: [{ label: 'Settings', href: 'settings.html' }],
    },
  };


  // No top bar: the page opens with a header row — greeting (Home) or the
  // page title on the left, bell + avatar on the right. Scrolls with the page.
  function pageHead(body, section) {
    // signed-in user + their notifications come from data/db.js
    const USER = window.K ? K.me(body.dataset.section || 'player') : { id: null, name: 'Glenn Ngio' };
    const notes = window.K ? K.DB.notifications.filter((n) => n.user_id === USER.id).sort((a, b) => b.created_at.localeCompare(a.created_at)) : [];
    const unread = notes.filter((n) => !n.read).length;
    const noteRows = notes.length
      ? notes.map((n) => `<a class="notif-row" href="../${n.link || '#'}"><span class="notif-dot${n.read ? '' : ' unread'}"></span><span class="notif-text"><span class="notif-title">${K.esc(n.title)}</span>${n.body ? `<span class="notif-body">${K.esc(n.body)}</span>` : ''}<span class="notif-time">${K.timeAgo(K.date(n.created_at))}</span></span></a>`).join('')
      : '<p class="notif-empty">No notifications yet.</p>';
    const first = USER.name.split(' ')[0];
    const left = body.dataset.greeting !== undefined
      ? `<h1 class="p-heading">Hi ${first} 👋</h1><p class="p-subheading">${body.dataset.greeting || section.greeting}</p>`
      : `<h1 class="p-heading">${body.dataset.title || ''}</h1>`;
    const menu = section.menu
      .map((m) => (m.href ? `<a class="menu-item" href="${m.href}">${m.label}</a>` : `<span class="menu-item static">${m.label}</span>`))
      .join('');
    return `
<div class="p-head">
  <div class="p-head-text">${left}</div>
  <div class="p-actions">
    <div class="bell-wrap">
      <button class="bell" data-toggle="notif" aria-label="Notifications">🔔${unread ? `<span class="bell-badge">${unread > 9 ? '9+' : unread}</span>` : ''}</button>
      <div class="popover notif-panel" id="notif" hidden>
        <div class="notif-head">Notifications${unread ? '<span class="notif-mark">Mark all read</span>' : ''}</div>
        <div class="notif-list">${noteRows}</div>
      </div>
    </div>
    <div class="menu-wrap">
      <button class="avatar" data-toggle="account" aria-label="Account menu">${USER.name.charAt(0)}</button>
      <div class="popover account-menu" id="account" hidden>
        <div class="account-head"><p class="account-name">${USER.name}</p><p class="account-role">${section.role}</p></div>
        ${menu}
        <a class="menu-item" href="../sign-in.html?role=${body.dataset.section === 'admin' ? 'owner' : body.dataset.section}">Sign out</a>
      </div>
    </div>
  </div>
</div>`;
  }

  function floatNav(section, current) {
    const items = section.nav
      .map((n) => `<a class="nav-item" href="${n.href}" aria-label="${n.label}" title="${n.label}"${n.key === current ? ' aria-current="page"' : ''}>${n.icon}<span class="nav-label">${n.label}</span></a>`)
      .join('');
    // nav-6 = six items: names wait for a wider screen so they still fit
    return `<nav class="float-nav${section.nav.length > 5 ? ' nav-6' : ''}" aria-label="Main">${items}</nav>`;
  }

  document.addEventListener('DOMContentLoaded', () => {
    const body = document.body;
    const section = SECTIONS[body.dataset.section || 'player'];
    const main = body.querySelector('.p-content') || body;
    main.insertAdjacentHTML('afterbegin', pageHead(body, section));
    body.insertAdjacentHTML('beforeend', floatNav(section, body.dataset.nav));

    // bell + account popovers: one open at a time, click outside closes
    document.addEventListener('click', (e) => {
      const t = e.target.closest('[data-toggle]');
      document.querySelectorAll('.popover').forEach((p) => {
        if (t && p.id === t.dataset.toggle) p.hidden = !p.hidden;
        else if (!e.target.closest('.popover')) p.hidden = true;
      });
    });
  });
})();

// Player section shell: page header row + floating bottom nav, injected into every
// player page so the nav lives in ONE place. Edit NAV below to rename,
// reorder or add items. A page says which item is active with
// <body data-nav="home">; its heading with data-title="Bookings", or
// data-greeting (optionally with custom sub-text) for the Home greeting.

(function () {
  const ICON = (paths) =>
    `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

  // Same items, labels and icons as PlayerShell.tsx (OVERVIEW + ACTIVITY).
  const NAV = [
    { key: 'home', label: 'Home', href: 'home.html', icon: ICON('<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V20a1 1 0 0 0 1 1H9a1 1 0 0 0 1-1v-4.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1V20a1 1 0 0 0 1 1h2.5a1 1 0 0 0 1-1V9.5"/>') },
    { key: 'explore', label: 'Explore', href: 'explore.html', icon: ICON('<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4-4"/>') },
    { key: 'bookings', label: 'Bookings', href: 'bookings.html', icon: ICON('<rect x="3.5" y="5" width="17" height="16" rx="2"/><path d="M8 3v4M16 3v4M3.5 10h17"/>') },
    { key: 'sessions', label: 'Open Sessions', href: 'sessions.html', icon: ICON('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M12 3.5c2.5 2.3 3.8 5.3 3.8 8.5s-1.3 6.2-3.8 8.5c-2.5-2.3-3.8-5.3-3.8-8.5S9.5 5.8 12 3.5Z"/>') },
    { key: 'teams', label: 'Teams', href: 'teams.html', icon: ICON('<circle cx="9" cy="8" r="3.2"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><circle cx="17" cy="8.5" r="2.4"/><path d="M16 14.2c2.7.4 4.5 2.4 4.5 5.3"/>') },
  ];

  const USER = { name: 'Glenn Ngio', role: 'Player' };

  // No top bar: the page opens with a header row — greeting (Home) or the
  // page title on the left, bell + avatar on the right. Scrolls with the page.
  function pageHead(body) {
    const first = USER.name.split(' ')[0];
    const left = body.dataset.greeting !== undefined
      ? `<h1 class="p-heading">Hi ${first} 👋</h1><p class="p-subheading">${body.dataset.greeting || 'Ready for your next game?'}</p>`
      : `<h1 class="p-heading">${body.dataset.title || ''}</h1>`;
    return `
<div class="p-head">
  <div class="p-head-text">${left}</div>
  <div class="p-actions">
    <div class="bell-wrap">
      <button class="bell" data-toggle="notif" aria-label="Notifications">🔔</button>
      <div class="popover notif-panel" id="notif" hidden>
        <div class="notif-head">Notifications</div>
        <p class="notif-empty">No notifications yet.</p>
      </div>
    </div>
    <div class="menu-wrap">
      <button class="avatar" data-toggle="account" aria-label="Account menu">${USER.name.charAt(0)}</button>
      <div class="popover account-menu" id="account" hidden>
        <div class="account-head"><p class="account-name">${USER.name}</p><p class="account-role">${USER.role}</p></div>
        <a class="menu-item" href="settings.html">Settings</a>
        <span class="menu-item static">Help Center</span>
        <span class="menu-item static">Documentation</span>
        <a class="menu-item" href="../sign-in.html?role=player">Sign out</a>
      </div>
    </div>
  </div>
</div>`;
  }

  function floatNav(current) {
    const items = NAV.map(
      (n) => `<a class="nav-item" href="${n.href}" aria-label="${n.label}" title="${n.label}"${n.key === current ? ' aria-current="page"' : ''}>${n.icon}<span class="nav-label">${n.label}</span></a>`
    ).join('');
    return `<nav class="float-nav" aria-label="Main">${items}</nav>`;
  }

  document.addEventListener('DOMContentLoaded', () => {
    const body = document.body;
    const main = body.querySelector('.p-content') || body;
    main.insertAdjacentHTML('afterbegin', pageHead(body));
    body.insertAdjacentHTML('beforeend', floatNav(body.dataset.nav));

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

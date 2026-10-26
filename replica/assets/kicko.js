// Kicko replica — small shared behaviour, no build step.
// Mirrors: src/lib/theme.ts (saved light/dark), FaqAccordion.tsx,
// the landing page's role tabs (app/index.tsx + WebNav.tsx).

(function () {
  // Same storage key as the real app, so the choice carries over.
  const THEME_KEY = 'kicko-theme';
  try {
    if (localStorage.getItem(THEME_KEY) === 'dark') document.documentElement.classList.add('dark');
  } catch {}

  window.kickoSetDark = function (dark) {
    document.documentElement.classList.toggle('dark', dark);
    try { localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light'); } catch {}
  };

  // FAQ accordion: one item open at a time; tapping the open one closes it.
  function wireFaqs(root) {
    root.querySelectorAll('.faq-list').forEach((list) => {
      list.addEventListener('click', (e) => {
        const q = e.target.closest('.faq-q');
        if (!q) return;
        const item = q.closest('.faq-item');
        const wasOpen = item.classList.contains('open');
        list.querySelectorAll('.faq-item').forEach((i) => i.classList.remove('open'));
        if (!wasOpen) item.classList.add('open');
      });
    });
  }

  // Role tabs: show the [data-role] blocks for the picked role, hide the
  // rest, crossfade like useFade(), and point sign-in/up links at ?role=.
  function wireRoles(root) {
    const tabs = root.querySelectorAll('[data-role-tab]');
    if (!tabs.length) return;

    function select(role, scroll) {
      tabs.forEach((t) => t.setAttribute('aria-selected', String(t.dataset.roleTab === role)));
      root.querySelectorAll('[data-role]').forEach((el) => {
        el.hidden = el.dataset.role !== role;
      });
      root.querySelectorAll('[data-role-href]').forEach((a) => {
        a.href = `${a.dataset.roleHref}?role=${role}`;
      });
      root.querySelectorAll('.fade').forEach((el) => {
        el.classList.add('out');
        setTimeout(() => el.classList.remove('out'), 20);
      });
      if (scroll) window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    root.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-role-tab], [data-select-role]');
      if (!btn) return;
      e.preventDefault();
      select(btn.dataset.roleTab || btn.dataset.selectRole, true);
    });

    const initial = root.querySelector('[data-role-tab][aria-selected="true"]');
    select(initial ? initial.dataset.roleTab : tabs[0].dataset.roleTab, false);
  }

  // ?role= pages (sign-in, sign-up): <body data-roles="player owner manager"
  // data-default-role="owner">. Elements with data-for-role="player owner"
  // only show for those roles; links with data-keep-role carry ?role= on.
  function wireRoleParam(body) {
    if (!body.dataset.roles) return;
    const allowed = body.dataset.roles.split(' ');
    const asked = new URLSearchParams(location.search).get('role');
    const role = allowed.includes(asked) ? asked : body.dataset.defaultRole;
    body.querySelectorAll('[data-for-role]').forEach((el) => {
      el.hidden = !el.dataset.forRole.split(' ').includes(role);
    });
    body.querySelectorAll('[data-keep-role]').forEach((a) => {
      a.href = `${a.getAttribute('href').split('?')[0]}?role=${role}`;
    });
  }

  // Public floating bottom nav (new design). A page opts in with
  // <body data-public-nav="home|venues">; edit PUBLIC_NAV to change items.
  const ICON = (paths) =>
    `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const PUBLIC_NAV = [
    { key: 'home', label: 'Home', href: 'index.html', icon: ICON('<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V20a1 1 0 0 0 1 1H9a1 1 0 0 0 1-1v-4.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1V20a1 1 0 0 0 1 1h2.5a1 1 0 0 0 1-1V9.5"/>') },
    { key: 'venues', label: 'Browse venues', href: 'venues.html', icon: ICON('<rect x="4.5" y="3.5" width="10" height="17" rx="1"/><path d="M14.5 9.5H19a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1h-4.5"/><path d="M8 7.5h.01M11 7.5h.01M8 11h.01M11 11h.01M8 14.5h.01M11 14.5h.01"/>') },
    { key: 'sign-in', label: 'Sign in', href: 'sign-in.html', roleHref: true, icon: ICON('<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5"/><path d="M15 12H3"/>') },
    { key: 'sign-up', label: 'Create account', href: 'sign-up.html', roleHref: true, cta: true, icon: ICON('<circle cx="10" cy="8" r="3.5"/><path d="M3.5 20c0-3.6 2.9-6.5 6.5-6.5 1.6 0 3 .5 4.1 1.4"/><path d="M18 14v6M15 17h6"/>') },
  ];

  function publicNav(body) {
    const current = body.dataset.publicNav;
    if (current === undefined) return;
    // landing page sets the role from its tabs; other pages sign in as players
    const role = body.dataset.navRole || 'player';
    const items = PUBLIC_NAV.map((n) => {
      const href = n.roleHref ? `${n.href}?role=${role}` : n.href;
      const roleAttr = n.roleHref && body.dataset.navRole ? ` data-role-href="${n.href}"` : '';
      return `<a class="nav-item${n.cta ? ' cta' : ''}" href="${href}"${roleAttr} aria-label="${n.label}" title="${n.label}"${n.key === current ? ' aria-current="page"' : ''}>${n.icon}<span class="nav-label">${n.label}</span></a>`;
    }).join('');
    body.insertAdjacentHTML('beforeend', `<nav class="float-nav" aria-label="Main">${items}</nav>`);
    body.style.paddingBottom = '112px';
  }

  document.addEventListener('DOMContentLoaded', () => {
    publicNav(document.body);
    wireRoleParam(document.body);
    wireFaqs(document);
    wireRoles(document);
  });
})();

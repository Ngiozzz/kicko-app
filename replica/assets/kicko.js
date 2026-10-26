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

  document.addEventListener('DOMContentLoaded', () => {
    wireRoleParam(document.body);
    wireFaqs(document);
    wireRoles(document);
  });
})();

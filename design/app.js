// Shared behaviour for the design prototypes: the A/B/C look switcher,
// the bottom tab bar + desktop nav (injected so every page stays in sync),
// and the few small interactions the pages need. No build step, no deps.

(function () {
  const THEMES = [
    { key: 'matchday', label: 'A' },
    { key: 'pitchside', label: 'B' },
    { key: 'gold', label: 'C' },
  ];
  const STORAGE_KEY = 'kicko-design-look';

  function savedTheme() {
    // ?look=pitchside in the URL wins, so a link can open a specific look.
    const fromUrl = new URLSearchParams(location.search).get('look');
    if (THEMES.some((t) => t.key === fromUrl)) return fromUrl;
    try { return localStorage.getItem(STORAGE_KEY) || 'matchday'; } catch { return 'matchday'; }
  }
  function applyTheme(key) {
    document.documentElement.dataset.theme = key;
    try { localStorage.setItem(STORAGE_KEY, key); } catch {}
    document.querySelectorAll('.look-switch button').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.look === key));
    });
  }
  // Set before first paint where possible (script is loaded in <head> with defer,
  // so do it eagerly here too).
  document.documentElement.dataset.theme = savedTheme();

  const icon = {
    home: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5V21H3z"/></svg>',
    explore: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    plus: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    games: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>',
    profile: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.5-7 8-7s8 3 8 7"/></svg>',
    bell: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>',
  };

  const TABS = [
    { key: 'home', label: 'Home', href: 'home.html' },
    { key: 'explore', label: 'Explore', href: 'explore.html' },
    { key: 'games', label: 'My games', href: 'games.html' },
    { key: 'profile', label: 'Profile', href: 'profile.html' },
  ];

  function tabbarHtml(current) {
    const tab = (t) =>
      `<a class="tab" href="${t.href}"${t.key === current ? ' aria-current="page"' : ''}>${icon[t.key]}<span class="tab-label-hide">${t.label}</span></a>`;
    return `<nav class="tabbar" aria-label="Main"><div class="inner">
      ${tab(TABS[0])}${tab(TABS[1])}
      <a class="tab-fab" href="explore.html" aria-label="Book a game">${icon.plus}</a>
      ${tab(TABS[2])}${tab(TABS[3])}
    </div></nav>`;
  }

  function deskNavHtml(current) {
    const links = TABS.map(
      (t) => `<a href="${t.href}"${t.key === current ? ' aria-current="page"' : ''}>${t.label}</a>`
    ).join('');
    return `<header class="desk-nav"><div class="inner">
      <a class="brand" href="home.html"><span class="brand-mark">K</span>kicko</a>
      <nav aria-label="Main">${links}<a href="session.html">Open games</a></nav>
      <div class="right">
        <a class="btn btn-sm" href="explore.html">Book a pitch</a>
        <button class="icon-btn" aria-label="Notifications">${icon.bell}<span class="dot"></span></button>
        <a class="avatar" href="profile.html" aria-label="Your profile">G</a>
      </div>
    </div></header>`;
  }

  function lookSwitchHtml() {
    const btns = THEMES.map(
      (t) => `<button type="button" data-look="${t.key}" aria-label="Look ${t.label}: ${t.key}">${t.label}</button>`
    ).join('');
    return `<div class="look-switch" role="group" aria-label="Design look"><span>Look</span>${btns}</div>`;
  }

  // Single-select groups: any container with data-single holds buttons that
  // toggle aria-pressed, one at a time.
  function wireSingleSelect(root) {
    root.querySelectorAll('[data-single]').forEach((group) => {
      group.addEventListener('click', (e) => {
        const btn = e.target.closest('button');
        if (!btn || btn.disabled || !group.contains(btn)) return;
        group.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', 'false'));
        btn.setAttribute('aria-pressed', 'true');
        group.dispatchEvent(new CustomEvent('pick', { detail: btn.dataset, bubbles: true }));
      });
    });
  }

  // Segmented tabs: buttons with data-panel="id" show that panel, hide siblings.
  function wireSegmented(root) {
    root.querySelectorAll('.segmented').forEach((seg) => {
      seg.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-panel]');
        if (!btn) return;
        seg.querySelectorAll('button[data-panel]').forEach((b) => {
          const on = b === btn;
          b.setAttribute('aria-selected', String(on));
          const panel = document.getElementById(b.dataset.panel);
          if (panel) panel.hidden = !on;
        });
      });
    });
  }

  // Slot picker → updates the sticky price bar on the venue page.
  function wireSlots(root) {
    const slots = root.querySelector('.slots');
    const out = root.querySelector('[data-slot-out]');
    const priceOut = root.querySelector('[data-price-out]');
    const cta = root.querySelector('[data-book-cta]');
    if (!slots || !out) return;
    slots.addEventListener('pick', (e) => {
      out.textContent = e.detail.label;
      if (priceOut) priceOut.textContent = e.detail.price;
      if (cta) cta.removeAttribute('aria-disabled');
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    const body = document.body;
    const current = body.dataset.tab;
    body.insertAdjacentHTML('afterbegin', lookSwitchHtml());
    if (current !== undefined) {
      body.insertAdjacentHTML('afterbegin', deskNavHtml(current));
      if (body.dataset.noTabbar === undefined) body.insertAdjacentHTML('beforeend', tabbarHtml(current));
    }
    body.querySelectorAll('.look-switch button').forEach((b) =>
      b.addEventListener('click', () => applyTheme(b.dataset.look))
    );
    applyTheme(savedTheme());
    wireSingleSelect(body);
    wireSegmented(body);
    wireSlots(body);
  });
})();

// Venue browse (search + Price/Amenities/Date filters + sport tabs + sort +
// grid), shared by the public venues page (app/venues/index.tsx) and the
// player Explore tab (app/player/explore/index.tsx) — same UI in the app.
//
// KBrowse.mount('root-id', { link: (v) => url, card: 'public' | 'player' })

(function () {
  const SORT_LABEL = { recommended: 'Recommended', price_asc: 'Price: Low to High', price_desc: 'Price: High to Low' };

  function card(v, kind, link) {
    const r = K.venueReviews(v.id);
    const badge = v.amenities[0] ? `<span class="thumb-badge">${K.esc(v.amenities[0])}</span>` : '';
    if (kind === 'player') {
      return `<a class="venue-card plain" href="${link(v)}">
        <div class="venue-thumb short">${v.photos[0] ? K.thumb(v) : ''}${badge}</div>
        <h3 class="venue-title pad">${K.esc(v.name)}</h3>
        <div class="venue-meta pad">${K.sportIcon(v.sport, 13)}${v.sport} · ${K.esc(v.location)}</div>
        <p class="venue-price pad last">From ${K.kes(v.price_off_peak)}/hr</p>
      </a>`;
    }
    return `<a class="venue-card" href="${link(v)}">
      <div class="venue-thumb">${v.photos[0] ? K.thumb(v) : `<div class="placeholder">${K.sportIcon(v.sport, 56)}</div>`}${badge}</div>
      <div class="venue-body">
        <div class="venue-title-row"><h3 class="venue-title">${K.esc(v.name)}</h3>${r.count ? `<div class="venue-rating">${K.stars(r.average, 11)}${r.average}</div>` : ''}</div>
        <div class="venue-meta">${K.sportIcon(v.sport, 13)}${v.sport} · ${K.esc(v.location)}</div>
        <div class="venue-foot"><span class="venue-price">From ${K.kes(v.price_off_peak)}/hr</span><span class="venue-cta">View venue →</span></div>
      </div>
    </a>`;
  }

  function mount(rootId, opts) {
    const root = document.getElementById(rootId);
    const venues = K.DB.venues.filter((v) => v.status === 'verified');
    const sports = [...new Set(venues.map((v) => v.sport))];
    const amenities = [...new Set(venues.flatMap((v) => v.amenities))].sort();
    const dates = K.dateOptions();
    const state = { sport: 'all', q: '', min: null, max: null, amenities: [], date: null, sort: 'recommended' };

    root.innerHTML = `
      <div class="welcome">
        <h1 class="page-title">Find your next game</h1>
        <p class="page-sub">${venues.length} venue${venues.length === 1 ? '' : 's'} on Kicko right now.</p>
      </div>
      <div class="filters-row">
        <label class="search-box"><input data-q placeholder='Search by area, e.g. "Kilimani"' aria-label="Search venues"></label>
        <div class="filter-wrap">
          <button class="filter-chip" data-panel="price"><span data-label>Price</span><span class="chev">▾</span></button>
          <div class="panel" data-p="price" hidden>
            <div class="panel-row">
              <div class="field"><span class="field-label">Min KES/hr</span><input class="field-input" data-min type="number" min="0" step="1" placeholder="0"></div>
              <div class="field"><span class="field-label">Max KES/hr</span><input class="field-input" data-max type="number" min="0" step="1" placeholder="Any"></div>
            </div>
            <div class="panel-foot"><button class="panel-clear" data-clear="price">Clear</button><button class="panel-done" data-done>Done</button></div>
          </div>
        </div>
        <div class="filter-wrap">
          <button class="filter-chip" data-panel="amenities"><span data-label>Amenities</span><span class="chev">▾</span></button>
          <div class="panel" data-p="amenities" hidden>
            ${amenities.length ? `<div class="amenity-list">${amenities.map((a) => `<button class="amenity-row" data-amenity="${K.esc(a)}"><span class="checkbox"><span>✓</span></span>${K.esc(a)}</button>`).join('')}</div>` : '<p class="panel-note">No amenities listed yet.</p>'}
            <div class="panel-foot"><button class="panel-clear" data-clear="amenities">Clear</button><button class="panel-done" data-done>Done</button></div>
          </div>
        </div>
        <div class="filter-wrap">
          <button class="filter-chip" data-panel="date"><span data-label>Date &amp; time</span><span class="chev">▾</span></button>
          <div class="panel" data-p="date" hidden>
            <div class="date-grid">${dates.map((d) => `<button class="date-option" data-date="${d.date}">${d.label}</button>`).join('')}</div>
            <p class="panel-note">Shows venues with at least one open hour that day.</p>
            <div class="panel-foot"><button class="panel-clear" data-clear="date">Clear</button><button class="panel-done" data-done>Done</button></div>
          </div>
        </div>
      </div>
      <div class="sport-tabs">
        <button class="sport-tab active" data-sport="all">All</button>
        ${sports.map((s) => `<button class="sport-tab" data-sport="${s}">${K.sportIcon(s, 19)}${s}</button>`).join('')}
      </div>
      <div class="results-bar">
        <p class="results-text" data-results></p>
        <div class="filter-wrap">
          <button class="sort-text" data-panel="sort">Sort: <span data-sortlabel>Recommended</span> ▾</button>
          <div class="panel sort-panel" data-p="sort" hidden>
            ${Object.entries(SORT_LABEL).map(([k, l]) => `<button class="sort-option${k === 'recommended' ? ' active' : ''}" data-sort="${k}">${l}</button>`).join('')}
          </div>
        </div>
      </div>
      <p class="empty-text" data-empty hidden>No venues match your search.</p>
      <div class="venue-grid" data-grid></div>`;

    const $ = (sel) => root.querySelector(sel);

    function openOn(v, date) {
      const booked = K.bookedSlots(v.id);
      return K.hourSlots(v.opening_time, v.closing_time).some((h) => {
        const { start, end } = K.slotRange(date, h);
        return start.getTime() >= Date.now() && !K.overlaps(start, end, booked);
      });
    }

    function render() {
      const q = state.q.trim().toLowerCase();
      let list = venues.filter((v) => {
        if (state.sport !== 'all' && v.sport !== state.sport) return false;
        if (q && !v.name.toLowerCase().includes(q) && !v.location.toLowerCase().includes(q)) return false;
        if (state.min !== null && v.price_off_peak < state.min) return false;
        if (state.max !== null && v.price_off_peak > state.max) return false;
        if (state.amenities.length && !state.amenities.every((a) => v.amenities.includes(a))) return false;
        if (state.date && !openOn(v, state.date)) return false;
        return true;
      });
      if (state.sort === 'price_asc') list.sort((a, b) => a.price_off_peak - b.price_off_peak);
      if (state.sort === 'price_desc') list.sort((a, b) => b.price_off_peak - a.price_off_peak);
      $('[data-grid]').innerHTML = list.map((v) => card(v, opts.card, opts.link)).join('');
      $('[data-results]').textContent = `Showing ${list.length} of ${venues.length}`;
      $('[data-empty]').hidden = list.length > 0;

      const priceOn = state.min !== null || state.max !== null;
      const pc = $('[data-panel="price"]');
      pc.classList.toggle('active', priceOn);
      pc.querySelector('[data-label]').textContent = priceOn ? `KES ${state.min ?? '0'}–${state.max ?? '∞'}` : 'Price';
      const n = state.amenities.length;
      const ac = $('[data-panel="amenities"]');
      ac.classList.toggle('active', n > 0);
      ac.querySelector('[data-label]').textContent = n ? `${n} amenit${n === 1 ? 'y' : 'ies'}` : 'Amenities';
      const dc = $('[data-panel="date"]');
      dc.classList.toggle('active', Boolean(state.date));
      dc.querySelector('[data-label]').textContent = state.date ? dates.find((d) => d.date === state.date).label : 'Date & time';
    }

    const close = (except) => root.querySelectorAll('.panel').forEach((p) => p !== except && (p.hidden = true));
    document.addEventListener('click', (e) => {
      if (!root.contains(e.target)) return close();
      const opener = e.target.closest('[data-panel]');
      if (opener) {
        const p = root.querySelector(`[data-p="${opener.dataset.panel}"]`);
        close(p);
        p.hidden = !p.hidden;
        return;
      }
      if (!e.target.closest('.panel') || e.target.closest('[data-done]')) close();
      const tab = e.target.closest('[data-sport]');
      if (tab) {
        root.querySelectorAll('[data-sport]').forEach((t) => t.classList.toggle('active', t === tab));
        state.sport = tab.dataset.sport;
      }
      const am = e.target.closest('[data-amenity]');
      if (am) {
        am.classList.toggle('active');
        state.amenities = [...root.querySelectorAll('[data-amenity].active')].map((x) => x.dataset.amenity);
      }
      const d = e.target.closest('[data-date]');
      if (d) {
        state.date = state.date === d.dataset.date ? null : d.dataset.date;
        root.querySelectorAll('[data-date]').forEach((x) => x.classList.toggle('active', x.dataset.date === state.date));
      }
      const so = e.target.closest('[data-sort]');
      if (so) {
        state.sort = so.dataset.sort;
        root.querySelectorAll('[data-sort]').forEach((x) => x.classList.toggle('active', x === so));
        $('[data-sortlabel]').textContent = SORT_LABEL[state.sort];
        close();
      }
      const c = e.target.closest('[data-clear]');
      if (c) {
        if (c.dataset.clear === 'price') { $('[data-min]').value = ''; $('[data-max]').value = ''; state.min = state.max = null; }
        if (c.dataset.clear === 'amenities') { root.querySelectorAll('[data-amenity]').forEach((x) => x.classList.remove('active')); state.amenities = []; }
        if (c.dataset.clear === 'date') { root.querySelectorAll('[data-date]').forEach((x) => x.classList.remove('active')); state.date = null; }
      }
      render();
    });
    $('[data-q]').addEventListener('input', (e) => { state.q = e.target.value; render(); });
    root.addEventListener('input', (e) => {
      if (!e.target.matches('[data-min],[data-max]')) return;
      state.min = $('[data-min]').value ? Number($('[data-min]').value) : null;
      state.max = $('[data-max]').value ? Number($('[data-max]').value) : null;
      render();
    });
    render();
  }

  window.KBrowse = { mount };
})();

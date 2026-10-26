// Venue detail, shared by the public page (app/venues/[id].tsx) and the
// player booking page (app/player/explore/[id].tsx).
//   KVenue.mount('root', { mode: 'public' | 'player' })
// Reads ?id= (falls back to Test Turf) and, for players, ?open=1 (arrive
// pre-set to an open match session, like the Open Sessions "+ Session" flow).

(function () {
  const MAX_BOOKING_HOURS = 12; // backend/src/services/pricing.service.ts

  function mount(rootId, opts) {
    const root = document.getElementById(rootId);
    const venue = K.venue(K.param('id')) || K.venue('51616d44-7123-410f-8765-c4a439b7e018');
    const sc = K.sportContent(venue.sport);
    const dates = K.dateOptions();
    const booked = K.bookedSlots(venue.id);
    const rev = K.venueReviews(venue.id);
    const me = opts.mode === 'player' ? K.me('player') : null;
    document.title = `${venue.name} — ${venue.sport} in ${venue.location} | Kicko`;

    // the player's own past, played, still-unreviewed booking here
    const eligible = me && K.DB.bookings.find((b) => b.player_id === me.id && b.venue_id === venue.id && b.status === 'completed' && !K.DB.reviews.some((r) => r.booking_id === b.id));

    const st = {
      date: dates[0].date, hours: [],
      mode: 'solo', splitFormat: sc.pairFormats[0]?.key, partnerOpen: [],
      isOpen: false, format: sc.sessionFormats[0]?.key ?? null, stage: 'form', phone: '', error: '',
    };
    if (K.param('open') === '1' && sc.bookingMode === 'squad') { st.mode = 'split'; st.isOpen = true; }
    const resetPartners = () => {
      const f = sc.pairFormats.find((x) => x.key === st.splitFormat);
      st.partnerOpen = f ? Array(f.totalPlayers - 1).fill(false) : [];
    };
    resetPartners();

    root.innerHTML = `
      <div class="v-layout">
        <div class="v-main">
          <div class="gallery">
            <div class="gallery-main">${venue.photos[0] ? `<img src="${K.esc(venue.photos[0])}" alt="">` : ''}</div>
            <div class="gallery-side">
              <div class="gallery-cell">${venue.photos[1] ? `<img src="${K.esc(venue.photos[1])}" alt="">` : ''}</div>
              <div class="gallery-cell">${venue.photos[2] ? `<img src="${K.esc(venue.photos[2])}" alt="">` : ''}</div>
            </div>
          </div>
          <h1 class="v-name">${K.esc(venue.name)}</h1>
          <div class="v-meta">
            ${rev.count ? `<div class="meta-group">${K.stars(rev.average, 14)}<span class="meta-text">${rev.average} (${rev.count} review${rev.count === 1 ? '' : 's'})</span></div>` : ''}
            <span class="meta-text">${K.esc(venue.location)}</span>
            <div class="meta-group">${K.sportIcon(venue.sport, 14)}<span class="meta-text">${venue.sport}</span></div>
          </div>
          ${venue.amenities.length ? `<div class="amenities">${venue.amenities.map((a) => `<span class="amenity">${K.esc(a)}</span>`).join('')}</div>` : ''}
          <section class="v-section">
            <h2 class="v-section-title">Pick a date</h2>
            <div class="date-row" data-dates>${dates.map((d, i) => `<button class="date-chip${i === 0 ? ' active' : ''}" data-date="${d.date}">${d.label}</button>`).join('')}</div>
          </section>
          <section class="v-section">
            <h2 class="v-section-title">Available slots</h2>
            <div class="slots" data-slots></div>
            <p class="slots-note" data-slots-note></p>
          </section>
          <section class="v-section">
            <h2 class="v-section-title">Reviews</h2>
            ${eligible ? `
              <div class="review-form">
                <p class="review-form-label">You played here — leave a review</p>
                <div class="star-input" data-stars>${[1, 2, 3, 4, 5].map((n) => `<button data-star="${n}" class="on">★</button>`).join('')}</div>
                <textarea class="review-input" placeholder="How was it? (optional)"></textarea>
                <button class="pill-btn" data-post-review>Post review</button>
              </div>` : ''}
            ${rev.count ? `<div class="review-list">${rev.list.map((r) => `
              <div class="review">
                <p class="review-name">${K.esc(K.user(r.player_id)?.name ?? 'A player')}</p>
                <div class="stars">${K.stars(r.rating)}</div>
                ${r.comment ? `<p class="review-comment">${K.esc(r.comment)}</p>` : ''}
                <p class="review-date">${K.shortDate(K.date(r.created_at))}</p>
              </div>`).join('')}</div>` : '<p class="empty">No reviews yet — be the first to play and review this venue.</p>'}
          </section>
        </div>
        <aside class="booking-card" data-card></aside>
      </div>`;

    const $ = (s) => root.querySelector(s);

    function slotsHtml() {
      return K.hourSlots(venue.opening_time, venue.closing_time).map((h) => {
        const { start, end } = K.slotRange(st.date, h);
        const disabled = K.overlaps(start, end, booked) || start.getTime() < Date.now();
        const sel = st.hours.includes(h);
        const tag = opts.mode === 'player' ? 'button' : 'span';
        return `<${tag} class="slot${disabled ? ' taken' : ''}${sel ? ' selected' : ''}" data-hour="${h}"${disabled && tag === 'button' ? ' disabled' : ''}>${K.time(start)}</${tag}>`;
      }).join('');
    }

    function range() {
      if (!st.hours.length) return null;
      const s = [...st.hours].sort((a, b) => a - b);
      return { start: K.slotRange(st.date, s[0]).start, end: K.slotRange(st.date, s[s.length - 1]).end, n: s.length };
    }

    function formatPicker() {
      if (!sc.sessionFormats.length) return '';
      return `<p class="f-label">Game type</p><div class="format-list">${sc.sessionFormats.map((f) => `
        <button class="format-card${st.format === f.key ? ' active' : ''}" data-format="${f.key}">
          <span class="format-text"><span class="format-name">${f.label}</span><span class="format-desc">${f.description}</span></span>
          <span class="format-radio">${st.format === f.key ? '<span></span>' : ''}</span>
        </button>`).join('')}</div>`;
    }

    function cardHtml() {
      if (opts.mode === 'public') {
        return `<p class="card-title">Book this venue</p>
          <p class="price-line">${K.kes(venue.price_peak)} <span class="price-unit">/ hour</span></p>
          <p class="cta-note">Create a free Kicko account to book a slot, pay with M-Pesa, and manage your bookings.</p>
          <a class="book-btn" href="sign-up.html?role=player">Sign in to book</a>`;
      }
      const r = range();
      const hours = r ? r.n : 0;
      const subtotal = venue.price_peak * hours;
      const fee = K.serviceFee(subtotal);
      const err = st.error ? `<p class="form-err">${K.esc(st.error)}</p>` : '';
      const dis = !r ? ' disabled' : '';

      if (st.stage === 'stk') {
        return `<div class="stk"><p class="stk-icon">📱</p><p class="stk-title">STK push sent</p>
          <p class="stk-body">Check <strong>${K.esc(st.phone)}</strong> and enter your M-Pesa PIN to pay <strong>${K.kes(subtotal + fee)}</strong>.</p>
          <button class="link-btn" data-confirm>Simulate M-Pesa confirmation →</button></div>`;
      }
      if (st.stage === 'success') {
        return `<div class="stk"><p class="stk-icon">✅</p><p class="stk-title">Booking confirmed</p>
          <p class="stk-body">${K.kes(subtotal + fee)} paid via M-Pesa. ${K.esc(venue.name)}, ${r.start.toLocaleString('en-KE', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}.</p>
          <a class="book-btn" href="bookings.html">View my bookings</a></div>`;
      }

      let body = '';
      if (st.mode === 'solo') {
        body = `${formatPicker()}
          <p class="f-label">M-Pesa phone number</p>
          <input class="f-input" data-phone placeholder="+254 7XX XXX XXX" value="${K.esc(st.phone)}">
          <div class="breakdown">
            <div class="b-row"><span>Slot (${hours} hr${hours === 1 ? '' : 's'})</span><span>${K.kes(subtotal)}</span></div>
            <div class="b-row"><span>Booking fee</span><span>${K.kes(fee)}</span></div>
            <div class="b-row total"><span>Total</span><span>${K.kes(subtotal + fee)}</span></div>
          </div>${err}
          <button class="book-btn" data-submit="solo"${dis}>Continue to pay with M-Pesa</button>`;
      } else if (sc.bookingMode === 'pair') {
        const pf = sc.pairFormats.find((f) => f.key === st.splitFormat);
        const split = K.sessionSplit(subtotal, pf.totalPlayers);
        body = `<p class="f-label">Format</p>
          <div class="mode-toggle">${sc.pairFormats.map((f) => `<button class="mode-opt${f.key === st.splitFormat ? ' active' : ''}" data-split="${f.key}">${f.label}</button>`).join('')}</div>
          ${st.partnerOpen.map((open, i) => `
            <div class="slot-head"><p class="f-label">Player ${i + 2}</p><button class="toggle-link" data-partner="${i}">${open ? 'Name a player instead' : "I don't have one yet — leave it open"}</button></div>
            ${open ? '<p class="note">Open — any Kicko player can claim this spot from Open Sessions.</p>' : '<input class="f-input" placeholder="+254 7XX XXX XXX">'}`).join('')}
          <div class="breakdown">
            <div class="b-row"><span>Each player pays</span><span>${K.kes(split.perPersonShare)}</span></div>
            <div class="b-row total"><span>Total (${pf.totalPlayers} players)</span><span>${K.kes(split.totalTarget)}</span></div>
          </div>
          <p class="split-note">A named player needs a Kicko account already — they'll get a notification to accept and pay their own share. An open spot is listed under Open Sessions for anyone to claim.</p>${err}
          <button class="book-btn" data-submit="split"${dis}>Start booking — everyone pays their share</button>`;
      } else {
        body = `${formatPicker()}
          <p class="split-note">You'll invite two sides (${sc.sideNames.home} &amp; ${sc.sideNames.away}), and everyone pays their own share once the roster's set.</p>
          <div class="mode-toggle vis">
            <button class="mode-opt${!st.isOpen ? ' active' : ''}" data-vis="private">Private</button>
            <button class="mode-opt${st.isOpen ? ' active' : ''}" data-vis="open">Open</button>
          </div>
          <p class="note">${st.isOpen ? 'Listed under Open Sessions — any Kicko player can join a side directly, no invite needed.' : 'Invite-only — players join via a link or phone invite you send them.'}</p>${err}
          <button class="book-btn" data-submit="session"${dis}>Start a match session</button>`;
      }

      return `<p class="card-title">Book this venue</p>
        <p class="price-line">${K.kes(venue.price_peak)} <span class="price-unit">/ hour</span></p>
        <div class="mode-toggle">
          <button class="mode-opt${st.mode === 'solo' ? ' active' : ''}" data-mode="solo">Book solo</button>
          <button class="mode-opt${st.mode === 'split' ? ' active' : ''}" data-mode="split">Split with friends</button>
        </div>
        <p class="f-label">Date &amp; time</p>
        <div class="f-value">${!r ? 'Pick one or more slots on the left' : `${dates.find((d) => d.date === st.date).label}, ${K.time(r.start)} – ${K.time(r.end)} (${hours} hr${hours === 1 ? '' : 's'})`}</div>
        ${body}`;
    }

    function render() {
      $('[data-slots]').innerHTML = slotsHtml();
      const n = st.hours.length;
      $('[data-slots-note]').textContent = opts.mode === 'public' ? 'Sign in to book an open slot.' : n ? `${n} hour${n === 1 ? '' : 's'} selected — click an edge slot to extend, or a highlighted slot to shrink.` : '';
      $('[data-slots-note]').hidden = !$('[data-slots-note]').textContent;
      $('[data-card]').innerHTML = cardHtml();
    }

    // same contiguous-range rules as handleSlotPress in the app
    function pressSlot(h) {
      const p = [...st.hours].sort((a, b) => a - b);
      if (!p.length) return (st.hours = [h]);
      const min = p[0], max = p[p.length - 1];
      if (p.length === 1 && h === min) return (st.hours = []);
      if ((h === max + 1 || h === min - 1) && p.length >= MAX_BOOKING_HOURS) return;
      if (h === max + 1) return (st.hours = [...p, h]);
      if (h === min - 1) return (st.hours = [h, ...p]);
      if (h === max && p.length > 1) return (st.hours = p.filter((x) => x !== max));
      if (h === min && p.length > 1) return (st.hours = p.filter((x) => x !== min));
      st.hours = [h];
    }

    root.addEventListener('input', (e) => { if (e.target.matches('[data-phone]')) st.phone = e.target.value; });
    root.addEventListener('click', (e) => {
      const t = (s) => e.target.closest(s);
      let el;
      if ((el = t('[data-date]'))) { st.date = el.dataset.date; st.hours = []; root.querySelectorAll('[data-date]').forEach((c) => c.classList.toggle('active', c === el)); }
      else if ((el = t('button[data-hour]'))) pressSlot(Number(el.dataset.hour));
      else if ((el = t('[data-mode]'))) { st.mode = el.dataset.mode; st.error = ''; }
      else if ((el = t('[data-split]'))) { st.splitFormat = el.dataset.split; resetPartners(); }
      else if ((el = t('[data-partner]'))) st.partnerOpen[el.dataset.partner] = !st.partnerOpen[el.dataset.partner];
      else if ((el = t('[data-format]'))) st.format = el.dataset.format;
      else if ((el = t('[data-vis]'))) st.isOpen = el.dataset.vis === 'open';
      else if ((el = t('[data-submit]'))) {
        if (el.dataset.submit === 'solo') {
          if (!st.phone.trim()) st.error = 'Enter the phone number to receive the M-Pesa prompt on.';
          else { st.error = ''; st.stage = 'stk'; }
        }
        // demo: jump to the sample split booking / match session in the database
        if (el.dataset.submit === 'split') location.href = 'booking.html?id=b-1002';
        if (el.dataset.submit === 'session') location.href = 'session.html?id=s-202';
      } else if (t('[data-confirm]')) st.stage = 'success';
      else if ((el = t('[data-star]'))) { const n = Number(el.dataset.star); root.querySelectorAll('[data-star]').forEach((s) => s.classList.toggle('on', Number(s.dataset.star) <= n)); return; }
      else return;
      render();
    });
    render();
  }

  window.KVenue = { mount };
})();

// Owner venue form + live preview, shared by Add venue (app/owner/venues/new.tsx)
// and Edit venue (app/owner/venues/[id]/edit.tsx). Same fields as
// src/components/owner/VenueForm.tsx, VenuePhotoGallery.tsx, VenuePreviewCard.tsx.
//   KVenueForm.mount('root', { venue: <venue or null> })

(function () {
  const SPORTS = ['football', 'basketball', 'tennis', 'padel', 'volleyball', 'rugby'];
  const PAYOUT_TYPES = [['phone', 'Personal number'], ['paybill', 'Paybill'], ['till', 'Till number']];
  const PAYOUT_LABEL = { phone: 'M-Pesa · Personal number', paybill: 'M-Pesa · Paybill', till: 'M-Pesa · Till number' };
  const AMENITIES = ['Floodlit', 'Parking', 'Changing rooms', 'Water refill', 'Artificial turf', 'Seating', 'Showers', 'Equipment rental', 'WiFi', 'First aid kit', 'Scoreboard', 'Kiosk / snacks'];
  const STATUS = { pending: 'Pending review', verified: 'Verified', suspended: 'Suspended' };
  const TONE = { pending: ['rgba(30,33,38,0.55)', '#fff'], verified: ['rgba(60,122,92,0.85)', '#fff'], suspended: ['rgba(196,69,63,0.85)', '#fff'] };
  const CHECKLIST = [
    'New listings are reviewed before they go live.',
    'Add photos — listings with photos get more attention.',
    "Can't add photos yourself? Once submitted, ask admin to add them for KES 500 from Edit venue.",
    "You can edit pricing and amenities anytime after it's live.",
  ];

  function mount(rootId, { venue }) {
    const root = document.getElementById(rootId);
    const editing = Boolean(venue);
    const f = venue
      ? { name: venue.name, location: venue.location, sport: venue.sport, peak: String(venue.price_peak), off: String(venue.price_off_peak), open: venue.opening_time.slice(0, 5), close: venue.closing_time.slice(0, 5), amenities: [...venue.amenities], photos: [...venue.photos], payoutType: venue.payout_type, payoutNumber: venue.payout_number || '', payoutRef: venue.payout_account_ref || '' }
      : { name: '', location: '', sport: null, peak: '', off: '', open: '06:00', close: '22:00', amenities: [], photos: [], payoutType: null, payoutNumber: '', payoutRef: '' };
    const st = { saved: false, submitted: false, error: '', confirmDelete: false, assist: venue?.photo_assist_requested_at ? 'done' : 'idle' };

    const gallery = () => `<div class="vf-gallery">${[0, 1, 2, 3, 4].map((i) => {
      const url = f.photos[i];
      if (url) return `<div class="vf-tile${i === 0 ? ' cover' : ''}" style="background-image:url('${K.esc(url)}')">${i === 0 ? '<span class="vf-cover">Cover</span>' : ''}<button class="vf-x" data-rmphoto="${i}" aria-label="Remove photo">✕</button></div>`;
      return `<div class="vf-tile${i === 0 ? ' cover' : ''}" data-addphoto><span class="vf-add">${i === 0 ? '📷 Add cover photo' : '+'}</span></div>`;
    }).join('')}</div><p class="vf-hint">${f.photos.length}/5 photos · the first is your cover photo.</p>`;

    const preview = () => {
      const s = venue ? venue.status : 'pending';
      return `<div class="vp-card">
        <div class="vp-thumb">${f.photos[0] ? `<img src="${K.esc(f.photos[0])}" alt="">` : f.amenities[0] ? `<span class="vp-badge">${K.esc(f.amenities[0])}</span>` : ''}</div>
        <div class="vp-body">
          <p class="vp-name">${K.esc(f.name.trim() || 'Untitled venue')}</p>
          <p class="vp-mgr">🔑 You'll run this venue</p>
          <div class="vp-meta">${f.sport ? K.sportIcon(f.sport, 13) : ''}${f.sport ? K.cap(f.sport) : 'Sport'} · ${K.esc(f.location.trim() || 'Location')}</div>
          <div class="vp-foot"><span class="vp-price">${f.peak ? `From KES ${f.off || f.peak}/hr` : 'Set a rate'}</span><span class="vp-status" style="background:${TONE[s][0]};color:${TONE[s][1]}">${STATUS[s]}</span></div>
        </div></div>`;
    };

    function form() {
      return `<div class="vf">
        <div class="vf-field"><p class="field-label">Photos</p>${gallery()}</div>
        <div class="field"><label class="field-label">Venue name</label><input class="input" data-k="name" placeholder="Parklands Turf" value="${K.esc(f.name)}"></div>
        <div class="field"><label class="field-label">Location</label><input class="input" data-k="location" placeholder="Parklands, Nairobi" value="${K.esc(f.location)}"></div>
        <div class="vf-field"><p class="field-label">Sport</p><div class="vf-chips">${SPORTS.map((s) => `<button class="vf-chip${f.sport === s ? ' active' : ''}" data-sport="${s}">${K.sportIcon(s, 20)}${K.cap(s)}</button>`).join('')}</div></div>
        <div class="vf-row">
          <div class="field"><label class="field-label">Peak rate (KES/hr)</label><input class="input" type="number" data-k="peak" placeholder="2000" value="${K.esc(f.peak)}"></div>
          <div class="field"><label class="field-label">Off-peak rate (KES/hr)</label><input class="input" type="number" data-k="off" placeholder="1600" value="${K.esc(f.off)}"></div>
        </div>
        <div class="vf-row">
          <div class="field"><label class="field-label">Opening time</label><input class="input" type="time" data-k="open" value="${f.open}"></div>
          <div class="field"><label class="field-label">Closing time</label><input class="input" type="time" data-k="close" value="${f.close}"></div>
        </div>
        <div class="vf-field"><p class="field-label">Payout details</p>
          <p class="vf-help">How you get paid for bookings at this venue. Mobile money only for now — you can add or change this anytime from Edit venue.</p>
          <div class="vf-chips">${PAYOUT_TYPES.map(([t, l]) => `<button class="vf-chip${f.payoutType === t ? ' active' : ''}" data-payout="${t}">${l}</button>`).join('')}${f.payoutType ? '<button class="vf-chip" data-payout="">Clear</button>' : ''}</div>
          ${f.payoutType ? `<div class="vf-payout">
            <div class="field"><label class="field-label">${f.payoutType === 'phone' ? 'M-Pesa number' : f.payoutType === 'paybill' ? 'Paybill number' : 'Till number'}</label><input class="input" data-k="payoutNumber" placeholder="${f.payoutType === 'phone' ? '+254712345678' : '123456'}" value="${K.esc(f.payoutNumber)}"></div>
            ${f.payoutType === 'paybill' ? `<div class="field"><label class="field-label">Account number / reference</label><input class="input" data-k="payoutRef" placeholder="e.g. venue name or account ref" value="${K.esc(f.payoutRef)}"></div>` : ''}
          </div>` : ''}
        </div>
        <div class="vf-field"><p class="field-label">Amenities</p><div class="vf-amen">${AMENITIES.map((a) => `<button class="vf-am${f.amenities.includes(a) ? ' on' : ''}" data-amen="${K.esc(a)}"><span class="vf-box">${f.amenities.includes(a) ? '✓' : ''}</span>${a}</button>`).join('')}</div></div>
        ${st.error ? `<p class="form-error">${st.error}</p>` : ''}
        <button class="btn-block" data-submit>${editing ? 'Save changes' : 'Submit for review'}</button>
      </div>`;
    }

    function side() {
      let html = `<p class="vf-sec">Preview</p><div data-preview>${preview()}</div>
        <p class="vf-note">${editing ? 'This is roughly how your listing appears to players right now.' : "This is roughly how your listing will appear to players once it's live."}</p>`;
      if (!editing) {
        return html + `<p class="vf-sec" style="margin-top:32px">Before you submit</p><div class="vf-check">${CHECKLIST.map((c) => `<div class="vf-check-row"><span>•</span><p>${c}</p></div>`).join('')}</div>`;
      }
      const assist = st.assist === 'done'
        ? '<p class="pa-done">✓ Photo help requested</p><p class="pa-body">Our team will add photos to this venue shortly.</p>'
        : st.assist === 'form'
          ? '<p class="pa-t">Ask admin to add photos</p><p class="pa-body">KES 500 · you\'ll get an M-Pesa prompt on the number below.</p><input class="pa-input" placeholder="0712345678"><div class="pa-row"><button class="pa-pay" data-assist="stk">Pay KES 500</button><button class="pa-cancel" data-assist="idle">Cancel</button></div>'
          : st.assist === 'stk'
            ? '<p class="pa-t">Check your phone</p><p class="pa-body">Enter your M-Pesa PIN to pay KES 500.</p><button class="link-btn" style="margin-top:10px" data-assist="done">Simulate M-Pesa confirmation →</button>'
            : '<p class="pa-t">Can\'t add photos yourself?</p><p class="pa-body">Pay a flat KES 500 and our team will add photos to this venue for you.</p><button class="pa-link" data-assist="form">Ask admin to add photos →</button>';
      html += `<div class="pa-card" style="margin-top:20px">${assist}</div>
        <p class="vf-sec" style="margin-top:32px">Payout</p>
        <div class="payout-card">${venue.payout_type ? `<span class="p-dot"></span><div style="flex:1"><p class="p-l">${PAYOUT_LABEL[venue.payout_type]}</p><p class="p-v">${K.esc(venue.payout_number)}</p></div>` : '<span class="p-dot off"></span><p class="p-empty">No payout method set — bookings will pile up unpaid until you add one below.</p>'}</div>
        <p class="vf-sec" style="margin-top:32px">Danger zone</p>
        <div class="danger-card">${st.confirmDelete
          ? `<p class="dz-text">Delete "${K.esc(venue.name)}" permanently? This can't be undone.</p><div class="dz-actions"><button class="dz-del">Yes, delete</button><button class="pa-cancel" data-del="0">Cancel</button></div>`
          : '<button class="dz-link" data-del="1">Delete this venue</button>'}</div>`;
      return html;
    }

    function render() {
      if (st.submitted) {
        root.innerHTML = `<div class="vf-success"><p class="vf-s-icon">✅</p><p class="vf-s-title">Submitted for review</p><p class="vf-s-body">Thanks — new listings are typically reviewed within a day. You'll be notified once it's live.</p><a class="btn-solid" href="venues.html">Back to My Venues</a></div>`;
        return;
      }
      root.innerHTML = `${st.saved ? '<div class="saved-banner">✓ Saved</div>' : ''}<div class="vf-cols"><div class="vf-form-col">${form()}</div><div class="vf-side-col">${side()}</div></div>`;
    }

    root.addEventListener('input', (e) => {
      const k = e.target.dataset.k;
      if (!k) return;
      f[k] = e.target.value;
      root.querySelector('[data-preview]').innerHTML = preview();
    });
    root.addEventListener('click', (e) => {
      const t = (q) => e.target.closest(q);
      let el;
      if ((el = t('[data-sport]'))) f.sport = el.dataset.sport;
      else if ((el = t('[data-payout]'))) { f.payoutType = el.dataset.payout || null; if (!f.payoutType) { f.payoutNumber = ''; f.payoutRef = ''; } }
      else if ((el = t('[data-amen]'))) { const a = el.dataset.amen; f.amenities = f.amenities.includes(a) ? f.amenities.filter((x) => x !== a) : [...f.amenities, a]; }
      else if ((el = t('[data-rmphoto]'))) f.photos.splice(Number(el.dataset.rmphoto), 1);
      else if (t('[data-addphoto]')) { if (f.photos.length < 5) f.photos.push(`https://picsum.photos/seed/kicko${f.photos.length + 1}/800/500`); }
      else if ((el = t('[data-assist]'))) st.assist = el.dataset.assist;
      else if ((el = t('[data-del]'))) st.confirmDelete = el.dataset.del === '1';
      else if (t('[data-submit]')) {
        const ok = f.name.trim() && f.location.trim() && f.sport && Number(f.peak) > 0 && Number(f.off) > 0 && (!f.payoutType || f.payoutNumber.trim());
        if (!ok) st.error = 'Fill in the venue name, location, sport, and a valid price per hour.';
        else { st.error = ''; if (editing) st.saved = true; else st.submitted = true; }
      } else return;
      render();
    });
    render();
  }

  window.KVenueForm = { mount };
})();

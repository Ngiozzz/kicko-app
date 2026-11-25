/* Day board for owners and managers. Needs kit.js. */
(function () {
  const KB = (window.KB = {});
  const ROW = 48;
  const cls = (b) => b.walkIn ? 'walk' : b.codeState === 'entered' ? 'done' : b.codeState === 'shown' ? 'code' : ['hold', 'no_code', 'reported'].includes(b.codeState) ? 'hold' : '';
  const stLabel = (b) => b.walkIn ? 'Walk-in · cash' : (K.codeLabel[b.codeState] || ['', ''])[0];

  KB.board = (el, v, day, opts = {}) => {
    const from = opts.from || +v.open.slice(0, 2), to = v.close === '00:00' ? 24 : +v.close.slice(0, 2);
    const hours = []; for (let h = from; h < to; h++) hours.push(h);
    const list = K.D.bookings.filter((b) => b.venue === v.id && b.day === day && b.status !== 'cancelled');
    const blocked = day === 1 ? [{ pitch: v.pitches[0].id, at: '07:00', hours: 2, reason: 'Turf brushing' }] : [];
    const top = (at) => { const [h, m] = at.split(':').map(Number); return (h - from + m / 60) * ROW; };
    const now = new Date(), nowTop = (now.getHours() - from + now.getMinutes() / 60) * ROW;
    el.innerHTML = `<div class="board" style="--cols:${v.pitches.length};--row:${ROW}px">
      <div class="bh"></div>${v.pitches.map((p) => `<div class="bh">${p.name}</div>`).join('')}
      <div class="hours">${hours.map((h) => `<div class="hr-l">${String(h).padStart(2, '0')}:00</div>`).join('')}</div>
      ${v.pitches.map((p) => `<div class="col">${hours.map((h) => `<div class="cell free" data-p="${p.id}" data-h="${h}"></div>`).join('')}
        ${list.filter((b) => b.pitch === p.id && +b.at.slice(0, 2) >= from).map((b) => `<button class="blk ${cls(b)}" data-id="${b.id}" style="top:${top(b.at) + 3}px;height:${b.hours * ROW - 6}px">
          <b>${b.at}–${K.endAt(b.at, b.hours)}</b><span>${b.walkIn || K.name(b.by)}</span><span class="st">${stLabel(b)}</span></button>`).join('')}
        ${blocked.filter((x) => x.pitch === p.id).map((x) => `<div class="blk blocked" style="top:${top(x.at) + 3}px;height:${x.hours * ROW - 6}px"><b>${x.at}–${K.endAt(x.at, x.hours)}</b><span>Blocked · ${x.reason}</span></div>`).join('')}
        ${day === 0 && nowTop > 0 && nowTop < hours.length * ROW ? `<div class="now" style="top:${nowTop}px"></div>` : ''}</div>`).join('')}
    </div>
    <div class="legend"><span><i style="background:var(--accent)"></i>Code ready, enter it at the gate</span><span><i style="background:var(--good)"></i>Code entered</span><span><i style="background:var(--warn)"></i>Hold or review</span><span><i style="background:var(--ink)"></i>Upcoming</span><span><i style="background:var(--muted)"></i>Walk-in</span></div>`;
    el.querySelector('.board').addEventListener('click', (e) => {
      const blk = e.target.closest('.blk[data-id]'); if (blk) return KB.detail(blk.dataset.id, opts.role || 'owner');
      const c = e.target.closest('.cell.free'); if (c) KB.walkIn(c.dataset.p, String(c.dataset.h).padStart(2, '0') + ':00');
    });
  };

  KB.detail = (id, role) => {
    const b = K.booking(id), v = K.venue(b.venue), p = K.pitchOf(v, b.pitch), u = b.by ? K.user(b.by) : null;
    const [lab, c] = b.walkIn ? ['Walk-in, paid at the gate', 's-muted'] : K.codeLabel[b.codeState] || ['', ''];
    K.modal(`<p class="over">${b.id} · ${p.name}</p><h2 style="font:600 30px/1 var(--cond)" class="mt4">${b.at}–${K.endAt(b.at, b.hours)} · ${K.dlabel(b.day)}</h2>
      <div class="mt16"><div class="kv"><span class="k">Booked by</span><span class="v">${b.walkIn || u.name}</span></div>
      ${u ? `<div class="kv"><span class="k">Phone</span><span class="v">${u.phone}</span></div>` : ''}
      <div class="kv"><span class="k">Type</span><span class="v">${b.walkIn ? 'Walk-in' : b.type === 'solo' ? 'One payer' : b.type === 'split' ? 'Squad split' : 'Open game'}</span></div>
      <div class="kv"><span class="k">Pitch money</span><span class="v">${K.kes(K.sub(b))}</span></div>
      <div class="kv"><span class="k">Match code</span><span class="v"><span class="status ${c}">${lab}</span></span></div></div>
      ${b.codeState === 'shown' ? `<a class="btn btn-primary btn-block mt16" href="code.html">${K.icon('key', 'sm')}Enter match code</a>` : ''}
      ${b.codeState === 'hold' ? `<div class="note note-warn mt16">${K.icon('hourglass')}<span>Code entered at 17:03. Players can report a problem until 17:33, then ${K.kes(K.sub(b))} is sent to you</span></div>` : ''}
      <div class="row-flex mt12">${u ? `<a class="btn btn-ghost btn-sm grow" href="tel:${u.phone}">${K.icon('phone', 'sm')}Call</a>` : ''}${role === 'owner' && b.day >= 0 ? `<button class="btn btn-ghost btn-sm grow" data-close data-toast="Player asked to move the booking">Ask to move</button>` : ''}<button class="btn btn-quiet btn-sm" data-close>Close</button></div>`);
  };

  KB.walkIn = (pid, at) => {
    const v = K.D.venues[0];
    K.modal(`<h2>Add a walk-in</h2><p class="small soft mt4">Someone paying at the gate. It blocks the slot so nobody books it online</p>
      <div class="form-grid mt16"><label class="field"><span class="label">Pitch</span><select class="select">${v.pitches.map((p) => `<option${p.id === pid ? ' selected' : ''}>${p.name}</option>`).join('')}</select></label>
      <label class="field"><span class="label">Kick-off</span><input class="input num" value="${at || '21:00'}"></label>
      <label class="field"><span class="label">How long</span><select class="select"><option>1 hour</option><option>1½ hours</option><option>2 hours</option></select></label>
      <label class="field"><span class="label">Paid</span><div class="input-pre"><span>KES</span><input class="input num" value="${K.n(v.peak)}"></div></label>
      <label class="field span"><span class="label">Name <span class="muted" style="font-weight:400">· optional</span></span><input class="input" placeholder="Who's playing"></label></div>
      <div class="row-flex mt16"><button class="btn btn-dark grow" data-close data-toast="Walk-in added">Add walk-in</button><button class="btn btn-ghost" data-close>Cancel</button></div>`);
  };
  KB.block = () => {
    const v = K.D.venues[0];
    K.modal(`<h2>Block time</h2><p class="small soft mt4">Close a pitch for maintenance or a private event. Nobody can book it</p>
      <div class="form-grid mt16"><label class="field"><span class="label">Pitch</span><select class="select"><option>All pitches</option>${v.pitches.map((p) => `<option>${p.name}</option>`).join('')}</select></label>
      <label class="field"><span class="label">Day</span><select class="select">${[0, 1, 2, 3].map((d) => `<option>${K.dlabel(d)}</option>`).join('')}</select></label>
      <label class="field"><span class="label">From</span><input class="input num" value="07:00"></label><label class="field"><span class="label">To</span><input class="input num" value="09:00"></label>
      <label class="field span"><span class="label">Reason</span><input class="input" value="Turf brushing"></label></div>
      <div class="row-flex mt16"><button class="btn btn-dark grow" data-close data-toast="Time blocked">Block</button><button class="btn btn-ghost" data-close>Cancel</button></div>`);
  };
})();

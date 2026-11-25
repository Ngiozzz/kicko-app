"""Adds the three sport-icon loading screens to kicko-motion.html (run once)."""
import os, re, subprocess, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
p = os.path.join(HERE, "kicko-motion.html")
s = open(p, encoding="utf-8").read()
if 'data-loader="wave"' in s:
    raise SystemExit("already added")

ICONS = {
    "football": '<circle cx="12" cy="12" r="9"/><polygon class="fill" points="12.00 8.70 15.14 10.98 13.94 14.67 10.06 14.67 8.86 10.98"/><path d="M12 8.7V3"/><path d="M15.14 10.98 20.56 9.22"/><path d="M13.94 14.67 17.29 19.28"/><path d="M10.06 14.67 6.71 19.28"/><path d="M8.86 10.98 3.44 9.22"/>',
    "padel": '<circle cx="14.5" cy="10" r="6.2"/><path d="M10.1 14.4 7.6 16.9"/><rect x="3.1" y="17.3" width="5.6" height="2.8" rx="1.4" transform="rotate(-45 5.9 18.7)"/><circle class="dot" cx="12.2" cy="7.6" r="0.75"/><circle class="dot" cx="15.2" cy="7.2" r="0.75"/><circle class="dot" cx="17.2" cy="9.6" r="0.75"/><circle class="dot" cx="13.3" cy="10.4" r="0.75"/><circle class="dot" cx="16.2" cy="12.4" r="0.75"/><circle class="dot" cx="13.8" cy="13.4" r="0.75"/>',
    "tennis": '<circle cx="12" cy="12" r="9"/><path d="M5.64 5.64c2.9 3.4 2.9 9.3 0 12.72"/><path d="M18.36 5.64c-2.9 3.4-2.9 9.3 0 12.72"/>',
    "basketball": '<circle cx="12" cy="12" r="9"/><path d="M12 3v18"/><path d="M3 12h18"/><path d="M5.64 5.64c2.7 3.3 2.7 9.4 0 12.72"/><path d="M18.36 5.64c-2.7 3.3-2.7 9.4 0 12.72"/>',
    "rugby": '<ellipse cx="12" cy="12" rx="9.6" ry="5.4" transform="rotate(-45 12 12)"/><path d="M9.2 14.8 14.8 9.2"/><path d="M9.75 12.55l1.7 1.7"/><path d="M11.15 11.15l1.7 1.7"/><path d="M12.55 9.75l1.7 1.7"/>',
    "volleyball": '<circle cx="12" cy="12" r="9"/><path d="M12 12c0-4.4-1.6-7.3-4-8.3"/><path d="M12 12c3.8-2.2 7.1-2.1 8.9-.6"/><path d="M12 12c-3.8 2.2-5.5 5-5.3 7.8"/><path d="M8 3.7c3.6 2.3 6.8 2.6 9.3 1"/>',
}
ORDER = ["football", "padel", "tennis", "basketball", "rugby", "volleyball"]

def ic(k):
    return f'<svg class="si" viewBox="0 0 24 24" aria-hidden="true">{ICONS[k]}</svg>'

wave = "".join(ic(k) for k in ORDER)
carousel = "".join(f'<svg class="si car" data-i="{i}" viewBox="0 0 24 24" aria-hidden="true">{ICONS[k]}</svg>' for i, k in enumerate(ORDER))
dots = "".join("<i></i>" for _ in ORDER)

CSS = """
/* Loading screens */
.loaders { display: grid; gap: 16px; }
.loaders h2.sec { font-size: 24px; }
.si { fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
.si .fill, .si .dot { fill: currentColor; stroke: none; }
.ld { display: grid; justify-items: center; gap: 18px; text-align: center; }
.ld .word { font: 600 22px var(--serif); } .ld .word span { color: var(--brass); }
.ld .msg { font-size: 13px; color: var(--soft); min-height: 20px; }
.lstage { height: 260px; }
.wave { display: flex; gap: 14px; color: var(--soft); }
.wave .si { width: 34px; height: 34px; animation: wave 1800ms var(--ease) infinite; }
.wave .si:nth-child(2) { animation-delay: 120ms } .wave .si:nth-child(3) { animation-delay: 240ms } .wave .si:nth-child(4) { animation-delay: 360ms } .wave .si:nth-child(5) { animation-delay: 480ms } .wave .si:nth-child(6) { animation-delay: 600ms }
@keyframes wave { 0%, 45%, 100% { transform: none; color: var(--soft) } 18% { transform: translateY(-14px) rotate(-8deg); color: var(--brass) } 30% { transform: translateY(0) } }
.carwrap { position: relative; width: 72px; height: 72px; color: var(--brass); }
.car { position: absolute; inset: 0; width: 72px; height: 72px; opacity: 0; stroke-width: 1.5; }
.car.on { opacity: 1; }
.car.on :not(.fill):not(.dot) { stroke-dasharray: 1; animation: draw 700ms var(--ease) both; }
.car.on .fill, .car.on .dot { opacity: 0; animation: show 300ms var(--ease) 500ms both; }
.car.out { opacity: 0; transition: opacity 250ms var(--ease); }
.cardots { display: flex; gap: 6px; } .cardots i { width: 6px; height: 6px; border-radius: 50%; background: var(--raised); transition: background-color 200ms var(--ease); } .cardots i.on { background: var(--brass); }
.roll { position: relative; width: 260px; height: 90px; }
.roll .line { position: absolute; left: 0; right: 0; bottom: 18px; height: 2px; background: var(--raised); border-radius: 1px; }
.roll .cc { position: absolute; left: 50%; bottom: 19px; width: 70px; height: 35px; margin-left: -35px; border: 2px solid var(--raised); border-bottom: 0; border-radius: 70px 70px 0 0; }
.roll .ballw { position: absolute; left: 0; bottom: 20px; width: 44px; height: 44px; color: var(--brass); animation: travel 2600ms cubic-bezier(.45,0,.55,1) infinite alternate; }
.roll .ballw .si { width: 44px; height: 44px; animation: spin 2600ms cubic-bezier(.45,0,.55,1) infinite alternate; }
.roll .shadow { position: absolute; left: 6px; bottom: 14px; width: 32px; height: 6px; border-radius: 50%; background: rgba(0,0,0,.18); animation: travel 2600ms cubic-bezier(.45,0,.55,1) infinite alternate; }
@keyframes travel { from { transform: translateX(0) } to { transform: translateX(216px) } }
@keyframes spin { from { transform: rotate(0) } to { transform: rotate(540deg) } }
.full { height: 32px; padding: 0 12px; border-radius: 8px; border: 0; cursor: pointer; background: var(--brass); color: var(--on-brass); font: 600 13px var(--sans); }
.overlay { position: fixed; inset: 0; z-index: 50; background: var(--bg); display: grid; place-items: center; transition: opacity 400ms var(--ease); }
.overlay.gone { opacity: 0; pointer-events: none; }
.overlay .ld { transform: scale(1.25); }
.fakepage { position: fixed; inset: 0; z-index: 49; background: var(--bg); padding-block: 40px; padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); display: grid; align-content: start; gap: 12px; justify-items: center; }
.fakepage .cards { width: min(420px, 100%); }
.fakepage h3 { font: 600 26px var(--serif); margin: 0 0 6px; }
@media (prefers-reduced-motion: reduce) { .car[data-i="0"] { opacity: 1 } }
"""

HTML = f"""
  <section class="loaders">
    <header><h2 class="sec">Loading screens</h2><p class="lead">What people see while a page is loading, built from your new sport icons. These repeat, but only while something is loading. Tap "Watch it full screen" to see one play the way it would before a page appears.</p></header>
    <div class="grid">
      <article class="card" data-loader="wave">
        <div class="stage lstage"><div class="ld"><div class="wave">{wave}</div><div class="word">Kick<span>o</span></div><div class="msg">Finding pitches in Syokimau</div></div></div>
        <div class="info"><span class="where">App start and page loads</span><h2>Stadium wave</h2><p>The six sports rise and turn brass one after another, like a crowd doing the wave. Clearly sporty, and calm enough to watch for a few seconds.</p><div class="row"><span class="why">My pick</span><button class="full" type="button">Watch it full screen</button></div></div>
      </article>
      <article class="card" data-loader="carousel">
        <div class="stage lstage"><div class="ld"><div class="carwrap">{carousel}</div><div class="cardots">{dots}</div><div class="msg">Football</div></div></div>
        <div class="info"><span class="where">App start</span><h2>Sport carousel</h2><p>Each sport draws itself in brass, holds for a moment, then the next one draws. Shows everything Kicko covers while you wait.</p><div class="row"><span class="why">Elegant</span><button class="full" type="button">Watch it full screen</button></div></div>
      </article>
      <article class="card" data-loader="roll">
        <div class="stage lstage"><div class="ld"><div class="roll"><div class="cc"></div><div class="line"></div><div class="shadow"></div><div class="ballw">{ic('football')}</div></div><div class="word">Kick<span>o</span></div><div class="msg">Loading your bookings</div></div></div>
        <div class="info"><span class="where">Inside the app, between pages</span><h2>Rolling ball</h2><p>The football rolls back and forth along the halfway line. On a padel or tennis page it could be that sport's ball instead.</p><div class="row"><span class="why">Simplest</span><button class="full" type="button">Watch it full screen</button></div></div>
      </article>
    </div>
  </section>
"""

JS = """
  // Sport carousel loader
  const SPORTS = ['Football', 'Padel', 'Tennis', 'Basketball', 'Rugby', 'Volleyball'];
  document.querySelectorAll('.car :not(.fill):not(.dot)').forEach(el => el.setAttribute('pathLength', '1'));
  function runCarousel(root) {
    if (reduce) return null;
    const cars = root.querySelectorAll('.car'), dts = root.querySelectorAll('.cardots i'), msg = root.querySelector('.msg');
    let i = 0;
    const step = () => {
      const prev = (i + cars.length - 1) % cars.length;
      cars.forEach((c, k) => { c.classList.remove('on'); c.classList.toggle('out', k === prev); });
      void cars[i].getBoundingClientRect();
      cars[i].classList.remove('out'); cars[i].classList.add('on');
      dts.forEach((d, k) => d.classList.toggle('on', k === i));
      if (msg) msg.textContent = SPORTS[i];
      i = (i + 1) % cars.length;
    };
    step();
    return setInterval(step, 1200);
  }
  runCarousel(document.querySelector('[data-loader="carousel"]'));

  // Full-screen preview: the loader plays, then a page arrives
  document.querySelectorAll('[data-loader] .full').forEach(btn => btn.addEventListener('click', () => {
    const card = btn.closest('[data-loader]');
    const page = document.createElement('div');
    page.className = 'fakepage';
    page.innerHTML = '<h3>Tonight in Syokimau</h3><div class="cards play"><div><i></i>Twin Turf, Pitch A<em>19:00</em></div><div><i></i>Triple 7, Pitch 2<em>20:00</em></div><div><i></i>Destiny 11-aside<em>16:00</em></div><div><i></i>Twin Turf, Pitch B<em>21:00</em></div></div><button class="replay" type="button">Close</button>';
    const ov = document.createElement('div');
    ov.className = 'overlay';
    ov.appendChild(card.querySelector('.ld').cloneNode(true));
    document.body.append(page, ov);
    let t = null;
    if (card.dataset.loader === 'carousel') { ov.querySelectorAll('.car').forEach(c => c.classList.remove('on', 'out')); t = runCarousel(ov); }
    setTimeout(() => { ov.classList.add('gone'); if (t) clearInterval(t); setTimeout(() => ov.remove(), 450); }, 3600);
    page.querySelector('.replay').addEventListener('click', () => { page.remove(); ov.remove(); });
  }));
"""

anchor_css = "@media (prefers-reduced-motion: reduce) { *, *::before"
anchor_html = "\n</div>\n\n<script>"
anchor_js = "\n})();\n</script>"
for a in (anchor_css, anchor_html, anchor_js):
    assert a in s, a
s = s.replace(anchor_css, CSS + "\n" + anchor_css, 1)
s = s.replace(anchor_html, HTML + anchor_html, 1)
s = s.replace(anchor_js, JS + anchor_js, 1)
open(p, "w", encoding="utf-8").write(s)

j = re.findall(r"<script>(.*?)</script>", s, re.S)[-1]
t = tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8")
t.write(j); t.close()
r = subprocess.run(["node", "--check", t.name], capture_output=True, text=True)
os.unlink(t.name)
print("js ok" if r.returncode == 0 else r.stderr)

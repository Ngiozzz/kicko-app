/* Auth page shell: a pitch on the left, the form on the right. Needs kit.js. */
(function () {
  const KA = (window.KA = {});
  KA.shell = (title, sub) => {
    document.getElementById('app').innerHTML = `
      <aside class="auth-side">${K.pitch({ size: '7-a-side', dots: K.lineup(7, 7, 7) })}
        <div class="cap"><p style="font:600 48px/1 var(--cond)">${title}</p><p class="mt8" style="opacity:.9;max-width:32ch">${sub}</p></div></aside>
      <main class="auth-main"><div class="auth-box"><div style="margin-bottom:40px">${K.logo('index.html')}</div><div id="box"></div></div></main>`;
  };
})();

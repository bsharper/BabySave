/* Baby Steps Scrolling Mode
 * A joke. Scroll the page by alternating left/right mouse clicks
 * with slow, deliberate mouse movement — just like walking in the game.
 * Moving too fast causes a fall and scrolls you back.
 */
(function () {
  'use strict';

  const CFG = {
    speedLimit:      300,  // px/s — above this, wobble builds
    instantFall:     700,  // px/s — above this, instant fall
    scrollRatio:     1.8,  // scroll px per mouse px dragged
    wobblePerSpeed:  0.12, // wobble per px/s over limit, per frame
    wobbleDecay:     0.88, // wobble multiplied by this each tick
    wobbleFall:      100,  // wobble level that triggers a fall
    wrongClickPenalty: 45, // wobble added for clicking wrong foot
    fallDuration:    1000, // ms for scroll-back animation
    recoverDelay:    700,  // ms of lock-out after a fall
  };

  // ── State ──────────────────────────────────────────────────────────────

  let enabled       = false;
  let nextFoot      = 'left';   // which click is required next
  let isStepping    = false;    // mouse button currently held for a step
  let stepFoot      = null;     // which foot is mid-step
  let scrollY       = 0;        // our managed scroll position
  let confirmedY    = 0;        // scroll after last completed step (fall target)
  let prevMouseX    = 0;
  let prevMouseY    = 0;
  let prevMouseTime = 0;
  let speed         = 0;
  let wobble        = 0;
  let fallen        = false;
  let stepCount     = 0;
  let rafId         = null;

  // ── DOM refs ───────────────────────────────────────────────────────────

  let toggleBtn, panel, footEl, balFill, stepsEl;

  // ── Scroll helpers ──────────────────────────────────────────────────────

  function maxScroll() {
    return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  }

  function applyScroll(y) {
    scrollY = Math.max(0, Math.min(y, maxScroll()));
    window.scrollTo(0, scrollY);
  }

  // ── Enable / Disable ───────────────────────────────────────────────────

  function enable() {
    if (enabled) return;
    enabled     = true;
    scrollY     = window.scrollY;
    confirmedY  = scrollY;
    nextFoot    = 'left';
    isStepping  = false;
    fallen      = false;
    wobble      = 0;
    stepCount   = 0;

    document.documentElement.style.setProperty('overflow', 'hidden', 'important');
    document.body.style.setProperty('overflow', 'hidden', 'important');

    window.addEventListener('wheel',       blockScroll,     { passive: false });
    window.addEventListener('keydown',     blockKeys,       true);
    window.addEventListener('mousedown',   onDown,          true);
    window.addEventListener('mouseup',     onUp,            true);
    window.addEventListener('mousemove',   onMove,          true);
    window.addEventListener('contextmenu', blockCtx,        true);

    if (toggleBtn) toggleBtn.style.display = 'none';
    buildPanel();
    refreshPanel();
    rafId = requestAnimationFrame(tick);
  }

  function disable() {
    if (!enabled) return;
    enabled    = false;
    isStepping = false;
    fallen     = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }

    document.documentElement.style.removeProperty('overflow');
    document.body.style.removeProperty('overflow');

    window.removeEventListener('wheel',       blockScroll);
    window.removeEventListener('keydown',     blockKeys,       true);
    window.removeEventListener('mousedown',   onDown,          true);
    window.removeEventListener('mouseup',     onUp,            true);
    window.removeEventListener('mousemove',   onMove,          true);
    window.removeEventListener('contextmenu', blockCtx,        true);

    if (panel) { panel.remove(); panel = null; }
    if (toggleBtn) toggleBtn.style.display = '';
  }

  // ── Event blockers ──────────────────────────────────────────────────────

  function blockScroll(e) { e.preventDefault(); e.stopPropagation(); }
  function blockCtx(e) { e.preventDefault(); }
  function blockKeys(e) {
    if (['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(e.key))
      e.preventDefault();
  }

  // ── Mouse handlers ──────────────────────────────────────────────────────

  function onDown(e) {
    if (!enabled || fallen) return;
    if (panel && panel.contains(e.target)) return; // panel clicks pass through freely

    const foot = e.button === 0 ? 'left' : e.button === 2 ? 'right' : null;
    if (!foot) return;
    e.preventDefault();
    e.stopPropagation();

    if (foot !== nextFoot) {
      // Wrong foot — stumble
      wobble = Math.min(wobble + CFG.wrongClickPenalty, CFG.wobbleFall + 10);
      stumblePanel();
      if (wobble >= CFG.wobbleFall) fall();
      return;
    }

    isStepping    = true;
    stepFoot      = foot;
    prevMouseX    = e.clientX;
    prevMouseY    = e.clientY;
    prevMouseTime = performance.now();
    speed         = 0;
    refreshPanel();
  }

  function onUp(e) {
    if (!enabled || !isStepping) return;
    if (panel && panel.contains(e.target)) return;

    const foot = e.button === 0 ? 'left' : e.button === 2 ? 'right' : null;
    if (foot !== stepFoot) return;
    e.preventDefault();
    e.stopPropagation();

    // Commit the step
    isStepping  = false;
    confirmedY  = scrollY;
    nextFoot    = stepFoot === 'left' ? 'right' : 'left';
    stepCount++;
    wobble      = Math.max(0, wobble - 12);
    refreshPanel();
  }

  function onMove(e) {
    if (!enabled) return;

    const now = performance.now();
    const dt  = Math.max((now - prevMouseTime) / 1000, 0.001);
    const dx  = e.clientX - prevMouseX;
    const dy  = e.clientY - prevMouseY;
    speed     = Math.sqrt(dx * dx + dy * dy) / dt;

    prevMouseX    = e.clientX;
    prevMouseY    = e.clientY;
    prevMouseTime = now;

    if (!isStepping || fallen) return;

    // Scroll proportional to vertical drag
    applyScroll(scrollY + dy * CFG.scrollRatio);

    if (speed > CFG.instantFall) { fall(); return; }
    if (speed > CFG.speedLimit) {
      wobble = Math.min(
        wobble + (speed - CFG.speedLimit) * CFG.wobblePerSpeed,
        CFG.wobbleFall + 10
      );
      if (wobble >= CFG.wobbleFall) fall();
    }
  }

  // ── Fall ───────────────────────────────────────────────────────────────

  function fall() {
    if (fallen) return;
    fallen     = true;
    isStepping = false;
    wobble     = CFG.wobbleFall;
    refreshPanel();
    bigShake();

    const fromY    = scrollY;
    const toY      = confirmedY;
    const start    = performance.now();

    (function animate(now) {
      const t = Math.min((now - start) / CFG.fallDuration, 1);
      applyScroll(fromY + (toY - fromY) * easeOutBounce(t));
      if (t < 1) { requestAnimationFrame(animate); }
      else       { setTimeout(recover, CFG.recoverDelay); }
    })(performance.now());
  }

  function recover() {
    fallen   = false;
    wobble   = 25;
    nextFoot = 'left';
    refreshPanel();
  }

  function easeOutBounce(t) {
    if (t < 1 / 2.75)       return 7.5625 * t * t;
    if (t < 2 / 2.75)       return 7.5625 * (t -= 1.5 / 2.75)   * t + 0.75;
    if (t < 2.5 / 2.75)     return 7.5625 * (t -= 2.25 / 2.75)  * t + 0.9375;
    return                          7.5625 * (t -= 2.625 / 2.75) * t + 0.984375;
  }

  // ── Animation tick ─────────────────────────────────────────────────────

  function tick() {
    if (!enabled) return;

    // Decay wobble while not actively over-speeding
    if (!isStepping || speed <= CFG.speedLimit) {
      wobble = Math.max(0, wobble * CFG.wobbleDecay - 0.2);
    }

    updateBalance();
    rafId = requestAnimationFrame(tick);
  }

  // ── Panel UI ───────────────────────────────────────────────────────────

  function buildPanel() {
    panel = document.createElement('div');
    css(panel, {
      position: 'fixed', bottom: '50px', right: '20px',
      width: '220px',
      background: 'rgba(8, 10, 26, 0.96)',
      border: '2px solid #7eb8f7',
      borderRadius: '10px',
      padding: '14px',
      fontFamily: 'monospace',
      fontSize: '13px',
      color: '#e0e0e0',
      zIndex: '999999',
      userSelect: 'none',
      boxShadow: '0 6px 28px rgba(0,0,0,0.7)',
      transition: 'transform 0.05s',
    });

    // Title
    const title = mk('div', '👶 Baby Steps Mode');
    css(title, { color: '#7eb8f7', fontWeight: 'bold', marginBottom: '10px' });
    panel.appendChild(title);

    // Instruction (one-time hint)
    const hint = mk('div', 'Hold LMB or RMB, drag slowly to scroll. Alternate feet. Go too fast and you\'ll fall.');
    css(hint, { color: '#556', fontSize: '10px', marginBottom: '10px', lineHeight: '1.4' });
    panel.appendChild(hint);

    // Foot indicator
    footEl = mk('div', '');
    css(footEl, {
      textAlign: 'center', padding: '10px 8px',
      background: '#0e1030', borderRadius: '6px',
      marginBottom: '10px', lineHeight: '1.6',
    });
    panel.appendChild(footEl);

    // Balance label
    panel.appendChild(mk('div', 'Balance', { style: 'color:#556;font-size:11px;margin-bottom:3px;' }));

    // Balance bar track
    const track = mk('div', '');
    css(track, { height: '10px', background: '#0e1030', borderRadius: '5px', overflow: 'hidden', marginBottom: '8px' });
    balFill = mk('div', '');
    css(balFill, { height: '100%', width: '0%', background: '#7fc87f', borderRadius: '5px', transition: 'background 0.3s' });
    track.appendChild(balFill);
    panel.appendChild(track);

    // Steps
    stepsEl = mk('div', '');
    css(stepsEl, { color: '#445', fontSize: '11px', marginBottom: '12px' });
    panel.appendChild(stepsEl);

    // Disable button — no skill required
    const disBtn = document.createElement('button');
    disBtn.textContent = 'Disable Baby Steps';
    css(disBtn, {
      display: 'block', width: '100%', padding: '8px',
      background: '#1e2040', color: '#99aac0',
      border: '1px solid #3a4060', borderRadius: '5px',
      cursor: 'pointer', fontFamily: 'monospace', fontSize: '12px',
    });
    // Stop capture-phase handlers from treating this as a step click
    ['mousedown', 'mouseup', 'click'].forEach(ev =>
      disBtn.addEventListener(ev, e => e.stopPropagation(), true)
    );
    disBtn.addEventListener('click', () => disable());
    panel.appendChild(disBtn);

    document.body.appendChild(panel);
  }

  function refreshPanel() {
    if (!footEl) return;

    if (fallen) {
      footEl.innerHTML =
        `<div style="color:#e07070;font-size:20px;margin-bottom:4px">💥 FALLEN!</div>` +
        `<div style="color:#668;font-size:11px">Picking self up…</div>`;
      return;
    }

    const isLeft  = nextFoot === 'left';
    const color   = isLeft ? '#7eb8f7' : '#f7a07e';
    const foot    = isLeft ? '⬅ LEFT CLICK' : 'RIGHT CLICK ➡';
    const sub     = isStepping
      ? `<div style="color:#7fc87f;font-size:11px;margin-top:4px">Moving… go slowly ↑↓</div>`
      : `<div style="color:#445;font-size:11px;margin-top:4px">Hold button &amp; drag</div>`;

    footEl.innerHTML =
      `<div style="color:${color};font-size:15px;font-weight:bold;letter-spacing:1px">${foot}</div>` + sub;

    if (stepsEl) stepsEl.textContent = `Steps taken: ${stepCount}`;
  }

  function updateBalance() {
    if (!balFill) return;
    const pct = Math.min(100, wobble);
    balFill.style.width   = pct + '%';
    balFill.style.background =
      pct < 40 ? '#7fc87f' : pct < 72 ? '#e8c060' : '#e07070';

    // Shake panel when unbalanced
    if (!panel) return;
    if (wobble > 15 && !fallen) {
      const mag = (wobble / 100) * 4;
      const rx  = (Math.random() - 0.5) * mag;
      const ry  = (Math.random() - 0.5) * mag * 0.3;
      panel.style.transform = `translate(${rx}px, ${ry}px)`;
    } else if (!fallen) {
      panel.style.transform = '';
    }
  }

  function stumblePanel() {
    if (!panel) return;
    animateShake(panel, [6, -6, 3, 0]);
  }

  function bigShake() {
    if (!panel) return;
    animateShake(panel, [14, -14, 10, -8, 5, -3, 0]);
  }

  function animateShake(el, offsets) {
    let i = 0;
    (function next() {
      if (!el.isConnected || i >= offsets.length) { el.style.transform = ''; return; }
      el.style.transform = `translateX(${offsets[i++]}px)`;
      setTimeout(next, 65);
    })();
  }

  // ── Helpers ────────────────────────────────────────────────────────────

  function mk(tag, text, attrs) {
    const e = document.createElement(tag);
    if (text) e.textContent = text;
    if (attrs?.style) e.style.cssText = attrs.style;
    return e;
  }

  function css(el, styles) {
    Object.assign(el.style, styles);
  }

  // ── Toggle button ──────────────────────────────────────────────────────

  function buildToggleBtn() {
    toggleBtn = document.createElement('button');
    toggleBtn.textContent = '👶 Enable Baby Steps Scrolling';
    css(toggleBtn, {
      position:   'fixed',
      top:        '12px',
      right:      '12px',
      padding:    '8px 14px',
      maxWidth:   'calc(100vw - 24px)',
      background: '#0e1030',
      color:      '#7eb8f7',
      border:     '1px solid #2a3060',
      borderRadius: '6px',
      cursor:     'pointer',
      fontFamily: 'monospace',
      fontSize:   '12px',
      zIndex:     '99998',
      opacity:    '0.75',
      transition: 'opacity 0.2s, border-color 0.2s',
    });
    toggleBtn.onmouseenter = () => { css(toggleBtn, { opacity: '1', borderColor: '#7eb8f7' }); };
    toggleBtn.onmouseleave = () => { css(toggleBtn, { opacity: '0.75', borderColor: '#2a3060' }); };
    toggleBtn.onclick = enable;
    document.body.appendChild(toggleBtn);
  }

  // ── Init ────────────────────────────────────────────────────────────────

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', buildToggleBtn);
  } else {
    buildToggleBtn();
  }

})();

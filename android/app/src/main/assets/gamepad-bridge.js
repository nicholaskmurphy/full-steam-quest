(function () {
  'use strict';

  // Bridge Android vibration if WebView navigator.vibrate is missing
  if (window.AndroidBridge && typeof window.AndroidBridge.vibrate === 'function') {
    const origVibrate = navigator.vibrate ? navigator.vibrate.bind(navigator) : null;
    try {
      navigator.vibrate = function (pattern) {
        try {
          const ms = Array.isArray(pattern) ? (pattern[0] || 15) : Number(pattern || 15);
          window.AndroidBridge.vibrate(ms);
          return true;
        } catch (_) {
          return origVibrate ? origVibrate(pattern) : false;
        }
      };
    } catch (_) {}
  }

  // Inject crisp gamepad focus styling + one-time controls hint pill
  const style = document.createElement('style');
  style.textContent = `
    .gp-focus {
      outline: 3px solid #ffbf57 !important;
      outline-offset: 2px !important;
      box-shadow: 0 0 0 6px rgba(255, 191, 87, 0.28) !important;
    }
    #gpHint {
      position: fixed;
      left: 50%;
      bottom: calc(10px + env(safe-area-inset-bottom, 0px));
      transform: translateX(-50%);
      z-index: 9999;
      background: rgba(8, 20, 28, 0.92);
      color: #fff5e1;
      border: 1px solid rgba(255, 191, 87, 0.65);
      border-radius: 999px;
      padding: 6px 14px;
      font: 600 13px/1.2 'Barlow Condensed', Arial, sans-serif;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.25s ease;
      white-space: nowrap;
      max-width: calc(100vw - 24px);
      overflow: hidden;
      text-overflow: ellipsis;
    }
    #gpHint.show { opacity: 1; }
  `;
  document.head.appendChild(style);

  const hintEl = document.createElement('div');
  hintEl.id = 'gpHint';
  hintEl.setAttribute('aria-hidden', 'true');
  document.body.appendChild(hintEl);
  let hintTimer = 0;
  let shownDriveHint = false;

  function showHint(text, ms) {
    hintEl.textContent = text;
    hintEl.classList.add('show');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => hintEl.classList.remove('show'), ms || 3600);
  }

  const OVERLAY_IDS = [
    'glNote',
    'lock',
    'brk',
    'fix',
    'quiz',
    'tell',
    'helpers',
    'lgVeil',
    'bpVeil',
    'trainPick',
    'shop',
    'moreMenu',
    'start'
  ];

  const pad = {
    up: false, down: false, left: false, right: false,
    a: false, b: false, x: false, y: false,
    l1: false, r1: false, l2: false, r2: false,
    start: false, select: false
  };

  const driveKeyHeld = {
    ArrowUp: false,
    ArrowDown: false,
    KeyH: false,
    KeyX: false,
    KeyZ: false
  };

  let gpMode = false;
  let focusedEl = null;
  let lastOverlayId = null;
  let repeatTimer = 0;
  let repeatAction = null;

  function isVisible(el) {
    if (!el || el.hidden) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  }

  function getActiveOverlay() {
    for (const id of OVERLAY_IDS) {
      const el = document.getElementById(id);
      if (isVisible(el)) return el;
    }
    return null;
  }

  function fireKey(code, key, down) {
    const ev = new KeyboardEvent(down ? 'keydown' : 'keyup', {
      code,
      key: key || code,
      bubbles: true,
      cancelable: true
    });
    window.dispatchEvent(ev);
  }

  function tapKey(code, key) {
    fireKey(code, key, true);
    fireKey(code, key, false);
  }

  function setDriveKey(code, key, wantDown) {
    if (driveKeyHeld[code] === wantDown) return;
    driveKeyHeld[code] = wantDown;
    fireKey(code, key, wantDown);
  }

  function releaseDrivingKeys() {
    setDriveKey('ArrowUp', 'ArrowUp', false);
    setDriveKey('ArrowDown', 'ArrowDown', false);
    setDriveKey('KeyH', 'h', false);
    setDriveKey('KeyX', 'x', false);
    setDriveKey('KeyZ', 'z', false);
  }

  function syncDrivingHolds() {
    if (getActiveOverlay()) {
      releaseDrivingKeys();
      return;
    }
    setDriveKey('ArrowUp', 'ArrowUp', pad.up || pad.a || pad.r2);
    setDriveKey('ArrowDown', 'ArrowDown', pad.down || pad.b || pad.l2);
    setDriveKey('KeyH', 'h', pad.y);
    setDriveKey('KeyX', 'x', pad.x);
  }

  function clearFocus() {
    if (focusedEl) {
      focusedEl.classList.remove('gp-focus');
      focusedEl = null;
    }
  }

  function setFocus(el) {
    if (focusedEl === el) return;
    clearFocus();
    if (!el) return;
    focusedEl = el;
    focusedEl.classList.add('gp-focus');
    try {
      focusedEl.focus({ preventScroll: true });
    } catch (_) {}
    try {
      focusedEl.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    } catch (_) {}
  }

  function getFocusables(container) {
    if (!container) return [];
    const nodes = container.querySelectorAll('button, a[href], input:not([type="hidden"]), select');
    const out = [];
    for (const el of nodes) {
      if (el.disabled) continue;
      if (el.getAttribute('aria-disabled') === 'true') continue;
      if (!isVisible(el)) continue;
      // Skip hidden ancestors
      let p = el.parentElement;
      let blocked = false;
      while (p && p !== container) {
        if (p.hidden) { blocked = true; break; }
        p = p.parentElement;
      }
      if (!blocked) out.push(el);
    }
    return out;
  }

  function pickDefaultFocus(overlay) {
    if (!overlay) return null;
    const id = overlay.id;
    if (id === 'start') {
      const go = document.getElementById('go');
      if (go && !go.disabled && isVisible(go)) return go;
    }
    if (id === 'quiz') {
      const winNext = document.getElementById('winNext');
      if (winNext && !winNext.disabled && isVisible(winNext)) return winNext;
      const qNext = document.getElementById('qNext');
      if (qNext && !qNext.disabled && isVisible(qNext)) return qNext;
      const c0 = overlay.querySelector('#qChoices button:not(:disabled)');
      if (c0 && isVisible(c0)) return c0;
    }
    if (id === 'fix') {
      const part = overlay.querySelector('#fixTray button:not(:disabled)');
      if (part && isVisible(part)) return part;
      const fn = document.getElementById('fixNext');
      if (fn && !fn.disabled && isVisible(fn)) return fn;
    }
    if (id === 'brk') {
      const bd = document.getElementById('brkDone');
      if (bd && !bd.disabled && isVisible(bd)) return bd;
      const bs = document.getElementById('brkSkip');
      if (bs && !bs.disabled && isVisible(bs)) return bs;
    }
    const items = getFocusables(overlay);
    return items[0] || null;
  }

  function ensureFocus(overlay) {
    if (!gpMode || !overlay) {
      clearFocus();
      return null;
    }
    const items = getFocusables(overlay);
    if (!items.length) {
      clearFocus();
      return null;
    }
    // Always prioritize quiz continue buttons when they appear
    if (overlay.id === 'quiz') {
      const winNext = document.getElementById('winNext');
      if (winNext && !winNext.disabled && isVisible(winNext)) {
        setFocus(winNext);
        return winNext;
      }
      const qNext = document.getElementById('qNext');
      if (qNext && !qNext.disabled && isVisible(qNext)) {
        setFocus(qNext);
        return qNext;
      }
    }
    if (focusedEl && items.includes(focusedEl)) {
      return focusedEl;
    }
    const def = pickDefaultFocus(overlay) || items[0];
    setFocus(def);
    return def;
  }

  function moveFocus(overlay, dir) {
    const items = getFocusables(overlay);
    if (!items.length) return;
    const cur = ensureFocus(overlay);
    if (!cur || !items.includes(cur)) {
      setFocus(items[0]);
      return;
    }
    if (items.length === 1) return;

    const cr = cur.getBoundingClientRect();
    const cx = cr.left + cr.width / 2;
    const cy = cr.top + cr.height / 2;

    let best = null;
    let bestScore = Infinity;

    for (const el of items) {
      if (el === cur) continue;
      const r = el.getBoundingClientRect();
      const ex = r.left + r.width / 2;
      const ey = r.top + r.height / 2;
      const dx = ex - cx;
      const dy = ey - cy;

      let primary = 0;
      let secondary = 0;
      if (dir === 'up') {
        if (dy >= -4) continue;
        primary = -dy;
        secondary = Math.abs(dx);
      } else if (dir === 'down') {
        if (dy <= 4) continue;
        primary = dy;
        secondary = Math.abs(dx);
      } else if (dir === 'left') {
        if (dx >= -4) continue;
        primary = -dx;
        secondary = Math.abs(dy);
      } else if (dir === 'right') {
        if (dx <= 4) continue;
        primary = dx;
        secondary = Math.abs(dy);
      }

      const score = primary + secondary * 2.6;
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    }

    if (best) {
      setFocus(best);
    } else {
      // Fallback linear wrap for lists
      const idx = items.indexOf(cur);
      const step = (dir === 'down' || dir === 'right') ? 1 : -1;
      setFocus(items[(idx + step + items.length) % items.length]);
    }
  }

  function closeOverlay(overlay) {
    if (!overlay) return false;
    const id = overlay.id;
    // Never dismiss mandatory quiz, lock, or start screen with Back/B
    if (id === 'quiz' || id === 'lock' || id === 'start' || id === 'fix' || id === 'brk') {
      return false;
    }
    const closeMap = {
      moreMenu: 'moreBtn',
      trainPick: 'tpClose',
      helpers: 'helpClose',
      tell: 'tellClose',
      lgVeil: 'lgClose',
      bpVeil: 'bpClose',
      shop: 'shopClose'
    };
    const btnId = closeMap[id];
    const btn = btnId ? document.getElementById(btnId) : null;
    if (btn && isVisible(btn)) {
      btn.click();
      return true;
    }
    tapKey('Escape', 'Escape');
    return true;
  }

  function cycleShopTab(delta) {
    const tabs = [...document.querySelectorAll('#shopTabs button')].filter(isVisible);
    if (!tabs.length) return;
    const activeIdx = tabs.findIndex(t => t.classList.contains('on') || t.getAttribute('aria-selected') === 'true');
    const next = tabs[((activeIdx < 0 ? 0 : activeIdx) + delta + tabs.length) % tabs.length];
    if (next) {
      next.click();
      setTimeout(() => ensureFocus(document.getElementById('shop')), 50);
    }
  }

  function stopRepeat() {
    clearTimeout(repeatTimer);
    repeatTimer = 0;
    repeatAction = null;
  }

  function startDirRepeat(action) {
    stopRepeat();
    repeatAction = action;
    repeatTimer = setTimeout(function tick() {
      const ov = getActiveOverlay();
      if (!ov || !pad[action]) {
        stopRepeat();
        return;
      }
      moveFocus(ov, action);
      repeatTimer = setTimeout(tick, 145);
    }, 340);
  }

  function handleOverlayPress(overlay, action) {
    const id = overlay.id;

    if (action === 'up' || action === 'down' || action === 'left' || action === 'right') {
      if (id === 'bpVeil' && (action === 'left' || action === 'right')) {
        tapKey(action === 'left' ? 'ArrowLeft' : 'ArrowRight', action === 'left' ? 'ArrowLeft' : 'ArrowRight');
        return;
      }
      moveFocus(overlay, action);
      startDirRepeat(action);
      return;
    }

    if (action === 'a') {
      // Quick-advance if quiz victory or next button is visible
      if (id === 'quiz') {
        const winNext = document.getElementById('winNext');
        if (winNext && !winNext.disabled && isVisible(winNext)) {
          winNext.click();
          return;
        }
        const qNext = document.getElementById('qNext');
        if (qNext && !qNext.disabled && isVisible(qNext)) {
          qNext.click();
          return;
        }
      }
      const target = ensureFocus(overlay);
      if (target && !target.disabled) {
        target.click();
        setTimeout(() => {
          const curOv = getActiveOverlay();
          if (curOv) ensureFocus(curOv);
        }, 60);
      }
      return;
    }

    if (action === 'b') {
      if (id === 'lock') {
        tapKey('Backspace', 'Backspace');
        return;
      }
      closeOverlay(overlay);
      return;
    }

    if (action === 'y' && id === 'quiz') {
      const hb = document.getElementById('qHintBtn');
      if (hb && !hb.disabled && isVisible(hb)) hb.click();
      return;
    }

    if (action === 'start') {
      if (id === 'start') {
        const go = document.getElementById('go');
        if (go && !go.disabled && isVisible(go)) go.click();
      } else if (id === 'moreMenu') {
        closeOverlay(overlay);
      }
      return;
    }

    if (action === 'select' && id === 'trainPick') {
      closeOverlay(overlay);
      return;
    }

    if (action === 'l1' || action === 'r1') {
      if (id === 'shop') {
        cycleShopTab(action === 'r1' ? 1 : -1);
      } else if (id === 'bpVeil') {
        tapKey(action === 'l1' ? 'ArrowLeft' : 'ArrowRight', action === 'l1' ? 'ArrowLeft' : 'ArrowRight');
      }
    }
  }

  function handleDrivingPress(action) {
    if (!shownDriveHint) {
      shownDriveHint = true;
      showHint('A/R2 Go · B/L2 Brake · Y Horn · X Coal · R1 View · Start Menu', 4500);
    }

    const sw = document.getElementById('switch');
    const swVisible = isVisible(sw);

    if (action === 'left') {
      if (swVisible) {
        const btn = document.getElementById('swMain');
        if (btn) btn.click();
      } else {
        tapKey('KeyT', 't');
      }
      return;
    }
    if (action === 'right') {
      if (swVisible) {
        const btn = document.getElementById('swBridge');
        if (btn) btn.click();
      } else {
        tapKey('KeyV', 'v');
      }
      return;
    }
    if (action === 'r1') {
      tapKey('KeyV', 'v');
      return;
    }
    if (action === 'l1') {
      if (swVisible) {
        tapKey('KeyB', 'b');
      } else {
        tapKey('KeyR', 'r');
      }
      return;
    }
    if (action === 'start') {
      const moreBtn = document.getElementById('moreBtn');
      if (moreBtn && isVisible(moreBtn)) {
        moreBtn.click();
        setTimeout(() => ensureFocus(getActiveOverlay()), 60);
      }
      return;
    }
    if (action === 'select') {
      tapKey('KeyL', 'l');
      setTimeout(() => ensureFocus(getActiveOverlay()), 60);
    }
  }

  window.__anbernicPad = function (action, isDown) {
    if (!(action in pad)) return;
    gpMode = true;
    pad[action] = !!isDown;

    const overlay = getActiveOverlay();
    if (!isDown) {
      if (repeatAction === action) stopRepeat();
      syncDrivingHolds();
      return;
    }

    if (overlay) {
      releaseDrivingKeys();
      handleOverlayPress(overlay, action);
    } else {
      clearFocus();
      syncDrivingHolds();
      handleDrivingPress(action);
    }
  };

  window.__anbernicReleaseAll = function () {
    for (const k of Object.keys(pad)) pad[k] = false;
    stopRepeat();
    releaseDrivingKeys();
  };

  window.__anbernicBack = function () {
    const overlay = getActiveOverlay();
    if (overlay && closeOverlay(overlay)) {
      return 'closed';
    }
    return 'idle';
  };

  // Switch cleanly back to touch mode on screen tap
  window.addEventListener('pointerdown', function () {
    gpMode = false;
    clearFocus();
  }, { passive: true });

  // Watch for overlays opening/closing so driving keys auto-release and focus snaps cleanly
  setInterval(function () {
    const overlay = getActiveOverlay();
    const id = overlay ? overlay.id : null;
    if (id !== lastOverlayId) {
      lastOverlayId = id;
      stopRepeat();
      if (overlay) {
        releaseDrivingKeys();
        if (gpMode) {
          clearFocus();
          ensureFocus(overlay);
        }
      } else {
        clearFocus();
        syncDrivingHolds();
      }
    } else if (overlay && gpMode) {
      // Keep focus valid as buttons enable/appear (e.g. #go after boot, #winNext after quiz answer)
      ensureFocus(overlay);
    }
  }, 150);
})();

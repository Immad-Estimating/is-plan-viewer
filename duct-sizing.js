// =====================================================
// IS Plan Viewer — CFM Duct Sizing Helper
// =====================================================
// Equal-friction ductulator: suggests round diameter and
// rect equivalents for a target airflow, using the ASHRAE
// friction-chart correlation for galvanized duct
//   FR = 0.109136 * Q^1.9 / D^5.02   (in. w.c. per 100 ft)
// and the ASHRAE rectangular equivalent diameter
//   De = 1.30 * (a*b)^0.625 / (a+b)^0.25
// Defaults: 0.08 in/100ft friction, 2000 FPM velocity cap —
// both editable in the popover. Suggestions only; the
// estimator applies them to the duct draw bar with one click.
// =====================================================

// ── Pure sizing math (exported for tests) ─────────────────────────────

/** Friction rate (in. w.c./100 ft) for airflow Q (CFM) in round duct of D inches. */
export function frictionAt(Q, D) {
  return 0.109136 * Math.pow(Q, 1.9) / Math.pow(D, 5.02);
}

/** Round diameter (in) that hits target friction rate FR for airflow Q. */
export function diameterForFriction(Q, FR) {
  return Math.pow(0.109136 * Math.pow(Q, 1.9) / FR, 1 / 5.02);
}

/** Air velocity (FPM) for airflow Q (CFM) in round duct of D inches. */
export function velocityRound(Q, D) {
  const areaSqFt = Math.PI * D * D / 576; // π D²/4 in ft²
  return Q / areaSqFt;
}

/** Round diameter (in) needed to stay at or under velocity cap V (FPM). */
export function diameterForVelocity(Q, V) {
  return Math.sqrt(576 * Q / (Math.PI * V));
}

/** ASHRAE equivalent circular diameter of an a×b rect duct (inches). */
export function rectEquivalentDiameter(a, b) {
  return 1.30 * Math.pow(a * b, 0.625) / Math.pow(a + b, 0.25);
}

/** Velocity (FPM) in an a×b rect duct. */
export function velocityRect(Q, a, b) {
  return Q / (a * b / 144);
}

/** Smallest whole-inch width w such that w×h has equivalent diameter >= De. */
export function rectWidthFor(De, h) {
  for (let w = Math.max(4, Math.ceil(h / 4)); w <= 240; w++) {
    if (rectEquivalentDiameter(w, h) >= De) return w;
  }
  return null;
}

/**
 * Full suggestion set for an airflow.
 * @param {number} cfm            airflow
 * @param {number} frictionRate   in. w.c./100 ft (equal-friction target)
 * @param {number} maxVelocity    FPM cap
 * @param {number[]} rectHeights  candidate rect heights (in)
 */
export function suggestSizes(cfm, frictionRate = 0.08, maxVelocity = 2000, rectHeights = []) {
  if (!(cfm > 0) || !(frictionRate > 0) || !(maxVelocity > 0)) return null;
  const dFriction = diameterForFriction(cfm, frictionRate);
  const dVelocity = diameterForVelocity(cfm, maxVelocity);
  const dRequired = Math.max(dFriction, dVelocity);
  // Round up to the next even inch (standard spiral/snaplock increments)
  const dEven = Math.max(4, 2 * Math.ceil(dRequired / 2));
  const round = {
    exact: dRequired,
    size: dEven,
    velocity: velocityRound(cfm, dEven),
    friction: frictionAt(cfm, dEven),
    velocityLimited: dVelocity > dFriction,
  };
  const rects = [];
  for (const h of rectHeights) {
    if (!(h > 0)) continue;
    const w = rectWidthFor(dRequired, h);
    if (w == null) continue;
    rects.push({
      w, h,
      equivalent: rectEquivalentDiameter(w, h),
      velocity: velocityRect(cfm, w, h),
      aspect: w / h,
    });
  }
  return { cfm, frictionRate, maxVelocity, round, rects };
}

// ── Popover UI ────────────────────────────────────────────────────────

export function installDuctSizing(ctx = {}) {
  const {
    getDrawBarState,   // () => ({ type, diam, w, h })
    applyRound,        // (diamIn) => void — sets draw bar to round Ø
    applyRect,         // (w, h) => void — sets draw bar to rect W×H
  } = ctx;

  const LS_KEY = 'isplan_cfm_sizing_prefs';
  let _prefs = { friction: 0.08, maxVel: 2000 };
  try { _prefs = { ..._prefs, ...JSON.parse(localStorage.getItem(LS_KEY) || '{}') }; } catch (e) { /* defaults */ }

  const CSS = `
#cfmSizePop { position: absolute; top: 52px; left: 50%; transform: translateX(-50%); z-index: 60;
  background: #16213e; border: 1px solid #0f3460; border-radius: 8px; padding: 12px; width: 300px;
  box-shadow: 0 8px 30px rgba(0,0,0,0.5); font-size: 12px; color: #e0e0e0; display: none; }
#cfmSizePop.open { display: block; }
#cfmSizePop h4 { margin: 0 0 8px; font-size: 11px; color: #a0a0c0; text-transform: uppercase; letter-spacing: 0.5px; }
.cfm-row { display: flex; gap: 8px; align-items: center; margin-bottom: 6px; }
.cfm-row label { color: #a0a0c0; font-size: 11px; flex: 1; }
.cfm-row input { width: 70px; background: #1a1a2e; border: 1px solid #0f3460; color: #e0e0e0;
  border-radius: 4px; padding: 4px 6px; font-size: 12px; text-align: center; }
.cfm-row input:focus { outline: none; border-color: #e94560; }
#cfmResults { margin-top: 8px; border-top: 1px solid #0f3460; padding-top: 8px; }
.cfm-sug { display: flex; align-items: center; gap: 8px; padding: 5px 6px; border-radius: 5px; margin-bottom: 4px; background: #1a1a2e; }
.cfm-sug .cfm-size { font-weight: 700; color: #00ff88; min-width: 70px; }
.cfm-sug .cfm-meta { flex: 1; color: #a0a0c0; font-size: 10px; line-height: 1.4; }
.cfm-sug .cfm-meta .warn { color: #ff6b6b; }
.cfm-sug button { background: #0f3460; border: 1px solid #1a4080; color: #e0e0e0; padding: 4px 10px;
  border-radius: 4px; cursor: pointer; font-size: 11px; }
.cfm-sug button:hover { border-color: #00ff88; color: #baffd9; }
.cfm-note { margin-top: 6px; font-size: 9px; color: #666; line-height: 1.5; }
`;

  let _cssDone = false;
  function injectCSS() {
    if (_cssDone) return;
    const s = document.createElement('style');
    s.textContent = CSS;
    document.head.appendChild(s);
    _cssDone = true;
  }

  function savePrefs() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(_prefs)); } catch (e) { /* ignore */ }
  }

  function ensurePop() {
    injectCSS();
    let pop = document.getElementById('cfmSizePop');
    if (pop) return pop;
    pop = document.createElement('div');
    pop.id = 'cfmSizePop';
    pop.innerHTML = `
      <h4>Size by CFM — equal friction</h4>
      <div class="cfm-row"><label>Airflow (CFM)</label><input id="cfmQ" type="number" min="1" step="10" placeholder="1200"></div>
      <div class="cfm-row"><label>Friction (in. w.c. / 100 ft)</label><input id="cfmFr" type="number" min="0.01" step="0.01" value="${_prefs.friction}"></div>
      <div class="cfm-row"><label>Max velocity (FPM)</label><input id="cfmVel" type="number" min="100" step="100" value="${_prefs.maxVel}"></div>
      <div id="cfmResults"></div>
      <div class="cfm-note">ASHRAE friction chart, galvanized duct. Rect options use the current draw-bar height ±4&quot; as depth constraints. Suggestions only — verify against project specs.</div>`;
    // Keep clicks inside the popover from bubbling into canvas handlers
    pop.addEventListener('mousedown', e => e.stopPropagation());
    pop.addEventListener('click', e => e.stopPropagation());
    document.getElementById('viewer').appendChild(pop);
    const recalc = () => renderResults();
    pop.querySelector('#cfmQ').addEventListener('input', recalc);
    pop.querySelector('#cfmFr').addEventListener('input', e => { _prefs.friction = parseFloat(e.target.value) || 0.08; savePrefs(); recalc(); });
    pop.querySelector('#cfmVel').addEventListener('input', e => { _prefs.maxVel = parseFloat(e.target.value) || 2000; savePrefs(); recalc(); });
    return pop;
  }

  function fmt(n, d = 0) { return n.toLocaleString(undefined, { maximumFractionDigits: d }); }

  function renderResults() {
    const pop = document.getElementById('cfmSizePop');
    const out = pop.querySelector('#cfmResults');
    const cfm = parseFloat(pop.querySelector('#cfmQ').value);
    if (!(cfm > 0)) { out.innerHTML = '<div style="color:#666;font-size:11px">Enter an airflow to see suggestions.</div>'; return; }
    const bar = getDrawBarState();
    const h = parseFloat(bar.h) || 12;
    const heights = [...new Set([h, Math.max(4, h - 4), h + 4])].sort((a, b) => a - b);
    const s = suggestSizes(cfm, _prefs.friction, _prefs.maxVel, heights);
    if (!s) { out.innerHTML = ''; return; }

    let html = `<div class="cfm-sug">
      <span class="cfm-size">⌀ ${s.round.size}&quot;</span>
      <span class="cfm-meta">${fmt(s.round.velocity)} FPM · ${s.round.friction.toFixed(3)}&quot;/100ft${s.round.velocityLimited ? ' · <span class="warn">velocity-limited</span>' : ''}<br>exact ⌀ ${s.round.exact.toFixed(1)}&quot;</span>
      <button data-apply="round" data-d="${s.round.size}">Use</button>
    </div>`;
    for (const r of s.rects) {
      const aspectWarn = r.aspect > 4 ? ' · <span class="warn">aspect &gt; 4:1</span>' : '';
      html += `<div class="cfm-sug">
        <span class="cfm-size">${r.w}×${r.h}</span>
        <span class="cfm-meta">${fmt(r.velocity)} FPM · eq ⌀ ${r.equivalent.toFixed(1)}&quot;${aspectWarn}</span>
        <button data-apply="rect" data-w="${r.w}" data-h="${r.h}">Use</button>
      </div>`;
    }
    out.innerHTML = html;
    out.querySelectorAll('button[data-apply]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (btn.dataset.apply === 'round') applyRound(parseInt(btn.dataset.d, 10));
        else applyRect(parseInt(btn.dataset.w, 10), parseInt(btn.dataset.h, 10));
      });
    });
  }

  function toggle() {
    const pop = ensurePop();
    const opening = !pop.classList.contains('open');
    pop.classList.toggle('open', opening);
    if (opening) {
      renderResults();
      pop.querySelector('#cfmQ').focus();
    }
    const btn = document.getElementById('ddCfmBtn');
    if (btn) btn.classList.toggle('open', opening);
  }

  function close() {
    const pop = document.getElementById('cfmSizePop');
    if (pop) pop.classList.remove('open');
    const btn = document.getElementById('ddCfmBtn');
    if (btn) btn.classList.remove('open');
  }

  return { toggle, close };
}

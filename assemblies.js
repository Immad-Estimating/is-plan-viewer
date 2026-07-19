// =====================================================
// Assemblies tool — registry of recipes from existing placeables
// Hotkey platform: A = tool · 1–9 = recipe · two-click endpoints
// Spin-in → VD → (optional round) → flex; flex max default 5'
// =====================================================

export const SPIN_FLEX_ASSEMBLY_ID = 'spin-vd-round-flex';
const DEFAULTS_STORAGE_KEY = 'isplan_assembly_defaults_v1';
const ROUND_EPS_FT = 0.05; // below this → flex-only (no solid duct)

export const ASSEMBLY_CATALOG = [
  {
    id: SPIN_FLEX_ASSEMBLY_ID,
    label: 'Spin-in Volume Damper Duct Round Flex',
    shortLabel: 'Spin·VD·Rnd·Flex',
    tip: 'Click start → end. Round/flex auto-split from plan + drop (flex max 5′). Flex has 3 points — drag mid to curve.',
    hotkey: '1',
    kind: 'spin-vd-round-flex',
    defaults: {
      sizeA: '8',
      dropFt: 0,
      flexMaxFt: 5,
      flexColor: 'black',
      insulation: false,
    },
  },
];

export const SPIN_FLEX_DEFAULTS = {
  flexMaxFt: 5,
  fitGapFactor: 0.35,
};

let _assemblyIdCounter = 0;
let _mode = false;
let _ghostRotation = 0;
let _mousePos = null;
let _host = null;
let _selectedRecipeId = SPIN_FLEX_ASSEMBLY_ID;
/** Two-click: null | { x, y, rotation, sourceTrunkMeasurementId, snapped } */
let _endpointStart = null;
let _pendingConfirm = null; // { start, end, split, screenPt }

export function nextAssemblyId() {
  return ++_assemblyIdCounter;
}

export function syncAssemblyIdCounter(maxId) {
  const n = Number(maxId) || 0;
  if (n > _assemblyIdCounter) _assemblyIdCounter = n;
}

export function getAssemblyRecipe(id) {
  return ASSEMBLY_CATALOG.find((r) => r.id === id) || null;
}

export function listAssemblyRecipes() {
  return ASSEMBLY_CATALOG.slice();
}

function loadAllSavedDefaults() {
  try {
    const raw = localStorage.getItem(DEFAULTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_) {
    return {};
  }
}

function saveAllSavedDefaults(map) {
  try {
    localStorage.setItem(DEFAULTS_STORAGE_KEY, JSON.stringify(map || {}));
  } catch (_) { /* ignore */ }
}

export function getRecipeDefaults(recipeId) {
  const recipe = getAssemblyRecipe(recipeId) || ASSEMBLY_CATALOG[0];
  const base = { ...(recipe.defaults || {}) };
  const saved = loadAllSavedDefaults()[recipe.id];
  if (saved && typeof saved === 'object') {
    if (saved.sizeA != null && String(saved.sizeA).trim()) base.sizeA = String(saved.sizeA).trim();
    if (saved.dropFt != null && !Number.isNaN(Number(saved.dropFt))) base.dropFt = Number(saved.dropFt);
    if (saved.flexMaxFt != null && !Number.isNaN(Number(saved.flexMaxFt))) base.flexMaxFt = Number(saved.flexMaxFt);
    if (saved.flexColor === 'black' || saved.flexColor === 'silver') base.flexColor = saved.flexColor;
    if (typeof saved.insulation === 'boolean') base.insulation = saved.insulation;
    // Migrate legacy keys
    if (saved.flexLenFt != null && saved.flexMaxFt == null) base.flexMaxFt = Number(saved.flexLenFt) || 5;
  }
  return base;
}

export function saveRecipeDefaults(recipeId, partial) {
  const id = recipeId || _selectedRecipeId;
  const all = loadAllSavedDefaults();
  const prev = all[id] || {};
  const next = { ...prev };
  if (partial.sizeA != null) next.sizeA = String(partial.sizeA).trim();
  if (partial.dropFt != null) next.dropFt = Number(partial.dropFt) || 0;
  if (partial.flexMaxFt != null) next.flexMaxFt = Math.max(0.5, Number(partial.flexMaxFt) || 5);
  if (partial.flexColor === 'black' || partial.flexColor === 'silver') next.flexColor = partial.flexColor;
  if (typeof partial.insulation === 'boolean') next.insulation = partial.insulation;
  all[id] = next;
  saveAllSavedDefaults(all);
  return next;
}

/**
 * Split total duct LF (plan + drop) into round + flex.
 * Flex prefers covering the vertical drop first, then remaining budget on plan.
 */
export function computeSpinFlexRunSplit({ planLenFt, dropFt, flexMaxFt }) {
  const plan = Math.max(0, Number(planLenFt) || 0);
  const drop = Math.max(0, Number(dropFt) || 0);
  const flexMax = Math.max(0.5, Number(flexMaxFt) || SPIN_FLEX_DEFAULTS.flexMaxFt);
  const total = plan + drop;

  let budget = flexMax;
  const flexDropFt = Math.min(drop, budget);
  budget -= flexDropFt;
  const flexPlanFt = Math.min(plan, budget);
  let roundPlanFt = Math.max(0, plan - flexPlanFt);
  if (roundPlanFt < ROUND_EPS_FT) roundPlanFt = 0;

  return {
    planLenFt: plan,
    dropFt: drop,
    totalLenFt: total,
    flexMaxFt: flexMax,
    flexDropFt,
    flexPlanFt,
    roundLenFt: roundPlanFt,
    flexLenFt: flexDropFt + flexPlanFt,
    roundNeeded: roundPlanFt > 0,
  };
}

function degToRad(d) {
  return (Number(d) || 0) * Math.PI / 180;
}

function unitFromRotation(deg) {
  const r = degToRad(deg);
  return { ux: Math.cos(r), uy: Math.sin(r) };
}

function offsetPoint(pt, ux, uy, distPx) {
  return { x: pt.x + ux * distPx, y: pt.y + uy * distPx };
}

function distPx(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function nearestPointOnPolyline(points, x, y, maxDist) {
  if (!points || points.length < 2) return null;
  let best = null;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / len2));
    const px = a.x + t * dx;
    const py = a.y + t * dy;
    const d = Math.hypot(x - px, y - py);
    if (maxDist != null && d > maxDist) continue;
    if (!best || d < best.dist) {
      const len = Math.sqrt(len2);
      best = { x: px, y: py, dist: d, t, segIndex: i, ux: dx / len, uy: dy / len, measurement: null };
    }
  }
  return best;
}

export function findRoundDuctTrunkSnap(pdfPt, measurements, maxPx) {
  if (!pdfPt) return null;
  const thresh = maxPx != null ? maxPx : 36;
  let best = null;
  for (const m of measurements || []) {
    if (!m || !m.duct) continue;
    const t = m.duct.type;
    if (t !== 'round' && t !== 'spiral') continue;
    const near = nearestPointOnPolyline(m.points, pdfPt.x, pdfPt.y, thresh);
    if (!near) continue;
    if (!best || near.dist < best.dist) best = { ...near, measurement: m, measurementId: m.id };
  }
  if (!best) return null;
  const left = { ux: -best.uy, uy: best.ux };
  const right = { ux: best.uy, uy: -best.ux };
  const toClickX = pdfPt.x - best.x;
  const toClickY = pdfPt.y - best.y;
  const pick = (toClickX * left.ux + toClickY * left.uy) >= 0 ? left : right;
  return {
    x: best.x, y: best.y,
    rotation: (Math.atan2(pick.uy, pick.ux) * 180) / Math.PI,
    ux: pick.ux, uy: pick.uy,
    measurement: best.measurement,
    measurementId: best.measurementId,
    dist: best.dist,
  };
}

function resolveParams(params = {}, host) {
  const recipeDefaults = getRecipeDefaults(_selectedRecipeId || SPIN_FLEX_ASSEMBLY_ID);
  const diam = String(params.sizeA || recipeDefaults.sizeA || (host && host.getRoundDiameter && host.getRoundDiameter()) || '8');
  const roundType = params.roundType || (host && host.getRoundType && host.getRoundType()) || 'spiral';
  const ductType = roundType === 'snaplock' ? 'round' : (params.ductType || roundType || 'spiral');
  const dropFt = params.dropFt != null ? Number(params.dropFt) : (Number(recipeDefaults.dropFt) || 0);
  const flexMaxFt = params.flexMaxFt != null
    ? Number(params.flexMaxFt)
    : (Number(recipeDefaults.flexMaxFt) || SPIN_FLEX_DEFAULTS.flexMaxFt);
  const flexColor = (params.flexColor === 'silver' || params.flexColor === 'black')
    ? params.flexColor
    : (recipeDefaults.flexColor || 'black');
  const insulation = typeof params.insulation === 'boolean'
    ? params.insulation
    : !!recipeDefaults.insulation;
  return {
    sizeA: diam,
    roundType: roundType === 'snaplock' ? 'snaplock' : 'spiral',
    ductType: ductType === 'round' || ductType === 'spiral' ? ductType : 'spiral',
    dropFt: Number.isFinite(dropFt) ? dropFt : 0,
    dropInches: Math.round((Number.isFinite(dropFt) ? dropFt : 0) * 12),
    flexMaxFt: Math.max(0.5, Number.isFinite(flexMaxFt) ? flexMaxFt : 5),
    flexColor,
    insulation,
    rotation: params.rotation != null ? Number(params.rotation) : _ghostRotation,
    gauge: params.gauge || (host && host.getGauge && host.getGauge()) || '26',
    sourceTrunkMeasurementId: params.sourceTrunkMeasurementId != null ? params.sourceTrunkMeasurementId : null,
    externalInsulation: params.externalInsulation || null,
  };
}

function pxPerFoot(host) {
  const inchesToPx = host && host.inchesToPx ? host.inchesToPx : (i) => Math.max(8, Number(i) || 8);
  const getPxPerFoot = host && host.getPxPerFoot ? host.getPxPerFoot : () => inchesToPx(12);
  return getPxPerFoot() || inchesToPx(12) || 24;
}

function planLengthFtBetween(a, b, host) {
  const ppf = pxPerFoot(host);
  if (!ppf) return 0;
  return distPx(a, b) / ppf;
}

/** Assembly flex uses 3 editable vertices so the run can be curved after place. */
export function buildFlexThreePoints(a, b) {
  if (!a || !b) return null;
  const mid = {
    x: (a.x + b.x) * 0.5,
    y: (a.y + b.y) * 0.5,
  };
  return [
    { x: a.x, y: a.y },
    mid,
    { x: b.x, y: b.y },
  ];
}

/**
 * Build ghost from start → end endpoints (end may be mouse for preview).
 */
export function buildSpinFlexAssemblyGhost(start, end, params = {}, host = _host) {
  if (!start || !end) return null;
  const p = resolveParams(params, host);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const rotation = (Math.atan2(uy, ux) * 180) / Math.PI;
  p.rotation = rotation;

  const planLenFt = planLengthFtBetween(start, end, host);
  const split = computeSpinFlexRunSplit({
    planLenFt,
    dropFt: p.dropFt,
    flexMaxFt: p.flexMaxFt,
  });

  const inchesToPx = host && host.inchesToPx ? host.inchesToPx : (i) => Math.max(8, Number(i) || 8);
  const D = inchesToPx(parseFloat(p.sizeA) || 8);
  const gap = D * SPIN_FLEX_DEFAULTS.fitGapFactor;

  const spin = {
    type: 'spin-in', role: 'spin-in',
    x: start.x, y: start.y, rotation,
    sizeA: p.sizeA, shape: 'round', roundType: p.roundType,
  };
  const vdDist = Math.min(D * 1.15 + gap, len * 0.35);
  const vdPt = offsetPoint(start, ux, uy, vdDist);
  const vd = {
    type: 'volume-damper', role: 'volume-damper',
    x: vdPt.x, y: vdPt.y, rotation,
    sizeA: p.sizeA, shape: 'round', roundType: p.roundType,
  };

  const runStart = offsetPoint(vdPt, ux, uy, Math.min(D * 0.75 + gap * 0.5, Math.max(0, len - vdDist - 2)));
  const remainingPx = Math.max(0, distPx(runStart, end));
  const runs = [];

  if (split.roundNeeded && split.planLenFt > 0) {
    const roundShare = split.roundLenFt / split.planLenFt;
    const roundPx = Math.min(remainingPx * 0.98, remainingPx * roundShare);
    const roundEnd = offsetPoint(runStart, ux, uy, Math.max(2, roundPx));
    runs.push({
      role: 'round',
      ductType: p.ductType === 'snaplock' ? 'round' : p.ductType,
      points: [runStart, roundEnd],
      sizeA: p.sizeA,
      lengthFt: split.roundLenFt,
    });
    runs.push({
      role: 'flex',
      ductType: 'flex',
      points: buildFlexThreePoints(roundEnd, end),
      sizeA: p.sizeA,
      flexColor: p.flexColor,
      dropInches: p.dropInches,
      lengthFt: split.flexLenFt,
    });
  } else {
    runs.push({
      role: 'flex',
      ductType: 'flex',
      points: buildFlexThreePoints(runStart, end),
      sizeA: p.sizeA,
      flexColor: p.flexColor,
      dropInches: p.dropInches,
      lengthFt: split.flexLenFt,
    });
  }

  return {
    recipeId: SPIN_FLEX_ASSEMBLY_ID,
    params: { ...p, rotation },
    split,
    fittings: [spin, vd],
    runs,
    start: { x: start.x, y: start.y },
    end: { x: end.x, y: end.y },
    ux, uy,
  };
}

export function getAssemblyMembers(pageFittings, pageMeasurements, assemblyId) {
  const id = String(assemblyId);
  return {
    fittings: (pageFittings || []).filter((f) => f && String(f.assemblyId) === id),
    measurements: (pageMeasurements || []).filter((m) => m && String(m.assemblyId) === id),
  };
}

export function placeSpinFlexAssembly(start, end, params, host = _host) {
  if (!host || !start || !end) return null;
  const ghost = buildSpinFlexAssemblyGhost(start, end, params, host);
  if (!ghost) return null;
  const assemblyId = nextAssemblyId();
  const p = ghost.params;
  const page = host.getCurrentPage ? host.getCurrentPage() : null;
  const recipeId = SPIN_FLEX_ASSEMBLY_ID;
  let ins = { enabled: false };
  if (p.insulation) {
    const cfg = p.externalInsulation
      || (host.getInsulationConfig && host.getInsulationConfig())
      || {};
    ins = { ...cfg, enabled: true };
    if (ins.thicknessIn == null) ins.thicknessIn = 1.5;
  }

  const placedFits = [];
  for (const g of ghost.fittings) {
    const f = host.placeFittingAtPoint(
      { x: g.x, y: g.y },
      {
        type: g.type, shape: 'round', roundType: p.roundType,
        sizeA: p.sizeA, sizeB: '', rotation: p.rotation, mirrored: false,
        disableSnap: true, gauge: p.gauge,
        sourceMeasurementId: p.sourceTrunkMeasurementId,
        assemblyId, assemblyRole: g.role, assemblyRecipeId: recipeId,
        externalInsulation: p.insulation ? ins : { enabled: false },
      }
    );
    if (f) {
      f.assemblyId = assemblyId;
      f.assemblyRole = g.role;
      f.assemblyRecipeId = recipeId;
      placedFits.push(f);
    }
  }

  const placedMeas = [];
  for (const run of ghost.runs) {
    const duct = run.ductType === 'flex'
      ? {
          type: 'flex', dims: p.sizeA, symbol: '〰', liner: 0,
          flexColor: p.flexColor || 'black',
          dropInches: run.dropInches != null ? run.dropInches : p.dropInches,
        }
      : {
          type: run.ductType === 'round' ? 'round' : 'spiral',
          dims: p.sizeA,
          symbol: run.ductType === 'round' ? '●' : '◎',
          liner: 0,
          externalInsulation: p.insulation ? { ...ins } : { enabled: false },
        };
    // Flex takeoff = plan LF + dropInches; override plan LF to computed flexPlanFt
    const distanceFt = run.role === 'flex'
      ? (ghost.split ? ghost.split.flexPlanFt : run.lengthFt)
      : (ghost.split ? ghost.split.roundLenFt : run.lengthFt);
    const m = host.createDuctRunMeasurement(run.points, duct, {
      gauge: p.gauge, assemblyId, assemblyRole: run.role, assemblyRecipeId: recipeId, page,
      distanceFt,
    });
    if (m) {
      m.assemblyId = assemblyId;
      m.assemblyRole = run.role;
      m.assemblyRecipeId = recipeId;
      placedMeas.push(m);
    }
  }

  saveRecipeDefaults(recipeId, {
    sizeA: p.sizeA,
    dropFt: p.dropFt,
    flexMaxFt: p.flexMaxFt,
    flexColor: p.flexColor,
    insulation: !!p.insulation,
  });

  return {
    assemblyId, recipeId, fittings: placedFits, measurements: placedMeas,
    params: p, split: ghost.split,
  };
}

export function deleteAssembly(assemblyId, host = _host) {
  if (!host || assemblyId == null) return false;
  const page = host.getCurrentPage ? host.getCurrentPage() : null;
  const fits = host.getPageFittings ? host.getPageFittings(page) : [];
  const meas = host.getPageMeasurements ? host.getPageMeasurements(page) : [];
  const members = getAssemblyMembers(fits, meas, assemblyId);
  const fitIds = new Set(members.fittings.map((f) => f.id));
  const measIds = new Set(members.measurements.map((m) => m.id));
  if (host.removeFittingsByIds) host.removeFittingsByIds(page, fitIds);
  else if (host.setPageFittings) host.setPageFittings(page, fits.filter((f) => !fitIds.has(f.id)));
  if (host.removeMeasurementsByIds) host.removeMeasurementsByIds(page, measIds);
  else if (host.setPageMeasurements) host.setPageMeasurements(page, meas.filter((m) => !measIds.has(m.id)));
  return fitIds.size + measIds.size > 0;
}

export function rotateAssembly(assemblyId, deltaDeg, host = _host) {
  if (!host || assemblyId == null) return false;
  const page = host.getCurrentPage ? host.getCurrentPage() : null;
  const fits = host.getPageFittings ? host.getPageFittings(page) : [];
  const meas = host.getPageMeasurements ? host.getPageMeasurements(page) : [];
  const members = getAssemblyMembers(fits, meas, assemblyId);
  if (!members.fittings.length) return false;
  const spin = members.fittings.find((f) => f.assemblyRole === 'spin-in') || members.fittings[0];
  if (!spin) return false;
  const flexM = members.measurements.find((m) => m.assemblyRole === 'flex');
  const roundM = members.measurements.find((m) => m.assemblyRole === 'round');
  const endPt = flexM && flexM.points && flexM.points.length
    ? flexM.points[flexM.points.length - 1]
    : (roundM && roundM.points && roundM.points[roundM.points.length - 1]);
  if (!endPt) return false;
  const start = { x: spin.x, y: spin.y };
  const ang = Math.atan2(endPt.y - start.y, endPt.x - start.x) + degToRad(deltaDeg);
  const len = distPx(start, endPt);
  const newEnd = { x: start.x + Math.cos(ang) * len, y: start.y + Math.sin(ang) * len };
  const defs = getRecipeDefaults(SPIN_FLEX_ASSEMBLY_ID);
  const rebuilt = buildSpinFlexAssemblyGhost(start, newEnd, {
    sizeA: spin.sizeA || defs.sizeA,
    dropFt: defs.dropFt,
    flexMaxFt: defs.flexMaxFt,
    flexColor: defs.flexColor,
    insulation: defs.insulation,
    sourceTrunkMeasurementId: spin.sourceMeasurementId,
  }, host);
  if (!rebuilt) return false;
  for (const g of rebuilt.fittings) {
    const f = members.fittings.find((x) => x.assemblyRole === g.role);
    if (f) { f.x = g.x; f.y = g.y; f.rotation = g.rotation; }
  }
  // Remap measurements: may need to add/remove round
  const byRole = {};
  for (const m of members.measurements) byRole[m.assemblyRole] = m;
  for (const run of rebuilt.runs) {
    let m = byRole[run.role];
    if (!m && host.createDuctRunMeasurement) {
      const duct = run.ductType === 'flex'
        ? { type: 'flex', dims: spin.sizeA, symbol: '〰', liner: 0, flexColor: defs.flexColor || 'black', dropInches: Math.round((defs.dropFt || 0) * 12) }
        : { type: 'spiral', dims: spin.sizeA, symbol: '◎', liner: 0 };
      m = host.createDuctRunMeasurement(run.points, duct, {
        assemblyId, assemblyRole: run.role, assemblyRecipeId: SPIN_FLEX_ASSEMBLY_ID, page,
      });
    } else if (m) {
      m.points = run.points.map((pt) => ({ x: pt.x, y: pt.y }));
      if (host.refreshDuctMeasurementGeometry) host.refreshDuctMeasurementGeometry(m);
    }
  }
  // Remove round if no longer needed
  if (!rebuilt.split.roundNeeded && byRole.round && host.removeMeasurementsByIds) {
    host.removeMeasurementsByIds(page, new Set([byRole.round.id]));
  }
  return true;
}

export function createAssemblyFromSelection() {
  return { ok: false, reason: 'not implemented' };
}

export function isAssemblyMode() { return !!_mode; }
export function getAssemblyGhostRotation() { return _ghostRotation; }
export function setAssemblyGhostRotation(deg) {
  _ghostRotation = ((Number(deg) || 0) % 360 + 360) % 360;
  return _ghostRotation;
}
export function bumpAssemblyGhostRotation(delta) {
  return setAssemblyGhostRotation(_ghostRotation + (Number(delta) || 90));
}
export function setAssemblyMousePos(pt) { _mousePos = pt; }
export function getSelectedAssemblyRecipeId() { return _selectedRecipeId; }
export function getEndpointStart() { return _endpointStart; }

function escapeHtml(str) {
  return String(str == null ? '' : str).replace(/[&<>"']/g, (ch) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]
  );
}

export function installAssemblies(host = {}) {
  _host = host;
  if (host.scanMaxAssemblyId) syncAssemblyIdCounter(host.scanMaxAssemblyId());

  function panel() { return document.getElementById('assemblyPalette'); }
  function content() { return document.getElementById('assemblyPaletteContent'); }
  function paramsPopup() { return document.getElementById('assemblyParamsPopup'); }

  function readParamsFromUi() {
    const popupOpen = isParamsPopupOpen();
    const diam = (popupOpen
      ? document.getElementById('asmPopupDiam')?.value
      : document.getElementById('asmParamDiam')?.value || '').trim() || '8';
    const dropFt = parseFloat(popupOpen
      ? document.getElementById('asmPopupDrop')?.value
      : document.getElementById('asmParamDrop')?.value) || 0;
    const flexMaxFt = parseFloat(popupOpen
      ? document.getElementById('asmPopupFlexMax')?.value
      : document.getElementById('asmParamFlexMax')?.value) || 5;
    const flexColorEl = popupOpen
      ? document.getElementById('asmPopupFlexColor')
      : document.getElementById('asmParamFlexColor');
    const insEl = popupOpen
      ? document.getElementById('asmPopupIns')
      : document.getElementById('asmParamIns');
    return {
      sizeA: diam,
      dropFt,
      flexMaxFt: Math.max(0.5, flexMaxFt),
      flexColor: (flexColorEl?.value === 'silver') ? 'silver' : 'black',
      insulation: !!(insEl && insEl.checked),
    };
  }

  function writeParamsToUi(defs) {
    const d = defs || getRecipeDefaults(_selectedRecipeId);
    const set = (id, val, isCheck) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (isCheck) el.checked = !!val;
      else el.value = val != null ? String(val) : '';
    };
    set('asmParamDiam', d.sizeA || '8');
    set('asmParamDrop', d.dropFt != null ? d.dropFt : 0);
    set('asmParamFlexMax', d.flexMaxFt != null ? d.flexMaxFt : 5);
    set('asmParamFlexColor', d.flexColor === 'silver' ? 'silver' : 'black');
    set('asmParamIns', !!d.insulation, true);
    set('asmPopupDiam', d.sizeA || '8');
    set('asmPopupDrop', d.dropFt != null ? d.dropFt : 0);
    set('asmPopupFlexMax', d.flexMaxFt != null ? d.flexMaxFt : 5);
    set('asmPopupFlexColor', d.flexColor === 'silver' ? 'silver' : 'black');
    set('asmPopupIns', !!d.insulation, true);
  }

  function persistUiParams() {
    const p = readParamsFromUi();
    saveRecipeDefaults(_selectedRecipeId, p);
    updateSplitPreview();
    return p;
  }

  function updateSplitPreview() {
    const el = document.getElementById('asmSplitPreview');
    const popupPrev = document.getElementById('asmPopupSplitPreview');
    const start = _endpointStart || (_pendingConfirm && _pendingConfirm.start);
    const end = (_pendingConfirm && _pendingConfirm.end) || _mousePos;
    if (!start || !end) {
      const msg = 'Click start on trunk/run, then end point';
      if (el) el.textContent = msg;
      if (popupPrev) popupPrev.textContent = msg;
      return null;
    }
    const ui = readParamsFromUi();
    const planLenFt = planLengthFtBetween(start, end, host);
    const split = computeSpinFlexRunSplit({
      planLenFt, dropFt: ui.dropFt, flexMaxFt: ui.flexMaxFt,
    });
    const text = split.roundNeeded
      ? `Plan ${split.planLenFt.toFixed(1)}′ + drop ${split.dropFt.toFixed(1)}′ = ${split.totalLenFt.toFixed(1)}′ → Round ${split.roundLenFt.toFixed(1)}′ + Flex ${split.flexLenFt.toFixed(1)}′`
      : `Plan ${split.planLenFt.toFixed(1)}′ + drop ${split.dropFt.toFixed(1)}′ = ${split.totalLenFt.toFixed(1)}′ → Flex only ${split.flexLenFt.toFixed(1)}′ (no round)`;
    if (el) el.textContent = text;
    if (popupPrev) popupPrev.textContent = text;
    return split;
  }

  function renderPalette() {
    const el = content();
    if (!el) return;
    const recipes = listAssemblyRecipes();
    let html = '<div class="asm-group-label">Recipes</div><div class="asm-tiles">';
    for (const r of recipes) {
      const sel = r.id === _selectedRecipeId ? ' selected' : '';
      html += `<button type="button" class="asm-tile${sel}" title="${escapeHtml(r.tip || r.label)}"
        onclick="selectAssemblyRecipe('${escapeHtml(r.id)}')">
        <span class="asm-hotkey">${escapeHtml(r.hotkey || '')}</span>
        <span class="asm-tile-label">${escapeHtml(r.shortLabel || r.label)}</span>
      </button>`;
    }
    html += '</div>';
    const defs = getRecipeDefaults(_selectedRecipeId);
    const recipe = getAssemblyRecipe(_selectedRecipeId);
    html += `<div class="asm-params">
      <div class="asm-params-title">${escapeHtml(recipe ? recipe.label : 'Params')}</div>
      <div class="asm-param-row">
        <label title="Diameter for all parts">⌀
          <input type="text" id="asmParamDiam" value="${escapeHtml(defs.sizeA || '8')}" style="width:48px"
            onchange="assemblyParamsChanged()" onkeydown="assemblyParamKey(event)">
        </label>
        <label title="Vertical drop added to duct LF">Drop
          <input type="number" id="asmParamDrop" min="0" max="50" step="0.5" value="${escapeHtml(String(defs.dropFt != null ? defs.dropFt : 0))}" style="width:56px"
            onchange="assemblyParamsChanged()" onkeydown="assemblyParamKey(event)">
          <span class="asm-unit">ft</span>
        </label>
      </div>
      <div class="asm-param-row">
        <label title="Engineering max flex length">Flex max
          <input type="number" id="asmParamFlexMax" min="0.5" max="50" step="0.5" value="${escapeHtml(String(defs.flexMaxFt != null ? defs.flexMaxFt : 5))}" style="width:56px"
            onchange="assemblyParamsChanged()" onkeydown="assemblyParamKey(event)">
          <span class="asm-unit">ft</span>
        </label>
        <label title="Flex jacket color">Flex
          <select id="asmParamFlexColor" onchange="assemblyParamsChanged()" style="background:#1a1a2e;border:1px solid #0f3460;color:#e0e0e0;padding:3px 6px;border-radius:4px;font-size:12px">
            <option value="black"${defs.flexColor !== 'silver' ? ' selected' : ''}>Black</option>
            <option value="silver"${defs.flexColor === 'silver' ? ' selected' : ''}>Silver</option>
          </select>
        </label>
      </div>
      <div class="asm-param-row">
        <label style="cursor:pointer">
          <input type="checkbox" id="asmParamIns"${defs.insulation ? ' checked' : ''} onchange="assemblyParamsChanged()">
          Insulation on solid duct
        </label>
      </div>
      <div id="asmSplitPreview" class="asm-hint">Click start, then end — round/flex auto-calculated</div>
      <div class="asm-hint"><b>1</b> start · <b>2</b> end · <b>Enter</b> confirm · Flex mid-point drags to curve · Shift skips dialog</div>
    </div>`;
    el.innerHTML = html;
    updateSplitPreview();
  }

  function showConfirmPopup(screenPt, split) {
    const popup = paramsPopup();
    if (!popup) return;
    writeParamsToUi(getRecipeDefaults(_selectedRecipeId));
    const prev = document.getElementById('asmPopupSplitPreview');
    if (prev && split) {
      prev.textContent = split.roundNeeded
        ? `Plan ${split.planLenFt.toFixed(1)}′ + drop ${split.dropFt.toFixed(1)}′ → Round ${split.roundLenFt.toFixed(1)}′ + Flex ${split.flexLenFt.toFixed(1)}′`
        : `Plan ${split.planLenFt.toFixed(1)}′ + drop ${split.dropFt.toFixed(1)}′ → Flex only ${split.flexLenFt.toFixed(1)}′`;
    }
    const viewer = document.getElementById('viewer');
    const rect = viewer ? viewer.getBoundingClientRect() : { width: 800, height: 600 };
    let left = 20, top = 20;
    if (screenPt) {
      left = Math.min(screenPt.x + 12, rect.width - 280);
      top = Math.min(screenPt.y - 10, rect.height - 180);
      left = Math.max(10, left);
      top = Math.max(10, top);
    }
    popup.style.left = left + 'px';
    popup.style.top = top + 'px';
    popup.style.display = 'block';
    document.getElementById('asmPopupDiam')?.focus();
    document.getElementById('asmPopupDiam')?.select();
  }

  function hideParamsPopup() {
    const popup = paramsPopup();
    if (popup) popup.style.display = 'none';
    _pendingConfirm = null;
  }

  function isParamsPopupOpen() {
    const popup = paramsPopup();
    return !!(popup && popup.style.display === 'block');
  }

  function resolveStartAnchor(pdfPt) {
    const page = host.getCurrentPage ? host.getCurrentPage() : null;
    const meas = host.getPageMeasurements ? host.getPageMeasurements(page) : [];
    const snapPx = host.getSnapThresholdPx ? host.getSnapThresholdPx() : 36;
    const snap = findRoundDuctTrunkSnap(pdfPt, meas, snapPx);
    if (snap) {
      return {
        x: snap.x, y: snap.y, rotation: snap.rotation,
        sourceTrunkMeasurementId: snap.measurementId, snapped: true,
      };
    }
    return {
      x: pdfPt.x, y: pdfPt.y, rotation: _ghostRotation,
      sourceTrunkMeasurementId: null, snapped: false,
    };
  }

  function commitPlace(start, end, paramOverrides = {}) {
    const ui = { ...readParamsFromUi(), ...paramOverrides };
    const result = placeSpinFlexAssembly(
      { x: start.x, y: start.y },
      { x: end.x, y: end.y },
      {
        ...ui,
        sourceTrunkMeasurementId: start.sourceTrunkMeasurementId,
        externalInsulation: ui.insulation && host.getInsulationConfig
          ? host.getInsulationConfig()
          : { enabled: false },
      },
      host
    );
    _endpointStart = null;
    hideParamsPopup();
    writeParamsToUi(getRecipeDefaults(_selectedRecipeId));
    renderPalette();
    if (host.scheduleSave) host.scheduleSave();
    if (host.updatePanel) host.updatePanel();
    if (host.drawOverlay) host.drawOverlay();
    return result;
  }

  function commitPendingPlace() {
    if (!_pendingConfirm) {
      persistUiParams();
      hideParamsPopup();
      return null;
    }
    const { start, end } = _pendingConfirm;
    const ui = readParamsFromUi();
    // Recompute split with latest drop/flexMax from popup
    persistUiParams();
    return commitPlace(start, end, ui);
  }

  function placeAt(pdfPt, opts = {}) {
    if (!_mode || !pdfPt) return null;

    // First click = start
    if (!_endpointStart) {
      _endpointStart = resolveStartAnchor(pdfPt);
      if (_endpointStart.snapped) _ghostRotation = _endpointStart.rotation;
      updateSplitPreview();
      if (host.drawOverlay) host.drawOverlay();
      if (typeof showToast === 'function') showToast('Assembly: click end point');
      return null;
    }

    // Second click = end
    const start = _endpointStart;
    const end = { x: pdfPt.x, y: pdfPt.y };
    const ui = readParamsFromUi();
    const planLenFt = planLengthFtBetween(start, end, host);
    const split = computeSpinFlexRunSplit({
      planLenFt, dropFt: ui.dropFt, flexMaxFt: ui.flexMaxFt,
    });

    if (opts.shiftKey) {
      return commitPlace(start, end, ui);
    }

    _pendingConfirm = { start, end, split };
    const screenPt = host.pdfToScreen ? host.pdfToScreen(end.x, end.y) : null;
    showConfirmPopup(screenPt, split);
    updateSplitPreview();
    return null;
  }

  function selectRecipe(id) {
    const r = getAssemblyRecipe(id);
    if (!r) return false;
    _selectedRecipeId = r.id;
    _endpointStart = null;
    hideParamsPopup();
    writeParamsToUi(getRecipeDefaults(r.id));
    renderPalette();
    if (host.drawOverlay) host.drawOverlay();
    return true;
  }

  function selectRecipeByDigit(digit) {
    const r = ASSEMBLY_CATALOG.find((x) => String(x.hotkey) === String(digit));
    return r ? selectRecipe(r.id) : false;
  }

  function enterMode() {
    if (host.forceOffCompetingModes) host.forceOffCompetingModes();
    _mode = true;
    _endpointStart = null;
    hideParamsPopup();
    if (!_selectedRecipeId) _selectedRecipeId = SPIN_FLEX_ASSEMBLY_ID;
    renderPalette();
    panel()?.classList.add('active');
    if (host.onModeChange) host.onModeChange(true);
    setTimeout(() => {
      document.getElementById('asmParamDiam')?.focus();
      document.getElementById('asmParamDiam')?.select();
    }, 30);
    if (host.drawOverlay) host.drawOverlay();
  }

  function exitMode() {
    _mode = false;
    _mousePos = null;
    _endpointStart = null;
    hideParamsPopup();
    panel()?.classList.remove('active');
    if (host.onModeChange) host.onModeChange(false);
    if (host.drawOverlay) host.drawOverlay();
  }

  function toggleMode() {
    if (_mode) exitMode();
    else enterMode();
    return _mode;
  }

  function drawGhost(mCtx, drawFittingFn) {
    if (!_mode || !mCtx || !drawFittingFn) return;
    if (isParamsPopupOpen() && _pendingConfirm) {
      // Show final ghost while confirming
      const g = buildSpinFlexAssemblyGhost(
        _pendingConfirm.start, _pendingConfirm.end, readParamsFromUi(), host
      );
      if (g) paintGhost(mCtx, drawFittingFn, g, true);
      return;
    }
    if (!_mousePos) return;
    if (_endpointStart) {
      const g = buildSpinFlexAssemblyGhost(_endpointStart, _mousePos, readParamsFromUi(), host);
      if (g) paintGhost(mCtx, drawFittingFn, g, false);
      updateSplitPreview();
      return;
    }
    // Idle: show spin-in + short preview along ghost rotation
    const ux = Math.cos(degToRad(_ghostRotation));
    const uy = Math.sin(degToRad(_ghostRotation));
    const ppf = pxPerFoot(host);
    const end = offsetPoint(_mousePos, ux, uy, Math.max(40, 3 * ppf));
    const g = buildSpinFlexAssemblyGhost(_mousePos, end, readParamsFromUi(), host);
    if (g) paintGhost(mCtx, drawFittingFn, g, false);
  }

  function paintGhost(mCtx, drawFittingFn, ghost, confirmed) {
    mCtx.save();
    mCtx.globalAlpha = confirmed ? 0.65 : 0.45;
    for (const g of ghost.fittings) {
      drawFittingFn({
        type: g.type, x: g.x, y: g.y, rotation: g.rotation,
        mirrored: false, shape: 'round', roundType: ghost.params.roundType,
        sizeA: g.sizeA, sizeB: '',
      }, false);
    }
    mCtx.globalAlpha = 0.9;
    mCtx.lineWidth = 2;
    for (const run of ghost.runs) {
      mCtx.strokeStyle = run.role === 'flex' ? '#74c0fc' : '#ffd43b';
      mCtx.setLineDash(run.role === 'flex' ? [6, 4] : [10, 3]);
      const pts = run.points;
      if (!pts || pts.length < 2) continue;
      mCtx.beginPath();
      mCtx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) mCtx.lineTo(pts[i].x, pts[i].y);
      mCtx.stroke();
      // Flex: show 3 vertex handles (start · bend · end)
      if (run.role === 'flex') {
        mCtx.setLineDash([]);
        for (let i = 0; i < pts.length; i++) {
          mCtx.fillStyle = i === 1 ? '#74c0fc' : '#ffd43b';
          mCtx.beginPath();
          mCtx.arc(pts[i].x, pts[i].y, i === 1 ? 5 : 4, 0, Math.PI * 2);
          mCtx.fill();
        }
      }
    }
    mCtx.setLineDash([]);
    if (_endpointStart) {
      mCtx.fillStyle = '#20c997';
      mCtx.beginPath();
      mCtx.arc(_endpointStart.x, _endpointStart.y, 5, 0, Math.PI * 2);
      mCtx.fill();
    }
    mCtx.restore();
  }

  function deleteIfAssemblyMember(kind, id) {
    const page = host.getCurrentPage ? host.getCurrentPage() : null;
    let assemblyId = null;
    if (kind === 'fitting') {
      const f = (host.getPageFittings(page) || []).find((x) => x.id === id);
      if (f && f.assemblyId != null) assemblyId = f.assemblyId;
    } else if (kind === 'measurement') {
      const m = (host.getPageMeasurements(page) || []).find((x) => x.id === id);
      if (m && m.assemblyId != null) assemblyId = m.assemblyId;
    }
    if (assemblyId == null) return false;
    const ok = deleteAssembly(assemblyId, host);
    if (ok) {
      if (host.scheduleSave) host.scheduleSave();
      if (host.updatePanel) host.updatePanel();
      if (host.drawOverlay) host.drawOverlay();
    }
    return ok;
  }

  function rotateSelectedAssembly(deltaDeg) {
    const page = host.getCurrentPage ? host.getCurrentPage() : null;
    let assemblyId = null;
    const selFitId = host.getSelectedFittingId?.();
    const selMeasId = host.getSelectedMeasId?.();
    if (selFitId != null) {
      const f = (host.getPageFittings(page) || []).find((x) => x.id === selFitId);
      if (f?.assemblyId != null) assemblyId = f.assemblyId;
    }
    if (assemblyId == null && selMeasId != null) {
      const m = (host.getPageMeasurements(page) || []).find((x) => x.id === selMeasId);
      if (m?.assemblyId != null) assemblyId = m.assemblyId;
    }
    if (assemblyId == null) return false;
    const ok = rotateAssembly(assemblyId, deltaDeg, host);
    if (ok) {
      if (host.scheduleSave) host.scheduleSave();
      if (host.drawOverlay) host.drawOverlay();
    }
    return ok;
  }

  function clearStart() {
    _endpointStart = null;
    hideParamsPopup();
    updateSplitPreview();
    if (host.drawOverlay) host.drawOverlay();
  }

  if (typeof window !== 'undefined') {
    window.selectAssemblyRecipe = (id) => selectRecipe(id);
    window.assemblyParamsChanged = () => { persistUiParams(); if (host.drawOverlay) host.drawOverlay(); };
    window.assemblyParamKey = (e) => {
      if (e?.key === 'Enter') { e.preventDefault(); persistUiParams(); e.target.blur(); }
    };
    window.confirmAssemblyParams = () => commitPendingPlace();
    window.cancelAssemblyParams = () => {
      hideParamsPopup();
      // Keep start so user can pick a new end
      if (host.drawOverlay) host.drawOverlay();
    };
  }

  return {
    SPIN_FLEX_ASSEMBLY_ID,
    ASSEMBLY_CATALOG,
    toggleMode, enterMode, exitMode,
    isActive: isAssemblyMode,
    placeAt, drawGhost,
    setMousePos: (pt) => { _mousePos = pt; updateSplitPreview(); },
    bumpGhostRotation: bumpAssemblyGhostRotation,
    setGhostRotation: setAssemblyGhostRotation,
    getGhostRotation: getAssemblyGhostRotation,
    deleteIfAssemblyMember,
    rotateSelectedAssembly,
    placeSpinFlexAssembly,
    buildSpinFlexAssemblyGhost,
    computeSpinFlexRunSplit,
    deleteAssembly,
    rotateAssembly,
    getAssemblyMembers,
    createAssemblyFromSelection,
    syncAssemblyIdCounter,
    selectRecipe,
    selectRecipeByDigit,
    renderPalette,
    persistUiParams,
    commitPendingPlace,
    hideParamsPopup,
    isParamsPopupOpen,
    clearStart,
    getSelectedRecipeId: getSelectedAssemblyRecipeId,
    getRecipeDefaults,
    saveRecipeDefaults,
    getEndpointStart,
  };
}

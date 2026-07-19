// =====================================================
// Pipe run end terminations — Open / Cap / Plug / Fixture
// =====================================================

import { pipeSizeKeyToInches, getPipeFittingCost } from './price-defaults.js';
import {
  buildFixtureConnectionFitting,
  getFixtureConnectionTemplate,
  FIXTURE_CONNECTION_CATALOG,
} from './fixture-connections.js';

export function defaultPipeTerminations() {
  return {
    start: { kind: 'open' },
    end: { kind: 'open' },
  };
}

export function normalizePipeTerminations(raw) {
  const d = defaultPipeTerminations();
  if (!raw || typeof raw !== 'object') return d;
  const normOne = (t, fallback, which) => {
    if (!t || typeof t !== 'object') return { ...fallback };
    const kind = ['open', 'cap', 'plug', 'fixture'].includes(t.kind) ? t.kind : 'open';
    const out = { kind };
    if (t.fittingId != null) out.fittingId = t.fittingId;
    if (t.fixtureConnectionId) out.fixtureConnectionId = t.fixtureConnectionId;
    if (t.fixtureFittingId != null) out.fixtureFittingId = t.fixtureFittingId;
    // Tee-branched runs: start stays open but remembers the parent tee (docs / panel only).
    if (which === 'start' && t.linkedTeeFittingId != null) {
      out.linkedTeeFittingId = t.linkedTeeFittingId;
    }
    return out;
  };
  return {
    start: normOne(raw.start, d.start, 'start'),
    end: normOne(raw.end, d.end, 'end'),
  };
}

/** True when start is locked to a tee outlet (no cap/plug/fixture). */
export function isPipeStartTeeLinked(terms) {
  return !!(terms && terms.start && terms.start.linkedTeeFittingId != null);
}

export function ensurePipeTerminations(meas) {
  if (!meas || !meas.pipe) return null;
  meas.pipe.terminations = normalizePipeTerminations(meas.pipe.terminations);
  return meas.pipe.terminations;
}

/** Bearing of last segment (deg, canvas Y-down). */
export function pipeRunEndRotationDeg(points) {
  const pts = points || [];
  if (pts.length < 2) return 0;
  const a = pts[pts.length - 2];
  const b = pts[pts.length - 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

/** Bearing of first segment. */
export function pipeRunStartRotationDeg(points) {
  const pts = points || [];
  if (pts.length < 2) return 0;
  const a = pts[0];
  const b = pts[1];
  const dx = a.x - b.x; // outward from run at start
  const dy = a.y - b.y;
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

export function pipeEndpointPoint(meas, which) {
  const pts = (meas && meas.points) || [];
  if (!pts.length) return null;
  return which === 'start' ? pts[0] : pts[pts.length - 1];
}

export function pipeEndpointRotation(meas, which) {
  if (which === 'start') return pipeRunStartRotationDeg(meas.points);
  return pipeRunEndRotationDeg(meas.points);
}

export function terminationLabel(kind) {
  if (kind === 'cap') return 'Cap';
  if (kind === 'plug') return 'Plug';
  if (kind === 'fixture') return 'Fixture';
  if (kind === 'tee') return 'Tee';
  return 'Open';
}

/** Fixture templates filtered by pipe service (fallback: all). Prefer matching material. */
export function fixtureTemplatesForPipeService(service, material) {
  const svc = String(service || '').toLowerCase();
  const mat = String(material || '').toLowerCase();
  const all = FIXTURE_CONNECTION_CATALOG || [];
  let matched = all.filter((t) => String(t.service || '').toLowerCase() === svc);
  if (!matched.length) matched = all.slice();
  if (mat) {
    const isCopper = mat.startsWith('copper');
    const matMatch = matched.filter((t) => {
      const tm = String(t.material || '').toLowerCase();
      if (isCopper) return tm.startsWith('copper');
      return tm === mat || (!tm.startsWith('copper') && (mat === 'pvc' || mat === 'cpvc' || mat === 'abs'));
    });
    if (matMatch.length) return matMatch;
  }
  return matched;
}

/**
 * Build a pageFitting marker for cap/plug at a run endpoint.
 */
export function buildPipeEndCapFitting(meas, which, kind, opts = {}) {
  const pt = pipeEndpointPoint(meas, which);
  if (!pt || !meas.pipe) return null;
  const type = kind === 'plug' ? 'plug' : 'cap';
  const sizeKey = meas.pipe.sizeKey || '3/4';
  const material = meas.pipe.material || 'pvc';
  const copperType = meas.pipe.copperType || null;
  const diameterIn = meas.pipe.diameterIn || pipeSizeKeyToInches(sizeKey);
  return {
    type,
    pipeFitting: true,
    pipeEndTermination: true,
    terminationEnd: which === 'start' ? 'start' : 'end',
    manualPipeInsert: true,
    manual: true,
    sourceMeasurementId: meas.id,
    x: pt.x,
    y: pt.y,
    rotation: pipeEndpointRotation(meas, which),
    mirrored: false,
    shape: 'round',
    sizeA: String(diameterIn),
    sizeB: '',
    sizeKey,
    diameterIn,
    material,
    copperType,
    service: meas.pipe.service || null,
    phase: opts.phase || meas.phase || 'rough',
    materialCost: getPipeFittingCost(material, type, sizeKey, opts.priceBookCache, copperType),
    laborHrs: null,
    laborRate: null,
    costGroup: opts.costGroup || null,
    costOverride: false,
    systemSymbol: meas.systemSymbol || null,
    label: null,
    _noLabel: true,
  };
}

/**
 * Cost row for meas.pipeFittings (compiler).
 */
export function buildPipeEndCapPipeFittingRow(fitting) {
  if (!fitting) return null;
  return {
    type: fitting.type,
    sizeKey: fitting.sizeKey || '',
    manual: true,
    termination: fitting.terminationEnd || 'end',
    fittingId: fitting.id,
  };
}

/**
 * Build fixture connection at run end, inlet facing into the pipe.
 */
export function buildPipeEndFixtureFitting(meas, which, fixtureConnectionId, opts = {}) {
  const pt = pipeEndpointPoint(meas, which);
  if (!pt || !meas.pipe) return null;
  const t = getFixtureConnectionTemplate(fixtureConnectionId);
  if (!t) return null;
  // Inlet faces incoming pipe: rotate so schematic inlet (top/-Y) aligns with
  // direction from last segment toward the endpoint (flow direction).
  // Schematic inlet is at top (angle -90° in local space). World rotation R means
  // local -Y maps to angle R-90. We want that = end bearing of last segment.
  const flowDeg = which === 'start'
    ? pipeRunStartRotationDeg(meas.points) + 180
    : pipeRunEndRotationDeg(meas.points);
  const rotation = flowDeg + 90;

  const base = buildFixtureConnectionFitting(fixtureConnectionId, {
    x: pt.x,
    y: pt.y,
    rotation,
    sizeKey: meas.pipe.sizeKey || t.defaultSizeKey,
    material: meas.pipe.material || t.material,
    copperType: meas.pipe.copperType || t.copperType || null,
    phase: opts.phase || meas.phase || 'rough',
    systemSymbol: meas.systemSymbol || null,
  });
  if (!base) return null;
  return {
    ...base,
    sourceMeasurementId: meas.id,
    terminationEnd: which === 'start' ? 'start' : 'end',
    pipeEndTermination: true,
  };
}

/** Clear termination cost rows for one end from meas.pipeFittings. */
export function clearPipeEndFittingRows(meas, which) {
  if (!meas || !Array.isArray(meas.pipeFittings)) return;
  const end = which === 'start' ? 'start' : 'end';
  meas.pipeFittings = meas.pipeFittings.filter(
    (f) => !(f && f.manual && f.termination === end)
  );
}

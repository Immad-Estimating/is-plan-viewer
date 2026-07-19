// =====================================================
// IS Plan Viewer — Fixture Connection assemblies (v2)
// Predefined final-connection kits (not free-form assemblies).
// Each template expands to priced BOM parts (material + labor)
// from the Price Book — same idea as hanger assemblies.
// =====================================================

import {
  getPipeFittingCost,
  getPipeMaterialCostPerFt,
  pipeFittingPriceBookKey,
  pipeRunPriceBookKey,
  pipeLaborFamily,
  pipeSizeKeyToInches,
  LABOR_DEFAULTS,
  PIPE_RUN_LABOR_CATEGORY_KEYS,
  stripPipeSpecInfix,
} from './price-defaults.js';

/**
 * @typedef {object} FixturePartDef
 * @property {string} id
 * @property {string} label
 * @property {'pipe'|'fitting'} kind
 * @property {string} [fittingType]  Price-book fitting type (90el, ptrap, tee, coupling, …)
 * @property {string} [sizeFrom]     'drainSize' → placement sizeKey
 * @property {number} [qty]          EA count (fittings)
 * @property {number} [lengthFt]     LF for pipe parts
 * @property {number} [lengthIn]     Explicit intermediary length in inches (shown in BOM / image)
 * @property {string} [dimLabel]     Dimension callout, e.g. '9"'
 * @property {string} [image]        Optional part thumbnail path
 * @property {string} [note]
 */

/**
 * @typedef {object} FixtureTemplate
 * @property {string} id
 * @property {string} service
 * @property {string} label
 * @property {string} shortLabel
 * @property {string} description
 * @property {string|null} image       Assembly hero / “3D-style” product image
 * @property {string} glyph
 * @property {string} defaultSizeKey
 * @property {string} material
 * @property {string} [copperType]     type-l | type-m (hard copper)
 * @property {FixturePartDef[]} parts
 * @property {{ rough?: number, stocking?: number, lineset?: number }} [installLabor]
 *   Extra install labor for the connection as a whole (on top of part labor).
 */

/** @type {FixtureTemplate[]} */
export const FIXTURE_CONNECTION_CATALOG = [
  {
    id: 'cu-condensate-ptrap',
    service: 'condensate',
    label: 'CU Condensate P-Trap',
    shortLabel: 'CU Trap',
    description:
      'Standard condensing-unit condensate connection: adapter, drop, P-trap, turn, and stub to an open port for later pipe takeoff.',
    image: 'assets/fixture-connections/cu-condensate-ptrap.png',
    glyph: 'ptrap-drop',
    defaultSizeKey: '3/4',
    material: 'pvc',
    installLabor: { rough: 0.25, stocking: 0.04 },
    parts: [
      {
        id: 'adapter',
        label: 'Male adapter / coupling',
        kind: 'fitting',
        fittingType: 'coupling',
        sizeFrom: 'drainSize',
        qty: 1,
        image: 'assets/fixture-connections/part-coupling.png',
      },
      {
        id: 'drop',
        label: 'Vertical drop (PVC)',
        kind: 'pipe',
        sizeFrom: 'drainSize',
        lengthFt: 1.0,
        image: 'assets/fixture-connections/part-pipe.png',
      },
      {
        id: 'ptrap',
        label: 'P-trap',
        kind: 'fitting',
        fittingType: 'ptrap',
        sizeFrom: 'drainSize',
        qty: 1,
        image: 'assets/fixture-connections/part-ptrap.png',
      },
      {
        id: 'elbow',
        label: '90° elbow',
        kind: 'fitting',
        fittingType: '90el',
        sizeFrom: 'drainSize',
        qty: 1,
        image: 'assets/fixture-connections/part-90el.png',
      },
      {
        id: 'stub',
        label: 'Outlet stub (PVC)',
        kind: 'pipe',
        sizeFrom: 'drainSize',
        lengthFt: 0.5,
        image: 'assets/fixture-connections/part-pipe.png',
      },
    ],
  },
  {
    id: 'equip-condensate-ptrap',
    service: 'condensate',
    label: 'Equipment Condensate P-Trap',
    shortLabel: 'Equip Trap',
    description:
      'Generic equipment condensate trap kit (same BOM as CU). Swap sizes/material in the template library as standards evolve.',
    image: 'assets/fixture-connections/equip-condensate-ptrap.png',
    glyph: 'ptrap-drop',
    defaultSizeKey: '3/4',
    material: 'pvc',
    installLabor: { rough: 0.22, stocking: 0.04 },
    parts: [
      {
        id: 'adapter',
        label: 'Male adapter / coupling',
        kind: 'fitting',
        fittingType: 'coupling',
        sizeFrom: 'drainSize',
        qty: 1,
        image: 'assets/fixture-connections/part-coupling.png',
      },
      {
        id: 'drop',
        label: 'Vertical drop (PVC)',
        kind: 'pipe',
        sizeFrom: 'drainSize',
        lengthFt: 1.25,
        image: 'assets/fixture-connections/part-pipe.png',
      },
      {
        id: 'ptrap',
        label: 'P-trap',
        kind: 'fitting',
        fittingType: 'ptrap',
        sizeFrom: 'drainSize',
        qty: 1,
        image: 'assets/fixture-connections/part-ptrap.png',
      },
      {
        id: 'elbow',
        label: '90° elbow',
        kind: 'fitting',
        fittingType: '90el',
        sizeFrom: 'drainSize',
        qty: 1,
        image: 'assets/fixture-connections/part-90el.png',
      },
      {
        id: 'stub',
        label: 'Outlet stub (PVC)',
        kind: 'pipe',
        sizeFrom: 'drainSize',
        lengthFt: 0.5,
        lengthIn: 6,
        dimLabel: '6"',
        image: 'assets/fixture-connections/part-pipe.png',
      },
    ],
  },
  {
    id: 'copper-condensate-ptrap-vent',
    service: 'condensate',
    label: 'Copper Condensate P-Trap + Vent',
    shortLabel: 'Cu Trap+Vent',
    description:
      'Hard-copper Type M equipment condensate connection: equipment outlet → elbow down → one-piece P-trap (vertical inlet + horizontal trap arm — not a U-trap) → atmospheric vent tee → open drain port.',
    image: 'assets/fixture-connections/copper-condensate-ptrap-vent.png',
    glyph: 'ptrap-vent',
    defaultSizeKey: '3/4',
    material: 'copper-hard',
    copperType: 'type-m',
    installLabor: { rough: 0.35, stocking: 0.06 },
    parts: [
      {
        id: 'adapter',
        label: 'Sweat coupling (equipment)',
        kind: 'fitting',
        fittingType: 'coupling',
        sizeFrom: 'drainSize',
        qty: 1,
        image: 'assets/fixture-connections/part-cu-coupling.png',
        note: 'Full-size Type M connection at equipment drain pan outlet',
      },
      {
        id: 'equip-nipple',
        label: 'Equipment outlet nipple',
        kind: 'pipe',
        sizeFrom: 'drainSize',
        lengthIn: 2,
        lengthFt: 2 / 12,
        dimLabel: '2"',
        image: 'assets/fixture-connections/part-cu-pipe.png',
        note: 'Short Type M stub from equipment to inlet elbow',
      },
      {
        id: 'inlet-elbow',
        label: '90° elbow (equipment inlet)',
        kind: 'fitting',
        fittingType: '90el',
        sizeFrom: 'drainSize',
        qty: 1,
        image: 'assets/fixture-connections/part-cu-90el.png',
        note: 'Turns drain down from equipment into the trap drop',
      },
      {
        id: 'drop',
        label: 'Vertical drop to trap',
        kind: 'pipe',
        sizeFrom: 'drainSize',
        lengthIn: 6,
        lengthFt: 6 / 12,
        dimLabel: '6"',
        image: 'assets/fixture-connections/part-cu-pipe.png',
        note: 'Inlet drop below pan — sets trap seal depth',
      },
      {
        id: 'ptrap',
        label: 'Copper P-trap (1-piece)',
        kind: 'fitting',
        fittingType: 'ptrap',
        sizeFrom: 'drainSize',
        qty: 1,
        image: 'assets/fixture-connections/part-cu-ptrap.png',
        note: 'True P-trap: vertical inlet, water-seal bend, HORIZONTAL trap arm outlet — one fitting, not a U-trap',
      },
      {
        id: 'trap-outlet',
        label: 'Trap arm extension',
        kind: 'pipe',
        sizeFrom: 'drainSize',
        lengthIn: 3,
        lengthFt: 3 / 12,
        dimLabel: '3"',
        image: 'assets/fixture-connections/part-cu-pipe.png',
        note: 'Continues P-trap horizontal outlet to vent tee',
      },
      {
        id: 'vent-tee',
        label: 'Vent tee (branch up)',
        kind: 'fitting',
        fittingType: 'tee',
        sizeFrom: 'drainSize',
        qty: 1,
        image: 'assets/fixture-connections/part-cu-tee.png',
        note: 'Atmospheric vent after trap prevents siphoning of seal',
      },
      {
        id: 'vent-riser',
        label: 'Vent riser (open)',
        kind: 'pipe',
        sizeFrom: 'drainSize',
        lengthIn: 8,
        lengthFt: 8 / 12,
        dimLabel: '8"',
        image: 'assets/fixture-connections/part-cu-pipe.png',
        note: 'Open to atmosphere above drain pan waterline',
      },
      {
        id: 'outlet-stub',
        label: 'Drain outlet stub',
        kind: 'pipe',
        sizeFrom: 'drainSize',
        lengthIn: 6,
        lengthFt: 6 / 12,
        dimLabel: '6"',
        image: 'assets/fixture-connections/part-cu-pipe.png',
        note: 'Pitched open port for condensate drain takeoff',
      },
    ],
  },
];

export function fixtureConnectionGroups() {
  const map = new Map();
  for (const t of FIXTURE_CONNECTION_CATALOG) {
    if (!map.has(t.service)) map.set(t.service, []);
    map.get(t.service).push(t);
  }
  return [...map.entries()].map(([service, items]) => ({
    id: service,
    label: serviceLabel(service),
    items,
  }));
}

export function serviceLabel(service) {
  const s = String(service || '');
  if (s === 'condensate') return 'Condensate';
  if (s === 'plumbing') return 'Plumbing';
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Other';
}

export function getFixtureConnectionTemplate(id) {
  return FIXTURE_CONNECTION_CATALOG.find((t) => t.id === id) || null;
}

export function listFixtureConnectionServices() {
  return [...new Set(FIXTURE_CONNECTION_CATALOG.map((t) => t.service))];
}

function _laborFromDefaults(pbKey, familyKey, baseTypeKey) {
  const keys = [];
  const push = (k) => {
    if (!k || keys.includes(k)) return;
    keys.push(k);
    const stripped = stripPipeSpecInfix(k);
    if (stripped && stripped !== k && !keys.includes(stripped)) keys.push(stripped);
    // Drop trailing size token (e.g. -3/4, -1-1/2)
    const noSize = k.replace(/-(?:\d+(?:-\d+)?\/\d+|\d+)$/, '');
    if (noSize && noSize !== k && !keys.includes(noSize)) keys.push(noSize);
    const noSizeStrip = stripPipeSpecInfix(noSize);
    if (noSizeStrip && !keys.includes(noSizeStrip)) keys.push(noSizeStrip);
  };
  push(pbKey);
  push(familyKey);
  push(baseTypeKey);
  for (const k of keys) {
    const bd = LABOR_DEFAULTS && LABOR_DEFAULTS[k];
    if (bd && typeof bd === 'object') {
      const out = {};
      for (const cat of PIPE_RUN_LABOR_CATEGORY_KEYS) {
        if (bd[cat] != null) out[cat] = Number(bd[cat]) || 0;
      }
      if (Object.keys(out).length) return out;
    }
  }
  return {};
}

function _sumCatHrs(bd) {
  return PIPE_RUN_LABOR_CATEGORY_KEYS.reduce((s, k) => s + (Number(bd[k]) || 0), 0);
}

/**
 * Resolve BOM with material $ and labor hrs from Price Book / seeds.
 * @param {string|object} templateOrId
 * @param {object} opts
 * @param {string} [opts.sizeKey]
 * @param {string} [opts.material]
 * @param {string} [opts.copperType]
 * @param {object} [opts.priceBookCache]
 * @param {number} [opts.laborRate]  $/hr for display totals
 * @param {function} [opts.getLaborBreakdown] optional override (compiler passes PB-aware fn)
 */
export function resolveFixtureConnectionBom(templateOrId, opts = {}) {
  const t = typeof templateOrId === 'string'
    ? getFixtureConnectionTemplate(templateOrId)
    : templateOrId;
  if (!t) return [];

  const sizeKey = opts.sizeKey || t.defaultSizeKey || '3/4';
  const material = opts.material || t.material || 'pvc';
  const copperType = opts.copperType || t.copperType || null;
  const cache = opts.priceBookCache || null;
  const laborRate = opts.laborRate != null ? Number(opts.laborRate) : 0;
  const getLab = typeof opts.getLaborBreakdown === 'function'
    ? opts.getLaborBreakdown
    : (key) => _laborFromDefaults(key, null, null);

  const family = pipeLaborFamily(material);
  const lines = [];

  for (const p of t.parts || []) {
    const sz = p.sizeFrom ? sizeKey : (p.sizeKey || sizeKey);
    const qty = p.qty != null ? Number(p.qty) : 1;
    let lengthFt = p.lengthFt != null ? Number(p.lengthFt) : 0;
    if ((!lengthFt || lengthFt <= 0) && p.lengthIn != null) lengthFt = Number(p.lengthIn) / 12;
    const dimLabel = p.dimLabel || (p.lengthIn != null ? `${p.lengthIn}"` : null);
    const sizeTag = sz ? ` ${sz}"` : '';
    const dimTag = dimLabel ? ` · ${dimLabel}` : '';

    if (p.kind === 'pipe') {
      const runKey = pipeRunPriceBookKey(material, sz, copperType);
      const familyRunKey = pipeRunPriceBookKey(family, sz);
      const perFt = getPipeMaterialCostPerFt(material, sz, cache, copperType);
      const matCost = perFt * lengthFt;
      let labBd = getLab(runKey);
      if (!Object.keys(labBd).length) labBd = getLab(familyRunKey);
      if (!Object.keys(labBd).length) labBd = _laborFromDefaults(runKey, familyRunKey, 'pipe-' + family);
      // Scale run labor by length
      const scaled = {};
      for (const cat of PIPE_RUN_LABOR_CATEGORY_KEYS) {
        scaled[cat] = (Number(labBd[cat]) || 0) * lengthFt;
      }
      const laborHrs = _sumCatHrs(scaled);
      lines.push({
        id: p.id,
        label: p.label + sizeTag + dimTag,
        kind: 'pipe',
        fittingType: null,
        sizeKey: sz,
        qty: lengthFt,
        unit: 'LF',
        lengthIn: p.lengthIn != null ? Number(p.lengthIn) : (lengthFt * 12),
        dimLabel,
        image: p.image || null,
        priceBookKey: runKey,
        materialCost: matCost,
        laborCatHrs: scaled,
        laborHrs,
        laborCost: laborHrs * laborRate,
        totalCost: matCost + laborHrs * laborRate,
        note: p.note || null,
      });
      continue;
    }

    // fitting
    const fType = p.fittingType || 'coupling';
    const fitKey = pipeFittingPriceBookKey(material, fType, sz, copperType);
    const familyFitKey = pipeFittingPriceBookKey(family, fType, sz);
    const baseFitKey = 'pipe-' + family + '-' + fType;
    const eachMat = getPipeFittingCost(material, fType, sz, cache, copperType);
    const matCost = eachMat * qty;
    let labBd = getLab(fitKey);
    if (!Object.keys(labBd).length) labBd = getLab(familyFitKey);
    if (!Object.keys(labBd).length) labBd = getLab(baseFitKey);
    if (!Object.keys(labBd).length) labBd = _laborFromDefaults(fitKey, familyFitKey, baseFitKey);
    const scaled = {};
    for (const cat of PIPE_RUN_LABOR_CATEGORY_KEYS) {
      scaled[cat] = (Number(labBd[cat]) || 0) * qty;
    }
    const laborHrs = _sumCatHrs(scaled);
    lines.push({
      id: p.id,
      label: p.label + sizeTag,
      kind: 'fitting',
      fittingType: fType,
      sizeKey: sz,
      qty,
      unit: 'EA',
      lengthIn: null,
      dimLabel: null,
      image: p.image || null,
      priceBookKey: fitKey,
      materialCost: matCost,
      laborCatHrs: scaled,
      laborHrs,
      laborCost: laborHrs * laborRate,
      totalCost: matCost + laborHrs * laborRate,
      note: p.note || null,
    });
  }

  // Assembly install labor (no material)
  const inst = t.installLabor || {};
  const instBd = {};
  let hasInst = false;
  for (const cat of PIPE_RUN_LABOR_CATEGORY_KEYS) {
    const v = Number(inst[cat]) || 0;
    instBd[cat] = v;
    if (v > 0) hasInst = true;
  }
  if (hasInst) {
    const laborHrs = _sumCatHrs(instBd);
    lines.push({
      id: 'install',
      label: t.label + ' — install',
      kind: 'labor',
      fittingType: null,
      sizeKey: sizeKey,
      qty: 1,
      unit: 'EA',
      lengthIn: null,
      dimLabel: null,
      image: t.image || null,
      priceBookKey: 'fixture-' + t.id + '-install',
      materialCost: 0,
      laborCatHrs: instBd,
      laborHrs,
      laborCost: laborHrs * laborRate,
      totalCost: laborHrs * laborRate,
      note: 'Fixture connection install labor',
    });
  }

  return lines;
}

/** Sums for palette / panel headers. */
export function summarizeFixtureConnectionBom(lines) {
  const list = lines || [];
  return {
    materialCost: list.reduce((s, r) => s + (Number(r.materialCost) || 0), 0),
    laborHrs: list.reduce((s, r) => s + (Number(r.laborHrs) || 0), 0),
    laborCost: list.reduce((s, r) => s + (Number(r.laborCost) || 0), 0),
    totalCost: list.reduce((s, r) => s + (Number(r.totalCost) || 0), 0),
    partCount: list.filter((r) => r.kind !== 'labor').length,
  };
}

/** Build a new pageFitting record for a template at (x,y). */
export function buildFixtureConnectionFitting(templateId, opts = {}) {
  const t = getFixtureConnectionTemplate(templateId);
  if (!t) return null;
  const sizeKey = opts.sizeKey || t.defaultSizeKey || '3/4';
  const diameterIn = pipeSizeKeyToInches(sizeKey);
  const material = opts.material || t.material || 'pvc';
  const copperType = opts.copperType != null
    ? opts.copperType
    : (t.copperType || null);
  return {
    type: 'fixture_connection',
    fixtureConnectionId: t.id,
    fixtureService: t.service,
    fixtureLabel: t.label,
    glyph: t.glyph || 'ptrap-drop',
    fixtureImage: t.image || null,
    x: opts.x != null ? opts.x : 0,
    y: opts.y != null ? opts.y : 0,
    rotation: opts.rotation != null ? opts.rotation : 0,
    mirrored: !!opts.mirrored,
    shape: 'round',
    sizeA: String(diameterIn),
    sizeB: '',
    sizeKey,
    diameterIn,
    material,
    copperType: copperType || null,
    label: null,
    phase: opts.phase || 'rough',
    materialCost: null,
    laborHrs: null,
    laborRate: null,
    costGroup: opts.costGroup || null,
    costOverride: false,
    systemSymbol: opts.systemSymbol || null,
    fixtureConnection: true,
    _noLabel: false,
  };
}

export function fixtureConnectionDisplayName(f) {
  if (!f) return 'Fixture Connection';
  if (f.fixtureLabel) return f.fixtureLabel;
  const t = getFixtureConnectionTemplate(f.fixtureConnectionId);
  return (t && t.label) || 'Fixture Connection';
}

/** Convenience: costed BOM for a placed fitting. */
export function costedBomForFitting(f, opts = {}) {
  if (!f) return [];
  const t = getFixtureConnectionTemplate(f.fixtureConnectionId);
  return resolveFixtureConnectionBom(f.fixtureConnectionId, {
    sizeKey: f.sizeKey,
    material: f.material || (t && t.material),
    copperType: f.copperType || (t && t.copperType),
    priceBookCache: opts.priceBookCache,
    laborRate: opts.laborRate,
    getLaborBreakdown: opts.getLaborBreakdown,
  });
}

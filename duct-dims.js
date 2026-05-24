// Rectangular duct internal vs true (outer) dimensions for lined duct runs.
// Stored duct.dims are always internal plan sizes; true = internal + 2× liner per side.

export function parseRectDimsFromStr(dimsStr) {
  if (!dimsStr || !String(dimsStr).includes('x')) return null;
  const m = String(dimsStr).match(/^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const W = parseFloat(m[1]);
  const H = parseFloat(m[2]);
  if (!W || !H) return null;
  return { W, H };
}

export function formatRectDims(W, H) {
  const w = Math.round(W * 1000) / 1000;
  const h = Math.round(H * 1000) / 1000;
  return `${w}x${h}`;
}

export function getOuterRectDims(internalW, internalH, linerIn) {
  const liner = parseFloat(linerIn) || 0;
  if (liner <= 0) return { W: internalW, H: internalH };
  return { W: internalW + 2 * liner, H: internalH + 2 * liner };
}

export function rectPerimeterFt(W, H) {
  return (2 * (W + H)) / 12;
}

/** Resolve internal/true sizes for a rect duct config or measurement duct object. */
export function resolveRectDuctDimensionSet(duct, lined) {
  if (!duct || duct.type !== 'rect') return null;
  const internal = parseRectDimsFromStr(duct.dims);
  if (!internal) return null;
  const linerIn = lined && duct.liner > 0 ? parseFloat(duct.liner) : 0;
  const trueDims = getOuterRectDims(internal.W, internal.H, linerIn);
  return {
    linerIn,
    internal,
    true: trueDims,
    internalStr: formatRectDims(internal.W, internal.H),
    trueStr: formatRectDims(trueDims.W, trueDims.H),
    hasLiner: linerIn > 0,
  };
}

/** Resolve from stack item sizeA × sizeB (inches). */
export function resolveRectDuctDimensionSetFromSizes(sizeA, sizeB, linerIn, lined) {
  const W = parseFloat(sizeA);
  const H = parseFloat(sizeB);
  if (!W || !H) return null;
  const internal = { W, H };
  const liner = lined && linerIn > 0 ? parseFloat(linerIn) : 0;
  const trueDims = getOuterRectDims(W, H, liner);
  return {
    linerIn: liner,
    internal,
    true: trueDims,
    internalStr: formatRectDims(W, H),
    trueStr: formatRectDims(trueDims.W, trueDims.H),
    hasLiner: liner > 0,
  };
}

export function getCompilerDisplaySize(row, viewMode) {
  if (row._sizeInternal != null && row._sizeTrue != null && row._sizeInternal !== row._sizeTrue) {
    return viewMode === 'true' ? row._sizeTrue : row._sizeInternal;
  }
  return row._sizeInternal || row._size || '?';
}

export const DIMENSION_VIEW_STORAGE_PREFIX = 'isplan_compiler_dim_view_';

export function loadStoredDimensionView(projectId) {
  if (!projectId) return 'internal';
  try {
    const v = localStorage.getItem(DIMENSION_VIEW_STORAGE_PREFIX + projectId);
    return v === 'true' ? 'true' : 'internal';
  } catch (e) {
    return 'internal';
  }
}

/** Duct object with dims set to true outer when lined rect (for shell, insulation, connectors). */
export function getDuctWithPricingDims(duct, lined) {
  if (!duct) return duct;
  if (duct.type !== 'rect') return duct;
  const ds = resolveRectDuctDimensionSet(duct, lined);
  if (!ds || !ds.hasLiner) return duct;
  return { ...duct, dims: ds.trueStr, _shellDims: true };
}

/** Rect duct only — liner takeoff is not configured for round/oval runs yet. */
export function isRectDuctLined(duct, lined) {
  if (!duct || duct.type !== 'rect') return false;
  if (lined) return true;
  return parseFloat(duct.liner) > 0;
}

function parseRoundDuctDiameterIn(dimsStr) {
  if (!dimsStr) return null;
  const d = parseFloat(String(dimsStr).split('x')[0]);
  return Number.isFinite(d) && d > 0 ? d : null;
}

/** External wrap thickness (in) when insulation is enabled on a duct run. */
export function getExternalInsulationThicknessIn(externalInsulation, defaultThicknessIn = 1.5) {
  if (!externalInsulation || externalInsulation.enabled === false) return 0;
  const t = parseFloat(externalInsulation.thicknessIn);
  if (Number.isFinite(t) && t > 0) return t;
  const fallback = parseFloat(defaultThicknessIn);
  return Number.isFinite(fallback) && fallback > 0 ? fallback : 0;
}

export function expandRectDimsForInsulation(W, H, insulationIn) {
  const ins = parseFloat(insulationIn) || 0;
  if (ins <= 0) return { W, H };
  return { W: W + 2 * ins, H: H + 2 * ins };
}

export function expandDiameterForInsulation(diameterIn, insulationIn) {
  const d = parseFloat(diameterIn) || 0;
  const ins = parseFloat(insulationIn) || 0;
  if (d <= 0 || ins <= 0) return d;
  return d + 2 * ins;
}

/**
 * Sheet-metal shell used for hanger wrap (rect true outer when lined; oval/round use stored dims).
 * Liner is applied for rect only — round/oval liner takeoff is not configured yet.
 */
export function resolveDuctShellDimsForHanger(duct, lined) {
  if (!duct || !duct.dims) return null;
  const type = duct.type || 'round';
  if (type === 'flex') {
    const D = parseRoundDuctDiameterIn(duct.dims);
    return D ? { type, D, isRound: true } : null;
  }
  if (type === 'rect') {
    const ds = resolveRectDuctDimensionSet(duct, isRectDuctLined(duct, lined));
    if (!ds) return null;
    const shell = ds.hasLiner ? ds.true : ds.internal;
    return { type, W: shell.W, H: shell.H, isRound: false };
  }
  if (type === 'oval') {
    const parsed = parseRectDimsFromStr(duct.dims);
    if (!parsed) return null;
    return { type, W: parsed.W, H: parsed.H, isRound: false };
  }
  const D = parseRoundDuctDiameterIn(duct.dims);
  if (!D) return null;
  return { type, D, isRound: true };
}

/**
 * Outermost hang surface for strap/wire sizing: shell + external wrap when enabled.
 * Structure drop is still measured to this outer bottom surface.
 */
export function getHangerSizingDims(duct, lined, externalInsulation = null) {
  if (!duct) return '';
  const shell = resolveDuctShellDimsForHanger(duct, lined);
  if (!shell) return duct.dims || '';

  const ext = externalInsulation != null ? externalInsulation : duct.externalInsulation;
  const insIn = shell.type === 'flex' ? 0 : getExternalInsulationThicknessIn(ext);

  if (shell.isRound) {
    const hangD = expandDiameterForInsulation(shell.D, insIn);
    return String(Math.round(hangD * 1000) / 1000);
  }

  const hang = expandRectDimsForInsulation(shell.W, shell.H, insIn);
  return formatRectDims(hang.W, hang.H);
}

/** Analysis panel label (may show internal → true when lined). */
export function formatMeasurementDuctSizeDisplay(duct, lined, viewMode) {
  if (!duct || !duct.dims) return '';
  if (duct.type !== 'rect') return duct.dims;
  const ds = resolveRectDuctDimensionSet(duct, lined);
  if (!ds) return duct.dims;
  if (!ds.hasLiner) return ds.internalStr;
  if (viewMode === 'true') return ds.trueStr;
  return `${ds.internalStr} \u2192 ${ds.trueStr}`;
}

/** Canvas / hanger labels: single dimension only (internal or user-selected view). */
export function getCanvasDuctSizeLabel(duct, lined, viewMode) {
  if (!duct || !duct.dims) return '';
  if (duct.type !== 'rect') return duct.dims;
  const ds = resolveRectDuctDimensionSet(duct, lined);
  if (!ds) return duct.dims;
  if (!ds.hasLiner || viewMode !== 'true') return ds.internalStr;
  return ds.trueStr;
}

/** Rect fitting sizes: internal = plan/connection; true = outer shell for sheet metal & labor classes. */
/** Read liner thickness for rect fitting placement (same project defaults as rect duct). */
export function getFittingLinerThicknessIn(linerIn, shape) {
  const s = shape || 'rect';
  if (s !== 'rect' && s !== 'oval') return 0;
  const thick = parseFloat(linerIn);
  return thick > 0 ? thick : 0;
}

/** Liner thickness (in) from a persisted fitting or stack item. */
export function parseFittingLinerIn(fitting) {
  return parseFloat(fitting?.linerThicknessIn ?? fitting?.linerThickness ?? fitting?.liner) || 0;
}

/** Price-book / stored cost lookup size for a rect fitting (outer when lined). */
export function getRectFittingPricingSizeKey(type, sizeA, sizeB, linerIn, lined) {
  const ds = resolveRectFittingDimensionSetFromSizes(sizeA, sizeB, linerIn, lined);
  if (!ds || !ds.hasLiner) return { sizeA: sizeA || '', sizeB: sizeB || '' };
  if (type === 'boot' && ds.branchTrue) {
    return {
      sizeA: formatRectDims(ds.mainTrue.W, ds.mainTrue.H),
      sizeB: formatRectDims(ds.branchTrue.W, ds.branchTrue.H),
    };
  }
  return { sizeA: formatRectDims(ds.mainTrue.W, ds.mainTrue.H), sizeB: sizeB || '' };
}

/** Analysis panel label for rect fittings (internal → true when lined). */
export function formatFittingSizeDisplay(sizeA, sizeB, shape, lined, linerIn, viewMode) {
  if (shape !== 'rect' && shape !== 'oval') {
    return sizeA + (sizeB ? '/' + sizeB : '');
  }
  const ds = resolveRectFittingDimensionSetFromSizes(sizeA, sizeB, linerIn, lined);
  if (!ds) return sizeA + (sizeB ? '/' + sizeB : '');
  if (!ds.hasLiner) return ds.internalStr.replace('\u00d7', '/');
  if (viewMode === 'true') return ds.trueStr.replace('\u00d7', '/');
  return `${ds.internalStr.replace('\u00d7', '/')} \u2192 ${ds.trueStr.replace('\u00d7', '/')}`;
}

export function resolveRectFittingDimensionSetFromSizes(sizeA, sizeB, linerIn, lined) {
  const norm = (s) => String(s || '').trim().replace('\u00d7', 'x');
  const mainI = parseRectDimsFromStr(norm(sizeA));
  if (!mainI) return null;
  const branchI = sizeB ? parseRectDimsFromStr(norm(sizeB)) : null;
  const liner = lined && linerIn > 0 ? parseFloat(linerIn) : 0;
  const mainT = getOuterRectDims(mainI.W, mainI.H, liner);
  const branchT = branchI ? getOuterRectDims(branchI.W, branchI.H, liner) : null;
  const internalLabel = formatRectDims(mainI.W, mainI.H)
    + (branchI ? '\u00d7' + formatRectDims(branchI.W, branchI.H) : '');
  const trueLabel = formatRectDims(mainT.W, mainT.H)
    + (branchT ? '\u00d7' + formatRectDims(branchT.W, branchT.H) : '');
  return {
    linerIn: liner,
    hasLiner: liner > 0,
    mainInternal: mainI,
    mainTrue: mainT,
    branchInternal: branchI,
    branchTrue: branchT,
    internalStr: internalLabel,
    trueStr: trueLabel,
  };
}

/**
 * Slip-and-drive joint shell size (inches W×H) for takeoff: outer metal perimeter at the joint.
 * sizeA/sizeB are always stored as internal plan sizes; liner is applied once here.
 */
export function getRectJointShellSizeStr(sizeA, sizeB, linerIn, lined) {
  const ds = resolveRectFittingDimensionSetFromSizes(sizeA, sizeB, linerIn, lined);
  if (!ds) return String(sizeA || '?').trim();
  if (ds.hasLiner) {
    return formatRectDims(ds.mainTrue.W, ds.mainTrue.H);
  }
  return formatRectDims(ds.mainInternal.W, ds.mainInternal.H);
}

/** Compiler / grouping: joint rows use a single shell size (internal === true on the joint). */
export function getRectJointCompilerDisplaySizes(sizeA, sizeB, linerIn, lined) {
  const shell = getRectJointShellSizeStr(sizeA, sizeB, linerIn, lined);
  return { sizeInternal: shell, sizeTrue: shell, shellStr: shell };
}

export function isRectSlipDriveJointItem(item = {}) {
  if (item.type === 'ductJoint') return true;
  if (!item.autoCoupling) return false;
  const shape = item.shape || inferFittingShape(item);
  return shape === 'rect' || shape === 'oval';
}

/** Auto-placed rect/oval section joints: compiler uses connector rows only (no Duct Joint fitting row). */
export function isAutoRectSlipDriveSectionJoint(item = {}) {
  if (!item || !item.autoCoupling) return false;
  return isRectSlipDriveJointItem(item);
}

/** Max of WxH sides, or bare diameter (inches). Matches index.html parseDimension. */
export function parseCharacteristicDimInches(dimStr) {
  if (dimStr == null || dimStr === '') return 14;
  const s = String(dimStr).trim().replace(/\u00d7/gi, 'x');
  if (s.includes('x')) {
    const parts = s.split('x').map(v => parseFloat(v.trim())).filter(n => Number.isFinite(n) && n > 0);
    if (parts.length === 0) return 14;
    return Math.max(...parts);
  }
  const d = parseFloat(s);
  return d > 0 ? d : 14;
}

/** Main cross-section W×H (inches) from separate fields or a single WxH string. */
export function parseRectFittingMainInternal(wOrSizeA, h) {
  if (h !== undefined && h !== null && String(h).trim() !== '') {
    const W = parseFloat(wOrSizeA);
    const H = parseFloat(h);
    if (!Number.isFinite(W) || W <= 0 || !Number.isFinite(H) || H <= 0) return null;
    return { W, H };
  }
  return parseRectDimsFromStr(String(wOrSizeA || '').trim().replace(/\u00d7/gi, 'x'));
}

/** Shape for liner/canvas rules: explicit shape, else WxH in sizeA → rect. */
export function inferFittingShape(fitting) {
  if (fitting && fitting.shape) return fitting.shape;
  if (fitting && typeof fitting.sizeA === 'string' && fitting.sizeA.indexOf('x') !== -1) return 'rect';
  return 'round';
}

function characteristicInchesFromRectDims(dims) {
  if (!dims) return 14;
  return Math.max(dims.W, dims.H);
}

function resolveBranchCharacteristicInches(sizeB, linerIn, hasLiner) {
  if (sizeB == null || String(sizeB).trim() === '') return null;
  const norm = String(sizeB).trim().replace(/\u00d7/gi, 'x');
  if (norm.includes('x')) {
    const internal = parseRectDimsFromStr(norm);
    if (!internal) return null;
    const trueDims = getOuterRectDims(internal.W, internal.H, hasLiner ? linerIn : 0);
    return {
      internalIn: characteristicInchesFromRectDims(internal),
      trueIn: characteristicInchesFromRectDims(trueDims),
    };
  }
  const internalIn = parseCharacteristicDimInches(norm);
  const liner = hasLiner ? parseFloat(linerIn) || 0 : 0;
  const trueIn = liner > 0 ? internalIn + 2 * liner : internalIn;
  return { internalIn, trueIn };
}

/**
 * Canvas pixel sizes for rect/oval fitting render (liner + insulation phases).
 * outer* = true shell; inner* = plan/connection; linerPx = outerHalf − innerHalf in px.
 * Matches drawFitting fallbacks when sizeB is empty (D2 = D × 0.7 in px).
 *
 * @param {object} fitting - page fitting with sizeA, sizeB, shape, liner, lined
 * @param {(inches: number) => number} inchesToPx
 */
export function resolveRectFittingCanvasSizes(fitting, inchesToPx) {
  if (typeof inchesToPx !== 'function') {
    throw new Error('resolveRectFittingCanvasSizes requires inchesToPx');
  }

  const shape = inferFittingShape(fitting);
  const linerRaw = parseFloat(fitting?.linerThicknessIn ?? fitting?.liner) || 0;
  const linedFlag = !!(fitting?.lined || linerRaw > 0);
  const linerIn = getFittingLinerThicknessIn(linerRaw, shape);

  const dimSet = (shape === 'rect' || shape === 'oval')
    ? resolveRectFittingDimensionSetFromSizes(
        fitting?.sizeA,
        fitting?.sizeB,
        linerIn,
        linedFlag || linerIn > 0,
      )
    : null;

  const legacyDIn = parseCharacteristicDimInches(fitting?.sizeA);
  const legacyDPx = inchesToPx(legacyDIn);

  if (!dimSet) {
    const branch = resolveBranchCharacteristicInches(fitting?.sizeB, 0, false);
    const outerD2 = branch
      ? inchesToPx(branch.trueIn)
      : legacyDPx * 0.7;
    return {
      shape,
      lined: false,
      hasLiner: false,
      linerIn: 0,
      linerPx: 0,
      dimSet: null,
      outerD: legacyDPx,
      innerD: legacyDPx,
      outerD2,
      innerD2: outerD2,
      outerW: null,
      outerH: null,
      innerW: null,
      innerH: null,
      mainInternal: null,
      mainTrue: null,
      branchInternal: null,
      branchTrue: null,
      legacyD: legacyDPx,
      legacyD2: outerD2,
    };
  }

  const hasLiner = dimSet.hasLiner;
  const outerD = inchesToPx(characteristicInchesFromRectDims(dimSet.mainTrue));
  const innerD = inchesToPx(characteristicInchesFromRectDims(dimSet.mainInternal));

  let outerD2;
  let innerD2;
  if (dimSet.branchTrue && dimSet.branchInternal) {
    outerD2 = inchesToPx(characteristicInchesFromRectDims(dimSet.branchTrue));
    innerD2 = inchesToPx(characteristicInchesFromRectDims(dimSet.branchInternal));
  } else {
    const branch = resolveBranchCharacteristicInches(fitting?.sizeB, linerIn, hasLiner);
    if (branch) {
      outerD2 = inchesToPx(branch.trueIn);
      innerD2 = inchesToPx(branch.internalIn);
    } else {
      outerD2 = outerD * 0.7;
      innerD2 = innerD * 0.7;
    }
  }

  const linerPx = hasLiner ? Math.max(0, (outerD - innerD) / 2) : 0;

  return {
    shape,
    lined: linedFlag && linerIn > 0,
    hasLiner,
    linerIn: dimSet.linerIn,
    linerPx,
    dimSet,
    outerD,
    innerD,
    outerD2,
    innerD2,
    outerW: inchesToPx(dimSet.mainTrue.W),
    outerH: inchesToPx(dimSet.mainTrue.H),
    innerW: inchesToPx(dimSet.mainInternal.W),
    innerH: inchesToPx(dimSet.mainInternal.H),
    mainInternal: dimSet.mainInternal,
    mainTrue: dimSet.mainTrue,
    branchInternal: dimSet.branchInternal,
    branchTrue: dimSet.branchTrue,
    legacyD: innerD,
    legacyD2: innerD2,
  };
}

/** Whether canvas should draw inner shell + hatch (same threshold spirit as duct runs). */
export function shouldDrawFittingLinerOnCanvas(sizes) {
  return !!(sizes && sizes.hasLiner && sizes.linerPx >= 1 && sizes.innerD > 2);
}

/**
 * Square-throat wing elbow plan width in inches (W from WxH; H is section depth only).
 * Lined fittings use true outer W when dimSet is available.
 */
export function getSquareWingPlanWidthInches(fitting, dimSet) {
  if (dimSet?.mainTrue?.W) return dimSet.mainTrue.W;
  if (dimSet?.mainInternal?.W) return dimSet.mainInternal.W;
  const main = parseRectFittingMainInternal(fitting?.sizeA);
  if (main?.W) return main.W;
  return parseCharacteristicDimInches(fitting?.sizeA);
}

/** Plan width in px for sqwing render (outer W when resolved, else fallback D). */
export function getSquareWingPlanWidthPx(canvasSizes, fallbackPlanWidthPx) {
  if (canvasSizes?.outerW != null) return canvasSizes.outerW;
  return fallbackPlanWidthPx;
}

/** Connector / joint-length sizing uses true outer WxH when the fitting is lined. */
export function getFittingWithConnectorDims(fitting, fitDimSet) {
  if (!fitting || !fitDimSet || !fitDimSet.hasLiner) return fitting;
  const out = { ...fitting, _shellDims: true };
  out.sizeA = formatRectDims(fitDimSet.mainTrue.W, fitDimSet.mainTrue.H);
  if (fitting.type === 'plenum') {
    out.sizeB = fitting.sizeB;
  } else if (fitDimSet.branchTrue) {
    out.sizeB = formatRectDims(fitDimSet.branchTrue.W, fitDimSet.branchTrue.H);
  }
  return out;
}

/** True outer diameter (in) for round/spiral fittings when liner is present. */
export function getRoundFittingTrueDiameterIn(fitting, linerIn, lined) {
  const d = parseCharacteristicDimInches(fitting?.sizeA);
  const liner = lined && linerIn > 0 ? parseFloat(linerIn) || 0 : 0;
  return liner > 0 ? d + 2 * liner : d;
}

/** Rect elbow plan: CLR and stub scale with min(W,H); cross-section half-width uses max(W,H). */
export const RECT_ELBOW_CLR_K = 1.5;
export const RECT_ELBOW_STUB_K = 0.5;

export function rectElbowSweepRadians(fittingType) {
  if (fittingType === '45el') return Math.PI / 4;
  if (fittingType === '22el') return Math.PI / 8;
  return Math.PI / 2;
}

function elbowArcEnds(sweep) {
  const arcStart = -Math.PI / 2;
  return { arcStart, arcEnd: arcStart + sweep };
}

function buildElbowCanvasGeomFromPx(turnPx, passPx, sweep) {
  const halfPass = passPx / 2;
  const clrPx = turnPx * RECT_ELBOW_CLR_K;
  const stubPx = turnPx * RECT_ELBOW_STUB_K;
  const cx = 0;
  const cy = clrPx;
  const { arcStart, arcEnd } = elbowArcEnds(sweep);
  const innerR = clrPx - halfPass;
  const outerR = clrPx + halfPass;
  const cosE = Math.cos(arcEnd);
  const sinE = Math.sin(arcEnd);
  const edX = -Math.sin(arcEnd);
  const edY = Math.cos(arcEnd);
  const midR = (innerR + outerR) / 2;

  return {
    sweep,
    cx,
    cy,
    clrPx,
    turnPx,
    stubPx,
    halfPass,
    innerR,
    outerR,
    arcStart,
    arcEnd,
    cosE,
    sinE,
    edX,
    edY,
    entryCenter: { x: -stubPx, y: 0 },
    exitCenter: {
      x: cx + midR * cosE + edX * stubPx,
      y: cy + midR * sinE + edY * stubPx,
    },
  };
}

/**
 * Round/spiral elbow plan geometry (SMACNA round: D drives turn, pass, CLR, stub).
 * @param {number} Dpx - outer diameter in canvas px
 * @param {number} sweep - bend angle in radians
 */
export function resolveRoundElbowCanvasGeom(Dpx, sweep) {
  if (!Dpx || Dpx <= 0) return null;
  return buildElbowCanvasGeomFromPx(Dpx, Dpx, sweep);
}

/**
 * Rect/oval elbow plan geometry. Turn = min(W,H), pass = max(W,H) — matches RECT_FITTING_SA.
 * @param {object} canvasSizes - from resolveRectFittingCanvasSizes
 * @param {number} sweep
 * @param {'outer'|'inner'} layer
 */
export function resolveRectElbowCanvasGeom(canvasSizes, sweep, layer = 'outer') {
  if (!canvasSizes) return null;
  const w = layer === 'inner' ? canvasSizes.innerW : canvasSizes.outerW;
  const h = layer === 'inner' ? canvasSizes.innerH : canvasSizes.outerH;
  if (w == null || h == null) return null;
  const turnPx = Math.min(w, h);
  const passPx = Math.max(w, h);
  if (turnPx <= 0 || passPx <= 0) return null;
  return buildElbowCanvasGeomFromPx(turnPx, passPx, sweep);
}

/** Heel/throat arc radii for lined rect elbows (CLR from outer turn, ho/hi from pass halves). */
export function resolveRectElbowLinerArcRadii(canvasSizes, sweep) {
  const outer = resolveRectElbowCanvasGeom(canvasSizes, sweep, 'outer');
  const inner = resolveRectElbowCanvasGeom(canvasSizes, sweep, 'inner');
  if (!outer || !inner) return null;
  const ho = outer.halfPass;
  const hi = inner.halfPass;
  const { cx, cy, clrPx, arcStart, arcEnd, stubPx, edX, edY, cosE, sinE } = outer;
  return {
    cx,
    cy,
    clrPx,
    arcStart,
    arcEnd,
    stubPx,
    edX,
    edY,
    cosE,
    sinE,
    ho,
    hi,
    heelOuterR: clrPx + ho,
    heelInnerR: clrPx + hi,
    throatOuterR: clrPx - ho,
    throatInnerR: clrPx - hi,
  };
}

/** Pick rect or round elbow geometry for conn points, bbox, and draw. */
export function resolveElbowCanvasGeom(fitting, canvasSizes, sweep, DpxFallback) {
  const shape = inferFittingShape(fitting);
  if ((shape === 'rect' || shape === 'oval') && canvasSizes?.outerW != null && canvasSizes?.outerH != null) {
    return resolveRectElbowCanvasGeom(canvasSizes, sweep, 'outer');
  }
  const D = DpxFallback ?? canvasSizes?.outerD;
  return resolveRoundElbowCanvasGeom(D, sweep);
}

/** Max corner distance from origin for selection halo / labels. */
export function elbowCanvasGeomBoundingRadius(geom, padding = 10) {
  if (!geom) return 40;
  const { cx, cy, stubPx, halfPass, innerR, outerR, arcStart, arcEnd, edX, edY } = geom;
  let maxX = stubPx;
  let minX = -stubPx;
  let maxY = halfPass;
  let minY = -halfPass;

  const steps = 12;
  for (let i = 0; i <= steps; i++) {
    const a = arcStart + ((arcEnd - arcStart) * i) / steps;
    for (const r of [innerR, outerR]) {
      const x = cx + r * Math.cos(a);
      const y = cy + r * Math.sin(a);
      maxX = Math.max(maxX, x);
      minX = Math.min(minX, x);
      maxY = Math.max(maxY, y);
      minY = Math.min(minY, y);
    }
  }

  const eiX = cx + innerR * geom.cosE;
  const eiY = cy + innerR * geom.sinE;
  const eoX = cx + outerR * geom.cosE;
  const eoY = cy + outerR * geom.sinE;
  for (const [x0, y0] of [[eiX, eiY], [eoX, eoY]]) {
    const x1 = x0 + edX * stubPx;
    const y1 = y0 + edY * stubPx;
    maxX = Math.max(maxX, x0, x1);
    minX = Math.min(minX, x0, x1);
    maxY = Math.max(maxY, y0, y1);
    minY = Math.min(minY, y0, y1);
  }

  return Math.hypot(Math.max(Math.abs(maxX), Math.abs(minX)), Math.max(Math.abs(maxY), Math.abs(minY))) + padding;
}

/** Plenum run length in inches from sizeB (numeric L, not branch WxH). */
export function parsePlenumLengthInches(sizeB, defaultIn = 48) {
  const raw = String(sizeB || '').trim().replace(/\u00d7/gi, 'x');
  if (!raw) return defaultIn;
  if (raw.includes('x')) {
    const d = parseRectDimsFromStr(raw);
    if (d) return Math.max(d.W, d.H);
  }
  const n = parseFloat(raw);
  return Number.isFinite(n) && n > 0 ? n : defaultIn;
}

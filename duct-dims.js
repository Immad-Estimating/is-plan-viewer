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
  return { ...duct, dims: ds.trueStr };
}

/** Dims string for hanger min/max rules (true outer when lined). */
export function getHangerSizingDims(duct, lined) {
  if (!duct) return '';
  const priced = getDuctWithPricingDims(duct, lined);
  return priced.dims || duct.dims || '';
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

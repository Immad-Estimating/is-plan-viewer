// =====================================================
// IS Plan Viewer — Takeoff Compiler
// =====================================================
// Aggregates duct runs, fittings, stacks across pages/drawings
// into user-defined grouping hierarchies. Loaded as ES module.
// Zero dependency on index.html internals — reads from IndexedDB.
// =====================================================

import { SPIRAL_DEFAULTS, SNAPLOCK_DEFAULTS, SPIRAL_TAP_DEFAULTS, SNAPLOCK_TAP_DEFAULTS, RECT_FITTING_SA, calcRectFittingSA, RECT_MIN_WIDTH_CLASSES, RECT_PERIM_CLASSES, SHOP_DEFAULTS, DUCT_WEIGHT_PER_LF, getLinerMaterialCostPerSF, getLinerOptionByThickness, RECT_DUCT_SHOP_DEFAULTS, RECT_FLEX_CONN_DEFAULTS, RECT_PLENUM_DEFAULT, RECT_REDUCER_SHOP_DEFAULTS, RECT_ENDCAP_SHOP_DEFAULTS, RECT_TRANSITION_SHOP_DEFAULTS, RECT_TAP_SHOP_DEFAULTS, RECT_45EL_SHOP_DEFAULTS, LABOR_DEFAULTS, HANGER_DEFAULTS, TURNING_VANE_DEFAULTS, CONNECTOR_DEFAULTS, INSULATION_DEFAULTS, INSULATION_LABOR_CATEGORY_KEYS, DUCT_RUN_LABOR_CATEGORY_KEYS, PIPE_RUN_LABOR_CATEGORY_KEYS, getFittingSheetMetalLaborCategoryKeys, normalizeDuctRunLaborRates, getRectDuctPerimeterLaborKey, getRectDuctShopAdderPerLF, getFlexMaterialCostPerFt, getFlexPriceBookKey, findFlexConnMinWidthClass, findMinWidthClass, normalizeFlexConnMinWidthKey, loadConnectorDefaults, loadPipeJointDefaults, loadInsulationDefaults, loadLinerDefaults, loadHangerDefaults, loadTurningVaneDefaults, loadCompanyLaborDefaults, getCompanyMaterialCost, loadCompanyMaterialDefaults, getHangerMaterialUnit, getHangerLaborUnit, getHangerLaborMultiplier, sumHangerLaborCategoryHours, getPipeMaterialCostPerFt, getPipeFittingCost, pipeRunPriceBookKey, pipeFittingPriceBookKey, pipeLaborFamily, stripPipeSpecInfix, getPipeJointApplications, normalizePipeCopperType, normalizePipeMaterial, pipeCopperTypeLabel, pipeMaterialLabel, normalizePipeService, pipeServicePrimaryLaborCat, pipeServicePhase, pipeServiceLabel, remapPipeLaborBreakdownByService } from './price-defaults.js';
import { pipeElbowLabel } from './pipe-run.js';
import { calculateSqwingVaneAssemblyCost } from './turning-vane-rules.js';
import { exportTakeoffExcel, exportTakeoffPrint } from './export-reports.js';
import { calculateConnectorApplicationsForItem, getConnectorJointCount } from './connector-rules.js';
import { calculateInsulationBundleForItem, getInsulationPriceBookLaborKey, resolveFittingInsulationBasis } from './insulation-rules.js';
import {
  resolveFixtureConnectionBom,
  fixtureConnectionDisplayName,
} from './fixture-connections.js';
import {
  resolveRectDuctDimensionSet,
  resolveRectDuctDimensionSetFromSizes,
  resolveRectFittingDimensionSetFromSizes,
  getFittingWithConnectorDims,
  getCompilerDisplaySize,
  getDuctWithPricingDims,
  getHangerSizingDims,
  inferFittingShape,
  isRectSlipDriveJointItem,
  isAutoRectSlipDriveSectionJoint,
  getRectJointCompilerDisplaySizes,
  rectPerimeterFt,
  parseRectDimsFromStr,
  parseRectFittingMainInternal,
  parseFittingLinerIn,
  DIMENSION_VIEW_STORAGE_PREFIX,
  loadStoredDimensionView,
} from './duct-dims.js';

function getGaugeWeightPerSF(gauge) {
  if (gauge === '22') return 1.406;
  if (gauge === '24') return 1.156;
  return 0.906; // 26ga default
}

function getCompilerShopSettings() {
  const saved = _priceBookCache ? _priceBookCache['shop-settings'] : null;
  const s = {};
  for (const k in SHOP_DEFAULTS) s[k] = (saved && saved[k] != null) ? saved[k] : SHOP_DEFAULTS[k];
  return s;
}

// Parse a size string like "24x12" → { W: 24, H: 12 }; non-rect returns null.
function parseRectDims(sizeStr) {
  if (!sizeStr) return null;
  const m = String(sizeStr).match(/^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/);
  if (!m) return null;
  return { W: parseFloat(m[1]), H: parseFloat(m[2]) };
}

function resolveRectMainDims(sizeA, fitDimSet) {
  if (fitDimSet) return fitDimSet.mainTrue;
  return parseRectDims(sizeA) || parseRectFittingMainInternal(sizeA);
}

function resolveRectBranchDims(sizeB, fitDimSet) {
  if (fitDimSet && fitDimSet.branchTrue) return fitDimSet.branchTrue;
  if (fitDimSet && fitDimSet.branchInternal) return fitDimSet.branchInternal;
  if (!sizeB) return null;
  return parseRectDims(sizeB) || parseRectFittingMainInternal(sizeB);
}

function fittingUsesLiner(fitLined, fitLinerIn, fitting) {
  return fitLined || fitLinerIn > 0 || !!(fitting && fitting.lined);
}

function addRectFittingLinerMaterialCost(matCost, baseKey, opts) {
  const { useFitLiner, fitLinerIn, fitting, linerMainDims, linerBranchDims } = opts;
  if (!useFitLiner || !linerMainDims) return matCost;
  const linerIn = fitLinerIn > 0 ? fitLinerIn : parseFittingLinerIn(fitting);
  if (linerIn <= 0) return matCost;
  const opt = getLinerOptionByThickness(linerIn);
  if (!opt) return matCost;
  const linerSF = getLinerMaterialCostPerSF(opt.key, _priceBookCache);
  if (linerSF <= 0) return matCost;
  const linerSa = calcRectFittingSA(baseKey, linerMainDims.W, linerMainDims.H,
    linerBranchDims ? linerBranchDims.W : undefined,
    linerBranchDims ? linerBranchDims.H : undefined);
  return matCost + linerSa * linerSF;
}

function resolveRectFittingShopOH(baseKey, mainDims, mwMax) {
  const _shopKey = baseKey + '-mw' + mwMax + '-shop';
  const _shopEntry = _priceBookCache && _priceBookCache[_shopKey];
  let shopOH = (_shopEntry && _shopEntry.materialCost != null) ? _shopEntry.materialCost : null;
  if (shopOH == null) {
    if ((baseKey === 'rect-reducer' || baseKey === 'rect-eccReducer') && RECT_REDUCER_SHOP_DEFAULTS[mwMax] != null) shopOH = RECT_REDUCER_SHOP_DEFAULTS[mwMax];
    else if (baseKey === 'rect-endcap' && RECT_ENDCAP_SHOP_DEFAULTS[mwMax] != null) shopOH = RECT_ENDCAP_SHOP_DEFAULTS[mwMax];
    else if (baseKey === 'rect-transition' && RECT_TRANSITION_SHOP_DEFAULTS[mwMax] != null) shopOH = RECT_TRANSITION_SHOP_DEFAULTS[mwMax];
    else if (baseKey === 'rectTap' && RECT_TAP_SHOP_DEFAULTS[mwMax] != null) shopOH = RECT_TAP_SHOP_DEFAULTS[mwMax];
    else if (baseKey === 'rect-45el' && RECT_45EL_SHOP_DEFAULTS[mwMax] != null) shopOH = RECT_45EL_SHOP_DEFAULTS[mwMax];
    else if (baseKey === 'rect-sqwing' && RECT_45EL_SHOP_DEFAULTS[mwMax] != null) shopOH = RECT_45EL_SHOP_DEFAULTS[mwMax];
    else {
      const perim = 2 * (mainDims.W + mainDims.H);
      let pcMax = 168;
      for (const pc of RECT_PERIM_CLASSES) { if (perim <= pc.maxPerim) { pcMax = pc.maxPerim; break; } }
      if (RECT_DUCT_SHOP_DEFAULTS[pcMax] != null) shopOH = RECT_DUCT_SHOP_DEFAULTS[pcMax];
    }
  }
  return (shopOH != null && shopOH > 0) ? shopOH : 0;
}

function calcRectFittingMaterialCost(params) {
  const {
    baseKey, gauge, sizeA, sizeB, fitDimSet, fitLinerIn, fitLined, fitting,
  } = params;
  const mainDims = resolveRectMainDims(sizeA, fitDimSet);
  if (!mainDims || !RECT_FITTING_SA[baseKey]) return 0;
  const branchDims = resolveRectBranchDims(sizeB, fitDimSet);
  const linerMainDims = fitDimSet ? fitDimSet.mainInternal : mainDims;
  const linerBranchDims = fitDimSet && fitDimSet.branchInternal
    ? fitDimSet.branchInternal
    : branchDims;
  const useFitLiner = fittingUsesLiner(fitLined, fitLinerIn, fitting);
  const linerOpts = { useFitLiner, fitLinerIn, fitting, linerMainDims, linerBranchDims };
  const mwMax = findMinWidthClass(mainDims.W, mainDims.H);
  const mwKeyG = baseKey + '-mw' + mwMax + '-g' + gauge;
  const mwKey = baseKey + '-mw' + mwMax;
  const mwResolved = _resolvePbMaterialCost([mwKeyG, mwKey], null);
  let matCost;
  if (mwResolved != null) {
    matCost = mwResolved;
    matCost = addRectFittingLinerMaterialCost(matCost, baseKey, linerOpts);
  } else {
    const sa = calcRectFittingSA(baseKey, mainDims.W, mainDims.H,
      branchDims ? branchDims.W : undefined,
      branchDims ? branchDims.H : undefined);
    const shop = getCompilerShopSettings();
    matCost = sa * getGaugeWeightPerSF(gauge) * (shop.sheetMetalPricePerLb || 0);
    matCost = addRectFittingLinerMaterialCost(matCost, baseKey, linerOpts);
    matCost += resolveRectFittingShopOH(baseKey, mainDims, mwMax);
  }
  return matCost;
}

function rollupSqwingTurningVanes(fitting, shape, fitDimSet) {
  if (fitting.type !== 'sqwing' || shape !== 'rect') {
    return { materialCost: 0, detailLabel: null };
  }
  const mainDims = resolveRectMainDims(fitting.sizeA, fitDimSet);
  const mwMax = mainDims ? findMinWidthClass(mainDims.W, mainDims.H) : null;
  return calculateSqwingVaneAssemblyCost(fitting, fitDimSet, TURNING_VANE_DEFAULTS, {
    priceBookCache: _priceBookCache,
    mwMax,
  });
}

const DB_NAME = 'ISPlanViewerDB';
const DB_VERSION = 3;

// ── IndexedDB helpers ─────────────────────────────────────────────────
let _cdb = null;
function cOpenDB() {
  if (_cdb) return Promise.resolve(_cdb);
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = e => {
      const db = e.target.result;
      // Guard: create any stores that might be missing at this version
      if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath: 'id', autoIncrement: true });
      if (!db.objectStoreNames.contains('drawings')) { const ds = db.createObjectStore('drawings', { keyPath: 'id', autoIncrement: true }); ds.createIndex('projectId', 'projectId', { unique: false }); }
      if (!db.objectStoreNames.contains('pageData')) { const ps = db.createObjectStore('pageData', { keyPath: 'id' }); ps.createIndex('drawingId', 'drawingId', { unique: false }); }
      if (!db.objectStoreNames.contains('priceBook')) db.createObjectStore('priceBook', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('hvacLibrary')) { const hl = db.createObjectStore('hvacLibrary', { keyPath: 'id', autoIncrement: true }); hl.createIndex('category', 'category', { unique: false }); }
    };
    r.onsuccess = e => { _cdb = e.target.result; res(_cdb); };
    r.onerror = e => rej(e.target.error);
  });
}
async function cGetAll(store) {
  const db = await cOpenDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(store, 'readonly');
    const r = tx.objectStore(store).getAll();
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function cGetByIndex(store, idx, val) {
  const db = await cOpenDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(store, 'readonly');
    const r = tx.objectStore(store).index(idx).getAll(val);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function cPut(store, data) {
  const db = await cOpenDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(store, 'readwrite');
    const r = tx.objectStore(store).put(data);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function cGet(store, key) {
  const db = await cOpenDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(store, 'readonly');
    const r = tx.objectStore(store).get(key);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

// ── Constants ─────────────────────────────────────────────────────────
const FITTING_NAMES = {
  '90el': '90° Elbow', '45el': '45° Elbow', '22el': '22.5° Elbow',
  'tee': 'Tee-Wye', 'saddle45y': 'Saddle 45Y', 'lateral': '45° Lateral', 'boot': 'Boot',
  'wye': 'Wye', 'reducer': 'Reducer', 'eccReducer': 'Ecc Reducer',
  'endcap': 'End Cap', 'transition': 'Transition', 'sqwing': 'Sq Wing EL',
  'rectTap': 'Rect Tap', 'tapIncreasedArea': 'Tap Increased Area', 'spin-in': 'Spin-In', 'volume-damper': 'Volume Damper',
  'coupling': 'Coupling', 'ductJoint': 'Duct Joint',
};

const LABOR_CATEGORIES = [
  { key: 'rough',       label: 'Rough',        short: 'R',  color: '#4dabf7' },
  { key: 'air-handler', label: 'Air Handler',  short: 'AH', color: '#69db7c' },
  { key: 'condenser',   label: 'Condenser',    short: 'CU', color: '#69db7c' },
  { key: 'lineset',     label: 'Line Set',     short: 'LS', color: '#ffd43b' },
  { key: 'trim',        label: 'Trim',         short: 'T',  color: '#da77f2' },
  { key: 'venting',     label: 'Venting',      short: 'V',  color: '#ff8787' },
  { key: 'stocking',    label: 'Stocking',     short: 'SK', color: '#a9e34b' },
  { key: 'startup',     label: 'Startup',      short: 'SU', color: '#ffa94d' },
  { key: 'qc',          label: 'Quality Ctrl', short: 'QC', color: '#74c0fc' },
];

const GROUP_DIMENSIONS = [
  { key: 'itemType',  label: 'Type',           icon: '🔧', extract: r => r._itemType },
  { key: 'size',      label: 'Size',           icon: '📐', extract: r => getCompilerDisplaySize(r, _dimensionView) },
  { key: 'shape',     label: 'Shape',          icon: '⬡',  extract: r => r._shape },
  { key: 'phase',     label: 'Phase',          icon: '🏷️', extract: r => r.phase || 'unassigned' },
  { key: 'costGroup', label: 'Cost Group',     icon: '💰', extract: r => r.costGroup || 'ungrouped' },
  { key: 'gauge',     label: 'Gauge',          icon: '🔩', extract: r => r.gauge || 'default' },
  { key: 'lined',     label: 'Lined',          icon: '🧱', extract: r => r._lined ? 'Lined' : 'Unlined' },
  { key: 'laborCat',  label: 'Labor Category', icon: '👷', extract: r => r._laborCatLabel || 'unassigned' },
  { key: 'system',    label: 'System Tag',       icon: '⚙️', extract: r => r.systemSymbol || 'unassigned' },
  { key: 'page',      label: 'Page',           icon: '📄', extract: r => 'Pg ' + r._page },
  { key: 'drawing',   label: 'Drawing',        icon: '📋', extract: r => r._drawingName },
];

const DATA_COLUMNS = [
  { key: 'qty',          label: 'Qty',        type: 'number',   extract: rows => rows.length, alwaysOn: true },
  { key: 'totalLF',      label: 'Total LF',   type: 'number',   extract: rows => rows.reduce((s, r) => s + (r._lengthFt || 0), 0) },
  { key: 'materialCost', label: 'Material $',  type: 'currency', extract: rows => rows.reduce((s, r) => s + (r._matCost || 0), 0) },
  { key: 'laborHrs',     label: 'Labor Hrs',   type: 'hours',    extract: rows => rows.reduce((s, r) => s + (r._laborHrs || 0), 0), hasBreakdown: true },
  { key: 'laborCost',    label: 'Labor $',     type: 'currency', extract: rows => rows.reduce((s, r) => s + (r._laborCost || 0), 0), hasBreakdown: true },
  { key: 'totalCost',    label: 'Total $',     type: 'currency', extract: rows => rows.reduce((s, r) => s + (r._totalCost || 0), 0) },
];

// ── State ─────────────────────────────────────────────────────────────
let _container = null;
let _scope = 'project';  // 'selection' | 'project'
let _projectId = null;
let _drawingId = null;
let _activeGroups = ['itemType'];
let _activeColumns = ['qty', 'totalLF', 'materialCost', 'laborHrs', 'totalCost'];
let _collapsed = {};
let _rows = [];
let _drawingNames = {};
let _priceBookCache = null;
let _projectRateTable = null;

// Pinned labor category columns
let _pinnedCats = { laborHrs: new Set(), laborCost: new Set() };
let _lbrCollapsed = { laborHrs: false, laborCost: false };

// Grand total adjustments — stored per-project in localStorage, not on items
let _grandAdj = {};

// Compiler radar state
let _radarTarget = null;   // null = scope totals, 'path|...' = specific group
let _radarRows = null;     // cached rows for radar target

// Filters: { dimensionKey: Set of allowed values } — null means no filter (all pass)
let _filters = {};

// Selection scope: IDs from multi-select on canvas
let _selMeasIds = null;   // Set or null
let _selFitIds = null;
let _selStackIds = null;

// Display-only: internal (plans) vs true (outer shell) for Size column and grouping
let _dimensionView = 'internal';

// ── CSS ───────────────────────────────────────────────────────────────
const CSS = `
.compiler { font-size: 12px; color: #e0e0e0; display: flex; flex-direction: column; height: 100%; overflow: hidden; }
.cmp-scope { display: flex; gap: 4px; padding: 8px 10px 4px; flex-shrink: 0; }
.cmp-scope button { flex: 1; background: #1a1a2e; border: 1px solid #0f3460; color: #a0a0c0; padding: 5px 8px; border-radius: 5px; cursor: pointer; font-size: 11px; font-weight: 600; transition: all 0.15s; }
.cmp-scope button.active { background: #e94560; border-color: #e94560; color: #fff; }
.cmp-scope button:hover:not(.active) { border-color: #1a4080; color: #e0e0e0; }
.cmp-export-btns { display: flex; gap: 4px; margin-left: auto; }
.cmp-scope .cmp-export { flex: 0 0 auto; background: #10331f; border-color: #1c5c38; color: #7fe0a8; white-space: nowrap; }
.cmp-scope .cmp-export:hover { border-color: #00ff88; color: #baffd9; }
.cmp-scope .cmp-export:disabled { opacity: 0.5; cursor: wait; }
.cmp-dim-view { display: flex; gap: 4px; padding: 4px 10px 6px; align-items: center; border-bottom: 1px solid #0f3460; flex-wrap: wrap; flex-shrink: 0; }
.cmp-dim-view .cmp-dim-label { font-size: 10px; color: #888; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; margin-right: 4px; }
.cmp-dim-view button { flex: none; background: #1a1a2e; border: 1px solid #0f3460; color: #a0a0c0; padding: 5px 10px; border-radius: 5px; cursor: pointer; font-size: 11px; font-weight: 700; transition: all 0.15s; }
.cmp-dim-view button.active { background: #4dabf7; border-color: #4dabf7; color: #fff; }
.cmp-dim-view button:hover:not(.active) { border-color: #1a4080; color: #e0e0e0; }
.cmp-dim-hint { font-size: 9px; color: #555; margin-left: 4px; }
.cmp-reset-all { flex: none !important; background: none; border: 1px solid #ff6b6b; color: #ff6b6b; padding: 4px 10px; border-radius: 5px; cursor: pointer; font-size: 10px; font-weight: 600; transition: all 0.15s; white-space: nowrap; }
.cmp-reset-all:hover { background: rgba(255,107,107,0.12); color: #ff8787; border-color: #ff8787; }
.cmp-reset-all .cmp-reset-count { font-size: 9px; opacity: 0.7; margin-left: 2px; }
.cmp-groups { padding: 6px 10px; border-bottom: 1px solid #0f3460; flex-shrink: 0; }
.cmp-groups-label { font-size: 10px; color: #555; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 4px; }
.cmp-chip-bar { display: flex; flex-wrap: wrap; gap: 4px; min-height: 28px; padding: 2px; border: 1px dashed #0f3460; border-radius: 5px; position: relative; }
.cmp-chip-bar.drag-over { border-color: #e94560; background: rgba(233,69,96,0.05); }
.cmp-chip { display: inline-flex; align-items: center; gap: 3px; padding: 3px 8px; border-radius: 12px; font-size: 10px; font-weight: 600; cursor: grab; user-select: none; transition: all 0.15s; }
.cmp-chip:active { cursor: grabbing; }
.cmp-chip.in-bar { background: #e94560; color: #fff; }
.cmp-chip.in-bar .cmp-chip-x { cursor: pointer; opacity: 0.7; margin-left: 2px; }
.cmp-chip.in-bar .cmp-chip-x:hover { opacity: 1; }
.cmp-chip-order { font-size: 9px; opacity: 0.6; min-width: 10px; }
.cmp-avail { display: flex; flex-wrap: wrap; gap: 4px; padding: 4px 10px 6px; flex-shrink: 0; }
.cmp-avail .cmp-chip { background: #0f3460; color: #a0a0c0; border: 1px solid #1a4080; }
.cmp-avail .cmp-chip:hover { border-color: #e94560; color: #e0e0e0; }
.cmp-cols { display: flex; gap: 3px; padding: 2px 10px 6px; flex-wrap: wrap; flex-shrink: 0; }
.cmp-col-tog { font-size: 10px; padding: 2px 6px; border-radius: 3px; border: 1px solid #0f3460; background: #1a1a2e; color: #555; cursor: pointer; transition: all 0.15s; }
.cmp-col-tog.on { border-color: #00ff88; color: #00ff88; background: rgba(0,255,136,0.08); }
.cmp-col-tog:hover { border-color: #1a4080; }

/* Filters */
.cmp-filters { padding: 2px 10px 6px; display: flex; flex-wrap: wrap; gap: 3px; flex-shrink: 0; }
.cmp-filter-chip { position: relative; display: inline-flex; align-items: center; gap: 3px; padding: 2px 7px; border-radius: 10px; font-size: 10px; font-weight: 600; cursor: pointer; border: 1px solid #0f3460; background: #1a1a2e; color: #a0a0c0; transition: all 0.12s; user-select: none; }
.cmp-filter-chip:hover { border-color: #1a4080; color: #e0e0e0; }
.cmp-filter-chip.active { border-color: #ffd43b; color: #ffd43b; background: rgba(255,212,59,0.08); }
.cmp-filter-chip .cmp-fc-count { font-size: 9px; opacity: 0.7; }
.cmp-filter-pop { display: none; position: absolute; top: 100%; left: 0; z-index: 25; background: #1a1a2e; border: 1px solid #0f3460; border-radius: 6px; padding: 6px 0; min-width: 160px; max-height: 220px; overflow-y: auto; box-shadow: 0 6px 20px rgba(0,0,0,0.5); }
.cmp-filter-chip.open .cmp-filter-pop { display: block; }
.cmp-fp-row { display: flex; align-items: center; gap: 6px; padding: 4px 10px; cursor: pointer; font-size: 11px; color: #a0a0c0; transition: background 0.1s; }
.cmp-fp-row:hover { background: rgba(255,212,59,0.06); }
.cmp-fp-cb { width: 14px; height: 14px; accent-color: #ffd43b; cursor: pointer; flex-shrink: 0; }
.cmp-fp-actions { display: flex; gap: 6px; padding: 4px 10px; border-top: 1px solid #0f3460; margin-top: 4px; }
.cmp-fp-actions button { background: none; border: none; color: #555; cursor: pointer; font-size: 10px; padding: 2px 4px; }
.cmp-fp-actions button:hover { color: #ffd43b; }

/* Results table */
.cmp-results { flex: 1; overflow: auto; padding: 0 6px 8px; min-width: 0; min-height: 0; background: #16213e; }
.cmp-table { width: max-content; min-width: 100%; border-collapse: collapse; background: #16213e; }
.cmp-table th:first-child,
.cmp-table td:first-child {
  position: sticky;
  left: 0;
  z-index: 1;
  background: #16213e;
  border-right: 1px solid rgba(15,52,96,0.55);
}
.cmp-table th { position: sticky; top: 0; background: #16213e; text-align: left; padding: 5px 6px; font-size: 10px; color: #a0a0c0; text-transform: uppercase; letter-spacing: 0.3px; border-bottom: 1px solid #0f3460; white-space: nowrap; z-index: 2; }
.cmp-table th:first-child { z-index: 6; }
.cmp-table th.num { text-align: right; }
.cmp-table td { padding: 4px 6px; border-bottom: 1px solid rgba(15,52,96,0.4); white-space: nowrap; background: #16213e; }
.cmp-table td.num { text-align: right; font-variant-numeric: tabular-nums; }
.cmp-table tr.group-header td { font-weight: 600; cursor: pointer; user-select: none; background: #16213e; }
.cmp-table tr.group-header:hover td,
.cmp-table tr.group-header:hover td:first-child { background: rgba(233,69,96,0.06); }
.cmp-table tr.depth-0 td { color: #e0e0e0; font-size: 12px; border-bottom: 1px solid #0f3460; }
.cmp-table tr.depth-1 td { color: #c0c0d0; font-size: 11px; }
.cmp-table tr.depth-1 td:first-child { padding-left: 18px; }
.cmp-table tr.depth-2 td { color: #a0a0b8; font-size: 11px; }
.cmp-table tr.depth-2 td:first-child { padding-left: 32px; }
.cmp-table tr.depth-3 td { color: #8888a0; font-size: 10px; }
.cmp-table tr.depth-3 td:first-child { padding-left: 46px; }
.cmp-table tr.grand-total td,
.cmp-table tr.grand-total td:first-child { font-weight: 700; color: #e94560; border-top: 2px solid #e94560; font-size: 12px; background: #16213e; }
.cmp-table tr.cmp-delta-row td,
.cmp-table tr.cmp-delta-row td:first-child { background: #16213e; }
.cmp-toggle { display: inline-block; width: 14px; font-size: 10px; color: #555; }
.cmp-empty { text-align: center; color: #555; padding: 40px 20px; }
.cmp-empty-icon { font-size: 32px; margin-bottom: 8px; }

/* Inline cell editing */
.cmp-cell-edit { background: #0d1117; border: 1px solid #e94560; color: #ffd43b; padding: 2px 4px; border-radius: 3px; font-size: 11px; text-align: right; width: 70px; font-variant-numeric: tabular-nums; outline: none; }
.cmp-cell-edit:focus { box-shadow: 0 0 6px rgba(233,69,96,0.4); }
.cmp-editable { cursor: cell; position: relative; }
.cmp-editable:hover { background: rgba(233,69,96,0.08); }
.cmp-editable:not(.cmp-override):hover::after { content: '✎'; position: absolute; right: 2px; top: 1px; font-size: 8px; color: #e94560; opacity: 0.6; }
.cmp-override { color: #ffd43b; }
.cmp-override .cmp-val-current { display: inline; }
.cmp-override:hover .cmp-val-current { display: none; }
.cmp-override::before { content: attr(data-orig); display: none; color: #555; font-style: italic; text-decoration: line-through; }
.cmp-override:hover::before { display: inline; }
.cmp-override::after { content: ''; position: absolute; top: -1px; right: -1px; width: 5px; height: 5px; background: #ffd43b; border-radius: 50%; }
.cmp-ovr-dot { display: inline-block; width: 5px; height: 5px; background: #ffd43b; border-radius: 50%; margin-left: 3px; vertical-align: middle; cursor: help; }

/* Grand total delta row */
.cmp-delta-row td { font-size: 10px; color: #a0a0c0; border-top: none; padding-top: 0; }
.cmp-delta-pos { color: #ff6b6b; }
.cmp-delta-neg { color: #00ff88; }
.cmp-delta-zero { color: #555; }

/* Labor breakdown header — hover target */
.cmp-lbr-th { position: relative; }
.cmp-lbr-th:hover { color: #e94560; }

/* Header content: label + dot cluster */
.cmp-lbr-inner { display: flex; align-items: center; justify-content: flex-end; gap: 4px; cursor: pointer; }
.cmp-lbr-label { white-space: nowrap; }
.cmp-dot-cluster { display: inline-flex; gap: 2px; align-items: center; padding: 1px 3px; border-radius: 6px; background: rgba(15,52,96,0.6); transition: all 0.2s; }
.cmp-dot-cluster:empty { display: none; }
.cmp-dot-cluster .cd { width: 6px; height: 6px; border-radius: 50%; transition: all 0.25s; }
.cmp-dot-cluster.expanded .cd { width: 4px; height: 4px; opacity: 0.4; }

/* Labor popover — appears on hover */
.cmp-lbr-pop { display: none; position: absolute; top: 100%; right: 0; z-index: 20; background: #1a1a2e; border: 1px solid #0f3460; border-radius: 6px; padding: 6px 0; min-width: 150px; box-shadow: 0 6px 20px rgba(0,0,0,0.5); }
.cmp-lbr-th:hover .cmp-lbr-pop { display: block; }
.cmp-lbr-row { display: flex; align-items: center; padding: 4px 10px; gap: 6px; cursor: pointer; font-size: 11px; transition: background 0.1s; }
.cmp-lbr-row:hover { background: rgba(233,69,96,0.08); }
.cmp-lbr-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; transition: box-shadow 0.15s; }
.cmp-lbr-row.pinned .cmp-lbr-dot { box-shadow: 0 0 4px currentColor; }
.cmp-lbr-name { flex: 1; color: #a0a0c0; }
.cmp-lbr-row.pinned .cmp-lbr-name { color: #e0e0e0; font-weight: 600; }
.cmp-lbr-pin { font-size: 9px; color: #555; }
.cmp-lbr-row.pinned .cmp-lbr-pin { color: #00ff88; }

/* Pinned category sub-columns */
.cmp-table th.pinned-cat { font-size: 9px; text-transform: none; letter-spacing: 0; padding: 4px 5px; border-left: 2px solid var(--cat-color); }
.cmp-table td.pinned-cat { font-size: 10px; padding: 3px 5px; border-left: 2px solid var(--cat-color); color: #a0a0c0; }

/* Compiler radar */
.cmp-radar { padding: 12px; border-top: 1px solid #0f3460; background: rgba(15,52,96,0.08); }
.cmp-radar-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
.cmp-radar-head span { font-size: 11px; color: #a0a0c0; font-weight: 600; }
.cmp-radar-head button { background: none; border: none; color: #555; cursor: pointer; font-size: 11px; padding: 2px 6px; }
.cmp-radar-head button:hover { color: #e94560; }
.cmp-radar-body { display: flex; gap: 16px; align-items: flex-start; flex-wrap: wrap; }
.cmp-radar-inputs { display: flex; flex-direction: column; gap: 3px; min-width: 160px; }
.cmp-radar-cat { display: flex; align-items: center; gap: 4px; }
.cmp-radar-cat input { width: 52px; background: #1a1a2e; border: 1px solid #0f3460; color: inherit; padding: 3px 4px; border-radius: 3px; font-size: 11px; text-align: right; }
.cmp-radar-cat input:focus { outline: none; border-color: #e94560; }
.cmp-radar-total { margin-top: 6px; padding-top: 6px; border-top: 1px solid #0f3460; display: flex; justify-content: space-between; font-size: 10px; font-weight: 700; color: #e94560; }
`;

let _cssInjected = false;
function injectCSS() {
  if (_cssInjected) return;
  const s = document.createElement('style');
  s.textContent = CSS;
  document.head.appendChild(s);
  _cssInjected = true;
}

// ── Price book ────────────────────────────────────────────────────────
async function loadPriceBook() {
  try {
    const all = await cGetAll('priceBook');
    _priceBookCache = {};
    for (const entry of all) _priceBookCache[entry.key] = entry;
  } catch (e) { _priceBookCache = {}; }
}

async function loadProjectRate(projectId) {
  try {
    const proj = await cGet('projects', projectId);
    _projectRateTable = (proj && proj.rateTable) ? proj.rateTable : null;
  } catch (e) { _projectRateTable = null; }
}

function getLaborRate() {
  return (_projectRateTable && _projectRateTable.laborRatePerHr) || 45;
}

function _resolvePbMaterialCost(keys, fallback) {
  const cm = loadCompanyMaterialDefaults();
  for (const key of keys) {
    if (!key) continue;
    const pb = _priceBookCache && _priceBookCache[key];
    if (pb && pb.materialCost != null) return pb.materialCost;
    const co = getCompanyMaterialCost(key, cm);
    if (co != null) return co;
  }
  return fallback != null ? fallback : null;
}

function _laborDefaultFallback(baseKey, catKey) {
  // 1. Company-wide defaults (localStorage)
  const cd = loadCompanyLaborDefaults();
  const cdKey = baseKey + '-lc-' + catKey;
  if (cd[cdKey] && cd[cdKey].laborHrs != null) return cd[cdKey].laborHrs;
  const cdBase = baseKey.replace(/-(mw)?\d+(x\d+)?$/, '') + '-lc-' + catKey;
  if (cdBase !== cdKey && cd[cdBase] && cd[cdBase].laborHrs != null) return cd[cdBase].laborHrs;
  // 2. Hanger seed defaults
  if (baseKey && baseKey.startsWith('hanger-')) {
    const labor = HANGER_DEFAULTS.labor && HANGER_DEFAULTS.labor[baseKey];
    if (labor && labor[catKey] != null) return labor[catKey];
  }
  // 3. JSON defaults
  if (!LABOR_DEFAULTS) return 0;
  if (LABOR_DEFAULTS[baseKey] && LABOR_DEFAULTS[baseKey][catKey] != null) return LABOR_DEFAULTS[baseKey][catKey];
  const pipeSolid = stripPipeSpecInfix(baseKey);
  if (pipeSolid !== baseKey && LABOR_DEFAULTS[pipeSolid] && LABOR_DEFAULTS[pipeSolid][catKey] != null) {
    return LABOR_DEFAULTS[pipeSolid][catKey];
  }
  const baseOnly = baseKey.replace(/-(mw)?\d+(x\d+)?$/, '');
  if (baseOnly !== baseKey && LABOR_DEFAULTS[baseOnly] && LABOR_DEFAULTS[baseOnly][catKey] != null) return LABOR_DEFAULTS[baseOnly][catKey];
  return 0;
}

function resolveRectDuctShellMatPerFt(trueDimsStr, gauge) {
  const parsed = parseRectDimsFromStr(trueDimsStr);
  if (!parsed) return null;
  const sizeKey = 'duct-rect-' + trueDimsStr;
  const fromPb = _resolvePbMaterialCost([sizeKey + '-g' + gauge, sizeKey, 'duct-rect'], null);
  if (fromPb != null) return fromPb;
  const perim = 2 * (parsed.W + parsed.H);
  const wPerLF = (perim / 12) * getGaugeWeightPerSF(gauge);
  const shop = getCompilerShopSettings();
  const pricePerLb = shop.sheetMetalPricePerLb || 0;
  if (pricePerLb <= 0) return null;
  return wPerLF * pricePerLb;
}

function getPriceBookLaborBreakdown(baseKey) {
  const result = {};
  for (const cat of LABOR_CATEGORIES) {
    const k = baseKey + '-lc-' + cat.key;
    const entry = _priceBookCache ? _priceBookCache[k] : null;
    if (entry && entry.laborHrs) {
      result[cat.key] = entry.laborHrs;
    } else {
      const def = _laborDefaultFallback(baseKey, cat.key);
      if (def > 0) result[cat.key] = def;
    }
  }
  return result;
}

function sumFittingLaborHrs(laborCatHrs, baseKey) {
  const keys = getFittingSheetMetalLaborCategoryKeys(baseKey);
  return keys.reduce((s, k) => s + (laborCatHrs[k] || 0), 0);
}

function resolveDuctRunLaborBreakdown(...keys) {
  for (const key of keys) {
    if (!key) continue;
    const raw = getPriceBookLaborBreakdown(key);
    if (Object.keys(raw).length > 0) return normalizeDuctRunLaborRates(raw);
  }
  return normalizeDuctRunLaborRates({});
}

function getHangerLabel(hangerKey) {
  const def = HANGER_DEFAULTS.types && HANGER_DEFAULTS.types[hangerKey];
  return def ? def.label : hangerKey;
}

function getHangerMaterialEach(hangerKey) {
  const resolved = _resolvePbMaterialCost([hangerKey], null);
  if (resolved != null) return resolved;
  const def = HANGER_DEFAULTS.pricing && HANGER_DEFAULTS.pricing[hangerKey];
  return def && def.materialCost != null ? def.materialCost : 0;
}

function getHangerMaterialRate(hangerKey) {
  const resolved = _resolvePbMaterialCost([hangerKey], null);
  if (resolved != null) return resolved;
  const def = HANGER_DEFAULTS.pricing && HANGER_DEFAULTS.pricing[hangerKey];
  if (!def) return 0;
  if (def.materialUnit === 'LF' && def.materialCostPerLf != null) return def.materialCostPerLf;
  return def.materialCost != null ? def.materialCost : 0;
}

function getHangerAssembly(hangerKey) {
  const assembly = HANGER_DEFAULTS.assemblies && HANGER_DEFAULTS.assemblies[hangerKey];
  return Array.isArray(assembly) ? assembly : null;
}

function getHangerComponentQuantity(component, h, wireLengthEach) {
  if (!component) return 0;
  if (component.quantity === 'wireLengthEach') return wireLengthEach;
  const qty = parseFloat(component.quantity);
  return Number.isFinite(qty) ? qty : 0;
}

function calculateHangerAssemblyMaterial(h, qty) {
  if (h.hangerKey !== 'hanger-spiral-wire') return null;
  const assembly = getHangerAssembly(h.hangerKey);
  if (!assembly || assembly.length === 0) return null;
  const wireLengthEach = calculateSpiralWireLengthEach(h);
  let cost = 0;
  let lfQty = 0;
  let eaQty = 0;

  for (const component of assembly) {
    const componentKey = component.componentKey;
    if (!componentKey) continue;
    const eachQty = getHangerComponentQuantity(component, h, wireLengthEach);
    if (eachQty <= 0) continue;
    const componentUnit = getHangerMaterialUnit(componentKey);
    const componentRate = getHangerMaterialRate(componentKey);
    const totalQty = eachQty * qty;
    cost += componentRate * totalQty;
    if (componentUnit === 'LF') lfQty += totalQty;
    else eaQty += totalQty;
  }

  return {
    cost,
    materialQty: lfQty > 0 ? lfQty : eaQty,
    materialUnit: lfQty > 0 && eaQty > 0 ? 'LF+EA' : (lfQty > 0 ? 'LF' : 'EA'),
    wireLengthEach
  };
}

function getHangerLaborBreakdown(hangerKey) {
  const seed = (HANGER_DEFAULTS.labor && HANGER_DEFAULTS.labor[hangerKey])
    ? { ...HANGER_DEFAULTS.labor[hangerKey] }
    : {};
  const bd = getPriceBookLaborBreakdown(hangerKey);
  for (const cat of LABOR_CATEGORIES) {
    if (bd[cat.key] != null) seed[cat.key] = bd[cat.key];
  }
  seed.laborUnit = getHangerLaborUnit(hangerKey);
  return seed;
}

function buildHangerRow(h, page, drawingId, drawingName, labRate, source) {
  const qty = Math.max(0, parseFloat(h.quantity) || 0);
  const rate = h.laborRate || labRate;
  let materialUnit = h.materialUnit || getHangerMaterialUnit(h.hangerKey);
  const strapLengthEach = h.hangerKey === 'hanger-strap' ? calculateStrapLengthEach(h) : 0;
  const wireLengthEach = h.hangerKey === 'hanger-spiral-wire' ? calculateSpiralWireLengthEach(h) : 0;
  let materialQty = materialUnit === 'LF' ? strapLengthEach * qty : qty;
  let matRate = h.materialCost != null ? h.materialCost : getHangerMaterialRate(h.hangerKey);
  let matCost = matRate * materialQty;
  const assemblyMaterial = h.materialCost == null ? calculateHangerAssemblyMaterial(h, qty) : null;
  if (assemblyMaterial) {
    materialUnit = assemblyMaterial.materialUnit;
    materialQty = assemblyMaterial.materialQty;
    matRate = null;
    matCost = assemblyMaterial.cost;
  }
  const bd = h.laborHrs != null ? { rough: h.laborHrs } : getHangerLaborBreakdown(h.hangerKey);
  const laborMultiplier = getHangerLaborMultiplier(h.hangerKey, bd, materialUnit, materialQty, qty);
  const laborCatHrs = {};
  const laborCatCost = {};
  let assignedCat = 'unassigned';
  for (const cat of LABOR_CATEGORIES) {
    const ch = (bd[cat.key] || 0) * laborMultiplier;
    laborCatHrs[cat.key] = ch;
    laborCatCost[cat.key] = ch * rate;
    if (ch > 0 && assignedCat === 'unassigned') assignedCat = cat.label;
  }
  let laborHrs = Object.values(laborCatHrs).reduce((s, v) => s + v, 0);
  const origLaborHrs = laborHrs, origMatCost = matCost;
  const origLaborCost = laborHrs * rate;
  const origTotal = matCost + origLaborCost;
  const origLaborCatHrs = { ...laborCatHrs };
  const hOvr = h._overrides || {};
  if (hOvr.laborHrs != null) laborHrs = hOvr.laborHrs;
  if (hOvr.materialCost != null) matCost = hOvr.materialCost;
  for (const cat of LABOR_CATEGORIES) {
    if (hOvr['laborCat_' + cat.key] != null) {
      laborCatHrs[cat.key] = hOvr['laborCat_' + cat.key];
      laborCatCost[cat.key] = hOvr['laborCat_' + cat.key] * rate;
    }
  }
  const laborCost = laborHrs * rate;
  const totalCost = hOvr.totalCost != null ? hOvr.totalCost : matCost + laborCost;
  const materialLengthFt = materialUnit === 'LF'
    ? materialQty
    : (strapLengthEach > 0 ? strapLengthEach * qty : (wireLengthEach > 0 ? wireLengthEach * qty : 0));
  return {
    _itemType: source === 'auto' ? 'Auto Hanger' : 'Hanger',
    _size: h.size || '',
    _shape: getHangerLabel(h.hangerKey),
    _page: page, _drawingId: drawingId, _drawingName: drawingName,
    _lengthFt: materialLengthFt, _matCost: matCost, _laborHrs: laborHrs,
    _laborCost: laborCost, _totalCost: totalCost,
    _laborCatHrs: laborCatHrs, _laborCatCost: laborCatCost, _laborCatLabel: assignedCat,
    _hasOverride: Object.keys(hOvr).length > 0, _overrides: hOvr,
    _orig_laborHrs: origLaborHrs, _orig_materialCost: origMatCost,
    _orig_laborCost: origLaborCost, _orig_totalCost: origTotal, _orig_lengthFt: materialLengthFt,
    _orig_laborCatHrs: origLaborCatHrs,
    phase: h.phase || null, costGroup: h.costGroup || null, gauge: null,
    systemSymbol: h.systemSymbol || null,
    _sourceType: source === 'auto' ? 'auto-hanger' : 'hanger',
    _sourceId: h.id,
    _sourceMeasurementId: h.sourceMeasurementId || null,
    _hangerKey: h.hangerKey,
    _hangerQty: qty,
    _hangerMaterialUnit: materialUnit,
    _hangerMaterialQty: materialQty,
    _hangerHeightFt: h.hangingHeightFt != null ? h.hangingHeightFt : null,
    _strapLengthEachFt: strapLengthEach || null,
    _wireLengthEachFt: wireLengthEach || null,
    _hangerSource: source || h.source || 'manual',
  };
}

function getAutoCouplingSpacingFtForDuct(duct) {
  if (!duct || duct.type === 'flex') return 0;
  const jointDefaults = CONNECTOR_DEFAULTS.jointCountDefaults?.duct?.[duct.type];
  if (!jointDefaults || jointDefaults.jointPolicy === 'none') return 0;
  const standardLengthFt = parseFloat(jointDefaults.standardLengthFt);
  return standardLengthFt > 0 ? standardLengthFt : 0;
}

function isAutoFittingsEnabledForDuctCompiler(duct) {
  if (!duct || duct.type === 'flex') return false;
  return getAutoCouplingSpacingFtForDuct(duct) > 0;
}

function getAutoCouplingRoundTypeForDuct(duct) {
  return duct && duct.type === 'round' ? 'snaplock' : 'spiral';
}

function buildAutoCouplingRowsForMeasurement(m, page, drawingId, drawingName, labRate) {
  if (!isAutoFittingsEnabledForDuctCompiler(m.duct)) return [];
  const ductType = m.duct?.type;
  if (ductType === 'rect' || ductType === 'oval') return [];
  const spacingFt = getAutoCouplingSpacingFtForDuct(m.duct);
  const lengthFt = m && m.distance ? (m.distance.value || 0) : 0;
  if (!spacingFt || lengthFt <= spacingFt) return [];

  const rows = [];
  const roundType = getAutoCouplingRoundTypeForDuct(m.duct);
  const baseKey = roundType + '-coupling';
  const size = m.duct && m.duct.dims ? m.duct.dims : '';
  const sizeKey = baseKey + '-' + size;
  const gauge = m.gauge || '26';

  for (let stationFt = spacingFt, idx = 0; stationFt < lengthFt - 0.001; stationFt += spacingFt, idx++) {
    let matCost = 0;
    const pbEntry = _priceBookCache && _priceBookCache[sizeKey];
    if (pbEntry && pbEntry.materialCost != null) matCost = pbEntry.materialCost;
    else if (SPIRAL_DEFAULTS[sizeKey] && SPIRAL_DEFAULTS[sizeKey][gauge] != null) matCost = SPIRAL_DEFAULTS[sizeKey][gauge];
    else if (SNAPLOCK_DEFAULTS[sizeKey] && SNAPLOCK_DEFAULTS[sizeKey][gauge] != null) matCost = SNAPLOCK_DEFAULTS[sizeKey][gauge];

    let bd = getPriceBookLaborBreakdown(sizeKey);
    if (Object.keys(bd).length === 0) bd = getPriceBookLaborBreakdown(baseKey);

    const laborCatHrs = {};
    const laborCatCost = {};
    let assignedCat = 'unassigned';
    for (const cat of LABOR_CATEGORIES) {
      const ch = bd[cat.key] || 0;
      laborCatHrs[cat.key] = ch;
      laborCatCost[cat.key] = ch * labRate;
      if (ch > 0 && assignedCat === 'unassigned') assignedCat = cat.label;
    }
    const laborHrs = Object.values(laborCatHrs).reduce((s, v) => s + v, 0);
    const laborCost = laborHrs * labRate;

    rows.push({
      _itemType: 'Coupling', _size: size || '?', _shape: roundType === 'spiral' ? 'Spiral' : 'Round',
      _page: page, _drawingId: drawingId, _drawingName: drawingName,
      _lengthFt: 0, _matCost: matCost, _laborHrs: laborHrs,
      _laborCost: laborCost, _totalCost: matCost + laborCost,
      _laborCatHrs: laborCatHrs, _laborCatCost: laborCatCost, _laborCatLabel: assignedCat,
      _hasOverride: false, _overrides: {},
      _orig_laborHrs: laborHrs, _orig_materialCost: matCost,
      _orig_laborCost: laborCost, _orig_totalCost: matCost + laborCost, _orig_lengthFt: 0,
      _orig_laborCatHrs: { ...laborCatHrs },
      phase: m.phase || null, costGroup: m.costGroup || null, gauge,
      systemSymbol: m.systemSymbol || null,
      _sourceType: 'auto-coupling', _sourceId: `${m.id}:coupling:${idx}`,
      sourceMeasurementId: m.id, autoCouplingStationFt: stationFt,
    });
  }
  return rows;
}

function capitalizeShapeLabel(shape) {
  if (!shape) return 'Unknown';
  if (shape === 'rect') return 'Rect';
  if (shape === 'oval') return 'Oval';
  if (shape === 'spiral') return 'Spiral';
  if (shape === 'round') return 'Round';
  return capitalize(shape);
}

/** Duct/fitting WxH (or diameter) used for compiler Type → Size → Shape grouping on connector rows. */
function resolveConnectorGroupingMeta(item = {}, context = {}) {
  const lined = !!context.lined;
  if (item.kind === 'duct' || (item.duct && !item.type)) {
    const duct = item.duct || item;
    const ductShape = duct.type || duct.shape || 'rect';
    if (ductShape === 'rect') {
      if (duct._shellDims || item._shellDims) {
        const shell = duct.dims || '?';
        return { sizeInternal: shell, sizeTrue: shell, shapeLabel: 'Rect' };
      }
      const ds = resolveRectDuctDimensionSet(duct, lined);
      if (ds) {
        return { sizeInternal: ds.internalStr, sizeTrue: ds.trueStr, shapeLabel: 'Rect' };
      }
      const dims = duct.dims || '?';
      return { sizeInternal: dims, sizeTrue: dims, shapeLabel: 'Rect' };
    }
    const dims = duct.dims || '?';
    return { sizeInternal: dims, sizeTrue: dims, shapeLabel: capitalizeShapeLabel(ductShape) };
  }

  const shape = inferFittingShape(item);
  if ((shape === 'rect' || shape === 'oval') && item.sizeA) {
    const linerIn = parseFittingLinerIn(item);
    const fitLined = lined || !!item.lined || linerIn > 0;
    if (isRectSlipDriveJointItem(item)) {
      if (item._shellDims) {
        const shell = item.sizeA + (item.sizeB ? 'x' + item.sizeB : '');
        return {
          sizeInternal: shell,
          sizeTrue: shell,
          shapeLabel: capitalizeShapeLabel(shape),
        };
      }
      const jointSizes = getRectJointCompilerDisplaySizes(item.sizeA, item.sizeB, linerIn, fitLined);
      return {
        sizeInternal: jointSizes.sizeInternal,
        sizeTrue: jointSizes.sizeTrue,
        shapeLabel: capitalizeShapeLabel(shape),
      };
    }
    const fitDimSet = resolveRectFittingDimensionSetFromSizes(
      item.sizeA, item.sizeB, linerIn, fitLined
    );
    if (fitDimSet) {
      return {
        sizeInternal: fitDimSet.internalStr,
        sizeTrue: fitDimSet.trueStr,
        shapeLabel: capitalizeShapeLabel(shape),
      };
    }
    const sa = item.sizeA || '?';
    return { sizeInternal: sa, sizeTrue: sa, shapeLabel: capitalizeShapeLabel(shape) };
  }

  const dia = item.sizeA || '?';
  return { sizeInternal: dia, sizeTrue: dia, shapeLabel: capitalizeShapeLabel(shape) };
}

function getSlipDriveConnectorOptions(item = {}, shape) {
  if (shape !== 'rect' && shape !== 'oval') return {};
  const opts = { jointType: 'slip-drive' };
  const countItem = item.kind === 'duct' || item.duct
    ? { ...item, kind: 'duct', duct: item.duct || item }
    : item;
  const jointCount = getConnectorJointCount(countItem, CONNECTOR_DEFAULTS);
  if (jointCount > 0) opts.jointCount = jointCount;
  return opts;
}

function buildConnectorRows(applications, context, labRate, item) {
  const grouping = resolveConnectorGroupingMeta(item, context);
  return applications.map((app) => {
    const connectorKey = `${context.sourceType}:${context.sourceId}:${app.ruleId}:${app.productKey}`;
    const ovr = (context.connectorOverrides && context.connectorOverrides[connectorKey]) || {};
    const hasOverride = Object.keys(ovr).length > 0;
    let laborHrs = app.laborHrs || 0;
    let materialCost = app.materialCost || 0;
    const laborCatHrs = {};
    const laborCatCost = {};
    for (const cat of LABOR_CATEGORIES) {
      laborCatHrs[cat.key] = 0;
      laborCatCost[cat.key] = 0;
    }
    if (app.laborCatHrs) {
      for (const key of ['rough', 'stocking', 'qc']) {
        const hrs = app.laborCatHrs[key] || 0;
        if (hrs > 0) {
          laborCatHrs[key] = hrs;
          laborCatCost[key] = hrs * labRate;
        }
      }
      laborHrs = Object.values(laborCatHrs).reduce((s, v) => s + v, 0);
    } else if (laborHrs > 0) {
      laborCatHrs.rough = laborHrs;
      laborCatCost.rough = laborHrs * labRate;
    }
    const laborCost = laborHrs * labRate;
    let assignedCat = 'unassigned';
    for (const cat of LABOR_CATEGORIES) {
      if (laborCatHrs[cat.key] > 0 && assignedCat === 'unassigned') assignedCat = cat.label;
    }
    const origLaborHrs = laborHrs;
    const origMaterialCost = materialCost;
    const origLaborCost = laborCost;
    const origTotalCost = materialCost + laborCost;
    const origLaborCatHrs = { ...laborCatHrs };
    if (ovr.laborHrs != null) laborHrs = ovr.laborHrs;
    if (ovr.materialCost != null) materialCost = ovr.materialCost;
    for (const cat of LABOR_CATEGORIES) {
      if (ovr['laborCat_' + cat.key] != null) {
        laborCatHrs[cat.key] = ovr['laborCat_' + cat.key];
        laborCatCost[cat.key] = ovr['laborCat_' + cat.key] * labRate;
      }
    }
    const finalLaborCost = ovr.laborCost != null ? ovr.laborCost : laborHrs * labRate;
    const finalTotalCost = ovr.totalCost != null ? ovr.totalCost : materialCost + finalLaborCost;
    const calculatedJointLengthFt = app.totalJointLengthFt || 0;
    const lengthFt = ovr.lengthFt != null ? ovr.lengthFt : calculatedJointLengthFt;
    const perLfText = app.costPerJointFt ? ` / $${app.costPerJointFt.toFixed(3)}/LF` : '';
    const qtyText = `${(app.materialQty || 0).toFixed(3)} ${app.materialUnit || ''}`.trim();
    const jointText = `${app.jointCount || 0} joints / ${calculatedJointLengthFt.toFixed(2)} LF joint`;
    const detailText = `${qtyText} (${jointText}${perLfText})`;
    const typeLabel = app.ruleLabel || app.productLabel || 'Connector Product';
    return {
      _itemType: typeLabel,
      _size: grouping.sizeInternal,
      _sizeInternal: grouping.sizeInternal,
      _sizeTrue: grouping.sizeTrue,
      _shape: grouping.shapeLabel,
      _connectorDetail: detailText,
      _page: context.page, _drawingId: context.drawingId, _drawingName: context.drawingName,
      _lengthFt: lengthFt, _matCost: materialCost, _laborHrs: laborHrs,
      _laborCost: finalLaborCost, _totalCost: finalTotalCost,
      _laborCatHrs: laborCatHrs, _laborCatCost: laborCatCost,
      _laborCatLabel: assignedCat,
      _hasOverride: hasOverride, _overrides: ovr,
      _orig_laborHrs: origLaborHrs, _orig_materialCost: origMaterialCost,
      _orig_laborCost: origLaborCost, _orig_totalCost: origTotalCost, _orig_lengthFt: calculatedJointLengthFt,
      _orig_laborCatHrs: origLaborCatHrs,
      phase: context.phase || null, costGroup: context.costGroup || 'connectors', gauge: context.gauge || null,
      systemSymbol: context.systemSymbol || null,
      _sourceType: 'connector',
      _sourceId: connectorKey,
      _connectorSourceType: context.sourceType,
      _connectorSourceId: context.sourceId,
      _connectorParentMeasurementId: context.parentMeasurementId || null,
      _connectorKey: connectorKey,
      _sourceStackId: context.sourceStackId || null,
      _connectorRuleId: app.ruleId,
      _connectorRuleLabel: app.ruleLabel,
      _connectorProductKey: app.productKey,
      _connectorFamily: app.family,
      _connectorMaterialQty: app.materialQty || 0,
      _connectorMaterialUnit: app.materialUnit || '',
      _connectorJointCount: app.jointCount || 0,
      _connectorJointLengthFt: app.jointLengthFt || 0,
      _connectorTotalJointLengthFt: app.totalJointLengthFt || 0,
      _connectorQtyPerJoint: app.qtyPerJoint || 0,
      _connectorQtyPerJointFt: app.qtyPerJointFt || 0,
      _connectorCostPerJoint: app.costPerJoint || 0,
      _connectorCostPerJointFt: app.costPerJointFt || 0,
      _connectorMaterialCostRate: app.materialCostRate || 0,
      _connectorCoveragePerUnit: app.coveragePerUnit || 0,
      _connectorWasteFactor: app.wasteFactor || 0,
      _connectorStandardLabel: app.standardLabel || '',
      _lined: !!context.lined,
    };
  });
}

function addConnectorRows(rows, item, context, labRate, options) {
  if (!CONNECTOR_DEFAULTS.takeoffDefaults || CONNECTOR_DEFAULTS.takeoffDefaults.showInCompiler === false) return;
  if (item && (item.pipe || item.pipeFitting || item.autoPipeElbow)) return;
  const shape = inferConnectorShapeForItem(item);
  const mergedOptions = { ...(options || {}), ...getSlipDriveConnectorOptions(item, shape) };
  const apps = calculateConnectorApplicationsForItem(item, CONNECTOR_DEFAULTS, mergedOptions);
  if (apps.length > 0) rows.push(...buildConnectorRows(apps, context, labRate, item));
}

/**
 * Explode a fixture_connection placement into individual Price Book lines
 * (pipe LF, fittings EA, install labor) — same idea as hanger assemblies.
 */
function pushFixtureConnectionCompilerRows(f, ctx) {
  const { page, drawingId, drawingName, labRate, rows } = ctx;
  const material = normalizePipeMaterial(f.material || 'pvc');
  const copperType = material === 'copper-hard'
    ? normalizePipeCopperType(f.copperType || 'type-l')
    : null;
  const pipeService = normalizePipeService(
    f.fixtureService || f.service || f.pipeService || 'condensate'
  );
  const primaryCat = pipeServicePrimaryLaborCat(pipeService);
  const phase = f.phase || pipeServicePhase(pipeService);
  const assemblyName = fixtureConnectionDisplayName(f);

  const bom = resolveFixtureConnectionBom(f.fixtureConnectionId, {
    sizeKey: f.sizeKey || f.sizeA || '3/4',
    material,
    copperType,
    priceBookCache: _priceBookCache,
    laborRate: labRate,
    getLaborBreakdown: (key) => getPriceBookLaborBreakdown(key),
  });

  for (const line of bom) {
    const remapped = remapPipeLaborBreakdownByService(line.laborCatHrs || {}, pipeService);
    const fitCatHrs = {};
    const fitCatCost = {};
    let fitAssigned = 'unassigned';
    for (const catKey of PIPE_RUN_LABOR_CATEGORY_KEYS) {
      const cat = LABOR_CATEGORIES.find((c) => c.key === catKey);
      if (!cat) continue;
      const catHrs = remapped[catKey] || 0;
      fitCatHrs[catKey] = catHrs;
      fitCatCost[catKey] = catHrs * labRate;
      if (catHrs > 0 && fitAssigned === 'unassigned') fitAssigned = cat.label;
    }
    if ((fitCatHrs[primaryCat] || 0) > 0) {
      const pc = LABOR_CATEGORIES.find((c) => c.key === primaryCat);
      if (pc) fitAssigned = pc.label;
    }
    const fitLaborHrs = PIPE_RUN_LABOR_CATEGORY_KEYS.reduce((s, k) => s + (fitCatHrs[k] || 0), 0);
    const fitLaborCost = fitLaborHrs * labRate;
    const fitMat = Number(line.materialCost) || 0;
    const fitTotal = fitMat + fitLaborCost;
    const sz = line.sizeKey || f.sizeKey || '?';
    const sizeLabel = sz ? String(sz) + (String(sz).endsWith('"') ? '' : '"') : '?';

    let itemType = 'Fixture Part';
    let shape = line.label || 'Part';
    let lengthFt = 0;
    if (line.kind === 'pipe') {
      itemType = 'Pipe Run';
      shape = `${assemblyName} · ${line.label}`;
      lengthFt = Number(line.qty) || 0;
    } else if (line.kind === 'fitting') {
      itemType = 'Pipe Fitting';
      shape = `${assemblyName} · ${line.label}`;
    } else if (line.kind === 'labor') {
      itemType = 'Fixture Connection';
      shape = line.label || assemblyName;
    }

    rows.push({
      _itemType: itemType,
      _size: sizeLabel,
      _sizeInternal: sz || '?',
      _sizeTrue: sz || '?',
      _shape: shape,
      _page: page, _drawingId: drawingId, _drawingName: drawingName,
      _lengthFt: lengthFt, _matCost: fitMat, _laborHrs: fitLaborHrs,
      _laborCost: fitLaborCost, _totalCost: fitTotal,
      _laborCatHrs: fitCatHrs, _laborCatCost: fitCatCost, _laborCatLabel: fitAssigned,
      _hasOverride: false, _overrides: {},
      _orig_laborHrs: fitLaborHrs, _orig_materialCost: fitMat,
      _orig_laborCost: fitLaborCost, _orig_totalCost: fitTotal, _orig_lengthFt: lengthFt,
      _orig_laborCatHrs: { ...fitCatHrs },
      phase, costGroup: f.costGroup || null, gauge: null,
      systemSymbol: f.systemSymbol || null,
      _sourceType: 'fitting', _sourceId: f.id,
      _sourceMeasurementId: f.sourceMeasurementId != null ? f.sourceMeasurementId : null,
      _fixtureConnectionId: f.fixtureConnectionId || null,
      _fixturePartId: line.id || null,
      _pipeService: pipeService,
      _priceBookKey: line.priceBookKey || null,
    });

    // Solvent/joint consumables for fitting parts (same as free-place inserts)
    if (line.kind === 'fitting' && line.fittingType) {
      const jointApps = getPipeJointApplications(material, sz, line.fittingType);
      for (const app of jointApps) {
        const remappedJoint = remapPipeLaborBreakdownByService(app.laborCatHrs || {}, pipeService);
        const jCatHrs = {};
        const jCatCost = {};
        let jAssigned = 'unassigned';
        for (const catKey of PIPE_RUN_LABOR_CATEGORY_KEYS) {
          const cat = LABOR_CATEGORIES.find((c) => c.key === catKey);
          if (!cat) continue;
          const catHrs = remappedJoint[catKey] || 0;
          jCatHrs[catKey] = catHrs;
          jCatCost[catKey] = catHrs * labRate;
          if (catHrs > 0 && jAssigned === 'unassigned') jAssigned = cat.label;
        }
        if ((jCatHrs[primaryCat] || 0) > 0) {
          const pc = LABOR_CATEGORIES.find((c) => c.key === primaryCat);
          if (pc) jAssigned = pc.label;
        }
        const jLaborHrs = PIPE_RUN_LABOR_CATEGORY_KEYS.reduce((s, k) => s + (jCatHrs[k] || 0), 0);
        const jLaborCost = jLaborHrs * labRate;
        const jMat = app.materialCost || 0;
        const jTotal = jMat + jLaborCost;
        rows.push({
          _itemType: 'Pipe Joint',
          _size: sizeLabel,
          _sizeInternal: sz || '?',
          _sizeTrue: sz || '?',
          _shape: `${assemblyName} · ${app.systemLabel || app.system} · ${app.label} (${app.sockets} sock.)`,
          _page: page, _drawingId: drawingId, _drawingName: drawingName,
          _lengthFt: 0, _matCost: jMat, _laborHrs: jLaborHrs,
          _laborCost: jLaborCost, _totalCost: jTotal,
          _laborCatHrs: jCatHrs, _laborCatCost: jCatCost, _laborCatLabel: jAssigned,
          _hasOverride: false, _overrides: {},
          _orig_laborHrs: jLaborHrs, _orig_materialCost: jMat,
          _orig_laborCost: jLaborCost, _orig_totalCost: jTotal, _orig_lengthFt: 0,
          _orig_laborCatHrs: { ...jCatHrs },
          phase, costGroup: f.costGroup || 'pipe-joints', gauge: null,
          systemSymbol: f.systemSymbol || null,
          _sourceType: 'pipeJoint',
          _sourceId: `fc:${f.id}:${line.id}:${app.key}`,
          _pipeJointKey: app.key,
          _pipeJointSystem: app.system,
          _pipeService: pipeService,
          _fixtureConnectionId: f.fixtureConnectionId || null,
        });
      }
    }
  }
}

function inferConnectorShapeForItem(item = {}) {
  if (item.kind === 'duct' || item.duct) {
    const duct = item.duct || item;
    return duct.type || duct.shape || 'rect';
  }
  return inferFittingShape(item);
}

function buildInsulationRow(bundle, context, labRate) {
  const insulationKey = `${context.sourceType}:${context.sourceId}:insulation`;
  const ovr = (context.insulationOverrides && context.insulationOverrides[insulationKey]) || {};
  const hasOverride = Object.keys(ovr).length > 0;
  const pbKey = bundle.priceBookLaborKey || getInsulationPriceBookLaborKey(INSULATION_DEFAULTS);
  const surfaceAreaSf = bundle.surfaceAreaSf || 0;
  let materialCost = bundle.totalMaterialCost || 0;

  const laborCatHrs = {};
  const laborCatCost = {};
  const pbBd = getPriceBookLaborBreakdown(pbKey);
  const insLaborCats = pbKey.indexOf('insulation-fiberglass-wrap') === 0
    ? LABOR_CATEGORIES.filter(c => INSULATION_LABOR_CATEGORY_KEYS.includes(c.key))
    : LABOR_CATEGORIES;
  let assignedCat = 'unassigned';
  for (const cat of insLaborCats) {
    const hrsPerSf = pbBd[cat.key] || 0;
    const catHrs = hrsPerSf * surfaceAreaSf;
    laborCatHrs[cat.key] = catHrs;
    laborCatCost[cat.key] = catHrs * labRate;
    if (catHrs > 0 && assignedCat === 'unassigned') assignedCat = cat.label;
  }
  let laborHrs = Object.values(laborCatHrs).reduce((s, v) => s + v, 0);

  const origLaborHrs = laborHrs;
  const origMaterialCost = materialCost;
  const origLaborCost = laborHrs * labRate;
  const origTotalCost = materialCost + origLaborCost;
  const origLaborCatHrs = { ...laborCatHrs };

  if (ovr.laborHrs != null) laborHrs = ovr.laborHrs;
  if (ovr.materialCost != null) materialCost = ovr.materialCost;
  for (const cat of LABOR_CATEGORIES) {
    if (ovr['laborCat_' + cat.key] != null) {
      laborCatHrs[cat.key] = ovr['laborCat_' + cat.key];
      laborCatCost[cat.key] = ovr['laborCat_' + cat.key] * labRate;
    }
  }
  const finalLaborCost = ovr.laborCost != null ? ovr.laborCost : laborHrs * labRate;
  const finalTotalCost = ovr.totalCost != null ? ovr.totalCost : materialCost + finalLaborCost;

  const tapeNote = bundle.tapeIncluded && bundle.tape
    ? ` + tape (${(bundle.tape.seamCount || 0)} seams, ${(bundle.tape.basisQty || 0).toFixed(1)} LF)`
    : '';
  const wrapLabel = bundle.wrap && bundle.wrap.productLabel ? bundle.wrap.productLabel : 'Fiberglass Wrap';

  const isFittingIns = context.sourceType === 'fitting';
  return {
    _itemType: isFittingIns ? 'Fitting Insulation' : 'Duct Insulation',
    _size: isFittingIns
      ? `${bundle.thicknessIn || ''}" @ $${(bundle.wrap?.materialCostRate || 0).toFixed(2)}/SF · ${surfaceAreaSf.toFixed(2)} SF`
      : `${bundle.thicknessIn || ''}" @ $${(bundle.wrap?.materialCostRate || 0).toFixed(2)}/SF · ${surfaceAreaSf.toFixed(2)} SF · $${(bundle.costPerLf || 0).toFixed(2)}/LF`,
    _shape: `${capitalize(bundle.shape || '')} - ${wrapLabel}${tapeNote}`,
    _page: context.page, _drawingId: context.drawingId, _drawingName: context.drawingName,
    _lengthFt: bundle.lengthFt || 0, _matCost: materialCost, _laborHrs: laborHrs,
    _laborCost: finalLaborCost, _totalCost: finalTotalCost,
    _laborCatHrs: laborCatHrs, _laborCatCost: laborCatCost, _laborCatLabel: assignedCat,
    _hasOverride: hasOverride, _overrides: ovr,
    _orig_laborHrs: origLaborHrs, _orig_materialCost: origMaterialCost,
    _orig_laborCost: origLaborCost, _orig_totalCost: origTotalCost, _orig_lengthFt: bundle.lengthFt || 0,
    _orig_laborCatHrs: origLaborCatHrs,
    phase: context.phase || null, costGroup: context.costGroup || 'insulation', gauge: context.gauge || null,
    systemSymbol: context.systemSymbol || null,
    _sourceType: 'insulation',
    _sourceId: insulationKey,
    _insulationKey: insulationKey,
    _insulationSourceType: context.sourceType,
    _insulationSourceId: context.sourceId,
    _insulationSurfaceAreaSf: surfaceAreaSf,
    _insulationPerimeterFt: bundle.perimeterFt || 0,
    _insulationThicknessIn: bundle.thicknessIn || null,
    _insulationStandardLabel: bundle.standardLabel || '',
    _insulationTapeIncluded: !!bundle.tapeIncluded,
    _lined: !!context.lined,
  };
}

function addInsulationRows(rows, item, context, labRate, options) {
  if (!INSULATION_DEFAULTS.takeoffDefaults || INSULATION_DEFAULTS.takeoffDefaults.showInCompiler === false) return;
  const bundle = calculateInsulationBundleForItem(item, INSULATION_DEFAULTS, {
    ...(options || {}),
    priceBookCache: _priceBookCache,
  });
  if (bundle) rows.push(buildInsulationRow(bundle, context, labRate));
}

function getStrapDefaults() {
  return (HANGER_DEFAULTS.takeoffDefaults && HANGER_DEFAULTS.takeoffDefaults.strap) || {};
}

function calculateStrapLengthEach(h) {
  if (h.hangerKey !== 'hanger-strap') return 0;
  const defaults = getStrapDefaults();
  const heightFt = h.hangingHeightFt != null
    ? parseFloat(h.hangingHeightFt)
    : (defaults.defaultHangingHeightFt != null ? parseFloat(defaults.defaultHangingHeightFt) : 2);
  const fastenerAllowanceFt = defaults.fastenerAllowanceFt != null ? parseFloat(defaults.fastenerAllowanceFt) : 0.5;
  const wasteFactor = defaults.wasteFactor != null ? parseFloat(defaults.wasteFactor) : 1;
  const dims = parseDuctSizeForHanger(h.size || h.ductSize || '');
  let wrapFt = 0;
  if (dims) {
    if (dims.isRound) {
      wrapFt = Math.PI * dims.max / 24; // half circumference in feet
    } else {
      wrapFt = dims.max / 12; // simplified bottom-width strap contact
    }
  }
  return Math.max(0, (2 * (heightFt || 0) + wrapFt + fastenerAllowanceFt) * wasteFactor);
}

function getSpiralWireDefaults() {
  return (HANGER_DEFAULTS.takeoffDefaults && HANGER_DEFAULTS.takeoffDefaults.spiralWire) || {};
}

function calculateSpiralWireLengthEach(h) {
  if (h.hangerKey !== 'hanger-spiral-wire') return 0;
  const defaults = getSpiralWireDefaults();
  const dropFt = h.hangingHeightFt != null
    ? parseFloat(h.hangingHeightFt)
    : (defaults.defaultDropFt != null ? parseFloat(defaults.defaultDropFt) : 2);
  const upperAllowanceFt = defaults.upperAllowanceFt != null ? parseFloat(defaults.upperAllowanceFt) : 0.25;
  const lowerAllowanceFt = defaults.lowerAllowanceFt != null ? parseFloat(defaults.lowerAllowanceFt) : 0.25;
  const wasteFactor = defaults.wasteFactor != null ? parseFloat(defaults.wasteFactor) : 1;
  return Math.max(0, ((dropFt || 0) + upperAllowanceFt + lowerAllowanceFt) * wasteFactor);
}

function parseDuctSizeForHanger(dims) {
  if (!dims) return null;
  const parts = String(dims).split('x').map(v => parseFloat(v));
  if (parts.length === 1 && Number.isFinite(parts[0])) return { max: parts[0], min: parts[0], isRound: true };
  if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
    return { max: Math.max(parts[0], parts[1]), min: Math.min(parts[0], parts[1]), isRound: false };
  }
  return null;
}

function isMeasurementLinedForHanger(m) {
  return !!(m && m.lined) || !!(m && m.duct && parseFloat(m.duct.liner) > 0);
}

function getMeasurementHangerSizingDims(m) {
  if (!m || !m.duct) return '';
  return getHangerSizingDims(m.duct, isMeasurementLinedForHanger(m), m.duct.externalInsulation);
}

function getDefaultHangerSpacingFt(hangerKey, shape) {
  for (const rule of (HANGER_DEFAULTS.autoRules || [])) {
    if (rule.hangerKey !== hangerKey || !rule.spacingFt) continue;
    const shapes = (rule.appliesTo && rule.appliesTo.shape) || [];
    if (!shapes.length || shapes.includes(shape)) return rule.spacingFt;
  }
  return 10;
}

function findAutoHangerRuleFromDefaults(m, shape) {
  const dims = parseDuctSizeForHanger(getMeasurementHangerSizingDims(m));
  for (const rule of (HANGER_DEFAULTS.autoRules || [])) {
    const applies = rule.appliesTo || {};
    const shapes = applies.shape || [];
    if (shapes.length && !shapes.includes(shape)) continue;
    if (dims) {
      if (applies.minSizeIn != null && dims.max < applies.minSizeIn) continue;
      if (applies.maxSizeIn != null && dims.max > applies.maxSizeIn) continue;
    }
    return rule;
  }
  return null;
}

function findAutoHangerRule(m, shape) {
  if (m && m.hangerKey) {
    return {
      id: 'user-selected',
      hangerKey: m.hangerKey,
      spacingFt: m.hangerSpacingFt != null ? m.hangerSpacingFt : getDefaultHangerSpacingFt(m.hangerKey, shape),
      minCount: 1,
    };
  }
  return findAutoHangerRuleFromDefaults(m, shape);
}

function buildAutoHangerForMeasurement(m, lengthFt, shape) {
  if (!m.duct || m.disableAutoHangers) return null;
  const rule = findAutoHangerRule(m, shape);
  if (!rule || !rule.hangerKey || !rule.spacingFt) return null;
  const qty = Math.max(rule.minCount || 1, Math.ceil(lengthFt / rule.spacingFt));
  if (qty <= 0) return null;
  return {
    id: 'auto-hanger-' + m.id + '-' + rule.id,
    hangerKey: rule.hangerKey,
    quantity: qty,
    size: getMeasurementHangerSizingDims(m) || '',
    ductSize: getMeasurementHangerSizingDims(m) || '',
    hangingHeightFt: m.hangerHeightFt != null ? m.hangerHeightFt : null,
    spacingFt: rule.spacingFt,
    phase: m.phase || 'rough',
    costGroup: m.costGroup || null,
    materialCost: null,
    laborHrs: null,
    laborRate: m.laborRate || null,
    systemSymbol: m.systemSymbol || null,
    source: 'auto',
    sourceMeasurementId: m.id,
  };
}

// ── Data normalization ────────────────────────────────────────────────

// ── HVAC component type → labor-defaults key mapping ───────────────────
const _HVAC_TYPE_TO_LABOR_KEY = {
  'rooftop unit': 'rooftop-unit', 'package unit': 'rooftop-unit', 'rtu': 'rooftop-unit',
  'air handler': 'rooftop-unit', 'ahu': 'rooftop-unit',
  'split system': 'split-system', 'condensing unit': 'split-system', 'heat pump': 'split-system',
  'mini split': 'mini-split', 'ptac': 'mini-split', 'wshp': 'mini-split',
  'exhaust fan': 'exhaust-fan', 'return fan': 'exhaust-fan', 'transfer fan': 'exhaust-fan',
  'supply fan': 'exhaust-fan', 'inline fan': 'exhaust-fan', 'ceiling fan': 'exhaust-fan',
  'power ventilator': 'exhaust-fan', 'kitchen hood fan': 'exhaust-fan-lg', 'garage fan': 'exhaust-fan-lg',
  'unit heater': 'unit-heater', 'cabinet heater': 'unit-heater', 'radiant heater': 'unit-heater',
  'baseboard heater': 'unit-heater-elec', 'duct heater': 'unit-heater-elec',
  'erv': 'erv', 'energy recovery wheel': 'erv', 'hrv': 'hrv',
  'vav box': 'vav-box', 'fptu': 'fan-powered-box', 'fan powered box': 'fan-powered-box',
  'fan coil unit': 'fan-powered-box', 'chilled beam': 'fan-powered-box',
  'supply diffuser': 'supply-diffuser', 'linear diffuser': 'linear-diffuser', 'slot diffuser': 'linear-diffuser',
  'return grille': 'return-grille', 'transfer grille': 'return-grille', 'register': 'register',
  'louver': 'louver', 'intake louver': 'louver', 'exhaust louver': 'louver',
  'makeup air unit': 'rooftop-unit', 'doas': 'erv',
  'air curtain': 'louver', 'damper': 'louver', 'fire damper': 'louver',
  'smoke damper': 'louver', 'combination fire/smoke damper': 'louver', 'control damper': 'louver', 'backdraft damper': 'louver',
  'fume hood': 'exhaust-fan', 'kitchen hood': 'exhaust-fan-lg',
};

// Size-based labor key suffix for equipment with tonnage
function _hvacSizeSuffix(tonnage) {
  if (!tonnage) return '';
  if (tonnage <= 3) return '-sm';
  if (tonnage >= 15) return '-lg';
  return ''; // standard
}

// Resolve labor hours for an HVAC component fitting.
// Priority: 1) existing items with same tag, 2) labor-defaults by type, 3) category fallback
function _resolveHvacLabor(f, existingRows, defaultRate) {
  const result = {};
  for (const cat of LABOR_CATEGORIES) result[cat.key] = 0;

  // 1) Check existing compiled rows for same hvacTag — reuse their labor breakdown
  if (f.hvacTag) {
    const match = existingRows.find(r =>
      r._sourceType === 'fitting' && r.systemSymbol === f.hvacTag && r._laborHrs > 0
    );
    if (match && match._laborCatHrs) {
      for (const cat of LABOR_CATEGORIES) {
        result[cat.key] = match._laborCatHrs[cat.key] || 0;
      }
      const total = Object.values(result).reduce((s, v) => s + v, 0);
      if (total > 0) return result;
    }
  }

  // 2) Look up labor-defaults by normalized type
  const typeKey = (f.hvacType || '').toLowerCase().trim();
  let laborKey = _HVAC_TYPE_TO_LABOR_KEY[typeKey] || null;

  // Try fuzzy partial match if exact match fails
  if (!laborKey) {
    for (const [pattern, key] of Object.entries(_HVAC_TYPE_TO_LABOR_KEY)) {
      if (typeKey.includes(pattern) || pattern.includes(typeKey)) {
        laborKey = key;
        break;
      }
    }
  }

  if (laborKey) {
    // Try size-specific variant first (e.g., rooftop-unit-sm, exhaust-fan-lg)
    const tonnage = f.hvacTonnage || (f.sizeA ? parseFloat(f.sizeA) / 4 : null);
    const suffix = _hvacSizeSuffix(tonnage);
    const sizedKey = suffix ? laborKey + suffix : null;
    const defaults = (sizedKey && LABOR_DEFAULTS[sizedKey]) ? LABOR_DEFAULTS[sizedKey] : LABOR_DEFAULTS[laborKey];
    if (defaults) {
      for (const [catKey, hrs] of Object.entries(defaults)) {
        if (typeof hrs === 'number') result[catKey] = hrs;
      }
      const total = Object.values(result).reduce((s, v) => s + v, 0);
      if (total > 0) return result;
    }
  }

  // 3) Category-based fallback
  const cat = (f.hvacCategory || '').toLowerCase();
  const fallbacks = {
    'equipment': { 'rough': 6.0, 'startup': 1.5, 'stocking': 0.5 },
    'fan': { 'rough': 1.5, 'startup': 0.5, 'stocking': 0.3 },
    'air-distribution': { 'trim': 0.2, 'stocking': 0.05 },
    'terminal': { 'rough': 1.5, 'trim': 0.5, 'stocking': 0.3 },
    'energy-recovery': { 'air-handler': 5.0, 'startup': 1.5, 'stocking': 0.5 },
    'heating': { 'rough': 1.5, 'stocking': 0.3, 'startup': 0.5 },
    'makeup-air': { 'rough': 6.0, 'startup': 1.5, 'stocking': 0.5 },
    'specialty': { 'rough': 0.5, 'stocking': 0.1 },
  };
  const fb = fallbacks[cat] || fallbacks['equipment'];
  for (const [ck, hrs] of Object.entries(fb)) {
    result[ck] = hrs;
  }
  return result;
}

function resolveFittingLinerFromMeasurement(f, measById) {
  let linerIn = parseFittingLinerIn(f);
  let lined = !!(f.lined || linerIn > 0);
  if (!linerIn && f.sourceMeasurementId != null && measById) {
    const parent = measById.get(f.sourceMeasurementId);
    if (parent && parent.lined && parent.duct && parent.duct.type === 'rect') {
      linerIn = parseFloat(parent.duct.liner) || 0;
      lined = linerIn > 0;
    }
  }
  return { linerIn, lined };
}

function normalizeRows(allPageData, drawingNames) {
  const rows = [];
  const labRate = getLaborRate();
  const measById = new Map();
  for (const pd of allPageData) {
    for (const m of (pd.measurements || [])) measById.set(m.id, m);
  }

  for (const pd of allPageData) {
    const page = pd.pageNum || 0;
    const drawingId = pd.drawingId;
    const drawingName = drawingNames[drawingId] || `Drawing ${drawingId}`;
    const persistedAutoCouplingSources = new Set((pd.fittings || [])
      .filter(f => f.autoCoupling && f.sourceMeasurementId != null)
      .map(f => String(f.sourceMeasurementId)));

    for (const m of (pd.measurements || [])) {
      if (m.pipe) {
        const lengthFt = m.distance ? (m.distance.value || 0) : 0;
        const material = m.pipe.material || 'pvc';
        const sizeKey = m.pipe.sizeKey || '';
        const pipeService = normalizePipeService(m.pipe.service);
        const copperType = material === 'copper-hard' || material === 'copper'
          ? normalizePipeCopperType(m.pipe.copperType || 'type-l')
          : null;
        const runKey = pipeRunPriceBookKey(material, sizeKey, copperType);
        const laborFamily = pipeLaborFamily(material);
        const baseRunKey = 'pipe-' + laborFamily;
        const familyRunKey = pipeRunPriceBookKey(laborFamily, sizeKey);
        const typeLRunKey = copperType === 'type-m' ? pipeRunPriceBookKey(material, sizeKey, 'type-l') : null;
        let matPerFt = m.materialCostPerFt != null
          ? m.materialCostPerFt
          : getPipeMaterialCostPerFt(material, sizeKey, _priceBookCache, copperType);
        const rate = m.laborRate || labRate;
        let laborBreakdown = getPriceBookLaborBreakdown(runKey);
        if (Object.keys(laborBreakdown).length === 0 && typeLRunKey) {
          laborBreakdown = getPriceBookLaborBreakdown(typeLRunKey);
        }
        if (Object.keys(laborBreakdown).length === 0) {
          laborBreakdown = getPriceBookLaborBreakdown(familyRunKey);
        }
        if (Object.keys(laborBreakdown).length === 0) {
          laborBreakdown = getPriceBookLaborBreakdown(baseRunKey);
        }
        // Material PB keys may park copper under `lineset`; re-bucket by pipe service.
        laborBreakdown = remapPipeLaborBreakdownByService(laborBreakdown, pipeService);
        const laborCatHrs = {};
        const laborCatCost = {};
        let assignedCat = 'unassigned';
        for (const catKey of PIPE_RUN_LABOR_CATEGORY_KEYS) {
          const cat = LABOR_CATEGORIES.find((c) => c.key === catKey);
          if (!cat) continue;
          const catHrs = (laborBreakdown[catKey] || 0) * lengthFt;
          laborCatHrs[catKey] = catHrs;
          laborCatCost[catKey] = catHrs * rate;
          if (catHrs > 0 && assignedCat === 'unassigned') assignedCat = cat.label;
        }
        const primaryCat = pipeServicePrimaryLaborCat(pipeService);
        if ((laborCatHrs[primaryCat] || 0) > 0) {
          const pc = LABOR_CATEGORIES.find((c) => c.key === primaryCat);
          if (pc) assignedCat = pc.label;
        }
        let laborHrs = PIPE_RUN_LABOR_CATEGORY_KEYS.reduce((s, k) => s + (laborCatHrs[k] || 0), 0);
        if (laborHrs === 0) {
          const labHrsPerFt = m.laborHrsPerFt || 0;
          laborHrs = labHrsPerFt * lengthFt;
          if (laborHrs > 0) {
            const fb = m.phase || pipeServicePhase(pipeService);
            laborCatHrs[fb] = laborHrs;
            laborCatCost[fb] = laborHrs * rate;
            const co = LABOR_CATEGORIES.find(c => c.key === fb);
            assignedCat = co ? co.label : capitalize(fb);
          }
        }
        let matCost = matPerFt * lengthFt;
        const mOvr = m._overrides || {};
        const origLaborHrs = laborHrs, origMatCost = matCost;
        const origLaborCost = laborHrs * rate;
        const origTotal = matCost + origLaborCost;
        const origLaborCatHrs = { ...laborCatHrs };
        if (mOvr.laborHrs != null) laborHrs = mOvr.laborHrs;
        if (mOvr.materialCost != null) matCost = mOvr.materialCost;
        for (const cat of LABOR_CATEGORIES) {
          if (mOvr['laborCat_' + cat.key] != null) {
            laborCatHrs[cat.key] = mOvr['laborCat_' + cat.key];
            laborCatCost[cat.key] = mOvr['laborCat_' + cat.key] * rate;
          }
        }
        const finalLaborCost = laborHrs * rate;
        const finalTotal = (mOvr.totalCost != null) ? mOvr.totalCost : (matCost + finalLaborCost);
        const hasOverride = Object.keys(mOvr).length > 0;
        let matLabel = pipeMaterialLabel(material);
        if (copperType) matLabel += ' · ' + pipeCopperTypeLabel(copperType);
        const svcLabel = pipeServiceLabel(pipeService);
        rows.push({
          _itemType: 'Pipe Run',
          _size: sizeKey ? sizeKey + '"' : '?',
          _sizeInternal: sizeKey || '?',
          _sizeTrue: sizeKey || '?',
          _shape: matLabel + ' · ' + svcLabel,
          _page: page, _drawingId: drawingId, _drawingName: drawingName,
          _lengthFt: lengthFt, _matCost: matCost, _laborHrs: laborHrs,
          _laborCost: finalLaborCost, _totalCost: finalTotal,
          _laborCatHrs: laborCatHrs, _laborCatCost: laborCatCost, _laborCatLabel: assignedCat,
          _hasOverride: hasOverride, _overrides: mOvr,
          _orig_laborHrs: origLaborHrs, _orig_materialCost: origMatCost,
          _orig_laborCost: origLaborCost, _orig_totalCost: origTotal, _orig_lengthFt: lengthFt,
          _orig_laborCatHrs: origLaborCatHrs,
          phase: m.phase || pipeServicePhase(pipeService),
          costGroup: m.costGroup || null, gauge: null,
          systemSymbol: m.systemSymbol || null,
          _sourceType: 'measurement', _sourceId: m.id,
          _pipeCopperType: copperType,
          _pipeService: pipeService,
        });

        for (const pf of (m.pipeFittings || [])) {
          const fitSize = pf.sizeKey || sizeKey;
          const fitKey = pipeFittingPriceBookKey(material, pf.type, fitSize, copperType);
          const familyFitKey = pipeFittingPriceBookKey(laborFamily, pf.type, fitSize);
          const typeLFitKey = copperType === 'type-m'
            ? pipeFittingPriceBookKey(material, pf.type, fitSize, 'type-l')
            : null;
          const baseFitKey = 'pipe-' + laborFamily + '-' + (pf.type || '90el');
          let fitMat = getPipeFittingCost(material, pf.type, fitSize, _priceBookCache, copperType);
          let fitBd = getPriceBookLaborBreakdown(fitKey);
          if (Object.keys(fitBd).length === 0 && typeLFitKey) {
            fitBd = getPriceBookLaborBreakdown(typeLFitKey);
          }
          if (Object.keys(fitBd).length === 0) fitBd = getPriceBookLaborBreakdown(familyFitKey);
          if (Object.keys(fitBd).length === 0) fitBd = getPriceBookLaborBreakdown(baseFitKey);
          fitBd = remapPipeLaborBreakdownByService(fitBd, pipeService);
          const fitCatHrs = {};
          const fitCatCost = {};
          let fitAssigned = 'unassigned';
          for (const catKey of PIPE_RUN_LABOR_CATEGORY_KEYS) {
            const cat = LABOR_CATEGORIES.find((c) => c.key === catKey);
            if (!cat) continue;
            const catHrs = fitBd[catKey] || 0;
            fitCatHrs[catKey] = catHrs;
            fitCatCost[catKey] = catHrs * rate;
            if (catHrs > 0 && fitAssigned === 'unassigned') fitAssigned = cat.label;
          }
          if ((fitCatHrs[primaryCat] || 0) > 0) {
            const pc = LABOR_CATEGORIES.find((c) => c.key === primaryCat);
            if (pc) fitAssigned = pc.label;
          }
          let fitLaborHrs = PIPE_RUN_LABOR_CATEGORY_KEYS.reduce((s, k) => s + (fitCatHrs[k] || 0), 0);
          const fitLaborCost = fitLaborHrs * rate;
          const fitTotal = fitMat + fitLaborCost;
          let fitShape = pipeElbowLabel(pf.type);
          if (copperType) fitShape += ' · ' + pipeCopperTypeLabel(copperType);
          rows.push({
            _itemType: 'Pipe Fitting',
            _size: fitSize ? fitSize + '"' : '?',
            _sizeInternal: fitSize || '?',
            _sizeTrue: fitSize || '?',
            _shape: fitShape,
            _page: page, _drawingId: drawingId, _drawingName: drawingName,
            _lengthFt: 0, _matCost: fitMat, _laborHrs: fitLaborHrs,
            _laborCost: fitLaborCost, _totalCost: fitTotal,
            _laborCatHrs: fitCatHrs, _laborCatCost: fitCatCost, _laborCatLabel: fitAssigned,
            _hasOverride: false, _overrides: {},
            _orig_laborHrs: fitLaborHrs, _orig_materialCost: fitMat,
            _orig_laborCost: fitLaborCost, _orig_totalCost: fitTotal, _orig_lengthFt: 0,
            _orig_laborCatHrs: { ...fitCatHrs },
            phase: m.phase || pipeServicePhase(pipeService),
            costGroup: m.costGroup || null, gauge: null,
            systemSymbol: m.systemSymbol || null,
            _sourceType: 'pipeDerived', _sourceId: m.id,
            _vertexIndex: pf.vertexIndex,
            _pipeCopperType: copperType,
            _pipeService: pipeService,
          });

          // Plumbing joint consumables (solvent / solder) — never duct mastic
          const jointApps = getPipeJointApplications(material, fitSize, pf.type);
          for (const app of jointApps) {
            const remappedJoint = remapPipeLaborBreakdownByService(app.laborCatHrs || {}, pipeService);
            const jCatHrs = {};
            const jCatCost = {};
            let jAssigned = 'unassigned';
            for (const catKey of PIPE_RUN_LABOR_CATEGORY_KEYS) {
              const cat = LABOR_CATEGORIES.find((c) => c.key === catKey);
              if (!cat) continue;
              const catHrs = remappedJoint[catKey] || 0;
              jCatHrs[catKey] = catHrs;
              jCatCost[catKey] = catHrs * rate;
              if (catHrs > 0 && jAssigned === 'unassigned') jAssigned = cat.label;
            }
            if ((jCatHrs[primaryCat] || 0) > 0) {
              const pc = LABOR_CATEGORIES.find((c) => c.key === primaryCat);
              if (pc) jAssigned = pc.label;
            }
            const jLaborHrs = PIPE_RUN_LABOR_CATEGORY_KEYS.reduce((s, k) => s + (jCatHrs[k] || 0), 0);
            const jLaborCost = jLaborHrs * rate;
            const jMat = app.materialCost || 0;
            const jTotal = jMat + jLaborCost;
            rows.push({
              _itemType: 'Pipe Joint',
              _size: fitSize ? fitSize + '"' : '?',
              _sizeInternal: fitSize || '?',
              _sizeTrue: fitSize || '?',
              _shape: `${app.systemLabel || app.system} · ${app.label} (${app.sockets} sock.)`,
              _page: page, _drawingId: drawingId, _drawingName: drawingName,
              _lengthFt: 0, _matCost: jMat, _laborHrs: jLaborHrs,
              _laborCost: jLaborCost, _totalCost: jTotal,
              _laborCatHrs: jCatHrs, _laborCatCost: jCatCost, _laborCatLabel: jAssigned,
              _hasOverride: false, _overrides: {},
              _orig_laborHrs: jLaborHrs, _orig_materialCost: jMat,
              _orig_laborCost: jLaborCost, _orig_totalCost: jTotal, _orig_lengthFt: 0,
              _orig_laborCatHrs: { ...jCatHrs },
              phase: m.phase || pipeServicePhase(pipeService),
              costGroup: m.costGroup || 'pipe-joints', gauge: null,
              systemSymbol: m.systemSymbol || null,
              _sourceType: 'pipeJoint', _sourceId: `${m.id}:${pf.vertexIndex}:${app.key}`,
              _vertexIndex: pf.vertexIndex,
              _pipeJointKey: app.key,
              _pipeJointSystem: app.system,
              _pipeService: pipeService,
            });
          }
        }
        continue;
      }
      if (!m.duct) continue;
      const isFlex = m.duct.type === 'flex';
      const dropFt = isFlex ? ((m.duct.dropInches || 0) / 12) : 0;
      const lengthFt = (m.distance ? m.distance.value || 0 : 0) + dropFt;
      const shape = m.duct.type || 'round';
      let matPerFt = m.materialCostPerFt != null ? m.materialCostPerFt : 0;
      if (isFlex && !matPerFt) {
        matPerFt = getFlexMaterialCostPerFt(m.duct.flexColor, m.duct.dims, _priceBookCache);
      }

      const rectDimSet = shape === 'rect' ? resolveRectDuctDimensionSet(m.duct, m.lined) : null;
      const pricingDimsStr = rectDimSet
        ? (rectDimSet.hasLiner ? rectDimSet.trueStr : rectDimSet.internalStr)
        : (m.duct.dims || '');

      // Liner adder: internal airway surface only (stored dims = internal)
      let linerPerFt = 0;
      if (m.lined && m.duct.liner > 0) {
        let perimFt = 0;
        if (rectDimSet) {
          perimFt = rectPerimeterFt(rectDimSet.internal.W, rectDimSet.internal.H);
        } else {
          const dims = (m.duct.dims || '').split('x');
          if (dims.length === 2) { perimFt = (2 * (parseFloat(dims[0]) + parseFloat(dims[1]))) / 12; }
          else if (dims.length === 1) { perimFt = (Math.PI * parseFloat(dims[0])) / 12; }
        }
        const linerThick = m.duct.liner;
        const linerOpt = getLinerOptionByThickness(linerThick);
        const linerSF = linerOpt ? getLinerMaterialCostPerSF(linerOpt.key, _priceBookCache) : 0;
        linerPerFt = perimFt * linerSF;
      }

      const rate = m.laborRate || labRate;
      const mOvrPre = m._overrides || {};
      if (rectDimSet && rectDimSet.hasLiner && mOvrPre.materialCost == null) {
        const shellPerFt = resolveRectDuctShellMatPerFt(rectDimSet.trueStr, m.gauge || '26');
        if (shellPerFt != null) matPerFt = shellPerFt;
      } else if (shape === 'rect' && !isFlex && matPerFt === 0 && mOvrPre.materialCost == null) {
        const shellStr = rectDimSet ? rectDimSet.trueStr : (m.duct.dims || '');
        const shellPerFt = resolveRectDuctShellMatPerFt(shellStr, m.gauge || '26');
        if (shellPerFt != null) matPerFt = shellPerFt;
      }
      let shopPerFt = 0;
      if (shape === 'rect' && !isFlex && mOvrPre.materialCost == null) {
        const outerPerim = rectDimSet
          ? 2 * (rectDimSet.true.W + rectDimSet.true.H)
          : (() => {
            const p = parseRectDimsFromStr(m.duct.dims || '');
            return p ? 2 * (p.W + p.H) : 0;
          })();
        if (outerPerim > 0) shopPerFt = getRectDuctShopAdderPerLF(outerPerim, _priceBookCache);
      }
      let matCost = (matPerFt + linerPerFt + shopPerFt) * lengthFt;

      const ductKey = isFlex
        ? getFlexPriceBookKey(m.duct.flexColor, m.duct.dims).replace(/-\d+$/, '')
        : (shape === 'rect' ? 'duct-rect' : shape === 'oval' ? 'duct-oval' : 'duct-round');
      const sizeKey = isFlex
        ? getFlexPriceBookKey(m.duct.flexColor, m.duct.dims)
        : ductKey + '-' + pricingDimsStr;
      const rectPerimLaborKey = (shape === 'rect' && rectDimSet)
        ? getRectDuctPerimeterLaborKey(2 * (rectDimSet.internal.W + rectDimSet.internal.H))
        : null;
      const laborBreakdown = resolveDuctRunLaborBreakdown(rectPerimLaborKey, sizeKey, ductKey);

      const laborCatHrs = {};
      const laborCatCost = {};
      let assignedCat = 'unassigned';
      for (const catKey of DUCT_RUN_LABOR_CATEGORY_KEYS) {
        const cat = LABOR_CATEGORIES.find((c) => c.key === catKey);
        if (!cat) continue;
        const catHrs = (laborBreakdown[catKey] || 0) * lengthFt;
        laborCatHrs[catKey] = catHrs;
        laborCatCost[catKey] = catHrs * rate;
        if (catHrs > 0 && assignedCat === 'unassigned') assignedCat = cat.label;
      }
      // Total labor from breakdown; fall back to stored labHrsPerFt if breakdown is empty
      let laborHrs = DUCT_RUN_LABOR_CATEGORY_KEYS.reduce((s, k) => s + (laborCatHrs[k] || 0), 0);
      if (laborHrs === 0) {
        const labHrsPerFt = m.laborHrsPerFt || 0;
        laborHrs = labHrsPerFt * lengthFt;
        if (laborHrs > 0) {
          const fb = m.phase || 'rough';
          laborCatHrs[fb] = laborHrs;
          laborCatCost[fb] = laborHrs * rate;
          const co = LABOR_CATEGORIES.find(c => c.key === fb);
          assignedCat = co ? co.label : capitalize(fb);
        }
      }
      const laborCost = laborHrs * rate;

      // Store original calculated values before overrides
      const origLaborHrs = laborHrs, origMatCost = matCost;
      const origLaborCost = laborHrs * rate;
      const origTotal = matCost + origLaborCost;
      const origLaborCatHrs = { ...laborCatHrs };

      // Apply manual overrides if present
      const mOvr = m._overrides || {};
      if (mOvr.laborHrs != null) { laborHrs = mOvr.laborHrs; }
      if (mOvr.materialCost != null) { matCost = mOvr.materialCost; }
      // Apply individual labor category overrides back into the breakdown
      for (const cat of LABOR_CATEGORIES) {
        if (mOvr['laborCat_' + cat.key] != null) {
          laborCatHrs[cat.key] = mOvr['laborCat_' + cat.key];
          laborCatCost[cat.key] = mOvr['laborCat_' + cat.key] * rate;
        }
      }
      const finalLaborCost = laborHrs * rate;
      const finalTotal = (mOvr.totalCost != null) ? mOvr.totalCost : (matCost + finalLaborCost);
      const hasOverride = Object.keys(mOvr).length > 0;

      const flexLabel = isFlex ? ('Flex ' + capitalize(m.duct.flexColor || 'black')) : null;
      const sizeInternal = rectDimSet ? rectDimSet.internalStr : (m.duct.dims || '?');
      const sizeTrue = rectDimSet ? rectDimSet.trueStr : sizeInternal;
      rows.push({
        _itemType: isFlex ? 'Flex Duct' : 'Duct Run',
        _size: sizeInternal,
        _sizeInternal: sizeInternal,
        _sizeTrue: sizeTrue,
        _shape: flexLabel || capitalize(shape),
        _page: page, _drawingId: drawingId, _drawingName: drawingName,
        _lengthFt: lengthFt, _matCost: matCost, _laborHrs: laborHrs,
        _laborCost: finalLaborCost, _totalCost: finalTotal,
        _laborCatHrs: laborCatHrs, _laborCatCost: laborCatCost, _laborCatLabel: assignedCat,
        _hasOverride: hasOverride, _overrides: mOvr,
        _orig_laborHrs: origLaborHrs, _orig_materialCost: origMatCost,
        _orig_laborCost: origLaborCost, _orig_totalCost: origTotal, _orig_lengthFt: lengthFt,
        _orig_laborCatHrs: origLaborCatHrs,
        phase: m.phase || null, costGroup: m.costGroup || null, gauge: m.gauge || null,
        systemSymbol: m.systemSymbol || null,
        _sourceType: 'measurement', _sourceId: m.id,
        _lined: m.lined || false, _linerPerFt: linerPerFt, _shopPerFt: shopPerFt,
      });

      const insItem = {
        ...m,
        kind: 'duct',
        lengthFt,
        duct: m.duct,
      };
      if (rectDimSet && rectDimSet.hasLiner) {
        insItem.duct = { ...m.duct, dims: rectDimSet.trueStr };
      }
      addInsulationRows(rows, insItem, {
        page, drawingId, drawingName,
        sourceType: 'measurement',
        sourceId: m.id,
        phase: m.phase,
        costGroup: m.costGroup,
        gauge: m.gauge,
        systemSymbol: m.systemSymbol,
        insulationOverrides: pd.insulationOverrides || {},
        lined: !!(m.lined || (m.duct && m.duct.liner > 0)),
      }, labRate);

      const hangerShape = isFlex ? 'flex' : shape;
      const autoHanger = buildAutoHangerForMeasurement(m, lengthFt, hangerShape);
      if (autoHanger) {
        rows.push(buildHangerRow(autoHanger, page, drawingId, drawingName, labRate, 'auto'));
      }
      if (!persistedAutoCouplingSources.has(String(m.id))) {
        rows.push(...buildAutoCouplingRowsForMeasurement(m, page, drawingId, drawingName, labRate));
      }
      if (!persistedAutoCouplingSources.has(String(m.id))) {
        addConnectorRows(rows, {
          ...m,
          kind: 'duct',
          lengthFt,
          duct: getDuctWithPricingDims(m.duct, m.lined),
        }, {
          page, drawingId, drawingName,
          sourceType: 'measurement',
          sourceId: m.id,
          phase: m.phase,
          costGroup: m.costGroup,
          gauge: m.gauge,
          systemSymbol: m.systemSymbol,
          connectorOverrides: pd.connectorOverrides || {},
          lined: !!(m.lined || (m.duct && m.duct.liner > 0)),
        }, labRate);
      }
    }

    for (const f of (pd.fittings || [])) {
      // Canvas auto pipe elbows/tees are visual-only; cost from meas.pipeFittings (pipeDerived).
      // Snapped manual inserts also live on meas.pipeFittings — skip here to avoid double-count.
      if (f.autoPipeElbow || f.autoPipeTee) continue;
      if (f.pipeFitting && f.sourceMeasurementId != null) continue;

      // Fixture connections = predefined assemblies → explode to priced BOM parts
      if (f.type === 'fixture_connection' || f.fixtureConnection) {
        pushFixtureConnectionCompilerRows(f, {
          page, drawingId, drawingName, labRate, rows,
        });
        continue;
      }

      // Free-place manual pipe inserts (not snapped to a run)
      if (f.pipeFitting && (f.manualPipeInsert || f.manual)) {
        const material = normalizePipeMaterial(f.material || 'pvc');
        const pipeService = normalizePipeService(
          f.service || f.pipeService || (f.phase === 'lineset' ? 'lineset' : 'condensate')
        );
        const primaryCat = pipeServicePrimaryLaborCat(pipeService);
        const copperType = material === 'copper-hard'
          ? normalizePipeCopperType(f.copperType || 'type-l')
          : null;
        const laborFamily = pipeLaborFamily(material);
        const fitSize = f.sizeKey || f.sizeA || '?';
        const fitKey = pipeFittingPriceBookKey(material, f.type, fitSize, copperType);
        const familyFitKey = pipeFittingPriceBookKey(laborFamily, f.type, fitSize);
        const typeLFitKey = copperType === 'type-m'
          ? pipeFittingPriceBookKey(material, f.type, fitSize, 'type-l')
          : null;
        const baseFitKey = 'pipe-' + laborFamily + '-' + (f.type || '90el');
        let fitMat = f.materialCost != null
          ? f.materialCost
          : getPipeFittingCost(material, f.type, fitSize, _priceBookCache, copperType);
        let fitBd = getPriceBookLaborBreakdown(fitKey);
        if (Object.keys(fitBd).length === 0 && typeLFitKey) {
          fitBd = getPriceBookLaborBreakdown(typeLFitKey);
        }
        if (Object.keys(fitBd).length === 0) fitBd = getPriceBookLaborBreakdown(familyFitKey);
        if (Object.keys(fitBd).length === 0) fitBd = getPriceBookLaborBreakdown(baseFitKey);
        fitBd = remapPipeLaborBreakdownByService(fitBd, pipeService);
        const fitCatHrs = {};
        const fitCatCost = {};
        let fitAssigned = 'unassigned';
        for (const catKey of PIPE_RUN_LABOR_CATEGORY_KEYS) {
          const cat = LABOR_CATEGORIES.find((c) => c.key === catKey);
          if (!cat) continue;
          const catHrs = fitBd[catKey] || 0;
          fitCatHrs[catKey] = catHrs;
          fitCatCost[catKey] = catHrs * labRate;
          if (catHrs > 0 && fitAssigned === 'unassigned') fitAssigned = cat.label;
        }
        if ((fitCatHrs[primaryCat] || 0) > 0) {
          const pc = LABOR_CATEGORIES.find((c) => c.key === primaryCat);
          if (pc) fitAssigned = pc.label;
        }
        let fitLaborHrs = PIPE_RUN_LABOR_CATEGORY_KEYS.reduce((s, k) => s + (fitCatHrs[k] || 0), 0);
        const fitLaborCost = fitLaborHrs * labRate;
        const fitTotal = fitMat + fitLaborCost;
        let fitShape = pipeElbowLabel(f.type);
        if (copperType) fitShape += ' · ' + pipeCopperTypeLabel(copperType);
        rows.push({
          _itemType: 'Pipe Fitting',
          _size: fitSize ? String(fitSize) + (String(fitSize).endsWith('"') ? '' : '"') : '?',
          _sizeInternal: fitSize || '?',
          _sizeTrue: fitSize || '?',
          _shape: fitShape,
          _page: page, _drawingId: drawingId, _drawingName: drawingName,
          _lengthFt: 0, _matCost: fitMat, _laborHrs: fitLaborHrs,
          _laborCost: fitLaborCost, _totalCost: fitTotal,
          _laborCatHrs: fitCatHrs, _laborCatCost: fitCatCost, _laborCatLabel: fitAssigned,
          _hasOverride: false, _overrides: {},
          _orig_laborHrs: fitLaborHrs, _orig_materialCost: fitMat,
          _orig_laborCost: fitLaborCost, _orig_totalCost: fitTotal, _orig_lengthFt: 0,
          _orig_laborCatHrs: { ...fitCatHrs },
          phase: f.phase || pipeServicePhase(pipeService), costGroup: f.costGroup || null, gauge: null,
          systemSymbol: f.systemSymbol || null,
          _sourceType: 'fitting', _sourceId: f.id,
          _pipeCopperType: copperType,
          _pipeService: pipeService,
        });

        const jointApps = getPipeJointApplications(material, fitSize, f.type);
        for (const app of jointApps) {
          const remappedJoint = remapPipeLaborBreakdownByService(app.laborCatHrs || {}, pipeService);
          const jCatHrs = {};
          const jCatCost = {};
          let jAssigned = 'unassigned';
          for (const catKey of PIPE_RUN_LABOR_CATEGORY_KEYS) {
            const cat = LABOR_CATEGORIES.find((c) => c.key === catKey);
            if (!cat) continue;
            const catHrs = remappedJoint[catKey] || 0;
            jCatHrs[catKey] = catHrs;
            jCatCost[catKey] = catHrs * labRate;
            if (catHrs > 0 && jAssigned === 'unassigned') jAssigned = cat.label;
          }
          if ((jCatHrs[primaryCat] || 0) > 0) {
            const pc = LABOR_CATEGORIES.find((c) => c.key === primaryCat);
            if (pc) jAssigned = pc.label;
          }
          const jLaborHrs = PIPE_RUN_LABOR_CATEGORY_KEYS.reduce((s, k) => s + (jCatHrs[k] || 0), 0);
          const jLaborCost = jLaborHrs * labRate;
          const jMat = app.materialCost || 0;
          const jTotal = jMat + jLaborCost;
          rows.push({
            _itemType: 'Pipe Joint',
            _size: fitSize ? String(fitSize) + (String(fitSize).endsWith('"') ? '' : '"') : '?',
            _sizeInternal: fitSize || '?',
            _sizeTrue: fitSize || '?',
            _shape: `${app.systemLabel || app.system} · ${app.label} (${app.sockets} sock.)`,
            _page: page, _drawingId: drawingId, _drawingName: drawingName,
            _lengthFt: 0, _matCost: jMat, _laborHrs: jLaborHrs,
            _laborCost: jLaborCost, _totalCost: jTotal,
            _laborCatHrs: jCatHrs, _laborCatCost: jCatCost, _laborCatLabel: jAssigned,
            _hasOverride: false, _overrides: {},
            _orig_laborHrs: jLaborHrs, _orig_materialCost: jMat,
            _orig_laborCost: jLaborCost, _orig_totalCost: jTotal, _orig_lengthFt: 0,
            _orig_laborCatHrs: { ...jCatHrs },
            phase: f.phase || pipeServicePhase(pipeService),
            costGroup: f.costGroup || 'pipe-joints', gauge: null,
            systemSymbol: f.systemSymbol || null,
            _sourceType: 'pipeJoint', _sourceId: `fit:${f.id}:${app.key}`,
            _pipeJointKey: app.key,
            _pipeJointSystem: app.system,
            _pipeService: pipeService,
          });
        }
        continue;
      }

      if (f.pipeFitting) continue;

      const rate = f.laborRate || labRate;

      // ── HVAC component labor assignment ──────────────────────────────
      if (f.type === 'hvac_component') {
        let hvacLabor = _resolveHvacLabor(f, rows, labRate);
        const laborCatHrs = {};
        const laborCatCost = {};
        let assignedCat = 'unassigned';
        let laborHrs = 0;
        for (const cat of LABOR_CATEGORIES) {
          const ch = hvacLabor[cat.key] || 0;
          laborCatHrs[cat.key] = ch;
          laborCatCost[cat.key] = ch * rate;
          laborHrs += ch;
          if (ch > 0 && assignedCat === 'unassigned') assignedCat = cat.label;
        }
        let matCost = f.materialCost || 0;
        const origFLabHrs = laborHrs, origFMatCost = matCost;
        const origFLabCost = laborHrs * rate;
        const origFTotal = matCost + origFLabCost;
        const origFLabCatHrs = { ...laborCatHrs };
        const fOvr = f._overrides || {};
        if (fOvr.laborHrs != null) laborHrs = fOvr.laborHrs;
        if (fOvr.materialCost != null) matCost = fOvr.materialCost;
        for (const cat of LABOR_CATEGORIES) {
          if (fOvr['laborCat_' + cat.key] != null) {
            laborCatHrs[cat.key] = fOvr['laborCat_' + cat.key];
            laborCatCost[cat.key] = fOvr['laborCat_' + cat.key] * rate;
          }
        }
        const laborCost = laborHrs * rate;
        const fTotal = (fOvr.totalCost != null) ? fOvr.totalCost : (matCost + laborCost);
        const fHasOvr = Object.keys(fOvr).length > 0;
        rows.push({
          _itemType: f.hvacType || f.hvacTag || 'HVAC Component',
          _size: f.sizeA + (f.sizeB ? '×' + f.sizeB : ''), _shape: capitalize(f.hvacCategory || 'equipment'),
          _page: page, _drawingId: drawingId, _drawingName: drawingName,
          _lengthFt: 0, _matCost: matCost, _laborHrs: laborHrs,
          _laborCost: laborCost, _totalCost: fTotal,
          _laborCatHrs: laborCatHrs, _laborCatCost: laborCatCost, _laborCatLabel: assignedCat,
          _hasOverride: fHasOvr, _overrides: fOvr,
          _orig_laborHrs: origFLabHrs, _orig_materialCost: origFMatCost,
          _orig_laborCost: origFLabCost, _orig_totalCost: origFTotal, _orig_lengthFt: 0,
          _orig_laborCatHrs: origFLabCatHrs,
          phase: f.phase || null, costGroup: f.costGroup || null, gauge: f.gauge || null,
          systemSymbol: f.systemSymbol || f.hvacTag || null,
          _sourceType: 'fitting', _sourceId: f.id,
        });
        continue;
      }

      const shape = inferFittingShape(f);
      const { linerIn: fitLinerIn, lined: fitLined } = resolveFittingLinerFromMeasurement(f, measById);
      const fitDimSet = (shape === 'rect' && f.sizeA)
        ? resolveRectFittingDimensionSetFromSizes(f.sizeA, f.sizeB, fitLinerIn, fitLined || fitLinerIn > 0)
        : null;

      if (isAutoRectSlipDriveSectionJoint(f)) {
        const connectorFit = fitDimSet ? getFittingWithConnectorDims(f, fitDimSet) : f;
        addConnectorRows(rows, {
          ...connectorFit,
          kind: 'fitting',
          shape: shape === 'round' && f.roundType === 'spiral' ? 'spiral' : shape,
        }, {
          page, drawingId, drawingName,
          sourceType: 'fitting',
          sourceId: f.id,
          parentMeasurementId: f.sourceMeasurementId || null,
          phase: f.phase,
          costGroup: f.costGroup,
          gauge: f.gauge,
          systemSymbol: f.systemSymbol,
          connectorOverrides: pd.connectorOverrides || {},
          lined: !!(fitLined || f.lined),
        }, labRate);
        continue;
      }

      const prefix = shape === 'rect' ? 'rect' : (f.roundType || 'spiral');
      // rectTap already has 'rect' prefix baked in — don't double-prefix
      const baseKey = f.type === 'rectTap' ? 'rectTap' : prefix + '-' + f.type;
      // Boot uses WxH key; other fittings use single size
      const sizeKey = (f.type === 'boot' && f.sizeA && f.sizeB)
        ? baseKey + '-' + f.sizeA + 'x' + f.sizeB
        : baseKey + '-' + (f.sizeA || '');

      const fOvrPreMat = f._overrides || {};
      let sqwingVaneDetail = null;
      const sqwingReprice = f.type === 'sqwing' && shape === 'rect' && fOvrPreMat.materialCost == null;

      // Material cost: use stored value, or look up from price book/defaults
      let matCost = sqwingReprice ? 0 : (f.materialCost || 0);
      if (sqwingReprice) {
        matCost = calcRectFittingMaterialCost({
          baseKey,
          gauge: f.gauge || '26',
          sizeA: f.sizeA,
          sizeB: f.sizeB,
          fitDimSet,
          fitLinerIn,
          fitLined,
          fitting: f,
        });
        const vaneAsm = rollupSqwingTurningVanes(f, shape, fitDimSet);
        matCost += vaneAsm.materialCost || 0;
        sqwingVaneDetail = vaneAsm.detailLabel;
      } else if (!matCost) {
        const gauge = f.gauge || '26';
        const resolved = _resolvePbMaterialCost([sizeKey, sizeKey + '-g' + gauge], null);
        if (resolved != null) matCost = resolved;
      }
      if (!sqwingReprice && !matCost && SNAPLOCK_DEFAULTS[sizeKey] && SNAPLOCK_DEFAULTS[sizeKey]['26'] != null) {
        matCost = SNAPLOCK_DEFAULTS[sizeKey]['26'];
      }
      if (!sqwingReprice && !matCost && SPIRAL_DEFAULTS[sizeKey] && SPIRAL_DEFAULTS[sizeKey]['26'] != null) {
        matCost = SPIRAL_DEFAULTS[sizeKey]['26'];
      }
      // Saddle tap fallback: check spiral and snaplock tap defaults
      if (!sqwingReprice && !matCost && SPIRAL_TAP_DEFAULTS[sizeKey] && SPIRAL_TAP_DEFAULTS[sizeKey]['26'] != null) {
        matCost = SPIRAL_TAP_DEFAULTS[sizeKey]['26'];
      }
      if (!sqwingReprice && !matCost && SNAPLOCK_TAP_DEFAULTS[sizeKey] && SNAPLOCK_TAP_DEFAULTS[sizeKey]['26'] != null) {
        matCost = SNAPLOCK_TAP_DEFAULTS[sizeKey]['26'];
      }
      // Plenum: flat pricing, no size dependency
      if (!sqwingReprice && !matCost && baseKey === 'rect-plenum') {
        matCost = _resolvePbMaterialCost(['rect-plenum'], RECT_PLENUM_DEFAULT) || 0;
      }
      // Rect flex connector fallback: flat pricing from defaults by min-width class
      // Flex connectors are sized to the internal duct opening, not the outer shell
      if (!sqwingReprice && !matCost && shape === 'rect' && baseKey === 'rect-flex-conn') {
        const mainDims = fitDimSet ? fitDimSet.mainInternal : parseRectDims(f.sizeA);
        if (mainDims) {
          const mwMax = findFlexConnMinWidthClass(mainDims.W, mainDims.H);
          const mwKeyG = baseKey + '-mw' + mwMax + '-g' + (f.gauge || '26');
          const mwKey  = baseKey + '-mw' + mwMax;
          const legacyKey = baseKey + '-mw' + normalizeFlexConnMinWidthKey(mwMax);
          const flexResolved = _resolvePbMaterialCost(
            [mwKeyG, mwKey, legacyKey],
            RECT_FLEX_CONN_DEFAULTS[mwMax] ?? RECT_FLEX_CONN_DEFAULTS[normalizeFlexConnMinWidthKey(mwMax)] ?? null
          );
          if (flexResolved != null) matCost = flexResolved;
        }
      }
      // Rect fitting fallback: min-width-class price book override → SA-based auto-calc
      if (!sqwingReprice && !matCost && shape === 'rect' && RECT_FITTING_SA[baseKey]) {
        matCost = calcRectFittingMaterialCost({
          baseKey,
          gauge: f.gauge || '26',
          sizeA: f.sizeA,
          sizeB: f.sizeB,
          fitDimSet,
          fitLinerIn,
          fitLined,
          fitting: f,
        });
      }
      // Labor: try size-specific key, then base key, then mw-class key for rect
      let bd = getPriceBookLaborBreakdown(sizeKey);
      if (Object.keys(bd).length === 0) bd = getPriceBookLaborBreakdown(baseKey);
      if (Object.keys(bd).length === 0 && shape === 'rect') {
        const mainDims = baseKey === 'rect-flex-conn' && fitDimSet
          ? fitDimSet.mainInternal
          : resolveRectMainDims(f.sizeA, fitDimSet);
        if (mainDims) {
          const mwMax = baseKey === 'rect-flex-conn'
            ? findFlexConnMinWidthClass(mainDims.W, mainDims.H)
            : findMinWidthClass(mainDims.W, mainDims.H);
          bd = getPriceBookLaborBreakdown(baseKey + '-mw' + mwMax);
          if (Object.keys(bd).length === 0 && baseKey === 'rect-flex-conn') {
            bd = getPriceBookLaborBreakdown(baseKey + '-mw' + normalizeFlexConnMinWidthKey(mwMax));
          }
        }
      }

      const laborCatHrs = {};
      const laborCatCost = {};
      let assignedCat = 'unassigned';
      const fitLaborKeys = getFittingSheetMetalLaborCategoryKeys(baseKey);
      for (const cat of LABOR_CATEGORIES) {
        const ch = fitLaborKeys.includes(cat.key) ? (bd[cat.key] || 0) : 0;
        laborCatHrs[cat.key] = ch;
        laborCatCost[cat.key] = ch * rate;
        if (ch > 0 && assignedCat === 'unassigned') assignedCat = cat.label;
      }
      // Total labor from breakdown; fall back to stored f.laborHrs if breakdown empty
      let laborHrs = sumFittingLaborHrs(laborCatHrs, baseKey);
      if (laborHrs === 0 && !sqwingReprice) {
        laborHrs = f.laborHrs || 0;
        if (laborHrs > 0) {
          const fb = f.phase || 'rough';
          laborCatHrs[fb] = laborHrs;
          laborCatCost[fb] = laborHrs * rate;
          const co = LABOR_CATEGORIES.find(c => c.key === fb);
          assignedCat = co ? co.label : capitalize(fb);
        }
      }
      // Store originals before overrides
      const origFLabHrs = laborHrs, origFMatCost = matCost;
      const origFLabCost = laborHrs * rate;
      const origFTotal = matCost + origFLabCost;
      const origFLabCatHrs = { ...laborCatHrs };

      // Apply manual overrides
      const fOvr = f._overrides || {};
      if (fOvr.laborHrs != null) laborHrs = fOvr.laborHrs;
      if (fOvr.materialCost != null) matCost = fOvr.materialCost;
      // Apply individual labor category overrides back into the breakdown
      for (const cat of LABOR_CATEGORIES) {
        if (fOvr['laborCat_' + cat.key] != null) {
          laborCatHrs[cat.key] = fOvr['laborCat_' + cat.key];
          laborCatCost[cat.key] = fOvr['laborCat_' + cat.key] * rate;
        }
      }
      const laborCost = laborHrs * rate;
      const fTotal = (fOvr.totalCost != null) ? fOvr.totalCost : (matCost + laborCost);
      const fHasOvr = Object.keys(fOvr).length > 0;

      let fitSizeInternal = fitDimSet
        ? fitDimSet.internalStr
        : (f.sizeA + (f.sizeB ? '×' + f.sizeB : ''));
      let fitSizeTrue = fitDimSet ? fitDimSet.trueStr : fitSizeInternal;
      if (isRectSlipDriveJointItem(f)) {
        const jointDisplay = getRectJointCompilerDisplaySizes(
          f.sizeA, f.sizeB, fitLinerIn, fitLined || fitLinerIn > 0
        );
        fitSizeInternal = jointDisplay.sizeInternal;
        fitSizeTrue = jointDisplay.sizeTrue;
      }
      rows.push({
        _itemType: FITTING_NAMES[f.type] || f.type,
        _size: fitSizeInternal + (sqwingVaneDetail ? ' · ' + sqwingVaneDetail : ''),
        _sizeInternal: fitSizeInternal,
        _sizeTrue: fitSizeTrue,
        _shape: capitalize(shape),
        _page: page, _drawingId: drawingId, _drawingName: drawingName,
        _lengthFt: 0, _matCost: matCost, _laborHrs: laborHrs,
        _laborCost: laborCost, _totalCost: fTotal,
        _laborCatHrs: laborCatHrs, _laborCatCost: laborCatCost, _laborCatLabel: assignedCat,
        _hasOverride: fHasOvr, _overrides: fOvr,
        _orig_laborHrs: origFLabHrs, _orig_materialCost: origFMatCost,
        _orig_laborCost: origFLabCost, _orig_totalCost: origFTotal, _orig_lengthFt: 0,
        _orig_laborCatHrs: origFLabCatHrs,
        phase: f.phase || null, costGroup: f.costGroup || null, gauge: f.gauge || null,
        systemSymbol: f.systemSymbol || null,
        _sourceType: 'fitting', _sourceId: f.id,
        _lined: fitLined || !!f.lined,
        _vaneDetail: sqwingVaneDetail,
      });
      const connectorFit = (shape === 'rect' || shape === 'oval') && fitDimSet
        ? getFittingWithConnectorDims(f, fitDimSet)
        : f;
      addConnectorRows(rows, {
        ...connectorFit,
        kind: 'fitting',
        shape: shape === 'round' && f.roundType === 'spiral' ? 'spiral' : shape,
      }, {
        page, drawingId, drawingName,
        sourceType: 'fitting',
        sourceId: f.id,
        parentMeasurementId: f.sourceMeasurementId || null,
        phase: f.phase,
        costGroup: f.costGroup,
        gauge: f.gauge,
        systemSymbol: f.systemSymbol,
        connectorOverrides: pd.connectorOverrides || {},
        lined: !!(fitLined || f.lined),
      }, labRate);

      if (f.externalInsulation && f.externalInsulation.enabled !== false) {
        const insBasis = resolveFittingInsulationBasis(f, {
          shape,
          baseKey,
          fitDimSet,
          externalInsulation: f.externalInsulation,
        });
        if (insBasis) {
          addInsulationRows(rows, {
            ...f,
            kind: 'fitting',
            shape: insBasis.shape,
            sizeA: insBasis.sizeA,
            sizeB: insBasis.sizeB,
          }, {
            page, drawingId, drawingName,
            sourceType: 'fitting',
            sourceId: f.id,
            phase: f.phase,
            costGroup: f.costGroup || 'insulation',
            gauge: f.gauge,
            systemSymbol: f.systemSymbol,
            insulationOverrides: pd.insulationOverrides || {},
            lined: !!(fitLined || f.lined),
          }, labRate, {
            shape: insBasis.shape,
            externalInsulation: insBasis.externalInsulation,
            surfaceAreaSf: insBasis.surfaceAreaSf,
            perimeterFt: insBasis.perimeterFt,
          });
        }
      }
    }

    for (const h of (pd.hangers || [])) {
      if (!h.hangerKey) continue;
      rows.push(buildHangerRow(h, page, drawingId, drawingName, labRate, 'manual'));
    }

    for (const s of (pd.stacks || [])) {
      for (const it of (s.items || [])) {
        const shape = it.shape || 'round';
        const stRoundType = shape === 'round' ? (it.roundType || 'spiral') : null;
        const ec = {}; for (const c of LABOR_CATEGORIES) ec[c.key] = 0;
        let stMatCost = 0;
        let stLengthFt = 0;
        const stGauge = it.gauge || '26';
        const stIsDuct = it.type === 'ductrun' || it.type === 'flexrun';
        const stIsFlex = it.type === 'flexrun';
        let stLinerPerFt = 0;
        const stFitLinerIn = parseFittingLinerIn(it);
        const stFitLined = !!(it.lined || stFitLinerIn > 0);
        const stRectDimSet = (stIsDuct && shape === 'rect' && it.sizeA && it.sizeB)
          ? resolveRectDuctDimensionSetFromSizes(it.sizeA, it.sizeB, stFitLinerIn, stFitLined)
          : null;
        const stFitDimSet = (!stIsDuct && (shape === 'rect' || shape === 'oval') && it.sizeA)
          ? resolveRectFittingDimensionSetFromSizes(
              it.sizeA,
              it.type === 'plenum' ? '' : it.sizeB,
              stFitLinerIn,
              stFitLined,
            )
          : null;
        const stOvrPre = it._overrides || {};
        const stSqwingReprice = !stIsDuct && it.type === 'sqwing' && shape === 'rect' && stOvrPre.materialCost == null;
        let stSqwingVaneDetail = null;

        if (stIsDuct) {
          // Vertical duct run: parse rise/drop as length
          const rd = it.riseDrop ? parseFloat(String(it.riseDrop).replace(/[^\d.]/g, '')) : 0;
          stLengthFt = rd || 0;
          if (stLengthFt > 0) {
            const isRect = shape === 'rect' || shape === 'oval';
            if (isRect && it.sizeA && it.sizeB) {
              const outerW = stRectDimSet ? stRectDimSet.true.W : (parseFloat(it.sizeA) || 24);
              const outerH = stRectDimSet ? stRectDimSet.true.H : (parseFloat(it.sizeB) || 12);
              const innerW = stRectDimSet ? stRectDimSet.internal.W : outerW;
              const innerH = stRectDimSet ? stRectDimSet.internal.H : outerH;
              const perimOuter = 2 * (outerW + outerH);
              const wPerLF = (perimOuter / 12) * getGaugeWeightPerSF(stGauge);
              stMatCost = wPerLF * (getCompilerShopSettings().sheetMetalPricePerLb || 0) * stLengthFt;
              // Liner: internal surface
              if (it.lined || stFitLinerIn > 0) {
                const _lo = getLinerOptionByThickness(stFitLinerIn);
                const _lsf = _lo ? getLinerMaterialCostPerSF(_lo.key, _priceBookCache) : 0;
                stLinerPerFt = rectPerimeterFt(innerW, innerH) * _lsf;
                if (_lsf > 0) stMatCost += stLinerPerFt * stLengthFt;
              }
              const shopPerFt = getRectDuctShopAdderPerLF(perimOuter, _priceBookCache);
              if (shopPerFt > 0) stMatCost += shopPerFt * stLengthFt;
            } else if (stIsFlex) {
              const perFt = getFlexMaterialCostPerFt(it.flexColor, it.sizeA, _priceBookCache);
              stMatCost = perFt * stLengthFt;
            } else {
              // Round duct
              const dia = parseFloat(it.sizeA) || 14;
              const sizeKey = (stRoundType === 'snaplock' ? 'duct-snaplock' : 'duct-spiral') + '-' + Math.round(dia);
              const perFt = _resolvePbMaterialCost(
                [sizeKey + '-g' + stGauge, sizeKey],
                (SPIRAL_DEFAULTS[sizeKey] && SPIRAL_DEFAULTS[sizeKey][stGauge] != null) ? SPIRAL_DEFAULTS[sizeKey][stGauge]
                  : (SNAPLOCK_DEFAULTS[sizeKey] && SNAPLOCK_DEFAULTS[sizeKey][stGauge] != null) ? SNAPLOCK_DEFAULTS[sizeKey][stGauge] : null
              );
              if (perFt != null) stMatCost = perFt * stLengthFt;
            }
          }
        } else {
          // Stack fitting: same pricing logic as canvas fittings
          const prefix = shape === 'rect' ? 'rect' : (stRoundType || 'spiral');
          const stBaseKey = it.type === 'rectTap' ? 'rectTap' : prefix + '-' + it.type;

          if (shape === 'rect' && stBaseKey === 'rect-plenum') {
            stMatCost = _resolvePbMaterialCost(['rect-plenum'], RECT_PLENUM_DEFAULT) || 0;
          } else if (shape === 'rect' && stBaseKey === 'rect-flex-conn') {
            const mainDims = stFitDimSet ? stFitDimSet.mainInternal : parseRectDims(it.sizeA);
            if (mainDims) {
              const mw = findFlexConnMinWidthClass(mainDims.W, mainDims.H);
              const mwKeys = [stBaseKey + '-mw' + mw + '-g' + stGauge, stBaseKey + '-mw' + mw, stBaseKey + '-mw' + normalizeFlexConnMinWidthKey(mw)];
              stMatCost = _resolvePbMaterialCost(mwKeys, RECT_FLEX_CONN_DEFAULTS[mw] || RECT_FLEX_CONN_DEFAULTS[normalizeFlexConnMinWidthKey(mw)] || 0) || 0;
            }
          } else if (shape === 'rect' && RECT_FITTING_SA[stBaseKey] && !stSqwingReprice) {
            stMatCost = calcRectFittingMaterialCost({
              baseKey: stBaseKey,
              gauge: stGauge,
              sizeA: it.sizeA,
              sizeB: it.type === 'plenum' ? '' : it.sizeB,
              fitDimSet: stFitDimSet,
              fitLinerIn: stFitLinerIn,
              fitLined: stFitLined,
              fitting: it,
            });
          } else if (shape === 'round') {
            // Round fitting: check Price Book → spiral/snaplock defaults
            const sizeKey = stBaseKey + '-' + (it.sizeA || '');
            const stResolved = _resolvePbMaterialCost(
              [sizeKey + '-g' + stGauge, sizeKey],
              (SPIRAL_DEFAULTS[sizeKey] && SPIRAL_DEFAULTS[sizeKey][stGauge] != null) ? SPIRAL_DEFAULTS[sizeKey][stGauge]
                : (SNAPLOCK_DEFAULTS[sizeKey] && SNAPLOCK_DEFAULTS[sizeKey][stGauge] != null) ? SNAPLOCK_DEFAULTS[sizeKey][stGauge] : null
            );
            if (stResolved != null) stMatCost = stResolved;
          }
        }

        if (stSqwingReprice) {
          const stBaseKeySq = it.type === 'rectTap' ? 'rectTap' : (shape === 'rect' ? 'rect' : (stRoundType || 'spiral')) + '-' + it.type;
          stMatCost = calcRectFittingMaterialCost({
            baseKey: stBaseKeySq,
            gauge: stGauge,
            sizeA: it.sizeA,
            sizeB: it.type === 'plenum' ? '' : it.sizeB,
            fitDimSet: stFitDimSet,
            fitLinerIn: stFitLinerIn,
            fitLined: stFitLined,
            fitting: it,
          });
          const stVaneAsm = rollupSqwingTurningVanes(it, shape, stFitDimSet);
          stMatCost += stVaneAsm.materialCost || 0;
          stSqwingVaneDetail = stVaneAsm.detailLabel;
        }

        // Stack item labor: build key for all item types
        const stLabBaseKey = stIsDuct
          ? (stIsFlex ? getFlexPriceBookKey(it.flexColor, it.sizeA).replace(/-\d+$/, '') : (shape === 'rect' ? 'duct-rect' : shape === 'oval' ? 'duct-oval' : 'duct-round'))
          : (it.type === 'rectTap' ? 'rectTap' : (shape === 'rect' ? 'rect' : (stRoundType || 'spiral')) + '-' + it.type);
        const stPricingDimsRaw = stRectDimSet
          ? (stRectDimSet.hasLiner ? stRectDimSet.trueStr : stRectDimSet.internalStr)
          : (stFitDimSet
            ? (stFitDimSet.hasLiner ? stFitDimSet.trueStr : stFitDimSet.internalStr)
            : (it.sizeB ? it.sizeA + 'x' + it.sizeB : (it.sizeA || '')));
        const stPricingDims = String(stPricingDimsRaw).replace(/\u00d7/g, 'x');
        const stUsePricingDims = (stIsDuct && shape === 'rect') || (stFitDimSet && shape === 'rect');
        const stSizeKey = stIsFlex
          ? getFlexPriceBookKey(it.flexColor, it.sizeA)
          : ((it.type === 'boot' && it.sizeA && it.sizeB)
            ? stLabBaseKey + '-' + it.sizeA + 'x' + it.sizeB
            : stLabBaseKey + '-' + (stUsePricingDims ? stPricingDims : (it.sizeA || '')));
        let stBd;
        if (stIsDuct) {
          const stRectPerimLaborKey = (shape === 'rect' && stRectDimSet)
            ? getRectDuctPerimeterLaborKey(2 * (stRectDimSet.internal.W + stRectDimSet.internal.H))
            : null;
          stBd = resolveDuctRunLaborBreakdown(stRectPerimLaborKey, stSizeKey, stLabBaseKey);
        } else {
          stBd = getPriceBookLaborBreakdown(stSizeKey);
          if (Object.keys(stBd).length === 0) stBd = getPriceBookLaborBreakdown(stLabBaseKey);
        }
        if (Object.keys(stBd).length === 0 && shape === 'rect') {
          const stMainDims = stLabBaseKey === 'rect-flex-conn' && stFitDimSet
            ? stFitDimSet.mainInternal
            : resolveRectMainDims(it.sizeA, stFitDimSet);
          if (stMainDims) {
            const stMw = stLabBaseKey === 'rect-flex-conn'
              ? findFlexConnMinWidthClass(stMainDims.W, stMainDims.H)
              : findMinWidthClass(stMainDims.W, stMainDims.H);
            stBd = getPriceBookLaborBreakdown(stLabBaseKey + '-mw' + stMw);
            if (Object.keys(stBd).length === 0 && stLabBaseKey === 'rect-flex-conn') {
              stBd = getPriceBookLaborBreakdown(stLabBaseKey + '-mw' + normalizeFlexConnMinWidthKey(stMw));
            }
          }
        }
        const stLabCatHrs = {};
        const stLabCatCost = {};
        let stLabCat = 'unassigned';
        const stLaborCats = stIsDuct
          ? DUCT_RUN_LABOR_CATEGORY_KEYS.map((k) => LABOR_CATEGORIES.find((c) => c.key === k)).filter(Boolean)
          : getFittingSheetMetalLaborCategoryKeys(stLabBaseKey).map((k) => LABOR_CATEGORIES.find((c) => c.key === k)).filter(Boolean);
        for (const cat of stLaborCats) {
          const ch = stBd[cat.key] || 0;
          const mult = stIsDuct ? stLengthFt : 1;
          stLabCatHrs[cat.key] = ch * mult;
          stLabCatCost[cat.key] = ch * mult * labRate;
          if (ch > 0 && stLabCat === 'unassigned') stLabCat = cat.label;
        }
        let stLabHrs = stIsDuct
          ? Object.values(stLabCatHrs).reduce((s, v) => s + v, 0)
          : sumFittingLaborHrs(stLabCatHrs, stLabBaseKey);
        if (stLabHrs === 0 && !stSqwingReprice && it.laborHrsPerFt && stIsDuct) {
          stLabHrs = it.laborHrsPerFt * stLengthFt;
          stLabCatHrs.rough = stLabHrs;
          stLabCatCost.rough = stLabHrs * labRate;
          stLabCat = 'Rough';
        } else if (stLabHrs === 0 && !stSqwingReprice && it.laborHrs && !stIsDuct) {
          stLabHrs = it.laborHrs;
          stLabCatHrs.rough = stLabHrs;
          stLabCatCost.rough = stLabHrs * labRate;
          stLabCat = 'Rough';
        }
        const stOrigLengthFt = stLengthFt;
        const stOrigLabHrs = stLabHrs;
        const stOrigMatCost = stMatCost;
        const stOrigLabCost = stLabHrs * labRate;
        const stOrigTotal = stMatCost + stOrigLabCost;
        const stOrigLabCatHrs = { ...stLabCatHrs };
        const stOvr = it._overrides || {};
        if (stOvr.lengthFt != null) stLengthFt = stOvr.lengthFt;
        if (stOvr.laborHrs != null) stLabHrs = stOvr.laborHrs;
        if (stOvr.materialCost != null) stMatCost = stOvr.materialCost;
        for (const cat of LABOR_CATEGORIES) {
          if (stOvr['laborCat_' + cat.key] != null) {
            stLabCatHrs[cat.key] = stOvr['laborCat_' + cat.key];
            stLabCatCost[cat.key] = stOvr['laborCat_' + cat.key] * labRate;
          }
        }
        const stLabCost = stLabHrs * labRate;
        const stTotalCost = (stOvr.totalCost != null) ? stOvr.totalCost : (stMatCost + stLabCost);
        const stHasOvr = Object.keys(stOvr).length > 0;
        const stFlexLabel = stIsFlex ? ('Flex ' + capitalize(it.flexColor || 'black')) : null;
        const stDuctShapeLabel = stIsFlex ? stFlexLabel : (shape === 'round' && stRoundType === 'spiral' ? 'Spiral' : capitalize(shape));

        const stSizeInternal = stRectDimSet
          ? stRectDimSet.internalStr
          : (stFitDimSet ? stFitDimSet.internalStr : (it.sizeA + (it.sizeB ? 'x' + it.sizeB : '')));
        const stSizeTrue = stRectDimSet
          ? stRectDimSet.trueStr
          : (stFitDimSet ? stFitDimSet.trueStr : stSizeInternal);
        rows.push({
          _itemType: stIsDuct ? (stIsFlex ? 'Flex Duct' : 'Duct Run') : (FITTING_NAMES[it.type] || it.type),
          _size: stSizeInternal + (stSqwingVaneDetail ? ' · ' + stSqwingVaneDetail : ''),
          _sizeInternal: stSizeInternal,
          _sizeTrue: stSizeTrue,
          _shape: stIsDuct ? stDuctShapeLabel : capitalize(shape),
          _page: page, _drawingId: drawingId, _drawingName: drawingName,
          _lengthFt: stLengthFt, _matCost: stMatCost, _laborHrs: stLabHrs, _laborCost: stLabCost, _totalCost: stTotalCost,
          _laborCatHrs: stLabCatHrs, _laborCatCost: stLabCatCost, _laborCatLabel: stLabCat,
          _hasOverride: stHasOvr, _overrides: stOvr,
          _orig_laborHrs: stOrigLabHrs, _orig_materialCost: stOrigMatCost,
          _orig_laborCost: stOrigLabCost, _orig_totalCost: stOrigTotal, _orig_lengthFt: stOrigLengthFt,
          _orig_laborCatHrs: stOrigLabCatHrs,
          phase: it.phase || null, costGroup: it.costGroup || null, gauge: stGauge,
          systemSymbol: it.systemSymbol || null,
          _sourceType: 'stack', _sourceId: it.id, _sourceStackId: s.id,
          _lined: stIsDuct
            ? !!(it.lined || (it.liner > 0) || (stRectDimSet && stRectDimSet.hasLiner))
            : stFitLined,
          _linerPerFt: stLinerPerFt,
          _vaneDetail: stSqwingVaneDetail,
        });
        const connectorShape = stIsDuct
          ? (stIsFlex ? 'flex' : (shape === 'round' && stRoundType === 'spiral' ? 'spiral' : shape))
          : (shape === 'round' && stRoundType === 'spiral' ? 'spiral' : shape);
        let connectorItem;
        if (stIsDuct) {
          const stRectDs = (shape === 'rect' || shape === 'oval') && it.sizeA
            ? resolveRectDuctDimensionSet(
                { type: shape, dims: it.sizeA + (it.sizeB ? 'x' + it.sizeB : '') },
                it.lined || (it.liner > 0),
              )
            : null;
          const ductDims = stRectDs && stRectDs.hasLiner
            ? stRectDs.trueStr
            : (shape === 'rect' || shape === 'oval' ? (it.sizeA + (it.sizeB ? 'x' + it.sizeB : '')) : it.sizeA);
          connectorItem = {
            ...it,
            kind: 'duct',
            duct: { type: connectorShape, shape: connectorShape, dims: ductDims },
            lengthFt: stLengthFt,
          };
        } else {
          const stFitDimSet = (shape === 'rect' || shape === 'oval') && it.sizeA
            ? resolveRectFittingDimensionSetFromSizes(
                it.sizeA,
                it.type === 'plenum' ? '' : it.sizeB,
                stFitLinerIn,
                it.lined || stFitLinerIn > 0,
              )
            : null;
          connectorItem = getFittingWithConnectorDims(
            { ...it, kind: 'fitting', shape: connectorShape, roundType: stRoundType },
            stFitDimSet,
          );
        }
        const stConnectorLined = stIsDuct
          ? !!(it.lined || (it.liner > 0) || (stRectDimSet && stRectDimSet.hasLiner))
          : stFitLined;
        addConnectorRows(rows, connectorItem, {
          page, drawingId, drawingName,
          sourceType: 'stack',
          sourceId: it.id,
          sourceStackId: s.id,
          phase: it.phase,
          costGroup: it.costGroup,
          gauge: stGauge,
          systemSymbol: it.systemSymbol,
          connectorOverrides: pd.connectorOverrides || {},
          lined: stConnectorLined,
        }, labRate);
      }
    }
  }
  return rows;
}

function capitalize(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

// ── Grouping engine ───────────────────────────────────────────────────

function buildGroupTree(rows, groupKeys) {
  if (groupKeys.length === 0) return { _rows: rows, _children: null };
  const dims = groupKeys.map(k => GROUP_DIMENSIONS.find(d => d.key === k)).filter(Boolean);
  return _groupRecursive(rows, dims, 0, '');
}

function _groupRecursive(rows, dims, depth, pathPrefix) {
  if (depth >= dims.length) return { _rows: rows, _children: null };
  const dim = dims[depth];
  const buckets = {};
  for (const r of rows) { const v = dim.extract(r); if (!buckets[v]) buckets[v] = []; buckets[v].push(r); }
  const keys = Object.keys(buckets).sort((a, b) => {
    const na = parseFloat(a), nb = parseFloat(b);
    if (!isNaN(na) && !isNaN(nb)) return na - nb;
    return a.localeCompare(b);
  });
  const children = [];
  for (const k of keys) {
    const path = pathPrefix ? pathPrefix + '|' + k : k;
    children.push({ label: k, path, _rows: buckets[k], _children: _groupRecursive(buckets[k], dims, depth + 1, path) });
  }
  return { _rows: rows, _children: children };
}

// ── Filtering ──────────────────────────────────────────────────────

function getUniqueValues(rows, dimKey) {
  const dim = GROUP_DIMENSIONS.find(d => d.key === dimKey);
  if (!dim) return [];
  const vals = new Set();
  for (const r of rows) vals.add(dim.extract(r));
  return [...vals].sort((a, b) => {
    const na = parseFloat(a), nb = parseFloat(b);
    if (!isNaN(na) && !isNaN(nb)) return na - nb;
    return String(a).localeCompare(String(b));
  });
}

function applyFilters(rows) {
  const activeFilterKeys = Object.keys(_filters);
  if (activeFilterKeys.length === 0) return rows;
  return rows.filter(r => {
    for (const key of activeFilterKeys) {
      const allowed = _filters[key];
      if (!allowed || allowed.size === 0) continue;
      const dim = GROUP_DIMENSIONS.find(d => d.key === key);
      if (!dim) continue;
      const val = dim.extract(r);
      if (!allowed.has(val)) return false;
    }
    return true;
  });
}

function isFilterActive(dimKey) {
  return _filters[dimKey] && _filters[dimKey].size > 0;
}

function getFilteredRowCount(dimKey) {
  if (!_filters[dimKey]) return 0;
  return _filters[dimKey].size;
}

// ── Build column list with pinned category sub-columns ────────────────

function getEffectiveColumns() {
  const result = [];
  for (const c of DATA_COLUMNS) {
    if (!_activeColumns.includes(c.key) && !c.alwaysOn) continue;
    result.push(c);
    // Insert pinned category columns right after the parent (only if not collapsed)
    if (c.hasBreakdown && !_lbrCollapsed[c.key]) {
      const pinned = _pinnedCats[c.key];
      if (pinned && pinned.size > 0) {
        for (const cat of LABOR_CATEGORIES) {
          if (!pinned.has(cat.key)) continue;
          result.push({
            key: c.key + '_' + cat.key,
            label: cat.short,
            fullLabel: cat.label,
            type: c.type,
            color: cat.color,
            isSub: true,
            parentKey: c.key,
            catKey: cat.key,
            extract: c.key === 'laborHrs'
              ? (rows => rows.reduce((s, r) => s + ((r._laborCatHrs && r._laborCatHrs[cat.key]) || 0), 0))
              : (rows => rows.reduce((s, r) => s + ((r._laborCatCost && r._laborCatCost[cat.key]) || 0), 0)),
          });
        }
      }
    }
  }
  return result;
}

// ── Rendering ─────────────────────────────────────────────────────────

function renderCompiler() {
  if (!_container) return;
  const cols = getEffectiveColumns();
  let html = '';

  // Scope toggle + reset all overrides button
  const overrideCount = _rows.filter(r => r._hasOverride).length;
  html += `<div class="cmp-scope">
    <button class="${_scope === 'selection' ? 'active' : ''}" onclick="window._cmpSetScope('selection')">${_selMeasIds || _selFitIds || _selStackIds ? 'Selection (' + ((_selMeasIds ? _selMeasIds.size : 0) + (_selFitIds ? _selFitIds.size : 0) + (_selStackIds ? _selStackIds.size : 0)) + ')' : 'Selection'}</button>
    <button class="${_scope === 'project' ? 'active' : ''}" onclick="window._cmpSetScope('project')">Entire Project</button>${overrideCount > 0 ? `
    <button class="cmp-reset-all" onclick="window._cmpResetAllOverrides()" title="Reset all ${overrideCount} modified item${overrideCount !== 1 ? 's' : ''} back to calculated values">↩ Reset All<span class="cmp-reset-count">(${overrideCount})</span></button>` : ''}${_rows.length > 0 ? `
    <span class="cmp-export-btns">
      <button class="cmp-export" onclick="window._cmpExportExcel(this)" title="Download takeoff as Excel (.xlsx) — summary + full item detail">⬇ Excel</button>
      <button class="cmp-export" onclick="window._cmpExportPrint()" title="Open print-ready report — use browser Print to save as PDF">🖨 Print / PDF</button>
    </span>` : ''}
  </div>`;
  html += `<div class="cmp-dim-view">
    <span class="cmp-dim-label">Display size</span>
    <button type="button" class="${_dimensionView === 'internal' ? 'active' : ''}" onclick="window._cmpSetDimensionView('internal')" title="Plan / internal airway size (what you entered)">Internal</button>
    <button type="button" class="${_dimensionView === 'true' ? 'active' : ''}" onclick="window._cmpSetDimensionView('true')" title="True outer sheet-metal size (internal + liner each side)">True (outer)</button>
    <span class="cmp-dim-hint">View only — costs always use true outer + internal liner</span>
  </div>`;
  // Grouping bar
  html += `<div class="cmp-groups"><div class="cmp-groups-label">Group by (drag to reorder)</div>`;
  html += `<div class="cmp-chip-bar" id="cmpChipBar" ondragover="event.preventDefault(); this.classList.add('drag-over')" ondragleave="this.classList.remove('drag-over')" ondrop="window._cmpDropChip(event)">`;
  _activeGroups.forEach((k, i) => {
    const dim = GROUP_DIMENSIONS.find(d => d.key === k);
    if (!dim) return;
    html += `<span class="cmp-chip in-bar" draggable="true" data-key="${k}" ondragstart="window._cmpDragStart(event, '${k}')">
      <span class="cmp-chip-order">${i + 1}</span> ${dim.icon} ${dim.label}
      <span class="cmp-chip-x" onclick="window._cmpRemoveGroup('${k}')">✕</span>
    </span>`;
  });
  if (_activeGroups.length === 0) html += `<span style="color:#555;font-size:10px;padding:4px">Drag dimensions here to group…</span>`;
  html += `</div></div>`;

  // Available chips
  const avail = GROUP_DIMENSIONS.filter(d => !_activeGroups.includes(d.key));
  if (avail.length > 0) {
    html += `<div class="cmp-avail">`;
    for (const d of avail) html += `<span class="cmp-chip" draggable="true" data-key="${d.key}" ondragstart="window._cmpDragStart(event, '${d.key}')" onclick="window._cmpAddGroup('${d.key}')">${d.icon} ${d.label}</span>`;
    html += `</div>`;
  }

  // Column toggles
  html += `<div class="cmp-cols">`;
  for (const c of DATA_COLUMNS) {
    if (c.alwaysOn) continue;
    const on = _activeColumns.includes(c.key);
    html += `<span class="cmp-col-tog ${on ? 'on' : ''}" onclick="window._cmpToggleCol('${c.key}')">${c.label}</span>`;
  }
  html += `</div>`;

  // Filter chips
  html += `<div class="cmp-filters">`;
  for (const d of GROUP_DIMENSIONS) {
    const vals = getUniqueValues(_rows, d.key);
    if (vals.length <= 1) continue; // no point filtering single-value dims
    const active = isFilterActive(d.key);
    const count = active ? getFilteredRowCount(d.key) : 0;
    const openCls = _openFilterPop === d.key ? ' open' : '';
    html += `<span class="cmp-filter-chip${active ? ' active' : ''}${openCls}" onclick="window._cmpToggleFilterPop('${d.key}')"`;
    html += ` id="cmpFc_${d.key}">`;
    html += `🔍 ${d.label}`;
    if (active) html += ` <span class="cmp-fc-count">(${count}/${vals.length})</span>`;
    // Popover
    html += `<div class="cmp-filter-pop" onclick="event.stopPropagation()">`;
    const allowed = _filters[d.key];
    for (const v of vals) {
      const checked = !allowed || allowed.has(v) ? 'checked' : '';
      html += `<label class="cmp-fp-row"><input type="checkbox" class="cmp-fp-cb" ${checked} onchange="window._cmpSetFilter('${d.key}',${JSON.stringify(v).replace(/'/g,"\\'")},this.checked)"> ${escHtml(String(v))}</label>`;
    }
    html += `<div class="cmp-fp-actions">`;
    html += `<button onclick="window._cmpFilterAll('${d.key}', true)">All</button>`;
    html += `<button onclick="window._cmpFilterAll('${d.key}', false)">None</button>`;
    html += `<button onclick="window._cmpClearFilter('${d.key}')">Clear</button>`;
    html += `</div></div></span>`;
  }
  html += `</div>`;

  // Apply filters to get visible rows
  const filteredRows = applyFilters(_rows);

  // Results table
  html += `<div class="cmp-results">`;
  if (_rows.length === 0) {
    html += `<div class="cmp-empty"><div class="cmp-empty-icon">📊</div>No takeoff data yet.<br>Draw duct runs & place fittings to compile.</div>`;
  } else if (filteredRows.length === 0) {
    html += `<div class="cmp-empty"><div class="cmp-empty-icon">🔍</div>No items match current filters.<br>Adjust filters above to see data.</div>`;
  } else {
    const tree = buildGroupTree(filteredRows, _activeGroups);
    html += `<table class="cmp-table"><thead><tr><th>Item</th>`;

    for (const c of cols) {
      if (c.isSub) {
        // Pinned sub-column
        html += `<th class="num pinned-cat" style="--cat-color:${c.color}" title="${c.fullLabel} — click to unpin" onclick="window._cmpUnpinCat('${c.parentKey}','${c.catKey}')">${c.label}</th>`;
      } else if (c.hasBreakdown && _activeColumns.includes(c.key)) {
        const pinned = _pinnedCats[c.key] || new Set();
        const isCollapsed = _lbrCollapsed[c.key];
        const hasPins = pinned.size > 0;

        html += `<th class="num cmp-lbr-th" id="lbrTh_${c.key}">`;

        // Inner: label + dot cluster, click toggles collapse
        html += `<div class="cmp-lbr-inner" onclick="event.stopPropagation(); window._cmpToggleLbrCollapse('${c.key}')">`;
        html += `<span class="cmp-lbr-label">${c.label}</span>`;
        if (hasPins) {
          html += `<span class="cmp-dot-cluster ${isCollapsed ? '' : 'expanded'}">`;
          for (const cat of LABOR_CATEGORIES) {
            if (!pinned.has(cat.key)) continue;
            html += `<span class="cd" style="background:${cat.color}" title="${cat.label}"></span>`;
          }
          html += `</span>`;
        }
        html += `</div>`;

        // Popover (hover)
        html += `<div class="cmp-lbr-pop" id="lbrPop_${c.key}">`;
        for (const cat of LABOR_CATEGORIES) {
          const isPinned = pinned.has(cat.key);
          html += `<div class="cmp-lbr-row ${isPinned ? 'pinned' : ''}" onclick="event.stopPropagation(); window._cmpTogglePin('${c.key}','${cat.key}')">`;
          html += `<span class="cmp-lbr-dot" style="background:${cat.color}"></span>`;
          html += `<span class="cmp-lbr-name">${cat.label}</span>`;
          html += `<span class="cmp-lbr-pin">${isPinned ? '📌' : ''}</span>`;
          html += `</div>`;
        }
        html += `</div></th>`;
      } else {
        html += `<th class="${c.type === 'number' || c.type === 'hours' || c.type === 'currency' ? 'num' : ''}">${c.label}</th>`;
      }
    }

    html += `</tr></thead><tbody>`;
    html += renderTreeRows(tree, cols, 0);

    // Item subtotal (sum of all items)
    html += `<tr class="grand-total"><td>Item Subtotal</td>`;
    for (const c of cols) {
      const val = c.extract(filteredRows);
      const cls = c.isSub ? 'num pinned-cat' : 'num';
      const style = c.isSub ? ` style="--cat-color:${c.color}"` : '';
      html += `<td class="${cls}"${style}>${formatVal(val, c.type)}</td>`;
    }
    html += `</tr>`;

    // Item-level override delta (when individual items have been changed)
    const hasItemOverride = filteredRows.some(r => r._hasOverride);
    if (hasItemOverride) {
      html += `<tr class="cmp-delta-row"><td style="font-style:italic">Base (calculated)</td>`;
      for (const c of cols) {
        const origVal = _calcOriginal(filteredRows, c.key, c.isSub ? c.catKey : null);
        html += `<td class="num">${formatVal(origVal, c.type)}</td>`;
      }
      html += `</tr>`;
      html += `<tr class="cmp-delta-row"><td style="font-style:italic">Δ Item Adjustments</td>`;
      for (const c of cols) {
        const currentVal = c.extract(filteredRows);
        const origVal = _calcOriginal(filteredRows, c.key, c.isSub ? c.catKey : null);
        const delta = currentVal - origVal;
        const deltaCls = Math.abs(delta) < 0.005 ? 'cmp-delta-zero' : (delta > 0 ? 'cmp-delta-pos' : 'cmp-delta-neg');
        const sign = delta > 0 ? '+' : '';
        html += `<td class="num ${deltaCls}">${Math.abs(delta) < 0.005 ? '—' : sign + formatVal(delta, c.type)}</td>`;
      }
      html += `</tr>`;
    }

    // Auto-calculated contingency row (derived from Grand Total - Subtotal)
    const hasGrandAdj = Object.values(_grandAdj).some(v => v != null);
    if (hasGrandAdj) {
      html += `<tr class="cmp-delta-row" style="border-top:1px solid #0f3460"><td style="font-style:italic;color:#ffa94d">± Contingency <span style="font-size:9px;color:#ff6b6b;cursor:pointer" onclick="event.stopPropagation();window._cmpClearGrandAdj()" title="Reset grand total to item subtotal">↩</span></td>`;
      for (const c of cols) {
        const adjKey = c.isSub ? c.parentKey + ':' + c.catKey : c.key;
        const adj = _grandAdj[adjKey] || 0;
        const sign = adj > 0 ? '+' : '';
        const adjCls = Math.abs(adj) < 0.005 ? 'cmp-delta-zero' : (adj > 0 ? 'cmp-delta-pos' : 'cmp-delta-neg');
        html += `<td class="num ${adjCls}">${Math.abs(adj) < 0.005 ? '—' : sign + formatVal(adj, c.type)}</td>`;
      }
      html += `</tr>`;
    }

    // Grand Total — editable. User types desired total, contingency auto-derives.
    html += `<tr class="grand-total"><td>Grand Total ${hasGrandAdj ? '<span style="font-size:9px;color:#ffa94d">●</span>' : ''}</td>`;
    for (const c of cols) {
      const base = c.extract(filteredRows);
      const adjKey = c.isSub ? c.parentKey + ':' + c.catKey : c.key;
      const adj = _grandAdj[adjKey] || 0;
      const total = base + adj;
      const cls2 = c.isSub ? 'num pinned-cat' : 'num';
      const style2 = c.isSub ? ` style="--cat-color:${c.color}"` : '';
      const gtEditable = !c.alwaysOn && (c.type === 'number' || c.type === 'hours' || c.type === 'currency') && filteredRows.length > 0;
      if (gtEditable) {
        html += `<td class="${cls2} cmp-editable"${style2} onclick="event.stopPropagation(); window._cmpEditGrandTotal(this,'${adjKey}',${base})" title="Click to set desired total — contingency auto-calculates">${formatVal(total, c.type)}</td>`;
      } else {
        html += `<td class="${cls2}"${style2}>${formatVal(total, c.type)}</td>`;
      }
    }
    html += `</tr>`;

    html += `</tbody></table>`;
  }

  // Radar chart below table
  if (filteredRows && filteredRows.length > 0) {
    var rRows = _radarRows || filteredRows;
    var rLabel = _radarTarget ? _radarTarget.split('|').pop() : (_scope === 'selection' ? 'Selection' : 'Entire Project');
    html += renderCompilerRadar(rRows, rLabel);
  }

  html += `</div>`;

  _container.innerHTML = html;
}

function renderCompilerRadar(rows, label) {
  if (!rows || rows.length === 0) return '';
  const rate = getLaborRate();
  const isGlobalScope = !_radarTarget && _scope !== 'selection';
  const rawTotalHrs = rows.reduce((s, r) => s + (r._laborHrs || 0), 0);
  const n = LABOR_CATEGORIES.length;
  const bd = [];
  let maxVal = 0.5;
  let adjTotalHrs = 0;
  for (const cat of LABOR_CATEGORIES) {
    const rawHrs = rows.reduce((s, r) => s + ((r._laborCatHrs && r._laborCatHrs[cat.key]) || 0), 0);
    // At global scope, include grand total contingency for this category
    const adjHrs = isGlobalScope ? rawHrs + (_grandAdj['laborHrs:' + cat.key] || 0) : rawHrs;
    bd.push({ cat, hrs: adjHrs });
    adjTotalHrs += adjHrs;
    if (adjHrs > maxVal) maxVal = adjHrs;
  }
  const totalHrs = isGlobalScope ? adjTotalHrs : rawTotalHrs;
  if (totalHrs === 0 && rawTotalHrs === 0) return '';
  maxVal = Math.ceil(maxVal * 1.15) || 1;
  const cx = 100, cy = 100, R = 80;
  let html = '<div class="cmp-radar">';
  html += '<div class="cmp-radar-head">';
  html += '<span>' + escHtml(label) + ' \u2014 ' + totalHrs.toFixed(2) + 'h / ' + formatVal(totalHrs * rate, 'currency') + '</span>';
  if (_radarTarget) html += '<button onclick="window._cmpResetRadar()">✕ Reset</button>';
  html += '</div>';
  html += '<div class="cmp-radar-body">';
  // SVG polygon
  html += '<div style="flex-shrink:0"><svg width="220" height="220" viewBox="0 0 220 220">';
  for (let ring = 1; ring <= 4; ring++) {
    const rr = R * ring / 4;
    let pts = '';
    for (let j = 0; j < n; j++) {
      const a = -Math.PI / 2 + (2 * Math.PI * j / n);
      pts += (cx + rr * Math.cos(a)).toFixed(1) + ',' + (cy + rr * Math.sin(a)).toFixed(1) + ' ';
    }
    html += '<polygon points="' + pts + '" fill="none" stroke="#0f3460" stroke-width="0.5"/>';
  }
  for (let j = 0; j < n; j++) {
    const cat = LABOR_CATEGORIES[j];
    const a = -Math.PI / 2 + (2 * Math.PI * j / n);
    const ex = cx + R * Math.cos(a), ey = cy + R * Math.sin(a);
    const has = bd[j].hrs > 0;
    html += '<line x1="' + cx + '" y1="' + cy + '" x2="' + ex.toFixed(1) + '" y2="' + ey.toFixed(1) + '" stroke="' + (has ? '#0f3460' : '#0a1a30') + '" stroke-width="0.5"/>';
    const lx = cx + (R + 18) * Math.cos(a), ly = cy + (R + 18) * Math.sin(a);
    const anchor = Math.abs(Math.cos(a)) < 0.1 ? 'middle' : (Math.cos(a) > 0 ? 'start' : 'end');
    html += '<text x="' + lx.toFixed(1) + '" y="' + (ly + 4).toFixed(1) + '" fill="' + (has ? cat.color : '#333') + '" font-size="11" text-anchor="' + anchor + '" font-weight="700">' + cat.short + '</text>';
  }
  let dataPts = '';
  for (let j = 0; j < n; j++) {
    const a = -Math.PI / 2 + (2 * Math.PI * j / n);
    let v = bd[j].hrs / maxVal; if (v > 1) v = 1;
    dataPts += (cx + R * v * Math.cos(a)).toFixed(1) + ',' + (cy + R * v * Math.sin(a)).toFixed(1) + ' ';
  }
  html += '<polygon points="' + dataPts + '" fill="rgba(233,69,96,0.2)" stroke="#e94560" stroke-width="1.5"/>';
  for (let j = 0; j < n; j++) {
    const a = -Math.PI / 2 + (2 * Math.PI * j / n);
    let v = bd[j].hrs / maxVal; if (v > 1) v = 1;
    const dx = cx + R * v * Math.cos(a), dy = cy + R * v * Math.sin(a);
    html += '<circle cx="' + dx.toFixed(1) + '" cy="' + dy.toFixed(1) + '" r="4.5" fill="' + (bd[j].hrs > 0 ? LABOR_CATEGORIES[j].color : '#333') + '" stroke="' + (bd[j].hrs > 0 ? '#fff' : '#222') + '" stroke-width="1"/>';
  }
  html += '</svg></div>';
  // Editable inputs
  html += '<div class="cmp-radar-inputs">';
  html += '<div style="display:flex;gap:6px;font-size:9px;color:#555;margin-bottom:2px"><span>Category</span><span style="margin-left:auto">Hours</span><span style="width:28px;text-align:right">%</span><span style="width:55px;text-align:right">Cost</span></div>';
  for (let j = 0; j < n; j++) {
    const cat = LABOR_CATEGORIES[j];
    const hrs = bd[j].hrs;
    const cost = hrs * rate;
    const has = hrs > 0;
    const pct = totalHrs > 0 ? (hrs / totalHrs * 100).toFixed(0) : '0';
    html += '<div class="cmp-radar-cat" style="opacity:' + (has ? '1' : '0.3') + '">';
    html += '<span style="color:' + cat.color + ';font-size:11px;font-weight:700;width:24px">' + cat.short + '</span>';
    html += '<input type="text" value="' + (has ? hrs.toFixed(2) : '') + '" placeholder="0" style="color:' + (has ? cat.color : '#333') + '" ';
    html += 'onclick="event.stopPropagation()" onmousedown="event.stopPropagation()" ';
    html += 'onchange="window._cmpRadarEditCat(\'' + cat.key + '\',this.value)">';
    html += '<span style="color:#555;font-size:9px;width:28px;text-align:right">' + pct + '%</span>';
    html += '<span style="color:#a0a0c0;font-size:10px;width:55px;text-align:right">' + (has ? formatVal(cost, 'currency') : '\u2014') + '</span>';
    html += '</div>';
  }
  html += '<div class="cmp-radar-total">';
  html += '<span>Total</span><span>' + totalHrs.toFixed(2) + 'h</span><span>' + formatVal(totalHrs * rate, 'currency') + '</span>';
  html += '</div></div></div></div>';
  return html;
}

function renderTreeRows(node, cols, depth) {
  if (!node._children || node._children.length === 0) return '';
  let html = '';
  for (const child of node._children) {
    const path = child.path;
    const isCollapsed = !!_collapsed[path];
    const hasKids = child._children && child._children._children && child._children._children.length > 0;
    const toggle = hasKids ? `<span class="cmp-toggle">${isCollapsed ? '▶' : '▼'}</span>` : `<span class="cmp-toggle"></span>`;

    const grpHasOverride = child._rows.some(r => r._hasOverride);
    html += `<tr class="group-header depth-${depth}" onclick="window._cmpToggleCollapse('${escapePath(path)}')">`;
    var isRadarFocus = _radarTarget === path;
    html += '<td>' + toggle + ' ' + escHtml(child.label);
    html += ' <span style="font-size:9px;cursor:pointer;color:' + (isRadarFocus ? '#e94560' : '#555') + '" onclick="event.stopPropagation();window._cmpFocusRadar(\'' + escapePath(path) + '\')" title="Show radar for this group">📊</span>';
    if (grpHasOverride) html += '<span class="cmp-ovr-dot" title="Contains overridden values"></span> <span style="font-size:9px;color:#ff6b6b;cursor:pointer;font-weight:400" onclick="event.stopPropagation();window._cmpClearOverrides(\'' + escapePath(path) + '\')" title="Clear all overrides in this group">↩</span>';
    html += '</td>';
    for (const c of cols) {
      const val = c.extract(child._rows);
      const cls = c.isSub ? 'num pinned-cat' : 'num';
      const style = c.isSub ? ` style="--cat-color:${c.color}"` : '';
      const editable = !c.alwaysOn && (c.type === 'number' || c.type === 'hours' || c.type === 'currency') && child._rows.length > 0;
      if (editable) {
        const pathEnc = escapePath(path);
        const editKey = c.isSub ? c.parentKey + ':' + c.catKey : c.key;
        // Check for overrides
        let isOvr = false;
        if (c.isSub) {
          isOvr = child._rows.some(r => r._hasOverride && r._overrides && r._overrides['laborCat_' + c.catKey] != null);
        } else {
          const fld = _COL_TO_FIELD[c.key];
          if (fld) isOvr = child._rows.some(r => r._hasOverride && r._overrides && r._overrides[fld] != null);
        }
        let origHtml = '';
        if (isOvr) {
          origHtml = ` data-orig="${formatVal(_calcOriginal(child._rows, c.key, c.isSub ? c.catKey : null), c.type)}"`;
        }
        html += `<td class="${cls} cmp-editable${isOvr ? ' cmp-override' : ''}"${style}${origHtml} onclick="event.stopPropagation(); window._cmpEditCell(this,'${editKey}','${pathEnc}',${child._rows.length})">${isOvr ? '<span class="cmp-val-current">' + formatVal(val, c.type) + '</span>' : formatVal(val, c.type)}</td>`;
      } else {
        html += `<td class="${cls}"${style}>${formatVal(val, c.type)}</td>`;
      }
    }
    html += `</tr>`;
    if (!isCollapsed && child._children) html += renderTreeRows(child._children, cols, depth + 1);
  }
  return html;
}

// Calculate original (pre-override) aggregate for a set of rows
function _calcOriginal(rows, colKey, catKey) {
  // If catKey is provided, calculate original for a specific labor category sub-column
  if (catKey) {
    const isHrs = colKey.indexOf('laborHrs') !== -1 || colKey.indexOf('_') !== -1 && colKey.startsWith('laborHrs');
    let total = 0;
    for (const r of rows) {
      if (r._hasOverride && r._overrides && r._overrides['laborCat_' + catKey] != null) {
        // Original = stored _orig category value
        total += (r._orig_laborCatHrs && r._orig_laborCatHrs[catKey]) || 0;
        if (!isHrs) total = 0; // recalc below
      } else {
        const src = isHrs ? r._laborCatHrs : r._laborCatCost;
        total += (src && src[catKey]) || 0;
      }
    }
    // For cost sub-columns, recalculate from original hours
    if (!isHrs) {
      total = 0;
      const rate = getLaborRate();
      for (const r of rows) {
        if (r._hasOverride && r._overrides && r._overrides['laborCat_' + catKey] != null) {
          total += ((r._orig_laborCatHrs && r._orig_laborCatHrs[catKey]) || 0) * rate;
        } else {
          total += (r._laborCatCost && r._laborCatCost[catKey]) || 0;
        }
      }
    }
    return total;
  }

  // Main column original calculation
  const mapping = _COL_MAP[colKey];
  if (!mapping) return 0;
  const { field, rowProp } = mapping;
  let total = 0;
  for (const r of rows) {
    if (r._hasOverride && r._overrides && r._overrides[field] != null) {
      total += r['_orig_' + field] != null ? r['_orig_' + field] : (r[rowProp] || 0);
    } else {
      total += r[rowProp] || 0;
    }
  }
  return total;
}

function formatVal(val, type) {
  if (val == null || val === 0) return '—';
  if (type === 'currency') return '$' + val.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  if (type === 'hours') return typeof val === 'number' ? val.toFixed(2) : val;
  if (type === 'number') return typeof val === 'number' ? (val % 1 === 0 ? val.toLocaleString() : val.toFixed(1)) : val;
  return val;
}

function escHtml(s) { const d = document.createElement('div'); d.textContent = s; return d.innerHTML; }
function escapePath(s) { return s.replace(/'/g, "\\'").replace(/\\/g, "\\\\"); }

// ── Data loading ──────────────────────────────────────────────────────

function _loadGrandAdj() {
  try { _grandAdj = JSON.parse(localStorage.getItem('isplan_grand_adj_' + _projectId) || '{}'); }
  catch (e) { _grandAdj = {}; }
}

function _loadDimensionView() {
  _dimensionView = loadStoredDimensionView(_projectId);
}

function _saveDimensionView() {
  if (!_projectId) return;
  try {
    localStorage.setItem(DIMENSION_VIEW_STORAGE_PREFIX + _projectId, _dimensionView);
  } catch (e) { /* ignore */ }
}
function _saveGrandAdj() {
  if (!_projectId) return;
  const hasVals = Object.values(_grandAdj).some(v => v != null);
  if (hasVals) localStorage.setItem('isplan_grand_adj_' + _projectId, JSON.stringify(_grandAdj));
  else localStorage.removeItem('isplan_grand_adj_' + _projectId);
}

/** True when a compiled row belongs to the current canvas multi-select. */
function rowMatchesSelectionFilter(r) {
  if (r._sourceType === 'measurement' && _selMeasIds && _selMeasIds.has(r._sourceId)) return true;
  if (r._sourceType === 'fitting' && _selFitIds && _selFitIds.has(r._sourceId)) return true;
  if (r._sourceType === 'stack' && _selStackIds && _selStackIds.has(r._sourceStackId)) return true;

  const parentMeasId = r._sourceMeasurementId != null
    ? r._sourceMeasurementId
    : (r.sourceMeasurementId != null ? r.sourceMeasurementId : null);
  if (parentMeasId != null && _selMeasIds && _selMeasIds.has(parentMeasId)) {
    if (r._sourceType === 'auto-hanger' || r._sourceType === 'hanger' || r._sourceType === 'auto-coupling') return true;
  }

  // Pipe-derived elbows / joints ride the parent measurement id in _sourceId
  if (r._sourceType === 'pipeDerived' && _selMeasIds && _selMeasIds.has(r._sourceId)) return true;
  if (r._sourceType === 'pipeJoint' && _selMeasIds) {
    const measId = String(r._sourceId || '').split(':')[0];
    if (measId && _selMeasIds.has(measId)) return true;
  }

  if (r._sourceType === 'insulation') {
    if (r._insulationSourceType === 'measurement' && _selMeasIds && _selMeasIds.has(r._insulationSourceId)) return true;
    if (r._insulationSourceType === 'fitting' && _selFitIds && _selFitIds.has(r._insulationSourceId)) return true;
    if (r._insulationSourceType === 'stack' && _selStackIds && _selStackIds.has(r._sourceStackId)) return true;
  }

  if (r._sourceType === 'connector') {
    if (r._connectorSourceType === 'measurement' && _selMeasIds && _selMeasIds.has(r._connectorSourceId)) return true;
    if (r._connectorParentMeasurementId != null && _selMeasIds && _selMeasIds.has(r._connectorParentMeasurementId)) return true;
    if (r._connectorSourceType === 'fitting' && _selFitIds && _selFitIds.has(r._connectorSourceId)) return true;
    if (r._connectorSourceType === 'stack' && _selStackIds && _selStackIds.has(r._sourceStackId)) return true;
  }

  return false;
}

async function loadCompilerData() {
  if (!_projectId) { _rows = []; return; }
  await loadConnectorDefaults();
  loadPipeJointDefaults();
  await loadLinerDefaults();
  await loadInsulationDefaults();
  await loadHangerDefaults();
  await loadTurningVaneDefaults();
  await loadPriceBook();
  await loadProjectRate(_projectId);
  _loadGrandAdj();
  _loadDimensionView();

  const drawings = await cGetByIndex('drawings', 'projectId', _projectId);
  _drawingNames = {};
  for (const d of drawings) _drawingNames[d.id] = d.fileName || `Drawing ${d.id}`;

  // Always load current drawing's data (for selection scope) + optionally all
  let allPageData = [];
  if (_scope === 'selection' && _drawingId) {
    // Only current drawing for selection mode
    allPageData = await cGetByIndex('pageData', 'drawingId', _drawingId);
  } else {
    for (const d of drawings) {
      const pd = await cGetByIndex('pageData', 'drawingId', d.id);
      allPageData.push(...pd);
    }
  }

  let rows = normalizeRows(allPageData, _drawingNames);

  // In selection scope, filter to only selected item IDs (include derived rows: auto hangers, couplings, insulation, etc.)
  if (_scope === 'selection' && (_selMeasIds || _selFitIds || _selStackIds)) {
    rows = rows.filter(r => rowMatchesSelectionFilter(r));
  }

  _rows = rows;
}

// ── Public API ────────────────────────────────────────────────────────

const Compiler = {
  async init(container, projectId, drawingId) {
    injectCSS();
    _container = container;
    _projectId = projectId;
    _drawingId = drawingId;
    _scope = 'selection'; // default to selection view
    await this.refresh();
  },
  async refresh() {
    await loadCompilerData();
    renderCompiler();
  },
  setDrawing(drawingId) { _drawingId = drawingId; if (_scope === 'selection') this.refresh(); },
  setProject(projectId) {
    _projectId = projectId;
    _loadDimensionView();
    this.refresh();
  },

  // Push canvas selection into compiler
  setSelection(measIds, fitIds, stackIds) {
    _selMeasIds = measIds && measIds.size > 0 ? new Set(measIds) : null;
    _selFitIds = fitIds && fitIds.size > 0 ? new Set(fitIds) : null;
    _selStackIds = stackIds && stackIds.size > 0 ? new Set(stackIds) : null;
    if (_scope === 'selection') this.refresh();
  },

  clearSelectionScope() {
    _selMeasIds = null;
    _selFitIds = null;
    _selStackIds = null;
    if (_scope === 'selection') this.refresh();
  },
};

// ── Global handlers ───────────────────────────────────────────────────

window._cmpSetScope = function(scope) { _scope = scope; Compiler.refresh(); };

// ── Export (Excel / Print-PDF) ────────────────────────────────────────

async function buildExportModel() {
  const filteredRows = applyFilters(_rows);
  const cols = getEffectiveColumns();
  const tree = buildGroupTree(filteredRows, _activeGroups);
  let projectName = 'Project ' + _projectId;
  try {
    const p = await cGet('projects', _projectId);
    if (p && p.name) projectName = p.name;
  } catch (e) { /* fall back to id */ }
  const groupLabels = _activeGroups
    .map(k => { const d = GROUP_DIMENSIONS.find(x => x.key === k); return d ? d.label : null; })
    .filter(Boolean);
  const filterSummary = Object.keys(_filters)
    .filter(k => _filters[k] && _filters[k].size > 0)
    .map(k => {
      const d = GROUP_DIMENSIONS.find(x => x.key === k);
      return (d ? d.label : k) + ': ' + [..._filters[k]].join(', ');
    });
  return {
    projectName,
    scopeLabel: _scope === 'selection' ? 'Selection' : 'Entire Project',
    dimensionView: _dimensionView,
    groupLabels,
    filterSummary,
    cols,
    tree,
    rows: filteredRows,
    grandAdj: { ..._grandAdj },
    hasItemOverride: filteredRows.some(r => r._hasOverride),
    calcOriginal: _calcOriginal,
    getRowSize: r => getCompilerDisplaySize(r, _dimensionView),
    laborCategories: LABOR_CATEGORIES,
  };
}

window._cmpExportExcel = async function(btn) {
  if (btn) btn.disabled = true;
  try {
    const model = await buildExportModel();
    if (model.rows.length === 0) { alert('Nothing to export — no items match the current scope and filters.'); return; }
    await exportTakeoffExcel(model);
  } catch (e) {
    alert('Excel export failed: ' + (e && e.message ? e.message : e));
  } finally {
    if (btn) btn.disabled = false;
  }
};

window._cmpExportPrint = function() {
  // Open the window synchronously so pop-up blockers allow it
  const win = window.open('', '_blank');
  buildExportModel().then(model => {
    if (model.rows.length === 0) {
      if (win) win.close();
      alert('Nothing to print — no items match the current scope and filters.');
      return;
    }
    exportTakeoffPrint(model, win);
  }).catch(e => {
    if (win) win.close();
    alert('Print export failed: ' + (e && e.message ? e.message : e));
  });
};

window._cmpSetDimensionView = function(mode) {
  _dimensionView = mode === 'true' ? 'true' : 'internal';
  _saveDimensionView();
  renderCompiler();
  if (typeof window.refreshMeasurementsPanel === 'function') window.refreshMeasurementsPanel();
};

window._cmpAddGroup = function(key) {
  if (!_activeGroups.includes(key)) { _activeGroups.push(key); _collapsed = {}; renderCompiler(); }
};

window._cmpRemoveGroup = function(key) {
  _activeGroups = _activeGroups.filter(k => k !== key); _collapsed = {}; renderCompiler();
};

window._cmpToggleCol = function(key) {
  if (_activeColumns.includes(key)) {
    _activeColumns = _activeColumns.filter(k => k !== key);
    if (_pinnedCats[key]) _pinnedCats[key].clear();
  } else {
    _activeColumns.push(key);
  }
  renderCompiler();
};

window._cmpToggleCollapse = function(path) { _collapsed[path] = !_collapsed[path]; renderCompiler(); };

// ── Inline cell editing ───────────────────────────────────────────────

window._cmpEditCell = function(td, colKey, groupPath, rowCount) {
  const currentText = td.textContent.replace(/[,$]/g, '').replace('—', '').trim();
  const currentVal = parseFloat(currentText) || 0;
  const input = document.createElement('input');
  input.className = 'cmp-cell-edit';
  input.type = 'text';
  input.value = currentVal || '';
  input.setAttribute('data-col', colKey);
  input.setAttribute('data-path', groupPath);
  input.setAttribute('data-rows', rowCount);
  input.setAttribute('data-original', currentVal);
  td.textContent = '';
  td.appendChild(input);
  input.focus();
  input.select();

  let committed = false;
  const commit = async () => {
    if (committed) return;
    committed = true;
    const newVal = parseFloat(input.value);
    if (isNaN(newVal) || newVal === currentVal) { renderCompiler(); return; }
    try {
      await _cmpApplyOverride(colKey, groupPath, newVal, currentVal);
    } catch (e) {
      console.error('Override apply failed:', e);
      renderCompiler();
    }
  };
  input.addEventListener('blur', commit);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); commit(); }
    if (e.key === 'Escape') { e.preventDefault(); committed = true; renderCompiler(); }
  });
};

// Map column key to: override field name, and row property to read current value
const _COL_MAP = {
  totalLF:      { field: 'lengthFt',     rowProp: '_lengthFt' },
  materialCost: { field: 'materialCost', rowProp: '_matCost' },
  laborHrs:     { field: 'laborHrs',     rowProp: '_laborHrs' },
  laborCost:    { field: 'laborCost',    rowProp: '_laborCost' },
  totalCost:    { field: 'totalCost',    rowProp: '_totalCost' },
};
// Keep _COL_TO_FIELD for override indicator check
const _COL_TO_FIELD = { totalLF: 'lengthFt', materialCost: 'materialCost', laborHrs: 'laborHrs', laborCost: 'laborCost', totalCost: 'totalCost' };

async function _beginCompilerUndo(label, rows) {
  const drawingIds = [...new Set((rows || []).map(row => row && row._drawingId).filter(Boolean))];
  if (drawingIds.length === 0 || !window.ISPlanHistory || !window.ISPlanHistory.beginStoredDrawingCommand) return null;
  return window.ISPlanHistory.beginStoredDrawingCommand(label, drawingIds);
}

async function _commitCompilerUndo(tx) {
  if (tx && window.ISPlanHistory && window.ISPlanHistory.commitStoredDrawingCommand) {
    await window.ISPlanHistory.commitStoredDrawingCommand(tx);
  }
}

async function _cmpApplyOverride(colKey, groupPath, newVal, oldVal) {
  // Find the rows matching this group path
  const filteredRows = applyFilters(_rows);
  const tree = buildGroupTree(filteredRows, _activeGroups);
  const targetRows = _findRowsByPath(tree, groupPath);
  if (!targetRows || targetRows.length === 0) { renderCompiler(); return; }

  // Check if this is a labor category sub-column edit (format: "laborHrs:rough")
  const catSplit = colKey.split(':');
  const isCatEdit = catSplit.length === 2;
  const parentCol = isCatEdit ? catSplit[0] : colKey;
  const catKey = isCatEdit ? catSplit[1] : null;

  const rate = getLaborRate();
  const ratio = oldVal > 0 ? newVal / oldVal : 0;
  const even = newVal / targetRows.length;
  const undoTx = await _beginCompilerUndo('Compiler override', targetRows);

  if (isCatEdit) {
    // Category sub-column edit: change specific labor category on each row
    const isHrs = parentCol === 'laborHrs';
    for (const row of targetRows) {
      const catSrc = isHrs ? row._laborCatHrs : row._laborCatCost;
      const oldCatVal = (catSrc && catSrc[catKey]) || 0;
      const newCatVal = oldVal > 0 ? oldCatVal * ratio : even;

      if (!row._overrides) row._overrides = {};
      row._hasOverride = true;

      if (isHrs) {
        // Store the category hours override
        row._overrides['laborCat_' + catKey] = parseFloat(newCatVal.toFixed(4));
        // Recalc total laborHrs = sum of all categories
        const totalHrs = LABOR_CATEGORIES.reduce((s, cat) => {
          if (cat.key === catKey) return s + newCatVal;
          return s + ((row._laborCatHrs && row._laborCatHrs[cat.key]) || 0);
        }, 0);
        row._overrides.laborHrs = parseFloat(totalHrs.toFixed(4));
        row._overrides.laborCost = parseFloat((totalHrs * rate).toFixed(2));
        row._overrides.totalCost = parseFloat(((row._matCost || 0) + totalHrs * rate).toFixed(2));
      } else {
        // laborCost category: back-calc hours from cost
        const newCatHrs = parseFloat((newCatVal / rate).toFixed(4));
        row._overrides['laborCat_' + catKey] = newCatHrs;
        const totalHrs = LABOR_CATEGORIES.reduce((s, cat) => {
          if (cat.key === catKey) return s + newCatHrs;
          return s + ((row._laborCatHrs && row._laborCatHrs[cat.key]) || 0);
        }, 0);
        row._overrides.laborHrs = parseFloat(totalHrs.toFixed(4));
        row._overrides.laborCost = parseFloat((totalHrs * rate).toFixed(2));
        row._overrides.totalCost = parseFloat(((row._matCost || 0) + totalHrs * rate).toFixed(2));
      }
      await _writeOverrideToSource(row);
    }
  } else {
    // Main column edit
    const mapping = _COL_MAP[colKey];
    if (!mapping) { renderCompiler(); return; }
    const { field, rowProp } = mapping;

    for (const row of targetRows) {
      const oldItemVal = row[rowProp] || 0;
      const newItemVal = oldVal > 0 ? oldItemVal * ratio : even;

      if (!row._overrides) row._overrides = {};
      row._overrides[field] = parseFloat(newItemVal.toFixed(4));
      row._hasOverride = true;

      // Cascade: if laborHrs changed, recalc laborCost and totalCost
      if (field === 'laborHrs') {
        row._overrides.laborCost = parseFloat((newItemVal * rate).toFixed(2));
        row._overrides.totalCost = parseFloat(((row._matCost || 0) + newItemVal * rate).toFixed(2));
      }
      // Cascade: if materialCost changed, recalc totalCost
      if (field === 'materialCost') {
        row._overrides.totalCost = parseFloat((newItemVal + (row._laborCost || 0)).toFixed(2));
      }
      await _writeOverrideToSource(row);
    }
  }

  // Reload and re-render
  await loadCompilerData();
  renderCompiler();
  await _commitCompilerUndo(undoTx);
}

function _findRowsByPath(node, targetPath) {
  // node can be either: { _rows, _children: [...] } from root/recursive
  // or the tree root itself
  const children = Array.isArray(node) ? node : (node && node._children ? node._children : null);
  if (!children || !Array.isArray(children)) return null;
  for (const child of children) {
    if (child.path === targetPath) return child._rows;
    if (child._children) {
      const found = _findRowsByPath(child._children, targetPath);
      if (found) return found;
    }
  }
  return null;
}

async function _writeOverrideToSource(row) {
  if (!row._sourceType || !row._sourceId) return;
  const drawingId = row._drawingId;
  if (!drawingId) return;

  const ovr = row._overrides || {};
  const isEmpty = Object.keys(ovr).length === 0;

  // Load the pageData for this drawing
  const allPD = await cGetByIndex('pageData', 'drawingId', drawingId);
  for (const pd of allPD) {
    let changed = false;
    if (row._sourceType === 'measurement') {
      for (const m of (pd.measurements || [])) {
        if (m.id === row._sourceId) {
          m._overrides = isEmpty ? undefined : { ...ovr };
          changed = true; break;
        }
      }
    } else if (row._sourceType === 'fitting') {
      for (const f of (pd.fittings || [])) {
        if (f.id === row._sourceId) {
          f._overrides = isEmpty ? undefined : { ...ovr };
          changed = true; break;
        }
      }
    } else if (row._sourceType === 'hanger') {
      for (const h of (pd.hangers || [])) {
        if (h.id === row._sourceId) {
          h._overrides = isEmpty ? undefined : { ...ovr };
          changed = true; break;
        }
      }
    } else if (row._sourceType === 'stack') {
      for (const s of (pd.stacks || [])) {
        for (const it of (s.items || [])) {
          if (it.id === row._sourceId) {
            it._overrides = isEmpty ? undefined : { ...ovr };
            changed = true; break;
          }
        }
        if (changed) break;
      }
    } else if (row._sourceType === 'connector') {
      const key = row._connectorKey || row._sourceId;
      if (key && String(pd.pageNum || 0) === String(row._page || 0)) {
        if (!pd.connectorOverrides) pd.connectorOverrides = {};
        if (isEmpty) delete pd.connectorOverrides[key];
        else pd.connectorOverrides[key] = { ...ovr };
        if (Object.keys(pd.connectorOverrides).length === 0) delete pd.connectorOverrides;
        changed = true;
      }
    } else if (row._sourceType === 'insulation') {
      const key = row._insulationKey || row._sourceId;
      if (key && String(pd.pageNum || 0) === String(row._page || 0)) {
        if (!pd.insulationOverrides) pd.insulationOverrides = {};
        if (isEmpty) delete pd.insulationOverrides[key];
        else pd.insulationOverrides[key] = { ...ovr };
        if (Object.keys(pd.insulationOverrides).length === 0) delete pd.insulationOverrides;
        changed = true;
      }
    }
    if (changed) {
      await cPut('pageData', pd);
      break;
    }
  }
}

// ── Clear overrides ───────────────────────────────────────────────────
window._cmpClearOverrides = async function(groupPath) {
  const filteredRows = applyFilters(_rows);
  const tree = buildGroupTree(filteredRows, _activeGroups);
  const targetRows = _findRowsByPath(tree, groupPath);
  if (!targetRows) return;
  const undoTx = await _beginCompilerUndo('Clear compiler overrides', targetRows);

  for (const row of targetRows) {
    row._overrides = {};
    row._hasOverride = false;
    await _writeOverrideToSource(row);
  }
  await loadCompilerData();
  renderCompiler();
  await _commitCompilerUndo(undoTx);
};

// ── Reset all overrides ───────────────────────────────────────────────
window._cmpResetAllOverrides = async function() {
  const targetRows = _rows.filter(r => r._hasOverride);
  if (targetRows.length === 0) return;
  const undoTx = await _beginCompilerUndo('Reset compiler overrides', targetRows);

  for (const row of targetRows) {
    row._overrides = {};
    row._hasOverride = false;
    await _writeOverrideToSource(row);
  }

  _grandAdj = {};
  _saveGrandAdj();

  await loadCompilerData();
  renderCompiler();
  await _commitCompilerUndo(undoTx);
};

// ── Compiler radar interactions ──────────────────────────────────────

window._cmpFocusRadar = function(groupPath) {
  var filteredRows = applyFilters(_rows);
  var tree = buildGroupTree(filteredRows, _activeGroups);
  var targetRows = _findRowsByPath(tree, groupPath);
  if (targetRows && targetRows.length > 0) {
    _radarTarget = groupPath;
    _radarRows = targetRows;
  }
  renderCompiler();
};

window._cmpResetRadar = function() {
  _radarTarget = null;
  _radarRows = null;
  renderCompiler();
};

window._cmpRadarEditCat = async function(catKey, value) {
  var newTotal = parseFloat(value);
  if (isNaN(newTotal)) { renderCompiler(); return; }
  var rate = getLaborRate();

  // When radar is at project scope with no group focused,
  // use the grand total contingency system instead of distributing to items.
  // Selection scope always distributes to selected items (like a group).
  if (!_radarTarget && _scope !== 'selection') {
    var scopeRows = applyFilters(_rows);
    var subtotal = scopeRows.reduce(function(s, r) { return s + ((r._laborCatHrs && r._laborCatHrs[catKey]) || 0); }, 0);
    var contingency = newTotal - subtotal;
    var adjKeyHrs = 'laborHrs:' + catKey;
    var adjKeyCost = 'laborCost:' + catKey;
    if (Math.abs(contingency) < 0.005) {
      delete _grandAdj[adjKeyHrs];
      delete _grandAdj[adjKeyCost];
    } else {
      _grandAdj[adjKeyHrs] = parseFloat(contingency.toFixed(4));
      _grandAdj[adjKeyCost] = parseFloat((contingency * rate).toFixed(2));
    }
    // Also update the main laborHrs/laborCost contingencies to reflect the category change
    var totalHrsAdj = 0, totalCostAdj = 0;
    for (var ci = 0; ci < LABOR_CATEGORIES.length; ci++) {
      var ck = LABOR_CATEGORIES[ci].key;
      totalHrsAdj += _grandAdj['laborHrs:' + ck] || 0;
      totalCostAdj += _grandAdj['laborCost:' + ck] || 0;
    }
    if (Math.abs(totalHrsAdj) < 0.005) delete _grandAdj.laborHrs;
    else _grandAdj.laborHrs = parseFloat(totalHrsAdj.toFixed(4));
    if (Math.abs(totalCostAdj) < 0.005) delete _grandAdj.laborCost;
    else _grandAdj.laborCost = parseFloat(totalCostAdj.toFixed(2));
    // Recalc totalCost contingency
    var matAdj = _grandAdj.materialCost || 0;
    var totalAdj = totalHrsAdj + matAdj;
    if (Math.abs(totalAdj) < 0.005) delete _grandAdj.totalCost;
    else _grandAdj.totalCost = parseFloat(totalAdj.toFixed(2));
    _saveGrandAdj();
    renderCompiler();
    return;
  }

  // Group-focused or selection-scope radar: distribute override to individual items
  var rows = _radarRows || applyFilters(_rows);
  if (!rows || rows.length === 0) return;
  var undoTx = await _beginCompilerUndo('Compiler radar override', rows);
  var oldTotal = rows.reduce(function(s, r) { return s + ((r._laborCatHrs && r._laborCatHrs[catKey]) || 0); }, 0);
  var ratio = oldTotal > 0 ? newTotal / oldTotal : 0;
  var even = newTotal / rows.length;
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    var oldCatVal = (row._laborCatHrs && row._laborCatHrs[catKey]) || 0;
    var newCatVal = oldTotal > 0 ? oldCatVal * ratio : even;
    if (!row._overrides) row._overrides = {};
    row._hasOverride = true;
    row._overrides['laborCat_' + catKey] = parseFloat(newCatVal.toFixed(4));
    var totalHrs = 0;
    for (var c = 0; c < LABOR_CATEGORIES.length; c++) {
      if (LABOR_CATEGORIES[c].key === catKey) totalHrs += newCatVal;
      else totalHrs += (row._laborCatHrs && row._laborCatHrs[LABOR_CATEGORIES[c].key]) || 0;
    }
    row._overrides.laborHrs = parseFloat(totalHrs.toFixed(4));
    row._overrides.laborCost = parseFloat((totalHrs * rate).toFixed(2));
    row._overrides.totalCost = parseFloat(((row._matCost || 0) + totalHrs * rate).toFixed(2));
    await _writeOverrideToSource(row);
  }
  await loadCompilerData();
  renderCompiler();
  await _commitCompilerUndo(undoTx);
};

// ── Grand total contingency editing ────────────────────────────────────
// Grand total editing: user types desired total, contingency = desired - subtotal
window._cmpEditGrandTotal = function(td, adjKey, subtotal) {
  const currentAdj = _grandAdj[adjKey] || 0;
  const currentTotal = subtotal + currentAdj;
  const input = document.createElement('input');
  input.className = 'cmp-cell-edit';
  input.type = 'text';
  input.value = currentTotal ? currentTotal.toFixed(2) : '';
  input.placeholder = 'Desired total';
  td.textContent = '';
  td.appendChild(input);
  input.focus();
  input.select();

  let done = false;
  const save = () => {
    if (done) return;
    done = true;
    const desiredTotal = parseFloat(input.value);
    if (isNaN(desiredTotal)) { renderCompiler(); return; }

    const contingency = desiredTotal - subtotal;
    if (Math.abs(contingency) < 0.005) { delete _grandAdj[adjKey]; }
    else { _grandAdj[adjKey] = parseFloat(contingency.toFixed(4)); }

    const rate = getLaborRate();
    // Cascade: if editing a labor hrs column (main or category), auto-set labor cost contingency
    if (adjKey === 'laborHrs') {
      if (_grandAdj.laborHrs) _grandAdj.laborCost = parseFloat((_grandAdj.laborHrs * rate).toFixed(2));
      else delete _grandAdj.laborCost;
    }
    if (adjKey === 'laborCost') {
      if (_grandAdj.laborCost) _grandAdj.laborHrs = parseFloat((_grandAdj.laborCost / rate).toFixed(4));
      else delete _grandAdj.laborHrs;
    }
    // Category sub-column cascade
    if (adjKey.indexOf(':') !== -1) {
      const parts = adjKey.split(':');
      const catKey = parts[1];
      if (parts[0] === 'laborHrs') {
        const costKey = 'laborCost:' + catKey;
        if (_grandAdj[adjKey]) _grandAdj[costKey] = parseFloat((_grandAdj[adjKey] * rate).toFixed(2));
        else delete _grandAdj[costKey];
        // Also update main laborHrs contingency = sum of all category contingencies
        _syncGrandLaborTotals();
      } else if (parts[0] === 'laborCost') {
        const hrsKey = 'laborHrs:' + catKey;
        if (_grandAdj[adjKey]) _grandAdj[hrsKey] = parseFloat((_grandAdj[adjKey] / rate).toFixed(4));
        else delete _grandAdj[hrsKey];
        _syncGrandLaborTotals();
      }
    }

    _saveGrandAdj();
    renderCompiler();
  };
  input.addEventListener('blur', save);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); save(); }
    if (e.key === 'Escape') { e.preventDefault(); done = true; renderCompiler(); }
  });
};

// Sync main laborHrs/laborCost contingencies from sum of category contingencies
function _syncGrandLaborTotals() {
  const rate = getLaborRate();
  let totalHrsAdj = 0;
  for (const cat of LABOR_CATEGORIES) {
    totalHrsAdj += _grandAdj['laborHrs:' + cat.key] || 0;
  }
  if (Math.abs(totalHrsAdj) > 0.001) {
    _grandAdj.laborHrs = parseFloat(totalHrsAdj.toFixed(4));
    _grandAdj.laborCost = parseFloat((totalHrsAdj * rate).toFixed(2));
  } else {
    delete _grandAdj.laborHrs;
    delete _grandAdj.laborCost;
  }
}

window._cmpClearGrandAdj = function() {
  _grandAdj = {};
  _saveGrandAdj();
  renderCompiler();
};

// Filter popover state
let _openFilterPop = null;

window._cmpToggleFilterPop = function(dimKey) {
  _openFilterPop = _openFilterPop === dimKey ? null : dimKey;
  renderCompiler();
  // Close on outside click
  if (_openFilterPop) {
    setTimeout(() => {
      const handler = (e) => {
        const chip = document.getElementById('cmpFc_' + dimKey);
        if (chip && !chip.contains(e.target)) {
          _openFilterPop = null;
          renderCompiler();
          document.removeEventListener('click', handler);
        }
      };
      document.addEventListener('click', handler);
    }, 10);
  }
};

window._cmpSetFilter = function(dimKey, value, included) {
  const vals = getUniqueValues(_rows, dimKey);
  if (!_filters[dimKey]) {
    // First exclusion: start with all values, then remove the unchecked one
    _filters[dimKey] = new Set(vals);
  }
  if (included) {
    _filters[dimKey].add(value);
    // If all values are now selected, clear the filter
    if (_filters[dimKey].size >= vals.length) delete _filters[dimKey];
  } else {
    _filters[dimKey].delete(value);
  }
  // Keep popover open
  const pop = _openFilterPop;
  renderCompiler();
  _openFilterPop = pop;
  // Re-render to keep popover state
  const chip = document.getElementById('cmpFc_' + dimKey);
  if (chip) chip.classList.add('open');
};

window._cmpFilterAll = function(dimKey, selectAll) {
  if (selectAll) {
    delete _filters[dimKey];
  } else {
    _filters[dimKey] = new Set();
  }
  const pop = _openFilterPop;
  renderCompiler();
  _openFilterPop = pop;
  const chip = document.getElementById('cmpFc_' + dimKey);
  if (chip) chip.classList.add('open');
};

window._cmpClearFilter = function(dimKey) {
  delete _filters[dimKey];
  _openFilterPop = null;
  renderCompiler();
};

// Collapse/expand pinned labor sub-columns (pins remembered)
window._cmpToggleLbrCollapse = function(key) {
  _lbrCollapsed[key] = !_lbrCollapsed[key];
  renderCompiler();
};

// Pin/unpin a labor category as a sub-column
window._cmpTogglePin = function(parentKey, catKey) {
  if (!_pinnedCats[parentKey]) _pinnedCats[parentKey] = new Set();
  if (_pinnedCats[parentKey].has(catKey)) {
    _pinnedCats[parentKey].delete(catKey);
  } else {
    _pinnedCats[parentKey].add(catKey);
    // Auto-expand when pinning a new category
    _lbrCollapsed[parentKey] = false;
  }
  renderCompiler();
};

window._cmpUnpinCat = function(parentKey, catKey) {
  if (_pinnedCats[parentKey]) _pinnedCats[parentKey].delete(catKey);
  renderCompiler();
};

// Drag & drop
let _dragKey = null;
window._cmpDragStart = function(e, key) {
  _dragKey = key; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', key);
};

window._cmpDropChip = function(e) {
  e.preventDefault();
  const bar = document.getElementById('cmpChipBar');
  if (bar) bar.classList.remove('drag-over');
  if (!_dragKey) return;
  if (!_activeGroups.includes(_dragKey)) {
    _activeGroups.push(_dragKey);
  } else {
    const chips = bar.querySelectorAll('.cmp-chip.in-bar');
    let insertIdx = _activeGroups.length;
    for (let i = 0; i < chips.length; i++) {
      const rect = chips[i].getBoundingClientRect();
      if (e.clientX < rect.left + rect.width / 2) { insertIdx = i; break; }
    }
    _activeGroups = _activeGroups.filter(k => k !== _dragKey);
    _activeGroups.splice(insertIdx, 0, _dragKey);
  }
  _collapsed = {}; _dragKey = null; renderCompiler();
};

export default Compiler;

import { SPIRAL_DEFAULTS, SNAPLOCK_DEFAULTS, SPIRAL_TAP_DEFAULTS, SNAPLOCK_TAP_DEFAULTS, RECT_FITTING_REF, RECT_FITTING_SA, calcRectFittingSA, RECT_PERIM_CLASSES, RECT_MIN_WIDTH_CLASSES, RECT_FLEX_CONN_MIN_WIDTH_CLASSES, INSULATION_ROUND_DIAM_CLASSES, INSULATION_LABOR_CATEGORY_KEYS, DUCT_RUN_LABOR_CATEGORY_KEYS, getFittingSheetMetalLaborCategoryKeys, isDuctRunLaborKey, normalizeDuctRunLaborRates, DUCT_WEIGHT_PER_LF, SHOP_DEFAULTS, LINER_OPTIONS, LINER_DEFAULTS, getLinerMaterialCostPerSF, RECT_DUCT_SHOP_DEFAULTS, RECT_FLEX_CONN_DEFAULTS, RECT_PLENUM_DEFAULT, RECT_REDUCER_SHOP_DEFAULTS, RECT_ENDCAP_SHOP_DEFAULTS, RECT_TRANSITION_SHOP_DEFAULTS, RECT_TAP_SHOP_DEFAULTS, RECT_45EL_SHOP_DEFAULTS, SQWING_VANE_SHOP_DEFAULTS, TURNING_VANE_COMPONENT_DEFAULTS, TURNING_VANE_ACCESSORY_KEYS, TURNING_VANE_SEED_VERSION, LEGACY_TURNING_VANE_RATES, LEGACY_SQWING_VANE_SHOP_DEFAULTS, LABOR_CATEGORIES, LABOR_DEFAULTS, HANGER_DEFAULTS, TURNING_VANE_DEFAULTS, CONNECTOR_DEFAULTS, INSULATION_DEFAULTS, seedInsulationLaborDefaults, saveConnectorDefaultsOverride, saveInsulationDefaultsOverride, loadCompanyLaborDefaults, saveCompanyLaborDefaults, loadCompanyMaterialDefaults, saveCompanyMaterialDefaults, getCompanyMaterialCost, findRectDuctPerimeterClass, findMinWidthClass, getRectDuctPerimeterLaborKey, getRectDuctShopAdderPerLF, loadHangerDefaults, loadTurningVaneDefaults, isHangerLaborKey, getHangerMaterialUnit, getHangerLaborUnit, sumHangerLaborCategoryHours, getHangerLaborMultiplier, formatHangerLaborUnitLabel, formatHangerMaterialUnitLabel, isTurningVaneAccessoryKey, resolveTurningVaneAccessoryMaterial, getSqwingVaneShopDefault, isLegacyTurningVaneAccessoryRate, isLegacySqwingVaneShopRate, isPlatformSqwingVaneShopRate, PIPE_MATERIAL_DEFAULTS, PIPE_FITTING_DEFAULTS, PIPE_RUN_LABOR_CATEGORY_KEYS, isPipeRunLaborKey, isPipeFittingLaborKey, stripPipeSpecInfix, listPipeJointProducts, loadPipeJointDefaults, updatePipeJointProductField, getPipeJointApplications } from './price-defaults.js';
import { resolveRectFittingDimensionSetFromSizes } from './duct-dims.js';
import { calculateSqwingVaneAssemblyCost } from './turning-vane-rules.js';
import {
  calculateInsulationExample,
  getInsulationPriceBookLaborKey,
  getInsulationPerimeterFt,
  classifyInsulationSize,
  resolveInsulationLaborPriceBookKey,
  insulationThicknessKey,
  insulationWrapPriceBookKey,
  getWrapMaterialCostPerSf,
  TAPE_RULE_ID,
} from './insulation-rules.js';

const INSULATION_PREVIEW_KEYS = ['rect', 'spiral', 'snaplock', 'oval'];

const INSULATION_WRAP_PB_KEY = 'insulation-fiberglass-wrap';
const INSULATION_WRAP_PRODUCT = 'fiberglass-duct-wrap-fsk';
const INSULATION_TAPE_PRODUCT = 'foil-scrim-vapor-tape';

function pbRectFitMinWidthClasses(activeKey) {
  return activeKey === 'rect-flex-conn' ? RECT_FLEX_CONN_MIN_WIDTH_CLASSES : RECT_MIN_WIDTH_CLASSES;
}

function parsePbNumeric(value) {
  if (value === '' || value == null) return null;
  var n = parseFloat(value);
  return Number.isFinite(n) ? n : null;
}

function getHangerLaborCategories() {
  return LABOR_CATEGORIES.filter(function(c) {
    return c.key === 'rough' || c.key === 'stocking' || c.key === 'qc';
  });
}

function getHangerSeedLaborDefault(baseKey, catKey) {
  var labor = HANGER_DEFAULTS.labor && HANGER_DEFAULTS.labor[baseKey];
  if (!labor || labor[catKey] == null) return null;
  var n = Number(labor[catKey]);
  return Number.isFinite(n) ? n : null;
}

function formatPbLaborInput(hrs) {
  if (hrs == null || hrs === '') return '';
  if (hrs === 0) return '0';
  if (Math.abs(hrs) < 0.1) return hrs.toFixed(3);
  return String(hrs);
}

function formatPbLaborTotal(hrs) {
  if (!(hrs > 0)) return '\u2014';
  if (Math.abs(hrs) < 0.1) return hrs.toFixed(3);
  return hrs.toFixed(2);
}

export function installPriceBook(ctx = {}) {
  const {
    idbGetAll,
    idbPut,
    showToast = function() {},
    refreshCompiler = function() {},
    refreshInsulationControls = function() {},
    refreshMeasurementsPanel = function() {},
    getCompilerState = function() { return {}; },
    escapeHtml = function(str) { return String(str == null ? '' : str).replace(/[&<>"']/g, function(ch) { return ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[ch]; }); },
    calculateSpiralWireLengthEach = function() { return 0; },
    getHangerLabel = function(key) { return key; }
  } = ctx;

  function shouldRefreshCompiler() {
    const state = getCompilerState() || {};
    return state.activePanelTab === 'comp' && state.compilerInited;
  }

  // ---- Global Price Book ----
  let priceBookCache = null; // loaded once on init, { '90el': { materialCost, laborHrs, sizeRules:{} }, ... }
  
  async function loadPriceBook() {
    await loadHangerDefaults();
    await loadTurningVaneDefaults();
    try {
      const all = await idbGetAll('priceBook');
      priceBookCache = {};
      for (const entry of all) priceBookCache[entry.key] = entry;
    } catch(e) {
      console.warn('[PriceBook] Could not load:', e);
      priceBookCache = {};
    }
    await seedLinerPriceBookEntries();
    await seedTurningVanePriceBookEntries();
    await clearStaleInsulationMaterialFromIDB();
  }

  async function seedTurningVanePriceBookEntries() {
    var migrateLegacy = localStorage.getItem('isplan_turning_vane_seed_version') !== TURNING_VANE_SEED_VERSION;
    var changed = false;

    async function upsertMaterial(key, seedValue, legacyValue) {
      var existing = priceBookCache ? priceBookCache[key] : null;
      var cur = existing && existing.materialCost != null ? parseFloat(existing.materialCost) : null;
      var shouldWrite = cur == null
        || (legacyValue != null && Math.abs(cur - legacyValue) < 0.02);
      if (!shouldWrite) return;
      await savePriceBookEntry(key, { key: key, materialCost: seedValue });
      changed = true;
    }

    await upsertMaterial(
      'rect-double-vane',
      TURNING_VANE_COMPONENT_DEFAULTS['rect-double-vane'].materialCost,
      LEGACY_TURNING_VANE_RATES['rect-double-vane']
    );
    await upsertMaterial(
      'rect-vane-rail',
      TURNING_VANE_COMPONENT_DEFAULTS['rect-vane-rail'].materialCostPerLf,
      LEGACY_TURNING_VANE_RATES['rect-vane-rail']
    );

    var mwList = [6, 8, 10, 12, 16, 20, 24, 30];
    for (var si = 0; si < mwList.length; si++) {
      var mw = mwList[si];
      var shopKey = 'rect-sqwing-mw' + mw + '-vane-shop';
      var seedShop = getSqwingVaneShopDefault(mw);
      if (seedShop == null) continue;
      await upsertMaterial(shopKey, seedShop, LEGACY_SQWING_VANE_SHOP_DEFAULTS[mw]);
    }

    var company = loadCompanyMaterialDefaults();
    var companyChanged = false;
    for (var ci = 0; ci < TURNING_VANE_ACCESSORY_KEYS.length; ci++) {
      var ckey = TURNING_VANE_ACCESSORY_KEYS[ci];
      var row = company[ckey];
      if (!row || row.materialCost == null) continue;
      var cval = parseFloat(row.materialCost);
      var cseed = ckey === 'rect-vane-rail'
        ? TURNING_VANE_COMPONENT_DEFAULTS['rect-vane-rail'].materialCostPerLf
        : TURNING_VANE_COMPONENT_DEFAULTS['rect-double-vane'].materialCost;
      if (isLegacyTurningVaneAccessoryRate(ckey, cval)) {
        company[ckey] = { materialCost: cseed };
        companyChanged = true;
      }
    }
    if (companyChanged) saveCompanyMaterialDefaults(company);

    if (migrateLegacy) {
      localStorage.setItem('isplan_turning_vane_seed_version', TURNING_VANE_SEED_VERSION);
    }
    if (changed) {
      console.info('[PriceBook] Seeded turning-vane platform defaults (v' + TURNING_VANE_SEED_VERSION + ')');
    }
  }

  async function seedLinerPriceBookEntries() {
    const costs = LINER_DEFAULTS.materialCostByKey || {};
    for (var i = 0; i < LINER_OPTIONS.length; i++) {
      var opt = LINER_OPTIONS[i];
      var existing = priceBookCache ? priceBookCache[opt.key] : null;
      if (existing && existing.materialCost != null) continue;
      var mc = costs[opt.key];
      if (mc == null) continue;
      await savePriceBookEntry(opt.key, { key: opt.key, materialCost: mc });
    }
  }

  async function clearStaleInsulationMaterialFromIDB() {
    // Remove any leftover IndexedDB entries for insulation material pricing.
    // These are no longer used — INSULATION_DEFAULTS is the single source of truth.
    var opts = INSULATION_DEFAULTS.thicknessOptions || [];
    for (var i = 0; i < opts.length; i++) {
      var pbKey = insulationWrapPriceBookKey(opts[i].value, INSULATION_DEFAULTS);
      if (priceBookCache && priceBookCache[pbKey]) {
        delete priceBookCache[pbKey].materialCost;
        await savePriceBookEntry(pbKey, priceBookCache[pbKey]);
      }
    }
  }
  
  function getPriceBookEntry(type, sizeA) {
    if (!priceBookCache) {
      const coOnly = getCompanyMaterialCost(type);
      return coOnly != null ? { materialCost: coOnly } : null;
    }
    const entry = priceBookCache[type];
    if (!entry) {
      const coOnly = getCompanyMaterialCost(type);
      return coOnly != null ? { materialCost: coOnly } : null;
    }
    // Check size-specific override first
    var merged = entry;
    if (entry.sizeRules && sizeA && entry.sizeRules[sizeA]) {
      merged = { ...entry, ...entry.sizeRules[sizeA] };
    }
    if (merged.materialCost == null) {
      const coMat = getCompanyMaterialCost(type);
      if (coMat != null) merged = { ...merged, materialCost: coMat };
    }
    return merged;
  }
  
  async function savePriceBookEntry(key, data) {
    // Audit log: record what changed before overwriting
    var prev = priceBookCache ? priceBookCache[key] : null;
    if (prev) {
      var changes = [];
      for (var p in data) {
        if (p === 'key') continue;
        var oldVal = prev[p] != null ? prev[p] : null;
        var newVal = data[p] != null ? data[p] : null;
        if (oldVal !== newVal) changes.push({ prop: p, old: oldVal, new: newVal });
      }
      if (changes.length > 0) _logPBOverride(key, changes);
    } else if (data.laborHrs != null || data.materialCost != null) {
      // New entry — log as first set
      var props = [];
      if (data.laborHrs != null) props.push({ prop: 'laborHrs', old: null, new: data.laborHrs });
      if (data.materialCost != null) props.push({ prop: 'materialCost', old: null, new: data.materialCost });
      if (props.length > 0) _logPBOverride(key, props);
    }
    const entry = { key, ...data };
    await idbPut('priceBook', entry);
    if (!priceBookCache) priceBookCache = {};
    priceBookCache[key] = entry;
  }
  
  function _logPBOverride(key, changes) {
    try {
      var log = JSON.parse(localStorage.getItem('isplan_pb_audit_log') || '[]');
      log.push({ ts: Date.now(), key: key, changes: changes });
      // Keep last 500 entries to avoid unbounded growth
      if (log.length > 500) log = log.slice(-500);
      localStorage.setItem('isplan_pb_audit_log', JSON.stringify(log));
    } catch (e) { /* silent — audit log is non-critical */ }
  }
  
  // Price Book UI
  const PRICE_BOOK_TABS = {
    rect: {
      label: 'Rectangular',
      sections: [
        { id: 'rect-shop', hasGauge: false, title: 'Shop Settings', isShopSettings: true, items: [] },
        { id: 'rect-fit', hasGauge: true, title: 'Fittings', hasShopAdder: true, items: [
          { key: 'rect-90el', label: '90\u00b0 Elbow' },
          { key: 'rect-45el', label: '45\u00b0 Elbow' },
          { key: 'rect-22el', label: '22.5\u00b0 Elbow' },
          { key: 'rect-tee', label: 'Tee-Wye' },
          { key: 'rectTap', label: 'Straight Tap' },
          { key: 'rect-tapIncreasedArea', label: 'Tap Increased Area' },
          { key: 'rect-wye', label: 'Wye' },
          { key: 'rect-lateral', label: '45\u00b0 Lateral' },
          { key: 'rect-reducer', label: 'Reducer' },
          { key: 'rect-eccReducer', label: 'Offset/Ecc Reducer' },
          { key: 'rect-sqwing', label: 'Square Wing EL' },
          { key: 'rect-endcap', label: 'End Cap' },
          { key: 'rect-transition', label: 'Rect to Round Trans.' },
          { key: 'rect-flex-conn', label: 'Flex Connector' },
          { key: 'rect-plenum', label: 'Plenum' },
        ]},
        { id: 'rect-duct', hasGauge: true, title: 'Ductwork (Auto-Calc)', isRectDuctCalc: true, items: [
          { key: 'duct-rect', label: 'Rect Duct (per ft)' },
        ]},
        { id: 'rect-liner', hasGauge: false, title: 'Internal Liner', items: [
          { key: 'liner-1', label: '1\u2033 Liner ($/SF)', isLiner: true },
          { key: 'liner-1.5', label: '1.5\u2033 Liner ($/SF)', isLiner: true },
        ]},
        { id: 'rect-acc', hasGauge: false, title: 'Accessories', hasShopAdder: true, items: [
          { key: 'rect-nosing', label: 'Nosing / Edging ($/LF)' },
          { key: 'rect-double-vane', label: 'Double Turning Vane ($/Ea)' },
          { key: 'rect-vane-rail', label: 'Vane Rail ($/LF)' },
          { key: 'rect-turning-vanes', label: 'Turning Vanes ($/Ea)' },
          { key: 'rect-access-door', label: 'Access Door ($/Ea)' },
          { key: 'rect-volume-damper', label: 'Volume Damper ($/Ea)' },
          { key: 'rect-fire-damper', label: 'Fire Damper ($/Ea)' },
  
          { key: 'rect-boot-12x12', label: 'Boot 12×12 ($/Ea)' },
          { key: 'rect-boot-14x14', label: 'Boot 14×14 ($/Ea)' },
          { key: 'rect-boot-15x15', label: 'Boot 15×15 ($/Ea)' },
          { key: 'rect-boot-18x18', label: 'Boot 18×18 ($/Ea)' },
          { key: 'rect-boot-20x20', label: 'Boot 20×20 ($/Ea)' },
          { key: 'rect-boot-30x20', label: 'Boot 30×20 RAC ($/Ea)' },
        ]},
      ]
    },
    round: {
      label: 'Round',
      sections: [
        { id: 'round-fit', hasGauge: true, title: 'Fittings', toggleType: true, items: [
          { key: 'spiral-90el', snapKey: 'snaplock-90el', label: '90° Elbow', sizes: [4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24] },
          { key: 'spiral-45el', snapKey: 'snaplock-45el', label: '45° Elbow', sizes: [4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24] },
          { key: 'spiral-22el', snapKey: 'snaplock-22el', label: '22.5° Elbow', sizes: [4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24] },
          { key: 'spiral-tee', snapKey: 'snaplock-tee', label: 'Tee-Wye', sizePairs: true, sizes: [4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24] },
          { key: 'spiral-saddle45y', snapKey: 'snaplock-saddle45y', label: 'Saddle 45° Wye', sizePairs: true, sizes: [4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24] },
          { key: 'spiral-lateral', snapKey: 'snaplock-lateral', label: '45° Lateral', sizePairs: true, sizes: [4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24] },
          { key: 'spiral-wye', snapKey: 'snaplock-wye', label: 'Wye', sizePairs: true, sizes: [4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24] },
          { key: 'spiral-reducer', snapKey: 'snaplock-reducer', label: 'Concentric Reducer', sizePairs: true, sizes: [4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24] },
          { key: 'spiral-eccReducer', snapKey: 'snaplock-eccReducer', label: 'Eccentric Reducer', sizePairs: true, sizes: [4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24] },
          { key: 'spiral-endcap', snapKey: 'snaplock-endcap', label: 'End Cap', sizes: [4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24] },
          { key: 'spiral-coupling', snapKey: 'snaplock-coupling', label: 'Coupling', sizes: [4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24] },
          { key: 'spiral-transition', snapKey: 'snaplock-transition', label: 'Round to Rect Trans.', sizes: [4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24] },
          { key: 'spiral-volume-damper', snapKey: 'snaplock-volume-damper', label: 'Volume Damper', sizes: [4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24] },
          { key: 'spiral-spin-in', snapKey: 'snaplock-spin-in', label: 'Spin-In / Tap', sizes: [4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24] },
          { key: 'spiral-starting-collar', snapKey: 'snaplock-starting-collar', label: 'Starting Collar', sizes: [4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24] },
  
          { key: 'spiral-flex-conn', snapKey: 'snaplock-flex-conn', label: 'Flex Connector', sizes: [4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24] },
          { key: 'spiral-tap', snapKey: 'snaplock-tap', label: 'Saddle Tap', sizePairs: true, sizes: [8, 10, 12, 14, 16, 18, 20] },
  
        ]},
        { id: 'round-duct', hasGauge: true, title: 'Ductwork', toggleType: true, items: [
          { key: 'duct-spiral-3', snapKey: 'duct-snaplock-3', label: '3\u2033' },
          { key: 'duct-spiral-4', snapKey: 'duct-snaplock-4', label: '4\u2033' },
          { key: 'duct-spiral-5', snapKey: 'duct-snaplock-5', label: '5\u2033' },
          { key: 'duct-spiral-6', snapKey: 'duct-snaplock-6', label: '6\u2033' },
          { key: 'duct-spiral-7', snapKey: 'duct-snaplock-7', label: '7\u2033' },
          { key: 'duct-spiral-8', snapKey: 'duct-snaplock-8', label: '8\u2033' },
          { key: 'duct-spiral-9', snapKey: 'duct-snaplock-9', label: '9\u2033' },
          { key: 'duct-spiral-10', snapKey: 'duct-snaplock-10', label: '10\u2033' },
          { key: 'duct-spiral-11', snapKey: null, label: '11\u2033' },
          { key: 'duct-spiral-12', snapKey: 'duct-snaplock-12', label: '12\u2033' },
          { key: 'duct-spiral-13', snapKey: null, label: '13\u2033' },
          { key: 'duct-spiral-14', snapKey: 'duct-snaplock-14', label: '14\u2033' },
          { key: 'duct-spiral-15', snapKey: null, label: '15\u2033' },
          { key: 'duct-spiral-16', snapKey: 'duct-snaplock-16', label: '16\u2033' },
          { key: 'duct-spiral-17', snapKey: null, label: '17\u2033' },
          { key: 'duct-spiral-18', snapKey: 'duct-snaplock-18', label: '18\u2033' },
          { key: 'duct-spiral-20', snapKey: 'duct-snaplock-20', label: '20\u2033' },
          { key: 'duct-spiral-22', snapKey: 'duct-snaplock-22', label: '22\u2033' },
          { key: 'duct-spiral-24', snapKey: 'duct-snaplock-24', label: '24\u2033' },
          { key: 'duct-spiral-26', snapKey: null, label: '26\u2033' },
          { key: 'duct-spiral-28', snapKey: null, label: '28\u2033' },
          { key: 'duct-spiral-30', snapKey: null, label: '30\u2033' },
          { key: 'duct-spiral-32', snapKey: null, label: '32\u2033' },
          { key: 'duct-spiral-34', snapKey: null, label: '34\u2033' },
          { key: 'duct-spiral-36', snapKey: null, label: '36\u2033' },
        ]},
        { id: 'round-flex', hasGauge: false, title: 'Flex Duct (per 25ft roll)', toggleType: false, flexToggle: true, items: [
          { key: 'flex-black-4',  altKey: 'flex-silver-4',  label: '4\u2033' },
          { key: 'flex-black-5',  altKey: 'flex-silver-5',  label: '5\u2033' },
          { key: 'flex-black-6',  altKey: 'flex-silver-6',  label: '6\u2033' },
          { key: 'flex-black-7',  altKey: 'flex-silver-7',  label: '7\u2033' },
          { key: 'flex-black-8',  altKey: 'flex-silver-8',  label: '8\u2033' },
          { key: 'flex-black-9',  altKey: 'flex-silver-9',  label: '9\u2033' },
          { key: 'flex-black-10', altKey: 'flex-silver-10', label: '10\u2033' },
          { key: 'flex-black-12', altKey: 'flex-silver-12', label: '12\u2033' },
          { key: 'flex-black-14', altKey: 'flex-silver-14', label: '14\u2033' },
          { key: 'flex-black-16', altKey: 'flex-silver-16', label: '16\u2033' },
          { key: 'flex-black-18', altKey: 'flex-silver-18', label: '18\u2033' },
          { key: 'flex-black-20', altKey: 'flex-silver-20', label: '20\u2033' },
        ]},
      ]
    },
    oval: {
      label: 'Oval',
      sections: [
        { id: 'oval-fit', hasGauge: true, title: 'Fittings', items: [
          { key: 'oval-90el', label: '90\u00b0 Elbow' },
          { key: 'oval-45el', label: '45\u00b0 Elbow' },
          { key: 'oval-tee', label: 'Tee' },
          { key: 'oval-saddle45y', label: 'Saddle 45\u00b0 Wye' },
          { key: 'oval-reducer', label: 'Reducer' },
          { key: 'oval-endcap', label: 'End Cap' },
          { key: 'oval-transition', label: 'Oval to Round Trans.' },
        ]},
        { id: 'oval-duct', hasGauge: true, title: 'Ductwork', items: [
          { key: 'duct-oval', label: 'Oval Duct (per ft)' },
        ]},
      ]
    },
    hangers: {
      label: 'Hangers',
      sections: [
        { id: 'hanger-main', hasGauge: false, title: 'Hanger Supports', isHangerCatalog: true, items: [] },
        { id: 'hanger-hardware', hasGauge: false, title: 'Hanger Hardware', isHangerCatalog: true, family: 'hardware', items: [] },
      ]
    },
    pipe: {
      label: 'Pipe',
      sections: [
        { id: 'pipe-pvc-run', hasGauge: false, title: 'PVC Pipe ($/LF)', pipeSpecs: [
          { id: 'sch40-solid', label: 'Sch40 Solid' },
          { id: 'sch40-foam', label: 'Sch40 Foam' },
          { id: 'sch80', label: 'Sch80' },
        ], items: [
          { key: 'pipe-pvc-1/2', label: '1/2\u2033 PVC' },
          { key: 'pipe-pvc-3/4', label: '3/4\u2033 PVC' },
          { key: 'pipe-pvc-1', label: '1\u2033 PVC' },
          { key: 'pipe-pvc-1-1/4', label: '1-1/4\u2033 PVC' },
          { key: 'pipe-pvc-1-1/2', label: '1-1/2\u2033 PVC' },
        ]},
        { id: 'pipe-cpvc-run', hasGauge: false, title: 'CPVC Pipe ($/LF)', pipeSpecs: [
          { id: 'sch40-solid', label: 'Sch40' },
          { id: 'sch80', label: 'Sch80' },
        ], items: [
          { key: 'pipe-cpvc-1/2', label: '1/2\u2033 CPVC' },
          { key: 'pipe-cpvc-3/4', label: '3/4\u2033 CPVC' },
          { key: 'pipe-cpvc-1', label: '1\u2033 CPVC' },
          { key: 'pipe-cpvc-1-1/4', label: '1-1/4\u2033 CPVC' },
          { key: 'pipe-cpvc-1-1/2', label: '1-1/2\u2033 CPVC' },
        ]},
        { id: 'pipe-abs-run', hasGauge: false, title: 'ABS DWV Pipe ($/LF)', pipeBadge: 'DWV', items: [
          { key: 'pipe-abs-1/2', label: '1/2\u2033 ABS' },
          { key: 'pipe-abs-3/4', label: '3/4\u2033 ABS' },
          { key: 'pipe-abs-1', label: '1\u2033 ABS' },
          { key: 'pipe-abs-1-1/4', label: '1-1/4\u2033 ABS' },
          { key: 'pipe-abs-1-1/2', label: '1-1/2\u2033 ABS' },
        ]},
        { id: 'pipe-copper-soft-run', hasGauge: false, title: 'Soft Copper ($/LF)', pipeBadge: 'ACR', items: [
          { key: 'pipe-copper-soft-1/4', label: '1/4\u2033 Soft Cu' },
          { key: 'pipe-copper-soft-3/8', label: '3/8\u2033 Soft Cu' },
          { key: 'pipe-copper-soft-1/2', label: '1/2\u2033 Soft Cu' },
          { key: 'pipe-copper-soft-5/8', label: '5/8\u2033 Soft Cu' },
          { key: 'pipe-copper-soft-3/4', label: '3/4\u2033 Soft Cu' },
          { key: 'pipe-copper-soft-7/8', label: '7/8\u2033 Soft Cu' },
        ]},
        { id: 'pipe-copper-hard-run', hasGauge: false, title: 'Hard Copper ($/LF)', pipeSpecs: [
          { id: 'type-l', label: 'Type L' },
          { id: 'type-m', label: 'Type M' },
        ], items: [
          { key: 'pipe-copper-hard-1/4', label: '1/4\u2033 Hard Cu' },
          { key: 'pipe-copper-hard-3/8', label: '3/8\u2033 Hard Cu' },
          { key: 'pipe-copper-hard-1/2', label: '1/2\u2033 Hard Cu' },
          { key: 'pipe-copper-hard-5/8', label: '5/8\u2033 Hard Cu' },
          { key: 'pipe-copper-hard-3/4', label: '3/4\u2033 Hard Cu' },
          { key: 'pipe-copper-hard-7/8', label: '7/8\u2033 Hard Cu' },
        ]},
        { id: 'pipe-pvc-fit', hasGauge: false, title: 'PVC Elbows ($/EA)', pipeSpecs: [
          { id: 'sch40-solid', label: 'Sch40 Solid' },
          { id: 'sch40-foam', label: 'Sch40 Foam' },
          { id: 'sch80', label: 'Sch80' },
        ], items: [
          { key: 'pipe-pvc-90el-1/2', label: 'PVC 90° 1/2\u2033' },
          { key: 'pipe-pvc-90el-3/4', label: 'PVC 90° 3/4\u2033' },
          { key: 'pipe-pvc-90el-1', label: 'PVC 90° 1\u2033' },
          { key: 'pipe-pvc-45el-3/4', label: 'PVC 45° 3/4\u2033' },
          { key: 'pipe-pvc-22el-3/4', label: 'PVC 22.5° 3/4\u2033' },
        ]},
        { id: 'pipe-cpvc-fit', hasGauge: false, title: 'CPVC Elbows ($/EA)', pipeSpecs: [
          { id: 'sch40-solid', label: 'Sch40' },
          { id: 'sch80', label: 'Sch80' },
        ], items: [
          { key: 'pipe-cpvc-90el-1/2', label: 'CPVC 90° 1/2\u2033' },
          { key: 'pipe-cpvc-90el-3/4', label: 'CPVC 90° 3/4\u2033' },
          { key: 'pipe-cpvc-90el-1', label: 'CPVC 90° 1\u2033' },
          { key: 'pipe-cpvc-45el-3/4', label: 'CPVC 45° 3/4\u2033' },
          { key: 'pipe-cpvc-22el-3/4', label: 'CPVC 22.5° 3/4\u2033' },
        ]},
        { id: 'pipe-abs-fit', hasGauge: false, title: 'ABS Elbows ($/EA)', pipeBadge: 'DWV', items: [
          { key: 'pipe-abs-90el-1/2', label: 'ABS 90° 1/2\u2033' },
          { key: 'pipe-abs-90el-3/4', label: 'ABS 90° 3/4\u2033' },
          { key: 'pipe-abs-90el-1', label: 'ABS 90° 1\u2033' },
          { key: 'pipe-abs-45el-3/4', label: 'ABS 45° 3/4\u2033' },
          { key: 'pipe-abs-22el-3/4', label: 'ABS 22.5° 3/4\u2033' },
        ]},
        { id: 'pipe-copper-soft-fit', hasGauge: false, title: 'Soft Copper Elbows ($/EA)', pipeBadge: 'ACR', items: [
          { key: 'pipe-copper-soft-90el-3/8', label: 'Soft Cu 90° 3/8\u2033' },
          { key: 'pipe-copper-soft-90el-1/2', label: 'Soft Cu 90° 1/2\u2033' },
          { key: 'pipe-copper-soft-90el-5/8', label: 'Soft Cu 90° 5/8\u2033' },
          { key: 'pipe-copper-soft-45el-3/8', label: 'Soft Cu 45° 3/8\u2033' },
          { key: 'pipe-copper-soft-22el-3/8', label: 'Soft Cu 22.5° 3/8\u2033' },
        ]},
        { id: 'pipe-copper-hard-fit', hasGauge: false, title: 'Hard Copper Elbows ($/EA)', pipeSpecs: [
          { id: 'type-l', label: 'Type L' },
          { id: 'type-m', label: 'Type M' },
        ], items: [
          { key: 'pipe-copper-hard-90el-3/8', label: 'Hard Cu 90° 3/8\u2033' },
          { key: 'pipe-copper-hard-90el-1/2', label: 'Hard Cu 90° 1/2\u2033' },
          { key: 'pipe-copper-hard-90el-5/8', label: 'Hard Cu 90° 5/8\u2033' },
          { key: 'pipe-copper-hard-45el-3/8', label: 'Hard Cu 45° 3/8\u2033' },
        ]},
        { id: 'pipe-insert-fit', hasGauge: false, title: 'Pipe Insert Fittings ($/EA)', items: [
          { key: 'pipe-pvc-coupling-3/4', label: 'PVC Coupling 3/4\u2033' },
          { key: 'pipe-pvc-cap-3/4', label: 'PVC Cap 3/4\u2033' },
          { key: 'pipe-pvc-plug-3/4', label: 'PVC Plug 3/4\u2033' },
          { key: 'pipe-pvc-ptrap-3/4', label: 'PVC P-Trap 3/4\u2033' },
          { key: 'pipe-pvc-ptrap-1', label: 'PVC P-Trap 1\u2033' },
          { key: 'pipe-copper-hard-ptrap-3/4', label: 'Hard Cu P-Trap 3/4\u2033' },
          { key: 'pipe-copper-hard-tee-3/4', label: 'Hard Cu Tee 3/4\u2033' },
          { key: 'pipe-copper-hard-cap-3/4', label: 'Hard Cu Cap 3/4\u2033' },
          { key: 'pipe-copper-hard-plug-3/4', label: 'Hard Cu Plug 3/4\u2033' },
          { key: 'pipe-pvc-reducer-3/4', label: 'PVC Reducer 3/4\u2033' },
          { key: 'pipe-pvc-ball-valve-3/4', label: 'PVC Ball Valve 3/4\u2033' },
          { key: 'pipe-pvc-gate-valve-3/4', label: 'PVC Gate Valve 3/4\u2033' },
          { key: 'pipe-pvc-tee-3/4', label: 'PVC Tee 3/4\u2033' },
          { key: 'pipe-copper-soft-coupling-1/2', label: 'Soft Cu Coupling 1/2\u2033' },
          { key: 'pipe-copper-soft-ball-valve-1/2', label: 'Soft Cu Ball Valve 1/2\u2033' },
          { key: 'pipe-copper-hard-coupling-1/2', label: 'Hard Cu Coupling 1/2\u2033' },
          { key: 'pipe-copper-hard-ball-valve-1/2', label: 'Hard Cu Ball Valve 1/2\u2033' },
          { key: 'pipe-cpvc-coupling-3/4', label: 'CPVC Coupling 3/4\u2033' },
        ]},
        { id: 'pipe-joints', hasGauge: false, title: 'Pipe Joint Consumables ($/socket)', isPipeJointCatalog: true, items: [] },
      ]
    },
    insulation: {
      label: 'Insulation',
      sections: [
        { id: 'insulation-wrap', title: 'Fiberglass Duct Wrap', isInsulationCatalog: true, items: [] },
      ]
    }
  };
  
  var pbCollapsed = {};
  var pbGauge = { 'round-fit': '26', 'round-duct': '26', 'rect-fit': '26', 'rect-duct': '26', 'oval-fit': '26', 'oval-duct': '26' }; // active gauge per section
  var pbPipeSpec = {}; // sectionId → sch40-solid | sch40-foam | sch80
  var pbRectDuctExample = { w: '12', h: '12', liner: '1.5', lengthFt: '10' };
  var pbSqwingExample = { w: '24', h: '12', liner: '0' };
  var activePBTab = 'rect';
  var pbRoundType = { 'round-fit': 'spiral', 'round-duct': 'spiral' }; // toggle: 'spiral' or 'snaplock'
  var pbFlexColor = { 'round-flex': 'black' }; // toggle: 'black' or 'silver'
  var pbExpandedItems = {}; // tracks which fitting rows are expanded to show per-size pricing
  var pbExpandedAssemblies = {}; // tracks expanded hanger assembly pricing details
  var pbPerimClass = { 'rect-fit': 0 }; // active perimeter class index per section (rect duct)
  var pbMinWidthClass = { 'rect-fit': 0 }; // active min-width class index per section (rect fittings)
  var pbLinerActive = LINER_DEFAULTS.takeoffDefaults?.priceBookIncludeLinerInRectCalc !== false;
  var pbActiveLiner = LINER_DEFAULTS.takeoffDefaults?.defaultActiveLinerKey || 'liner-1.5';
  var pbInsulationLaborMode = 'perim'; // 'perim' = rect/oval perimeter ranges, 'dia' = round diameter ranges
  var pbInsulationPerimClassIdx = 2;
  var pbInsulationDiaClassIdx = 3;
  var pbInsulationPanels = { settings: false, labor: false, previews: false }; // false = expanded
  var pbInsulationPreviewOpen = { rect: true, spiral: true, snaplock: true, oval: true };
  
  // SMACNA galvanized sheet metal weights (lbs per SF) by gauge
  var SHEET_METAL_WEIGHT = {
    '26': 1.031,
    '24': 1.406,
    '22': 1.781,
    '20': 2.156,
    '18': 2.781
  };
  
  // Duct weight per linear foot by perimeter (inches) and gauge — from vendor table
  // Key: perimeterInches, Value: { '26': lbs/LF, '24': lbs/LF, '22': lbs/LF }
  // DUCT_WEIGHT_PER_LF — imported from price-defaults.js
  
  // Lookup duct weight/LF for a perimeter class using closest data point
  function getDuctWeightPerLF(perimIn, gauge) {
    var keys = Object.keys(DUCT_WEIGHT_PER_LF).map(Number).sort(function(a,b){return a-b;});
    // Find closest key <= perimIn, or first key if smaller
    var best = keys[0];
    for (var i = 0; i < keys.length; i++) {
      if (keys[i] <= perimIn) best = keys[i];
      else break;
    }
    var entry = DUCT_WEIGHT_PER_LF[best];
    return entry ? (entry[gauge] || entry['26'] || 0) : 0;
  }
  
  // Shop settings defaults (stored in priceBookCache under 'shop-settings' key)
  // SHOP_DEFAULTS — imported from price-defaults.js
  
  // Labor categories — only certain categories apply to certain item types
  // LABOR_CATEGORIES — imported from price-defaults.js
  
  var activeLaborCat = 'rough'; // default active labor category
  
  function getLaborCatForSection(sectionId) {
    // Map section types to applicable categories
    var type = 'duct';
    if (sectionId && sectionId.indexOf('-fit') !== -1) type = 'fitting';
    else if (sectionId && sectionId.indexOf('-acc') !== -1) type = 'accessory';
    else if (sectionId && sectionId.indexOf('-equip') !== -1) type = 'equipment';
    return LABOR_CATEGORIES.filter(function(c) { return c.applies.indexOf(type) !== -1; });
  }
  
  // Reference data per rectangular fitting type (read-only)
  // cuts: fabrication complexity reference
  // RECT_FITTING_REF, RECT_FITTING_SA, calcRectFittingSA — imported from price-defaults.js
  
  // Gauge → lbs per SF (galvanized sheet metal)
  function getGaugeWeightPerSF(gauge) {
    if (gauge === '22') return 1.406;
    if (gauge === '24') return 1.156;
    return 0.906; // 26ga default
  }
  
  // For rect-transition, the round end diameter defaults to min(W, H).
  function getTransitionBranchDims(fittingKey, W, H) {
    if (fittingKey !== 'rect-transition') return { bW: undefined, bH: undefined };
    var roundDia = Math.min(W, H);
    return { bW: roundDia, bH: roundDia };
  }

  // Auto-calc raw material cost for a rect fitting from W×H, gauge
  function calcRectFittingRawCost(fittingKey, widthIn, heightIn, gauge, branchW, branchH) {
    if (!RECT_FITTING_SA[fittingKey]) return null;
    if (branchW == null && branchH == null) {
      var tb = getTransitionBranchDims(fittingKey, widthIn, heightIn);
      branchW = tb.bW;
      branchH = tb.bH;
    }
    var sa = calcRectFittingSA(fittingKey, widthIn, heightIn, branchW, branchH);
    var shop = getShopSettings();
    var weightPerSF = getGaugeWeightPerSF(gauge);
    return sa * weightPerSF * (shop.sheetMetalPricePerLb || 0);
  }
  
  // Get active liner $/SF from Price Book (0 if no liner selected or liner toggle off)
  function getActiveLinerPricePerSF() {
    if (!pbLinerActive || !pbActiveLiner) return 0;
    return getLinerMaterialCostPerSF(pbActiveLiner, priceBookCache);
  }

  function getLinerPricePerSFByThickness(thicknessIn) {
    var opt = LINER_OPTIONS.find(function(o) { return o.thickness === parseFloat(thicknessIn); });
    if (!opt) return 0;
    return getLinerMaterialCostPerSF(opt.key, priceBookCache);
  }
  
  function getShopSettings() {
    var saved = priceBookCache ? priceBookCache['shop-settings'] : null;
    if (saved) {
      var s = {};
      for (var k in SHOP_DEFAULTS) s[k] = saved[k] != null ? saved[k] : SHOP_DEFAULTS[k];
      return s;
    }
    return Object.assign({}, SHOP_DEFAULTS);
  }
  
  // Calculate rect duct raw material cost per LF from perimeter and gauge using vendor weight table
  function calcRectDuctRawPerLF(perimeterIn, gauge) {
    var shop = getShopSettings();
    var weightPerLF = getDuctWeightPerLF(perimeterIn, gauge);
    var rawMaterialPerLF = weightPerLF * (shop.sheetMetalPricePerLb || 0);
    return {
      perimeterIn: perimeterIn,
      weightPerLF: weightPerLF,
      rawMaterialPerLF: rawMaterialPerLF
    };
  }
  
  // SPIRAL_DEFAULTS, SNAPLOCK_DEFAULTS — imported from price-defaults.js
  
  function getGaugesForSection(sectionId) {
    if (sectionId && sectionId.indexOf('hanger-') === 0) return null;
    if (sectionId && sectionId.indexOf('insulation-') === 0) return null;
    if (sectionId === 'round-flex') return null;
    // Respect per-section hasGauge (pipe, liner, accessories, shop, etc.)
    var tab = PRICE_BOOK_TABS[activePBTab];
    if (tab && tab.sections) {
      for (var i = 0; i < tab.sections.length; i++) {
        if (tab.sections[i].id === sectionId) {
          if (tab.sections[i].hasGauge === false) return null;
          break;
        }
      }
    }
    if (sectionId && sectionId.indexOf('pipe-') === 0) return null;
    return ['26', '24', '22'];
  }
  
  function getMaterialForGauge(key, gauge) {
    // Check user-saved price first
    var gKey = key + '-g' + gauge;
    var saved = priceBookCache ? priceBookCache[gKey] : null;
    if (saved && saved.materialCost != null) return saved.materialCost;
    var company = getCompanyMaterialCost(gKey);
    if (company != null) return company;
    var savedBase = priceBookCache ? priceBookCache[key] : null;
    if (savedBase && savedBase.materialCost != null) return savedBase.materialCost;
    company = getCompanyMaterialCost(key);
    if (company != null) return company;
    // Fall back to defaults - check both spiral and snap lock tables
    var def = SPIRAL_DEFAULTS[key];
    if (def && def[gauge] != null) return def[gauge];
    var slDef = SNAPLOCK_DEFAULTS[key];
    if (slDef && slDef[gauge] != null) return slDef[gauge];
    // Size-pair keys use 'x' separator (e.g. spiral-reducer-14x12) but defaults use '-' (e.g. snaplock-reducer-14-12)
    if (key.indexOf('x') !== -1) {
      var dashKey = key.replace('x', '-');
      var defDash = SPIRAL_DEFAULTS[dashKey];
      if (defDash && defDash[gauge] != null) return defDash[gauge];
      var slDefDash = SNAPLOCK_DEFAULTS[dashKey];
      if (slDefDash && slDefDash[gauge] != null) return slDefDash[gauge];
      // Fall back to inlet-only key (e.g. spiral-reducer-14x4 → spiral-reducer-14)
      var inletKey = key.substring(0, key.indexOf('x'));
      var defInlet = SPIRAL_DEFAULTS[inletKey];
      if (defInlet && defInlet[gauge] != null) return defInlet[gauge];
      var slDefInlet = SNAPLOCK_DEFAULTS[inletKey];
      if (slDefInlet && slDefInlet[gauge] != null) return slDefInlet[gauge];
    }
    // Saddle tap defaults
    var stDef = SPIRAL_TAP_DEFAULTS[key];
    if (stDef && stDef[gauge] != null) return stDef[gauge];
    var sltDef = SNAPLOCK_TAP_DEFAULTS[key];
    if (sltDef && sltDef[gauge] != null) return sltDef[gauge];
    if (key.indexOf('x') !== -1) {
      var dashKey2 = key.replace('x', '-');
      var stDefDash = SPIRAL_TAP_DEFAULTS[dashKey2];
      if (stDefDash && stDefDash[gauge] != null) return stDefDash[gauge];
      var sltDefDash = SNAPLOCK_TAP_DEFAULTS[dashKey2];
      if (sltDefDash && sltDefDash[gauge] != null) return sltDefDash[gauge];
    }
    return null;
  }
  
  // Price Book panel - drag, resize, persist position/size
  var _pbDrag = null;
  var _pbResize = null;
  
  function pbRestoreLayout() {
    var saved = localStorage.getItem('pbLayout');
    if (saved) {
      try { return JSON.parse(saved); } catch(e) {}
    }
    return null;
  }
  
  function pbSaveLayout() {
    var panel = document.getElementById('priceBookPanel');
    if (!panel) return;
    var layout = {
      left: panel.style.left,
      top: panel.style.top,
      width: panel.style.width,
      height: panel.style.height,
      collapsed: pbCollapsed,
      gauge: pbGauge,
      roundType: pbRoundType,
      perimClass: pbPerimClass,
      minWidthClass: pbMinWidthClass,
      expandedAssemblies: pbExpandedAssemblies,
      laborCat: activeLaborCat,
      tab: activePBTab,
      linerActive: pbLinerActive,
      activeLiner: pbActiveLiner,
      insulationPanels: pbInsulationPanels,
      insulationPreviewOpen: pbInsulationPreviewOpen,
      insulationLaborMode: pbInsulationLaborMode,
      insulationPerimClassIdx: pbInsulationPerimClassIdx,
      insulationDiaClassIdx: pbInsulationDiaClassIdx,
      sqwingExample: pbSqwingExample
    };
    localStorage.setItem('pbLayout', JSON.stringify(layout));
  }
  
  function pbApplyLayout(panel) {
    var layout = pbRestoreLayout();
    if (layout) {
      // Clamp saved position so panel stays on-screen
      var x = parseInt(layout.left) || 0;
      var y = parseInt(layout.top) || 0;
      var pw = parseInt(layout.width) || 500;
      x = Math.max(-pw + 80, Math.min(window.innerWidth - 80, x));
      y = Math.max(0, Math.min(window.innerHeight - 40, y));
      panel.style.left = x + 'px';
      panel.style.top = y + 'px';
      if (layout.width) panel.style.width = layout.width;
      if (layout.height) panel.style.height = layout.height;
      if (layout.collapsed) pbCollapsed = layout.collapsed;
      if (layout.gauge) {
        // Merge saved gauges with defaults (handles renamed section IDs)
        for (var gk in layout.gauge) {
          pbGauge[gk] = layout.gauge[gk];
        }
      }
      if (layout.roundType) {
        for (var rk in layout.roundType) {
          pbRoundType[rk] = layout.roundType[rk];
        }
      }
      if (layout.perimClass) {
        for (var pk in layout.perimClass) pbPerimClass[pk] = layout.perimClass[pk];
      }
      if (layout.minWidthClass) {
        for (var mwk in layout.minWidthClass) pbMinWidthClass[mwk] = layout.minWidthClass[mwk];
      }
      if (layout.expandedAssemblies) pbExpandedAssemblies = layout.expandedAssemblies;
      if (layout.linerActive != null) pbLinerActive = layout.linerActive;
      if (layout.activeLiner) pbActiveLiner = layout.activeLiner;
      if (layout.laborCat) activeLaborCat = layout.laborCat;
      if (layout.tab) activePBTab = layout.tab === 'addons' ? 'insulation' : layout.tab;
      if (layout.insulationPanels) pbInsulationPanels = Object.assign({ settings: false, labor: false, previews: false }, layout.insulationPanels);
      if (layout.insulationPreviewOpen) pbInsulationPreviewOpen = Object.assign({ rect: true, spiral: true, snaplock: true, oval: true }, layout.insulationPreviewOpen);
      if (layout.insulationLaborMode) pbInsulationLaborMode = layout.insulationLaborMode;
      if (layout.insulationPerimClassIdx != null) pbInsulationPerimClassIdx = layout.insulationPerimClassIdx;
      if (layout.insulationDiaClassIdx != null) pbInsulationDiaClassIdx = layout.insulationDiaClassIdx;
      if (layout.sqwingExample) {
        for (var sqk in layout.sqwingExample) pbSqwingExample[sqk] = layout.sqwingExample[sqk];
      }
    } else {
      panel.style.width = '480px';
      panel.style.height = '520px';
      panel.style.left = (window.innerWidth - 480) / 2 + 'px';
      panel.style.top = (window.innerHeight - 520) / 2 + 'px';
      if (LINER_DEFAULTS.takeoffDefaults?.priceBookIncludeLinerInRectCalc !== false) {
        pbLinerActive = true;
        pbActiveLiner = LINER_DEFAULTS.takeoffDefaults?.defaultActiveLinerKey || 'liner-1.5';
      }
    }
  }
  
  function pbInitDrag() {
    var titleBar = document.getElementById('pbTitleBar');
    var panel = document.getElementById('priceBookPanel');
    titleBar.addEventListener('mousedown', function(e) {
      if (e.target.tagName === 'BUTTON') return;
      _pbDrag = { startX: e.clientX, startY: e.clientY, origLeft: parseInt(panel.style.left) || 0, origTop: parseInt(panel.style.top) || 0 };
      e.preventDefault();
    });
    titleBar.addEventListener('dblclick', function() {
      var w = parseInt(panel.style.width) || 500;
      var h = parseInt(panel.style.height) || 520;
      panel.style.left = Math.max(40, (window.innerWidth - w) / 2) + 'px';
      panel.style.top = Math.max(40, (window.innerHeight - h) / 2) + 'px';
      pbSaveLayout();
    });
    var resizeHandle = document.getElementById('pbResizeHandle');
    resizeHandle.addEventListener('mousedown', function(e) {
      _pbResize = { startX: e.clientX, startY: e.clientY, origW: panel.offsetWidth, origH: panel.offsetHeight };
      e.preventDefault();
      e.stopPropagation();
    });
    document.addEventListener('mousemove', function(e) {
      if (_pbDrag) {
        var x = _pbDrag.origLeft + e.clientX - _pbDrag.startX;
        var y = _pbDrag.origTop + e.clientY - _pbDrag.startY;
        x = Math.max(-panel.offsetWidth + 80, Math.min(window.innerWidth - 80, x));
        y = Math.max(0, Math.min(window.innerHeight - 40, y));
        panel.style.left = x + 'px';
        panel.style.top = y + 'px';
      }
      if (_pbResize) {
        var newW = Math.max(340, _pbResize.origW + e.clientX - _pbResize.startX);
        var newH = Math.max(250, _pbResize.origH + e.clientY - _pbResize.startY);
        panel.style.width = newW + 'px';
        panel.style.height = newH + 'px';
      }
    });
    document.addEventListener('mouseup', function() {
      if (_pbDrag || _pbResize) { _pbDrag = null; _pbResize = null; pbSaveLayout(); }
    });
  }
  
  window.openPriceBook = function() {
    var panel = document.getElementById('priceBookPanel');
    if (panel.style.display === 'flex') { closePriceBook(); return; } // toggle
    pbApplyLayout(panel);
    panel.style.display = 'flex';
    try { renderPriceBook(); } catch(e) {
      console.error('[PriceBook]', e);
      document.getElementById('priceBookContent').innerHTML = '<div style="color:#e94560;padding:12px">Error: ' + e.message + '</div>';
    }
  };
  
  window.closePriceBook = function() {
    pbSaveLayout();
    document.getElementById('priceBookPanel').style.display = 'none';
  };
  
  window.setPBTab = function(tab) {
    activePBTab = tab;
    renderPriceBook();
    pbSaveLayout();
  };
  
  window.togglePBSection = function(sectionId) {
    pbCollapsed[sectionId] = !pbCollapsed[sectionId];
    renderPriceBook();
    pbSaveLayout();
  };
  
  window.togglePBAssembly = function(key) {
    pbExpandedAssemblies[key] = !pbExpandedAssemblies[key];
    renderPriceBook();
    pbSaveLayout();
  };
  
  window.setPBGauge = function(sectionId, gauge) {
    pbGauge[sectionId] = gauge;
    renderPriceBook();
  };

  window.setPBPipeSpec = function(sectionId, specId) {
    pbPipeSpec[sectionId] = specId;
    renderPriceBook();
  };

  function findPBSection(sectionId) {
    var tab = PRICE_BOOK_TABS[activePBTab];
    if (!tab || !tab.sections) return null;
    for (var i = 0; i < tab.sections.length; i++) {
      if (tab.sections[i].id === sectionId) return tab.sections[i];
    }
    return null;
  }

  /** Remap base pipe key for schedule/construction (Sch40 foam, Sch80, copper Type M). Type L / Sch40 solid keep legacy keys. */
  function remapPipeKeyForSpec(baseKey, specId) {
    if (!baseKey || !specId || specId === 'sch40-solid' || specId === 'type-l') return baseKey;
    if (specId === 'sch40-foam') {
      return String(baseKey).replace(/^pipe-(pvc|cpvc|abs)-/, 'pipe-$1-sch40-foam-');
    }
    if (specId === 'sch80') {
      return String(baseKey).replace(/^pipe-(pvc|cpvc|abs)-/, 'pipe-$1-sch80-');
    }
    if (specId === 'type-m') {
      return String(baseKey).replace(/^pipe-copper-hard-/, 'pipe-copper-hard-type-m-');
    }
    return baseKey;
  }

  function resolvePipePBItem(item, sectionId) {
    var sec = findPBSection(sectionId);
    if (!sec || !sec.pipeSpecs || !sec.pipeSpecs.length) return item;
    var specId = pbPipeSpec[sectionId] || sec.pipeSpecs[0].id;
    var key = remapPipeKeyForSpec(item.key, specId);
    var label = item.label || '';
    if (specId === 'sch40-foam') {
      label = label.replace(/\bPVC\b/g, 'PVC Foam').replace(/\bCPVC\b/g, 'CPVC Foam');
    } else if (specId === 'sch80') {
      label = label.replace(/\bPVC\b/g, 'PVC Sch80').replace(/\bCPVC\b/g, 'CPVC Sch80');
    } else if (specId === 'type-m') {
      label = label.replace(/\bHard Cu\b/g, 'Hard Cu Type M');
    } else if (specId === 'type-l') {
      label = label.replace(/\bHard Cu\b/g, 'Hard Cu Type L');
    }
    if (key === item.key && label === item.label) return item;
    return { key: key, label: label, altKey: item.altKey, isLiner: item.isLiner };
  }

  
  window.togglePBRoundType = function(sectionId) {
    var current = pbRoundType[sectionId] || 'spiral';
    pbRoundType[sectionId] = current === 'spiral' ? 'snaplock' : 'spiral';
    renderPriceBook();
    pbSaveLayout();
  };
  
  window.togglePBFlexColor = function(sectionId) {
    var current = pbFlexColor[sectionId] || 'black';
    pbFlexColor[sectionId] = current === 'black' ? 'silver' : 'black';
    renderPriceBook();
  };
  
  window.togglePBItemExpand = function(itemKey) {
    // Don't collapse if a radar chart is open for a child of this item
    if (pbExpandedItems[itemKey] && radarChartTarget && radarChartTarget.indexOf(itemKey) === 0) return;
    pbExpandedItems[itemKey] = !pbExpandedItems[itemKey];
    renderPriceBook();
  };
  
  
  
  window.togglePBSizePairExpand = function(pairKey) {
    pbExpandedItems[pairKey] = !pbExpandedItems[pairKey];
    renderPriceBook();
  };
  
  
  
  // Build labor-category-aware key: appends '-lc-{category}' to base key for laborHrs
  function lhCatKey(baseKey, cat) {
    return baseKey + '-lc-' + (cat || activeLaborCat);
  }
  
  function _insulationLaborRootKey(baseKey) {
    return baseKey.replace(/-(perim|dia)-\d+$/, '');
  }

  // Resolve labor default: check size-specific key first, then base key
  function _laborDefault(baseKey, catKey) {
    // 1. Company-wide defaults (localStorage) — user's saved overrides for all projects
    var cd = _loadCompanyLabor();
    var cdKey = baseKey + '-lc-' + catKey;
    if (cd[cdKey] && cd[cdKey].laborHrs != null) return cd[cdKey].laborHrs;
    // Try base key fallback in company defaults
    var cdBase = baseKey.replace(/-(mw)?\d+(x\d+)?$/, '') + '-lc-' + catKey;
    if (cdBase !== cdKey && cd[cdBase] && cd[cdBase].laborHrs != null) return cd[cdBase].laborHrs;
    var insRoot = _insulationLaborRootKey(baseKey);
    if (insRoot !== baseKey) {
      var cdIns = insRoot + '-lc-' + catKey;
      if (cd[cdIns] && cd[cdIns].laborHrs != null) return cd[cdIns].laborHrs;
    }
    // 2. Hanger seed defaults (hangers-defaults.json)
    if (isHangerLaborKey(baseKey)) {
      var hangerSeed = getHangerSeedLaborDefault(baseKey, catKey);
      if (hangerSeed != null) return hangerSeed;
    }
    // 3. JSON defaults (labor-defaults.json) — seeded starting values
    if (!LABOR_DEFAULTS) return 0;
    if (LABOR_DEFAULTS[baseKey] && LABOR_DEFAULTS[baseKey][catKey] != null) return LABOR_DEFAULTS[baseKey][catKey];
    // Pipe schedule/construction (Sch40 foam / Sch80) → solid family seed
    var pipeSolid = stripPipeSpecInfix(baseKey);
    if (pipeSolid !== baseKey && LABOR_DEFAULTS[pipeSolid] && LABOR_DEFAULTS[pipeSolid][catKey] != null) {
      return LABOR_DEFAULTS[pipeSolid][catKey];
    }
    var baseOnly = baseKey.replace(/-(mw)?\d+(x\d+)?$/, '');
    if (baseOnly !== baseKey && LABOR_DEFAULTS[baseOnly] && LABOR_DEFAULTS[baseOnly][catKey] != null) return LABOR_DEFAULTS[baseOnly][catKey];
    // Fallback: duct-snaplock → duct-round (same labor, different construction type)
    if (baseKey.indexOf('duct-snaplock') === 0) {
      var roundKey = baseKey.replace('duct-snaplock', 'duct-round');
      if (LABOR_DEFAULTS[roundKey] && LABOR_DEFAULTS[roundKey][catKey] != null) return LABOR_DEFAULTS[roundKey][catKey];
      if (LABOR_DEFAULTS['duct-round'] && LABOR_DEFAULTS['duct-round'][catKey] != null) return LABOR_DEFAULTS['duct-round'][catKey];
    }
    if (insRoot !== baseKey && LABOR_DEFAULTS[insRoot] && LABOR_DEFAULTS[insRoot][catKey] != null) {
      return LABOR_DEFAULTS[insRoot][catKey];
    }
    return 0;
  }

  function getHangerLaborBreakdown(hangerKey) {
    var seed = HANGER_DEFAULTS.labor && HANGER_DEFAULTS.labor[hangerKey] ? Object.assign({}, HANGER_DEFAULTS.labor[hangerKey]) : {};
    var cats = getHangerLaborCategories();
    for (var i = 0; i < cats.length; i++) {
      seed[cats[i].key] = _laborHrsForCategory(hangerKey, cats[i].key);
    }
    seed.laborUnit = getHangerLaborUnit(hangerKey);
    return seed;
  }

  function calcHangerLaborHours(h, strapLengthEachFt) {
    if (!h || !h.hangerKey) return 0;
    if (h._overrides && h._overrides.laborHrs != null) return h._overrides.laborHrs;
    var qty = h.quantity || 1;
    var unit = h.materialUnit || getHangerPriceBookMaterialUnit(h.hangerKey);
    var strapEach = strapLengthEachFt != null ? strapLengthEachFt : 0;
    var materialQty = unit === 'LF' && strapEach > 0 ? strapEach * qty : qty;
    var bd = h.laborHrs != null
      ? { rough: h.laborHrs, laborUnit: getHangerLaborUnit(h.hangerKey) }
      : getHangerLaborBreakdown(h.hangerKey);
    var ratePerUnit = sumHangerLaborCategoryHours(bd);
    var mult = getHangerLaborMultiplier(h.hangerKey, bd, unit, materialQty, qty);
    return ratePerUnit * mult;
  }
  
  function getInsulationLaborCategories() {
    return LABOR_CATEGORIES.filter(function(c) {
      return INSULATION_LABOR_CATEGORY_KEYS.indexOf(c.key) !== -1;
    });
  }

  function resolveLaborCategories(baseKey, itemType, applicableCats) {
    if (applicableCats) return applicableCats;
    if (isHangerLaborKey(baseKey)) return getHangerLaborCategories();
    if (itemType === 'insulation' || isInsulationLaborKey(baseKey)) return getInsulationLaborCategories();
    if (itemType === 'pipe' || isPipeRunLaborKey(baseKey) || isPipeFittingLaborKey(baseKey)) {
      return LABOR_CATEGORIES.filter(function(c) {
        return PIPE_RUN_LABOR_CATEGORY_KEYS.indexOf(c.key) !== -1;
      });
    }
    if (itemType === 'duct' || isDuctRunLaborKey(baseKey)) {
      return LABOR_CATEGORIES.filter(function(c) {
        return DUCT_RUN_LABOR_CATEGORY_KEYS.indexOf(c.key) !== -1;
      });
    }
    if (itemType === 'fitting') {
      var fitKeys = getFittingSheetMetalLaborCategoryKeys(baseKey);
      return LABOR_CATEGORIES.filter(function(c) {
        return fitKeys.indexOf(c.key) !== -1;
      });
    }
    return LABOR_CATEGORIES;
  }

  function _laborHrsForCategory(baseKey, catKey) {
    var k = lhCatKey(baseKey, catKey);
    var entry = priceBookCache ? priceBookCache[k] : null;
    if (entry && entry.laborHrs != null) return entry.laborHrs;
    return _laborDefault(baseKey, catKey);
  }

  function _rawLaborRatesByCategory(baseKey) {
    var result = {};
    for (var i = 0; i < LABOR_CATEGORIES.length; i++) {
      var catKey = LABOR_CATEGORIES[i].key;
      var hrs = _laborHrsForCategory(baseKey, catKey);
      if (hrs > 0) result[catKey] = hrs;
    }
    return result;
  }

  // Get total labor hours across applicable categories for an item
  function getTotalLaborHrs(baseKey, applicableCats, itemType) {
    if (itemType === 'pipe' || isPipeRunLaborKey(baseKey) || isPipeFittingLaborKey(baseKey)) {
      var pipeTotal = 0;
      for (var p = 0; p < PIPE_RUN_LABOR_CATEGORY_KEYS.length; p++) {
        pipeTotal += _laborHrsForCategory(baseKey, PIPE_RUN_LABOR_CATEGORY_KEYS[p]);
      }
      return pipeTotal;
    }
    if (itemType === 'duct' || isDuctRunLaborKey(baseKey)) {
      var normed = normalizeDuctRunLaborRates(_rawLaborRatesByCategory(baseKey));
      var total = 0;
      for (var d = 0; d < DUCT_RUN_LABOR_CATEGORY_KEYS.length; d++) {
        total += normed[DUCT_RUN_LABOR_CATEGORY_KEYS[d]] || 0;
      }
      return total;
    }
    var total = 0;
    var cats = resolveLaborCategories(baseKey, itemType, applicableCats);
    for (var i = 0; i < cats.length; i++) {
      total += _laborHrsForCategory(baseKey, cats[i].key);
    }
    return total;
  }
  
  // Get labor hours per category for an item (for radar chart)
  function getLaborBreakdown(baseKey, applicableCats, itemType) {
    if (itemType === 'pipe' || isPipeRunLaborKey(baseKey) || isPipeFittingLaborKey(baseKey)) {
      var pipeCats = resolveLaborCategories(baseKey, 'pipe', applicableCats);
      var pipeResult = [];
      for (var pi = 0; pi < pipeCats.length; pi++) {
        pipeResult.push({ cat: pipeCats[pi], hrs: _laborHrsForCategory(baseKey, pipeCats[pi].key) });
      }
      return pipeResult;
    }
    if (itemType === 'duct' || isDuctRunLaborKey(baseKey)) {
      var normed = normalizeDuctRunLaborRates(_rawLaborRatesByCategory(baseKey));
      var ductCats = resolveLaborCategories(baseKey, itemType, applicableCats);
      var result = [];
      for (var i = 0; i < ductCats.length; i++) {
        result.push({ cat: ductCats[i], hrs: normed[ductCats[i].key] || 0 });
      }
      return result;
    }
    var cats = resolveLaborCategories(baseKey, itemType, applicableCats);
    var result = [];
    for (var i = 0; i < cats.length; i++) {
      result.push({ cat: cats[i], hrs: _laborHrsForCategory(baseKey, cats[i].key) });
    }
    return result;
  }

  function getLaborHrsFromBreakdown(breakdown, catKey) {
    for (var i = 0; i < breakdown.length; i++) {
      if (breakdown[i].cat.key === catKey) return breakdown[i].hrs;
    }
    return 0;
  }
  
  // Active radar chart state
  var radarChartTarget = null; // base key of item being edited
  var radarChartItemType = null; // 'duct','fitting','accessory','equipment'
  var radarChartSubType = null; // 'spiral','snaplock', or null
  
  // Render a radar chart as SVG for a given item
  function renderRadarChart(baseKey, itemType, subType) {
    // subType: 'spiral', 'snaplock', or null
    var isInsulation = itemType === 'insulation' || isInsulationLaborKey(baseKey);
    var applicableCats = resolveLaborCategories(baseKey, itemType, null);
    var allCats = LABOR_CATEGORIES;
    var breakdown = getLaborBreakdown(baseKey, applicableCats, itemType);
    var n = allCats.length;
    var isSheetMetal = (itemType === 'duct' || itemType === 'fitting');
    var isSnapLock = subType === 'snaplock';
    var isHangerItem = isHangerLaborKey(baseKey);
    var hangerLaborUnit = isHangerItem ? getHangerLaborUnit(baseKey) : null;
    var totalLh = getTotalLaborHrs(baseKey, applicableCats, itemType);
    // Determine which categories are enabled per item
    function isCatEnabled(cat) {
      if (isHangerItem) return cat.key === 'rough' || cat.key === 'stocking' || cat.key === 'qc';
      if (isInsulation) return INSULATION_LABOR_CATEGORY_KEYS.indexOf(cat.key) !== -1;
      if (itemType === 'pipe' || isPipeRunLaborKey(baseKey) || isPipeFittingLaborKey(baseKey)) {
        return PIPE_RUN_LABOR_CATEGORY_KEYS.indexOf(cat.key) !== -1;
      }
      if (!isSheetMetal) return cat.applies.indexOf(itemType) !== -1;
      // Sheet metal: rough always on, stocking always on, trim only for snap lock
      if (cat.key === 'rough') return true;
      if (cat.key === 'stocking') return true;
      if (cat.key === 'trim' && isSnapLock) return true;
      return false;
    }
    var cx = 100, cy = 100, r = 80;
    var maxVal = 0.01;
    for (var i = 0; i < n; i++) {
      var catForMax = allCats[i];
      if (!isCatEnabled(catForMax)) continue;
      var hrsForMax = getLaborHrsFromBreakdown(breakdown, catForMax.key);
      if (hrsForMax > maxVal) maxVal = Math.ceil(hrsForMax);
    }
    if (maxVal < 0.01) maxVal = 0.06;
  
    // --- Layout: flex row with radar on left, sliders on right ---
    var html = '';
    if (isInsulation) {
      html += '<div style="width:100%;margin-bottom:8px;padding:6px 8px;background:rgba(116,192,252,0.12);border:1px solid rgba(116,192,252,0.25);border-radius:6px;font-size:11px;color:#a0a0c0">';
      html += '<span style="color:#ffaa00;font-weight:700">' + totalLh.toFixed(4) + ' h/SF total</span>';
      html += ' <span style="color:#666">(R + SK + QC for this ' + (pbInsulationLaborMode === 'dia' ? 'diameter' : 'perimeter') + ' range)</span></div>';
    } else if (isHangerItem) {
      html += '<div style="width:100%;margin-bottom:8px;padding:6px 8px;background:rgba(255,170,0,0.08);border:1px solid rgba(255,170,0,0.22);border-radius:6px;font-size:11px;color:#a0a0c0">';
      html += '<span style="color:#ffaa00;font-weight:700">' + formatPbLaborTotal(totalLh) + formatHangerLaborUnitLabel(hangerLaborUnit) + ' total</span>';
      html += ' <span style="color:#666">(R + SK + QC' + (hangerLaborUnit === 'LF' ? ' · applied per LF of hanger material in takeoff/compiler' : '') + ')</span></div>';
    }
    html += '<div style="display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap">';
  
    // --- LEFT: Radar chart SVG ---
    html += '<div style="flex-shrink:0">';
    html += '<svg width="220" height="220" viewBox="0 0 220 220">';
    // Background rings
    for (var ring = 1; ring <= 4; ring++) {
      var rr = r * ring / 4;
      var pts = [];
      for (var j = 0; j < n; j++) {
        var angle = -Math.PI / 2 + (2 * Math.PI * j / n);
        pts.push((cx + rr * Math.cos(angle)).toFixed(1) + ',' + (cy + rr * Math.sin(angle)).toFixed(1));
      }
      html += '<polygon points="' + pts.join(' ') + '" fill="none" stroke="#0f3460" stroke-width="0.5"/>';
    }
    // Axis lines + labels
    for (var j = 0; j < n; j++) {
      var cat = allCats[j];
      var enabled = isCatEnabled(cat);
      var angle = -Math.PI / 2 + (2 * Math.PI * j / n);
      var ex = cx + r * Math.cos(angle);
      var ey = cy + r * Math.sin(angle);
      html += '<line x1="' + cx + '" y1="' + cy + '" x2="' + ex.toFixed(1) + '" y2="' + ey.toFixed(1) + '" stroke="' + (enabled ? '#0f3460' : '#0a1a30') + '" stroke-width="0.5"/>';
      var lx = cx + (r + 18) * Math.cos(angle);
      var ly = cy + (r + 18) * Math.sin(angle);
      var anchor = Math.abs(Math.cos(angle)) < 0.1 ? 'middle' : (Math.cos(angle) > 0 ? 'start' : 'end');
      html += '<text x="' + lx.toFixed(1) + '" y="' + (ly + 4).toFixed(1) + '" fill="' + (enabled ? cat.color : '#333') + '" font-size="11" text-anchor="' + anchor + '" font-weight="700">' + cat.short + '</text>';
    }
    // Data polygon
    var dataPts = [];
    for (var j = 0; j < n; j++) {
      var angle = -Math.PI / 2 + (2 * Math.PI * j / n);
      var val = getLaborHrsFromBreakdown(breakdown, allCats[j].key) / maxVal;
      if (val > 1) val = 1;
      dataPts.push((cx + r * val * Math.cos(angle)).toFixed(1) + ',' + (cy + r * val * Math.sin(angle)).toFixed(1));
    }
    html += '<polygon points="' + dataPts.join(' ') + '" fill="rgba(233,69,96,0.2)" stroke="#e94560" stroke-width="1.5"/>';
    // Vertex dots
    for (var j = 0; j < n; j++) {
      var cat = allCats[j];
      var enabled = isCatEnabled(cat);
      var angle = -Math.PI / 2 + (2 * Math.PI * j / n);
      var val = getLaborHrsFromBreakdown(breakdown, cat.key) / maxVal;
      if (val > 1) val = 1;
      var dx = cx + r * val * Math.cos(angle);
      var dy = cy + r * val * Math.sin(angle);
      html += '<circle cx="' + dx.toFixed(1) + '" cy="' + dy.toFixed(1) + '" r="4.5" fill="' + (enabled ? cat.color : '#333') + '" stroke="' + (enabled ? '#fff' : '#222') + '" stroke-width="1"/>';
    }
    html += '</svg>';
    // Category inputs below chart
    html += '<div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-top:6px">';
    // Source legend
    html += '<div style="display:flex;gap:8px;margin-bottom:4px;font-size:9px">';
    html += '<span style="color:#e94560">● Project</span>';
    html += '<span style="color:#00ff88">● Company</span>';
    html += '<span style="color:#555">● Default</span>';
    html += '</div>';
    for (var j = 0; j < n; j++) {
      var cat = allCats[j];
      var enabled = isCatEnabled(cat);
      var catKey = lhCatKey(baseKey, cat.key);
      // Determine source of this value
      var pbEntry = priceBookCache ? priceBookCache[catKey] : null;
      var hasProjVal = pbEntry && pbEntry.laborHrs != null;
      var cd = _loadCompanyLabor();
      var hasCo = cd[catKey] && cd[catKey].laborHrs != null;
      var seedHrs = isHangerLaborKey(baseKey)
        ? getHangerSeedLaborDefault(baseKey, cat.key)
        : ((LABOR_DEFAULTS[baseKey] && LABOR_DEFAULTS[baseKey][cat.key] != null) ? LABOR_DEFAULTS[baseKey][cat.key] : null);
      var hasJson = seedHrs != null && !hasProjVal && !hasCo;
      var catHrs = getLaborHrsFromBreakdown(breakdown, cat.key);
      var srcDot = '', srcTitle = '';
      if (hasProjVal) { srcDot = '#e94560'; srcTitle = 'Project override'; }
      else if (hasCo) { srcDot = '#00ff88'; srcTitle = 'Company default'; }
      else if (hasJson) { srcDot = '#555'; srcTitle = 'JSON seed default'; }
      html += '<div style="display:flex;align-items:center;gap:4px;opacity:' + (enabled ? '1' : '0.3') + '">';
      html += '<span style="color:' + cat.color + ';font-size:11px;font-weight:700;width:24px">' + cat.short + '</span>';
      html += '<input type="text" value="' + formatPbLaborInput(catHrs) + '" placeholder="0" ';
      html += (enabled ? '' : 'disabled ') + 'style="width:44px;background:#1a1a2e;border:1px solid ' + (enabled ? '#0f3460' : '#0a1a30') + ';color:' + (enabled ? cat.color : '#333') + ';padding:3px 4px;border-radius:3px;font-size:12px;text-align:right" ';
      html += 'onclick="event.stopPropagation()" onmousedown="event.stopPropagation()" onchange="updateRadarHrs(\'' + catKey + '\',this.value)">';
      if (enabled && isHangerItem) {
        html += '<span style="color:#666;font-size:9px;white-space:nowrap">' + formatHangerLaborUnitLabel(hangerLaborUnit) + '</span>';
      }
      if (srcDot) html += '<span style="color:' + srcDot + ';font-size:8px" title="' + srcTitle + '">●</span>';
      else html += '<span style="width:8px"></span>';
      html += '</div>';
    }
    html += '</div>';
    html += '</div>'; // end left
  
    // --- RIGHT: Size slider ---
    html += '<div style="display:flex;flex-direction:column;gap:8px;min-width:50px;align-items:center">';
    var isRoundItem = baseKey.indexOf('spiral') !== -1 || baseKey.indexOf('snaplock') !== -1;
    var RD_SIZES = [4,5,6,7,8,9,10,12,14,16,18,20,22,24];
    if (isRoundItem) {
      // Parse current size(s) from key: 'spiral-tee-12x8' or 'spiral-90el-12' or 'duct-spiral-12'
      var pairMatch = baseKey.match(/-(\d+)x(\d+)$/);
      var singleMatch = !pairMatch && baseKey.match(/-(\d+)$/);
      var mainSz = pairMatch ? parseInt(pairMatch[1]) : (singleMatch ? parseInt(singleMatch[1]) : 12);
      // Detect if this fitting TYPE is a two-dim type (even if current key has no x)
      var fittingType = baseKey.replace(/-(\d+)(x\d+)?$/, '');
      var isTwoDim = pairMatch || (RECT_FITTING_REF[fittingType] && false) || /-(tee|saddle45y|lateral|wye|reducer|eccReducer|transition)/.test(baseKey);
      var secSz = pairMatch ? parseInt(pairMatch[2]) : mainSz;
      var mainIdx = RD_SIZES.indexOf(mainSz); if (mainIdx < 0) mainIdx = 0;
      var uid = 'rd-' + Date.now();
      // Primary slider
      html += '<span style="color:#a0a0c0;font-size:12px;font-weight:700">\u2300</span>';
      html += '<input type="range" id="' + uid + 'a" min="0" max="' + (RD_SIZES.length-1) + '" value="' + mainIdx + '" ';
      html += 'orient="vertical" style="writing-mode:vertical-lr;direction:rtl;appearance:none;width:24px;height:' + (isTwoDim ? '90' : '140') + 'px;accent-color:#00c8ff" ';
      html += 'onclick="event.stopPropagation()" onmousedown="event.stopPropagation()" ';
      html += 'oninput="document.getElementById(\'' + uid + 'al\').textContent=[4,5,6,7,8,9,10,12,14,16,18,20,22,24][this.value]+\'\u2033\'" ';
      html += 'onchange="radarSlideRd(0,this.value,\'' + baseKey + '\')">';
      html += '<span id="' + uid + 'al" style="color:#00c8ff;font-size:14px;font-weight:700">' + mainSz + '\u2033</span>';
      // Secondary slider (branch/outlet) for two-dim fitting types
      if (isTwoDim) {
        var secIdx = RD_SIZES.indexOf(secSz); if (secIdx < 0) secIdx = 0;
        html += '<span style="color:#da77f2;font-size:11px;font-weight:700;margin-top:8px">BRANCH</span>';
        html += '<input type="range" id="' + uid + 'b" min="0" max="' + mainIdx + '" value="' + secIdx + '" ';
        html += 'orient="vertical" style="writing-mode:vertical-lr;direction:rtl;appearance:none;width:24px;height:90px;accent-color:#da77f2" ';
        html += 'onclick="event.stopPropagation()" onmousedown="event.stopPropagation()" ';
        html += 'oninput="document.getElementById(\'' + uid + 'bl\').textContent=[4,5,6,7,8,9,10,12,14,16,18,20,22,24][this.value]+\'\u2033\'" ';
        html += 'onchange="radarSlideRd(1,this.value,\'' + baseKey + '\')">';
        html += '<span id="' + uid + 'bl" style="color:#da77f2;font-size:14px;font-weight:700">' + secSz + '\u2033</span>';
      }
    } else if (itemType === 'insulation') {
      var perimActive = pbInsulationLaborMode === 'perim';
      html += '<div style="display:flex;flex-direction:column;gap:6px;align-items:center">';
      html += '<div style="display:flex;flex-direction:column;gap:4px;width:100%">';
      html += '<button type="button" onclick="event.stopPropagation();setInsulationLaborRadarMode(\'perim\')" style="padding:4px 6px;border-radius:5px;cursor:pointer;font-size:9px;font-weight:700;' + (perimActive ? 'background:#74c0fc;color:#101828;border:1px solid #74c0fc' : 'background:#1a1a2e;color:#a0a0c0;border:1px solid #0f3460') + '">Perimeter<br><span style="font-weight:400;opacity:0.85">Rect &amp; Oval</span></button>';
      html += '<button type="button" onclick="event.stopPropagation();setInsulationLaborRadarMode(\'dia\')" style="padding:4px 6px;border-radius:5px;cursor:pointer;font-size:9px;font-weight:700;' + (!perimActive ? 'background:#00c8ff;color:#101828;border:1px solid #00c8ff' : 'background:#1a1a2e;color:#a0a0c0;border:1px solid #0f3460') + '">Diameter<br><span style="font-weight:400;opacity:0.85">Round</span></button>';
      html += '</div>';
      if (perimActive) {
        var pIdx = pbInsulationPerimClassIdx;
        var pClass = RECT_PERIM_CLASSES[pIdx] || RECT_PERIM_CLASSES[0];
        html += '<span style="color:#74c0fc;font-size:11px;font-weight:700;margin-top:4px">PERIM</span>';
        html += '<input type="range" min="0" max="' + (RECT_PERIM_CLASSES.length - 1) + '" value="' + pIdx + '" ';
        html += 'orient="vertical" style="writing-mode:vertical-lr;direction:rtl;appearance:none;width:24px;height:120px;accent-color:#74c0fc" ';
        html += 'onclick="event.stopPropagation()" onmousedown="event.stopPropagation()" ';
        html += 'onchange="radarSliderInsulationClass(this.value)">';
        html += '<span style="color:#74c0fc;font-size:11px;font-weight:700;text-align:center;max-width:72px;line-height:1.2">' + escapeHtml(pClass.label) + '</span>';
      } else {
        var dIdx = pbInsulationDiaClassIdx;
        var dClass = INSULATION_ROUND_DIAM_CLASSES[dIdx] || INSULATION_ROUND_DIAM_CLASSES[0];
        html += '<span style="color:#00c8ff;font-size:11px;font-weight:700;margin-top:4px">DIA</span>';
        html += '<input type="range" min="0" max="' + (INSULATION_ROUND_DIAM_CLASSES.length - 1) + '" value="' + dIdx + '" ';
        html += 'orient="vertical" style="writing-mode:vertical-lr;direction:rtl;appearance:none;width:24px;height:120px;accent-color:#00c8ff" ';
        html += 'onclick="event.stopPropagation()" onmousedown="event.stopPropagation()" ';
        html += 'onchange="radarSliderInsulationClass(this.value)">';
        html += '<span style="color:#00c8ff;font-size:11px;font-weight:700;text-align:center;max-width:72px;line-height:1.2">' + escapeHtml(dClass.label) + '</span>';
      }
      html += '</div>';
    } else {
      var currentMWIdx = pbMinWidthClass['rect-fit'] || 0;
      html += '<span style="color:#a0a0c0;font-size:12px;font-weight:700">MIN</span>';
      html += '<input type="range" min="0" max="' + (RECT_MIN_WIDTH_CLASSES.length-1) + '" value="' + currentMWIdx + '" ';
      html += 'orient="vertical" style="writing-mode:vertical-lr;direction:rtl;appearance:none;width:24px;height:140px;accent-color:#e94560" ';
      html += 'onclick="event.stopPropagation()" onmousedown="event.stopPropagation()" ';
      html += 'onchange="radarSliderMinWidth(this.value)">';
      var mwLabel = RECT_MIN_WIDTH_CLASSES[currentMWIdx] ? RECT_MIN_WIDTH_CLASSES[currentMWIdx].label : '';
      html += '<span style="color:#e94560;font-size:12px;font-weight:600;text-align:center;max-width:60px">' + mwLabel + '</span>';
    }
    html += '</div>';
  
    // Save as Company Default + Revert to Platform Default buttons
    html += '<div style="margin-top:8px;padding-top:8px;border-top:1px solid #0f3460;display:flex;align-items:center;gap:6px;flex-wrap:wrap">';
    var radarMcKey = baseKey;
    if (baseKey.match(/-mw\d+$/)) {
      var radarGauge = pbGauge['rect-fit'] || '26';
      radarMcKey = baseKey + '-g' + radarGauge;
    }
    html += '<button type="button" onclick="event.stopPropagation();savePbCompanyDefaults('
      + JSON.stringify(radarMcKey) + ',' + JSON.stringify(baseKey) + ',null,null,null)" '
      + 'style="background:#0f3460;color:#a0a0c0;border:1px solid #1a4080;padding:3px 8px;border-radius:4px;cursor:pointer;font-size:10px" '
      + 'title="Save material & labor as company default for all projects">&#127970; All projects</button>';
    html += '<button type="button" onclick="event.stopPropagation();revertPbDefaults(' + JSON.stringify(baseKey) + ',' + JSON.stringify(radarMcKey) + ')" '
      + 'style="background:#1a1a2e;color:#ff6b6b;border:1px solid #3d0a0a;padding:3px 8px;border-radius:4px;cursor:pointer;font-size:10px" '
      + 'title="Remove project and company overrides for this item">&#8617; Revert</button>';
    html += '</div>';
  
    html += '</div>'; // end flex row
    return html;
  }
  
  window.radarSlideRd = function(dim, idx, key) {
    var S = [4,5,6,7,8,9,10,12,14,16,18,20,22,24];
    var v = S[parseInt(idx)];
    var pairM = key.match(/-(\d+)x(\d+)$/);
    var singleM = !pairM && key.match(/-(\d+)$/);
    var newKey;
    if (pairM) {
      var m = parseInt(pairM[1]), b = parseInt(pairM[2]);
      if (dim === 0) { m = v; if (b > m) b = m; }
      else { b = v; if (b > m) b = m; }
      newKey = key.replace(/-(\d+)x(\d+)$/, '-' + m + 'x' + b);
    } else if (singleM) {
      if (dim === 1) {
        // Branch slider on a single-dim key: create pair key
        var curMain = parseInt(singleM[1]);
        if (v > curMain) v = curMain;
        if (v === curMain) { newKey = key; } // same size = stay single
        else { newKey = key.replace(/-(\d+)$/, '-' + curMain + 'x' + v); }
      } else {
        newKey = key.replace(/-(\d+)$/, '-' + v);
      }
    } else { return; }
    var parent = key.replace(/-(\d+)(x\d+)?$/, '');
    pbExpandedItems[parent] = true;
    // Keep main size group expanded for pair-type fittings
    var newPairM = newKey.match(/-(\d+)x(\d+)$/);
    var newSingleM = !newPairM && newKey.match(/-(\d+)$/);
    var mainForExpand = newPairM ? parseInt(newPairM[1]) : (newSingleM ? parseInt(newSingleM[1]) : v);
    pbExpandedItems[parent + '-' + mainForExpand] = true;
    radarChartTarget = newKey;
    renderPriceBook();
  };
  
  window.radarSliderMinWidth = function(idx) {
    var i = parseInt(idx);
    var oldIdx = pbMinWidthClass['rect-fit'] || 0;
    pbMinWidthClass['rect-fit'] = i;
    // Update radarChartTarget key to match new min-width class so chart stays open
    if (radarChartTarget) {
      var oldMax = RECT_MIN_WIDTH_CLASSES[oldIdx] ? RECT_MIN_WIDTH_CLASSES[oldIdx].maxMin : 6;
      var newMax = RECT_MIN_WIDTH_CLASSES[i] ? RECT_MIN_WIDTH_CLASSES[i].maxMin : 6;
      radarChartTarget = radarChartTarget.replace('-mw' + oldMax, '-mw' + newMax);
    }
    renderPriceBook();
    pbSaveLayout();
  };
  
  window.updateRadarHrs = async function(catKey, value) {
    var existing = (priceBookCache && priceBookCache[catKey]) || { key: catKey };
    existing.laborHrs = parsePbNumeric(value);
    await savePriceBookEntry(catKey, existing);
    renderPriceBook();
  };
  
  // ── Company-wide defaults (localStorage) ───────────────────────────
  var _companyLaborCache = null;
  var _companyMaterialCache = null;
  function _loadCompanyLabor() {
    if (!_companyLaborCache) _companyLaborCache = loadCompanyLaborDefaults();
    return _companyLaborCache;
  }
  function _loadCompanyMaterial() {
    if (!_companyMaterialCache) _companyMaterialCache = loadCompanyMaterialDefaults();
    return _companyMaterialCache;
  }
  function _invalidateCompanyCaches() {
    _companyLaborCache = null;
    _companyMaterialCache = null;
  }

  function _hasCompanyLaborDefault(baseKey) {
    var cd = _loadCompanyLabor();
    var cats = isInsulationLaborKey(baseKey) ? getInsulationLaborCategories() : LABOR_CATEGORIES;
    for (var i = 0; i < cats.length; i++) {
      if (cd[baseKey + '-lc-' + cats[i].key]) return true;
    }
    return false;
  }

  function _hasCompanyMaterialDefault(mcKey) {
    return mcKey && getCompanyMaterialCost(mcKey, _loadCompanyMaterial()) != null;
  }

  function _readEffectivePbMaterial(mcKey, opts) {
    opts = opts || {};
    var entry = priceBookCache ? priceBookCache[mcKey] : null;
    if (entry && entry.materialCost != null) return entry.materialCost;
    var co = getCompanyMaterialCost(mcKey, _loadCompanyMaterial());
    if (co != null) return co;
    if (opts.autoCalcMc != null && opts.autoCalcMc > 0) return opts.autoCalcMc;
    if (opts.gauge && opts.activeKey) {
      var fromGauge = getMaterialForGauge(opts.activeKey, opts.gauge);
      if (fromGauge != null) return fromGauge;
    }
    return null;
  }

  /** Compact inline company-default control (icon only — keeps row height unchanged). */
  function pbCompanyControls(mcKey, lhBaseKey, autoCalcMc, gauge, activeKey) {
    var hasCo = _hasCompanyMaterialDefault(mcKey) || _hasCompanyLaborDefault(lhBaseKey);
    var acJson = autoCalcMc != null ? autoCalcMc : 'null';
    var gJson = gauge ? JSON.stringify(gauge) : 'null';
    var aJson = activeKey ? JSON.stringify(activeKey) : 'null';
    var bg = hasCo ? 'rgba(0,255,136,0.12)' : 'transparent';
    var border = hasCo ? '1px solid rgba(0,255,136,0.45)' : '1px solid transparent';
    var color = hasCo ? '#00ff88' : '#5a6a8a';
    return '<button type="button" onclick="event.stopPropagation();savePbCompanyDefaults('
      + JSON.stringify(mcKey || '') + ',' + JSON.stringify(lhBaseKey || '') + ',' + acJson + ',' + gJson + ',' + aJson
      + ')" style="display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;width:16px;height:16px;'
      + 'padding:0;margin:0;background:' + bg + ';border:' + border + ';border-radius:2px;cursor:pointer;'
      + 'font-size:9px;line-height:1;color:' + color + ';vertical-align:middle" '
      + 'title="' + (hasCo ? 'Company default saved — click to update' : 'Save material & labor as company default for all projects') + '">&#127970;</button>';
  }

  function pbLaborCell(lhBaseKey, lhItemType, lhSubType, totalLh, mcKey, autoCalcMc, gauge, activeKey, compact) {
    var pad = compact ? '3px 2px' : '4px 2px';
    var fs = compact ? '10px' : '11px';
    var html = '<td style="padding:' + pad + ';text-align:center;white-space:nowrap;line-height:1.2;vertical-align:middle">';
    html += '<span style="display:inline-flex;align-items:center;justify-content:center;gap:3px;max-width:100%">';
    html += '<span style="cursor:pointer;flex-shrink:0" onclick="toggleRadarChart(\'' + lhBaseKey + '\',\'' + lhItemType + '\',\'' + lhSubType + '\')" title="Edit labor breakdown">';
    html += '<span style="color:#ffaa00;font-size:' + fs + '">' + (totalLh > 0 ? totalLh.toFixed(2) + 'h' : '\u2014') + '</span>';
    html += '<span style="color:#555;font-size:8px;margin-left:1px">\u25BC</span>';
    html += '</span>';
    html += pbCompanyControls(mcKey, lhBaseKey, autoCalcMc, gauge, activeKey);
    html += '<button type="button" onclick="event.stopPropagation();revertPbDefaults(\'' + lhBaseKey + '\',\'' + (mcKey || '') + '\')" '
      + 'style="display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;width:16px;height:16px;'
      + 'padding:0;margin:0;background:transparent;border:1px solid rgba(255,107,107,0.4);border-radius:2px;cursor:pointer;'
      + 'font-size:9px;line-height:1;color:#ff6b6b;vertical-align:middle" '
      + 'title="Revert all labor & material to platform defaults">&#8617;</button>';
    html += '</span></td>';
    return html;
  }

  window.savePbCompanyDefaults = function(mcKey, lhBaseKey, autoCalcMc, gauge, activeKey) {
    var parts = [];
    if (mcKey) {
      var mat = _readEffectivePbMaterial(mcKey, { autoCalcMc: autoCalcMc, gauge: gauge, activeKey: activeKey });
      if (mat != null) {
        var cm = _loadCompanyMaterial();
        cm[mcKey] = { materialCost: mat };
        saveCompanyMaterialDefaults(cm);
        _companyMaterialCache = cm;
        parts.push('material $' + mat.toFixed(2));
      }
    }
    if (lhBaseKey) {
      var cd = _loadCompanyLabor();
      var laborSaved = 0;
      var cats = isInsulationLaborKey(lhBaseKey) ? getInsulationLaborCategories()
        : (isHangerLaborKey(lhBaseKey) ? getHangerLaborCategories()
        : ((isPipeRunLaborKey(lhBaseKey) || isPipeFittingLaborKey(lhBaseKey))
          ? LABOR_CATEGORIES.filter(function(c) { return PIPE_RUN_LABOR_CATEGORY_KEYS.indexOf(c.key) !== -1; })
          : LABOR_CATEGORIES));
      for (var i = 0; i < cats.length; i++) {
        var catKey = lhBaseKey + '-lc-' + cats[i].key;
        var entry = priceBookCache ? priceBookCache[catKey] : null;
        var hrs = (entry && entry.laborHrs != null) ? entry.laborHrs : _laborDefault(lhBaseKey, cats[i].key);
        if (hrs != null && hrs > 0) { cd[catKey] = { laborHrs: hrs }; laborSaved++; }
      }
      saveCompanyLaborDefaults(cd);
      _companyLaborCache = cd;
      if (laborSaved > 0) parts.push(laborSaved + ' labor');
    }
    showToast(parts.length ? ('Saved company default: ' + parts.join(', ')) : 'Nothing to save', 2500);
    renderPriceBook();
    if (shouldRefreshCompiler()) refreshCompiler();
  };

  window.saveAsCompanyDefault = function(baseKey) {
    window.savePbCompanyDefaults(null, baseKey, null, null, null);
  };

  function _keysMatchingPrefix(prefix) {
    var keys = [];
    if (priceBookCache) {
      for (var k in priceBookCache) {
        if (k === prefix || k.indexOf(prefix + '-') === 0) keys.push(k);
      }
    }
    return keys;
  }

  window.revertPbDefaults = async function(lhBaseKey, mcKey) {
    try {
    var removed = 0;
    var cdRemoved = 0;
    var cmRemoved = 0;
    var prefixes = [];
    if (lhBaseKey) {
      prefixes.push(lhBaseKey);
      var parentKey = lhBaseKey.replace(/-\d+(x\d+)?$/, '');
      if (parentKey !== lhBaseKey && prefixes.indexOf(parentKey) === -1) prefixes.push(parentKey);
    }
    if (mcKey && prefixes.indexOf(mcKey) === -1) prefixes.push(mcKey);
    console.log('[Revert] prefixes:', prefixes);
    var cats = lhBaseKey && isInsulationLaborKey(lhBaseKey)
      ? getInsulationLaborCategories()
      : (lhBaseKey && isHangerLaborKey(lhBaseKey) ? getHangerLaborCategories() : LABOR_CATEGORIES);
    for (var pi = 0; pi < prefixes.length; pi++) {
      var prefix = prefixes[pi];
      // Clear base-key labor category entries
      for (var i = 0; i < cats.length; i++) {
        var catKey = prefix + '-lc-' + cats[i].key;
        if (priceBookCache && priceBookCache[catKey] && priceBookCache[catKey].laborHrs != null) {
          delete priceBookCache[catKey].laborHrs;
          await savePriceBookEntry(catKey, priceBookCache[catKey]);
          removed++;
        }
      }
      // Clear ALL matching sub-keys (size-specific labor + material)
      var pbKeys = _keysMatchingPrefix(prefix);
      for (var j = 0; j < pbKeys.length; j++) {
        var pk = pbKeys[j];
        var changed = false;
        if (priceBookCache[pk].materialCost != null) {
          delete priceBookCache[pk].materialCost;
          changed = true;
        }
        if (priceBookCache[pk].laborHrs != null) {
          delete priceBookCache[pk].laborHrs;
          changed = true;
        }
        if (changed) {
          await savePriceBookEntry(pk, priceBookCache[pk]);
          removed++;
        }
      }
      // Also clear size-specific labor category entries (e.g. snaplock-90el-10-lc-rough)
      // that weren't caught by the base prefix loop above
      if (priceBookCache) {
        for (var allK in priceBookCache) {
          if (allK.indexOf(prefix + '-') === 0 && allK.indexOf('-lc-') !== -1) {
            if (priceBookCache[allK].laborHrs != null) {
              delete priceBookCache[allK].laborHrs;
              await savePriceBookEntry(allK, priceBookCache[allK]);
              removed++;
            }
          }
        }
      }
    }
    // Clear company labor defaults (localStorage)
    var cd = _loadCompanyLabor();
    for (var ck in cd) {
      for (var p2 = 0; p2 < prefixes.length; p2++) {
        var pre = prefixes[p2];
        if (ck === pre || ck.indexOf(pre + '-') === 0) {
          delete cd[ck]; cdRemoved++; break;
        }
      }
    }
    if (cdRemoved > 0) {
      saveCompanyLaborDefaults(cd);
      _companyLaborCache = cd;
    }
    // Clear company material defaults (localStorage)
    var cm = _loadCompanyMaterial();
    for (var mk in cm) {
      for (var p3 = 0; p3 < prefixes.length; p3++) {
        if (mk === prefixes[p3] || mk.indexOf(prefixes[p3] + '-') === 0) {
          delete cm[mk]; cmRemoved++; break;
        }
      }
    }
    if (cmRemoved > 0) {
      saveCompanyMaterialDefaults(cm);
      _companyMaterialCache = cm;
    }
    _invalidateCompanyCaches();
    console.log('[Revert] Done: removed=' + removed + ' project entries, ' + cdRemoved + ' company labor, ' + cmRemoved + ' company material');
    showToast('Reverted to platform defaults (' + removed + ' project, ' + cdRemoved + ' labor co., ' + cmRemoved + ' material co.)', 3000);
    renderPriceBook();
    if (shouldRefreshCompiler()) refreshCompiler();
    } catch (e) { console.error('[Revert] Error:', e); showToast('Revert error: ' + e.message, 4000); }
  };

  window.revertToPlatformDefault = function(baseKey) {
    return window.revertPbDefaults(baseKey, null);
  };
  
  function isInsulationLaborKey(key) {
    if (!key) return false;
    var base = getInsulationPriceBookLaborKey(INSULATION_DEFAULTS);
    return key === base || key.indexOf(base + '-perim-') === 0 || key.indexOf(base + '-dia-') === 0;
  }

  function syncInsulationRadarFromKey(key) {
    if (!isInsulationLaborKey(key)) return;
    var base = getInsulationPriceBookLaborKey(INSULATION_DEFAULTS);
    var perimM = key.match(new RegExp('^' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '-perim-(\\d+)$'));
    if (perimM) {
      pbInsulationLaborMode = 'perim';
      var refP = parseInt(perimM[1], 10);
      for (var pi = 0; pi < RECT_PERIM_CLASSES.length; pi++) {
        if (RECT_PERIM_CLASSES[pi].refPerim === refP) { pbInsulationPerimClassIdx = pi; break; }
      }
      return;
    }
    var diaM = key.match(new RegExp('^' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '-dia-(\\d+)$'));
    if (diaM) {
      pbInsulationLaborMode = 'dia';
      var refD = parseInt(diaM[1], 10);
      for (var di = 0; di < INSULATION_ROUND_DIAM_CLASSES.length; di++) {
        if (INSULATION_ROUND_DIAM_CLASSES[di].refDia === refD) { pbInsulationDiaClassIdx = di; break; }
      }
    }
  }

  function getActiveInsulationLaborKey() {
    var base = getInsulationPriceBookLaborKey(INSULATION_DEFAULTS);
    if (pbInsulationLaborMode === 'dia') {
      var dc = INSULATION_ROUND_DIAM_CLASSES[pbInsulationDiaClassIdx] || INSULATION_ROUND_DIAM_CLASSES[0];
      return base + '-dia-' + dc.refDia;
    }
    var pc = RECT_PERIM_CLASSES[pbInsulationPerimClassIdx] || RECT_PERIM_CLASSES[0];
    return base + '-perim-' + pc.refPerim;
  }

  window.toggleInsulationLaborRadar = function() {
    var key = getActiveInsulationLaborKey();
    if (radarChartTarget && isInsulationLaborKey(radarChartTarget) && isInsulationPanelExpanded('labor')) {
      radarChartTarget = null;
      radarChartItemType = null;
      radarChartSubType = null;
      pbInsulationPanels.labor = true;
    } else {
      radarChartTarget = key;
      radarChartItemType = 'insulation';
      radarChartSubType = null;
      pbInsulationPanels.labor = false;
    }
    renderPriceBook();
    pbSaveLayout();
  };

  window.setInsulationLaborRadarMode = function(mode) {
    pbInsulationLaborMode = mode === 'dia' ? 'dia' : 'perim';
    radarChartTarget = getActiveInsulationLaborKey();
    radarChartItemType = 'insulation';
    renderPriceBook();
  };

  window.radarSliderInsulationClass = function(idx) {
    var i = parseInt(idx, 10) || 0;
    if (pbInsulationLaborMode === 'dia') {
      pbInsulationDiaClassIdx = Math.max(0, Math.min(i, INSULATION_ROUND_DIAM_CLASSES.length - 1));
    } else {
      pbInsulationPerimClassIdx = Math.max(0, Math.min(i, RECT_PERIM_CLASSES.length - 1));
    }
    radarChartTarget = getActiveInsulationLaborKey();
    radarChartItemType = 'insulation';
    renderPriceBook();
  };

  window.toggleRadarChart = function(baseKey, itemType, subType) {
    if (isInsulationLaborKey(baseKey)) {
      window.toggleInsulationLaborRadar();
      return;
    }
    if (radarChartTarget === baseKey) {
      radarChartTarget = null;
      radarChartItemType = null;
      radarChartSubType = null;
    } else {
      radarChartTarget = baseKey;
      radarChartItemType = itemType;
      radarChartSubType = subType || null;
    }
    renderPriceBook();
  };
  
  function pbInput(key, prop, value) {
    var clr = prop === 'materialCost' ? '#00ff88' : prop === 'laborHrs' ? '#ffaa00' : '#e0e0e0';
    return '<input type="text" value="' + (value != null ? value : '') + '" placeholder="\u2014" style="width:60px;background:#1a1a2e;border:1px solid #0f3460;color:' + clr + ';padding:3px 5px;border-radius:3px;font-size:11px;text-align:right" onchange="updatePBEntry(\'' + key + '\',\'' + prop + '\',this.value)">';
  }
  
  function pbRow(item, sectionId) {
    var gauge = pbGauge[sectionId] || null;
    // Determine active key based on spiral/snaplock toggle
    var activeKey = item.key;
    // Flex color toggle: black/silver
    if (item.altKey && pbFlexColor[sectionId] === 'silver') {
      activeKey = item.altKey;
    }
    var roundType = pbRoundType[sectionId];
    if (roundType === 'snaplock' && item.snapKey) {
      activeKey = item.snapKey;
    } else if (roundType === 'snaplock' && item.snapKey === null) {
      var html = '<tr style="border-bottom:1px solid rgba(15,52,96,0.3);opacity:0.3">';
      html += '<td style="padding:4px;color:#666;font-size:11px">' + item.label + '</td>';
      html += '<td style="padding:4px 2px;color:#666;font-size:11px;text-align:center" colspan="2">—</td>';
      html += '</tr>';
      return html;
    }
    var entry = priceBookCache ? priceBookCache[activeKey] : null;
    var lhEntry = priceBookCache ? priceBookCache[lhCatKey(activeKey)] : null;
    var lh = lhEntry ? lhEntry.laborHrs : (entry ? entry.laborHrs : null);
    var mc;
    if (gauge && (SPIRAL_DEFAULTS[activeKey] || SNAPLOCK_DEFAULTS[activeKey])) {
      mc = getMaterialForGauge(activeKey, gauge);
    } else if (!gauge && SNAPLOCK_DEFAULTS[activeKey] && SNAPLOCK_DEFAULTS[activeKey]['26'] != null) {
      mc = SNAPLOCK_DEFAULTS[activeKey]['26'];
    } else {
      mc = entry ? entry.materialCost : null;
      if (mc == null) mc = getCompanyMaterialCost(activeKey);
      if (mc == null && PIPE_MATERIAL_DEFAULTS[activeKey] != null) mc = PIPE_MATERIAL_DEFAULTS[activeKey];
      if (mc == null && PIPE_FITTING_DEFAULTS[activeKey] != null) mc = PIPE_FITTING_DEFAULTS[activeKey];
    }
    var gaugeKey = gauge ? activeKey + '-g' + gauge : activeKey;
    var isRectFit = sectionId === 'rect-fit';
    var isPlenum = activeKey === 'rect-plenum';
    var hasSizes = ((item.sizes && item.sizes.length > 0) || isRectFit) && !isPlenum;
    var hasPairs = item.sizePairs && item.sizes && item.sizes.length > 0;
    var isExpanded = hasSizes && !!pbExpandedItems[activeKey];
    var arrow = hasSizes ? (isExpanded ? '\u25BC ' : '\u25B6 ') : '';
    var clickAttr = hasSizes ? ' onclick="togglePBItemExpand(\'' + activeKey + '\')" style="padding:4px;color:#e0e0e0;font-size:11px;cursor:pointer"' : ' style="padding:4px;color:#e0e0e0;font-size:11px"';
    var hasShopAdder = isRectFit || (sectionId === 'rect-acc');
    // For rect fittings, key prices by perimeter class + auto-calc raw material
    var mcKey = gaugeKey;
    var lhKey = activeKey;
    var autoCalcMc = null;
    // Representative W,H for the active min-width class (~2:1 aspect)
    var mwSampleW = 12, mwSampleH = 6, mwSampleSA = 0;
    if (isRectFit) {
      var mwIdx = pbMinWidthClass[sectionId] || 0;
      var mwClasses = pbRectFitMinWidthClasses(activeKey);
      var mwCls = mwClasses[mwIdx];
      var mwMax = mwCls ? mwCls.maxMin : 6;
      mwSampleW = mwCls ? mwCls.repW : 12;
      mwSampleH = mwCls ? mwCls.repH : 6;
      mcKey = activeKey + '-mw' + mwMax + (gauge ? '-g' + gauge : '');
      lhKey = activeKey + '-mw' + mwMax;
      // Auto-calc raw material from SA × gauge weight × $/lb
      // Plenum: flat pricing, no size scaling
      if (isPlenum) {
        autoCalcMc = RECT_PLENUM_DEFAULT;
      }
      // Flex connector: flat pricing from defaults
      else if (activeKey === 'rect-flex-conn' && RECT_FLEX_CONN_DEFAULTS[mwMax] != null) {
        autoCalcMc = RECT_FLEX_CONN_DEFAULTS[mwMax];
      } else {
        autoCalcMc = calcRectFittingRawCost(activeKey, mwSampleW, mwSampleH, gauge || '26');
        // Add liner adder to fitting auto-calc when toggle active
        if (pbLinerActive && autoCalcMc != null) {
          var tbLn = getTransitionBranchDims(activeKey, mwSampleW, mwSampleH);
          var fitLinerSA = RECT_FITTING_SA[activeKey] ? calcRectFittingSA(activeKey, mwSampleW, mwSampleH, tbLn.bW, tbLn.bH) : 0;
          autoCalcMc += fitLinerSA * getActiveLinerPricePerSF();
        }
      }
      var tbSa = getTransitionBranchDims(activeKey, mwSampleW, mwSampleH);
      mwSampleSA = RECT_FITTING_SA[activeKey] ? calcRectFittingSA(activeKey, mwSampleW, mwSampleH, tbSa.bW, tbSa.bH) : 0;
      // Check for user override
      var mwEntry = priceBookCache ? priceBookCache[mcKey] : null;
      mc = (mwEntry && mwEntry.materialCost != null) ? mwEntry.materialCost : getCompanyMaterialCost(mcKey);
      var mwLhEntry = priceBookCache ? priceBookCache[lhCatKey(lhKey)] : null;
      lh = mwLhEntry ? mwLhEntry.laborHrs : null;
    }
    var isSqwingAssembly = activeKey === 'rect-sqwing';
    var isSqwingExpanded = isSqwingAssembly && !!pbExpandedAssemblies['rect-sqwing'];
    var ref = RECT_FITTING_REF[activeKey];
    var html = '<tr style="border-bottom:1px solid rgba(15,52,96,0.3)">';
    html += '<td' + clickAttr + '>';
    if (isSqwingAssembly) {
      html += '<button onclick="event.stopPropagation();togglePBAssembly(\'rect-sqwing\')" title="Show/hide turning vane assembly" style="background:transparent;border:none;color:#a0a0c0;cursor:pointer;font-size:10px;padding:0 4px 0 0">' + (isSqwingExpanded ? '\u25BC' : '\u25B6') + '</button>';
    }
    html += arrow + item.label;
    // Show surface area for rect fittings (read-only, derived from min-width class)
    if (isRectFit && ref && mwSampleSA > 0) {
      html += ' <span style="color:#666;font-size:9px">(SA: ' + mwSampleSA.toFixed(1) + ' SF)</span>';
    }
    html += '</td>';
    // Material: show auto-calc in dim green or user override in bright green
    html += '<td style="padding:4px 2px">';
    if (isRectFit && mc == null && autoCalcMc != null && autoCalcMc > 0) {
      html += '<input type="text" value="' + autoCalcMc.toFixed(2) + '" placeholder="\u2014" '
        + 'style="width:50px;background:#1a1a2e;border:1px solid #0f3460;color:#009966;padding:3px 4px;border-radius:3px;font-size:11px;text-align:right;font-style:italic" '
        + 'onchange="updatePBEntry(\'' + mcKey + '\',\'materialCost\',this.value)" title="Auto-calc from sheet weight \u2014 edit to override">';
    } else {
      html += pbInput(mcKey, 'materialCost', mc);
    }
    html += '</td>';
    // Per-item shop adder
    if (hasShopAdder) {
      var shopKey = (isRectFit ? lhKey : activeKey) + '-shop';
      var shopAdder = null;
      var shopIsDefault = false;
      var shopTitle = '';
      if (isSqwingAssembly && isRectFit) {
        var sqShop = resolveSqwingVaneShopPb(mwMax);
        shopKey = sqShop.shopKey;
        shopAdder = sqShop.shopAdder;
        shopIsDefault = sqShop.shopIsDefault;
        shopTitle = 'Vane shop fabrication $/EA (platform default by min-width class)';
      } else {
        var shopSaved = priceBookCache ? priceBookCache[shopKey] : null;
        shopAdder = shopSaved ? shopSaved.materialCost : null;
      }
      var shopColor = shopIsDefault ? '#cc8800' : '#ffaa00';
      var shopStyle = shopIsDefault ? 'font-style:italic' : '';
      html += '<td style="padding:4px 2px"><input type="text" value="' + (shopAdder != null ? (typeof shopAdder === 'number' ? shopAdder.toFixed(2) : shopAdder) : '') + '" placeholder="\u2014" '
        + 'style="width:50px;background:#1a1a2e;border:1px solid #0f3460;color:' + shopColor + ';padding:3px 4px;border-radius:3px;font-size:11px;text-align:right;' + shopStyle + '" '
        + 'title="' + (shopTitle || (shopIsDefault ? 'Default from pricing log' : '')) + '" '
        + 'onchange="updatePBEntry(\'' + shopKey + '\',\'materialCost\',this.value)"></td>';
    }
    // Labor: total hours across all categories + radar chart trigger
    var lhItemType = isRectFit ? 'fitting' : (sectionId === 'rect-acc' ? 'accessory' : (sectionId && sectionId.indexOf('-duct') !== -1 ? 'duct' : 'fitting'));
    var lhBaseKey = isRectFit ? lhKey : activeKey;
    // Determine sub-type for spiral/snaplock context
    var lhSubType = '';
    var rt = pbRoundType[sectionId];
    if (rt === 'snaplock') lhSubType = 'snaplock';
    else if (sectionId && sectionId.indexOf('round') !== -1) lhSubType = 'spiral';
    var totalLh = getTotalLaborHrs(lhBaseKey, null, lhItemType);
    html += pbLaborCell(lhBaseKey, lhItemType, lhSubType, totalLh, mcKey, autoCalcMc, gauge, activeKey, false);
    html += '</tr>';
    if (isSqwingAssembly && isSqwingExpanded) {
      html += renderSqwingExamplePanel(gauge || '26');
    }
    // Radar chart row (if this item is active)
    // Skip when rect fit is expanded — the matching per-class sub-row will render it instead
    if (radarChartTarget === lhBaseKey && !(isRectFit && isExpanded)) {
      var colSpan = hasShopAdder ? 4 : 3;
      html += '<tr onclick="event.stopPropagation()"><td colspan="' + colSpan + '" style="padding:8px;background:rgba(15,52,96,0.2);border-bottom:1px solid #0f3460">';
      html += renderRadarChart(lhBaseKey, lhItemType, radarChartSubType);
      html += '</td></tr>';
    }
  
    // ---- Rect fitting: expand by min-width class ----
    if (isExpanded && isRectFit) {
      var mwClassesExpanded = pbRectFitMinWidthClasses(activeKey);
      for (var mi = 0; mi < mwClassesExpanded.length; mi++) {
        var mwSub = mwClassesExpanded[mi];
        var mwMaxSub = mwSub.maxMin;
        var subW = mwSub.repW;
        var subH = mwSub.repH;
        var subTb = getTransitionBranchDims(activeKey, subW, subH);
        var subSA = RECT_FITTING_SA[activeKey] ? calcRectFittingSA(activeKey, subW, subH, subTb.bW, subTb.bH) : 0;
        var subAutoMc;
        // Flex connector: flat pricing from defaults
        if (activeKey === 'rect-flex-conn' && RECT_FLEX_CONN_DEFAULTS[mwMaxSub] != null) {
          subAutoMc = RECT_FLEX_CONN_DEFAULTS[mwMaxSub];
        } else {
          subAutoMc = calcRectFittingRawCost(activeKey, subW, subH, gauge || '26');
          // Add liner adder to sub-row auto-calc when toggle active
          if (pbLinerActive && subAutoMc != null) {
            var subLinerSA = RECT_FITTING_SA[activeKey] ? calcRectFittingSA(activeKey, subW, subH, subTb.bW, subTb.bH) : 0;
            subAutoMc += subLinerSA * getActiveLinerPricePerSF();
          }
        }
        var subMcKey = activeKey + '-mw' + mwMaxSub + (gauge ? '-g' + gauge : '');
        var subLhKey = activeKey + '-mw' + mwMaxSub;
        var subEntry = priceBookCache ? priceBookCache[subMcKey] : null;
        var subMc = (subEntry && subEntry.materialCost != null) ? subEntry.materialCost : getCompanyMaterialCost(subMcKey);
        var subShopKey = subLhKey + '-shop';
        var subShopSaved = priceBookCache ? priceBookCache[subShopKey] : null;
        var subShopAdder = (subShopSaved && subShopSaved.materialCost != null) ? subShopSaved.materialCost : null;
        // Fitting-specific shop adder defaults
        var subShopIsDefault = false;
        var subShopTitle = '';
        if (activeKey === 'rect-sqwing') {
          var subVaneShop = resolveSqwingVaneShopPb(mwMaxSub);
          subShopKey = subVaneShop.shopKey;
          subShopAdder = subVaneShop.shopAdder;
          subShopIsDefault = subVaneShop.shopIsDefault;
          subShopTitle = 'Vane shop fabrication $/EA (platform default)';
        } else if (subShopAdder == null) {
          var _fsd = null;
          if ((activeKey === 'rect-reducer' || activeKey === 'rect-eccReducer') && RECT_REDUCER_SHOP_DEFAULTS[mwMaxSub] != null) _fsd = RECT_REDUCER_SHOP_DEFAULTS[mwMaxSub];
          else if (activeKey === 'rect-endcap' && RECT_ENDCAP_SHOP_DEFAULTS[mwMaxSub] != null) _fsd = RECT_ENDCAP_SHOP_DEFAULTS[mwMaxSub];
          else if (activeKey === 'rect-transition' && RECT_TRANSITION_SHOP_DEFAULTS[mwMaxSub] != null) _fsd = RECT_TRANSITION_SHOP_DEFAULTS[mwMaxSub];
          else if (activeKey === 'rectTap' && RECT_TAP_SHOP_DEFAULTS[mwMaxSub] != null) _fsd = RECT_TAP_SHOP_DEFAULTS[mwMaxSub];
          else if (activeKey === 'rect-45el' && RECT_45EL_SHOP_DEFAULTS[mwMaxSub] != null) _fsd = RECT_45EL_SHOP_DEFAULTS[mwMaxSub];
          if (_fsd != null) { subShopAdder = _fsd; subShopIsDefault = true; }
        }
        var subTotalLh = getTotalLaborHrs(subLhKey, null, 'fitting');
        var isActiveMW = (mi === (pbMinWidthClass[sectionId] || 0));
        var rowBg = isActiveMW ? 'background:rgba(233,69,96,0.12)' : 'background:rgba(15,52,96,0.15)';
        html += '<tr style="border-bottom:1px solid rgba(15,52,96,0.15);' + rowBg + '">';
        html += '<td style="padding:3px 4px 3px 20px;color:#e94560;font-size:12px;font-weight:' + (isActiveMW ? '700' : '500') + '">' + mwSub.label;
        if (subSA > 0) html += ' <span style="color:#666;font-size:9px">(SA: ' + subSA.toFixed(1) + ' SF)</span>';
        if (activeKey === 'rect-sqwing') {
          var subSizeA = subW + 'x' + subH;
          var subDimSet = resolveRectFittingDimensionSetFromSizes(subSizeA, '', 0, false);
          var subVaneAsm = calculateSqwingVaneAssemblyCost(
            { type: 'sqwing', sizeA: subSizeA },
            subDimSet,
            TURNING_VANE_DEFAULTS,
            { mwMax: mwMaxSub, priceBookCache: priceBookCache }
          );
          if (subVaneAsm && subVaneAsm.materialCost > 0) {
            html += ' <span style="color:#009966;font-size:9px;font-style:italic" title="Default vane + rail + vane shop">(vane asm $' + subVaneAsm.materialCost.toFixed(2) + ')</span>';
          }
        }
        html += '</td>';
        html += '<td style="padding:3px 2px">';
        if (subMc == null && subAutoMc != null && subAutoMc > 0) {
          html += '<input type="text" value="' + subAutoMc.toFixed(2) + '" placeholder="—" '
            + 'style="width:50px;background:#1a1a2e;border:1px solid #0f3460;color:#009966;padding:3px 4px;border-radius:3px;font-size:11px;text-align:right;font-style:italic" '
            + 'onchange="updatePBEntry(\'' + subMcKey + '\',\'materialCost\',this.value)" title="Auto-calc from sheet weight — edit to override">';
        } else {
          html += pbInput(subMcKey, 'materialCost', subMc);
        }
        html += '</td>';
        var subShopColor = subShopIsDefault ? '#cc8800' : '#ffaa00';
        var subShopStyle = subShopIsDefault ? 'font-style:italic' : '';
        html += '<td style="padding:3px 2px"><input type="text" value="' + (subShopAdder != null ? subShopAdder.toFixed(2) : '') + '" placeholder="—" style="width:50px;background:#1a1a2e;border:1px solid #0f3460;color:' + subShopColor + ';padding:3px 4px;border-radius:3px;font-size:11px;text-align:right;' + subShopStyle + '" onchange="updatePBEntry(\'' + subShopKey + '\',\'materialCost\',this.value)" title="' + (subShopTitle || (subShopIsDefault ? 'Default from pricing log' : '')) + '"></td>';
        html += pbLaborCell(subLhKey, 'fitting', '', subTotalLh, subMcKey, subAutoMc, gauge || '26', activeKey, true);
        html += '</tr>';
        if (radarChartTarget === subLhKey) {
          html += '<tr onclick="event.stopPropagation()"><td colspan="4" style="padding:8px;background:rgba(15,52,96,0.2);border-bottom:1px solid #0f3460">';
          html += renderRadarChart(subLhKey, 'fitting', '');
          html += '</td></tr>';
        }
      }
    }
    // ---- Two-dimension pricing: expandable tree with sub-rows ----
    else if (isExpanded && hasPairs) {
      var isReducer = activeKey.indexOf('reducer') !== -1 || activeKey.indexOf('eccReducer') !== -1;
      var mainLabel = isReducer ? 'Inlet' : 'Main';
      var subLabel = isReducer ? 'Outlet' : 'Branch';
      for (var si = 0; si < item.sizes.length; si++) {
        var mainSz = item.sizes[si];
        html += '<tr style="border-bottom:1px solid rgba(15,52,96,0.2);background:rgba(15,52,96,0.15)">';
        html += '<td onclick="togglePBSizePairExpand(\'' + activeKey + '-' + mainSz + '\')" style="padding:3px 4px 3px 16px;color:#00c8ff;font-size:12px;cursor:pointer;font-weight:600" onmouseover="this.style.color=\'#4dd9ff\'" onmouseout="this.style.color=\'#00c8ff\'">';
        var pairExpanded = !!pbExpandedItems[activeKey + '-' + mainSz];
        html += (pairExpanded ? '\u25BC ' : '\u25B6 ') + mainSz + '\u2033 ' + mainLabel;
        html += '</td>';
        var szKey = activeKey + '-' + mainSz;
        var szMc = getMaterialForGauge(szKey, gauge || '26');
        var szGaugeKey = gauge ? szKey + '-g' + gauge : szKey;
        var szEntry = priceBookCache ? priceBookCache[szKey] : null;
        var szLhEntry = priceBookCache ? priceBookCache[lhCatKey(szKey)] : null;
        var szLh = szLhEntry ? szLhEntry.laborHrs : (szEntry ? szEntry.laborHrs : null);
        html += '<td style="padding:3px 2px">' + pbInput(szGaugeKey, 'materialCost', szMc) + '</td>';
        var szTotalLh = getTotalLaborHrs(szKey, null, 'fitting');
        var szSubType = (pbRoundType[sectionId] === 'snaplock') ? 'snaplock' : 'spiral';
        html += '<td style="padding:3px 2px;text-align:center;cursor:pointer" onclick="event.stopPropagation();toggleRadarChart(\'' + szKey + '\',\'fitting\',\'' + szSubType + '\')">';
        html += '<span style="color:#ffaa00;font-size:11px">' + (szTotalLh > 0 ? szTotalLh.toFixed(2) + 'h' : '\u2014') + '</span>';
        html += ' <span style="color:#555;font-size:9px">\u25BC</span></td>';
        html += '</tr>';
        if (radarChartTarget === szKey) {
          html += '<tr onclick="event.stopPropagation()"><td colspan="3" style="padding:8px;background:rgba(15,52,96,0.2);border-bottom:1px solid #0f3460">';
          html += renderRadarChart(szKey, 'fitting', radarChartSubType);
          html += '</td></tr>';
        }
        if (pairExpanded) {
          for (var bi = 0; bi < item.sizes.length; bi++) {
            var subSz = item.sizes[bi];
            if (subSz > mainSz) continue;
            var pairKey = activeKey + '-' + mainSz + 'x' + subSz;
            var pairMc = getMaterialForGauge(pairKey, gauge || '26');
            var pairGaugeKey = gauge ? pairKey + '-g' + gauge : pairKey;
            var pairEntry = priceBookCache ? priceBookCache[pairKey] : null;
            var pairLhEntry = priceBookCache ? priceBookCache[lhCatKey(pairKey)] : null;
            var pairLh = pairLhEntry ? pairLhEntry.laborHrs : (pairEntry ? pairEntry.laborHrs : null);
            html += '<tr style="border-bottom:1px solid rgba(15,52,96,0.1);background:rgba(15,52,96,0.25)">';
            html += '<td style="padding:2px 4px 2px 36px;color:#a0c8ff;font-size:11px">';
            html += mainSz + '\u2033\u00d7' + subSz + '\u2033';
            html += '</td>';
            html += '<td style="padding:2px 2px">' + pbInput(pairGaugeKey, 'materialCost', pairMc) + '</td>';
            var pairTotalLh = getTotalLaborHrs(pairKey, null, 'fitting');
            html += '<td style="padding:2px 2px;text-align:center;cursor:pointer" onclick="event.stopPropagation();toggleRadarChart(\'' + pairKey + '\',\'fitting\',\'' + szSubType + '\')">';
            html += '<span style="color:#ffaa00;font-size:10px">' + (pairTotalLh > 0 ? pairTotalLh.toFixed(2) + 'h' : '\u2014') + '</span></td>';
            html += '</tr>';
            if (radarChartTarget === pairKey) {
              html += '<tr onclick="event.stopPropagation()"><td colspan="3" style="padding:8px;background:rgba(15,52,96,0.2);border-bottom:1px solid #0f3460">';
              html += renderRadarChart(pairKey, 'fitting', radarChartSubType);
              html += '</td></tr>';
            }
          }
        }
      }
    }
    // ---- Single-dimension per-size rows (elbows, endcaps, couplings, etc.) ----
    else if (isExpanded) {
      for (var si = 0; si < item.sizes.length; si++) {
        var sz = item.sizes[si];
        var sizeKey = activeKey + '-' + sz;
        var szMc = getMaterialForGauge(sizeKey, gauge || '26');
        var szGaugeKey = gauge ? sizeKey + '-g' + gauge : sizeKey;
        var szEntry = priceBookCache ? priceBookCache[sizeKey] : null;
        var szLhEntry2 = priceBookCache ? priceBookCache[lhCatKey(sizeKey)] : null;
        var szLh = szLhEntry2 ? szLhEntry2.laborHrs : (szEntry ? szEntry.laborHrs : null);
        html += '<tr style="border-bottom:1px solid rgba(15,52,96,0.15);background:rgba(15,52,96,0.15)">';
        html += '<td onclick="togglePBItemExpand(\'' + activeKey + '\')" style="padding:3px 4px 3px 20px;color:#00c8ff;font-size:12px;cursor:pointer" onmouseover="this.style.color=\'#4dd9ff\'" onmouseout="this.style.color=\'#00c8ff\'">' + sz + '\u2033</td>';
        html += '<td style="padding:3px 2px">' + pbInput(szGaugeKey, 'materialCost', szMc) + '</td>';
        var szTotLh = getTotalLaborHrs(sizeKey, null, 'fitting');
        var szSub = (pbRoundType[sectionId] === 'snaplock') ? 'snaplock' : 'spiral';
        html += '<td style="padding:3px 2px;text-align:center;cursor:pointer" onclick="event.stopPropagation();toggleRadarChart(\'' + sizeKey + '\',\'fitting\',\'' + szSub + '\')">';
        html += '<span style="color:#ffaa00;font-size:11px">' + (szTotLh > 0 ? szTotLh.toFixed(2) + 'h' : '\u2014') + '</span>';
        html += ' <span style="color:#555;font-size:9px">\u25BC</span></td>';
        html += '</tr>';
        // Radar chart row (rendered after the complete size row)
        if (radarChartTarget === sizeKey) {
          html += '<tr onclick="event.stopPropagation()"><td colspan="3" style="padding:8px;background:rgba(15,52,96,0.2);border-bottom:1px solid #0f3460">';
          html += renderRadarChart(sizeKey, 'fitting', radarChartSubType);
          html += '</td></tr>';
        }
      }
    }
    return html;
  }
  
  function pbRowEditable(item, sectionId) {
    // Resolve active key (flex Black/Silver toggle + pipe schedule/construction)
    var resolved = resolvePipePBItem(item, sectionId);
    var activeKey = resolved.key;
    if (resolved.altKey && pbFlexColor[sectionId] === 'silver') activeKey = resolved.altKey;
    var entry = priceBookCache ? priceBookCache[activeKey] : null;
    var mc = entry ? entry.materialCost : null;
    var mcIsSeedDefault = false;
    if (isTurningVaneAccessoryKey(activeKey)) {
      var vaneMat = resolveTurningVaneAccessoryMaterial(activeKey, priceBookCache);
      mc = vaneMat.value;
      mcIsSeedDefault = vaneMat.isDefault;
    } else {
      if (mc == null) mc = getCompanyMaterialCost(activeKey);
      if (mc == null && PIPE_MATERIAL_DEFAULTS[activeKey] != null) mc = PIPE_MATERIAL_DEFAULTS[activeKey];
      if (mc == null && PIPE_FITTING_DEFAULTS[activeKey] != null) mc = PIPE_FITTING_DEFAULTS[activeKey];
      // Fall back to solid/legacy key when foam/sch80 seed missing
      if (mc == null && resolved.key !== item.key) {
        if (PIPE_MATERIAL_DEFAULTS[item.key] != null) mc = PIPE_MATERIAL_DEFAULTS[item.key];
        if (mc == null && PIPE_FITTING_DEFAULTS[item.key] != null) mc = PIPE_FITTING_DEFAULTS[item.key];
      }
    }
    // Fallback to SNAPLOCK_DEFAULTS for flex items
    if (mc == null && typeof SNAPLOCK_DEFAULTS !== 'undefined' && SNAPLOCK_DEFAULTS[activeKey] && SNAPLOCK_DEFAULTS[activeKey]['26'] != null) {
      mc = SNAPLOCK_DEFAULTS[activeKey]['26'];
    }
    var lhEntry = priceBookCache ? priceBookCache[lhCatKey(activeKey)] : null;
    var lh = lhEntry ? lhEntry.laborHrs : (entry ? entry.laborHrs : null);
    var hasShopAdder = sectionId === 'rect-acc';
    var html = '<tr style="border-bottom:1px solid rgba(15,52,96,0.3)">';
    var isFlex = sectionId === 'round-flex';
    // Liner items get a radio button for selection
    if (item.isLiner) {
      var isActive = pbActiveLiner === activeKey;
      var radioBg = isActive ? 'background:#ff6b6b;border-color:#ff6b6b' : 'background:#1a1a2e;border-color:#0f3460';
      html += '<td style="padding:4px;color:#e0e0e0;font-size:11px">';
      html += '<span onclick="event.stopPropagation();setActiveLiner(\'' + activeKey + '\')" style="display:inline-block;width:12px;height:12px;border-radius:50%;border:2px solid;cursor:pointer;vertical-align:middle;margin-right:6px;' + radioBg + '" title="Set as active liner"></span>';
      html += item.label + '</td>';
    } else {
      html += '<td style="padding:4px;color:#e0e0e0;font-size:11px">' + (resolved.label || item.label) + '</td>';
    }
    if (isFlex) {
      // Display as $/Roll (×25), save as $/ft (÷25)
      var rollPrice = mc != null ? (mc * 25).toFixed(2) : '';
      html += '<td style="padding:4px 2px"><input type="text" value="' + rollPrice + '" placeholder="\u2014" style="width:60px;background:#1a1a2e;border:1px solid #0f3460;color:#00ff88;padding:3px 5px;border-radius:3px;font-size:11px;text-align:right" onchange="updatePBEntry(\'' + activeKey + '\',\'materialCost\',parseFloat(this.value)/25)"></td>';
    } else if (mcIsSeedDefault && mc != null) {
      html += '<td style="padding:4px 2px"><input type="text" value="' + mc.toFixed(2) + '" placeholder="\u2014" '
        + 'style="width:60px;background:#1a1a2e;border:1px solid #0f3460;color:#009966;padding:3px 5px;border-radius:3px;font-size:11px;text-align:right;font-style:italic" '
        + 'onchange="updatePBEntry(\'' + activeKey + '\',\'materialCost\',this.value)" title="Platform default — double vane $1.63/EA, rail $2.02/LF (edit to override)"></td>';
    } else {
      html += '<td style="padding:4px 2px">' + pbInput(activeKey, 'materialCost', mc) + '</td>';
    }
    if (hasShopAdder) {
      var shopKey = activeKey + '-shop';
      var shopSaved = priceBookCache ? priceBookCache[shopKey] : null;
      var shopAdder = shopSaved ? shopSaved.materialCost : null;
      html += '<td style="padding:4px 2px"><input type="text" value="' + (shopAdder != null ? shopAdder : '') + '" placeholder="\u2014" style="width:50px;background:#1a1a2e;border:1px solid #0f3460;color:#ffaa00;padding:3px 4px;border-radius:3px;font-size:11px;text-align:right" onchange="updatePBEntry(\'' + shopKey + '\',\'materialCost\',this.value)"></td>';
    }
    // Labor: total hours + radar trigger
    var pipeItem = isPipeRunLaborKey(activeKey) || isPipeFittingLaborKey(activeKey);
    var lhType = pipeItem ? 'pipe' : (hasShopAdder ? 'accessory' : 'duct');
    var totalLh = getTotalLaborHrs(activeKey, null, lhType);
    html += pbLaborCell(activeKey, lhType, '', totalLh, activeKey, mc, null, activeKey, false);
    html += '</tr>';
    // Radar chart row
    if (radarChartTarget === activeKey) {
      var colSpan = hasShopAdder ? 4 : 3;
      html += '<tr onclick="event.stopPropagation()"><td colspan="' + colSpan + '" style="padding:8px;background:rgba(15,52,96,0.2);border-bottom:1px solid #0f3460">';
      html += renderRadarChart(activeKey, lhType);
      html += '</td></tr>';
    }
    return html;
  }
  
  function pbColumnHeader(hasMaterialInput, sectionId) {
    var matLabel;
    if (sectionId && sectionId.indexOf('-acc') !== -1) {
      matLabel = 'Rate';
    } else if (sectionId && sectionId.indexOf('hanger-') === 0) {
      return '<tr style="color:#a0a0c0;font-size:10px;text-transform:uppercase;letter-spacing:0.3px"><th style="padding:4px;text-align:left">Item</th><th style="padding:4px;text-align:center;width:70px">Material</th><th style="padding:4px;text-align:center;width:84px" title="Labor rate per LF or EA — see row unit">Labor rate</th></tr>';
    } else if (sectionId && (sectionId.indexOf('-fit') !== -1)) {
      matLabel = '$/Ea';
    } else if (sectionId && sectionId.indexOf('pipe-') === 0) {
      matLabel = '$/LF';
    } else if (sectionId && sectionId === 'round-flex') {
      matLabel = '$/Roll';
    } else if (sectionId && (sectionId.indexOf('-duct') !== -1)) {
      matLabel = '$/Ft';
    } else {
      matLabel = hasMaterialInput ? 'Material $' : '$/Ft';
    }
    // Sections with shop adder get 4 columns
    if (sectionId === 'rect-fit' || sectionId === 'rect-acc') {
      return '<tr style="color:#a0a0c0;font-size:10px;text-transform:uppercase;letter-spacing:0.3px"><th style="padding:4px;text-align:left">Item</th><th style="padding:4px;text-align:center;width:55px">' + matLabel + '</th><th style="padding:4px;text-align:center;width:55px">Shop +$</th><th style="padding:4px;text-align:center;width:72px" title="Labor hours — building icon saves company default">Labor <span style="font-size:9px;opacity:0.55">&#127970;</span></th></tr>';
    }
    return '<tr style="color:#a0a0c0;font-size:10px;text-transform:uppercase;letter-spacing:0.3px"><th style="padding:4px;text-align:left">Item</th><th style="padding:4px;text-align:center;width:70px">' + matLabel + '</th><th style="padding:4px;text-align:center;width:72px" title="Labor hours — building icon saves company default">Labor <span style="font-size:9px;opacity:0.55">&#127970;</span></th></tr>';
  }
  
  function getHangerPriceBookItems(family) {
    const types = (HANGER_DEFAULTS && HANGER_DEFAULTS.types) || {};
    return Object.keys(types)
      .filter(function(key) {
        const fam = types[key].family || '';
        return family ? fam === family : fam !== 'hardware';
      })
      .map(function(key) {
        return { key: key, label: types[key].label || key };
      });
  }
  
  function getHangerPriceBookMaterialRate(key) {
    var entry = priceBookCache ? priceBookCache[key] : null;
    if (entry && entry.materialCost != null) return parseFloat(entry.materialCost) || 0;
    var def = HANGER_DEFAULTS.pricing && HANGER_DEFAULTS.pricing[key];
    if (!def) return 0;
    if (def.materialUnit === 'LF' && def.materialCostPerLf != null) return parseFloat(def.materialCostPerLf) || 0;
    return def.materialCost != null ? (parseFloat(def.materialCost) || 0) : 0;
  }
  
  function getHangerPriceBookMaterialUnit(key) {
    var def = HANGER_DEFAULTS.pricing && HANGER_DEFAULTS.pricing[key];
    return def && def.materialUnit ? def.materialUnit : 'EA';
  }
  
  function getSpiralWireAssemblyPreview() {
    var defaults = (HANGER_DEFAULTS.takeoffDefaults && HANGER_DEFAULTS.takeoffDefaults.spiralWire) || {};
    var dropFt = defaults.defaultDropFt != null ? parseFloat(defaults.defaultDropFt) : 2;
    var wireEach = calculateSpiralWireLengthEach('hanger-spiral-wire', dropFt);
    var assembly = HANGER_DEFAULTS.assemblies && HANGER_DEFAULTS.assemblies['hanger-spiral-wire'];
    var parts = [];
    var total = 0;
    if (!Array.isArray(assembly)) return { dropFt, wireEach, total, parts };
    for (var i = 0; i < assembly.length; i++) {
      var component = assembly[i];
      var componentKey = component.componentKey;
      if (!componentKey) continue;
      var qtyEach = component.quantity === 'wireLengthEach' ? wireEach : (parseFloat(component.quantity) || 0);
      var unit = getHangerPriceBookMaterialUnit(componentKey);
      var rate = getHangerPriceBookMaterialRate(componentKey);
      var amount = qtyEach * rate;
      total += amount;
      parts.push({
        key: componentKey,
        label: getHangerLabel(componentKey),
        qtyEach,
        unit,
        rate,
        amount
      });
    }
    return { dropFt, wireEach, total, parts };
  }

  /** Vane shop fabrication $/EA for Price Book (rect-sqwing-mw{N}-vane-shop). */
  function resolveSqwingVaneShopPb(mwMax) {
    var shopKey = 'rect-sqwing-mw' + mwMax + '-vane-shop';
    var saved = priceBookCache ? priceBookCache[shopKey] : null;
    var seedShop = getSqwingVaneShopDefault(mwMax);
    if (saved && saved.materialCost != null) {
      var val = parseFloat(saved.materialCost) || 0;
      var isDefault = isPlatformSqwingVaneShopRate(mwMax, val) || isLegacySqwingVaneShopRate(mwMax, val);
      return { shopKey: shopKey, shopAdder: val, shopIsDefault: isDefault };
    }
    if (seedShop != null) {
      return { shopKey: shopKey, shopAdder: seedShop, shopIsDefault: true };
    }
    return { shopKey: shopKey, shopAdder: null, shopIsDefault: false };
  }

  function resolveSqwingShellShopAdder(mainW, mainH) {
    var mwMax = findMinWidthClass(mainW, mainH);
    var shopKey = 'rect-sqwing-mw' + mwMax + '-shop';
    var saved = priceBookCache ? priceBookCache[shopKey] : null;
    if (saved && saved.materialCost != null) return parseFloat(saved.materialCost) || 0;
    if (RECT_45EL_SHOP_DEFAULTS[mwMax] != null) return RECT_45EL_SHOP_DEFAULTS[mwMax];
    return 0;
  }

  function calcSqwingExampleBreakdown(gauge) {
    var w = parseFloat(pbSqwingExample.w) || 0;
    var h = parseFloat(pbSqwingExample.h) || 0;
    var linerIn = parseFloat(pbSqwingExample.liner) || 0;
    var lined = linerIn > 0;
    if (w <= 0 || h <= 0) return null;

    var sizeA = Math.round(w) + 'x' + Math.round(h);
    var dimSet = resolveRectFittingDimensionSetFromSizes(sizeA, '', linerIn, lined);
    var mainI = dimSet && dimSet.mainInternal;
    var mainW = mainI && mainI.W > 0 ? mainI.W : w;
    var mainH = mainI && mainI.H > 0 ? mainI.H : h;
    var mwMax = findMinWidthClass(mainW, mainH);
    var g = gauge || '26';
    var mcKey = 'rect-sqwing-mw' + mwMax + '-g' + g;
    var lhKey = 'rect-sqwing-mw' + mwMax;
    var mwEntry = priceBookCache ? priceBookCache[mcKey] : null;
    var shellMc = (mwEntry && mwEntry.materialCost != null) ? mwEntry.materialCost : getCompanyMaterialCost(mcKey);
    var shellIsOverride = shellMc != null;
    var linerCost = 0;
    var sa = calcRectFittingSA('rect-sqwing', mainW, mainH) || 0;

    if (shellIsOverride) {
      if (lined) {
        linerCost = sa * getLinerPricePerSFByThickness(linerIn);
        shellMc += linerCost;
      }
    } else {
      shellMc = calcRectFittingRawCost('rect-sqwing', mainW, mainH, g);
      if (shellMc == null) shellMc = 0;
      if (lined) {
        linerCost = sa * getLinerPricePerSFByThickness(linerIn);
        shellMc += linerCost;
      }
    }

    var shellShop = shellIsOverride ? 0 : resolveSqwingShellShopAdder(mainW, mainH);
    var shellShopIsDefault = !shellIsOverride && shellShop > 0
      && RECT_45EL_SHOP_DEFAULTS[mwMax] != null
      && Math.abs(shellShop - RECT_45EL_SHOP_DEFAULTS[mwMax]) < 0.02;
    var shellTotal = shellMc + shellShop;
    var fitting = { type: 'sqwing', sizeA: sizeA };
    var vanePreview = calculateSqwingVaneAssemblyCost(fitting, dimSet, TURNING_VANE_DEFAULTS, {
      priceBookCache: priceBookCache,
      mwMax: mwMax,
    });
    var laborHrs = getTotalLaborHrs(lhKey, null, 'fitting');

    return {
      w: w,
      h: h,
      mainW: mainW,
      mainH: mainH,
      mwMax: mwMax,
      sa: sa,
      planWidthIn: vanePreview.planWidthIn,
      vaneCount: vanePreview.vaneCount,
      shellMc: shellMc,
      shellShop: shellShop,
      shellShopIsDefault: shellShopIsDefault,
      shellTotal: shellTotal,
      shellIsOverride: shellIsOverride,
      linerIn: linerIn,
      linerCost: linerCost,
      vaneParts: vanePreview.parts || [],
      vaneMaterial: vanePreview.materialCost || 0,
      materialTotal: shellTotal + (vanePreview.materialCost || 0),
      laborHrs: laborHrs,
      lhKey: lhKey,
    };
  }

  function renderSqwingExamplePanel(gauge) {
    var ex = calcSqwingExampleBreakdown(gauge);
    var colSpan = 4;
    var html = '<tr style="background:rgba(15,52,96,0.18);border-bottom:1px solid rgba(15,52,96,0.35)">';
    html += '<td colspan="' + colSpan + '" style="padding:8px 8px">';
    html += '<div style="background:linear-gradient(135deg,rgba(233,69,96,0.1),rgba(15,52,96,0.35));border:1px solid rgba(233,69,96,0.25);border-radius:10px;padding:10px 12px">';
    html += '<div style="color:#e94560;font-size:11px;font-weight:700;margin-bottom:8px">Sq Wing EL Calculator</div>';
    html += '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:end;font-size:10px;color:#a0a0c0;margin-bottom:8px">';
    html += '<label>ID W<br><input type="number" step="1" min="1" value="' + escapeHtml(pbSqwingExample.w) + '" onchange="updatePBSqwingExample(\'w\',this.value)" style="width:52px;background:#1a1a2e;border:1px solid #0f3460;color:#e0e0e0;padding:4px;border-radius:4px;font-size:11px"></label>';
    html += '<label>ID H<br><input type="number" step="1" min="1" value="' + escapeHtml(pbSqwingExample.h) + '" onchange="updatePBSqwingExample(\'h\',this.value)" style="width:52px;background:#1a1a2e;border:1px solid #0f3460;color:#e0e0e0;padding:4px;border-radius:4px;font-size:11px"></label>';
    html += '<label>Liner<br><select onchange="updatePBSqwingExample(\'liner\',this.value)" style="background:#1a1a2e;border:1px solid #0f3460;color:#e0e0e0;padding:4px;border-radius:4px;font-size:11px">';
    html += '<option value="0"' + (parseFloat(pbSqwingExample.liner) === 0 ? ' selected' : '') + '>None</option>';
    html += '<option value="1"' + (parseFloat(pbSqwingExample.liner) === 1 ? ' selected' : '') + '>1"</option>';
    html += '<option value="1.5"' + (parseFloat(pbSqwingExample.liner) === 1.5 ? ' selected' : '') + '>1.5"</option>';
    html += '</select></label>';
    html += '<span style="color:#666;font-size:9px;padding-bottom:4px">Gauge ' + escapeHtml(gauge || '26') + ' from section header</span>';
    html += '</div>';

    if (!ex) {
      html += '<div style="color:#666;font-size:10px">Enter internal W×H to preview shell, vanes, and total fitting cost.</div>';
      html += '</div></td></tr>';
      return html;
    }

    html += '<div style="color:#666;font-size:9px;margin-bottom:6px">';
    html += 'Outer ' + ex.mainW + '×' + ex.mainH + ' · SA ' + ex.sa.toFixed(1) + ' SF · Min-width class ' + ex.mwMax + '"';
    html += ' · Throat ' + ex.planWidthIn + '" · ' + ex.vaneCount + ' double vanes';
    html += '</div>';

    html += '<div style="color:#e0e0e0;font-size:10px;font-weight:600;margin-bottom:4px">Shell elbow</div>';
    html += '<div style="display:flex;justify-content:space-between;gap:10px;font-size:10px;margin-bottom:2px">';
    html += '<span style="color:#a0a0c0">Sheet metal' + (ex.shellIsOverride ? ' (price book override)' : ' (auto-calc)') + '</span>';
    html += '<span style="color:#009966">$' + (ex.shellMc - ex.linerCost).toFixed(2) + '</span>';
    html += '</div>';
    if (ex.linerCost > 0) {
      html += '<div style="display:flex;justify-content:space-between;gap:10px;font-size:10px;margin-bottom:2px">';
      html += '<span style="color:#a0a0c0">Liner (' + ex.linerIn + '")</span>';
      html += '<span style="color:#ff8787">$' + ex.linerCost.toFixed(2) + '</span>';
      html += '</div>';
    }
    if (ex.shellShop > 0) {
      var shellShopStyle = ex.shellShopIsDefault ? 'color:#cc8800;font-style:italic' : 'color:#ffaa00';
      html += '<div style="display:flex;justify-content:space-between;gap:10px;font-size:10px;margin-bottom:2px">';
      html += '<span style="color:#a0a0c0">Shell shop (mw' + ex.mwMax + (ex.shellShopIsDefault ? ' default' : '') + ')</span>';
      html += '<span style="' + shellShopStyle + '">$' + ex.shellShop.toFixed(2) + '</span>';
      html += '</div>';
    }
    html += '<div style="display:flex;justify-content:space-between;gap:10px;font-size:10px;margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid rgba(15,52,96,0.45)">';
    html += '<span style="color:#e0e0e0">Shell subtotal</span>';
    html += '<span style="color:#00ff88;font-weight:600">$' + ex.shellTotal.toFixed(2) + '</span>';
    html += '</div>';

    html += '<div style="color:#e0e0e0;font-size:10px;font-weight:600;margin-bottom:4px">Turning vane assembly</div>';
    for (var vi = 0; vi < ex.vaneParts.length; vi++) {
      var vp = ex.vaneParts[vi];
      var vpStyle = vp.isDefault ? 'color:#009966;font-style:italic' : 'color:#00ff88';
      html += '<div style="display:flex;justify-content:space-between;gap:10px;font-size:10px">';
      html += '<span style="color:#a0a0c0">' + escapeHtml(vp.label) + (vp.isDefault ? ' (default)' : '') + '</span>';
      html += '<span style="' + vpStyle + '">' + vp.qty.toFixed(vp.unit === 'LF' ? 2 : 0) + ' ' + vp.unit + ' × $' + vp.rate.toFixed(2) + ' = $' + vp.amount.toFixed(2) + '</span>';
      html += '</div>';
    }
    html += '<div style="display:flex;justify-content:space-between;gap:10px;font-size:10px;margin:8px 0;padding-bottom:6px;border-bottom:1px solid rgba(15,52,96,0.45)">';
    html += '<span style="color:#e0e0e0">Vane subtotal</span>';
    html += '<span style="color:#00ff88;font-weight:600">$' + ex.vaneMaterial.toFixed(2) + '</span>';
    html += '</div>';

    html += '<div style="display:flex;justify-content:space-between;align-items:flex-end;flex-wrap:wrap;gap:8px">';
    html += '<div style="font-size:10px;color:#a0a0c0;line-height:1.55">';
    html += '<span style="color:#009966">$' + ex.shellTotal.toFixed(2) + '</span> shell + ';
    html += '<span style="color:#00ff88">$' + ex.vaneMaterial.toFixed(2) + '</span> vanes = ';
    html += '<span style="color:#00ff88;font-weight:700">$' + ex.materialTotal.toFixed(2) + '</span> material';
    if (ex.laborHrs > 0) {
      html += ' · <span style="color:#ffaa00;font-weight:700">' + ex.laborHrs.toFixed(2) + ' h</span> fitting labor';
      html += ' <span style="color:#666">(' + ex.lhKey + ')</span>';
    }
    html += '</div>';
    html += '<div style="text-align:right">';
    html += '<div style="color:#00ff88;font-size:16px;font-weight:800">$' + ex.materialTotal.toFixed(2) + '</div>';
    html += '<div style="color:#666;font-size:9px">material per elbow</div>';
    html += '</div></div>';

    html += '<div style="color:#666;font-size:9px;margin-top:8px">Matches compile rollup. Vane shop $/EA is in the Shop column; component $/EA and $/LF are under Accessories.</div>';
    html += '</div></td></tr>';
    return html;
  }

  function renderSpiralWireAssemblyBreakdown() {
    var preview = getSpiralWireAssemblyPreview();
    var html = '<tr style="background:rgba(15,52,96,0.18);border-bottom:1px solid rgba(15,52,96,0.35)">';
    html += '<td colspan="3" style="padding:7px 8px;color:#a0a0c0;font-size:10px;line-height:1.5">';
    html += '<div><span style="color:#e0e0e0;font-weight:600">Assembly pricing:</span> derived from components at default ' + preview.dropFt + ' ft wire drop.</div>';
    html += '<div><span style="color:#ffaa00">Wire length:</span> ' + preview.wireEach.toFixed(2) + ' LF each';
    html += ' <span style="color:#666">including upper/lower allowances and waste</span></div>';
    for (var i = 0; i < preview.parts.length; i++) {
      var p = preview.parts[i];
      html += '<div style="display:flex;justify-content:space-between;gap:10px">';
      html += '<span>' + escapeHtml(p.label) + '</span>';
      html += '<span style="color:#00ff88">' + p.qtyEach.toFixed(p.unit === 'LF' ? 2 : 0) + ' ' + p.unit + ' × $' + p.rate.toFixed(2) + ' = $' + p.amount.toFixed(2) + '</span>';
      html += '</div>';
    }
    html += '<div style="margin-top:3px;border-top:1px solid #0f3460;padding-top:3px;display:flex;justify-content:space-between">';
    html += '<span style="color:#e0e0e0">Derived material per hanger</span><span style="color:#00ff88;font-weight:700">$' + preview.total.toFixed(2) + ' / EA</span>';
    html += '</div>';
    html += '<div style="color:#666;margin-top:3px">Edit the wire rope and upper/lower/gripper component rows in Hanger Hardware to change this assembly price.</div>';
    html += '</td></tr>';
    return html;
  }
  
  function renderHangerPriceBookSection(sec) {
    var html = pbColumnHeader(true, sec.id);
    var items = getHangerPriceBookItems(sec.family);
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var key = item.key;
      var entry = priceBookCache ? priceBookCache[key] : null;
      var def = HANGER_DEFAULTS.pricing && HANGER_DEFAULTS.pricing[key];
      var unit = def && def.materialUnit ? def.materialUnit : 'EA';
      var mc = entry && entry.materialCost != null ? entry.materialCost : (def ? (unit === 'LF' ? def.materialCostPerLf : def.materialCost) : null);
      var laborUnit = getHangerLaborUnit(key);
      var totalLh = getTotalLaborHrs(key, null, 'accessory');
      var isSpiralWireAssembly = key === 'hanger-spiral-wire';
      var assemblyPreview = isSpiralWireAssembly ? getSpiralWireAssemblyPreview() : null;
      var isAssemblyExpanded = isSpiralWireAssembly && !!pbExpandedAssemblies[key];
      html += '<tr style="border-bottom:1px solid rgba(15,52,96,0.3)">';
      html += '<td style="padding:4px;color:#e0e0e0;font-size:11px">';
      if (isSpiralWireAssembly) {
        html += '<button onclick="event.stopPropagation();togglePBAssembly(\'' + key + '\')" title="Show/hide assembly pricing" style="background:transparent;border:none;color:#a0a0c0;cursor:pointer;font-size:10px;padding:0 4px 0 0">' + (isAssemblyExpanded ? '\u25BC' : '\u25B6') + '</button>';
      }
      html += item.label + ' <span style="color:#666;font-size:9px">' + formatHangerMaterialUnitLabel(unit) + '</span></td>';
      if (isSpiralWireAssembly) {
        html += '<td style="padding:4px 2px;text-align:center"><span style="color:#00ff88;font-size:11px" title="Derived from wire and attachment components">$' + assemblyPreview.total.toFixed(2) + '/EA</span></td>';
      } else {
        html += '<td style="padding:4px 2px">' + pbInput(key, 'materialCost', mc) + '</td>';
      }
      html += '<td style="padding:4px 2px;text-align:center;cursor:pointer" onclick="toggleRadarChart(\'' + key + '\',\'accessory\',\'\')" title="Click to edit labor breakdown">';
      html += '<span style="color:#ffaa00;font-size:11px">' + formatPbLaborTotal(totalLh) + (totalLh > 0 ? formatHangerLaborUnitLabel(laborUnit) : '') + '</span>';
      html += ' <span style="color:#555;font-size:9px">\u25BC</span></td>';
      html += '</tr>';
      if (isSpiralWireAssembly && isAssemblyExpanded) {
        html += renderSpiralWireAssemblyBreakdown();
      }
      if (radarChartTarget === key) {
        html += '<tr onclick="event.stopPropagation()"><td colspan="3" style="padding:8px;background:rgba(15,52,96,0.2);border-bottom:1px solid #0f3460">';
        html += renderRadarChart(key, 'accessory', '');
        html += '</td></tr>';
      }
    }
    if (items.length === 0) {
      html += '<tr><td colspan="3" style="padding:10px;color:#666;font-size:11px">No hanger defaults loaded.</td></tr>';
    }
    return html;
  }
  
  function shopSettingInput(settingKey, value, label, unit, color) {
    color = color || '#e0e0e0';
    return '<tr style="border-bottom:1px solid rgba(15,52,96,0.3)">'
      + '<td style="padding:5px 4px;color:#e0e0e0;font-size:11px">' + label + '</td>'
      + '<td colspan="2" style="padding:5px 2px;text-align:right">'
      + '<input type="text" value="' + (value != null ? value : '') + '" placeholder="0.00" '
      + 'style="width:70px;background:#1a1a2e;border:1px solid #0f3460;color:' + color + ';padding:3px 5px;border-radius:3px;font-size:11px;text-align:right" '
      + 'onchange="updateShopSetting(\'' + settingKey + '\',this.value)"> '
      + '<span style="color:#666;font-size:10px">' + unit + '</span>'
      + '</td></tr>';
  }
  
  function renderShopSettingsSection() {
    var s = getShopSettings();
    var html = '';
    html += '<tr style="color:#a0a0c0;font-size:10px;text-transform:uppercase;letter-spacing:0.3px"><th style="padding:4px;text-align:left">Setting</th><th colspan="2" style="padding:4px;text-align:right">Value</th></tr>';
    html += shopSettingInput('sheetMetalPricePerLb', s.sheetMetalPricePerLb || '', 'Sheet Metal Price', '$/lb', '#00ff88');
    html += shopSettingInput('wrapInsulationPerSF', s.wrapInsulationPerSF || '', 'Wrap Insulation', '$/SF', '#ffa94d');
    // Live preview
    html += '<tr style="border-bottom:1px solid rgba(15,52,96,0.3);background:rgba(15,52,96,0.1)"><td colspan="3" style="padding:6px 4px;font-size:10px;color:#a0a0c0">';
    var preview = calcRectDuctRawPerLF(72, '26');
    html += '<span style="color:#666">72\u2033 perim @ 26ga =</span> ';
    html += preview.weightPerLF.toFixed(3) + ' lbs/LF';
    if (preview.rawMaterialPerLF > 0) {
      html += ' \u2192 <span style="color:#00ff88">$' + preview.rawMaterialPerLF.toFixed(2) + ' raw/LF</span>';
    }
    html += '</td></tr>';
    // SMACNA gauge weight reference
    html += '<tr style="background:rgba(15,52,96,0.1)"><td colspan="3" style="padding:4px;font-size:9px;color:#666">';
    html += 'SMACNA lbs/SF: 26ga=1.031 | 24ga=1.406 | 22ga=1.781 | 20ga=2.156 | 18ga=2.781';
    html += '</td></tr>';
    return html;
  }
  
  // Perimeter classes aligned to vendor weight table data points
  // RECT_PERIM_CLASSES — imported from price-defaults.js

  function calcRectDuctExampleBreakdown(gauge) {
    var w = parseFloat(pbRectDuctExample.w) || 0;
    var h = parseFloat(pbRectDuctExample.h) || 0;
    var linerIn = parseFloat(pbRectDuctExample.liner) || 0;
    var lengthFt = parseFloat(pbRectDuctExample.lengthFt) || 0;
    if (!w || !h || !lengthFt) return null;

    var outerW = linerIn > 0 ? w + 2 * linerIn : w;
    var outerH = linerIn > 0 ? h + 2 * linerIn : h;
    var outerPerim = 2 * (outerW + outerH);
    var innerPerimFt = (2 * (w + h)) / 12;
    var shellCalc = calcRectDuctRawPerLF(outerPerim, gauge || '26');
    var shellPerLf = shellCalc.rawMaterialPerLF || 0;

    var linerPerLf = 0;
    var linerLabel = 'None';
    if (linerIn > 0 && pbLinerActive) {
      var linerOpt = LINER_OPTIONS.find(function(o) { return o.thickness === linerIn; })
        || (pbActiveLiner ? LINER_OPTIONS.find(function(o) { return o.key === pbActiveLiner; }) : null);
      if (linerOpt) {
        linerLabel = linerOpt.label;
        var linerSf = getLinerMaterialCostPerSF(linerOpt.key, priceBookCache);
        linerPerLf = innerPerimFt * linerSf;
      }
    }

    var shopPerLf = getRectDuctShopAdderPerLF(outerPerim, priceBookCache);
    var materialPerLf = shellPerLf + linerPerLf + shopPerLf;
    var laborKey = getRectDuctPerimeterLaborKey(2 * (w + h));
    var laborBdArr = getLaborBreakdown(laborKey, null, 'duct');
    var laborBd = {};
    for (var li = 0; li < laborBdArr.length; li++) {
      laborBd[laborBdArr[li].cat.key] = laborBdArr[li].hrs;
    }
    var laborPerLf = DUCT_RUN_LABOR_CATEGORY_KEYS.reduce(function(sum, k) {
      return sum + (laborBd[k] || 0);
    }, 0);
    var laborPc = findRectDuctPerimeterClass(2 * (w + h));
    var shopPc = findRectDuctPerimeterClass(outerPerim);

    return {
      w: w, h: h, linerIn: linerIn, lengthFt: lengthFt,
      outerW: outerW, outerH: outerH, outerPerim: outerPerim,
      shellPerLf: shellPerLf, linerPerLf: linerPerLf, shopPerLf: shopPerLf,
      materialPerLf: materialPerLf,
      shellTotal: shellPerLf * lengthFt, linerTotal: linerPerLf * lengthFt,
      shopTotal: shopPerLf * lengthFt, materialTotal: materialPerLf * lengthFt,
      weightPerLf: shellCalc.weightPerLF || 0,
      laborKey: laborKey, laborBd: laborBd, laborPerLf: laborPerLf,
      laborTotal: laborPerLf * lengthFt,
      laborPcLabel: laborPc.label, shopPcLabel: shopPc.label,
      linerLabel: linerLabel, innerPerimFt: innerPerimFt,
    };
  }

  function renderRectDuctExamplePanel(gauge) {
    var ex = calcRectDuctExampleBreakdown(gauge);
    var html = '<tr><td colspan="3" style="padding:8px 4px">';
    html += '<div style="background:linear-gradient(135deg,rgba(0,255,136,0.08),rgba(15,52,96,0.35));border:1px solid rgba(0,255,136,0.22);border-radius:10px;padding:10px 12px">';
    html += '<div style="color:#00ff88;font-size:11px;font-weight:700;margin-bottom:8px">Example Run Calculator</div>';
    html += '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:end;font-size:10px;color:#a0a0c0;margin-bottom:8px">';
    html += '<label>ID W<br><input type="number" step="1" min="1" value="' + escapeHtml(pbRectDuctExample.w) + '" onchange="updatePBRectDuctExample(\'w\',this.value)" style="width:52px;background:#1a1a2e;border:1px solid #0f3460;color:#e0e0e0;padding:4px;border-radius:4px;font-size:11px"></label>';
    html += '<label>ID H<br><input type="number" step="1" min="1" value="' + escapeHtml(pbRectDuctExample.h) + '" onchange="updatePBRectDuctExample(\'h\',this.value)" style="width:52px;background:#1a1a2e;border:1px solid #0f3460;color:#e0e0e0;padding:4px;border-radius:4px;font-size:11px"></label>';
    html += '<label>Liner<br><select onchange="updatePBRectDuctExample(\'liner\',this.value)" style="background:#1a1a2e;border:1px solid #0f3460;color:#e0e0e0;padding:4px;border-radius:4px;font-size:11px">';
    html += '<option value="0"' + (parseFloat(pbRectDuctExample.liner) === 0 ? ' selected' : '') + '>None</option>';
    html += '<option value="1"' + (parseFloat(pbRectDuctExample.liner) === 1 ? ' selected' : '') + '>1"</option>';
    html += '<option value="1.5"' + (parseFloat(pbRectDuctExample.liner) === 1.5 ? ' selected' : '') + '>1.5"</option>';
    html += '</select></label>';
    html += '<label>Length LF<br><input type="number" step="0.01" min="0.1" value="' + escapeHtml(pbRectDuctExample.lengthFt) + '" onchange="updatePBRectDuctExample(\'lengthFt\',this.value)" style="width:64px;background:#1a1a2e;border:1px solid #0f3460;color:#e0e0e0;padding:4px;border-radius:4px;font-size:11px"></label>';
    html += '</div>';
    if (!ex) {
      html += '<div style="color:#666;font-size:10px">Enter internal W×H and length to preview pricing.</div></div></td></tr>';
      return html;
    }
    html += '<div style="color:#666;font-size:9px;margin-bottom:6px">Shell ' + ex.outerW + '×' + ex.outerH + ' (' + ex.outerPerim + '" perim) · Labor class ' + ex.laborPcLabel + ' · Shop class ' + ex.shopPcLabel + '</div>';
    html += '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(92px,1fr));gap:6px;font-size:10px;margin-bottom:8px">';
    html += '<div style="background:rgba(0,0,0,0.22);border-radius:5px;padding:6px"><div style="color:#888;font-size:8px;text-transform:uppercase">Raw metal</div><div style="color:#009966;font-weight:700">$' + ex.shellPerLf.toFixed(2) + '/LF</div><div style="color:#666;font-size:9px">' + ex.weightPerLf.toFixed(2) + ' lb/LF</div></div>';
    html += '<div style="background:rgba(255,107,107,0.1);border-radius:5px;padding:6px;border:1px solid rgba(255,107,107,0.18)"><div style="color:#ff8787;font-size:8px;text-transform:uppercase">Liner</div><div style="color:#ff8787;font-weight:700">$' + ex.linerPerLf.toFixed(2) + '/LF</div><div style="color:#666;font-size:9px">' + ex.linerLabel + ' · ' + ex.innerPerimFt.toFixed(2) + ' LF int/SF</div></div>';
    html += '<div style="background:rgba(255,170,0,0.1);border-radius:5px;padding:6px;border:1px solid rgba(255,170,0,0.18)"><div style="color:#cc8800;font-size:8px;text-transform:uppercase">Shop adder</div><div style="color:#ffaa00;font-weight:700">$' + ex.shopPerLf.toFixed(2) + '/LF</div></div>';
    html += '<div style="background:rgba(0,255,136,0.08);border-radius:5px;padding:6px;border:1px solid rgba(0,255,136,0.15)"><div style="color:#00ff88;font-size:8px;text-transform:uppercase">Material total</div><div style="color:#00ff88;font-weight:700">$' + ex.materialPerLf.toFixed(2) + '/LF</div></div>';
    html += '<div style="background:rgba(255,170,0,0.08);border-radius:5px;padding:6px"><div style="color:#888;font-size:8px;text-transform:uppercase">Labor</div><div style="color:#ffaa00;font-weight:700">' + ex.laborPerLf.toFixed(3) + ' h/LF</div><div style="color:#666;font-size:9px">' + ex.laborKey + '</div></div>';
    html += '</div>';
    html += '<div style="border-top:1px solid rgba(15,52,96,0.45);padding-top:8px;display:flex;justify-content:space-between;align-items:flex-end;flex-wrap:wrap;gap:8px">';
    html += '<div style="font-size:10px;color:#a0a0c0;line-height:1.55"><span style="color:#009966">$' + ex.shellTotal.toFixed(2) + '</span> raw + <span style="color:#ff8787">$' + ex.linerTotal.toFixed(2) + '</span> liner + <span style="color:#ffaa00">$' + ex.shopTotal.toFixed(2) + '</span> shop = <span style="color:#00ff88;font-weight:700">$' + ex.materialTotal.toFixed(2) + '</span> material · <span style="color:#ffaa00;font-weight:700">' + ex.laborTotal.toFixed(2) + ' h</span> labor <span style="color:#666">@ ' + ex.lengthFt + ' LF</span></div>';
    html += '<div style="text-align:right"><div style="color:#00ff88;font-size:16px;font-weight:800">$' + ex.materialTotal.toFixed(2) + '</div><div style="color:#666;font-size:9px">material for run</div></div></div>';
    html += '</div></td></tr>';
    return html;
  }

  function renderRectDuctCalcSection(sec, gauge) {
    var html = renderRectDuctExamplePanel(gauge);
    html += '<tr style="color:#a0a0c0;font-size:10px;text-transform:uppercase;letter-spacing:0.3px"><th style="padding:4px;text-align:left">Perimeter Class</th><th style="padding:4px;text-align:center;width:55px">Shell $/LF</th><th style="padding:4px;text-align:center;width:55px">Shop +$/LF</th><th style="padding:4px;text-align:center;width:72px">Labor Hrs/LF</th></tr>';
    for (var i = 0; i < RECT_PERIM_CLASSES.length; i++) {
      var pc = RECT_PERIM_CLASSES[i];
      var calc = calcRectDuctRawPerLF(pc.refPerim, gauge);
      var classKey = 'duct-rect-p' + pc.maxPerim;
      var gKey = classKey + '-g' + gauge;
      var saved = priceBookCache ? priceBookCache[gKey] : null;
      var rawMc = (saved && saved.materialCost != null) ? saved.materialCost : (calc.rawMaterialPerLF > 0 ? calc.rawMaterialPerLF : null);
      var isAutoCalc = !(saved && saved.materialCost != null) && calc.rawMaterialPerLF > 0;
      var shopKey = classKey + '-shop';
      var shopSaved = priceBookCache ? priceBookCache[shopKey] : null;
      var shopAdder = (shopSaved && shopSaved.materialCost != null) ? shopSaved.materialCost : null;
      var shopIsDefault = false;
      if (shopAdder == null && RECT_DUCT_SHOP_DEFAULTS[pc.maxPerim] != null) {
        shopAdder = RECT_DUCT_SHOP_DEFAULTS[pc.maxPerim];
        shopIsDefault = true;
      }
      var totalDuctLh = getTotalLaborHrs(classKey);
      html += '<tr style="border-bottom:1px solid rgba(15,52,96,0.3)">';
      html += '<td style="padding:4px;color:#e0e0e0;font-size:11px">' + pc.label + ' <span style="color:#555;font-size:9px">' + calc.weightPerLF.toFixed(1) + ' lbs/LF</span></td>';
      html += '<td style="padding:4px 2px">';
      if (isAutoCalc) {
        html += '<input type="text" value="' + (rawMc != null ? rawMc.toFixed(2) : '') + '" placeholder="\u2014" style="width:50px;background:#1a1a2e;border:1px solid #0f3460;color:#009966;padding:3px 4px;border-radius:3px;font-size:11px;text-align:right;font-style:italic" onchange="updatePBEntry(\'' + gKey + '\',\'materialCost\',this.value)" title="Auto-calc shell from $/lb">';
      } else {
        html += '<input type="text" value="' + (rawMc != null ? rawMc.toFixed(2) : '') + '" placeholder="\u2014" style="width:50px;background:#1a1a2e;border:1px solid #0f3460;color:#00ff88;padding:3px 4px;border-radius:3px;font-size:11px;text-align:right" onchange="updatePBEntry(\'' + gKey + '\',\'materialCost\',this.value)">';
      }
      html += '</td><td style="padding:4px 2px">';
      var shopColor = shopIsDefault ? '#cc8800' : '#ffaa00';
      var shopItalic = shopIsDefault ? 'font-style:italic' : '';
      html += '<input type="text" value="' + (shopAdder != null ? shopAdder.toFixed(2) : '') + '" placeholder="\u2014" style="width:50px;background:#1a1a2e;border:1px solid #0f3460;color:' + shopColor + ';padding:3px 4px;border-radius:3px;font-size:11px;text-align:right;' + shopItalic + '" onchange="updatePBEntry(\'' + shopKey + '\',\'materialCost\',this.value)">';
      html += '</td><td style="padding:4px 2px;text-align:center;cursor:pointer" onclick="toggleRadarChart(\'' + classKey + '\',\'duct\',\'\')"><span style="color:#ffaa00;font-size:11px">' + (totalDuctLh > 0 ? totalDuctLh.toFixed(2) + 'h' : '\u2014') + '</span> <span style="color:#555;font-size:9px">\u25BC</span></td></tr>';
      if (radarChartTarget === classKey) {
        html += '<tr onclick="event.stopPropagation()"><td colspan="4" style="padding:8px;background:rgba(15,52,96,0.2);border-bottom:1px solid #0f3460">' + renderRadarChart(classKey, 'duct', radarChartSubType) + '</td></tr>';
      }
    }
    html += '<tr><td colspan="3" style="padding:6px 4px;font-size:9px;color:#666">Shell $/LF is galvanized only. Liner is size-specific — use the example calculator above. Total material = shell + liner + shop.</td></tr>';
    return html;
  }

  window.updatePBRectDuctExample = function(field, value) {
    pbRectDuctExample[field] = value;
    renderPriceBook();
  };

  window.updatePBSqwingExample = function(field, value) {
    pbSqwingExample[field] = value;
    renderPriceBook();
    pbSaveLayout();
  };

  window.setLaborCat = function(catKey) {
    activeLaborCat = catKey;
    renderPriceBook();
    pbSaveLayout();
  };
  
  window.setActiveLiner = function(key) {
    // Radio behavior: clicking active liner deselects it
    pbActiveLiner = (pbActiveLiner === key) ? null : key;
    // Auto-enable liner toggle when a liner is selected
    if (pbActiveLiner) pbLinerActive = true;
    renderPriceBook();
    pbSaveLayout();
  };
  
  window.togglePBLiner = function() {
    pbLinerActive = !pbLinerActive;
    if (pbLinerActive && !pbActiveLiner) {
      // Default to 1" liner if none selected
      pbActiveLiner = LINER_OPTIONS[0].key;
    }
    renderPriceBook();
    pbSaveLayout();
  };
  
  window.updateShopSetting = async function(key, value) {
    var existing = (priceBookCache && priceBookCache['shop-settings']) || { key: 'shop-settings' };
    existing[key] = value === '' ? null : parseFloat(value) || null;
    await savePriceBookEntry('shop-settings', existing);
    renderPriceBook(); // re-render to update auto-calc previews
  };
  
  function getActiveInsulationStandard() {
    var key = INSULATION_DEFAULTS.takeoffDefaults && INSULATION_DEFAULTS.takeoffDefaults.activeStandard;
    return (INSULATION_DEFAULTS.standards && INSULATION_DEFAULTS.standards[key]) || null;
  }

  function getInsulationTapeRule() {
    var std = getActiveInsulationStandard();
    if (!std || !std.rules) return null;
    for (var i = 0; i < std.rules.length; i++) {
      if (std.rules[i].id === TAPE_RULE_ID || std.rules[i].isTapeAddon) return std.rules[i];
    }
    return null;
  }

  function getInsulationThicknessOptions() {
    return INSULATION_DEFAULTS.thicknessOptions || [
      { value: 0.5, label: '0.5"' },
      { value: 1, label: '1"' },
      { value: 1.5, label: '1.5"' },
      { value: 2, label: '2"' },
    ];
  }

  function isInsulationPanelExpanded(panelKey) {
    return !pbInsulationPanels[panelKey];
  }

  function renderInsulationPanelHeader(panelKey, title, hint) {
    var open = isInsulationPanelExpanded(panelKey);
    var arrow = open ? '\u25bc' : '\u25b6';
    var html = '<tr style="cursor:pointer" onclick="toggleInsulationPanel(\'' + panelKey + '\')">';
    html += '<td colspan="3" style="padding:10px 4px 6px;background:rgba(15,52,96,0.28);border-top:1px solid rgba(116,192,252,0.15)">';
    html += '<span style="color:#888;font-size:10px;margin-right:8px">' + arrow + '</span>';
    html += '<span style="color:#74c0fc;font-size:11px;font-weight:700;letter-spacing:0.3px">' + title + '</span>';
    if (hint) html += '<span style="color:#666;font-size:10px;margin-left:8px;font-weight:400">' + hint + '</span>';
    html += '</td></tr>';
    return html;
  }

  window.toggleInsulationPanel = function(panelKey) {
    pbInsulationPanels[panelKey] = !pbInsulationPanels[panelKey];
    renderPriceBook();
    pbSaveLayout();
  };

  window.toggleInsulationPreviewCard = function(previewKey) {
    pbInsulationPreviewOpen[previewKey] = !pbInsulationPreviewOpen[previewKey];
    renderPriceBook();
    pbSaveLayout();
  };

  function renderInsulationThicknessPriceInputs() {
    var opts = getInsulationThicknessOptions();
    var html = '<div style="display:grid;grid-template-columns:repeat(2,minmax(88px,1fr));gap:6px;color:#a0a0c0;font-size:10px">';
    for (var i = 0; i < opts.length; i++) {
      var opt = opts[i];
      var pbKey = insulationWrapPriceBookKey(opt.value, INSULATION_DEFAULTS);
      var mc = getWrapMaterialCostPerSf(opt.value, INSULATION_DEFAULTS, priceBookCache);
      html += '<label style="display:block">' + escapeHtml(opt.label || opt.value + '"') + ' $/SF<br>';
      html += pbInput(pbKey, 'materialCost', mc);
      html += '</label>';
    }
    html += '</div>';
    html += '<button type="button" onclick="event.stopPropagation();revertInsulationMaterialPricing()" '
      + 'style="margin-top:6px;background:#1a1a2e;color:#ff6b6b;border:1px solid #3d0a0a;padding:3px 8px;border-radius:4px;cursor:pointer;font-size:9px;width:100%" '
      + 'title="Reset all thickness pricing to platform defaults">&#8617; Revert all to defaults</button>';
    return html;
  }

  function renderPipeJointPriceBookSection() {
    loadPipeJointDefaults();
    var products = listPipeJointProducts();
    var html = '<tr><td colspan="3" style="padding:7px 4px;color:#a0a0c0;font-size:11px;line-height:1.4">'
      + 'Plumbing joint consumables ($/socket + labor h/socket). Applied automatically on pipe elbows in the compiler. '
      + 'Same data as <b style="color:#20c997">Pipe Joint Standards</b> (toolbar). Not duct mastic.'
      + '</td></tr>';
    html += '<tr style="border-bottom:1px solid #0f3460">'
      + '<td style="padding:4px;color:#666;font-size:10px">Product</td>'
      + '<td style="padding:4px;color:#666;font-size:10px">$/socket</td>'
      + '<td style="padding:4px;color:#666;font-size:10px">Labor h/socket</td></tr>';

    for (var i = 0; i < products.length; i++) {
      var p = products[i];
      var labor = p.laborCatHrsPerSocket || {};
      var sampleApps = getPipeJointApplications(
        (p.appliesTo && p.appliesTo[0]) || 'pvc',
        p.systemKey === 'solder' ? '3/8' : '3/4',
        '90el'
      );
      var sample = null;
      for (var si = 0; si < sampleApps.length; si++) {
        if (sampleApps[si].key === p.key) { sample = sampleApps[si]; break; }
      }
      var sampleTxt = sample
        ? ('90° sample: $' + (sample.materialCost || 0).toFixed(2) + ' · ' + (sample.laborHrs || 0).toFixed(3) + 'h')
        : '';
      html += '<tr style="border-bottom:1px solid rgba(15,52,96,0.35)">';
      html += '<td style="padding:6px 4px;vertical-align:top">'
        + '<div style="color:#e0e0e0;font-size:11px;font-weight:600">' + escapeHtml(p.label) + '</div>'
        + '<div style="color:#666;font-size:9px;margin-top:2px">' + escapeHtml(p.systemLabel)
        + ' · ' + escapeHtml((p.appliesTo || []).join(', ')) + '</div>'
        + (sampleTxt ? '<div style="color:#20c997;font-size:9px;margin-top:3px">' + sampleTxt + '</div>' : '')
        + '</td>';
      html += '<td style="padding:4px 2px;vertical-align:top">'
        + '<input type="number" step="0.01" min="0" value="' + (Number(p.materialCostPerSocket) || 0) + '" '
        + 'style="width:64px;background:#1a1a2e;border:1px solid #0f3460;color:#00ff88;padding:3px 5px;border-radius:3px;font-size:11px;text-align:right" '
        + 'onchange="updatePipeJointPbField(\'' + p.key + '\',\'materialCostPerSocket\',this.value)"></td>';
      html += '<td style="padding:4px 2px;vertical-align:top;font-size:10px">'
        + '<div style="display:flex;flex-direction:column;gap:3px">'
        + '<label style="color:#93a4bd">R <input type="number" step="0.001" min="0" value="' + (Number(labor.rough) || 0) + '" '
        + 'style="width:52px;background:#1a1a2e;border:1px solid #0f3460;color:#ffaa00;padding:2px 4px;border-radius:3px;font-size:10px;text-align:right;margin-left:4px" '
        + 'onchange="updatePipeJointPbField(\'' + p.key + '\',\'labor.rough\',this.value)"></label>'
        + '<label style="color:#93a4bd">LS <input type="number" step="0.001" min="0" value="' + (Number(labor.lineset) || 0) + '" '
        + 'style="width:52px;background:#1a1a2e;border:1px solid #0f3460;color:#ffaa00;padding:2px 4px;border-radius:3px;font-size:10px;text-align:right;margin-left:4px" '
        + 'onchange="updatePipeJointPbField(\'' + p.key + '\',\'labor.lineset\',this.value)"></label>'
        + '<label style="color:#93a4bd">SK <input type="number" step="0.001" min="0" value="' + (Number(labor.stocking) || 0) + '" '
        + 'style="width:52px;background:#1a1a2e;border:1px solid #0f3460;color:#ffaa00;padding:2px 4px;border-radius:3px;font-size:10px;text-align:right;margin-left:4px" '
        + 'onchange="updatePipeJointPbField(\'' + p.key + '\',\'labor.stocking\',this.value)"></label>'
        + '</div></td>';
      html += '</tr>';
    }
    html += '<tr><td colspan="3" style="padding:8px 4px">'
      + '<button type="button" onclick="event.stopPropagation();openPipeJointStandards()" '
      + 'style="background:#0f3460;color:#20c997;border:1px solid rgba(32,201,151,0.4);border-radius:4px;padding:5px 10px;cursor:pointer;font-size:11px;font-weight:600">'
      + 'Open Pipe Joint Standards</button>'
      + '<span style="color:#666;font-size:10px;margin-left:8px">Sample previews by material / fitting</span>'
      + '</td></tr>';
    return html;
  }

  function renderInsulationPriceBookSection() {
    seedInsulationLaborDefaults();
    if (radarChartTarget && isInsulationLaborKey(radarChartTarget)) {
      syncInsulationRadarFromKey(radarChartTarget);
    }
    var laborKey = (radarChartTarget && isInsulationLaborKey(radarChartTarget))
      ? radarChartTarget
      : getActiveInsulationLaborKey();
    var laborClassLabel = pbInsulationLaborMode === 'dia'
      ? (INSULATION_ROUND_DIAM_CLASSES[pbInsulationDiaClassIdx] || INSULATION_ROUND_DIAM_CLASSES[0]).label
      : (RECT_PERIM_CLASSES[pbInsulationPerimClassIdx] || RECT_PERIM_CLASSES[0]).label;
    var wrap = INSULATION_DEFAULTS.products && INSULATION_DEFAULTS.products[INSULATION_WRAP_PRODUCT];
    var tape = INSULATION_DEFAULTS.products && INSULATION_DEFAULTS.products[INSULATION_TAPE_PRODUCT];
    var tapeRule = getInsulationTapeRule();
    var tapeOn = tapeRule && tapeRule.enabled !== false;
    var wrapPieceLen = (tapeRule && tapeRule.wrapPieceLengthFt != null)
      ? tapeRule.wrapPieceLengthFt
      : (INSULATION_DEFAULTS.takeoffDefaults && INSULATION_DEFAULTS.takeoffDefaults.wrapPieceLengthFt) || 50;

    var totalLh = getTotalLaborHrs(laborKey, null, 'insulation');
    var radarOpen = isInsulationPanelExpanded('labor') || (radarChartTarget && isInsulationLaborKey(radarChartTarget));

    var html = '<tr><td colspan="3" style="padding:7px 4px;color:#a0a0c0;font-size:11px;line-height:1.35">Configure fiberglass wrap ($/SF by thickness), labor by perimeter/diameter range, and optional seam tape. Tape at each <b>48&quot; &times; ' + wrapPieceLen + ' ft</b> joint plus both duct ends.</td></tr>';
    html += renderInsulationPanelHeader('settings', 'Takeoff defaults &amp; settings', 'thickness, standard, default on');
    if (isInsulationPanelExpanded('settings')) {
      html += renderInsulationTakeoffDefaults();
    }
    html += '<tr style="color:#666;font-size:10px;text-transform:uppercase"><th style="text-align:left;padding:4px">Item</th><th style="text-align:left;padding:4px">$/SF or unit</th><th style="text-align:left;padding:4px">Labor (hrs/SF)</th></tr>';

    html += '<tr style="border-bottom:1px solid rgba(15,52,96,0.3)">';
    html += '<td style="padding:8px 4px;color:#e0e0e0;font-size:12px"><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:' + (wrap && wrap.displayColor ? wrap.displayColor : '#74c0fc') + ';margin-right:6px"></span><b>' + escapeHtml(wrap ? wrap.label : 'Fiberglass Duct Wrap') + '</b><div style="color:#666;font-size:10px;margin-top:3px">Primary insulation · separate $/SF for each thickness</div></td>';
    html += '<td style="padding:8px 4px;vertical-align:top">' + renderInsulationThicknessPriceInputs() + '</td>';
    html += '<td style="padding:8px 4px;text-align:center;cursor:pointer;vertical-align:top" onclick="toggleInsulationLaborRadar()" title="Edit labor hours per SF by perimeter (rect/oval) or diameter (round) range">';
    html += '<span style="color:#ffaa00;font-size:11px;font-weight:700">' + totalLh.toFixed(4) + ' h/SF</span>';
    html += '<div style="color:#666;font-size:9px;margin-top:2px">' + escapeHtml(laborClassLabel) + '</div>';
    html += '<span style="color:#555;font-size:9px">\u25BC</span></td>';
    html += '</tr>';

    html += renderInsulationPanelHeader('labor', 'Labor by size range (radar)', escapeHtml(laborClassLabel) + ' · ' + totalLh.toFixed(4) + ' h/SF');
    if (radarOpen) {
      html += '<tr onclick="event.stopPropagation()"><td colspan="3" style="padding:8px;background:rgba(15,52,96,0.2);border-bottom:1px solid #0f3460">';
      html += '<div style="color:#a0a0c0;font-size:10px;margin-bottom:6px">Set <b>Rough</b>, <b>Stocking</b>, and <b>QC</b> hrs/SF. Total = sum of those three. Use <b>Perimeter</b> (rect/oval) or <b>Diameter</b> (round).</div>';
      html += renderRadarChart(laborKey, 'insulation');
      html += '</td></tr>';
    }

    if (tape) {
      html += '<tr style="border-bottom:1px solid rgba(15,52,96,0.2);background:rgba(116,192,252,0.04)">';
      html += '<td style="padding:8px 4px 8px 22px;color:#e0e0e0;font-size:11px">';
      html += '<label style="display:flex;align-items:center;gap:6px;cursor:pointer"><input type="checkbox" ' + (tapeOn ? 'checked' : '') + ' onchange="toggleInsulationTapeRule(this.checked)" style="width:auto">';
      html += '<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:' + (tape.displayColor || '#b197fc') + '"></span>';
      html += escapeHtml(tape.label) + '</label>';
      html += '<div style="color:#666;font-size:10px;margin-top:4px;margin-left:22px">Circumferential tape at wrap joints + duct ends (not longitudinal laps)</div></td>';
      html += '<td style="padding:8px 4px;vertical-align:top"><div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;color:#a0a0c0;font-size:10px">';
      html += '<label>$/roll<input type="number" step="0.01" value="' + (tape.materialCost ?? 0) + '" onchange="updateInsulationProduct(\'' + INSULATION_TAPE_PRODUCT + '\',\'materialCost\',this.value)" style="width:100%;background:#1a1a2e;border:1px solid #0f3460;color:#00ff88;padding:3px 5px;border-radius:3px;font-size:11px"></label>';
      html += '<label>LF/roll<input type="number" step="1" value="' + (tape.coveragePerUnit ?? 150) + '" onchange="updateInsulationProduct(\'' + INSULATION_TAPE_PRODUCT + '\',\'coveragePerUnit\',this.value)" style="width:100%;background:#1a1a2e;border:1px solid #0f3460;color:#e0e0e0;padding:3px 5px;border-radius:3px;font-size:11px"></label>';
      html += '<label>Wrap piece (LF)<input type="number" step="1" value="' + wrapPieceLen + '" onchange="updateInsulationTapeRuleSetting(\'wrapPieceLengthFt\',this.value)" style="width:100%;background:#1a1a2e;border:1px solid #0f3460;color:#e0e0e0;padding:3px 5px;border-radius:3px;font-size:11px" title="Roll length along duct (48 in. wide; typically 50 or 100 ft)"></label>';
      html += '<label>Waste<input type="number" step="0.01" value="' + (tape.wasteFactor ?? 1) + '" onchange="updateInsulationProduct(\'' + INSULATION_TAPE_PRODUCT + '\',\'wasteFactor\',this.value)" style="width:100%;background:#1a1a2e;border:1px solid #0f3460;color:#e0e0e0;padding:3px 5px;border-radius:3px;font-size:11px"></label>';
      html += '</div></td>';
      html += '<td style="padding:8px 4px;color:#666;font-size:10px;vertical-align:middle">Included in wrap labor</td></tr>';
    }

    html += renderInsulationExampleSummary();
    return html;
  }

  function renderInsulationTakeoffDefaults() {
    var defaults = INSULATION_DEFAULTS.takeoffDefaults || {};
    var thickness = INSULATION_DEFAULTS.thicknessOptions || [];
    var standards = INSULATION_DEFAULTS.standards || {};
    var html = '<tr><td colspan="3" style="padding:8px 4px;background:rgba(116,192,252,0.08);border:1px solid rgba(116,192,252,0.18);border-radius:8px">';
    html += '<div style="display:flex;gap:10px;align-items:end;flex-wrap:wrap;color:#a0a0c0;font-size:10px">';
    html += '<label style="display:flex;align-items:center;gap:5px;margin-right:4px"><input type="checkbox" ' + (defaults.enabled ? 'checked' : '') + ' onchange="updateInsulationDefault(\'enabled\',this.checked)" style="width:auto"> Default on for new duct</label>';
    html += '<label>Default thickness<br><select onchange="updateInsulationDefault(\'defaultThicknessIn\',this.value)" style="background:#1a1a2e;border:1px solid #0f3460;color:#e0e0e0;padding:4px 6px;border-radius:4px;font-size:11px">';
    for (var i = 0; i < thickness.length; i++) {
      var opt = thickness[i];
      html += '<option value="' + opt.value + '"' + (parseFloat(opt.value) === parseFloat(defaults.defaultThicknessIn) ? ' selected' : '') + '>' + escapeHtml(opt.label || opt.value) + '</option>';
    }
    html += '</select></label>';
    html += '<label>Active standard<br><select onchange="updateInsulationDefault(\'activeStandard\',this.value)" style="background:#1a1a2e;border:1px solid #0f3460;color:#e0e0e0;padding:4px 6px;border-radius:4px;font-size:11px;min-width:190px">';
    for (var key in standards) {
      html += '<option value="' + key + '"' + (key === defaults.activeStandard ? ' selected' : '') + '>' + escapeHtml(standards[key].label || key) + '</option>';
    }
    html += '</select></label>';
    html += '</div></td></tr>';
    return html;
  }

  function getInsulationPreviewConfigs() {
    var previews = INSULATION_DEFAULTS.previewExamples || {};
    var fallback = INSULATION_DEFAULTS.examples || {};
    return INSULATION_PREVIEW_KEYS.map(function(key) {
      var cfg = previews[key] || {};
      var ex = fallback[cfg.shape || key] || fallback.rect || {};
      return {
        key: key,
        shape: cfg.shape || (key === 'snaplock' ? 'round' : key),
        title: cfg.title || key,
        dims: cfg.dims || ex.dims || '24x12',
        lengthFt: cfg.lengthFt != null ? cfg.lengthFt : (ex.lengthFt || 10),
        sizeLabel: cfg.sizeLabel || cfg.dims || '',
      };
    });
  }

  function renderInsulationPreviewCard(cfg, exThick, tapeOn, rate) {
    var bundle = calculateInsulationExample(cfg.shape, INSULATION_DEFAULTS, {
      dims: cfg.dims,
      lengthFt: cfg.lengthFt,
      thicknessIn: exThick,
      priceBookCache: priceBookCache,
    });
    if (!bundle) return '';

    var laborPbKey = bundle.priceBookLaborKey || resolveInsulationLaborPriceBookKey({
      duct: { type: cfg.shape, dims: cfg.dims },
    }, INSULATION_DEFAULTS);
    var sizeCls = bundle.insulationSizeClass || classifyInsulationSize(cfg.shape, cfg.dims);
    var laborPerSf = getTotalLaborHrs(laborPbKey, null, 'insulation');
    var laborBd = getLaborBreakdown(laborPbKey, null, 'insulation');
    var laborTotal = laborPerSf * (bundle.surfaceAreaSf || 0);
    var laborCost = laborTotal * rate;
    var grandTotal = (bundle.totalMaterialCost || 0) + laborCost;
    var perimeterFt = bundle.perimeterFt || getInsulationPerimeterFt({
      duct: { type: cfg.shape, dims: cfg.dims },
    }, cfg.shape);

    var laborCatBits = [];
    for (var li = 0; li < laborBd.length; li++) {
      if (INSULATION_LABOR_CATEGORY_KEYS.indexOf(laborBd[li].cat.key) === -1) continue;
      if (laborBd[li].hrs > 0) laborCatBits.push(laborBd[li].cat.short + ' ' + laborBd[li].hrs.toFixed(3));
    }
    if (laborCatBits.length) {
      laborCatBits.push('= ' + laborPerSf.toFixed(4) + ' h/SF');
    }

    var html = '<div style="background:linear-gradient(135deg,rgba(116,192,252,0.14),rgba(15,52,96,0.35));border:1px solid rgba(116,192,252,0.28);border-radius:10px;padding:10px 12px;margin-bottom:8px">';
    html += '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap">';
    html += '<div><div style="color:#74c0fc;font-size:11px;font-weight:700">' + escapeHtml(cfg.title) + '</div>';
    html += '<div style="color:#a0a0c0;font-size:10px;margin-top:2px">' + escapeHtml(cfg.sizeLabel) + ' · ' + cfg.lengthFt + ' LF run · ' + bundle.thicknessIn + '" wrap</div>';
    html += '<div style="color:#666;font-size:9px;margin-top:2px">' + (sizeCls.mode === 'dia' ? 'Dia' : 'Perim') + ' ' + escapeHtml(sizeCls.label) + ' · ' + perimeterFt.toFixed(2) + ' LF wrap · ' + (bundle.surfaceAreaSf || 0).toFixed(1) + ' SF</div></div>';
    html += '<div style="text-align:right"><div style="color:#00ff88;font-size:17px;font-weight:800">$' + grandTotal.toFixed(2) + '</div>';
    html += '<div style="color:#74c0fc;font-size:10px;font-weight:600">+$' + (bundle.costPerLf || 0).toFixed(2) + '/LF duct</div></div>';
    html += '</div>';
    html += '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(100px,1fr));gap:6px;margin-top:8px;font-size:10px">';
    html += '<div style="background:rgba(0,0,0,0.22);border-radius:5px;padding:6px"><div style="color:#888;font-size:8px;text-transform:uppercase">Wrap</div>';
    html += '<div style="color:#00ff88;font-weight:700">$' + (bundle.wrap.materialCost || 0).toFixed(2) + '</div></div>';
    if (tapeOn) {
      html += '<div style="background:rgba(177,151,252,0.12);border-radius:5px;padding:6px;border:1px solid rgba(177,151,252,0.2)"><div style="color:#b197fc;font-size:8px;text-transform:uppercase">Tape</div>';
      html += '<div style="color:#00ff88;font-weight:700">$' + (bundle.tapeIncluded && bundle.tape ? bundle.tape.materialCost : 0).toFixed(2) + '</div>';
      if (bundle.tapeIncluded && bundle.tape) {
        html += '<div style="color:#666;font-size:9px">' + (bundle.tape.seamCount || 0) + ' seams</div>';
      }
      html += '</div>';
    }
    html += '<div style="background:rgba(0,0,0,0.22);border-radius:5px;padding:6px"><div style="color:#888;font-size:8px;text-transform:uppercase">Labor</div>';
    html += '<div style="color:#ffaa00;font-weight:700">$' + laborCost.toFixed(2) + '</div>';
    html += '<div style="color:#666;font-size:9px">' + laborTotal.toFixed(2) + ' hrs</div></div>';
    html += '</div>';
    if (laborCatBits.length) {
      html += '<div style="color:#555;font-size:9px;margin-top:6px">Labor/SF: ' + laborCatBits.join(' · ') + '</div>';
    }
    html += '</div>';
    return html;
  }

  function renderInsulationExampleSummary() {
    var exThick = INSULATION_DEFAULTS.takeoffDefaults?.defaultThicknessIn || 1.5;
    var tapeRule = getInsulationTapeRule();
    var tapeOn = tapeRule && tapeRule.enabled !== false;
    var rate = 45;
    var configs = getInsulationPreviewConfigs();
    if (!configs.length) return '';

    var html = '';
    html += renderInsulationPanelHeader('previews', 'Live cost previews by duct type', configs.length + ' examples');
    if (isInsulationPanelExpanded('previews')) {
      html += '<tr><td colspan="3" style="padding:4px 4px 12px">';
      for (var pi = 0; pi < configs.length; pi++) {
        html += renderInsulationPreviewCard(configs[pi], exThick, tapeOn, rate);
      }
      html += '</td></tr>';
    }
    return html;
  }

  window.updateInsulationProduct = function(productKey, prop, value) {
    var numeric = value === '' ? null : (parseFloat(value) || 0);
    var patch = { products: {} };
    patch.products[productKey] = {};
    patch.products[productKey][prop] = numeric;
    saveInsulationDefaultsOverride(patch);
    if (shouldRefreshCompiler()) refreshCompiler();
    refreshMeasurementsPanel();
    renderPriceBook();
  };

  function patchInsulationTapeRules(mutator, takeoffPatch) {
    var stdKey = INSULATION_DEFAULTS.takeoffDefaults && INSULATION_DEFAULTS.takeoffDefaults.activeStandard;
    var standard = INSULATION_DEFAULTS.standards && INSULATION_DEFAULTS.standards[stdKey];
    if (!standard) return;
    var rules = (standard.rules || []).map(function(rule) {
      if (rule.id === TAPE_RULE_ID || rule.isTapeAddon) return mutator(Object.assign({}, rule));
      return rule;
    });
    var patch = { standards: {} };
    patch.standards[stdKey] = { rules: rules };
    if (takeoffPatch) patch.takeoffDefaults = takeoffPatch;
    saveInsulationDefaultsOverride(patch);
    if (shouldRefreshCompiler()) refreshCompiler();
    refreshMeasurementsPanel();
    renderPriceBook();
  }

  window.toggleInsulationTapeRule = function(enabled) {
    patchInsulationTapeRules(function(rule) {
      rule.enabled = !!enabled;
      return rule;
    });
  };

  window.updateInsulationTapeRuleSetting = function(prop, value) {
    if (prop !== 'wrapPieceLengthFt') return;
    var numeric = parseFloat(value);
    var v = Number.isFinite(numeric) && numeric > 0 ? numeric : 50;
    patchInsulationTapeRules(function(rule) {
      rule.wrapPieceLengthFt = v;
      return rule;
    }, { wrapPieceLengthFt: v });
  };


  window.updateInsulationDefault = function(prop, value) {
    var v = prop === 'enabled' ? !!value : (prop === 'defaultThicknessIn' ? (parseFloat(value) || 1.5) : value);
    var patch = { takeoffDefaults: {} };
    patch.takeoffDefaults[prop] = v;
    saveInsulationDefaultsOverride(patch);
    refreshInsulationControls();
    if (shouldRefreshCompiler()) refreshCompiler();
    refreshMeasurementsPanel();
    renderPriceBook();
  };

  
  
  function renderPriceBook() {
    var el = document.getElementById('priceBookContent');
    var tabs = Object.keys(PRICE_BOOK_TABS);
    var html = '<div style="display:flex;gap:4px;margin-bottom:12px">';
    for (var i = 0; i < tabs.length; i++) {
      var t = tabs[i];
      var active = t === activePBTab;
      var style = active
        ? 'background:rgba(233,69,96,0.15);border-color:#e94560;color:#e94560'
        : 'background:#1a1a2e;border-color:#0f3460;color:#a0a0c0';
      html += '<button onclick="setPBTab(\'' + t + '\')" style="flex:1;padding:6px 4px;border-radius:4px;cursor:pointer;font-size:12px;font-weight:600;border:1px solid;' + style + '">' + PRICE_BOOK_TABS[t].label + '</button>';
    }
    html += '</div>';
  
    var tab = PRICE_BOOK_TABS[activePBTab];
    html += '<table style="width:100%;border-collapse:collapse">';
    for (var si = 0; si < tab.sections.length; si++) {
      var sec = tab.sections[si];
      var collapsed = !!pbCollapsed[sec.id];
      var arrow = collapsed ? '\u25b6' : '\u25bc';
      var count = sec.isHangerCatalog ? getHangerPriceBookItems(sec.family).length
        : (sec.isInsulationCatalog || sec.isPipeJointCatalog ? 1 : sec.items.length);
      var gauges = getGaugesForSection(sec.id);
  
      // Section header row
      html += '<tr>';
      html += '<td colspan="3" style="padding:10px 4px 4px;font-size:11px;font-weight:700;color:#e94560;text-transform:uppercase;letter-spacing:0.5px;border-bottom:1px solid #e94560;cursor:pointer" onclick="togglePBSection(\'' + sec.id + '\')">';
      html += arrow + '  ' + sec.title + ' <span style="font-weight:400;color:#a0a0c0;font-size:10px;text-transform:none">(' + count + ')</span>';
      // Right-side controls: toggle type + gauge selector
      html += '<span style="float:right;font-weight:400;text-transform:none;display:flex;align-items:center;gap:6px">';
      // Flex Black/Silver toggle
      if (sec.flexToggle && !collapsed) {
        var flexColor = pbFlexColor[sec.id] || 'black';
        var isBlack = flexColor === 'black';
        html += '<button onclick="event.stopPropagation();togglePBFlexColor(\'' + sec.id + '\')" style="padding:2px 8px;border-radius:3px;cursor:pointer;font-size:10px;font-weight:600;border:1px solid;white-space:nowrap;' + (isBlack ? 'background:rgba(60,60,60,0.4);color:#ccc;border-color:#888' : 'background:rgba(200,200,200,0.2);color:#e0e0e0;border-color:#bbb') + '">' + (isBlack ? '\u25cf Black' : '\u25cb Silver') + '</button>';
      }
      // Spiral/Snap Lock toggle (only for toggleType sections)
      if (sec.toggleType && !collapsed) {
        var roundType = pbRoundType[sec.id] || 'spiral';
        var spiralActive = roundType === 'spiral';
        var spiralStyle = spiralActive
          ? 'background:rgba(0,200,255,0.15);color:#00c8ff;border-color:#00c8ff'
          : 'background:#1a1a2e;color:#555;border-color:#0f3460';
        var snapStyle = !spiralActive
          ? 'background:rgba(0,255,136,0.15);color:#00ff88;border-color:#00ff88'
          : 'background:#1a1a2e;color:#555;border-color:#0f3460';
        html += '<button onclick="event.stopPropagation();togglePBRoundType(\'' + sec.id + '\')" style="padding:2px 8px;border-radius:3px;cursor:pointer;font-size:10px;font-weight:600;border:1px solid;white-space:nowrap;' + (spiralActive ? spiralStyle : snapStyle) + '">';
        if (spiralActive) {
          html += '\u25CE Spiral';
        } else {
          html += '\u25CB Snap Lock';
        }
        html += '</button>';
      }
      // Pipe schedule / construction toggles (replaces sheet-metal gauge on pipe sections)
      if (sec.pipeSpecs && sec.pipeSpecs.length && !collapsed) {
        var activePipeSpec = pbPipeSpec[sec.id] || sec.pipeSpecs[0].id;
        for (var psi = 0; psi < sec.pipeSpecs.length; psi++) {
          var ps = sec.pipeSpecs[psi];
          var psOn = ps.id === activePipeSpec;
          var psStyle = psOn
            ? 'background:#e94560;color:#fff;border-color:#e94560'
            : 'background:#1a1a2e;color:#a0a0c0;border-color:#0f3460';
          html += '<button onclick="event.stopPropagation();setPBPipeSpec(\'' + sec.id + '\',\'' + ps.id + '\')" style="padding:2px 6px;border-radius:3px;cursor:pointer;font-size:10px;font-weight:600;border:1px solid;margin-left:3px;' + psStyle + '">' + ps.label + '</button>';
        }
      } else if (sec.pipeBadge && !collapsed) {
        html += '<span style="padding:2px 6px;border-radius:3px;font-size:10px;font-weight:600;border:1px solid #0f3460;color:#4dabf7;background:rgba(77,171,247,0.12);margin-left:3px">' + sec.pipeBadge + '</span>';
      }
      // Gauge selector inline with header (sheet metal only — never for pipe)
      if (gauges && !collapsed) {
        var activeG = pbGauge[sec.id] || '26';
        for (var gi = 0; gi < gauges.length; gi++) {
          var g = gauges[gi];
          var gStyle = g === activeG
            ? 'background:#e94560;color:#fff;border-color:#e94560'
            : 'background:#1a1a2e;color:#a0a0c0;border-color:#0f3460';
          html += '<button onclick="event.stopPropagation();setPBGauge(\'' + sec.id + '\',\'' + g + '\')" style="padding:2px 6px;border-radius:3px;cursor:pointer;font-size:10px;font-weight:600;border:1px solid;margin-left:3px;' + gStyle + '">' + g + 'ga</button>';
        }
      }
      // LINER toggle: include active liner $/SF in rect duct/fitting auto-calc columns
      if (sec.id === 'rect-fit' || sec.id === 'rect-duct') {
        var lnStyle = pbLinerActive
          ? 'background:#ff6b6b;color:#fff;border-color:#ff6b6b'
          : 'background:#1a1a2e;color:#666;border-color:#0f3460';
        var lnLabel = pbLinerActive && pbActiveLiner
          ? (LINER_OPTIONS.find(function(o){return o.key===pbActiveLiner})||{}).label || 'LINER'
          : 'LINER';
        html += ' <button onclick="event.stopPropagation();togglePBLiner()" style="padding:2px 6px;border-radius:3px;cursor:pointer;font-size:9px;font-weight:600;border:1px solid;margin-left:6px;' + lnStyle + '" title="Toggle liner adder in prices">' + lnLabel + '</button>';
      }
      html += '</span>';
      html += '</td></tr>';
  
  
      if (!collapsed) {
        // Special rendering for Shop Settings section
        if (sec.isShopSettings) {
          html += renderShopSettingsSection();
        }
        // Special rendering for Rect Duct Auto-Calc section
        else if (sec.isRectDuctCalc) {
          html += renderRectDuctCalcSection(sec, pbGauge[sec.id] || '26');
        }
        else if (sec.isHangerCatalog) {
          html += renderHangerPriceBookSection(sec);
        }
        else if (sec.isInsulationCatalog) {
          html += renderInsulationPriceBookSection();
        }
        else if (sec.isPipeJointCatalog) {
          html += renderPipeJointPriceBookSection();
        }
        else {
          var hasGauge = !!sec.hasGauge;
          html += pbColumnHeader(!hasGauge, sec.id);
          for (var j = 0; j < sec.items.length; j++) {
            if (hasGauge) {
              html += pbRow(sec.items[j], sec.id);
            } else {
              html += pbRowEditable(sec.items[j], sec.id);
            }
          }
        }
      }
    }
    html += '</table>';
  
    el.innerHTML = html;
  }
  
  window.updatePBEntry = async function(key, prop, value) {
    var wrapPrefix = INSULATION_WRAP_PB_KEY + '-t';
    var isInsulationMaterial = (prop === 'materialCost' && key.indexOf(wrapPrefix) === 0);
    if (isInsulationMaterial) {
      // Insulation material pricing: update in-memory INSULATION_DEFAULTS directly.
      // Persists to localStorage so user edits survive page reload.
      var tKey = key.slice(wrapPrefix.length);
      var numVal = parsePbNumeric(value);
      var wrap = INSULATION_DEFAULTS.products && INSULATION_DEFAULTS.products[INSULATION_WRAP_PRODUCT];
      if (wrap) {
        if (!wrap.materialCostByThickness) wrap.materialCostByThickness = {};
        wrap.materialCostByThickness[tKey] = numVal;
        if (tKey === insulationThicknessKey(INSULATION_DEFAULTS.takeoffDefaults?.defaultThicknessIn || 0.5)) {
          wrap.materialCost = numVal;
        }
      }
      // Save to a dedicated key so it persists but doesn't collide with general settings
      try {
        var matOverrides = JSON.parse(localStorage.getItem('isplan_insulation_material_overrides') || '{}');
        matOverrides[tKey] = numVal;
        localStorage.setItem('isplan_insulation_material_overrides', JSON.stringify(matOverrides));
      } catch(e) {}
    } else {
      var existing = (priceBookCache && priceBookCache[key]) || { key: key };
      existing[prop] = parsePbNumeric(value);
      await savePriceBookEntry(key, existing);
    }
    renderPriceBook();
    if (shouldRefreshCompiler()) refreshCompiler();
    refreshMeasurementsPanel();
  };

  window.updatePipeJointPbField = function(productKey, field, value) {
    if (updatePipeJointProductField(productKey, field, value)) {
      try {
        if (typeof window.refreshPipeJointStandards === 'function') window.refreshPipeJointStandards();
      } catch (e) { /* panel may be closed */ }
      renderPriceBook();
      if (shouldRefreshCompiler()) refreshCompiler();
      refreshMeasurementsPanel();
      showToast('Pipe joint default saved', 1400);
    }
  };

  window.revertInsulationMaterialPricing = async function() {
    // Remove user material overrides
    localStorage.removeItem('isplan_insulation_material_overrides');
    // Also clean stale data from general insulation overrides key
    try {
      var stored = JSON.parse(localStorage.getItem('isplan_insulation_defaults_override') || '{}');
      if (stored.products) {
        for (var pk in stored.products) {
          delete stored.products[pk].materialCost;
          delete stored.products[pk].materialCostByThickness;
        }
      }
      localStorage.setItem('isplan_insulation_defaults_override', JSON.stringify(stored));
    } catch(e) {}
    // Reload from JSON file
    try {
      var raw = await fetch('./insulation-defaults.json?v=' + Date.now()).then(function(r) { return r.json(); });
      if (raw.products && raw.products[INSULATION_WRAP_PRODUCT]) {
        INSULATION_DEFAULTS.products[INSULATION_WRAP_PRODUCT].materialCost = raw.products[INSULATION_WRAP_PRODUCT].materialCost;
        INSULATION_DEFAULTS.products[INSULATION_WRAP_PRODUCT].materialCostByThickness = raw.products[INSULATION_WRAP_PRODUCT].materialCostByThickness;
      }
    } catch(e) { console.warn('Could not reload insulation defaults from JSON:', e); }
    renderPriceBook();
    if (shouldRefreshCompiler()) refreshCompiler();
    refreshMeasurementsPanel();
  };


  return {
    loadPriceBook,
    getPriceBookEntry,
    savePriceBookEntry,
    getMaterialForGauge,
    getTotalLaborHrs,
    getHangerLaborBreakdown,
    calcHangerLaborHours,
    getHangerLaborUnit,
    getHangerMaterialUnit: getHangerPriceBookMaterialUnit,
    getShopSettings,
    getActiveLinerPricePerSF,
    getLinerPricePerSFByThickness,
    calcRectDuctRawPerLF,
    calcRectFittingRawCost,
    lhCatKey,
    pbInitDrag,
    renderPriceBook,
    getCache: function() { return priceBookCache; }
  };
}

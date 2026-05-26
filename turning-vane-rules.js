import { getSquareWingPlanWidthInches, parseRectFittingMainInternal } from './duct-dims.js';
import { TURNING_VANE_DEFAULTS, getTurningVaneComponentMaterialRate, getTurningVaneComponentPricingSeed, getSqwingVaneShopDefault, resolveTurningVaneAccessoryMaterial, isPlatformSqwingVaneShopRate, isLegacySqwingVaneShopRate } from './price-defaults.js';

const FALLBACK_VANE_TYPE = 'double-2in';
const FALLBACK_SPACING_IN = 2.125;
const VANE_SHOP_PB_PREFIX = 'rect-sqwing-mw';

function activeDefaults(defaults) {
  return defaults && Object.keys(defaults).length ? defaults : TURNING_VANE_DEFAULTS;
}

function resolveVaneTypeSpec(vaneType, defaults) {
  const d = activeDefaults(defaults);
  const types = d.vaneTypes || {};
  const key = vaneType || d.takeoffDefaults?.defaultVaneType || FALLBACK_VANE_TYPE;
  return types[key] || types[FALLBACK_VANE_TYPE] || { spacingIn: FALLBACK_SPACING_IN, label: key };
}

/** Single source of truth for plan-view vane count (draw + cost). */
export function computeSquareThroatVaneCount(planWidthIn, vaneType, defaults) {
  const spec = resolveVaneTypeSpec(vaneType, defaults);
  const spacingIn = parseFloat(spec.spacingIn) || FALLBACK_SPACING_IN;
  const planW = parseFloat(planWidthIn) || 0;
  if (planW <= 0 || spacingIn <= 0) return 1;
  return Math.max(1, Math.round(planW / spacingIn) - 1);
}

export function resolveSqwingVaneSpec(fitting, dimSet, defaults) {
  const d = activeDefaults(defaults);
  const vaneType = d.takeoffDefaults?.defaultVaneType || FALLBACK_VANE_TYPE;
  const planWidthIn = getSquareWingPlanWidthInches(fitting, dimSet);
  const main = parseRectFittingMainInternal(fitting?.sizeA);
  const sectionW = main?.W > 0 ? main.W : planWidthIn;
  const sectionH = main?.H > 0 ? main.H : sectionW;
  const railLengthIn = Math.min(sectionW, sectionH);
  const vaneCount = computeSquareThroatVaneCount(planWidthIn, vaneType, d);
  return {
    vaneType,
    planWidthIn,
    vaneCount,
    railLengthEachFt: railLengthIn / 12,
    railLengthIn,
    sectionW,
    sectionH,
  };
}

/** Price-book key for vane shop fabrication adder by min-width class. */
export function sqwingVaneShopPriceBookKey(mwMax) {
  return VANE_SHOP_PB_PREFIX + mwMax + '-vane-shop';
}

/** Flat shop fabrication $/EA by fitting min-width class (PB override: rect-sqwing-mw{N}-vane-shop). */
export function resolveSqwingVaneShopAdder(mwMax, defaults, priceBookCache) {
  const mw = parseInt(mwMax, 10);
  if (!mw) return 0;
  const pbKey = sqwingVaneShopPriceBookKey(mw);
  const entry = priceBookCache && priceBookCache[pbKey];
  if (entry && entry.materialCost != null) return parseFloat(entry.materialCost) || 0;
  const seedShop = getSqwingVaneShopDefault(mw);
  if (seedShop != null) return seedShop;
  const seeds = activeDefaults(defaults).vaneShopDefaults || {};
  if (seeds[mw] != null) return parseFloat(seeds[mw]) || 0;
  if (seeds[String(mw)] != null) return parseFloat(seeds[String(mw)]) || 0;
  return 0;
}

function getAssemblyComponentQuantity(component, spec) {
  if (!component) return 0;
  if (component.quantity === 'vaneCount') return spec.vaneCount;
  if (component.quantity === 'railLengthEach') return spec.railLengthEachFt;
  const qty = parseFloat(component.quantity);
  return Number.isFinite(qty) ? qty : 0;
}

function getComponentMaterialRate(componentKey, priceBookCache, defaults) {
  void defaults;
  return getTurningVaneComponentMaterialRate(componentKey, priceBookCache);
}

function isComponentMaterialSeedDefault(componentKey, rate, priceBookCache) {
  const resolved = resolveTurningVaneAccessoryMaterial(componentKey, priceBookCache);
  return resolved.isDefault && ratesMatchComponent(resolved.value, rate);
}

function ratesMatchComponent(a, b) {
  return Math.abs(parseFloat(a) - parseFloat(b)) < 0.02;
}

function getComponentMaterialUnit(componentKey, defaults) {
  const seed = getTurningVaneComponentPricingSeed(componentKey)
    || activeDefaults(defaults).pricing?.[componentKey];
  return seed?.materialUnit || (componentKey === 'rect-vane-rail' ? 'LF' : 'EA');
}

/**
 * Double-vane assembly material for one sqwing (components + shop adder, no labor).
 * options.mwMax — min-width class from outer fitting dims (required for shop adder).
 */
export function calculateSqwingVaneAssemblyCost(fitting, dimSet, defaults, options = {}) {
  const d = activeDefaults(defaults);
  const spec = resolveSqwingVaneSpec(fitting, dimSet, d);
  const assembly = d.assemblies?.['sqwing-turning-vanes'] || [];
  let componentMaterialCost = 0;
  const parts = [];

  for (const component of assembly) {
    const componentKey = component.componentKey;
    if (!componentKey) continue;
    const qty = getAssemblyComponentQuantity(component, spec);
    if (qty <= 0) continue;
    const unit = getComponentMaterialUnit(componentKey, d);
    const rate = getComponentMaterialRate(componentKey, options.priceBookCache, d);
    const amount = rate * qty;
    componentMaterialCost += amount;
    const seed = getTurningVaneComponentPricingSeed(componentKey) || d.pricing?.[componentKey] || {};
    parts.push({
      key: componentKey,
      label: seed.label || componentKey,
      qty,
      unit,
      rate,
      amount,
      isDefault: isComponentMaterialSeedDefault(componentKey, rate, options.priceBookCache),
    });
  }

  const mwMax = options.mwMax != null ? options.mwMax : null;
  const shopAdder = mwMax != null ? resolveSqwingVaneShopAdder(mwMax, d, options.priceBookCache) : 0;
  if (mwMax != null) {
    parts.push({
      key: sqwingVaneShopPriceBookKey(mwMax),
      label: 'Vane shop fabrication',
      qty: 1,
      unit: 'EA',
      rate: shopAdder,
      amount: shopAdder,
      isDefault: isPlatformSqwingVaneShopRate(mwMax, shopAdder)
        || isLegacySqwingVaneShopRate(mwMax, shopAdder),
    });
  }

  const materialCost = componentMaterialCost + shopAdder;
  const detailLabel = spec.vaneCount + ' dv';

  return {
    ...spec,
    mwMax,
    componentMaterialCost,
    shopAdder,
    materialCost,
    detailLabel,
    parts,
  };
}

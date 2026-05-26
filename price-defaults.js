// =====================================================
// IS Plan Viewer — Price & Labor Defaults
// =====================================================
// Centralized default data for material costs, labor hours,
// sheet metal reference, and shop settings.
// User overrides (stored in IndexedDB priceBook) always win.
// =====================================================

// ── Spiral duct & fitting material defaults ($/LF by gauge) ──────────
export const SPIRAL_DEFAULTS = {
  'duct-spiral-3':  { '26': 1.38, '22': 2.23 },
  'duct-spiral-4':  { '26': 1.60, '22': 2.81 },
  'duct-spiral-5':  { '26': 1.95, '22': 3.46 },
  'duct-spiral-6':  { '26': 2.55, '22': 4.13 },
  'duct-spiral-7':  { '26': 2.85, '22': 4.79 },
  'duct-spiral-8':  { '26': 3.35, '22': 5.45 },
  'duct-spiral-9':  { '26': 3.60, '22': 6.27 },
  'duct-spiral-10': { '26': 3.70, '22': 6.93 },
  'duct-spiral-11': { '26': 4.09, '22': 7.59 },
  'duct-spiral-12': { '26': 4.25, '22': 8.25 },
  'duct-spiral-13': { '26': 4.81, '22': 8.91 },
  'duct-spiral-14': { '26': 5.05, '22': 9.57 },
  'duct-spiral-15': { '26': 5.53, '22': 10.23 },
  'duct-spiral-16': { '26': 6.25, '22': 10.89 },
  'duct-spiral-17': { '26': 6.19, '22': 11.71 },
  'duct-spiral-18': { '26': 7.25, '22': 12.38 },
  'duct-spiral-20': { '26': 8.90, '24': 12.76, '22': 12.76 },
  'duct-spiral-22': { '26': 8.06, '24': 13.96, '22': 13.96 },
  'duct-spiral-24': { '26': 9.73, '24': 12.97, '22': 12.97 },
  'duct-spiral-26': { '26': 11.39, '24': 13.82, '22': 13.83 },
  'duct-spiral-28': { '26': 13.06, '24': 14.68, '22': 14.68 },
  'duct-spiral-30': { '26': 14.72, '24': 15.54, '22': 15.54 },
  'duct-spiral-32': { '26': 16.39, '24': 16.39, '22': 16.39 },
  'duct-spiral-34': { '26': 17.50, '24': 17.50, '22': 17.50 },
  'duct-spiral-36': { '26': 18.60, '24': 18.60, '22': 18.60 },
  // Spiral 90° Elbow pricing
  'spiral-90el-4':  { '26': 8.80 },
  'spiral-90el-5':  { '26': 12.17 },
  'spiral-90el-6':  { '26': 13.43 },
  'spiral-90el-7':  { '26': 16.22 },
  'spiral-90el-8':  { '26': 17.02 },
  'spiral-90el-9':  { '26': 26.17 },
  'spiral-90el-10': { '26': 26.29 },
  'spiral-90el-12': { '26': 34.87 },
  'spiral-90el-14': { '26': 41.35 },
  'spiral-90el-16': { '26': 106.71, '22': 17.26 },
  'spiral-90el-18': { '26': 125.44, '22': 24.36 },
  'spiral-90el-20': { '26': 157.03, '22': 27.63 },
  'spiral-90el-22': { '26': 197.93, '22': 42.48 },
  'spiral-90el-24': { '26': 212.14, '22': 46.67 },
  'spiral-90el-30': { '26': 95.00, '24': 95.00, '22': 95.00 },
  // Spiral 45° Elbow pricing
  'spiral-45el-4':  { '26': 13.58, '24': 13.58 },
  'spiral-45el-5':  { '26': 13.85, '24': 13.85 },
  'spiral-45el-6':  { '26': 14.33, '24': 14.33 },
  'spiral-45el-7':  { '26': 15.08, '24': 15.08 },
  'spiral-45el-8':  { '26': 19.47, '24': 19.47 },
  'spiral-45el-9':  { '26': 23.71, '24': 23.71 },
  'spiral-45el-10': { '26': 26.48, '24': 26.48 },
  'spiral-45el-12': { '26': 27.80, '24': 27.80 },
  'spiral-45el-14': { '26': 33.87, '24': 33.87 },
  'spiral-45el-16': { '26': 50.02, '24': 50.02 },
  'spiral-45el-18': { '26': 53.92, '24': 53.92 },
  'spiral-45el-20': { '26': 75.57, '24': 75.57 },
  'spiral-45el-22': { '26': 152.97, '24': 152.97 },
  'spiral-45el-24': { '26': 169.63, '24': 169.63 },
  // Spiral Tee pricing (main x branch, 26 ga)
  'spiral-tee-8x8':   { '26': 28.10 },
  'spiral-tee-10x10': { '26': 28.58 },
  'spiral-tee-12x12': { '26': 40.33 },
  'spiral-tee-14x14': { '26': 51.99 },
  'spiral-tee-16x16': { '26': 65.97 },
  'spiral-tee-18x18': { '26': 82.33 },
  'spiral-tee-20x20': { '26': 85.29 },
  // Spiral Coupling pricing
  'spiral-coupling-4':  { '26': 2.97 },
  'spiral-coupling-5':  { '26': 3.05 },
  'spiral-coupling-6':  { '26': 3.14 },
  'spiral-coupling-7':  { '26': 3.81 },
  'spiral-coupling-8':  { '26': 4.50 },
  'spiral-coupling-9':  { '26': 4.93 },
  'spiral-coupling-10': { '26': 5.93 },
  'spiral-coupling-12': { '26': 6.40 },
  'spiral-coupling-14': { '26': 7.54 },
  'spiral-coupling-16': { '26': 7.78, '24': 7.97 },
  'spiral-coupling-18': { '26': 8.75, '24': 9.54 },
  'spiral-coupling-20': { '26': 9.63, '24': 11.23 },
  'spiral-coupling-22': { '26': 11.15, '24': 13.05 },
  'spiral-coupling-24': { '26': 12.67, '24': 15.00 },
  'spiral-coupling-26': { '26': 14.10, '24': 14.10 },
  'spiral-coupling-28': { '26': 15.77 },
  'spiral-coupling-30': { '26': 18.90 },
  'spiral-coupling-32': { '26': 22.10 },
  'spiral-coupling-34': { '26': 25.43 },
  'spiral-coupling-36': { '26': 26.00 },
  // Spiral Spin-In / round tap pricing
  'spiral-spin-in-4':  { '26': 0.62 },
  'spiral-spin-in-5':  { '26': 0.74 },
  'spiral-spin-in-6':  { '26': 0.84 },
  'spiral-spin-in-7':  { '26': 0.92 },
  'spiral-spin-in-8':  { '26': 1.00 },
  'spiral-spin-in-9':  { '26': 1.10 },
  'spiral-spin-in-10': { '26': 1.32 },
  'spiral-spin-in-12': { '26': 1.56 },
  'spiral-spin-in-14': { '26': 1.78 },
  'spiral-spin-in-16': { '26': 2.08 },
  'spiral-spin-in-18': { '26': 2.28 },
  'spiral-spin-in-20': { '26': 2.58 },
  'spiral-spin-in-22': { '26': 2.88 },
  'spiral-spin-in-24': { '26': 3.18 },
  // Spiral Round Volume Damper pricing
  'spiral-volume-damper-4':  { '26': 2.50 },
  'spiral-volume-damper-5':  { '26': 3.05 },
  'spiral-volume-damper-6':  { '26': 3.10 },
  'spiral-volume-damper-7':  { '26': 3.45 },
  'spiral-volume-damper-8':  { '26': 3.90 },
  'spiral-volume-damper-9':  { '26': 4.01 },
  'spiral-volume-damper-10': { '26': 4.40 },
  'spiral-volume-damper-12': { '26': 5.163 },
  'spiral-volume-damper-14': { '26': 5.25 },
  'spiral-volume-damper-16': { '26': 5.90 },
  'spiral-volume-damper-18': { '26': 6.454 },
  'spiral-volume-damper-20': { '26': 7.70 },
  // Spiral End Cap pricing
  'spiral-endcap-4':  { '26': 4.04 },
  'spiral-endcap-5':  { '26': 4.50 },
  'spiral-endcap-6':  { '26': 4.84 },
  'spiral-endcap-7':  { '26': 5.65 },
  'spiral-endcap-8':  { '26': 6.33 },
  'spiral-endcap-9':  { '26': 7.08 },
  'spiral-endcap-10': { '26': 7.35 },
  'spiral-endcap-12': { '24': 8.553 },
  'spiral-endcap-14': { '24': 9.557 },
  'spiral-endcap-16': { '24': 12.50 },
  'spiral-endcap-18': { '24': 13.85 },
  'spiral-endcap-20': { '22': 15.50 },
  'spiral-endcap-22': { '22': 25.85 },
  'spiral-endcap-24': { '22': 30.89 },
  // Spiral Concentric Reducer pricing
  'spiral-reducer-10': { '26': 20.95 },
  'spiral-reducer-12': { '26': 23.86 },
  'spiral-reducer-14': { '26': 26.74 },
  'spiral-reducer-16': { '26': 29.45 },
  'spiral-reducer-18': { '26': 32.17 },
  'spiral-reducer-20': { '26': 37.51 },
  'spiral-reducer-22': { '26': 40.41 },
  'spiral-reducer-28': { '26': 45.64 },
  'spiral-reducer-32': { '26': 49.13 },
  'spiral-reducer-36': { '26': 52.62 },
  // Spiral Wye fitting pricing
  'spiral-wye-4':  { '26': 14.03 },
  'spiral-wye-5':  { '26': 14.03 },
  'spiral-wye-6':  { '26': 14.03 },
  'spiral-wye-7':  { '26': 15.68 },
  'spiral-wye-8':  { '26': 16.50 },
  'spiral-wye-9':  { '26': 18.14 },
  'spiral-wye-10': { '26': 19.15 },
  'spiral-wye-12': { '26': 25.91 },
  'spiral-wye-14': { '26': 32.72 },
  'spiral-wye-16': { '26': 43.34 },
  'spiral-wye-18': { '26': 57.22 },
  'spiral-wye-20': { '26': 68.28 },
  'spiral-wye-22': { '26': 92.11 },
  'spiral-wye-24': { '26': 96.95 },
};

// ── Snaplock duct & fitting material defaults ($/LF by gauge) ─────────
export const SNAPLOCK_DEFAULTS = {
  // Snaplock 90° Elbow pricing
  'snaplock-90el-4':  { '26': 1.40 },
  'snaplock-90el-5':  { '26': 1.90 },
  'snaplock-90el-6':  { '26': 2.60 },
  'snaplock-90el-7':  { '26': 2.75 },
  'snaplock-90el-8':  { '26': 4.25 },
  'snaplock-90el-9':  { '26': 7.15 },
  'snaplock-90el-10': { '26': 6.14 },
  'snaplock-90el-12': { '26': 7.75 },
  'snaplock-90el-14': { '26': 9.50 },
  'snaplock-90el-16': { '26': 19.205, '24': 19.205 },
  'snaplock-90el-18': { '26': 24.224, '24': 24.224 },
  'snaplock-90el-20': { '26': 31.434, '24': 31.434 },
  'snaplock-90el-22': { '26': 62.11, '24': 62.11 },
  'snaplock-90el-24': { '26': 75.91, '24': 75.91 },
  'snaplock-90el-26': { '26': 80.17, '24': 406.83 },
  'snaplock-90el-28': { '26': 85.00 },
  'snaplock-90el-30': { '26': 90.00 },
  'snaplock-90el-32': { '26': 95.00 },
  // Snaplock 45° Elbow pricing (same as 90°)
  'snaplock-45el-4':  { '26': 1.40 },
  'snaplock-45el-5':  { '26': 1.90 },
  'snaplock-45el-6':  { '26': 2.60 },
  'snaplock-45el-7':  { '26': 2.75 },
  'snaplock-45el-8':  { '26': 4.25 },
  'snaplock-45el-9':  { '26': 7.15 },
  'snaplock-45el-10': { '26': 6.14 },
  'snaplock-45el-12': { '26': 7.75 },
  'snaplock-45el-14': { '26': 9.50 },
  'snaplock-45el-16': { '26': 19.205, '24': 19.205 },
  'snaplock-45el-18': { '26': 24.224, '24': 24.224 },
  'snaplock-45el-20': { '26': 31.434, '24': 31.434 },
  'snaplock-45el-22': { '26': 62.11, '24': 62.11 },
  'snaplock-45el-24': { '26': 75.91, '24': 75.91 },
  'snaplock-45el-26': { '26': 80.17, '24': 406.83 },
  'snaplock-45el-28': { '26': 85.00 },
  'snaplock-45el-30': { '26': 90.00 },
  'snaplock-45el-32': { '26': 95.00 },
  // Snaplock Saddle 45° Wye pricing
  'snaplock-saddle45y-4':  { '26': 3.51, '24': 3.51 },
  'snaplock-saddle45y-5':  { '26': 3.51, '24': 3.51 },
  'snaplock-saddle45y-6':  { '26': 3.92, '24': 3.92 },
  'snaplock-saddle45y-7':  { '26': 4.13, '24': 4.13 },
  'snaplock-saddle45y-8':  { '26': 4.53, '24': 4.53 },
  'snaplock-saddle45y-9':  { '26': 4.79, '24': 4.79 },
  'snaplock-saddle45y-10': { '26': 6.48, '24': 6.48 },
  'snaplock-saddle45y-12': { '26': 8.18, '24': 8.18 },
  'snaplock-saddle45y-14': { '26': 10.83, '24': 10.83 },
  'snaplock-saddle45y-16': { '26': 14.31, '24': 14.31 },
  'snaplock-saddle45y-18': { '26': 17.07, '24': 17.07 },
  'snaplock-saddle45y-20': { '26': 23.03, '24': 23.03 },
  'snaplock-saddle45y-22': { '26': 24.24, '24': 24.24 },
  'snaplock-starting-collar-4':  { '26': 0.62 },
  'snaplock-starting-collar-5':  { '26': 0.74 },
  'snaplock-starting-collar-6':  { '26': 0.84 },
  'snaplock-starting-collar-7':  { '26': 0.92 },
  'snaplock-starting-collar-8':  { '26': 1.00 },
  'snaplock-starting-collar-9':  { '26': 1.10 },
  'snaplock-starting-collar-10': { '26': 1.32 },
  'snaplock-starting-collar-12': { '26': 1.56 },
  'snaplock-starting-collar-14': { '26': 1.78 },
  'snaplock-starting-collar-16': { '26': 2.08 },
  'snaplock-starting-collar-18': { '26': 2.28 },
  'snaplock-starting-collar-20': { '26': 2.58 },
  'snaplock-spin-in-4':  { '26': 0.62 },
  'snaplock-spin-in-5':  { '26': 0.74 },
  'snaplock-spin-in-6':  { '26': 0.84 },
  'snaplock-spin-in-7':  { '26': 0.92 },
  'snaplock-spin-in-8':  { '26': 1.00 },
  'snaplock-spin-in-9':  { '26': 1.10 },
  'snaplock-spin-in-10': { '26': 1.32 },
  'snaplock-spin-in-12': { '26': 1.56 },
  'snaplock-spin-in-14': { '26': 1.78 },
  'snaplock-spin-in-16': { '26': 2.08 },
  'snaplock-spin-in-18': { '26': 2.28 },
  'snaplock-spin-in-20': { '26': 2.58 },
  'snaplock-spin-in-22': { '26': 2.88 },
  'snaplock-spin-in-24': { '26': 3.18 },

  'rect-boot-12x12':  { '26': 8.06 },
  'rect-boot-14x14':  { '26': 8.75 },
  'rect-boot-15x15':  { '26': 12.05 },
  'rect-boot-18x18':  { '26': 12.10 },
  'rect-boot-20x20':  { '26': 12.10 },
  'rect-boot-30x20':  { '26': 17.00 },
  'snaplock-tee-6x6x4':   { '26': 6.219 },
  'snaplock-tee-8x4x4':   { '26': 7.328 },
  'snaplock-tee-8x6x4':   { '26': 7.328 },
  'snaplock-tee-8x6x6':   { '26': 7.328 },
  'snaplock-tee-8x8x4':   { '26': 7.328 },
  'snaplock-tee-8x8x6':   { '26': 7.328 },
  'snaplock-tee-10x8x8':  { '26': 9.087 },
  'snaplock-reducer-20-18': { '26': 14.30 },
  'snaplock-reducer-18-16': { '26': 11.90 },
  'snaplock-reducer-18-14': { '26': 11.90 },
  'snaplock-reducer-18-12': { '26': 11.90 },
  'snaplock-reducer-16-14': { '26': 10.25 },
  'snaplock-reducer-16-12': { '26': 9.35 },
  'snaplock-reducer-14-12': { '26': 8.75 },
  'snaplock-reducer-12-10': { '26': 8.75 },
  'snaplock-reducer-10-8':  { '26': 8.25 },
  'snaplock-reducer-8-6':   { '26': 7.05 },
  'snaplock-reducer-6-4':   { '26': 4.50 },
  'snaplock-volume-damper-4':  { '26': 2.50 },
  'snaplock-volume-damper-5':  { '26': 3.05 },
  'snaplock-volume-damper-6':  { '26': 3.10 },
  'snaplock-volume-damper-7':  { '26': 3.45 },
  'snaplock-volume-damper-8':  { '26': 3.90 },
  'snaplock-volume-damper-9':  { '26': 4.01 },
  'snaplock-volume-damper-10': { '26': 4.40 },
  'snaplock-volume-damper-12': { '26': 5.163 },
  'snaplock-volume-damper-14': { '26': 5.25 },
  'snaplock-volume-damper-16': { '26': 5.90 },
  'snaplock-volume-damper-18': { '26': 6.454 },
  'snaplock-volume-damper-20': { '26': 7.70 },
  'duct-snaplock-4':  { '26': 1.80 },
  'duct-snaplock-5':  { '26': 1.90 },
  'duct-snaplock-6':  { '26': 2.10 },
  'duct-snaplock-7':  { '26': 2.20 },
  'duct-snaplock-8':  { '26': 2.27 },
  'duct-snaplock-9':  { '26': 2.45 },
  'duct-snaplock-10': { '26': 2.85 },
  'duct-snaplock-12': { '26': 3.15 },
  'duct-snaplock-14': { '26': 3.40 },
  'duct-snaplock-16': { '26': 6.05 },
  'duct-snaplock-18': { '26': 6.62 },
  'duct-snaplock-20': { '26': 7.12 },
  'duct-snaplock-22': { '26': 15.07 },
  'duct-snaplock-24': { '26': 16.47 },
  // Flex duct pricing stored as $/ft (vendor roll price ÷ 25ft per roll)
  // Price Book UI displays as $/Roll by multiplying × 25
  'flex-black-4':  { '26': 0.862 },
  'flex-black-5':  { '26': 1.013 },
  'flex-black-6':  { '26': 1.130 },
  'flex-black-7':  { '26': 1.254 },
  'flex-black-8':  { '26': 1.344 },
  'flex-black-9':  { '26': 1.587 },
  'flex-black-10': { '26': 1.770 },
  'flex-black-12': { '26': 2.196 },
  'flex-black-14': { '26': 2.652 },
  'flex-black-16': { '26': 3.143 },
  'flex-black-18': { '26': 3.588 },
  'flex-black-20': { '26': 4.717 },
  'flex-silver-4':  { '26': 0.965 },
  'flex-silver-5':  { '26': 1.140 },
  'flex-silver-6':  { '26': 1.270 },
  'flex-silver-7':  { '26': 1.398 },
  'flex-silver-8':  { '26': 1.470 },
  'flex-silver-9':  { '26': 1.700 },
  'flex-silver-10': { '26': 1.850 },
  'flex-silver-12': { '26': 2.300 },
  'flex-silver-14': { '26': 2.790 },
  'flex-silver-16': { '26': 3.200 },
  'flex-silver-18': { '26': 3.700 },
  'flex-silver-20': { '26': 4.383 },
};

/** Price book / seed key for flex duct stock (e.g. flex-black-8). */
export function getFlexPriceBookKey(flexColor, diameterIn) {
  const dia = Math.round(parseFloat(diameterIn) || 0);
  const color = flexColor === 'silver' ? 'silver' : 'black';
  return dia ? `flex-${color}-${dia}` : `flex-${color}`;
}

/** Flex duct material rate in $/LF (price book stores $/ft; UI shows $/25ft roll). */
export function getFlexMaterialCostPerFt(flexColor, diameterIn, priceBookCache, gauge = '26') {
  const dia = Math.round(parseFloat(diameterIn) || 0);
  if (!dia) return 0;
  const sizeKey = getFlexPriceBookKey(flexColor, dia);
  const pb = priceBookCache && priceBookCache[sizeKey];
  if (pb && pb.materialCost != null) return parseFloat(pb.materialCost) || 0;
  const company = getCompanyMaterialCost(sizeKey);
  if (company != null) return company;
  const def = SNAPLOCK_DEFAULTS[sizeKey] || SPIRAL_DEFAULTS[sizeKey];
  if (def && def[gauge] != null) return def[gauge];
  if (def && def['26'] != null) return def['26'];
  return 0;
}

// ── Rectangular fitting reference data ───────────────────────────────
// cuts: fabrication complexity reference (display-only)
export const RECT_FITTING_REF = {
  'rect-90el':       { cuts: 4 },
  'rect-45el':       { cuts: 3 },
  'rect-22el':       { cuts: 2 },
  'rect-tee':        { cuts: 5 },
  'rectTap':         { cuts: 2 },
  'rect-tapIncreasedArea': { cuts: 4 },
  'rect-wye':        { cuts: 6 },
  'rect-lateral':    { cuts: 6 },
  'rect-reducer':    { cuts: 3 },
  'rect-eccReducer': { cuts: 4 },
  'rect-sqwing':     { cuts: 5 },
  'rect-endcap':     { cuts: 1 },
  'rect-transition': { cuts: 4 },
  'rect-flex-conn':  { cuts: 0 },
  'rect-plenum':     { cuts: 0 },
};

// ── Plenum default pricing (flat $/EA, no size scaling) ─────────────
export const RECT_PLENUM_DEFAULT = 125.00;

// ── Rectangular reducer shop overhead defaults ($/EA by min-width class) ───
// Back-calculated from Immad's total pricing (total - raw metal - liner)
// His perim classes: Small(<33")=$35, Med-Sm(33-48")=$40, Med(48-96")=$50, Lg(>96")=$65
export const RECT_REDUCER_SHOP_DEFAULTS = {
  6:  31.90,   // Small
  8:  31.90,   // Small
  10: 33.33,   // Med-Small
  12: 32.98,   // Medium
  16: 32.98,   // Medium
  20: 32.98,   // Medium
  24: 25.11,   // Large
  30: 25.11,   // Large
};

// ── Rectangular end cap shop overhead defaults ($/EA by min-width class) ──
// Lined total band: ~$17.75 (mw6) → $25.00 (mw30) at 1.5″ liner + shell auto-calc.
// Total = SA metal + SA liner + shop OH
export const RECT_ENDCAP_SHOP_DEFAULTS = {
  6:  17.25,
  8:  17.60,
  10: 17.80,
  12: 18.00,
  16: 17.00,
  20: 15.55,
  24: 13.65,
  30: 10.25,   // anchor: lined total = $25.00 at 48×30 + 1.5″ liner
};

// ── Sq-to-round transition shop overhead defaults ($/EA by min-width class) ─
// Back-calculated so total = SA metal + 1.5" liner + shop hits per-each ceiling:
// Small (perim <48") = $40, Med (48-96") = $60, Large (>96") = $80
export const RECT_TRANSITION_SHOP_DEFAULTS = {
  6:  36.01,   // Small  (perim 36")
  8:  52.92,   // Medium (perim 48")
  10: 48.93,   // Medium (perim 60")
  12: 44.05,   // Medium (perim 72")
  16: 34.07,   // Medium (perim 92")
  20: 41.71,   // Large  (perim 112")
  24: 26.95,   // Large  (perim 132")
  30:  6.61,   // Large  (perim 156")
};

// ── Rect straight tap (IKO) shop overhead defaults ($/EA by min-width) ───
// From Immad's IKO pricing: Sm=$20, Sm/Med=$30, Med=$40, Lg=$50
export const RECT_TAP_SHOP_DEFAULTS = {
  6:  18.80,   // IKO Small
  8:  28.40,   // IKO Small/Med
  10: 28.40,   // IKO Small/Med
  12: 37.61,   // IKO Med
  16: 37.61,   // IKO Med
  20: 46.28,   // IKO Large
  24: 46.28,   // IKO Large
  30: 46.28,   // IKO Large
};


// ── Rectangular flex connector defaults ($/EA by min-width class) ────
// Flat vendor/shop pricing ($15–$40 spread; 11–12″ class anchored at $25).
export const RECT_FLEX_CONN_DEFAULTS = {
  6:  10.00,
  8:  15.00,
  9:  17.50,
  12: 25.00,
  16: 29.00,
  20: 32.00,
  24: 36.00,
  30: 40.00,
};

/** Min-width buckets for rect flex connector (9″ floor replaces former 9–10″ / maxMin 10). */
export const RECT_FLEX_CONN_MIN_WIDTH_CLASSES = [
  { label: '\u22646\u2033',    maxMin: 6,  repW: 12, repH: 6 },
  { label: '7\u20138\u2033',   maxMin: 8,  repW: 16, repH: 8 },
  { label: '9\u2033',          maxMin: 9,  repW: 18, repH: 9 },
  { label: '11\u201312\u2033', maxMin: 12, repW: 24, repH: 12 },
  { label: '13\u201316\u2033', maxMin: 16, repW: 30, repH: 16 },
  { label: '17\u201320\u2033', maxMin: 20, repW: 36, repH: 20 },
  { label: '21\u201324\u2033', maxMin: 24, repW: 42, repH: 24 },
  { label: '25\u201330\u2033', maxMin: 30, repW: 48, repH: 30 },
];

export function findFlexConnMinWidthClass(widthIn, heightIn) {
  const minDim = Math.min(parseFloat(widthIn) || 0, parseFloat(heightIn) || 0);
  for (const c of RECT_FLEX_CONN_MIN_WIDTH_CLASSES) {
    if (minDim <= c.maxMin) return c.maxMin;
  }
  return RECT_FLEX_CONN_MIN_WIDTH_CLASSES[RECT_FLEX_CONN_MIN_WIDTH_CLASSES.length - 1].maxMin;
}

/** Resolve legacy price-book / takeoff keys (mw10) after the 9″ bucket change. */
export function normalizeFlexConnMinWidthKey(mw) {
  const n = parseInt(mw, 10);
  if (n === 10) return 9;
  return n;
}

export const COMPANY_LABOR_STORAGE_KEY = 'isplan_labor_company';
export const COMPANY_MATERIAL_STORAGE_KEY = 'isplan_material_company';

export function loadCompanyLaborDefaults() {
  try { return JSON.parse(localStorage.getItem(COMPANY_LABOR_STORAGE_KEY) || '{}'); }
  catch (e) { return {}; }
}

export function saveCompanyLaborDefaults(data) {
  try { localStorage.setItem(COMPANY_LABOR_STORAGE_KEY, JSON.stringify(data)); } catch (e) { /* ignore */ }
}

export function loadCompanyMaterialDefaults() {
  try { return JSON.parse(localStorage.getItem(COMPANY_MATERIAL_STORAGE_KEY) || '{}'); }
  catch (e) { return {}; }
}

export function saveCompanyMaterialDefaults(data) {
  try { localStorage.setItem(COMPANY_MATERIAL_STORAGE_KEY, JSON.stringify(data)); } catch (e) { /* ignore */ }
}

/** Company-wide material $/EA override (falls back across gauge / min-width key variants). */
export function getCompanyMaterialCost(key, store) {
  const cm = store || loadCompanyMaterialDefaults();
  if (!key) return null;
  if (cm[key] && cm[key].materialCost != null) return cm[key].materialCost;
  const noGauge = key.replace(/-g\d+$/, '');
  if (noGauge !== key && cm[noGauge] && cm[noGauge].materialCost != null) return cm[noGauge].materialCost;
  const mw = key.match(/-mw(\d+)(?:-g\d+)?$/);
  if (mw) {
    const root = key.replace(/-mw\d+(-g\d+)?$/, '');
    const mwKey = root + '-mw' + mw[1];
    if (cm[mwKey] && cm[mwKey].materialCost != null) return cm[mwKey].materialCost;
  }
  return null;
}

/** Project override → company default → platform seed. */
export function resolveMaterialCost(projectCache, key, platformFallback) {
  const pb = projectCache && projectCache[key];
  if (pb && pb.materialCost != null) return pb.materialCost;
  const company = getCompanyMaterialCost(key);
  if (company != null) return company;
  return platformFallback != null ? platformFallback : null;
}

// ── Rectangular fitting surface area model ───────────────────────────
// Per-fitting SA formula returning surface area in SF from W,H (and branch
// W,H where relevant). SA × gauge_weight_per_SF × $/lb = raw material cost.
// W is the duct width (in), H is height (in). branchW/branchH default to W/H.
// For elbows, the smaller dim is treated as the turning (bend-plane) dim.
export const RECT_FITTING_SA = {
  'rect-90el':       function(W, H)         { var t = Math.min(W, H); return 2*(W+H) * t * 1.57 / 144; },
  'rect-45el':       function(W, H)         { var t = Math.min(W, H); return (2*(W+H) * t * 1.57 / 144) * 0.6; },
  'rect-22el':       function(W, H)         { var t = Math.min(W, H); return (2*(W+H) * t * 1.57 / 144) * 0.35; },
  'rect-tee':        function(W, H, bW, bH) { return (2*(W+H) * W / 144) + (2*(bW+bH) * bW / 144); },
  'rectTap':         function(W, H, bW, bH) { return 2*(bW+bH) * 3 / 144; },
  /** W×H = true outer throat/skirt dims when lined (compiler passes mainTrue). */
  'rect-tapIncreasedArea': function(W, H) {
    const throat = 4;
    const skirt = 6;
    return ((2 * (W + H) * throat) + ((W + skirt * 2) * (H + skirt * 2))) / 144;
  },
  'rect-wye':        function(W, H, bW, bH) { return ((2*(W+H) * W / 144) + (2*(bW+bH) * bW / 144)) * 1.2; },
  'rect-lateral':    function(W, H, bW, bH) { return ((2*(W+H) * W / 144) + (2*(bW+bH) * bW / 144)) * 1.2; },
  'rect-reducer':    function(W, H, bW, bH) { var avgP = ((2*(W+H)) + (2*(bW+bH))) / 2; return avgP * Math.max(W, H) / 144; },
  'rect-eccReducer': function(W, H, bW, bH) { var avgP = ((2*(W+H)) + (2*(bW+bH))) / 2; return (avgP * Math.max(W, H) / 144) * 1.1; },
  'rect-sqwing':     function(W, H)         { var t = Math.min(W, H); return (2*(W+H) * t * 1.57 / 144) * 1.1; },
  'rect-endcap':     function(W, H)         { return W * H / 144; },
  'rect-transition': function(W, H, bW, bH) { var avgP = ((2*(W+H)) + (2*(bW+bH))) / 2; return avgP * Math.max(W, H) / 144; },
  /** branchW = plenum length (in); W×H = true outer face when lined. */
  'rect-plenum': function(W, H, lengthIn) {
    const L = Math.max(parseFloat(lengthIn) || 0, 12);
    const len = Number.isFinite(L) && L > 0 ? L : 48;
    return (2 * (W * H + W * len + H * len)) / 144;
  },
  /** Short connector box: face W×H plus 6″ min depth along min side. */
  'rect-flex-conn': function(W, H) {
    const depth = Math.max(6, Math.min(W, H) * 0.5);
    return (2 * (W * H + (W + H) * depth)) / 144;
  },
};

export function calcRectFittingSA(fittingKey, widthIn, heightIn, branchW, branchH) {
  var fn = RECT_FITTING_SA[fittingKey];
  if (!fn) return 0;
  var W = widthIn || 12;
  var H = heightIn || W;
  if (fittingKey === 'rect-plenum') {
    const len = branchW != null && Number.isFinite(parseFloat(branchW)) ? parseFloat(branchW) : 48;
    return fn(W, H, len);
  }
  if (fittingKey === 'rect-flex-conn') {
    return fn(W, H);
  }
  var bW, bH;
  if (fittingKey === 'rect-transition') {
    var roundDia = Math.min(W, H);
    bW = branchW || roundDia;
    bH = branchH || roundDia;
  } else {
    bW = branchW || W;
    bH = branchH || H;
  }
  return fn(W, H, bW, bH);
}

// ── Rectangular perimeter classes ────────────────────────────────────
export const RECT_PERIM_CLASSES = [
  { label: '\u226436\u2033',     maxPerim: 36,  refPerim: 36 },
  { label: '37\u201348\u2033',   maxPerim: 48,  refPerim: 48 },
  { label: '49\u201360\u2033',   maxPerim: 60,  refPerim: 60 },
  { label: '61\u201372\u2033',   maxPerim: 72,  refPerim: 72 },
  { label: '73\u201396\u2033',   maxPerim: 96,  refPerim: 96 },
  { label: '97\u2013120\u2033',  maxPerim: 120, refPerim: 120 },
  { label: '121\u2013144\u2033', maxPerim: 144, refPerim: 144 },
  { label: '145\u2013168\u2033', maxPerim: 168, refPerim: 168 },
];


export function findRectDuctPerimeterClass(perimInches) {
  const perim = Number(perimInches) || 0;
  for (const pc of RECT_PERIM_CLASSES) {
    if (perim <= pc.maxPerim) return pc;
  }
  return RECT_PERIM_CLASSES[RECT_PERIM_CLASSES.length - 1];
}

/** Shop fabrication adder ($/LF) for a rect duct outer-perimeter class. */
export function getRectDuctShopAdderPerLF(perimInches, priceBookCache) {
  const pc = findRectDuctPerimeterClass(perimInches);
  const shopKey = `duct-rect-p${pc.maxPerim}-shop`;
  const entry = priceBookCache && priceBookCache[shopKey];
  if (entry && entry.materialCost != null) return Number(entry.materialCost) || 0;
  const def = RECT_DUCT_SHOP_DEFAULTS[pc.maxPerim];
  return def != null ? def : 0;
}

/** Price Book / labor-defaults key for a rect duct perimeter class (e.g. duct-rect-p72). */
export function getRectDuctPerimeterLaborKey(perimInches) {
  const pc = findRectDuctPerimeterClass(perimInches);
  return `duct-rect-p${pc.maxPerim}`;
}

/** @deprecated No-op; rect duct rough labor is stored at final values in labor-defaults.json. */
export function applyRectDuctRoughLaborFactorToDefaults() {}

/** Round/spiral insulation labor buckets by nominal diameter (inches). */
export const INSULATION_ROUND_DIAM_CLASSES = [
  { label: '\u22648\u2033',    maxDia: 8,  refDia: 8 },
  { label: '9\u201310\u2033',  maxDia: 10, refDia: 10 },
  { label: '11\u201312\u2033', maxDia: 12, refDia: 12 },
  { label: '13\u201314\u2033', maxDia: 14, refDia: 14 },
  { label: '15\u201316\u2033', maxDia: 16, refDia: 16 },
  { label: '17\u201318\u2033', maxDia: 18, refDia: 18 },
  { label: '19\u201320\u2033', maxDia: 20, refDia: 20 },
  { label: '21\u201324\u2033', maxDia: 24, refDia: 24 },
];

// \u2500\u2500 Rectangular min-width classes (rect fittings) \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
// The narrow dimension drives fabrication difficulty and labor for fittings,
// so fitting prices are keyed by min(W,H) bucket. repW/repH are representative
// dimensions (~2:1 aspect) used for SA preview and auto-calc in the Price Book.
export const RECT_MIN_WIDTH_CLASSES = [
  { label: '\u22646\u2033',    maxMin: 6,  repW: 12, repH: 6 },
  { label: '7\u20138\u2033',   maxMin: 8,  repW: 16, repH: 8 },
  { label: '9\u201310\u2033',  maxMin: 10, repW: 20, repH: 10 },
  { label: '11\u201312\u2033', maxMin: 12, repW: 24, repH: 12 },
  { label: '13\u201316\u2033', maxMin: 16, repW: 30, repH: 16 },
  { label: '17\u201320\u2033', maxMin: 20, repW: 36, repH: 20 },
  { label: '21\u201324\u2033', maxMin: 24, repW: 42, repH: 24 },
  { label: '25\u201330\u2033', maxMin: 30, repW: 48, repH: 30 },
];

/** Min-width class maxMin from outer W×H (narrow dimension drives the bucket). */
export function findMinWidthClass(widthIn, heightIn) {
  const minDim = Math.min(widthIn, heightIn);
  for (const c of RECT_MIN_WIDTH_CLASSES) {
    if (minDim <= c.maxMin) return c.maxMin;
  }
  return RECT_MIN_WIDTH_CLASSES[RECT_MIN_WIDTH_CLASSES.length - 1].maxMin;
}

// ── Duct weight per linear foot (lbs) by perimeter class & gauge ─────
// Derived from sheet weight: lbs/LF = (perim_in / 12) × lbs/SF
// 26ga galvanized = 0.906 lbs/SF, 24ga = 1.156 lbs/SF, 22ga = 1.406 lbs/SF
export const DUCT_WEIGHT_PER_LF = {
  36:  { '26': 2.718,  '24': 3.468,  '22': 4.218 },
  48:  { '26': 3.624,  '24': 4.624,  '22': 5.624 },
  60:  { '26': 4.530,  '24': 5.780,  '22': 7.030 },
  72:  { '26': 5.436,  '24': 6.936,  '22': 8.436 },
  96:  { '26': 7.248,  '24': 9.248,  '22': 11.248 },
  120: { '26': 9.060,  '24': 11.560, '22': 14.060 },
  144: { '26': 10.872, '24': 13.872, '22': 16.872 },
  168: { '26': 12.684, '24': 16.184, '22': 19.684 },
  192: { '26': 14.496, '24': 18.496, '22': 22.496 },
  216: { '26': 16.308, '24': 20.808, '22': 25.308 },
  240: { '26': 18.120, '24': 23.120, '22': 28.120 },
  300: { '26': 22.650, '24': 28.900, '22': 35.150 },
  360: { '26': 27.180, '24': 34.680, '22': 42.180 },
  420: { '26': 31.710, '24': 40.460, '22': 49.210 },
};

// ── Shop settings defaults ───────────────────────────────────────────
export const SHOP_DEFAULTS = {
  sheetMetalPricePerLb: 0.90,
  wrapInsulationPerSF: 0,   // external wrap insulation $/SF
};

// ── Liner thickness options ──────────────────────────────────────
// Keys map to Price Book → Rectangular → Internal Liner ($/SF rows).
export const LINER_OPTIONS = [
  { key: 'liner-1', label: '1\u2033 Liner', thickness: 1.0 },
  { key: 'liner-1.5', label: '1.5\u2033 Liner', thickness: 1.5 },
];

const LINER_STORAGE_KEY = 'isplan_liner_overrides';
let _linerLoaded = false;

export const LINER_DEFAULTS = {
  _meta: {},
  takeoffDefaults: {
    priceBookIncludeLinerInRectCalc: true,
    defaultActiveLinerKey: 'liner-1.5',
    byDuctType: {
      rect: { enabled: true, defaultThicknessIn: 1.5 },
      oval: { enabled: false, defaultThicknessIn: 0 },
      round: { enabled: false, defaultThicknessIn: 0 },
      spiral: { enabled: false, defaultThicknessIn: 0 },
      flex: { enabled: false, defaultThicknessIn: 0 },
    },
  },
  thicknessOptions: [
    { value: 0, label: 'None' },
    { value: 1, label: '1"' },
    { value: 1.5, label: '1.5"' },
  ],
  materialCostByKey: {
    'liner-1': 0.728,
    'liner-1.5': 0.78,
  },
};

export let LINER_SEED_DEFAULTS = null;

export function getLinerOptionByThickness(thicknessIn) {
  const t = parseFloat(thicknessIn);
  if (!t || t <= 0) return null;
  return LINER_OPTIONS.find(o => o.thickness === t) || LINER_OPTIONS[0];
}

export function getLinerMaterialCostPerSF(linerKey, priceBookCache) {
  if (!linerKey) return 0;
  const entry = priceBookCache && priceBookCache[linerKey];
  if (entry && entry.materialCost != null) return entry.materialCost;
  const seed = LINER_DEFAULTS.materialCostByKey || {};
  return seed[linerKey] != null ? seed[linerKey] : 0;
}

export async function loadLinerDefaults() {
  if (_linerLoaded) return;
  try {
    const resp = await fetch('./liner-defaults.json?v=' + Date.now());
    if (!resp.ok) return;
    const lj = await resp.json();
    LINER_DEFAULTS._meta = lj._meta || {};
    LINER_DEFAULTS.takeoffDefaults = lj.takeoffDefaults || LINER_DEFAULTS.takeoffDefaults;
    LINER_DEFAULTS.thicknessOptions = Array.isArray(lj.thicknessOptions) ? lj.thicknessOptions : LINER_DEFAULTS.thicknessOptions;
    LINER_DEFAULTS.materialCostByKey = lj.materialCostByKey || LINER_DEFAULTS.materialCostByKey;
    LINER_SEED_DEFAULTS = cloneDefaults(LINER_DEFAULTS);
    try {
      const saved = localStorage.getItem(LINER_STORAGE_KEY);
      if (saved) deepMerge(LINER_DEFAULTS, JSON.parse(saved));
    } catch (e) { console.warn('Could not load liner overrides:', e); }
    _linerLoaded = true;
  } catch (e) { console.warn('Could not load liner-defaults.json:', e); }
}

export function saveLinerDefaultsOverride(patch) {
  deepMerge(LINER_DEFAULTS, patch || {});
  try {
    const existing = JSON.parse(localStorage.getItem(LINER_STORAGE_KEY) || '{}');
    deepMerge(existing, patch || {});
    localStorage.setItem(LINER_STORAGE_KEY, JSON.stringify(existing));
  } catch (e) { console.warn('Could not save liner overrides:', e); }
}

// ── Labor categories ─────────────────────────────────────────────────
export const LABOR_CATEGORIES = [
  { key: 'rough',       label: 'Rough',        short: 'R',  color: '#4dabf7', applies: ['duct','fitting','accessory','insulation'] },
  { key: 'air-handler', label: 'Air Handler',   short: 'AH', color: '#69db7c', applies: ['equipment'] },
  { key: 'condenser',   label: 'Condenser',     short: 'CU', color: '#69db7c', applies: ['equipment'] },
  { key: 'lineset',     label: 'Line Set',      short: 'LS', color: '#ffd43b', applies: ['equipment'] },
  { key: 'trim',        label: 'Trim',          short: 'T',  color: '#da77f2', applies: ['duct','fitting','accessory'] },
  { key: 'venting',     label: 'Venting',       short: 'V',  color: '#ff8787', applies: ['duct','fitting'] },
  { key: 'stocking',    label: 'Stocking',      short: 'SK', color: '#a9e34b', applies: ['duct','fitting','equipment','accessory','insulation'] },
  { key: 'startup',     label: 'Startup',       short: 'SU', color: '#ffa94d', applies: ['equipment'] },
  { key: 'qc',          label: 'Quality Ctrl',  short: 'QC', color: '#74c0fc', applies: ['duct','fitting','equipment','accessory','insulation'] },
];

export const INSULATION_LABOR_CATEGORY_KEYS = ['rough', 'stocking'];

/** Per-LF duct runs: rough, stocking, QC only (no trim/venting on duct draw). */
export const DUCT_RUN_LABOR_CATEGORY_KEYS = ['rough', 'stocking', 'qc'];

/** Per-EA rect sheet-metal fittings in Price Book radar (matches editable categories). */
export const FITTING_SHEET_METAL_LABOR_CATEGORY_KEYS = ['rough', 'stocking'];

export function getFittingSheetMetalLaborCategoryKeys(baseKey) {
  if (baseKey && baseKey.indexOf('snaplock') !== -1) {
    return ['rough', 'trim', 'stocking'];
  }
  return FITTING_SHEET_METAL_LABOR_CATEGORY_KEYS;
}

export function isDuctRunLaborKey(baseKey) {
  if (!baseKey) return false;
  return baseKey.startsWith('duct-') || baseKey.startsWith('flex-');
}

/** Duct-run labor: only rough, stocking, and QC (hrs/LF). No redistribution — use Price Book / JSON values as stored. */
export function normalizeDuctRunLaborRates(rates) {
  const src = rates || {};
  return {
    rough: Number(src.rough) || 0,
    stocking: Number(src.stocking) || 0,
    qc: Number(src.qc) || 0,
  };
}

export function isHangerLaborKey(hangerKey) {
  return !!(hangerKey && String(hangerKey).startsWith('hanger-'));
}

export function getHangerMaterialUnit(hangerKey) {
  const def = HANGER_DEFAULTS.pricing && HANGER_DEFAULTS.pricing[hangerKey];
  return def && def.materialUnit ? def.materialUnit : 'EA';
}

export function getHangerLaborUnit(hangerKey) {
  const labor = HANGER_DEFAULTS.labor && HANGER_DEFAULTS.labor[hangerKey];
  if (labor && labor.laborUnit) return labor.laborUnit;
  const matUnit = getHangerMaterialUnit(hangerKey);
  if (hangerKey === 'hanger-strap' || matUnit === 'LF') return 'LF';
  return 'EA';
}

export function sumHangerLaborCategoryHours(breakdown) {
  if (!breakdown) return 0;
  let total = 0;
  for (const key of ['rough', 'stocking', 'qc']) {
    const v = breakdown[key];
    if (typeof v === 'number' && Number.isFinite(v)) total += v;
  }
  return total;
}

export function getHangerLaborMultiplier(hangerKey, laborBreakdown, materialUnit, materialQty, qty) {
  const laborUnit = (laborBreakdown && laborBreakdown.laborUnit) || getHangerLaborUnit(hangerKey);
  const matUnit = materialUnit || getHangerMaterialUnit(hangerKey);
  if (laborUnit === 'LF' || (hangerKey === 'hanger-strap' && matUnit === 'LF')) {
    return materialQty > 0 ? materialQty : qty;
  }
  return qty;
}

export function formatHangerLaborUnitLabel(unit) {
  return unit === 'LF' ? ' h/LF' : ' h/EA';
}

export function formatHangerMaterialUnitLabel(unit) {
  return unit === 'LF' ? '$/LF' : '$/EA';
}

// ── Default labor hours ──────────────────────────────────────────────
// Keyed by item type. Size-specific overrides use "type-size" keys.
// Values are hours per labor category. User overrides in IndexedDB win.
//
// Structure:
//   'spiral-90el':      { rough: 0.35, stocking: 0.05, qc: 0.02 }     ← base default for all sizes
//   'spiral-90el-12':   { rough: 0.40, stocking: 0.05, qc: 0.03 }     ← size-specific override
//   'duct-spiral':      { rough: 0.10, stocking: 0.02 }               ← per-LF base for spiral duct
//   'duct-spiral-14':   { rough: 0.12, stocking: 0.02 }               ← per-LF for 14" spiral
//
// Add entries as you estimate — this grows over time.
// Empty = no defaults yet (user enters via Price Book radar chart, saved to IndexedDB).
// Labor defaults loaded from labor-defaults.json at startup.
// Flattened from duct/fittings/accessories/equipment sections into one lookup.
// User overrides in IndexedDB (per-project) or localStorage (company-wide) always win.
let _laborLoaded = false;
export const LABOR_DEFAULTS = {};
export const LABOR_RATES = {};
export let LABOR_DEFAULT_RATE = 45;
let _hangersLoaded = false;
export const HANGER_DEFAULTS = {
  _meta: {},
  types: {},
  pricing: {},
  labor: {},
  takeoffDefaults: {},
  autoRules: [],
  assemblies: {},
};
let _turningVaneLoaded = false;

/** Platform seed for sqwing vane accessory rows (rect-double-vane, rect-vane-rail). */
export const TURNING_VANE_COMPONENT_DEFAULTS = {
  'rect-double-vane': {
    materialCost: 1.63,
    materialUnit: 'EA',
    label: 'Double Turning Vane',
  },
  'rect-vane-rail': {
    materialCostPerLf: 2.02,
    materialUnit: 'LF',
    label: 'Vane Rail',
  },
};

export const TURNING_VANE_ACCESSORY_KEYS = ['rect-double-vane', 'rect-vane-rail'];

export const TURNING_VANE_ASSEMBLY_DEFAULTS = {
  'sqwing-turning-vanes': [
    { componentKey: 'rect-double-vane', quantity: 'vaneCount' },
    { componentKey: 'rect-vane-rail', quantity: 'railLengthEach' },
  ],
};

export const TURNING_VANE_TYPE_DEFAULTS = {
  'double-2in': { label: 'Double vane — 2" spacing', spacingIn: 2.125 },
  'double-4in': { label: 'Double vane — 4" spacing', spacingIn: 3.25 },
};

/** Sqwing double-vane shop fabrication $/EA by min-width class (material adder, not labor). */
// Vane $1.63/EA + rail $2.02/LF; shop backs out to ~$35 assembly total (mw12 center).
// mw20–mw30: assembly total steps up +$5.50 per class (35 → 40.50 → 46.00).
export const SQWING_VANE_SHOP_DEFAULTS = {
  6: 25.85,
  8: 22.25,
  10: 20.30,
  12: 16.70,
  16: 11.10,
  20: 5.55,
  24: 5.50,
  30: 5.10,
};

export const TURNING_VANE_DEFAULTS = {
  _meta: {},
  takeoffDefaults: { defaultVaneType: 'double-2in', shopLaborRatePerHr: 45, enabled: true },
  vaneTypes: { ...TURNING_VANE_TYPE_DEFAULTS },
  assemblies: { ...TURNING_VANE_ASSEMBLY_DEFAULTS },
  pricing: { ...TURNING_VANE_COMPONENT_DEFAULTS },
  vaneShopDefaults: { ...SQWING_VANE_SHOP_DEFAULTS },
};

export function isTurningVaneAccessoryKey(key) {
  return TURNING_VANE_ACCESSORY_KEYS.includes(key);
}

export function getTurningVaneComponentPricingSeed(componentKey) {
  return TURNING_VANE_DEFAULTS.pricing?.[componentKey]
    || TURNING_VANE_COMPONENT_DEFAULTS[componentKey]
    || null;
}

/** Project PB → company default → turning-vane seed (used by sqwing calc + accessories UI). */
export function getTurningVaneComponentMaterialRate(componentKey, priceBookCache) {
  const entry = priceBookCache && priceBookCache[componentKey];
  if (entry && entry.materialCost != null) return parseFloat(entry.materialCost) || 0;
  const company = getCompanyMaterialCost(componentKey);
  if (company != null) return company;
  const seed = getTurningVaneComponentPricingSeed(componentKey);
  if (!seed) return 0;
  if (seed.materialUnit === 'LF' && seed.materialCostPerLf != null) {
    return parseFloat(seed.materialCostPerLf) || 0;
  }
  return seed.materialCost != null ? parseFloat(seed.materialCost) || 0 : 0;
}

/** For Price Book accessory rows: value + whether it is the platform seed (italic display). */
export function resolveTurningVaneAccessoryMaterial(componentKey, priceBookCache) {
  const seedRate = getTurningVaneComponentMaterialRate(componentKey, null);
  const entry = priceBookCache && priceBookCache[componentKey];
  if (entry && entry.materialCost != null) {
    const value = parseFloat(entry.materialCost) || 0;
    const isDefault = isPlatformTurningVaneAccessoryRate(componentKey, value)
      || isLegacyTurningVaneAccessoryRate(componentKey, value);
    return { value, isDefault };
  }
  const company = getCompanyMaterialCost(componentKey);
  if (company != null) {
    const isDefault = isPlatformTurningVaneAccessoryRate(componentKey, company)
      || isLegacyTurningVaneAccessoryRate(componentKey, company);
    return { value: company, isDefault };
  }
  return { value: seedRate, isDefault: seedRate > 0 };
}

/** Merged platform vane shop seeds (hard-coded + optional JSON overrides). */
export function getSqwingVaneShopSeedTable() {
  const loaded = TURNING_VANE_DEFAULTS.vaneShopDefaults;
  if (loaded && Object.keys(loaded).length) {
    return { ...SQWING_VANE_SHOP_DEFAULTS, ...loaded };
  }
  return { ...SQWING_VANE_SHOP_DEFAULTS };
}

/** Vane shop $/EA for min-width class; null when unknown. */
export function getSqwingVaneShopDefault(mwMax) {
  const mw = parseInt(mwMax, 10);
  if (!mw) return null;
  const seeds = getSqwingVaneShopSeedTable();
  if (seeds[mw] != null) return parseFloat(seeds[mw]);
  if (seeds[String(mw)] != null) return parseFloat(seeds[String(mw)]);
  return null;
}

/** Prior platform seeds — used to migrate stale price-book / company overrides. */
export const LEGACY_TURNING_VANE_RATES = {
  'rect-double-vane': 5.42,
  'rect-vane-rail': 5.02,
};

export const LEGACY_SQWING_VANE_SHOP_DEFAULTS = {
  6: 22.95,
  8: 32.2,
  10: 36.75,
  12: 40.9,
  16: 36.9,
  20: 32.2,
  24: 28.73,
  30: 22.11,
};

export const TURNING_VANE_SEED_VERSION = '1.3.0';

function ratesMatch(a, b) {
  return Math.abs(parseFloat(a) - parseFloat(b)) < 0.02;
}

export function isLegacyTurningVaneAccessoryRate(componentKey, value) {
  const legacy = LEGACY_TURNING_VANE_RATES[componentKey];
  return legacy != null && ratesMatch(value, legacy);
}

export function isLegacySqwingVaneShopRate(mwMax, value) {
  const mw = parseInt(mwMax, 10);
  const legacy = LEGACY_SQWING_VANE_SHOP_DEFAULTS[mw];
  return legacy != null && ratesMatch(value, legacy);
}

export function isPlatformTurningVaneAccessoryRate(componentKey, value) {
  const seed = getTurningVaneComponentMaterialRate(componentKey, null);
  return seed > 0 && ratesMatch(value, seed);
}

export function isPlatformSqwingVaneShopRate(mwMax, value) {
  const seed = getSqwingVaneShopDefault(mwMax);
  return seed != null && ratesMatch(value, seed);
}

let _connectorsLoaded = false;
const CONNECTOR_STORAGE_KEY = 'isplan_connector_defaults_override';
let CONNECTOR_SEED_DEFAULTS = null;
export const CONNECTOR_DEFAULTS = {
  _meta: {},
  takeoffDefaults: {},
  products: {},
  jointCountDefaults: { fittings: {}, duct: {} },
  standards: {},
};
let _insulationLoaded = false;
const INSULATION_STORAGE_KEY = 'isplan_insulation_defaults_override';
let INSULATION_SEED_DEFAULTS = null;
export const INSULATION_DEFAULTS = {
  _meta: {},
  takeoffDefaults: {},
  thicknessOptions: [],
  products: {},
  standards: {},
  examples: {},
};

function deepMerge(target, source) {
  if (!source || typeof source !== 'object') return target;
  for (const key of Object.keys(source)) {
    const value = source[key];
    if (key === 'rules' && Array.isArray(target[key]) && Array.isArray(value)) {
      const merged = target[key].map(rule => ({ ...rule }));
      for (const savedRule of value) {
        const idx = merged.findIndex(rule => rule && savedRule && rule.id === savedRule.id);
        if (idx >= 0) merged[idx] = deepMerge(merged[idx], savedRule);
        else merged.push(savedRule);
      }
      target[key] = merged;
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      if (!target[key] || typeof target[key] !== 'object' || Array.isArray(target[key])) target[key] = {};
      deepMerge(target[key], value);
    } else {
      target[key] = value;
    }
  }
  return target;
}

function cloneDefaults(obj) {
  return JSON.parse(JSON.stringify(obj || {}));
}

function normalizeConnectorFittingDefaults(defaults) {
  if (!defaults.jointCountDefaults) defaults.jointCountDefaults = { fittings: {}, duct: {} };
  if (!defaults.jointCountDefaults.fittings) defaults.jointCountDefaults.fittings = {};
  const fittings = defaults.jointCountDefaults.fittings;
  if (fittings.ductJoint == null) fittings.ductJoint = 1;
}

function sumConnectorLaborRates(product = {}) {
  const labor = product.labor || {};
  let total = 0;
  for (const key of ['rough', 'stocking', 'qc']) {
    if (labor[key] != null) total += Number(labor[key]) || 0;
  }
  if (total > 0) return total;
  return Number(product.laborHrsPerApplicationUnit) || 0;
}

function normalizeConnectorProductLabor(defaults) {
  const products = defaults.products || {};
  for (const product of Object.values(products)) {
    if (!product || typeof product !== 'object') continue;
    if (product.family === 'sealant') {
      if (!product.laborUnit) product.laborUnit = 'LF-joint';
      if (!product.labor || typeof product.labor !== 'object') {
        const legacy = Number(product.laborHrsPerApplicationUnit) || 0;
        product.labor = { rough: legacy, stocking: 0, qc: 0 };
      }
    }
    product.laborHrsPerApplicationUnit = sumConnectorLaborRates(product);
  }
}

function normalizeConnectorDuctDefaults(defaults) {
  normalizeConnectorFittingDefaults(defaults);
  normalizeConnectorProductLabor(defaults);
  const duct = defaults.jointCountDefaults && defaults.jointCountDefaults.duct;
  if (!duct.spiral) duct.spiral = {};
  if (!duct.round) duct.round = {};
  if (!duct.rect) duct.rect = {};
  if (!duct.oval) duct.oval = {};
  if (!duct.spiral.standardLengthFt) duct.spiral.standardLengthFt = 10;
  if (!duct.spiral.jointPolicy) duct.spiral.jointPolicy = 'standard-length-coupling';
  if (!duct.spiral.jointsPerCoupling) duct.spiral.jointsPerCoupling = 2;
  if (duct.round.standardLengthFt == null || duct.round.jointPolicy === 'none') {
    duct.round.standardLengthFt = 5;
    duct.round.jointPolicy = 'standard-length-snaplock';
    duct.round.jointsPerJoint = duct.round.jointsPerJoint || 1;
  }
  if (duct.rect.standardLengthFt == null || duct.rect.jointPolicy === 'deferred-slip-drive') {
    duct.rect.standardLengthFt = 4;
    duct.rect.jointPolicy = 'standard-length-slip-drive';
    duct.rect.jointsPerJoint = duct.rect.jointsPerJoint || 1;
  }
  if (duct.oval.standardLengthFt == null || duct.oval.jointPolicy === 'deferred') {
    duct.oval.standardLengthFt = 10;
    duct.oval.jointPolicy = 'standard-length-oval';
    duct.oval.jointsPerJoint = duct.oval.jointsPerJoint || 1;
  }
  const standards = defaults.standards || {};
  for (const standard of Object.values(standards)) {
    for (const rule of ((standard && standard.rules) || [])) {
      if (rule.id === 'round-spiral-joint-mastic' && Array.isArray(rule.appliesToShapes) && !rule.appliesToShapes.includes('oval')) {
        rule.appliesToShapes.push('oval');
      }
    }
  }
}

export async function loadLaborDefaults() {
  if (_laborLoaded) return;
  try {
    const resp = await fetch('./labor-defaults.json?v=' + Date.now());
    if (!resp.ok) return;
    const lj = await resp.json();
    for (const sec of ['duct','fittings','accessories','equipment']) {
      const data = lj[sec] || {};
      for (const k in data) { if (k !== '_note') LABOR_DEFAULTS[k] = data[k]; }
    }
    if (lj.rates) {
      if (lj.rates.categoryRates) Object.assign(LABOR_RATES, lj.rates.categoryRates);
      if (lj.rates.defaultRate) LABOR_DEFAULT_RATE = lj.rates.defaultRate;
    }
    if (_insulationLoaded) seedInsulationLaborDefaults();
    _laborLoaded = true;
  } catch (e) { console.warn('Could not load labor-defaults.json:', e); }
}

function normalizeStrapHangerSeedDefaults(defaults) {
  const strap = defaults.takeoffDefaults && defaults.takeoffDefaults.strap;
  if (!strap) return;
  if (strap.materialCostPerLf != null) {
    if (!defaults.pricing) defaults.pricing = {};
    defaults.pricing['hanger-strap'] = {
      ...(defaults.pricing['hanger-strap'] || {}),
      materialCostPerLf: strap.materialCostPerLf,
      materialUnit: 'LF',
    };
  }
  if (strap.laborRoughHrsPerLf != null) {
    if (!defaults.labor) defaults.labor = {};
    defaults.labor['hanger-strap'] = {
      ...(defaults.labor['hanger-strap'] || {}),
      rough: strap.laborRoughHrsPerLf,
      stocking: strap.laborStockingHrsPerLf != null ? strap.laborStockingHrsPerLf : 0,
      qc: strap.laborQcHrsPerLf != null ? strap.laborQcHrsPerLf : 0,
      laborUnit: 'LF',
    };
  }
}

export async function loadHangerDefaults() {
  if (_hangersLoaded) return;
  try {
    const resp = await fetch('./hangers-defaults.json?v=' + Date.now());
    if (!resp.ok) return;
    const hj = await resp.json();
    normalizeStrapHangerSeedDefaults(hj);
    HANGER_DEFAULTS._meta = hj._meta || {};
    HANGER_DEFAULTS.types = hj.types || {};
    HANGER_DEFAULTS.pricing = hj.pricing || {};
    HANGER_DEFAULTS.labor = hj.labor || {};
    HANGER_DEFAULTS.takeoffDefaults = hj.takeoffDefaults || {};
    HANGER_DEFAULTS.autoRules = Array.isArray(hj.autoRules) ? hj.autoRules : [];
    HANGER_DEFAULTS.assemblies = hj.assemblies || {};
    for (const key in HANGER_DEFAULTS.labor) {
      LABOR_DEFAULTS[key] = HANGER_DEFAULTS.labor[key];
    }
    _hangersLoaded = true;
  } catch (e) { console.warn('Could not load hangers-defaults.json:', e); }
}

export async function loadTurningVaneDefaults() {
  if (_turningVaneLoaded) return;
  try {
    const resp = await fetch('./turning-vane-defaults.json?v=' + Date.now());
    if (!resp.ok) throw new Error('turning-vane-defaults.json not found');
    const tv = await resp.json();
    TURNING_VANE_DEFAULTS._meta = tv._meta || {};
    TURNING_VANE_DEFAULTS.takeoffDefaults = tv.takeoffDefaults || TURNING_VANE_DEFAULTS.takeoffDefaults;
    TURNING_VANE_DEFAULTS.vaneTypes = { ...TURNING_VANE_TYPE_DEFAULTS, ...(tv.vaneTypes || {}) };
    TURNING_VANE_DEFAULTS.assemblies = { ...TURNING_VANE_ASSEMBLY_DEFAULTS, ...(tv.assemblies || {}) };
    TURNING_VANE_DEFAULTS.pricing = { ...TURNING_VANE_COMPONENT_DEFAULTS, ...(tv.pricing || {}) };
    TURNING_VANE_DEFAULTS.vaneShopDefaults = {
      ...SQWING_VANE_SHOP_DEFAULTS,
      ...(tv.vaneShopDefaults || {}),
    };
    _turningVaneLoaded = true;
  } catch (e) {
    console.warn('Could not load turning-vane-defaults.json:', e);
    TURNING_VANE_DEFAULTS.pricing = { ...TURNING_VANE_COMPONENT_DEFAULTS };
    TURNING_VANE_DEFAULTS.vaneTypes = { ...TURNING_VANE_TYPE_DEFAULTS };
    TURNING_VANE_DEFAULTS.assemblies = { ...TURNING_VANE_ASSEMBLY_DEFAULTS };
    TURNING_VANE_DEFAULTS.vaneShopDefaults = { ...SQWING_VANE_SHOP_DEFAULTS };
    _turningVaneLoaded = true;
  }
}

export async function loadConnectorDefaults() {
  if (_connectorsLoaded) return;
  try {
    const resp = await fetch('./connector-defaults.json?v=' + Date.now());
    if (!resp.ok) return;
    const cj = await resp.json();
    CONNECTOR_DEFAULTS._meta = cj._meta || {};
    CONNECTOR_DEFAULTS.takeoffDefaults = cj.takeoffDefaults || {};
    CONNECTOR_DEFAULTS.products = cj.products || {};
    CONNECTOR_DEFAULTS.jointCountDefaults = cj.jointCountDefaults || { fittings: {}, duct: {} };
    CONNECTOR_DEFAULTS.standards = cj.standards || {};
    CONNECTOR_SEED_DEFAULTS = cloneDefaults(CONNECTOR_DEFAULTS);
    try {
      const saved = localStorage.getItem(CONNECTOR_STORAGE_KEY);
      if (saved) deepMerge(CONNECTOR_DEFAULTS, JSON.parse(saved));
    } catch (e) { console.warn('Could not load connector standards overrides:', e); }
    normalizeConnectorDuctDefaults(CONNECTOR_DEFAULTS);
    _connectorsLoaded = true;
  } catch (e) { console.warn('Could not load connector-defaults.json:', e); }
}

export function saveConnectorDefaultsOverride(patch) {
  deepMerge(CONNECTOR_DEFAULTS, patch || {});
  normalizeConnectorProductLabor(CONNECTOR_DEFAULTS);
  try {
    const existing = JSON.parse(localStorage.getItem(CONNECTOR_STORAGE_KEY) || '{}');
    deepMerge(existing, patch || {});
    localStorage.setItem(CONNECTOR_STORAGE_KEY, JSON.stringify(existing));
  } catch (e) { console.warn('Could not save connector standards overrides:', e); }
}

export function replaceConnectorDefaultsSection(sectionKey, value) {
  CONNECTOR_DEFAULTS[sectionKey] = cloneDefaults(value);
  try {
    const existing = JSON.parse(localStorage.getItem(CONNECTOR_STORAGE_KEY) || '{}');
    existing[sectionKey] = cloneDefaults(value);
    localStorage.setItem(CONNECTOR_STORAGE_KEY, JSON.stringify(existing));
  } catch (e) { console.warn('Could not replace connector standards override:', e); }
}

export function resetConnectorDefaultsOverride() {
  try { localStorage.removeItem(CONNECTOR_STORAGE_KEY); } catch (e) { /* non-critical */ }
}

export function getConnectorDefaultsSnapshot() {
  return cloneDefaults(CONNECTOR_DEFAULTS);
}

export function getConnectorSeedDefaultsSnapshot() {
  return cloneDefaults(CONNECTOR_SEED_DEFAULTS || CONNECTOR_DEFAULTS);
}

function migrateInsulationThicknessCatalog(defaults) {
  if (!defaults || typeof defaults !== 'object') return;
  const wrap = defaults.products && defaults.products['fiberglass-duct-wrap-fsk'];
  if (wrap && wrap.materialCostByThickness && typeof wrap.materialCostByThickness === 'object') {
    const keys = Object.keys(wrap.materialCostByThickness);
    // Only migrate if data uses legacy keys (had "3" key or lacks "0-5" key)
    const isLegacyFormat = keys.includes('3') || (!keys.includes('0-5') && keys.includes('1') && !keys.includes('2'));
    if (isLegacyFormat) {
      const legacyKeyMap = { '1': '0-5', '1-5': '1', '2': '1-5', '3': '2' };
      const old = { ...wrap.materialCostByThickness };
      const next = {};
      for (const [oldKey, newKey] of Object.entries(legacyKeyMap)) {
        if (old[oldKey] != null && next[newKey] == null) next[newKey] = old[oldKey];
      }
      for (const key of Object.keys(old)) {
        if (next[key] == null) next[key] = old[key];
      }
      wrap.materialCostByThickness = next;
    }
  }
  const opts = defaults.thicknessOptions;
  if (Array.isArray(opts) && opts.length) {
    const values = opts.map((o) => parseFloat(o && o.value)).filter(Number.isFinite);
    const looksLegacy = values.includes(3) && !values.includes(0.5);
    if (looksLegacy) {
      defaults.thicknessOptions = [
        { value: 0.5, label: '0.5"' },
        { value: 1, label: '1"' },
        { value: 1.5, label: '1.5"' },
        { value: 2, label: '2"' },
      ];
    }
  }
  const def = parseFloat(defaults.takeoffDefaults && defaults.takeoffDefaults.defaultThicknessIn);
  if (Number.isFinite(def) && Math.abs(def - 3) < 0.01) {
    defaults.takeoffDefaults.defaultThicknessIn = 2;
  }
}

export async function loadInsulationDefaults() {
  if (_insulationLoaded) return;
  try {
    const resp = await fetch('./insulation-defaults.json?v=' + Date.now());
    if (!resp.ok) return;
    const ij = await resp.json();
    INSULATION_DEFAULTS._meta = ij._meta || {};
    INSULATION_DEFAULTS.takeoffDefaults = ij.takeoffDefaults || {};
    INSULATION_DEFAULTS.thicknessOptions = Array.isArray(ij.thicknessOptions) ? ij.thicknessOptions : [];
    INSULATION_DEFAULTS.products = ij.products || {};
    INSULATION_DEFAULTS.standards = ij.standards || {};
    INSULATION_DEFAULTS.examples = ij.examples || {};
    INSULATION_DEFAULTS.previewExamples = ij.previewExamples || {};
    INSULATION_SEED_DEFAULTS = cloneDefaults(INSULATION_DEFAULTS);
    try {
      const saved = localStorage.getItem(INSULATION_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        // Strip material pricing from general overrides — JSON is sole authority for defaults
        if (parsed.products) {
          for (const pKey of Object.keys(parsed.products)) {
            delete parsed.products[pKey].materialCost;
            delete parsed.products[pKey].materialCostByThickness;
            if (Object.keys(parsed.products[pKey]).length === 0) delete parsed.products[pKey];
          }
          if (parsed.products && Object.keys(parsed.products).length === 0) delete parsed.products;
        }
        deepMerge(INSULATION_DEFAULTS, parsed);
      }
    } catch (e) { console.warn('Could not load insulation standards overrides:', e); }
    // Apply explicit user material overrides (separate key, only set when user edits in Price Book)
    try {
      const matOvr = localStorage.getItem('isplan_insulation_material_overrides');
      if (matOvr) {
        const overrides = JSON.parse(matOvr);
        const wrap = INSULATION_DEFAULTS.products && INSULATION_DEFAULTS.products['fiberglass-duct-wrap-fsk'];
        if (wrap && typeof overrides === 'object') {
          if (!wrap.materialCostByThickness) wrap.materialCostByThickness = {};
          for (const [tKey, val] of Object.entries(overrides)) {
            if (val != null) wrap.materialCostByThickness[tKey] = val;
          }
        }
      }
    } catch (e) {}
    seedInsulationLaborDefaults();
    _insulationLoaded = true;
  } catch (e) { console.warn('Could not load insulation-defaults.json:', e); }
}

/** Seed per-perimeter and per-diameter insulation labor keys from the base wrap key. */
export function seedInsulationLaborDefaults() {
  const baseKey = (INSULATION_DEFAULTS.takeoffDefaults && INSULATION_DEFAULTS.takeoffDefaults.priceBookLaborKey)
    || 'insulation-fiberglass-wrap';
  const seed = LABOR_DEFAULTS[baseKey]
    ? { ...LABOR_DEFAULTS[baseKey] }
    : { rough: 0.018, stocking: 0.004 };
  if (!LABOR_DEFAULTS[baseKey]) LABOR_DEFAULTS[baseKey] = { ...seed };
  for (const pc of RECT_PERIM_CLASSES) {
    const k = `${baseKey}-perim-${pc.refPerim}`;
    if (!LABOR_DEFAULTS[k]) LABOR_DEFAULTS[k] = { ...seed };
  }
  for (const dc of INSULATION_ROUND_DIAM_CLASSES) {
    const k = `${baseKey}-dia-${dc.refDia}`;
    if (!LABOR_DEFAULTS[k]) LABOR_DEFAULTS[k] = { ...seed };
  }
}

export function saveInsulationDefaultsOverride(patch) {
  deepMerge(INSULATION_DEFAULTS, patch || {});
  try {
    const existing = JSON.parse(localStorage.getItem(INSULATION_STORAGE_KEY) || '{}');
    deepMerge(existing, patch || {});
    localStorage.setItem(INSULATION_STORAGE_KEY, JSON.stringify(existing));
  } catch (e) { console.warn('Could not save insulation standards overrides:', e); }
}

export function replaceInsulationDefaultsSection(sectionKey, value) {
  INSULATION_DEFAULTS[sectionKey] = cloneDefaults(value);
  try {
    const existing = JSON.parse(localStorage.getItem(INSULATION_STORAGE_KEY) || '{}');
    existing[sectionKey] = cloneDefaults(value);
    localStorage.setItem(INSULATION_STORAGE_KEY, JSON.stringify(existing));
  } catch (e) { console.warn('Could not replace insulation standards override:', e); }
}

export function getInsulationDefaultsSnapshot() {
  return cloneDefaults(INSULATION_DEFAULTS);
}

export function getInsulationSeedDefaultsSnapshot() {
  return cloneDefaults(INSULATION_SEED_DEFAULTS || INSULATION_DEFAULTS);
}

// ── Spiral Saddle Tap pricing (exposed, $/EA by branch×main) ─────────
// Key format: spiral-tap-{main}x{branch} (matches Price Book pair key pattern)
export const SPIRAL_TAP_DEFAULTS = {
  'spiral-tap-8x8':   { '26': 14.51 },  // General Metals
  'spiral-tap-10x6':  { '26': 12.45 },  // General Metals
  'spiral-tap-10x8':  { '26': 8.50 },   // Hercules
  'spiral-tap-10x9':  { '26': 15.08 },  // General Metals
  'spiral-tap-10x10': { '26': 15.47 },  // General Metals
  'spiral-tap-12x8':  { '26': 17.50 },  // Hercules
  'spiral-tap-12x10': { '26': 10.75 },  // Hercules
  'spiral-tap-12x12': { '26': 16.89 },  // General Metals
  'spiral-tap-14x8':  { '26': 14.51 },  // General Metals
  'spiral-tap-14x12': { '26': 13.90 },  // Hercules
  'spiral-tap-16x12': { '26': 16.90 },  // General Metals
  'spiral-tap-16x14': { '26': 15.60 },  // Hercules
  'spiral-tap-18x12': { '26': 16.89 },  // General Metals
  'spiral-tap-18x14': { '26': 22.46 },  // General Metals
  'spiral-tap-20x10': { '26': 15.47 },  // General Metals
  'spiral-tap-20x12': { '26': 16.89 },  // General Metals
  // Rectangular branch saddle taps on spiral main
  'spiral-tap-12x10on12': { '26': 16.89 },  // General Metals
  'spiral-tap-12x10on14': { '26': 16.90 },  // General Metals
};

// ── Snaplock Saddle Tap pricing (unexposed, $/EA by branch×main) ─────
// Most have no vendor pricing yet — placeholders for manual entry
export const SNAPLOCK_TAP_DEFAULTS = {
  'snaplock-tap-10x6':  {},  // no pricing
  'snaplock-tap-8x8':   {},  // no pricing
  'snaplock-tap-10x8':  { '26': 17.50 },  // Hercules
  'snaplock-tap-12x8':  { '26': 13.93 },  // General Metals
  'snaplock-tap-14x8':  {},  // no pricing
  'snaplock-tap-10x9':  {},  // no pricing
  'snaplock-tap-10x10': {},  // no pricing
  'snaplock-tap-12x10': {},  // no pricing
  'snaplock-tap-20x10': {},  // no pricing
  'snaplock-tap-12x12': {},  // no pricing
  'snaplock-tap-14x12': {},  // no pricing
  'snaplock-tap-16x12': {},  // no pricing
  'snaplock-tap-18x12': {},  // no pricing
  'snaplock-tap-20x12': {},  // no pricing
  'snaplock-tap-16x14': {},  // no pricing
  'snaplock-tap-18x14': {},  // no pricing
  // Rectangular branch
  'snaplock-tap-12x10on12': {},  // no pricing
  'snaplock-tap-12x10on14': {},  // no pricing
};

// ── Rectangular duct shop overhead defaults ($/LF by perimeter class) ──
// Shop fab $/LF by outer-perimeter class. Material total = shell (auto) + liner + shop.
// Defaults match Price Book targets: p36/p96 anchors; mid classes interpolated on ref perim.
export const RECT_DUCT_SHOP_DEFAULTS = {
  36:  12.46,   // ≤36″  (target total $17.25/LF @ 26ga + 1.5″ liner)
  48:  12.52,   // 37–48″ (interp 36→96)
  60:  12.58,   // 49–60″
  72:  12.64,   // 61–72″
  96:  12.76,   // 73–96″ (target total $23.25/LF)
  120: 12.73,   // 97–120″ (interp 96→168)
  144: 12.69,   // 121–144″
  168: 12.66,   // 145–168″ (target total $35.00/LF)
};

// ── Rect 45° Elbow shop overhead defaults ($/EA by min-width class) ──
// From Immad: Small=$40, Med=$57.50 (interpolated), Large=$75
// Shop OH = total - SA metal - SA liner (floor at $0)
export const RECT_45EL_SHOP_DEFAULTS = {
  6:  37.75,
  8:  35.99,
  10: 38.24,
  12: 39.73,   // 24x12 → $4.61 metal + $4.41 liner + $39.73 shop = $48.75
  16: 42.14,
  20: 39.12,
  24: 34.44,
  30: 26.16,
};

import { computeSquareThroatVaneCount } from './turning-vane-rules.js';
import { TURNING_VANE_DEFAULTS } from './price-defaults.js';

const INV_SQRT2 = 1 / Math.SQRT2;

/**
 * One SMACNA-style vane tick: a short curved stroke centered on the turn diagonal
 * (inner throat → outer corner), bowed toward the turn center (0,0).
 */
function strokeShortVaneArcOnDiagonal(ctx, half, t, numVanes, chamberW) {
  const cx = -half + 2 * t * half;
  const cy = half - 2 * t * half;

  // Perpendicular to diagonal (1,-1); ticks sit on the diagonal, not span wall-to-wall.
  const perpX = INV_SQRT2;
  const perpY = INV_SQRT2;

  const diagLen = chamberW * Math.SQRT2;
  const spacing = diagLen / (numVanes + 1);
  const halfArc = Math.max(1.5, Math.min(chamberW * 0.09, spacing * 0.4));

  const sx = cx - perpX * halfArc;
  const sy = cy - perpY * halfArc;
  const ex = cx + perpX * halfArc;
  const ey = cy + perpY * halfArc;

  const bow = 0.38;
  const mx = (sx + ex) / 2;
  const my = (sy + ey) / 2;
  const qx = mx + (0 - mx) * bow;
  const qy = my + (0 - my) * bow;

  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.quadraticCurveTo(qx, qy, ex, ey);
  ctx.stroke();
}

/**
 * SMACNA-style curved turning vanes — plan view (entry left, exit down).
 * Local coords: inner throat (-half, +half), outer turn (+half, -half), diagonal through (0,0).
 */
export function drawSqwingTurningVanes(ctx, opts = {}) {
  const {
    planW,
    planWi,
    planWidthIn,
    inchesToPx,
    turningVaneDefaults = TURNING_VANE_DEFAULTS,
    globalAlpha = 0.85,
    lineWidth: lineWidthOverride,
  } = opts;

  if (!ctx || !planW || planW <= 0) return;

  const chamberW = planWi != null && planWi > 0 && planWi < planW ? planWi : planW;
  const half = chamberW / 2;
  if (half <= 0) return;

  let widthIn = planWidthIn;
  if (!(widthIn > 0) && inchesToPx && inchesToPx(1) > 0) {
    widthIn = chamberW / inchesToPx(1);
  }
  if (!(widthIn > 0)) return;

  const numVanes = computeSquareThroatVaneCount(widthIn, null, turningVaneDefaults);
  if (numVanes <= 0) return;

  ctx.save();
  ctx.globalAlpha = globalAlpha;
  ctx.lineWidth = lineWidthOverride != null ? lineWidthOverride : Math.max(0.75, chamberW * 0.018);
  ctx.setLineDash([]);
  ctx.lineCap = 'round';

  ctx.beginPath();
  ctx.rect(-half, -half, chamberW, chamberW);
  ctx.clip();

  for (let i = 1; i <= numVanes; i++) {
    const t = i / (numVanes + 1);
    strokeShortVaneArcOnDiagonal(ctx, half, t, numVanes, chamberW);
  }

  ctx.restore();
}

/**
 * Stack elevation preview — same discrete diagonal vane ticks in the square turn region.
 */
export function drawSqwingTurningVanesStack(ctx, dims, turningVaneDefaults = TURNING_VANE_DEFAULTS) {
  if (!ctx || !dims) return;
  const hw = dims.mainW / 2;
  const hh = dims.mainH / 2;
  if (hw <= 0 || hh <= 0) return;

  const chamberW = Math.min(dims.mainW, dims.mainH);
  const half = chamberW / 2;
  const vaneCount = computeSquareThroatVaneCount(dims.mainW, null, turningVaneDefaults);
  if (vaneCount <= 0) return;

  ctx.save();
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = Math.max(0.75, dims.mainW * 0.018);
  ctx.setLineDash([]);
  ctx.lineCap = 'round';

  ctx.beginPath();
  ctx.rect(-half, -half, chamberW, chamberW);
  ctx.clip();

  for (let i = 1; i <= vaneCount; i++) {
    const t = i / (vaneCount + 1);
    strokeShortVaneArcOnDiagonal(ctx, half, t, vaneCount, chamberW);
  }

  ctx.restore();
}

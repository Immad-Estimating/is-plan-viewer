import { HANGER_DEFAULTS, TURNING_VANE_DEFAULTS, pipeSizeKeyToInches } from './price-defaults.js';
import { drawSqwingTurningVanes } from './sqwing-vane-graphics.js';
import {
  resolveRectDuctDimensionSet,
  getCanvasDuctSizeLabel,
  resolveRectFittingCanvasSizes,
  formatRectDims,
  shouldDrawFittingLinerOnCanvas,
  getSquareWingPlanWidthPx,
  getSquareWingPlanWidthInches,
  resolveRectElbowLinerArcRadii,
  resolveElbowCanvasGeom,
} from './duct-dims.js';

export function installTakeoffRenderer(ctx = {}) {
  const {
    mCtx,
    getScaleForPage,
    getPxPerRealFoot,
    getCurrentPage = function() { return 1; },
    getBaseScale = function() { return 1; },
    getAutoHangerMarkers = function() { return []; },
    getHangerLabel = function(key) { return key; },
    getSelectedHangerMeasId = function() { return null; },
    isMeasMultiSelected = function() { return false; },
    getAnnoSettings = function() { return { annoSize: 14, annoTextOpacity: 1, annoFillOpacity: 0.9 }; },
    inchesToPx,
    parseDimension,
    getFittingShape,
    getFittingBoundingRadius,
    getFittingNames = function() { return {}; },
    getFittingExternalInsulation = function() { return { enabled: false }; },
    getDuctExternalInsulation = function(duct) { return duct && duct.externalInsulation ? duct.externalInsulation : { enabled: false }; },
    getDimensionView = function() { return 'internal'; },
  } = ctx;

  // --- SMACNA elbow helper functions ---
  function getDuctHalfWidthPx(duct) {
    const diam = parseFloat(duct.dims) || 14;
    // For rect/oval WxH, use the larger dimension
    let D = diam;
    if (duct.dims && duct.dims.includes('x')) {
      const parts = duct.dims.split('x').map(Number);
      D = Math.max(parts[0] || 14, parts[1] || 14);
    }
    const scale = getScaleForPage(getCurrentPage());
    if (scale) {
      const pxPerFoot = getPxPerRealFoot(scale);
      if (pxPerFoot) return (D / 12) * pxPerFoot / 2;
    }
    // Fallback: proportional visual size matching spiral duct code
    return Math.max(4, Math.min(30, D * 0.7)) * (getBaseScale() / 2);
  }

  function getRectDuctHalfWidthsPx(duct) {
    const dimSet = resolveRectDuctDimensionSet(duct, duct.liner > 0);
    if (!dimSet || !dimSet.hasLiner) {
      return { outerHalfPx: getDuctHalfWidthPx(duct), innerHalfPx: null };
    }
    return {
      outerHalfPx: getDuctHalfWidthPx({ ...duct, dims: dimSet.trueStr }),
      innerHalfPx: getDuctHalfWidthPx({ ...duct, dims: dimSet.internalStr }),
    };
  }

  // Line-line intersection: p1 + t*d1 = p2 + s*d2. Returns intersection point or null if parallel.
  function lineLineIntersect(p1, d1, p2, d2) {
    const denom = d1.x * d2.y - d1.y * d2.x;
    if (Math.abs(denom) < 0.0001) return null;
    const t = ((p2.x - p1.x) * d2.y - (p2.y - p1.y) * d2.x) / denom;
    return { x: p1.x + d1.x * t, y: p1.y + d1.y * t };
  }

  function wallPathPoint(path, index) {
    const cmd = path[index];
    return { x: cmd.x, y: cmd.y };
  }

  function appendWallPath(ctx, path) {
    for (const cmd of path) {
      if (cmd.type === 'M') ctx.moveTo(cmd.x, cmd.y);
      else if (cmd.type === 'L') ctx.lineTo(cmd.x, cmd.y);
      else if (cmd.type === 'Q') ctx.quadraticCurveTo(cmd.cpx, cmd.cpy, cmd.x, cmd.y);
    }
  }

  function appendWallPathReversed(ctx, path) {
    for (let i = path.length - 1; i >= 0; i--) {
      const cmd = path[i];
      if (cmd.type === 'Q') {
        const prev = i > 0 ? wallPathPoint(path, i - 1) : null;
        if (prev) ctx.quadraticCurveTo(cmd.cpx, cmd.cpy, prev.x, prev.y);
      } else if (i > 0) {
        ctx.lineTo(wallPathPoint(path, i - 1).x, wallPathPoint(path, i - 1).y);
      }
    }
  }

  /** Fill insulation tint inside the duct envelope (between wall paths), not as an outward stroke. */
  function fillExternalInsulation(leftPath, rightPath, externalIns) {
    const lastL = wallPathPoint(leftPath, leftPath.length - 1);
    const lastR = wallPathPoint(rightPath, rightPath.length - 1);
    mCtx.save();
    mCtx.globalCompositeOperation = 'destination-over';
    mCtx.fillStyle = externalIns.displayColor || 'rgba(116,192,252,1)';
    mCtx.globalAlpha = externalIns.opacity != null ? externalIns.opacity : 0.22;
    mCtx.beginPath();
    appendWallPath(mCtx, leftPath);
    mCtx.lineTo(lastR.x, lastR.y);
    appendWallPathReversed(mCtx, rightPath);
    mCtx.closePath();
    mCtx.fill();
    mCtx.restore();
  }
  
  // Unified duct wall rendering: traces both wall paths as one continuous shape with bezier turns
  function drawFlexDuctRun(points, duct, color) {
    if (points.length < 2) return;
    const halfW = getDuctHalfWidthPx(duct);
    const isBlack = !duct.flexColor || duct.flexColor === 'black';
    const fillColor = isBlack ? 'rgba(50,50,50,0.25)' : 'rgba(180,180,180,0.2)';
    const wallColor = color;
  
    // Step 1: Build smooth catmull-rom spline through user points
    // Sample the spline densely for smooth curve rendering
    function catmullRom(p0, p1, p2, p3, t) {
      const t2 = t * t, t3 = t2 * t;
      return {
        x: 0.5 * ((2*p1.x) + (-p0.x+p2.x)*t + (2*p0.x-5*p1.x+4*p2.x-p3.x)*t2 + (-p0.x+3*p1.x-3*p2.x+p3.x)*t3),
        y: 0.5 * ((2*p1.y) + (-p0.y+p2.y)*t + (2*p0.y-5*p1.y+4*p2.y-p3.y)*t2 + (-p0.y+3*p1.y-3*p2.y+p3.y)*t3)
      };
    }
  
    // Pad endpoints for catmull-rom (duplicate first/last)
    const pts = [points[0], ...points, points[points.length - 1]];
    const spline = [];
    const samplesPerSeg = 20;
    for (let i = 0; i < pts.length - 3; i++) {
      for (let s = 0; s <= samplesPerSeg; s++) {
        if (i > 0 && s === 0) continue; // avoid duplicate joints
        spline.push(catmullRom(pts[i], pts[i+1], pts[i+2], pts[i+3], s / samplesPerSeg));
      }
    }
    if (spline.length < 2) return;
  
    // Step 2: Compute cumulative arc lengths along spline
    const arcLen = [0];
    for (let i = 1; i < spline.length; i++) {
      const dx = spline[i].x - spline[i-1].x;
      const dy = spline[i].y - spline[i-1].y;
      arcLen.push(arcLen[i-1] + Math.sqrt(dx*dx + dy*dy));
    }
    const totalLen = arcLen[arcLen.length - 1];
    if (totalLen < 1) return;
  
    // Step 3: Compute normals at each spline point
    const normals = [];
    for (let i = 0; i < spline.length; i++) {
      let dx, dy;
      if (i === 0) { dx = spline[1].x - spline[0].x; dy = spline[1].y - spline[0].y; }
      else if (i === spline.length - 1) { dx = spline[i].x - spline[i-1].x; dy = spline[i].y - spline[i-1].y; }
      else { dx = spline[i+1].x - spline[i-1].x; dy = spline[i+1].y - spline[i-1].y; }
      const len = Math.sqrt(dx*dx + dy*dy) || 1;
      normals.push({ x: -dy/len, y: dx/len });
    }
  
    // Step 4: Build corrugated walls
    // Corrugation: sinusoidal offset added to the base halfW
    // Frequency scales with duct size for consistent visual
    const corrugationWavelength = halfW * 1.8; // px per wave cycle
    const corrugationAmplitude = halfW * 0.18; // ripple depth
    const leftWall = [];
    const rightWall = [];
    for (let i = 0; i < spline.length; i++) {
      const ripple = Math.sin((arcLen[i] / corrugationWavelength) * Math.PI * 2) * corrugationAmplitude;
      const offset = halfW + ripple;
      leftWall.push({ x: spline[i].x + normals[i].x * offset, y: spline[i].y + normals[i].y * offset });
      rightWall.push({ x: spline[i].x - normals[i].x * offset, y: spline[i].y - normals[i].y * offset });
    }
  
    // Step 5: Render
    mCtx.save();
  
    // Fill area between walls (semi-transparent)
    mCtx.beginPath();
    mCtx.moveTo(leftWall[0].x, leftWall[0].y);
    for (let i = 1; i < leftWall.length; i++) mCtx.lineTo(leftWall[i].x, leftWall[i].y);
    // Connect to right wall (reversed)
    for (let i = rightWall.length - 1; i >= 0; i--) mCtx.lineTo(rightWall[i].x, rightWall[i].y);
    mCtx.closePath();
    mCtx.fillStyle = fillColor;
    mCtx.fill();
  
    // Draw corrugated walls
    mCtx.strokeStyle = wallColor;
    mCtx.lineWidth = 2;
    mCtx.globalAlpha = 0.9;
    mCtx.beginPath();
    mCtx.moveTo(leftWall[0].x, leftWall[0].y);
    for (let i = 1; i < leftWall.length; i++) mCtx.lineTo(leftWall[i].x, leftWall[i].y);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(rightWall[0].x, rightWall[0].y);
    for (let i = 1; i < rightWall.length; i++) mCtx.lineTo(rightWall[i].x, rightWall[i].y);
    mCtx.stroke();
  
    // Step 6: Internal corrugation ribs (cross lines for accordion texture)
    mCtx.lineWidth = 1;
    mCtx.globalAlpha = 0.35;
    const ribSpacing = corrugationWavelength * 0.5;
    let nextRib = ribSpacing;
    for (let i = 1; i < spline.length; i++) {
      if (arcLen[i] >= nextRib) {
        mCtx.beginPath();
        mCtx.moveTo(leftWall[i].x, leftWall[i].y);
        mCtx.lineTo(rightWall[i].x, rightWall[i].y);
        mCtx.stroke();
        nextRib += ribSpacing;
      }
    }
  
    // End caps
    mCtx.lineWidth = 2;
    mCtx.globalAlpha = 0.9;
    mCtx.beginPath();
    mCtx.moveTo(leftWall[0].x, leftWall[0].y);
    mCtx.lineTo(rightWall[0].x, rightWall[0].y);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(leftWall[leftWall.length-1].x, leftWall[leftWall.length-1].y);
    mCtx.lineTo(rightWall[rightWall.length-1].x, rightWall[rightWall.length-1].y);
    mCtx.stroke();
  
    // Dashed centerline (subtle)
    mCtx.lineWidth = 1;
    mCtx.globalAlpha = 0.2;
    mCtx.setLineDash([4, 6]);
    mCtx.beginPath();
    mCtx.moveTo(spline[0].x, spline[0].y);
    for (let i = 1; i < spline.length; i++) mCtx.lineTo(spline[i].x, spline[i].y);
    mCtx.stroke();
    mCtx.setLineDash([]);
  
    // Step 7: Drop-to-diffuser endpoint symbol (⊗ circle-with-X)
    const dropIn = duct.dropInches || 0;
    if (dropIn > 0) {
      // Symbol at the LAST point of the flex run, sized to duct diameter at drawing scale
      const endPt = spline[spline.length - 1];
      const symbolR = halfW; // radius = half the duct diameter at scale
      const symColor = isBlack ? 'rgba(80,80,80,0.9)' : 'rgba(190,190,190,0.9)';
  
      // Outer circle — dashed outline
      mCtx.globalAlpha = 0.85;
      mCtx.strokeStyle = wallColor;
      mCtx.lineWidth = 2;
      mCtx.setLineDash([4, 3]);
      mCtx.beginPath();
      mCtx.arc(endPt.x, endPt.y, symbolR, 0, Math.PI * 2);
      mCtx.stroke();
      mCtx.setLineDash([]);
  
      // Fill circle
      mCtx.fillStyle = isBlack ? 'rgba(40,40,40,0.3)' : 'rgba(200,200,200,0.25)';
      mCtx.fill();
  
      // X cross lines through full diameter
      mCtx.globalAlpha = 0.7;
      mCtx.lineWidth = 1.8;
      mCtx.strokeStyle = wallColor;
      const xOff = symbolR * 0.707; // cos(45°)
      mCtx.beginPath();
      mCtx.moveTo(endPt.x - xOff, endPt.y - xOff);
      mCtx.lineTo(endPt.x + xOff, endPt.y + xOff);
      mCtx.stroke();
      mCtx.beginPath();
      mCtx.moveTo(endPt.x + xOff, endPt.y - xOff);
      mCtx.lineTo(endPt.x - xOff, endPt.y + xOff);
      mCtx.stroke();
  
      // Drop distance label
      mCtx.globalAlpha = 1.0;
      const labelFontSize = Math.max(10, Math.min(16, halfW * 0.8));
      mCtx.font = `bold ${labelFontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
      const dropLabel = '\u2193 ' + dropIn + '"';
      const tw = mCtx.measureText(dropLabel).width;
      const lx = endPt.x + symbolR + 6;
      const ly = endPt.y + labelFontSize * 0.35;
      // Label background
      mCtx.fillStyle = 'rgba(22,33,62,0.85)';
      mCtx.fillRect(lx - 3, ly - labelFontSize + 1, tw + 6, labelFontSize + 4);
      // Label text
      mCtx.fillStyle = wallColor;
      mCtx.fillText(dropLabel, lx, ly);
    }
  
    mCtx.restore();
  }
  
  /** Pipe OD in inches from pipe record. */
  function getPipeDiameterIn(pipe) {
    if (!pipe) return 0.75;
    if (pipe.diameterIn != null && pipe.diameterIn > 0) return Number(pipe.diameterIn);
    const fromKey = pipeSizeKeyToInches(pipe.sizeKey);
    return fromKey > 0 ? fromKey : 0.75;
  }

  /** Half of pipe OD in PDF pixels at current page scale (same approach as duct). */
  function getPipeHalfWidthPx(pipe) {
    const D = getPipeDiameterIn(pipe);
    const scale = getScaleForPage(getCurrentPage());
    if (scale) {
      const pxPerFoot = getPxPerRealFoot(scale);
      if (pxPerFoot) return (D / 12) * pxPerFoot / 2;
    }
    // Fallback when unscaled: keep small pipes readable
    return Math.max(2.5, Math.min(18, D * 10)) * (getBaseScale() / 2);
  }

  function pipeFillStyle(pipe, color) {
    const mat = pipe && pipe.material ? String(pipe.material).toLowerCase() : '';
    if (mat === 'copper' || mat === 'copper-soft' || mat === 'copper-hard') return 'rgba(255, 180, 50, 0.32)';
    if (mat === 'cpvc') return 'rgba(100, 180, 255, 0.28)';
    if (mat === 'abs') return 'rgba(180, 140, 90, 0.28)';
    if (mat === 'pvc') return 'rgba(32, 201, 151, 0.28)';
    // Selection / override color tint
    if (color === '#e94560') return 'rgba(233, 69, 96, 0.22)';
    return 'rgba(32, 201, 151, 0.28)';
  }

  // ============================================================
  // PIPE RUN BODY — constant-OD walls only (elbows are pageFittings)
  // ============================================================

  function drawPipeRun(points, pipe, _fittings, color, isDashed) {
    if (!points || points.length < 2) return;
    // Keep sizes proportional: floor scales with diameter (never collapse 3/4" == 1-1/2").
    const rawHalf = getPipeHalfWidthPx(pipe);
    const D = getPipeDiameterIn(pipe);
    const halfW = Math.max(rawHalf, D * 1.35, 0.55);
    const stroke = color || '#20c997';
    const od = halfW * 2;

    const segs = [];
    for (let i = 0; i < points.length - 1; i++) {
      const dx = points[i + 1].x - points[i].x;
      const dy = points[i + 1].y - points[i].y;
      const len = Math.sqrt(dx * dx + dy * dy) || 1;
      segs.push({ ux: dx / len, uy: dy / len, nx: -dy / len, ny: dx / len, len });
    }

    const leftPath = [];
    const rightPath = [];
    const s0 = segs[0];
    leftPath.push({ type: 'M', x: points[0].x + s0.nx * halfW, y: points[0].y + s0.ny * halfW });
    rightPath.push({ type: 'M', x: points[0].x - s0.nx * halfW, y: points[0].y - s0.ny * halfW });

    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      const endL = { x: points[i + 1].x + seg.nx * halfW, y: points[i + 1].y + seg.ny * halfW };
      const endR = { x: points[i + 1].x - seg.nx * halfW, y: points[i + 1].y - seg.ny * halfW };
      leftPath.push({ type: 'L', x: endL.x, y: endL.y });
      rightPath.push({ type: 'L', x: endR.x, y: endR.y });
      if (i < segs.length - 1) {
        const nextSeg = segs[i + 1];
        const outL = { x: points[i + 1].x + nextSeg.nx * halfW, y: points[i + 1].y + nextSeg.ny * halfW };
        const outR = { x: points[i + 1].x - nextSeg.nx * halfW, y: points[i + 1].y - nextSeg.ny * halfW };
        const cpL = lineLineIntersect(endL, { x: seg.ux, y: seg.uy }, outL, { x: -nextSeg.ux, y: -nextSeg.uy });
        const cpR = lineLineIntersect(endR, { x: seg.ux, y: seg.uy }, outR, { x: -nextSeg.ux, y: -nextSeg.uy });
        if (cpL) leftPath.push({ type: 'Q', cpx: cpL.x, cpy: cpL.y, x: outL.x, y: outL.y });
        else leftPath.push({ type: 'L', x: outL.x, y: outL.y });
        if (cpR) rightPath.push({ type: 'Q', cpx: cpR.x, cpy: cpR.y, x: outR.x, y: outR.y });
        else rightPath.push({ type: 'L', x: outR.x, y: outR.y });
      }
    }

    function strokeWallPath(path) {
      mCtx.beginPath();
      for (const cmd of path) {
        if (cmd.type === 'M') mCtx.moveTo(cmd.x, cmd.y);
        else if (cmd.type === 'L') mCtx.lineTo(cmd.x, cmd.y);
        else if (cmd.type === 'Q') mCtx.quadraticCurveTo(cmd.cpx, cmd.cpy, cmd.x, cmd.y);
      }
      mCtx.stroke();
    }

    mCtx.save();
    if (isDashed) mCtx.setLineDash([8, 4]);
    else mCtx.setLineDash([]);

    mCtx.strokeStyle = stroke;
    mCtx.lineCap = 'butt';
    mCtx.lineJoin = 'round';
    mCtx.fillStyle = pipeFillStyle(pipe, stroke);

    // Body fill via thick centerline
    mCtx.globalAlpha = 0.3;
    mCtx.lineWidth = od;
    mCtx.beginPath();
    mCtx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) mCtx.lineTo(points[i].x, points[i].y);
    mCtx.stroke();

    mCtx.globalAlpha = 1;
    mCtx.lineWidth = Math.max(1.1, Math.min(2.5, halfW * 0.35));
    strokeWallPath(leftPath);
    strokeWallPath(rightPath);

    // End caps — open ends only (cap/plug/fixture markers drawn as fittings)
    const terms = (pipe && pipe.terminations) || null;
    const startOpen = !terms || !terms.start || terms.start.kind === 'open';
    const endOpen = !terms || !terms.end || terms.end.kind === 'open';
    mCtx.lineWidth = Math.max(1.1, halfW * 0.3);
    if (startOpen) {
      mCtx.beginPath();
      mCtx.moveTo(points[0].x + s0.nx * halfW, points[0].y + s0.ny * halfW);
      mCtx.lineTo(points[0].x - s0.nx * halfW, points[0].y - s0.ny * halfW);
      mCtx.stroke();
      mCtx.beginPath();
      mCtx.arc(points[0].x, points[0].y, halfW, 0, Math.PI * 2);
      mCtx.stroke();
    }
    const sN = segs[segs.length - 1];
    const pN = points[points.length - 1];
    if (endOpen) {
      mCtx.beginPath();
      mCtx.moveTo(pN.x + sN.nx * halfW, pN.y + sN.ny * halfW);
      mCtx.lineTo(pN.x - sN.nx * halfW, pN.y - sN.ny * halfW);
      mCtx.stroke();
      mCtx.beginPath();
      mCtx.arc(pN.x, pN.y, halfW, 0, Math.PI * 2);
      mCtx.stroke();
    }

    mCtx.setLineDash([]);
    mCtx.restore();
  }

  function drawDuctRun(points, duct, color) {
    if (points.length < 2) return;
    // Route flex duct to dedicated renderer
    if (duct.type === 'flex') { drawFlexDuctRun(points, duct, color); return; }
    let halfW = getDuctHalfWidthPx(duct);
    let innerHalfW = null;
    if (duct.type === 'rect' && duct.liner > 0) {
      const hw = getRectDuctHalfWidthsPx(duct);
      halfW = hw.outerHalfPx;
      innerHalfW = hw.innerHalfPx;
    }
    const isSpiral = duct.type === 'spiral';
  
    // Step 1: Compute direction and perpendicular for each segment
    const segs = [];
    for (let i = 0; i < points.length - 1; i++) {
      const dx = points[i+1].x - points[i].x;
      const dy = points[i+1].y - points[i].y;
      const len = Math.sqrt(dx*dx + dy*dy) || 1;
      const ux = dx / len, uy = dy / len;
      segs.push({ ux, uy, nx: -uy, ny: ux, len });
    }
  
    // Step 2: Build left and right wall paths with bezier curves at turns
    // Each path element: { type: 'M'|'L'|'Q', ... }
    const leftPath = [];
    const rightPath = [];
  
    // Start points
    const s0 = segs[0];
    const p0L = { x: points[0].x + s0.nx * halfW, y: points[0].y + s0.ny * halfW };
    const p0R = { x: points[0].x - s0.nx * halfW, y: points[0].y - s0.ny * halfW };
    leftPath.push({ type: 'M', x: p0L.x, y: p0L.y });
    rightPath.push({ type: 'M', x: p0R.x, y: p0R.y });
  
    // Track segment start/end wall positions for spiral seams
    const segWalls = []; // per segment: { startL, startR, endL, endR }
  
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      // End of this segment (wall positions at points[i+1])
      const endL = { x: points[i+1].x + seg.nx * halfW, y: points[i+1].y + seg.ny * halfW };
      const endR = { x: points[i+1].x - seg.nx * halfW, y: points[i+1].y - seg.ny * halfW };
  
      // Start of this segment (wall positions at points[i])
      const startL = { x: points[i].x + seg.nx * halfW, y: points[i].y + seg.ny * halfW };
      const startR = { x: points[i].x - seg.nx * halfW, y: points[i].y - seg.ny * halfW };
      segWalls.push({ startL, startR, endL, endR });
  
      // Add straight line to end of segment
      leftPath.push({ type: 'L', x: endL.x, y: endL.y });
      rightPath.push({ type: 'L', x: endR.x, y: endR.y });
  
      // If there's a next segment, add bezier curve at the turn
      if (i < segs.length - 1) {
        const nextSeg = segs[i+1];
        // Outgoing wall start at points[i+1]
        const outL = { x: points[i+1].x + nextSeg.nx * halfW, y: points[i+1].y + nextSeg.ny * halfW };
        const outR = { x: points[i+1].x - nextSeg.nx * halfW, y: points[i+1].y - nextSeg.ny * halfW };
  
        // Control point: intersection of extended incoming wall line and extended outgoing wall line
        const cpL = lineLineIntersect(
          endL, { x: seg.ux, y: seg.uy },
          outL, { x: -nextSeg.ux, y: -nextSeg.uy }
        );
        const cpR = lineLineIntersect(
          endR, { x: seg.ux, y: seg.uy },
          outR, { x: -nextSeg.ux, y: -nextSeg.uy }
        );
  
        if (cpL) {
          leftPath.push({ type: 'Q', cpx: cpL.x, cpy: cpL.y, x: outL.x, y: outL.y });
        } else {
          leftPath.push({ type: 'L', x: outL.x, y: outL.y });
        }
        if (cpR) {
          rightPath.push({ type: 'Q', cpx: cpR.x, cpy: cpR.y, x: outR.x, y: outR.y });
        } else {
          rightPath.push({ type: 'L', x: outR.x, y: outR.y });
        }
      }
    }
  
    // Step 3: Render wall paths
    mCtx.save();
    const externalIns = getDuctExternalInsulation(duct);
    if (externalIns.enabled) {
      fillExternalInsulation(leftPath, rightPath, externalIns);
    }
    mCtx.strokeStyle = color;
    mCtx.lineWidth = 2.5;
    mCtx.setLineDash([]);
    mCtx.globalAlpha = 1.0;
  
    function renderPath(path) {
      mCtx.beginPath();
      for (const cmd of path) {
        if (cmd.type === 'M') mCtx.moveTo(cmd.x, cmd.y);
        else if (cmd.type === 'L') mCtx.lineTo(cmd.x, cmd.y);
        else if (cmd.type === 'Q') mCtx.quadraticCurveTo(cmd.cpx, cmd.cpy, cmd.x, cmd.y);
      }
      mCtx.stroke();
    }
  
    renderPath(leftPath);
    renderPath(rightPath);
  
    // End caps
    const firstL = leftPath[0], firstR = rightPath[0];
    mCtx.beginPath();
    mCtx.moveTo(firstL.x, firstL.y);
    mCtx.lineTo(firstR.x, firstR.y);
    mCtx.stroke();
  
    const lastL = leftPath[leftPath.length - 1];
    const lastR = rightPath[rightPath.length - 1];
    mCtx.beginPath();
    mCtx.moveTo(lastL.x, lastL.y);
    mCtx.lineTo(lastR.x, lastR.y);
    mCtx.stroke();
  
    // Step 4: Spiral seam lines (only on straight segments)
    if (isSpiral) {
      mCtx.lineWidth = 1.5;
      mCtx.globalAlpha = 0.8;
      for (let i = 0; i < segs.length; i++) {
        const seg = segs[i];
        const sw = segWalls[i];
        const pitch = halfW * 2.5;
        const numSeams = Math.floor(seg.len / pitch);
        for (let s = 1; s <= numSeams; s++) {
          const t1 = (s - 0.5) / (numSeams + 1);
          const t2 = (s + 0.5) / (numSeams + 1);
          const x1 = sw.startL.x + (sw.endL.x - sw.startL.x) * t1;
          const y1 = sw.startL.y + (sw.endL.y - sw.startL.y) * t1;
          const x2 = sw.startR.x + (sw.endR.x - sw.startR.x) * t2;
          const y2 = sw.startR.y + (sw.endR.y - sw.startR.y) * t2;
          mCtx.beginPath();
          mCtx.moveTo(x1, y1);
          mCtx.lineTo(x2, y2);
          mCtx.stroke();
        }
      }
      mCtx.globalAlpha = 1.0;
    }
  
    // Step 5: Internal liner for rectangular duct (outer = true size, inner = plan size)
    const linerInches = (duct.liner && duct.type === 'rect') ? duct.liner : 0;
    if (linerInches > 0 && innerHalfW != null && innerHalfW > 1) {
          const linerPx = Math.max(1, halfW - innerHalfW);
          // Build inner wall paths (same logic as outer but with reduced offset)
          const innerLeftPath = [];
          const innerRightPath = [];
          const s0i = segs[0];
          innerLeftPath.push({ type: 'M', x: points[0].x + s0i.nx * innerHalfW, y: points[0].y + s0i.ny * innerHalfW });
          innerRightPath.push({ type: 'M', x: points[0].x - s0i.nx * innerHalfW, y: points[0].y - s0i.ny * innerHalfW });
  
          for (let i = 0; i < segs.length; i++) {
            const seg = segs[i];
            const endLi = { x: points[i+1].x + seg.nx * innerHalfW, y: points[i+1].y + seg.ny * innerHalfW };
            const endRi = { x: points[i+1].x - seg.nx * innerHalfW, y: points[i+1].y - seg.ny * innerHalfW };
            innerLeftPath.push({ type: 'L', x: endLi.x, y: endLi.y });
            innerRightPath.push({ type: 'L', x: endRi.x, y: endRi.y });
            if (i < segs.length - 1) {
              const ns = segs[i+1];
              const outLi = { x: points[i+1].x + ns.nx * innerHalfW, y: points[i+1].y + ns.ny * innerHalfW };
              const outRi = { x: points[i+1].x - ns.nx * innerHalfW, y: points[i+1].y - ns.ny * innerHalfW };
              const cpLi = lineLineIntersect(endLi, {x:seg.ux,y:seg.uy}, outLi, {x:-ns.ux,y:-ns.uy});
              const cpRi = lineLineIntersect(endRi, {x:seg.ux,y:seg.uy}, outRi, {x:-ns.ux,y:-ns.uy});
              innerLeftPath.push(cpLi ? { type:'Q', cpx:cpLi.x, cpy:cpLi.y, x:outLi.x, y:outLi.y } : { type:'L', x:outLi.x, y:outLi.y });
              innerRightPath.push(cpRi ? { type:'Q', cpx:cpRi.x, cpy:cpRi.y, x:outRi.x, y:outRi.y } : { type:'L', x:outRi.x, y:outRi.y });
            }
          }
  
          // Draw inner walls (thinner line)
          mCtx.lineWidth = 1.5;
          mCtx.globalAlpha = 0.9;
          renderPath(innerLeftPath);
          renderPath(innerRightPath);
  
          // Inner end caps
          const fiL = innerLeftPath[0], fiR = innerRightPath[0];
          mCtx.beginPath(); mCtx.moveTo(fiL.x, fiL.y); mCtx.lineTo(fiR.x, fiR.y); mCtx.stroke();
          const liL = innerLeftPath[innerLeftPath.length-1], liR = innerRightPath[innerRightPath.length-1];
          mCtx.beginPath(); mCtx.moveTo(liL.x, liL.y); mCtx.lineTo(liR.x, liR.y); mCtx.stroke();
  
          // Cross-hatch between outer and inner walls per segment
          // Standard drafting: diagonal lines at ~45° in the liner zone
          mCtx.lineWidth = 0.8;
          mCtx.globalAlpha = 0.5;
          for (let i = 0; i < segs.length; i++) {
            const seg = segs[i];
            const sw = segWalls[i];
            const hatchSpacing = linerPx * 2.5;
            const numH = Math.max(1, Math.floor(seg.len / hatchSpacing));
            for (let h = 0; h <= numH; h++) {
              const t = h / (numH + 1);
              // Left wall hatch: outer to inner
              const oLx = sw.startL.x + (sw.endL.x - sw.startL.x) * t;
              const oLy = sw.startL.y + (sw.endL.y - sw.startL.y) * t;
              const iLx = oLx - seg.nx * linerPx;
              const iLy = oLy - seg.ny * linerPx;
              mCtx.beginPath(); mCtx.moveTo(oLx, oLy); mCtx.lineTo(iLx + seg.ux * linerPx * 0.7, iLy + seg.uy * linerPx * 0.7); mCtx.stroke();
              // Right wall hatch: outer to inner
              const oRx = sw.startR.x + (sw.endR.x - sw.startR.x) * t;
              const oRy = sw.startR.y + (sw.endR.y - sw.startR.y) * t;
              const iRx = oRx + seg.nx * linerPx;
              const iRy = oRy + seg.ny * linerPx;
              mCtx.beginPath(); mCtx.moveTo(oRx, oRy); mCtx.lineTo(iRx + seg.ux * linerPx * 0.7, iRy + seg.uy * linerPx * 0.7); mCtx.stroke();
            }
          }
          mCtx.globalAlpha = 1.0;
          mCtx.lineWidth = 2.5;
    }
  
    mCtx.restore();
  }
  

  function drawAutoHangersForMeasurement(m) {
    if (!m || !m.duct) return;
    const markers = getAutoHangerMarkers(m);
    if (markers.length === 0) return;
    const hangerPick = getSelectedHangerMeasId() === m.id;
    const multiPick = isMeasMultiSelected(m.id);
    const selected = hangerPick || multiPick;
    const preview = markers[0].preview;
    const color = selected ? (multiPick && !hangerPick ? '#ffd43b' : '#e94560') : '#ffaa00';
    const halfW = Math.max(1.5, getDuctHalfWidthPx(m.duct));
    const edgePad = Math.max(1, Math.min(4, halfW * 0.15));
    const markerHalf = halfW + edgePad;
  
    mCtx.save();
    mCtx.setLineDash([]);
    mCtx.globalAlpha = selected ? 1 : 0.88;
  
    for (const mk of markers) {
      drawHangerSymbol(mk, preview.rule.hangerKey, markerHalf, color, selected);
    }
  
    if (selected && getAnnoSettings().labelsVisible !== false) {
      const first = markers[0];
      const label = `${getHangerLabel(preview.rule.hangerKey)} ${getCanvasDuctSizeLabel(m.duct, m.lined || (m.duct.liner > 0), getDimensionView())}`;
      const detail = preview.wireTotal
        ? `${markers.length} @ ${preview.rule.spacingFt}ft • wire ${preview.wireTotal.toFixed(1)} LF`
        : (preview.strapTotal ? `${markers.length} @ ${preview.rule.spacingFt}ft • ${preview.strapTotal.toFixed(1)} LF` : `${markers.length} @ ${preview.rule.spacingFt}ft`);
      const text = `${label} | ${detail}`;
      const targetFontSize = Math.max(6, Math.min(getAnnoSettings().annoSize, 10)) * getBaseScale();
      const renderFontSize = Math.max(20, targetFontSize);
      const labelScale = targetFontSize / renderFontSize;
      mCtx.font = `bold ${renderFontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
      const tw = mCtx.measureText(text).width;
      const pad = 4 * (renderFontSize / 14);
      const defX = first.x + first.nx * (markerHalf + 12);
      const defY = first.y + first.ny * (markerHalf + 12);
      if (!m._hangerLabelDefault) m._hangerLabelDefault = {};
      m._hangerLabelDefault.x = defX;
      m._hangerLabelDefault.y = defY;
      const lx = defX + ((m.hangerLabelOffset && m.hangerLabelOffset.dx) || 0);
      const ly = defY + ((m.hangerLabelOffset && m.hangerLabelOffset.dy) || 0);
  
      mCtx.save();
      mCtx.translate(lx, ly);
      mCtx.scale(labelScale, labelScale);
      mCtx.globalAlpha = Math.max(0.75, getAnnoSettings().annoFillOpacity);
      mCtx.fillStyle = 'rgba(22,33,62,0.95)';
      mCtx.beginPath();
      mCtx.roundRect(-pad, -renderFontSize - pad, tw + pad * 2, renderFontSize + pad * 2, 4);
      mCtx.fill();
      mCtx.strokeStyle = '#e94560';
      mCtx.lineWidth = 1 / labelScale;
      mCtx.stroke();
      mCtx.globalAlpha = getAnnoSettings().annoTextOpacity;
      mCtx.fillStyle = '#ffffff';
      mCtx.textBaseline = 'alphabetic';
      mCtx.fillText(text, 0, 0);
      mCtx.restore();
  
      m._hangerLabelBox = {
        x: lx - (pad * labelScale),
        y: ly - ((renderFontSize + pad) * labelScale),
        w: (tw + pad * 2) * labelScale,
        h: (renderFontSize + pad * 2) * labelScale
      };
    } else {
      m._hangerLabelBox = null;
    }
  
    mCtx.restore();
  }
  
  function drawHangerSymbol(mk, hangerKey, markerHalf, color, selected) {
    const angle = Math.atan2(mk.uy, mk.ux);
    const crossSpan = markerHalf;
    const bandHalf = Math.max(1.5, Math.min(3, crossSpan * 0.12));
    const tab = Math.max(2, Math.min(5, crossSpan * 0.18));
    const lw = selected ? 3 : 2;
    const family = (HANGER_DEFAULTS.types && HANGER_DEFAULTS.types[hangerKey] && HANGER_DEFAULTS.types[hangerKey].family) || '';
  
    mCtx.save();
    mCtx.translate(mk.x, mk.y);
    mCtx.rotate(angle);
    mCtx.strokeStyle = color;
    mCtx.fillStyle = color;
    mCtx.lineWidth = lw;
    mCtx.lineCap = 'round';
    mCtx.lineJoin = 'round';
  
    if (hangerKey === 'hanger-spiral-wire' || family === 'wire') {
      // Plan view: exposed spiral wire has upper/lower pickup points and a light cable path across the duct.
      const wireY = crossSpan + tab * 0.55;
      mCtx.setLineDash([tab * 0.45, tab * 0.35]);
      mCtx.beginPath();
      mCtx.moveTo(0, -wireY);
      mCtx.lineTo(0, wireY);
      mCtx.stroke();
      mCtx.setLineDash([]);
      mCtx.beginPath();
      mCtx.arc(0, -wireY, tab * 0.5, 0, Math.PI * 2);
      mCtx.arc(0, wireY, tab * 0.5, 0, Math.PI * 2);
      mCtx.fill();
      mCtx.beginPath();
      mCtx.moveTo(-tab * 0.85, -wireY);
      mCtx.lineTo(tab * 0.85, -wireY);
      mCtx.moveTo(-tab * 0.85, wireY);
      mCtx.lineTo(tab * 0.85, wireY);
      mCtx.stroke();
      mCtx.beginPath();
      mCtx.arc(0, 0, tab * 0.28, 0, Math.PI * 2);
      mCtx.stroke();
    } else if (hangerKey === 'hanger-strap' || family === 'strap') {
      // Plan view: a narrow strap band crossing over the duct at this station.
      mCtx.globalAlpha *= 0.22;
      mCtx.fillRect(-bandHalf, -crossSpan, bandHalf * 2, crossSpan * 2);
      mCtx.globalAlpha = selected ? 1 : 0.88;
      mCtx.beginPath();
      mCtx.moveTo(-bandHalf, -crossSpan);
      mCtx.lineTo(-bandHalf, crossSpan);
      mCtx.moveTo(bandHalf, -crossSpan);
      mCtx.lineTo(bandHalf, crossSpan);
      mCtx.moveTo(-tab, -crossSpan);
      mCtx.lineTo(tab, -crossSpan);
      mCtx.moveTo(-tab, crossSpan);
      mCtx.lineTo(tab, crossSpan);
      mCtx.stroke();
    } else if (hangerKey === 'hanger-trapeze' || family === 'trapeze') {
      // Plan view: strut/channel crossbar with rod/anchor points outside duct edges.
      const rodY = crossSpan + tab * 0.65;
      const channelHalf = crossSpan + tab;
      const channelThick = Math.max(3, bandHalf * 0.9);
      mCtx.fillRect(-channelThick * 0.5, -channelHalf, channelThick, channelHalf * 2);
      mCtx.beginPath();
      mCtx.moveTo(0, -rodY);
      mCtx.lineTo(0, rodY);
      mCtx.moveTo(-tab * 0.75, -rodY);
      mCtx.lineTo(tab * 0.75, -rodY);
      mCtx.moveTo(-tab * 0.75, rodY);
      mCtx.lineTo(tab * 0.75, rodY);
      mCtx.stroke();
      mCtx.beginPath();
      mCtx.arc(0, -rodY, tab * 0.42, 0, Math.PI * 2);
      mCtx.arc(0, rodY, tab * 0.42, 0, Math.PI * 2);
      mCtx.fill();
    } else if (hangerKey === 'hanger-threaded-rod' || family === 'rod') {
      // Plan view: paired rod pickup points on each side of the duct.
      const rodY = crossSpan + tab * 0.35;
      mCtx.beginPath();
      mCtx.moveTo(0, -rodY);
      mCtx.lineTo(0, rodY);
      mCtx.stroke();
      mCtx.beginPath();
      mCtx.arc(0, -rodY, tab * 0.45, 0, Math.PI * 2);
      mCtx.arc(0, rodY, tab * 0.45, 0, Math.PI * 2);
      mCtx.fill();
      mCtx.fillRect(-bandHalf * 0.7, -crossSpan, bandHalf * 1.4, crossSpan * 2);
    } else if (family === 'clevis' || family === 'ring') {
      // Plan view: round band/clamp centered on the run.
      mCtx.beginPath();
      mCtx.ellipse(0, 0, crossSpan * 0.34, crossSpan * 0.78, 0, 0, Math.PI * 2);
      mCtx.stroke();
      mCtx.beginPath();
      mCtx.arc(0, -crossSpan * 0.88, tab * 0.36, 0, Math.PI * 2);
      mCtx.arc(0, crossSpan * 0.88, tab * 0.36, 0, Math.PI * 2);
      mCtx.fill();
    } else if (family === 'hardware') {
      // Plan view hardware allowance: compact anchor/part marker at the station.
      mCtx.beginPath();
      mCtx.rect(-tab * 0.5, -tab * 0.5, tab, tab);
      mCtx.moveTo(-tab * 0.75, 0);
      mCtx.lineTo(tab * 0.75, 0);
      mCtx.moveTo(0, -tab * 0.75);
      mCtx.lineTo(0, tab * 0.75);
      mCtx.stroke();
    } else {
      // Plan view generic support: crossbar through the duct with centered pickup.
      mCtx.beginPath();
      mCtx.moveTo(0, -crossSpan);
      mCtx.lineTo(0, crossSpan);
      mCtx.moveTo(-tab, 0);
      mCtx.lineTo(tab, 0);
      mCtx.stroke();
      mCtx.beginPath();
      mCtx.arc(0, 0, tab * 0.42, 0, Math.PI * 2);
      mCtx.fill();
    }
  
    if (selected) {
      mCtx.strokeStyle = 'rgba(233,69,96,0.25)';
      mCtx.lineWidth = Math.max(6, lw * 2);
      mCtx.beginPath();
      mCtx.ellipse(0, 0, tab * 1.35, crossSpan + tab, 0, 0, Math.PI * 2);
      mCtx.stroke();
    }
  
    mCtx.restore();
  }
  

  // ---- Fitting insulation fill (inside outline, like duct external insulation) ----

  function setFittingInsulationFillStyle(ins) {
    mCtx.fillStyle = ins.displayColor || '#74c0fc';
    mCtx.globalAlpha = ins.opacity != null ? ins.opacity : 0.22;
  }

  function fillFittingInsulationPath(ins, buildPath) {
    mCtx.save();
    setFittingInsulationFillStyle(ins);
    mCtx.beginPath();
    buildPath(mCtx);
    mCtx.closePath();
    mCtx.fill();
    mCtx.restore();
  }

  function fillElbowInsulationGeom(geom, ins) {
    if (!geom) return;
    const {
      cx, cy, stubPx, halfPass, innerR, outerR, arcStart, arcEnd, edX, edY,
    } = geom;
    const eiX = cx + innerR * Math.cos(arcEnd);
    const eiY = cy + innerR * Math.sin(arcEnd);
    const eoX = cx + outerR * Math.cos(arcEnd);
    const eoY = cy + outerR * Math.sin(arcEnd);
    fillFittingInsulationPath(ins, (ctx) => {
      ctx.moveTo(-stubPx, -halfPass);
      ctx.lineTo(0, -halfPass);
      ctx.arc(cx, cy, outerR, arcStart, arcEnd, false);
      ctx.lineTo(eoX + edX * stubPx, eoY + edY * stubPx);
      ctx.lineTo(eiX + edX * stubPx, eiY + edY * stubPx);
      ctx.arc(cx, cy, innerR, arcEnd, arcStart, true);
      ctx.lineTo(-stubPx, halfPass);
    });
  }

  function fillTeeInsulation(D, branchD, ins) {
    const halfW = D / 2;
    const halfB = branchD / 2;
    const mainLen = D * 1.5;
    const branchLen = D * 1.5;
    fillFittingInsulationPath(ins, (ctx) => {
      ctx.moveTo(-mainLen, -halfW);
      ctx.lineTo(mainLen, -halfW);
      ctx.lineTo(mainLen, halfW);
      ctx.lineTo(halfB, halfW);
      ctx.lineTo(halfB, halfW + branchLen);
      ctx.lineTo(-halfB, halfW + branchLen);
      ctx.lineTo(-halfB, halfW);
      ctx.lineTo(-mainLen, halfW);
    });
  }

  function fillStraightDuctInsulation(len, halfW, ins) {
    fillFittingInsulationPath(ins, (ctx) => {
      ctx.rect(-len / 2, -halfW, len, halfW * 2);
    });
  }

  function fillReducerInsulation(D, D2, eccentric, ins) {
    const halfW = D / 2;
    const halfW2 = D2 / 2;
    const len = Math.abs(D - D2) * 1.5 || D;
    fillFittingInsulationPath(ins, (ctx) => {
      if (eccentric) {
        ctx.moveTo(-len / 2, halfW);
        ctx.lineTo(len / 2, halfW);
        ctx.lineTo(len / 2, halfW - halfW2 * 2);
        ctx.lineTo(-len / 2, -halfW);
      } else {
        ctx.moveTo(-len / 2, -halfW);
        ctx.lineTo(len / 2, -halfW2);
        ctx.lineTo(len / 2, halfW2);
        ctx.lineTo(-len / 2, halfW);
      }
    });
  }

  function fillTransitionInsulation(D, D2, ins) {
    const halfW = D / 2;
    const halfW2 = D2 / 2;
    const len = Math.max(D * 0.6, Math.abs(D - D2), D * 0.35);
    fillFittingInsulationPath(ins, (ctx) => {
      ctx.moveTo(-len / 2, -halfW);
      ctx.lineTo(len / 2, -halfW2);
      ctx.lineTo(len / 2, halfW2);
      ctx.lineTo(-len / 2, halfW);
    });
  }

  function fillSquareWingInsulation(D, ins) {
    const halfW = D / 2;
    const stub = D * 0.5;
    fillFittingInsulationPath(ins, (ctx) => {
      ctx.moveTo(-halfW - stub, -halfW);
      ctx.lineTo(halfW, -halfW);
      ctx.lineTo(halfW, halfW + stub);
      ctx.lineTo(-halfW, halfW + stub);
      ctx.lineTo(-halfW, halfW);
      ctx.lineTo(-halfW - stub, halfW);
    });
  }

  function fillBootInsulation(D, D2, ins) {
    fillFittingInsulationPath(ins, (ctx) => {
      ctx.rect(-D / 2, -D2 / 2, D, D2);
    });
  }

  function fillEndCapInsulation(D, ins) {
    const halfW = D / 2;
    const depth = D * 0.25;
    fillFittingInsulationPath(ins, (ctx) => {
      ctx.moveTo(0, -halfW);
      ctx.lineTo(0, halfW);
      ctx.lineTo(depth, halfW);
      ctx.lineTo(depth, -halfW);
    });
  }

  function fillCouplingInsulation(D, ins) {
    const halfW = D / 2;
    const len = D * 1.2;
    const sleeveH = halfW * 1.15;
    fillFittingInsulationPath(ins, (ctx) => {
      ctx.rect(-len / 2, -sleeveH, len, sleeveH * 2);
    });
  }

  function fillVolumeDamperInsulation(D, ins) {
    const halfW = D / 2;
    const len = D * 1.25;
    fillStraightDuctInsulation(len, halfW, ins);
  }

  /** Offset segment inward (screen coords, y-down, clockwise shell winding). */
  function offsetSegmentInward(a, b, inset) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * inset;
    const ny = (dx / len) * inset;
    return {
      p: { x: a.x + nx, y: a.y + ny },
      d: { x: dx, y: dy },
    };
  }

  function intersectOffsetLines(L1, L2) {
    const x1 = L1.p.x;
    const y1 = L1.p.y;
    const x2 = x1 + L1.d.x;
    const y2 = y1 + L1.d.y;
    const x3 = L2.p.x;
    const y3 = L2.p.y;
    const x4 = x3 + L2.d.x;
    const y4 = y3 + L2.d.y;
    const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
    if (Math.abs(denom) < 1e-9) return { x: L1.p.x, y: L1.p.y };
    const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / denom;
    return { x: x1 + t * (x2 - x1), y: y1 + t * (y2 - y1) };
  }

  function pointOnOffsetLineAtY(L, y) {
    const { p, d } = L;
    if (Math.abs(d.y) < 1e-9) return { x: p.x, y };
    const t = (y - p.y) / d.y;
    return { x: p.x + d.x * t, y };
  }

  /**
   * Inset shell vertices; skipOffsetEdges = open ports (no liner band on that edge).
   * At port corners, inner vertex lies on the adjacent offset line at the outer corner y/x.
   */
  function insetTapShellVerts(verts, inset, skipOffsetEdges) {
    const n = verts.length;
    const oLines = [];
    for (let i = 0; i < n; i++) {
      if (skipOffsetEdges.has(i)) oLines.push(null);
      else {
        oLines.push(offsetSegmentInward(verts[i], verts[(i + 1) % n], inset));
      }
    }
    const inner = [];
    for (let i = 0; i < n; i++) {
      const prevEdge = (i - 1 + n) % n;
      const Lprev = oLines[prevEdge];
      const Lnext = oLines[i];
      const v = verts[i];
      if (Lprev && Lnext) {
        inner.push(intersectOffsetLines(Lprev, Lnext));
      } else if (Lprev && !Lnext) {
        inner.push(pointOnOffsetLineAtY(Lprev, v.y));
      } else if (!Lprev && Lnext) {
        inner.push(pointOnOffsetLineAtY(Lnext, v.y));
      } else {
        inner.push({ x: v.x, y: v.y });
      }
    }
    return inner;
  }

  /** Plan geometry for increased-area tap (proportions match drawTapIncreasedArea). */
  function tapIncreasedAreaGeomFromPx(w, h) {
    const leftX = -w * 0.5;
    const topRightX = w * 0.55;
    const throatRightX = w * 0.25;
    const topY = -h * 0.5;
    const shoulderY = -h * 0.18;
    const bottomY = h * 0.5;
    return {
      w, h, leftX, topRightX, throatRightX, topY, shoulderY, bottomY,
      refStart: { x: leftX - w * 0.45, y: topY },
      refEnd: { x: topRightX + w * 0.35, y: topY },
      shellVerts: [
        { x: leftX, y: topY },
        { x: topRightX, y: topY },
        { x: throatRightX, y: shoulderY },
        { x: throatRightX, y: bottomY },
        { x: leftX, y: bottomY },
      ],
      throatLine: [
        { x: leftX, y: shoulderY },
        { x: throatRightX, y: shoulderY },
      ],
    };
  }

  function parseTapIncreasedAreaPx(sizeA, fallbackPx) {
    const parts = String(sizeA || '').toLowerCase().split('x').map(v => parseFloat(v)).filter(Number.isFinite);
    if (parts.length >= 1 && parts[0] > 0) {
      const wIn = parts[0];
      const hIn = parts.length >= 2 && parts[1] > 0 ? parts[1] : wIn;
      return { wPx: inchesToPx(wIn), hPx: inchesToPx(hIn) };
    }
    const dPx = fallbackPx || inchesToPx(parseDimension(sizeA));
    return { wPx: dPx, hPx: dPx };
  }

  function strokeTapIncreasedAreaGeom(g, opts = {}) {
    const { drawRef = true, drawThroat = true } = opts;
    if (drawRef) {
      mCtx.beginPath();
      mCtx.moveTo(g.refStart.x, g.refStart.y);
      mCtx.lineTo(g.refEnd.x, g.refEnd.y);
      mCtx.stroke();
    }
    const v = g.shellVerts;
    mCtx.beginPath();
    mCtx.moveTo(v[0].x, v[0].y);
    for (let i = 1; i < v.length; i++) mCtx.lineTo(v[i].x, v[i].y);
    mCtx.closePath();
    mCtx.stroke();
    if (drawThroat) {
      mCtx.beginPath();
      mCtx.moveTo(g.throatLine[0].x, g.throatLine[0].y);
      mCtx.lineTo(g.throatLine[1].x, g.throatLine[1].y);
      mCtx.stroke();
    }
  }

  function fillTapIncreasedAreaGeom(g, ins) {
    const v = g.shellVerts;
    fillFittingInsulationPath(ins, (ctx) => {
      ctx.moveTo(v[0].x, v[0].y);
      for (let i = 1; i < v.length; i++) ctx.lineTo(v[i].x, v[i].y);
      ctx.closePath();
    });
  }

  function fillTapIncreasedAreaInsulation(sizeA, fallbackD, ins, canvasSizes) {
    let g;
    if (canvasSizes?.mainTrue) {
      g = tapIncreasedAreaGeomFromPx(canvasSizes.outerW, canvasSizes.outerH);
    } else {
      const parts = String(sizeA || '').toLowerCase().split('x').map(v => parseFloat(v)).filter(Number.isFinite);
      const w = inchesToPx(parts[0] || parseDimension(sizeA) || fallbackD);
      const h = inchesToPx(parts[1] || parts[0] || parseDimension(sizeA) || fallbackD);
      g = tapIncreasedAreaGeomFromPx(w, h);
    }
    fillTapIncreasedAreaGeom(g, ins);
  }

  function fillWyeInsulation(D, branchD, ins) {
    const halfW = D / 2;
    const halfB = branchD / 2;
    const entryLen = D * 0.8;
    const branchLen = D * 1.5;
    const angle = Math.PI / 6;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    fillFittingInsulationPath(ins, (ctx) => {
      ctx.moveTo(-entryLen, -halfW);
      ctx.lineTo(0, -halfW);
      ctx.lineTo(cosA * branchLen, -halfW - sinA * branchLen);
      ctx.lineTo(cosA * branchLen, -halfW + halfB * 2 * cosA - sinA * branchLen);
      ctx.lineTo(0, -halfW + halfB * 2 * cosA);
    });
    fillFittingInsulationPath(ins, (ctx) => {
      ctx.moveTo(-entryLen, halfW);
      ctx.lineTo(0, halfW);
      ctx.lineTo(cosA * branchLen, halfW + sinA * branchLen);
      ctx.lineTo(cosA * branchLen, halfW - halfB * 2 * cosA + sinA * branchLen);
      ctx.lineTo(0, halfW - halfB * 2 * cosA);
    });
    fillFittingInsulationPath(ins, (ctx) => {
      ctx.moveTo(-entryLen, -halfW);
      ctx.lineTo(-entryLen, halfW);
      ctx.lineTo(0, halfW);
      ctx.lineTo(0, -halfW);
    });
  }

  function fillLateralInsulation(D, branchD, ins) {
    const halfW = D / 2;
    const halfB = branchD / 2;
    const mainLen = D * 1.5;
    const branchLen = D * 1.5;
    const angle = Math.PI / 4;
    const bx = Math.cos(angle) * branchLen;
    const by = Math.sin(angle) * branchLen;
    const perpX = -Math.sin(angle) * halfB;
    const perpY = Math.cos(angle) * halfB;
    fillFittingInsulationPath(ins, (ctx) => {
      ctx.rect(-mainLen, -halfW, mainLen * 2, halfW * 2);
    });
    fillFittingInsulationPath(ins, (ctx) => {
      ctx.moveTo(-perpX, halfW);
      ctx.lineTo(perpX, halfW);
      ctx.lineTo(perpX + bx, halfW + by + perpY);
      ctx.lineTo(-perpX + bx, halfW + by - perpY);
    });
  }

  function fillSaddle45YInsulation(D, branchD, ins) {
    const halfW = D / 2;
    const bD = (branchD && branchD > 0 && branchD !== D) ? branchD : D;
    const halfB = bD / 2;
    const branchLen = bD * 2.0;
    const mainHalf = D * 1.2;
    const cos45 = Math.cos(Math.PI / 4);
    const sin45 = Math.sin(Math.PI / 4);
    const dirX = sin45;
    const dirY = -cos45;
    const perpX = cos45;
    const perpY = sin45;
    const lSx = -perpX * halfB;
    const lSy = -perpY * halfB;
    const rSx = perpX * halfB;
    const rSy = perpY * halfB;
    const lEx = lSx + dirX * branchLen;
    const lEy = lSy + dirY * branchLen;
    const rEx = rSx + dirX * branchLen;
    const rEy = rSy + dirY * branchLen;
    const lMainX = lSx + (-lSy / dirY) * dirX;
    const rMainX = rSx + (-rSy / dirY) * dirX;
    fillFittingInsulationPath(ins, (ctx) => {
      ctx.rect(-mainHalf, -halfW * 0.32, mainHalf * 2, halfW * 0.64);
    });
    fillFittingInsulationPath(ins, (ctx) => {
      ctx.moveTo(lMainX, 0);
      ctx.lineTo(lEx, lEy);
      ctx.lineTo(rEx, rEy);
      ctx.lineTo(rMainX, 0);
    });
  }

  /** Insulation fill uses outer shell dims (true WxH when lined); tint only — not wrap thickness. */
  function fillFittingInsulation(f, D, D2, ins, canvasSizes) {
    if (!ins || !ins.enabled) return;
    const boxW = canvasSizes?.outerW;
    const boxH = canvasSizes?.outerH;
    const tapSizeA = canvasSizes?.mainTrue
      ? formatRectDims(canvasSizes.mainTrue.W, canvasSizes.mainTrue.H)
      : f.sizeA;
    switch (f.type) {
      case '90el':
        fillElbowInsulationGeom(resolveElbowCanvasGeom(f, canvasSizes, Math.PI / 2, D), ins);
        break;
      case '45el':
        fillElbowInsulationGeom(resolveElbowCanvasGeom(f, canvasSizes, Math.PI / 4, D), ins);
        break;
      case '22el':
        fillElbowInsulationGeom(resolveElbowCanvasGeom(f, canvasSizes, Math.PI / 8, D), ins);
        break;
      case 'tee': fillTeeInsulation(D, D2, ins); break;
      case 'wye': fillWyeInsulation(D, D2, ins); break;
      case 'lateral': fillLateralInsulation(D, D2, ins); break;
      case 'saddle45y': fillSaddle45YInsulation(D, D2, ins); break;
      case 'reducer': fillReducerInsulation(D, D2, false, ins); break;
      case 'eccReducer': fillReducerInsulation(D, D2, true, ins); break;
      case 'endcap': fillEndCapInsulation(D, ins); break;
      case 'coupling': fillCouplingInsulation(D, ins); break;
      case 'volume-damper': fillVolumeDamperInsulation(D, ins); break;
      case 'transition': fillTransitionInsulation(D, D2, ins); break;
      case 'sqwing': {
        const planW = getSquareWingPlanWidthPx(canvasSizes, D);
        fillSquareWingInsulation(planW, ins);
        break;
      }
      case 'boot':
        if (boxW != null && boxH != null) fillBootInsulation(boxW, boxH, ins);
        else fillBootInsulation(D, D2, ins);
        break;
      case 'tapIncreasedArea': fillTapIncreasedAreaInsulation(tapSizeA, D, ins, canvasSizes); break;
      case 'rectTap': fillRectTapInsulation(D, D2, ins); break;
      case 'spin-in': fillSpinInInsulation(D, ins); break;
      case 'flex-conn':
      case 'plenum':
        if (boxW != null && boxH != null) fillBootInsulation(boxW, boxH, ins);
        else fillBootInsulation(D, D2, ins);
        break;
      default: break;
    }
  }

  function fillRectTapInsulation(D, branchD, ins) {
    const bD = (branchD && branchD > 0 && branchD !== D) ? branchD : D * 0.7;
    const halfB = bD / 2;
    const gap = bD * 0.3;
    fillFittingInsulationPath(ins, (ctx) => {
      ctx.rect(-gap / 2 - 2, -halfB, gap + 4, halfB * 2);
    });
  }

  function fillSpinInInsulation(D, ins) {
    const r = D / 2;
    fillFittingInsulationPath(ins, (ctx) => {
      ctx.arc(0, 0, r, 0, Math.PI * 2);
    });
  }

  const FITTING_TYPES_WITHOUT_INSULATION_FILL = new Set([
    'hvac_component', 'ductJoint',
  ]);

  function tapIncreasedAreaSizeStr(f, canvasSizes, inner) {
    if (!canvasSizes?.mainInternal || !canvasSizes?.mainTrue) return f.sizeA;
    const d = inner ? canvasSizes.mainInternal : canvasSizes.mainTrue;
    return formatRectDims(d.W, d.H);
  }

  function planBoxDims(canvasSizes, D, D2, inner) {
    if (canvasSizes?.outerW == null) return { w: D, h: D2 };
    return inner
      ? { w: canvasSizes.innerW, h: canvasSizes.innerH }
      : { w: canvasSizes.outerW, h: canvasSizes.outerH };
  }

  /** Diagonal hatch in a rectangular liner band (duct-style). */
  function drawRectLinerHatch(outerW, outerH, innerW, innerH) {
    const linerPxX = Math.max(0, (outerW - innerW) / 2);
    const linerPxY = Math.max(0, (outerH - innerH) / 2);
    if (linerPxX < 1 && linerPxY < 1) return;
    const hw = outerW / 2;
    const hh = outerH / 2;
    const ihw = innerW / 2;
    const ihh = innerH / 2;
    mCtx.save();
    mCtx.lineWidth = 0.8;
    mCtx.globalAlpha = 0.5;

    function hatchHorizontalBand(x0, x1, yOuter, yInner) {
      const depth = Math.abs(yInner - yOuter);
      if (depth < 1) return;
      const spacing = depth * 2.5;
      const num = Math.max(1, Math.floor((x1 - x0) / spacing));
      const slide = depth * 0.7 * (yInner > yOuter ? 1 : -1);
      for (let h = 0; h <= num; h++) {
        const t = h / (num + 1);
        const x = x0 + t * (x1 - x0);
        mCtx.beginPath();
        mCtx.moveTo(x, yOuter);
        mCtx.lineTo(x + slide, yInner);
        mCtx.stroke();
      }
    }

    function hatchVerticalBand(y0, y1, xOuter, xInner) {
      const depth = Math.abs(xInner - xOuter);
      if (depth < 1) return;
      const spacing = depth * 2.5;
      const num = Math.max(1, Math.floor((y1 - y0) / spacing));
      const slide = depth * 0.7 * (xInner > xOuter ? 1 : -1);
      for (let h = 0; h <= num; h++) {
        const t = h / (num + 1);
        const y = y0 + t * (y1 - y0);
        mCtx.beginPath();
        mCtx.moveTo(xOuter, y);
        mCtx.lineTo(xInner, y + slide);
        mCtx.stroke();
      }
    }

    hatchHorizontalBand(-hw, hw, -hh, -ihh);
    hatchHorizontalBand(-hw, hw, ihh, hh);
    hatchVerticalBand(-hh, hh, -hw, -ihw);
    hatchVerticalBand(-hh, hh, ihw, hw);
    mCtx.restore();
  }

  // ---- Fitting liner: wall-parallel inner lines + hatch (ports omit end-cap faces) ----

  function pt(x, y) { return { x, y }; }

  function strokeInnerWall(x1, y1, x2, y2) {
    mCtx.beginPath();
    mCtx.moveTo(x1, y1);
    mCtx.lineTo(x2, y2);
    mCtx.stroke();
  }

  function strokeInnerArc(cx, cy, r, a0, a1) {
    mCtx.beginPath();
    mCtx.arc(cx, cy, r, a0, a1, false);
    mCtx.stroke();
  }

  /** Cross-hatch between two parallel wall runs (matches rect duct liner hatch). */
  function hatchWallBand(o1, o2, i1, i2, linerPx) {
    const dx = o2.x - o1.x;
    const dy = o2.y - o1.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const spacing = linerPx * 2.5;
    const numH = Math.max(1, Math.floor(len / spacing));
    for (let h = 0; h <= numH; h++) {
      const t = h / (numH + 1);
      const ox = o1.x + dx * t;
      const oy = o1.y + dy * t;
      const ix = i1.x + (i2.x - i1.x) * t;
      const iy = i1.y + (i2.y - i1.y) * t;
      mCtx.beginPath();
      mCtx.moveTo(ox, oy);
      mCtx.lineTo(ix + ux * linerPx * 0.7, iy + uy * linerPx * 0.7);
      mCtx.stroke();
    }
  }

  function hatchArcBand(cx, cy, outerR, innerR, a0, a1, linerPx) {
    const avgR = (outerR + innerR) / 2;
    const arcLen = Math.abs(a1 - a0) * avgR;
    const spacing = linerPx * 2.5;
    const numH = Math.max(2, Math.floor(arcLen / spacing));
    for (let h = 0; h <= numH; h++) {
      const t = h / (numH + 1);
      const a = a0 + (a1 - a0) * t;
      const ox = cx + outerR * Math.cos(a);
      const oy = cy + outerR * Math.sin(a);
      const ix = cx + innerR * Math.cos(a);
      const iy = cy + innerR * Math.sin(a);
      const dx = ix - ox;
      const dy = iy - oy;
      const dlen = Math.hypot(dx, dy) || 1;
      mCtx.beginPath();
      mCtx.moveTo(ox, oy);
      mCtx.lineTo(ix + (dx / dlen) * linerPx * 0.7, iy + (dy / dlen) * linerPx * 0.7);
      mCtx.stroke();
    }
  }

  function drawWallPair(o1, o2, i1, i2, linerPx) {
    mCtx.lineWidth = 1.5;
    mCtx.globalAlpha = 0.9;
    strokeInnerWall(i1.x, i1.y, i2.x, i2.y);
    mCtx.lineWidth = 0.8;
    mCtx.globalAlpha = 0.5;
    hatchWallBand(o1, o2, i1, i2, linerPx);
  }

  /**
   * SMACNA elbow uses two wall pairs (not one concentric pair):
   * - Heel (outside of bend): outer arc CLR+ho, inner face CLR+hi
   * - Throat (inside of bend): outer arc CLR-ho, inner face CLR-hi
   * Prior bug: hatched heel-outer to throat-inner (opposite duct walls) → broken hatch.
   */
  function drawElbowLinerFromArcRadii(arcs, linerPx) {
    const {
      cx, cy, stubPx, arcStart, arcEnd, edX, edY, cosE, sinE,
      ho, hi, heelOuterR, heelInnerR, throatOuterR, throatInnerR,
    } = arcs;

    drawWallPair(pt(-stubPx, -ho), pt(0, -ho), pt(-stubPx, -hi), pt(0, -hi), linerPx);
    drawWallPair(pt(-stubPx, ho), pt(0, ho), pt(-stubPx, hi), pt(0, hi), linerPx);

    mCtx.lineWidth = 1.5;
    mCtx.globalAlpha = 0.9;
    strokeInnerArc(cx, cy, heelInnerR, arcStart, arcEnd);
    mCtx.lineWidth = 0.8;
    mCtx.globalAlpha = 0.5;
    hatchArcBand(cx, cy, heelOuterR, heelInnerR, arcStart, arcEnd, linerPx);

    mCtx.lineWidth = 1.5;
    mCtx.globalAlpha = 0.9;
    strokeInnerArc(cx, cy, throatInnerR, arcStart, arcEnd);
    mCtx.lineWidth = 0.8;
    mCtx.globalAlpha = 0.5;
    hatchArcBand(cx, cy, throatOuterR, throatInnerR, arcStart, arcEnd, linerPx);

    const eoHeel = pt(cx + heelOuterR * cosE, cy + heelOuterR * sinE);
    const eiHeel = pt(cx + heelInnerR * cosE, cy + heelInnerR * sinE);
    const eoThroat = pt(cx + throatOuterR * cosE, cy + throatOuterR * sinE);
    const eiThroat = pt(cx + throatInnerR * cosE, cy + throatInnerR * sinE);
    drawWallPair(
      eoHeel, pt(eoHeel.x + edX * stubPx, eoHeel.y + edY * stubPx),
      eiHeel, pt(eiHeel.x + edX * stubPx, eiHeel.y + edY * stubPx),
      linerPx,
    );
    drawWallPair(
      eoThroat, pt(eoThroat.x + edX * stubPx, eoThroat.y + edY * stubPx),
      eiThroat, pt(eiThroat.x + edX * stubPx, eiThroat.y + edY * stubPx),
      linerPx,
    );
  }

  function drawElbowLinerInnerAndHatch(Do, Di, sweep, linerPx) {
    const ho = Do / 2;
    const hi = Di / 2;
    const stub = Do * 0.5;
    const CLR = Do * 1.5;
    const arcStart = -Math.PI / 2;
    const arcEnd = arcStart + sweep;
    drawElbowLinerFromArcRadii({
      cx: 0,
      cy: CLR,
      stubPx: stub,
      arcStart,
      arcEnd,
      edX: -Math.sin(arcEnd),
      edY: Math.cos(arcEnd),
      cosE: Math.cos(arcEnd),
      sinE: Math.sin(arcEnd),
      ho,
      hi,
      heelOuterR: CLR + ho,
      heelInnerR: CLR + hi,
      throatOuterR: CLR - ho,
      throatInnerR: CLR - hi,
    }, linerPx);
  }

  function drawElbowLinerForFitting(f, sz, sweep, linerPx) {
    const rectArcs = resolveRectElbowLinerArcRadii(sz, sweep);
    if (rectArcs) {
      drawElbowLinerFromArcRadii(rectArcs, linerPx);
      return;
    }
    drawElbowLinerInnerAndHatch(sz.outerD, sz.innerD, sweep, linerPx);
  }

  function drawTeeLinerInnerAndHatch(Do, Di, D2o, D2i, linerPx, linerPxB) {
    const ho = Do / 2;
    const hi = Di / 2;
    const hbo = D2o / 2;
    const hbi = D2i / 2;
    const mainLen = Do * 1.5;
    const branchLen = Do * 1.5;

    drawWallPair(pt(-mainLen, -ho), pt(mainLen, -ho), pt(-mainLen, -hi), pt(mainLen, -hi), linerPx);
    drawWallPair(pt(-mainLen, ho), pt(-hbo, ho), pt(-mainLen, hi), pt(-hbi, hi), linerPx);
    drawWallPair(pt(hbo, ho), pt(mainLen, ho), pt(hbi, hi), pt(mainLen, hi), linerPx);
    drawWallPair(pt(-hbo, ho), pt(-hbo, ho + branchLen), pt(-hbi, hi), pt(-hbi, hi + branchLen), linerPxB);
    drawWallPair(pt(hbo, ho), pt(hbo, ho + branchLen), pt(hbi, hi), pt(hbi, hi + branchLen), linerPxB);
  }

  function drawLateralLinerInnerAndHatch(Do, Di, D2o, D2i, linerPx, linerPxB) {
    const ho = Do / 2;
    const hi = Di / 2;
    const hbo = D2o / 2;
    const hbi = D2i / 2;
    const mainLen = Do * 1.5;
    const branchLen = Do * 1.5;
    const angle = Math.PI / 4;
    const bx = Math.cos(angle) * branchLen;
    const by = Math.sin(angle) * branchLen;
    const perpXo = -Math.sin(angle) * hbo;
    const perpYo = Math.cos(angle) * hbo;
    const perpXi = -Math.sin(angle) * hbi;
    const perpYi = Math.cos(angle) * hbi;

    drawWallPair(pt(-mainLen, -ho), pt(mainLen, -ho), pt(-mainLen, -hi), pt(mainLen, -hi), linerPx);
    drawWallPair(pt(-mainLen, ho), pt(mainLen, ho), pt(-mainLen, hi), pt(mainLen, hi), linerPx);
    drawWallPair(
      pt(perpXo, ho), pt(perpXo + bx, ho + by + perpYo),
      pt(perpXi, hi), pt(perpXi + bx, hi + by + perpYi),
      linerPxB,
    );
    drawWallPair(
      pt(-perpXo, ho), pt(-perpXo + bx, ho + by - perpYo),
      pt(-perpXi, hi), pt(-perpXi + bx, hi + by - perpYi),
      linerPxB,
    );
  }

  function drawWyeLinerInnerAndHatch(Do, Di, D2o, D2i, linerPx, linerPxB) {
    const ho = Do / 2;
    const hi = Di / 2;
    const hbo = D2o / 2;
    const hbi = D2i / 2;
    const entryLen = Do * 0.8;
    const branchLen = Do * 1.5;
    const angle = Math.PI / 6;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    drawWallPair(pt(-entryLen, -ho), pt(0, -ho), pt(-entryLen, -hi), pt(0, -hi), linerPx);
    drawWallPair(pt(-entryLen, ho), pt(0, ho), pt(-entryLen, hi), pt(0, hi), linerPx);

    const uOut = pt(cosA * branchLen, -ho - sinA * branchLen);
    const uIn = pt(cosA * branchLen, -hi - sinA * branchLen);
    drawWallPair(pt(0, -ho), uOut, pt(0, -hi), uIn, linerPxB);
    drawWallPair(
      pt(0, -ho + hbo * 2 * cosA), pt(uOut.x, uOut.y + hbo * 2 * cosA),
      pt(0, -hi + hbi * 2 * cosA), pt(uIn.x, uIn.y + hbi * 2 * cosA),
      linerPxB,
    );

    const lOut = pt(cosA * branchLen, ho + sinA * branchLen);
    const lIn = pt(cosA * branchLen, hi + sinA * branchLen);
    drawWallPair(pt(0, ho), lOut, pt(0, hi), lIn, linerPxB);
    drawWallPair(
      pt(0, ho - hbo * 2 * cosA), pt(lOut.x, lOut.y - hbo * 2 * cosA),
      pt(0, hi - hbi * 2 * cosA), pt(lIn.x, lIn.y - hbi * 2 * cosA),
      linerPxB,
    );
  }

  function drawSaddle45yLinerInnerAndHatch(Do, Di, D2o, D2i, linerPx, linerPxB) {
    const hbo = D2o / 2;
    const hbi = D2i / 2;
    const branchLen = D2o * 2.0;
    const cos45 = Math.cos(Math.PI / 4);
    const sin45 = Math.sin(Math.PI / 4);
    const dirX = sin45;
    const dirY = -cos45;
    const perpX = cos45;
    const perpY = sin45;
    const lSx = -perpX * hbo;
    const lSy = -perpY * hbo;
    const rSx = perpX * hbo;
    const rSy = perpY * hbo;
    const lEx = lSx + dirX * branchLen;
    const lEy = lSy + dirY * branchLen;
    const rEx = rSx + dirX * branchLen;
    const rEy = rSy + dirY * branchLen;
    const tL = -lSy / dirY;
    const lMainX = lSx + tL * dirX;
    const tR = -rSy / dirY;
    const rMainX = rSx + tR * dirX;
    const liSx = -perpX * hbi;
    const liSy = -perpY * hbi;
    const riSx = perpX * hbi;
    const riSy = perpY * hbi;
    const liEx = liSx + dirX * branchLen;
    const liEy = liSy + dirY * branchLen;
    const riEx = riSx + dirX * branchLen;
    const riEy = riSy + dirY * branchLen;
    const tLi = -liSy / dirY;
    const liMainX = liSx + tLi * dirX;
    const tRi = -riSy / dirY;
    const riMainX = riSx + tRi * dirX;

    drawWallPair(pt(lMainX, 0), pt(lEx, lEy), pt(liMainX, 0), pt(liEx, liEy), linerPxB);
    drawWallPair(pt(rMainX, 0), pt(rEx, rEy), pt(riMainX, 0), pt(riEx, riEy), linerPxB);
  }

  function drawReducerLinerInnerAndHatch(Do, Di, D2o, D2i, eccentric, linerPx, linerPx2) {
    const ho = Do / 2;
    const hi = Di / 2;
    const ho2 = D2o / 2;
    const hi2 = D2i / 2;
    const len = Math.abs(Do - D2o) * 1.5 || Do;
    if (eccentric) {
      drawWallPair(pt(-len / 2, ho), pt(len / 2, ho), pt(-len / 2, hi), pt(len / 2, hi), linerPx);
      drawWallPair(
        pt(-len / 2, -ho), pt(len / 2, ho - ho2 * 2),
        pt(-len / 2, -hi), pt(len / 2, hi - hi2 * 2),
        linerPx2,
      );
    } else {
      drawWallPair(
        pt(-len / 2, -ho), pt(len / 2, -ho2),
        pt(-len / 2, -hi), pt(len / 2, -hi2),
        linerPx2,
      );
      drawWallPair(
        pt(-len / 2, ho), pt(len / 2, ho2),
        pt(-len / 2, hi), pt(len / 2, hi2),
        linerPx2,
      );
    }
  }

  function drawTransitionLinerInnerAndHatch(Do, Di, D2o, D2i, linerPx, linerPx2) {
    const ho = Do / 2;
    const hi = Di / 2;
    const ho2 = D2o / 2;
    const hi2 = D2i / 2;
    const len = Math.max(Do * 0.6, Math.abs(Do - D2o), Do * 0.35);
    // Top outer wall
    drawWallPair(
      pt(-len / 2, -ho), pt(len / 2, -ho2),
      pt(-len / 2, -hi), pt(len / 2, -hi2),
      linerPx2,
    );
    // Bottom outer wall
    drawWallPair(
      pt(-len / 2, ho), pt(len / 2, ho2),
      pt(-len / 2, hi), pt(len / 2, hi2),
      linerPx2,
    );
    // Cross-diagonal wall: top-left corner to bottom-right of round end
    drawWallPair(
      pt(-len / 2, -ho), pt(len / 2, ho2),
      pt(-len / 2, -hi), pt(len / 2, hi2),
      linerPx2,
    );
    // Cross-diagonal wall: bottom-left corner to top-right of round end
    drawWallPair(
      pt(-len / 2, ho), pt(len / 2, -ho2),
      pt(-len / 2, hi), pt(len / 2, -hi2),
      linerPx2,
    );
  }

  function drawEndCapLinerInnerAndHatch(Do, Di, linerPx) {
    const ho = Do / 2;
    const hi = Di / 2;
    const depth = Do * 0.25;
    drawWallPair(pt(0, -ho), pt(depth, -ho), pt(0, -hi), pt(depth, -hi), linerPx);
    drawWallPair(pt(0, ho), pt(depth, ho), pt(0, hi), pt(depth, hi), linerPx);
  }

  function drawRectTapLinerInnerAndHatch(Do, Di, D2o, D2i, linerPx, linerPxB) {
    const bDo = (D2o > 0 && D2o !== Do) ? D2o : Do * 0.7;
    const bDi = (D2i > 0 && D2i !== Di) ? D2i : Di * 0.7;
    const gap = bDo * 0.3;
    const halfBo = bDo / 2;
    const halfBi = bDi / 2;
    const xoL = -gap / 2;
    const xoR = gap / 2;
    const xiL = xoL + linerPxB;
    const xiR = xoR - linerPxB;
    drawWallPair(pt(xoL, -halfBo), pt(xoL, halfBo), pt(xiL, -halfBi), pt(xiL, halfBi), linerPxB);
    drawWallPair(pt(xoR, -halfBo), pt(xoR, halfBo), pt(xiR, -halfBi), pt(xiR, halfBi), linerPxB);
  }

  /**
   * Liner on fabricated walls only. Ports (no hatch / truncated):
   * - edge 0: top (main duct connection)
   * - edge 3: bottom (branch outlet)
   * - edge 4: left (duct cut / throat opening)
   */
  function drawTapIncreasedAreaLinerInnerAndHatch(geomOuter, linerPx) {
    const o = geomOuter.shellVerts;
    const skipOffset = new Set([0]);
    const skipHatch = new Set([0, 3, 4]);
    const i = insetTapShellVerts(o, linerPx, skipOffset);

    if (!skipHatch.has(1)) drawWallPair(o[1], o[2], i[1], i[2], linerPx);
    if (!skipHatch.has(2)) drawWallPair(o[2], o[3], i[2], i[3], linerPx);

    mCtx.lineWidth = 1.5;
    mCtx.globalAlpha = 0.9;
    // Left wall: full inner line inlet → outlet (no hatch on port edge 4)
    strokeInnerWall(i[4].x, i[4].y, i[0].x, i[0].y);
    const throatY = geomOuter.shoulderY;
    mCtx.beginPath();
    mCtx.moveTo(i[0].x, throatY);
    mCtx.lineTo(i[2].x, throatY);
    mCtx.stroke();
  }

  function drawSquareWingLinerInnerAndHatch(planW, planWi, linerPx) {
    const ho = planW / 2;
    const hi = planWi / 2;
    const stub = planW * 0.5;
    const stubI = planWi * 0.5;
    drawWallPair(
      pt(-ho - stub, -ho), pt(ho, -ho),
      pt(-hi - stubI, -hi), pt(hi, -hi),
      linerPx,
    );
    drawWallPair(
      pt(ho, -ho), pt(ho, ho + stub),
      pt(hi, -hi), pt(hi, hi + stubI),
      linerPx,
    );
    drawWallPair(
      pt(-ho - stub, ho), pt(-ho, ho),
      pt(-hi - stubI, hi), pt(-hi, hi),
      linerPx,
    );
    drawWallPair(
      pt(-ho, ho + stub), pt(-ho, ho),
      pt(-hi, hi + stubI), pt(-hi, hi),
      linerPx,
    );
  }

  function drawFittingLinerInnerAndHatch(f, sz) {
    if (!shouldDrawFittingLinerOnCanvas(sz)) return;
    const lp = sz.linerPx;
    const lpB = Math.max(0, (sz.outerD2 - sz.innerD2) / 2);
    const Do = sz.outerD;
    const Di = sz.innerD;
    const D2o = sz.outerD2;
    const D2i = sz.innerD2;

    mCtx.save();
    mCtx.setLineDash([]);

    if (f.type === 'plenum' || f.type === 'flex-conn' || f.type === 'boot') {
      const box = planBoxDims(sz, Do, D2o, true);
      mCtx.lineWidth = 1.5;
      mCtx.globalAlpha = 0.9;
      mCtx.strokeRect(-box.w / 2, -box.h / 2, box.w, box.h);
      mCtx.restore();
      drawRectLinerHatch(sz.outerW, sz.outerH, sz.innerW, sz.innerH);
      return;
    }

    switch (f.type) {
      case '90el': drawElbowLinerForFitting(f, sz, Math.PI / 2, lp); break;
      case '45el': drawElbowLinerForFitting(f, sz, Math.PI / 4, lp); break;
      case '22el': drawElbowLinerForFitting(f, sz, Math.PI / 8, lp); break;
      case 'tee': drawTeeLinerInnerAndHatch(Do, Di, D2o, D2i, lp, lpB); break;
      case 'lateral': drawLateralLinerInnerAndHatch(Do, Di, D2o, D2i, lp, lpB); break;
      case 'wye': drawWyeLinerInnerAndHatch(Do, Di, D2o, D2i, lp, lpB); break;
      case 'saddle45y': drawSaddle45yLinerInnerAndHatch(Do, Di, D2o, D2i, lp, lpB); break;
      case 'reducer': drawReducerLinerInnerAndHatch(Do, Di, D2o, D2i, false, lp, lpB); break;
      case 'eccReducer': drawReducerLinerInnerAndHatch(Do, Di, D2o, D2i, true, lp, lpB); break;
      case 'transition': drawTransitionLinerInnerAndHatch(Do, Di, D2o, D2i, lp, lpB); break;
      case 'endcap': drawEndCapLinerInnerAndHatch(Do, Di, lp); break;
      case 'sqwing': {
        const planW = getSquareWingPlanWidthPx(sz, Do);
        const planWi = sz.innerW != null ? sz.innerW : Di;
        drawSquareWingLinerInnerAndHatch(planW, planWi, lp);
        break;
      }
      case 'rectTap': drawRectTapLinerInnerAndHatch(Do, Di, D2o, D2i, lp, lpB); break;
      case 'tapIncreasedArea': {
        const g = tapIncreasedAreaGeomFromPx(sz.outerW, sz.outerH);
        drawTapIncreasedAreaLinerInnerAndHatch(g, lp);
        break;
      }
      default: break;
    }

    mCtx.restore();
  }

  function strokeFittingSymbol(f, D, D2, canvasSizes, isSelected, isMultiSelected, inner) {
    switch (f.type) {
      case '90el': drawElbowForFitting(f, canvasSizes, D, Math.PI / 2); break;
      case '45el': drawElbowForFitting(f, canvasSizes, D, Math.PI / 4); break;
      case '22el': drawElbowForFitting(f, canvasSizes, D, Math.PI / 8); break;
      case 'tee': drawTee(D, D2); break;
      case 'saddle45y': drawSaddle45Y(D, D2); break;
      case 'lateral': drawLateral(D, D2); break;
      case 'wye': drawWye(D, D2); break;
      case 'reducer': drawReducer(D, D2, false); break;
      case 'eccReducer': drawReducer(D, D2, true); break;
      case 'endcap': drawEndCap(D); break;
      case 'coupling': {
        const rt = f.roundType || 'spiral';
        if (f.autoCoupling && rt === 'snaplock') {
          mCtx.save();
          mCtx.strokeStyle = isSelected ? '#e94560' : isMultiSelected ? '#ffd43b' : '#d4a84b';
          mCtx.lineWidth = 2;
          drawSnaplockJointMarker(D);
          mCtx.restore();
        } else {
          drawCoupling(D);
        }
        break;
      }
      case 'ductJoint': {
        const jointDims = parseRectDimsForJoint(f.sizeA);
        let spanPx = inchesToPx(jointDims.w);
        if (canvasSizes?.outerW != null) spanPx = canvasSizes.outerW;
        if (f.autoCoupling) {
          mCtx.save();
          mCtx.strokeStyle = isSelected ? '#e94560' : isMultiSelected ? '#ffd43b' : '#7eb8da';
          mCtx.lineWidth = 2;
          drawDuctJointMarker(spanPx);
          mCtx.restore();
        } else {
          drawDuctJointMarker(spanPx);
        }
        break;
      }
      case 'volume-damper': drawVolumeDamper(D); break;
      case 'ball-valve': drawPipeBallValve(D); break;
      case 'gate-valve': drawPipeGateValve(D); break;
      case 'cap': drawPipeCap(D); break;
      case 'plug': drawPipePlug(D); break;
      case 'fixture_connection': drawFixtureConnectionSchematic(f, D); break;
      case 'transition': drawTransition(D, D2); break;
      case 'sqwing': {
        const planW = getSquareWingPlanWidthPx(canvasSizes, D);
        const planWi = shouldDrawFittingLinerOnCanvas(canvasSizes) ? canvasSizes.innerW : null;
        const planWidthIn = getSquareWingPlanWidthInches(f, canvasSizes.dimSet);
        drawSquareWing(planW, { planWi, planWidthIn });
        break;
      }
      case 'rectTap': drawRectTap(D, D2); break;
      case 'tapIncreasedArea': {
        if (inner) break;
        if (canvasSizes?.outerW != null) {
          strokeTapIncreasedAreaGeom(tapIncreasedAreaGeomFromPx(canvasSizes.outerW, canvasSizes.outerH));
        } else {
          const { wPx, hPx } = parseTapIncreasedAreaPx(tapIncreasedAreaSizeStr(f, canvasSizes, inner), D);
          strokeTapIncreasedAreaGeom(tapIncreasedAreaGeomFromPx(wPx, hPx));
        }
        break;
      }
      case 'spin-in': drawSpinIn(D); break;
      case 'boot': {
        const box = planBoxDims(canvasSizes, D, D2, inner);
        drawBoot(box.w, box.h);
        break;
      }
      case 'flex-conn':
      case 'plenum': {
        const box = planBoxDims(canvasSizes, D, D2, inner);
        const hw = box.w / 2;
        const hh = box.h / 2;
        mCtx.strokeRect(-hw, -hh, box.w, box.h);
        break;
      }
      case 'hvac_component': drawHvacMarker(f); break;
    }
  }

  // ---- Fitting rendering functions ----
  
  function drawFitting(f, isSelected, isMultiSelected) {
    const isPipeFit = !!(f.autoPipeElbow || f.autoPipeTee || f.pipeFitting);
    const isFixtureConn = f.type === 'fixture_connection' || !!f.fixtureConnection;
    const canvasSizes = resolveRectFittingCanvasSizes(f, inchesToPx);
    const D = (isPipeFit || isFixtureConn)
      ? inchesToPx(parseFloat(f.sizeA) || f.diameterIn || 0.75)
      : canvasSizes.outerD;
    const D2 = isPipeFit
      ? inchesToPx(parseFloat(f.sizeB) || f.branchDiameterIn || parseFloat(f.sizeA) || f.diameterIn || 0.75)
      : canvasSizes.outerD2;
    const rot = (f.rotation || 0) * Math.PI / 180;
    const isRoundFitting = getFittingShape(f) === 'round' && f.type !== 'hvac_component';
    const isSpiralFitting = isRoundFitting && (f.roundType || 'spiral') === 'spiral';
    const drawLiner = !isPipeFit && shouldDrawFittingLinerOnCanvas(canvasSizes);
  
    mCtx.save();
    mCtx.translate(f.x, f.y);
    mCtx.rotate(rot);
    if (f.mirrored) mCtx.scale(1, -1);
    if (isPipeFit || isFixtureConn) {
      const mat = String(f.material || '').toLowerCase();
      const pipeCol = mat.includes('copper') ? '#ffb432' : '#20c997';
      mCtx.strokeStyle = isSelected ? '#e94560' : isMultiSelected ? '#ffd43b' : (isFixtureConn ? '#5ec8ff' : pipeCol);
      mCtx.lineWidth = Math.max(1.25, Math.min(3, D * 0.22));
    } else {
      mCtx.strokeStyle = isSelected ? '#e94560' : isMultiSelected ? '#ffd43b' : '#00ff88';
      mCtx.lineWidth = 2.5;
    }
    mCtx.setLineDash([]);
    mCtx.lineJoin = 'round';
    mCtx.lineCap = 'round';

    const extIns = getFittingExternalInsulation(f);
    if (!isPipeFit && extIns && extIns.enabled && !FITTING_TYPES_WITHOUT_INSULATION_FILL.has(f.type)) {
      fillFittingInsulation(f, D, D2, extIns, canvasSizes);
    }
    mCtx.globalAlpha = 1;

    const pipeCanvas = isPipeFit ? { outerD: D, outerD2: D2 } : canvasSizes;
    strokeFittingSymbol(f, D, D2 || D, pipeCanvas, isSelected, isMultiSelected, false);

    if (drawLiner) {
      drawFittingLinerInnerAndHatch(f, canvasSizes);
    }

    if (!isPipeFit && isSpiralFitting) drawSpiralFittingSeams(f.type, D, D2);
  
    mCtx.restore();
  
    // Draw selection indicators
    if (isSelected) {
      mCtx.save();
      mCtx.setLineDash([4, 4]);
      mCtx.strokeStyle = '#e94560';
      mCtx.lineWidth = 1.5;
      const r = getFittingBoundingRadius(f);
      mCtx.beginPath();
      mCtx.arc(f.x, f.y, r, 0, Math.PI * 2);
      mCtx.stroke();
      mCtx.setLineDash([]);
      mCtx.restore();
    }
  
    // Label (suppressed for fittings inside vertical stacks - they use callout annotations instead)
    const labelsOn = getAnnoSettings().labelsVisible !== false;
    if (labelsOn && !f._noLabel && !f.autoCoupling && !f.autoPipeElbow && !f.autoPipeTee) {
      const isPipe = !!(f.pipeFitting || f.manualPipeInsert);
      const isFixture = f.type === 'fixture_connection' || !!f.fixtureConnection;
      const roundPrefix = (!isPipe && !isFixture && isRoundFitting) ? ((f.roundType || 'spiral') === 'spiral' ? 'SPR ' : 'SNP ') : '';
      const pipeName = isFixture
        ? (f.fixtureLabel || 'Fixture Conn')
        : isPipe
        ? (({ '90el': '90°', '45el': '45°', '22el': '22.5°', tee: 'Tee', coupling: 'Cplg', reducer: 'Red', 'ball-valve': 'Ball', 'gate-valve': 'Gate' })[f.type] || f.type)
        : (getFittingNames()[f.type] || f.type);
      const sizeTxt = (isPipe || isFixture)
        ? ((f.sizeKey ? f.sizeKey + '"' : String(f.sizeA || '')) + (f.branchSizeKey ? '/' + f.branchSizeKey + '"' : ''))
        : (f.sizeA + (f.sizeB ? '/' + f.sizeB : ''));
      const labelText = f.label || (roundPrefix + pipeName + ' ' + sizeTxt);
      const anno = getAnnoSettings();
      const effSize = (f.labelSize != null) ? f.labelSize : anno.annoSize;
      const effTextOpacity = (f.labelTextOpacity != null) ? f.labelTextOpacity : anno.annoTextOpacity;
      const effFillOpacity = (f.labelFillOpacity != null) ? f.labelFillOpacity : anno.annoFillOpacity;
      const fontSize = Math.max(8, effSize * getBaseScale() * 0.85);
      const labelMidX = f.x;
      const labelMidY = f.y + getFittingBoundingRadius(f) * 0.6;
      f._labelMidpoint = { x: labelMidX, y: labelMidY };

      const hasOffset = f.labelOffset != null;
      const labelX = hasOffset ? labelMidX + f.labelOffset.dx : labelMidX;
      const labelY = hasOffset ? labelMidY + f.labelOffset.dy : labelMidY;

      const labelColor = isSelected ? '#e94560' : isMultiSelected ? '#ffd43b' : (isPipe ? '#20c997' : '#00ff88');
      mCtx.save();
      // Leader line when label is detached
      if (hasOffset) {
        mCtx.strokeStyle = labelColor;
        mCtx.lineWidth = 1;
        mCtx.setLineDash([4, 4]);
        mCtx.globalAlpha = 0.6;
        mCtx.beginPath();
        mCtx.moveTo(f.x, f.y);
        mCtx.lineTo(labelX, labelY);
        mCtx.stroke();
        mCtx.setLineDash([]);
        mCtx.globalAlpha = 1;
      }

      mCtx.font = `bold ${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
      mCtx.textAlign = 'center';
      mCtx.textBaseline = 'middle';
      const tw = mCtx.measureText(labelText).width;
      const boxW = tw + 8;
      const boxH = fontSize + 6;
      const boxX = labelX - boxW / 2;
      const boxY = labelY - boxH / 2;

      mCtx.globalAlpha = effFillOpacity;
      mCtx.fillStyle = 'rgb(22, 33, 62)';
      mCtx.beginPath();
      mCtx.roundRect(boxX, boxY, boxW, boxH, 3);
      mCtx.fill();
      mCtx.strokeStyle = labelColor;
      mCtx.lineWidth = 0.75;
      mCtx.globalAlpha = effFillOpacity * 0.8;
      mCtx.stroke();

      mCtx.globalAlpha = effTextOpacity;
      mCtx.fillStyle = '#ffffff';
      mCtx.fillText(labelText, labelX, labelY);
      mCtx.restore();

      f._labelBox = { x: boxX, y: boxY, w: boxW, h: boxH };
    } else {
      f._labelBox = null;
      f._labelMidpoint = null;
    }
  }
  
  function drawSpiralFittingSeams(type, D, D2) {
    const halfW = D / 2;
    const halfB = D2 / 2;
    const seamColor = mCtx.strokeStyle;
    mCtx.save();
    mCtx.strokeStyle = seamColor;
    mCtx.lineWidth = 1.1;
    mCtx.globalAlpha = 0.72;
    mCtx.setLineDash([]);
  
    function seamOnRun(x, y, half, angle) {
      const ux = Math.cos(angle);
      const uy = Math.sin(angle);
      const nx = -uy;
      const ny = ux;
      const skew = half * 0.45;
      mCtx.beginPath();
      mCtx.moveTo(x - nx * half - ux * skew, y - ny * half - uy * skew);
      mCtx.lineTo(x + nx * half + ux * skew, y + ny * half + uy * skew);
      mCtx.stroke();
    }
  
    function seamAt(x, y, half) {
      seamOnRun(x, y, half, 0);
    }
  
    function capSeam(x1, y1, x2, y2) {
      mCtx.beginPath();
      mCtx.moveTo(x1, y1);
      mCtx.lineTo(x2, y2);
      mCtx.stroke();
    }
  
    function drawElbowSeams(sweep) {
      const CLR = D * 1.5;
      const innerR = D;
      const outerR = D * 2;
      const arcStart = -Math.PI / 2;
      const pad = Math.max(2, D * 0.08);
      const count = Math.max(1, Math.ceil(sweep / (Math.PI / 6)));
      for (let i = 1; i <= count; i++) {
        const a = arcStart + sweep * (i / (count + 1));
        const rx = Math.cos(a);
        const ry = Math.sin(a);
        const tx = -Math.sin(a);
        const ty = Math.cos(a);
        const skew = D * 0.08;
        mCtx.beginPath();
        mCtx.moveTo(rx * (innerR + pad) - tx * skew, CLR + ry * (innerR + pad) - ty * skew);
        mCtx.lineTo(rx * (outerR - pad) + tx * skew, CLR + ry * (outerR - pad) + ty * skew);
        mCtx.stroke();
      }
    }
  
    if (type === '90el' || type === '45el' || type === '22el') {
      const sweep = type === '90el' ? Math.PI / 2 : (type === '45el' ? Math.PI / 4 : Math.PI / 8);
      seamAt(-D * 0.25, 0, halfW);
      drawElbowSeams(sweep);
      mCtx.restore();
      return;
    }
  
    if (type === 'endcap') {
      capSeam(D * 0.06, -halfW * 0.55, D * 0.2, halfW * 0.55);
      mCtx.restore();
      return;
    }
  
    if (type === 'coupling') {
      seamAt(-D * 0.24, 0, halfW * 0.75);
      seamAt(D * 0.24, 0, halfW * 0.75);
      seamOnRun(0, 0, halfW * 1.08, Math.PI / 2);
      mCtx.restore();
      return;
    }
  
    if (type === 'volume-damper') {
      seamAt(-D * 0.32, 0, halfW * 0.72);
      seamAt(D * 0.32, 0, halfW * 0.72);
      mCtx.restore();
      return;
    }
  
    if (type === 'reducer' || type === 'eccReducer') {
      const len = Math.abs(D - D2) * 1.5 || D;
      const xLimit = len * 0.22;
      seamAt(-xLimit, 0, halfW * 0.75);
      seamAt(xLimit, 0, Math.max(2, halfB * 0.75));
      mCtx.restore();
      return;
    }
  
    if (type === 'transition') {
      const len = Math.max(D * 0.6, Math.abs(D - D2), D * 0.35);
      const xLimit = len * 0.32;
      seamAt(-xLimit, 0, halfW * 0.72);
      seamAt(xLimit, 0, Math.max(2, halfB * 0.72));
      mCtx.restore();
      return;
    }
  
    if (type === 'wye') {
      seamAt(-D * 0.45, 0, halfW * 0.75);
      seamOnRun(D * 0.65, -D * 0.85, halfB, -Math.PI / 6);
      seamOnRun(D * 0.65, D * 0.85, halfB, Math.PI / 6);
      mCtx.restore();
      return;
    }
  
    if (type === 'saddle45y') {
      // Saddle taps keep the main duct clean; only the takeoff branch shows spiral detail.
      seamOnRun(D * 0.58, -D * 0.58, halfB * 0.75, -Math.PI / 4);
      seamOnRun(D * 0.95, -D * 0.95, halfB * 0.75, -Math.PI / 4);
      mCtx.restore();
      return;
    }

    if (type === 'spin-in') {
      // Spin-ins are a collar/opening symbol; keep spiral detail inside the collar only.
      seamOnRun(-D * 0.18, 0, halfW * 0.55, Math.PI / 2);
      seamOnRun(D * 0.18, 0, halfW * 0.55, Math.PI / 2);
      mCtx.restore();
      return;
    }

    const mainXs = [-D * 0.9, -D * 0.25, D * 0.4, D * 0.95];
    for (const x of mainXs) seamAt(x, 0, halfW);
  
    if (type === 'tee') {
      seamOnRun(0, D * 1.05, halfB, Math.PI / 2);
    } else if (type === 'lateral') {
      seamOnRun(D * 0.65, D * 1.15, halfB, Math.PI / 4);
    }
  
    mCtx.restore();
  }
  
  function drawHvacMarker(f) {
    const W = inchesToPx(parseFloat(f.sizeA) || 24);
    const H = inchesToPx(parseFloat(f.sizeB) || 16);
    const hw = W / 2, hh = H / 2;
    const cat = f.hvacCategory || 'equipment';
    const typ = (f.hvacType || '').toLowerCase();
  
    // Category-specific rendering
    if (cat === 'equipment' || cat === 'makeup-air' || cat === 'energy-recovery') {
      _drawRTUSymbol(hw, hh, typ);
    } else if (cat === 'fan') {
      _drawFanSymbol(hw, hh, typ);
    } else if (cat === 'air-distribution') {
      _drawDiffuserSymbol(hw, hh, typ);
    } else if (cat === 'terminal') {
      _drawTerminalSymbol(hw, hh);
    } else if (cat === 'heating') {
      _drawHeaterSymbol(hw, hh);
    } else if (cat === 'specialty') {
      _drawSpecialtySymbol(hw, hh, typ);
    } else {
      _drawGenericBox(hw, hh);
    }
  
    // Tag label below unit
    mCtx.save();
    mCtx.rotate(-(f.rotation || 0) * Math.PI / 180);
    const fontSize = Math.max(8, Math.min(14, W * 0.22));
    mCtx.font = `bold ${fontSize}px sans-serif`;
    mCtx.fillStyle = '#00ff88';
    mCtx.textAlign = 'center';
    mCtx.textBaseline = 'top';
    mCtx.fillText(f.hvacTag || 'HVAC', 0, hh + 4);
    mCtx.restore();
  }
  
  // ── Rooftop Unit / Package Unit / AHU (plan view: rectangle with supply+return circles) ──
  function _drawRTUSymbol(hw, hh, typ) {
    // Outer cabinet
    mCtx.fillStyle = 'rgba(40, 60, 100, 0.6)';
    mCtx.strokeStyle = '#4dabf7';
    mCtx.lineWidth = 1.5;
    _roundRect(-hw, -hh, hw * 2, hh * 2, 3);
    mCtx.fill();
    mCtx.stroke();
  
    // Internal divider (evaporator/condenser split)
    mCtx.beginPath();
    mCtx.moveTo(0, -hh);
    mCtx.lineTo(0, hh);
    mCtx.strokeStyle = 'rgba(77,171,247,0.4)';
    mCtx.lineWidth = 1;
    mCtx.stroke();
  
    // Supply opening (circle, left side)
    const portR = Math.min(hw, hh) * 0.28;
    mCtx.beginPath();
    mCtx.arc(-hw * 0.45, 0, portR, 0, Math.PI * 2);
    mCtx.fillStyle = 'rgba(0,255,136,0.3)';
    mCtx.fill();
    mCtx.strokeStyle = '#00ff88';
    mCtx.lineWidth = 1;
    mCtx.stroke();
  
    // Return opening (circle, right side)
    mCtx.beginPath();
    mCtx.arc(hw * 0.45, 0, portR, 0, Math.PI * 2);
    mCtx.fillStyle = 'rgba(77,171,247,0.2)';
    mCtx.fill();
    mCtx.strokeStyle = '#4dabf7';
    mCtx.stroke();
  
    // Fan symbol (small circle with blades in center-left)
    _drawMiniBlades(-hw * 0.45, 0, portR * 0.5);
  }
  
  // ── Fan (circle with blades) ──
  function _drawFanSymbol(hw, hh, typ) {
    const r = Math.min(hw, hh);
    const isExhaust = typ.includes('exhaust');
  
    // Housing (circle or square depending on mount type)
    if (typ.includes('curb') || typ.includes('roof') || typ.includes('centrifugal')) {
      // Square housing
      mCtx.fillStyle = 'rgba(40, 70, 50, 0.5)';
      mCtx.strokeStyle = '#69db7c';
      mCtx.lineWidth = 1.5;
      _roundRect(-hw, -hh, hw * 2, hh * 2, 3);
      mCtx.fill();
      mCtx.stroke();
    } else {
      // Circular housing
      mCtx.beginPath();
      mCtx.arc(0, 0, r, 0, Math.PI * 2);
      mCtx.fillStyle = 'rgba(40, 70, 50, 0.5)';
      mCtx.fill();
      mCtx.strokeStyle = '#69db7c';
      mCtx.lineWidth = 1.5;
      mCtx.stroke();
    }
  
    // Fan blades
    _drawMiniBlades(0, 0, r * 0.55);
  
    // Arrow showing airflow direction
    const arrowY = isExhaust ? -hh - 6 : hh + 6;
    const arrowDir = isExhaust ? -1 : 1;
    mCtx.beginPath();
    mCtx.moveTo(0, arrowDir > 0 ? hh : -hh);
    mCtx.lineTo(0, arrowY);
    mCtx.moveTo(-4, arrowY - arrowDir * 5);
    mCtx.lineTo(0, arrowY);
    mCtx.lineTo(4, arrowY - arrowDir * 5);
    mCtx.strokeStyle = '#69db7c';
    mCtx.lineWidth = 1.2;
    mCtx.stroke();
  }
  
  // ── Diffuser / Grille / Register (plan view: square or rectangular with vanes) ──
  function _drawDiffuserSymbol(hw, hh, typ) {
    const isLinear = typ.includes('linear') || typ.includes('slot');
    const isRound = typ.includes('round');
  
    if (isRound) {
      const r = Math.min(hw, hh);
      mCtx.beginPath();
      mCtx.arc(0, 0, r, 0, Math.PI * 2);
      mCtx.fillStyle = 'rgba(80, 70, 20, 0.4)';
      mCtx.fill();
      mCtx.strokeStyle = '#ffd43b';
      mCtx.lineWidth = 1.5;
      mCtx.stroke();
      // Concentric rings
      for (let i = 1; i <= 3; i++) {
        mCtx.beginPath();
        mCtx.arc(0, 0, r * i / 4, 0, Math.PI * 2);
        mCtx.strokeStyle = 'rgba(255,212,59,0.3)';
        mCtx.lineWidth = 0.7;
        mCtx.stroke();
      }
    } else {
      // Square/rectangular grille
      mCtx.fillStyle = 'rgba(80, 70, 20, 0.4)';
      mCtx.strokeStyle = '#ffd43b';
      mCtx.lineWidth = 1.5;
      _roundRect(-hw, -hh, hw * 2, hh * 2, 2);
      mCtx.fill();
      mCtx.stroke();
  
      // Vane lines
      const vaneCount = isLinear ? 2 : Math.max(2, Math.floor(hh * 2 / 8));
      mCtx.strokeStyle = 'rgba(255,212,59,0.35)';
      mCtx.lineWidth = 0.7;
      for (let i = 1; i < vaneCount; i++) {
        const y = -hh + (hh * 2 * i / vaneCount);
        mCtx.beginPath();
        mCtx.moveTo(-hw + 2, y);
        mCtx.lineTo(hw - 2, y);
        mCtx.stroke();
      }
    }
  }
  
  // ── Terminal Unit / VAV Box (rectangle with damper symbol) ──
  function _drawTerminalSymbol(hw, hh) {
    mCtx.fillStyle = 'rgba(70, 40, 80, 0.4)';
    mCtx.strokeStyle = '#da77f2';
    mCtx.lineWidth = 1.5;
    _roundRect(-hw, -hh, hw * 2, hh * 2, 3);
    mCtx.fill();
    mCtx.stroke();
  
    // Damper butterfly
    mCtx.beginPath();
    mCtx.moveTo(-hw * 0.6, -hh * 0.3);
    mCtx.lineTo(0, 0);
    mCtx.lineTo(-hw * 0.6, hh * 0.3);
    mCtx.moveTo(hw * 0.6, -hh * 0.3);
    mCtx.lineTo(0, 0);
    mCtx.lineTo(hw * 0.6, hh * 0.3);
    mCtx.strokeStyle = 'rgba(218,119,242,0.5)';
    mCtx.lineWidth = 1;
    mCtx.stroke();
  
    // Inlet circle
    mCtx.beginPath();
    mCtx.arc(-hw * 0.7, 0, Math.min(hw, hh) * 0.2, 0, Math.PI * 2);
    mCtx.strokeStyle = '#da77f2';
    mCtx.lineWidth = 1;
    mCtx.stroke();
  }
  
  // ── Heater (rectangle with heating element zigzag) ──
  function _drawHeaterSymbol(hw, hh) {
    mCtx.fillStyle = 'rgba(80, 30, 30, 0.4)';
    mCtx.strokeStyle = '#ff8787';
    mCtx.lineWidth = 1.5;
    _roundRect(-hw, -hh, hw * 2, hh * 2, 3);
    mCtx.fill();
    mCtx.stroke();
  
    // Heating element zigzag
    const segs = 5;
    const step = (hw * 1.6) / segs;
    mCtx.beginPath();
    mCtx.moveTo(-hw * 0.8, -hh * 0.3);
    for (let i = 0; i < segs; i++) {
      const x = -hw * 0.8 + step * (i + 0.5);
      const y = (i % 2 === 0) ? hh * 0.3 : -hh * 0.3;
      mCtx.lineTo(x, y);
    }
    mCtx.lineTo(hw * 0.8, -hh * 0.3);
    mCtx.strokeStyle = 'rgba(255,135,135,0.6)';
    mCtx.lineWidth = 1.2;
    mCtx.stroke();
  }
  
  // ── Specialty (damper, louver, etc) ──
  function _drawSpecialtySymbol(hw, hh, typ) {
    if (typ.includes('damper')) {
      // Damper: rectangle with butterfly
      mCtx.fillStyle = 'rgba(50, 60, 30, 0.4)';
      mCtx.strokeStyle = '#a9e34b';
      mCtx.lineWidth = 1.5;
      _roundRect(-hw, -hh, hw * 2, hh * 2, 2);
      mCtx.fill();
      mCtx.stroke();
      // Butterfly blades
      mCtx.beginPath();
      mCtx.moveTo(-hw * 0.7, -hh * 0.7);
      mCtx.lineTo(hw * 0.7, hh * 0.7);
      mCtx.moveTo(-hw * 0.7, hh * 0.7);
      mCtx.lineTo(hw * 0.7, -hh * 0.7);
      mCtx.strokeStyle = 'rgba(169,227,75,0.5)';
      mCtx.lineWidth = 1.5;
      mCtx.stroke();
    } else {
      _drawGenericBox(hw, hh);
    }
  }
  
  // ── Generic fallback ──
  function _drawGenericBox(hw, hh) {
    mCtx.fillStyle = 'rgba(40, 40, 60, 0.5)';
    mCtx.strokeStyle = '#a0a0c0';
    mCtx.lineWidth = 1.5;
    _roundRect(-hw, -hh, hw * 2, hh * 2, 3);
    mCtx.fill();
    mCtx.stroke();
    // X mark
    mCtx.beginPath();
    mCtx.moveTo(-hw * 0.6, -hh * 0.6);
    mCtx.lineTo(hw * 0.6, hh * 0.6);
    mCtx.moveTo(hw * 0.6, -hh * 0.6);
    mCtx.lineTo(-hw * 0.6, hh * 0.6);
    mCtx.strokeStyle = 'rgba(160,160,192,0.3)';
    mCtx.lineWidth = 1;
    mCtx.stroke();
  }
  
  // ── Shared helpers ──
  function _roundRect(x, y, w, h, r) {
    mCtx.beginPath();
    mCtx.moveTo(x + r, y);
    mCtx.lineTo(x + w - r, y);
    mCtx.arcTo(x + w, y, x + w, y + r, r);
    mCtx.lineTo(x + w, y + h - r);
    mCtx.arcTo(x + w, y + h, x + w - r, y + h, r);
    mCtx.lineTo(x + r, y + h);
    mCtx.arcTo(x, y + h, x, y + h - r, r);
    mCtx.lineTo(x, y + r);
    mCtx.arcTo(x, y, x + r, y, r);
    mCtx.closePath();
  }
  
  function _drawMiniBlades(cx, cy, r) {
    const bladeCount = 4;
    mCtx.save();
    mCtx.translate(cx, cy);
    for (let i = 0; i < bladeCount; i++) {
      const angle = (Math.PI * 2 * i / bladeCount);
      mCtx.beginPath();
      mCtx.ellipse(0, 0, r, r * 0.25, angle, 0, Math.PI);
      mCtx.fillStyle = 'rgba(200,220,255,0.25)';
      mCtx.fill();
      mCtx.strokeStyle = 'rgba(200,220,255,0.5)';
      mCtx.lineWidth = 0.7;
      mCtx.stroke();
    }
    // Hub
    mCtx.beginPath();
    mCtx.arc(0, 0, r * 0.15, 0, Math.PI * 2);
    mCtx.fillStyle = 'rgba(200,220,255,0.4)';
    mCtx.fill();
    mCtx.restore();
  }
  
  function drawElbowForFitting(f, canvasSizes, D, sweep) {
    const geom = resolveElbowCanvasGeom(f, canvasSizes, sweep, D);
    if (geom) drawElbowGeom(geom);
  }

  function drawElbowGeom(geom) {
    const {
      cx, cy, stubPx, halfPass, innerR, outerR, arcStart, arcEnd, edX, edY,
    } = geom;

    mCtx.beginPath();
    mCtx.moveTo(-stubPx, -halfPass);
    mCtx.lineTo(0, -halfPass);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(-stubPx, halfPass);
    mCtx.lineTo(0, halfPass);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(-stubPx, -halfPass);
    mCtx.lineTo(-stubPx, halfPass);
    mCtx.stroke();

    mCtx.beginPath();
    mCtx.arc(cx, cy, innerR, arcStart, arcEnd, false);
    mCtx.stroke();

    mCtx.beginPath();
    mCtx.arc(cx, cy, outerR, arcStart, arcEnd, false);
    mCtx.stroke();

    const eiX = cx + innerR * Math.cos(arcEnd);
    const eiY = cy + innerR * Math.sin(arcEnd);
    const eoX = cx + outerR * Math.cos(arcEnd);
    const eoY = cy + outerR * Math.sin(arcEnd);

    mCtx.beginPath();
    mCtx.moveTo(eiX, eiY);
    mCtx.lineTo(eiX + edX * stubPx, eiY + edY * stubPx);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(eoX, eoY);
    mCtx.lineTo(eoX + edX * stubPx, eoY + edY * stubPx);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(eiX + edX * stubPx, eiY + edY * stubPx);
    mCtx.lineTo(eoX + edX * stubPx, eoY + edY * stubPx);
    mCtx.stroke();
  }
  
  function drawTee(D, branchD) {
    const halfW = D / 2;
    const bD = (branchD && branchD > 0) ? branchD : D;
    const halfB = bD / 2;
    const mainLen = D * 1.5;
    const branchLen = bD * 1.5;
  
    // Main duct
    mCtx.beginPath();
    mCtx.moveTo(-mainLen, -halfW);
    mCtx.lineTo(mainLen, -halfW);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(-mainLen, halfW);
    mCtx.lineTo(-halfB, halfW);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(halfB, halfW);
    mCtx.lineTo(mainLen, halfW);
    mCtx.stroke();
  
    // End caps on main
    mCtx.beginPath();
    mCtx.moveTo(-mainLen, -halfW);
    mCtx.lineTo(-mainLen, halfW);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(mainLen, -halfW);
    mCtx.lineTo(mainLen, halfW);
    mCtx.stroke();
  
    // Branch going down
    mCtx.beginPath();
    mCtx.moveTo(-halfB, halfW);
    mCtx.lineTo(-halfB, halfW + branchLen);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(halfB, halfW);
    mCtx.lineTo(halfB, halfW + branchLen);
    mCtx.stroke();
  
    // Branch end cap
    mCtx.beginPath();
    mCtx.moveTo(-halfB, halfW + branchLen);
    mCtx.lineTo(halfB, halfW + branchLen);
    mCtx.stroke();
  }
  
  function drawRectTap(D, branchD) {
    // Straight Rectangular Tap - capacitor-style symbol
    // Two parallel perpendicular lines with empty space (gap) between them
    // Represents a cut/opening in ductwork where a branch taps in
    // Width of each line = branch dimension (sizeB), gap = scaled spacing
    const bD = (branchD && branchD > 0 && branchD !== D) ? branchD : D * 0.7;
    const halfB = bD / 2;
    const gap = bD * 0.3;  // empty space between the two plates
  
    // Left plate (perpendicular line)
    mCtx.beginPath();
    mCtx.moveTo(-gap / 2, -halfB);
    mCtx.lineTo(-gap / 2, halfB);
    mCtx.stroke();
  
    // Right plate (perpendicular line)
    mCtx.beginPath();
    mCtx.moveTo(gap / 2, -halfB);
    mCtx.lineTo(gap / 2, halfB);
    mCtx.stroke();
  }

  function drawTapIncreasedArea(sizeA, fallbackD) {
    const { wPx, hPx } = parseTapIncreasedAreaPx(sizeA, fallbackD);
    strokeTapIncreasedAreaGeom(tapIncreasedAreaGeomFromPx(wPx, hPx));
  }

  function drawSpinIn(D) {
    // Round spin-in: collar ring over a straight tap cut, matching rect tap scale cues.
    const r = D / 2;
    const gap = Math.max(3, D * 0.18);
    const plateHalf = r * 0.92;

    // Cut plates, similar to straight rectangular tap symbol.
    mCtx.beginPath();
    mCtx.moveTo(-gap, -plateHalf);
    mCtx.lineTo(-gap, plateHalf);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(gap, -plateHalf);
    mCtx.lineTo(gap, plateHalf);
    mCtx.stroke();

    // Scaled round collar/turn-in flange.
    mCtx.beginPath();
    mCtx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
    mCtx.stroke();

    // Small tabs show the spin-lock engagement points.
    const tab = r * 0.22;
    mCtx.beginPath();
    mCtx.moveTo(-tab, -r * 0.72);
    mCtx.lineTo(tab, -r * 0.72);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(-tab, r * 0.72);
    mCtx.lineTo(tab, r * 0.72);
    mCtx.stroke();
  }

  function drawSaddle45Y(D, branchD) {
    // SMACNA Saddle Tap 45° Wye - branch takeoff on main duct.
    // D = main duct diameter, branchD = branch diameter (0/empty/same → branch = D)
    // The main duct is shown as a horizontal line with an OPENING where the branch cuts through.
    // The branch angles at exactly 45° upward from the main.
    const halfW = D / 2;
    const bD = (branchD && branchD > 0 && branchD !== D) ? branchD : D;
    const halfB = bD / 2;
    const branchLen = bD * 2.0; // SMACNA standard ~2x branch diameter
  
    // Main duct extends left and right
    const mainHalf = D * 1.2;
    const tickH = halfW * 0.3;
  
    // End ticks on main
    mCtx.beginPath(); mCtx.moveTo(-mainHalf, -tickH); mCtx.lineTo(-mainHalf, tickH); mCtx.stroke();
    mCtx.beginPath(); mCtx.moveTo(mainHalf, -tickH); mCtx.lineTo(mainHalf, tickH); mCtx.stroke();
  
    // Branch at exactly 45° from the main duct centerline.
    // Direction vector: 45° up-right = (sin45, -cos45) = (0.707, -0.707)
    // Perpendicular to branch (for wall offset): (-dirY, dirX) = (cos45, sin45)
    const cos45 = Math.cos(Math.PI / 4);
    const sin45 = Math.sin(Math.PI / 4);
    const dirX = sin45, dirY = -cos45;
    const perpX = cos45, perpY = sin45; // perpendicular to branch direction
  
    // Branch starts at center of main line (0, 0).
    // Walls offset by halfB perpendicular to the branch direction.
    // Left wall start:
    const lSx = 0 - perpX * halfB;
    const lSy = 0 - perpY * halfB;
    // Right wall start:
    const rSx = 0 + perpX * halfB;
    const rSy = 0 + perpY * halfB;
  
    // Branch end points
    const lEx = lSx + dirX * branchLen;
    const lEy = lSy + dirY * branchLen;
    const rEx = rSx + dirX * branchLen;
    const rEy = rSy + dirY * branchLen;
  
    // Where each branch wall intersects the main line (y=0):
    // Left wall goes from (lSx, lSy) at 45°. Find where it crosses y=0 going backwards.
    // lSy is negative (below center), so the wall already starts below y=0.
    // We need the x-position where each wall line crosses y=0.
    // Left wall line: point (lSx, lSy) + t*(dirX, dirY). At y=0: lSy + t*dirY = 0 → t = -lSy/dirY
    const tL = -lSy / dirY;
    const lMainX = lSx + tL * dirX; // where left wall meets main line
    // Right wall: same calc
    const tR = -rSy / dirY;
    const rMainX = rSx + tR * dirX; // where right wall meets main line
  
    // Main duct line: continuous but trimmed at the branch opening
    // Left side: from left end to where left branch wall meets main
    mCtx.beginPath(); mCtx.moveTo(-mainHalf, 0); mCtx.lineTo(lMainX, 0); mCtx.stroke();
    // Right side: from where right branch wall meets main to right end
    mCtx.beginPath(); mCtx.moveTo(rMainX, 0); mCtx.lineTo(mainHalf, 0); mCtx.stroke();
  
    // Left branch wall: from its intersection on the main line up to branch end
    mCtx.beginPath(); mCtx.moveTo(lMainX, 0); mCtx.lineTo(lEx, lEy); mCtx.stroke();
  
    // Right branch wall: from its intersection on the main line up to branch end
    mCtx.beginPath(); mCtx.moveTo(rMainX, 0); mCtx.lineTo(rEx, rEy); mCtx.stroke();
  
    // Branch end cap
    mCtx.beginPath(); mCtx.moveTo(lEx, lEy); mCtx.lineTo(rEx, rEy); mCtx.stroke();
  }
  
  function drawLateral(D, branchD) {
    const halfW = D / 2;
    const halfB = branchD / 2;
    const mainLen = D * 1.5;
    const branchLen = D * 1.5;
    const angle = Math.PI / 4; // 45°
  
    // Main duct
    mCtx.beginPath();
    mCtx.moveTo(-mainLen, -halfW);
    mCtx.lineTo(mainLen, -halfW);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(-mainLen, halfW);
    mCtx.lineTo(mainLen, halfW);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(-mainLen, -halfW);
    mCtx.lineTo(-mainLen, halfW);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(mainLen, -halfW);
    mCtx.lineTo(mainLen, halfW);
    mCtx.stroke();
  
    // Branch departing at 45° from center bottom
    const bx = Math.cos(angle) * branchLen;
    const by = Math.sin(angle) * branchLen;
    const perpX = -Math.sin(angle) * halfB;
    const perpY = Math.cos(angle) * halfB;
  
    mCtx.beginPath();
    mCtx.moveTo(perpX, halfW);
    mCtx.lineTo(perpX + bx, halfW + by + perpY);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(-perpX, halfW);
    mCtx.lineTo(-perpX + bx, halfW + by - perpY);
    mCtx.stroke();
  
    // Branch end cap
    mCtx.beginPath();
    mCtx.moveTo(perpX + bx, halfW + by + perpY);
    mCtx.lineTo(-perpX + bx, halfW + by - perpY);
    mCtx.stroke();
  }
  
  function drawWye(D, branchD) {
    const halfW = D / 2;
    const halfB = branchD / 2;
    const entryLen = D * 0.8;
    const branchLen = D * 1.5;
    const angle = Math.PI / 6; // 30° each side
  
    // Entry stub
    mCtx.beginPath();
    mCtx.moveTo(-entryLen, -halfW);
    mCtx.lineTo(0, -halfW);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(-entryLen, halfW);
    mCtx.lineTo(0, halfW);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(-entryLen, -halfW);
    mCtx.lineTo(-entryLen, halfW);
    mCtx.stroke();
  
    // Upper branch
    const cosA = Math.cos(angle), sinA = Math.sin(angle);
    mCtx.beginPath();
    mCtx.moveTo(0, -halfW);
    mCtx.lineTo(cosA * branchLen, -halfW - sinA * branchLen);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(0, -halfW + halfB * 2 * cosA);
    mCtx.lineTo(cosA * branchLen, -halfW + halfB * 2 * cosA - sinA * branchLen);
    mCtx.stroke();
  
    // Lower branch
    mCtx.beginPath();
    mCtx.moveTo(0, halfW);
    mCtx.lineTo(cosA * branchLen, halfW + sinA * branchLen);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(0, halfW - halfB * 2 * cosA);
    mCtx.lineTo(cosA * branchLen, halfW - halfB * 2 * cosA + sinA * branchLen);
    mCtx.stroke();
  
    // Branch end caps
    mCtx.beginPath();
    mCtx.moveTo(cosA * branchLen, -halfW - sinA * branchLen);
    mCtx.lineTo(cosA * branchLen, -halfW + halfB * 2 * cosA - sinA * branchLen);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(cosA * branchLen, halfW + sinA * branchLen);
    mCtx.lineTo(cosA * branchLen, halfW - halfB * 2 * cosA + sinA * branchLen);
    mCtx.stroke();
  }
  
  function drawReducer(D, D2, eccentric) {
    const halfW = D / 2;
    const halfW2 = D2 / 2;
    const len = Math.abs(D - D2) * 1.5 || D;
  
    if (eccentric) {
      // Bottom flat, top tapers
      mCtx.beginPath();
      mCtx.moveTo(-len/2, halfW);  // bottom-left
      mCtx.lineTo(len/2, halfW);   // bottom-right
      mCtx.stroke();
      mCtx.beginPath();
      mCtx.moveTo(-len/2, -halfW);  // top-left
      mCtx.lineTo(len/2, halfW - halfW2 * 2);  // top-right (tapered)
      mCtx.stroke();
    } else {
      // Symmetric taper
      mCtx.beginPath();
      mCtx.moveTo(-len/2, -halfW);
      mCtx.lineTo(len/2, -halfW2);
      mCtx.stroke();
      mCtx.beginPath();
      mCtx.moveTo(-len/2, halfW);
      mCtx.lineTo(len/2, halfW2);
      mCtx.stroke();
    }
  
    // End caps
    mCtx.beginPath();
    mCtx.moveTo(-len/2, -halfW);
    mCtx.lineTo(-len/2, halfW);
    mCtx.stroke();
    if (eccentric) {
      mCtx.beginPath();
      mCtx.moveTo(len/2, halfW);
      mCtx.lineTo(len/2, halfW - halfW2 * 2);
      mCtx.stroke();
    } else {
      mCtx.beginPath();
      mCtx.moveTo(len/2, -halfW2);
      mCtx.lineTo(len/2, halfW2);
      mCtx.stroke();
    }
  }
  
  function drawSquareWing(planW, vaneOpts) {
    // SMACNA Square-Throat (Square Wing) 90° Elbow for rectangular duct.
    // Plan footprint is W×W (width only); H is section depth, not plan leg length.
    // Entry from left, exit downward. No radius - sharp 90° outer corner.
    const halfW = planW / 2;
    const stub = planW * 0.5;

    // Entry stub: horizontal from left
    // Top wall (outer wall through the turn)
    mCtx.beginPath();
    mCtx.moveTo(-halfW - stub, -halfW);
    mCtx.lineTo(halfW, -halfW);
    mCtx.lineTo(halfW, halfW + stub);
    mCtx.stroke();

    // Bottom wall (inner wall through the turn)
    mCtx.beginPath();
    mCtx.moveTo(-halfW - stub, halfW);
    mCtx.lineTo(-halfW, halfW);
    mCtx.stroke();

    mCtx.beginPath();
    mCtx.moveTo(-halfW, halfW + stub);
    mCtx.lineTo(-halfW, halfW);
    mCtx.stroke();

    // Entry end cap
    mCtx.beginPath();
    mCtx.moveTo(-halfW - stub, -halfW);
    mCtx.lineTo(-halfW - stub, halfW);
    mCtx.stroke();

    // Exit end cap
    mCtx.beginPath();
    mCtx.moveTo(-halfW, halfW + stub);
    mCtx.lineTo(halfW, halfW + stub);
    mCtx.stroke();

    drawSqwingTurningVanes(mCtx, {
      planW,
      planWi: vaneOpts?.planWi,
      planWidthIn: vaneOpts?.planWidthIn,
      inchesToPx,
      turningVaneDefaults: TURNING_VANE_DEFAULTS,
    });
  }
  
  function drawEndCap(D) {
    const halfW = D / 2;
    const depth = D * 0.25;
    mCtx.beginPath();
    mCtx.moveTo(0, -halfW);
    mCtx.lineTo(0, halfW);
    mCtx.lineTo(depth, halfW);
    mCtx.lineTo(depth, -halfW);
    mCtx.closePath();
    mCtx.stroke();
  }
  
  function parseRectDimsForJoint(dimStr) {
    if (!dimStr || !String(dimStr).includes('x')) return { w: 24, h: 12 };
    const parts = String(dimStr).split('x').map(s => parseFloat(s.trim()));
    return { w: parts[0] || 24, h: parts[1] || 12 };
  }

  /** Slip-and-drive / oval joint: single line across duct width (no cleat ticks or labels). */
  function drawDuctJointMarker(spanPx) {
    const half = spanPx / 2;
    mCtx.beginPath();
    mCtx.moveTo(0, -half);
    mCtx.lineTo(0, half);
    mCtx.stroke();
  }

  /** Snaplock round joint: center line with staggered ridge ticks. */
  function drawSnaplockJointMarker(D) {
    const half = D / 2;
    mCtx.beginPath();
    mCtx.moveTo(0, -half);
    mCtx.lineTo(0, half);
    mCtx.stroke();
    const ridgeCount = Math.max(3, Math.round(half / 5));
    const ridgeLen = Math.max(4, D * 0.16);
    for (let i = 0; i < ridgeCount; i++) {
      const y = -half + (i + 0.5) * (D / ridgeCount);
      const side = i % 2 === 0 ? 1 : -1;
      mCtx.beginPath();
      mCtx.moveTo(side * ridgeLen * 0.25, y - ridgeLen * 0.2);
      mCtx.lineTo(side * ridgeLen, y);
      mCtx.lineTo(side * ridgeLen * 0.25, y + ridgeLen * 0.2);
      mCtx.stroke();
    }
  }

  function drawCoupling(D) {
    const halfW = D / 2;
    const len = D * 1.2;
    const bandW = D * 0.15; // coupling band width
    // Outer sleeve (slightly wider than duct to show the coupling collar)
    const sleeveH = halfW * 1.15;
    mCtx.beginPath();
    mCtx.moveTo(-len/2, -halfW);
    mCtx.lineTo(-len/2, halfW);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(len/2, -halfW);
    mCtx.lineTo(len/2, halfW);
    mCtx.stroke();
    // Top and bottom lines
    mCtx.beginPath();
    mCtx.moveTo(-len/2, -halfW);
    mCtx.lineTo(len/2, -halfW);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(-len/2, halfW);
    mCtx.lineTo(len/2, halfW);
    mCtx.stroke();
    // Center band (the coupling collar / raised ring)
    mCtx.beginPath();
    mCtx.moveTo(-bandW, -sleeveH);
    mCtx.lineTo(-bandW, sleeveH);
    mCtx.lineTo(bandW, sleeveH);
    mCtx.lineTo(bandW, -sleeveH);
    mCtx.closePath();
    mCtx.stroke();
  }
  
  function drawVolumeDamper(D) {
    const halfW = D / 2;
    const len = D * 1.25;
    const bladeR = halfW * 0.82;
  
    // Inline round duct sleeve.
    mCtx.beginPath();
    mCtx.moveTo(-len / 2, -halfW);
    mCtx.lineTo(len / 2, -halfW);
    mCtx.lineTo(len / 2, halfW);
    mCtx.lineTo(-len / 2, halfW);
    mCtx.closePath();
    mCtx.stroke();
  
    // Damper blade and shaft, scaled to duct diameter.
    mCtx.beginPath();
    mCtx.moveTo(-bladeR, 0);
    mCtx.lineTo(bladeR, 0);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(0, -halfW * 0.9);
    mCtx.lineTo(0, halfW * 0.9);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.arc(0, 0, Math.max(3, D * 0.08), 0, Math.PI * 2);
    mCtx.stroke();
  
    // Handle/lever cue outside the sleeve.
    mCtx.beginPath();
    mCtx.moveTo(0, -halfW * 0.9);
    mCtx.lineTo(D * 0.22, -halfW * 1.24);
    mCtx.stroke();
  }

  /** Simple centerline ball valve — sleeve + circular body (plumbing, not duct). */
  /** Schematic fixture connection (P-trap / P-trap+vent). Not an exact assembly replica. */
  function drawFixtureConnectionSchematic(f, D) {
    const d = Math.max(6, D || 10);
    const drop = d * 2.0;
    const trapR = d * 1.05;
    const stub = d * 2.0;
    const glyph = f.glyph || 'ptrap-drop';

    // Equipment inlet from left → 90° elbow down
    const inX = -d * 1.8;
    mCtx.beginPath();
    mCtx.arc(inX - d * 0.35, -drop, d * 0.4, 0, Math.PI * 2);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(inX, -drop);
    mCtx.lineTo(-d * 0.15, -drop);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.arc(0, -drop, d * 0.35, -Math.PI / 2, 0, false);
    mCtx.stroke();

    // Vertical drop into P-trap inlet
    mCtx.beginPath();
    mCtx.moveTo(0, -drop + d * 0.35);
    mCtx.lineTo(0, 0);
    mCtx.stroke();

    // True P-trap profile (side view of letter P):
    // down → U bend → short rise → HORIZONTAL trap arm (not both legs up = U-trap)
    mCtx.beginPath();
    mCtx.arc(trapR, 0, trapR, Math.PI, 0, true);
    mCtx.lineTo(trapR * 2, -trapR * 0.35);
    mCtx.lineTo(trapR * 2 + d * 1.4, -trapR * 0.35);
    mCtx.stroke();

    if (glyph === 'ptrap-vent') {
      const teeX = trapR * 2 + d * 1.4 + d * 0.9;
      const teeY = -trapR * 0.35;
      mCtx.beginPath();
      mCtx.moveTo(trapR * 2 + d * 1.4, teeY);
      mCtx.lineTo(teeX, teeY);
      mCtx.stroke();
      mCtx.beginPath();
      mCtx.moveTo(teeX - d * 0.5, teeY);
      mCtx.lineTo(teeX + d * 0.5, teeY);
      mCtx.moveTo(teeX, teeY);
      mCtx.lineTo(teeX, teeY - d * 1.6);
      mCtx.stroke();
      mCtx.beginPath();
      mCtx.arc(teeX, teeY - d * 1.75, d * 0.28, 0, Math.PI * 2);
      mCtx.stroke();
      mCtx.beginPath();
      mCtx.moveTo(teeX + d * 0.5, teeY);
      mCtx.lineTo(teeX + d * 0.5 + stub, teeY);
      mCtx.stroke();
      const px = teeX + d * 0.5 + stub;
      const py = teeY;
      mCtx.beginPath();
      mCtx.moveTo(px, py - d * 0.35);
      mCtx.lineTo(px + d * 0.45, py);
      mCtx.lineTo(px, py + d * 0.35);
      mCtx.stroke();
      return;
    }

    mCtx.beginPath();
    mCtx.moveTo(trapR * 2 + d * 1.4, -trapR * 0.35);
    mCtx.lineTo(trapR * 2 + d * 1.4 + stub, -trapR * 0.35);
    mCtx.stroke();
    const px = trapR * 2 + d * 1.4 + stub;
    const py = -trapR * 0.35;
    mCtx.beginPath();
    mCtx.moveTo(px, py - d * 0.35);
    mCtx.lineTo(px + d * 0.45, py);
    mCtx.lineTo(px, py + d * 0.35);
    mCtx.stroke();
  }

  function drawPipeBallValve(D) {
    const halfW = D / 2;
    const len = D * 1.35;
    mCtx.beginPath();
    mCtx.moveTo(-len / 2, -halfW * 0.85);
    mCtx.lineTo(-D * 0.22, -halfW * 0.85);
    mCtx.lineTo(-D * 0.22, halfW * 0.85);
    mCtx.lineTo(-len / 2, halfW * 0.85);
    mCtx.closePath();
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(len / 2, -halfW * 0.85);
    mCtx.lineTo(D * 0.22, -halfW * 0.85);
    mCtx.lineTo(D * 0.22, halfW * 0.85);
    mCtx.lineTo(len / 2, halfW * 0.85);
    mCtx.closePath();
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.arc(0, 0, Math.max(halfW * 0.95, D * 0.42), 0, Math.PI * 2);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(0, -halfW * 0.55);
    mCtx.lineTo(0, -halfW * 1.35);
    mCtx.lineTo(D * 0.28, -halfW * 1.15);
    mCtx.stroke();
  }

  /** Simple centerline gate valve — sleeve + diamond body. */
  function drawPipeGateValve(D) {
    const halfW = D / 2;
    const len = D * 1.35;
    mCtx.beginPath();
    mCtx.moveTo(-len / 2, -halfW * 0.85);
    mCtx.lineTo(-D * 0.28, -halfW * 0.85);
    mCtx.lineTo(-D * 0.28, halfW * 0.85);
    mCtx.lineTo(-len / 2, halfW * 0.85);
    mCtx.closePath();
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(len / 2, -halfW * 0.85);
    mCtx.lineTo(D * 0.28, -halfW * 0.85);
    mCtx.lineTo(D * 0.28, halfW * 0.85);
    mCtx.lineTo(len / 2, halfW * 0.85);
    mCtx.closePath();
    mCtx.stroke();
    const r = Math.max(halfW * 0.9, D * 0.4);
    mCtx.beginPath();
    mCtx.moveTo(0, -r);
    mCtx.lineTo(r * 0.75, 0);
    mCtx.lineTo(0, r);
    mCtx.lineTo(-r * 0.75, 0);
    mCtx.closePath();
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(0, -r);
    mCtx.lineTo(0, -r * 1.45);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.arc(0, -r * 1.55, Math.max(2, D * 0.12), 0, Math.PI * 2);
    mCtx.stroke();
  }

  /** Pipe end cap — socket sleeve + closed face toward +X. */
  function drawPipeCap(D) {
    const halfW = D / 2;
    const len = D * 0.95;
    mCtx.beginPath();
    mCtx.moveTo(-len / 2, -halfW);
    mCtx.lineTo(len * 0.15, -halfW);
    mCtx.lineTo(len * 0.15, halfW);
    mCtx.lineTo(-len / 2, halfW);
    mCtx.closePath();
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(len * 0.15, -halfW * 1.15);
    mCtx.lineTo(len / 2, -halfW * 1.15);
    mCtx.lineTo(len / 2, halfW * 1.15);
    mCtx.lineTo(len * 0.15, halfW * 1.15);
    mCtx.closePath();
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(len / 2, -halfW * 1.15);
    mCtx.lineTo(len / 2, halfW * 1.15);
    mCtx.stroke();
  }

  /** Pipe plug — short male stub with hex-ish head. */
  function drawPipePlug(D) {
    const halfW = D / 2;
    const len = D * 0.85;
    mCtx.beginPath();
    mCtx.moveTo(-len / 2, -halfW * 0.7);
    mCtx.lineTo(0, -halfW * 0.7);
    mCtx.lineTo(0, halfW * 0.7);
    mCtx.lineTo(-len / 2, halfW * 0.7);
    mCtx.closePath();
    mCtx.stroke();
    const hx = len / 2;
    const hy = halfW * 1.05;
    mCtx.beginPath();
    mCtx.moveTo(0, -hy);
    mCtx.lineTo(hx * 0.55, -hy * 0.55);
    mCtx.lineTo(hx * 0.55, hy * 0.55);
    mCtx.lineTo(0, hy);
    mCtx.closePath();
    mCtx.stroke();
  }
  
  function drawTransition(D, D2) {
    const halfW = D / 2;
    const halfW2 = D2 / 2;
    const len = Math.max(D * 0.6, Math.abs(D - D2), D * 0.35);

    // Rect end (left) — vertical line (edge-on view of rect face)
    mCtx.beginPath();
    mCtx.moveTo(-len / 2, -halfW);
    mCtx.lineTo(-len / 2, halfW);
    mCtx.stroke();

    // Round end (right) — vertical line (edge-on view of round diameter in plan)
    mCtx.beginPath();
    mCtx.moveTo(len / 2, -halfW2);
    mCtx.lineTo(len / 2, halfW2);
    mCtx.stroke();

    // 4 taper lines — pyramid/funnel converging from rect corners to round end
    mCtx.beginPath();
    mCtx.moveTo(-len / 2, -halfW);
    mCtx.lineTo(len / 2, -halfW2);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(-len / 2, halfW);
    mCtx.lineTo(len / 2, halfW2);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(-len / 2, -halfW);
    mCtx.lineTo(len / 2, halfW2);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(-len / 2, halfW);
    mCtx.lineTo(len / 2, -halfW2);
    mCtx.stroke();
  }
  
  function drawBoot(D, D2) {
    // Register boot in plan view: rectangle (face size) with X pattern
    // D = sizeA (width), D2 = sizeB (height, defaults to D if square)
    const hw = D / 2;
    const hh = D2 / 2;
  
    // Outer rectangle (register face)
    mCtx.strokeRect(-hw, -hh, D, D2);
  
    // X pattern inside (industry convention: register/diffuser in plan)
    mCtx.beginPath();
    mCtx.moveTo(-hw, -hh);
    mCtx.lineTo(hw, hh);
    mCtx.stroke();
    mCtx.beginPath();
    mCtx.moveTo(hw, -hh);
    mCtx.lineTo(-hw, hh);
    mCtx.stroke();
  
    // Inner rectangle (slightly inset — represents the register neck)
    const inset = Math.min(hw, hh) * 0.2;
    mCtx.globalAlpha = 0.5;
    mCtx.setLineDash([3, 3]);
    mCtx.strokeRect(-hw + inset, -hh + inset, D - inset * 2, D2 - inset * 2);
    mCtx.setLineDash([]);
    mCtx.globalAlpha = 1.0;
  }
  


  return {
    getDuctHalfWidthPx,
    drawFlexDuctRun,
    drawDuctRun,
    drawPipeRun,
    drawAutoHangersForMeasurement,
    drawHangerSymbol,
    drawFitting,
    drawSpiralFittingSeams,
    resolveRectFittingCanvasSizes,
  };
}

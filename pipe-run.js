// =====================================================
// IS Plan Viewer — Pipe run elbows + tee branching
// =====================================================
// Elbows: angle bands → 22el / 45el / 90el (meas.pipeFittings + pageFittings).
// Tees: user-placed on finished runs (pageFittings autoPipeTee); cost synced
// onto the main measurement's pipeFittings list.
// =====================================================

export const PIPE_TURN_IGNORE_DEG = 15;
export const PIPE_TURN_22_MAX_DEG = 37.5;
export const PIPE_TURN_45_MAX_DEG = 67.5;

/** Centerline radius multiplier (matches duct-dims RECT_ELBOW_CLR_K). */
export const PIPE_ELBOW_CLR_K = 1.5;

/** Hit distance (PDF px) to prefer snapping tee to a vertex. */
export const PIPE_TEE_VERTEX_SNAP_PX = 14;

/** Interior turn deflection in degrees (0 = collinear / straight). */
export function turnAngleDeg(a, b, c) {
  if (!a || !b || !c) return 0;
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const len1 = Math.hypot(v1x, v1y);
  const len2 = Math.hypot(v2x, v2y);
  if (len1 < 1e-9 || len2 < 1e-9) return 0;
  let cos = (v1x * v2x + v1y * v2y) / (len1 * len2);
  cos = Math.max(-1, Math.min(1, cos));
  const interior = Math.acos(cos) * (180 / Math.PI);
  return Math.abs(180 - interior);
}

/** Map turn deflection → elbow type, or null if below threshold. */
export function elbowTypeFromTurnDeg(turnDeg) {
  const t = Math.abs(Number(turnDeg) || 0);
  if (t < PIPE_TURN_IGNORE_DEG) return null;
  if (t < PIPE_TURN_22_MAX_DEG) return '22el';
  if (t < PIPE_TURN_45_MAX_DEG) return '45el';
  return '90el';
}

export function pipeElbowSweepRad(type) {
  if (type === '45el') return Math.PI / 4;
  if (type === '22el') return Math.PI / 8;
  return Math.PI / 2;
}

/**
 * Scan interior vertices of a polyline and return derived elbows.
 * @returns {{ type: string, vertexIndex: number, turnDeg: number, sizeKey: string }[]}
 */
export function derivePipeElbows(points, sizeKey) {
  const pts = points || [];
  const fittings = [];
  const sk = String(sizeKey || '');
  for (let i = 1; i < pts.length - 1; i++) {
    const turnDeg = turnAngleDeg(pts[i - 1], pts[i], pts[i + 1]);
    const type = elbowTypeFromTurnDeg(turnDeg);
    if (!type) continue;
    fittings.push({
      type,
      vertexIndex: i,
      turnDeg: Math.round(turnDeg * 10) / 10,
      sizeKey: sk,
    });
  }
  return fittings;
}

/** Recompute elbows; preserve tees + manual inserts; honor suppressed vertices. */
export function refreshPipeDerivedFittings(meas) {
  if (!meas || !meas.pipe) {
    if (meas) meas.pipeFittings = [];
    return [];
  }
  const sizeKey = meas.pipe.sizeKey || '';
  const suppressed = new Set(
    (meas.suppressedPipeElbowVertices || []).map((v) => Number(v))
  );
  const elbows = derivePipeElbows(meas.points || [], sizeKey)
    .filter((f) => !suppressed.has(Number(f.vertexIndex)));
  const prev = meas.pipeFittings || [];
  const tees = prev.filter((f) => f && f.type === 'tee' && !f.manual);
  const manuals = prev.filter((f) => f && f.manual);
  meas.pipeFittings = elbows.concat(tees).concat(manuals);
  return meas.pipeFittings;
}

/** Mark a vertex so auto elbows are not derived/drawn there (replaced by a tee). */
export function suppressPipeElbowVertex(meas, vertexIndex) {
  if (!meas || vertexIndex == null) return;
  const vi = Number(vertexIndex);
  if (!(vi > 0)) return;
  if (!meas.suppressedPipeElbowVertices) meas.suppressedPipeElbowVertices = [];
  if (!meas.suppressedPipeElbowVertices.includes(vi)) {
    meas.suppressedPipeElbowVertices.push(vi);
  }
}

/** Allow auto elbow to return at a vertex (e.g. tee deleted). */
export function unsuppressPipeElbowVertex(meas, vertexIndex) {
  if (!meas || !meas.suppressedPipeElbowVertices || vertexIndex == null) return;
  const vi = Number(vertexIndex);
  meas.suppressedPipeElbowVertices = meas.suppressedPipeElbowVertices.filter((v) => Number(v) !== vi);
}

/** True if an interior vertex's turn angle qualifies as an elbow (ignores suppression). */
export function pipeVertexHasElbow(meas, vertexIndex) {
  if (!meas || !meas.pipe || vertexIndex == null) return false;
  const vi = Number(vertexIndex);
  const pts = meas.points || [];
  if (vi <= 0 || vi >= pts.length - 1) return false;
  const type = elbowTypeFromTurnDeg(turnAngleDeg(pts[vi - 1], pts[vi], pts[vi + 1]));
  return !!type;
}

/**
 * Prefer snapping tee placement onto an elbow corner (bi→tri convert).
 * Only adjacent vertices of the hit segment — never teleport to a distant elbow.
 * Mid-span hits stay mid-span unless the cursor is clearly near that corner.
 */
export function preferPipeElbowVertexStation(meas, station, cursorX, cursorY, snapPx) {
  if (!meas || !station) return station;
  const pts = meas.points || [];
  if (pts.length < 3) return station;
  const snap = Math.max(Number(snapPx) || PIPE_TEE_VERTEX_SNAP_PX, PIPE_TEE_VERTEX_SNAP_PX);
  const seg = Number(station.segIndex);
  if (!Number.isFinite(seg) || seg < 0 || seg >= pts.length - 1) return station;

  // Already on a vertex from nearestPointOnPipeRun
  if (station.vertexIndex != null) {
    const vi = Number(station.vertexIndex);
    if (vi > 0 && vi < pts.length - 1 && pipeVertexHasElbow(meas, vi)) {
      return { ...station, vertexIndex: vi };
    }
  }

  const t = Math.max(0, Math.min(1, Number(station.t) || 0));
  const stationDist = station.dist != null ? Number(station.dist) : Infinity;
  const adjacent = [];
  if (seg > 0 && seg < pts.length - 1) adjacent.push({ i: seg, endness: t }); // near start
  if (seg + 1 > 0 && seg + 1 < pts.length - 1) adjacent.push({ i: seg + 1, endness: 1 - t }); // near end

  let best = null;
  for (const { i, endness } of adjacent) {
    if (!pipeVertexHasElbow(meas, i)) continue;
    const d = Math.hypot(cursorX - pts[i].x, cursorY - pts[i].y);
    if (d > snap) continue;
    // Reject mid-span teleports: must be near the corner along the segment,
    // or closer to the vertex than to the centerline projection.
    if (endness > 0.28 && d > stationDist + 4) continue;
    if (!best || d < best.dist) best = { vertexIndex: i, dist: d };
  }
  if (!best) return station;
  const atCorner = nearestPointOnPipeRun(pts, pts[best.vertexIndex].x, pts[best.vertexIndex].y, 1);
  if (!atCorner) return station;
  return { ...atCorner, dist: Math.min(best.dist, stationDist), vertexIndex: best.vertexIndex };
}

/**
 * Placement specs for pageFittings elbows (world coords need diameterPx).
 * Origin of the duct-style elbow symbol = start of bend on centerline (tanIn).
 *
 * Unmirrored round elbow travels +X then exits +Y (screen-down) = right turn.
 * Mirror only for left turns (cross < 0 in Y-down coords).
 */
export function buildPipeElbowPlacement(a, b, c, type, diameterPx) {
  const inX = b.x - a.x, inY = b.y - a.y;
  const outX = c.x - b.x, outY = c.y - b.y;
  const lenIn = Math.hypot(inX, inY) || 1;
  const lenOut = Math.hypot(outX, outY) || 1;
  const uInX = inX / lenIn, uInY = inY / lenIn;
  const uOutX = outX / lenOut, uOutY = outY / lenOut;
  const cross = uInX * uOutY - uInY * uOutX;
  const sweep = pipeElbowSweepRad(type);
  const R = Math.max(1, diameterPx) * PIPE_ELBOW_CLR_K;
  const T = R * Math.tan(sweep / 2);
  return {
    x: b.x - uInX * T,
    y: b.y - uInY * T,
    rotation: Math.atan2(uInY, uInX) * (180 / Math.PI),
    mirrored: cross < 0,
    diameterPx: Math.max(1, diameterPx),
    sweep,
  };
}

/**
 * Nearest point on a polyline to (px, py). Prefers vertices within snapPx.
 * @returns {{ x, y, segIndex, t, ux, uy, nx, ny, dist, vertexIndex } | null}
 */
export function nearestPointOnPipeRun(points, px, py, snapPx = PIPE_TEE_VERTEX_SNAP_PX) {
  const pts = points || [];
  if (pts.length < 2) return null;

  let best = null;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const len = Math.sqrt(len2) || 1;
    let t = len2 > 1e-12 ? ((px - a.x) * dx + (py - a.y) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const x = a.x + dx * t;
    const y = a.y + dy * t;
    const dist = Math.hypot(px - x, py - y);
    const ux = dx / len, uy = dy / len;
    const nx = -uy, ny = ux;
    if (!best || dist < best.dist) {
      best = { x, y, segIndex: i, t, ux, uy, nx, ny, dist, vertexIndex: null };
    }
  }

  // Prefer a nearby vertex
  let vBest = null;
  for (let i = 0; i < pts.length; i++) {
    const d = Math.hypot(px - pts[i].x, py - pts[i].y);
    if (d <= snapPx && (!vBest || d < vBest.dist)) {
      vBest = { x: pts[i].x, y: pts[i].y, dist: d, vertexIndex: i };
    }
  }
  if (vBest && best) {
    // Tangent from adjacent segment(s)
    let ux = best.ux, uy = best.uy;
    if (vBest.vertexIndex === 0) {
      const a = pts[0], b = pts[1];
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      ux = (b.x - a.x) / len; uy = (b.y - a.y) / len;
    } else if (vBest.vertexIndex === pts.length - 1) {
      const a = pts[pts.length - 2], b = pts[pts.length - 1];
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      ux = (b.x - a.x) / len; uy = (b.y - a.y) / len;
    } else {
      // Interior: align with outgoing leg (matches segIndex=vi, t=0 at the corner)
      const a = pts[vBest.vertexIndex], b = pts[vBest.vertexIndex + 1];
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      ux = (b.x - a.x) / len; uy = (b.y - a.y) / len;
    }
    const nx = -uy, ny = ux;
    const segIndex = Math.min(vBest.vertexIndex, pts.length - 2);
    const t = vBest.vertexIndex >= pts.length - 1 ? 1 : 0;
    return {
      x: vBest.x, y: vBest.y, segIndex, t, ux, uy, nx, ny,
      dist: vBest.dist, vertexIndex: vBest.vertexIndex,
    };
  }
  return best;
}

/** Normalize degrees to (-180, 180]. */
export function normalizePipeAngleDeg(deg) {
  let a = Number(deg) || 0;
  a = ((a + 180) % 360 + 360) % 360 - 180;
  return a;
}

/**
 * Branch side vs segment left-normal: +1 = along +n, -1 = along -n.
 */
export function pipeTeeBranchSideFromPoint(stationX, stationY, nx, ny, px, py) {
  const side = (px - stationX) * nx + (py - stationY) * ny;
  return side >= 0 ? 1 : -1;
}

/**
 * Rotation (deg) so unmirrored drawTee branch (+Y) faces the requested side of the segment.
 * branchSide +1 → along segment left-normal n; -1 → opposite.
 */
export function pipeTeeRotationDeg(ux, uy, branchSide) {
  const flip = Number(branchSide) < 0;
  const mx = flip ? -ux : ux;
  const my = flip ? -uy : uy;
  return normalizePipeAngleDeg(Math.atan2(my, mx) * (180 / Math.PI));
}

/**
 * Tee placement on a pipe run at a station.
 * drawTee: main ±X, branch +Y (unmirrored). Flip main 180° when the cursor is on -n
 * so the stem faces the cursor. branchSide is always vs the segment's original n.
 */
export function buildPipeTeePlacement(station, cursorX, cursorY) {
  if (!station) return null;
  const { x, y, ux, uy, nx, ny, segIndex, t, vertexIndex } = station;
  const branchSide = pipeTeeBranchSideFromPoint(x, y, nx, ny, cursorX, cursorY);
  return {
    x, y,
    rotation: pipeTeeRotationDeg(ux, uy, branchSide),
    mirrored: false,
    branchSide,
    segIndex,
    t,
    vertexIndex: vertexIndex != null ? vertexIndex : null,
    ux, uy, nx, ny,
  };
}

/**
 * Tee at an elbow/corner — align ports to the two existing legs + new direction.
 *
 * A flat tee has ports at 180° (main through) and 90° (branch). A 90° elbow's
 * legs are 90° apart, so they cannot both sit on the main. Correct mapping:
 *   - the most-opposite pair among {toward A, toward C, toward cursor} → main ±X
 *   - the remaining direction → branch stem (+Y)
 * That keeps existing pipes on tee ports (not open sides). The new takeoff may
 * exit from the branch OR a main end — see outletPort.
 */
export function buildPipeCornerTeePlacement(a, b, c, cursorX, cursorY, vertexIndex) {
  if (!a || !b || !c) return null;
  const norm = (x, y) => {
    const len = Math.hypot(x, y) || 1;
    return { x: x / len, y: y / len };
  };
  const dA = norm(a.x - b.x, a.y - b.y); // from B toward previous vertex
  const dC = norm(c.x - b.x, c.y - b.y); // from B toward next vertex
  let wx = cursorX - b.x;
  let wy = cursorY - b.y;
  if (Math.hypot(wx, wy) < 1e-6) {
    // Open exterior of the turn (away from both existing legs)
    const open = norm(-(dA.x + dC.x), -(dA.y + dC.y));
    wx = open.x;
    wy = open.y;
  }
  let dW = norm(wx, wy);

  // If the cursor lies along an existing leg, there is no distinct third direction —
  // use the open exterior so the tee still seats on both pipes + one free port.
  const alongA = dW.x * dA.x + dW.y * dA.y;
  const alongC = dW.x * dC.x + dW.y * dC.y;
  if (alongA > 0.85 || alongC > 0.85) {
    dW = norm(-(dA.x + dC.x), -(dA.y + dC.y));
  }

  const dirs = [
    { key: 'A', ...dA },
    { key: 'C', ...dC },
    { key: 'W', ...dW },
  ];

  // Most opposite pair → main through (dot closest to -1)
  let bestI = 0;
  let bestJ = 1;
  let bestDot = 2;
  for (let i = 0; i < 3; i++) {
    for (let j = i + 1; j < 3; j++) {
      const dot = dirs[i].x * dirs[j].x + dirs[i].y * dirs[j].y;
      if (dot < bestDot) {
        bestDot = dot;
        bestI = i;
        bestJ = j;
      }
    }
  }
  const branchIdx = 3 - bestI - bestJ;
  const mainPos = dirs[bestI];
  const mainNeg = dirs[bestJ]; // roughly opposite mainPos
  const branchDir = dirs[branchIdx];

  // +X of tee along mainPos; stem (+Y / n) along branchDir
  let ux = mainPos.x;
  let uy = mainPos.y;
  // If mainNeg is not opposite enough to -mainPos, average for stability
  const oppDot = -mainNeg.x * ux - mainNeg.y * uy;
  if (oppDot < 0.5) {
    // Blend toward true opposite of mainNeg
    ux = ux - mainNeg.x;
    uy = uy - mainNeg.y;
    const len = Math.hypot(ux, uy) || 1;
    ux /= len;
    uy /= len;
  }
  const nx = -uy;
  const ny = ux;
  const side = branchDir.x * nx + branchDir.y * ny;
  const branchSide = side >= 0 ? 1 : -1;
  const rotation = pipeTeeRotationDeg(ux, uy, branchSide);

  // Which rendered port does the NEW takeoff (W) use?
  let outletPort = 'branch';
  if (dirs[bestI].key === 'W') outletPort = 'mainPos';
  else if (dirs[bestJ].key === 'W') outletPort = 'mainNeg';
  else outletPort = 'branch';

  // mainAxisMode: which existing leg is closer to +main (for seg anchoring)
  const uIn = norm(b.x - a.x, b.y - a.y); // travel into B
  const uOut = norm(c.x - b.x, c.y - b.y);
  const alignIn = Math.abs(ux * uIn.x + uy * uIn.y);
  const alignOut = Math.abs(ux * uOut.x + uy * uOut.y);
  const useIn = alignIn >= alignOut;
  const vi = vertexIndex != null ? Number(vertexIndex) : null;

  return {
    x: b.x,
    y: b.y,
    rotation,
    mirrored: false,
    branchSide,
    segIndex: useIn && vi != null ? vi - 1 : (vi != null ? vi : 0),
    t: useIn ? 1 : 0,
    vertexIndex: vi,
    ux,
    uy,
    nx,
    ny,
    mainAxisMode: useIn ? 'in' : 'out',
    outletPort,
  };
}

/**
 * Resolve main-run tangent for an existing tee (corner-aware).
 */
export function resolvePipeTeeTangent(pts, tee) {
  if (!tee || !pts || pts.length < 2) return null;
  const vi = tee.vertexIndex != null ? Number(tee.vertexIndex) : null;
  if (vi != null && vi > 0 && vi < pts.length - 1) {
    const mode = tee.mainAxisMode === 'in' ? 'in' : 'out';
    if (mode === 'in') {
      const a = pts[vi - 1], b = pts[vi];
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return {
        x: b.x, y: b.y,
        ux: (b.x - a.x) / len, uy: (b.y - a.y) / len,
        segIndex: vi - 1, t: 1, vertexIndex: vi, mainAxisMode: 'in',
      };
    }
    const a = pts[vi], b = pts[vi + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return {
      x: b.x, y: b.y,
      ux: (b.x - a.x) / len, uy: (b.y - a.y) / len,
      segIndex: vi, t: 0, vertexIndex: vi, mainAxisMode: 'out',
    };
  }
  const segIndex = Number(tee.segIndex);
  if (!(segIndex >= 0) || segIndex >= pts.length - 1) return null;
  const t = Math.max(0, Math.min(1, Number(tee.t) || 0));
  const a = pts[segIndex], b = pts[segIndex + 1];
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    ux: (b.x - a.x) / len, uy: (b.y - a.y) / len,
    segIndex, t, vertexIndex: null, mainAxisMode: null,
  };
}

/**
 * Point the tee branch stem at (targetX, targetY).
 * If segment tangent (ux,uy) is provided, updates branchSide consistently; otherwise
 * flips current rotation 180° when the target is behind the stem.
 */
export function orientPipeTeeToward(f, targetX, targetY, ux, uy) {
  if (!f) return;
  f.mirrored = false;
  if (ux != null && uy != null) {
    const len = Math.hypot(ux, uy) || 1;
    const sux = ux / len, suy = uy / len;
    const nx = -suy, ny = sux;
    f.branchSide = pipeTeeBranchSideFromPoint(f.x, f.y, nx, ny, targetX, targetY);
    f.rotation = pipeTeeRotationDeg(sux, suy, f.branchSide);
    return;
  }
  const rot = ((f.rotation || 0) * Math.PI) / 180;
  const bx = -Math.sin(rot);
  const by = Math.cos(rot);
  const dx = targetX - f.x;
  const dy = targetY - f.y;
  if (dx * bx + dy * by < 0) {
    f.rotation = normalizePipeAngleDeg((f.rotation || 0) + 180);
    if (f.branchSide != null) f.branchSide = -Number(f.branchSide);
  }
}

/**
 * World-space unit direction of the tee branch stem (center → outlet), matching drawFitting.
 */
export function pipeTeeBranchDir(f) {
  const rot = ((f.rotation || 0) * Math.PI) / 180;
  const ly = f.mirrored ? -1 : 1;
  return {
    x: -ly * Math.sin(rot),
    y: ly * Math.cos(rot),
  };
}

/** World-space unit direction of tee local +X (main through), matching drawFitting. */
export function pipeTeeMainDir(f) {
  const rot = ((f.rotation || 0) * Math.PI) / 180;
  return {
    x: Math.cos(rot),
    y: Math.sin(rot),
  };
}

/**
 * World-space outlet tip for a tee port.
 * @param {'branch'|'mainPos'|'mainNeg'} port
 */
export function pipeTeePortOutlet(f, mainDpx, branchDpx, port = 'branch') {
  const D = Math.max(1, mainDpx || 1);
  const Db = Math.max(1, branchDpx || D);
  const mainLen = D * 1.5;
  const mainDir = pipeTeeMainDir(f);
  if (port === 'mainPos') {
    return { x: f.x + mainDir.x * mainLen, y: f.y + mainDir.y * mainLen };
  }
  if (port === 'mainNeg') {
    return { x: f.x - mainDir.x * mainLen, y: f.y - mainDir.y * mainLen };
  }
  const halfW = D / 2;
  const branchLen = Db * 1.5;
  const localY = halfW + branchLen;
  const dir = pipeTeeBranchDir(f);
  return {
    x: f.x + dir.x * localY,
    y: f.y + dir.y * localY,
  };
}

/** World-space branch outlet tip (matches drawTee geometry). */
export function pipeTeeBranchOutlet(f, mainDpx, branchDpx) {
  return pipeTeePortOutlet(f, mainDpx, branchDpx, 'branch');
}

/**
 * Pick the rendered tee port whose outward direction best matches want (unit or not).
 * Used so the new takeoff starts on the port assigned to the third direction.
 */
export function pipeTeeOutletForDirection(f, mainDpx, branchDpx, wantX, wantY) {
  let wx = wantX;
  let wy = wantY;
  const wLen = Math.hypot(wx, wy);
  if (wLen < 1e-9) {
    const o = pipeTeePortOutlet(f, mainDpx, branchDpx, f.outletPort || 'branch');
    return { ...o, outletPort: f.outletPort || 'branch' };
  }
  wx /= wLen;
  wy /= wLen;
  const ports = ['branch', 'mainPos', 'mainNeg'];
  let bestPort = 'branch';
  let bestDot = -Infinity;
  let bestOut = null;
  for (const port of ports) {
    const o = pipeTeePortOutlet(f, mainDpx, branchDpx, port);
    const dx = o.x - f.x;
    const dy = o.y - f.y;
    const len = Math.hypot(dx, dy) || 1;
    const dot = (dx / len) * wx + (dy / len) * wy;
    if (dot > bestDot) {
      bestDot = dot;
      bestPort = port;
      bestOut = o;
    }
  }
  return { ...bestOut, outletPort: bestPort };
}

/** Cycle size key in a list; delta +1 = next larger index (or wrap). */
export function cyclePipeSizeKey(sizes, currentKey, delta) {
  const list = sizes || [];
  if (!list.length) return currentKey || '';
  let idx = list.indexOf(String(currentKey || ''));
  if (idx < 0) idx = 0;
  const next = (idx + (delta > 0 ? 1 : -1) + list.length) % list.length;
  return list[next];
}

/** Merge tee cost rows from page fittings into meas.pipeFittings (elbows already there). */
export function syncPipeTeesIntoDerivedFittings(meas, pageTees) {
  if (!meas || !meas.pipe) return;
  refreshPipeDerivedFittings(meas);
  const manuals = (meas.pipeFittings || []).filter((f) => f && f.manual);
  const elbows = (meas.pipeFittings || []).filter((f) => f && f.type !== 'tee' && !f.manual);
  const tees = (pageTees || [])
    .filter((f) => f && f.autoPipeTee && String(f.sourceMeasurementId) === String(meas.id))
    .map((f) => ({
      type: 'tee',
      sizeKey: f.branchSizeKey || f.sizeKey || meas.pipe.sizeKey || '',
      mainSizeKey: f.sizeKey || meas.pipe.sizeKey || '',
      branchSizeKey: f.branchSizeKey || f.sizeKey || '',
      fittingId: f.id,
      segIndex: f.segIndex,
      t: f.t,
    }));
  meas.pipeFittings = elbows.concat(tees).concat(manuals);
}

export function pipeElbowLabel(type) {
  if (type === '90el') return '90° Elbow';
  if (type === '45el') return '45° Elbow';
  if (type === '22el') return '22.5° Elbow';
  if (type === 'tee') return 'Tee';
  if (type === 'coupling') return 'Coupling';
  if (type === 'reducer') return 'Reducer';
  if (type === 'ptrap') return 'P-Trap';
  if (type === 'cap') return 'Cap';
  if (type === 'plug') return 'Plug';
  if (type === 'ball-valve') return 'Ball Valve';
  if (type === 'gate-valve') return 'Gate Valve';
  return type || 'Fitting';
}

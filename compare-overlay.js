// =====================================================
// IS Plan Viewer — Drawing Comparison Overlay
// =====================================================
// Bluebeam-style revision compare: the current sheet is
// tinted RED, a chosen comparison sheet is tinted CYAN and
// multiply-blended on top — unchanged linework goes dark,
// removed work pops red, added work pops cyan.
// Also offers a plain "ghost" opacity mode.
// Alt+Arrows nudge overlay alignment (Shift = 10px steps).
// =====================================================

export function installCompareOverlay(ctx = {}) {
  const {
    idbGet,
    idbGetAllByIndex,
    pdfjsLib,
    escapeHtml,
    showToast,
    getViewerState,   // () => ({ activeProjectId, activeDrawingId, currentPage })
    requestRender,    // () => full renderPage()
  } = ctx;

  const BASE_TINT = '#ff2a2a';   // current sheet (red)
  const OVER_TINT = '#00b4ff';   // comparison sheet (cyan)

  let _active = false;
  let _drawingId = null;
  let _pageNum = 1;
  let _mode = 'tint';       // 'tint' | 'ghost'
  let _opacity = 0.65;
  let _dx = 0, _dy = 0;

  const _docCache = new Map();  // drawingId -> pdf.js doc
  let _pageCache = null;        // { key, canvas } rendered compare page (white-flattened)
  let _pristineBase = null;     // untinted copy of the current base render
  let _mainCtx = null, _mainCanvas = null;

  // ── Rendering ───────────────────────────────────────────────────────

  function copyToWhite(src) {
    const c = document.createElement('canvas');
    c.width = src.width; c.height = src.height;
    const cx = c.getContext('2d');
    cx.fillStyle = '#fff';
    cx.fillRect(0, 0, c.width, c.height);
    cx.drawImage(src, 0, 0);
    return c;
  }

  function tinted(src, color) {
    const c = copyToWhite(src);
    const cx = c.getContext('2d');
    cx.globalCompositeOperation = 'screen'; // white stays white, dark lines take the tint
    cx.fillStyle = color;
    cx.fillRect(0, 0, c.width, c.height);
    return c;
  }

  async function loadDoc(drawingId) {
    if (_docCache.has(drawingId)) return _docCache.get(drawingId);
    const d = await idbGet('drawings', drawingId);
    if (!d || !d.pdfBlob) return null;
    const buf = await d.pdfBlob.arrayBuffer();
    const doc = await pdfjsLib.getDocument({ data: buf }).promise;
    _docCache.set(drawingId, doc);
    return doc;
  }

  async function getComparePageCanvas() {
    const key = _drawingId + '-' + _pageNum;
    if (_pageCache && _pageCache.key === key) return _pageCache.canvas;
    const doc = await loadDoc(_drawingId);
    if (!doc) return null;
    const pg = Math.min(Math.max(1, _pageNum), doc.numPages);
    const page = await doc.getPage(pg);
    const viewport = page.getViewport({ scale: 2 }); // matches viewer base render scale
    const c = document.createElement('canvas');
    c.width = viewport.width; c.height = viewport.height;
    const cx = c.getContext('2d');
    cx.fillStyle = '#fff';
    cx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: cx, viewport }).promise;
    _pageCache = { key, canvas: c };
    return c;
  }

  function drawComposite(overlay) {
    const mc = _mainCtx, canvas = _mainCanvas;
    mc.save();
    mc.setTransform(1, 0, 0, 1, 0, 0);
    if (_mode === 'tint') {
      const base = tinted(_pristineBase, BASE_TINT);
      const over = tinted(overlay, OVER_TINT);
      mc.clearRect(0, 0, canvas.width, canvas.height);
      mc.drawImage(base, 0, 0);
      mc.globalAlpha = _opacity;
      mc.globalCompositeOperation = 'multiply';
      mc.drawImage(over, _dx, _dy);
    } else {
      mc.clearRect(0, 0, canvas.width, canvas.height);
      mc.drawImage(_pristineBase, 0, 0);
      mc.globalAlpha = _opacity;
      mc.drawImage(copyToWhite(overlay), _dx, _dy);
    }
    mc.restore();
  }

  /** Called at the end of renderPage() — stashes the pristine base then composites. */
  async function compositeIfActive(mainCtx, mainCanvas) {
    _mainCtx = mainCtx;
    _mainCanvas = mainCanvas;
    if (!_active || !_drawingId) { _pristineBase = null; return; }
    _pristineBase = document.createElement('canvas');
    _pristineBase.width = mainCanvas.width;
    _pristineBase.height = mainCanvas.height;
    _pristineBase.getContext('2d').drawImage(mainCanvas, 0, 0);
    try {
      const overlay = await getComparePageCanvas();
      if (overlay) drawComposite(overlay);
    } catch (e) {
      console.error('[compare] composite failed:', e);
      if (showToast) showToast('Compare overlay failed to render');
    }
  }

  /** Cheap re-blend (opacity / mode / nudge changes) without re-rendering the PDF. */
  async function recomposite() {
    if (!_active || !_pristineBase || !_mainCtx) { requestRender(); return; }
    try {
      const overlay = await getComparePageCanvas();
      if (overlay) drawComposite(overlay);
    } catch (e) { console.error('[compare] recomposite failed:', e); }
  }

  // ── Panel UI ────────────────────────────────────────────────────────

  const CSS = `
#cmpOvPanel { position: fixed; top: 64px; right: 16px; z-index: 950; width: 250px;
  background: #16213e; border: 1px solid #0f3460; border-radius: 8px; padding: 12px;
  box-shadow: 0 8px 30px rgba(0,0,0,0.5); font-size: 12px; color: #e0e0e0; display: none; }
#cmpOvPanel.open { display: block; }
#cmpOvPanel h4 { margin: 0 0 10px; font-size: 12px; color: #a0a0c0; text-transform: uppercase; letter-spacing: 0.5px; }
#cmpOvPanel label { display: block; color: #a0a0c0; font-size: 10px; margin: 8px 0 3px; text-transform: uppercase; letter-spacing: 0.4px; }
#cmpOvPanel select, #cmpOvPanel input[type=number] { width: 100%; background: #1a1a2e; border: 1px solid #0f3460;
  color: #e0e0e0; border-radius: 4px; padding: 5px 6px; font-size: 12px; }
#cmpOvPanel input[type=range] { width: 100%; }
.cmp-ov-modes { display: flex; gap: 4px; }
.cmp-ov-modes button { flex: 1; background: #1a1a2e; border: 1px solid #0f3460; color: #a0a0c0;
  padding: 5px; border-radius: 4px; cursor: pointer; font-size: 11px; }
.cmp-ov-modes button.active { background: #e94560; border-color: #e94560; color: #fff; }
.cmp-ov-legend { display: flex; gap: 10px; margin-top: 8px; font-size: 10px; color: #a0a0c0; }
.cmp-ov-legend span::before { content: '■ '; }
.cmp-ov-legend .old::before { color: ${BASE_TINT}; }
.cmp-ov-legend .new::before { color: ${OVER_TINT}; }
.cmp-ov-foot { display: flex; justify-content: space-between; align-items: center; margin-top: 10px; }
.cmp-ov-foot button { background: #1a1a2e; border: 1px solid #0f3460; color: #a0a0c0; padding: 5px 10px;
  border-radius: 4px; cursor: pointer; font-size: 11px; }
.cmp-ov-foot button:hover { border-color: #e94560; color: #fff; }
.cmp-ov-hint { margin-top: 8px; font-size: 10px; color: #666; line-height: 1.5; }
#cmpOvOffset { color: #a0a0c0; font-size: 10px; }
`;

  let _cssDone = false;
  function injectCSS() {
    if (_cssDone) return;
    const s = document.createElement('style');
    s.textContent = CSS;
    document.head.appendChild(s);
    _cssDone = true;
  }

  function ensurePanel() {
    injectCSS();
    let panel = document.getElementById('cmpOvPanel');
    if (panel) return panel;
    panel = document.createElement('div');
    panel.id = 'cmpOvPanel';
    panel.innerHTML = `
      <h4>Compare Sheets</h4>
      <label>Compare against drawing</label>
      <select id="cmpOvDrawing"></select>
      <label>Sheet (PDF page #)</label>
      <input id="cmpOvPage" type="number" min="1" step="1" value="1">
      <label>Mode</label>
      <div class="cmp-ov-modes">
        <button id="cmpOvModeTint" class="active">Overlay (red/blue)</button>
        <button id="cmpOvModeGhost">Ghost</button>
      </div>
      <label>Overlay intensity</label>
      <input id="cmpOvOpacity" type="range" min="10" max="100" value="65">
      <div class="cmp-ov-legend"><span class="old">this sheet</span><span class="new">comparison</span><span>dark = unchanged</span></div>
      <div class="cmp-ov-foot">
        <span id="cmpOvOffset">offset 0, 0</span>
        <button id="cmpOvReset">Reset offset</button>
        <button id="cmpOvOff">Turn off</button>
      </div>
      <div class="cmp-ov-hint">Alt+Arrows nudge alignment (Shift = 10px).<br>Takeoff annotations stay on top and are never tinted.</div>`;
    document.body.appendChild(panel);

    panel.querySelector('#cmpOvDrawing').addEventListener('change', e => {
      _drawingId = parseInt(e.target.value, 10) || null;
      _pageCache = null;
      activateAndRender();
    });
    panel.querySelector('#cmpOvPage').addEventListener('change', e => {
      _pageNum = Math.max(1, parseInt(e.target.value, 10) || 1);
      _pageCache = null;
      activateAndRender();
    });
    panel.querySelector('#cmpOvModeTint').addEventListener('click', () => setMode('tint'));
    panel.querySelector('#cmpOvModeGhost').addEventListener('click', () => setMode('ghost'));
    panel.querySelector('#cmpOvOpacity').addEventListener('input', e => {
      _opacity = parseInt(e.target.value, 10) / 100;
      recomposite();
    });
    panel.querySelector('#cmpOvReset').addEventListener('click', () => { _dx = 0; _dy = 0; updateOffsetLabel(); recomposite(); });
    panel.querySelector('#cmpOvOff').addEventListener('click', deactivate);
    return panel;
  }

  function setMode(m) {
    _mode = m;
    const panel = document.getElementById('cmpOvPanel');
    if (panel) {
      panel.querySelector('#cmpOvModeTint').classList.toggle('active', m === 'tint');
      panel.querySelector('#cmpOvModeGhost').classList.toggle('active', m === 'ghost');
    }
    recomposite();
  }

  function updateOffsetLabel() {
    const el = document.getElementById('cmpOvOffset');
    if (el) el.textContent = `offset ${_dx}, ${_dy}`;
  }

  async function populateDrawings() {
    const { activeProjectId, activeDrawingId } = getViewerState();
    const drawings = await idbGetAllByIndex('drawings', 'projectId', activeProjectId) || [];
    const sel = document.getElementById('cmpOvDrawing');
    if (!sel) return;
    sel.innerHTML = drawings.map(d =>
      `<option value="${d.id}" ${String(d.id) === String(_drawingId) ? 'selected' : ''}>${escapeHtml(d.fileName || ('Drawing ' + d.id))}${String(d.id) === String(activeDrawingId) ? ' (current)' : ''}</option>`
    ).join('');
    if (!_drawingId && drawings.length) {
      // Default to another drawing if one exists, else the current one
      const other = drawings.find(d => String(d.id) !== String(activeDrawingId));
      _drawingId = (other || drawings[0]).id;
      sel.value = _drawingId;
    }
  }

  function activateAndRender() {
    if (!_drawingId) return;
    _active = true;
    updateToolbarButton();
    requestRender();
  }

  async function toggle() {
    const panel = ensurePanel();
    if (_active || panel.classList.contains('open')) { deactivate(); return; }
    await populateDrawings();
    panel.classList.add('open');
    if (_drawingId) activateAndRender();
  }

  function deactivate() {
    _active = false;
    _pristineBase = null;
    const panel = document.getElementById('cmpOvPanel');
    if (panel) panel.classList.remove('open');
    updateToolbarButton();
    requestRender();
  }

  /** Reset when the viewer loads a different drawing/project. */
  function reset() {
    _active = false;
    _drawingId = null;
    _pageNum = 1;
    _dx = 0; _dy = 0;
    _pageCache = null;
    _pristineBase = null;
    const panel = document.getElementById('cmpOvPanel');
    if (panel) panel.classList.remove('open');
    updateToolbarButton();
  }

  function updateToolbarButton() {
    const btn = document.getElementById('compareBtn');
    if (btn) btn.classList.toggle('active', _active);
  }

  // Alt+Arrow nudge — capture phase so page navigation doesn't also fire
  window.addEventListener('keydown', (e) => {
    if (!_active || !e.altKey) return;
    const step = e.shiftKey ? 10 : 1;
    let handled = true;
    if (e.key === 'ArrowLeft') _dx -= step;
    else if (e.key === 'ArrowRight') _dx += step;
    else if (e.key === 'ArrowUp') _dy -= step;
    else if (e.key === 'ArrowDown') _dy += step;
    else handled = false;
    if (handled) {
      e.preventDefault();
      e.stopPropagation();
      updateOffsetLabel();
      recomposite();
    }
  }, true);

  return { toggle, reset, compositeIfActive, isActive: () => _active };
}

// =====================================================
// IS Plan Viewer — Pipe Joint Standards panel
// Plumbing consumables (primer/cement/solder) — NOT duct mastic.
// =====================================================
import {
  LABOR_DEFAULT_RATE,
  PIPE_JOINT_SOCKETS,
  getPipeJointApplications,
  getPipeJointDefaultsSnapshot,
  listPipeJointProducts,
  loadPipeJointDefaults,
  resetPipeJointDefaultsOverride,
  updatePipeJointProductField,
} from './price-defaults.js';

export function installPipeJointStandards(ctx = {}) {
  const {
    refreshCompiler = function() {},
    getCompilerState = function() { return {}; },
    showToast = function() {},
    escapeHtml = function(str) {
      return String(str == null ? '' : str).replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
      })[ch]);
    },
  } = ctx;

  let _drag = null;
  let _resize = null;
  let previewMaterial = 'pvc';
  let previewSize = '3/4';
  let previewFit = '90el';

  const PREVIEW_MATERIALS = [
    { id: 'pvc', label: 'PVC', hint: 'Sch40 / Sch80 condensate' },
    { id: 'cpvc', label: 'CPVC', hint: 'Hot condensate / DWV' },
    { id: 'copper-soft', label: 'Soft Cu', hint: 'ACR / line set' },
    { id: 'copper-hard', label: 'Hard Cu', hint: 'Type L / Type M stick' },
    { id: 'abs', label: 'ABS', hint: 'DWV only (PB)' },
  ];

  function panel() { return document.getElementById('pipeJointStandardsPanel'); }
  function content() { return document.getElementById('pipeJointStandardsContent'); }

  function jsString(value) {
    return String(value == null ? '' : value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  }

  function formatMoney(n, digits = 2) {
    const v = Number(n);
    if (!Number.isFinite(v)) return '—';
    return '$' + v.toFixed(digits);
  }

  function saveLayout() {
    const el = panel();
    if (!el) return;
    try {
      localStorage.setItem('isplan_pipe_joint_standards_layout', JSON.stringify({
        left: el.style.left, top: el.style.top, width: el.style.width, height: el.style.height,
      }));
    } catch (e) { /* ignore */ }
  }

  function restoreLayout() {
    const el = panel();
    if (!el) return;
    try {
      const saved = JSON.parse(localStorage.getItem('isplan_pipe_joint_standards_layout') || 'null');
      if (!saved) {
        el.style.left = Math.max(40, (window.innerWidth - 680) / 2) + 'px';
        el.style.top = Math.max(40, (window.innerHeight - 560) / 2) + 'px';
        return;
      }
      if (saved.left) el.style.left = saved.left;
      if (saved.top) el.style.top = saved.top;
      if (saved.width) el.style.width = saved.width;
      if (saved.height) el.style.height = saved.height;
    } catch (e) { /* ignore */ }
  }

  function maybeRefreshCompiler() {
    const st = getCompilerState() || {};
    if (st.compilerInited || st.activePanelTab === 'compiler') refreshCompiler();
  }

  function onProductEdit(productKey, field, value) {
    if (updatePipeJointProductField(productKey, field, value)) {
      maybeRefreshCompiler();
      render();
      showToast('Pipe joint default saved', 1600);
    }
  }

  function onReset() {
    resetPipeJointDefaultsOverride();
    maybeRefreshCompiler();
    render();
    showToast('Pipe joint defaults reset to platform seeds', 2200);
  }

  function renderPreviewCard() {
    const apps = getPipeJointApplications(previewMaterial, previewSize, previewFit);
    const sockets = PIPE_JOINT_SOCKETS[previewFit] != null ? PIPE_JOINT_SOCKETS[previewFit] : 2;
    let mat = 0;
    let labor = 0;
    const lines = apps.map((a) => {
      mat += a.materialCost || 0;
      labor += a.laborHrs || 0;
      const catBits = Object.keys(a.laborCatHrs || {})
        .filter((k) => (a.laborCatHrs[k] || 0) > 0)
        .map((k) => k + ' ' + a.laborCatHrs[k].toFixed(3) + 'h')
        .join(', ');
      return `<div class="cs-product-card" style="margin-bottom:8px">
        <div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline">
          <b style="color:#e0e0e0">${escapeHtml(a.label)}</b>
          <span style="color:#00ff88">${formatMoney(a.materialCost)}</span>
        </div>
        <div style="color:#93a4bd;font-size:11px;margin-top:4px">
          ${escapeHtml(a.systemLabel)} · ${sockets} sockets · ${catBits || 'no labor'} ·
          ~${formatMoney((a.laborHrs || 0) * LABOR_DEFAULT_RATE)} labor
        </div>
      </div>`;
    }).join('') || '<div class="cs-empty">No consumables for this material.</div>';

    return `
      <div class="cs-pane">
        <div class="cs-pane-head" style="cursor:default">
          <span><span class="cs-title">Sample application</span>
          <span class="cs-subtitle">How qty × $/socket × labor hits one fitting (same math as compiler)</span></span>
        </div>
        <div class="cs-pane-body">
          <div class="cs-preview-switcher">
            ${PREVIEW_MATERIALS.map((m) => `
              <button type="button" class="${m.id === previewMaterial ? 'active' : ''}"
                onclick="setPipeJointPreviewMaterial('${jsString(m.id)}')">
                <b>${escapeHtml(m.label)}</b><span>${escapeHtml(m.hint)}</span>
              </button>`).join('')}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
            <label style="font-size:11px;color:#93a4bd">Size
              <select onchange="setPipeJointPreviewSize(this.value)" style="display:block;margin-top:3px;background:#0b1222;color:#e0e0e0;border:1px solid #0f3460;border-radius:6px;padding:4px 8px">
                ${['1/2', '3/4', '1', '1-1/4', '1-1/2', '3/8', '1/2', '5/8', '7/8'].filter((v, i, a) => a.indexOf(v) === i).map((s) =>
                  `<option value="${s}" ${s === previewSize ? 'selected' : ''}>${s}"</option>`).join('')}
              </select>
            </label>
            <label style="font-size:11px;color:#93a4bd">Fitting
              <select onchange="setPipeJointPreviewFit(this.value)" style="display:block;margin-top:3px;background:#0b1222;color:#e0e0e0;border:1px solid #0f3460;border-radius:6px;padding:4px 8px">
                <option value="90el" ${previewFit === '90el' ? 'selected' : ''}>90° elbow (2 sock.)</option>
                <option value="45el" ${previewFit === '45el' ? 'selected' : ''}>45° elbow (2 sock.)</option>
                <option value="22el" ${previewFit === '22el' ? 'selected' : ''}>22.5° elbow (2 sock.)</option>
                <option value="tee" ${previewFit === 'tee' ? 'selected' : ''}>Tee (3 sock.)</option>
                <option value="coupling" ${previewFit === 'coupling' ? 'selected' : ''}>Coupling (2 sock.)</option>
              </select>
            </label>
          </div>
          ${lines}
          <div style="margin-top:8px;padding:8px 10px;border-radius:8px;background:rgba(32,201,151,0.08);border:1px solid rgba(32,201,151,0.25);font-size:12px;color:#e0e0e0">
            <b>Fitting total:</b> ${formatMoney(mat)} mat · ${labor.toFixed(3)} h ·
            ~${formatMoney(mat + labor * LABOR_DEFAULT_RATE)} with labor @ $${LABOR_DEFAULT_RATE}/h
          </div>
        </div>
      </div>`;
  }

  function renderProductLibrary() {
    const systems = getPipeJointDefaultsSnapshot();
    let html = '';
    for (const [systemKey, sys] of Object.entries(systems)) {
      if (!sys || !Array.isArray(sys.products)) continue;
      const applies = (sys.appliesTo || []).join(', ') || '—';
      html += `<div class="cs-pane" style="margin-bottom:12px">
        <div class="cs-pane-head" style="cursor:default">
          <span><span class="cs-title">${escapeHtml(sys.label || systemKey)}</span>
          <span class="cs-subtitle">Applies to: ${escapeHtml(applies)} · costs &amp; labor per socket</span></span>
        </div>
        <div class="cs-pane-body">`;
      for (const p of sys.products) {
        const labor = p.laborCatHrsPerSocket || {};
        html += `<div class="cs-product-card" style="margin-bottom:10px">
          <div style="font-weight:700;color:#ffd43b;margin-bottom:6px">${escapeHtml(p.label)}
            <span style="color:#666;font-weight:500;font-size:10px;margin-left:6px">${escapeHtml(p.key)}</span>
          </div>
          <div class="cs-joint-grid" style="grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px">
            <label style="font-size:11px;color:#93a4bd">$/socket
              <input type="number" step="0.01" min="0" value="${Number(p.materialCostPerSocket) || 0}"
                onchange="updatePipeJointProduct('${jsString(p.key)}','materialCostPerSocket',this.value)"
                style="display:block;width:100%;margin-top:3px;background:#0b1222;color:#00ff88;border:1px solid #0f3460;border-radius:6px;padding:5px 8px">
            </label>
            <label style="font-size:11px;color:#93a4bd">Rough h/socket
              <input type="number" step="0.001" min="0" value="${Number(labor.rough) || 0}"
                onchange="updatePipeJointProduct('${jsString(p.key)}','labor.rough',this.value)"
                style="display:block;width:100%;margin-top:3px;background:#0b1222;color:#ffaa00;border:1px solid #0f3460;border-radius:6px;padding:5px 8px">
            </label>
            <label style="font-size:11px;color:#93a4bd">Line Set h/socket
              <input type="number" step="0.001" min="0" value="${Number(labor.lineset) || 0}"
                onchange="updatePipeJointProduct('${jsString(p.key)}','labor.lineset',this.value)"
                style="display:block;width:100%;margin-top:3px;background:#0b1222;color:#ffaa00;border:1px solid #0f3460;border-radius:6px;padding:5px 8px">
            </label>
            <label style="font-size:11px;color:#93a4bd">Stocking h/socket
              <input type="number" step="0.001" min="0" value="${Number(labor.stocking) || 0}"
                onchange="updatePipeJointProduct('${jsString(p.key)}','labor.stocking',this.value)"
                style="display:block;width:100%;margin-top:3px;background:#0b1222;color:#ffaa00;border:1px solid #0f3460;border-radius:6px;padding:5px 8px">
            </label>
          </div>
          <div style="color:#666;font-size:10px;margin-top:6px">Elbow uses 2 sockets · tee 3 · coupling 2. Size factor scales from ¾″ baseline.</div>
        </div>`;
      }
      html += '</div></div>';
    }
    return html;
  }

  function render() {
    loadPipeJointDefaults();
    const el = content();
    if (!el) return;
    const n = listPipeJointProducts().length;
    el.innerHTML = `
      <div class="cs-shell">
        <div class="cs-left">
          ${renderPreviewCard()}
          <div style="font-size:11px;color:#93a4bd;line-height:1.4;padding:0 4px">
            Duct mastic / cleats stay in <b style="color:#ffd43b">Connector Standards</b>.
            This panel is plumbing-only. Same rates appear under Price Book → Pipe → Joint Consumables.
          </div>
        </div>
        <div class="cs-right">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:8px;flex-wrap:wrap">
            <span style="color:#e0e0e0;font-size:12px;font-weight:700">${n} consumable products</span>
            <button type="button" onclick="resetPipeJointStandards()"
              style="background:#1a1a2e;color:#ff6b6b;border:1px solid rgba(255,107,107,0.4);border-radius:6px;padding:5px 10px;cursor:pointer;font-size:11px">
              Reset to seeds
            </button>
          </div>
          ${renderProductLibrary()}
        </div>
      </div>`;
  }

  function open() {
    const el = panel();
    if (!el) return;
    if (el.style.display === 'flex') { close(); return; }
    restoreLayout();
    el.style.display = 'flex';
    render();
  }

  function close() {
    const el = panel();
    if (!el) return;
    saveLayout();
    el.style.display = 'none';
  }

  function initDragResize() {
    const el = panel();
    const title = document.getElementById('pjsTitleBar');
    const handle = document.getElementById('pjsResizeHandle');
    if (!el || !title) return;
    title.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      _drag = { ox: e.clientX - el.offsetLeft, oy: e.clientY - el.offsetTop };
      e.preventDefault();
    });
    if (handle) {
      handle.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        _resize = { ox: e.clientX, oy: e.clientY, w: el.offsetWidth, h: el.offsetHeight };
        e.preventDefault();
        e.stopPropagation();
      });
    }
    window.addEventListener('mousemove', (e) => {
      if (_drag) {
        el.style.left = Math.max(0, e.clientX - _drag.ox) + 'px';
        el.style.top = Math.max(0, e.clientY - _drag.oy) + 'px';
      } else if (_resize) {
        el.style.width = Math.max(520, _resize.w + (e.clientX - _resize.ox)) + 'px';
        el.style.height = Math.max(400, _resize.h + (e.clientY - _resize.oy)) + 'px';
      }
    });
    window.addEventListener('mouseup', () => {
      if (_drag || _resize) saveLayout();
      _drag = null;
      _resize = null;
    });
  }

  window.openPipeJointStandards = open;
  window.closePipeJointStandards = close;
  window.setPipeJointPreviewMaterial = function(id) {
    previewMaterial = id || 'pvc';
    render();
  };
  window.setPipeJointPreviewSize = function(v) {
    previewSize = v || '3/4';
    render();
  };
  window.setPipeJointPreviewFit = function(v) {
    previewFit = v || '90el';
    render();
  };
  window.updatePipeJointProduct = function(key, field, value) {
    onProductEdit(key, field, value);
  };
  window.resetPipeJointStandards = onReset;
  window.refreshPipeJointStandards = render;

  initDragResize();
  loadPipeJointDefaults();

  return { open, close, render };
}

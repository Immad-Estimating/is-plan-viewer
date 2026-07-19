// =====================================================
// IS Plan Viewer — Pipe Insert Palette (separate from duct Insert)
// Fast tile catalog: elbows, tee, coupling, reducer, valves.
// =====================================================

export const PIPE_INSERT_CATALOG = [
  {
    id: 'elbows',
    label: 'Elbows',
    items: [
      { type: '90el', label: '90°', tip: '90° elbow' },
      { type: '45el', label: '45°', tip: '45° elbow' },
      { type: '22el', label: '22.5°', tip: '22.5° elbow' },
    ],
  },
  {
    id: 'branch',
    label: 'Branch',
    items: [
      { type: 'tee', label: 'Tee', tip: 'Tee (3 sockets)' },
    ],
  },
  {
    id: 'join',
    label: 'Join',
    items: [
      { type: 'coupling', label: 'Cplg', tip: 'Coupling' },
      { type: 'cap', label: 'Cap', tip: 'Pipe cap' },
      { type: 'plug', label: 'Plug', tip: 'Pipe plug' },
    ],
  },
  {
    id: 'transition',
    label: 'Transition',
    items: [
      { type: 'reducer', label: 'Red', tip: 'Concentric reducer' },
    ],
  },
  {
    id: 'isolation',
    label: 'Isolation',
    items: [
      { type: 'ball-valve', label: 'Ball', tip: 'Ball valve' },
      { type: 'gate-valve', label: 'Gate', tip: 'Gate valve' },
    ],
  },
];

/** Flat digit map 1–8 for primary tiles (order across groups). */
export function pipeInsertDigitTypes() {
  const out = [];
  for (const g of PIPE_INSERT_CATALOG) {
    for (const it of g.items) out.push(it.type);
  }
  return out;
}

export function installPipeInsertPalette(ctx = {}) {
  const {
    escapeHtml = function(str) {
      return String(str == null ? '' : str).replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
      })[ch]);
    },
    getSelectedType = function() { return null; },
    setSelectedType = function() {},
    getRotation = function() { return 0; },
    setRotation = function() {},
    getMirrored = function() { return false; },
    setMirrored = function() {},
    onSelect = function() {},
    drawOverlay = function() {},
  } = ctx;

  function panel() { return document.getElementById('pipeInsertPalette'); }
  function content() { return document.getElementById('pipeInsertPaletteContent'); }

  function render() {
    const el = content();
    if (!el) return;
    const selected = getSelectedType();
    const rot = getRotation();
    const mir = getMirrored();
    let html = '';
    for (const g of PIPE_INSERT_CATALOG) {
      html += `<div class="pip-group">
        <div class="pip-group-label">${escapeHtml(g.label)}</div>
        <div class="pip-tiles">`;
      for (const it of g.items) {
        const on = selected === it.type;
        html += `<button type="button" class="pip-tile${on ? ' active' : ''}"
          title="${escapeHtml(it.tip || it.label)}"
          onclick="selectPipeInsertType('${it.type}')">${escapeHtml(it.label)}</button>`;
      }
      html += '</div></div>';
    }
    html += `<div class="pip-tools">
      <label>Rot <input type="number" id="pipRotation" value="${rot}" step="15"
        style="width:52px" onchange="setPipeInsertRotation(this.value)"></label>
      <button type="button" class="pip-tool-btn${mir ? ' active' : ''}" onclick="togglePipeInsertMirror()" title="Mirror (X)">Mirror</button>
      <span class="pip-hint">R rotate · X mirror · 1–8 pick · Esc clear</span>
    </div>`;
    const showRed = selected === 'reducer';
    html += `<div class="pip-reducer-row" id="pipReducerRow" style="display:${showRed ? 'flex' : 'none'}">
      <label>Large <select id="pipSizeLarge" onchange="onPipeInsertReducerSize()"></select></label>
      <label>Small <select id="pipSizeSmall" onchange="onPipeInsertReducerSize()"></select></label>
    </div>`;
    el.innerHTML = html;
    syncReducerSizeOptions();
  }

  function syncReducerSizeOptions() {
    const large = document.getElementById('pipSizeLarge');
    const small = document.getElementById('pipSizeSmall');
    const pdSize = document.getElementById('pdSize');
    if (!large || !small || !pdSize) return;
    const opts = Array.from(pdSize.options).map((o) => o.value);
    if (!opts.length) return;
    const cur = pdSize.value || opts[0];
    large.innerHTML = opts.map((s) => `<option value="${s}"${s === cur ? ' selected' : ''}>${s}"</option>`).join('');
    const curIdx = Math.max(0, opts.indexOf(cur));
    const smallDefault = opts[Math.min(opts.length - 1, curIdx + 1)] || opts[opts.length - 1];
    const prevSmall = small.value;
    small.innerHTML = opts.map((s) => `<option value="${s}"${s === (opts.includes(prevSmall) ? prevSmall : smallDefault) ? ' selected' : ''}>${s}"</option>`).join('');
  }

  function selectType(type) {
    setSelectedType(type || null);
    const row = document.getElementById('pipReducerRow');
    if (row) row.style.display = type === 'reducer' ? 'flex' : 'none';
    if (type === 'reducer') syncReducerSizeOptions();
    onSelect(type);
    render();
    drawOverlay();
  }

  window.selectPipeInsertType = selectType;
  window.setPipeInsertRotation = function(v) {
    setRotation(parseFloat(v) || 0);
  };
  window.togglePipeInsertMirror = function() {
    setMirrored(!getMirrored());
    render();
    drawOverlay();
  };
  window.onPipeInsertReducerSize = function() { /* read at place time */ };
  window.refreshPipeInsertPalette = render;
  window.syncPipeInsertReducerSizes = syncReducerSizeOptions;

  return {
    render,
    selectType,
    syncReducerSizeOptions,
    catalog: PIPE_INSERT_CATALOG,
    digitTypes: pipeInsertDigitTypes(),
  };
}

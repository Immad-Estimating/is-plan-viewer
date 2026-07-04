// =====================================================
// IS Plan Viewer — Takeoff Report Exports
// =====================================================
// Renders the compiler's takeoff data as a downloadable
// Excel workbook (.xlsx via SheetJS, lazy-loaded from CDN)
// or a print-optimized report window (browser Print → PDF).
// Receives a plain export model from compiler.js — no
// imports from the compiler, so the dependency is one-way.
// =====================================================

const SHEETJS_CDN = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';

let _xlsxPromise = null;
function loadSheetJS() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (_xlsxPromise) return _xlsxPromise;
  _xlsxPromise = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = SHEETJS_CDN;
    s.onload = () => window.XLSX ? res(window.XLSX) : rej(new Error('Excel library loaded but did not initialize'));
    s.onerror = () => { _xlsxPromise = null; rej(new Error('Could not load the Excel library. Check your internet connection and try again.')); };
    document.head.appendChild(s);
  });
  return _xlsxPromise;
}

function todayStr() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function safeFilename(s) {
  return String(s).replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120);
}

function colHeaderLabel(c) {
  return c.isSub ? (c.parentKey === 'laborCost' ? c.fullLabel + ' $' : c.fullLabel + ' Hrs') : c.label;
}

// Number format per column type (Excel z-format)
function zFormat(type) {
  if (type === 'currency') return '"$"#,##0.00';
  if (type === 'hours') return '0.00';
  return '#,##0.##';
}

function fmtVal(val, type) {
  if (val == null || (typeof val === 'number' && Math.abs(val) < 0.005)) return '—';
  if (type === 'currency') return '$' + val.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  if (type === 'hours') return typeof val === 'number' ? val.toFixed(2) : val;
  if (type === 'number') return typeof val === 'number' ? (val % 1 === 0 ? val.toLocaleString() : val.toFixed(1)) : val;
  return val;
}

function escHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Walk the compiler group tree depth-first, invoking cb(label, rows, depth) per group
function walkTree(node, depth, cb) {
  if (!node || !node._children) return;
  for (const child of node._children) {
    cb(child.label, child._rows, depth);
    walkTree(child._children, depth + 1, cb);
  }
}

// Shared: compute the summary total rows (subtotal / base / delta / contingency / grand)
function buildTotalRows(model) {
  const { cols, rows, grandAdj, hasItemOverride, calcOriginal } = model;
  const out = [];
  const subtotal = cols.map(c => c.extract(rows));
  out.push({ label: 'Item Subtotal', vals: subtotal, kind: 'subtotal' });

  if (hasItemOverride) {
    const base = cols.map(c => calcOriginal(rows, c.key, c.isSub ? c.catKey : null));
    out.push({ label: 'Base (calculated)', vals: base, kind: 'meta' });
    out.push({ label: 'Δ Item Adjustments', vals: subtotal.map((v, i) => v - base[i]), kind: 'meta' });
  }

  const hasGrandAdj = Object.values(grandAdj || {}).some(v => v != null);
  const adjFor = c => (grandAdj && grandAdj[c.isSub ? c.parentKey + ':' + c.catKey : c.key]) || 0;
  if (hasGrandAdj) {
    out.push({ label: '± Contingency', vals: cols.map(adjFor), kind: 'meta' });
  }
  out.push({ label: 'Grand Total', vals: cols.map((c, i) => subtotal[i] + adjFor(c)), kind: 'grand' });
  return out;
}

function headerLines(model) {
  const lines = [
    ['IS Mechanical — Takeoff Report'],
    ['Project', model.projectName],
    ['Date', todayStr()],
    ['Scope', model.scopeLabel],
  ];
  if (model.groupLabels.length) lines.push(['Grouped by', model.groupLabels.join(' → ')]);
  if (model.filterSummary.length) lines.push(['Filters', model.filterSummary.join(' | ')]);
  if (model.dimensionView === 'true') lines.push(['Sizes shown', 'True (outer sheet-metal)']);
  return lines;
}

// ── Excel export ──────────────────────────────────────────────────────

export async function exportTakeoffExcel(model) {
  const XLSX = await loadSheetJS();
  const wb = XLSX.utils.book_new();
  wb.SheetNames = [];

  // Sheet 1 — grouped summary mirroring the compiler table
  const aoa = headerLines(model).slice();
  aoa.push([]);
  const headerRowIdx = aoa.length;
  aoa.push(['Item', ...model.cols.map(colHeaderLabel)]);
  const numRows = []; // row indices holding numeric data (for z formats)

  walkTree(model.tree, 0, (label, rows, depth) => {
    numRows.push(aoa.length);
    aoa.push(['    '.repeat(depth) + label, ...model.cols.map(c => c.extract(rows) || null)]);
  });

  for (const t of buildTotalRows(model)) {
    numRows.push(aoa.length);
    aoa.push([t.label, ...t.vals.map(v => (v && Math.abs(v) >= 0.005) ? v : null)]);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  // Apply number formats to data cells
  for (const rIdx of numRows) {
    model.cols.forEach((c, i) => {
      const addr = XLSX.utils.encode_cell({ r: rIdx, c: i + 1 });
      if (ws[addr] && typeof ws[addr].v === 'number') ws[addr].z = zFormat(c.type);
    });
  }
  ws['!cols'] = [{ wch: 38 }, ...model.cols.map(() => ({ wch: 14 }))];
  XLSX.utils.book_append_sheet(wb, ws, 'Takeoff Summary');

  // Sheet 2 — flat item detail (every compiled row incl. auto hangers/couplings/insulation)
  const catCols = model.laborCategories;
  const detailHeader = ['Drawing', 'Page', 'Type', 'Size', 'Shape', 'Gauge', 'Lined', 'System Tag', 'Phase',
    'Length (ft)', 'Material $', 'Labor Hrs', 'Labor $', 'Total $',
    ...catCols.map(c => c.label + ' Hrs')];
  const detail = [detailHeader];
  for (const r of model.rows) {
    detail.push([
      r._drawingName || '', r._page != null ? r._page : '', r._itemType || '',
      model.getRowSize(r) || '', r._shape || '', r.gauge || '',
      r._lined ? 'Lined' : '', r.systemSymbol || '', r.phase || '',
      r._lengthFt || null, r._matCost || null, r._laborHrs || null,
      r._laborCost || null, r._totalCost || null,
      ...catCols.map(c => (r._laborCatHrs && r._laborCatHrs[c.key]) || null),
    ]);
  }
  const ws2 = XLSX.utils.aoa_to_sheet(detail);
  const zByCol = [null, null, null, null, null, null, null, null, null,
    '#,##0.##', '"$"#,##0.00', '0.00', '"$"#,##0.00', '"$"#,##0.00',
    ...catCols.map(() => '0.00')];
  for (let rIdx = 1; rIdx < detail.length; rIdx++) {
    for (let cIdx = 0; cIdx < zByCol.length; cIdx++) {
      if (!zByCol[cIdx]) continue;
      const addr = XLSX.utils.encode_cell({ r: rIdx, c: cIdx });
      if (ws2[addr] && typeof ws2[addr].v === 'number') ws2[addr].z = zByCol[cIdx];
    }
  }
  ws2['!cols'] = detailHeader.map((h, i) => ({ wch: i < 3 ? 22 : 12 }));
  XLSX.utils.book_append_sheet(wb, ws2, 'Item Detail');

  XLSX.writeFile(wb, safeFilename(model.projectName + ' — Takeoff — ' + todayStr()) + '.xlsx');
}

// ── Print / PDF export ────────────────────────────────────────────────

export function exportTakeoffPrint(model, win) {
  if (!win) win = window.open('', '_blank');
  if (!win) throw new Error('Pop-up blocked — allow pop-ups for this site to print reports.');

  let bodyRows = '';
  walkTree(model.tree, 0, (label, rows, depth) => {
    const cells = model.cols.map(c => `<td class="num">${fmtVal(c.extract(rows), c.type)}</td>`).join('');
    bodyRows += `<tr class="d${Math.min(depth, 3)}"><td style="padding-left:${8 + depth * 18}px">${escHtml(label)}</td>${cells}</tr>`;
  });

  let totalRows = '';
  for (const t of buildTotalRows(model)) {
    const cls = t.kind === 'grand' ? 'grand' : (t.kind === 'subtotal' ? 'subtotal' : 'meta');
    const cells = model.cols.map((c, i) => `<td class="num">${fmtVal(t.vals[i], c.type)}</td>`).join('');
    totalRows += `<tr class="${cls}"><td>${escHtml(t.label)}</td>${cells}</tr>`;
  }

  const meta = headerLines(model).slice(1)
    .map(l => `<div><span class="k">${escHtml(l[0])}</span>${escHtml(l[1])}</div>`).join('');

  const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8">
<title>${escHtml(model.projectName)} — Takeoff — ${todayStr()}</title>
<style>
  @page { size: letter landscape; margin: 0.5in; }
  * { box-sizing: border-box; }
  body { font: 11px/1.45 -apple-system, "Segoe UI", Arial, sans-serif; color: #111; margin: 0; }
  header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #16213e; padding-bottom: 10px; margin-bottom: 14px; }
  h1 { font-size: 20px; margin: 0 0 2px; color: #16213e; }
  .sub { font-size: 12px; color: #444; }
  .meta { text-align: right; font-size: 11px; }
  .meta .k { color: #666; font-weight: 600; margin-right: 6px; text-transform: uppercase; font-size: 9px; letter-spacing: 0.05em; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; background: #16213e; color: #fff; padding: 5px 8px; font-size: 10px; text-transform: uppercase; letter-spacing: 0.04em; }
  th.num, td.num { text-align: right; }
  td { padding: 4px 8px; border-bottom: 1px solid #ddd; }
  tr.d0 > td { background: #eef1f7; font-weight: 700; }
  tr.d1 > td { background: #f7f8fb; font-weight: 600; }
  tr.subtotal > td, tr.grand > td { border-top: 2px solid #16213e; font-weight: 700; }
  tr.grand > td { font-size: 12px; background: #eef1f7; }
  tr.meta > td { color: #555; font-style: italic; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; }
  footer { margin-top: 28px; display: flex; gap: 40px; }
  .sig { flex: 1; border-top: 1px solid #333; padding-top: 4px; font-size: 10px; color: #555; }
  .disclaimer { margin-top: 16px; font-size: 9px; color: #888; }
</style></head>
<body>
<header>
  <div><h1>${escHtml(model.projectName)}</h1><div class="sub">Ductwork Takeoff Report — IS Mechanical</div></div>
  <div class="meta">${meta}</div>
</header>
<table>
  <thead><tr><th>Item</th>${model.cols.map(c => `<th class="num">${escHtml(colHeaderLabel(c))}</th>`).join('')}</tr></thead>
  <tbody>${bodyRows}${totalRows}</tbody>
</table>
<footer>
  <div class="sig">Prepared by / Date</div>
  <div class="sig">Approved by / Date</div>
</footer>
<div class="disclaimer">Generated by IS Plan Viewer on ${todayStr()}. Quantities and pricing are estimates prepared for bidding purposes.</div>
<script>window.addEventListener('load', function(){ setTimeout(function(){ window.print(); }, 150); });<\/script>
</body></html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
}

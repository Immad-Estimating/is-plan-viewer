// =====================================================
// Fixture Connection palette — pick a template, click to place
// Shows assembly image + costed BOM (material $ + labor) from Price Book.
// =====================================================

import {
  fixtureConnectionGroups,
  getFixtureConnectionTemplate,
  resolveFixtureConnectionBom,
  summarizeFixtureConnectionBom,
} from './fixture-connections.js';

function money(n) {
  const v = Number(n) || 0;
  return '$' + v.toFixed(2);
}

function hrs(n) {
  const v = Number(n) || 0;
  return v.toFixed(3) + ' hr';
}

export function installFixtureConnectionPalette(ctx = {}) {
  const {
    escapeHtml = function (str) {
      return String(str == null ? '' : str).replace(/[&<>"']/g, (ch) =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]
      );
    },
    getSelectedId = function () { return null; },
    setSelectedId = function () {},
    getSizeKey = function () { return '3/4'; },
    setSizeKey = function () {},
    getRotation = function () { return 0; },
    setRotation = function () {},
    onSelect = function () {},
    drawOverlay = function () {},
    getSizeOptions = function () { return ['1/2', '3/4', '1', '1-1/4', '1-1/2', '2']; },
    getPriceBookCache = function () { return null; },
    getLaborRate = function () { return 45; },
  } = ctx;

  function panel() { return document.getElementById('fixtureConnPalette'); }
  function content() { return document.getElementById('fixtureConnPaletteContent'); }
  function preview() { return document.getElementById('fcPreview'); }

  function costedBom(t, sizeKey) {
    return resolveFixtureConnectionBom(t, {
      sizeKey,
      material: t.material || 'pvc',
      copperType: t.copperType || null,
      priceBookCache: getPriceBookCache(),
      laborRate: getLaborRate(),
    });
  }

  function renderBomTable(bom) {
    let html = `<table class="fc-bom-table">
      <thead><tr>
        <th></th><th>Item</th><th>Qty / Dim</th><th>Mat</th><th>Labor</th><th>Total</th>
      </tr></thead><tbody>`;
    for (const row of bom) {
      let qtyLabel;
      if (row.unit === 'LF') {
        qtyLabel = row.dimLabel
          ? `${row.dimLabel} (${Number(row.qty).toFixed(2)} LF)`
          : `${Number(row.qty).toFixed(2)} LF`;
      } else {
        qtyLabel = `${row.qty} ${row.unit || 'EA'}`;
      }
      const thumb = row.image
        ? `<img class="fc-part-thumb" src="${escapeHtml(row.image)}" alt="" onerror="this.style.display='none'">`
        : '';
      const note = row.note
        ? `<div class="fc-part-note">${escapeHtml(row.note)}</div>`
        : '';
      html += `<tr>
        <td class="fc-thumb-cell">${thumb}</td>
        <td><div class="fc-part-name">${escapeHtml(row.label)}</div>
          <div class="fc-part-key">${escapeHtml(row.priceBookKey || '')}</div>${note}</td>
        <td>${escapeHtml(qtyLabel)}</td>
        <td>${money(row.materialCost)}</td>
        <td title="${escapeHtml(hrs(row.laborHrs))}">${money(row.laborCost)}</td>
        <td>${money(row.totalCost)}</td>
      </tr>`;
    }
    html += '</tbody></table>';
    return html;
  }

  function render() {
    const el = content();
    if (!el) return;
    const selected = getSelectedId();
    const sizeKey = getSizeKey();
    const rot = getRotation();
    const sizes = getSizeOptions() || [];
    let html = '';

    for (const g of fixtureConnectionGroups()) {
      html += `<div class="fc-group">
        <div class="fc-group-label">${escapeHtml(g.label)}</div>
        <div class="fc-tiles">`;
      for (const it of g.items) {
        const on = selected === it.id;
        html += `<button type="button" class="fc-tile${on ? ' active' : ''}"
          title="${escapeHtml(it.description || it.label)}"
          onclick="selectFixtureConnection('${it.id}')">${escapeHtml(it.shortLabel || it.label)}</button>`;
      }
      html += '</div></div>';
    }

    html += `<div class="fc-tools">
      <label>Size <select id="fcSize" onchange="setFixtureConnectionSize(this.value)">`;
    for (const s of sizes) {
      html += `<option value="${escapeHtml(s)}"${s === sizeKey ? ' selected' : ''}>${escapeHtml(s)}"</option>`;
    }
    html += `</select></label>
      <label>Rot <input type="number" id="fcRotation" value="${rot}" step="15"
        style="width:52px" onchange="setFixtureConnectionRotation(this.value)"></label>
      <span class="fc-hint">Click canvas to place · Esc clear</span>
    </div>`;

    const t = selected ? getFixtureConnectionTemplate(selected) : null;
    if (t) {
      const bom = costedBom(t, sizeKey);
      const sum = summarizeFixtureConnectionBom(bom);
      html += `<div class="fc-detail">
        <div class="fc-detail-title">${escapeHtml(t.label)}</div>
        <div class="fc-detail-desc">${escapeHtml(t.description || '')}</div>`;
      if (t.image) {
        const matCap = (t.material && String(t.material).indexOf('copper') >= 0)
        ? (' · Type ' + String(t.copperType || 'm').replace(/^type-?/i, '').toUpperCase() + ' copper')
        : '';
      html += `<div class="fc-assembly-img-wrap">
          <img class="fc-assembly-img" src="${escapeHtml(t.image)}" alt="${escapeHtml(t.label)}"
            onerror="this.parentElement.style.display='none'">
          <div class="fc-assembly-caption">Assembly · ${escapeHtml(t.shortLabel || t.label)}${escapeHtml(matCap)} · ${escapeHtml(sizeKey)}"</div>
        </div>`;
      }
      html += `<div class="fc-bom-label">Bill of materials (Price Book)</div>`;
      html += renderBomTable(bom);
      html += `<div class="fc-bom-totals">
        <span>${sum.partCount} parts</span>
        <span>Mat ${money(sum.materialCost)}</span>
        <span>Labor ${hrs(sum.laborHrs)} · ${money(sum.laborCost)}</span>
        <span class="fc-bom-grand">Total ${money(sum.totalCost)}</span>
      </div>
        <div class="fc-note">Predefined fixture connection — parts explode in the compiler with Price Book material &amp; labor. Plan glyph is schematic only.</div>
      </div>`;
    }

    el.innerHTML = html;
    const prev = preview();
    if (prev) {
      if (t) {
        const bom = costedBom(t, sizeKey);
        const sum = summarizeFixtureConnectionBom(bom);
        prev.textContent = `${t.shortLabel || t.label} · ${money(sum.totalCost)}`;
      } else {
        prev.textContent = 'Pick a connection';
      }
    }
  }

  return {
    render,
    panel,
    refresh: render,
  };
}

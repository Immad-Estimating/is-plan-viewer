// =====================================================
// ITB → Quickbase Bid Draft Bridge
// Building Connected ITB (paste or PDF) → AI map → validate → create QB record
// =====================================================

import ScheduleAI from './schedule-ai.js';

const QB_CONFIG_KEY = 'isplan_qb_config';
const DRAFT_SESSION_KEY = 'isplan_itb_qb_draft';

const FIELD_HINTS = {
  name: ['project name', 'project', 'bid name', 'job name', 'name'],
  client: ['client', 'client name', 'owner', 'customer'],
  builder: ['builder', 'gc', 'general contractor', 'contractor'],
  stage: ['stage', 'status', 'bid stage', 'bid status'],
  address: ['address', 'job address', 'project address', 'street address'],
  city: ['city'],
  state: ['state', 'province'],
  zip: ['zip', 'postal', 'postal code'],
  bidDue: ['bid due', 'due date', 'bid date', 'deadline', 'date due', 'bids due'],
  architect: ['architect', 'design architect'],
  description: ['description', 'scope', 'project description', 'notes'],
  contact: ['contact', 'contact name', 'pm', 'project manager'],
  phone: ['phone', 'telephone', 'contact phone'],
  email: ['email', 'contact email'],
  itbUrl: ['itb', 'building connected', 'plan room', 'bid link', 'project link', 'url'],
  source: ['source', 'lead source'],
  estimator: ['estimator', 'assigned to', 'sales rep'],
  projectNumber: ['project number', 'job number', 'job #', 'project #', 'bc project'],
  bidDue: ['bid due', 'due date', 'bids due', 'proposal due', 'bid date'],
  prebid: ['pre-bid', 'prebid', 'pre bid meeting'],
  jobWalk: ['job walk', 'walkthrough', 'site walk'],
  itbUrl: ['building connected', 'bc link', 'plan room', 'itb url', 'project link'],
  engineer: ['engineer', 'mep engineer', 'mechanical engineer'],
  description: ['description', 'scope', 'project description', 'notes', 'work description'],
};

/** Field types that must never appear in POST /v1/records data */
const NON_WRITABLE_FIELD_TYPES = new Set([
  'formula', 'summary', 'lookup', 'recordid#', 'recordid',
]);

const CHOICE_FIELD_TYPES = new Set([
  'text-choice', 'text-multiple-choice', 'multiselect', 'multiselecttext',
  'dropdown', 'user-input', 'static',
]);

const USER_FIELD_TYPES = new Set(['user', 'multiuser']);

function qbHeaders(config) {
  return {
    'QB-Realm-Hostname': config.realm + '.quickbase.com',
    'Authorization': 'QB-USER-TOKEN ' + config.token,
    'Content-Type': 'application/json',
  };
}

function getQBConfig() {
  try { return JSON.parse(localStorage.getItem(QB_CONFIG_KEY)) || null; } catch { return null; }
}

function _norm(s) { return (s || '').toLowerCase().trim(); }

function _el(tag, attrs, children) {
  const el = document.createElement(tag);
  if (attrs) Object.entries(attrs).forEach(([k, v]) => {
    if (k === 'className') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v);
  });
  if (children != null) {
    if (Array.isArray(children)) children.forEach((c) => { if (c != null) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    else el.appendChild(typeof children === 'string' ? document.createTextNode(children) : children);
  }
  return el;
}

function injectCSS() {
  if (document.getElementById('itb-qb-bridge-css')) return;
  const s = document.createElement('style');
  s.id = 'itb-qb-bridge-css';
  s.textContent = `
    #itbBidBackdrop { display:none;position:fixed;inset:0;z-index:340;background:rgba(0,0,0,0.55); }
    #itbBidBackdrop.open { display:block; }
    #itbBidPanel { display:none;position:fixed;z-index:350;left:50%;top:50%;transform:translate(-50%,-50%);
      width:min(960px,96vw);height:min(90vh,860px);background:#16213e;border:1px solid #0f3460;border-radius:12px;
      box-shadow:0 12px 48px rgba(0,0,0,0.65);flex-direction:column;overflow:hidden; }
    #itbBidPanel.open { display:flex; }
    .itb-header { display:flex;align-items:center;gap:10px;padding:10px 14px;background:#0f3460;flex-shrink:0; }
    .itb-header h2 { margin:0;font-size:15px;color:#4dabf7;flex:1; }
    .itb-body { flex:1;overflow-y:auto;padding:12px 14px;display:flex;flex-direction:column;gap:12px; }
    .itb-step { font-size:10px;color:#ffd43b;text-transform:uppercase;letter-spacing:0.5px;font-weight:700; }
    .itb-itb-input { width:100%;min-height:120px;background:#1a1a2e;border:1px solid #0f3460;color:#e0e0e0;
      padding:8px;border-radius:6px;font-size:12px;font-family:inherit;resize:vertical;box-sizing:border-box; }
    .itb-draft-grid { display:grid;grid-template-columns:1fr 1fr;gap:8px; }
    @media (max-width:700px) { .itb-draft-grid { grid-template-columns:1fr; } }
    .itb-field { background:#1a1a2e;border:1px solid #2a2a4a;border-radius:6px;padding:8px; }
    .itb-field label { display:block;font-size:10px;color:#a0a0c0;margin-bottom:4px; }
    .itb-field input,.itb-field select,.itb-field textarea { width:100%;box-sizing:border-box;
      background:#111827;border:1px solid #333;color:#e0e0e0;padding:5px 7px;border-radius:4px;font-size:12px; }
    .itb-field-meta { font-size:9px;color:#666;margin-top:3px; }
    .itb-src-web { color:#4dabf7; } .itb-src-catalog { color:#69db7c; } .itb-src-itb { color:#ffd43b; }
    .itb-src-estimated,.itb-src-ai { color:#ffa94d; } .itb-src-user { color:#da77f2; }
    .itb-chat-layout { display:flex;flex-direction:column;flex:1;min-height:0;gap:8px; }
    .itb-messages { flex:1;overflow-y:auto;padding:8px;background:#111827;border-radius:8px;border:1px solid #0f3460;min-height:200px;max-height:48vh; }
    .itb-bubble { margin-bottom:12px;max-width:96%; }
    .itb-bubble.user { margin-left:auto; }
    .itb-bubble-inner { padding:8px 10px;border-radius:8px;font-size:12px;line-height:1.45; }
    .itb-bubble.user .itb-bubble-inner { background:#0f3460;color:#e0e0e0;border:1px solid #1a4080; }
    .itb-bubble.assistant .itb-bubble-inner { background:#1a1a2e;color:#c0c0d0;border:1px solid #2a2a4a; }
    .itb-bubble-role { font-size:9px;font-weight:700;text-transform:uppercase;margin-bottom:4px;color:#666; }
    .itb-bubble.user .itb-bubble-role { text-align:right;color:#4dabf7; }
    .itb-draft-block { margin-top:8px;padding:10px;background:#0a1628;border:1px solid #69db7c;border-radius:6px;
      font-family:Consolas,Monaco,monospace;font-size:11px;line-height:1.55;color:#69db7c;white-space:pre-wrap; }
    .itb-chat-compose { display:flex;gap:6px;flex-shrink:0; }
    .itb-chat-compose textarea { flex:1;min-height:44px;max-height:100px;background:#1a1a2e;border:1px solid #0f3460;
      color:#e0e0e0;padding:8px;border-radius:6px;font-size:12px;font-family:inherit;resize:vertical; }
    .itb-source-bar { font-size:10px;color:#666;padding:6px 8px;background:#111b33;border-radius:6px;flex-shrink:0; }
    .itb-actions { display:flex;flex-wrap:wrap;gap:8px;padding:10px 14px;border-top:1px solid #0f3460;background:#111b33;flex-shrink:0; }
    .itb-btn { border:none;padding:7px 14px;border-radius:6px;cursor:pointer;font-size:12px;font-weight:600; }
    .itb-btn-primary { background:#00ff88;color:#0a0a1a; }
    .itb-btn-secondary { background:#0f3460;color:#e0e0e0;border:1px solid #1a4080; }
    .itb-btn-danger { background:#e94560;color:#fff; }
    .itb-dupes { background:rgba(255,169,77,0.08);border:1px solid #ffa94d;border-radius:6px;padding:8px;font-size:11px;color:#ffa94d; }
    .itb-status { font-size:11px;color:#a0a0c0;min-height:16px; }
    .itb-upload-zone { border:2px dashed #0f3460;border-radius:8px;padding:16px;text-align:center;
      background:#111b33;cursor:pointer;transition:border-color 0.15s,background 0.15s; }
    .itb-upload-zone.dragover { border-color:#4dabf7;background:rgba(77,171,247,0.08); }
    .itb-upload-zone.has-file { border-color:#69db7c;border-style:solid; }
    .itb-pdf-meta { font-size:10px;color:#69db7c;margin-top:6px; }
    .itb-tabs { display:flex;gap:4px;margin-bottom:8px; }
    .itb-tab { padding:5px 12px;border-radius:6px;font-size:11px;cursor:pointer;border:1px solid #0f3460;
      background:#1a1a2e;color:#a0a0c0; }
    .itb-tab.active { background:#0f3460;color:#4dabf7;border-color:#4dabf7; }
    .itb-preview { max-height:80px;overflow-y:auto;font-size:10px;color:#666;background:#111827;
      padding:6px;border-radius:4px;white-space:pre-wrap;margin-top:6px; }
    .itb-form-grid { display:grid;grid-template-columns:1fr 1fr;gap:10px; }
    @media (max-width:720px) { .itb-form-grid { grid-template-columns:1fr; } }
    .itb-field-full { grid-column:1 / -1; }
    .itb-field-warn label { color:#ffa94d; }
    .itb-field-warn .itb-field-meta { color:#ffa94d; }
    .itb-preview-upload { background:#0a1628;border:1px solid #0f3460;border-radius:8px;padding:10px;font-size:11px;color:#a0a0c0; }
    .itb-preview-upload strong { color:#69db7c; }
    .itb-ai-panel { border:1px solid #0f3460;border-radius:8px;padding:8px;background:#111827; }
    .itb-ai-panel summary { cursor:pointer;font-size:11px;color:#4dabf7;font-weight:600; }
  `;
  document.head.appendChild(s);
}

const BC_PDF_TEXT_MAX_PAGES = 8;
const BC_PDF_VISION_MAX_PAGES = 4;
const BC_PDF_RENDER_SCALE = 2;

function guessLogicalKey(label) {
  const l = _norm(label);
  for (const [key, hints] of Object.entries(FIELD_HINTS)) {
    if (hints.some((h) => l === h || l.includes(h))) return key;
  }
  return null;
}

function normalizeQBFieldType(f) {
  return (f?.fieldType || f?.type || 'text').toLowerCase();
}

function normalizeQBFieldMode(f) {
  return (f?.mode || '').toLowerCase();
}

/** Formula/lookup/summary use `mode`, not `fieldType` — e.g. mode=formula + fieldType=numeric */
function isNonWritableField(f) {
  if (!f) return true;
  if (f.id <= 4) return true;
  const mode = normalizeQBFieldMode(f);
  if (mode === 'formula' || mode === 'summary' || mode === 'lookup') return true;
  const t = normalizeQBFieldType(f);
  if (NON_WRITABLE_FIELD_TYPES.has(t)) return true;
  return t.includes('formula') || t.includes('summary') || t.includes('lookup');
}

function isNonWritableQBType(type) {
  const t = (type || '').toLowerCase();
  if (NON_WRITABLE_FIELD_TYPES.has(t)) return true;
  return t.includes('formula') || t.includes('summary') || t.includes('lookup');
}

function isWritableField(f) {
  return !isNonWritableField(f);
}

function isChoiceQBField(f) {
  return CHOICE_FIELD_TYPES.has(normalizeQBFieldType(f));
}

function isRelationshipQBField(f) {
  const t = normalizeQBFieldType(f);
  return t === 'dblink' || t.includes('reference');
}

function extractChoices(field) {
  const props = field.properties || {};
  const raw = props.choices || props.options || field.choices || [];
  if (!Array.isArray(raw)) return [];
  return raw.map((c) => {
    if (typeof c === 'string') return c;
    return c.label || c.value || c.name || String(c);
  }).filter(Boolean);
}

async function fetchQBFieldSchema(config) {
  const resp = await fetch('https://api.quickbase.com/v1/fields?tableId=' + config.tableId, {
    method: 'GET',
    headers: qbHeaders(config),
  });
  if (!resp.ok) throw new Error('QB Fields API ' + resp.status);
  const fields = await resp.json();
  return fields.filter(isWritableField).map((f) => ({
    id: f.id,
    label: f.label || ('Field ' + f.id),
    type: f.fieldType || f.type || 'text',
    logicalKey: guessLogicalKey(f.label || ''),
    choices: extractChoices(f),
  }));
}

async function fetchRecentRecordsForCatalog(config, fieldIds, top = 300) {
  const resp = await fetch('https://api.quickbase.com/v1/records/query', {
    method: 'POST',
    headers: qbHeaders(config),
    body: JSON.stringify({
      from: config.tableId,
      select: [...new Set(fieldIds)],
      sortBy: [{ fieldId: 1, order: 'DESC' }],
      options: { skip: 0, top },
    }),
  });
  if (!resp.ok) return [];
  const data = await resp.json();
  return data.data || [];
}

function buildValueCatalog(schema, records, allFieldsRaw = []) {
  const rawById = new Map((allFieldsRaw || []).map((f) => [f.id, f]));
  const catalog = {};
  for (const f of schema) {
    const raw = rawById.get(f.id) || f;
    const set = new Set(extractChoices(raw));
    const includeRecordValues = isChoiceQBField(raw) || USER_FIELD_TYPES.has(normalizeQBFieldType(raw));
    if (includeRecordValues) {
      for (const rec of records) {
        const v = rec[String(f.id)]?.value ?? rec[f.id]?.value ?? rec[String(f.id)] ?? rec[f.id];
        if (v != null && String(v).trim()) set.add(String(v).trim());
      }
    }
    catalog[f.id] = [...set].sort().slice(0, 80);
  }
  return catalog;
}

/** Prefer field types that match each bid column when exact label is missing */
const BID_FIELD_TYPE_PREFERENCES = {
  bidName: ['text'],
  bidClientName: ['text', 'text-choice', 'multiselect'],
  company: ['text-choice', 'text-multiple-choice', 'multiselect', 'text'],
  bidType: ['text-choice', 'text-multiple-choice', 'multiselect'],
  stage: ['text-choice', 'text-multiple-choice', 'multiselect'],
  bidDescription: ['text', 'rich-text', 'paragraph', 'url'],
  bidLead: ['user', 'text', 'text-choice'],
  builderName: ['text', 'dblink', 'text-choice', 'multiselect'],
  builderContactName: ['text'],
  builderContactPhone: ['phone', 'text'],
  builderContactEmail: ['email', 'text'],
  builderContactCell: ['phone', 'text'],
  bidDueDate: ['date', 'datetime'],
  opportunityValue: ['currency', 'numeric', 'percent'],
  opportunityScopeValue: ['currency', 'numeric', 'percent'],
};

function scoreSchemaFieldForBidKey(f, specKey) {
  if (isNonWritableField(f)) return -1000;
  const label = _norm(f.label);
  const hints = BID_FIELD_LABEL_HINTS[specKey] || [];
  const exact = BID_FIELD_EXACT_LABELS[specKey];
  let score = 0;
  if (exact && label === _norm(exact)) score += 100;
  if (hints.some((h) => label === h)) score += 50;
  else if (hints.some((h) => label.includes(h) || h.includes(label))) score += 20;
  const type = normalizeQBFieldType(f);
  const prefs = BID_FIELD_TYPE_PREFERENCES[specKey] || ['text'];
  if (prefs.some((p) => type === p || type.includes(p))) score += 30;
  else if (prefs.some((p) => type.includes('text') && p === 'text')) score += 10;
  return score;
}

function findBestSchemaFieldForBidKey(schema, allFieldsRaw, specKey) {
  const rawById = new Map((allFieldsRaw || []).map((f) => [f.id, f]));
  let best = null;
  let bestScore = 0;
  for (const f of schema) {
    const raw = rawById.get(f.id) || f;
    const score = scoreSchemaFieldForBidKey(raw, specKey);
    if (score > bestScore) {
      bestScore = score;
      best = f;
    }
  }
  return bestScore >= 20 ? best : null;
}

const ITB_JSON_SCHEMA = `{
  "projectName": "",
  "client": "",
  "builder": "",
  "gc": "",
  "owner": "",
  "address": "",
  "city": "",
  "state": "",
  "zip": "",
  "bidDueDate": "",
  "bidDueTime": "",
  "bidDueTimezone": "",
  "prebidDate": "",
  "jobWalkDate": "",
  "architect": "",
  "engineer": "",
  "description": "",
  "contactName": "",
  "contactTitle": "",
  "phone": "",
  "email": "",
  "itbUrl": "",
  "buildingConnectedUrl": "",
  "projectNumber": "",
  "bcProjectId": "",
  "invitationType": "",
  "scope": "",
  "squareFeet": "",
  "projectType": "",
  "tradesRequested": "",
  "tradeNotes": "",
  "sourceSystem": "Building Connected"
}`;

const BC_EXPERT_RULES = `You are an expert at Autodesk Building Connected ITB/bid-invite documents (PDF exports, email PDFs, plan-room printouts).

DOCUMENT NUANCES:
- Header often shows "Building Connected", "Invitation to Bid", "Bid Invite", or GC letterhead.
- "Project Name" / "Project" is the job title — NOT the GC company name.
- "General Contractor" / "GC" / "Contractor" / "Issued by" = builder field (who invited you).
- "Owner" / "Client" may differ from GC — capture both when shown.
- "Project Location" / "Address" may be multi-line (street, city, state ZIP).
- "Bid Date" / "Bids Due" / "Due Date" / "Proposal Due" — include time and timezone if present (e.g. 2:00 PM MST).
- "Pre-Bid Meeting" / "Job Walk" / "Mandatory Walkthrough" — separate dates.
- Capture https://app.buildingconnected.com or buildingconnected.com links as buildingConnectedUrl.
- "Project #" / "Job #" / BC project ID in URL or metadata → projectNumber / bcProjectId.
- Trade scope: Mechanical / HVAC / Plumbing lines → tradesRequested & tradeNotes.
- If scanned/image-only PDF, read visible labels carefully; do not guess missing fields.

Return ONLY a JSON object (no markdown) with this shape:
${ITB_JSON_SCHEMA}
Use exact wording from the document. Dates: ISO YYYY-MM-DD when unambiguous, else keep displayed format in bidDueDate.`;

const ITB_EXTRACT_PROMPT = BC_EXPERT_RULES + '\n\nExtract from the ITB text below:\n';

const ITB_VISION_PROMPT = BC_EXPERT_RULES + `

The attached image(s) are pages from a Building Connected ITB PDF. Read headers, tables, sidebars, and fine print.
If multiple pages, merge into one JSON. Prefer labeled fields over body prose.`;

const BID_DEFAULTS = {
  company: 'IS Mechanical',
  bidType: 'Commercial',
  stage: 'Opportunity Created',
  bidLead: 'Immad Haq',
  bidProjectName: '(Auto — Quickbase calculates)',
};

/** Only these Quickbase bid fields are populated by the AI. */
const BID_FIELD_ORDER = [
  { key: 'bidName', label: 'Bid Name' },
  { key: 'bidProjectName', label: 'Bid Name (formula — QB auto)', auto: true },
  { key: 'bidClientName', label: 'Bid Client Name' },
  { key: 'company', label: 'Company' },
  { key: 'bidType', label: 'Bid Type' },
  { key: 'stage', label: 'Stage' },
  { key: 'bidDescription', label: 'Bid Description' },
  { key: 'bidLead', label: 'IS Companies Bid Lead - Point of Contact' },
  { key: 'builderName', label: 'Builder Name' },
  { key: 'builderContactName', label: 'Builder Contact Name' },
  { key: 'builderContactPhone', label: 'Builder Contact Phone' },
  { key: 'builderContactEmail', label: 'Builder Contact Email' },
  { key: 'builderContactCell', label: 'Builder Contact Cell Phone' },
  { key: 'bidDueDate', label: 'Bid Due Date' },
  { key: 'opportunityValue', label: 'Opportunity Value' },
  { key: 'opportunityScopeValue', label: 'Opportunity Scope Value' },
];

/** Exact Quickbase column labels (Reeis bid table) — tried before fuzzy hints. */
const BID_FIELD_EXACT_LABELS = {
  /** QB "Bid Name" (fid 24) is formula — set writable "Bid Project Name" (fid 51) on create */
  bidName: 'Bid Project Name',
  bidClientName: 'Bid Client Name',
  company: 'Company',
  bidType: 'Bid Type',
  stage: 'Stage',
  bidDescription: 'Bid Description',
  bidLead: 'IS Companies Bid Lead - Point of Contact',
  builderName: 'Builder Name',
  builderContactName: 'Builder Contact Name',
  builderContactPhone: 'Builder Contact Phone',
  builderContactEmail: 'Builder Contact Email',
  builderContactCell: 'Builder Contact Cell Phone',
  bidDueDate: 'Bid Due Date',
  opportunityValue: 'Opportunity Value',
  opportunityScopeValue: 'Opportunity Scope Value',
};

const BID_FIELD_LABEL_HINTS = {
  bidName: ['bid name', 'project name', 'name'],
  bidClientName: ['bid client name', 'bid client', 'client name', 'gc name'],
  company: ['company'],
  bidType: ['bid type'],
  stage: ['stage', 'bid stage'],
  bidDescription: ['bid description', 'description'],
  bidLead: ['bid lead', 'point of contact', 'is companies bid lead', 'companies bid lead'],
  builderName: ['builder name', 'builder'],
  builderContactName: ['builder contact name', 'contact name'],
  builderContactPhone: ['builder contact phone', 'builder phone', 'contact phone'],
  builderContactEmail: ['builder contact email', 'builder email', 'contact email'],
  builderContactCell: ['builder contact cell', 'cell phone', 'mobile'],
  bidDueDate: ['bid due date', 'due date', 'bids due'],
  opportunityValue: ['opportunity value', 'opp value', 'bid value'],
  opportunityScopeValue: ['opportunity scope value', 'scope value', 'mechanical scope value'],
};

async function fetchQBAllFieldsRaw(config) {
  const resp = await fetch('https://api.quickbase.com/v1/fields?tableId=' + config.tableId, {
    method: 'GET',
    headers: qbHeaders(config),
  });
  if (!resp.ok) throw new Error('QB Fields API ' + resp.status);
  return resp.json();
}

function findRecordIdFieldId(allFields) {
  const hit = allFields.find((f) => {
    const t = (f.fieldType || f.type || '').toLowerCase();
    const label = (f.label || '').toLowerCase();
    return t.includes('recordid') || label === 'record id#' || label === 'record id';
  });
  return hit?.id ?? 3;
}

function fieldMetaFromRaw(f) {
  if (!f) return null;
  const type = normalizeQBFieldType(f);
  const mode = normalizeQBFieldMode(f);
  const choices = extractChoices(f);
  return {
    fieldId: f.id,
    label: f.label,
    type,
    mode,
    choices,
    isRelationship: isRelationshipQBField(f),
    isNonWritable: isNonWritableField(f),
    isUser: USER_FIELD_TYPES.has(type),
    isChoice: isChoiceQBField(f),
  };
}

function resolveBidFieldMap(schema, allFieldsRaw) {
  const map = {};
  const recordIdField = findRecordIdFieldId(allFieldsRaw || []);
  const byLabel = new Map((allFieldsRaw || []).map((f) => [_norm(f.label), f]));
  const rawById = new Map((allFieldsRaw || []).map((f) => [f.id, f]));

  for (const spec of BID_FIELD_ORDER) {
    if (spec.auto) {
      map[spec.key] = { skipUpload: true, label: spec.label };
      continue;
    }
    let fieldId = null;
    const exact = BID_FIELD_EXACT_LABELS[spec.key];
    if (exact && byLabel.has(_norm(exact))) {
      const candidate = byLabel.get(_norm(exact));
      if (isNonWritableField(candidate)) {
        map[spec.key] = {
          skipUpload: true,
          fieldId: candidate.id,
          label: spec.label,
          type: normalizeQBFieldType(candidate),
          warn: `QB column "${exact}" is ${normalizeQBFieldMode(candidate) || 'read-only'} — set via related builder record in Quickbase`,
        };
        continue;
      }
      fieldId = candidate.id;
    }
    if (!fieldId && spec.key === 'bidName' && byLabel.has(_norm('Bid Project Name'))) {
      const candidate = byLabel.get(_norm('Bid Project Name'));
      if (!isNonWritableField(candidate)) fieldId = candidate.id;
    }
    if (!fieldId) {
      const best = findBestSchemaFieldForBidKey(schema, allFieldsRaw, spec.key);
      if (best) {
        const rawBest = rawById.get(best.id) || best;
        if (!isNonWritableField(rawBest)) fieldId = best.id;
      }
    }
    if (!fieldId) continue;

    const raw = rawById.get(fieldId);
    const meta = fieldMetaFromRaw(raw);
    if (!meta) continue;

    if (meta.fieldId === recordIdField || meta.isNonWritable) {
      map[spec.key] = {
        skipUpload: true,
        label: spec.label,
        fieldId: meta.fieldId,
        type: meta.type,
        warn: meta.isNonWritable ? `read-only QB type (${meta.type})` : 'maps to Record ID#',
      };
      continue;
    }

    map[spec.key] = {
      ...meta,
      skipUpload: false,
    };
  }
  map._recordIdField = recordIdField;
  return map;
}

function matchChoiceValue(value, choices) {
  if (!choices?.length) return null;
  const s = String(value).trim();
  if (!s) return null;
  const exact = choices.find((c) => c === s);
  if (exact) return exact;
  const ci = choices.find((c) => String(c).toLowerCase() === s.toLowerCase());
  if (ci) return ci;
  const partial = choices.find((c) => {
    const cl = String(c).toLowerCase();
    const sl = s.toLowerCase();
    return cl.includes(sl) || sl.includes(cl);
  });
  return partial || null;
}

function coerceValueForQBField(meta, raw, catalogValues = []) {
  if (raw == null || raw === '') return { ok: false, reason: 'empty' };
  const s = String(raw).trim();
  if (!s || s.startsWith('(Auto') || s.includes('ASK_USER')) {
    return { ok: false, reason: s.includes('ASK_USER') ? 'needs user confirmation' : 'empty' };
  }

  const t = meta.type || 'text';

  if (meta.isRelationship) {
    const n = parseInt(s.replace(/[^\d]/g, ''), 10);
    if (!n || Number.isNaN(n)) {
      return { ok: false, reason: 'relationship field needs numeric Quickbase record ID' };
    }
    return { ok: true, value: n };
  }

  if (meta.isUser || USER_FIELD_TYPES.has(t)) {
    if (s.includes('@')) return { ok: true, value: s };
    const fromCatalog = uniqueChoices.find((c) => String(c).includes('@') && (
      String(c).toLowerCase().startsWith(s.toLowerCase()) ||
      String(c).toLowerCase().includes(s.toLowerCase())
    ));
    if (fromCatalog) return { ok: true, value: fromCatalog };
    return { ok: false, reason: 'user field requires email (not display name)' };
  }

  if (meta.isChoice || CHOICE_FIELD_TYPES.has(t)) {
    const allowed = [...new Set([...(meta.choices || []), ...catalogValues])].filter(Boolean);
    const matched = matchChoiceValue(s, allowed);
    if (!matched) {
      return {
        ok: false,
        reason: `invalid choice — use one of: ${allowed.slice(0, 12).join(' | ')}${allowed.length > 12 ? '…' : ''}`,
      };
    }
    return { ok: true, value: matched };
  }

  const v = formatValueForQB({ type: t }, raw);
  if (v == null || v === '') return { ok: false, reason: 'incompatible value for field type ' + t };
  return { ok: true, value: v };
}

function buildUploadPayload(bidDraft, fieldMap, catalog = {}, allFieldsRaw = []) {
  const sent = [];
  const skipped = [];
  const data = {};
  const recordIdField = fieldMap._recordIdField ?? 3;
  const rawById = new Map((allFieldsRaw || []).map((f) => [f.id, f]));

  for (const spec of BID_FIELD_ORDER) {
    if (spec.auto) continue;
    const meta = fieldMap[spec.key];
    const raw = bidDraft[spec.key];
    if (!meta?.fieldId || meta.skipUpload) {
      if (raw && !meta?.fieldId) skipped.push({ key: spec.key, reason: 'no QB column mapped' });
      else if (raw && meta?.skipUpload) skipped.push({ key: spec.key, reason: meta.warn || 'read-only QB field' });
      continue;
    }
    if (meta.fieldId === recordIdField) {
      skipped.push({ key: spec.key, reason: 'cannot set Record ID on create' });
      continue;
    }
    const qbRaw = rawById.get(meta.fieldId);
    if (qbRaw && isNonWritableField(qbRaw)) {
      skipped.push({
        key: spec.key,
        reason: `fid ${meta.fieldId} is ${qbRaw.mode || qbRaw.fieldType} (read-only)`,
      });
      continue;
    }
    const catalogValues = (meta.isChoice || CHOICE_FIELD_TYPES.has(meta.type))
      ? (catalog[meta.fieldId] || [])
      : [];
    const coerced = coerceValueForQBField(meta, raw, catalogValues);
    if (!coerced.ok) {
      if (raw != null && raw !== '') skipped.push({ key: spec.key, reason: coerced.reason });
      continue;
    }
    data[String(meta.fieldId)] = { value: coerced.value };
    sent.push({ key: spec.key, fieldId: meta.fieldId, label: meta.label, value: coerced.value, type: meta.type });
  }
  return { data, sent, skipped, recordIdField };
}

function parseCreateRecordResponse(result, recordIdField) {
  const meta = result?.metadata || {};
  const lineErrors = meta.lineErrors || {};
  const errKeys = Object.keys(lineErrors);
  if (errKeys.length) {
    const msgs = errKeys.map((k) => `Row ${k}: ${[].concat(lineErrors[k]).join('; ')}`).join(' | ');
    throw new Error('Quickbase rejected the record — ' + msgs);
  }

  const created = meta.createdRecordIds;
  if (Array.isArray(created) && created.length > 0) {
    return created[0];
  }

  const row = result?.data?.[0];
  if (row) {
    const fid = String(recordIdField);
    const val = row[fid]?.value ?? row[recordIdField]?.value;
    if (val != null && val !== '') return val;
  }

  const processed = meta.totalNumberOfRecordsProcessed;
  if (processed === 0 || (Array.isArray(created) && created.length === 0)) {
    throw new Error(
      'Quickbase did not create a record (no record ID returned). '
      + 'Check token has Add Records permission and required fields are mapped. '
      + 'Run debugItbUpload() in the browser console after a failed upload.'
    );
  }
  return null;
}

async function verifyQuickbaseRecord(config, recordId, recordIdField, nameFieldId) {
  const fid = recordIdField ?? 3;
  const select = [fid];
  if (nameFieldId) select.push(nameFieldId);
  const resp = await fetch('https://api.quickbase.com/v1/records/query', {
    method: 'POST',
    headers: qbHeaders(config),
    body: JSON.stringify({
      from: config.tableId,
      select: [...new Set(select)],
      where: `{${fid}.EX.'${recordId}'}`,
      options: { top: 1 },
    }),
  });
  if (!resp.ok) return null;
  const data = await resp.json();
  return data.data?.[0] || null;
}

function buildBuilderCatalog(qbProjects, catalog, fieldMap) {
  const names = new Set();
  for (const p of qbProjects || []) {
    if (p.builder) names.add(String(p.builder).trim());
    if (p.client) names.add(String(p.client).trim());
  }
  const bidNameFid = fieldMap.builderName?.fieldId;
  if (bidNameFid && catalog[bidNameFid]) catalog[bidNameFid].forEach((n) => names.add(n));
  return [...names].filter(Boolean).sort().slice(0, 120);
}

function formatDraftBlock(bidDraft) {
  const lines = ['=== QUICKBASE BID DRAFT ===', ''];
  for (const spec of BID_FIELD_ORDER) {
    const v = bidDraft[spec.key];
    const display = v == null || v === '' ? '—' : String(v);
    lines.push(`${spec.label}: ${display}`);
  }
  lines.push('', '— Edit by chatting below. Say "upload" when ready to push to Quickbase. —');
  return lines.join('\n');
}

function applyBidDefaults(bidDraft, itb) {
  const d = { ...bidDraft };
  if (!d.bidName && itb?.projectName) d.bidName = itb.projectName;
  if (!d.bidClientName && (itb?.builder || itb?.gc)) d.bidClientName = itb.builder || itb.gc;
  if (!d.company) d.company = BID_DEFAULTS.company;
  if (!d.bidType) d.bidType = BID_DEFAULTS.bidType;
  if (!d.stage) d.stage = BID_DEFAULTS.stage;
  if (!d.bidLead) d.bidLead = 'Immad Haq';
  if (!d.bidProjectName) d.bidProjectName = BID_DEFAULTS.bidProjectName;
  if (!d.bidDueDate && itb?.bidDueDate) d.bidDueDate = itb.bidDueDate;
  if (!d.bidDescription && (itb?.description || itb?.scope)) {
    d.bidDescription = [itb.description, itb.scope].filter(Boolean).join(' — ').slice(0, 500);
  }
  if (!d.builderName && (itb?.builder || itb?.gc)) d.builderName = itb.builder || itb.gc;
  if (!d.builderContactName && itb?.contactName) d.builderContactName = itb.contactName;
  if (!d.builderContactPhone && itb?.phone) d.builderContactPhone = itb.phone;
  if (!d.builderContactEmail && itb?.email) d.builderContactEmail = itb.email;
  return d;
}

function describeFieldMapForAI(fieldMap, catalog) {
  const lines = [];
  for (const spec of BID_FIELD_ORDER) {
    if (spec.auto) continue;
    const m = fieldMap[spec.key];
    if (!m?.fieldId) {
      lines.push(`- ${spec.label}: NOT MAPPED in Quickbase`);
      continue;
    }
    if (m.skipUpload) {
      lines.push(`- ${spec.label} (fid ${m.fieldId}): DO NOT UPLOAD — ${m.warn || m.type}`);
      continue;
    }
    const vals = (catalog[m.fieldId] || []).slice(0, 25);
    let extra = `type=${m.type}`;
    if (m.isUser) extra += '; value must be user EMAIL';
    if (m.isRelationship) extra += '; value must be numeric related record ID only';
    if (m.isChoice && vals.length) extra += `; allowed: ${JSON.stringify(vals)}`;
    lines.push(`- ${spec.label} (fid ${m.fieldId}): ${extra}`);
  }
  return lines.join('\n');
}

function buildChatSystemPrompt(ctx) {
  return `You are an expert Quickbase bid coordinator for IS Mechanical (HVAC). You help users turn Building Connected ITBs into a new Quickbase bid through conversation.

QUICKBASE WRITE RULES (mandatory):
- Never set formula, summary, or lookup fields — Quickbase rejects them.
- text-choice / multiselect: use EXACT allowed strings from the field list below (spelling/case).
- user fields: use email address, not display name.
- dblink (relationship): only numeric record ID; if you only have a builder name, leave blank and ask user to link builder in Quickbase.
- date: YYYY-MM-DD. currency/numeric: numbers only.

ONLY populate these fields (no other Quickbase fields):
${BID_FIELD_ORDER.map((s) => `- ${s.label}${s.auto ? ' (do not upload — Quickbase auto-calculates)' : ''}`).join('\n')}

Quickbase columns resolved for this table:
${describeFieldMapForAI(ctx.fieldMap, ctx.catalog)}

MAPPING RULES:
- Bid Name ← ITB project name
- Bid Client Name ← General Contractor on invite (not owner unless no GC)
- Company ← default "IS Mechanical" for HVAC invites unless user overrides
- Bid Type ← default "Commercial"
- Stage ← default "Opportunity Created"
- Bid Description ← from ITB or write a concise 1–2 sentence summary
- IS Companies Bid Lead ← default "Immad"
- Builder Name / Contact fields ← from ITB GC block; MATCH existing Quickbase builder names from catalog when spelling is close (prefer exact catalog spelling)
- If no catalog match for builder, set builderName to ITB value and add note "ASK_USER: confirm new builder record before upload"
- NEVER auto-create builder records — ask user to confirm first
- Bid Due Date ← ITB due date/time
- Opportunity Value & Opportunity Scope Value ← only if numeric; otherwise leave blank
- For Company, Bid Type, Stage: pick ONLY from allowed values listed above

Known builder/GC names in Quickbase: ${JSON.stringify(ctx.builderCatalog.slice(0, 40))}
Sample past bids (name, client, stage): ${JSON.stringify(ctx.bidHistory.slice(0, 15))}
Possible duplicate bids: ${JSON.stringify(ctx.duplicates)}

ITB extract: ${JSON.stringify(ctx.itb)}

Each response MUST be valid JSON only:
{
  "message": "friendly reply to user (markdown ok)",
  "draft": { "bidName": "...", ... all keys ... },
  "draftDisplay": "same as formatDraftBlock plain text with Label: value lines",
  "needsUserConfirm": ["optional list e.g. create new builder: ABC Construction"]
}`;
}

async function callGeminiChat(systemPrompt, messages, maxTokens = 8192) {
  const { apiKey, model } = _geminiModel();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const contents = messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: { temperature: 0.2, maxOutputTokens: maxTokens },
    }),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error('Gemini chat ' + res.status + ': ' + t.slice(0, 180));
  }
  const data = await res.json();
  return data.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
}

function parseChatResponse(text, itb = {}) {
  const parsed = parseJsonFromText(text);
  const draft = applyBidDefaults(parsed.draft || {}, itb);
  if (!parsed.draftDisplay) parsed.draftDisplay = formatDraftBlock(draft);
  parsed.draft = draft;
  return parsed;
}

function _geminiModel() {
  const cfg = ScheduleAI.getConfig();
  if (!cfg?.apiKey) throw new Error('NO_API_KEY');
  return { apiKey: cfg.apiKey, model: cfg.model || 'gemini-2.5-flash' };
}

async function callGeminiText(prompt, maxTokens = 4096) {
  const { apiKey, model } = _geminiModel();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.15, maxOutputTokens: maxTokens },
    }),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error('Gemini ' + res.status + ': ' + t.slice(0, 180));
  }
  const data = await res.json();
  return data.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
}

function stripDataUrl(dataUrl) {
  return dataUrl.replace(/^data:[^;]+;base64,/, '');
}

async function callGeminiVision(prompt, imageDataUrls, maxTokens = 4096) {
  const { apiKey, model } = _geminiModel();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const parts = [{ text: prompt }];
  for (const dataUrl of imageDataUrls) {
    const mimeMatch = dataUrl.match(/^data:([^;]+);/);
    parts.push({
      inline_data: {
        mime_type: mimeMatch ? mimeMatch[1] : 'image/jpeg',
        data: stripDataUrl(dataUrl),
      },
    });
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: { temperature: 0.1, maxOutputTokens: maxTokens },
    }),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error('Gemini vision ' + res.status + ': ' + t.slice(0, 180));
  }
  const data = await res.json();
  return data.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
}

function isLowQualityPdfText(text) {
  const stripped = (text || '').replace(/\s/g, '');
  if (stripped.length < 100) return true;
  const nonAscii = (text.match(/[^\x20-\x7E\n\r\t]/g) || []).length;
  if (nonAscii / Math.max(stripped.length, 1) > 0.2) return true;
  const spaces = (text.match(/ /g) || []).length;
  if (stripped.length > 300 && spaces < stripped.length / 35) return true;
  return false;
}

async function extractPdfTextLayer(pdfDoc, maxPages) {
  const pages = Math.min(pdfDoc.numPages, maxPages);
  const chunks = [];
  for (let i = 1; i <= pages; i++) {
    const page = await pdfDoc.getPage(i);
    const tc = await page.getTextContent();
    const line = tc.items.map((it) => (it.str || '') + (it.hasEOL ? '\n' : ' ')).join('');
    chunks.push(`--- Page ${i} of ${pdfDoc.numPages} ---\n${line.trim()}`);
  }
  return chunks.join('\n\n');
}

async function renderPdfPagesToImages(pdfDoc, maxPages, scale = BC_PDF_RENDER_SCALE) {
  const pages = Math.min(pdfDoc.numPages, maxPages);
  const images = [];
  for (let i = 1; i <= pages; i++) {
    const page = await pdfDoc.getPage(i);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    images.push(canvas.toDataURL('image/jpeg', 0.88));
  }
  return images;
}

/** Parse BC PDF: text layer first; vision on scanned/low-text PDFs; hybrid merges both. */
async function ingestBuildingConnectedPdf(file, pdfjsLib) {
  if (!pdfjsLib) throw new Error('PDF library not available');
  const buf = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buf.slice(0) }).promise;
  const text = await extractPdfTextLayer(pdf, BC_PDF_TEXT_MAX_PAGES);
  const lowText = isLowQualityPdfText(text);

  if (!lowText && text.replace(/\s/g, '').length >= 120) {
    return {
      fileName: file.name,
      numPages: pdf.numPages,
      method: 'pdf-text',
      text,
      images: [],
    };
  }

  const images = await renderPdfPagesToImages(pdf, BC_PDF_VISION_MAX_PAGES);
  const method = lowText && text.replace(/\s/g, '').length >= 40 ? 'pdf-hybrid' : 'pdf-vision';
  return {
    fileName: file.name,
    numPages: pdf.numPages,
    method,
    text,
    images,
  };
}

function normalizeItbExtract(raw) {
  const itb = { ...raw };
  if (!itb.builder && itb.gc) itb.builder = itb.gc;
  if (!itb.client && itb.owner) itb.client = itb.owner;
  if (!itb.itbUrl && itb.buildingConnectedUrl) itb.itbUrl = itb.buildingConnectedUrl;
  if (itb.bidDueTime && itb.bidDueDate && !String(itb.bidDueDate).includes(itb.bidDueTime)) {
    itb.bidDueDate = String(itb.bidDueDate) + ' ' + itb.bidDueTime + (itb.bidDueTimezone ? ' ' + itb.bidDueTimezone : '');
  }
  return itb;
}

/** Extract ITB fields from PDF text / paste without AI */
function parseItbTextHeuristic(text) {
  const t = (text || '').replace(/\r/g, '');
  const line = (re) => { const m = t.match(re); return m ? m[1].trim().replace(/\s+/g, ' ').slice(0, 400) : ''; };
  const raw = {
    projectName: line(/(?:Project\s*Name|Project\s*Title)\s*[:\-]\s*(.+)/i)
      || line(/(?:^|\n)Project\s*[:\-]\s*(.+)/i),
    builder: line(/(?:General\s*Contractor|GC|Contractor|Issued\s*by)\s*[:\-]\s*(.+)/i),
    client: line(/(?:Owner|Client)\s*[:\-]\s*(.+)/i),
    bidDueDate: line(/(?:Bids?\s*Due|Bid\s*Due|Due\s*Date|Proposal\s*Due)\s*[:\-]\s*([^\n]+)/i),
    description: line(/(?:Scope\s*of\s*Work|Scope|Description)\s*[:\-]\s*(.+)/i),
    contactName: line(/(?:Contact|Attn|Attention)\s*[:\-]\s*(.+)/i),
    phone: line(/(?:Phone|Tel(?:ephone)?)\s*[:\-]\s*([\d\-\.\(\)\s\+ext]+)/i),
    email: (t.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/) || [])[0] || '',
    buildingConnectedUrl: line(/(https?:\/\/[^\s]*buildingconnected[^\s]*)/i),
    address: line(/(?:Project\s*Location|Address|Location)\s*[:\-]\s*(.+)/i),
  };
  if (!raw.projectName && t.length > 80) {
    const invite = t.match(/(?:Invitation to Bid|ITB)[^\n]*\n+([A-Z0-9][^\n]{10,100})/i);
    if (invite) raw.projectName = invite[1].trim();
  }
  return normalizeItbExtract(raw);
}

function itbToBidDraft(itb) {
  const desc = [itb.description, itb.scope, itb.address].filter(Boolean).join(' — ');
  return applyBidDefaults({
    bidName: itb.projectName,
    bidClientName: itb.builder || itb.gc || itb.client,
    bidDescription: desc.slice(0, 800),
    bidDueDate: itb.bidDueDate,
    builderContactName: itb.contactName,
    builderContactPhone: itb.phone,
    builderContactEmail: itb.email,
  }, itb);
}

function parseDueDateForInput(val) {
  if (!val) return '';
  const d = new Date(String(val).trim());
  if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  const m = String(val).match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const m2 = String(val).match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (m2) {
    let y = parseInt(m2[3], 10);
    if (y < 100) y += 2000;
    return `${y}-${String(m2[1]).padStart(2, '0')}-${String(m2[2]).padStart(2, '0')}`;
  }
  return String(val).slice(0, 10);
}

async function extractItbFromIngest(ingest) {
  if (ingest.method === 'pdf-text' || (ingest.method === 'pdf-hybrid' && ingest.text)) {
    const prompt = ITB_EXTRACT_PROMPT + '\n\n---\n\n' + (ingest.text || '').slice(0, 32000);
    const resp = await callGeminiText(prompt, 3072);
    return normalizeItbExtract(parseJsonFromText(resp));
  }
  if (ingest.method === 'pdf-hybrid' && ingest.images?.length) {
    const textPart = (ingest.text || '').slice(0, 12000);
    const prompt = ITB_VISION_PROMPT + '\n\nSupplemental text layer (may be incomplete):\n' + textPart;
    const resp = await callGeminiVision(prompt, ingest.images, 4096);
    return normalizeItbExtract(parseJsonFromText(resp));
  }
  if (ingest.method === 'pdf-vision' && ingest.images?.length) {
    const resp = await callGeminiVision(ITB_VISION_PROMPT, ingest.images, 4096);
    return normalizeItbExtract(parseJsonFromText(resp));
  }
  if (ingest.text) {
    const resp = await callGeminiText(ITB_EXTRACT_PROMPT + '\n\n---\n\n' + ingest.text.slice(0, 32000), 3072);
    return normalizeItbExtract(parseJsonFromText(resp));
  }
  throw new Error('No ITB content to extract');
}

function parseJsonFromText(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : text;
  const obj = raw.match(/\{[\s\S]*\}/);
  const arr = raw.match(/\[[\s\S]*\]/);
  try {
    if (obj) return JSON.parse(obj[0]);
    if (arr) return JSON.parse(arr[0]);
  } catch { /* */ }
  throw new Error('Could not parse AI JSON response');
}

function findDuplicates(itb, qbProjects) {
  const name = _norm(itb.projectName);
  if (!name || name.length < 3) return [];
  return (qbProjects || []).map((p) => {
    const pn = _norm(p.name);
    let score = 0;
    if (pn === name) score = 1;
    else if (pn.includes(name) || name.includes(pn)) score = 0.85;
    else {
      const words = name.split(/\s+/).filter((w) => w.length > 2);
      const hits = words.filter((w) => pn.includes(w)).length;
      score = words.length ? hits / words.length : 0;
    }
    if (_norm(itb.client) && _norm(p.client) && (_norm(p.client).includes(_norm(itb.client)) || _norm(itb.client).includes(_norm(p.client)))) score += 0.1;
    return { qbId: p.id, name: p.name, client: p.client, stage: p.stage, score: Math.min(1, score) };
  }).filter((d) => d.score >= 0.55).sort((a, b) => b.score - a.score).slice(0, 5);
}

function formatValueForQB(field, value) {
  if (value == null || value === '') return null;
  const t = (field.type || '').toLowerCase();
  const s = String(value).trim();
  if (t.includes('date') && !t.includes('time')) {
    const d = new Date(s);
    if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  if (t.includes('datetime') || t === 'timestamp') {
    const d = new Date(s);
    if (!isNaN(d.getTime())) return d.toISOString();
  }
  if (t === 'checkbox') return s.toLowerCase() === 'true' || s === '1' || s.toLowerCase() === 'yes';
  if (t === 'numeric' || t === 'currency' || t === 'percent') {
    const n = parseFloat(s.replace(/[^0-9.-]/g, ''));
    return isNaN(n) ? null : n;
  }
  return s;
}

async function createQuickbaseRecordFromDraft(config, bidDraft, fieldMap, catalog = {}, allFieldsRaw = []) {
  const { data, sent, skipped, recordIdField } = buildUploadPayload(bidDraft, fieldMap, catalog, allFieldsRaw);

  if (!fieldMap.bidName?.fieldId) {
    throw new Error('Bid Name is not mapped to a Quickbase column. Open ⚙ → Re-discover Fields, or check column label is exactly "Bid Name".');
  }
  if (!data[String(fieldMap.bidName.fieldId)]) {
    throw new Error('Bid Name is empty — set it in the chat draft before uploading.');
  }
  if (Object.keys(data).length === 0) {
    const unmapped = skipped.filter((s) => s.reason === 'no QB column mapped').map((s) => s.key);
    throw new Error(
      'No fields to upload. Unmapped: ' + (unmapped.join(', ') || 'all')
      + '. Use Re-discover Fields on the Active Bids panel.'
    );
  }

  const fieldsToReturn = [recordIdField];
  if (fieldMap.bidName?.fieldId) fieldsToReturn.push(fieldMap.bidName.fieldId);

  const body = { to: config.tableId, data: [data], fieldsToReturn: [...new Set(fieldsToReturn)] };
  console.log('[ITB→QB] Upload payload:', { tableId: config.tableId, sent, skipped, fieldCount: Object.keys(data).length });

  const resp = await fetch('https://api.quickbase.com/v1/records', {
    method: 'POST',
    headers: qbHeaders(config),
    body: JSON.stringify(body),
  });
  const result = await resp.json().catch(() => ({}));
  console.log('[ITB→QB] Upload response:', result);

  if (!resp.ok) {
    const err = JSON.stringify(result).slice(0, 400);
    throw new Error('QB create HTTP ' + resp.status + ': ' + err);
  }

  const rid = parseCreateRecordResponse(result, recordIdField);
  if (rid == null || rid === '') {
    throw new Error('Quickbase returned success but no record ID. See console for [ITB→QB] Upload response.');
  }

  const verified = await verifyQuickbaseRecord(config, rid, recordIdField, fieldMap.bidName?.fieldId);
  if (!verified) {
    console.warn('[ITB→QB] Record ID returned but verify query found nothing:', rid);
  }

  return { recordId: rid, sent, skipped, verified: !!verified, rawResponse: result };
}

/** Node / Cursor agent: load schema, catalog, and field map (no Gemini). */
export async function prepareQBUpload(config) {
  const allFieldsRaw = await fetchQBAllFieldsRaw(config);
  const schema = await fetchQBFieldSchema(config);
  const fieldIds = schema.map((f) => f.id);
  const records = await fetchRecentRecordsForCatalog(config, fieldIds);
  const catalog = buildValueCatalog(schema, records, allFieldsRaw);
  const fieldMap = resolveBidFieldMap(schema, allFieldsRaw);
  return { allFieldsRaw, schema, catalog, fieldMap, records };
}

/** Node / Cursor agent: create bid from draft object (no Gemini). */
export async function uploadBidToQuickbase(config, bidDraft, qbContext = null) {
  const ctx = qbContext || await prepareQBUpload(config);
  const draft = applyBidDefaults(bidDraft, bidDraft._itb || {});
  const preview = buildUploadPayload(draft, ctx.fieldMap, ctx.catalog, ctx.allFieldsRaw);
  const result = await createQuickbaseRecordFromDraft(
    config, draft, ctx.fieldMap, ctx.catalog, ctx.allFieldsRaw,
  );
  return { ...result, preview, draft };
}

export function configFromEnv(env) {
  const e = env || (typeof process !== 'undefined' && process.env) || {};
  const token = e.QB_USER_TOKEN || e.QUICKBASE_TOKEN;
  if (!token) throw new Error('Set QB_USER_TOKEN (Quickbase user token)');
  return {
    realm: (e.QB_REALM || 'reeisinc').replace(/\.quickbase\.com$/, ''),
    tableId: e.QB_TABLE_ID || 'bkkh6iiww',
    token,
  };
}

export function inspectFieldMap(fieldMap, catalog) {
  return describeFieldMapForAI(fieldMap, catalog);
}

export {
  BID_FIELD_ORDER,
  BID_DEFAULTS,
  BID_FIELD_EXACT_LABELS,
  applyBidDefaults,
  buildUploadPayload,
  createQuickbaseRecordFromDraft,
  fetchQBAllFieldsRaw,
  resolveBidFieldMap,
  formatDraftBlock,
  isNonWritableField,
  isWritableField,
  extractChoices,
  normalizeQBFieldType,
  normalizeQBFieldMode,
};

export function installItbQbBridge(ctx = {}) {
  const {
    escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]),
    showToast = (msg) => console.log(msg),
    getQBProjects = () => [],
    onAfterCreate = async () => {},
    pdfjsLib = null,
  } = ctx;

  injectCSS();
  ensureBackdrop();
  try {
    const raw = sessionStorage.getItem(DRAFT_SESSION_KEY);
    if (raw && JSON.parse(raw).step === 'done') sessionStorage.removeItem(DRAFT_SESSION_KEY);
  } catch { /* */ }

  function createInitialState() {
    return {
      step: 'input',
      inputMode: 'pdf',
      itbText: '',
      pdfIngest: null,
      pdfFileName: '',
      itb: null,
      schema: [],
      catalog: {},
      fieldMap: {},
      bidDraft: {},
      builderCatalog: [],
      duplicates: [],
      messages: [],
      status: '',
      createdRecordId: null,
      systemPrompt: '',
      uploading: false,
      allFieldsRaw: [],
      aiPanelOpen: false,
    };
  }

  let state = createInitialState();

  function ensureBackdrop() {
    if (document.getElementById('itbBidBackdrop')) return;
    const bd = document.createElement('div');
    bd.id = 'itbBidBackdrop';
    bd.setAttribute('aria-hidden', 'true');
    bd.addEventListener('click', () => closePanel());
    document.body.appendChild(bd);
  }

  function setPanelOpen(isOpen) {
    document.getElementById('itbBidPanel')?.classList.toggle('open', isOpen);
    document.getElementById('itbBidBackdrop')?.classList.toggle('open', isOpen);
  }

  function resetToNewBid() {
    state = createInitialState();
    try { sessionStorage.removeItem(DRAFT_SESSION_KEY); } catch { /* */ }
    renderPanel();
  }

  function loadSession() {
    try {
      const s = sessionStorage.getItem(DRAFT_SESSION_KEY);
      if (!s) return;
      const parsed = JSON.parse(s);
      if (parsed.step === 'done' || parsed.step === 'review') {
        sessionStorage.removeItem(DRAFT_SESSION_KEY);
        return;
      }
      if (parsed.step === 'chat') parsed.step = 'editor';
      Object.assign(state, parsed);
      state.pdfIngest = null;
      state.uploading = false;
    } catch { /* */ }
  }

  function saveSession() {
    if (state.step === 'done' || state.uploading) return;
    try {
      sessionStorage.setItem(DRAFT_SESSION_KEY, JSON.stringify({
        step: state.step,
        inputMode: state.inputMode,
        itbText: state.itbText,
        pdfFileName: state.pdfFileName,
        itb: state.itb,
        bidDraft: state.bidDraft,
        step: state.step,
        messages: state.messages,
        duplicates: state.duplicates,
        status: state.status,
        createdRecordId: state.createdRecordId,
      }));
    } catch { /* */ }
  }

  function setStatus(msg, color) {
    state.status = msg;
    const el = document.getElementById('itbStatus');
    if (el) { el.textContent = msg; el.style.color = color || '#a0a0c0'; }
    saveSession();
  }

  async function loadQBContextForState() {
    const config = getQBConfig();
    if (!config?.token) throw new Error('Configure Quickbase token first (⚙ on Active Bids panel).');
    const ctx = await prepareQBUpload(config);
    state.allFieldsRaw = ctx.allFieldsRaw;
    state.schema = ctx.schema;
    state.catalog = ctx.catalog;
    state.fieldMap = ctx.fieldMap;
    state.builderCatalog = buildBuilderCatalog(getQBProjects(), state.catalog, state.fieldMap);
    return config;
  }

  function collectDraftFromForm() {
    if (state.step !== 'editor' && state.step !== 'done') return;
    for (const spec of BID_FIELD_ORDER) {
      if (spec.auto) continue;
      const el = document.getElementById('itbField_' + spec.key);
      if (!el || el.disabled) continue;
      const v = el.value?.trim();
      if (v) state.bidDraft[spec.key] = v;
      else delete state.bidDraft[spec.key];
    }
    state.bidDraft = applyBidDefaults(state.bidDraft, state.itb || {});
    saveSession();
  }

  function formatUploadPreviewHtml() {
    if (!state.fieldMap?.bidName?.fieldId) return 'Loading Quickbase columns…';
    const preview = buildUploadPayload(
      state.bidDraft || {}, state.fieldMap || {}, state.catalog || {}, state.allFieldsRaw || [],
    );
    state.lastUploadSkipped = preview.skipped;
    const sent = preview.sent.map((s) => s.label).join(', ') || '(none)';
    const skip = preview.skipped.filter((s) => s.reason).map((s) => s.key).join(', ') || '(none)';
    const ok = preview.data[String(state.fieldMap.bidName?.fieldId)];
    return `<strong>Ready to upload:</strong> ${ok ? 'Yes' : 'No — fill Project name (Bid Project Name)'}<br>`
      + `<span style="color:#69db7c">Will send:</span> ${escapeHtml(sent)}<br>`
      + (preview.skipped.length ? `<span style="color:#888">Skipped:</span> ${escapeHtml(skip)}` : '');
  }

  function renderDraftForm(container) {
    const grid = _el('div', { className: 'itb-form-grid', id: 'itbDraftForm' });
    for (const spec of BID_FIELD_ORDER) {
      if (spec.auto) continue;
      const meta = state.fieldMap?.[spec.key];
      const val = state.bidDraft?.[spec.key] ?? '';
      const wrap = _el('div', {
        className: 'itb-field' + (spec.key === 'bidDescription' ? ' itb-field-full' : '')
          + (meta?.skipUpload ? ' itb-field-warn' : ''),
      });
      wrap.appendChild(_el('label', { for: 'itbField_' + spec.key }, spec.label + (spec.key === 'bidName' ? ' → QB Bid Project Name' : '')));

      let input;
      const choices = meta?.isChoice && !meta?.skipUpload
        ? (state.catalog?.[meta.fieldId] || meta.choices || [])
        : [];

      if (meta?.skipUpload) {
        input = _el('input', { type: 'text', id: 'itbField_' + spec.key, disabled: true, value: val ? String(val) : '' });
        wrap.appendChild(input);
        wrap.appendChild(_el('div', { className: 'itb-field-meta' }, meta.warn || 'Set in Quickbase after create (lookup/formula)'));
      } else if (choices.length > 0) {
        input = _el('select', { id: 'itbField_' + spec.key });
        input.appendChild(_el('option', { value: '' }, '— Select —'));
        for (const c of choices) input.appendChild(_el('option', { value: c }, c));
        if (val) input.value = String(val);
      } else if ((meta?.type || '').includes('date')) {
        input = _el('input', { type: 'date', id: 'itbField_' + spec.key, value: parseDueDateForInput(val) });
      } else if (spec.key === 'bidDescription') {
        input = _el('textarea', { id: 'itbField_' + spec.key, rows: 4 }, val ? String(val) : '');
      } else {
        input = _el('input', { type: 'text', id: 'itbField_' + spec.key, value: val ? String(val) : '' });
      }
      input.addEventListener('input', () => {
        collectDraftFromForm();
        const prev = document.getElementById('itbUploadPreview');
        if (prev) prev.innerHTML = formatUploadPreviewHtml();
      });
      input.addEventListener('change', () => {
        collectDraftFromForm();
        const prev = document.getElementById('itbUploadPreview');
        if (prev) prev.innerHTML = formatUploadPreviewHtml();
      });
      wrap.appendChild(input);
      if (!meta?.fieldId) {
        wrap.appendChild(_el('div', { className: 'itb-field-meta' }, 'Column not found in Quickbase'));
      }
      grid.appendChild(wrap);
    }
    container.appendChild(grid);
    const prev = _el('div', { className: 'itb-preview-upload', id: 'itbUploadPreview' });
    prev.innerHTML = formatUploadPreviewHtml();
    container.appendChild(prev);
  }

  async function continueToBidForm() {
    const config = getQBConfig();
    if (!config?.token) {
      setStatus('Open Active Bids → ⚙ and enter your Quickbase token first.', '#e94560');
      return;
    }
    let text = '';
    if (state.inputMode === 'pdf') {
      if (!state.pdfIngest) {
        setStatus('Upload your Building Connected ITB PDF first.', '#e94560');
        return;
      }
      text = state.pdfIngest.text || '';
      if (!text || text.replace(/\s/g, '').length < 40) {
        setStatus('PDF has little text — fill the form manually or use AI assist (needs API key).', '#ffa94d');
      }
    } else {
      text = (document.getElementById('itbPasteArea')?.value || state.itbText || '').trim();
      if (text.length < 20) {
        setStatus('Paste more ITB text, or switch to PDF upload.', '#e94560');
        return;
      }
      state.itbText = text;
    }

    setStatus('Loading Quickbase & reading ITB…', '#ffd43b');
    renderPanel();
    try {
      await loadQBContextForState();
      state.itb = parseItbTextHeuristic(text);
      state.bidDraft = itbToBidDraft(state.itb);
      state.duplicates = findDuplicates(state.itb, getQBProjects());
      state.step = 'editor';
      state.messages = [{
        role: 'assistant',
        content: 'Review the form below — we pre-filled what we could from your ITB. Pick values from the dropdowns, then click **Upload to Quickbase**. Builder contact fields are set in Quickbase after you link a builder.',
      }];
      const n = BID_FIELD_ORDER.filter((s) => !s.auto && state.bidDraft[s.key]).length;
      setStatus('Form ready. Edit fields, then upload. No terminal needed.', '#00ff88');
    } catch (e) {
      console.error(e);
      setStatus('Error: ' + e.message, '#e94560');
    }
    saveSession();
    renderPanel();
  }

  async function runAiAssist() {
    if (!ScheduleAI.isConfigured()) {
      setStatus('AI assist needs a Gemini API key (Schedule AI config). You can still use the form without AI.', '#ffa94d');
      return;
    }
    collectDraftFromForm();
    setStatus('AI is reading your ITB…', '#ffd43b');
    try {
      let ingest;
      if (state.inputMode === 'pdf' && state.pdfIngest) ingest = state.pdfIngest;
      else ingest = { method: 'paste', text: state.itbText || '', fileName: null, numPages: 0 };
      if (ingest.method === 'pdf-vision' || ingest.method === 'pdf-hybrid') {
        state.itb = await extractItbFromIngest(ingest);
      } else if (ingest.text?.length > 40) {
        state.itb = await extractItbFromIngest({ method: 'paste', text: ingest.text });
      } else {
        throw new Error('Not enough ITB text for AI');
      }
      state.bidDraft = itbToBidDraft(state.itb);
      const bidHistory = (getQBProjects() || []).map((p) => ({ name: p.name, client: p.client, stage: p.stage }));
      state.systemPrompt = buildChatSystemPrompt({
        itb: state.itb,
        fieldMap: state.fieldMap,
        catalog: state.catalog,
        builderCatalog: state.builderCatalog,
        bidHistory,
        duplicates: state.duplicates,
      });
      state.aiPanelOpen = true;
      state.messages.push({ role: 'user', content: 'Fill the bid form from this ITB using exact Quickbase dropdown values.' });
      const resp = await callGeminiChat(state.systemPrompt, state.messages, 8192);
      const parsed = parseChatResponse(resp, state.itb);
      state.bidDraft = parsed.draft;
      state.messages.push({
        role: 'assistant',
        content: parsed.message || 'Updated the form from your ITB.',
        draftDisplay: parsed.draftDisplay,
      });
      setStatus('AI updated the form — review and upload.', '#00ff88');
    } catch (e) {
      state.messages.push({ role: 'assistant', content: 'AI error: ' + e.message });
      setStatus('AI failed: ' + e.message + ' — you can still edit the form manually.', '#e94560');
    }
    saveSession();
    renderPanel();
  }

  function renderMessageList(container) {
    container.innerHTML = '';
    if (state.duplicates?.length && state.messages.length <= 2) {
      const dup = _el('div', { className: 'itb-dupes', style: 'margin-bottom:8px' });
      dup.innerHTML = '<strong>⚠ Possible duplicate bids:</strong> ' +
        state.duplicates.map((d) => escapeHtml(d.name)).join(' · ');
      container.appendChild(dup);
    }
    for (const m of state.messages) {
      const bubble = _el('div', { className: 'itb-bubble ' + m.role });
      bubble.appendChild(_el('div', { className: 'itb-bubble-role' }, m.role === 'user' ? 'You' : 'Assistant'));
      const inner = _el('div', { className: 'itb-bubble-inner' });
      inner.textContent = m.content;
      bubble.appendChild(inner);
      if (m.role === 'assistant' && m.draftDisplay) {
        const block = _el('pre', { className: 'itb-draft-block' });
        block.textContent = m.draftDisplay;
        bubble.appendChild(block);
      }
      container.appendChild(bubble);
    }
    container.scrollTop = container.scrollHeight;
  }

  async function sendChatMessage(userText) {
    const text = (userText || '').trim();
    if (!text) return;
    if (/^upload(\s+to\s+quickbase)?[.!]?$/i.test(text)) {
      state.messages.push({ role: 'user', content: text });
      renderPanel();
      await submitToQuickbase();
      return;
    }
    if (!ScheduleAI.isConfigured()) {
      setStatus('AI chat needs a Gemini API key in Schedule AI config.', '#e94560');
      return;
    }
    if (!state.systemPrompt && state.fieldMap) {
      const bidHistory = (getQBProjects() || []).map((p) => ({ name: p.name, client: p.client, stage: p.stage }));
      state.systemPrompt = buildChatSystemPrompt({
        itb: state.itb,
        fieldMap: state.fieldMap,
        catalog: state.catalog,
        builderCatalog: state.builderCatalog,
        bidHistory,
        duplicates: state.duplicates,
      });
    }
    state.aiPanelOpen = true;
    collectDraftFromForm();
    state.messages.push({ role: 'user', content: text });
    renderPanel();
    setStatus('Thinking…', '#ffd43b');
    try {
      const history = state.messages.slice(0, -1).map((m) => ({
        role: m.role,
        content: m.role === 'assistant' ? (m.content + (m.draftDisplay ? '\n\n' + m.draftDisplay : '')) : m.content,
      }));
      history.push({ role: 'user', content: text });
      const resp = await callGeminiChat(state.systemPrompt, history, 8192);
      const parsed = parseChatResponse(resp, state.itb);
      state.bidDraft = parsed.draft;
      if (!parsed.draftDisplay) parsed.draftDisplay = formatDraftBlock(state.bidDraft);
      state.messages.push({
        role: 'assistant',
        content: parsed.message || 'Updated the form.',
        draftDisplay: parsed.draftDisplay,
      });
      const confirmNote = (parsed.needsUserConfirm || []).join('; ');
      setStatus(confirmNote || 'Form updated — review fields, then Upload.', '#00ff88');
    } catch (e) {
      state.messages.push({ role: 'assistant', content: 'Error: ' + e.message });
      setStatus(e.message, '#e94560');
    }
    saveSession();
    renderPanel();
  }

  function renderPanel() {
    const body = document.getElementById('itbBidBody');
    const actions = document.getElementById('itbBidActions');
    if (!body || !actions) return;
    body.innerHTML = '';
    actions.innerHTML = '';

    if (state.step === 'input') {
      body.appendChild(_el('div', { className: 'itb-step' }, 'Step 1 — Add your ITB'));
      body.appendChild(_el('p', { style: 'font-size:11px;color:#888;margin:0 0 8px' },
        'Upload a Building Connected PDF or paste invite text. Next you get a simple form — pick dropdowns and click Upload. Only needs your Quickbase token (Active Bids ⚙). AI help is optional.'));

      const tabs = _el('div', { className: 'itb-tabs' });
      const tabPdf = _el('button', { type: 'button', className: 'itb-tab' + (state.inputMode === 'pdf' ? ' active' : '') }, 'PDF upload');
      const tabPaste = _el('button', { type: 'button', className: 'itb-tab' + (state.inputMode === 'paste' ? ' active' : '') }, 'Paste text');
      tabPdf.onclick = () => { state.inputMode = 'pdf'; renderPanel(); };
      tabPaste.onclick = () => { state.inputMode = 'paste'; renderPanel(); };
      tabs.appendChild(tabPdf);
      tabs.appendChild(tabPaste);
      body.appendChild(tabs);

      if (state.inputMode === 'pdf') {
        const zone = _el('div', {
          className: 'itb-upload-zone' + (state.pdfIngest ? ' has-file' : ''),
          id: 'itbPdfZone',
        });
        zone.innerHTML = state.pdfIngest
          ? `<div style="font-size:13px;color:#e0e0e0">📄 ${escapeHtml(state.pdfFileName || 'PDF loaded')}</div>`
          : `<div style="font-size:13px;color:#a0a0c0">Drop Building Connected ITB PDF here</div>
             <div style="font-size:11px;color:#666;margin-top:4px">or click to browse</div>`;
        const meta = _el('div', { className: 'itb-pdf-meta', id: 'itbPdfMeta' });
        if (state.pdfIngest) {
          const m = state.pdfIngest.method === 'pdf-text' ? 'Text layer'
            : state.pdfIngest.method === 'pdf-vision' ? 'Scanned — vision'
            : 'Hybrid text + vision';
          meta.textContent = `${state.pdfIngest.numPages} page(s) · ${m}`;
        }
        zone.appendChild(meta);

        const fileInput = _el('input', {
          type: 'file',
          accept: 'application/pdf,.pdf',
          id: 'itbPdfInput',
          style: 'display:none',
        });
        const pickPdf = async (file) => {
          if (!file || file.type !== 'application/pdf') {
            setStatus('Please choose a PDF file.', '#e94560');
            return;
          }
          if (!pdfjsLib) {
            setStatus('PDF engine not loaded. Refresh the page.', '#e94560');
            return;
          }
          setStatus('Reading PDF…', '#ffd43b');
          renderPanel();
          try {
            state.pdfIngest = await ingestBuildingConnectedPdf(file, pdfjsLib);
            state.pdfFileName = file.name;
            state.itbText = state.pdfIngest.text || '';
            setStatus('PDF ready: ' + file.name, '#00ff88');
          } catch (e) {
            state.pdfIngest = null;
            setStatus('PDF error: ' + e.message, '#e94560');
          }
          renderPanel();
        };
        zone.onclick = () => fileInput.click();
        fileInput.onchange = () => {
          const f = fileInput.files?.[0];
          if (f) pickPdf(f);
          fileInput.value = '';
        };
        zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('dragover'); });
        zone.addEventListener('dragleave', () => zone.classList.remove('dragover'));
        zone.addEventListener('drop', (e) => {
          e.preventDefault();
          zone.classList.remove('dragover');
          const f = e.dataTransfer?.files?.[0];
          if (f) pickPdf(f);
        });
        body.appendChild(zone);
        body.appendChild(fileInput);

        if (state.pdfIngest?.text && state.pdfIngest.text.length > 0) {
          const prev = _el('details', { style: 'margin-top:6px' });
          prev.appendChild(_el('summary', { style: 'font-size:10px;color:#666;cursor:pointer' }, 'Preview extracted PDF text'));
          prev.appendChild(_el('div', { className: 'itb-preview' }, state.pdfIngest.text.slice(0, 2500) + (state.pdfIngest.text.length > 2500 ? '…' : '')));
          body.appendChild(prev);
        }
      } else if (state.inputMode === 'paste') {
        const ta = _el('textarea', { className: 'itb-itb-input', id: 'itbPasteArea' }, state.itbText || '');
        ta.placeholder = 'Paste ITB email, Building Connected page copy, or invite text…';
        ta.addEventListener('input', () => { state.itbText = ta.value; saveSession(); });
        body.appendChild(ta);
      }
      const hasQb = !!getQBConfig()?.token;
      setStatus(
        state.status || (hasQb ? 'Quickbase connected. Add ITB and click Continue.' : 'First: Active Bids → ⚙ → paste Quickbase token → Save.'),
        hasQb ? '#00ff88' : '#ffa94d',
      );
    }

    if (state.step === 'editor' || state.step === 'done') {
      const src = state.pdfFileName ? 'PDF: ' + state.pdfFileName : 'Pasted ITB';
      body.appendChild(_el('div', { className: 'itb-source-bar' }, 'Source: ' + escapeHtml(src) +
        (state.itb?.projectName ? ' · ' + escapeHtml(state.itb.projectName) : '')));

      if (state.duplicates?.length) {
        const dup = _el('div', { className: 'itb-dupes' });
        dup.innerHTML = '<strong>⚠ Possible duplicate bids in Quickbase:</strong> ' +
          state.duplicates.map((d) => escapeHtml(d.name)).join(' · ');
        body.appendChild(dup);
      }

      if (state.step === 'editor') {
        body.appendChild(_el('div', { className: 'itb-step' }, 'Step 2 — Review bid & upload'));
        if (state.messages?.[0]?.role === 'assistant') {
          const tip = _el('div', { style: 'font-size:11px;color:#a0a0c0;margin-bottom:8px;line-height:1.4' });
          tip.textContent = state.messages[0].content.replace(/\*\*/g, '');
          body.appendChild(tip);
        }
        renderDraftForm(body);

        const aiPanel = _el('details', { className: 'itb-ai-panel', id: 'itbAiPanel' });
        aiPanel.open = !!state.aiPanelOpen;
        const sum = _el('summary', {}, ScheduleAI.isConfigured()
          ? 'Optional: AI help (chat)'
          : 'Optional: AI help (add Gemini key in Schedule AI config)');
        aiPanel.appendChild(sum);
        const layout = _el('div', { className: 'itb-chat-layout', style: 'margin-top:8px' });
        const msgList = _el('div', { className: 'itb-messages', id: 'itbMsgList', style: 'min-height:120px;max-height:28vh' });
        renderMessageList(msgList);
        layout.appendChild(msgList);
        if (ScheduleAI.isConfigured()) {
          const compose = _el('div', { className: 'itb-chat-compose' });
          const ta = _el('textarea', { id: 'itbChatInput', placeholder: 'e.g. Set stage to Ready for Bid, or type upload…' });
          const sendBtn = _el('button', { className: 'itb-btn itb-btn-secondary' }, 'Send');
          sendBtn.onclick = () => { sendChatMessage(ta.value); ta.value = ''; };
          compose.appendChild(ta);
          compose.appendChild(sendBtn);
          layout.appendChild(compose);
          const aiFill = _el('button', { type: 'button', className: 'itb-btn itb-btn-secondary', style: 'margin-top:6px' }, 'Auto-fill from ITB with AI');
          aiFill.onclick = () => runAiAssist();
          layout.appendChild(aiFill);
        }
        aiPanel.appendChild(layout);
        body.appendChild(aiPanel);
      } else if (state.step === 'done') {
        const ok = _el('div', { className: 'itb-preview-upload', style: 'border-color:#69db7c' });
        ok.innerHTML = '<strong style="color:#00ff88">Bid created in Quickbase</strong><br>Record #' +
          escapeHtml(String(state.createdRecordId || '')) +
          ' — refresh Active Bids to see it.';
        body.appendChild(ok);
        renderDraftForm(body);
      }
    }

    body.appendChild(_el('div', { className: 'itb-status', id: 'itbStatus' }, state.status));

    if (state.step === 'input') {
      actions.appendChild(_el('button', { className: 'itb-btn itb-btn-secondary', onclick: closePanel }, 'Cancel'));
      if (state.messages?.length || state.pdfFileName || state.itbText) {
        actions.appendChild(_el('button', { className: 'itb-btn itb-btn-secondary', onclick: resetToNewBid }, 'Clear'));
      }
      actions.appendChild(_el('button', {
        className: 'itb-btn itb-btn-primary',
        onclick: continueToBidForm,
      }, 'Continue → Review & upload'));
    }
    if (state.step === 'editor') {
      actions.appendChild(_el('button', { className: 'itb-btn itb-btn-secondary', onclick: () => { state.step = 'input'; state.messages = []; state.uploading = false; saveSession(); renderPanel(); } }, '← Back'));
      const uploadDisabled = !!state.uploading;
      const upBtn = _el('button', { className: 'itb-btn itb-btn-primary', onclick: submitToQuickbase }, state.uploading ? 'Uploading…' : 'Upload to Quickbase');
      if (uploadDisabled) upBtn.disabled = true;
      actions.appendChild(upBtn);
      const impBtn = _el('button', { className: 'itb-btn itb-btn-secondary', onclick: submitAndImport }, 'Upload + import locally');
      if (uploadDisabled) impBtn.disabled = true;
      actions.appendChild(impBtn);
      actions.appendChild(_el('button', { className: 'itb-btn itb-btn-secondary', onclick: closePanel }, 'Close'));
    }
    if (state.step === 'done') {
      actions.appendChild(_el('button', { className: 'itb-btn itb-btn-primary', onclick: () => { resetToNewBid(); } }, 'Start new bid'));
      actions.appendChild(_el('button', { className: 'itb-btn itb-btn-secondary', onclick: closePanel }, 'Close'));
    }
  }

  async function submitToQuickbase() {
    if (state.uploading) return;
    const config = getQBConfig();
    if (!config?.token) return;
    if (state.step === 'editor') collectDraftFromForm();
    const draftStr = JSON.stringify(state.bidDraft);
    if (draftStr.includes('ASK_USER')) {
      setStatus('Resolve builder confirmations in chat before uploading.', '#e94560');
      return;
    }
    state.uploading = true;
    setStatus('Creating Quickbase record…', '#ffd43b');
    renderPanel();
    try {
      const preview = buildUploadPayload(state.bidDraft, state.fieldMap, state.catalog, state.allFieldsRaw);
      state.lastUploadSkipped = preview.skipped;
      if (!preview.data[String(state.fieldMap.bidName?.fieldId)]) {
        throw new Error('Project name is required (Bid Project Name in Quickbase).');
      }
      if (Object.keys(preview.data).length === 0) {
        throw new Error(
          'No writable fields to upload. ' +
          (preview.skipped.map((s) => s.key + ': ' + s.reason).join('; ') || 'Check field map in console.'),
        );
      }
      console.log('[ITB→QB] Pre-upload sent/skipped:', preview);

      const result = await createQuickbaseRecordFromDraft(
        config, state.bidDraft, state.fieldMap, state.catalog, state.allFieldsRaw,
      );
      const rid = result.recordId;
      state.createdRecordId = rid;
      state.step = 'done';
      const sentList = result.sent.map((s) => s.label + '=' + s.value).join(', ');
      state.messages.push({
        role: 'assistant',
        content: `Uploaded to Quickbase as record #${rid}. Fields sent: ${result.sent.length}.${result.skipped.length ? ' Skipped: ' + result.skipped.map((s) => s.key + ' (' + s.reason + ')').join('; ') : ''}`,
        draftDisplay: formatDraftBlock(state.bidDraft),
      });
      const verifyNote = result.verified ? '' : ' (Could not verify via API — refresh QB and search by Bid Name.)';
      setStatus('Created Quickbase record #' + rid + verifyNote + ' Refresh Active Bids.', '#00ff88');
      showToast('Bid created in Quickbase — record #' + rid);
      await onAfterCreate(rid);
    } catch (e) {
      console.error('[ITB→QB] Upload failed:', e);
      const skipHint = state.lastUploadSkipped?.length
        ? '\nSkipped fields: ' + state.lastUploadSkipped.map((s) => s.key + ' (' + s.reason + ')').join('; ')
        : '';
      setStatus('Upload failed: ' + e.message, '#e94560');
      state.messages.push({
        role: 'assistant',
        content: 'Upload failed: ' + e.message + skipHint + '\n\nRun debugItbUpload() in the browser console (F12) to see field types and payload.',
      });
    } finally {
      state.uploading = false;
      try { sessionStorage.removeItem(DRAFT_SESSION_KEY); } catch { /* */ }
      renderPanel();
    }
  }

  async function submitAndImport() {
    await submitToQuickbase();
    if (state.createdRecordId && typeof window.importQBProject === 'function') {
      await window.importQBProject(state.createdRecordId);
      showToast('Local project created from new bid');
    }
  }

  function openPanel() {
    loadSession();
    if (state.step === 'done') resetToNewBid();
    setPanelOpen(true);
    renderPanel();
  }

  function closePanel() {
    const wasDone = state.step === 'done';
    setPanelOpen(false);
    if (wasDone || state.uploading) resetToNewBid();
  }

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!document.getElementById('itbBidPanel')?.classList.contains('open')) return;
    e.preventDefault();
    closePanel();
  });

  window.openItbBidBridge = openPanel;
  window.closeItbBidBridge = closePanel;
  window.resetItbBidBridge = resetToNewBid;

  window.debugItbUpload = function() {
    console.log('[ITB→QB] fieldMap:', state.fieldMap);
    console.log('[ITB→QB] bidDraft:', state.bidDraft);
    console.log('[ITB→QB] columns:\n' + describeFieldMapForAI(state.fieldMap || {}, state.catalog || {}));
    const payload = buildUploadPayload(
      state.bidDraft || {}, state.fieldMap || {}, state.catalog || {}, state.allFieldsRaw || [],
    );
    console.log('[ITB→QB] would upload:', payload);
    return payload;
  };

  window.debugItbQBFields = async function() {
    const config = getQBConfig();
    if (!config?.token) { console.log('No QB token'); return; }
    const fields = await fetchQBAllFieldsRaw(config);
    console.table(fields.map((f) => ({
      id: f.id,
      label: f.label,
      type: f.fieldType,
      writable: isWritableField(f),
      choices: (extractChoices(f) || []).slice(0, 5).join(' | '),
    })));
    return fields;
  };

  return { openPanel, closePanel, getState: () => state };
}

export default { installItbQbBridge };

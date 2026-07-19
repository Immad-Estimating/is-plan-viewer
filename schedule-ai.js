// =====================================================
// IS Plan Viewer — Schedule AI Extraction
// =====================================================
// Extracts HVAC equipment from mechanical schedule images.
// Supports: Gemini (default/free), OpenAI, any compatible API.
// =====================================================

const CONFIG_KEY = 'isplan_schedule_ai_config';

function getConfig() {
  try { return JSON.parse(localStorage.getItem(CONFIG_KEY)) || {}; } catch { return {}; }
}
function saveConfig(cfg) { localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg)); }

function blobToBase64(blob) {
  return new Promise((res, rej) => {
    const reader = new FileReader();
    reader.onload = () => res(reader.result);
    reader.onerror = rej;
    reader.readAsDataURL(blob);
  });
}

// Strip the data URL prefix to get raw base64
function stripDataUrl(dataUrl) {
  return dataUrl.replace(/^data:[^;]+;base64,/, '');
}

// Detect provider from API key format
function detectProvider(apiKey) {
  if (!apiKey) return 'none';
  if (apiKey.startsWith('AIza')) return 'gemini';
  if (apiKey.startsWith('sk-ant-')) return 'anthropic';
  if (apiKey.startsWith('sk-')) return 'openai';
  return 'openai';
}

// ── Extraction prompt ─────────────────────────────────

const EXTRACTION_PROMPT = `You are an expert HVAC estimator analyzing a mechanical schedule from construction drawings.

Your job: extract every tagged item from this schedule into structured JSON. This could be ANY type of mechanical schedule — equipment, fans, air distribution, terminal units, accessories, or specialty items.

Common schedule titles you may encounter:
- HVAC Equipment Schedule, Mechanical Schedule, Rooftop Unit Schedule
- Fan Schedule, Exhaust Fan Schedule, Supply Fan Schedule
- Air Distribution Schedule, Diffuser Schedule, Grille Schedule, Register Schedule
- Terminal Unit Schedule, VAV Box Schedule, Fan Coil Schedule
- Air Curtain Schedule, Unit Heater Schedule, Cabinet Heater Schedule
- Damper Schedule, Louver Schedule, Hood Schedule

For EACH row/entry, extract these fields:

=== PRIMARY FIELDS (always extract) ===
- "tag": The item tag/designation exactly as shown (e.g., "RTU-1", "EF-3", "SD-1", "GR-4", "AC-1", "VAV-2A", "UH-1", "FPB-3")
- "type": Item type. Standardize to the closest match from this list:
  EQUIPMENT: "Rooftop Unit" | "Air Handler" | "Package Unit" | "Split System" | "Condensing Unit" | "Heat Pump" | "Mini Split" | "WSHP" | "PTAC"
  FANS: "Exhaust Fan" | "Supply Fan" | "Return Fan" | "Transfer Fan" | "Inline Fan" | "Ceiling Fan" | "Power Ventilator" | "Kitchen Hood Fan" | "Garage Fan"
  AIR DISTRIBUTION: "Supply Diffuser" | "Return Grille" | "Transfer Grille" | "Linear Diffuser" | "Slot Diffuser" | "Register" | "Louver" | "Intake Louver" | "Exhaust Louver"
  TERMINAL UNITS: "VAV Box" | "Fan Powered Box" | "Fan Coil Unit" | "FPTU" | "Chilled Beam"
  ENERGY RECOVERY: "ERV" | "HRV" | "Energy Recovery Wheel"
  HEATING: "Unit Heater" | "Cabinet Heater" | "Radiant Heater" | "Baseboard Heater" | "Duct Heater"
  MAKEUP AIR: "Makeup Air Unit" | "DOAS"
  SPECIALTY: "Air Curtain" | "Fume Hood" | "Kitchen Hood" | "Damper" | "Fire Damper" | "Smoke Damper" | "Combination Fire/Smoke Damper" | "Control Damper" | "Backdraft Damper"
  If none match, use the description from the schedule as-is.
- "category": One of: "equipment" | "fan" | "air-distribution" | "terminal" | "energy-recovery" | "heating" | "makeup-air" | "specialty"
- "cfm": Airflow in CFM (number or null)
- "model": Full model number exactly as shown (string or null)
- "manufacturer": Brand name (string or null)

=== SECONDARY FIELDS (extract if visible) ===
- "tonnage": Cooling tonnage (number or null) — convert from BTU if needed (BTU/12000)
- "heating": Heating capacity/type (e.g., "250 MBH Gas", "15 kW Electric", null)
- "voltage": Electrical (e.g., "208/3/60", null)
- "refrigerant": Refrigerant type (e.g., "R-410A", null)
- "mca": Minimum circuit ampacity (number or null)
- "mocp": Maximum overcurrent protection (number or null)
- "size": Physical size for grilles/diffusers/dampers (e.g., "24x24", "12x8", "10\" round", null)
- "quantity": If a quantity column exists showing multiples of the same tag (number or null, default null meaning 1)
- "location": Serving area/room if shown (string or null)
- "supplyDuct": Supply (SA) duct connection — rectangular "24x12" (default) or round "14\"" only for round-only equipment (see DUCT CONNECTIONS)
- "returnDuct": Return (RA) duct connection — same format
- "notes": A SHORT technical note (1 line max) highlighting what is special or noteworthy about THIS specific unit. Do NOT repeat the type, manufacturer, model, tonnage, CFM, voltage, size, or duct connections — those are already captured in other fields. Focus ONLY on features that differentiate this unit: drive type (VFD, ECM, direct-drive), special coils (DX, chilled water, dual), OA configuration (100% OA, economizer, energy wheel), heating source if unusual, special accessories (low-ambient kit, hail guards, disconnect), mounting (curb, slab, suspended), or any notable spec from the schedule not captured elsewhere. If nothing is noteworthy, return null. Examples: "VFD supply, DX cooling w/ hot gas reheat, 100% OA, energy recovery wheel" or "ceiling mount, plug disconnect, backdraft damper, 12in roof curb" or "series FPB w/ ECM motor, electric reheat" or null.

=== DUCT CONNECTIONS (RTU/AHU/VAV/ERV/MAU/fans — null for grilles/dampers) ===
Always try supplyDuct and returnDuct. Match connection shape to equipment:
- RECTANGULAR (format "24x12", "30x16"): RTU, AHU, package/split units, MAU, DOAS, ERV/HRV, fan-powered box, fan coil, most VAV (>~1200 CFM), duct heaters.
- ROUND (format "14\""): exhaust/inline/ceiling/transfer fans; small VAV (≤~1200 CFM); unit/cabinet heaters.
Priority: (1) SA/RA columns visible ON THIS SCHEDULE IMAGE ONLY. If not printed on the schedule, leave supplyDuct and returnDuct null (do not guess). A separate web submittal lookup runs after import. Extract all rows first.

=== SKIP THESE ===
- Entering/leaving/discharge air temperatures
- Sound ratings/NC levels
- Weight
- Coil specifications
- Drain connection sizes

Rules:
1. Each ROW = one entry. Do not merge or skip rows.
2. If a tag range is shown ("FCU-1 THRU FCU-12"), expand into individual entries with the same specs.
3. Partially readable fields: include what you can read. null only if truly unreadable.
4. Model numbers: preserve exactly as shown (dashes, slashes, mixed case).
5. Multiple tables on one page: extract from ALL of them.
6. For air distribution items (grilles/diffusers/registers): size and CFM are the primary data, tonnage will be null.
7. For dampers: size is the primary data, CFM/tonnage may be null.
8. For fans: CFM and HP/watts are the primary data, tonnage will be null.

Return ONLY a JSON array. No markdown, no explanation.
Examples:
[{"tag":"RTU-1","type":"Rooftop Unit","category":"equipment","tonnage":10,"cfm":4000,"model":"RN-048","manufacturer":"AAON","heating":"150 MBH Gas","voltage":"208/3/60","refrigerant":"R-410A","mca":42,"mocp":60,"size":null,"quantity":null,"location":null,"supplyDuct":"24x12","returnDuct":"24x16","notes":"VFD supply, DX w/ hot gas reheat, 100% OA, energy recovery wheel"},
{"tag":"EF-1","type":"Exhaust Fan","category":"fan","tonnage":null,"cfm":2500,"model":"CSP-A1200","manufacturer":"Greenheck","heating":null,"voltage":"208/1/60","refrigerant":null,"mca":null,"mocp":null,"size":null,"quantity":null,"location":"Restrooms","supplyDuct":null,"returnDuct":"20\"","notes":"ceiling mount, plug disconnect, backdraft damper"},
{"tag":"VAV-2","type":"VAV Box","category":"terminal","tonnage":null,"cfm":800,"model":"SDV07","manufacturer":"Price","heating":null,"voltage":"120/1/60","refrigerant":null,"mca":null,"mocp":null,"size":null,"quantity":null,"location":"Office","supplyDuct":"10\"","returnDuct":"12\"","notes":"single-duct, round inlet/outlet"},
{"tag":"SD-1","type":"Supply Diffuser","category":"air-distribution","tonnage":null,"cfm":200,"model":"STR","manufacturer":"Titus","heating":null,"voltage":null,"refrigerant":null,"mca":null,"mocp":null,"size":"24x24","quantity":12,"location":null,"supplyDuct":null,"returnDuct":null,"notes":null},
{"tag":"FSD-1","type":"Combination Fire/Smoke Damper","category":"specialty","tonnage":null,"cfm":null,"model":"FSD-35","manufacturer":"Ruskin","heating":null,"voltage":"120/1/60","refrigerant":null,"mca":null,"mocp":null,"size":"24x12","quantity":4,"location":null,"supplyDuct":null,"returnDuct":null,"notes":"UL rated, with fusible link"}]`;

// Gemini 2.5 Flash/Pro output ceiling (65k). Avoids truncated JSON on wide schedules.
const SCHEDULE_MAX_OUTPUT_TOKENS = 65536;

/** Preferred order when model = auto (quality → volume). Matched against your API key's model list. */
const GEMINI_SCHEDULE_MODEL_PRIORITY = [
  'gemini-2.5-pro',
  'gemini-3.1-pro-preview',
  'gemini-3.1-pro',
  // High daily-limit Flash variants (free tier) before 2.5 Flash (often 20 RPD)
  'gemini-3.1-flash-lite-preview',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-3-flash',
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
];

const GEMINI_DUCT_LOOKUP_PRIORITY = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-3.1-flash-lite-preview',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash',
  'gemini-3-flash',
  'gemini-2.0-flash',
];

const GEMINI_MODELS_CACHE_MS = 60 * 60 * 1000;
let _geminiModelsCache = { at: 0, models: [] };

function _isGeminiScheduleCandidate(meta) {
  const id = (meta.name || '').replace(/^models\//, '').toLowerCase();
  if (!id.startsWith('gemini-')) return false;
  if (!(meta.supportedGenerationMethods || []).includes('generateContent')) return false;
  const blob = id + ' ' + (meta.displayName || '').toLowerCase();
  return !/embed|tts|imagen|veo|lyria|robotics|computer-use|live|native-audio|aqa|gemma|nano-banana|antigravity|deep-research|preview-image|image-generation|computer_use/i.test(blob);
}

function _pickFromPriority(priority, availableIds) {
  const set = new Set(availableIds.map((m) => m.toLowerCase()));
  const hits = priority.filter((m) => set.has(m.toLowerCase()));
  const rest = availableIds.filter((m) => !hits.some((h) => h.toLowerCase() === m.toLowerCase()));
  return [...hits, ...rest];
}

async function fetchGeminiModels(apiKey, force = false) {
  if (!apiKey) return [];
  const now = Date.now();
  if (!force && _geminiModelsCache.models.length && now - _geminiModelsCache.at < GEMINI_MODELS_CACHE_MS) {
    return _geminiModelsCache.models;
  }
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', {
    headers: { 'x-goog-api-key': apiKey },
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error('Could not list Gemini models: ' + res.status + ' ' + t.slice(0, 120));
  }
  const data = await res.json();
  const models = (data.models || [])
    .filter(_isGeminiScheduleCandidate)
    .map((m) => ({
      id: m.name.replace(/^models\//, ''),
      label: m.displayName || m.name.replace(/^models\//, ''),
      inputLimit: m.inputTokenLimit,
      outputLimit: m.outputTokenLimit,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
  _geminiModelsCache = { at: now, models };
  return models;
}

async function resolveGeminiScheduleModels(config) {
  const available = await fetchGeminiModels(config.apiKey).catch(() => []);
  const ids = available.map((m) => m.id);
  const fallbackIds = ids.length
    ? _pickFromPriority(GEMINI_SCHEDULE_MODEL_PRIORITY, ids)
    : GEMINI_SCHEDULE_MODEL_PRIORITY.slice();

  const chosen = (config.model && config.model !== 'auto')
    ? config.model
    : _pickFromPriority(GEMINI_SCHEDULE_MODEL_PRIORITY, fallbackIds)[0] || 'gemini-2.5-flash';

  if (config.model === 'auto') {
    return _pickFromPriority(GEMINI_SCHEDULE_MODEL_PRIORITY, fallbackIds);
  }
  const chain = [chosen];
  for (const m of _pickFromPriority(GEMINI_SCHEDULE_MODEL_PRIORITY, fallbackIds)) {
    if (!chain.includes(m)) chain.push(m);
  }
  return chain;
}

function _isGeminiQuotaError(msg) {
  return /429|503|RESOURCE_EXHAUSTED|quota|rate limit|too many requests/i.test(msg || '');
}

// ── Gemini API ────────────────────────────────────────

function _throwIfAborted(signal) {
  if (signal?.aborted) {
    const err = new Error('Aborted');
    err.name = 'AbortError';
    throw err;
  }
}

async function _callGeminiModel(base64DataUrl, config, model, options = {}) {
  const apiKey = config.apiKey;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const rawBase64 = stripDataUrl(base64DataUrl);
  const mimeMatch = base64DataUrl.match(/^data:([^;]+);/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';

  const body = {
    contents: [{
      parts: [
        { text: EXTRACTION_PROMPT },
        { inline_data: { mime_type: mimeType, data: rawBase64 } }
      ]
    }],
    generationConfig: { temperature: 0.1, maxOutputTokens: SCHEDULE_MAX_OUTPUT_TOKENS }
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: options.signal,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini API error ${res.status} (${model}): ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const candidate = data.candidates?.[0];
  const content = candidate?.content?.parts?.map((p) => p.text).filter(Boolean).join('') || '';
  return parseEquipmentJSON(content, { finishReason: candidate?.finishReason });
}

async function callGemini(base64DataUrl, config, options = {}) {
  const models = await resolveGeminiScheduleModels(config);
  const allowFallback = config.model === 'auto' || config.modelFallback !== false;
  let lastErr;
  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    try {
      options.onModelTry?.(model, i + 1, models.length);
      const result = await _callGeminiModel(base64DataUrl, config, model, options);
      options.onModelUsed?.(model);
      return result;
    } catch (err) {
      if (err.name === 'AbortError' || options.signal?.aborted) throw err;
      lastErr = err;
      const canRetry = allowFallback && i < models.length - 1 && _isGeminiQuotaError(err.message);
      if (!canRetry) throw err;
      console.warn('[ScheduleAI] Quota/rate limit on', model, '— trying next model');
    }
  }
  throw lastErr || new Error('Gemini schedule extraction failed');
}

// ── Anthropic Claude API ───────────────────────

async function callAnthropic(base64DataUrl, config, options = {}) {
  const apiKey = config.apiKey;
  const model = config.model || 'claude-sonnet-4-20250514';

  const rawBase64 = stripDataUrl(base64DataUrl);
  const mimeMatch = base64DataUrl.match(/^data:([^;]+);/);
  const mediaType = mimeMatch ? mimeMatch[1] : 'image/png';

  const body = {
    model,
    max_tokens: SCHEDULE_MAX_OUTPUT_TOKENS,
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: mediaType, data: rawBase64 } },
        { type: 'text', text: EXTRACTION_PROMPT }
      ]
    }]
  };

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify(body),
    signal: options.signal,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Anthropic API error ${res.status}: ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const content = data.content?.[0]?.text || '';
  const finishReason = data.stop_reason === 'max_tokens' ? 'MAX_TOKENS' : data.stop_reason;
  return parseEquipmentJSON(content, { finishReason });
}

// ── OpenAI-compatible API ─────────────────────────────

async function callOpenAI(base64DataUrl, config, options = {}) {
  const apiKey = config.apiKey;
  const endpoint = config.endpoint || 'https://api.openai.com/v1/chat/completions';
  const model = config.model || 'gpt-4o';

  const body = {
    model,
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: EXTRACTION_PROMPT },
        { type: 'image_url', image_url: { url: base64DataUrl, detail: 'high' } }
      ]
    }],
    max_tokens: SCHEDULE_MAX_OUTPUT_TOKENS,
    temperature: 0.1,
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
    body: JSON.stringify(body),
    signal: options.signal,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`API error ${res.status}: ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const choice = data.choices?.[0];
  const content = choice?.message?.content || '';
  const finishReason = choice?.finish_reason === 'length' ? 'MAX_TOKENS' : choice?.finish_reason;
  return parseEquipmentJSON(content, { finishReason });
}

// ── JSON parser (handles markdown-wrapped responses) ──

/** Infer brand when schedule OCR omits the manufacturer column (common on model-only rows). */
function _inferManufacturerFromModel(model) {
  const m = String(model || '').trim().toUpperCase();
  if (!m) return null;
  if (/^(48|50|38|42)[A-Z]{2,}/.test(m) || /^50F[CEH]Q/.test(m) || /^48[HK][CG]/.test(m)) return 'Carrier';
  if (/^(Y[CGR]|TS|TH|TSH|TR|TC|TE|XR|XB|XV)/.test(m)) return 'Trane';
  if (/^(RN|RQ|SB|MB)-/.test(m)) return 'AAON';
  if (/^(G[CE]H|G[CZ]D|ZJ|ZH)/.test(m)) return 'Lennox';
  if (/^(RP|RC|RE|RH|RM)-/.test(m)) return 'Rheem';
  if (/^(DD|DDG|DBG|DCC)/.test(m)) return 'Daikin';
  if (/^(P[WV]H|PF|PG)/.test(m)) return 'Daikin';
  if (/^(SDV|SP|SW|PDX|PDH)/.test(m)) return 'Price';
  if (/^(CSP|SP|G|F|S)/.test(m) && /A\d{3,}/.test(m)) return 'Greenheck';
  return null;
}

function _effectiveManufacturer(eq) {
  const stated = (eq.manufacturer || '').trim();
  if (stated) return stated;
  return _inferManufacturerFromModel(eq.model) || '';
}

function _normalizeDuctSize(v) {
  if (v == null) return null;
  let s = String(v).trim();
  if (!s || s.toLowerCase() === 'null' || s === '—' || s === 'n/a') return null;
  s = s.replace(/\s+or\s+null$/i, '').trim();
  const rect = s.match(/^(\d+)\s*[xX×]\s*(\d+)\s*"?$/);
  if (rect) return rect[1] + 'x' + rect[2];
  const round = s.match(/^(\d+(?:\.\d+)?)\s*(?:"|in(?:ch(?:es)?)?(?:\s*round)?)?$/i)
    || s.match(/^(\d+)\s*$/);
  if (round) {
    const d = Math.round(parseFloat(round[1]));
    return d > 0 ? d + '"' : null;
  }
  return null;
}

/** Pull complete `{...}` objects from a truncated `[{...},{...` array. */
function _salvageTruncatedArray(text) {
  const start = text.indexOf('[');
  if (start < 0) return null;
  const items = [];
  let pos = start + 1;
  while (pos < text.length) {
    while (pos < text.length && /[\s,]/.test(text[pos])) pos++;
    if (pos >= text.length || text[pos] === ']') break;
    if (text[pos] !== '{') break;
    let depth = 0;
    let inStr = false;
    let esc = false;
    const objStart = pos;
    for (; pos < text.length; pos++) {
      const c = text[pos];
      if (esc) { esc = false; continue; }
      if (c === '\\' && inStr) { esc = true; continue; }
      if (c === '"') { inStr = !inStr; continue; }
      if (inStr) continue;
      if (c === '{') depth++;
      else if (c === '}') {
        depth--;
        if (depth === 0) {
          try { items.push(JSON.parse(text.slice(objStart, pos + 1))); } catch { /* skip */ }
          pos++;
          break;
        }
      }
    }
    if (depth !== 0) break;
  }
  return items.length ? items : null;
}

function _parseEquipmentArray(raw) {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  const text = (fenced ? fenced[1] : raw).trim();
  const jsonMatch = text.match(/\[[\s\S]*/);
  if (!jsonMatch) return null;
  const chunk = jsonMatch[0];
  try {
    const parsed = JSON.parse(chunk.endsWith(']') ? chunk : chunk + ']');
    if (Array.isArray(parsed)) return parsed;
  } catch { /* truncated or malformed */ }
  return _salvageTruncatedArray(chunk);
}

function parseEquipmentJSON(content, options = {}) {
  const list = _parseEquipmentArray(content || '');
  if (!list || !list.length) {
    if (options.finishReason === 'MAX_TOKENS') {
      throw new Error('Schedule response was cut off at the token limit. Snip fewer rows per pass or use Gemini 2.5 Pro.');
    }
    throw new Error('Could not parse equipment list from AI response.');
  }
  if (options.finishReason === 'MAX_TOKENS') {
    console.warn('[ScheduleAI] Output hit token limit; imported', list.length, 'complete row(s). Snip may be missing rows.');
  }
  return list.map((eq) => {
    const supplyDuct = _normalizeDuctSize(eq.supplyDuct);
    const returnDuct = _normalizeDuctSize(eq.returnDuct);
    const inferredMfr = _effectiveManufacturer(eq);
    return {
      ...eq,
      manufacturer: inferredMfr || eq.manufacturer || null,
      supplyDuct,
      returnDuct,
      ductSourceSupply: supplyDuct && eq.supplyDuct != null && String(eq.supplyDuct).trim() ? 'schedule' : null,
      ductSourceReturn: returnDuct && eq.returnDuct != null && String(eq.returnDuct).trim() ? 'schedule' : null,
      _truncated: options.finishReason === 'MAX_TOKENS' || undefined,
    };
  });
}

function _parseJsonObject(text) {
  const fenced = text.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/);
  const raw = fenced ? fenced[1] : (text.match(/\{[\s\S]*\}/) || [])[0];
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

const _DUCT_ESTIMATE_CATS = new Set(['equipment', 'fan', 'terminal', 'energy-recovery', 'makeup-air', 'heating']);
const _STD_DUCT_DIMS = [4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 34, 36, 38, 40, 42, 44, 46, 48];
const _ROUND_DUCT_TYPE_RE = /exhaust fan|inline fan|ceiling fan|power ventilator|transfer fan|kitchen hood fan|garage fan|supply fan|return fan/i;
const _SMALL_VAV_CFM = 1200;
const _RTU_TYPE_RE = /rooftop|roof\s*top|packaged|package unit|heat pump.*unit|single.?packaged/i;

function _snapDuctDimNearest(inches) {
  let best = _STD_DUCT_DIMS[0];
  for (const s of _STD_DUCT_DIMS) {
    if (Math.abs(s - inches) < Math.abs(best - inches)) best = s;
  }
  return best;
}

function _snapDuctDimUp(inches) {
  for (const s of _STD_DUCT_DIMS) {
    if (s >= inches) return s;
  }
  return _STD_DUCT_DIMS[_STD_DUCT_DIMS.length - 1];
}

function preferRoundConnections(eq) {
  const type = eq.type || '';
  const cat = (eq.category || 'equipment').toLowerCase();
  if (_RTU_TYPE_RE.test(type) || /^50F[CEH]Q/i.test(eq.model || '')) return false;
  if (_ROUND_DUCT_TYPE_RE.test(type)) return true;
  if (cat === 'heating' && /unit heater|cabinet heater|radiant heater|baseboard/i.test(type)) return true;
  if (cat === 'terminal' && /vav box/i.test(type)) {
    const cfm = Number(eq.cfm);
    if (cfm > 0 && cfm <= _SMALL_VAV_CFM) return true;
  }
  return false;
}

function _isExhaustFan(eq) {
  return /exhaust fan/i.test(eq.type || '');
}

function estimateRoundDuctFromCfm(cfm, isReturn) {
  const c = Number(cfm);
  if (!c || c <= 0 || !Number.isFinite(c)) return null;
  const velocityFpm = isReturn ? 700 : 1000;
  const dIn = 24 * Math.sqrt(c / (velocityFpm * Math.PI));
  return _snapDuctDimNearest(dIn) + '"';
}

function estimateRectDuctFromCfm(cfm, isReturn) {
  const c = Number(cfm);
  if (!c || c <= 0 || !Number.isFinite(c)) return null;
  const velocityFpm = isReturn ? 700 : 1000;
  const areaSqIn = (144 * c) / velocityFpm;
  const aspect = isReturn ? 1.5 : 2;
  const h = Math.sqrt(areaSqIn / aspect);
  const w = h * aspect;
  const H = _snapDuctDimUp(h);
  const W = _snapDuctDimUp(w);
  return W + 'x' + H;
}

function estimateDuctFromCfm(cfm, isReturn, round) {
  return round
    ? estimateRoundDuctFromCfm(cfm, isReturn)
    : estimateRectDuctFromCfm(cfm, isReturn);
}

function _modelLookupKey(eq) {
  const model = (eq.model || '').trim().toLowerCase();
  if (!model) return null;
  const mfr = _effectiveManufacturer(eq).toLowerCase();
  return (mfr || 'unknown') + '|' + model;
}

function _ductSource(eq, field) {
  return field === 'supplyDuct' ? eq.ductSourceSupply : eq.ductSourceReturn;
}

function _estimatedDuctPair(eq) {
  const cfm = Number(eq.cfm);
  if (!cfm || cfm <= 0) return { supplyDuct: null, returnDuct: null };
  const round = preferRoundConnections(eq);
  return {
    supplyDuct: estimateDuctFromCfm(cfm, false, round),
    returnDuct: estimateDuctFromCfm(Math.round(cfm * 1.15), true, round),
  };
}

function _matchesCfmEstimate(eq) {
  const est = _estimatedDuctPair(eq);
  const sa = _normalizeDuctSize(eq.supplyDuct);
  const ra = _normalizeDuctSize(eq.returnDuct);
  if (!est.supplyDuct && !est.returnDuct) return false;
  const saMatch = !sa || sa === est.supplyDuct;
  const raMatch = !ra || ra === est.returnDuct;
  return saMatch && raMatch && (!!sa || !!ra);
}

function _needsWebDuctField(eq, field) {
  const value = _normalizeDuctSize(eq[field]);
  const source = _ductSource(eq, field);
  if (!value) return true;
  if (source === 'estimated') return true;
  if (source === 'web') return false;
  if (_matchesCfmEstimate(eq)) return true;
  if (source === 'schedule') {
    const sizeNorm = _normalizeDuctSize(eq.size);
    if (sizeNorm && value === sizeNorm) return true;
  }
  return false;
}

function _needsDuctWebLookup(eq) {
  if (!_DUCT_ESTIMATE_CATS.has((eq.category || 'equipment').toLowerCase())) return false;
  if (!(eq.model || '').trim()) return false;
  const saWeb = eq.ductSourceSupply === 'web' && _normalizeDuctSize(eq.supplyDuct);
  const raWeb = eq.ductSourceReturn === 'web' && _normalizeDuctSize(eq.returnDuct);
  if (saWeb && raWeb) return false;
  return _needsWebDuctField(eq, 'supplyDuct') || _needsWebDuctField(eq, 'returnDuct');
}

function _shouldApplyWebDuct(eq, field, webValue) {
  if (!webValue) return false;
  const source = _ductSource(eq, field);
  if (source === 'web') return false;
  if (source === 'estimated' || _matchesCfmEstimate(eq)) return true;
  const current = _normalizeDuctSize(eq[field]);
  if (!current) return true;
  if (source === 'schedule') {
    const sizeNorm = _normalizeDuctSize(eq.size);
    if (sizeNorm && current === sizeNorm) return true;
    return true;
  }
  return true;
}

function _skipDuctEstimate(eq) {
  const model = (eq.model || '').trim();
  if (!model) return false;
  if (_RTU_TYPE_RE.test(eq.type || '') || /^50F[CEH]Q/i.test(model)) return true;
  if (_effectiveManufacturer(eq) && /^(48|50|38|42)[A-Z]{2,}/i.test(model)) return true;
  return false;
}

function _hasGroundingMetadata(candidate) {
  const meta = candidate?.groundingMetadata || candidate?.grounding_metadata;
  if (!meta) return false;
  const queries = meta.webSearchQueries || meta.web_search_queries || [];
  const chunks = meta.groundingChunks || meta.grounding_chunks || [];
  return queries.length > 0 || chunks.length > 0;
}

/** Carrier WeatherMaker 50FEQ* — size code in model ≠ tons; point search at SI dimensional drawing. */
function _ductLookupHints(eq) {
  const model = String(eq.model || '').toUpperCase();
  const hints = [];
  const feq = model.match(/^50F[CEH]Q([A-Z])(\d{2})/);
  if (feq) {
    const sizeCode = feq[2];
    const tons = { '04': '3', '05': '4', '06': '5', '07': '6', '08': '7.5', '09': '8.5', '10': '10', '12': '12', '14': '14' }[sizeCode];
    hints.push(`Carrier 50FEQ size code "${sizeCode}"${tons ? ` ≈ ${tons} nominal tons` : ''} — NOT "${sizeCode} tons".`);
    hints.push(`Search: Carrier 50FEQ-${sizeCode.charAt(0)} installation instructions Fig. 2 unit dimensional drawing supply return opening site:shareddocs.com`);
    hints.push('Document family: 50FEQ-4-7-01SI (04–07 sizes) or matching SI for this tonnage band.');
  }
  return hints.length ? '\nLookup hints:\n- ' + hints.join('\n- ') : '';
}

function _lookupSample(eq) {
  const mfr = _effectiveManufacturer(eq);
  return { ...eq, manufacturer: mfr || eq.manufacturer || null };
}

function _groundingSourceUrl(candidate) {
  const meta = candidate?.groundingMetadata;
  const chunks = meta?.groundingChunks || meta?.grounding_chunks || [];
  for (const ch of chunks) {
    const uri = ch?.web?.uri || ch?.retrievedContext?.uri;
    if (uri) return uri;
  }
  return null;
}

const DUCT_LOOKUP_PROMPT = (eq) => `You are an HVAC estimator. You MUST use Google Search before answering — do not guess from CFM or tonnage.

Equipment:
- Manufacturer: ${eq.manufacturer || '(infer from model if needed)'}
- Model: ${eq.model}
- Type: ${eq.type || 'HVAC equipment'}
${eq.tonnage ? `- Tonnage: ${eq.tonnage} ton` : ''}
${eq.cfm ? `- CFM: ${eq.cfm}` : ''}
${eq.heating ? `- Heating: ${eq.heating}` : ''}
${_ductLookupHints(eq)}

Task: Find supply (SA) and return (RA) duct connection OPENING sizes at the unit base/curb from OFFICIAL manufacturer documents.
- NOT CFM/velocity duct sizing
- NOT grille/diffuser face size (size field)
- NOT filter dimensions
- For RTU/AHU: use installation manual dimensional drawing (e.g. Fig. 2) or roof curb layout table for this exact model series

Rectangular: "WxH" inches like "24x12". Round: diameter like "14\"".

Return ONLY one JSON object, no markdown. Use JSON null when unknown:
{"supplyDuct":"24x12","returnDuct":"24x16","confidence":"high","sourceTitle":"document title","notes":"which drawing/table"}

confidence: "high" = explicit opening dimensions in official PDF; "medium" = clear curb table for this size; "low" = uncertain — use null for sizes.`;

const DUCT_LOOKUP_PROMPT_FORCE = (eq) => `${DUCT_LOOKUP_PROMPT(eq)}

RETRY — previous answer was not grounded or unusable.
Run Google Search with these exact queries before responding:
1. "${_effectiveManufacturer(eq) || 'Carrier'} ${eq.model} installation instructions supply return duct opening dimensions"
2. "${eq.model} site:shareddocs.com OR site:carrier.com dimensional drawing"
Only return sizes you found in search results. If openings are not in search results, return null for that field.`;

async function callGeminiWithGoogleSearch(prompt, config, options = {}) {
  const apiKey = config.apiKey;
  const model = options.model || 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const body = {
    contents: [{ parts: [{ text: prompt }] }],
    tools: [{ google_search: {} }],
    generationConfig: { temperature: 0.1, maxOutputTokens: 1024 },
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini search error ${res.status}: ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const candidate = data.candidates?.[0];
  const text = candidate?.content?.parts?.map((p) => p.text).filter(Boolean).join('') || '';
  const grounded = _hasGroundingMetadata(candidate);
  return { text, sourceUrl: _groundingSourceUrl(candidate), candidate, grounded };
}

function _parseDuctLookupHit(text, candidate, sourceUrl) {
  const parsed = _parseJsonObject(text);
  if (!parsed) return null;

  const grounded = _hasGroundingMetadata(candidate);
  let confidence = String(parsed.confidence || '').toLowerCase();
  if (!confidence && grounded) confidence = 'medium';
  if (confidence === 'low' && !grounded) return null;

  const supplyDuct = _normalizeDuctSize(parsed.supplyDuct);
  const returnDuct = _normalizeDuctSize(parsed.returnDuct);
  if (!supplyDuct && !returnDuct) return null;

  if (confidence === 'low' && grounded) confidence = 'medium';

  return {
    supplyDuct,
    returnDuct,
    confidence,
    grounded,
    sourceUrl: sourceUrl || parsed.sourceUrl || null,
    sourceTitle: parsed.sourceTitle || null,
    notes: parsed.notes || null,
    rawText: text.slice(0, 400),
  };
}

async function resolveGeminiDuctLookupModels(config) {
  const available = await fetchGeminiModels(config.apiKey).catch(() => []);
  const ids = available.map((m) => m.id);
  const pool = ids.length
    ? _pickFromPriority(GEMINI_DUCT_LOOKUP_PRIORITY, ids)
    : GEMINI_DUCT_LOOKUP_PRIORITY.slice();
  if (config.ductLookupModel && config.ductLookupModel !== 'auto') return [config.ductLookupModel];
  return pool.slice(0, 4);
}

async function lookupDuctConnectionsForModel(sample, config) {
  const models = await resolveGeminiDuctLookupModels(config);
  let lastDiag = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    const prompt = attempt === 0 ? DUCT_LOOKUP_PROMPT(sample) : DUCT_LOOKUP_PROMPT_FORCE(sample);
    for (const model of models) {
      try {
        const { text, sourceUrl, candidate, grounded } = await callGeminiWithGoogleSearch(prompt, config, { model });
        const hit = _parseDuctLookupHit(text, candidate, sourceUrl);
        lastDiag = { model, attempt, grounded, parsed: !!hit, textPreview: text.slice(0, 200) };
        if (hit) return hit;
        if (!grounded && attempt === 0) break;
      } catch (err) {
        lastDiag = { model, attempt, error: err.message };
        if (_isGeminiQuotaError(err.message)) {
          console.warn('[ScheduleAI] duct lookup quota on', model, '— trying next model');
          continue;
        }
        console.warn('[ScheduleAI] duct lookup error on', model, err.message);
      }
    }
  }

  console.warn('[ScheduleAI] duct web lookup miss:', sample.manufacturer, sample.model, lastDiag);
  return null;
}

/** One grounded search per unique manufacturer+model (Flash + Google Search). */
async function enrichDuctFromWeb(equipment, config, onStatus, options = {}) {
  if (config.ductWebLookup === false) return equipment;

  const groups = new Map();
  equipment.forEach((eq, idx) => {
    if (!_needsDuctWebLookup(eq)) return;
    const key = _modelLookupKey(eq);
    if (!groups.has(key)) groups.set(key, { sample: _lookupSample(eq), indices: [] });
    groups.get(key).indices.push(idx);
  });

  if (groups.size === 0) return equipment;

  const out = equipment.slice();
  let i = 0;
  for (const [, { sample, indices }] of groups) {
    _throwIfAborted(options.signal);
    i++;
    onStatus?.(`Web submittal lookup ${i}/${groups.size}: ${sample.manufacturer || 'model'} ${sample.model}…`);
    try {
      const hit = await lookupDuctConnectionsForModel(sample, config);
      if (!hit) {
        console.warn('[ScheduleAI] no web duct sizes for', sample.manufacturer, sample.model);
        continue;
      }
      console.log('[ScheduleAI] duct web hit:', sample.model, hit.supplyDuct, hit.returnDuct, hit.confidence, hit.grounded ? 'grounded' : 'ungrounded');
      for (const idx of indices) {
        const eq = { ...out[idx] };
        if (!_effectiveManufacturer(eq) && sample.manufacturer) eq.manufacturer = sample.manufacturer;
        if (_shouldApplyWebDuct(eq, 'supplyDuct', hit.supplyDuct)) {
          eq.supplyDuct = hit.supplyDuct;
          eq.ductSourceSupply = 'web';
        }
        if (_shouldApplyWebDuct(eq, 'returnDuct', hit.returnDuct)) {
          eq.returnDuct = hit.returnDuct;
          eq.ductSourceReturn = 'web';
        }
        if (hit.sourceUrl && (eq.ductSourceSupply === 'web' || eq.ductSourceReturn === 'web')) {
          eq.ductSourceUrl = hit.sourceUrl;
          eq.ductSourceTitle = hit.sourceTitle || null;
        }
        out[idx] = eq;
      }
    } catch (err) {
      console.warn('[ScheduleAI] duct web lookup failed:', sample.manufacturer, sample.model, err);
    }
  }
  return out;
}

/** Fill missing supply/return when AI left them null but CFM exists. */
function applyDuctEstimates(list) {
  return list.map((eq) => {
    const cat = (eq.category || 'equipment').toLowerCase();
    if (!_DUCT_ESTIMATE_CATS.has(cat)) return eq;
    if (_skipDuctEstimate(eq)) return eq;
    const cfm = Number(eq.cfm);
    if (!cfm || cfm <= 0) return eq;

    const round = preferRoundConnections(eq);
    const exhaustOnly = round && _isExhaustFan(eq);
    const returnCfm = Math.round(cfm * 1.15);

    let supplyDuct = eq.supplyDuct;
    let returnDuct = eq.returnDuct;
    let ductSourceSupply = eq.ductSourceSupply || null;
    let ductSourceReturn = eq.ductSourceReturn || null;

    if (!supplyDuct && !exhaustOnly && ductSourceSupply !== 'web') {
      supplyDuct = estimateDuctFromCfm(cfm, false, round);
      if (supplyDuct) ductSourceSupply = 'estimated';
    }
    if (!returnDuct && ductSourceReturn !== 'web') {
      returnDuct = estimateDuctFromCfm(returnCfm, true, round);
      if (returnDuct) ductSourceReturn = 'estimated';
    }

    return { ...eq, supplyDuct, returnDuct, ductSourceSupply, ductSourceReturn };
  });
}

// ── Public API ────────────────────────────────────────

const ScheduleAI = {

  async extract(blob, onStatus, options = {}) {
    const config = getConfig();
    if (!config.apiKey) throw new Error('NO_API_KEY');
    const { signal } = options;

    _throwIfAborted(signal);
    onStatus?.('Converting image...');
    const base64 = await blobToBase64(blob);

    const provider = config.provider || detectProvider(config.apiKey);
    const providerName = { gemini: 'Gemini', anthropic: 'Claude', openai: 'OpenAI' }[provider] || provider;
    onStatus?.(`Sending to ${providerName} vision...`);
    _throwIfAborted(signal);
    let equipment;
    if (provider === 'gemini') {
      equipment = await callGemini(base64, config, {
        signal,
        onModelTry: (model, n, total) => {
          onStatus?.(config.model === 'auto'
            ? `Sending to Gemini (${model})${total > 1 ? ` · try ${n}/${total}` : ''}…`
            : `Sending to Gemini (${model})…`);
        },
        onModelUsed: (model) => console.log('[ScheduleAI] Schedule scan model:', model),
      });
    }
    else if (provider === 'anthropic') equipment = await callAnthropic(base64, config, { signal });
    else equipment = await callOpenAI(base64, config, { signal });

    if (provider === 'gemini' && config.ductWebLookup !== false) {
      onStatus?.('Looking up duct connections (Gemini Flash + Google Search)…');
      equipment = await enrichDuctFromWeb(equipment, config, onStatus, { signal });
    }

    equipment = applyDuctEstimates(equipment);

    const truncated = equipment.some((eq) => eq._truncated);
    equipment = equipment.map(({ _truncated, ...eq }) => eq);
    onStatus?.(truncated
      ? `Found ${equipment.length} entries (output was truncated — snip fewer rows if items are missing)`
      : `Found ${equipment.length} equipment entries`);
    return equipment;
  },

  equipmentToSymbols(equipment) {
    // Color palettes by category for visual distinction
    const CAT_COLORS = {
      'equipment':       ['#4dabf7','#339af0','#228be6','#1c7ed6'],
      'fan':             ['#69db7c','#51cf66','#40c057','#37b24d'],
      'air-distribution':['#ffd43b','#fcc419','#fab005','#f59f00'],
      'terminal':        ['#da77f2','#cc5de8','#be4bdb','#ae3ec9'],
      'energy-recovery': ['#74c0fc','#4dabf7','#339af0','#228be6'],
      'heating':         ['#ff8787','#ff6b6b','#fa5252','#f03e3e'],
      'makeup-air':      ['#ffa94d','#ff922b','#fd7e14','#f76707'],
      'specialty':       ['#a9e34b','#94d82d','#82c91e','#74b816'],
    };
    const DEFAULT_COLORS = ['#4dabf7','#69db7c','#ffd43b','#da77f2','#ff8787','#a9e34b','#ffa94d','#74c0fc'];
    const catCounters = {};

    return equipment.map((eq) => {
      const cat = eq.category || 'equipment';
      if (!catCounters[cat]) catCounters[cat] = 0;
      const palette = CAT_COLORS[cat] || DEFAULT_COLORS;
      const color = palette[catCounters[cat]++ % palette.length];

      // Build description based on category
      const descParts = [eq.type];
      if (eq.manufacturer) descParts.push(eq.manufacturer);
      if (eq.tonnage) descParts.push(eq.tonnage + ' ton');
      if (eq.cfm) descParts.push(eq.cfm + ' CFM');
      if (eq.size) descParts.push(eq.size);
      if (eq.supplyDuct) descParts.push('SA ' + eq.supplyDuct);
      if (eq.returnDuct) descParts.push('RA ' + eq.returnDuct);
      if (eq.quantity && eq.quantity > 1) descParts.push('qty ' + eq.quantity);

      return {
        tag: (eq.tag || '').toUpperCase(),
        description: descParts.filter(Boolean).join(' · '),
        color,
        category: cat,
        equipment: {
          type: eq.type || null,
          category: cat,
          tonnage: eq.tonnage || null,
          cfm: eq.cfm || null,
          model: eq.model || null,
          manufacturer: eq.manufacturer || null,
          heating: eq.heating || null,
          voltage: eq.voltage || null,
          refrigerant: eq.refrigerant || null,
          mca: eq.mca || null,
          mocp: eq.mocp || null,
          size: eq.size || null,
          supplyDuct: eq.supplyDuct || null,
          returnDuct: eq.returnDuct || null,
          ductSourceSupply: eq.ductSourceSupply || null,
          ductSourceReturn: eq.ductSourceReturn || null,
          ductSourceUrl: eq.ductSourceUrl || null,
          quantity: eq.quantity || null,
          location: eq.location || null,
        }
      };
    }).filter(s => s.tag);
  },

  getConfig, saveConfig,
  isConfigured() { return !!getConfig().apiKey; },

  renderConfigUI() {
    const cfg = getConfig();
    const provider = cfg.provider || detectProvider(cfg.apiKey);
    const hints = {
      anthropic: 'Best for dense schedule tables. ~$0.01/extraction.',
      gemini: 'Auto loads models from your API key and falls back on quota errors. Free tier: 2.5 Flash is often 20/day — try 3.1 Flash Lite (500/day) if listed.',
      openai: 'Pay-per-use — platform.openai.com/api-keys'
    };
    const placeholders = { anthropic: 'sk-ant-...', gemini: 'AIza...', openai: 'sk-...' };
    const geminiModel = cfg.model || 'auto';
    const ductWeb = cfg.ductWebLookup !== false;
    return `
      <div style="padding:8px 0">
        <label style="display:block;font-size:11px;color:#a0a0c0;margin-bottom:3px">Provider</label>
        <select id="aiCfgProvider" style="width:100%;background:#1a1a2e;border:1px solid #0f3460;color:#e0e0e0;padding:6px 10px;border-radius:4px;font-size:12px;margin-bottom:8px" onchange="window._aiOnProviderChange()">
          <option value="anthropic"${provider === 'anthropic' ? ' selected' : ''}>Anthropic Claude</option>
          <option value="gemini"${provider === 'gemini' ? ' selected' : ''}>Google Gemini</option>
          <option value="openai"${provider === 'openai' ? ' selected' : ''}>OpenAI</option>
        </select>
        <div id="aiCfgModelRow" style="display:${provider === 'gemini' ? 'block' : 'none'};margin-bottom:8px">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:3px">
            <label style="font-size:11px;color:#a0a0c0">Gemini model</label>
            <button type="button" onclick="window._aiRefreshGeminiModels()" style="background:none;border:none;color:#4dabf7;cursor:pointer;font-size:10px;padding:0">Refresh list</button>
          </div>
          <select id="aiCfgModel" data-saved="${geminiModel}" style="width:100%;background:#1a1a2e;border:1px solid #0f3460;color:#e0e0e0;padding:6px 10px;border-radius:4px;font-size:12px">
            <option value="auto"${geminiModel === 'auto' ? ' selected' : ''}>Auto — pick best available on your API key</option>
          </select>
          <div id="aiCfgModelStatus" style="font-size:10px;color:#555;margin-top:4px">Save API key, then models load from Google.</div>
        </div>
        <div id="aiCfgHint" style="font-size:10px;color:#555;margin:-4px 0 8px">${hints[provider] || ''}</div>
        <label id="aiCfgWebRow" style="display:${provider === 'gemini' ? 'flex' : 'none'};align-items:center;gap:8px;font-size:11px;color:#a0a0c0;margin-bottom:8px;cursor:pointer">
          <input type="checkbox" id="aiCfgDuctWeb" ${ductWeb ? 'checked' : ''} style="accent-color:#00ff88">
          <span>Look up SA/RA from web (Flash + Google Search, one search per model)</span>
        </label>
        <label style="display:block;font-size:11px;color:#a0a0c0;margin-bottom:3px">API Key</label>
        <input type="password" id="aiCfgKey" value="${cfg.apiKey || ''}" placeholder="${placeholders[provider] || 'API key...'}" style="width:100%;background:#1a1a2e;border:1px solid #0f3460;color:#e0e0e0;padding:6px 10px;border-radius:4px;font-size:12px;margin-bottom:8px">
        <button onclick="window._aiSaveConfig()" style="background:#00ff88;color:#1a1a2e;border:none;padding:6px 14px;border-radius:4px;cursor:pointer;font-size:12px;font-weight:600">Save</button>
        <span id="aiCfgStatus" style="margin-left:8px;font-size:11px;color:#555"></span>
      </div>
    `;
  },
};

async function _populateGeminiModelSelect(force = false) {
  const sel = document.getElementById('aiCfgModel');
  const status = document.getElementById('aiCfgModelStatus');
  if (!sel) return;
  const saved = sel.dataset.saved || sel.value || 'auto';
  const key = document.getElementById('aiCfgKey')?.value?.trim() || getConfig().apiKey;
  if (!key) {
    if (status) status.textContent = 'Enter API key to load models from Google.';
    return;
  }
  if (status) status.textContent = 'Loading models…';
  try {
    const models = await fetchGeminiModels(key, force);
    const autoOpt = sel.querySelector('option[value="auto"]');
    sel.innerHTML = '';
    if (autoOpt) sel.appendChild(autoOpt);
    else {
      const o = document.createElement('option');
      o.value = 'auto';
      o.textContent = 'Auto — pick best available on your API key';
      sel.appendChild(o);
    }
    for (const m of models) {
      const o = document.createElement('option');
      o.value = m.id;
      o.textContent = m.label + (m.outputLimit ? ` (out ${Math.round(m.outputLimit / 1000)}k)` : '');
      sel.appendChild(o);
    }
    const hasSaved = saved === 'auto' || models.some((m) => m.id === saved);
    sel.value = hasSaved ? saved : 'auto';
    if (status) status.textContent = models.length
      ? `${models.length} models on your key · Auto prefers Pro then Flash`
      : 'No vision models returned — using Auto fallback chain.';
  } catch (e) {
    if (status) status.textContent = e.message;
  }
}

if (typeof window !== 'undefined') {
  window._aiPopulateGeminiModels = _populateGeminiModelSelect;
  window._aiRefreshGeminiModels = () => _populateGeminiModelSelect(true);

  window._aiOnProviderChange = function() {
    const provider = document.getElementById('aiCfgProvider')?.value || 'gemini';
    const row = document.getElementById('aiCfgModelRow');
    if (row) row.style.display = provider === 'gemini' ? 'block' : 'none';
    const webRow = document.getElementById('aiCfgWebRow');
    if (webRow) webRow.style.display = provider === 'gemini' ? 'flex' : 'none';
    const hints = {
      anthropic: 'Best for dense schedule tables. ~$0.01/extraction.',
      gemini: 'API key from aistudio.google.com/apikey. Auto picks from models your key can use; falls back if rate-limited.',
      openai: 'Pay-per-use — platform.openai.com/api-keys'
    };
    const hint = document.getElementById('aiCfgHint');
    if (hint) hint.textContent = hints[provider] || '';
  };

  window._aiSaveConfig = function() {
    const prev = getConfig();
    const provider = document.getElementById('aiCfgProvider')?.value || 'gemini';
    const keyInput = document.getElementById('aiCfgKey')?.value?.trim();
    const model = document.getElementById('aiCfgModel')?.value || 'auto';
    const ductWebLookup = document.getElementById('aiCfgDuctWeb')?.checked !== false;
    const next = {
      ...prev,
      provider,
      model: provider === 'gemini' ? model : prev.model,
      ductWebLookup: provider === 'gemini' ? ductWebLookup : prev.ductWebLookup,
    };
    if (keyInput) next.apiKey = keyInput;
    saveConfig(next);
    const status = document.getElementById('aiCfgStatus');
    if (status) { status.textContent = '✓ Saved'; status.style.color = '#00ff88'; }
  };
}

export default ScheduleAI;

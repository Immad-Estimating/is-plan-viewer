---
name: quickbase-api
description: >-
  Quickbase REST API v1 rules for records, fields, and writes (create/update).
  Use when integrating Quickbase in IS Plan Viewer, ITB→QB bid upload,
  Active Bids sync, field mapping, lineErrors, formula/lookup fields, or
  multiselect/user field values for table bkkh6iiww (Reeis bids).
---

# Quickbase API (IS Plan Viewer / Reeis bids)

## Realm and table

- Realm hostname header: `QB-Realm-Hostname: reeisinc.quickbase.com`
- Auth: `Authorization: QB-USER-TOKEN <token>`
- Bids table: `bkkh6iiww` (config key `isplan_qb_config`)
- Open bid report in UI: same table, report `qid=9`

## Records API essentials

### Create one record

```http
POST https://api.quickbase.com/v1/records
Content-Type: application/json

{
  "to": "<tableId>",
  "data": [
    {
      "<fieldId>": { "value": <typed value> }
    }
  ],
  "fieldsToReturn": [3]
}
```

- **Never** include field `3` (Record ID#) in `data` on create — QB treats it as update.
- Response: `metadata.createdRecordIds`, `metadata.lineErrors` (HTTP 200 even on row failure).

### Query

```http
POST https://api.quickbase.com/v1/records/query
{ "from": "<tableId>", "select": [3,6], "where": "{3.EX.'123'}", "options": { "top": 100 } }
```

### Fields metadata

```http
GET https://api.quickbase.com/v1/fields?tableId=<tableId>
```

Use each field’s `id`, `label`, `fieldType`, **`mode`**, `properties.choices`.

**Critical:** Formula and lookup fields often have `fieldType: "numeric"` or `"text"` but `mode: "formula"` or `mode: "lookup"`. Never POST those field IDs — check **`mode`** first, not only `fieldType`.

## Writable vs read-only (critical)

| fieldType | On create/update |
|-----------|------------------|
| text, rich-text, paragraph | string |
| numeric, currency, percent | number |
| date | `YYYY-MM-DD` |
| datetime, timestamp | ISO-8601 |
| checkbox | boolean |
| phone, email | string (valid format) |
| text-choice, dropdown | **exact** choice string from `properties.choices` |
| text-multiple-choice, multiselect | **exact** choice string (one value per write) |
| user | user **email** (not display name) |
| dblink | **numeric** related record ID |
| formula, summary, lookup | **never send** — QB error |
| recordid | **never send** on create |

Common `lineErrors`:

- `Can not change the value of the formula field` → mapped wrong column or sent fid for formula.
- `Can not change the value of the lookup field` → lookup is derived; set parent dblink instead.
- `The field has an invalid choice` → value not in `properties.choices` (case/spelling).
- `Incompatible value for field` → type mismatch (e.g. user field got `"Immad"` instead of email).

## IS Mechanical bid upload (ITB → QB)

Only these logical columns are uploaded (exact QB labels):

- Bid Name, Bid Client Name, Company, Bid Type, Stage, Bid Description
- IS Companies Bid Lead - Point of Contact
- Builder Name, Builder Contact Name/Phone/Email/Cell Phone
- Bid Due Date, Opportunity Value, Opportunity Scope Value

**Not uploaded:** Bid Project Name (auto/formula), Record ID#, lookup mirrors of builder.

### Mapping rules in code

- `itb-qb-bridge.js`: `resolveBidFieldMap`, `buildUploadPayload`, `coerceValueForQBField`
- `project-shell.js`: read-only Active Bids (`discoverQBFields`)

### Debugging in browser

```js
debugItbUpload()   // payload + fieldMap
debugQBSync()      // sample records + all field types
```

## AI / chat prompts

When Gemini drafts bids:

1. Use **only** allowed choice strings from catalog for Company, Bid Type, Stage.
2. Bid Lead: use **email** if field type is `user`.
3. Builder Name: if QB column is `dblink`, user must pick/create builder record first (numeric ID only).
4. Do not invent Opportunity values if unknown — leave blank or ask user.
5. Never output values for formula/lookup fields.

## Token permissions

Token needs **Add Records** (and **Edit** for updates) on the bids table. Read-only tokens fail create with empty `createdRecordIds`.

## References

- [Quickbase Records API](https://developer.quickbase.com/docs/records)
- [Field types](https://help.quickbase.com/docs/field-types)
- Project: `itb-qb-bridge.js`, `project-shell.js`

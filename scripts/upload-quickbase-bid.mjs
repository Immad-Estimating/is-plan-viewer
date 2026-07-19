#!/usr/bin/env node
/**
 * Create a Reeis Quickbase bid (table bkkh6iiww) without Gemini/Claude.
 *
 * Usage:
 *   set QB_USER_TOKEN=your_token
 *   node scripts/upload-quickbase-bid.mjs --inspect
 *   node scripts/upload-quickbase-bid.mjs --dry-run bid.json
 *   node scripts/upload-quickbase-bid.mjs bid.json
 */
import { readFileSync } from 'fs';
import {
  configFromEnv,
  prepareQBUpload,
  uploadBidToQuickbase,
  buildUploadPayload,
  applyBidDefaults,
  inspectFieldMap,
  formatDraftBlock,
} from '../itb-qb-bridge.js';

function parseArgs(argv) {
  const args = { dryRun: false, inspect: false, file: null };
  for (const a of argv) {
    if (a === '--dry-run') args.dryRun = true;
    else if (a === '--inspect') args.inspect = true;
    else if (!a.startsWith('-')) args.file = a;
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const config = configFromEnv();

  console.log('[QB] Realm:', config.realm, '| Table:', config.tableId);

  const ctx = await prepareQBUpload(config);
  console.log('\n[QB] Column map (writable vs read-only):\n');
  console.log(inspectFieldMap(ctx.fieldMap, ctx.catalog));

  if (args.inspect) {
    console.log('\nDone (--inspect). To upload: node scripts/upload-quickbase-bid.mjs bid.json');
    return;
  }

  if (!args.file) {
    console.error('\nProvide bid.json path. Example:\n');
    console.error(JSON.stringify({
      bidName: 'Project Name From ITB',
      bidClientName: 'GC Company',
      company: 'IS Mechanical',
      bidType: 'Commercial',
      stage: 'Opportunity Created',
      bidLead: 'you@reeisinc.com',
      bidDescription: 'HVAC scope from Building Connected ITB',
      bidDueDate: '2026-06-15',
    }, null, 2));
    process.exit(1);
  }

  const bidDraft = JSON.parse(readFileSync(args.file, 'utf8'));
  const draft = applyBidDefaults(bidDraft, bidDraft._itb || {});
  const preview = buildUploadPayload(draft, ctx.fieldMap, ctx.catalog, ctx.allFieldsRaw);

  console.log('\n[QB] Draft:\n', formatDraftBlock(draft));
  console.log('\n[QB] Will send:', preview.sent);
  if (preview.skipped.length) console.log('[QB] Will skip:', preview.skipped);

  if (args.dryRun) {
    console.log('\n[QB] Dry run — no record created.');
    return;
  }

  const result = await uploadBidToQuickbase(config, bidDraft, ctx);
  console.log('\n[QB] Created record #' + result.recordId);
  console.log('[QB] Open: https://' + config.realm + '.quickbase.com/db/' + config.tableId + '?a=dr&rid=' + result.recordId);
}

main().catch((e) => {
  console.error('[QB] Failed:', e.message);
  process.exit(1);
});

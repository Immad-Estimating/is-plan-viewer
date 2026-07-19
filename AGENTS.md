# Agent notes (IS Plan Viewer)

## ITB → Quickbase bid agent (primary)

For **creating bids from Building Connected ITBs** (especially without Gemini/Claude keys):

1. Read `.cursor/skills/itb-quickbase-bid-agent/SKILL.md`
2. Read `.cursor/skills/quickbase-api/SKILL.md`
3. Run `scripts/upload-quickbase-bid.mjs` with `QB_USER_TOKEN` set
4. User guide: `docs/CURSOR-ITB-QUICKBASE-AGENT.md`

## Quickbase integration (code)

- `itb-qb-bridge.js` — `prepareQBUpload`, `uploadBidToQuickbase`, browser panel
- `project-shell.js` — Active Bids read sync

Browser debug: `debugItbUpload()`, `debugItbQBFields()`, `debugQBSync()`.

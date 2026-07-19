# Cursor setup: ITB → Quickbase bid agent

Use this when **Gemini/Claude API keys are expired** or the in-app ITB panel fails. The agent uses **Cursor Pro** (not Google/Anthropic API) plus your **Quickbase user token**.

## What was added

| Item | Purpose |
|------|---------|
| `.cursor/skills/itb-quickbase-bid-agent/SKILL.md` | Full agent playbook (ITB → bid fields → QB rules) |
| `.cursor/skills/quickbase-api/SKILL.md` | Quickbase REST API reference |
| `.cursor/rules/itb-quickbase-bid.mdc` | Auto-hints when editing ITB/QB files |
| `scripts/upload-quickbase-bid.mjs` | Create bids without browser AI |
| `scripts/bid.example.json` | Template for one upload |

## Where to go in Cursor

### 1. Project skills (already in repo)

Cursor loads skills from **this project**:

- `.cursor/skills/itb-quickbase-bid-agent/`
- `.cursor/skills/quickbase-api/`

No UI paste required if the repo is your workspace. To confirm:

- **Cursor Settings → Rules, Skills, Subagents** (wording may vary by version)
- Ensure **Project skills** / skills from workspace are enabled

### 2. Start a dedicated Agent chat

1. Open this folder in Cursor: `is-plan-viewer`
2. **New Agent** (or Composer/Agent mode)
3. Paste the **starter prompt** below
4. Attach ITB PDF or paste invite text

### 3. Quickbase token (one-time per machine)

Get the same token as Active Bids ⚙ in the app.

**PowerShell (session only):**

```powershell
$env:QB_USER_TOKEN = "paste_your_quickbase_user_token"
$env:QB_REALM = "reeisinc"
$env:QB_TABLE_ID = "bkkh6iiww"
```

Never commit the token. Do not put it in skills or rules files.

### 4. Run inspect once

```powershell
cd c:\Users\immad\Downloads\is-plan-viewer
# If `node` is not recognized, use Cursor's bundled Node:
.\scripts\run-qb-upload.ps1 --inspect
```

The agent should run this to learn your live column types and choice lists.

---

## Starter prompt (copy into Cursor Agent)

```
You are the ITB → Quickbase bid agent for IS Mechanical.

Follow the project skill itb-quickbase-bid-agent and quickbase-api.

I am pasting a Building Connected ITB below. Extract bid fields, build bid.json,
run --dry-run then upload via scripts/upload-quickbase-bid.mjs using QB_USER_TOKEN
from my environment.

Defaults: Company IS Mechanical, Bid Type Commercial, Stage Opportunity Created.
Never POST formula or lookup fields. Match multiselect values exactly.

ITB:
<paste PDF text or email here>
```

---

## Optional: User Rule (global)

If you want every Cursor project to know about this workflow:

1. **Cursor Settings → Rules → User Rules**
2. Add:

```
For IS Plan Viewer / Reeis Quickbase bids (table bkkh6iiww), use the project
skills itb-quickbase-bid-agent and quickbase-api, and scripts/upload-quickbase-bid.mjs
when creating bids from Building Connected ITBs without Gemini.
```

---

## Optional: MCP / Tools

There is **no Quickbase MCP** in this repo today. The **tool** is:

- `node scripts/upload-quickbase-bid.mjs`

To add MCP later: Quickbase REST with `QB-USER-TOKEN` — same headers as in `quickbase-api` skill.

---

## What Cursor Pro does vs does not do

| Does | Does not |
|------|----------|
| Agent reads skills + runs upload script | Replace Quickbase token |
| Agent drafts `bid.json` from ITB | Call Gemini inside the browser app without a key |
| Uses your Cursor subscription for reasoning | Auto-upload without you approving `bid.json` |

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| Skill not picked up | Mention "ITB Quickbase bid agent" and open a file under `itb-qb-bridge.js` |
| `QB_USER_TOKEN` missing | Set env var in terminal before agent runs script |
| invalid choice | Run `--inspect`, copy exact string from allowed list |
| formula/lookup error | Field must be skipped — check `--inspect` for `DO NOT UPLOAD` |

---

## In-app ITB panel (when you renew API keys)

The dashboard **ITB → QB Bid** button still uses **Gemini** via Schedule AI config. The Cursor agent path above is the **no-AI** alternative until that works reliably.

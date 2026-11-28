---
name: google-sheets-workflow-automation
description: Use when a user needs Google Sheets or Apps Script workflow automation, row validation, safe audit logging, menu actions, webhook handoffs, or repairs to brittle spreadsheet scripts.
---

# Google Sheets Workflow Automation

Use this skill to turn a spreadsheet workflow into a tested Apps Script automation with clear routing, validation, and audit records.

## Workflow

1. Inspect the sheet headers, sample rows, desired actions, and any existing Apps Script code.
2. Normalize the incoming row shape and validate required fields before triggering side effects.
3. Route each row to a clear action such as create ticket, send notification, hold for review, or call webhook.
4. Redact sensitive values before writing logs or sending diagnostic payloads.
5. Keep an audit sheet with status, owner, action, reason, and timestamp for each processed row.
6. Test the core planning logic locally before installing or changing the bound Apps Script project.

## Local Starter

This repo includes a no-dependency JavaScript core plus a copy-paste Apps Script file:

```bash
npm test
npm run demo
```

Expected pieces:

- `src/workflow-core.mjs` for local validation, routing, redaction, and summaries.
- `apps-script/Code.gs` for a bound Google Sheet menu, demo sheet setup, queue processing, and optional webhook calls.
- `test/workflow-core.test.mjs` for regression coverage before adapting client-specific fields.

## Adaptation Notes

- Keep side effects behind a planned action object so failures can be retried safely.
- Store configuration such as default owners and webhook URLs in a sheet tab instead of hardcoding client-specific values.
- Prefer idempotent row processing with explicit status columns.
- Do not log raw emails, account numbers, phone numbers, tokens, or long identifiers unless the client explicitly requires it.

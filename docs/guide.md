# YRVAL OS 0.9.4 · User guide

[Русский](guide.ru.md) · [Home](../README.md)

## Business Pilot · v0.9.4

- **Core 2.1** shows daily and seven-day summaries, open work, and the latest missed targets. Repeat a goal as a draft, send reminders and compare the next measurement with the original target.
- **Agent Hub** offers eight editable templates. Owners can issue a personal copy without gaining access to its chats.
- **AI Gateway** combines account and department model permissions, monthly thresholds and provider totals. Chat can try a second approved model after failure. Mark sensitive sources **Local Only** at upload.
- **[Pilot setup](pilot.md)** covers HTTPS, SQLCipher, encrypted snapshots, installation secrets and mandatory two-step verification. Default local installs remain unencrypted.

## AI chat

1. Add a model in AI Gateway. Open **AI chat**, enter a project name and choose a model. Choose a distinct second model to compare. Calls are made sequentially and billed separately under the employee and Core thresholds. Turn off streaming for endpoints without Chat Completions SSE support.
2. **Sources** saves uploads to private Knowledge. Pick up to five excerpts to send. Check both destinations before confirming. Clicking a source checks today's permissions. Source numbers alone do not prove a claim. Removing a document does not erase its past answers.
3. Optional context adds the last three questions and up to 2,500 characters of the first answer to each. History shows the latest 50 turns. Search matches older turns too. Open the title to rename, move, star or delete the chat. Deletion leaves uploaded files in Knowledge. Projects organize personal conversations and do not share access.

## Pilot setup · 0.9.0

- Create the owner locally before inviting anyone. Under **Departments**, choose a parent, move members, assign the Department Head role and select a lead and a shared agent from that department. Changes of role or department end the employee's sessions. Subdepartments do not grant access to one another. Existing assignments and previously received messages stay with the user.
- **Ollama only** limits requests by members of that department to the built-in Ollama connection. It does not classify documents, control other departments or inspect copied text. The built-in endpoint is loopback in the app's network namespace. A host Ollama server is not automatically reachable from a container.
- Under **Security**, generate a one-use password reset key and store it offline. Enter the setup secret in an authenticator app and confirm a six-digit code. Use a fresh code each time. Recovery still needs the second factor if enabled. Keep a protected backup of the authenticator. Six unsuccessful attempts per email in ten minutes trigger a wait. Review your sessions and end other sessions here. Owners see up to 100 audit entries.
- Native HTTPS requires a trusted certificate and private key in YRVAL_CERT and YRVAL_TLS_KEY. Set YRVAL_HOST to the exact allowed hostname with port, then set BIND. Keep the provided Compose mapping on loopback. Do not expose its bootstrap HTTP flag or port publicly.
- Set YRVAL_BACKUPS to a protected directory to enable daily snapshots. Compose uses its data volume. Maintenance runs at startup and hourly. The newest seven daily files are kept under yrval-daily. Copies contain sensitive data including MFA secrets, without active sessions. Use encrypted storage and keep a separate off-device copy. To verify a restore run `python maintenance.py path/to/snapshot.sqlite new-copy.sqlite`. Stop the service and preserve the original before replacing data/yrval.sqlite.
- The owner can expire chat turns and audit entries after 30, 90 or 365 days. Default 0 keeps all. This does not expire documents, conversation titles, usage, assignments or existing backups.


## Owner's daily workflow

**YRVAL Core** calculates a daily brief locally when opened or refreshed. It counts today's accepted tasks and AI usage since midnight UTC. Overdue, awaiting review, suspended assignees and reached limits describe the current situation. These counts can overlap. No scheduled emails or model calls are involved.

**Reassign** transfers the goal, deadline and instructions to an active colleague with permission to run tasks who is not already on the goal. The option appears only when someone is eligible. Return a submission for changes before transferring it. Accepted work stays with the original contributor. The new assignee starts at Assigned. Previous submissions and comments remain in the owner's transfer history, which shows the 50 latest transfers across the workspace.

**Activity** compares today's usage or the last 7 or 30 calendar days including today (UTC). Open tasks and current monthly totals are independent of this filter. A personal agent is identified by its number in My workspace. Earlier calls without an identifier cannot be reliably assigned to an individual agent. Core shares a budget with coordination, workspace tools and model checks. Shared agents are tracked by name. Renaming one moves its usage and limit to the new name.

Set a monthly USD threshold per agent. Zero pauses calls. Clear the field to remove a threshold. Employee limits also apply. Both model rates are required for capped calls. Charges are estimates based on reported tokens. Missing usage can leave gaps and the final call can exceed the remaining amount. Use provider limits for strict billing control.

## Local scan import

Use trusted PNG or JPEG files up to 16 megapixels or PDFs with up to five pages without extractable text. Text pages bypass OCR. Check excerpts marked OCR against the original before sharing or relying on numbers. For native installations install Tesseract on PATH with eng and rus language data, then restart the app. Check with `tesseract --list-langs`. Docker includes both packs.


## Suspend or restore access

Open **Organization → Members** as the owner. Check the email address, select **Suspend access** and confirm. All sessions become invalid for subsequent requests. Previously loaded pages and requests already in progress may remain visible or finish. Core excludes this person from new assignments. Existing tasks, documents and account data stay in place. Review outstanding work manually.

Choose **Restore access** to allow a fresh login. Old sessions stay invalid. Only the owner can change access or see the last 50 changes with the actor, target and UTC time. The owner cannot be suspended. This log covers suspensions and restorations only.

## Local setup

Install dependencies in a virtual environment with `python -m pip install -r requirements.txt`. Run `python workspace.py` from the repository root or use `docker compose up --build`. Use one method at a time. Open http://127.0.0.1:8765/ and stop the process with Ctrl+C. Compose uses its own persistent volume. The host data directory and the Docker volume are separate.

Before upgrading, stop v0.2–v0.6 and back up the entire data directory or volume. Keep the same storage and project directory. New tables are created automatically. Accounts and old reports remain available. Historical reports are not converted into dated KPI observations.

Choose English or Russian. Use the demo for a read-only tour, or complete setup to create an owner with a password of 12–256 characters. For the sample below, include departments named exactly **Sales** and **Support**. Leave the model and invitation blank if not needed.

## Knowledge

1. Sign in with run permission. Choose **Knowledge → Add source**. Try a note named “Support policy” with the text “Respond within 15 minutes”. Search for “respond” locally without a model.
2. New material is private by default. Owners, administrators, executives and department heads can share within their own department. The owner can read department material and publish company-wide. Other users’ private sources are inaccessible to the owner through the app. Authors can delete their documents. The owner can remove shared documents. SQLite storage is unencrypted.
3. Import text PDF, DOCX paragraphs and tables, XLSX cached values from visible sheets or UTF-8 TXT. Hidden rows and columns within visible sheets can be included. Formulas are not recalculated. Limits are 5 MiB, 150 PDF pages, 250,000 characters and 3,000 excerpts. The library stores extracted text and titles. Use trusted files with synthetic content.
4. Accepted work includes your accepted assignments or all accepted assignments for the owner. Drafts and private conversations are excluded. Search matches words in titles and text locally without embeddings.
5. Choose 1–5 excerpts (up to 30,000 characters), a personal agent or an owner Core model. Enter a question and check the destination. Instructions, the question and selected text go to the model. Click [1] to inspect the excerpt. The app checks reference numbers. Verify the claims yourself. Answers disappear when you leave the page. AI Gateway accounts for usage.

## YRVAL Core assignments

1. Configure models in **AI Gateway**. Assign department leads and agents in **Departments**. Each agent needs an available route. A local plan and text report work without a model.
2. Under **YRVAL Core**, enter a shared goal and UTC deadline. **Plan with Core** sends the goal, date and eligible department names. Use Ollama if any participating unit is local-only. **Match locally** compares five-character word prefixes in the goal and department or agent names. With no matches it suggests up to three fallback departments.
3. Core proposes one active participant per department. A designated lead has priority, then open task counts are used, with the owner as fallback. Adjust people and tasks before confirming. Nothing is assigned until approval. All participants see the goal. Only the owner and each assignee see that assignee's task. Up to 12 participants.
4. Review instructions and destinations before running selected agents. Each receives the goal, deadline, its own task and feedback. Explicitly opt in to include up to six recent metrics from that department. Calls run sequentially under owner and shared agent limits. Completed drafts survive partial failures. Stale results are discarded.
5. In **My tasks**, review the department draft, copy it to the result, edit and submit. The owner accepts or requests changes. Refreshing discards unsaved edits. Department drafts are visible to the assignee and owner. No personal conversations are included.
6. **Download report** exports the current view as TXT. Refresh for current status. After the first acceptance, **Analyze with Core** sends the goal and accepted evidence with task IDs and departments. Quotes must match a source sentence or the full result. Verify AI questions. Changes to tasks hide outdated analysis. Acceptance alone does not establish business impact.

## Personal agents and spending

1. The owner adds models in AI Gateway. For up to 16 extra compatible providers, set YRVAL_PROVIDERS in the server environment before startup. Example with fictional hosts and placeholder keys

```json
{"North":{"url":"https://north.example.org/v1/chat/completions","key":"replace-me"},"West":{"url":"https://west.example.org/v1/chat/completions","key":"replace-me"}}
```

Use trusted HTTPS Chat Completions endpoints without query parameters or embedded secrets. Service names and URLs are visible to users. Keys stay on the server. All available models can be selected for personal agents. Ollama runs on the server loopback port 11434. In Docker that is the container itself.

2. Open **My workspace**. Create up to 12 agents per account. The chat shows the last 20 exchanges. Older messages remain in SQLite until you clear history. Sharing up to three prior exchanges is opt-in. Check the recipient after switching models. Owners cannot read other accounts’ chats through the app. Database files are unencrypted.
3. Set a monthly USD threshold in AI Gateway. Blank removes it, zero pauses AI. Accounting resets on the first day of each UTC month. Limited accounts require a named model with both rates per million tokens. Set both to zero for a free model. Unpriced Default calls including drafts and KPI explanations are blocked for limited accounts. An active task can exceed the threshold. Calls without usage data are listed separately and excluded from spend. Enforce hard caps with the provider. Run one server process per database.

## Reproduce the two-week example

1. Download [week 1](../static/week1.csv) and [week 2](../static/week2.csv). Use the raw files. In **Data sources**, select week 1 and map the fields. Preview and confirm.
2. On Dashboard open Response. The 14 December reading is 18 minutes. Enter “Adjust shift coverage”, an owner, a due date of 2026-12-18 and review date 2026-12-21. Confirm once.
3. In Decisions complete the task. Its outcome is still unverified.
4. Import week 2. Response now reads 14 and meets the saved target. Deals rose from 43 to 47 yet missed the target of 48.
5. Expand the decision to check the original and follow-up records. Imported observations are append-only. A conflicting replacement rejects the batch. To repeat the walkthrough use a separate test installation.

## Data contract

Use UTF-8, simple unique headers, comma or semicolon separators, up to 100 KB and 500 rows per import. A comma decimal works in semicolon files. Column names may be mapped in the browser. The mapping is remembered per account and header layout. Only the first five new rows are previewed.

| Field | Meaning |
| --- | --- |
| department, branch | Exact department and branch names |
| metric, unit | Stable metric name and unit |
| period | Observation date YYYY-MM-DD. Use the same weekday each week |
| value, target | Numbers without thousands separators. Blank means unknown, zero is a reading |
| goal | up means at least the target. down means at most the target |

The four identity fields and the exact review date must match. A later change of target does not rewrite a decision. Trend compares consecutive available readings against the absolute previous value. Zero or missing baseline leaves percentage blank. Stale means the latest reading predates the newest date in the visible dataset. The line shows up to 12 observations in order, not elapsed time. The focus card picks the first current miss in data order.

## Permissions and models

Owners, administrators and executives can review all departments. Department heads can import and record decisions in their own department. Employees read their department's KPI ledger. Guests have no ledger access. A task owner is a text label, not a notification or an access grant. Branches are labels within departments. Personal assistant history remains private to the account. The activity log covers imports, decisions and completions.

Owners manage the default Chat Completions provider. Set AI_ENDPOINT before startup to change the default https://api.openai.com/v1/chat/completions. Use a trusted endpoint. AI_MODEL can supply the initial model. The saved ID takes precedence. Entering a key in Settings keeps it in server memory until restart. Use AI_KEY in the process environment for persistence. Never commit credentials.

A KPI question sends up to two source records and the question after confirmation. The separate assistant uses the [legacy CSV](../static/sample.csv) with previous/current columns. Names must match when including CSV in AI mode. N selected agents can result in N+1 paid calls. A failed agent is marked in the report. Check claims against source data. Neither mode performs external business actions.

## Limits

Local preview with synthetic data only. Invitations are manual, single-use, email-bound links lasting 48 hours. Test on the same host with separate browser profiles. No email verification, tenant isolation or encryption by default. SQLite retains history. Do not expose this service to the internet or an office LAN.

Run tests with `python -m unittest -v`.

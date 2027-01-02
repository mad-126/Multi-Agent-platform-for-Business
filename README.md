<p align="center"><img src="static/mark.svg" width="82" alt="YRVAL monogram"></p>

<h1 align="center">YRVAL OS</h1>
<p align="center">
  <a href="https://github.com/mad-126/Multi-Agent-platform-for-Business/actions/workflows/ci.yml"><img alt="Main branch checks" src="https://github.com/mad-126/Multi-Agent-platform-for-Business/actions/workflows/ci.yml/badge.svg?branch=main&amp;event=push"></a>
  <a href="https://github.com/mad-126/Multi-Agent-platform-for-Business/releases"><img alt="Latest release" src="https://img.shields.io/github/v/release/mad-126/Multi-Agent-platform-for-Business?color=245fe4"></a>
  <a href="pyproject.toml"><img alt="Python 3.12 / 3.13" src="https://img.shields.io/badge/Python-3.12%20%7C%203.13-3776ab"></a>
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/License-MIT-198754"></a>
</p>
<p align="center"><strong>One AI workspace for the company</strong><br>
Connect models, assign agents and check business decisions against real metrics.</p>

<p align="center">v0.9.4 · Local preview · MIT · English / Русский</p>
<p align="center"><a href="README.ru.md">По-русски</a> · <a href="docs/guide.md">User guide</a> · <a href="docs/guide.ru.md">Руководство</a> · <a href="docs/vision.md">Product vision</a> · <a href="https://github.com/mad-126/Multi-Agent-platform-for-Business/issues">Issues</a></p>

## Business Pilot · v0.9.4

- **Core 2.1** shows daily and seven-day summaries, open work, and the latest missed targets. Repeat a goal as a draft, send reminders and compare the next measurement with the original target.
- **Agent Hub** offers eight editable templates. Owners can issue a personal copy without gaining access to its chats.
- **AI Gateway** combines account and department model permissions, monthly thresholds and provider totals. Chat can try a second approved model after failure. Mark sensitive sources **Local Only** at upload.
- **[Pilot setup](docs/pilot.md)** covers HTTPS, SQLCipher, encrypted snapshots, installation secrets and mandatory two-step verification. Default local installs remain unencrypted.

## YRVAL Core 2.1

Enter a goal, review the suggested team and confirm assignments. Department agents prepare drafts for employees. The owner's report separates accepted evidence, unresolved tasks and questions to verify. [Walk through a mission](docs/guide.md#yrval-core-assignments).

## New in 0.9.1 · AI chat

Compare two models on the same question. Pick excerpts from your knowledge base, open citations, and organize private conversations by project. Streaming is optional. Only the sources and recent context you choose are sent with the prompt.

![YRVAL OS comparing two simulated model answers and displaying their source](docs/chat.png)

## 0.9.0 · Departments and security

Assign department leads, move employees, restrict members to local Ollama and review sign-ins. Set up an authenticator and a recovery key in **Security**. Read the [pilot guide](docs/guide.md) for TLS, data retention and backups. Test with synthetic data before considering a rollout.

## Owner dashboard

Start in **YRVAL Core** for today's brief. Reassign unfinished tasks, then open **Activity** to compare employee and agent usage or set monthly agent limits. **Knowledge** now reads PNG, JPEG and scanned PDF pages locally with Tesseract. Docker includes English and Russian OCR.


## Access control

The owner can suspend or restore a team member in **Organization** and review the latest access changes. Core keeps existing assignments and excludes suspended members from new plans.

## Corporate memory

Open **Knowledge** to add a note or document. Search company policies alongside accepted assignments. Select up to five excerpts for Core or a personal agent. Click a citation to compare the answer with the text.


## YRVAL Core

Set a goal, choose participants and set a deadline. Core can draft one task per person. Review the plan before assigning it. Employees can ask a personal agent for help and choose exactly what to submit. Accept a result or send it back with feedback.

![YRVAL Core showing two assignments and an executive brief with simulated data](docs/core.png)

Try it with sample data. Open **YRVAL Core**, select yourself and write a task manually. Submit and accept the result without a model. To try both roles, invite a colleague under **Organization** and open the link in a separate browser profile on the same machine.

## My workspace

Create a planning agent, choose a model and give it instructions. Optionally include the last three exchanges with your next question. The owner can set monthly spending thresholds per account and see usage without reading conversations.


## AI Gateway

1. As owner, open **AI Gateway**. Add a model ID via **Company** (the shared Chat Completions endpoint and key in Settings) or **Ollama** (keyless, on the server’s loopback port 11434). In Docker, loopback means the container. Test sends a short ping and can incur charges.
2. Choose a model under **Agents → Edit**. For local-only work, assign Ollama to every participant and to the summary. A cloud summary receives the task and agent responses, which may include local data. Check all destinations before confirming.
3. Review usage in **AI Gateway**. Owners see company totals grouped by account, model and task. Others see their own. Optional USD rates per million input and output tokens apply only to new calls. Missing prices or counts appear as dashes. The usage ledger omits prompts. Personal report history still stores task content.

## One decision, two Mondays

Support took **18 minutes** to respond. The target was **15**. You changed shift coverage and assigned a review for the following Monday. Marking that work complete tells you the schedule changed. Loading next week's numbers tells you whether the target was reached.

| New reading | Execution | Outcome against the original target |
| --- | --- | --- |
| 14 min | Done | On target |
| 17 min | Done | Off target |
| Missing | Done | Unverified |

YRVAL keeps the target that was in force when you made the decision. A change in the metric alone cannot establish what caused it.

## Explore the preview

Use Python 3.12 or 3.13 with SQLite and scrypt. Run these commands in an activated virtual environment.

```sh
python -m pip install -r requirements.txt
python workspace.py
```

Open [localhost](http://127.0.0.1:8765/) and choose **Explore demo workspace**. Switch between two weeks, open a metric and inspect its source. The read-only demo uses synthetic data in memory and needs no account or model key. For Docker, upgrades and a hands-on example, see the [guide](docs/guide.md).

## What's inside

- **Dashboard** · Compare the trend with an explicit target and inspect source rows.
- **Decisions** · Record the action, owner, due date and follow-up date. A matching import updates the outcome.
- **Data sources** · Map CSV columns, preview the import and reuse the mapping in the same browser.
- **AI assistant** · Ask about one metric or send a request to department agents. A coordinator summarizes available replies. Model calls are optional.

**Default local setup.** Use synthetic data on a trusted machine. The first completed setup claims ownership. Data is stored locally without database encryption. Keep the service off shared networks. [Deployment limits](docs/guide.md#limits)

## The mark

The **Y** and **V** come from Yuriy Valeryevich. The right stroke reaches past the fork as an upward arrow, a nod to the Russian *урвать своё* — to seize your chance.

[MIT license](LICENSE)

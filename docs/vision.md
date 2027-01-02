# YRVAL OS · Product vision

[Русский](vision.ru.md) · [Home](../README.md) · [User guide](guide.md)

**One workspace. Multiple AI models. One intelligent organization.**

YRVAL OS is an open-source workspace where a business can bring its AI models together, give employees their own agents and coordinate work across departments. The owner should be able to set a goal, see who is working on it and check the outcome against company data.

## How the system should work

| Component | Purpose |
| --- | --- |
| AI Gateway | The company connects cloud and local models, manages credentials centrally and decides which models may process each kind of data. Employees can work without personal API keys. |
| Employee agents | Each employee works with agents that use approved documents, tools and instructions. They can accept delegated tasks and flag missing information. |
| Department agents | Team leads coordinate assignments, review exceptions and share authorized results with other teams. |
| YRVAL Core | The owner's coordinating agent breaks objectives into tasks, delegates them, follows up and reports results, errors and resource use across agents. |

## Principles

- **Control follows responsibility.** The owner sets company policy. Administrators manage connections and access. Team leads manage their departments. Delegation must respect both the sender's authority and the receiving agent's permissions.
- **Statistics and conversations have separate permissions.** The owner can monitor task status, failures, token usage and estimated costs without automatically gaining access to private chats. Unknown costs stay unknown.
- **People control external actions.** Each action can be allowed, require approval or be prohibited. Approval applies to a specific action and its parameters. A retry must not repeat a completed action.
- **Evidence stays attached.** Show the source, period and calculation behind a number. Distinguish a hypothesis from a finding, and task completion from business impact.
- **All product features belong in the open codebase.** Companies can self-host and adapt the software. Deployment, training and support can be paid services. External providers may charge for usage.

## One assignment from start to finish

The owner asks Core to bring first response time down from 18 minutes to 15 or less without increasing staffing costs. Core asks support to review shift coverage and finance to check costs. Each agent sees only the data needed for its part. The team lead approves a schedule change and records a review date.

At the next review, response time is 14 minutes. The service target was met. If the cost report is missing, the budget condition remains unverified. Core requests the missing report and keeps the overall decision open. The change in response time alone does not establish its cause.

## Where v0.9.4 stands

The local preview supports personal agents, a shared model catalog, usage statistics and monthly spending thresholds. Core proposes a plan, distributes confirmed assignments and summarizes a goal. Employees control submission and the owner controls acceptance. Autonomous action in external systems remains a future goal.

Corporate memory connects documents, notes and accepted work. Users choose the sources for each request.

## Business Pilot · v0.9.4

- **Core 2.1** shows daily and seven-day summaries, open work, and the latest missed targets. Repeat a goal as a draft, send reminders and compare the next measurement with the original target.
- **Agent Hub** offers eight editable templates. Owners can issue a personal copy without gaining access to its chats.
- **AI Gateway** combines account and department model permissions, monthly thresholds and provider totals. Chat can try a second approved model after failure. Mark sensitive sources **Local Only** at upload.
- **[Pilot setup](pilot.md)** covers HTTPS, SQLCipher, encrypted snapshots, installation secrets and mandatory two-step verification. Default local installs remain unencrypted.

# YRVAL OS · architecture and roadmap

## Current prototype

One installation hosts one organization. The browser uses static HTML, CSS and JavaScript. workspace.py handles onboarding, sessions, invitations, role checks and report storage. server.py provides CSV analysis, parallel model requests, coordination and the legacy history reader. SQLite persists workspace state. Session and invitation tokens are stored as digests. Account passwords use salted scrypt.

The application binds to loopback by default. Compose publishes the container port on loopback. A fixed endpoint is selected by the operator at startup. No financial or external business actions are automated.

## Next milestones

1. Controlled pilot for organizations with 50+ office employees. Validate [pilot configuration](docs/pilot.md), recovery, department boundaries and permission tests on isolated infrastructure. Test realistic workloads with approved providers before expanding the pilot.
2. Configurable reporting lines, personal agents, granular approvals and personal, project, team and company knowledge.
3. API, MCP and webhook integrations. Scheduled and event-driven workflows with visual editing, pause and approval controls.
4. Graphical installer, private server and cloud options. Retain the single company key by default. Consider multi-key budgets only on demand.

All product functionality is intended to remain open source. Commercial work can include implementation, training and support.

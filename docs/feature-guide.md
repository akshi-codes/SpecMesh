# Codex Companion feature guide

Codex Companion helps a development team answer three questions: **What am I working on? What do I need from another developer? How am I using Codex on my own laptop?** The shared workspace handles tasks and handoffs, SpecMesh handles requirements and API contracts, and the personal monitor handles individual usage.

## 1. Plan and deliver work together

| Feature | How it helps during development |
| --- | --- |
| Shared workspace on Wi-Fi | One host runs the app and stores team work. Invited colleagues open the same URL in a browser and see updates to the same tasks. |
| Accounts, teams and roles | Single-use invitations bring colleagues into a team. A developer can belong to multiple teams, and team leads can manage invitations and roles. Private tasks stay with their creator. |
| Home and task search | See work in progress, blockers, completed tasks, lessons and recent changes. Filter by team, creator, assignment or outcome to prepare for stand-up or find a specific task. |
| Task briefs and assignments | Write the goal and completion criteria, choose a teammate, and hand off the task. The teammate finds it under **Tasks → Assigned to me**. The editor detects when someone else has saved a newer version. |
| Blockers, outcomes and delivery links | Record what is blocking progress, whether work finished or was only partly completed, how much rework it took, and a lesson. Attach an issue or pull request link so the next person can inspect the actual change. |
| Private session evidence | The installation owner can link a local Codex thread to one task. This connects a coding session with its outcome and avoids counting it against two tasks. Sharing the task keeps its attached usage visible only to its creator in the workspace. |
| Compare | Open two tasks side by side to compare their approach, outcome, rework and lessons. For your own tasks, available usage evidence can help explain why one approach took more effort. |
| Playbooks | Save a repeatable procedure with steps, validation, limitations and supporting tasks. For example, turn a successful import-debugging session into a checklist the next developer can reuse. |
| Weekly review | Review tasks updated in the last 7 or 30 days, record a personal follow-up and mark each task reviewed. A subsequent task update makes it eligible for review again. |
| Review packs | Preview and explicitly export or import selected task notes and aggregate evidence. Reimporting the same contribution updates its snapshot. This supports deliberate handoffs or recovery; automatic personal tracking works independently. |

## 2. Coordinate requirements and APIs with SpecMesh

| Feature | How it helps during development |
| --- | --- |
| Story and source import | Bring in Markdown requirements, Spec Kit stories, architecture notes and bundled JSON or YAML contracts. Story IDs, source references and recognized acceptance criteria let developers trace a requirement back to the document it came from. |
| Project access and story assignment | Keep a coordination project private or share it with a team. Owners and team leads manage assignments and reviews; members can inspect and export the team's project. |
| Dependency map | Inspect upstream and downstream dependencies, filter by dependency type and find cycles. A frontend developer can identify which provider, data or decision their story needs before starting implementation. |
| Parallel work and AI handoff | See which stories can start, which need a local mock and which need coordination. Claim a story and give a separate coding session its acceptance criteria, dependency decisions and exact contract versions. |
| Delivery and review | Record blockers, submit a PR or evidence link, and ask a different lead to review the team delivery. Updates retain their author and history. Changes to the inputs flag work that needs another look. |
| Optional local Codex analysis | Export selected sources, run the Codex CLI with explicit opt-in, and bring proposed dependencies and questions back for review. Source fingerprints and evidence checks help catch proposals based on an older specification. A synthetic demo is available for onboarding. |
| Decision tracking | Record unresolved questions, identify the stories they affect, and resolve or waive them with a reason. Critical open questions are visible before contract approval. |
| API contract review | Propose a versioned OpenAPI 3.1 contract with a provider and consumers. Validate the definition and examples, review the exact draft, and approve or reject it. An approved snapshot gives both sides the same interface to build against. |
| Compatibility and change impact | Compare contract versions for changes such as removed endpoints or newly required fields. Trace direct and indirect consumers to identify which developers need to review a change. |
| Story readiness and local mocks | Generate a story manifest with its dependencies and pinned contract versions. Start local HTTP mocks from approved examples so a consumer can implement and exercise requests while the provider is still being built. Passing a mock check leaves real-service integration to verify. |
| Registry exchange, CLI and CI | Export or import the registry, keep approved definitions in Git, and run integrity checks from the CLI or CI. This lets separate repositories use the same reviewed version and detect altered snapshots. |

## 3. Understand individual Codex usage

The **personal monitor** and the **installation owner's Usage dashboard** serve different purposes. A teammate's automatic personal statistics stay on that teammate's laptop. The detailed host reporting features below operate on the host's local data.

| Feature | Who uses it and what it helps them do |
| --- | --- |
| Automatic personal monitor | Each teammate can run the downloadable monitor on their Codex laptop. It scans at startup and every minute while running, catches up after a restart, and shows the last 30 days of daily input, cached input, output and usage events. No review pack is needed. |
| Usage overview and trends | The host owner can compare date ranges and time zones, inspect model and project contributions, and drill into unusually large usage events. This helps locate the session behind a spike. |
| Project and thread explorer | The host owner can search, filter, sort and browse sessions; organize projects with aliases and groups; and label, tag or bookmark threads. A thread timeline shows token breakdowns, model changes and observed tool failures. |
| Budgets, alerts and estimates | Set rolling 7-day or 30-day token budgets globally or per project, inspect pacing, and configure, snooze or dismiss threshold alerts. Optional dated model rates produce cost estimates for planning. Actual charges depend on billing arrangements. |
| Local collection and diagnostics | Historical scans skip unchanged files. Manual sync, optional live file watching, folder checks, rebuilds and import-health counts help the host owner tell a quiet day from a failed scan. The host API also accepts supported telemetry imports. |
| CSV exports | Export filtered daily summaries or event-level detail to investigate a usage change or analyze a selected project outside the app. |

## 4. Operate and recover the workspace

| Feature | Practical use |
| --- | --- |
| Persistence, backup and restore | SQLite keeps workspace records across restarts. The owner can download and restore a backup and configure usage retention. Host backups omit other members' imported usage snapshots. SpecMesh projects have a separate registry or directory backup, and personal monitor data stays on its own laptop. |
| Account recovery | A host-side password reset tool lets the installation owner recover access while preserving the workspace and invalidating existing sessions for that account. |
| Browser usability | Responsive navigation, light and dark themes, keyboard navigation and reduced-motion support let developers use the workspace on different screens and with different interaction preferences. |

## Example: two developers delivering one feature

Suppose a frontend developer needs an availability endpoint from a backend developer. The lead creates two tasks, writes the expected result in each brief, and assigns them. In SpecMesh, the developers trace the dependency to the source story and settle what the endpoint should return when no slots are available. A lead approves the contract. The frontend developer works against its local mock while the backend developer implements the provider.

When the real endpoint is available, the developers test the integration, link their pull requests and record the outcome on the tasks. At weekly review they can turn the agreed empty-result behavior into a playbook for future endpoints. Throughout the work, either developer can check their own Codex usage without publishing it to the team.

For setup, see the [application README](../README.md). For the contract and mock commands, see the [SpecMesh workflow guide](specmesh.md).

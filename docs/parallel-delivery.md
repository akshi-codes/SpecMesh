# Parallel delivery with SpecMesh

Use **SpecMesh → Parallel work** when two or more developers need to implement related stories in separate AI coding sessions. For example, one developer can implement an availability API while another builds its consumer against an approved mock. Both receive the same contract version and their own acceptance criteria.

## Daily team workflow

| When | Who | Action |
| --- | --- | --- |
| Plan the work | Lead | Import the stories and review the analysis against their sources. Resolve critical decisions, approve the shared contracts and assign stories to team accounts. Unassigned eligible stories can be claimed by a member. |
| Choose what to start | Developer | Open **Parallel work**. **Can start** means the recorded inputs allow implementation. **Set up locally** means an approved API is available and the consumer needs a local mock. **Needs coordination** lists the decisions, contracts or dependencies to resolve. The board also flags overlapping assignments. |
| Brief the AI session | Developer | Open a story and select **Preview handoff**. Copy its prompt or download the JSON with the story, acceptance criteria, source references, relevant decisions, dependency edges and approved OpenAPI definitions. Use that handoff in the story's own checkout or branch. |
| Implement in parallel | Developer | Select **Start this story**. For a consumer, import the registry and start the pinned mocks with the workspace CLI. Record progress, or report a blocker and explain what would unblock the work. Teammates see the updates when the board refreshes. |
| Submit evidence | Developer | Select **Submit for review**, attach the PR or evidence URL, and describe what was exercised. Include which checks used mocks and what still needs a real service. |
| Review or return | Lead | Open the evidence and inspect the change. Return the story with a reason or accept it with a review note. For a team project, acceptance requires a lead other than the developer who submitted. If the only lead is implementing the story, another reviewer needs the lead role to accept it. |

**When requirements change:** refresh the project and inspect the updated handoff. A changed source fingerprint, dependency decision or contract pin can make a delivery stale. The developer must take up the current inputs before resubmitting. A stale edit or conflicting claim returns a conflict instead of silently replacing a colleague's work. The recent history identifies the developer and reviewer.

**Meaning of Reviewed:** a lead recorded acceptance of the submitted evidence. The app does not run the linked pipeline or verify the target deployment. Track those results in the delivery evidence. Non-HTTP dependencies that require external confirmation continue to appear under coordination.

## Try it with the built-in example

1. Create a **synthetic demo** project for your team. In **Dependencies**, inspect and confirm the links between US-1 (identity), US-2 (accounts) and US-3 (transfers) that involve IdentityAPI or BankAccountAPI. In **Decisions**, resolve DEC-1 with your rationale for who owns the balance reservation; US-3 consumes both APIs, so this decision affects their approval.
2. In **Contracts**, create the sample drafts for IdentityAPI and BankAccountAPI. Open each definition, review it and approve its exact version. Return to **Parallel work**. US-1 should appear under **Can start** and US-2 under **Set up locally**. The notifications story still has an event dependency.
3. Give US-1 and US-2 to different developers. Ask each to open just their own handoff. The accounts developer can start the approved identity mock without waiting for the identity implementation. Verify the two real implementations together before release.

## Working from a local registry

After importing the project registry into a developer's checkout, run these commands from the Companion repository. Substitute the actual repository path and story ID.

```powershell
npm.cmd run specmesh -- plan --root C:/Projects/MyApp
npm.cmd run specmesh -- handoff US-3 --root C:/Projects/MyApp --output US-3-handoff.md
npm.cmd run specmesh -- workspace US-3 --root C:/Projects/MyApp --with-mocks
```

The first command prints the local registry's dependency plan. The second writes a Markdown brief with the approved definitions and stops if the output file already exists. The third starts the required mocks. Claims, evidence and review history live on the shared host. Each developer chooses when to use their own AI session; their private Codex usage stays on their computer.

## Running a team pilot

- **Hosting and access.** Use a single managed host and persistent storage. Create the installation owner locally, use individual invitations and configure team leads. For company credentials use an HTTPS reverse proxy, set `TOKEN_MONITOR_PUBLIC_ORIGIN` to its exact origin and `TOKEN_MONITOR_SECURE_COOKIE=true`. The direct Wi-Fi command serves HTTP.
- **Recovery.** Take a consistent backup of both the account database and the adjacent `specmesh-projects` directory with the server stopped. Each project's `.specmesh/delivery.sqlite` contains its append-only delivery events. Registry JSON exports transfer contract state; they omit the installation's delivery log. Restore the directory and matching account database together and rehearse the restore before relying on it.
- **Pilot acceptance.** Give two real developers a provider/consumer pair. Check that they can claim separate stories, run the consumer against the approved mock, submit a PR, and complete an independent review. Then test against the actual provider. Judge the pilot by time spent waiting on dependencies, duplicate implementation, and rework after contract changes.
- **Wider rollout.** Identity is currently managed by the installation. Organization SSO and account lifecycle, high availability, tested capacity at the target team size, central audit retention and independent CI/deployment evidence remain rollout work.

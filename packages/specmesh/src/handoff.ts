import { manifest, SpecMesh } from "./core.ts";
import { deliveryPlan } from "./planning.ts";
import { fail, type ProjectState } from "./model.ts";

type Manifest = ReturnType<typeof manifest>;
type PlanRow = ReturnType<typeof deliveryPlan>["stories"][number];

export function pinnedContracts(service: SpecMesh, state: ProjectState, m: Manifest) {
  return m.contracts.map(pin => {
    const c = state.contracts.find(c => c.id === pin.id && c.version === pin.version && c.status === "APPROVED");
    if (!c || !service.store.verifySnapshot(c)) {
      fail(`Approved snapshot for ${pin.id}@${pin.version} is missing or changed. Repair the registry before using this handoff.`, 409);
    }
    return { ...pin, providerStory: c.providerStory, currentSources: c.sourceHash === m.sourceHash, document: c.document };
  });
}

export function storyHandoff(service: SpecMesh, state: ProjectState, m: Manifest, planRow: PlanRow) {
  const story = m.story;
  const dependencies = (state.analysis?.dependencies || []).filter(d =>
    d.review !== "REJECTED" && (d.provider === story.id || d.consumer === story.id));
  const decisions = (state.analysis?.decisions || []).filter(d =>
    d.storyIds.includes(story.id) || d.interfaceIds.some(id => dependencies.some(dep => dep.interfaceId === id)));
  const contracts = pinnedContracts(service, state, m);
  const directions = {
    coordinate: "Resolve the outstanding inputs before implementing. Treat any pins marked stale as historical.",
    prepare: "Import the approved registry into your local checkout, then start and keep the pinned mocks running before implementing the consumer.",
    start: "Implement the story against its acceptance criteria and approved interfaces.",
  };
  const sections = [
    `# ${story.id} — ${story.title}`,
    `Project: ${state.project.name}\nSource: ${story.source}, line ${story.line}\nSource fingerprint: ${m.sourceHash}`,
    directions[planRow.lane],
    story.description,
    "## Acceptance criteria\n" + (story.acceptance.map(x => "- " + x).join("\n") || "Confirm the expected behavior with the owner; no explicit criteria were imported."),
    "## Next actions\n" + planRow.actions.map(x => "- " + x).join("\n"),
    ...(planRow.lane === "prepare" ? [`With the registry imported, from the Companion checkout run: npm run specmesh -- workspace ${story.id} --with-mocks --root <local-project>`] : []),
    "## Contract pins\n" + (contracts.map(c =>
      `- ${c.id}@${c.version} (${c.hash}); provider ${c.providerStory}; ${c.path}${c.currentSources ? "" : " [stale]"}`).join("\n") || "No approved definitions pinned."),
    ...dependencies.map(d => `Dependency ${d.id}: ${d.consumer} needs ${d.provider} (${d.type}, ${d.review}). ${d.reason}`),
    ...decisions.map(d => `Decision ${d.id} (${d.status}): ${d.question} ${d.resolution}`),
    "Check the repository and source evidence before editing. Keep changes scoped to this story. Use the contract definitions in the handoff file or the matching local registry. Propose interface changes for review. Record validation results, remaining blockers and the PR or evidence link.",
  ];
  const prompt = sections.filter(Boolean).join("\n\n");
  const markdown = [prompt, ...contracts.map(c =>
    `## ${c.id}@${c.version}\n\n\`\`\`json\n${JSON.stringify(c.document, null, 2)}\n\`\`\``)].join("\n\n");
  return {
    format: "specmesh-story-handoff", version: 1, projectId: state.project.id, revision: state.revision,
    story, sourceHash: m.sourceHash, lane: planRow.lane, actions: planRow.actions, dependencies, decisions,
    contracts, manifest: m, prompt, markdown, filename: story.id.replace(/[^a-zA-Z0-9_.-]/g, "_") + "-handoff.md",
  };
}

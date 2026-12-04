import { currentAnalysis, projectManifests } from "./core.ts";
import type { ProjectState } from "./model.ts";

type Lane = "start" | "prepare" | "coordinate";
type PlanLink = {
  section: "analysis" | "dependency" | "decision" | "contract";
  id: string;
  version?: string;
};
type PlannedStory = {
  storyId: string;
  title: string;
  assignee: string;
  service: string;
  lane: Lane;
  actions: string[];
  providerIds: string[];
  consumerIds: string[];
  ownerConflicts: string[];
  links: PlanLink[];
};

const distinct = (values: string[]) => [...new Set(values)].sort();
const laneOrder: Record<Lane, number> = { start: 0, prepare: 1, coordinate: 2 };

export function deliveryPlan(s: ProjectState, readiness = projectManifests(s)) {
  const analysisStatus = !s.analysis ? "missing" : currentAnalysis(s) ? "current" : "stale";
  // Stale relationship data is not evidence that a particular pair of stories
  // may be implemented together. Reanalysis is the only actionable step.
  const analysis = analysisStatus === "current" ? s.analysis : null;
  const edges = analysis?.dependencies.filter(d => d.review !== "REJECTED") ?? [];
  const rows: PlannedStory[] = readiness.map(m => {
    const { id, title, assignee, service } = m.story;
    const related = edges.filter(d => d.provider === id || d.consumer === id);
    const row: PlannedStory = {
      storyId: id, title, assignee, service, lane: "coordinate", actions: [],
      providerIds: distinct(related.filter(d => d.consumer === id).map(d => d.provider)),
      consumerIds: distinct(related.filter(d => d.provider === id).map(d => d.consumer)),
      ownerConflicts: [], links: [],
    };
    if (!analysis) {
      row.actions.push(analysisStatus === "missing"
        ? "Analyze the imported sources and review the resulting dependencies."
        : "Refresh the analysis using the changed sources before planning implementation.");
      row.links.push({ section: "analysis", id });
      return row;
    }
    const relatedInterfaces = new Set(related.map(d => d.interfaceId).filter(Boolean));
    for (const q of analysis.decisions) {
      if (q.critical && q.status === "OPEN" &&
          (q.storyIds.includes(id) || q.interfaceIds.some(key => relatedInterfaces.has(key)))) {
        row.links.push({ section: "decision", id: q.id });
      }
    }
    for (const d of related) row.links.push({ section: "dependency", id: d.id });
    for (const key of distinct([...m.provided, ...m.consumed])) {
      const pin = m.contracts.find(c => c.id === key);
      row.links.push({ section: "contract", id: key, version: pin?.version });
    }
    row.actions = [...m.blockers, ...m.developmentBlockers];
    if (row.actions.length) return row;
    if (m.missingMocks.length) {
      row.lane = "prepare";
      const pins = m.contracts.filter(c => m.missingMocks.includes(c.id)).map(c => `${c.id}@${c.version}`);
      row.actions.push(`Start the approved local mocks for ${distinct(pins).join(", ")} before implementing the consumer.`);
    } else {
      row.lane = "start";
      const pins = m.contracts.map(c => `${c.id}@${c.version}`);
      row.actions.push(pins.length
        ? `Implement the story using ${distinct(pins).join(", ")} and validate its acceptance criteria.`
        : "Implement the story and validate its acceptance criteria.");
    }
    return row;
  });
  const byOwner = new Map<string, PlannedStory[]>();
  for (const row of rows) {
    const owner = row.assignee.trim().toLowerCase();
    if (!owner || row.lane === "coordinate") continue;
    const group = byOwner.get(owner) ?? [];
    group.push(row);
    byOwner.set(owner, group);
  }
  for (const group of byOwner.values()) {
    for (const row of group) row.ownerConflicts = distinct(group.filter(r => r !== row).map(r => r.storyId));
  }
  const counts = { start: 0, prepare: 0, coordinate: 0 };
  for (const row of rows) counts[row.lane]++;
  rows.sort((a, b) => laneOrder[a.lane] - laneOrder[b.lane] || a.storyId.localeCompare(b.storyId, "en", { numeric: true }));
  return { analysisStatus, stories: rows, counts };
}

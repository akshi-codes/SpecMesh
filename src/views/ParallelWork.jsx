import { useState } from "react";
import { ArrowUpRight, ChevronRight, GitBranch } from "lucide-react";
import { Button } from "../components/ui.jsx";
import { executionLabels, isRecordedAssignee } from "./StoryExecution.jsx";

const lanes = [
  ["start", "Can start"],
  ["prepare", "Set up locally"],
  ["coordinate", "Needs coordination"],
];
const emptyLane = {
  start: "No unclaimed stories are ready to start.",
  prepare: "No stories are waiting on local setup.",
  coordinate: "No unclaimed stories need coordination.",
};
const linkLabels = {
  dependency: "Review dependency",
  decision: "Open decision",
  contract: "Review contract",
  analysis: "Analysis exchange",
};

export default function ParallelWork({ state, user, members, lead, onStory, onLink, onImport }) {
  const [scope, setScope] = useState("all");
  const [selectedLane, setSelectedLane] = useState("all");
  const plan = state.deliveryPlan;
  if (!plan) return <p role="status">Refresh the project to load its work plan.</p>;
  if (!plan.stories.length) return (
    <section className="work-empty">
      <GitBranch size={26} />
      <h2>Plan your first stories</h2>
      <p>{lead ? "Import the project’s requirements to start mapping work and dependencies." : "A project owner or team lead can import requirements to start planning."}</p>
      <Button variant="secondary" onClick={onImport}>Open stories</Button>
    </section>
  );
  const executions = new Map(state.execution.map((work) => [work.storyId, work]));
  const rows = plan.stories.map((story) => {
    const work = executions.get(story.storyId);
    const mine = work?.userId === user.id || isRecordedAssignee(story.assignee, user, members);
    const lane = work?.status === "done" && !work.stale ? "done" :
      work?.status === "in_review" ? "review" : work?.status === "blocked" ? "blocked" : work ? "active" : story.lane;
    return { story, work, mine, lane };
  }).filter(({ story, work, mine }) =>
    scope === "all" || (scope === "mine" ? mine : !work && !story.assignee));
  const groupOptions = [["review", "Awaiting review"], ["blocked", "Blocked delivery"], ...lanes, ["active", "In delivery"], ["done", "Reviewed"]];
  const visibleGroups = selectedLane === "all" ? groupOptions : groupOptions.filter(([id]) => id === selectedLane);
  return (
    <section className="parallel-plan">
      <header className="mesh-section-heading">
        <div>
          <h2>Parallel work</h2>
          <p>Pick a story, check its dependencies and record the next handoff.</p>
        </div>
        <div className="parallel-controls">
          <select aria-label="Plan ownership" value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="all">Everyone</option>
            <option value="mine">My stories</option>
            <option value="unassigned">Unassigned</option>
          </select>
          <select aria-label="Work stage" value={selectedLane} onChange={(e) => setSelectedLane(e.target.value)}>
            <option value="all">All stages</option>
            {groupOptions.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
          </select>
        </div>
      </header>
      {plan.analysisStatus !== "current" && (
        <div className="parallel-analysis">
          <strong>{plan.analysisStatus === "stale" ? "Requirements changed since analysis." : "Dependency analysis is pending."}</strong>
          <button type="button" onClick={() => onLink({ section: "analysis" })}>Open exchange <ArrowUpRight size={14} /></button>
        </div>
      )}
      {!rows.length ? <p className="work-hint">{scope === "mine" ? "No stories are assigned to you. Choose Everyone to find work you can claim." : "No stories match this ownership filter."}</p> :
        visibleGroups.map(([id, title]) => {
          const items = rows.filter((row) => row.lane === id);
          if (!items.length && selectedLane === "all") return null;
          return <section className="parallel-lane" key={id} aria-label={title}>
            <h3>{title} <span>{items.length}</span></h3>
            {!items.length && <p className="parallel-empty">{emptyLane[id] || "No stories at this stage."}</p>}
            {items.map(({ story, work }) => (
              <article key={story.storyId} className="parallel-story">
                <div className="parallel-story-main">
                  <span className="parallel-reference">{story.storyId}{story.service ? " · " + story.service : ""}</span>
                  <button className="parallel-story-title" onClick={() => onStory(story.storyId)}>{story.title} <ChevronRight size={15} /></button>
                  {work?.stale && <p className="parallel-warning">The source changed after this delivery update.</p>}
                  {work?.note && <p className="parallel-note">{work.note}</p>}
                  {(!work || work.status !== "done" || work.stale) && <>
                    {story.actions.length > 0 && <ul className="parallel-actions">{story.actions.map((s) => <li key={s}>{s}</li>)}</ul>}
                    {story.providerIds?.length > 0 && <div className="parallel-relations">
                      <span>Depends on</span>
                      {story.providerIds.map((id) => <button key={id} type="button" onClick={() => onStory(id)}>{id}</button>)}
                    </div>}
                    {story.consumerIds?.length > 0 && <div className="parallel-relations">
                      <span>Supports</span>
                      {story.consumerIds.map((id) => <button key={id} type="button" onClick={() => onStory(id)}>{id}</button>)}
                    </div>}
                    {!!story.links?.length && <div className="parallel-links">{story.links.map((link) =>
                      <button key={[link.section, link.id, link.version].join(":")} onClick={() => onLink(link)}>
                        {linkLabels[link.section]}{link.id && link.section !== "analysis" ? " · " + link.id : ""}<ArrowUpRight size={12} />
                      </button>)}</div>}
                  </>}
                </div>
                <div className="parallel-owner">
                  <strong>{work?.name || story.assignee || "Unassigned"}</strong>
                  {work && story.assignee && !isRecordedAssignee(story.assignee, { id: work.userId, name: work.name, username: work.username }, members) &&
                    <small>Reassigned to {story.assignee}</small>}
                  {work && <span>{executionLabels[work.status]}</span>}
                  {story.ownerConflicts?.length > 0 && !work && <small>Also assigned {story.ownerConflicts.join(", ")}</small>}
                </div>
              </article>
            ))}
          </section>;
        })}
    </section>
  );
}

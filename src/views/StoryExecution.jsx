import { useRef, useState } from "react";
import { Copy, Download } from "lucide-react";
import { Button } from "../components/ui.jsx";
import { Field } from "../components/Interactions.jsx";
import { api, formatDate } from "../lib/api.js";

export const executionLabels = {
  working: "In progress", blocked: "Blocked", in_review: "Awaiting review", done: "Reviewed",
};
export function isRecordedAssignee(assignee, user, members) {
  const normalized = (name) => (name || "").trim().toLowerCase();
  const recorded = normalized(assignee);
  if (!recorded) return false;
  const userMatch = members.find((m) => normalized(m.username) === recorded);
  if (userMatch) return userMatch.id === user.id;
  if (normalized(user.username) === recorded) return true;
  return normalized(user.name) === recorded &&
    members.filter((m) => normalized(m.name) === recorded).length <= 1;
}

export function StoryExecution({ story, state, user, lead, members, busy, change, run }) {
  const work = state.execution.find((item) => item.storyId === story.id);
  const plan = state.deliveryPlan?.stories.find((item) => item.storyId === story.id);
  const eligible = plan && plan.lane !== "coordinate";
  const assignedHere = isRecordedAssignee(story.assignee, user, members);
  const mine = work?.userId === user.id && (!story.assignee || assignedHere);
  const permittedToClaim = !story.assignee || assignedHere;
  const canReview = lead && (!state.project.teamId || work?.userId !== user.id);
  const transitions = [];
  const takeover = work && work.status !== "done" && work.userId !== user.id && assignedHere;
  if (eligible && ((!work && permittedToClaim) || takeover)) {
    transitions.push(["working", work ? "Take over story" : "Start this story"]);
  } else if (mine && ["working", "blocked"].includes(work?.status)) {
    if (eligible) transitions.push(["working", work.status === "blocked" ? "Resume work" : work.stale ? "Update source pin" : "Save progress"]);
    transitions.push(["blocked", work.status === "blocked" ? "Update blocker" : "Report blocker"]);
    if (eligible && !work.stale) transitions.push(["in_review", "Submit for review"]);
  }
  if (work?.status === "in_review" && lead && !takeover) {
    if (eligible && !work.stale && canReview) transitions.push(["done", "Accept delivery"]);
    transitions.push(["working", "Return for changes"]);
  }
  if (lead && work?.status === "done") transitions.push(["working", "Reopen story"]);

  const [note, setNote] = useState("");
  const [link, setLink] = useState(work?.link || "");
  const [choice, setChoice] = useState("");
  const editBase = useRef(null);
  const captureBase = () => {
    editBase.current ??= { expectedVersion: work?.version || 0, expectedRevision: state.revision };
    return editBase.current;
  };
  const action = transitions.find(([id]) => id === choice) || transitions[0];
  const reviewAction = !takeover && (work?.status === "in_review" || work?.status === "done");
  const noteRequired = reviewAction || action?.[0] === "blocked";
  return (
    <section className="delivery-section">
      <h3>Delivery</h3>
      {work ? <p>{executionLabels[work.status]} · {work.name} · {formatDate(work.updatedAt)}</p> :
        <p>{eligible ? "Available to the assigned developer." : "Resolve the planning items before starting implementation."}</p>}
      {work?.stale && <p className="parallel-warning">The source changed. Recheck the handoff and update the source pin before submitting this delivery.</p>}
      {work?.link && <a className="underline" href={work.link} target="_blank" rel="noopener noreferrer">Open delivery evidence ↗</a>}
      {action && (
        <form className="grid gap-3 mt-4" onChangeCapture={captureBase} onSubmit={async (e) => {
          e.preventDefault();
          const basis = captureBase();
          const updated = await run(() => change("/stories/" + encodeURIComponent(story.id) + "/execution", {
            status: action[0], note: note.trim(), link: link.trim(),
            ...basis,
          }, "PUT", basis.expectedRevision), "Delivery updated.");
          if (updated) {
            editBase.current = null;
            setNote("");
            setChoice("");
            setLink(updated.execution.find((item) => item.storyId === story.id)?.link || "");
          }
        }}>
          {transitions.length > 1 && <Field label="Next action">
            <select value={action[0]} onChange={(e) => setChoice(e.target.value)}>
              {transitions.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </Field>}
          <Field label={action[0] === "blocked" ? "What is blocking this story?" : reviewAction ? "Review note" : "Progress note (optional)"}>
            <textarea rows={2} required={noteRequired} maxLength={4000} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          {action[0] !== "done" && <Field label={action[0] === "in_review" ? "Delivery evidence link" : "Evidence link (optional)"}>
            <input type="url" pattern="https?://.+" maxLength={1200} placeholder="https://…" required={action[0] === "in_review"} value={link} onChange={(e) => setLink(e.target.value)} />
          </Field>}
          <Button disabled={busy}>{action[1]}</Button>
        </form>
      )}
      {!action && work?.status === "in_review" && !canReview && <p>A different team lead can review this delivery.</p>}
      {work?.history?.length > 0 && <details className="delivery-history">
        <summary>Recent updates ({work.history.length})</summary>
        <ol>{[...work.history].sort((a,b) => b.version-a.version).map((event) => <li key={event.version}>
          <strong>{executionLabels[event.status]} · {event.actorName}</strong>
          <small>{formatDate(event.updatedAt)}</small>
          {event.note && <p>{event.note}</p>}
          {event.link && <a href={event.link} target="_blank" rel="noopener noreferrer">Evidence ↗</a>}
        </li>)}</ol>
      </details>}
    </section>
  );
}

export function StoryHandoff({ storyId, url, busy, run, download }) {
  const [pack, setPack] = useState(null), [message, setMessage] = useState("");
  const prompt = useRef(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(pack.prompt);
      setMessage("Prompt copied.");
    } catch {
      prompt.current.focus();
      prompt.current.select();
      setMessage("The prompt is selected. Use your device’s Copy command.");
    }
  }
  return <section className="delivery-section">
    <h3>AI handoff</h3>
    <p>Use the story brief, current blockers and approved interface definitions in your local coding session.</p>
    {pack ? <>
      <label className="field"><span>Story prompt</span><textarea ref={prompt} rows={8} readOnly value={pack.prompt} /></label>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={copy}><Copy size={14} /> Copy prompt</Button>
        <Button size="sm" variant="secondary" onClick={() => download(storyId.replace(/[^a-zA-Z0-9._-]/g, "-") + ".handoff.json", pack)}><Download size={14} /> Download handoff</Button>
      </div>
      {message && <p role="status">{message}</p>}
    </> : <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(async () => {
      const value = await api(url + "/stories/" + encodeURIComponent(storyId) + "/handoff");
      setPack(value);
    })}>Preview handoff</Button>}
  </section>;
}

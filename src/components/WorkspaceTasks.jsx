import { CircleHelp, ClipboardList, ChevronRight } from "lucide-react";
import { statusLabel } from "../../shared/task-options.js";
import { formatCompact } from "../lib/api.js";

export function Status({ value }) {
  return (
    <span className={`work-status status-${value}`}>
      {statusLabel[value] || value}
    </span>
  );
}
export function Blank({ title, children, action }) {
  return (
    <div className="work-empty">
      <CircleHelp size={26} strokeWidth={1.4} />
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}
export function TaskRows({ tasks, onOpen }) {
  return (
    <div className="work-list">
      {tasks.map((t) => (
        <button key={t.id} className="work-row" onClick={() => onOpen(t)}>
          <span className="task-icon">
            <ClipboardList size={18} />
          </span>
          <span className="min-w-0 flex-1">
            <strong className="block truncate">{t.title}</strong>
            <small className="text-mutedForeground">
              {t.team_id ? (t.assignee ? `Assigned to ${t.assignee}` : "Unassigned") : "Private"} · {t.kind} · Created by {t.owner}
            </small>
            {t.status === "blocked" && t.blocker && (
              <small className="block truncate text-mutedForeground">{t.blocker}</small>
            )}
          </span>
          <Status value={t.status} />
          {t.metrics && <span className="hidden sm:block font-mono text-xs text-mutedForeground">
            {formatCompact(t.metrics.total_tokens)} tokens
          </span>}
          <ChevronRight size={16} />
        </button>
      ))}
    </div>
  );
}

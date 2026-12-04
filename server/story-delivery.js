import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { allRows } from "./db.js";
import { fail, hash } from "../packages/specmesh/src/model.ts";
import { pinnedContracts } from "../packages/specmesh/src/handoff.ts";

// Execution history belongs to this installation's project, alongside its registry.
function withLog(service, write, callback) {
  const file = path.join(service.store.root, "delivery.sqlite");
  if (!write && !fs.existsSync(file)) return callback(null);
  const db = new DatabaseSync(file, { readOnly: !write });
  try {
    db.exec("PRAGMA busy_timeout=5000");
    if (write) {
      db.exec(`CREATE TABLE IF NOT EXISTS changes (
          seq INTEGER PRIMARY KEY, storyId TEXT NOT NULL, version INTEGER NOT NULL,
          userId TEXT NOT NULL, username TEXT NOT NULL, name TEXT NOT NULL,
          actorId TEXT NOT NULL, actorName TEXT NOT NULL, status TEXT NOT NULL,
          note TEXT NOT NULL, link TEXT NOT NULL, updatedAt TEXT NOT NULL,
          sourceHash TEXT NOT NULL, basis TEXT NOT NULL, UNIQUE(storyId,version)
        ); BEGIN IMMEDIATE`);
    } else db.exec("BEGIN");
    const value = callback(db);
    db.exec("COMMIT");
    return value;
  } finally {
    // Closing rolls back any uncommitted transition.
    db.close();
  }
}

function basis(state, m) {
  const deps = state.analysis?.dependencies.filter(d => d.provider === m.story.id || d.consumer === m.story.id) || [];
  const decisions = state.analysis?.decisions.filter(d => d.storyIds.includes(m.story.id) ||
    d.interfaceIds.some(id => deps.some(dep => dep.interfaceId === id))) || [];
  return hash([m.sourceHash, m.contracts, m.blockers, m.developmentBlockers, deps, decisions]);
}

export function retainDeliveryStories(service, next) {
  const ids = new Set(next.stories.map(s => s.id));
  withLog(service, false, db => {
    const removed = db?.prepare("SELECT DISTINCT storyId FROM changes").all().find(r => !ids.has(r.storyId));
    if (removed) fail(`Keep story ID ${removed.storyId}; it has recorded delivery history.`, 409);
  });
}

export function executionView(service, state, manifests) {
  return withLog(service, false, db => {
    const execution = [];
    if (!db) return { execution, executionRevision: 0 };
    const byStory = new Map(manifests.map(m => [m.story.id, m]));
    const history = db.prepare("SELECT status,actorName,note,link,updatedAt,version FROM changes WHERE storyId=? ORDER BY version DESC LIMIT 10");
    const latest = db.prepare(`SELECT c.* FROM changes c JOIN
      (SELECT storyId, MAX(version) AS version FROM changes GROUP BY storyId) x USING(storyId,version)`).all();
    for (const {basis: previous, ...row} of latest) {
      const m = byStory.get(row.storyId);
      if (m) execution.push({...row, stale: previous !== basis(state, m), history: history.all(row.storyId)});
    }
    return {execution, executionRevision: db.prepare("SELECT coalesce(MAX(seq),0) AS revision FROM changes").get().revision};
  });
}

function checkedText(value, limit) {
  if (typeof value !== "string" || value.length > limit) fail("Invalid story update.");
  return value.trim();
}

function matchesAssignment(state, story, user) {
  if (!story.assignee) return true;
  const label = story.assignee.trim().toLowerCase();
  const roster = state.project.teamId ? allRows(`SELECT u.id,u.name,u.username FROM users u JOIN memberships m
    ON m.user_id=u.id WHERE m.team_id=?`, [state.project.teamId]) : [user];
  const exact = roster.find(u => u.username?.toLowerCase() === label);
  if (exact) return exact.id === user.id;
  const names = roster.filter(u => u.name?.toLowerCase() === label);
  return names.length === 1 && names[0].id === user.id;
}

export function recordExecution({service,state,user,lead,m,planRow,body}) {
  if (!body || !Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 0 ||
      !Number.isSafeInteger(body.expectedRevision)) fail("Open the current story before updating it.");
  const status = body.status, note = checkedText(body.note ?? "", 4000), link = checkedText(body.link ?? "", 1200);
  if (!["working","blocked","in_review","done"].includes(status)) fail("Invalid delivery status.");
  if (link) {
    let parsed;
    try { parsed = new URL(link); } catch { fail("Enter an HTTP or HTTPS evidence link."); }
    if (!["https:", "http:"].includes(parsed.protocol) || parsed.username || parsed.password) fail("Enter an HTTP or HTTPS evidence link.");
  }
  if ((status === "blocked" || status === "done") && !note) fail("Add a note explaining this update.");
  if (status === "in_review" && !link) fail("Attach the PR or evidence link before requesting review.");
  if (body.expectedRevision !== state.revision) fail("Project inputs changed. Refresh the story before updating it.",409);
  const stamp = basis(state, m);
  const release = service.store.lockRevision(body.expectedRevision);
  try {
    withLog(service, true, db => {
    const old = db.prepare("SELECT * FROM changes WHERE storyId=? ORDER BY version DESC LIMIT 1").get(m.story.id);
    if ((old?.version ?? 0) !== body.expectedVersion) fail("Another developer updated this story. Reopen it before saving.",409);
    const assigned = matchesAssignment(state,m.story,user);
    const takeover = old && old.userId !== user.id && m.story.assignee && assigned && status === "working" && old.status !== "done";
    const reviewing = old?.status === "in_review" && !takeover;
    const reopening = old?.status === "done";
    if (!old) {
      if (!assigned) fail("This story is assigned to another developer.",403);
      if (status !== "working") fail("Start this story before updating it.",409);
    } else if (reviewing || reopening) {
      if (!lead) fail("A project owner or team lead must review this change.",403);
      if (status !== "working" && !(reviewing && status === "done")) fail("Accept or return the reviewed work.",409);
      if (status === "done" && state.project.teamId && old.userId === user.id)
        fail("Another team lead must accept your submission.",403);
      if (!note) fail("Add a review or reopening note.");
    } else {
      if (!takeover && (old.userId !== user.id || !assigned)) fail("Only the current assigned developer can update this work.",403);
      if (status === "done") fail("Submit the implementation for review first.",409);
    }
    if (["done","in_review"].includes(status) && old?.basis !== stamp) fail("Inputs changed. Resume work with the current handoff first.",409);
    if (status !== "blocked" && !(reviewing && status === "working") && !reopening) {
      if (planRow.lane === "coordinate") fail("Resolve the coordination items in the delivery plan first.",409);
      pinnedContracts(service,state,m);
    }
    const keepDeveloper = old && !takeover;
    const evidence = reviewing && status === "done" ? old.link : link;
    const keepPin = old && (status === "blocked" || reviewing || reopening);
    db.prepare(`INSERT INTO changes(storyId,version,userId,username,name,actorId,actorName,status,note,link,updatedAt,sourceHash,basis)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(m.story.id,body.expectedVersion+1,keepDeveloper ? old.userId : user.id,
        keepDeveloper ? old.username : user.username,keepDeveloper ? old.name : user.name,user.id,user.name,status,note,evidence,
        new Date().toISOString(),keepPin ? old.sourceHash : m.sourceHash,keepPin ? old.basis : stamp);
    });
  } finally {
    release();
  }
}

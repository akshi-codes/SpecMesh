import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import Fastify from "fastify";
import { cycles, importDocuments, projectManifests } from "../packages/specmesh/src/core.ts";
import { FileStore } from "../packages/specmesh/src/store.ts";
import { appConfig } from "../server/config.js";
import { closeDbForTests, getDb } from "../server/db.js";
import { registerSpecMeshApi } from "../server/specmesh.js";
import { deliveryPlan } from "../packages/specmesh/src/planning.ts";
import { sourceHash } from "../packages/specmesh/src/model.ts";
import type { DependencyRecord, ProjectState } from "../packages/specmesh/src/model.ts";

function fixture(): ProjectState {
  const initial: ProjectState = {
    schemaVersion: 1, revision: 0, project: { id: "demo", name: "Planning", ownerId: "owner", teamId: "", demo: false, createdAt: "" },
    sources: [], stories: [], analysis: null, contracts: [], audit: [],
  };
  const state = importDocuments(initial, ["A", "B", "C", "D"].map(id => ({
    path: id + ".md", content: `# US-${id} — Story ${id}\nStory ID: US-${id}\n\n## Acceptance Criteria\n- Verify the result.`,
  })));
  state.analysis = { sourceHash: sourceHash(state), provider: "manual", dependencies: [], decisions: [], createdAt: "" };
  return state;
}

function edge(provider: string, consumer: string, type: DependencyRecord["type"], interfaceId = ""): DependencyRecord {
  return {
    id: provider + "-" + consumer, provider: "US-" + provider, consumer: "US-" + consumer, type, interfaceId,
    reason: "Fixture input", classification: "CONFIRMED", review: "CONFIRMED",
    evidence: [{ source: consumer + ".md", line: 1, quote: "# US-" + consumer }],
  };
}

test("planning separates provider implementation, consumer mock setup, independent stories and external inputs", () => {
  const s = fixture();
  s.analysis!.dependencies = [edge("A", "B", "API", "Stock"), edge("A", "D", "DATA", "Prices")];
  const unapproved = deliveryPlan(s);
  assert.equal(unapproved.stories.find(r => r.storyId === "US-B")!.lane, "coordinate");
  s.contracts.push({ id: "Stock", version: "1.2.0", providerStory: "US-A", sourceHash: sourceHash(s), status: "APPROVED",
    document: {}, hash: "fixture-pin", errors: [], reviewer: "reviewer", approvedAt: "today", rationale: "Fixture", origin: "manual" });
  s.stories[0].assignee = "Alex";
  s.stories[1].assignee = "alex";
  const plan = deliveryPlan(s);
  assert.deepEqual(plan, deliveryPlan(s, projectManifests(s)));
  assert.deepEqual(plan.counts, { start: 2, prepare: 1, coordinate: 1 });
  const [a, c, b, d] = plan.stories;
  assert.deepEqual([a.storyId, c.storyId, b.storyId, d.storyId], ["US-A", "US-C", "US-B", "US-D"]);
  assert.deepEqual(a.consumerIds, ["US-B", "US-D"]);
  assert.deepEqual(b.providerIds, ["US-A"]);
  assert.deepEqual(a.ownerConflicts, ["US-B"]);
  assert.deepEqual(b.ownerConflicts, ["US-A"]);
  assert.deepEqual(c.ownerConflicts, []);
  assert.match(b.actions.join(" "), /mock.*Stock@1\.2\.0/i);
  assert.match(d.actions.join(" "), /data input.*US-A.*A-D/i);
  assert.deepEqual(b.links.find(l => l.section === "contract"), { section: "contract", id: "Stock", version: "1.2.0" });
  s.contracts[0].sourceHash = "old";
  assert.equal(deliveryPlan(s).stories.find(r => r.storyId === "US-B")!.lane, "coordinate");
});

test("planning with missing or stale sources never offers independent starts or obsolete block lists", () => {
  const s = fixture();
  s.analysis!.dependencies = [edge("A", "B", "DATA")];
  s.analysis!.sourceHash = "stale";
  const stale = deliveryPlan(s);
  assert.equal(stale.analysisStatus, "stale");
  assert.equal(stale.counts.coordinate, 4);
  assert(stale.stories.every(row => !row.providerIds.length && row.links.length === 1 && row.links[0].section === "analysis"));
  s.analysis = null;
  assert.equal(deliveryPlan(s).analysisStatus, "missing");
  s.stories = [];
  assert.deepEqual(deliveryPlan(s).counts, { start: 0, prepare: 0, coordinate: 0 });
});

test("critical decisions on event interfaces block both ends and rejected edges drop out of the plan", () => {
  const s = fixture();
  const dependency = edge("A", "B", "EVENT", "Settled");
  dependency.review = "REVIEW_REQUIRED";
  s.analysis!.dependencies.push(dependency);
  s.analysis!.decisions.push({ id: "DEC-01", question: "Ordering?", critical: true,
    status: "OPEN", storyIds: [], interfaceIds: ["Settled"], reviewer: "", resolution: "", evidence: [] });
  const plan = deliveryPlan(s);
  for (const id of ["US-A", "US-B"]) {
    const row = plan.stories.find(r => r.storyId === id)!;
    assert.equal(row.lane, "coordinate");
    assert.match(row.actions.join(" "), /Review dependency A-B/);
    assert(row.links.some(l => l.section === "decision" && l.id === "DEC-01"));
  }
  dependency.review = "REJECTED";
  assert.equal(deliveryPlan(s).counts.start, 4);
});

test("overlapping directed cycles block every participant; downstream leaves remain distinct", () => {
  const s = fixture();
  s.analysis!.dependencies = [
    edge("A", "B", "BUSINESS"), edge("B", "A", "BUSINESS"),
    edge("A", "C", "BUSINESS"), edge("C", "B", "BUSINESS"),
    edge("B", "D", "BUSINESS"),
  ];
  const paths = cycles(s);
  assert.deepEqual([...new Set(paths.flat())].sort(), ["US-A", "US-B", "US-C"]);
  for (const path of paths) {
    assert.equal(path[0], path.at(-1));
    path.slice(1).forEach((next, i) =>
      assert(s.analysis!.dependencies.some(d => d.provider === path[i] && d.consumer === next)));
  }
  const result = deliveryPlan(s);
  assert.deepEqual(result.stories.filter(r => r.actions.some(a => a.includes("cycle"))).map(r => r.storyId),
    ["US-A", "US-B", "US-C"]);
});

test("project discovery reuses validated summaries, refreshes changed files, and checks current membership", async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "project-discovery-"));
  const previous = appConfig.dbPath;
  closeDbForTests();
  appConfig.dbPath = path.join(root, "workspace.sqlite");
  const app = Fastify();
  t.after(async () => {
    await app.close();
    closeDbForTests();
    appConfig.dbPath = previous;
    fs.rmSync(root, { recursive: true, force: true });
  });
  const db = getDb();
  const directory = path.join(root, "specmesh-projects");
  const store = () => new FileStore(path.join(directory, randomUUID()));
  const team = store(), personal = store(), damaged = store();
  team.init("Team", "lead", "team");
  personal.init("Personal", "lead");
  damaged.init("Recovered", "developer");
  const valid = fs.readFileSync(damaged.file());
  fs.writeFileSync(damaged.file(), "{");
  for (const id of ["lead", "developer"])
    db.prepare("INSERT INTO users VALUES (?,?,?,?,?,?)").run(id, id, id, "fixture", 0, "now");
  db.prepare("INSERT INTO teams VALUES (?,?,?)").run("team", "Our team", "now");
  const read = t.mock.method(FileStore.prototype, "read");
  app.decorateRequest("user", null);
  app.addHook("onRequest", async req => {
    (req as any).user = req.headers["x-user"] ? { id: req.headers["x-user"] } : null;
  });
  registerSpecMeshApi(app);
  const list = async (id: string) => {
    const response = await app.inject({ url: "/api/workspace/specmesh", headers: { "x-user": id } });
    assert.equal(response.statusCode, 200, response.body);
    return response.json();
  };
  assert.deepEqual(await list("developer"), []);
  assert.equal(read.mock.callCount(), 3);
  assert.deepEqual((await list("lead")).map((p: any) => p.name), ["Personal"]);
  db.prepare("INSERT INTO memberships VALUES (?,?,?)").run("team", "developer", "member");
  assert.deepEqual((await list("developer")).map((p: any) => p.name), ["Team"]);
  assert.equal(read.mock.callCount(), 3);

  const state = team.read();
  const updated = importDocuments(state, [{ path: "US-1.md", content: "# US-1 — List stock\nDocument stock data." }]);
  team.save(updated, state.revision, "lead", "import");
  const callsAfterWrite = read.mock.callCount();
  const [summary] = await list("developer");
  assert.equal(summary.stories, 1);
  assert.deepEqual(Object.keys(summary).sort(), ["createdAt", "demo", "id", "key", "name", "ownerId", "stories", "teamId"]);
  assert.equal(read.mock.callCount(), callsAfterWrite + 1);
  db.prepare("DELETE FROM memberships WHERE user_id=?").run("developer");
  assert.deepEqual(await list("developer"), []);
  assert.equal(read.mock.callCount(), callsAfterWrite + 1);

  fs.writeFileSync(damaged.file(), valid);
  assert.deepEqual((await list("developer")).map((p: any) => p.name), ["Recovered"]);
  fs.writeFileSync(damaged.file(), "[]");
  assert.deepEqual(await list("developer"), []);
  assert.equal(read.mock.callCount(), callsAfterWrite + 3);
});

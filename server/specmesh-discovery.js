import fs from "node:fs";
import path from "node:path";
import { FileStore } from "../packages/specmesh/src/store.ts";
import { allRows } from "./db.js";

// Store only list fields. Access is evaluated for the caller on every request.
export function createProjectDiscovery() {
  const cache = new Map();
  const capacity = 512;
  let previousBase;
  return function listProjects(directory, userId, log) {
    const base = path.resolve(directory);
    if (base !== previousBase) {
      cache.clear();
      previousBase = base;
    }
    let entries;
    try {
      entries = fs.readdirSync(base, { withFileTypes: true });
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      cache.clear();
      return [];
    }
    const projects = entries
      .filter(entry => entry.isDirectory() && /^[a-f0-9-]{36}$/.test(entry.name))
      .map(entry => path.join(base, entry.name));
    const present = new Set(projects);
    for (const project of cache.keys()) if (!present.has(project)) cache.delete(project);

    const teams = new Set(allRows("SELECT team_id FROM memberships WHERE user_id=?", [userId]).map(m => m.team_id));
    const result = [];
    for (const project of projects) {
      const key = path.basename(project);
      try {
        const file = path.join(project, ".specmesh", "state", "project.json");
        const stat = fs.lstatSync(file, { bigint: true });
        if (!stat.isFile()) {
          cache.delete(project);
          continue;
        }
        const fingerprint = [stat.dev, stat.ino, stat.size, stat.ctimeNs, stat.mtimeNs].join(":");
        let entry = cache.get(project);
        if (entry?.fingerprint !== fingerprint) {
          try {
            const registry = new FileStore(project).read();
            entry = { fingerprint, summary: { ...registry.project, key, stories: registry.stories.length } };
          } catch (error) {
            if (!(error instanceof SyntaxError) && error.name !== "ZodError") throw error;
            log.warn({ project: key }, "Could not load SpecMesh project");
            entry = { fingerprint, summary: null };
          }
          // Keep the hot prefix when the directory exceeds capacity. Evicting on
          // every miss would reparse every project during sequential polls.
          if (cache.has(project) || cache.size < capacity) cache.set(project, entry);
        }
        const summary = entry.summary;
        if (summary && (summary.teamId ? teams.has(summary.teamId) : summary.ownerId === userId))
          result.push(summary);
      } catch (error) {
        cache.delete(project);
        if (error.code !== "ENOENT") log.warn({ project: key }, "Could not load SpecMesh project");
      }
    }
    return result;
  };
}

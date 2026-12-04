export const taskKinds = ["feature", "debugging", "tests", "review", "refactoring", "learning", "other"];
export const reworkOptions = ["unrecorded", "none", "minor", "substantial"];
export const statusLabel = {
  working: "In progress",
  blocked: "Blocked",
  completed: "Completed",
  partial: "Partially completed",
  abandoned: "Abandoned",
};
export const taskStatuses = Object.keys(statusLabel);

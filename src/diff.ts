import { createTwoFilesPatch } from "diff";
import type { DiffOptions, ChangeEvent } from "./types.js";
import { readJSONL } from "./utils.js";

/**
 * Show the cumulative diff for a session, or for a specific file within it.
 * Reconstructs file states by replaying events sequentially.
 */
export function showDiff(sessionPath: string, options: DiffOptions): void {
  const events = readJSONL(sessionPath);
  if (events.length === 0) {
    throw new Error(`No events found in ${sessionPath}`);
  }

  const changeEvents = events.filter(
    (e): e is ChangeEvent => e.type === "change",
  );

  const fromSeq = options.from ?? 0;
  const toSeq = options.to ?? Infinity;
  const contextLines = options.unified ?? 3;

  // Track initial and final states per file
  const initialStates = new Map<string, string>();
  const currentStates = new Map<string, string>();
  // Track which files had their initial state captured before the range
  const initialsCaptured = new Set<string>();

  for (const event of changeEvents) {
    const filePath = event.path;

    if (options.file && filePath !== options.file) continue;

    if (event.seq <= fromSeq) {
      // Before our range — update the "initial" state by applying diffs
      // We approximate by tracking the latest content before range
      applyEvent(currentStates, event);
      initialStates.set(filePath, currentStates.get(filePath) ?? "");
      initialsCaptured.add(filePath);
      continue;
    }

    if (event.seq > toSeq) break;

    // Within our range — capture initial if we haven't yet
    if (!initialsCaptured.has(filePath)) {
      initialStates.set(filePath, currentStates.get(filePath) ?? "");
      initialsCaptured.add(filePath);
    }

    applyEvent(currentStates, event);
  }

  // Generate cumulative diffs
  const files = options.file
    ? [options.file]
    : [...new Set([...initialStates.keys(), ...currentStates.keys()])];

  let hasOutput = false;

  for (const file of files.sort()) {
    const initial = initialStates.get(file) ?? "";
    const final = currentStates.get(file) ?? "";

    if (initial === final) continue;

    const diff = createTwoFilesPatch(
      `a/${file}`,
      `b/${file}`,
      initial,
      final,
      "",
      "",
      { context: contextLines },
    );
    console.log(diff);
    hasOutput = true;
  }

  if (!hasOutput) {
    console.log("No differences found.");
  }
}

/**
 * Apply a change event to the state map.
 * For simplicity, we extract the new content from the diff when possible.
 * This is an approximation — full reconstruction would require patching.
 */
function applyEvent(
  states: Map<string, string>,
  event: ChangeEvent,
): void {
  if (event.event === "delete") {
    states.set(event.path, "");
    return;
  }

  if (event.diff === "[binary file]" || !event.diff) {
    return;
  }

  // Apply the unified diff to reconstruct the new content
  const oldContent = states.get(event.path) ?? "";
  const newContent = applyUnifiedDiff(oldContent, event.diff);
  states.set(event.path, newContent);
}

/**
 * Apply a unified diff to produce the new file content.
 * Parses the diff hunks and reconstructs the output.
 */
function applyUnifiedDiff(oldContent: string, diff: string): string {
  const lines = diff.split("\n");
  const oldLines = oldContent.split("\n");
  // Handle empty old content
  if (oldContent === "" && oldLines.length === 1 && oldLines[0] === "") {
    oldLines.length = 0;
  }

  const result: string[] = [];
  let oldIdx = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Parse hunk header: @@ -oldStart,oldCount +newStart,newCount @@
    const hunkMatch = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
    if (!hunkMatch) continue;

    const oldStart = parseInt(hunkMatch[1], 10) - 1; // 0-indexed
    const oldCount = hunkMatch[2] !== undefined ? parseInt(hunkMatch[2], 10) : 1;

    // Copy unchanged lines before this hunk
    while (oldIdx < oldStart && oldIdx < oldLines.length) {
      result.push(oldLines[oldIdx]);
      oldIdx++;
    }

    // Process hunk lines
    let oldConsumed = 0;
    for (let j = i + 1; j < lines.length; j++) {
      const hunkLine = lines[j];

      // Stop at next hunk or end of diff markers
      if (hunkLine.startsWith("@@") || hunkLine.startsWith("diff ") || hunkLine.startsWith("===")) break;
      if (hunkLine === "\\ No newline at end of file") continue;

      if (hunkLine.startsWith("+")) {
        result.push(hunkLine.slice(1));
      } else if (hunkLine.startsWith("-")) {
        oldConsumed++;
        oldIdx++;
      } else {
        // Context line (starts with space or is the line itself)
        result.push(hunkLine.startsWith(" ") ? hunkLine.slice(1) : hunkLine);
        oldConsumed++;
        oldIdx++;
      }

      if (oldConsumed >= oldCount && !lines[j + 1]?.startsWith("+")) break;
    }
  }

  // Copy remaining unchanged lines
  while (oldIdx < oldLines.length) {
    result.push(oldLines[oldIdx]);
    oldIdx++;
  }

  return result.join("\n");
}

import * as fs from "node:fs";
import * as path from "node:path";
import * as crypto from "node:crypto";
import chokidar from "chokidar";
import { createTwoFilesPatch } from "diff";
import type {
  RecordOptions,
  ChangeEvent,
  SessionStartEvent,
  SessionEndEvent,
  SessionSummary,
} from "./types.js";
import {
  DEFAULT_IGNORE,
  DEFAULT_MAX_FILE_SIZE,
  SESSIONS_DIR,
  sessionFileName,
  ensureDir,
  shouldIgnore,
  isBinaryFile,
  parseDiffStats,
} from "./utils.js";

/**
 * Start recording file changes in a directory.
 * Writes events as JSONL to the output file.
 * Returns a cleanup function (called on SIGINT).
 */
export async function startRecording(
  dir: string,
  options: RecordOptions,
): Promise<void> {
  const resolvedDir = path.resolve(dir);
  if (!fs.existsSync(resolvedDir)) {
    throw new Error(`Directory does not exist: ${resolvedDir}`);
  }

  const ignorePatterns = options.ignore ?? DEFAULT_IGNORE;
  const maxFileSize = options.maxFileSize ?? DEFAULT_MAX_FILE_SIZE;
  const sessionName = options.name ?? path.basename(resolvedDir);
  const sessionId = crypto.randomUUID();

  const outputPath =
    options.output ?? path.join(resolvedDir, SESSIONS_DIR, sessionFileName());
  ensureDir(path.dirname(outputPath));

  const outStream = fs.createWriteStream(outputPath, { flags: "a" });

  // In-memory file state for diffing
  const fileStates = new Map<string, string>();
  let seq = 0;
  const fileCounts = new Map<string, number>();
  let totalLinesAdded = 0;
  let totalLinesRemoved = 0;

  const startTime = new Date();

  // Write session start event
  const startEvent: SessionStartEvent = {
    type: "session-start",
    ts: startTime.toISOString(),
    name: sessionName,
    dir: resolvedDir,
    id: sessionId,
  };
  writeLine(outStream, startEvent);

  console.log(`Recording session "${sessionName}" in ${resolvedDir}`);
  console.log(`Output: ${outputPath}`);
  console.log(`Press Ctrl+C to stop recording.\n`);

  // Snapshot initial file states for tracked files
  await snapshotDirectory(resolvedDir, resolvedDir, fileStates, ignorePatterns, maxFileSize);

  // Set up file watcher
  const watcher = chokidar.watch(resolvedDir, {
    ignored: (filePath: string) => {
      const rel = path.relative(resolvedDir, filePath);
      if (!rel) return false; // Don't ignore the root
      return shouldIgnore(rel, ignorePatterns);
    },
    persistent: true,
    ignoreInitial: true,
    awaitWriteFinish: {
      stabilityThreshold: 100,
      pollInterval: 50,
    },
  });

  function handleChange(eventType: ChangeEvent["event"], filePath: string) {
    const rel = path.relative(resolvedDir, filePath);

    if (eventType === "create" || eventType === "modify") {
      let stat: fs.Stats;
      try {
        stat = fs.statSync(filePath);
      } catch {
        return; // File may have been deleted between event and read
      }

      if (stat.isDirectory()) return;
      if (stat.size > maxFileSize) return;
      if (isBinaryFile(filePath)) {
        // Record binary file change without diff
        const event: ChangeEvent = {
          type: "change",
          ts: new Date().toISOString(),
          event: eventType,
          path: rel,
          size: stat.size,
          diff: "[binary file]",
          seq: ++seq,
        };
        writeLine(outStream, event);
        fileCounts.set(rel, (fileCounts.get(rel) ?? 0) + 1);
        return;
      }

      let newContent: string;
      try {
        newContent = fs.readFileSync(filePath, "utf-8");
      } catch {
        return;
      }

      const oldContent = fileStates.get(rel) ?? "";
      const diff = createTwoFilesPatch(
        `a/${rel}`,
        `b/${rel}`,
        oldContent,
        newContent,
        "",
        "",
        { context: 3 },
      );

      // Skip if no actual changes
      if (oldContent === newContent) return;

      const stats = parseDiffStats(diff);
      totalLinesAdded += stats.added;
      totalLinesRemoved += stats.removed;

      const event: ChangeEvent = {
        type: "change",
        ts: new Date().toISOString(),
        event: eventType,
        path: rel,
        size: stat.size,
        diff,
        seq: ++seq,
      };
      writeLine(outStream, event);
      fileStates.set(rel, newContent);
      fileCounts.set(rel, (fileCounts.get(rel) ?? 0) + 1);

      console.log(
        `  [${event.seq}] ${eventType} ${rel} (+${stats.added}/-${stats.removed})`,
      );
    } else if (eventType === "delete") {
      const event: ChangeEvent = {
        type: "change",
        ts: new Date().toISOString(),
        event: "delete",
        path: rel,
        size: 0,
        diff: fileStates.has(rel)
          ? createTwoFilesPatch(
              `a/${rel}`,
              `b/${rel}`,
              fileStates.get(rel)!,
              "",
              "",
              "",
              { context: 3 },
            )
          : "",
        seq: ++seq,
      };
      writeLine(outStream, event);
      fileStates.delete(rel);
      fileCounts.set(rel, (fileCounts.get(rel) ?? 0) + 1);

      console.log(`  [${event.seq}] delete ${rel}`);
    }
  }

  watcher.on("add", (p) => handleChange("create", p));
  watcher.on("change", (p) => handleChange("modify", p));
  watcher.on("unlink", (p) => handleChange("delete", p));

  // Graceful shutdown
  return new Promise<void>((resolve) => {
    const shutdown = async () => {
      console.log("\n\nStopping recording...");
      await watcher.close();

      const endTime = new Date();
      const duration = Math.round(
        (endTime.getTime() - startTime.getTime()) / 1000,
      );

      const summary: SessionSummary = {
        files: Object.fromEntries(fileCounts),
        linesAdded: totalLinesAdded,
        linesRemoved: totalLinesRemoved,
      };

      const endEvent: SessionEndEvent = {
        type: "session-end",
        ts: endTime.toISOString(),
        duration,
        totalEvents: seq,
        filesModified: fileCounts.size,
        summary,
      };
      writeLine(outStream, endEvent);

      outStream.end(() => {
        console.log(`\nSession recorded: ${seq} events, ${fileCounts.size} files, ${duration}s`);
        console.log(`Saved to: ${outputPath}`);
        resolve();
      });
    };

    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  });
}

function writeLine(stream: fs.WriteStream, data: unknown): void {
  stream.write(JSON.stringify(data) + "\n");
}

/** Walk directory and read all tracked text files into state map */
async function snapshotDirectory(
  baseDir: string,
  currentDir: string,
  states: Map<string, string>,
  ignorePatterns: string[],
  maxFileSize: number,
): Promise<void> {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(currentDir, { withFileTypes: true });
  } catch {
    return; // Permission error or similar
  }

  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    const rel = path.relative(baseDir, fullPath);

    if (shouldIgnore(rel, ignorePatterns)) continue;

    if (entry.isDirectory()) {
      await snapshotDirectory(baseDir, fullPath, states, ignorePatterns, maxFileSize);
    } else if (entry.isFile()) {
      try {
        const stat = fs.statSync(fullPath);
        if (stat.size > maxFileSize) continue;
        if (isBinaryFile(fullPath)) continue;
        states.set(rel, fs.readFileSync(fullPath, "utf-8"));
      } catch {
        // Skip files we can't read
      }
    }
  }
}

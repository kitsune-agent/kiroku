import chalk from "chalk";
import * as fs from "node:fs";
import * as path from "node:path";
import type { RecordingEvent } from "./types.js";

/** Default glob patterns to ignore during recording */
export const DEFAULT_IGNORE = [
  "node_modules",
  ".git",
  ".kiroku",
  "__pycache__",
  "dist",
  "build",
];

/** Default max file size: 1MB */
export const DEFAULT_MAX_FILE_SIZE = 1_048_576;

/** Default session output directory relative to watched dir */
export const SESSIONS_DIR = ".kiroku/sessions";

/** Generate a session filename from current time */
export function sessionFileName(): string {
  const now = new Date();
  const pad = (n: number, len = 2) => String(n).padStart(len, "0");
  return [
    now.getFullYear(),
    "-",
    pad(now.getMonth() + 1),
    "-",
    pad(now.getDate()),
    "-",
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
    ".jsonl",
  ].join("");
}

/** Ensure a directory exists */
export function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}

/** Format duration in seconds to human-readable string */
export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins < 60) return `${mins}m ${secs}s`;
  const hours = Math.floor(mins / 60);
  const remainMins = mins % 60;
  return `${hours}h ${remainMins}m ${secs}s`;
}

/** Color-code event types for terminal output */
export function colorEvent(event: string): string {
  switch (event) {
    case "create":
      return chalk.green(event);
    case "modify":
      return chalk.yellow(event);
    case "delete":
      return chalk.red(event);
    case "rename":
      return chalk.cyan(event);
    default:
      return event;
  }
}

/** Format a timestamp for display */
export function formatTimestamp(ts: string): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** Read a JSONL file and parse each line into events */
export function readJSONL(filePath: string): RecordingEvent[] {
  const content = fs.readFileSync(filePath, "utf-8").trim();
  if (!content) return [];
  return content.split("\n").map((line) => JSON.parse(line) as RecordingEvent);
}

/** Check if a path matches any of the ignore patterns (simple substring match) */
export function shouldIgnore(
  filePath: string,
  ignorePatterns: string[],
): boolean {
  const parts = filePath.split(path.sep);
  return ignorePatterns.some((pattern) => parts.includes(pattern));
}

/** Check if a file is likely binary by reading first bytes */
export function isBinaryFile(filePath: string): boolean {
  try {
    const fd = fs.openSync(filePath, "r");
    const buf = Buffer.alloc(512);
    const bytesRead = fs.readSync(fd, buf, 0, 512, 0);
    fs.closeSync(fd);
    for (let i = 0; i < bytesRead; i++) {
      // Null bytes strongly indicate binary
      if (buf[i] === 0) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** Parse diff stats: count lines added/removed from a unified diff string */
export function parseDiffStats(diff: string): {
  added: number;
  removed: number;
} {
  let added = 0;
  let removed = 0;
  for (const line of diff.split("\n")) {
    if (line.startsWith("+") && !line.startsWith("+++")) added++;
    if (line.startsWith("-") && !line.startsWith("---")) removed++;
  }
  return { added, removed };
}

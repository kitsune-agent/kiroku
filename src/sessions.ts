import * as fs from "node:fs";
import * as path from "node:path";
import chalk from "chalk";
import type { SessionInfo } from "./types.js";
import { SESSIONS_DIR, readJSONL, formatDuration } from "./utils.js";

/** List recorded sessions in a directory */
export function listSessions(
  dir: string,
  options: { limit?: number; json?: boolean },
): void {
  const resolvedDir = path.resolve(dir);
  const sessionsDir = path.join(resolvedDir, SESSIONS_DIR);

  if (!fs.existsSync(sessionsDir)) {
    console.log("No sessions found.");
    return;
  }

  let files = fs
    .readdirSync(sessionsDir)
    .filter((f) => f.endsWith(".jsonl"))
    .sort()
    .reverse(); // Most recent first

  if (options.limit) {
    files = files.slice(0, options.limit);
  }

  if (files.length === 0) {
    console.log("No sessions found.");
    return;
  }

  const sessions: SessionInfo[] = [];

  for (const file of files) {
    const filePath = path.join(sessionsDir, file);
    try {
      const events = readJSONL(filePath);
      const start = events.find((e) => e.type === "session-start");
      const end = events.find((e) => e.type === "session-end");

      const info: SessionInfo = {
        id: start?.type === "session-start" ? start.id : "unknown",
        name: start?.type === "session-start" ? start.name : file,
        path: filePath,
        startTime: start?.ts ?? "unknown",
        endTime: end?.ts,
        duration: end?.type === "session-end" ? end.duration : undefined,
        totalEvents: end?.type === "session-end" ? end.totalEvents : undefined,
        filesModified:
          end?.type === "session-end" ? end.filesModified : undefined,
      };
      sessions.push(info);
    } catch {
      // Skip corrupt session files
    }
  }

  if (options.json) {
    console.log(JSON.stringify(sessions, null, 2));
    return;
  }

  console.log(chalk.bold(`Sessions in ${resolvedDir}\n`));

  for (const session of sessions) {
    const duration = session.duration
      ? formatDuration(session.duration)
      : "incomplete";
    const events = session.totalEvents ?? "?";
    const files = session.filesModified ?? "?";

    console.log(
      `  ${chalk.bold(session.name)} ${chalk.dim(`(${session.startTime})`)}`,
    );
    console.log(
      `    ${duration} | ${events} events | ${files} files`,
    );
    console.log(chalk.dim(`    ${session.path}`));
    console.log();
  }
}

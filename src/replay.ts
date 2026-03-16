import chalk from "chalk";
import * as path from "node:path";
import type { ReplayOptions, ChangeEvent, RecordingEvent } from "./types.js";
import { readJSONL, colorEvent, formatTimestamp, formatDuration } from "./utils.js";

/** Replay a recorded session to the terminal */
export async function replaySession(
  sessionPath: string,
  options: ReplayOptions,
): Promise<void> {
  const events = readJSONL(sessionPath);
  if (events.length === 0) {
    throw new Error(`No events found in ${sessionPath}`);
  }

  if (options.stats) {
    // Delegate to stats display — import lazily to avoid circular deps
    const { showStats } = await import("./stats.js");
    showStats(sessionPath);
    return;
  }

  const format = options.format ?? "timeline";
  const speed = options.speed ?? 1;
  const filter = options.filter;

  const changeEvents = events.filter(
    (e): e is ChangeEvent =>
      e.type === "change" &&
      (!filter || matchGlob(e.path, filter)),
  );

  switch (format) {
    case "json":
      replayJSON(changeEvents);
      break;
    case "markdown":
      replayMarkdown(events, changeEvents);
      break;
    case "timeline":
    default:
      await replayTimeline(events, changeEvents, speed);
      break;
  }
}

function replayJSON(events: ChangeEvent[]): void {
  console.log(JSON.stringify(events, null, 2));
}

function replayMarkdown(
  allEvents: RecordingEvent[],
  changeEvents: ChangeEvent[],
): void {
  const start = allEvents.find((e) => e.type === "session-start");
  const end = allEvents.find((e) => e.type === "session-end");

  console.log(`# Session: ${start?.type === "session-start" ? start.name : "unknown"}`);
  console.log();
  if (start) console.log(`**Started:** ${start.ts}`);
  if (end && end.type === "session-end") {
    console.log(`**Duration:** ${formatDuration(end.duration)}`);
    console.log(`**Events:** ${end.totalEvents}`);
    console.log(`**Files:** ${end.filesModified}`);
  }
  console.log();
  console.log("## Timeline");
  console.log();

  for (const event of changeEvents) {
    console.log(`### ${formatTimestamp(event.ts)} — \`${event.path}\` (${event.event})`);
    if (event.diff && event.diff !== "[binary file]") {
      console.log();
      console.log("```diff");
      // Show abbreviated diff (first 20 lines)
      const lines = event.diff.split("\n");
      const display = lines.slice(0, 20);
      console.log(display.join("\n"));
      if (lines.length > 20) {
        console.log(`... (${lines.length - 20} more lines)`);
      }
      console.log("```");
    }
    console.log();
  }
}

async function replayTimeline(
  allEvents: RecordingEvent[],
  changeEvents: ChangeEvent[],
  speed: number,
): Promise<void> {
  const start = allEvents.find((e) => e.type === "session-start");
  const end = allEvents.find((e) => e.type === "session-end");

  if (start && start.type === "session-start") {
    console.log(
      chalk.bold(`Session: ${start.name}`) +
        chalk.dim(` (${start.dir})`),
    );
    console.log(chalk.dim(`Started: ${start.ts}`));
    console.log();
  }

  let prevTs: number | null = null;

  for (const event of changeEvents) {
    const eventTs = new Date(event.ts).getTime();

    // Insert delay proportional to original timestamps
    if (speed > 0 && prevTs !== null) {
      const delay = (eventTs - prevTs) / speed;
      if (delay > 0) {
        await sleep(Math.min(delay, 2000)); // Cap at 2s to keep replay snappy
      }
    }
    prevTs = eventTs;

    const time = chalk.dim(formatTimestamp(event.ts));
    const seq = chalk.dim(`[${event.seq}]`);
    const eventColor = colorEvent(event.event);
    const filePath = chalk.bold(event.path);

    console.log(`${time} ${seq} ${eventColor} ${filePath}`);

    // Show abbreviated diff
    if (event.diff && event.diff !== "[binary file]") {
      const lines = event.diff.split("\n");
      for (const line of lines.slice(0, 15)) {
        if (line.startsWith("+") && !line.startsWith("+++")) {
          console.log(chalk.green(`  ${line}`));
        } else if (line.startsWith("-") && !line.startsWith("---")) {
          console.log(chalk.red(`  ${line}`));
        } else if (line.startsWith("@@")) {
          console.log(chalk.cyan(`  ${line}`));
        }
      }
      if (lines.length > 15) {
        console.log(chalk.dim(`  ... (${lines.length - 15} more lines)`));
      }
    } else if (event.diff === "[binary file]") {
      console.log(chalk.dim("  [binary file]"));
    }
    console.log();
  }

  if (end && end.type === "session-end") {
    console.log(chalk.dim("─".repeat(50)));
    console.log(
      chalk.bold("Session complete: ") +
        `${end.totalEvents} events, ${end.filesModified} files, ${formatDuration(end.duration)}`,
    );
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Simple glob matching — supports * wildcards */
function matchGlob(filePath: string, pattern: string): boolean {
  // Convert glob to regex: * -> [^/]*, ** -> .*
  const regexStr = pattern
    .replace(/\*\*/g, "<<<GLOBSTAR>>>")
    .replace(/\*/g, "[^/]*")
    .replace(/<<<GLOBSTAR>>>/g, ".*")
    .replace(/\?/g, ".");
  return new RegExp(`^${regexStr}$`).test(filePath) ||
    new RegExp(`^${regexStr}$`).test(path.basename(filePath));
}

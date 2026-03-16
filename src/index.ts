#!/usr/bin/env node

import { Command } from "commander";
import { startRecording } from "./record.js";
import { replaySession } from "./replay.js";
import { showDiff } from "./diff.js";
import { showStats } from "./stats.js";
import { listSessions } from "./sessions.js";

const program = new Command();

program
  .name("kiroku")
  .description("Black box flight recorder for coding agent sessions (記録)")
  .version("0.1.0");

program
  .command("record")
  .description("Start recording file changes in a directory")
  .argument("[dir]", "Directory to watch", ".")
  .option("-o, --output <path>", "Output file path")
  .option("--ignore <patterns...>", "Glob patterns to ignore")
  .option("--name <name>", "Session name")
  .option(
    "--max-file-size <bytes>",
    "Skip files larger than this",
    parseInt,
  )
  .action(async (dir: string, opts) => {
    try {
      await startRecording(dir, {
        output: opts.output,
        ignore: opts.ignore,
        name: opts.name,
        maxFileSize: opts.maxFileSize,
      });
    } catch (err: unknown) {
      console.error(`Error: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    }
  });

program
  .command("replay")
  .description("Replay a recorded session")
  .argument("<session>", "Path to session JSONL file")
  .option("--speed <n>", "Playback speed multiplier (0 for instant)", parseFloat, 1)
  .option("--filter <glob>", "Only show changes matching pattern")
  .option("--format <format>", "Output format: timeline, json, markdown", "timeline")
  .option("--stats", "Show summary statistics")
  .action(async (session: string, opts) => {
    try {
      await replaySession(session, {
        speed: opts.speed,
        filter: opts.filter,
        format: opts.format,
        stats: opts.stats,
      });
    } catch (err: unknown) {
      console.error(`Error: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    }
  });

program
  .command("diff")
  .description("Show cumulative diff for a session")
  .argument("<session>", "Path to session JSONL file")
  .option("--file <path>", "Show diff for a specific file")
  .option("--from <event-id>", "Start from this event sequence number", parseInt)
  .option("--to <event-id>", "End at this event sequence number", parseInt)
  .option("--unified <n>", "Context lines", parseInt, 3)
  .action((session: string, opts) => {
    try {
      showDiff(session, {
        file: opts.file,
        from: opts.from,
        to: opts.to,
        unified: opts.unified,
      });
    } catch (err: unknown) {
      console.error(`Error: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    }
  });

program
  .command("stats")
  .description("Show detailed session statistics")
  .argument("<session>", "Path to session JSONL file")
  .action((session: string) => {
    try {
      showStats(session);
    } catch (err: unknown) {
      console.error(`Error: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    }
  });

program
  .command("sessions")
  .description("List recorded sessions")
  .argument("[dir]", "Directory to search", ".")
  .option("--limit <n>", "Number of sessions to show", parseInt)
  .option("--json", "Output as JSON")
  .action((dir: string, opts) => {
    try {
      listSessions(dir, { limit: opts.limit, json: opts.json });
    } catch (err: unknown) {
      console.error(`Error: ${err instanceof Error ? err.message : err}`);
      process.exit(1);
    }
  });

program.parse();

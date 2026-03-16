import chalk from "chalk";
import type { ChangeEvent } from "./types.js";
import { readJSONL, formatDuration, parseDiffStats } from "./utils.js";

/** Show detailed statistics about a recorded session */
export function showStats(sessionPath: string): void {
  const events = readJSONL(sessionPath);
  if (events.length === 0) {
    throw new Error(`No events found in ${sessionPath}`);
  }

  const start = events.find((e) => e.type === "session-start");
  const end = events.find((e) => e.type === "session-end");
  const changes = events.filter(
    (e): e is ChangeEvent => e.type === "change",
  );

  // Basic info
  if (start && start.type === "session-start") {
    console.log(chalk.bold(`Session: ${start.name}`));
    console.log(chalk.dim(`ID: ${start.id}`));
    console.log(chalk.dim(`Directory: ${start.dir}`));
    console.log();
  }

  // Duration
  if (end && end.type === "session-end") {
    console.log(`Duration:       ${formatDuration(end.duration)}`);
    console.log(`Total events:   ${end.totalEvents}`);
    console.log(`Files modified: ${end.filesModified}`);
  } else {
    // Compute from events if no end event
    const timestamps = changes.map((e) => new Date(e.ts).getTime());
    if (timestamps.length > 0) {
      const duration = Math.round(
        (Math.max(...timestamps) - Math.min(...timestamps)) / 1000,
      );
      console.log(`Duration:       ~${formatDuration(duration)} (session not cleanly closed)`);
    }
    console.log(`Total events:   ${changes.length}`);
    const uniqueFiles = new Set(changes.map((e) => e.path));
    console.log(`Files modified: ${uniqueFiles.size}`);
  }

  // Lines added/removed
  let totalAdded = 0;
  let totalRemoved = 0;
  for (const event of changes) {
    if (event.diff && event.diff !== "[binary file]") {
      const stats = parseDiffStats(event.diff);
      totalAdded += stats.added;
      totalRemoved += stats.removed;
    }
  }
  console.log(`Lines added:    ${chalk.green(`+${totalAdded}`)}`);
  console.log(`Lines removed:  ${chalk.red(`-${totalRemoved}`)}`);
  console.log();

  // Hotspots — files changed most frequently
  const fileCounts = new Map<string, number>();
  for (const event of changes) {
    fileCounts.set(event.path, (fileCounts.get(event.path) ?? 0) + 1);
  }
  const sorted = [...fileCounts.entries()].sort((a, b) => b[1] - a[1]);

  console.log(chalk.bold("Hotspots (most frequently changed files):"));
  const maxShow = Math.min(sorted.length, 15);
  const maxCount = sorted[0]?.[1] ?? 1;
  for (let i = 0; i < maxShow; i++) {
    const [file, count] = sorted[i];
    const barLen = Math.round((count / maxCount) * 30);
    const bar = "█".repeat(barLen) + "░".repeat(30 - barLen);
    const countStr = String(count).padStart(4);
    // Highlight files changed 5+ times as potential thrashing
    const label =
      count >= 5
        ? chalk.red(`${countStr} ${bar} ${file}`)
        : `${countStr} ${bar} ${file}`;
    console.log(`  ${label}`);
  }
  console.log();

  // Activity histogram — bucket events into 1-minute intervals
  console.log(chalk.bold("Activity timeline (events per minute):"));
  if (changes.length > 0) {
    const timestamps = changes.map((e) => new Date(e.ts).getTime());
    const minTs = Math.min(...timestamps);
    const maxTs = Math.max(...timestamps);
    const bucketSize = 60_000; // 1 minute
    const numBuckets = Math.max(1, Math.ceil((maxTs - minTs) / bucketSize) + 1);

    // Cap buckets to avoid excessive output
    const cappedBuckets = Math.min(numBuckets, 60);
    const actualBucketSize =
      numBuckets > 60
        ? (maxTs - minTs) / cappedBuckets
        : bucketSize;

    const buckets = new Array<number>(cappedBuckets).fill(0);
    for (const ts of timestamps) {
      const bucket = Math.min(
        Math.floor((ts - minTs) / actualBucketSize),
        cappedBuckets - 1,
      );
      buckets[bucket]++;
    }

    const maxBucket = Math.max(...buckets);
    for (let i = 0; i < cappedBuckets; i++) {
      const count = buckets[i];
      if (count === 0 && i > 0 && i < cappedBuckets - 1) continue; // Skip empty middle buckets
      const barLen = maxBucket > 0 ? Math.round((count / maxBucket) * 40) : 0;
      const bar = "▓".repeat(barLen);
      const time = new Date(minTs + i * actualBucketSize);
      const timeStr = `${String(time.getHours()).padStart(2, "0")}:${String(time.getMinutes()).padStart(2, "0")}`;
      console.log(`  ${timeStr} ${bar} ${count}`);
    }
  }
  console.log();

  // Event type breakdown
  const eventTypes = new Map<string, number>();
  for (const event of changes) {
    eventTypes.set(event.event, (eventTypes.get(event.event) ?? 0) + 1);
  }
  console.log(chalk.bold("Event breakdown:"));
  for (const [type, count] of eventTypes) {
    console.log(`  ${type}: ${count}`);
  }
}

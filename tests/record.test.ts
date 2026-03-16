import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { startRecording } from "../src/record.js";
import type { RecordingEvent, SessionStartEvent, ChangeEvent, SessionEndEvent } from "../src/types.js";

function readEvents(filePath: string): RecordingEvent[] {
  return fs
    .readFileSync(filePath, "utf-8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
}

describe("record", () => {
  let tmpDir: string;
  let outputPath: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kiroku-test-"));
    outputPath = path.join(tmpDir, "test-session.jsonl");
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("should throw if directory does not exist", async () => {
    await expect(
      startRecording("/nonexistent/path", { output: outputPath }),
    ).rejects.toThrow("Directory does not exist");
  });

  it("should record session start and end events", async () => {
    // Start recording in background and stop quickly via SIGINT
    const recordPromise = startRecording(tmpDir, {
      output: outputPath,
      name: "test-session",
    });

    // Give watcher time to initialize, then trigger stop
    await sleep(300);
    process.emit("SIGINT", "SIGINT");

    await recordPromise;

    const events = readEvents(outputPath);
    expect(events.length).toBeGreaterThanOrEqual(2);

    const startEvent = events[0] as SessionStartEvent;
    expect(startEvent.type).toBe("session-start");
    expect(startEvent.name).toBe("test-session");
    expect(startEvent.dir).toBe(tmpDir);
    expect(startEvent.id).toBeTruthy();

    const endEvent = events[events.length - 1] as SessionEndEvent;
    expect(endEvent.type).toBe("session-end");
    expect(endEvent.duration).toBeGreaterThanOrEqual(0);
    expect(endEvent.totalEvents).toBeGreaterThanOrEqual(0);
  });

  it("should record file creation events", async () => {
    const recordPromise = startRecording(tmpDir, {
      output: outputPath,
      name: "create-test",
    });

    await sleep(500);

    // Create a file
    fs.writeFileSync(path.join(tmpDir, "hello.txt"), "Hello, world!\n");

    await sleep(500);
    process.emit("SIGINT", "SIGINT");

    await recordPromise;

    const events = readEvents(outputPath);
    const changes = events.filter(
      (e): e is ChangeEvent => e.type === "change",
    );

    expect(changes.length).toBeGreaterThanOrEqual(1);
    const createEvent = changes.find((e) => e.path === "hello.txt");
    expect(createEvent).toBeTruthy();
    expect(createEvent!.event).toBe("create");
    expect(createEvent!.diff).toContain("+Hello, world!");
    expect(createEvent!.seq).toBeGreaterThan(0);
  });

  it("should record file modification events", async () => {
    // Create file before recording starts
    const filePath = path.join(tmpDir, "existing.txt");
    fs.writeFileSync(filePath, "original content\n");

    const recordPromise = startRecording(tmpDir, {
      output: outputPath,
      name: "modify-test",
    });

    await sleep(500);

    // Modify the file
    fs.writeFileSync(filePath, "modified content\n");

    await sleep(500);
    process.emit("SIGINT", "SIGINT");

    await recordPromise;

    const events = readEvents(outputPath);
    const changes = events.filter(
      (e): e is ChangeEvent => e.type === "change",
    );

    const modifyEvent = changes.find(
      (e) => e.path === "existing.txt" && e.event === "modify",
    );
    expect(modifyEvent).toBeTruthy();
    expect(modifyEvent!.diff).toContain("-original content");
    expect(modifyEvent!.diff).toContain("+modified content");
  });

  it("should record file deletion events", async () => {
    const filePath = path.join(tmpDir, "to-delete.txt");
    fs.writeFileSync(filePath, "delete me\n");

    const recordPromise = startRecording(tmpDir, {
      output: outputPath,
      name: "delete-test",
    });

    await sleep(500);

    // Delete the file
    fs.unlinkSync(filePath);

    await sleep(500);
    process.emit("SIGINT", "SIGINT");

    await recordPromise;

    const events = readEvents(outputPath);
    const changes = events.filter(
      (e): e is ChangeEvent => e.type === "change",
    );

    const deleteEvent = changes.find(
      (e) => e.path === "to-delete.txt" && e.event === "delete",
    );
    expect(deleteEvent).toBeTruthy();
  });

  it("should ignore specified patterns", async () => {
    const ignoredDir = path.join(tmpDir, "node_modules");
    fs.mkdirSync(ignoredDir);

    const recordPromise = startRecording(tmpDir, {
      output: outputPath,
      name: "ignore-test",
    });

    await sleep(500);

    // Write to an ignored path
    fs.writeFileSync(path.join(ignoredDir, "pkg.json"), "{}");
    // Write to a tracked path
    fs.writeFileSync(path.join(tmpDir, "tracked.txt"), "tracked\n");

    await sleep(500);
    process.emit("SIGINT", "SIGINT");

    await recordPromise;

    const events = readEvents(outputPath);
    const changes = events.filter(
      (e): e is ChangeEvent => e.type === "change",
    );

    const ignoredChange = changes.find((e) =>
      e.path.includes("node_modules"),
    );
    expect(ignoredChange).toBeUndefined();

    const trackedChange = changes.find((e) => e.path === "tracked.txt");
    expect(trackedChange).toBeTruthy();
  });

  it("should skip large files", async () => {
    const recordPromise = startRecording(tmpDir, {
      output: outputPath,
      name: "size-test",
      maxFileSize: 100, // Very small limit
    });

    await sleep(500);

    // Write a file larger than the limit
    fs.writeFileSync(path.join(tmpDir, "large.txt"), "x".repeat(200));
    // Write a small file
    fs.writeFileSync(path.join(tmpDir, "small.txt"), "small\n");

    await sleep(500);
    process.emit("SIGINT", "SIGINT");

    await recordPromise;

    const events = readEvents(outputPath);
    const changes = events.filter(
      (e): e is ChangeEvent => e.type === "change",
    );

    const largeChange = changes.find((e) => e.path === "large.txt");
    expect(largeChange).toBeUndefined();

    const smallChange = changes.find((e) => e.path === "small.txt");
    expect(smallChange).toBeTruthy();
  });
});

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

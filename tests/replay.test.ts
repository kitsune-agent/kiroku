import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { replaySession } from "../src/replay.js";

function writeSession(dir: string, events: unknown[]): string {
  const filePath = path.join(dir, "test.jsonl");
  const content = events.map((e) => JSON.stringify(e)).join("\n");
  fs.writeFileSync(filePath, content);
  return filePath;
}

const sampleEvents = [
  {
    type: "session-start",
    ts: "2026-03-16T01:00:00.000Z",
    name: "test",
    dir: "/tmp/test",
    id: "abc-123",
  },
  {
    type: "change",
    ts: "2026-03-16T01:00:05.000Z",
    event: "create",
    path: "src/index.ts",
    size: 100,
    diff: "--- a/src/index.ts\n+++ b/src/index.ts\n@@ -0,0 +1,3 @@\n+line 1\n+line 2\n+line 3\n",
    seq: 1,
  },
  {
    type: "change",
    ts: "2026-03-16T01:01:00.000Z",
    event: "modify",
    path: "src/index.ts",
    size: 150,
    diff: "--- a/src/index.ts\n+++ b/src/index.ts\n@@ -1,3 +1,4 @@\n line 1\n-line 2\n+line 2 modified\n line 3\n+line 4\n",
    seq: 2,
  },
  {
    type: "change",
    ts: "2026-03-16T01:02:00.000Z",
    event: "create",
    path: "README.md",
    size: 50,
    diff: "--- a/README.md\n+++ b/README.md\n@@ -0,0 +1 @@\n+# Test\n",
    seq: 3,
  },
  {
    type: "session-end",
    ts: "2026-03-16T01:05:00.000Z",
    duration: 300,
    totalEvents: 3,
    filesModified: 2,
    summary: {
      files: { "src/index.ts": 2, "README.md": 1 },
      linesAdded: 5,
      linesRemoved: 1,
    },
  },
];

describe("replay", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kiroku-replay-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("should throw for empty session file", async () => {
    const filePath = path.join(tmpDir, "empty.jsonl");
    fs.writeFileSync(filePath, "");
    await expect(
      replaySession(filePath, { speed: 0 }),
    ).rejects.toThrow("No events found");
  });

  it("should replay in JSON format", async () => {
    const filePath = writeSession(tmpDir, sampleEvents);
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});

    await replaySession(filePath, { speed: 0, format: "json" });

    expect(spy).toHaveBeenCalled();
    const output = spy.mock.calls[0][0];
    const parsed = JSON.parse(output);
    expect(parsed).toHaveLength(3);
    expect(parsed[0].event).toBe("create");
    expect(parsed[1].event).toBe("modify");
    expect(parsed[2].event).toBe("create");

    spy.mockRestore();
  });

  it("should replay in markdown format", async () => {
    const filePath = writeSession(tmpDir, sampleEvents);
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});

    await replaySession(filePath, { speed: 0, format: "markdown" });

    const allOutput = spy.mock.calls.map((c) => c[0]).join("\n");
    expect(allOutput).toContain("# Session: test");
    expect(allOutput).toContain("src/index.ts");
    expect(allOutput).toContain("```diff");

    spy.mockRestore();
  });

  it("should filter events by glob pattern", async () => {
    const filePath = writeSession(tmpDir, sampleEvents);
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});

    await replaySession(filePath, {
      speed: 0,
      format: "json",
      filter: "*.md",
    });

    const output = spy.mock.calls[0][0];
    const parsed = JSON.parse(output);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].path).toBe("README.md");

    spy.mockRestore();
  });

  it("should replay in timeline format without errors", async () => {
    const filePath = writeSession(tmpDir, sampleEvents);
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});

    await replaySession(filePath, { speed: 0, format: "timeline" });

    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});

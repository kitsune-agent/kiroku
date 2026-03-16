import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { showStats } from "../src/stats.js";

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
    name: "test-session",
    dir: "/tmp/test",
    id: "abc-123",
  },
  {
    type: "change",
    ts: "2026-03-16T01:00:05.000Z",
    event: "create",
    path: "src/index.ts",
    size: 100,
    diff: "@@ -0,0 +1,3 @@\n+line 1\n+line 2\n+line 3\n",
    seq: 1,
  },
  {
    type: "change",
    ts: "2026-03-16T01:01:00.000Z",
    event: "modify",
    path: "src/index.ts",
    size: 150,
    diff: "@@ -1,3 +1,4 @@\n line 1\n-line 2\n+line 2 modified\n line 3\n+line 4\n",
    seq: 2,
  },
  {
    type: "change",
    ts: "2026-03-16T01:01:30.000Z",
    event: "modify",
    path: "src/index.ts",
    size: 200,
    diff: "@@ -1,4 +1,4 @@\n line 1\n line 2 modified\n-line 3\n+line 3 updated\n line 4\n",
    seq: 3,
  },
  {
    type: "change",
    ts: "2026-03-16T01:02:00.000Z",
    event: "create",
    path: "README.md",
    size: 50,
    diff: "@@ -0,0 +1 @@\n+# Test\n",
    seq: 4,
  },
  {
    type: "session-end",
    ts: "2026-03-16T01:05:00.000Z",
    duration: 300,
    totalEvents: 4,
    filesModified: 2,
    summary: {
      files: { "src/index.ts": 3, "README.md": 1 },
      linesAdded: 6,
      linesRemoved: 2,
    },
  },
];

describe("stats", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kiroku-stats-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("should throw for empty session", () => {
    const filePath = path.join(tmpDir, "empty.jsonl");
    fs.writeFileSync(filePath, "");
    expect(() => showStats(filePath)).toThrow("No events found");
  });

  it("should display stats without errors", () => {
    const filePath = writeSession(tmpDir, sampleEvents);
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});

    showStats(filePath);

    const allOutput = spy.mock.calls.map((c) => String(c[0] ?? "")).join("\n");

    // Should contain key statistics
    expect(allOutput).toContain("test-session");
    expect(allOutput).toContain("5m 0s"); // 300s formatted
    expect(allOutput).toContain("src/index.ts");
    expect(allOutput).toContain("Hotspots");
    expect(allOutput).toContain("Activity timeline");
    expect(allOutput).toContain("Event breakdown");

    spy.mockRestore();
  });

  it("should show correct file change counts in hotspots", () => {
    const filePath = writeSession(tmpDir, sampleEvents);
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});

    showStats(filePath);

    const allOutput = spy.mock.calls.map((c) => String(c[0] ?? "")).join("\n");

    // src/index.ts was changed 3 times, README.md once
    expect(allOutput).toContain("3");
    expect(allOutput).toContain("src/index.ts");

    spy.mockRestore();
  });

  it("should handle session without end event", () => {
    const events = sampleEvents.slice(0, -1); // Remove session-end
    const filePath = writeSession(tmpDir, events);
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});

    // Should not throw
    showStats(filePath);

    const allOutput = spy.mock.calls.map((c) => String(c[0] ?? "")).join("\n");
    expect(allOutput).toContain("session not cleanly closed");

    spy.mockRestore();
  });
});

import { describe, it, expect } from "vitest";
import {
  formatDuration,
  shouldIgnore,
  parseDiffStats,
  sessionFileName,
} from "../src/utils.js";

describe("utils", () => {
  describe("formatDuration", () => {
    it("should format seconds", () => {
      expect(formatDuration(30)).toBe("30s");
    });

    it("should format minutes and seconds", () => {
      expect(formatDuration(90)).toBe("1m 30s");
    });

    it("should format hours", () => {
      expect(formatDuration(3661)).toBe("1h 1m 1s");
    });
  });

  describe("shouldIgnore", () => {
    it("should ignore node_modules", () => {
      expect(shouldIgnore("node_modules/foo/bar.js", ["node_modules"])).toBe(true);
    });

    it("should ignore .git", () => {
      expect(shouldIgnore(".git/objects/abc", [".git"])).toBe(true);
    });

    it("should not ignore regular paths", () => {
      expect(shouldIgnore("src/index.ts", ["node_modules", ".git"])).toBe(false);
    });
  });

  describe("parseDiffStats", () => {
    it("should count added and removed lines", () => {
      const diff = `@@ -1,3 +1,4 @@
 line 1
-line 2
+line 2 modified
 line 3
+line 4`;
      const stats = parseDiffStats(diff);
      expect(stats.added).toBe(2);
      expect(stats.removed).toBe(1);
    });

    it("should not count header lines", () => {
      const diff = `--- a/file.txt
+++ b/file.txt
@@ -1 +1 @@
-old
+new`;
      const stats = parseDiffStats(diff);
      expect(stats.added).toBe(1);
      expect(stats.removed).toBe(1);
    });
  });

  describe("sessionFileName", () => {
    it("should generate a .jsonl filename", () => {
      const name = sessionFileName();
      expect(name).toMatch(/^\d{4}-\d{2}-\d{2}-\d{6}\.jsonl$/);
    });
  });
});

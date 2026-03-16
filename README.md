# kiroku (記録)

**Black box flight recorder for coding agent sessions.**

Your coding agent works through the night. You wake up to 47 changed files. *What happened? In what order? Why was this file touched 12 times?*

kiroku watches a directory during an agent session and records every file modification into a structured timeline. When a session goes wrong (or right), replay exactly what happened, in what order, with full diffs.

> Part of the [kitsune-agent](https://github.com/kitsune-agent) deterministic tools collection. **AI-free** — no LLM calls, no API keys, no network requests.

## Install

```sh
npm install -g kiroku
```

Or run directly:

```sh
npx kiroku record .
```

## Quick Start

```sh
# Start recording in the current directory
kiroku record .

# ... agent does its work ...
# Press Ctrl+C to stop

# Replay what happened
kiroku replay .kiroku/sessions/2026-03-16-013000.jsonl --speed 0

# See which files were thrashed
kiroku stats .kiroku/sessions/2026-03-16-013000.jsonl

# Get cumulative diff
kiroku diff .kiroku/sessions/2026-03-16-013000.jsonl
```

## Commands

### `kiroku record [dir]`

Start recording file changes. Watches the directory using native filesystem events.

```sh
kiroku record .
kiroku record ./my-project --name "fix-auth-bug"
kiroku record . --output ./recording.jsonl
kiroku record . --ignore node_modules dist .next
kiroku record . --max-file-size 524288  # 512KB limit
```

Options:
- `--output, -o <path>` — Output file (default: `.kiroku/sessions/YYYY-MM-DD-HHMMSS.jsonl`)
- `--ignore <patterns...>` — Patterns to ignore (default: node_modules, .git, .kiroku, \_\_pycache\_\_, dist, build)
- `--name <name>` — Human-readable session name
- `--max-file-size <bytes>` — Skip files larger than this (default: 1MB)

### `kiroku replay <session>`

Replay a recorded session.

```sh
# Instant replay
kiroku replay session.jsonl --speed 0

# Replay at 10x speed
kiroku replay session.jsonl --speed 10

# Only show TypeScript changes
kiroku replay session.jsonl --filter "*.ts"

# Output as markdown
kiroku replay session.jsonl --format markdown

# Output as JSON
kiroku replay session.jsonl --format json
```

Options:
- `--speed <n>` — Playback speed (default: 1, use 0 for instant)
- `--filter <glob>` — Only show matching files
- `--format <format>` — `timeline` (default), `json`, `markdown`
- `--stats` — Show summary statistics

### `kiroku diff <session>`

Show the cumulative diff for a session.

```sh
kiroku diff session.jsonl
kiroku diff session.jsonl --file src/auth.ts
kiroku diff session.jsonl --from 5 --to 20
kiroku diff session.jsonl --unified 5
```

Options:
- `--file <path>` — Diff for a specific file only
- `--from <event-id>` — Start from event sequence number
- `--to <event-id>` — End at event sequence number
- `--unified <n>` — Context lines (default: 3)

### `kiroku stats <session>`

Show detailed session statistics.

```sh
kiroku stats session.jsonl
```

Output includes:
- Duration, event count, files modified
- Lines added/removed
- Hotspots (most frequently changed files — thrashing indicators)
- Activity timeline histogram
- Event type breakdown

### `kiroku sessions [dir]`

List recorded sessions.

```sh
kiroku sessions .
kiroku sessions . --limit 5
kiroku sessions . --json
```

## Example Output

### Recording

```
Recording session "my-project" in /Users/dev/my-project
Output: .kiroku/sessions/2026-03-16-013000.jsonl
Press Ctrl+C to stop recording.

  [1] create src/auth.ts (+15/-0)
  [2] modify package.json (+2/-1)
  [3] modify src/auth.ts (+8/-3)
  [4] create src/auth.test.ts (+42/-0)
  [5] modify src/auth.ts (+5/-12)
  [6] delete src/old-auth.ts

Stopping recording...

Session recorded: 6 events, 4 files, 120s
```

### Stats

```
Session: my-project
Duration:       2m 0s
Total events:   6
Files modified: 4
Lines added:    +72
Lines removed:  -16

Hotspots (most frequently changed files):
     3 ██████████████████████████████ src/auth.ts
     1 ██████████░░░░░░░░░░░░░░░░░░░░ package.json
     1 ██████████░░░░░░░░░░░░░░░░░░░░ src/auth.test.ts
     1 ██████████░░░░░░░░░░░░░░░░░░░░ src/old-auth.ts
```

## JSONL Format

Each line in the recording is a JSON object.

**Session start:**
```json
{"type":"session-start","ts":"2026-03-16T01:00:00.000Z","name":"fix-auth","dir":"/path/to/project","id":"uuid"}
```

**File change:**
```json
{"type":"change","ts":"2026-03-16T01:00:05.123Z","event":"modify","path":"src/auth.ts","size":2048,"diff":"@@ -10,3 +10,5 @@\n...","seq":1}
```

Event types: `create`, `modify`, `delete`, `rename` (includes `oldPath` field).

**Session end:**
```json
{"type":"session-end","ts":"2026-03-16T02:30:00.000Z","duration":5400,"totalEvents":142,"filesModified":23,"summary":{...}}
```

## Requirements

- Node.js 18+

## License

MIT

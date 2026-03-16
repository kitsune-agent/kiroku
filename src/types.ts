/** Core event types written to JSONL recordings */

export interface SessionStartEvent {
  type: "session-start";
  ts: string;
  name: string;
  dir: string;
  id: string;
}

export interface ChangeEvent {
  type: "change";
  ts: string;
  event: "modify" | "create" | "delete" | "rename";
  path: string;
  size: number;
  diff: string;
  seq: number;
  /** Present only for rename events */
  oldPath?: string;
}

export interface SessionEndEvent {
  type: "session-end";
  ts: string;
  duration: number;
  totalEvents: number;
  filesModified: number;
  summary: SessionSummary;
}

export interface SessionSummary {
  files: Record<string, number>; // path -> change count
  linesAdded: number;
  linesRemoved: number;
}

export type RecordingEvent = SessionStartEvent | ChangeEvent | SessionEndEvent;

export interface RecordOptions {
  output?: string;
  ignore?: string[];
  name?: string;
  maxFileSize?: number;
}

export interface ReplayOptions {
  speed?: number;
  filter?: string;
  format?: "timeline" | "json" | "markdown";
  stats?: boolean;
}

export interface DiffOptions {
  file?: string;
  from?: number;
  to?: number;
  unified?: number;
}

export interface SessionInfo {
  id: string;
  name: string;
  path: string;
  startTime: string;
  endTime?: string;
  duration?: number;
  totalEvents?: number;
  filesModified?: number;
}

// The shapes every part of Rightu shares. Connectors turn each agent's own protocol into these.

import type { Model, Use } from "./models.ts";

export type AgentName = "t3code" | "opencode";

/** Who does the work in a thread. T3 Code runs several agents, and each has its own colour on screen. */
export type Origin = "t3" | "claude" | "gemini" | "opencode";

export type ThreadStatus = "idle" | "running" | "waiting" | "finished" | "failed" | "stopped";

export interface Option {
  label: string;
  description?: string;
}

export interface Question {
  id: string;
  text: string;
  options: Option[];
  /** True when more than one option can be picked. */
  multiple: boolean;
}

/** The app can also stop asking about this. */
export interface Always {
  /** For the rest of this thread, or in this project from now on. */
  scope: "thread" | "project";
  /** What it covers, such as "df" for every df command. Empty when the app does not say. */
  covers: string[];
}

/** Something the agent is waiting on the user for. */
export type Pending =
  | { kind: "approval"; id: string; title: string; detail: string; always?: Always }
  | { kind: "question"; id: string; questions: Question[] };

export interface Thread {
  /** Unique across agents: "<agent>:<id inside the agent>". */
  key: string;
  agent: AgentName;
  /** Left out when the app doesn't say. */
  origin?: Origin;
  id: string;
  title: string;
  projectId: string;
  projectName: string;
  status: ThreadStatus;
  pending: Pending | null;
  /** The agent's latest complete message, when known. */
  lastReply: string | null;
  lastError: string | null;
  updatedAt: number;
}

export interface Project {
  id: string;
  name: string;
  path: string;
}

export interface Message {
  from: "user" | "agent";
  text: string;
}

/** Files that differ from the last commit, or that the thread changed, depending on the app. */
export interface Changes {
  files: string[];
  added: number;
  removed: number;
}

export type Answers = Record<string, string[]>;

export interface ConnectorEvents {
  /** The full current state of one thread, sent on every change that matters. */
  thread: (thread: Thread) => void;
  /** The thread was deleted or archived. */
  gone: (key: string) => void;
  /** A short piece of text the agent wrote while still working. */
  progress: (key: string, text: string) => void;
  /** The connection came up or went down. */
  connection: (up: boolean, detail?: string) => void;
}

/** One per coding agent. All ids are the agent's own ids, without the "<agent>:" prefix. */
export interface Connector {
  readonly agent: AgentName;
  /** The name shown and spoken, such as "T3 Code". */
  readonly label: string;
  on<E extends keyof ConnectorEvents>(event: E, handler: ConnectorEvents[E]): void;
  /** Connects and keeps reconnecting until close(). Resolves after the first thread list arrives. */
  connect(): Promise<void>;
  close(): void;
  projects(): Project[];
  /** New threads can start in any folder. Its path is then the project id. */
  readonly anyFolder?: boolean;
  /** Adds a folder as a project, for apps that only work in projects. */
  addProject?(name: string, path: string): Promise<Project>;
  /** Starts a new thread with approvals turned on. Without a text it stays empty. Resolves with its id. */
  start(input: { projectId: string; title: string; text: string | null; use?: Use; plan?: boolean }): Promise<string>;
  /** The models that can be used, and what this thread uses. For a new thread, `threadId` is null and it is the default. */
  models?(threadId: string | null, projectId: string): Promise<{ list: Model[]; now: Use | null; /** Providers in use, the usual one first. The same model can come from several. */ usual?: string[] }>;
  /** Changes the model from the next message on. */
  useModel?(threadId: string, use: Use): Promise<void>;
  /** Adds a message. If the agent is busy, it runs after the current work, or with `now` it is taken into account right away. */
  send(threadId: string, text: string, how?: { use?: Use; now?: boolean }): Promise<void>;
  /** Stops the current work and starts again with this message. */
  redirect(threadId: string, text: string, how?: { use?: Use }): Promise<void>;
  /** Stops the current work. */
  stop(threadId: string): Promise<void>;
  /** With `always`, the app is told not to ask about this again, as far as its request offers that. */
  approve(threadId: string, pendingId: string, allow: boolean, always?: boolean): Promise<void>;
  answer(threadId: string, pendingId: string, answers: Answers): Promise<void>;
  /** The latest complete reply, looked up when the live feed does not carry it. */
  lastReply(threadId: string): Promise<string | null>;
  /** What was written in the thread most recently, oldest first. */
  messages(threadId: string, limit: number): Promise<Message[]>;

  /** Looks for threads that were not listed, because they are old. Those it finds are sent as events. */
  find?(name: string): Promise<void>;

  // What can be done to the thread itself. An app leaves out what it can't do.
  archive?(threadId: string, away: boolean): Promise<void>;
  rename?(threadId: string, title: string): Promise<void>;
  /** Shortens a long conversation, so that the agent has room again. */
  compact?(threadId: string): Promise<void>;
  /** With plan mode on, the agent plans and changes nothing. */
  planMode?(threadId: string, on: boolean): Promise<void>;
  /** Takes back the last message that is still waiting to be sent. False when there is none. */
  forgetLast?(threadId: string): Promise<boolean>;
  changes?(threadId: string): Promise<Changes>;
}

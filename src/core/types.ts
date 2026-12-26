// The shapes every part of Rightu shares. Connectors turn each agent's own protocol into these.

export type AgentName = "t3code" | "opencode";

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

/** Something the agent is waiting on the user for. */
export type Pending =
  | { kind: "approval"; id: string; title: string; detail: string }
  | { kind: "question"; id: string; questions: Question[] };

export interface Thread {
  /** Unique across agents: "<agent>:<id inside the agent>". */
  key: string;
  agent: AgentName;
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
  /** Starts a new thread with approvals turned on. Resolves with its id. */
  start(input: { projectId: string; title: string; text: string }): Promise<string>;
  /** Adds a message. If the agent is busy, it runs after the current work. */
  send(threadId: string, text: string): Promise<void>;
  /** Stops the current work and starts again with this message. */
  redirect(threadId: string, text: string): Promise<void>;
  /** Stops the current work. */
  stop(threadId: string): Promise<void>;
  approve(threadId: string, pendingId: string, allow: boolean): Promise<void>;
  answer(threadId: string, pendingId: string, answers: Answers): Promise<void>;
  /** The latest complete reply, looked up when the live feed does not carry it. */
  lastReply(threadId: string): Promise<string | null>;
  /** What was written in the thread most recently, oldest first. */
  messages(threadId: string, limit: number): Promise<Message[]>;
}

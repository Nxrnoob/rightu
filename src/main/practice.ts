// The pretend thread of the introduction. It asks for one permission, and touches nothing on the computer.
import { Emitter } from "../core/emitter.ts";
import type { Connector, ConnectorEvents, Message, Project, Thread } from "../core/types.ts";

const ASK_MS = 700;
/** Long enough for Rightu to have said "Okay, allowed". */
const WORK_MS = 2000;

export class Practice extends Emitter<ConnectorEvents> implements Connector {
  readonly agent = "t3code";
  readonly label = "Practice";
  #done: () => void;
  #timer: NodeJS.Timeout | undefined;
  #closed = false;
  #thread: Thread = { key: "t3code:practice", agent: "t3code", origin: "claude", id: "practice", title: "Login page", projectId: "practice", projectName: "practice", status: "running", pending: null, lastReply: null, lastError: null, updatedAt: Date.now() };

  /** `done` is called when the permission was answered and the thread is finished. */
  constructor(done: () => void) {
    super();
    this.#done = done;
  }

  async connect(): Promise<void> {
    this.#set({});
    this.emit("connection", true);
    this.#timer = setTimeout(() => this.#set({ status: "waiting", pending: { kind: "approval", id: "practice", title: "Run a command", detail: "npm test" } }), ASK_MS);
  }

  close(): void {
    this.#closed = true;
    clearTimeout(this.#timer);
  }

  projects = (): Project[] => [{ id: "practice", name: "practice", path: "/practice" }];
  lastReply = async (): Promise<string | null> => this.#thread.lastReply;
  messages = async (): Promise<Message[]> => (this.#thread.lastReply ? [{ from: "agent", text: this.#thread.lastReply }] : []);

  async approve(_threadId: string, _pendingId: string, allow: boolean): Promise<void> {
    this.#finish(allow ? "The login page works, and all 12 tests pass." : "The login page is ready. I did not run the tests.");
  }

  // Whatever else is said here, the practice goes on to its end.
  start = async (): Promise<string> => (this.#finish(), "practice");
  send = async (): Promise<void> => this.#finish();
  redirect = async (): Promise<void> => this.#finish();
  stop = async (): Promise<void> => this.#finish();
  answer = async (): Promise<void> => this.#finish();

  #finish(lastReply = "The login page is ready."): void {
    // An answer can still arrive after the user went on.
    if (this.#closed) return;
    clearTimeout(this.#timer);
    this.#set({ status: "running", pending: null });
    this.#timer = setTimeout(() => {
      this.#set({ status: "finished", lastReply });
      this.#done();
    }, WORK_MS);
  }

  #set(change: Partial<Thread>): void {
    this.#thread = { ...this.#thread, ...change, updatedAt: Date.now() };
    this.emit("thread", this.#thread);
  }
}

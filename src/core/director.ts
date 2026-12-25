// The thinking part: what did the user mean, what should the agent be told, what is worth saying aloud.
// It only decides and writes. Rightu (rightu.ts) does the acting.
import { ENGLISH, languageFor, type Language, type Style } from "./languages.ts";
import type { ChatMessage, PrismAnswer, PrismQuestion, SarvamApi } from "./sarvam/api.ts";
import type { AgentName, Pending, Project, Question, Thread } from "./types.ts";

export type Kind = "new_task" | "follow_up" | "redirect" | "stop" | "status" | "repeat" | "talk" | "approval" | "answer";

export interface Heard {
  text: string;
  /** The thread being talked about, if any. */
  focus: Thread | null;
  /** What the user was being asked when they started talking. */
  asked: { thread: Thread; pending: Pending; question?: Question } | null;
  threads: Thread[];
  projects: Project[];
  agents: { agent: AgentName; label: string }[];
  lastSpoken: string | null;
}

export interface Decision {
  kind: Kind;
  /** How sure the model is about `kind`, from 0 to 1. */
  sure: number;
  /** A thread the user named, or null when they did not name one. */
  thread: Thread | null;
  project: Project | null;
  agent: AgentName | null;
  /** They mean every running thread, as in "stop everything". */
  all: boolean;
  /** Only for approvals. "unclear" must never be treated as a yes. */
  allow: "yes" | "no" | "unclear";
  picked: string[];
  /** The user gave their own answer instead of one of the options. */
  ownAnswer: boolean;
  /** False when they were talking to someone else in the room. */
  toRightu: boolean;
}

const KINDS: Record<Exclude<Kind, "approval" | "answer">, string> = {
  new_task: "Asks for coding work that has nothing to do with the current thread's title, or asks for a new thread. They may also say how to do it, such as to ask them something first",
  follow_up: "Asks for more work on the same thing a thread is about, without saying the agent is doing it wrong",
  redirect: "Says the agent is doing it the wrong way, or should not do it like that, and says what to do instead",
  stop: "Wants a running task stopped or cancelled, and gives no new approach",
  status: "Asks a question about a task: how it is going, what happened or changed, whether it is finished, or what the action it is waiting to do would do",
  repeat: "Asks to hear the last thing again",
  talk: "Small talk, thanks, thinking aloud, or words not meant for the agent",
};

const YES = 0.9;
const NO = 0.1;
const MAX_THREADS = 12;

export class Director {
  #api: SarvamApi;
  #writing: Record<Style, string>;
  #allowIt: Record<Style, string>;

  constructor(api: SarvamApi, language: Language = languageFor("hi-IN")) {
    this.#api = api;
    this.#allowIt = { local: language.lines.allowIt, english: ENGLISH.allowIt };
    this.#writing = {
      local: language.lines === ENGLISH ? "Speak simple English." :
        `Speak the everyday ${language.name} that developers speak with each other, mixed with English. ` +
        `Write ${language.name} words in their own script and English or technical words in Latin letters, for example: ${language.example}`,
      english: "Speak simple English.",
    };
  }

  async understand(heard: Heard): Promise<Decision> {
    const { asked, focus } = heard;
    const threads = heard.threads.slice(0, MAX_THREADS);
    const questions: Record<string, PrismQuestion> = {};

    const kinds: Record<string, string> = { ...KINDS };
    if (asked?.pending.kind === "approval") kinds.approval = "Says yes or no to the action the agent is waiting to do";
    if (asked?.pending.kind === "question") kinds.answer = "Answers the question the agent asked, by picking options or with an answer of their own";
    questions.kind = { type: "choice", instructions: "What does the user want right now?", criteria: kinds };
    questions.to_rightu = { type: "noul", instructions: "Is the user speaking to their voice assistant, and not to another person nearby?" };

    if (threads.length > 1) {
      const criteria: Record<string, string> = { none: "The user did not name or describe a particular thread" };
      threads.forEach((thread, i) => (criteria[`t${i}`] = `The user means the thread "${thread.title}" in ${thread.projectName}`));
      questions.thread = { type: "choice", instructions: "Which thread did the user name or describe in user_said?", criteria };
    }
    if (heard.projects.length > 1) {
      const criteria: Record<string, string> = { none: "The user did not name a project" };
      heard.projects.slice(0, 40).forEach((project, i) => (criteria[`p${i}`] = `The user named the project "${project.name}"`));
      questions.project = { type: "choice", instructions: "Which project did the user name in user_said?", criteria };
    }
    if (heard.agents.length > 1) {
      const criteria: Record<string, string> = { none: "The user did not name an app" };
      for (const { agent, label } of heard.agents) criteria[agent] = `The user said to use ${label}`;
      questions.agent = { type: "choice", instructions: "Which app did the user ask for in user_said?", criteria };
    }
    if (threads.filter((thread) => thread.status === "running" || thread.status === "waiting").length > 1) {
      questions.all = { type: "noul", instructions: "Does the user say all, everything or every task (सब, सारे)? A plain \"stop\" is not that." };
    }
    if (asked?.pending.kind === "approval") {
      questions.yes = { type: "noul", instructions: "Did the user clearly allow the agent to do this action now? They may also ask for something more." };
      questions.no = { type: "noul", instructions: "Did the user clearly refuse this action?" };
    }
    const question = asked?.question;
    if (question) {
      question.options.forEach((option, i) => {
        questions[`o${i}`] = { type: "noul", instructions: `Does the user want option ${i + 1}, "${option.label}", to be selected? Words like "all" or "सारे" mean every option.` };
      });
      questions.own = { type: "noul", instructions: "Did the user give an answer that is not one of the options?" };
    }

    const answers = await this.#api.decide(
      {
        ...(asked && { agent_is_waiting_for: describe(asked.pending, question) }),
        current_thread: focus ? { title: focus.title, project: focus.projectName, status: focus.status } : null,
        threads: threads.map((thread) => ({ title: thread.title, project: thread.projectName, status: thread.status })),
        ...(heard.lastSpoken && { assistant_just_said: heard.lastSpoken.slice(0, 400) }),
        user_said: heard.text,
      },
      questions,
    );

    const choice = (name: string) => {
      const answer = answers[name];
      return answer?.type === "choice" ? { id: answer.choice, p: answer.probabilities[answer.choice] ?? 0 } : null;
    };
    const chance = (name: string) => {
      const answer = answers[name];
      return answer?.type === "noul" ? answer.noul : 0;
    };
    const named = <T>(name: string, list: T[]) => {
      const pick = choice(name);
      return pick && pick.id !== "none" && pick.p > 0.6 ? (list[Number(pick.id.slice(1))] ?? null) : null;
    };

    const kind = choice("kind");
    const agent = choice("agent");
    const yes = chance("yes");
    const no = chance("no");
    return {
      kind: (kind?.id ?? "talk") as Kind,
      sure: kind?.p ?? 0,
      thread: named("thread", threads),
      project: named("project", heard.projects),
      agent: agent && agent.id !== "none" && agent.p > 0.6 ? (agent.id as AgentName) : null,
      all: chance("all") > 0.8,
      allow: yes > YES && no < NO ? "yes" : no > YES && yes < NO ? "no" : "unclear",
      picked: question ? pickOptions(question, question.options.map((_, i) => chance(`o${i}`))) : [],
      ownAnswer: chance("own") > 0.7,
      toRightu: chance("to_rightu") > 0.3,
    };
  }

  /** Turns speech into the written instruction the coding agent gets. */
  async instruction(text: string, history: ChatMessage[], terms: string[]): Promise<string> {
    const written = await this.#api.write(
      [
        {
          role: "system",
          content:
            "The user speaks English, an Indian language, or a mix. Translate what they said into one clear written instruction for a coding agent, in English only. " +
            "Keep every detail, name, number and limit they gave. Do not add steps, advice or details they did not say. " +
            "Leave out words that only talk to the assistant, such as 'tell it to' or 'start a new thread'. " +
            "The words come from speech recognition. If one was clearly a misheard name from this project, write the real name. " +
            `Names in this project: ${terms.slice(0, 40).join(", ")}. ` +
            "Output only the English instruction, with no quotes and no introduction.\n" +
            "Example: \"cart page पे coupon box add करो और checkout को मत छेड़ना\" becomes: Add a coupon box to the cart page. Do not touch checkout." +
            (history.length ? `\n\nThe conversation so far, only to understand words like "it" and "that":\n${transcript(history)}` : ""),
        },
        { role: "user", content: text },
      ],
      { maxTokens: 400 },
    );
    return written.replace(/^["“]|["”]$/g, "").trim() || text;
  }

  async title(text: string): Promise<string> {
    const title = await this.#api.write(
      [
        { role: "system", content: "Write a title in English for this coding task. 2 to 5 words, sentence case, no quotes, no full stop. Output only the title." },
        { role: "user", content: text },
      ],
      { maxTokens: 24 },
    );
    const clean = title.split("\n")[0]!.replace(/["“”.]/g, "").trim().slice(0, 60);
    return clean ? clean[0]!.toUpperCase() + clean.slice(1) : "Voice task";
  }

  /** Something happened in a thread. Says it in one or two short sentences. */
  async *announce(event: Announcement, style: Style, signal?: AbortSignal): AsyncGenerator<string> {
    if (event.type === "approval") {
      const effect = await this.#effect(event.title, event.detail);
      for await (const sentence of this.#announcement({ ...event, effect }, style, signal)) {
        yield sentence;
        break;
      }
      return yield this.#allowIt[style];
    }
    // The model sometimes runs on. Whatever comes first is what matters most.
    let left = event.type === "question" ? 3 : 2;
    for await (const sentence of this.#announcement(event, style, signal)) {
      yield sentence;
      if (--left === 0) return;
    }
  }

  /**
   * What an action really does. Prism decides this on its own, because a model that is busy
   * wording a sentence tends to make up a deletion, or to leave one out.
   */
  async #effect(title: string, detail: string): Promise<string> {
    const ask = (instructions: string): PrismQuestion => ({ type: "noul", instructions });
    const { deletes, changes, sends, installs } = await this.#api.decide(
      { action: title, exactly: detail.slice(0, 2000) },
      {
        deletes: ask("Does this delete or throw away files, data, changes or history? A forced push does."),
        changes: ask("Does this itself create, edit or overwrite files or data?"),
        sends: ask("Does this send or publish something to another computer or service?"),
        installs: ask("Does this install packages or programs?"),
      } as Record<"deletes" | "changes" | "sends" | "installs", PrismQuestion>,
    );
    const yes = (answer: PrismAnswer) => answer.type === "noul" && answer.noul > 0.5;
    const effects = [yes(deletes) && "deletes something", yes(changes) && "changes files or data", yes(sends) && "sends something out", yes(installs) && "installs something"].filter(Boolean);
    return effects.length ? effects.join(", ") : "deletes nothing, changes nothing and sends nothing";
  }

  #announcement(event: Announcement, style: Style, signal?: AbortSignal): AsyncGenerator<string> {
    return this.#api.sentences(
      [
        { role: "system", content: `${VOICE}\n${this.#writing[style]}\n\n${ANNOUNCE[event.type]}` },
        { role: "user", content: JSON.stringify(facts(event)) },
      ],
      { maxTokens: event.type === "question" ? 220 : 140, ...(signal && { signal }) },
    );
  }

  /** Answers a question about the threads, or a bit of small talk. */
  reply(text: string, threads: Thread[], focus: Thread | null, history: ChatMessage[], style: Style, signal?: AbortSignal): AsyncGenerator<string> {
    const report = situation(threads, focus);
    return this.#api.sentences(
      [
        {
          role: "system",
          content:
            `${VOICE}\n${this.#writing[style]}\n\nAnswer the user in one or two short sentences, using only the facts below. ` +
            "You may explain in plain words what a command in the facts does. If the facts don't have the answer, say you don't know. Never say something is done unless its status is finished. " +
            "If they ask how things are in general, say the first line of the facts in your own words, then name only the threads that are waiting or working, or the latest one if there are none.\n\n" +
            `Facts, where "you" is the user:\n${report}` +
            (history.length ? `\n\nThe conversation so far:\n${transcript(history)}` : ""),
        },
        { role: "user", content: text },
      ],
      { maxTokens: 160, temperature: 0.1, ...(signal && { signal }) },
    );
  }
}

export type Announcement =
  | { type: "approval"; thread: Thread; title: string; detail: string; effect?: string }
  | { type: "question"; thread: Thread; question: Question }
  | { type: "finished"; thread: Thread }
  | { type: "failed"; thread: Thread }
  | { type: "progress"; thread: Thread; text: string };

const VOICE =
  "You are Rightu, a voice that keeps a developer up to date on their coding agents. Your words are spoken aloud, so they must be short, plain and natural, like a teammate talking. " +
  "No lists, no symbols, no code, no file paths longer than a file name. Never invent anything.";

const ANNOUNCE: Record<Announcement["type"], string> = {
  approval:
    "The agent wants to do something and is waiting for permission. In one sentence of at most 20 words, name the task briefly and say in plain words what it wants to do and to what. " +
    "'effect' is checked and true. If it deletes, changes, sends or installs something, say what. If it does none of these, don't mention deleting or changing at all. Don't ask a question.",
  question: "The agent is asking the user something. Say the question, then the options with their numbers, like 1 Postgres, 2 SQLite, in at most two sentences. Keep option names exactly as written.",
  finished: "The agent finished. In at most 25 words, say what is done and anything the user should know, such as failing tests or a next step it asked about.",
  failed: "The agent failed. In at most 20 words, say which task failed and why.",
  progress: "The agent is still working. In at most 12 words, say what it found or is doing now.",
};

function facts(event: Announcement): object {
  const thread = { task: event.thread.title, project: event.thread.projectName };
  switch (event.type) {
    case "approval":
      return { ...thread, wants_to: event.title, exactly: event.detail.slice(0, 800), effect: event.effect };
    case "question":
      return { ...thread, question: event.question.text, options: event.question.options.map((option, i) => `${i + 1}. ${option.label}`), can_pick_several: event.question.multiple };
    case "finished":
      return { ...thread, agent_said: event.thread.lastReply?.slice(0, 2500) ?? "It finished without a message." };
    case "failed":
      return { ...thread, error: event.thread.lastError?.slice(0, 500) ?? "No reason was given." };
    case "progress":
      return { ...thread, agent_said: event.text.slice(0, 800) };
  }
}

const GROUPS: [Thread["status"], string][] = [
  ["waiting", "waiting for your answer"],
  ["running", "working now"],
  ["failed", "failed"],
  ["finished", "finished"],
  ["stopped", "stopped by you"],
];

/** Counted here and not by the model, because a wrong count is worse than no answer. */
export function situation(threads: Thread[], focus: Thread | null): string {
  const count = (status: Thread["status"]) => threads.filter((thread) => thread.status === status).length;
  const waiting = count("waiting");
  const running = count("running");
  const first =
    waiting + running === 0
      ? "Nothing is working or waiting right now."
      : [running ? `${running} working now` : "nothing working now", waiting ? `${waiting} waiting for your answer` : "nothing waiting for your answer"].join(", ") + ".";
  const lines = GROUPS.flatMap(([status, words]) =>
    threads
      .filter((thread) => thread.status === status)
      .slice(0, status === "waiting" || status === "running" ? 8 : 3)
      .map((thread) => {
        const more = thread.key === focus?.key ? 1500 : 300;
        return [
          `- "${thread.title}" in ${thread.projectName}: ${words}${status === "running" ? "" : `, since ${ago(thread.updatedAt)}`}.`,
          thread.pending && `  It wants: ${JSON.stringify(describe(thread.pending))}`,
          status === "failed" && thread.lastError && `  Error: ${thread.lastError.slice(0, 200)}`,
          thread.lastReply && `  The agent said: ${thread.lastReply.slice(0, more)}`,
        ].filter(Boolean).join("\n");
      }),
  );
  return [first, ...(focus ? [`The user is talking about "${focus.title}" unless they name another.`] : []), ...lines].join("\n");
}

function ago(time: number): string {
  const minutes = Math.round((Date.now() - time) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours} hours ago` : `${Math.round(hours / 24)} days ago`;
}

function describe(pending: Pending, question = pending.kind === "question" ? pending.questions[0] : undefined): object {
  if (pending.kind === "approval") return { permission_to: pending.title, exactly: pending.detail.slice(0, 600) };
  return { question: question?.text ?? "", options: question?.options.map((option, i) => `${i + 1}. ${option.label}`) ?? [] };
}

function pickOptions(question: Question, chances: number[]): string[] {
  const picked = question.options.map((option, i) => ({ label: option.label, chance: chances[i] ?? 0 })).filter((option) => option.chance > 0.6);
  if (question.multiple) return picked.map((option) => option.label);
  // Two likely options for a pick-one question means it isn't clear yet.
  return picked.length === 1 ? [picked[0]!.label] : [];
}

function transcript(history: ChatMessage[]): string {
  return history.slice(-6).map((message) => `${message.role === "user" ? "User" : "Assistant"}: ${message.content.slice(0, 300)}`).join("\n");
}

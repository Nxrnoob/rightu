// The thinking part: what did the user mean, what should the agent be told, what is worth saying aloud.
// It only decides and writes. Rightu (rightu.ts) does the acting.
import { ENGLISH, languageFor, type Language, type Style } from "./languages.ts";
import { romanize } from "./romanize.ts";
import { aboutEffort, allowsAll, appIsForModel, asksSomething, carriesWork, changesModel, laterNew, JUST_WHERE, namesBrand, namesCode, namesControl, onlyAnEffort, onlySets, saysNew, saysNow, stopsSomethingElse, threadNamed, undoes, unsupported, withoutOpening, toThePoint, usesModel, asksModels, changesProvider } from "./words.ts";
import { chooseModel, doubles, likelyModels, off, providerSaid, sameFrom, type Model, type Use } from "./models.ts";
import type { ChatMessage, PrismAnswer, PrismQuestion, SarvamApi } from "./sarvam/api.ts";
import type { AgentName, Message, Pending, Project, Question, Thread } from "./types.ts";

export type Kind = "new_task" | "follow_up" | "redirect" | "stop" | "status" | "question" | "more" | "repeat" | "talk" | "approval" | "answer";

export interface Heard {
  text: string;
  /** The thread being talked about, if any. */
  focus: Thread | null;
  /** What the user was being asked when they started talking. */
  asked: { thread: Thread; pending: Pending; question?: Question } | null;
  threads: Thread[];
  projects: Project[];
  /** Every app Rightu knows, also the ones that are not connected. */
  agents: { agent: AgentName; label: string }[];
  lastSpoken: string | null;
  /** The last order and where it went, in case the user says that was the wrong thread. */
  lastOrder?: { text: string; thread: Thread };
  /** Set when the microphone is always on: how long ago Rightu last said something, in seconds. */
  openMic?: { sinceSpoken: number | null; /** What Rightu asked "was that for me?" about. */ unsure?: string };
}

export interface Decision {
  kind: Kind;
  /** How sure the model is about `kind`, from 0 to 1. */
  sure: number;
  /** A thread the user named, or null when they did not name one. */
  thread: Thread | null;
  /** They named or described one thread, also when it could not be found. */
  specific: boolean;
  /** The last order went to the wrong thread. This is where it should go, or null if that isn't clear. */
  moveTo: { thread: Thread | null } | null;
  project: Project | null;
  /** A folder was named, and there is none like that. */
  noFolder?: boolean;
  agent: AgentName | null;
  /** They say what work to do or what to ask, and not only where or with which model. */
  task: boolean;
  /** They talk about which model a thread uses, or how hard it thinks. */
  model: boolean;
  /** They only ask which models or providers there are. */
  lists?: boolean;
  /** Something to do to the thread itself, such as archiving it. */
  control: Control | null;
  /** A working agent should take this into account right away, and not after its current work. */
  now: boolean;
  /** Only for approvals: they allow this kind of thing for the rest of the thread. */
  forThread: boolean;
  /** They mean every running thread, as in "stop everything". */
  all: boolean;
  /** They ask about more than one thread. */
  several: boolean;
  /** Only for approvals. "unclear" must never be treated as a yes. */
  allow: "yes" | "no" | "unclear";
  picked: string[];
  /** The user gave their own answer instead of one of the options. */
  ownAnswer: boolean;
  /** They give separate orders for different threads or projects. */
  orders: boolean;
  /** The next likeliest meaning, for when a yes or an answer turns out not to be one. */
  otherwise: Kind;
  /** The one or two threads they most likely mean, when it isn't clear. */
  maybe: Thread[];
  /** How likely it is that they were talking to Rightu and not to someone else, from 0 to 1. */
  addressed: number;
  /** Their answer to "was that for me?". */
  forRightu: "yes" | "no" | null;
  /** Only with the open microphone. `mayAsk` is false when it isn't clear enough to bother a thread. */
  openMic?: { mayAsk: boolean };
  /** How likely it is that they had finished their sentence, from 0 to 1. */
  complete: number;
}

export type Control = "archive" | "unarchive" | "rename" | "compact" | "plan" | "build" | "forget" | "changes" | "other";

const CONTROLS: Record<Control | "none", string> = {
  none: "None of these. Work for the agent, a question about it, or something about files, code, data or settings in the user's software",
  archive: "Archive, close, hide or put away the thread or session itself",
  unarchive: "Bring back a thread that was archived, or undo the archiving that the assistant just reported",
  rename: "Give the thread or session itself another name or title",
  compact: "Compact or shorten the thread's conversation, to free up its context",
  plan: "Switch the agent to plan mode: it should only plan and change nothing yet",
  build: "Leave plan mode: the agent may make changes again",
  forget: "Take back the last message that was queued for the agent and has not started yet",
  changes: "Hear which files changed, or how many lines were added and removed",
  other: "Fork, pin, snooze or share the thread itself, or switch its fast mode or its permission or access mode",
};

const KINDS: Record<Exclude<Kind, "approval" | "answer">, string> = {
  new_task: "Asks for coding work that has nothing to do with the current thread's title, or asks for a new thread. They may also say how to do it, such as to ask them something first",
  follow_up: "Asks for more work on the same thing a thread is about, or wants an instruction passed on to a thread, without saying the agent is doing it wrong",
  redirect: "Says the agent is doing it the wrong way, or should not do it like that, and says what to do instead",
  stop: "Wants a running task stopped or cancelled, and gives no new approach",
  status: "Asks how things are going: what is running, waiting or finished, or whether a task is done",
  question: "Wants to know something: what a thread did, said or changed, how something is set up, what a result was, or what the waiting action would do. Also when they say to ask a thread, or to get its last update",
  more: "Wants more detail about what the assistant just said",
  repeat: "Only asks, in a few words, to hear the same thing once more",
  talk: "Small talk, thanks, thinking aloud, saying to leave something for later, or words not meant for the agent",
};

const ABOUT: Record<string, string> = {
  setting: "Only about the coding agent's own model, effort, variant or level: choosing it, changing it to something such as high or extra high, or asking which one is used. No other work",
  open: "Only opens a thread or says where: a new thread, a folder, a project, an app. No work for it, also when a model or effort is named for the new thread",
  work: "Work or a question for an agent, or an answer to it. Also work on software that has its own levels, models, volumes or settings, and docs about them",
  work_setting: "Work or a question for an agent, and also which model or effort the agent should use for it",
};
const WHO: Record<string, string> = {
  assistant: "The voice assistant: a request, question or answer that an assistant for coding agents can act on, spoken directly to it",
  person: "Someone else: a colleague, a friend, family, or people in a call or meeting. Talks about people, plans, tickets, calls, or uses a name, भाई, यार, dude",
  self: "Nobody: thinking aloud, reading a screen or a command aloud, humming or singing",
  media: "A video, podcast, film, song, advertisement or teacher that is explaining something",
};

const EFFORTS = ["low", "medium", "high", "xhigh", "max"];
const NO_MODEL = "- Leave out which AI model, effort, reasoning level or variant to use. That has been set already.";
/** In 28 spoken requests, 105B often passed on "in the prompts thread in T3 Code" as part of the task. This one did not. */
const WRITER = "gemma4";
/** Nearly as good. It starts too when the first one is slow or not there, and the first answer counts. */
const SECOND_WRITER = "deepseekv4.1-flash-1214";
const SLOW_MS = 1000;
const YES = 0.9;
const NO = 0.1;
const MAX_THREADS = 40;
/** Of those, the most that can be there for their name instead of for being recent. */
const NAMED_THREADS = 12;
/** Threads whose last words are included when answering from what is already known. */
const KNOWN_THREADS = 15;
/** Threads whose subject is shown too when working out which one is meant. */
const GIST_THREADS = 15;

/**
 * The threads the user could mean. Those with a name like the words they used come first, however
 * old they are, and then the latest ones.
 */
export function candidates(text: string, threads: Thread[]): Thread[] {
  if (threads.length <= MAX_THREADS) return threads;
  const words = (name: string) => [...new Set(romanize(name).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])].filter((word) => (word.length > 2 || /\d/.test(word)) && !COMMON.has(word));
  const said = words(text);
  const like = (a: string, b: string) => a.startsWith(b) || b.startsWith(a);
  const matches = (name: string) => {
    const all = words(name);
    const found = all.filter((word) => said.some((other) => like(word, other))).length;
    return all.length ? found + found / all.length : 0;
  };
  const named = threads
    .map((thread) => ({ thread, score: Math.max(matches(thread.title), matches(thread.projectName)) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, NAMED_THREADS)
    .map(({ thread }) => thread);
  return [...named, ...threads.filter((thread) => !named.includes(thread))].slice(0, MAX_THREADS);
}
/** The names that sound a little like something that was said. A model that sees the others puts them in. */
export function alike(text: string, names: string[]): string[] {
  const plain = (words: string) => romanize(words).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const words = text.split(/\s+/).map(plain).filter(Boolean);
  const said = words.flatMap((_, i) => [1, 2, 3].map((size) => words.slice(i, i + size).join("")));
  return names.filter((name) => {
    const wanted = plain(name.replace(/\.\w{1,4}$/, "")) || plain(name);
    return said.some((other) => off(wanted, other) <= Math.max(wanted.length, other.length) * 0.5);
  });
}

/** What the home folder is called among the projects. */
/** Whether a sentence has any word from a thread's name, project or last words. Without one, picking that thread was a guess. */
export function mentions(text: string, thread: Thread, work = false): boolean {
  const words = (line: string) => (romanize(line).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => (word.length > 2 || /\d/.test(word)) && !COMMON.has(word) && !SMALL.has(word));
  const said = words(text);
  const shares = (line: string, skip?: Set<string>) => words(line).some((word) => !skip?.has(word) && said.some((other) => word.startsWith(other) || other.startsWith(word)));
  // Every thread talks about builds and tests. For work that is no reason to leave the current one.
  return shares(`${thread.title} ${thread.projectName}`) || shares(thread.lastReply?.slice(0, 1500) ?? "", work ? EVERYWHERE : undefined);
}
const EVERYWHERE = new Set("build builds built test tests tested testing file files folder folders run runs fail fails failed fix fixed error errors page pages header footer button code change changes changed add added new old delete remove update updated work works working done finished start started install installed version branch commit push deploy server config log logs table image images link links text move moved set because".split(" "));
const SMALL = new Set("say says said now can could will would should have has had also just all any some then than but out one two more use using used get got let please hello okay yes only else nothing".split(" "));
export const HOME = "the home folder";
const COMMON = new Set("the and for with that this from into thread threads session project code open opencode ask tell run want make you your its was are did not there where what which last update".split(" "));

export class Director {
  #api: SarvamApi;
  #writing: Record<Style, string>;
  #allowIt: Record<Style, string>;
  /** The user asked to keep it short. */
  brief = false;

  constructor(api: SarvamApi, language: Language = languageFor("hi-IN")) {
    this.#api = api;
    this.#allowIt = { local: language.lines.allowIt, english: ENGLISH.allowIt };
    this.#writing = { local: writingIn(language), english: "Speak simple English." };
  }

  /** Follows the user when they switch language. */
  speakIn(language: Language): void {
    this.#allowIt.local = language.lines.allowIt;
    this.#writing.local = writingIn(language);
  }

  async understand(heard: Heard): Promise<Decision> {
    const { asked, focus } = heard;
    const threads = candidates(heard.text, heard.threads);
    const questions: Record<string, PrismQuestion> = {};

    const kinds: Record<string, string> = { ...KINDS };
    if (asked?.pending.kind === "approval") kinds.approval = "Says yes or no to the action the agent is waiting to do";
    if (asked?.pending.kind === "question") kinds.answer = "Answers the question the agent asked, by picking options or with an answer of their own";
    questions.kind = { type: "choice", instructions: "What does the user want right now?", criteria: kinds };
    if (heard.openMic) questions.who = { type: "choice", instructions: "A developer works alone or with others near an open microphone. Who is user_said meant for?", criteria: WHO };
    else questions.to_rightu = { type: "noul", instructions: "Is the user speaking to their voice assistant, and not to another person nearby?" };
    if (heard.openMic?.unsure) {
      questions.for_me = { type: "noul", instructions: "The assistant asked whether 'said_before' was meant for it. Does user_said mean yes, it was, or repeat the request to it?" };
      questions.not_for_me = { type: "noul", instructions: "The assistant asked whether 'said_before' was meant for it. Is user_said a short, clear no to exactly that, and nothing else?" };
    }
    if (heard.openMic) questions.complete = { type: "noul", instructions: "Is user_said a finished request or sentence, and not cut off in the middle?" };

    if (threads.length > 1) {
      const criteria: Record<string, string> = { none: "The user did not name or describe a particular thread" };
      threads.forEach((thread, i) => (criteria[`t${i}`] = `The thread "${thread.title}" in the project ${thread.projectName}, in ${label(thread)}${thread.lastReply && i < GIST_THREADS ? `. It last wrote: ${gist(thread.lastReply)}` : ""}`));
      questions.thread = { type: "choice", instructions: "Which thread is user_said about, going by its name or by the subject it worked on? Names may be misheard. Choose none when it only names a project or an app, or fits several.", criteria };
    }
    if (threads.length) questions.specific = { type: "noul", instructions: "Does the user name or describe one particular thread or session by its title or subject? Only saying 'the thread', 'this one' or 'it', or naming just an app or a project, is not that." };
    const last = heard.lastOrder;
    const elsewhere = last ? threads.filter((thread) => thread.key !== last.thread.key) : [];
    if (last) {
      questions.moved = { type: "noul", instructions: "Does the user say that last_order went to the wrong thread, or that it should be done in another thread instead?" };
      const criteria: Record<string, string> = { none: "The user did not say which thread it should go to" };
      elsewhere.forEach((thread, i) => (criteria[`t${i}`] = `The thread "${thread.title}" in the project ${thread.projectName}, in ${label(thread)}`));
      if (elsewhere.length) questions.instead = { type: "choice", instructions: "In which other thread does the user want last_order done instead? Names may be misheard.", criteria };
    }
    if (heard.projects.length > 1) {
      const criteria: Record<string, string> = { none: "The user did not name a project" };
      heard.projects.slice(0, 40).forEach((project, i) => (criteria[`p${i}`] = project.name === HOME ? "The user named the home folder" : `The user named the project "${project.name}"`));
      questions.project = { type: "choice", instructions: "In which project or folder does the user want this? Not one they say it should not be in. Choose none when they named none.", criteria };
    }
    questions.control = { type: "choice", instructions: "Does the user want one of these done to a thread of a coding agent?", criteria: CONTROLS };
    questions.own_thread = { type: "noul", instructions: "Is it the thread or chat with the coding agent itself that should be archived, renamed, compacted, switched or looked at, and not something the user's software has or does?" };
    if (threads.some((thread) => thread.status === "running")) questions.now = { type: "noul", instructions: "Should the agent that is working take this into account right now, while it works, and not after it is done? Such as 'right now', 'while you're at it' or 'before you go on'." };
    questions.about = { type: "choice", instructions: "What is in user_said?", criteria: ABOUT };
    questions.work = { type: "noul", instructions: "Does the user give the agent work to do or a question to answer, even in a few words? Changing files, settings, configs or features is work. Opening a thread, naming a folder, an app or a thread, and choosing the agent's model or effort are not." };
    questions.names_model = { type: "noul", instructions: "Does the user name an AI model (Opus, Sonnet, GPT, DeepSeek) that the coding agent itself should run on, or ask which one it runs on?" };
    questions.sets_effort = { type: "noul", instructions: "Does the user set how hard the agent thinks: its effort, variant or level, such as low, medium, high, extra high or max? 'Change it to extra high' does." };
    questions.own_software = { type: "noul", instructions: "Is the level, model or setting that the user talks about part of their own software, such as a feature, a config, a log level, a volume or its docs, and not a setting of the coding agent?" };
    questions.orders = { type: "noul", instructions: "Does the user give two or more separate orders that belong to different threads or projects?" };
    if (threads.length > 1) questions.several = { type: "noul", instructions: "Does the user ask about more than one thread at once, or about everything?" };
    if (heard.agents.length > 1) {
      const criteria: Record<string, string> = { none: "The user did not name an app" };
      for (const { agent, label } of heard.agents) criteria[agent] = `The user named ${label}`;
      questions.agent = { type: "choice", instructions: "Which app did the user name in user_said, as the place to do this or to look? \"Open code\" is how OpenCode often gets written.", criteria };
    }
    if (threads.filter((thread) => thread.status === "running" || thread.status === "waiting").length > 1) {
      questions.all = { type: "noul", instructions: "Does the user say all, everything or every task (सब, सारे)? A plain \"stop\" is not that." };
    }
    if (asked?.pending.kind === "approval") {
      questions.yes = { type: "noul", instructions: "Did the user clearly allow the agent to do this action now? They may also ask for something more." };
      questions.for_thread = { type: "noul", instructions: "Does the user allow this for more than this one time: for the whole run, the whole thread, everything it asks, or from now on?" };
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
        threads: threads.map((thread) => ({ title: thread.title, project: thread.projectName, app: label(thread), status: thread.status })),
        ...(heard.openMic && {
          what_the_assistant_does: "starts coding tasks, asks threads questions, adds to or changes their work, stops them, answers their questions, allows or refuses commands",
          seconds_since_assistant_spoke: heard.openMic.sinceSpoken ?? "not yet",
          ...(heard.openMic.unsure && { said_before: heard.openMic.unsure }),
        }),
        ...(last && { last_order: { said: last.text.slice(0, 300), went_to: last.thread.title } }),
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

    const about = choice("about")?.id ?? "work";
    const control = choice("control");
    let thread = named("thread", threads);
    // "Can you change the model then?" is no work for the agent, which can't do that.
    const point = toThePoint(heard.text);
    const lists = asksModels(heard.text) && chance("own_software") < 0.5;
    const changeOnly = !lists && changesModel(point) && !carriesWork(point) && withoutOpening(point).trim().split(/\s+/).length <= (/\bprovider\b/i.test(point) ? 26 : 14) && !/\b(?:model picker|data ?model|models? (?:file|class|folder|page|list|selector|dropdown|field))\b/i.test(heard.text) && chance("own_software") < 0.7;
    const onlyEffort = onlyAnEffort(heard.text, [thread?.title ?? "", ...heard.projects.map((project) => project.name)]);
    const model = lists || onlyEffort || (((chance("names_model") > 0.5 && (namesBrand(heard.text) || /model/i.test(heard.text) || !onlySets(heard.text))) || (chance("sets_effort") > 0.5 && (aboutEffort(heard.text) || namesBrand(heard.text)))) && chance("own_software") < 0.5) || (onlySets(point) && namesBrand(point) && chance("own_software") < 0.6) || (usesModel(heard.text) && chance("own_software") < 0.5) || changeOnly;
    const work = about.startsWith("work") && chance("work") > 0.25;
    const task = lists || onlyEffort || changeOnly ? false : carriesWork(heard.text) || (model ? work && !onlySets(point) : about !== "open" || chance("work") > 0.5 || asksSomething(heard.text));
    // A thread that was named but is not there. A model tends to take the current one instead.
    const unknown = !thread && threadNamed(heard.text);
    const isProject = unknown && heard.projects.some((project) => romanize(project.name).toLowerCase().includes(unknown) || unknown.includes(romanize(project.name).toLowerCase()));

    let kind = bestKind(answers.kind);
    // "Write a test for this too" can look like new work. A second thread is the worse mistake.
    const more = answers.kind?.type === "choice" ? (answers.kind.probabilities.follow_up ?? 0) : 0;
    if (focus && kind?.id === "new_task" && kind.p < 0.7 && more > 0.2) kind = { id: "follow_up", p: kind.p };
    // "Undo the last change" is work. Nothing has to be running for it.
    if (kind?.id === "stop" && undoes(heard.text)) kind = { id: "follow_up", p: Math.max(kind.p, 0.6) };
    // "Kill the old server" is work for the agent, and not the end of it.
    const elseStops = kind?.id === "stop" && stopsSomethingElse(heard.text, threads.map((one) => one.title));
    if (elseStops) kind = { id: "follow_up", p: 0.6 };
    // Clearly work, only not clear which kind.
    if (kind && (kind.id === "talk" || kind.p < 0.5) && !asked && chance("work") > (kind.p < 0.5 ? 0.5 : 0.8) && !["question", "status", "stop"].includes(kind.id)) kind = { id: focus ? "follow_up" : "new_task", p: 0.5 };
    const { approval: _a, answer: _b, ...others } = answers.kind?.type === "choice" ? answers.kind.probabilities : {};
    const likely = answers.thread?.type === "choice" ? Object.entries(answers.thread.probabilities) : [];
    const agent = appIsForModel(heard.text) ? (/\bt3\b/i.test(heard.text) ? { id: "t3code", p: 1 } : null) : choice("agent");
    const settles = model && !task;
    // "In T3 Code, change the model": a thread in the other app only has a name that sounds like it.
    if (settles && thread && agent && agent.p > 0.6 && agent.id !== "none" && thread.agent !== agent.id) thread = null;
    if (lists) kind = { id: "question", p: 1 };
    if (changeOnly && focus && kind?.id === "new_task" && !/\bnew (?:thread|session|chat)\b/i.test(heard.text)) kind = { id: "follow_up", p: kind.p };
    const yes = chance("yes");
    const no = chance("no");
    return {
      kind: (kind?.id ?? "talk") as Kind,
      sure: kind?.p ?? 0,
      thread,
      specific: chance("specific") > 0.7 || Boolean(unknown && !isProject),
      task: task || elseStops,
      model,
      ...(lists && { lists }),
      control: unsupported(heard.text) && chance("own_software") < 0.6 ? "other" : elseStops || (control?.id === "rename" && namesCode(heard.text)) ? null : control && control.id !== "none" && control.p > 0.5 && namesControl(control.id as Control, heard.text) && (chance("own_thread") > 0.5 || (control.id === "plan" && /plan mode/i.test(heard.text)) || control.id === "forget" || control.id === "changes") ? (control.id as Control) : null,
      now: chance("now") > 0.6 && saysNow(heard.text),
      forThread: chance("for_thread") > 0.7 && allowsAll(heard.text),
      moveTo: last && !changeOnly && chance("moved") > 0.7 ? { thread: named("instead", elsewhere) } : null,
      project: named("project", heard.projects),
      agent: agent && agent.id !== "none" && agent.p > 0.6 ? (agent.id as AgentName) : null,
      all: chance("all") > 0.8,
      allow: yes > YES && no < NO ? "yes" : no > YES && yes < NO ? "no" : "unclear",
      picked: question ? pickOptions(question, question.options.map((_, i) => chance(`o${i}`))) : [],
      ownAnswer: chance("own") > 0.7,
      several: chance("several") > 0.6,
      orders: chance("orders") > 0.6 || (chance("orders") > 0.3 && laterNew(heard.text)),
      otherwise: (Object.entries(others).sort((x, y) => y[1] - x[1])[0]?.[0] ?? "talk") as Kind,
      maybe: likely
        .filter(([id, p]) => id !== "none" && p > 0.08)
        .sort((x, y) => y[1] - x[1])
        .slice(0, 2)
        .flatMap(([id]) => threads[Number(id.slice(1))] ?? []),
      addressed: heard.openMic ? meantFor(answers.who, heard.openMic.sinceSpoken) : chance("to_rightu"),
      forRightu: chance("for_me") > 0.6 ? "yes" : chance("not_for_me") > 0.6 ? "no" : null,
      complete: heard.openMic ? chance("complete") : 1,
    };
  }

  /** Turns speech into the written instruction the coding agent gets. */
  async instruction(text: string, history: ChatMessage[], terms: string[], to?: Thread, saysModel = false, where?: { app: string; project: string }, model = WRITER): Promise<string> {
    if (to) return this.#passOn(text, terms, to, saysModel, model);
    const earlier = history.length && (await this.#pointsBack(text, history)) ? transcript(history.slice(-4)) : "";
    const written = await this.#writeWell(
      [
        {
          role: "system",
          content:
            "The user speaks English, an Indian language, or a mix. Translate what they said into one clear written instruction for a coding agent, in English only. " +
            "Keep every detail, name, number and limit they gave. Do not add steps, advice or details they did not say. " +
            `The agent gets it as the first message of a new thread, which is being opened${where ? ` in ${where.project} in ${where.app}` : ""}. So leave out everything about opening that thread and where: 'start a new thread', 'tell it to', 'ask it', ${where ? `'in ${where.app}', 'in ${where.project}'` : "and the app, project or folder it is opened in"}. Names of apps and folders stay only when they are part of the work itself. ` +
            (saysModel ? `${NO_MODEL} ` : "") +
            "The words come from speech recognition. If one was clearly a misheard name from this project, write the real name. " +
            `Names in this project that sound like something they said: ${alike(text, terms).join(", ") || "none"}. ` +
            "Output only the English instruction, with no quotes and no introduction. A question stays a question.\n" +
            "Example: \"cart page पे coupon box add करो और checkout को मत छेड़ना\" becomes: Add a coupon box to the cart page. Do not touch checkout.\n" +
            "Example: \"in T3 code open a new thread and ask it to list the biggest folders here\" becomes: List the biggest folders here.\n" +
            "Example: \"in the OpenCode can you start a new thread and ask it which tests are slow\" becomes: Which tests are slow?",
        },
        { role: "user", content: earlier ? `Already dealt with, only here to explain words like "it" and "that". Repeat nothing else from it:\n${earlier}\n\nTranslate only this:\n${text}\n\nThe agent has not seen the earlier part and won't know what "it", "that", "उसको" or "उसके" is. So name the thing in the instruction, for example "Move the search box to the top" and not "Move it to the top".` : text },
      ],
      model,
    );
    return written.replace(/^["“]|["”]$/g, "").trim() || text;
  }

  /** Instructions for agents need a model that follows rules closely. */
  async #writeWell(messages: ChatMessage[], model: string): Promise<string> {
    const options = { maxTokens: 400, temperature: 0.1 };
    const enough = new AbortController();
    const write = async (name: string) => {
      const written = await this.#api.write(messages, { ...options, model: name, signal: enough.signal });
      if (!written) throw new Error("no answer");
      return written;
    };
    const first = write(model);
    const second = new Promise<string>((resolve, reject) => {
      const start = () => write(SECOND_WRITER).then(resolve, reject);
      const timer = setTimeout(start, SLOW_MS);
      first.then(() => clearTimeout(timer), () => (clearTimeout(timer), start()));
    });
    try {
      return await Promise.any([first, second]);
    } catch {
      return this.#api.write(messages, options);
    } finally {
      enough.abort();
    }
  }

  /**
   * Writes a request the way the user would type it in that thread. Which thread it is for has been
   * settled by then, so nothing about that is passed on.
   */
  async #passOn(text: string, terms: string[], to: Thread, saysModel: boolean, model: string): Promise<string> {
    // "Random." only means something next to what the agent just offered.
    const last = to.lastReply?.slice(-1500);
    const needsLast = last && (text.trim().split(/\s+/).length <= 6 || (await this.#pointsBack(text, [{ role: "assistant", content: last }])));
    const written = await this.#writeWell(
      [
        {
          role: "system",
          content:
            "A developer speaks to a voice assistant, which types their request into a thread with a coding agent. You write what gets typed. " +
            `The thread is already open: "${to.title}", project ${to.projectName}, in ${label(to)}. The agent in it reads only your text.\n` +
            "- Write in English, as the developer talking to that agent. The agent is \"you\".\n" +
            "- Leave out where the request goes and who should be asked: the thread, session, app or project it is for, \"the same thread\", \"ask it\", \"tell it\", \"I want you to\". The agent would look for another thread.\n" +
            (saysModel ? `${NO_MODEL}\n` : "") +
            "- Keep every detail, name, number, limit and reason they gave. Names of apps and projects stay when they are part of the work itself.\n" +
            "- Add nothing. A question stays a question.\n" +
            "- If they only answer or pick something the agent offered, write the full choice, so that it makes sense alone. If it isn't clear which one they mean, keep their own words and never guess.\n" +
            `- The words come from speech recognition. If a word was clearly one of these names misheard, write the name: ${alike(text, terms).join(", ") || "none"}.\n` +
            "Output only the text to type, with no quotes.\n\n" +
            "Examples:\n" +
            "In T3 code, get the payments thread to run the linter. -> Run the linter.\n" +
            "Ask the same one if there is a faster way to build. -> Is there a faster way to build?\n" +
            "OpenCode में docs वाले thread को बोलो कि README में OpenCode का setup भी लिख दे -> Also write the OpenCode setup in the README.\n" +
            "And then அதுல review skill-ல run பண்ணு -> Run the review skill.\n" +
            "The second one. (the agent offered Redis or an in-memory cache) -> Use the in-memory cache.\n" +
            "Do that on the other page too. (it isn't clear which of the agent's ideas \"that\" is) -> Do that on the other page too.",
        },
        { role: "user", content: needsLast ? `The agent's last message, only to understand the request:\n"""\n${last}\n"""\n\nThe developer said:\n${text}` : `The developer said:\n${text}` },
      ],
      model,
    );
    // With nothing to write, a model writes about that: "(No text provided)".
    const clean = written.replace(/^["“]|["”]$/g, "").trim();
    return /^[([].*[)\]]$/s.test(clean) ? text : clean || text;
  }

  /**
   * Cuts "do this in the shop and that in the blog" into its orders. It only ever cuts the user's own
   * words. A model that rewrote them once made up a project name, and the work went to the wrong place.
   */
  async split(text: string): Promise<string[]> {
    const pieces = text
      .split(/(?<=[.!?।;])\s+|,\s+|\s+[—–-]\s+|\s+(?=(?:and|then|also|और|फिर|aur|phir)\s)/iu)
      .map((piece) => piece.trim())
      .filter(Boolean);
    if (pieces.length < 2) return [text];
    // "…, and then in OpenCode open a new thread and ask it to…": the second order begins there.
    const at = laterNew(text) ? pieces.findIndex((piece, i) => i > 0 && saysNew(piece)) : -1;
    if (at > 0) return [pieces.slice(0, at).join(" ").replace(/\s+(?:and|then|और|aur)$/iu, ""), pieces.slice(at).join(" ").replace(/^(?:and|then|also|और|फिर|aur|phir)\s+/iu, "")];
    if (pieces.length > 12) return [text];
    const questions: Record<string, PrismQuestion> = {};
    for (let i = 1; i < pieces.length; i++) {
      questions[`p${i}`] = { type: "noul", instructions: `The user gave orders for different threads or projects. Does piece ${i}, "${pieces[i]}", begin an order for another thread or project than the pieces before it?` };
      questions[`w${i}`] = { type: "noul", instructions: `Does piece ${i}, "${pieces[i]}", on its own say what should be done?` };
    }
    const answers = await this.#api.decide({ user_said: text, pieces }, questions);
    const sure = (name: string, least = 0.6) => {
      const answer = answers[name];
      return answer?.type === "noul" && answer.noul > least;
    };
    const parts = [pieces[0]!];
    /** The last piece only named the thread, as in "going back to the blog", so what follows belongs to it. */
    let onlyNamed = false;
    for (let i = 1; i < pieces.length; i++) {
      if (sure(`p${i}`) && !onlyNamed && !/^(?:(?:and|then)\s+)*(?:ask|tell|get|have) (?:it|them)\b/i.test(pieces[i]!)) {
        parts.push(pieces[i]!);
        onlyNamed = JUST_WHERE.test(pieces[i]!) || !sure(`w${i}`, 0.85);
      } else {
        parts[parts.length - 1] += ` ${pieces[i]}`;
        onlyNamed = JUST_WHERE.test(parts.at(-1)!);
      }
    }
    return parts.map((part) => part.replace(/^(?:and|then|also|और|फिर|aur|phir)\s+/iu, "")).filter((part) => part.split(/\s+/).length > 1);
  }

  /** Whether a sentence only makes sense with what was said before. Otherwise the past stays out of it. */
  async #pointsBack(text: string, history: ChatMessage[]): Promise<boolean> {
    const { needed, unnamed } = await this.#api.decide(
      { earlier: transcript(history.slice(-4)), user_said: text },
      { needed: { type: "noul", instructions: "Does user_said use a word like it, that, this, there, same or instead for something that only the earlier part explains?" },
        unnamed: { type: "noul", instructions: "Does user_said say it, that, this, there or same (उसको, उसके, इसको, usko, iska) without naming the thing in user_said itself?" } },
    );
    return Math.max(needed.noul, unnamed.noul) > 0.5;
  }

  /** Which model and effort the user said. `named` without a `model` means it isn't in the list. */
  async pick(text: string, models: Model[], now: Use | null, usual: string[] = [], failing = false): Promise<{ named: boolean; model: Model | null; effort: string | null; between?: Model[]; from?: string; /** The same model from several providers, and they did not say which. */ providers?: Model[] }> {
    const current = models.find((model) => model.id === now?.model) ?? null;
    const from = providerSaid(text, models);
    if (from && current && !namesBrand(text) && /\bsame model\b|\bprovider\b/i.test(text)) return { named: true, model: sameFrom(current, from, models), effort: null, from };
    // "Change the provider", and not to which one. Only the others can be meant.
    if (!from && current && changesProvider(text)) {
      const wanted = namesBrand(text) ? (chooseModel(text, likelyModels(text, models, [current.provider, ...usual])).model ?? current) : current;
      const others = doubles(wanted, models).filter((one) => one.provider !== current.provider);
      return { named: true, model: others.length === 1 ? others[0]! : null, effort: null, providers: others };
    }
    // A provider that just failed is no reason to use it again.
    const order = failing ? usual.filter((one) => one !== current?.provider) : [...new Set([current?.provider, ...usual].filter((one) => one !== undefined))];
    const there = from ? likelyModels(text, models.filter((model) => model.provider === from), order) : [];
    const likely = there.length ? there : likelyModels(text, models, order);
    const efforts = [...new Set([...EFFORTS, ...[...likely, ...(current ? [current] : [])].flatMap((model) => model.efforts)])];
    const answers = await this.#api.decide({ user_said: text, model_now: current?.name ?? null }, {
      named: { type: "noul", instructions: "Does the user name an AI model or a brand of models to use, such as Opus, GPT, DeepSeek, Llama, Mistral or Qwen? Also one that is unknown or not in the list. Only naming an effort or variant, such as high, is not that." },
      says_effort: { type: "noul", instructions: "Does the user say an effort, reasoning level or variant in words, such as low, medium, high, extra high or max?" },
      effort: { type: "choice", instructions: "Which effort, reasoning level or variant does the user want? 'xhigh' is said as extra high or X high.", criteria: Object.fromEntries([["none", "They did not say one"], ...efforts.map((effort) => [`e_${effort}`, effort === "xhigh" ? "extra high (xhigh)" : effort])]) as Record<string, string> },
      ...(likely.length > 1 && { model: { type: "choice", instructions: "Which model does the user want? Names may be misheard. Without a version, choose the newest one of that name.", criteria: { none: "None of these", ...Object.fromEntries(likely.map((model, i) => [`m${i}`, model.name])) } as Record<string, string> } }),
    } as Record<string, PrismQuestion>);
    const named = (answers.named?.type === "noul" && answers.named.noul > 0.5) || (likely.length > 0 && namesBrand(text));
    const saysEffort = answers.says_effort?.type === "noul" && answers.says_effort.noul > 0.5;
    const effort = saysEffort && answers.effort?.type === "choice" && answers.effort.choice !== "none" ? answers.effort.choice.slice(2) : null;
    if (!named) return { named, model: null, effort };
    // The words settle it nearly always. With eight kinds of one model, a model is sure of none of them.
    const { model, between } = chooseModel(text, likely);
    const via = there.length ? { from } : {};
    if (model || !between.length) return { named, model, effort, ...via };
    const choice = answers.model?.type === "choice" && answers.model.choice !== "none" && (answers.model.probabilities[answers.model.choice] ?? 0) > 0.7 ? (likely[Number(answers.model.choice.slice(1))] ?? null) : null;
    return { named, model: choice, effort, ...via, ...(!choice && { between }) };
  }

  /** The new name in "call this one the payments fix". */
  async newName(text: string, thread: Thread): Promise<string> {
    const name = await this.#writeWell([
      { role: "system", content: `The user wants to rename the thread "${thread.title}". Output only the new name they said, exactly as they said it, starting with a capital letter, with no quotes and no full stop. If they gave none, output NONE.` },
      { role: "user", content: text },
    ], WRITER);
    const clean = name.split("\n")[0]!.replace(/^["“']|["”'.]+$/g, "").trim().slice(0, 80);
    return clean === "NONE" ? "" : clean;
  }

  async title(text: string): Promise<string> {
    const title = await this.#api.write(
      [
        { role: "system", content: "Write a title in English for the work in this request. Name only the work itself, never the app, the thread, the folder or the AI model it runs on. 2 to 5 words, sentence case, no quotes, no full stop. Output only the title." },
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
    let left = this.brief && event.type !== "question" ? 1 : event.type === "finished" ? enough(event.thread.lastReply ?? "") : event.type === "answer" ? 5 : event.type === "question" ? 3 : 2;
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
        { role: "system", content: `${VOICE}${this.brief ? BRIEF : ""}\n${this.#writing[style]}\n\n${ANNOUNCE[event.type]}` },
        { role: "user", content: JSON.stringify(facts(event)) },
      ],
      { maxTokens: event.type === "finished" || event.type === "answer" ? 320 : 220, ...(signal && { signal }) },
    );
  }

  /**
   * Whether the answer is in what a thread has already written. Asked separately, because a model
   * that is busy answering would sooner make something up than say it is missing.
   */
  async knows(question: string, thread: Thread, messages: Message[]): Promise<{ known: boolean; couldKnow: boolean }> {
    const { known, could } = await this.#api.decide(
      { question, thread: { title: thread.title, project: thread.projectName, status: thread.status }, conversation: conversation(messages, 16_000) },
      { known: { type: "noul", instructions: "Does the conversation contain the information the user wants? They may have said 'ask the thread about it'. Only the information counts, not who gives it. For 'the last update' or 'what did it do', the agent's latest message is enough." },
        could: { type: "noul", instructions: "Could a coding agent that can read this project's files and history find out what the user wants to know? Not for meetings, people, the weather or anything outside the project." },
      },
    );
    return { known: messages.length > 0 && known.noul > 0.55, couldKnow: could.noul > 0.5 };
  }

  /** Answers from what a thread has written. */
  answer(question: string, thread: Thread, messages: Message[], history: ChatMessage[], style: Style, more: boolean, signal?: AbortSignal): AsyncGenerator<string> {
    return this.#api.sentences(
      [
        {
          role: "system",
          content:
            `${VOICE}${this.brief ? BRIEF : ""}\n${this.#writing[style]}\n\n` +
            (more
              ? "The user wants more detail than you gave before. Give the next most important details in 3 to 6 short sentences, without repeating what you said. "
              : "Answer the user's question in 1 to 4 short sentences. Start with the answer itself. ") +
            "In the conversation below, the agent working on this thread reports what it did. The question is meant for that agent, and you answer for it. You are not the agent: say \"it changed\", never \"I changed\". " +
            "\"What is open\" means unfinished work, things not tested and questions waiting for the user, not network ports. " +
            "Use only this conversation. Say exact names, numbers and results when they matter. Mention anything that failed, was not checked or is still open if it affects the answer.\n\n" +
            `Thread "${thread.title}" in ${thread.projectName}, ${thread.status}:\n${conversation(messages, 16_000)}` +
            (history.length ? `\n\nWhat you and the user said aloud:\n${transcript(history)}` : ""),
        },
        { role: "user", content: question },
      ],
      { maxTokens: 400, temperature: 0.1, ...(signal && { signal }) },
    );
  }

  /** Answers how things are going, or a bit of small talk. */
  reply(text: string, threads: Thread[], focus: Thread | null, history: ChatMessage[], style: Style, signal?: AbortSignal): AsyncGenerator<string> {
    const report = situation(threads.slice(0, KNOWN_THREADS), focus);
    return this.#api.sentences(
      [
        {
          role: "system",
          content:
            `${VOICE}${this.brief ? BRIEF : ""}\n${this.#writing[style]}\n\nAnswer the user using only the facts below. One or two short sentences are enough for a general question. If they ask what several threads did or what is open, give each one its own short sentence with its result and what is open. ` +
            "You may explain in plain words what a command in the facts does. If the facts don't have the answer, say you don't know. Never say something is done unless its status is finished. " +
            "If they ask how things are in general, say the first line of the facts in your own words, then name only the threads that are waiting or working, or the latest one if there are none.\n\n" +
            `Facts, where "you" is the user:\n${report}` +
            (history.length ? `\n\nThe conversation so far:\n${transcript(history)}` : ""),
        },
        { role: "user", content: text },
      ],
      { maxTokens: 360, temperature: 0.1, ...(signal && { signal }) },
    );
  }
}

export type Announcement =
  | { type: "approval"; thread: Thread; title: string; detail: string; effect?: string }
  | { type: "question"; thread: Thread; question: Question }
  /** `asked` is what the user had told this thread to do, `told` what they already heard about it. */
  | { type: "finished"; thread: Thread; asked?: string; told?: string }
  /** The thread was asked something, and this is its reply. */
  | { type: "answer"; thread: Thread; asked: string }
  | { type: "failed"; thread: Thread }
  | { type: "progress"; thread: Thread; text: string };

const VOICE =
  "You are Rightu, a voice that keeps a developer up to date on their coding agents. Your words are spoken aloud, so they must be short, plain and natural, like a teammate talking. " +
  "You only pass on what the agents did. Never say \"I changed\" or \"I tested\" about their work: say \"it changed\", or leave out who did it. " +
  "No lists, no symbols, no code, no file paths longer than a file name. Never invent anything. Don't call it \"the agent\" when the task's own name says it better.";

const BRIEF = " The user is in a hurry: one short sentence of at most 15 words, only the result.";

const ANNOUNCE: Record<Announcement["type"], string> = {
  approval:
    "The agent wants to do something and is waiting for permission. In one sentence of at most 20 words, name the task briefly and say in plain words what it wants to do and to what. " +
    "'effect' is checked and true. If it deletes, changes, sends or installs something, say what. If it does none of these, don't mention deleting or changing at all. Don't ask a question.",
  question: "The agent is asking the user something. Say the question, then the options with their numbers, like 1 Postgres, 2 SQLite, in at most two sentences. Keep option names exactly as written.",
  finished:
    "The agent finished. The user is not looking at the screen. If 'user_asked_for' is there, start by giving exactly what they asked for, such as the link, the reason or the number, and say plainly if a part was not done. " +
    "Then what they need to know, most important first: the result, with the names and numbers that matter; " +
    "then anything that failed, was not tested or is still open; then any question or decision it wants from them. Use 2 to 5 short sentences, and fewer if there is little to say. " +
    "Leave out file lists, code and how it went about it. Never repeat something from 'user_already_heard' unless it changed. Call something live, tested or done only if agent_said says so.",
  answer: "The user asked the thread a question, and 'agent_said' is its reply. Give the answer in 1 to 5 short sentences, starting with the answer itself. Keep exact names, numbers and results. Mention what is still open if the reply does.",
  failed: "The agent failed. In at most 20 words, say which task failed and why.",
  progress: "The agent is still working. In at most 12 words, say what it found or is doing now.",
};

/** Words that can bring bad news, or a question. */
const CATCH = /\b(?:but|not|no|never|only|still|however|except|though|unless|until|so|because|need\w*|could|should|would|fail\w*|error\w*|broken|missing|skipped)\b|n't\b|[?;]/i;
/** At most this many sentences about a report. After short, good news the model fills up with things like "It is live". */
export const enough = (report: string): number => (report.length < 100 && !CATCH.test(report) ? Math.max(1, report.split(/[.!?।](?:\s|$)|\n+/).filter((part) => /\p{L}/u.test(part)).length) : 5);

function facts(event: Announcement): object {
  const thread = { task: event.thread.title, project: event.thread.projectName };
  switch (event.type) {
    case "approval":
      return { ...thread, wants_to: event.title, exactly: event.detail.slice(0, 800), effect: event.effect };
    case "question":
      return { ...thread, question: event.question.text, options: event.question.options.map((option, i) => `${i + 1}. ${option.label}`), can_pick_several: event.question.multiple };
    case "finished":
      return { ...thread, ...(event.asked && { user_asked_for: event.asked }), ...(event.told && { user_already_heard: event.told }), agent_said: event.thread.lastReply?.slice(0, 6000) ?? "It finished without a message." };
    case "answer":
      return { ...thread, user_asked: event.asked, agent_said: event.thread.lastReply?.slice(0, 6000) ?? "It gave no reply." };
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
      .slice(0, status === "waiting" || status === "running" ? 10 : 8)
      .map((thread) => {
        const more = thread.key === focus?.key ? 1500 : 500;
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
  if (pending.kind === "approval") return { permission_to: pending.title, exactly: pending.detail.slice(0, 600), possible_answers: ["yes, once", ...(pending.always ? [pending.always.scope === "thread" ? "always in this thread" : `always, for ${pending.always.covers.join(", ")} in this project`] : []), "no"] };
  return { question: question?.text ?? "", options: question?.options.map((option, i) => `${i + 1}. ${option.label}`) ?? [] };
}

function pickOptions(question: Question, chances: number[]): string[] {
  const picked = question.options.map((option, i) => ({ label: option.label, chance: chances[i] ?? 0 })).filter((option) => option.chance > 0.6);
  if (question.multiple) return picked.map((option) => option.label);
  // Two likely options for a pick-one question means it isn't clear yet.
  return picked.length === 1 ? [picked[0]!.label] : [];
}

/**
 * Right after Rightu spoke, a short "and is that open to everyone?" sounds like thinking aloud, but it is
 * nearly always a reply. So then only talk to other people and sound from a video count against it.
 */
function meantFor(who: PrismAnswer | undefined, sinceSpoken: number | null): number {
  if (who?.type !== "choice") return 0;
  const { assistant = 0, self = 0 } = who.probabilities;
  return sinceSpoken !== null && sinceSpoken < 30 ? Math.min(1, assistant + self * 0.6) : assistant;
}

/** Kinds that only tell the user something, and kinds that give an agent work. */
const TELLING: Kind[] = ["question", "status", "more", "repeat"];
const WORK: Kind[] = ["new_task", "follow_up", "redirect"];

/**
 * The likeliest kind. Doubt between two ways of asking, or two ways of giving work, is no reason to
 * make the user say it again. "Find out why it fails and tell me" is both, and the thread can do both.
 */
function bestKind(answer: PrismAnswer | undefined): { id: string; p: number } | null {
  if (answer?.type !== "choice") return null;
  const p = answer.probabilities;
  const sum = (kinds: Kind[]) => kinds.reduce((total, kind) => total + (p[kind] ?? 0), 0);
  const best = (kinds: Kind[]) => kinds.reduce((a, b) => ((p[b] ?? 0) > (p[a] ?? 0) ? b : a));
  const top = p[answer.choice] ?? 0;
  const group = [TELLING, WORK].find((kinds) => kinds.includes(answer.choice as Kind));
  if (!group || top >= 0.5) return { id: answer.choice, p: top };
  if (sum(group) >= 0.5) return { id: best(group), p: sum(group) };
  const either = sum(TELLING) + sum(WORK);
  return either >= 0.6 ? { id: best(WORK), p: either } : { id: answer.choice, p: top };
}

function writingIn(language: Language): string {
  if (language.lines === ENGLISH) return "Speak simple English.";
  return (
    `Speak the everyday ${language.name} that developers speak with each other, mixed with English. ` +
    `Write ${language.name} words in their own script and English or technical words in Latin letters, for example: ${language.example}`
  );
}

const gist = (text: string) => text.replace(/\s+/g, " ").slice(0, 160);

const label = (thread: Thread) => (thread.agent === "t3code" ? "T3 Code" : "OpenCode");

/** The newest messages that fit, oldest first. Long ones keep their start and their end. */
function conversation(messages: Message[], room: number): string {
  const lines: string[] = [];
  for (const { from, text } of messages.toReversed()) {
    const most = Math.min(6000, room);
    if (most < 200) break;
    const short = text.length > most ? `${text.slice(0, most * 0.7)}\n[...]\n${text.slice(-most * 0.3)}` : text;
    lines.unshift(`${from === "user" ? "User" : "Agent"}: ${short}`);
    room -= short.length;
  }
  return lines.join("\n\n");
}

function transcript(history: ChatMessage[]): string {
  return history.slice(-6).map((message) => `${message.role === "user" ? "User" : "Assistant"}: ${message.content.slice(0, 300)}`).join("\n");
}

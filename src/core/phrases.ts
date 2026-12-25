// Short lines Rightu says straight away, without waiting for a model.

export type Style = "hinglish" | "english";

const LINES = {
  started: ["ठीक है, शुरू कर रहा हूँ।", "On it."],
  sent: ["ठीक है, बता दिया।", "Okay, passed it on."],
  redirected: ["ठीक है, plan बदल दिया।", "Okay, changing course."],
  stopped: ["रोक दिया।", "Stopped."],
  approved: ["ठीक है, allow कर दिया।", "Okay, allowed."],
  denied: ["ठीक है, मना कर दिया।", "Okay, I said no."],
  answered: ["ठीक है, भेज दिया।", "Okay, sent."],
  approvalAgain: ["साफ़ नहीं हुआ। Allow करूँ, हाँ या ना?", "I didn't get a clear answer. Allow it, yes or no?"],
  answerAgain: ["कौन सा option चुनूँ?", "Which option should I pick?"],
  notHeard: ["कुछ सुनाई नहीं दिया।", "I didn't hear anything."],
  notSure: ["समझ नहीं आया। फिर से बोलोगे?", "I didn't get that. Say it again?"],
  nothingRunning: ["अभी कुछ चल नहीं रहा।", "Nothing is running right now."],
  whichThread: ["कौन सा thread?", "Which thread?"],
  whichProject: ["कौन से project में?", "Which project?"],
  noProject: ["पहले coding app में एक project खोलो।", "Open a project in your coding app first."],
  failed: ["वो नहीं हो पाया।", "That didn't go through."],
  changed: ["वो request अब नहीं है।", "That request is already gone."],
  notConnected: ["Coding app से connection नहीं है।", "I'm not connected to your coding app."],
} as const satisfies Record<string, readonly [string, string]>;

export type Phrase = keyof typeof LINES;

export function phrase(name: Phrase, style: Style): string {
  return LINES[name][style === "hinglish" ? 0 : 1];
}

/** Answer in the language the last sentence was spoken in. */
export function styleOf(text: string): Style {
  if (/[\u0900-\u097F]/.test(text)) return "hinglish";
  return /\b(hai|karo|kar|nahi|haan|kya|aur|mein|abhi|bhi|wala)\b/i.test(text) ? "hinglish" : "english";
}

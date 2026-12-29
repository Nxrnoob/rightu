// Checks on the words themselves. A model is good at what somebody means, but it should not decide
// alone when a mistake stops work, allows too much or sends something to the wrong place.
import type { Control } from "./director.ts";
import { romanize } from "./romanize.ts";

const word = (list: string) => new RegExp(`(?<![\\p{L}\\p{M}])(?:${list})(?![\\p{L}\\p{M}])`, "iu");

/** Its name, also the ways speech recognition writes it. */
export const NAME = /^\W*(?:hey|hi|ok|okay|ओके|हे|अरे)?\W*(?:right ?(?:u|tu|to|too|two|you)|right[uo]h{0,2}|raitu|raitoo?|ritu|राइटू|राइट ?(?:टू|तू|यू)|राईटू)(?![\p{L}\p{M}])/iu;

/** What was said, without calling Rightu first. */
export function withoutName(text: string): string {
  const rest = text.replace(NAME, "").replace(/^[\s,.!?:;-]+/, "");
  return /[\p{L}\p{N}]/u.test(rest) ? rest : text;
}

const THREAD = "thread|threads|session|chat|conversation|थ्रेड|त्रेड";
/** Asking for a new thread. "A new page" or "the new Sonnet" is not that. */
const NEW_THREAD = new RegExp(`(?<!(?:the|that|this|my)\\s)(?<![\\p{L}\\p{M}])(?:new|another|separate|fresh|brand-?new|naya|nayi|naye|नया|नयी|नई|नए|नये|अलग|नवीन|नवा|नवी|புது|புதிய|కొత్త|ಹೊಸ|নতুন)\\s+(?:[\\p{L}\\p{M}\\p{N}.-]+\\s+){0,2}(?:${THREAD}|one)(?![\\p{L}\\p{M}])`, "iu");
export const saysNew = (text: string): boolean => NEW_THREAD.test(text);

/** The thread itself, and not something in the user's software. */
const IT = `(?:it|this|that|them)(?=[\\s.,!?]*$|[.,!?])|(?:this|that|the|my) (?:\\S+ ){0,5}(?:${THREAD}|one)`;
const CONTROL_WORDS: Record<Control, RegExp> = {
  archive: word(`(?:archive|hide|put away) (?:${IT})|put (?:it|this|that|them) away|(?:archive|आर्काइव) (?:कर\\S*|kar\\S*)|^archive[.!]?$`),
  unarchive: word("unarchive|undo|restore|bring (?:\\S+ ){0,6}back|वापस"),
  rename: word("rename|(?:call|name) (?:it|this|that)|(?:new )?(?:name|title)|नाम|naam"),
  compact: word(`(?:compact|shorten) (?:${IT})|(?:free up|make (?:some |more )?room)|compact (?:कर\\S*|kar\\S*)|^compact[.!]?$`),
  plan: word("plan|planning|प्लान"),
  build: word("(?:leave|exit|out of|stop|end|turn off|no more) (?:the )?plan\\w*|plan mode (?:off|बंद)|build mode|can make changes|start making changes|go ahead and (?:implement|build|do) (?:it|that)"),
  forget: word("forget|take (?:it|that|this) back|cancel|drop|unsend|(?:don't|do not) send|भूल|मत भेज\\S*"),
  changes: word("files?|lines?|diff"),
  other: word("fork|pin|unpin|snooze|share|fast mode|full access|access mode|permission mode"),
};
/** Whether the words really name this control. "Stop" alone never archives anything. */
export const namesControl = (control: Control, text: string): boolean => CONTROL_WORDS[control].test(text);

/** Allowing more than this one time has to be said in so many words. */
const FOR_ALL = word("always|every ?time|from now on|(?:don't|do not|stop) ask\\w*|(?:whole|entire|rest of (?:the|this)) (?:thread|session|run|chat)|(?:this|the) (?:thread|session|run)|all (?:the |of the )?(?:access|permissions?)|(?:everything|anything|whatever) (?:that )?it asks\\w*|हमेशा|हर बार|पूरे thread|எப்பவும்|எப்போதும்");
/** Settings of a thread that can't be changed by voice yet. */
export const unsupported = (text: string): boolean => word(`fast mode|full access|access mode|permission mode|(?:delete|remove) (?:this|that|the) (?:\\S+ ){0,4}(?:${THREAD})(?!\\s+(?:button|link|icon|option|menu|page|dialog|endpoint|route|function|variable))`).test(text);
export const undoes = (text: string): boolean => word("undo|revert|roll ?back").test(text);
export const bringsBack = (text: string): boolean => word("bring (?:\\S+ ){0,6}back|unarchive|वापस (?:ला\\S*|कर\\S*)").test(text);

/** "Always", and not only "everything in this thread". */
export const saysAlways = (text: string): boolean => word("always|every ?time|from now on|(?:don't|do not|stop) ask\\w*|हमेशा|हर बार|எப்பவும்|எப்போதும்").test(text);
/** "What are my options?", while a request waits. */
export const asksChoices = (text: string): boolean => /\b(?:options?|choices|what can i (?:say|answer|choose))\b/i.test(text) && text.trim().split(/\s+/).length <= 10;
export const allowsAll = (text: string): boolean => FOR_ALL.test(text);

export const saysNow = (text: string): boolean => word("right now|right away|immediately|straight away|urgent\\w*|while (?:you're|you are|it's|it is) at it|before you (?:go on|continue|finish)|अभी|तुरंत|abhi").test(text);

/** "Yes, and also run the linter" has work after the yes. */
export const addsMore = (text: string): boolean => word("and also|also|and then|but|और|लेकिन|aur|lekin").test(text) && text.trim().split(/\s+/).length > 4;

export const lets = (text: string): boolean => word("never ?mind|default|usual|same (?:one|model)|whatever|any(?:thing)?|doesn't matter|छोड़ो|रहने दो|chhodo|rehne do").test(text);

const VAGUE = new Set("the that this my same current last latest previous new other another next first second third right wrong whole entire open opencode code t3 one old only a an every each any which".split(" "));
/** "The worker thread" and "the user session" are things in somebody's code. */
const IN_CODE = new Set("worker main ui gui background render kernel event io network audio system os python java user browser http tcp chat delete archive rename close pin".split(" "));
/** The name in "the search index thread", when somebody names a thread. Not "the same thread" or "the OpenCode thread". */
export function threadNamed(text: string): string | null {
  const plain = romanize(text).toLowerCase();
  const found =
    /(?:^|\s)(?:the|that|my|in|to)\s+((?:[\p{L}\p{N}'.-]+\s+){1,5}?)(?:thread|session|chat)(?![\p{L}])(?!\s+(?:button|variable|pool|count|id|timeout|safe|safety|name|list|page|menu|token|cookie|storage)\b)/iu.exec(plain) ??
    // "Go with the wave one" picks something. "Ask the wave one" and "in the wave one, …" name a thread.
    /(?:^|\s)(?:ask|tell|stop|kill|pause|archive|rename|open)\s+(?:the|that|my)\s+((?:[\p{L}\p{N}'.-]+\s+){1,4}?)one(?![\p{L}])/iu.exec(plain) ??
    /^\W*(?:in|for|on)\s+(?:the|that|my)\s+((?:[\p{L}\p{N}'.-]+\s+){1,4}?)one\s*,/iu.exec(plain) ??
    /((?:[\p{L}\p{N}.-]+\s+){1,3})(?:wale|wala|wali|vale|vala|vali)\s+(?:thread|session|chat|ko|mein|me|se)/iu.exec(plain);
  const words = (found?.[1] ?? "").split(/\s+/).filter((part) => part && !VAGUE.has(part) && !/^(?:in|to|of|for|on|with|ask|tell|and)$/.test(part));
  return words.length && !words.some((one) => IN_CODE.has(one)) ? words.join(" ") : null;
}

/** "This one", as the answer to "which thread?". */
export const meansHere = (text: string): boolean => text.trim().split(/\s+/).length <= 6 && word("this|this one|here|current|the one we're in|yes|yeah|yep|इसी|यही|यहीं|हाँ|हां|isi|yahi|haan").test(text);

/** The folder in "in the Downloads folder". Not the one in "but not in the shop folder". */
export function folderNamed(text: string): string | null {
  const found = [...text.matchAll(/(\bnot\s+)?(?:\b(?:in|inside|under|to|the|my|a|uh|um)\s+)+([\p{L}\p{N}_.-]+(?:\s+[\p{L}\p{N}_.-]+)?)\s+(?:folder|directory|फोल्डर)/giu)];
  const names = found.filter(([, not]) => !not).map(([, , name]) => name!.replace(/^(?:(?:in|inside|under|to|the|my|a|uh|um)\s+)+/i, ""));
  return names.findLast((name) => !/^(?:local|this|that|same|current|project|right|new|other|another|any|which|it|its)$/i.test(name)) ?? null;
}

const LEVELS = new Set("low medium high xhigh max maximum minimal".split(" "));
const AROUND = new Set("change set switch put turn variant effort reasoning thinking level".split(" "));
const FILLER = new Set("then can could would you the a an uh um it its this that to from just on in of for at with extra x please now okay ok and i want make normal back only so be up down thread session one instead iska isko uska usko iski uski isaka isako usaka usako isaki usaki is ise ko pe par pr me mein ka ki ke kar karo kardo do de dena kijiye wala wale".split(" "));

/** "Make it extra high": nothing but an effort and the small words around it. `known` are the words of the thread, project and app it is for. */
export function onlyAnEffort(text: string, known: string[] = []): boolean {
  // Long and short vowels are written in several ways.
  const split = (line: string) => (romanize(line).toLowerCase().match(/[\p{L}]+/gu) ?? []).map((one) => one.replace(/aa/g, "a").replace(/ee/g, "i"));
  const names = new Set([...known.flatMap(split), "open", "code", "opencode", "t"]);
  const words = split(withoutName(text));
  return words.length < 20 && words.some((one) => LEVELS.has(one)) && words.some((one) => AROUND.has(one)) && words.every((one) => LEVELS.has(one) || AROUND.has(one) || FILLER.has(one) || names.has(one));
}

/** Without "open the docs thread and then", which only says where. */
export const withoutOpening = (text: string): string => text.replace(/^\W*(?:open|go to|in|take|switch to) (?:the |my |that )?(?:\S+ ){0,5}?(?:thread|session|chat)[\s,]+(?:and |then |just )*/i, "");

/** "Change the docs thread to Sonnet": one clause that only sets something. */
export function onlySets(text: string): boolean {
  const said = withoutOpening(withoutName(text)).replace(/^(?:(?:okay|ok|now|then|so|can you|could you|please|just|uh|um|i want you to)[\s,]+)*/i, "");
  return /^(?:change|switch|set|use|put|move|make)\b[^,;]*$/i.test(said) && !/\b(?:and|then|so that|while)\b/i.test(said) && !/\bto (?:fix|run|check|write|add|find|make|build|test|review|look|do|read|update|create|clean|remove|refactor|finish)\b/i.test(said);
}

const AGAIN = word("again|retry|rerun|once more|फिर से|दोबारा|phir se|dobara");
/** "…and ask it to…" always carries work, however much is said about opening the thread. */
const ASKS_IT = /\b(?:ask|tell|get|have) (?:it|them|that one) (?:to |if |whether |how |what |why |which |where |about )|(?:बोलो|बोल दो|पूछो|कहो|bolo|pucho|poocho|kaho)\s+(?:कि|ki)\s+\S+/iu;
/** "run பண்ணு", "check చేయి", "test ಮಾಡು". Opening something is no work. */
const DOES = /(?<!open )(?<!\p{L})(?!open\b)[a-z]{2,}\s+(?:பண்ண|செய்|చేయ|చెయ్|ಮಾಡ)/iu;
export const carriesWork = (text: string): boolean => AGAIN.test(text) || ASKS_IT.test(text) || DOES.test(text);
/** A question for a thread, however much is said about the thread around it. */
export const asksSomething = (text: string): boolean => /\b(?:where|what|why|how|when)\b/i.test(text);

/** "…and then ask it to": more is coming, whatever a model thinks. */
export const dangles = (text: string): boolean => /(?:^|\s)(?:to|the|a|an|and|with|for|of|or|but|uh|um|then|so|because|if|my|और|कि|लेकिन|aur|ki)[\s.,…]*$/iu.test(text.trim());

/** The answer to "was that for me?". Thinking on aloud is not one. */
export const saysYes = (text: string): boolean => text.trim().split(/\s+/).length <= 8 && word("yes|yeah|yep|yup|sure|of course|for you|to you|correct|do it|go ahead|हाँ|हां|जी|haan|ஆமா|ஆமாம்|అవును|ಹೌದು|হ্যাঁ|हो|होय").test(text);

/** A new thread is asked for after something else was said, so there may be two orders. */
export const laterNew = (text: string): boolean => (NEW_THREAD.exec(text)?.index ?? 0) > 60;

/** "Actually on the media thing" only says where. */
export const JUST_WHERE = /^(?:(?:actually|okay|ok|now|and|so|then|also)\s+)*(?:on|in|for|about|with|(?:going )?back to)\s+(?:\S+\s*){1,5}$/iu;

/**
 * "Kill the old server" is work, and "kill it" stops the agent. `titles` are the names of threads.
 * A bare stop never gets here as work.
 */
export function stopsSomethingElse(text: string, titles: string[]): boolean {
  const what = /^\W*(?:(?:please|okay|ok|just|now|and|then|so|can you|could you|uh|um)[\s,]+)*(?:stop|kill|cancel|drop|end)\s+(.+)$/is.exec(withoutName(text))?.[1]?.toLowerCase();
  if (!what || /^(?:it|this|that|them|everything|all|both|now|there|here|please|right|stop|working|running|talking|speaking|reading|what|whatever|immediately|for now)\b/.test(what)) return false;
  if (new RegExp(`(?<![\\p{L}])(?:${THREAD}|one|ones|agents?|tasks?|run|job|work)(?![\\p{L}])`, "iu").test(what)) return false;
  const names = new Set(titles.flatMap((title) => romanize(title).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []));
  const said = (what.match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((one) => !["the", "and", "that", "with", "from"].includes(one));
  // "Stop dark mode" is the dark mode thread. "Stop the dev server and start it again" says more than a name.
  return !(said.length > 0 && said.length <= 4 && said.some((one) => names.has(one)));
}

/** Without the name of a model, a level counts only next to one of these. "Font size to medium" is work. */
export const aboutEffort = (text: string): boolean => word("effort|variant|reasoning|think(?:ing)? (?:level|effort|mode|budget|harder|more|less|longer)|harder").test(text);
export const saysLevel = (text: string): boolean => text.trim().split(/\s+/).length <= 7 && word("low|medium|high|max|maximum").test(text);
export const namesBrand = (text: string): boolean => word("opus|sonnet|haiku|fable|claude|gpt|codex|luna|deep ?seek|glm|kimi|gemini|helium|qwen|llama|grok|mistral|nemotron|minimax").test(text);

/** "Do the same in the payments thread", or "and the login one too". */
export function sameAgain(text: string): boolean {
  const said = text.trim();
  return (
    (said.split(/\s+/).length <= 10 && /\b(?:do|run|same) (?:the |that )?(?:same|too|there)\b|\bthe same\b/i.test(said) && !/\bthe same (?:thread|file|page|way)\b/i.test(said)) ||
    /^(?:and\s+)?(?:(?:in|for|on)\s+)?(?:the|that)\s+(?:[\p{L}\p{N}-]+\s+){1,4}(?:too|as well)\W*$/iu.test(said) ||
    /(?:वाले|वाली|wale|wali)\s+(?:thread\s+)?(?:में|को|mein|me|ko)\s+(?:भी|bhi)\W*$/iu.test(said)
  );
}

/** "Rename it to useAuth" is about a name in the code. */
export const namesCode = (text: string): boolean => /\b(?:[a-z]+[A-Z]\w*|\w+[._/]\w+)\b/.test(text);

/** Really asks to open a thread, when no work is given. */
export const opensThread = (text: string): boolean => saysNew(text) || folderNamed(text) !== null || /\b(?:open|start|create)\b[^.]*\b(?:thread|session|chat|one|it)\b|खोल|\bkhol/iu.test(text);

/** "Can you change the model then?", without saying to which one. */
export const changesModel = (text: string): boolean => /\b(?:change|switch|pick|choose|try|use|set)\b[^.]{0,24}\bmodels?\b|\b(?:another|different|other|new) model\b|\bmodel\s+(?:बदल|badal|change)|\bsame model\b[^.]*\bprovider\b|\b(?:change|switch|use)\b[^.]{0,24}\bprovider\b[^.]{0,12}\b(?:open ?code|hyper|antigravity|claude|codex|openrouter|anthropic)/iu.test(text);
/** "Change the provider", without saying to which one. */
export const changesProvider = (text: string): boolean => /\b(?:change|switch|try|use)\b[^.]{0,24}\bproviders?\b|\b(?:another|different|other) provider\b/i.test(text);
/** "What DeepSeek models are available in T3 Code?" Only asks what there is, and changes nothing. */
export function asksModels(text: string): boolean {
  if (/(?:कौन|kaun)[\s-]?(?:सा|से|सी|sa|se|si)/iu.test(text) && /models?|providers?|मॉडल|प्रोवाइडर/iu.test(text) && /available|हैं|मिल|hain|mil/iu.test(text)) return true;
  const point = toThePoint(text).replace(/^(?:in|on) (?:the )?(?:t3|open) ?code,?\s*/i, "").replace(/^(?:(?:can|could|would) you|please|just|also)\s+/i, "");
  if (!/^(?:list|tell me|show me|give me|say|which|what|how many|is|are|do|does|any)\b/i.test(point) || changesModel(point)) return false;
  const there = /\bavailable\b|\b(?:are|is) there\b|\b(?:do|does|can) (?:i|we|t3|open ?code)\b[^.?]{0,24}\b(?:have|use|pick|choose|offer|switch)\b|^(?:list|show me|give me)\b/i.test(point);
  return there && (/\b(?:models?|providers?)\b/i.test(point) || (namesBrand(point) && /\bavailable\b/i.test(point)));
}
/** "In the same thread": the one they are in, whatever else the sentence sounds like. */
export function sameThread(text: string): boolean {
  const rest = text.replace(/\b(?:the |that |this )?(?:same|this|current) (?:thread|session|chat)\b|(?:इसी|उसी|isi|usi) (?:thread|session|chat|थ्रेड)/giu, " ");
  // "In the docs thread, and then in the same thread…" is about the docs.
  return rest !== text && !threadNamed(rest);
}
/** "Use the Gemini Helium model in Antigravity and ask it to…" */
export const usesModel = (text: string): boolean => namesBrand(text) && /\b(?:use|using|with|on)\b[^.]{0,50}\bmodel\b/i.test(text);
/** Without what comes before the order itself: "Yeah, that was my fault. Can you change that to…" */
export function toThePoint(text: string): string {
  return text
    .replace(/,?\s*\b(?:uh+|um+|hmm+)\b,?\s*/gi, " ")
    .trim()
    .replace(/^[^.?!]*\b(?:my (?:fault|bad|mistake)|sorry)[.!]\s*/i, "")
    .replace(/^in (?:the )?(?:t3|open) ?code,? you (?:just )?(?:ran|started|opened|sent|made)\b[^.?!,]*[.?!,]\s*/i, "")
    .replace(/^(?:(?:so|and|now|then|yeah|yes|okay|ok|alright|right)\b[,\s]*)+/i, "")
    .replace(/^in (?:that|it)(?: one| thread)?,? (?=i want|can you|change|switch|use)/i, "");
}

const FOR_MODEL = /open ?code['’]?s? (?:go|zen|models?|subscription|provider)\b|\b(?:models?|go|subscription|provider) (?:in|from|of|on|under) (?:the )?open ?code\b|\bprovider (?:to|as|is) (?:the )?open ?code\b/giu;
/** "DeepSeek in OpenCode Go" says where the model comes from, and not which app the thread is in. */
export function appIsForModel(text: string): boolean {
  const rest = text.replace(FOR_MODEL, " ");
  return rest !== text && !/open ?code/i.test(rest);
}

/** Really says to allow it, and not just "yeah". Also the ways speech recognition writes it. */
export const saysAllow = (text: string): boolean => word("allow\\w*|permit|approve|accept|grant\\w*|always|अलाउ|एलाउ|अलाऊ|आलोट|आलाउ|हमेशा").test(text);
export const saysNo = (text: string): boolean => word("no|nope|not|don't|do not|never|stop|cancel|wait|नहीं|नही|मत|ना|रुको|nahi|mat|வேண்டாம்").test(text);

/** "What permission is this?" wants an answer, and is not a yes. "Can you allow it" is one. */
export const asksWhat = (text: string): boolean => /^\W*(?:(?:and|but|so|wait|okay|ok)\W+)*(?:what|why|which|who|whose|how|when|where|is|are|does|did|should)(?:'s)?\b/i.test(text) || word("क्या|क्यों|कौन|कौनसा|कैसे|என்ன|ஏன்|எதுக்கு|எந்த|எது|ఏమి|ఏంటి|ఎందుకు|ఏ|ಏನು|ಯಾಕೆ|ಯಾವ|কি|কী|কেন|কোন|काय|कशाला|कोणती").test(text);

export const saysOnce = (text: string): boolean => word("once|this time|only now|एक बार|इस बार|ek baar|ஒரு தடவ\\p{M}*|ஒருமுறை|இந்த தடவ\\p{M}*|ఒకసారి|ఈసారి|ಒಮ್ಮೆ|ಒಂದು ಸಲ|একবার|এবার|एकदा|या वेळी").test(text);

const ONLY_ALLOW = new RegExp(
  `^(?:${[
    "yes|yeah|yep|yup|sure|ok|okay|of|course|please|just|hello|go|ahead|do|and|now|then|once|always|again|too",
    "allow\\w*|permit|approved?|accept|grant|it|this|that|them|these|the|a|all|everything|request|permissions?|command|one|for|me|time|to|run",
    "हाँ|हां|जी|ठीक|है|अलाउ|एलाउ|अलाऊ|आलोट|आलाउ|हमेशा|कर|करो|करदो|कीजिए|दो|दे|दीजिए|इसे|इसको|ये|यह|अभी|बार|एक|haan|han|ji|theek|hai|kar|karo|do|de|isko|hamesha",
    "ஆமா|ஆமாம்|சரி|ஓகே|பண்ணு|பண்ணுங்க|பண்ணிடு|பண்ணிடுங்க|பண்ணலாம்|அதை|இதை|எப்பவும்",
    "అవును|సరే|ఓకే|చెయ్యి|చేయి|చెయ్|చేయండి|దాన్ని|ಹೌದು|ಸರಿ|ಓಕೆ|ಮಾಡು|ಮಾಡಿ|ಅದನ್ನ|হ্যাঁ|ঠিক|আছে|করো|করুন|করে|দাও|দিন|এটা|हो|आहे|करा|द्या|याला",
  ].join("|")})$`,
  "iu",
);
/** Nothing but a yes. "It always asks this" and "I'll allow it later" have the words too, but are remarks. */
export const onlyYes = (text: string): boolean => {
  const words = text.replace(NAME, "").match(/[\p{L}\p{M}\p{N}']+/gu) ?? [];
  // A yes with one more word is often a misheard "yeah, allow". "Sure about that" is not a yes.
  if (words.length <= 2 && saysYes(text)) return true;
  return (saysAllow(text) || saysYes(text)) && words.length <= 7 && words.every((one) => ONLY_ALLOW.test(one));
};

/** Things that can't be taken back, or that reach other people. */
export const cantUndo = (command: string): boolean => /\b(?:rm|rmdir|unlink|shred|dd|mkfs\w*|sudo|su|kill\w*|chmod|chown|curl|wget|ssh|scp|rsync|publish|deploy|drop|truncate|delete|push|reset|clean|force|install|uninstall|shutdown|reboot)\b|--hard|>\s*(?!\/dev\/null|&)\S/i.test(command);

/** What "always" covers, short enough to say aloud. */
export function spokenList(names: string[]): string {
  const plain = names.filter((name) => /\p{L}/u.test(name));
  return plain.length > 4 ? `${plain.slice(0, 3).join(", ")} and ${plain.length - 3} more commands` : plain.join(", ");
}

/** "Hyper, Codex and Claude". */
export const listed = (names: string[]): string => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? ""));

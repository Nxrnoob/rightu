// The voices of Sarvam's Bulbul v4 Flash, in the languages Rightu speaks.
// From https://docs.sarvam.ai/api-reference/text-to-speech/stream, December 2026.

export interface VoiceChoice {
  /** The name Sarvam knows it by: who, language, style. */
  speaker: string;
  name: string;
  /** What it was made for, such as "companion" or "customer expressive". */
  style: string;
  tag: Tag;
}

/** Who can speak in which style. "enhi" is made for English and Hindi in one sentence. */
const CATALOGUE = {
  enhi: `
    ishita: companion, customer, customer_expressive
    sanchita: companion
    shalini: companion, customer
    shubh: ads, banking, companion
    simran: banking_expressive, companion, customer
    sunny: customer
  `,
  en: `
    aditi: stories
    amelia: conversational
    aparna: companion, edtech
    ashwin: sports, sports_energetic
    chandrika: stories
    dev: conversational, recovery
    deven: conversation
    girish: devotional, documentary
    ishita: customer, medical, numbers, social, stories
    kalpit: edtech
    nachiket: ads
    neha: customer, latenight
    nupur: kids
    ojas: social
    payal: edtech
    ritu: edtech, latenight, medical, reels
    rohan: recovery
    roopa: conversational
    rustom: suspense
    sanchita: companion, insurance, market, recovery, social
    sarang: narration
    shabana: edtech
    shalini: companion, customer
    shubh: ads, audiobook, narration, narration_gentle, numbers, recovery, sports
    simran: ads, automobile, conversation, customer, edtech, edtech_bot, narration, recovery, sales, therapist
    sophia: conversational
    sunny: social
    varun: ads, suspense
    zarina: conversation
  `,
  hi: `
    aarti: customer
    aayan: conversational
    aditya: conversational, sales
    advait: character
    amit: conversational
    anand: documentary, news
    aparna: customer, kyc
    aryaman: ads
    ashok: character, news
    ashutosh: conversational
    chaitra: customer
    chhavi: kids
    chirag: social
    girish: devotional
    ishita: ads, ads_informal, banking, devotional, edtech, numbers, social
    kabir: conversational
    kavya: conversational
    kunal: kids
    mahesh: documentary
    manan: conversational
    mani: conversational, devotional
    mohit: conversational
    mukul: ads, suspense
    nachiket: devotional
    priya: recovery
    rahul: conversational
    ratan: customer_expressive, devotional, documentary, latenight, latenight_warm, recovery, social, sports
    rehan: social
    ritu: ads_formal, ads_informal, banking, conversation, customer, customer_utility, customer_warm, edtech, edtech_bot, insurance, kids, medical, reels, sales, social, social_lively
    roopa: companion, conversational, market, narration, recovery
    sanchita: ads_formal, ads_informal, assistant, banking, edtech, feedback, interview, kyc, market, romantic, social
    sarika: conversation
    shalini: companion, social
    shilpa: narration
    shreya: conversational, news
    shruti: edtech
    shubh: ads, customer, devotional, ecomm, recovery, stories_dramatic, stories_mixed
    simran: assistant, automobile, conversation, latenight, narration, news, news_breaking, recovery, sales, social_energetic, social_excited
    suchitra: ecomm
    suhani: social
    suman: companion
    sumit: conversational
    sunny: ads, reels
    tanya: narration
    tarun: conversational, sales
    vaibhav: social
    vandana: ecomm
    vipul: social
  `,
  ta: `
    aravind: ads, suspense
    arun: customer
    gokul: narration
    ilango: customer
    meenakshi: narration
    nila: customer
    senthil: documentary
    thenmozhi: customer
    vijay: narration
  `,
  te: `
    bindu: customer
    charan: companion
    chiranjeevi: stories
    harika: stories_dramatic
    kavitha: conversation, narration
    lavanya: narration
    mounika: narration
    pooja: conversation
    raviteja: narration
    sravani: companion
    srinath: customer
    tarun: narration
    venkat: narration
  `,
  kn: `
    chaitra: conversation, narration
    chetan: conversation
    darshan: customer
    hamsa: narration
    manjunath: ivr
    prajwal: narration
    sahana: customer
    spoorthi: customer
    suchitra: narration
    yashas: sales
  `,
  bn: `
    arnab: conversation
    bimal: suspense
    roopa: conversational
  `,
  mr: `
    ishita: conversational
    mrunal: narration
    mukul: stories
    neha: narration
    nilesh: conversation
    ritu: insurance, narration
    rupali: stories
    soham: narration
  `,
};
export type Tag = keyof typeof CATALOGUE;

const ALL = (Object.keys(CATALOGUE) as Tag[]).flatMap((tag) =>
  CATALOGUE[tag].trim().split("\n").flatMap((line): VoiceChoice[] => {
    const [who = "", styles = ""] = line.trim().split(": ");
    return styles.split(", ").map((style) => ({ speaker: `${who}_${tag}_${style}`, name: who[0]!.toUpperCase() + who.slice(1), style: style.replaceAll("_", " "), tag }));
  }),
);

/** Sarvam's own picks for the most common uses. */
const PICKS = ["shubh_enhi_companion", "shubh_enhi_banking", "shubh_hi_ecomm", "aparna_hi_customer", "shalini_enhi_companion", "ishita_enhi_companion", "sanchita_en_companion", "roopa_hi_companion", "ashok_hi_news", "anand_hi_documentary", "aparna_en_edtech"];

/** The voices for a language. Hindi and English share theirs, so Rightu stays the same person when it switches. */
export function voicesFor(code: string): VoiceChoice[] {
  const tag = code.slice(0, 2);
  return ALL.filter((voice) => (tag === "hi" || tag === "en" ? ["enhi", "en", "hi"].includes(voice.tag) : voice.tag === tag));
}

/** The same voices under headings, for a list to choose from. */
export function voiceGroups(code: string): { title: string; voices: VoiceChoice[] }[] {
  const voices = voicesFor(code);
  const picked = voices.filter(({ speaker }) => PICKS.includes(speaker));
  const of = (tag: Tag) => voices.filter((voice) => voice.tag === tag && !picked.includes(voice));
  if (!picked.length) return [{ title: "", voices }];
  return [
    { title: "Sarvam's picks", voices: picked },
    { title: "Hindi and English mixed", voices: of("enhi") },
    { title: "English", voices: of("en") },
    { title: "Hindi", voices: of("hi") },
  ];
}

/** The languages a voice is chosen for. Empty when there is no such voice. */
export function languagesOf(speaker: string): string[] {
  const tag = ALL.find((voice) => voice.speaker === speaker)?.tag;
  if (!tag) return [];
  return tag === "enhi" || tag === "en" || tag === "hi" ? ["hi-IN", "en-IN"] : [`${tag}-IN`];
}

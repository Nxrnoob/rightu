// The languages Rightu speaks. English works alongside every one of them.
// The fixed lines are said straight away, without waiting for a model.

export type Phrase =
  | "started"
  | "sent"
  | "redirected"
  | "stopped"
  | "stoppedOne"
  | "asking"
  | "forMe"
  | "appMissing"
  | "approved"
  | "denied"
  | "answered"
  | "allowIt"
  | "approvalAgain"
  | "answerAgain"
  | "notSure"
  | "nothingRunning"
  | "notRunning"
  | "newVoice"
  | "whichThread"
  | "listening"
  | "whichOf"
  | "whichProject"
  | "noProject"
  | "failed"
  | "changed"
  | "notConnected";

export type Lines = Record<Phrase, string>;

export interface Language {
  /** The code for listening and speaking. Listening in one of these also understands English. */
  code: string;
  name: string;
  /** A Bulbul v4 Flash voice that suits it. */
  voice: string;
  /** Shows the writing model how to mix it with English. */
  example: string;
  lines: Lines;
}

export const ENGLISH: Lines = {
  started: "On it.",
  sent: "Okay, {thread} is on it.",
  redirected: "Okay, new plan for {thread}.",
  stopped: "Stopped.",
  forMe: "Was that for me?",
  asking: "Let me ask {thread}.",
  appMissing: "That app isn't connected yet. Connect it in settings.",
  stoppedOne: "Stopped {thread}.",
  approved: "Okay, allowed.",
  denied: "Okay, I said no.",
  answered: "Okay, sent.",
  allowIt: "Should I allow it?",
  approvalAgain: "I didn't get a clear answer. Allow it, yes or no?",
  answerAgain: "Which option should I pick?",
  notSure: "I didn't get that. Say it again?",
  notRunning: "{thread} isn't running.",
  nothingRunning: "Nothing is running right now.",
  listening: "Yes?",
  newVoice: "This is how I sound now.",
  whichThread: "Which thread?",
  whichOf: "Do you mean {a}, or {b}?",
  whichProject: "Which project?",
  noProject: "Open a project in your coding app first.",
  failed: "That didn't go through.",
  changed: "That request is already gone.",
  notConnected: "I'm not connected to your coding app.",
};

export const LANGUAGES: Language[] = [
  {
    code: "hi-IN",
    name: "Hindi",
    voice: "simran_enhi_companion",
    example: "Login page बन गया है, सारे tests pass हैं।",
    lines: {
      started: "ठीक है, शुरू करते हैं।",
      sent: "ठीक है, {thread} को बता दिया।",
      redirected: "ठीक है, {thread} का plan बदल दिया।",
      stopped: "रोक दिया।",
      forMe: "मुझसे कहा?",
      asking: "{thread} से पूछते हैं, एक second।",
      appMissing: "वो app अभी connected नहीं है। Settings में connect कर लो।",
      stoppedOne: "{thread} रोक दिया।",
      approved: "ठीक है, allow कर दिया।",
      denied: "ठीक है, मना कर दिया।",
      answered: "ठीक है, भेज दिया।",
      allowIt: "Allow करूँ?",
      approvalAgain: "साफ़ नहीं हुआ। Allow करूँ, हाँ या ना?",
      answerAgain: "कौन सा option चुनूँ?",
      notSure: "समझ नहीं आया। फिर से बोलोगे?",
      notRunning: "{thread} अभी चल नहीं रहा।",
      nothingRunning: "अभी कुछ चल नहीं रहा।",
      listening: "हाँ, बोलो।",
      newVoice: "अब मेरी आवाज़ ऐसी है।",
      whichThread: "कौन सा thread?",
      whichOf: "{a}, या {b}?",
      whichProject: "कौन से project में?",
      noProject: "पहले coding app में एक project खोलो।",
      failed: "वो नहीं हो पाया।",
      changed: "वो request अब नहीं है।",
      notConnected: "Coding app से connection नहीं है।",
    },
  },
  {
    code: "ta-IN",
    name: "Tamil",
    voice: "nila_ta_customer",
    example: "Login page ready ஆயிடுச்சு, எல்லா tests-உம் pass ஆயிடுச்சு.",
    lines: {
      started: "ஓகே, start பண்றேன்.",
      sent: "ஓகே, {thread}-கிட்ட சொல்லிட்டேன்.",
      redirected: "ஓகே, {thread} plan-அ மாத்திட்டேன்.",
      stopped: "அத stop பண்ணிட்டேன்.",
      forMe: "எனக்கா சொன்னீங்க?",
      asking: "{thread}-கிட்ட கேக்கறேன், ஒரு second.",
      appMissing: "அந்த app இன்னும் connect ஆகல. Settings-ல connect பண்ணுங்க.",
      stoppedOne: "{thread} stop பண்ணிட்டேன்.",
      approved: "ஓகே, allow பண்ணிட்டேன்.",
      denied: "ஓகே, நான் no சொல்லிட்டேன்.",
      answered: "ஓகே, அனுப்பிட்டேன்.",
      allowIt: "Allow பண்ணட்டுமா?",
      approvalAgain: "அது clear-ஆ இல்ல. நான் allow பண்ணனுமா, yes இல்ல no-வா?",
      answerAgain: "எந்த option select பண்ணட்டும்?",
      notSure: "எனக்கு அது புரியல. மறுபடியும் சொல்ல முடியுமா?",
      notRunning: "{thread} இப்போ run ஆகல.",
      nothingRunning: "இப்போ எதுவுமே run ஆகல.",
      listening: "சொல்லுங்க.",
      newVoice: "இப்போ என் voice இப்படி இருக்கும்.",
      whichThread: "எந்த thread?",
      whichOf: "{a}-ஆ, இல்ல {b}-ஆ?",
      whichProject: "எந்த project-ல?",
      noProject: "முதல்ல coding app-ல ஒரு project open பண்ணுங்க.",
      failed: "அது work ஆகல.",
      changed: "அந்த request இப்போ இல்ல.",
      notConnected: "நான் coding app-கூட connect ஆகல.",
    },
  },
  {
    code: "te-IN",
    name: "Telugu",
    voice: "sravani_te_companion",
    example: "Login page ready అయ్యింది, అన్ని tests pass అయ్యాయి.",
    lines: {
      started: "ఓకే, start చేస్తున్నా.",
      sent: "ఓకే, {thread} కి చెప్పేశా.",
      redirected: "ఓకే, {thread} plan మార్చేశా.",
      stopped: "ఆపేసా.",
      forMe: "నాతోనా అన్నావు?",
      asking: "{thread} ని అడుగుతున్నా, ఒక్క second.",
      appMissing: "ఆ app ఇంకా connect అవ్వలేదు. Settings లో connect చెయ్.",
      stoppedOne: "{thread} ఆపేసా.",
      approved: "ఓకే, allow చేశా.",
      denied: "ఓకే, వద్దని చెప్పా.",
      answered: "ఓకే, పంపించా.",
      allowIt: "Allow చేయనా?",
      approvalAgain: "అది clear గా లేదు. allow చేయమంటావా, yes లేదా no?",
      answerAgain: "ఏ option select చేయాలి?",
      notSure: "నాకు అర్థం కాలేదు. మళ్ళీ చెప్తావా?",
      notRunning: "{thread} ఇప్పుడు run అవ్వట్లేదు.",
      nothingRunning: "ఇప్పుడు ఏదీ run అవ్వట్లేదు.",
      listening: "చెప్పండి.",
      newVoice: "ఇప్పుడు నా voice ఇలా ఉంటుంది.",
      whichThread: "ఏ thread?",
      whichOf: "{a} నా, లేదా {b} నా?",
      whichProject: "ఏ project లో?",
      noProject: "ముందు coding app లో ఒక project open చెయ్.",
      failed: "అది work అవ్వలేదు.",
      changed: "ఆ request ఇప్పుడు లేదు.",
      notConnected: "నేను coding app కి connect అవ్వలేదు.",
    },
  },
  {
    code: "kn-IN",
    name: "Kannada",
    voice: "chaitra_kn_conversation",
    example: "Login page ready ಆಯ್ತು, ಎಲ್ಲಾ tests pass ಆಗಿದೆ.",
    lines: {
      started: "ಓಕೆ, start ಮಾಡ್ತಾ ಇದ್ದೀನಿ.",
      sent: "ಓಕೆ, {thread} ಗೆ ಹೇಳಿದೆ.",
      redirected: "ಓಕೆ, {thread} plan change ಮಾಡಿದೆ.",
      stopped: "stop ಮಾಡಿದೆ.",
      forMe: "ನನಗೆ ಹೇಳಿದ್ದಾ?",
      asking: "{thread} ನ ಕೇಳ್ತಾ ಇದ್ದೀನಿ, ಒಂದು second.",
      appMissing: "ಆ app ಇನ್ನೂ connect ಆಗಿಲ್ಲ. Settings ಅಲ್ಲಿ connect ಮಾಡಿ.",
      stoppedOne: "{thread} stop ಮಾಡಿದೆ.",
      approved: "ಓಕೆ, allow ಮಾಡಿದೆ.",
      denied: "ಓಕೆ, no ಅಂತ ಹೇಳಿದೆ.",
      answered: "ಓಕೆ, send ಮಾಡಿದೆ.",
      allowIt: "Allow ಮಾಡ್ಲಾ?",
      approvalAgain: "ಅದು clear ಇಲ್ಲ. allow ಮಾಡ್ಬೇಕಾ, ಹೌದು ಅಥವಾ ಇಲ್ಲ?",
      answerAgain: "ಯಾವ option ತಗೋಬೇಕು?",
      notSure: "ಅದು ನನಗೆ ಅರ್ಥ ಆಗಿಲ್ಲ. ಇನ್ನೊಮ್ಮೆ ಹೇಳ್ತೀರಾ?",
      notRunning: "{thread} ಈಗ run ಆಗ್ತಾ ಇಲ್ಲ.",
      nothingRunning: "ಈಗ ಏನೂ run ಆಗ್ತಾ ಇಲ್ಲ.",
      listening: "ಹೇಳಿ.",
      newVoice: "ಈಗ ನನ್ನ voice ಹೀಗಿದೆ.",
      whichThread: "ಯಾವ thread?",
      whichOf: "{a} ನಾ, ಅಥವಾ {b} ನಾ?",
      whichProject: "ಯಾವ project-ಅಲ್ಲಿ?",
      noProject: "ಮೊದಲು coding app-ಅಲ್ಲಿ ಒಂದು project open ಮಾಡಿ.",
      failed: "ಅದು ಹೋಗಿಲ್ಲ.",
      changed: "ಆ request ಈಗ ಇಲ್ಲ.",
      notConnected: "ನಾನು coding app-ಗೆ connect ಆಗಿಲ್ಲ.",
    },
  },
  {
    code: "bn-IN",
    name: "Bengali",
    voice: "roopa_bn_conversational",
    example: "Login page হয়ে গেছে, সব tests pass করেছে।",
    lines: {
      started: "ঠিক আছে, শুরু করছি।",
      sent: "ঠিক আছে, {thread} কে বলে দিয়েছি।",
      redirected: "ঠিক আছে, {thread} এর plan change করে দিয়েছি।",
      stopped: "ওটা stop করে দিয়েছি।",
      forMe: "আমাকে বললে?",
      asking: "{thread} কে জিজ্ঞেস করছি, এক second।",
      appMissing: "ওই app টা এখনো connect হয়নি। Settings থেকে connect করে নাও।",
      stoppedOne: "{thread} stop করে দিয়েছি।",
      approved: "ঠিক আছে, allow করে দিলাম।",
      denied: "ঠিক আছে, আমি না বলে দিয়েছি।",
      answered: "ঠিক আছে, পাঠিয়ে দিয়েছি।",
      allowIt: "Allow করব?",
      approvalAgain: "ব্যাপারটা clear না। আমি কি ওকে allow করব, হ্যাঁ নাকি না?",
      answerAgain: "কোন option টা pick করব?",
      notSure: "আমি বুঝতে পারিনি। আবার বলতে পারবে?",
      notRunning: "{thread} এখন running নেই।",
      nothingRunning: "এখন কিছুও running নেই।",
      listening: "হ্যাঁ, বলো।",
      newVoice: "এখন আমার voice এরকম।",
      whichThread: "কোন thread?",
      whichOf: "{a}, নাকি {b}?",
      whichProject: "কোন project-এ?",
      noProject: "আগে coding app-এ একটা project open করো।",
      failed: "ওটা কাজ করেনি।",
      changed: "ওই request টা এখন আর নেই।",
      notConnected: "আমি coding app-এর সাথে connected নই।",
    },
  },
  {
    code: "mr-IN",
    name: "Marathi",
    voice: "nilesh_mr_conversation",
    example: "Login page तयार झालं, सगळे tests pass झाले.",
    lines: {
      started: "ठीक आहे, सुरू करतोय.",
      sent: "ठीक आहे, {thread} ला सांगितलं.",
      redirected: "ठीक आहे, {thread} चा plan बदलला.",
      stopped: "थांबवलं.",
      forMe: "मला सांगितलं का?",
      asking: "{thread} ला विचारतोय, एक second.",
      appMissing: "ते app अजून connect झालेलं नाही. Settings मध्ये connect कर.",
      stoppedOne: "{thread} थांबवलं.",
      approved: "ठीक आहे, allow केलं.",
      denied: "ठीक आहे, नाही म्हटलं.",
      answered: "ठीक आहे, पाठवलं.",
      allowIt: "Allow करू?",
      approvalAgain: "ते क्लिअर नव्हतं. मी allow करू, हो की नाही?",
      answerAgain: "कोणती option निवडू?",
      notSure: "मला ते समजलं नाही. परत सांगशील का?",
      notRunning: "{thread} आत्ता run होत नाहीये.",
      nothingRunning: "आत्ता काहीही run होत नाहीये.",
      listening: "हां, बोल.",
      newVoice: "आता माझा आवाज असा आहे.",
      whichThread: "कोणता thread?",
      whichOf: "{a}, की {b}?",
      whichProject: "कोणत्या project मध्ये?",
      noProject: "आधी coding app मध्ये project open कर.",
      failed: "ते झालं नाही.",
      changed: "ती request आता नाहीये.",
      notConnected: "मी coding app ला connect झालेलो नाहीये.",
    },
  },
  {
    code: "en-IN",
    name: "English",
    voice: "simran_en_conversation",
    example: "The login page is done and all the tests pass.",
    lines: ENGLISH,
  },
];

/** Voices to choose from. They speak Hindi, English and a mix. The other languages have one voice each. */
export const VOICES: { speaker: string; name: string }[] = [
  { speaker: "simran_enhi_companion", name: "Simran" },
  { speaker: "ishita_enhi_companion", name: "Ishita" },
  { speaker: "sanchita_enhi_companion", name: "Sanchita" },
  { speaker: "shalini_enhi_companion", name: "Shalini" },
  { speaker: "shubh_enhi_companion", name: "Shubh" },
  { speaker: "sunny_enhi_customer", name: "Sunny" },
];

export function languageFor(code: string): Language {
  const language = LANGUAGES.find((entry) => entry.code === code);
  if (!language) throw new Error(`Rightu does not speak "${code}" yet. It speaks ${LANGUAGES.map((entry) => entry.code).join(", ")}.`);
  return language;
}

/** "local" is the user's own language mixed with English. */
export type Style = "local" | "english";

/** Answer the way the last sentence was spoken. */
export function styleOf(text: string): Style {
  if (/\p{Script=Latin}/u.test(text) && !/[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(text)) {
    // Hindi typed in Latin letters
    return /\b(hai|karo|kar|nahi|haan|kya|aur|mein|abhi|bhi|wala)\b/i.test(text) ? "local" : "english";
  }
  return "local";
}

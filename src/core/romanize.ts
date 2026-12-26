// Shows Hindi the way people type it: "ठीक है, भेज दिया" becomes "theek hai, bhej diya".
// Only for the screen. The voice still gets the original script, which it reads better.

const VOWELS: Record<string, string> = { अ: "a", आ: "aa", इ: "i", ई: "ee", उ: "u", ऊ: "oo", ऋ: "ri", ए: "e", ऐ: "ai", ओ: "o", औ: "au", ऑ: "o", ऍ: "e" };
const SIGNS: Record<string, string> = { "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॉ": "o", "ॅ": "e" };
const CONSONANTS: Record<string, string> = {
  क: "k", ख: "kh", ग: "g", घ: "gh", ङ: "n", च: "ch", छ: "chh", ज: "j", झ: "jh", ञ: "n", ट: "t", ठ: "th", ड: "d", ढ: "dh", ण: "n",
  त: "t", थ: "th", द: "d", ध: "dh", न: "n", प: "p", फ: "ph", ब: "b", भ: "bh", म: "m", य: "y", र: "r", ल: "l", ळ: "l", व: "v", श: "sh", ष: "sh", स: "s", ह: "h",
  "क़": "q", "ख़": "kh", "ग़": "g", "ज़": "z", "ड़": "d", "ढ़": "dh", "फ़": "f",
};
/** Everyday words whose usual spelling does not follow the rules. */
const USUAL: Record<string, string> = {
  है: "hai", हैं: "hain", हूँ: "hoon", हूं: "hoon", हो: "ho", मैं: "main", में: "mein", नहीं: "nahi", हाँ: "haan", हां: "haan", और: "aur", या: "ya", का: "ka", की: "ki", के: "ke", को: "ko", ने: "ne", से: "se", पे: "pe", पर: "par",
  क्या: "kya", क्यों: "kyun", कौन: "kaun", सा: "sa", सी: "si", वो: "woh", वह: "woh", ये: "yeh", यह: "yeh", इसे: "ise", उसे: "use", था: "tha", थी: "thi", गया: "gaya", गई: "gayi", गए: "gaye", दिया: "diya", किया: "kiya", लिया: "liya", रहा: "raha", रही: "rahi", रहे: "rahe",
  करो: "karo", कर: "kar", करना: "karna", करूँ: "karoon", करूं: "karoon", अभी: "abhi", भी: "bhi", ही: "hi", तो: "toh", सारे: "saare", सब: "sab", ठीक: "theek", कुछ: "kuch", पहले: "pehle", पहला: "pehla", दूसरा: "doosra", बाद: "baad", आप: "aap", आपका: "aapka", आपके: "aapke", आपको: "aapko", एक: "ek", दो: "do", बोलोगे: "bologe", फिर: "phir", रोक: "rok", रुको: "ruko", मना: "mana", साफ़: "saaf", समझ: "samajh", चाहता: "chahta", चाहती: "chahti", बदल: "badal", वाला: "wala", वाली: "wali", वाले: "wale", ज़रूरत: "zaroorat", शुरू: "shuru", हुआ: "hua", हुई: "hui", हुए: "hue", पूछ: "pooch", उनको: "unko", इनको: "inko", ज़्यादा: "zyada", बताओ: "batao", देखो: "dekho",
};

export function romanize(text: string): string {
  if (!/[\u0900-\u097F]/.test(text)) return text;
  return text
    .normalize("NFC")
    .replace(/([\u0915-\u0939])\u093C/g, (pair) => pair) // letters with a dot below stay together
    .replace(/[\u0900-\u0963\u0966-\u097F]+/g, word)
    .replace(/\s*।/g, ".")
    .replace(/(^|[.!?]\s+)([a-z])/g, (_all, before: string, letter: string) => before + letter.toUpperCase());
}

function word(devanagari: string): string {
  const usual = USUAL[devanagari] ?? USUAL[devanagari.normalize("NFD").replace(/\u093C/g, "").normalize("NFC")];
  if (usual) return usual;
  const digits = devanagari.replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x966));
  const letters = [...digits.normalize("NFD").replace(/([\u0915-\u0939])\u093C/g, "$1\u093C")];
  const parts: { consonant: string; vowel: string | null }[] = [];
  for (let i = 0; i < letters.length; i++) {
    const letter = letters[i]!;
    const dotted = letters[i + 1] === "\u093C" ? letter + "\u093C" : null;
    const consonant = (dotted && CONSONANTS[dotted]) ?? CONSONANTS[letter];
    if (consonant) {
      parts.push({ consonant, vowel: null });
      if (dotted) i++;
    } else if (SIGNS[letter] && parts.length) parts.at(-1)!.vowel = SIGNS[letter]!;
    else if (letter === "्" && parts.length) parts.at(-1)!.vowel = "";
    else if (letter === "ं" || letter === "ँ") parts.push({ consonant: "n", vowel: "" });
    else if (letter !== "ः") parts.push({ consonant: VOWELS[letter] ?? letter, vowel: "" });
  }
  // The unwritten "a" is spoken except at the end, and before a consonant that has its own vowel.
  return parts
    .map(({ consonant, vowel }, i) => {
      if (vowel !== null) {
        // Only the first long vowel is usually written long: "chalana", "badli".
        const later = i > 0 && parts.slice(0, i).some((part) => part.vowel !== "");
        return consonant + (later ? ({ aa: "a", ee: i === parts.length - 1 ? "i" : "ee", oo: i === parts.length - 1 ? "u" : "oo" }[vowel] ?? vowel) : i === parts.length - 1 && vowel === "aa" ? "a" : vowel);
      }
      const last = i === parts.length - 1;
      const next = parts[i + 1];
      const silent = i > 0 && next && next.vowel !== null && next.vowel !== "" && parts[i - 1]!.vowel !== "";
      return consonant + (last || silent ? "" : "a");
    })
    .join("");
}

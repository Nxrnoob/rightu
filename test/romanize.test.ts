import assert from "node:assert/strict";
import { test } from "node:test";
import { LANGUAGES } from "../src/core/languages.ts";
import { romanize } from "../src/core/romanize.ts";

test("Hindi is shown the way people type it", () => {
  const cases: [string, string][] = [
    ["ठीक है, भेज दिया।", "Theek hai, bhej diya."],
    ["Okay, 1 और 2 add करो।", "Okay, 1 aur 2 add karo."],
    ["Login page बन गया है, सारे tests pass हैं।", "Login page ban gaya hai, saare tests pass hain."],
    ["अभी कुछ चल नहीं रहा।", "Abhi kuch chal nahi raha."],
    ["Server config का status क्या है?", "Server config ka status kya hai?"],
    ["रुको, बंद करो।", "Ruko, band karo."],
  ];
  for (const [text, shown] of cases) assert.equal(romanize(text), shown);
});

test("other scripts and English stay as they are", () => {
  for (const text of ["Stop the login task.", "Login page ready ஆயிடுச்சு"]) assert.equal(romanize(text), text);
  const hindi = LANGUAGES[0]!;
  for (const line of Object.values(hindi.lines)) assert.doesNotMatch(romanize(line), /[\u0900-\u097F]/, line);
});

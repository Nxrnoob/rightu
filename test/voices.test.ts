import assert from "node:assert/strict";
import { test } from "node:test";
import { LANGUAGES } from "../src/core/languages.ts";
import { languagesOf, voiceGroups, voicesFor } from "../src/core/voices.ts";

test("every language has voices, and the one it starts with is among them", () => {
  for (const { code, voice } of LANGUAGES) assert.ok(voicesFor(code).some(({ speaker }) => speaker === voice), `${voice} for ${code}`);
});

test("the names are put together the way Sarvam writes them, each one once", () => {
  const all = [...new Set(LANGUAGES.flatMap(({ code }) => voicesFor(code).map(({ speaker }) => speaker)))];
  assert.equal(all.length, 238);
  for (const speaker of all) assert.match(speaker, /^[a-z]+_(enhi|en|hi|ta|te|kn|bn|mr)_[a-z]+(_[a-z]+)*$/);
  assert.deepEqual(voicesFor("en-IN").find(({ speaker }) => speaker === "ishita_enhi_customer_expressive"), { speaker: "ishita_enhi_customer_expressive", name: "Ishita", style: "customer expressive", tag: "enhi" });
});

test("the list to choose from has every voice once, with Sarvam's picks first", () => {
  for (const { code } of LANGUAGES) {
    const listed = voiceGroups(code).flatMap(({ voices }) => voices.map(({ speaker }) => speaker));
    assert.deepEqual([...listed].sort(), voicesFor(code).map(({ speaker }) => speaker).sort());
  }
  assert.equal(voiceGroups("en-IN")[0]!.voices.length, 11);
});

test("Hindi and English share a voice, the others don't", () => {
  assert.deepEqual(languagesOf("shubh_en_ads"), ["hi-IN", "en-IN"]);
  assert.deepEqual(languagesOf("nila_ta_customer"), ["ta-IN"]);
  assert.deepEqual(languagesOf("shubh"), []);
});

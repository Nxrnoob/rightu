import assert from "node:assert/strict";
import test from "node:test";
import { chooseModel, examples, likelyModels, providerName, providerSaid, sameFrom, type Model } from "../src/core/models.ts";

const LIST: Model[] = [
  ["opencode-go/deepseek-v4.1-flash-fast", "DeepSeek V4.1 Flash 1214 Fast"],
  ["opencode/deepseek-v4.1-flash-free", "DeepSeek V4.1 Flash 1214 Free"],
  ["opencode-go/deepseek-v4.1-flash", "DeepSeek V4.1 Flash 1214"],
  ["hyper/deepseek-v4.1-flash-1214", "DeepSeek V4.1 Flash 1214"],
  ["hyper/deepseek-v4.1-flash-1017", "DeepSeek V4.1 Flash 1017"],
  ["hyper/deepseek-v4.1-flash-1214-economy", "DeepSeek V4.1 Flash 1214 (Economy)"],
  ["hyper/deepseek-v4-flash", "DeepSeek V4 Flash"],
  ["opencode-go/deepseek-v4-pro", "DeepSeek V4 Pro"],
  ["claudeAgent/claude-opus-5-6", "Claude Opus 5.6"],
  ["claudeAgent/claude-opus-5-5", "Claude Opus 5.5"],
  ["claudeAgent/claude-sonnet-5-6", "Claude Sonnet 5.6"],
  ["claudeAgent/claude-haiku-5-5", "Claude Haiku 5.5"],
  ["codex/gpt-6-luna", "GPT-6-Luna"],
  ["codex/gpt-5.6-luna", "GPT-5.6-Luna"],
  ["opencode-go/glm-5.3", "GLM 5.3"],
  ["opencode-go/glm-5.3-flash", "GLM 5.3 Flash"],
  ["google/gemini-3.5-helium", "Gemini 3.5 Helium"],
].map(([id, name]) => ({ id: id!, name: name!, provider: id!.split("/")[0]!, efforts: [] }));
const pick = (text: string, provider = "opencode-go") => chooseModel(text, likelyModels(text, LIST, [providerSaid(text, LIST) ?? provider]));

test("a model is found by the words that were said, among many that look alike", () => {
  const cases: [string, string][] = [
    ["DeepSeek V4.1 Flash.", "opencode-go/deepseek-v4.1-flash"],
    ["In the wishes features thread, run the catch-up skill, change the model to DeepSeek V4.1 Flash in the OpenCode go.", "opencode-go/deepseek-v4.1-flash"],
    ["Open the Vicious Features thread and then change the model to Open, DeepSeek V4.1 Flash in the OpenCode models.", "opencode-go/deepseek-v4.1-flash"],
    ["use the DeepSeek V4.1 Flash 1214 model", "opencode-go/deepseek-v4.1-flash"],
    ["deep seek flash", "opencode-go/deepseek-v4.1-flash"],
    ["the free DeepSeek flash one", "opencode/deepseek-v4.1-flash-free"],
    ["DeepSeek V4.1 Flash fast", "opencode-go/deepseek-v4.1-flash-fast"],
    ["DeepSeek 1017", "hyper/deepseek-v4.1-flash-1017"],
    ["DeepSeek pro", "opencode-go/deepseek-v4-pro"],
    ["DeepSeek V4 Flash", "hyper/deepseek-v4-flash"],
    ["DeepSeek V4.1 Flash from hyper", "hyper/deepseek-v4.1-flash-1214"],
    ["Opus", "claudeAgent/claude-opus-5-6"],
    ["Opus 5.5", "claudeAgent/claude-opus-5-5"],
    ["using Sonnet 5.6", "claudeAgent/claude-sonnet-5-6"],
    ["GPT Luna", "codex/gpt-6-luna"],
    ["GLM 5.3", "opencode-go/glm-5.3"],
    ["Gemini Helium", "google/gemini-3.5-helium"],
  ];
  for (const [text, id] of cases) assert.equal(pick(text).model?.id, id, text);
});

test("a name that several models share is asked about, and an unknown one is not guessed", () => {
  const claude = pick("switch to Claude");
  assert.equal(claude.model, null);
  assert.ok(claude.between.length > 1);
  assert.deepEqual(pick("use Llama 9"), { model: null, between: [] });
});

test("a few models are named, one of each family", () => {
  assert.equal(examples(LIST), "GPT-6-Luna, DeepSeek V4.1 Flash 1214, Claude Opus 5.6, Gemini 3.5 Helium");
  // Claude may be what does not work.
  assert.doesNotMatch(examples(LIST, "claudeAgent"), /Claude/);
});

test("the provider that was said decides, also when it was misheard", () => {
  const from = (text: string) => providerSaid(text, LIST);
  assert.equal(from("use the DeepSeek V4-1 flash model from OpenCode Go provider"), "opencode-go");
  assert.equal(from("Alright, same model but change the provider to OpenCode-AI."), "opencode-go");
  assert.equal(from("change the provider to open code go in the T3 code"), "opencode-go");
  assert.equal(from("DeepSeek Flash from Hyper"), "hyper");
  // The app, and not a provider.
  assert.equal(from("In OpenCode, change the model to DeepSeek Flash"), undefined);
  assert.equal(from("change the provider in OpenCode"), undefined);
  assert.equal(providerName("opencode-go"), "OpenCode Go");
  assert.equal(pick("the DeepSeek V4-1 flash model from OpenCode Go provider", "hyper").model?.id, "opencode-go/deepseek-v4.1-flash");
  const hyper = LIST.find((model) => model.id === "hyper/deepseek-v4.1-flash-1214")!;
  assert.equal(sameFrom(hyper, "opencode-go", LIST)?.id, "opencode-go/deepseek-v4.1-flash");
  assert.equal(sameFrom(hyper, "codex", LIST), null);
});

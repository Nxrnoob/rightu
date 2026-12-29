import assert from "node:assert/strict";
import test from "node:test";
import { onlyYes, appIsForModel, cantUndo, changesModel, saysAllow, spokenList, dangles, laterNew, saysYes, aboutEffort, unsupported, meansHere, sameAgain, stopsSomethingElse, addsMore, allowsAll, carriesWork, folderNamed, namesControl, onlyAnEffort, onlySets, saysNew, saysNow, threadNamed, withoutName, asksModels, changesProvider, listed, sameThread } from "../src/core/words.ts";

const each = (check: (text: string) => boolean, yes: string[], no: string[]) => {
  for (const text of yes) assert.equal(check(text), true, text);
  for (const text of no) assert.equal(check(text), false, text);
};

test("its name is left out, but only when something follows", () => {
  assert.equal(withoutName("Hey Rightu, change the variant to medium."), "change the variant to medium.");
  assert.equal(withoutName("Rightu."), "Rightu.");
  assert.equal(withoutName("Write the docs."), "Write the docs.");
});

test("only asking for a thread counts as a new thread", () => {
  each(saysNew, ["Open a new thread in shop", "start a fresh one and fix it", "another OpenCode thread please", "नया thread खोलो", "ek naya thread kholo", "a separate chat for this", "brand-new thread"], ["add a new page", "Switch this thread to the new Sonnet.", "Rename this thread to new login flow.", "tell the new thread to stop", "write a new test"]);
});

test("stopping never names another control", () => {
  for (const text of ["Stop.", "Stop everything.", "Kill it", "इसको बंद करो", "Stop, stop.", "Stop the search index thread."]) {
    for (const control of ["archive", "rename", "compact", "plan", "build", "changes", "other", "unarchive", "forget"] as const) assert.equal(namesControl(control, text), false, `${control}: ${text}`);
  }
  assert.equal(namesControl("archive", "Archive this thread."), true);
  for (const text of ["Archive it.", "Archive the install guide thread.", "इसको archive कर दो", "archive this, I'm done"]) assert.equal(namesControl("archive", text), true, text);
  for (const text of ["Let users archive a session from the menu.", "Archive the old blog posts from 2019.", "Hide the sidebar on mobile."]) assert.equal(namesControl("archive", text), false, text);
  assert.equal(namesControl("compact", "Compact this thread, it's getting long."), true);
  assert.equal(namesControl("compact", "Tell it to compact the JSON output."), false);
  assert.equal(namesControl("build", "Fix the build"), false);
  assert.equal(namesControl("build", "Run the build and fix what fails"), false);
});

test("allowing everything has to be said", () => {
  each(allowsAll, ["Yes, always.", "Allow it for this whole thread.", "Give all the access that it asks for this run.", "yes and don't ask again"], ["Yes, go ahead and finish everything.", "Yeah do it, and carry on with the rest.", "Yes.", "हाँ कर दो"]);
});

test("a named thread is noticed, and other words are not", () => {
  assert.equal(threadNamed("Tell the search index thread to run the tests."), "search index");
  assert.equal(threadNamed("ask the login one if it is done"), "login");
  assert.equal(threadNamed("search वाले thread को बोलो tests चलाए"), "search");
  for (const text of ["Go with the wave one", "The second one.", "Stop the thread.", "the same thread", "ask the OpenCode thread", "Open a new thread", "run the tests"]) assert.equal(threadNamed(text), null, text);
});

test("a named folder is noticed", () => {
  assert.equal(folderNamed("Open a new thread in the Downloads folder."), "Downloads");
  assert.equal(folderNamed("In OpenCode, a new thread in my Documents folder"), "Documents");
  assert.equal(folderNamed("open a new thread in T3 Code, but not in the shop folder. Just open it in the uh home folder of this laptop."), "home");
  assert.equal(folderNamed("Okay, uh new thread but not in the sidekick folder. Just open it in the uh home folder of this laptop."), "home");
  assert.equal(folderNamed("not in the shop folder please"), null);
  for (const text of ["A new thread in a local folder.", "in this folder", "fix the login page"]) assert.equal(folderNamed(text), null, text);
});

test("changing only the effort or the model is not work", () => {
  each((text) => onlyAnEffort(text, ["Move blog to Astro", "shop"]), ["Rightu, change the variant to medium.", "change it to extra high", "In OpenCode, change the variant to high", "Change the effort of the blog thread to high", "Variant को high पे करो"], ["Set the log level to high in the server config.", "High quality images please", "make the volume max by default"]);
  each(onlySets, ["Change the install guide thread to Sonnet.", "can you switch this to the new Sonnet", "Use Opus 5.6 for the server hardening thread.", "Open the Vicious Features thread and then change the model to DeepSeek V4.1 Flash."], ["Open the docs thread and then fix the links", "Use Opus to fix the login bug", "Switch to Sonnet and run the tests", "run the tests"]);
});

test("work after opening a thread or after a yes is not lost", () => {
  each(carriesWork, ["नया thread खोलो GLM पे और बोलो कि tests चलाए", "open one and ask it to check the storage", "try again"], ["open a new thread", "change the model"]);
  each(addsMore, ["Yes, and also run the linter after", "हाँ, और linter भी चला देना"], ["Yes.", "yes go ahead", "and yes"]);
  each(saysNow, ["do that right now", "while you're at it, fix the footer"], ["Run the linter", "And fix the footer too"]);
});

test("stopping something in the code is work, and a plain stop never is", () => {
  const titles = ["Fix login redirect", "Dark mode toggle"];
  each((text) => stopsSomethingElse(text, titles), ["Kill the old server on port three thousand.", "Stop the dev server and start it on another port.", "Cancel the old subscription code, we don't need it.", "Stop showing the banner on mobile."], ["Stop.", "Stop, stop.", "Stop it.", "Kill it", "Stop everything.", "Stop the login thread", "Stop dark mode", "Stop the search index thread.", "Cancel what the login one is doing.", "Okay stop that now", "Stop working on that.", "stop please", "stop the agent", "Rightu, stop.", "रुको"]);
});

test("'this one' and 'the same' are understood without a model", () => {
  each(meansHere, ["This one.", "yeah this one", "here", "इसी में", "the current one"], ["the payments one", "run the tests in this thread and fix what fails"]);
  each(sameAgain, ["Do the same in the payments thread", "And the login one too.", "login वाले में भी"], ["Fix the footer too", "use the same file for both", "run the tests"]);
});

test("an effort and a deleted thread are not confused with things in the software", () => {
  each(aboutEffort, ["set the reasoning to low", "make it think harder", "thinking level high"], ["Set the thinking indicator to low opacity.", "I was thinking about the header"]);
  each(unsupported, ["delete this thread", "turn on fast mode"], ["Put a delete this thread button in the menu.", "delete the old file"]);
});

test("an unfinished sentence, a yes and a second order are noticed", () => {
  each(dangles, ["open a new thread and then ask it to.", "look in the", "with uh", "make it blue and"], ["Stop.", "Run the tests.", "open a new thread", "turn it on", "add Google sign in"]);
  each(saysYes, ["Yes, that was for you.", "yeah", "हाँ", "ஆமா"], ["Okay, I think I know what we need to change here.", "yes so I was thinking we could maybe do the header first and then"]);
  each(laterNew, ["Make the HTML look good, use any UI skills we have. And then in OpenCode open a new thread and ask it to check the storage"], ["In OpenCode, I want you to open a new thread with DeepSeek", "fix the header"]);
});

test("asking for another model, and where a model comes from", () => {
  each(changesModel, ["Can you change the model then?", "switch to another model", "use a different model", "model बदल दो"], ["fix the data in the user table", "make the page faster"]);
  each(appIsForModel, ["change the model to DeepSeek V4.1 Flash in the OpenCode go.", "DeepSeek V4.1 Flash in the OpenCode models"], ["Open a new thread in OpenCode with DeepSeek in OpenCode Go", "in OpenCode, run the tests"]);
});

test("a clear 'allow it' is noticed, and commands that can't be undone", () => {
  each(saysAllow, ["allow it", "Okay, allow the open code permission.", "आलोट।", "always"], ["yeah", "yes", "cool"]);
  each(cantUndo, ["rm -rf build", "git push origin main", "npm install zod", "sudo ls", "echo hi > a.txt"], ["df -h", "upower -e 2>/dev/null, grep -i bat", "cat a.txt", "ls -la"]);
  assert.equal(spokenList(["[", "echo", "cat", "command", "upower", "grep", "head", "xargs"]), "echo, cat, command and 4 more commands");
  assert.equal(spokenList(["df", "lsblk"]), "df, lsblk");
});

test("asking which models there are is no order", () => {
  each(asksModels, ["Can you list ten tell me what are all the available DeepSeek V4.1 Flash 124 model providers available in T3 Code?", "Which models are available?", "In T3 Code, what models do I have?", "List the models.", "Is DeepSeek available in T3 Code?", "कौन से models available हैं?"],
    ["Change the model to whatever is available.", "Can you use the DeepSeek model for this and tell me the T3 Code version?", "Add a page that shows what models are available.", "Which model is this one using?", "What did the login thread do?", "Fix the list of models on the settings page."]);
  each(changesProvider, ["I want you to change the provider only inside the T3 code", "try another provider"], ["which providers are there", "change the model to Sonnet"]);
  each(sameThread, ["switch the model in the same thread and then ask it to check the version", "do it in this thread", "इसी thread में करो"], ["in the docs thread, fix it, and in the same thread run the tests", "open a new thread", "fix the thread pool"]);
  assert.equal(listed(["Hyper", "Codex", "Claude"]), "Hyper, Codex and Claude");
});

test("only a plain yes is one", () => {
  for (const text of ["Allow it.", "Yes, allow it", "Okay, allow the permission.", "Hello, always.", "Rightu, allow it", "just allow it this once", "अलाउ कर दो", "हाँ, हमेशा allow कर दो", "Allow பண்ணு.", "Yeah, all the permissions allowed.", "yes", "Yeah alert.", "yes, go ahead", "हाँ, कर दो"]) assert.ok(onlyYes(text), text);
  for (const text of ["Sure about that", "It always asks this", "Allow me to think", "I'll allow it later", "Explain this permission", "Yeh kya permission hai", "What are you allowed to do", "allow it but not on main"]) assert.ok(!onlyYes(text), text);
});

test("its name is heard in the ways speech recognition writes it", () => {
  for (const text of ["Rightu, stop", "Rightuh, stop", "Rightuhh, stop", "Rightoh, stop", "Righto, stop", "Raito, stop", "Hey Raitoo, stop", "Right you, stop"]) assert.equal(withoutName(text), "stop", text);
  for (const text of ["Right, stop", "Right uh, stop", "That's right, stop"]) assert.equal(withoutName(text), text);
});

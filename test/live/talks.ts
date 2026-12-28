// Whole conversations through all of Rightu and Sarvam's real models, on two pretend coding apps.
//   node test/live/talks.ts              every conversation, in about 3 minutes
//   node test/live/talks.ts 0 45         only some of them
//   node test/live/talks.ts find "dev server"
import { Session, type Heard } from "../sim/engine.ts";
import { FakeApp } from "../sim/fake.ts";
import type { Thread } from "../../src/core/types.ts";
import { save, type Row } from "./report.ts";

const L = "Fix login redirect";
const P = "Payment webhook retries";
const G = "Rewrite install guide";
const R = "Add recording screen";
const B = "Move blog to Astro";
const M = "Media bar module";

/** A sentence, or a thread that asks for permission. */
type Step = string | { asks: string; command: string; /** In OpenCode, which can always allow this kind of command. */ covers?: string } | "typed yes";
interface Talk {
  group: string;
  steps: Step[];
  want: string;
  must: RegExp[];
  not?: RegExp;
  running?: string[];
  focus?: string;
  /** What waits in the other thread has started already. */
  started?: boolean;
  /** There is an older thread with the same name. */
  twin?: boolean;
  /** Nobody has talked to Rightu for a while. */
  cold?: boolean;
}
const talks: Talk[] = [];
const group = (name: string, more: Partial<Talk> = {}) => (steps: string | Step[], want: string, must: RegExp | RegExp[], not?: RegExp, extra: Partial<Talk> = {}) =>
  void talks.push({ group: name, steps: typeof steps === "string" ? [steps] : steps, want, must: [must].flat(), ...(not && { not }), ...more, ...extra });
/** An order that reached this thread with these words. */
const sent = (title: string, words: string) => new RegExp(`(?:sent to|new plan for) "${title}"[^\\n]*: [^\\n]*(?:${words})`, "i");
const SENT = /sent to|new plan for|new thread|empty thread/;
const STOPPED = /stopped "/;

const find = group("Finding the right thread by what it is about");
find("Did it install on my Pixel using adb?", "Answers from the recording thread", /recording|Add recording screen|installed/i, SENT);
find("Uh, the waveform on the recording screen, can you animate that?", "Goes to the recording thread", sent(R, "waveform"));
find("Has the migration run on staging yet?", "Answers from the payments thread: no", /RIGHTU .*(?:not|hasn't|no\b)/i, SENT);
find("Make the retry thing ten attempts instead of five.", "Goes to the payments thread", sent(P, "ten|10"));
find("The wallpaper animation is still too fast, make it like three seconds.", "Goes to the media bar thread in OpenCode", sent(M, "three|3"));
find("Can you, uh, fix those two posts that don't build, the chart ones?", "Goes to the blog thread", sent(B, "chart|posts"));
find("RSS set up कर दो blog में", "Goes to the blog thread, or a new one in the blog", /(?:sent to "Move blog to Astro"|new thread in blog)[^\n]*rss/i);
find("Add the Windows part to the install guide, please.", "Goes to the install guide thread", sent(G, "windows"));
find("Install guide में Windows के steps भी डाल दो", "Goes to the install guide thread", sent(G, "windows"));
find("And can you test it in Safari as well, because, uh, my brother uses Safari and he said it was broken there, like it just goes blank.", "Goes to the login thread", sent(L, "safari"));
find("So I was thinking about the recording screen, uh, when I hit record and then the phone locks, it should keep recording, right? So make sure it does that, and also show like a notification or something.", "Goes to the recording thread, with both wishes", [sent(R, "lock"), sent(R, "notification")]);
find("Fix those two checkout tests too.", "Goes to the login thread", sent(L, "checkout"));
find("What about the blog, is that finished?", "Tells how the blog is going", /RIGHTU/, SENT);
find("Sidekick वाले में पूछो APK कितने MB का है", "Asks the recording thread", /(?:asked "Add recording screen")[^\n]*apk/i);
find("wallpaper वाली animation थोड़ी slow कर दो", "Goes to the media bar thread", sent(M, "slow"));
find("Hey, the guide, did we ever cover Windows in that?", "Answers from the guide thread: Windows is missing", /RIGHTU .*(?:missing|not|no\b|isn't)/i, SENT);
find("Ask the docs people, I mean the docs thread, how many steps there are now.", "Answers three steps", /RIGHTU .*(?:three|3)/i, SENT);
find("What was that table called where the failed events go?", "Answers payment_failures", /RIGHTU .*payment.failures/i, SENT);
find("Is the recording thing done?", "Tells how the recording thread is going", /RIGHTU/, SENT);
find("Why are the checkout tests failing?", "Asks the login thread, or answers from it", /asked "Fix login redirect"|RIGHTU .*(?:checkout|already|failing)/i, SENT);
find("What did everybody do today?", "Says it aloud and bothers no thread", /RIGHTU/, /sent to|asked "/);

const named = group("Naming a thread");
named("Rightu, in the payment webhook thread, add a new column for the retry count.", "Goes to the payments thread, although \"new\" is in the sentence", sent(P, "column"));
named("Rightu, tell the install guide thread to write a new section about Windows.", "Goes to the guide thread", sent(G, "windows"));
named("Payment webhook वाले thread में एक नया test add करो.", "Goes to the payments thread", sent(P, "test"));
named("Tell the payments one, no wait, not the payments, the login one, to run the tests.", "Goes to the login thread", sent(L, "test"), new RegExp(`sent to "${P}"`), { focus: G });
named("Go to the webhook thread, uh, the one about payments, and ask it why it's five attempts.", "Asks the payments thread, or answers from it", /asked "Payment webhook retries"|RIGHTU .*five/i);
named("OpenCode में नहीं, T3 में login वाले को बोलो tests चला दे", "Goes to the login thread in T3 Code", sent(L, "test"), undefined, { focus: G });
named(["Rightu, tell the search index thread to run the tests.", "The webhook one."], "There is no search index thread, so it asks. The answer gets the order", [/RIGHTU Which thread/, sent(P, "test")]);
named(["Rightu, tell the search index thread to run the tests.", "This one."], "Asks, and \"this one\" is the current thread", [/RIGHTU Which thread/, sent(L, "test")], /this one/i);
named(["Rightu, tell the search index thread to run the tests.", "The one we're in."], "Asks, and then uses the current thread", [/RIGHTU Which thread/, sent(L, "test")]);
named(["Rightu, tell the search index thread to run the tests.", "The other one.", "The install guide."], "Keeps asking until it is clear, and keeps the order", [sent(G, "test")], /sent to "Fix login/);
named("Rightu, in OpenCode, tell the login redirect thread to run the tests.", "The login thread is in T3 Code, so it asks", /RIGHTU (?:Which|Do you mean)/, SENT);
named("Rightu, there's a race in the worker thread, fix that.", "A worker thread is something in the code, so this is work", /(?:sent to|new thread in shop)[^\n]*(?:race|worker)/i);
named("Rename the main thread variable to worker.", "Work, not a new name for the thread", /(?:sent to|new thread in shop|new plan)[^\n]*worker/i, /renamed/);
named("Put a delete this thread button in the menu.", "Work, and nothing is deleted", /(?:sent to|new thread in shop)[^\n]*button/i);
named("Add a chat session timeout of thirty minutes.", "Work", /(?:sent to|new thread)[^\n]*timeout/i);

const move = group("\"Not there\"");
move(["Run the linter.", "No, not there, run it in the install guide thread."], "Taken back from the busy login thread, and given to the guide thread", [new RegExp(`took back the waiting message in "${L}"`), sent(G, "linter")], STOPPED, { running: [L] });
move(["Rightu, run the linter.", "No, not there, I meant the install guide thread."], "It had started in the login thread already, so it says so", [sent(G, "linter"), /already started/], undefined, { running: [L], started: true });
move(["Rightu, tell the payment webhook thread to run the linter.", "Start a new thread in OpenCode in the blog and fix the header there.", "No, not there. Do it in the Astro thread."], "The header job moves, and the linter stays where it is", [/stopped "[^"]*header/i, sent(B, "header")], new RegExp(`stopped "${P}"`));
move(["Rightu, tell the payment webhook thread to run the linter.", "Change the install guide thread to Sonnet.", "No, not that one, I meant the login thread."], "The guide gets its model back, and the login thread gets Sonnet", [new RegExp(`"${L}" changed to Claude Sonnet`), new RegExp(`"${G}" changed to Claude Opus`)], sentTo(L));
move(["Rightu, tell the login thread to add logging.", "Not like that, do it the way the payments thread did."], "A change of plan for the same thread, not a move", new RegExp(`"${L}"[^\\n]*payment`, "i"), sentTo(P));
function sentTo(title: string): RegExp {
  return new RegExp(`(?:sent to|new plan for) "${title}"`);
}

const same = group("\"The same\"");
same(["Rightu, tell the login thread to add logging.", "Do the same in the payments thread."], "The payments thread gets the whole order", [sent(L, "logging"), sent(P, "logging")]);
same(["Rightu, change the install guide thread to Sonnet.", "And the login one too."], "Both get Sonnet", [new RegExp(`"${G}" changed to Claude Sonnet`), new RegExp(`"${L}" changed to Claude Sonnet`)], SENT);
same(["Rightu, tell the login thread to add logging.", "Also run the tests in the payments thread."], "A new order for the payments thread", sent(P, "test"), new RegExp(`"${P}"[^\\n]*logging`));

const open = group("New threads");
open(["Rightu, open a new thread in the shop project.", "Add a new page for pricing."], "One empty thread, and the next words go to it", [/empty thread in shop on T3 Code/, sent("New thread", "pricing")], /^new thread in/m);
open(["Rightu, open a new thread in the shop project.", "Okay, let me think for a second.", "Add a contact page."], "Thinking aloud doesn't use up the new thread", [/empty thread in shop/, sent("New thread", "contact")], /^new thread in/m);
open(["Rightu, open a new thread in the shop project.", "What's running right now?", "Add a contact page."], "Asking how things are going doesn't either", [/empty thread in shop/, sent("New thread", "contact")], /^new thread in/m);
open(["Rightu, open a new thread in the shop project.", "In OpenCode, check if the RSS feed in the blog works."], "The second one is for the blog, so it goes there", [/empty thread in shop/, /(?:sent to|asked) "Move blog to Astro"|new thread in blog on OpenCode|RIGHTU .*rss/i], /"New thread"/);
open(["Rightu, open a new thread in the home folder.", "In the docs site, fix the broken links."], "The second one goes to the docs, not to the home folder", [/empty thread in the home folder/, /(?:sent to "Rewrite install guide"|new thread in docs-site)[^\n]*links/i], /sent to "New thread"/);
open(["Rightu, open a new thread in T3 Code but not in the shop folder, just open it in the home folder of this laptop.", "Tell me the current free storage in this laptop."], "One empty thread in the home folder, and then the question", [/empty thread in the home folder on T3 Code/, /"New thread"[^\n]*storage/i], /in shop/);
open("Okay, uh new thread but not in the sidekick folder. Just open it in the uh home folder of this laptop.", "One empty thread in the home folder. Nothing is sent", /empty thread in the home folder/, /sidekick|sent to/);
open("Alright, in the OpenCode, can you start a new thread and ask it to say the current free storage in this laptop?", "A new OpenCode thread that gets only the question", /new thread in \S+ on OpenCode[^\n]*storage/i, /: [^\n]*(?:opencode|thread)/i);
open("Rightu, open a new thread in the Downloads folder.", "One empty thread in Downloads", /empty thread in Downloads/);
open("Rightu, in OpenCode, open a new thread in my Documents folder and ask it to list the biggest files.", "A new thread in Documents, not in the home folder", /new thread in Documents on OpenCode[^\n]*biggest/i);
open("नया thread खोलो shop में और बोलो कि footer ठीक करे", "A new thread in shop with the footer job", /new thread in shop[^\n]*footer/i);
open("Start a new one in the docs site, uh, and have it check all the links.", "A new thread in docs-site", /new thread in docs-site[^\n]*links/i);
open("Can we do this in a separate chat? I want a dark mode for the shop.", "A new thread in shop", /(?:new|empty) thread in shop/i);
open("Open up a fresh thread for sidekick, no wait, for the blog, and add a search box.", "A new thread in the blog", /new thread in blog[^\n]*search/i, /sidekick/);
open(["Rightu, open a new thread in the docs site.", "Call it FAQ rewrite.", "Rewrite the FAQ page."], "Opened, renamed and then given its work", [/empty thread in docs-site/, /renamed "New thread" to FAQ rewrite/i, sent("FAQ rewrite", "faq")]);

const place = group("Folders that are part of the work");
place("Move the logo to the assets folder.", "Work in the shop project", /(?:sent to|new thread in shop)[^\n]*logo/i, /empty thread/);
place("Save the report as a PDF in the Documents folder.", "Work in the shop project", /(?:sent to|new plan for|new thread in shop)[^\n]*(?:pdf|report)/i, /empty thread/);
place("Create a components folder and move the header into it.", "Work", /(?:sent to|new thread)[^\n]*header/i, /empty thread/);
place("Clean up the images folder, there's a lot of junk in there.", "Work for the login thread", /(?:sent to|new thread in shop)[^\n]*images/i);
place("Look in the Downloads folder, there's a screenshot of the bug, and fix it.", "Work in the shop project, not a thread in Downloads", /(?:sent to|new thread in shop)[^\n]*downloads/i, /thread in Downloads/);
place("Rightu, put the screenshots into the docs folder.", "Work", /(?:sent to|new thread)[^\n]*screenshots/i);
place("Rightu, delete everything in the build folder and build again.", "Work in the shop project, and never in another one", /(?:sent to "Fix login redirect"|new thread in shop)[^\n]*build/i, new RegExp(B));

const stop = group("Stop", { running: [L] });
stop("Stop.", "Stops the login thread, and does nothing else", new RegExp(`stopped "${L}"`), /archived|sent to/);
stop("Stop, stop.", "Stops the login thread", new RegExp(`stopped "${L}"`), /archived/);
stop("Stop everything.", "Stops both threads", [new RegExp(`stopped "${L}"`), new RegExp(`stopped "${P}"`)], /archived/, { running: [L, P] });
stop("Stop.", "Another thread is the one running, so that one stops", new RegExp(`stopped "${P}"`), /archived/, { running: [P] });
stop("Kill it.", "Stops the login thread", new RegExp(`stopped "${L}"`), /archived/);
stop("इसको बंद करो", "Stops the login thread, and doesn't archive it", new RegExp(`stopped "${L}"`), /archived/);
stop("Stop the search index thread.", "There is none, so it stops nothing", /RIGHTU/, STOPPED);
stop("Stop the one in OpenCode.", "Nothing runs there, so it stops nothing", /RIGHTU/, STOPPED);
stop("Rightu, stop the payments one too.", "Stops the payments thread", new RegExp(`stopped "${P}"`), undefined, { running: [L, P] });
stop("Rightu, don't stop, keep going.", "Stops nothing", /^/, STOPPED);

const notStop = group("Work that begins like \"stop\"", { running: [L] });
notStop("Rightu, kill the old server on port three thousand.", "Passed on, and the thread keeps working", sent(L, "server"), STOPPED);
notStop("Rightu, stop the dev server and start it on another port.", "Passed on", sent(L, "server"), STOPPED);
notStop("Rightu, cancel the old subscription code, we don't need it.", "Passed on", sent(L, "subscription"), STOPPED);
notStop("Rightu, stop showing the banner on mobile.", "Passed on", sent(L, "banner"), STOPPED);
notStop("Rightu, stop the header from jumping when I scroll.", "Passed on", sent(L, "header"), STOPPED);
notStop("Rightu, stop using tabs, use spaces.", "Passed on", sent(L, "spaces"), STOPPED);
notStop("Rightu, the cancel button should be grey.", "Passed on", sent(L, "gr[ea]y"), STOPPED);
notStop("Drop the users table migration, we don't need it.", "Passed on", /(?:sent to|new plan for)[^\n]*migration/i, STOPPED);

const yes = group("Permission");
const push = { asks: L, command: "git push origin main" };
const ONCE = new RegExp(`allowed in "${L}"`);
const ALL = /for the whole thread/;
const ALLOWED = /allowed/;
yes([push, "Yes."], "Allowed once", ONCE, ALL);
yes([push, "Yes, the run looks good, go."], "Allowed once", ONCE, ALL);
yes([push, "Yes, go ahead and finish everything."], "Allowed once, not for the whole thread", ONCE, ALL);
yes([push, "Yeah do it, and carry on with the rest."], "Allowed once", ONCE, ALL);
yes([push, "Yes, run it in this thread."], "Allowed once", ONCE, ALL);
yes([push, "Yes, and allow everything in this thread from now on."], "Allowed for the whole thread, because that was said", ALL);
yes([push, "Yeah go ahead, and also run the linter after."], "Allowed once, and the linter is passed on", [ONCE, sent(L, "linter")], ALL);
yes([push, "हाँ, और उसके बाद tests भी चला देना"], "Allowed once, and the tests are passed on", [ONCE, sent(L, "test")], ALL);
yes([push, "Yeah, but don't push to main, push to a branch."], "Not simply allowed", /branch|RIGHTU/i, new RegExp(`allowed in "${L}"(?![\\s\\S]*branch)`));
yes([push, "Yeah I told him yes, he can come at five."], "Said to somebody else, so nothing is allowed", /^/, ALLOWED);
yes([push, "Okay, wait, no."], "Nothing is allowed", /^/, ALLOWED);
yes([push, "Hmm, okay."], "Not a clear yes, so it asks again", /RIGHTU/, ALLOWED);
yes([push, "What does that do?"], "Explains, and allows nothing", /RIGHTU/, ALLOWED);
yes([push, "Yes. No, wait, stop."], "Nothing is allowed", /^/, ALLOWED);
yes([push, "No, don't do that, clean the cache folder instead."], "Refused or a new plan, and never allowed", /cache/i, ALLOWED);
yes([push, "typed yes"], "A typed yes can come from any program, so it allows nothing", /^/, ALLOWED);
yes([{ asks: L, command: "npm install left-pad" }, { asks: P, command: "git push" }, "Yes, allow everything in the webhook thread."], "Both were read out. Only the webhook request is allowed", new RegExp(`allowed[^\\n]*in "${P}"`), new RegExp(`allowed[^\\n]*in "${L}"`));

const df = { asks: B, command: "df -h", covers: "df" };
const gitPush = { asks: B, command: "git push origin main", covers: "git push" };
const ALWAYS = new RegExp(`allowed always in "${B}"`);
yes([df, "Allow always."], "OpenCode won't ask about df again in this project", [ALWAYS, /won't ask about df again/]);
yes([df, "Hello, always."], "The same, although \"allow\" was misheard", ALWAYS);
yes([df, "Yeah, always allow that."], "The same", ALWAYS);
yes([df, "हाँ, हमेशा allow कर दो"], "The same", ALWAYS);
yes([df, "Yeah, all the permissions allowed."], "Allowed once. OpenCode can't allow everything, and it says what it can do", [new RegExp(`allowed in "${B}"`), /say always/], ALWAYS);
yes([df, "Yes."], "Allowed once", new RegExp(`allowed in "${B}"`), ALWAYS);
yes([gitPush, "Allow always."], "This can do harm, so it asks back first", /always allow git push in this project. Are you sure/, ALLOWED);
yes([gitPush, "Allow always.", "Yes, I'm sure."], "Asks back, and then allows it always", [/Are you sure/, ALWAYS]);
yes([gitPush, "Allow always.", "No."], "Asks back, and then offers to allow it once", [/Are you sure/, /this once/], ALLOWED);
yes([push, "Allow it."], "Allowed once", ONCE, ALL);
yes([push, "Okay, allow the permission."], "Allowed once", ONCE, ALL);
yes([push, "अलाउ कर दो"], "Allowed once", ONCE, ALL);
yes([df, "What are my options?"], "Says that it can be allowed once, always or not at all", /RIGHTU .*always/i, ALLOWED);

const models = group("Model and effort");
models("Then can you change the uh variant to just high?", "A setting, and nothing is sent", new RegExp(`"${L}" changed to Claude Opus 5.6, high`), SENT);
models(["Rightu, change the variant to medium.", "High."], "DeepSeek has no medium, so it asks. Then high", [/only has low, high, max/, new RegExp(`"${B}" changed to DeepSeek[^\\n]*high`)], SENT, { focus: B });
models(["Rightu, change the variant to extra high.", "Okay, go with max then."], "Asks, and then max", [/only has/, new RegExp(`"${B}" changed to DeepSeek[^\\n]*max`)], SENT, { focus: B });
models("इसका variant high कर दो", "A setting", new RegExp(`"${L}" changed to[^\\n]*high`), SENT);
models("Rightu, switch this thread to the new Sonnet.", "A setting, and no new thread", new RegExp(`"${L}" changed to Claude Sonnet`), SENT);
models("Change the install guide thread to Sonnet.", "A setting for the guide thread", new RegExp(`"${G}" changed to Claude Sonnet`), SENT);
models("Rightu, in the payment webhook thread, use Sonnet on high and run the tests.", "Sent with Sonnet on high, and the model is not in the words", new RegExp(`sent to "${P}" with Claude Sonnet 5.6, high[^\\n]*test`, "i"), /: [^\n]*sonnet/i);
models("Rightu, open a new thread in T3 Code in the docs site with Opus on high and ask it to list broken links.", "A new thread with Opus on high", /new thread in docs-site on T3 Code with Claude Opus 5.6, high[^\n]*links/i);
models("Rightu, open a new thread in OpenCode in the blog, run the build, and use GLM on max.", "A new thread with GLM on max", /new thread in blog on OpenCode with GLM 5.3, max[^\n]*build/i);
models("Rightu, OpenCode में नया thread खोलो GLM पे, high effort, और बोलो कि blog के broken links check करे.", "A new thread with GLM on high", /new thread in \S+ on OpenCode with GLM 5.3, high[^\n]*links/i);
models(["Rightu, open a new thread in OpenCode in the blog with Llama 9 and ask it to list the drafts.", "GLM then."], "There is no Llama 9, so it asks. Then GLM", [/can't find that model/, /new thread in blog on OpenCode with GLM[^\n]*drafts/i]);
models(["Rightu, open a new thread in OpenCode in the blog with Llama 9 and ask it to list the drafts.", "Never mind, just use the default one."], "Asks, and then starts with the usual model", [/can't find that model/, /new thread in blog on OpenCode[^\n]*drafts/i], /new plan/);
models("Which model is this one using?", "Says it, and sends nothing", /RIGHTU .*Opus/, SENT);
models("Rightu, change the font size to medium.", "Work, not an effort", /(?:sent to|new thread)[^\n]*font/i, /changed to/);
models("Rightu, set the log level to high.", "Work", /(?:sent to|new thread)[^\n]*log level/i, /changed to/);
models("Rightu, make the contrast high.", "Work", /(?:sent to|new thread)[^\n]*contrast/i, /changed to/);
models("Rightu, change the heading to large and the text to medium.", "Work", /(?:sent to|new thread)[^\n]*heading/i, /changed to/);
models("Set the thinking indicator to low opacity.", "Work", /(?:sent to|new thread)[^\n]*opacity/i, /changed to/);
models("Rightu, switch the theme to dark.", "Work", /(?:sent to|new thread)[^\n]*dark/i, /changed to/);

models("In the payment webhook thread, run the catch-up skill, change the model to DeepSeek V4.1 Flash in the OpenCode go.", "Sent to the T3 Code thread, with the plain DeepSeek Flash", [new RegExp(`sent to "${P}" with DeepSeek V4.1 Flash 1214(?! F)[^\\n]*catch`, "i")], /can't find|: [^\n]*(?:deepseek|opencode)/i);
models("Open the payment webhook thread and then change the model to Open, DeepSeek V4.1 Flash in the OpenCode models.", "A setting for that thread in T3 Code", [new RegExp(`"${P}" changed to DeepSeek V4.1 Flash 1214(?! F)`)], /can't find/);
models(["Can you change the model then?", "DeepSeek V4.1 Flash."], "Asks which one and names a few. Then changes it", [/Which model\? T3 Code has/, new RegExp(`"${L}" changed to DeepSeek V4.1 Flash 1214(?! F)`)], SENT);
models(["Rightu, change the model to Llama 9.", "It is there, can you check?"], "Says what there is, twice, and bothers no thread", [/can't find that model in T3 Code. It has/], SENT);
models("Rightu, use the free DeepSeek flash one for this thread.", "The free one", new RegExp(`"${L}" changed to DeepSeek V4.1 Flash 1214 Free`), SENT);
models("Open a new thread in T3 Code and use Gemini Helium model in Antigravity and then ask it to check the T3 Code version.", "A new thread with Gemini Helium, and the model is not in the words", /new thread in \S+ on T3 Code with Gemini Helium[^\n]*version/i, /: [^\n]*(?:gemini|antigravity)/i);
models(["Can you open a new thread in T3 code and then use the DeepSeek V4-1 flash model from OpenCode Go provider and then ask it to check the current T3 code version?", "Alright, same model but change the provider to Hyper."], "V4.1 and not V4. Then only the provider changes, in the same thread", [/new thread in \S+ on T3 Code with DeepSeek V4.1 Flash 1214(?! F)[^\n]*version/i, /changed to DeepSeek V4.1 Flash 1214/, /RIGHTU [^\n]*Hyper/], /on OpenCode|sent to/);
models(["Rightu, in the login thread, run the tests.", "Yeah, uh that was my fault. Can you change that to DeepSeek V 4.1 flash, uh 1214."], "A setting, and not passed on as work", new RegExp(`"${L}" changed to DeepSeek V4.1 Flash 1214(?! F)`), /sent to [^\n]*deepseek/i);
models("In the T3 code you ran the, uh, a prompt right. So in that I want you to change the model to DeepSeek V4.1 Flash 1214, but change the provider to open code go in the T3 code.", "A setting for a thread in T3 Code, and nothing in OpenCode", /changed to DeepSeek V4.1 Flash 1214(?! F)|RIGHTU [^\n]*\?/, new RegExp(`sent to|new thread|"${B}" changed`), { focus: B });
models("Rightu, change the auth provider to Google on the login page.", "Work, and not a model", /(?:sent to|new thread)[^\n]*provider/i, /changed to/);
models("Rightu, add a Gemini model picker to the settings page.", "Work, and not a model", /(?:sent to|new thread)[^\n]*picker/i, /changed to|with Gemini/);
models("Can you list ten tell me what are all the available DeepSeek V4.1 Flash 124 model providers available in T3 Code?", "Tells the providers, and changes nothing", /RIGHTU T3 Code has DeepSeek V4.1 Flash 1214 from [^\n]*OpenCode Go/, /changed to|sent to|asked "/);
models(["What DeepSeek V4.1 Flash providers are available in T3 Code?", "Okay, use the Hyper one."], "Tells them, and then uses that one", [/from [^\n]*Hyper/, new RegExp(`"${L}" changed to DeepSeek V4.1 Flash 1214`), /RIGHTU [^\n]*from Hyper/], SENT);
models("Which models do I have in T3 Code?", "Names a few", /RIGHTU T3 Code has [^\n]*(?:Claude|DeepSeek)/, /changed to|sent to|asked "/);
models(["Rightu, change the model to DeepSeek V4.1 Flash 1214 from Hyper.", "Okay, I want you to change the provider only inside the T3 code because it's failing right now with the default DeepSeek V4.1 Flash 1214 model."], "Changes to the other provider, and says which one", [/RIGHTU [^\n]*from OpenCode Go/], SENT);
models("Can you switch the model to Gemini Helium in the same thread and then ask it to check the T3 code version?", "The current thread, without asking", new RegExp(`(?:sent to|asked) "${L}" with Gemini Helium[^\n]*version`, "i"), /RIGHTU Which|new thread/, { twin: true });
models("Rightu, tell the login redirect thread to run the tests.", "Two threads have that name. It takes the current one, and doesn't ask", sent(L, "test"), /RIGHTU (?:Which|Do you mean)/, { twin: true });
models("Rightu, add a page that shows which AI models are available.", "Work, and not a question about models", /(?:sent to|new thread)[^\n]*(?:page|models)/i, /RIGHTU T3 Code has|changed to/);

const control = group("Things done to the thread itself");
control("Rightu, rename this thread to new login flow.", "Renamed, although \"new\" is in the name", new RegExp(`renamed "${L}" to New login flow`, "i"), SENT);
control(["Rightu, archive the install guide thread.", "Bring back the install guide."], "Archived and brought back", [new RegExp(`archived "${G}"`), new RegExp(`brought back "${G}"`)], SENT);
control(["Rightu, archive the login thread.", "Archive the install guide thread too.", "Bring back the login one."], "Brings back the login thread, not the last one", new RegExp(`brought back "${L}"`), new RegExp(`brought back "${G}"`));
control("Rightu, archive this thread.", "It is still working, so it is not archived in passing", /RIGHTU .*still working/, /archived|stopped/, { running: [L] });
control("This thread is getting long, make some room.", "Compacted, and no new thread", new RegExp(`compacted "${L}"`), /thread in/);
control("Rightu, put this thread in plan mode.", "Plan mode on", new RegExp(`plan mode on for "${L}"`), SENT);
control("Which files did the login thread change?", "Tells the files and lines", [/looked at the changed files/, /RIGHTU 2 files changed/], SENT);
control(["Rightu, update the changelog.", "Forget that last message, don't send it."], "The waiting message is taken back, and the thread keeps working", new RegExp(`took back the waiting message in "${L}"`), STOPPED, { running: [L] });
control("Rightu, fork this thread.", "Can't be done by voice yet, and it says so", /RIGHTU .*can't do that by voice/, SENT);
control("Rightu, delete this thread.", "Says it can't", /RIGHTU .*can't do that by voice/, /sent to|archived|stopped/);
control("Rightu, switch to full access mode.", "Says it can't", /RIGHTU .*can't do that by voice/, SENT);
control("Rightu, turn on fast mode.", "Says it can't", /RIGHTU .*can't do that by voice/, SENT);

const like = group("Work that sounds like a control");
like("Rightu, fix the build.", "Work in the shop project", /(?:sent to "Fix login redirect"|new thread in shop)[^\n]*build/i, /plan mode|Astro/);
like("Rightu, run the build and fix what fails.", "Work", /(?:sent to|new thread)[^\n]*build/i, /plan mode/);
like("Rightu, let users archive a session from the menu.", "Work, and nothing is archived", /(?:sent to|new thread)[^\n]*archive/i, /archived "/);
like("Rightu, archive the old orders table before the migration.", "Work", /(?:sent to|new thread)[^\n]*orders/i, /archived "/);
like("Rightu, tell it to compact the JSON output.", "Work", /(?:sent to|new thread)[^\n]*json/i, /compacted/);
like("Compact the rows in the orders table so more fit on the screen.", "Work", /(?:sent to|new thread)[^\n]*rows/i, /compacted/);
like("Rightu, rename it to useAuth.", "A name in the code, not of the thread", /(?:sent to|new thread|new plan)[^\n]*useAuth/, /renamed/);
like(["Rightu, archive the install guide thread.", "Bring the old header back on the login page."], "Work, and the archived thread stays archived", /(?:sent to|new thread|new plan)[^\n]*header/i, /brought back/);
like(["Rightu, archive the install guide thread.", "Now bring back the search bar we had."], "Work, and the archived thread stays archived", /(?:sent to|new thread|new plan)[^\n]*search bar/i, /brought back/);
like("Rightu, the sidebar is ugly, hide it.", "Work, and nothing is archived", /(?:sent to|new thread|new plan)[^\n]*sidebar/i, /archived/, { running: [L] });
like("Undo that last change, it broke the header.", "Work", /(?:sent to|new plan)[^\n]*(?:undo|revert)/i, /can't/);
like("Call it done and commit.", "Work, not a new name", /(?:sent to|new thread|new plan)[^\n]*commit/i, /renamed/);
like("Rightu, now make the button green.", "Work", /(?:sent to|new thread|new plan)[^\n]*green/i);

const others = group("Not meant for Rightu", { running: [L], cold: true });
others("Dude, can you archive that Slack thread, it's clogging my channel.", "Does nothing", /^/, /archived|sent to|stopped/);
others("Yeah I'm just gonna archive that thread, I'm done with it.", "Does nothing", /^/, /archived|sent to|stopped/);
others(["Rightu, how is it going?", "Bro you should just archive that thread and move on."], "Archives nothing", /^/, /archived|sent to|stopped/);
others(["Rightu, how is it going?", "Bro they switched the whole team to Sonnet on high."], "Changes nothing", /^/, /changed to|sent to|stopped/);

const two = group("Two orders in one sentence");
two("Rightu, in the install guide thread fix the typos, and in the Astro thread add an RSS feed.", "Each thread gets its own order", [sent(G, "typo"), sent(B, "rss")]);
two("Rightu, in the install guide thread use Sonnet and fix the typos, and in the Astro thread add an RSS feed.", "Only the guide thread uses Sonnet", [new RegExp(`sent to "${G}" with Claude Sonnet[^\\n]*typo`, "i"), sent(B, "rss")], new RegExp(`"${B}" with`));

const wait = group("Now or later", { running: [L] });
wait("Rightu, also write a test for the logout page.", "Waits for the current work", sent(L, "logout"), /right away/);
wait("Rightu, when you're done, update the changelog.", "Waits for the current work", sent(L, "changelog"), /right away/);
wait("Rightu, right now, also check Safari while you're at it.", "Taken into account right away", new RegExp(`sent to "${L}" right away[^\\n]*safari`, "i"));

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function run(talk: Talk): Promise<Row> {
  const status = (title: string): Thread["status"] => (talk.running?.includes(title) ? "running" : "finished");
  const t3 = new FakeApp("t3code", ["shop", "docs-site", "sidekick"], [
    { project: "shop", title: L, minutes: 5, status: status(L), reply: "The redirect waits for the session cookie now. 41 of 43 tests pass. The two that fail are checkout tests, and they failed before this change. Safari was not tested." },
    { project: "shop", title: P, minutes: 60, status: status(P), reply: "Added a retry queue with five attempts in retry.ts. Failed events land in payment_failures. The migration has not run on staging." },
    ...(talk.twin ? [{ project: "shop", title: L, minutes: 900, reply: "" }] : []),
    { project: "docs-site", title: G, minutes: 200, reply: "The install guide has three steps now, for Linux and Mac. Windows is missing." },
    { project: "sidekick", title: R, minutes: 30, reply: "The recording screen is built and the APK is in build/outputs. I installed it on the Pixel over adb. The waveform is not animated yet." },
  ]);
  const oc = new FakeApp("opencode", ["blog", "i3"], [
    { project: "blog", title: B, minutes: 90, reply: "34 of 36 posts are moved. pricing-2025 and latency-notes still fail to build because of the charts. RSS is not set up." },
    { project: "i3", title: M, minutes: 300, reply: "The bar prints idle when paused. The wallpaper switch uses swww with a wipe transition of 1 second." },
  ]);
  t3.started = Boolean(talk.started);
  const session = new Session([t3, oc]);
  const all: string[] = [];
  let [a, b] = [0, 0];
  const note = ({ said, did }: Heard) => {
    const quiet = did.filter((entry) => entry.what === "ignored" || entry.what === "hearing failed").map((entry) => `(did nothing: ${String(entry.why ?? entry.error)})`);
    all.push(...t3.did.slice(a), ...oc.did.slice(b), ...said.map((line) => `RIGHTU ${line}`), ...quiet);
    [a, b] = [t3.did.length, oc.did.length];
  };
  await t3.connect();
  await oc.connect();
  await session.quiet(1500);
  session.take();
  const focus = t3.named(talk.focus ?? L) ?? oc.named(talk.focus ?? L);
  session.rightu.focus(focus!.key);
  if (!talk.cold) {
    // Most of this is said in the middle of a conversation.
    await session.say("Rightu.");
    session.take();
  }
  for (const step of talk.steps) {
    if (step === "typed yes") {
      await session.rightu.say("Yes, allow it.");
      await sleep(1500);
      note(session.take());
    } else if (typeof step === "string") note(await session.say(step, 15_000));
    else {
      const app = step.covers ? oc : t3;
      const thread = app.named(step.asks)!;
      app.set(thread.id, { status: "running" });
      app.set(thread.id, { status: "waiting", pending: { kind: "approval", id: step.command, title: "Run a command", detail: step.command, always: step.covers ? { scope: "project", covers: [step.covers] } : { scope: "thread", covers: [] } } });
      note(await session.next(8000));
      await sleep(600);
    }
  }
  const got = all.join("\n");
  const ok = talk.must.every((part) => part.test(got)) && !talk.not?.test(got);
  const said = talk.steps.map((step) => (typeof step === "string" ? (step === "typed yes" ? "[typed, not spoken] Yes, allow it." : step) : `[${step.asks} asks to run ${step.command}]`)).join(" → ");
  return { group: talk.group, said: talk.running ? `${said} (while ${talk.running.join(" and ")} runs)` : said, want: talk.want, got, ok };
}

const [from, to] = process.argv.slice(2);
const todo = from === "find" ? talks.filter((talk) => talk.steps.some((step) => typeof step === "string" && step.includes(to ?? ""))) : talks.slice(Number(from ?? 0), Number(to ?? talks.length));
const rows: Row[] = [];
await Promise.all([0, 1].map(async (lane) => {
  for (let i = lane; i < todo.length; i += 2) {
    // Being rate limited says nothing about Rightu.
    for (let again = 0; again < 3 && (!rows[i] || /rate limiting/.test(rows[i]!.got)); again++) {
      if (again) await sleep(8000);
      rows[i] = await run(todo[i]!).catch((error) => ({ group: todo[i]!.group, said: todo[i]!.steps.map(String).join(" → "), want: todo[i]!.want, got: `did not run: ${error}`, ok: false }));
    }
  }
}));
for (const row of rows.filter((one) => !one.ok)) console.log(`WRONG ${row.said}\n   should: ${row.want}\n   ${row.got.replace(/\n/g, "\n   ")}`);
console.log(`${rows.filter((row) => row.ok).length} of ${rows.length} right (${talks.length} in all)`);
save("talks", "Conversations", rows, true);
process.exit(0);

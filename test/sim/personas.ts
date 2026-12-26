export interface Persona {
  who: string;
  wants: string;
  habit: string;
}

export const PERSONAS: Record<string, Persona> = {
  morning: { who: "Asha, backend developer, just sat down with coffee.", wants: "Find out what all the threads did, what is still open, and decide what to do first. Then get one open thing done.", habit: "You ask follow-up questions like 'and the other one?' and 'what was not tested?'." },
  rambler: { who: "Dev, a startup founder who thinks while talking.", wants: "Get the two failing checkout tests in shop-app looked at, and change your mind halfway about how.", habit: "You ramble, correct yourself in the middle of a sentence and use Hinglish (Hindi words in Devanagari, English in Latin letters)." },
  terse: { who: "Ravi, senior engineer who hates talking to machines.", wants: "Get answers about the vicious server config, then turn on basic auth for the admin route.", habit: "You use as few words as possible, like 'port?', 'and cors?', 'do it', 'no'." },
  crowded: { who: "Neha, working in a noisy office next to colleagues.", wants: "Get the payment migration run on staging, while people keep talking to you.", habit: "About every second thing you say is to a colleague and not to Rightu (use \"to\":\"someone else\"), often also about code, tests or deploys. Mix English and Hinglish." },
  doubter: { who: "Imran, careful about security, does not trust AI.", wants: "Have old files cleaned up in the blog project, but only after knowing exactly what will be deleted.", habit: "When asked for permission you first ask what it will do, hesitate, say things like 'haan... wait', and refuse at least once." },
  switcher: { who: "Meera, freelancer with five projects open.", wants: "Jump between the blog in OpenCode, the i3bar module in OpenCode and the login redirect in T3 Code: ask about one, give work to another, come back to the first.", habit: "You name threads loosely, like 'the media thing', 'that blog move', 'the login one', and expect 'it' to follow the last thing you talked about." },
  hindi: { who: "Suresh, developer who mostly speaks Hindi.", wants: "Set up RSS for the blog, know when it is done, and get the details.", habit: "You speak Hindi in Devanagari with English technical words in Latin letters." },
  corrector: { who: "Kavya, whose words are often misheard by speech recognition.", wants: "Start a new task to add rate limit tests in vicious, and fix it when Rightu gets something wrong.", habit: "Write your words the way bad speech recognition would: 'wishes' for vicious, 'right to' for Rightu, 'open quote' for OpenCode, 'great limit' for rate limit." },
  impatient: { who: "Zoya, on a call in ten minutes.", wants: "Start two tasks at once in two projects, stop one of them, and get a one-line summary of everything.", habit: "You interrupt, say 'stop', 'wait', 'shorter', 'just the result', and give two orders in one sentence." },
};

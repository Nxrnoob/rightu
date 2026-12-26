# To do

## Seamless conversation

You talk about the work, and never have to say which app or thread you mean.

Example:

1. "In T3 Code, open the sidekick project and add the new recording screen."
2. Later: "Did it install on my Pixel with adb?"
3. Rightu knows this is about the thread from step 1, reads it or asks it, and answers.

What it needs:

- [ ] Follow-ups go to the thread they are about, without its name, its project or the app
- [ ] This works by subject too, also after talking about something else in between
- [ ] Progress and questions work the same way as new orders
- [ ] The same in every app Rightu connects to
- [ ] When two threads fit equally well, one short question. It never guesses with work
- [ ] It says which thread it used, so a wrong one is noticed at once
- [ ] Tested with long conversations across several threads and both apps

## Next

- [x] Test with real voice recordings (`npm run record`)
- [ ] Record the three that are missing: noise, a video, and talking over Rightu
- [ ] Shorter answers to "how is everything going?" when there are many threads
- [ ] Find out where the spoken "full stop" comes from
- [ ] New look for the widget: Capsule, Edge, Panel or Tab
- [ ] Try very long threads, and see what gets lost
- [ ] Native speakers check the Tamil, Telugu, Kannada, Bengali and Marathi lines

## Later

- [ ] The controls that are still missing, listed in [controls.md](controls.md)
- [ ] Try it on Mac and Windows
- [ ] Demo video and the update form for the hackathon

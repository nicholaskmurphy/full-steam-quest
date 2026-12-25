# Helping with Full Steam Quest

I'm one dad and this started as a game for one kid, so help is welcome. You do not need to be a programmer for most of it.

The most useful things, in order:

1. Tell me about a question that is wrong, confusing or too hard for its level.
2. Send a new question.
3. Tell me about a bug on your device.
4. Send code.

## Report a question that is wrong or confusing

[Open a "question is wrong or confusing" issue](https://github.com/nicholaskmurphy/full-steam-quest/issues/new/choose). Paste the question as it appeared, say what is wrong with it, and say what the right answer should be if you know. A photo of the screen is fine.

This is the report I care about most. A kid should not be marked wrong because of my mistake.

## Add a question without writing code

The easy way: [open a "suggest a question" issue](https://github.com/nicholaskmurphy/full-steam-quest/issues/new/choose) and fill in the boxes. I will put it in the game.

A good question has seven parts:

| Part | Example |
| --- | --- |
| The question | Which force pulls a dropped ball down toward the ground? |
| The right answer | gravity |
| Three wrong answers | magnetism, electricity, wind |
| A one-line why, shown after the answer | Gravity is the invisible pull between Earth and everything on or near it. |
| A hint that does not give it away | What keeps your feet on the Earth? |
| The subject | Science |
| The level | 1 |

Levels: 1 is second grade work, 3 is third grade, 2 is in between. If you are not sure, guess and say so.

What makes a question good for this game:

- A second or third grader can read it by themselves. Short sentences, common words.
- Exactly one answer is right. The wrong answers are things a kid might really pick, not jokes.
- The answers are short. They go on big buttons, and on a phone there is not much room.
- The why teaches something in one sentence. The hint points at how to work it out.
- It is true. For science, history and geography, please say where you checked it.
- No trick questions. The point is practice, not catching a kid out.

## Add a question by editing the file yourself

Every question lives in `game.html` as plain text. You can edit that file in your browser on GitHub (the pencil button) and GitHub will walk you through sending the change to me as a pull request.

Search the file for one of these names to find the list for a subject:

| Name in the file | What is in it |
| --- | --- |
| `MATH_STATIC` | Math |
| `VOCAB_NEW` | Reading: vocabulary |
| `GRAMMAR_NEW` | Reading: grammar |
| `SCI_NEW` | Science |
| `HIST_GEO_NEW` | History and geography |
| `K8_BANKS`, `K8_MORE` | Kindergarten, 1st, 4th, 5th, 6th and 7th grade, by grade and subject. These rows stop after the hint: no level and no id |

A question is one row in the list. Copy a row that is already there and change the words:

```js
['Which force pulls a dropped ball down toward the ground?','gravity','magnetism','electricity','wind','Gravity is the invisible pull between Earth and everything on or near it.','What keeps your feet on the Earth?',1,'tr-sc-04'],
```

In order, that is: the question, the right answer, three wrong answers, the why, the hint, the level (1, 2 or 3), and an id.

Things that trip people up:

- The right answer always goes second. The game shuffles the buttons, so it will not always show up first.
- The id at the end has to be different from every other id in the file. Take the pattern of the rows around it and use the next number.
- Some lists have one more word after the id, like `'place_value'` or `'vocab'`. If the rows around yours have it, keep it.
- Each piece of text sits inside straight single quotes. If your text needs an apostrophe, use a curly one (’) or the file will break. The rows already in the file do this.
- Every row ends with a comma.
- Put the row next to the other rows of the same level.

If any of that goes wrong, send it anyway and say you were not sure. I would rather fix a comma than lose a good question.

Math questions that use random numbers (like `7 + 8 = ?`) are small functions further down, not rows. If you want one of those and do not write JavaScript, describe it in an issue.

## Report a bug on your device

[Open a "bug on my device" issue](https://github.com/nicholaskmurphy/full-steam-quest/issues/new/choose). I need the device, the browser, and what you saw. A screenshot helps a lot. The game is tested at eight screen sizes in headless Chrome, which is not the same as an old iPad in a kid's hands.

## Working on the code

There is no install step. You need Python 3 to build the site, and Node 22 or newer plus Chrome to run the tests.

- `game.html` is the whole game: markup, styles, three.js scene, sounds and questions. It is about 11,000 lines.
- `home.html` is the home page template. `today.html`, `daily.js` and `daily.css` are Today's five.
- `docs/` is the built site that GitHub Pages serves. `docs/parents.html` is written by hand.

Build:

```sh
python3 build.py
```

That writes `docs/play.html` from `game.html`, `docs/index.html` from `home.html`, and the 404 page, sitemap and manifest.

Test. Run both after every build:

```sh
node test.mjs file://$PWD/docs/play.html
node test-devices.mjs
```

If you changed a question, also run `node tools/make-daily.mjs` so Today's five picks it up.

`test.mjs` loads the game, starts it, builds every engine, generates 1,500 questions and prints what it found, including any JavaScript errors. `test-devices.mjs` serves `docs/` on a local port and plays the game at eight screen sizes. It fails on a JavaScript error, a clipped or overlapping panel, a touch target under 44px, a cookie, or any request that leaves the site.

Both scripts start Google Chrome in headless mode. To use a different Chromium build, set `CHROME=/path/to/chrome`. To run more than one at a time, give each its own `CDP_PORT`.

To try the game by hand, open `docs/play.html` in a browser. It works from a file, with no server.

### What I will and will not merge

- Yes: fixes to questions, new questions, bug fixes, accessibility fixes, real railroad details I got wrong, performance work for old devices.
- Ask first: new game modes, new subjects, big refactors. Open an idea issue so we can talk before you spend a weekend on it.
- No: anything that makes a network request from the game, ads, accounts, purchases, chat, links out of the game, or analytics beyond the one documented switch in `build.py`. The whole point is that a parent can read the file and trust it.

Keep the game in one file. It is a strange way to build software and I know it. It is also why a parent can view source and see everything.

I built this with a lot of help from AI coding tools, and you are welcome to use them too. You are still the one sending the change, so read it and run the tests before you do.

By contributing you agree that your work is released under the [MIT License](LICENSE), the same as the rest of the project.

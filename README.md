# Full Steam Quest

A free 3D train game I built for my second grader. You drive to the platform, answer a question to load the freight, and deliver it. Nothing gets loaded until you answer the question.

**Play it:** https://fullsteamquest.com/ · **For grown-ups:** https://fullsteamquest.com/parents.html

It runs in a browser tab on a phone, tablet, Chromebook or laptop. There is nothing to install and nothing to sign up for.

## Why this exists

I'm Nick, a dad. My son is in second grade, loves trains, and wanted screen time. I was tired of kids' games that wind a kid up and teach him nothing, and I still remember Conjunction Junction from Schoolhouse Rock, so I know a screen can do better than that.

It was supposed to be a small thing for one kid. It grew:

- 24 engines to earn, from an 1830s teakettle to a bullet train.
- Questions in math, reading, science, history and geography, and logic, with a K to 8 grade picker on the start screen and in Helpers (Kindergarten counting and phonics up through 8th grade algebra, slope, chemistry, and civics).
- Dispatch questions use the station you are headed to. Count freight cars, work out a missing load or use a clue from a station diary. The diagrams and numbers change as you play.
- Real railroad rules: three-light signals, the long-long-short-long crossing whistle, loaded trains that brake slower, steam engines that need firing.
- Four skies, holiday lights on every engine and station from December 1 to January 6 (or whenever you switch them on), and a photo mode that stops the world so you can walk the camera around the train and keep the picture.
- [Today's five](https://fullsteamquest.com/today): one question from each subject, new every day, for each grade. It prints as a one-page sheet with an answer key.
- A 10-minute play timer that only a grown-up can unlock, and focus settings like calm mode, bigger text and fewer choices.

I built it with a lot of help from AI coding tools (Claude). I decided what goes in it and I'm the one who answers for it, so if something is wrong, [tell me](https://github.com/nicholaskmurphy/full-steam-quest/issues/new/choose).

## You can read all of it

The reason the code is public is so a parent can see exactly what their kid is playing.

- The whole game is one file, [`game.html`](game.html). Every question a kid can be asked is in it as plain text, along with every rule and setting.
- The game code makes no network requests. Search the file for `fetch`, `XMLHttpRequest`, `sendBeacon` or `WebSocket` and you get nothing.
- `game.html` has two outside links, to Google Fonts and a CDN copy of three.js, because it also runs as a standalone preview. `build.py` swaps both for copies in `docs/`, so the site you play on loads everything from itself.
- No cookies. Progress is saved in the browser's local storage on the device and goes nowhere.
- All sound is synthesized in code. Every engine is built from shapes in code. There are no audio files and no model files.
- The site is built with analytics off. There is one optional switch, described under "Anonymous play counts" below along with exactly what it would send. `node test-devices.mjs` fails if the built site sets a cookie or makes any request to another site.
- No ads, no purchases, no accounts, no chat, and no links out of the game except the one to the grown-ups page.
- Core subjects are on by default. One Helpers switch ("Traditional core subjects") can be turned off to also mix in Bible verses. Those are in the source too.

Licensed under the [MIT License](LICENSE): free to read, copy, change and host yourself. The bundled `docs/three.min.js` is three.js r128 (MIT, © three.js authors) and the fonts in `docs/fonts/` are Barlow and Barlow Condensed (SIL Open Font License).

## Helping

You do not need to be a programmer. [CONTRIBUTING.md](CONTRIBUTING.md) has the details.

- A question is wrong or confusing: [open an issue](https://github.com/nicholaskmurphy/full-steam-quest/issues/new/choose). This is the report I care about most.
- You have a question to add: use the "suggest a new question" issue, or add a row to `game.html` yourself.
- Something is broken on your device: tell me the device and the browser.
- You write code: pull requests are welcome. Read "What I will and will not merge" in CONTRIBUTING.md first.
- Or star the repo, or send the link to another parent or a teacher.

## Working on it

- `game.html` is the game source (also published as a Claude artifact).
- `home.html` is the home page source. `today.html` is the Today's five page, and `daily.js` and `daily.css` are the widget both pages use.
- `node tools/make-daily.mjs` writes `docs/daily/`, the questions Today's five picks from. They come out of the built game, so run it after `build.py` whenever questions change.
- `python3 build.py [base-url]` writes the site to `docs/`: `index.html` (home page), `play.html` (the game), `404.html`, `robots.txt` and `sitemap.xml`. Screenshots for the home page live in `docs/img/`.
- `node test.mjs file://$PWD/docs/play.html` runs a headless Chrome smoke test, checks that the simulation waits at the title and samples 300 questions per grade.
- `node test-devices.mjs [screenshot-dir]` serves `docs/` on a local port and checks it at Chromebook (1366x768), iPad landscape (1024x768), iPad portrait (768x1024), iPhone portrait (390x844), iPhone landscape (844x390), small phone portrait (360x640), small phone landscape (667x375), and tiny phone portrait (320x568) sizes with touch input: 0 JS errors, nothing clipped or overlapping on the start, driving and quiz views, 44px touch targets, all 24 engines build, no cookies, and no requests leaving the site. The touch checks also open Helpers, Train Picker, Blueprint, Logbook and Shop, verify which panel receives the tap, and swipe through paint options.
- `node test-run.mjs` is the motion soak test. It drives the built game on a virtual clock over the whole loop and both branches, forward and in reverse, at 60 and 30 frames a second and with dropped frames, and starts the passing freight at every spacing so the two trains meet at each diamond. It fails if any vehicle or the camera jumps, cars stretch or bunch, speed snaps, or the player's train comes within 0.25 m of the freight. `--quick` runs a shorter pass and `--full` a denser one.
- Both suites can run side by side. Give each run its own `CDP_PORT` and a share of the work: `DEVICE='iPad landscape,iPad portrait' node test-devices.mjs`, or `node test-run.mjs --part=2/4`. The parts leave out the one scenario that measures drawing cost, so finish with `node test-run.mjs --only=drawn` by itself.
- `node tools/look.mjs` and `node tools/page.mjs` take pictures of the game and the site pages for checking by eye.
- `node tools/music-levels.mjs 14 /tmp/full-steam-audio` renders the music and both starter engines in Chrome. Listen to `titan.wav` and `diesel.wav` for idle, horn, acceleration, coasting and braking. The test checks peak levels, music balance and whether each engine moved.
- The test scripts use Google Chrome by default. Set `CHROME=/path/to/chrome-headless-shell` to run them in another Chromium build, for example when Chrome is busy.
- `docs/parents.html` is hand-written. `build.py` only rewrites its privacy paragraph (`<p id="privacy">`) and canonical link.

## Custom domain

The default build targets https://fullsteamquest.com/ and writes `docs/CNAME`. To host a copy somewhere else, point that domain's DNS at GitHub Pages first, then run `python3 build.py https://the-domain/` and push. That build puts the new address in every canonical link, the sitemap and the share tags. Building for a github.io address removes `docs/CNAME`. Saved games are per address, so progress does not carry from one address to another.

## Anonymous play counts

Off by default. The game calls `trackEvent(name, props)` for four events and sends nothing unless a provider is set:

| Event | Props |
| --- | --- |
| `game_start` | `fresh`, `two_player`, `touch` |
| `question_answered` | `correct`, `first_try`, `hint`, `subject`, `level` |
| `delivery_complete` | `deliveries` |
| `train_switched` | `loco` (engine number), `owned` |

To turn it on, change `ANALYTICS['provider']` at the top of `build.py` and rebuild. That is the only switch.

- `'plausible'`: cookie-free page views plus the four events. Set `plausible_domain` (and `plausible_src` if Plausible gives the site its own script URL).
- `'cloudflare'`: cookie-free page views only. Cloudflare Web Analytics has no custom events, so the four events are dropped. Set `cloudflare_token`.

Rules that hold either way: no cookies, no local identifiers, no names or typed text. Props are limited to numbers, true/false and one short word. Browsers that send Do Not Track or Global Privacy Control load no analytics script. The build swaps the privacy paragraph on `parents.html` to match. The Claude artifact copy of `game.html` never sends anything, because only the standalone page sets the provider. `test-devices.mjs` expects the default (`'none'`) build, since it fails on any request that leaves the site.

Engine and shop items are saved by position, never by name, so display names can change without touching `dfr-save-v2` saves.

## Controls

**Phones and tablets (touch):**

- **Go and Brake** are on the right. Hold Go to speed up. Release to coast. Hold Brake to stop.
- **Horn (bottom left):** hold to blow the horn or steam whistle. Near a road crossing, the long-long-short-long whistle code appears right beside it.
- **Top status strip:** shows the next station, distance, signal light, speed, XP, play timer, and the menu button (Shop, Pick a train, View, Sky/weather, Reverse, Sound, Save game, Helpers, Full screen).
- **Come-and-go buttons:** Reverse appears when stopped past a platform (or while backing up), Stoke fire appears on steam engines when pressure runs low, and Turbo appears when Arcade extras is turned on in Helpers.
- **Tap or swipe sideways** on the 3D view to switch camera views (Chase, Side, Front, High, Wheels, Train, Cab). Chase starts beside the nose and swings behind the engine as you pull away. Reduced motion skips that move.
- **Switch bar:** appears ahead of the Lake Bridge and Mountain Pass junctions so you can throw the switch (or wait when Express 77 has the crossing).

**Chromebook, laptop and desktop (keyboard and mouse):**

- `Up` / `W`: Go (power)
- `Down` / `S` / `Space`: Brake
- `H`: Horn or whistle
- `R`: Reverse or Forward (when stopped)
- `V` or `C` (or click the 3D view): Change camera view
- `B`: Throw branch switch when approaching a junction
- `X`: Stoke fire (steam engines)
- `Z`: Turbo boost (when Arcade extras is on)
- `L` or `[` / `]`: Pick or cycle trains
- `T`: Change sky and weather
- `M`: Mute or unmute sound
- `F`: Sky fireworks (when Arcade extras is on)
- `P`: Photo mode
- `1` to `4`: Pick a quiz answer
- You can also hold the Go and Brake buttons with a mouse.

## Rendering and the title screen

The title illustration in `docs/img/summit.jpg` is AI-generated key art. Gameplay uses the 3D models. The game warms up the GPU during loading, then waits for Start or Continue before running the simulation. The main line stores positions and directions about every 25 cm. Cars and cameras interpolate between those samples. The motion test independently reconstructs the curve.

## Real-railroad rules in the game

- Three-light signals before each station: red until the signal check is answered, then green (clear) or yellow (be ready to stop at the next station), red again behind the train. Dark when no train is near. When Express 77 holds a diamond crossing ahead, the status strip shows a red signal light and a wait cue until the track clears.
- Crossing whistle: long, long, short, long, started at the W post. The whistle code appears beside the horn button as it is sounded.
- A loaded train brakes more slowly than an empty one. Extra cars lengthen the air brake response, and curves add rolling resistance.
- Steam engines need firing: Stoke fire raises boiler pressure, pulling uses it, and the safety valve blows off when the boiler is full.
- A run report after each delivery gives up to three stars and one railroad fact.
- Helpers has an "Arcade extras" switch for the turbo boost, sky fireworks, dinosaur, volcano and whale. It is off in a new game and stays on for saves made before this change.

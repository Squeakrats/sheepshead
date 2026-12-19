# Sheepshead

A single-player, browser-based Sheepshead game (5-handed) written in TypeScript, where you play against four AI opponents whose skill you can tune in detail.

## Run it

```bash
npm install
npm run dev        # open the printed localhost URL
npm run build      # typecheck + production build into dist/
npm test           # engine + AI tests
```

Strength benchmark (one seat of each preset against a field of opponents):

```bash
BENCH=1 HANDS=1500 OPP=club PRESETS=casual,club,master npx vitest run tests/bench.test.ts --silent=false
```

## Features

- Full 5-handed rules: picking, burying, Called Ace partner (hold-card and must-play-ace rules, calling a ten, going alone), Jack of Diamonds partner, leasters, doublers or forced pick, schneider/schwarz, picker pays double on a loss.
- Per-opponent AI settings: 7 presets (Beginner → Grandmaster, plus a cheating "Card Shark") and 15 adjustable settings: lookahead simulations, thinking time, consistency, blunder rate, card memory, table reading, schmearing, trump management, leading discipline, pick aggressiveness, going alone, bury quality, simulated bidding, see-all-hands cheat, and play speed.
- Hints from the Grandmaster AI, last-trick viewer, trump tracker, score history, lifetime stats, keyboard shortcuts, four-color deck.
- 🍺 **3D tavern view** (default): play at a card table in the Squeaky Curd Tavern with four Wisconsin regulars: Greta (church-basement grandma, brandy old fashioned), Otto (dairy farmer in blaze orange), Helga (supper club owner, loves her German) and Lars (ice fisherman, mullet). They deal, hold their cards, play them onto the felt, cheer, facepalm, sip their drinks and trash-talk out loud using your browser's built-in voices. Settings → Display has **Voices** (also 🔊 / **V**), **German** (none / a little / lots of Bavarian Schafkopf table talk, translated in the bubble), **Chatter**, and **Classic 2D** if you want the flat table back. Chrome only lets a page speak after you've clicked on it once, so the first line or two may be silent.
- 🎵 **A bar that's alive**: locals wander in out of the snow (door bell and all), order brandy old fashioneds and curds from Bud the bartender, throw darts, groan or cheer at the football game on the TV, take forever to say goodbye, and every few minutes two of them get into a shoving match over walleye or snowmobile parking until Bud throws them both out. When the jukebox runs dry somebody feeds it a quarter and picks one of 16 made-up polkas, waltzes, oompah and bar-rock tunes (all synthesized in the browser). Click the jukebox to pick the next song yourself; **🎵** / **M** turns music and bar noise on or off. Settings → Display has **Jukebox & bar noise** (off / quiet / normal), **Bar life** (turn off the background crowd) and **Who sounds like who**, where you can give each character any voice installed on your computer and press ▶ to hear it. Installing a free "Premium" or "Enhanced" voice (macOS: System Settings → Accessibility → Spoken Content) makes a big difference.
- 📺 TV size for playing across the room: big text and cards, brighter labels. Click **📺 TV** in the top bar, press **T**, or open the game with `?tv` on the address (e.g. `http://localhost:5173/?tv`) to bookmark it. Settings → Display → Screen size also has a Large option for big monitors.

## How the AI works

- `src/ai/view.ts`: what a seat *knows*. Memory lapses drop played cards from its count, and table reading controls void tracking and Bayesian-style partner deduction from schmears, overtakes, and trump leads.
- `src/ai/heuristic.ts`: an expected-value card evaluator. It weighs the probability of winning the trick, the trick's point value, and the future value of a card; it also scores hand strength for picking and ranks bury/call choices.
- `src/ai/search.ts`: Monte-Carlo lookahead. It deals the unseen cards many times, consistent with known voids, the called-ace holder, and the picker's hold card, then plays every option to the end with a fast policy (`rollout.ts`).
- `src/ai/decide.ts`: combines these and applies the human-like knobs (softmax temperature, blunders). It runs in a Web Worker so the UI never stalls.

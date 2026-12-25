# Echo Beam

You are a beam of light. Race four rivals, your own recorded Echo and other players' ghosts through twenty generated stages, each harder than the last. It runs in any modern browser, with no libraries and no build step.

**Play:** https://vnmoorthy.github.io/echo-beam/

## Run

Run a local static server:

```sh
python3 -m http.server 8000
```

Open http://localhost:8000. There is no build step and all URLs are relative, so the game also works from a sub-path on any static host.

## Play

- **Computer:** steer with arrow keys, WASD or the mouse. Dash with Space.
- **Phone:** tilt to steer. It is on from the start, and the way you hold the phone when a run begins counts as level. Tap to dash, or drag to take over by touch. iPhones ask for motion access on the first Play tap. Switch tilt off in the menu if you prefer touch.
- There are twenty stages in five depths: Amber Halls, Crystal Deep, Ember Vaults, Violet Abyss and The Black. Every stage is faster and narrower than the one before, with hotter walls, more falling rocks and more Devourers. A new depth refills your light and brings all four rivals back, faster.
- Get to the exit. Rivals who go dark are out, and if nobody does, the last one through is. When everyone else has finished you have a few seconds left.
- Crystals lengthen your trail, which is also your life. From stage 2 it fades by itself.
- Dash through a rival to steal its light. Bold rivals do the same to you.
- Watch for walls that burn, orange rings where rocks are about to fall, and Devourers, which hunt the longest trail.
- New hurdles arrive as you go deeper, and keep piling up: gates that open and shut (stage 2), spinning blades (3), mines (5), gusts that push you off your line (9), a wall of dark that chases you (13), and a light that grows dim (17). A dash passes through gates, blades and blasts, but costs light.
- Meet your Echo to merge: you take its trail but lose your multiplier.
- After every stage you get a medal, points for your place, and a choice of one reward in three. Rewards last for the whole run and most have three levels.
- Pause with P or Escape, pick a reward with 1, 2 or 3, restart with R, mute with M.

## Leaderboard and ghosts

The daily cave is the same for everyone. When a run ends, type a name and press *Post score*. No account is needed. The day's three best runs become ghosts that everyone else races.

There is no server of ours, and nobody has to be trusted:

1. The game signs a small message holding your name and your run (the steering, not just the score) and sends it to four public [Nostr](https://nostr.com) relays, an open network that stores messages for anyone.
2. Every player's game reads those messages and replays each run through the rules, in a worker. Only the score that comes out is shown, so a made-up score never appears.
3. Every half hour a GitHub Action does the same and keeps an archive in `leaderboard.json` on the `scores` branch, in case a relay forgets.

Names and runs are public. The random key that ties your posts together stays in your browser.

*Challenge a friend* puts your run in a link, so they race your ghost in the same cave. That needs no account.

## Develop

Run all tests (rules, difficulty, replays, input, rendering):

```sh
npm test
```

Or run Node's test runner directly:

```sh
node --test
```

- `src/sim` holds the rules. They step 60 times a second, never read the clock, and use their own sine, cosine and arctangent, so that a run replays the same in every browser and on the server.
- `src/render`, `src/audio`, `src/input` and `src/ui` only read or feed that state.
- `src/sim/hurdles.js` holds the gates, blades, mines, gusts and the dark, and `src/sim/stages.js` says when each arrives and how fast everything grows.
- `src/net` signs, sends, reads and checks posted runs. `tools/update-leaderboard.mjs` and `.github/workflows/leaderboard.yml` archive them.
- `test/difficulty.test.js` keeps the game hard but fair: a bot with a person's reaction time must clear stage 1 in most caves, reach stage 5 in 30% to 65% and stage 9 in 8% to 35%, and almost never see stage 17. Even a bot with perfect reactions may finish all twenty in at most 15%. The whole difficulty curve is in `src/sim/stages.js`.

## Graphics

The cave is lit live in WebGL 2: a distance field of the walls drives their height, shadows and rough edges, and every beam, crystal and exit is a real light on the stone. The rock and floor surfaces are generated from noise, not photographed or downloaded. To remake them (needs NumPy, SciPy and Pillow):

```sh
python3 tools/make_textures.py
```

Resolution follows the frame rate, and phones use fewer lights and shadow steps. Without WebGL 2 the game uses its Canvas 2D renderer; add `?renderer=2d` to the address to see it.

## Voices

An announcer calls the race and all four rivals talk: they taunt you at the start of a stage, gloat when they steal your light and complain when you steal theirs. The 36 lines were performed by **ElevenLabs** (Eleven v4, text to speech), with one voice for each character. `src/audio/voices.js` picks a line for each race event, lets one voice speak at a time and turns the music down under it. The sound switch mutes the voices too.

The recordings are in `assets/voice`. They were made on the ElevenLabs Free plan on 22 December 2026, so they are for non-commercial use only and the repository licence does not cover them.

## Music

The soundtrack is written as notes in `src/audio/music.js` and played by Web Audio oscillators. Deeper stages add layers, and danger opens the filter. The music and sound effects use no audio files.

## How AI was used

- **GLM 5.3** wrote the first version and **Kimi K3.1 Pro** did the rework and the first WebGL renderer, both on Fireworks through Codex CLI.
- **Claude Opus 5.6** in Claude Code made the current surfaces, lighting, phone layout and tilt steering, the rivals, hazards, rewards, music and leaderboard, and ran the play tests. Claude also reviewed the earlier builds.
- **ElevenLabs** Eleven v4 performed the announcer and the four rivals. Claude wrote the lines and the code that plays them.
- The idea was picked from pitches by several models.

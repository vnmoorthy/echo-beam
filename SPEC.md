# Echo Beam: build brief

A browser game. You are a beam of light in a black cavern. Your last run comes back as Echo, a red beam that replays what you did and races you for the same light. Beat it, or merge with it to survive.

## Rules of the build
- Plain ES modules, no build step, no dependencies, no network, no downloaded assets. It must work from any static host and any sub-path (relative URLs only).
- All art is drawn in code on Canvas 2D. All sound and music is made with Web Audio. Nothing copied from another game.
- Files stay small and have one job. `src/sim/` is a pure deterministic simulation: fixed 60 Hz step, seeded random numbers, no DOM, no Date, no Math.random. `src/render/`, `src/audio/`, `src/input/`, `src/ui/` only read the sim state and its events.
- Tests run with `node --test` and need no install.

## Play
- Move with arrow keys, WASD, or by dragging or touching (steer toward the pointer). Space or a second tap dashes: 0.18 s burst, costs trail, passes through Devourers. P or Escape pauses. R restarts at once.
- The beam always moves; the player steers. The turn rate is generous and the feel is smooth and quick.
- Trail is health. Collecting lumens makes it longer. Walls and Devourers burn it. No trail left means the light goes out.
- One run is 5 linked caverns, about 2 to 3 minutes in total. Every cavern is generated from the seed, always has a path from entrance to exit (prove it with a flood fill), and is narrower than the last.
- Echo: record the inputs of each run. On the next run Echo starts from the player's last run on the SAME seed, replayed exactly. When its recording ends, or it is knocked off its path, a small local AI steers it (path finding on a flow field to lumens and exit, smooth steering). Rich lumens appear along Echo's recorded path so both want the same line. First run ever: Echo is an AI beam called First Light.
- Score: lumens x multiplier. The multiplier grows by 0.1 per lumen in a quick chain up to x5. Finish a cavern before Echo: +1 multiplier step and bonus.
- Merge: touch Echo to take its remaining trail. It costs the whole multiplier. Half a second of slow motion and a flash. When Echo is near, show clearly that the multiplier is at risk.
- Photo finish: once either beam is close to the exit, the dark collapses from the entrance as a visible wall and both beams speed up.
- Devourers: from cavern 2. They hunt the longest trail, so they can be led into Echo. Always telegraphed by eyes that open 0.7 s before they move.
- Daily seed (from the UTC date, passed in from the UI) and a "new cave" button. "Again" keeps the same seed so the player meets themselves.
- End screen: score, best, how far ahead of Echo, one short true sentence about the run, and a big Again button. Restart takes under half a second.
- The first 10 seconds teach the game with three words on screen at most. No text wall.

## Look
Pure black. The player's trail is warm gold, Echo is red orange, lumens are pale cyan sparks. Light is the only thing that shows the cave: walls glow where light passes and keep a fading memory of it. Additive glow, particles, a little screen shake (off when prefers-reduced-motion is set). It must hold 60 fps on a laptop: cache glow sprites, never use shadowBlur or per-pixel loops each frame. Full window, sharp on high-density screens (cap device pixel ratio at 2), works at 375 px wide.

## Sound
Lumens play notes from a pentatonic scale that climbs with the chain. A soft drone deepens with danger. Dash, wall burn, merge, win and out each have a sound. M mutes. Audio starts only after the first input.

## Debug hook
`window.echoBeam` exposes `{state, start(seed), step(n), input(dirX, dirY, dash)}` so tests can drive the game.

## Tests that must pass
- Same seed and inputs give an identical state hash after 60 s, twice.
- 300 seeds x 5 caverns: exit reachable, start is clear, at least 12 reachable lumens.
- A replayed Echo follows the recorded path exactly while undisturbed.
- Trail never goes below zero, no NaN, in 200 bot runs.
- A decent bot reaches the exit of cavern 1 in at least 80% of seeds and finishes all 5 caverns in 10% to 60% of seeds. Tune the difficulty until this is true, and print the numbers.

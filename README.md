# Echo Beam

Echo Beam is a dependency-free browser game about a beam of light racing its own recorded Echo through five generated caverns.

## Run

Run a local static server:

```sh
python3 -m http.server 8000
```

Open http://localhost:8000. There is no build step and all URLs are relative, so the game also works from a sub-path on any static host.

## Play

- **Computer:** steer with arrow keys, WASD or the mouse. Dash with Space.
- **Phone, touch:** drag anywhere to steer with a floating thumb stick. Dash with the button or a second finger.
- **Phone, tilt:** turn on *Tilt to steer* in the menu, then tip the phone. The way you hold it when a run starts counts as level. Tap to dash, or drag to take over by touch. iPhones ask for motion access once.
- Collect lumens to extend your trail and multiplier.
- Reach each exit before Echo; merging takes Echo's trail but resets the multiplier.
- Pause with P, Escape or the pause button, restart with R, and mute with M.

## Develop

Run the deterministic simulation and bot-difficulty tests:

```sh
npm test
```

Or run Node's test runner directly:

```sh
node --test
```

## Graphics

The cave is lit live in WebGL 2: a distance field of the walls drives their height, shadows and rough edges, and every beam, crystal and exit is a real light on the stone. The rock and floor surfaces are generated from noise, not photographed or downloaded. To remake them (needs NumPy, SciPy and Pillow):

```sh
python3 tools/make_textures.py
```

Resolution follows the frame rate, and phones use fewer lights and shadow steps. Without WebGL 2 the game uses its Canvas 2D renderer; add `?renderer=2d` to the address to see it.

## How AI was used

- **GLM 5.3** wrote the first version and **Kimi K3.1 Pro** did the rework and the first WebGL renderer, both on Fireworks through Codex CLI.
- **Claude Opus 5.6** in Claude Code made the current surfaces, lighting, phone layout and tilt steering, and ran the play tests. Claude also reviewed the earlier builds.
- The idea was picked from pitches by several models.

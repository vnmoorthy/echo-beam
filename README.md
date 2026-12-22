# Echo Beam

Echo Beam is a dependency-free browser game about a beam of light racing its own recorded Echo through five generated caverns.

## Run

Run a local static server:

```sh
python3 -m http.server 8000
```

Open http://localhost:8000. There is no build step and all URLs are relative, so the game also works from a sub-path on any static host.

## Play

- Steer with arrow keys, WASD, dragging, or touch.
- Dash with Space or a second finger.
- Collect lumens to extend your trail and multiplier.
- Reach each exit before Echo; merging takes Echo's trail but resets the multiplier.
- Pause with P or Escape, restart with R, and mute with M.

## Develop

Run the deterministic simulation and bot-difficulty tests:

```sh
npm test
```

Or run Node's test runner directly:

```sh
node --test
```

## How AI was used

GLM 5.3 wrote the first version and Kimi K3.1 Pro did the rework, both on Fireworks through Codex CLI. A Claude session wrote the reviews and ran the play tests. The idea was picked from pitches by several models.

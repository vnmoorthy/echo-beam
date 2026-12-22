# Echo Beam

Echo Beam is a dependency-free browser game about a beam of light racing its own recorded Echo through five generated caverns.

## Run

Open `index.html` directly in a modern browser, or host this folder with any static file server. There is no build step and all URLs are relative, so the game works from a sub-path.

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

# Review 8: phones and tilt steering

Seen on 390x844 and 844x390: no pause button and no dash button exist, "Daily" and "New cave" are 27 px tall, the finger covers the beam while steering, "P or Escape to continue" means nothing on a phone, and the "Multiplier at risk" label is always on although it should appear only near Echo (check why). The page asks for a favicon that is not there.

You own: `src/input/**`, `src/ui/**`, `src/main.js`, `index.html`, `styles.css`, `test/input.test.js`, new tests for new pure files. Do not touch `src/render`, `src/sim`, `assets`, `tools`.

## Tilt steering (`src/input/tilt.js`)
- Uses `deviceorientation`. Tip the phone and the beam goes the way a marble on the screen would roll.
- Pure function: beta, gamma and screen angle (0, 90, 180, 270) give the gravity direction in screen axes; from it pitch and roll in degrees. Work from the gravity vector, not raw beta/gamma, so holding the phone upright does not flip the axes.
- Neutral = how the phone is held when a run starts. Re-take it on Play, Again, Resume and after rotation. Dead zone 3 degrees, light smoothing (about 80 ms). Output is a direction, {0,0} inside the dead zone.
- iPhone: `DeviceOrientationEvent.requestPermission()` exists and must be called directly inside a tap. Ask only when the player turns tilt on, or taps Play with tilt already chosen. If refused, say "Motion access is off. Using touch." and carry on with touch. If no readings arrive within 1 second, say "No motion sensor found. Using touch."
- Menu and pause screen show a clear "Tilt" on/off switch, only on touch devices that have the event. Remember the choice in localStorage. The pause screen also has "Re-centre tilt".
- With tilt on: a tap anywhere is a dash, and a finger dragged more than 16 px takes over steering until it lifts.
- While playing hold a screen wake lock where supported (nobody is touching the screen), release it in menus, take it again when the page becomes visible.

## Touch
- Touch steering is a floating stick: it appears faintly where the finger lands, direction is from there to the finger (dead zone 10 px), and the origin follows when the finger goes further than 70 px. Mouse steering stays as it is.
- A round Dash button, 76 px, bottom right (left hand: a second finger anywhere still dashes), and a Pause button, 48 px, top right, both clear of the safe areas and the HUD. Touch devices only. Pressing them must not steer.
- Every button at least 48 px tall. Text at least 12 px. Pause text on touch: "Tap Resume to continue".
- Short vibration on wall burn, dash and merge where supported, off with reduced motion.
- Pause automatically when the page is hidden. Never build up time while hidden.

## Page
- `100dvh`, safe-area padding on all sides, no scrolling, pull-to-refresh, text selection, tap highlight or double-tap zoom. Menu fits 320x568 and 667x320 without clipping.
- HUD in portrait: one compact strip. The hints say what applies: "Drag to steer", "Tilt to steer" or "Steer".
- Inline SVG favicon, `apple-mobile-web-app-capable` tags, and a `manifest.webmanifest` (relative URLs, fullscreen, any orientation).
- The look: premium and quiet. Gold on near-black, soft glass panels with a hairline border, good spacing, no emoji.

## Tests
Pure tilt maths: flat, tipped each way, held at 45 and at 90 degrees, all four screen angles, dead zone, re-centre. Floating stick. Two fingers. Existing tests stay green. Run only `node --test test/input.test.js` and your new files.

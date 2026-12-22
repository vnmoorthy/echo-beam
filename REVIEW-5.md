# Review 5: mouse and touch steering crash the game
Reproduced in a real browser: press the mouse button and hold. `TypeError: target.getBoundingClientRect is not a function` is thrown inside the frame loop, so the game freezes for good. Phones cannot play.
Cause: `createInput(window, ...)`: `pointerVector` calls `target.getBoundingClientRect()` and `window` has no such method.
1. Fix `pointerVector` for a window target: use the player's screen anchor, otherwise the middle of the viewport.
2. The frame loop must survive one bad frame: always request the next frame, even when a frame throws; log the error once.
3. `createInput` only prevents default on pointerdown for the canvas, not for the buttons, so taps on Play, Daily, New cave, Again and Resume keep working. A press on a button must not steer.
4. Add a test for input in node with a small fake target (addEventListener, removeEventListener, innerWidth, innerHeight, no getBoundingClientRect): one pointer steers toward its position from the anchor, two pointers dash, release stops steering, keys win over the pointer.
Change nothing else. All tests green, suite under 40 s. You cannot write to .git. Finish with a two-line summary.

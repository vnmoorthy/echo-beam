# Review 3: the player's beam is invisible
In a real browser at normal speed neither beam nor trail is drawn (nor the exit rings, lumen cores and enemy eyes).
Cause: `makeOpenPath` in src/render/renderer.js starts with `path.rect(0, 0, pixelWidth, pixelHeight)` and is used with `clip(path, 'evenodd')`. The contours already surround the open cave, so the extra rectangle flips the clip: only solid rock is drawable.
1. Fix the clip so the open cave is drawable and islands of rock inside it are not.
2. Move the point-in-clip rule into a small pure function (even-odd over the contour loops) and add a test for seeds 1 to 20, all five caverns: the start, exit, every lumen and every waypoint are inside; the centre of rock tiles at least 2 tiles from any opening is outside.
3. The first pictures show the light as one flat blue-grey disc. Give the lit rock floor a little depth: a warmer, brighter centre around the player and a smooth falloff with no visible disc edge. Keep it cheap (cached sprites).
Change nothing else. Keep all tests green and fast. You cannot write to .git. Finish with a two-line summary.

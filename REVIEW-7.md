# Review 7: first look at the lit cave (seed 9, 2 s in, 1280x720)

The mood is right: warm light, wet rock, bloom. These things stop it from looking real or being playable. The texture path is already fixed (`../../../assets/`).

## Part A: floor material (`tools/make_textures.py`, `assets/floor-*.webp`, preview only)
The floor reads as corrugated cloth: evenly spaced parallel ridges and a woven grain. Replace it. Wanted: a worn limestone cave floor, with irregular fractured slabs (three sizes, rounded worn edges, thin dark joints of uneven width), shallow dished hollows holding fine gravel, scattered pebbles in groups rather than evenly, a few larger stones, dried mud patches, calcite stains. No parallel lines, no directional pattern, no regular grain. In the rock also remove the fine woven grain (it is a regular high-frequency pattern) and use irregular grain instead. The 2x2 preview must not show an obvious repeat: avoid single features that catch the eye. Same contract, sizes and seam rules.

## Part B: `src/render/gl/`
1. **Bug: dark blotches with hard edges.** `heightShadow` compares the blended, drifted height with a height sampled at different coordinates (`detailHeight` has no drift, scale or blend). Unrelated values, so whole patches go black. Sample both through one function with the same UVs and blend, and compute the drift once per pixel. The step should follow the light direction in world space.
2. **Bug: hard seam at the wall lip.** `surfaceSamples` switches material at `rockMix > 0.5`. Blend the two by `rockMix`, height-weighted so stones break the line.
3. **Too dark to play.** The player's light must show the whole corridor, both walls included, for about 420 px around the beam, and stay readable to about 600 px. Raise the light height (about 90 px), widen the falloff a lot, keep the highlight from burning out (the pool under the beam should show stone, not a white blob). Explored cave: clearly visible in cold blue. Unexplored but near: just perceptible outline of the walls. Target: median luminance (0..255) of the open cave within 300 px of the player between 60 and 110, and the wall lip brighter than the floor beside it.
4. **Walls are ruler-straight.** Displace the distance field with three octaves (about 180, 70 and 26 px wavelengths, total up to 14 px, mostly into the rock so the player never appears to hit empty air), and let the lip be uneven, with broken ledges. Use the same displaced field for shading, shadow and occlusion.
5. **Depth.** Walls must look like they rise toward the viewer: lit inner face, bright worn rim, then rock top fading out over 110 px. Beam shadows from corners should fall visibly across the floor.
6. **Echo versus player.** The echo's core is as white as the player's. Echo: deep ember red, dimmer, thinner, slightly transparent. Player: gold-white.
7. **Crystals.** All seven are the same shape at the same angle. Vary size, tilt, number of points (3 to 6) and tone from the lumen's position, give each point a light and a dark facet with a sharp edge, a contact shadow on the floor, and light on the stone around them.
8. Beam tail: starts too abruptly and looks like a drawn needle; soften it, add a faint warm afterglow on the floor along the trail.

Keep it at one full-screen lighting pass. Skip shadow marching for lights whose contribution is under 1 percent, and early-out for pixels deep in rock. `node --test` must pass.

## Also seen at 7 s and 14 s
- Wall faces show a regular cross-hatch, like planks or woven mesh, wherever light grazes them. Part of it is the woven grain in the maps (Part A). In the shader, fade detail normals on steep wall faces and stretch the UVs along the wall, not across it.
- Corners are cut at exact 45 degrees with straight lines between them. The three-octave displacement in item 4 must hide this completely.
- Off to the right everything is pure black except crystals. A player must be able to see where the corridor goes: give crystals a wider, softer pool of light (about 160 px) and draw the faint cold outline of near walls from item 3.
- Crystals are pure white from bloom. Lower their emission so the pale-blue facets stay visible.
- The dust haze must never hide the floor.

## Phones (Part B)
Portrait phones see barely one second ahead. In both renderers set the camera scale to clamp(min(width / 640, height / 520), 0.55, 1), and in portrait keep the beam in the left third. On phones cap internal resolution at 1.25x, use 10 shadow steps and 8 lights, and 3 bloom levels, behind one `quality` value that also drops when frames are slow. Everything must stay easy to read on a 390x844 screen in daylight.

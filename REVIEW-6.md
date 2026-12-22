# Review 6: make the cave look real

The game plays well but looks like flat shapes with glows. Goal: a wet limestone cave, filmed at night, lit only by the beam. Rules and simulation must not change (`src/sim/**` is off limits, all tests stay green).

## Shared contract: surface maps
Four files in `assets/`, all 1024x1024, seamlessly tileable, WebP quality 88, each under 500 KB:
- `rock-color.webp`, `floor-color.webp`: sRGB albedo with NO baked light or shadow, mean luminance 0.25 to 0.40.
- `rock-detail.webp`, `floor-detail.webp`: R = normal x, G = normal y (0.5 = flat, +y down the image), B = height 0..1.

## Part A: `tools/make_textures.py` (numpy, scipy, Pillow only; fixed seed; under 40 s; run with /opt/anaconda3/bin/python)
Must read as photographs of rock, not as noise or clouds.
- Rock: layered limestone. Build height from: large rounded lumps, warped horizontal strata with sharp broken ledges, two scales of Worley (F2-F1) fracture lines cut deep and thin, chipped facets (piecewise planar cells with random tilts), pits, fine grain. Apply a few passes of simple erosion so ledges look worn. All noise periodic (wrap or FFT) so the tile has no seam.
- Floor: worn flowstone with shallow ripples, plus scattered half-buried pebbles of three sizes (rounded domes, periodic placement, different tones), and gravel in the hollows.
- Colour follows geology: warm grey-brown base, darker in cracks, paler on worn edges, ochre and rust streaks along strata, faint green-grey patches. Low saturation. Fine speckle.
- Normals from the height map with periodic gradients, strong enough that a grazing light shows every ledge.
- Also write `assets/preview.png` (not shipped, add to .gitignore): each material 2x2 tiled, lit by one low warm light with diffuse, specular and cavity shading, so a person can judge it.

## Part B: WebGL2 renderer, new files `src/render/gl/*.js`
`createRenderer(canvas)` in `src/render/renderer.js` keeps its exact interface (`render`, `resize`, `particles`, same return value). It tries WebGL2 with a renderable half-float target (EXT_color_buffer_float or EXT_color_buffer_half_float) and otherwise, or if anything throws or the context is lost, uses the present 2D renderer, moved unchanged to `src/render/renderer2d.js`. `?renderer=2d` forces 2D. A canvas can hold only one context type, so test support on a throwaway canvas first. No libraries, no build step. Text (echo label) and the exit arrow go on a transparent 2D canvas laid over the GL canvas, pointer-events none, below the HUD.

Passes:
1. **Cave field**, once per cavern: signed distance to the wall from the existing contours (positive in open cave), at 1/4 world resolution, float or half-float texture, linear filtering. Exact EDT in JS; budget 120 ms. Until the images load, use flat fallback colours; never block play.
2. **Lit cave**, HDR. Per pixel world position, signed distance `d` (wobbled up to 6 px outward by periodic noise so walls are not ruler-straight).
   - Shape: open cave is a floor that curves up into the wall over the last ~70 px; the wall lip is rounded; solid rock is a higher surface that is visible for ~110 px past the lip and then falls into black. Normal = macro slope from the distance gradient + detail normal. World tiling about 520 px; break repetition by mixing two scales and offsets by low-frequency noise.
   - Lights: up to 16 (player, echo, nearest untaken lumens, exit, waking devourers). Each has position, height above the floor (~45 px), HDR colour, inverse-square falloff with a smooth cut-off. Lambert + GGX. Wetness varies by noise: roughness 0.25 in wet streaks and hollows, 0.8 on dry rock, so highlights slide across the stone as the beam moves.
   - Soft shadows for player and echo by marching the distance field (max 20 steps). Height-map self-shadowing: 4 short steps toward the player light in the detail height. This matters most for realism.
   - Ambient occlusion near walls and in cracks. Explored cave stays faintly visible in cold blue-grey (keep the memory idea, low-res accumulation texture).
3. **Air**: thin dust haze lit by the player and echo with the same shadow term, drifting slowly. Subtle.
4. **Emissive**, additive HDR: beams as a tapered hot filament (near white core, amber body, faint red edge) with gentle turbulence, not a chain of dots; particles as short motion-stretched sparks; lumens as small clusters of faceted pale-blue crystals growing from the floor with lit facets and inner glow (rich ones larger); exit as daylight pouring through a jagged opening, with light spilling across the rock; devourers as a darkness that swallows light with two wet eye glints. Echo red-orange versus player gold must be told apart at a glance.
5. **Bloom**: 4 or 5 level downsample/upsample, threshold-free, restrained. **Finish**: filmic (ACES) tone map, exposure that adapts slightly and slowly, light vignette, very fine grain, sRGB output, dither against banding.
6. The end-of-cave collapse: darkness closing from the left with falling dust and a dim red edge.

Speed: 60 fps on an M1 at 1280x720 DPR 2, and usable on phones: internal scale starts at min(dpr, 1.5) and drops in steps to 0.6 when the average frame is over 20 ms, rising again slowly. No per-frame allocation of textures, programs or big arrays. Handle resize and `webglcontextlost`. Respect reduced motion (no grain animation, shake or drift).

Readability wins over beauty: walls, lumens, exit and echo must be easy to see while playing. Expose `renderer.kind` ('gl' or '2d').

Tests: add tests for the pure parts (distance field sign and value, light selection, fallback choice). `node --test` must pass.

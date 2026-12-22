# Review 4: pressing Play with a mouse throws the beam across the cave
Reproduced in a real browser: click Play, touch nothing else. The player moves 920 px per frame for three frames and lands beside the exit. Pressing a key first hides it.
Cause: the simulation treats `vx, vy` as a unit direction, but a new beam starts with an unscaled speed in `vx`, and it is only normalised once there is steering input.
1. Make the starting direction a unit vector everywhere a beam is created or moved to a new cavern. In `moveBeam`, normalise the direction also when there is no input.
2. Tests, seeds 1 to 20: with no input at all, with input that starts after 30 frames, and with bot input plus dashes, no beam (player or Echo) moves more than 24 px in one step inside a cavern. With no input the player is still alive after 5 s.
Change nothing else. Keep all tests green and the suite under 40 s. You cannot write to .git. Finish with a two-line summary.

# FERRO / Nysa IV

[Play on Open Web Arcade](https://ferro.openwebarcade.com/) · [Listing](https://openwebarcade.com/games/ferro) · [Concept studies](concepts/)

![F-01 on the approach to the first gate](cover.jpg)

Drive the F-01 through eight orange gates. Use W/S for throttle and braking, A/D to steer, and hold and release Space to jump. R restarts the run. H hides the interface. This first playable course uses Three.js and WebGL 2. Its vehicle dynamics and particle wake are arcade approximations independent of the WebGPU lab.

Side lab and Top lab inspect the same sample. Pause to compare angles. Top lab hides the shoe, outlines the poles in orange and highlights tips near contact in copper. Returning to Drive starts a fresh run.

The lab opens with 9,177 interacting grains. Both sample depths use native display resolution up to the WebGPU device texture limit, 4× multisampling in the HDR scene, a 4096² grain shadow map and an 80-tap depth-of-field pass. There is no frame-rate-driven quality reduction.

## Run locally

Keep [index.html](dist/index.html) and [lab.html](dist/lab.html) together. Open index.html in desktop Chrome with hardware acceleration enabled. Both pages run silently and offline.

## A first experiment

Drag the magnet sideways to pull filings along the underside. Press Space to cut power. Let the grains fall. Drag down to a target gap near 3 mm in the deep bed or 2.1 mm in the thin bed, switch the field on, then slowly drag up and sideways. See which bridges hold. Reset repeats the initial lift. Moving too far from a settled sample may leave it out of reach.

- Field sets normalized excitation. Values above 100% overdrive the nominal setting. The on/off switch gates this value.
- Target gap is the requested height above the flat tray floor. The actuator has a limited slew rate. It starts close to the sample on reset.
- Focus moves the focal plane in mm relative to the center of the view. Scroll to zoom. H toggles the overlay.
- Thin bed and Deep bed switch sample and reset the lab. The thin cell isolates strands for macro photography. The dark rough foreground lip is fixed geometry. The deep sample removes the lip and increases the sample from 1,035 to 9,177 moving particles.
- Pause freezes the solver. Lens adjustments remain available.

## Model and limits

The field comes from [Magpylib](https://magpylib.readthedocs.io/en/stable/_pages/user_guide/guide_start_02_fundamentals.html). Run `uv run --with magpylib==5.2.3 python physics/field.py` to regenerate the checked-in table. Normal builds require only Node. The reference geometry approximates a controllable pole array with 15 long rectangular magnets of alternating polarization (21 mT at 100% excitation). A 0.75 mm plate separates the pole faces from the filings. Excitation scales the entire imposed field.

The GPU samples a 0.25 mm midplane grid of Bx, By and their x derivatives. The other derivatives follow from curl-free and divergence-free conditions in the long-bar approximation. The generator checks interpolation at 4,000 seeded positions against direct 3D calculations near the outer edge of the cell. RMS component differences for B and the stored derivatives were 0.00077 mT and 0.00105 T/m. This measures lookup accuracy for this geometry. Real material response still needs experimental calibration.

Each filing has a rotating long axis and anisotropic induced magnetization M. In SI units the applied acceleration is (∇B)ᵀ M / ρ and torque per volume is M × B. The simulation uses iron density 7,870 kg/m³ and effective susceptibilities 6.7 along and 2.3 across the axis. Nearby dipoles attract end to end and repel side by side. A single lagged estimate of neighbor induction in the sample plane is limited to 25% of the imposed field. It vanishes at power cut. The model omits remanence, saturation, eddy currents and full magnetic feedback.

Each step bins filings into 3D cells and integrates a separate output buffer. The capsule contact solver includes lever arms, normal damping, friction against moving surfaces and contact-only resistance to tumbling. Rotation about the long axis is omitted. The equal-mass approximation uses 0.185 simulation units cubed per filing. The short-range dipole law is softened inside one unit and tapers to zero by 1.65 units. Penetration and speeds are bounded for stability. There is no aerodynamic drag. The solver reduces corrections at multiple contacts and puts supported filings to sleep after sustained small motion. Impacts and changes to the magnet can wake them. Once the entire bed settles, idle simulation and rendering stop. This approximates static friction and can suppress slow creep.

One unit is 0.64 mm. Gravity is 0.8 m/s² downward. The integrator targets real time with a fixed step of 1/2600 second and up to 80 steps per frame. On slower hardware simulated time falls behind wall time. The header reports the actual ratio. Render quality stays fixed.

## Rebuild and verify

Run `npm ci && npm run build` with Node.js 22 or later to rebuild both pages from drive/ and src/. Run `npm test` with Google Chrome installed. The tests exercise driving, jumping, restart, lab view switching and stability at rest. The test verifies the mute flag before navigation. It checks the grain count, finite state, pickup, release, recapture and pause, and switches to the thin bed. The readback hook only exists in the test process. Atomic insertion order can change contact summation and exact counts. An isolated filing test runs the production integration kernel and checks free-fall acceleration. Neither test validates material constants.

## Credits and license

MIT. The renderer, geometry and material generation are self-contained. The cover is a Chrome screenshot of the running course. The Drive bundle includes Three.js under its MIT license. The four AI-generated preproduction images and prompts in concepts/ are visual references only. No external game assets are loaded.

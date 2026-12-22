# FERRO / Nysa IV

[Play on Open Web Arcade](https://ferro.openwebarcade.com/) · [Listing](https://openwebarcade.com/games/ferro) · [Concept studies](concepts/)

![Flight above the Nysa IV basin](cover.jpg)

Press **W** to launch. Bank with A / D and use the up and down arrows to climb or dive. W / S change cruise speed. Space deploys the steering jets for tight turns. Tap Space again to fold them and hold Shift to boost. Drag to orbit, scroll to zoom and press C to recenter. P pauses, R returns to the crest and H hides controls. Use a desktop keyboard and mouse. This free-flight preview stops before the Transfer.

See the [flight notes and asset credits](flight/README.md) for the rendering and flight model.

## Magnetic lab controls

Choose Landscape from the flight screen for mutual induction or Magnetic lab for the rectangular magnet.

Press F for a closer look. I resets the bed and switches between mutual induction and the source-only model. Both modes include grain-to-grain forces. Move the pointer to steer, tap Q to lower or E to raise, and press Space to switch power. Drag to orbit and scroll to zoom. P pauses, H hides the overlay and R resets. Desktop WebGPU required. Each rendered frame advances 50 microseconds of simulation time unless paused.

## Magnetic landscape

Two layers of 38 µm iron spheres cover a 40 mm square tray in vacuum. The source is a kinematically driven, uniformly magnetized sphere of radius 1.5 mm with its axis vertical. Its polar surface field switches between 4 mT and zero. The starting gap is 0.5 mm. The scenery is decorative.

Outside the sphere the [dipole field](https://www.phys.ufl.edu/~thorn/homepage/emlectures1.pdf#page=58) is B = (Bpole/2)(R/r)³(3 nᵧ n − ŷ), with n pointing from source center to grain. In the high-permeability sphere limit the induced moment is 3VB/μ₀. With the source alone, the external acceleration is 3∇|B|²/(2μ₀ρ) with ρ = 7870 kg/m³. Gravity adds 0.8 m/s² downward. The shader converts acceleration to mm/s². No force refers to a target shape or a grain's starting position.

Three.js r187 TSL and WGSL compute the external field, bin all 2,097,152 positions, accumulate pair forces from a common snapshot and integrate with semi-implicit Euler. The grid visits 27 cells, hashing vertical bins modulo 16. Distance checks reject distant entries. Dipole forces use both induced moments, soften at contact, and taper between 62 and 76 µm. Linear spring contacts have normal damping and friction limited by the normal force. The tray and sphere project penetrations out and damp tangential slip. There is no fluid drag.

In mutual mode the GPU starts each step at the source field and performs two damped Jacobi iterations. With a = μ₀m/(3V), each neighbor adds (19 µm/r)³ [3n(n·a) − a] to the local field along separation direction n, with the same short-range regularization as the forces. Each sweep mixes 72% of the new estimate with 28% of the previous one. Each reads a complete snapshot. Both the dipole-pair law and the transposed source field Jacobian use the updated moments. Switching the source off clears induction.

Two sweeps approximate local feedback. They do not guarantee convergence. The model omits long-range grain fields, saturation, hysteresis, adhesion, rotational inertia and irregular contact shapes. The renderer uses faceted impostors for the spherical contacts. Contact parameters are illustrative and soft grains can overlap. Very dense bins can exceed the 128-entry traversal bound and miss pairs. Atomic ordering can change exact outcomes.

## Cycles inspection chamber

Run `blender --background --factory-startup --python-exit-code 1 --python landscape/bake.py` from the repository root with Blender 4.4.3 after changing the static set or lights. The Python file builds the complete set from primitives. Cycles renders the 1024 × 512 panorama and 512 × 512 orthographic tray into chamber.bin and tray.bin (log RGB8), plus 27 panoramic samples reduced into probes.bin (little-endian float32 RGB, cosine-weighted ±axis lobes ordered +X,+Y,+Z,−X,−Y,−Z). The stage uses one scene unit per mm. Rebuild both pages after baking.

The probe volume lights the moving head and provides overhead irradiance for the powder. The central panorama supplies rough reflections. The renderer approximates dynamic shadows and uses four-sample coverage in the HDR pass before depth of field and bloom.

## Historical terrain attribution

Elevation data courtesy of NASA/GSFC/LRO/LOLA, Michael K. Barker, [A New View of the Lunar South Pole from LOLA](https://pgda.gsfc.nasa.gov/products/90). Run `uv run --with rasterio python physics/lunar.py` to extract a 1024 × 1024 window at column 20480, row 18432 of LDEM_83S_10MPP_ADJ.TIF. The script averages 2 × 2 pixels and stores decimetres relative to −2100 m in physics/lunar.bin. The chamber does not load this historical dataset.

Nysa IV is fictional. The earlier landscape used lunar relief for its ridges.

## Lab views

Side lab and Top lab inspect the same sample. Pause to compare angles. Top lab hides the shoe, outlines the poles in orange and highlights tips near contact in copper. Returning to Landscape resets the scene.

The lab opens with 9,177 interacting grains. Both sample depths use native display resolution up to the WebGPU device texture limit, 4× multisampling in the HDR scene, a 4096² grain shadow map and an 80-tap depth-of-field pass. There is no frame-rate-driven quality reduction.

## Run locally

Keep [index.html](dist/index.html), [stone.js](dist/stone.js), [landscape.html](dist/landscape.html) and [lab.html](dist/lab.html) together. Open index.html in desktop Chrome with hardware acceleration enabled. All three pages run silently and offline.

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

Run `npm ci && npm run build` with Node.js 22 or later to rebuild all pages from flight/, landscape/ and src/. Run `node flight.test.cjs` to check flight. Run `npm test` with Google Chrome installed. The tests exercise the landscape controls, axial and off-axis field gradients, polarity reversal, dipole attraction and repulsion, full-bed pickup and release, reset, lab view switching and stability at rest. The test verifies the mute flag before navigation. It checks the grain count, finite state, pickup, release, recapture and pause, and switches to the thin bed. The readback hook only exists in the test process. Atomic insertion order can change contact summation and exact counts. An isolated filing test runs the production integration kernel and checks free-fall acceleration. Neither test validates material constants.

## Credits and license

Ferro code and original artwork use the MIT license. Three.js is MIT licensed and its license is embedded in both Three.js pages. The flight build bundles three CC0 assets from Poly Haven. See the [flight asset credits](flight/README.md#asset-credits) for authors, sources and modifications. The cover is an in-game Chrome capture. The AI-generated concepts are design references only.

# Flight preview

Compare the default camera at 1440 × 810 with [the approved frame](../concepts/Ferro-02-Nysa-IV.png). The Kestrel spans about 7.7 m. Chase distance starts at 21.8 m. The planet and its rings are an celestial layer over a photographic HDR sky, the near basin and arch are triangle meshes. Distant relief repeats a decimated, mirrored basin beyond the flight boundary.

W launches from a frozen preview. W and S adjust cruise speed from 12 to 82 m/s. Shift commands 115 m/s. A and D bank, up and down arrows pitch. Flight assistance commands acceleration toward the requested velocity under 1.6 m/s² gravity. Automatic clearance uses a short terrain lookahead. The controller levels off after you climb out, resumes skimming on low dives and turns back at the survey boundary. Terrain clearance, speed limits, the ceiling and an enclosing collision sphere at the arch are gameplay assists. This is a kinematic attitude controller with integrated translation. Space toggles the vector arms, even before launch. Two opposed jets accelerate yaw while banking. Allow 0.74 s for the sweep. Vector mode limits the speed command to 42 m/s, including when Shift is held. Fold to restore the selected throttle. Holding Shift in cruise partially spreads the arms for symmetric boost.

The flight computer integrates additional yaw momentum from the jet couple, 2 × lateral reach × differential force, about the local vertical with assisted attitude compensation. Estimated inertia uses a 15,200 kg m² hull, two 74 kg hollow beams and 48 kg tip units with 5.9 kN available per side. These are design estimates. Boost maps common thrust to a speed request. Propellant consumption, aerodynamic lift and full six-axis dynamics are outside this model. The arch and ground use conservative nozzle spheres with the same hinge pose as rendering. The spars themselves have no separate colliders.

## Asset workflow

From the repo root with Node 22+, Blender 4.4.3 and uv installed, after npm ci, run

    uv run --with numpy --with pillow flight/maps.py
    node flight/ship.mjs
    uv run --with cadquery==2.8.0 python flight/vector/cad.py
    blender -b --factory-startup -t 1 --python-exit-code 1 -P flight/vector/export.py
    node flight/vector/test.mjs
    blender -b --factory-startup -t 1 --python-exit-code 1 --python flight/bake.py
    npm run build
    node flight.test.cjs

Keep dist/stone.js beside dist/index.html for both desktop and hosted play. The scans are bundled in a separate local script to stay within the arcade file limit. The muted Chrome test checks launch, motion, steering, orbit and reset. Set OUT to an existing directory for JPEG captures. Aim for 60 Hz on desktop. Draw directly with Three.js r187 WebGL2 at display pixel ratio using the multisampled default framebuffer. No offscreen color pass. Chrome's canvas sample count depends on the driver. The older WebGPU experiments remain separate.

Cycles uses 16 samples and up to four bounces for the diffuse atlases. The white-light bake excludes receiver color. It uses average brown reflectance for bounce, before fine relief and sand detail are added in the shader. Rows start at V=0. The RGB8 data stores sqrt(linear / 6). Keep the float masters in /tmp/ferro-sand.npy and /tmp/ferro-bridge.npy when editing. The separate 512 × 256 reflection capture in sky.hdr comes from the starting ridge and includes the surrounding rocks. The visible sky uses the full 4096 × 2048 source in sky/. Rebuild the meshes, placement list, lighting atlases, probes and panorama when static geometry or illumination changes.

Probes sample six 2 × 2 diffuse receivers at 48 samples each. The grid starts at (-900, -25, -900) m and contains 37 × 6 × 37 samples every 50 m. The nearest above-ground sample extends below the surface. field.bin holds two little-endian RGBA16F volumes, X fastest, for dominant direction and strength, then directional RGB and ambient. Fragment shading interpolates these alongside real-time PCF shadows, a local contact term and filtered environment reflections. The grid cannot resolve individual fine shadow edges.

## Dawn basin

The sun points toward (0.82, 0.102, −0.57) in Three.js coordinates, at 5.83° elevation. Its linear color is (1, 0.565, 0.238) and its intensity is 12.5 in both Cycles and Three.js. The HDR sun sits at (2455, 1090) from bottom left. The sky shader adds 1.233 radians to atan2(z, x) in the equirectangular lookup. Cycles rotates the corresponding Z-up sampling vector by the opposite angle. The world caps the solar peak before the analytic key adds direct light. The visible sky has an independent cool exposure for contrast with the gold sun. The reflection capture uses a quarter-turn correction for the Three.js longitude origin. The planet and rings are a distant visual layer excluded from scene lighting.

The basin uses tilted rock beds, asymmetric fault scarps, wind gaps and two buttresses calculated on the collision grid. Flight assist treats the steepest cliff faces as height changes. The shader varies weathering across individual facets. A local light and bounce approximation follows both thrusters as their intensity changes with speed. The 1536² terrain and 512² arch maps encode diffuse light. The shader adds view-dependent sheen, responds to surface normals and limits live shadow darkening on those maps to the ship footprint. The ship and scanned rocks use interpolated lighting and a live 4096² directional shadow map.

Blender imports four CC0 scan meshes. Each row in outcrops.json holds a zero-based scan index in the order listed in stone.js, world XYZ, yaw in radians and XYZ scales. The bake registers each scan by its own bounds, then uses the scan vertices to build the apron of broken rock. It welds duplicate UV seam vertices by position to identify the actual cut perimeter of large scans. The terrain rises to meet those edges. The fragment shader samples the same terrain grid to vary surface color at shallow contacts. A cool fill approximates scattered light on exposed rock. The flight controller adds a one-metre grid of upper surface samples with a four-metre safety margin to its terrain clearance checks. It treats overhangs as solid. The arch has its own triangle collider. At distance the same cliff can be recognized from more than one angle.

## Asset credits

Poly Haven [CC0 assets](https://polyhaven.com/license) are distributed separately from the MIT code. Each scan directory includes a scan.json with source URLs, hashes and raw dimensions in millimetres. No network access is needed at runtime.

- [Syferfontein 6d Clear (Pure Sky)](https://polyhaven.com/a/syferfontein_6d_clear_puresky) by Greg Zaal, sky edits by Jarod Guest. The [4K HDR manifest](sky/sky.json) includes the original source digest and dimensions.
- [Namaqualand Cliff 01](https://polyhaven.com/a/namaqualand_cliff_01) by Jenelle van Heerden and Rico Cilliers. See the [capture expedition](https://blog.polyhaven.com/namaqualand/). The 2K glTF is packed into [model.glb](scans/cliff/model.glb) with its original 94,369 triangles and textures. It spans 8.28 × 4.96 × 4.39 m in XYZ. Used for foothill clusters.
- [Namaqualand Cliff 02](https://polyhaven.com/a/namaqualand_cliff_02) by Dario Barresi and Rico Cilliers. [Scan 1](scans/namaqualand_cliff_02/) measures 20.23 × 7.18 × 6.59 m in the shipped mesh and has 194,080 triangles. Six placements form the main broken shelves.
- [Rock Face 01](https://polyhaven.com/a/rock_face_01) by Dario Barresi. [Scan 2](scans/rock_face_01/) measures 4.95 × 3.56 × 3.83 m with 20,174 triangles.
- [Rock Face 02](https://polyhaven.com/a/rock_face_02) by Dario Barresi and Rico Cilliers. [Scan 3](scans/rock_face_02/) measures 2.71 × 2.47 × 2.13 m with 29,566 triangles. Both rock faces also form smaller debris clusters.
- [Aerial Beach 01](https://polyhaven.com/a/aerial_beach_01) by Rob Tuytel. The [sand maps](scans/sand/) repeat at 30 m. The shader converts the sand color to cool volcanic tones and adds fine ripples.
- [Cliff Side](https://polyhaven.com/a/cliff_side) photographed by James Ray Cock and Dario Barresi, processed by Jenelle van Heerden. The [wall maps](scans/wall/) use a 1.83 m triplanar projection with added large-scale color variation.

Mesh dimensions above are measured from glTF vertex bounds in XYZ. Provider dimensions in the manifests can differ. The 60 instances are scaled to fictional formations up to 132 m wide and grouped into 23 spatial batches before culling. Slopes can fully cover some debris. The arch and distant terrain are authored geometry.

All six surface and model sets include 2048² sRGB albedo, linear OpenGL normals and packed occlusion, roughness and metalness data. Sand and rock are dielectric. The terrain uses the red and green channels for cavity detail and surface roughness. Large-scale elevations come from the authored terrain and registered cliff geometry. The procedural Kestrel, basin design, lighting and flight code are original to Ferro. Three.js and its addons are MIT licensed.


### Vector hardware

`flight/vector/rig.json` defines the right pivot in ship metres, hinge limits in radians, actuator timing, nozzle locations and load assumptions. Mirror across X for port. CadQuery builds the fork, pin, rotating spar and double-ended jet, exports STEP and STL to the ignored build folder and checks rotor-to-mount distance at 13 angles. Mating and welded details inside each group are intentionally overlapping. Blender keeps the group origins on the shaft, applies the millimetre conversion and projects UVs for Kestrel's five shared finishes. The GLB test reads the titanium exit ring vertices and checks registration along both arcs. Moving parts use the existing Cycles probe field, live shadows and jet lights. A hardware-only change requires no terrain rebake.

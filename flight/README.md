# Flight preview

Compare the default camera at 1440 × 810 with [the approved frame](../concepts/Ferro-02-Nysa-IV.png). The Kestrel spans about 7.7 m. Chase distance starts at 21.8 m. The planet and its rings are an angular sky shader, the near basin and arch are triangle meshes. Distant relief repeats a decimated, mirrored basin beyond the flight boundary.

W launches from a frozen preview. W and S adjust cruise speed from 12 to 82 m/s. Shift commands 115 m/s. A and D bank, up and down arrows pitch. Flight assistance commands acceleration toward the requested velocity under 1.6 m/s² gravity. Automatic clearance uses a short terrain lookahead. The controller levels off after you climb out, resumes skimming on low dives and turns back at the survey boundary. Terrain clearance, speed limits, the ceiling and an enclosing collision sphere at the arch are gameplay assists. This is a kinematic attitude controller with integrated translation. It does not simulate propellant, lift or individual thruster torques.

## Asset workflow

From the repo root with Node 22+, Blender 4.4.3 and uv installed, after npm ci, run

    uv run --with numpy --with pillow flight/maps.py
    node flight/ship.mjs
    blender -b --factory-startup -t 1 --python-exit-code 1 --python flight/bake.py
    npm run build
    node flight.test.cjs

The muted Chrome test checks launch, motion, steering, orbit and reset. Set OUT to an existing directory for JPEG captures. Aim for 60 Hz on desktop. Draw directly with Three.js r187 WebGL2 at display pixel ratio using the multisampled default framebuffer. No offscreen color pass. Chrome's canvas sample count depends on the driver. The older WebGPU experiments remain separate.

Cycles uses 16 samples and up to four bounces for the diffuse atlases. The white-light bake excludes receiver color. It uses average brown reflectance for bounce, before fine relief and sand detail are added in the shader. Rows start at V=0. The RGB8 data stores sqrt(linear / 6). Keep the float masters in /tmp/ferro-sand.npy and /tmp/ferro-bridge.npy when editing. The HDR panorama comes from the starting ridge. Rebuild the meshes, placement list, lighting atlases, probes and panorama when static geometry or illumination changes.

Probes sample six 2 × 2 diffuse receivers at 48 samples each. The grid starts at (-900, -25, -900) m and contains 37 × 6 × 37 samples every 50 m. The nearest above-ground sample extends below the surface. field.bin holds two little-endian RGBA16F volumes, X fastest, for dominant direction and strength, then directional RGB and ambient. Fragment shading interpolates these alongside real-time PCF shadows, a local contact term and filtered environment reflections. The grid cannot resolve individual fine shadow edges.

## Dawn basin

The camera looks across an authored basin on an airless moon. The low key points toward (0.64, 0.23, −0.82) in Three.js coordinates. Its linear color is (1, 0.565, 0.238) and its intensity is 11 in both Cycles and Three.js. The 1536² terrain and 512² arch maps encode diffuse light. The shader adds view-dependent sheen, responds to surface normals and limits live shadow darkening on those maps to the ship footprint. The ship and scanned rocks use interpolated lighting and a live 4096² directional shadow map.

Blender imports a single glTF cliff and instances it 35 times. Each row in outcrops.json holds world XYZ, yaw in radians and XYZ scales. The bake uses scaled scan vertices to build the apron of broken rock under each outcrop. The flight controller adds a one-metre grid of upper surface samples with a four-metre safety margin to its terrain clearance checks. It treats overhangs as solid. The arch has its own triangle collider. At distance the same cliff can be recognized from more than one angle.

## Asset credits

Poly Haven [CC0 assets](https://polyhaven.com/license) are distributed separately from the MIT code. Each scan directory includes a scan.json with source URLs, hashes and raw dimensions in millimetres. No network access is needed at runtime.

- [Namaqualand Cliff 01](https://polyhaven.com/a/namaqualand_cliff_01) by Jenelle van Heerden and Rico Cilliers. See the [capture expedition](https://blog.polyhaven.com/namaqualand/). The 2K glTF is packed into [model.glb](scans/cliff/model.glb) with its original 94,369 triangles and textures. It spans 8.28 × 4.96 × 4.39 m in XYZ. Instances are stretched, turned, darkened and partially buried as large fictional outcrops, with widths up to 75 m. Ten spatial batches draw the rocks before frustum culling.
- [Aerial Beach 01](https://polyhaven.com/a/aerial_beach_01) by Rob Tuytel. The [sand maps](scans/sand/) repeat at 30 m. The shader converts the sand color to cool volcanic tones and adds fine ripples.
- [Cliff Side](https://polyhaven.com/a/cliff_side) photographed by James Ray Cock and Dario Barresi, processed by Jenelle van Heerden. The [wall maps](scans/wall/) use a 1.83 m triplanar projection with added large-scale color variation.

All three sets include 2048² sRGB albedo, linear OpenGL normals and packed occlusion, roughness and metalness data. Sand and rock are dielectric. The terrain uses the red and green channels for cavity detail and surface roughness. Large-scale elevations come from the authored terrain and registered cliff geometry. The procedural Kestrel, basin design, lighting and flight code are original to Ferro. Three.js and its addons are MIT licensed.

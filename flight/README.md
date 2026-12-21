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

Cycles uses 16 samples and up to four bounces for the diffuse atlases. The white-light bake excludes receiver color. It uses average brown reflectance for bounce, before fine relief and sand detail are added in the shader. Rows start at V=0. The RGB8 data stores sqrt(linear / 4). Keep the float masters in /tmp/ferro-sand.npy and /tmp/ferro-bridge.npy when editing. The HDR panorama comes from the starting ridge. Rebuild all five bake products when static geometry or illumination changes.

Probes sample six 2 × 2 diffuse receivers at 48 samples each. The grid starts at (-900, -25, -900) m and contains 37 × 6 × 37 samples every 50 m. The nearest above-ground sample extends below the surface. field.bin holds two little-endian RGBA16F volumes, X fastest, for dominant direction and strength, then directional RGB and ambient. Fragment shading interpolates these alongside real-time PCF shadows, a local contact term and filtered environment reflections. The grid cannot resolve individual fine shadow edges.

## Asset credits

The procedural Kestrel geometry, material maps, landscape, lighting and flight code were created for Ferro and are distributed under the repository MIT license. The concept is an AI-generated design reference. It is never rendered as part of the scene. Three.js and its addons are MIT licensed and the build embeds the license.

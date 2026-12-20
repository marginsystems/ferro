# FERRO / Magnetic grains

[Play on Open Web Arcade](https://ferro.openwebarcade.com/) · [Listing](https://openwebarcade.com/games/ferro) · [Concept studies](concepts/)

![Real-time capture of the magnetic shoe lifting metallic grains](cover.jpg)

Drag an electromagnetic shoe through a bed of iron-like particles on an airless moon. The chains form from local magnetic interactions. The first release is a standalone material experiment. The vehicle and mining basin in the concept art are studies for future work.

The lab opens with 9,177 interacting grains. Both sample depths use native display resolution up to the WebGPU device texture limit, 4× multisampling in the HDR scene, a 4096² grain shadow map and an 80-tap depth-of-field pass. There is no frame-rate-driven quality reduction.

## Run locally

Download [dist/index.html](dist/index.html) using GitHub’s raw file download and open it in a desktop WebGPU browser. It is self-contained, silent, and makes no network requests. No server or installation is needed. Chrome with hardware acceleration is the tested target.

## A first experiment

Wait about four seconds for the shoe to rise. Press Space to cut power. Let the grains fall. Drag down to a target gap near 4.5 mm in the deep bed or 3.2 mm in the thin bed, switch the field on, then slowly drag up and sideways. See which bridges hold. Reset repeats the initial lift. Moving too far from a settled sample may leave it out of reach.

- Field sets normalized excitation. Values above 100% overdrive the nominal setting. The on/off switch gates this value.
- Target gap is the requested height above the flat tray floor. The actuator has a limited slew rate. It starts close to the sample on reset.
- Focus moves the focal plane in mm relative to the center of the view. Scroll to zoom. H toggles the overlay.
- Thin bed and Deep bed switch sample and reset the lab. The thin cell isolates strands for macro photography. The dark rough foreground lip is fixed geometry. The deep sample removes the lip and increases the sample from 1,035 to 9,177 moving particles.
- Pause freezes the solver. Lens adjustments remain available.

## Model and limits

One spatial unit represents 0.64 mm. Acceleration is 1,250 units/s² downward (0.8 m/s²). The semi-implicit Euler update uses 0.32 ms per step at a target 480 steps per wall second, about 0.154× physical speed. Up to 16 substeps run per frame. This is a live slow-motion microscope. The FPS meter measures displayed animation callbacks, not physical time.

Every step rebuilds linked cell lists via atomic exchange, then reads a frozen state and writes the next state to a separate buffer. Grain centers interact with neighbors out to 2.4 units. The shoe supplies a uniform bias, the local approximation of a pole above the domain, and a spatial harmonic decaying into the gap. A normalized saturating moment aligns with the applied field. The external force uses the field Jacobian contracted with that moment. Pair forces use the aligned dipole law with contact softening and a smooth cutoff. Head-to-tail grains attract, side-by-side grains repel. Contacts use damped normal springs and slip resistance limited by normal load. No scripted chains, bonding constraints, or air drag.

This is a qualitative model. Excitation, contact stiffness, effective equal masses and magnetic coefficients are tuned, not calibrated to a measured alloy. No self-consistent induction, hysteresis, rolling torque or granular fracture. Side walls confine the sample. Velocity and wall penetration are limited for stability. Rendered angular chips use spherical contact proxies and fixed facet orientations. Lighting uses a directional grain shadow map, procedural reflections and depth-of-field filtering. The shoe is a simplified moving boundary. The lab is not an engineering prediction of lift or traction.

## Rebuild and verify

With Node.js 22 or later run `node build.mjs` to regenerate dist/index.html from src. Native WebGPU and WGSL, no runtime packages. For the optional readback smoke test, run `npm ci`, then `npm test` with Google Chrome installed. The test verifies the mute flag before navigation. It checks the grain count, finite state, pickup, release, recapture and pause, and switches to the deep bed. The readback hook only exists in the test process. Atomic insertion order can change contact summation and exact counts. The smoke test does not validate material constants.

## Credits and license

MIT. The renderer, geometry and material generation are self-contained. The cover is a Chrome screenshot of the running lab. The four AI-generated preproduction images and prompts in concepts/ are visual references only. No external game assets are loaded.

# The Vat of Fermented Joy · 快乐发酵池

[中文](README.md) · [Code license](LICENSE) · [Bilingual asset notice](NOTICE.md) · [Changes](CHANGELOG.md)

The Vat of Fermented Joy is a side-scrolling exploration game by Brothforge. As Meow-O crosses the brewery, the floor tilts underfoot. Barrels roll and lanterns swing. Players can leap between galleries, dive through the open top of the crystal to hunt for treasure, or toss a coin at a hanging mechanism to enter SilverDemon or Glintile.

This repository contains runtime modules, independent tests and an interactive **balance study**. The study draws a section through the same physical simulation used in the game. The production site, game artwork and soundtrack are separate. This checkout cannot build the full game.

## Try it locally

Use Node.js 24 or later, npm and a browser with ES module support. Run these commands from the repository root.

```sh
npm ci --ignore-scripts
npm start
```

Open [English](http://127.0.0.1:4178/?lang=en) or [中文](http://127.0.0.1:4178/). The server listens on loopback only. Set `PORT` to change the port. Press Ctrl+C to stop it. Restart after editing the example to read the new files.

1. Hold D or the Right button to move the green marker from the left edge toward the centre. Watch the tilt and the direction of the rolling barrels.
2. Press Space below a short step to jump. Hold S and jump again to drop through a platform.
3. Continue to the right and compare the timing of the lanterns and the floor as they return to level. Press R to reset.

| Action | Keyboard | Touch or mouse |
| --- | --- | --- |
| Move | A / D or ← / → | Hold Left or Right |
| Slide | S or ↓ | Hold Slide |
| Jump | Space | Tap Jump |
| Return to start | R | Tap Reset |

The study reduces the swing when your system requests reduced motion. The top-right button switches languages.

## Reading and verifying the code

- [Dynamics](web/dynamics.mjs) exposes `createDynamics()`. Its `step(dt, input)` method accepts elapsed seconds and advances a fixed-step simulation. The diagram reads `player`, `bodies`, `swings` and `angle` from that simulation.
- The [entry boundary](web/membrane.mjs) and [vessel geometry](web/vessel.mjs) share opening dimensions. The [geometry fixture](tests/wine-geometry.mjs) calculates face normals directly without a model file.
- The [coin simulation](web/coin-arc.mjs) uses the direction and length of the pull and the tilt of the floor to calculate the arc. The [dartboard](web/dartboard.mjs) scores the height at which the coin crosses its face. The interactive study focuses on balance and movement.
- The [carousel](web/pendants.mjs), [companion](web/friend.mjs), [wishes](web/wishes.mjs), [camera](web/lens.mjs) and other 3D modules retain their game interfaces. Using the scene components requires your own compatible assets and page environment. Model scripts and art filenames in comments describe the source of those interfaces.
- The [cross-site contract](web/veranda.mjs) ships with production pairing disabled. Its [tests](tests/site-door.test.mjs) use local responses. The example does not connect to other games or sites.
- The local server and build command share a [static file list](scripts/example.mjs). Run `npm run check` to check modules, run the tests and generate `dist/`. You can also run `npm test` or `npm run build` separately.

The original program code and technical documentation use the [MIT License](LICENSE). See [NOTICE.md](NOTICE.md) for the scope and asset exceptions. [SABAOTH.md](SABAOTH.md) is a standalone, non-executable artwork.

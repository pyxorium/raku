# Prism engines for the tests

Used by `test/prism-saves.test.mjs` (claude/prism-tile-plan.md, stage 4).

- `engine.wasm`: Prism's approved engine, a copy of `engine/engine.wasm` in pyxorium/prism-tile (CID
  `bafkreierrxyrejorlhz5svmjoytchpk7cdcxifubhplz44lhj6u4l6uhra`, the one listed in `GAME_SAVES.prism` in `src/config.js`).
- `bonus4.wasm`: the same rules, except a rainbow row is worth 4, not 3 (another engine: never approved).
- `endless.wasm`: the same rules, except `replay` spins forever (an engine that never ends).

Both were built from `engine/prism.c` with that one change, with the same clang command as the real engine
(`scripts/build-engine.mjs` there: clang 18.1.3, `--target=wasm32 -O2 -nostdlib -ffreestanding -fno-builtin`).
`node-worker.mjs` runs `src/engine-worker.js` in a Node worker thread, so the tests use the very same worker file.

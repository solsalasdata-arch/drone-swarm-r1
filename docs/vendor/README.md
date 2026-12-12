Three.js 0.183.2 from the npm package `three`: `build/three.module.min.js`, `build/three.core.min.js`, and `examples/jsm/controls/OrbitControls.js`. The import map supplies the local `three` module. See LICENSE (MIT).

The `loaders/`, `math/`, `objects/`, `postprocessing/`, `shaders/`, and `utils/` files are unmodified addons from `examples/jsm/` in the same release.

`KTX2Loader` and its dependencies are copied from the same Three.js release.
Basis Universal is Apache 2.0 (see `LICENSE-basis`); meshoptimizer, ktx-parse
and zstddec are MIT (see their accompanying licenses).

`3d-tiles-renderer.min.js` bundles the `TilesRenderer` and `WGS84_ELLIPSOID` exports from `3d-tiles-renderer@0.4.20` (NASA-AMMOS, Apache 2.0; see `LICENSE-3d-tiles-renderer`). It was built with esbuild 0.25.12 (`--bundle --minify --format=esm`), leaving `three` and the local `GLTFLoader` and `BufferGeometryUtils` imports external. `libs/draco/gltf/` contains the unmodified WASM decoder files shipped with Three.js 0.183.2; source: [Google Draco](https://github.com/google/draco), Apache 2.0.

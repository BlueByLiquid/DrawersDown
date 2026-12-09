# Drawers Down

Drawers Down designs side-mount drawers and exports printable STL files. Download the standalone [DrawersDown.html](DrawersDown.html) build and open it in a browser. It works offline.

- Enter the drawer's outside width, nominal inside width, or the clear width between the slide mounting surfaces.
- The standard Black JI200YI 12-inch preset places the 5.6 mm insert pockets 25 mm and 121 mm behind the rail front. The **+12 mm front** preset extends the drawer forward while keeping the hole centers fixed relative to the rails and drawer back.
- Set the front, sides, back, and bottom dimensions individually. Focusing a size field shows the corresponding measurement in the 3D preview.

Build the standalone file with `node scripts/build.mjs` and run the geometry and STL checks with `node scripts/test.mjs`. The generated HTML is checked in alongside its sources.

STL generation uses Manifold 3.5.5 under the [Apache 2.0 license](MANIFOLD-LICENSE.txt). The standalone build includes its WebAssembly and an adapted JavaScript loader.

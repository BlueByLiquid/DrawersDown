# Drawers Down

Drawers Down designs side-mount drawers and exports printable STL files. Download the standalone [DrawersDown.html](DrawersDown.html) build and open it in a browser. It works offline.

- Enter the drawer's outside width, nominal inside width, or the clear width between the slide mounting surfaces.
- The default **+12 mm front** preset places the 5.6 mm insert pockets 37 mm and 133 mm from the drawer front at zero rail setback. The standard Black JI200YI 12-inch preset uses 25 mm and 121 mm. The controls show the hole centers from both edges of the current drawer.
- **Add 10 rear pockets per side** adds five alternative mounting pairs at 20, 40, 60, 80, and 106 mm behind the preset pair. All six pairs have 96 mm center spacing. Use the same pair on both sides. The preview shows the closed position and any slide overhang for the pair you choose. The generated STL contains all 24 pockets with this option enabled.
- On first opening a design saved with the older Standard default, the app selects **+12 mm front** and keeps the entered dimensions. You can select Standard in the Slides menu for designs that use it.
- Set the front, sides, back, and bottom dimensions individually. Focusing a size field shows the corresponding measurement in the 3D preview.

Build the standalone file with `node scripts/build.mjs` and run the geometry and STL checks with `node scripts/test.mjs`. The generated HTML is checked in alongside its sources.

STL generation uses Manifold 3.5.5 under the [Apache 2.0 license](MANIFOLD-LICENSE.txt). The standalone build includes its WebAssembly and an adapted JavaScript loader.

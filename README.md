# A Study of Flock Cameras

A scroll-driven data story about automated license plate readers. One fixed canvas, one column of text cards; each card sets one state of the graphic.

Open `index.html` directly, or view the published page on GitHub Pages.

## Data

- `data/usa.js`: US outline (us-atlas, Albers) and the positions of license plate readers mapped in OpenStreetMap (`surveillance:type=ALPR`), split into those tagged Flock Safety and others. Positions are merged to a 0.1-unit grid.
- `data/eh.js`: East Hampton Village streets and buildings from OpenStreetMap, the mapped Flock readers there, and a driving route from OSRM.

Rebuild with `npm install` then `node build/build.mjs`. The build expects `raw/alpr.csv` and `raw/eh.json` from the Overpass queries noted at the top of `build/build.mjs`.

Map data (c) OpenStreetMap contributors, ODbL.

## What is schematic

The Norfolk junction, the links between metro areas, the California sweep and the timing of the 475 Norfolk photographs are illustrative and labelled as such on the page.

## Checking

`node tools/walk.mjs "$PWD/index.html" "$PWD/.walk"` scrolls to every step in headless Chrome and writes a mid-transition and a settled frame for each.

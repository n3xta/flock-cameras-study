// Builds data/usa.js and data/eh.js from the files in raw/.
// Output is plain script files that set globals, so the page also works when opened from disk.
//
// raw/alpr.csv   OpenStreetMap nodes tagged surveillance:type=ALPR in the US (lat,lon,manufacturer,brand), via Overpass
// raw/eh.json    OpenStreetMap streets and buildings around East Hampton Village, via Overpass
// Route          OSRM public demo server, fetched here
import { readFileSync, writeFileSync } from 'node:fs';
import { geoAlbersUsa } from 'd3-geo';
import { feature, mesh } from 'topojson-client';

const root = new URL('..', import.meta.url).pathname;
const r1 = n => Math.round(n * 10);   // world coordinates are stored as integers in tenths of a unit

/* ---------- national map: us-atlas ships states already projected to a 975 x 610 Albers frame ---------- */
const topo = JSON.parse(readFileSync(root + 'node_modules/us-atlas/states-albers-10m.json'));
const proj = geoAlbersUsa().scale(1300).translate([487.5, 305]);   // the projection us-atlas used
const thin = ring => { const out = []; let px, py; for (const [x, y] of ring) { const a = r1(x), b = r1(y); if (px === undefined || Math.abs(a - px) + Math.abs(b - py) >= 6) { out.push(a, b); px = a; py = b; } } return out; };
const land = [];
for (const poly of feature(topo, topo.objects.nation).features[0].geometry.coordinates) { const ring = thin(poly[0]); if (ring.length >= 16) land.push(ring); }
const borders = mesh(topo, topo.objects.states, (a, b) => a !== b).coordinates.map(thin).filter(l => l.length >= 4);
const california = feature(topo, topo.objects.states).features.find(f => f.properties.name === 'California').geometry;
const ca = (california.type === 'Polygon' ? [california.coordinates] : california.coordinates).map(p => thin(p[0])).filter(r => r.length >= 16);

const seen = new Set(), flock = [], other = []; let nFlock = 0, nAll = 0, nOff = 0;
for (const line of readFileSync(root + 'raw/alpr.csv', 'utf8').split('\n')) {
  if (!line) continue;
  const [lat, lon, maker = '', brand = ''] = line.split(',');
  nAll++; const isFlock = /flock/i.test(maker + brand); if (isFlock) nFlock++;
  const p = proj([+lon, +lat]); if (!p) { nOff++; continue; }
  const x = r1(p[0]), y = r1(p[1]), key = x + ',' + y + (isFlock ? 'f' : 'o');
  if (seen.has(key)) continue; seen.add(key);
  (isFlock ? flock : other).push(x, y);
}
const places = { johnson: [-97.39, 32.35], denver: [-104.99, 39.74], harrisonburg: [-78.87, 38.45], norfolk: [-76.29, 36.85], easthampton: [-72.185, 40.964], southpasadena: [-118.150, 34.116], mountainview: [-122.083, 37.386], santarosa: [-122.714, 38.440] };
const cities = Object.fromEntries(Object.entries(places).map(([k, ll]) => [k, proj(ll).map(n => +n.toFixed(2))]));
// Metro anchors for the schematic "network" step. Links between them are drawn, not data.
const metros = [[-122.33,47.61],[-122.68,45.52],[-122.42,37.77],[-118.24,34.05],[-117.16,32.72],[-112.07,33.45],[-115.14,36.17],[-111.89,40.76],[-104.99,39.74],[-106.65,35.08],[-96.80,32.78],[-95.37,29.76],[-98.49,29.42],[-97.52,35.47],[-94.58,39.10],[-93.27,44.98],[-90.20,38.63],[-87.63,41.88],[-86.16,39.77],[-83.05,42.33],[-84.39,33.75],[-86.78,36.16],[-90.07,29.95],[-81.66,30.33],[-80.19,25.76],[-82.46,27.95],[-80.84,35.23],[-77.04,38.91],[-75.17,39.95],[-74.01,40.71],[-71.06,42.36],[-79.99,40.44],[-81.69,41.50],[-76.29,36.85]].map(ll => proj(ll).map(n => +n.toFixed(1)));
writeFileSync(root + 'data/usa.js', 'window.USA=' + JSON.stringify({ land, borders, ca, flock, other, cities, metros, counts: { all: nAll, flock: nFlock, drawn: (flock.length + other.length) / 2 } }) + ';');
console.log('usa.js', { rings: land.length, borders: borders.length, flockPts: flock.length / 2, otherPts: other.length / 2, nAll, nFlock, nOff });

/* ---------- East Hampton Village: metres east/south of the Newtown Lane and Main Street corner ---------- */
const eh = JSON.parse(readFileSync(root + 'raw/eh.json')).elements;
const named = n => eh.filter(w => w.tags.name === n && w.tags.highway);
const key = p => p.lat + ',' + p.lon;
const mainPts = new Set(named('Main Street').flatMap(w => w.geometry.map(key)));
const cornerPt = named('Newtown Lane').flatMap(w => w.geometry).find(p => mainPts.has(key(p)));
const K = 111320, cosl = Math.cos(cornerPt.lat * Math.PI / 180);
const m = (lat, lon) => [Math.round((lon - cornerPt.lon) * cosl * K), Math.round(-(lat - cornerPt.lat) * K)];
const flat = geom => geom.flatMap(p => m(p.lat, p.lon));
const cls = h => h === 'trunk' || h === 'primary' ? 3 : h === 'secondary' || h === 'tertiary' ? 2 : h === 'service' || h === 'pedestrian' ? 0 : 1;
const roads = eh.filter(w => w.tags.highway).map(w => ({ c: cls(w.tags.highway), p: flat(w.geometry) }));
const bld = eh.filter(w => w.tags.building).map(w => flat(w.geometry));
const green = eh.filter(w => w.tags.leisure === 'park').map(w => flat(w.geometry));
const water = eh.filter(w => w.tags.natural === 'water').map(w => flat(w.geometry));
// Start about 350 m up Newtown Lane from the corner; end at 159 Main Street (Nominatim).
const startPt = named('Newtown Lane').flatMap(w => w.geometry).map(p => ({ p, d: Math.abs(Math.hypot(...m(p.lat, p.lon)) - 350) })).sort((a, b) => a.d - b.d)[0].p;
const end = { lat: 40.9587627, lon: -72.1898174 };
const osrm = await (await fetch(`https://router.project-osrm.org/route/v1/driving/${startPt.lon},${startPt.lat};${end.lon},${end.lat}?overview=full&geometries=geojson`)).json();
const route = osrm.routes[0].geometry.coordinates.flatMap(([lon, lat]) => m(lat, lon));
const cams = readFileSync(root + 'raw/alpr.csv', 'utf8').split('\n').map(l => l.split(',')).filter(a => +a[0] > 40.9545 && +a[0] < 40.9705 && +a[1] > -72.1985 && +a[1] < -72.1745 && /flock/i.test(a[2] || '')).map(a => m(+a[0], +a[1]));
writeFileSync(root + 'data/eh.js', 'window.EH=' + JSON.stringify({ roads, bld, green, water, route, cams, start: m(startPt.lat, startPt.lon), library: m(end.lat, end.lon), routeMeters: Math.round(osrm.routes[0].distance) }) + ';');
console.log('eh.js', { roads: roads.length, bld: bld.length, routePts: route.length / 2, routeMeters: osrm.routes[0].distance, cams });

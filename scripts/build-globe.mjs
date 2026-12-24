// Run from a scratch directory with the pinned packages below installed.
// npm i three@0.180.0 esbuild@0.25.11 flag-icons@7.5.0 world-atlas@2.0.2 topojson-client@3.1.0 topojson-simplify@3.0.3 d3-geo@3.1.1 sharp@0.34.5 world-countries@5.1.0
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const dep = createRequire(resolve("package.json"));
const sharp = dep("sharp");
const out = new URL("../assets/globe/", import.meta.url);
mkdirSync(out, { recursive: true });
const save = (file, data) => writeFileSync(new URL(file, out), data);
const packages = ["mrdoob/three.js", "lipis/flag-icons", "topojson/world-atlas", "mledoze/countries",
  "topojson/topojson-client", "d3/d3-geo", "d3/d3-array", "mbostock/internmap"];
save("NOTICE.txt", packages.map(source => {
  const name = {"mrdoob/three.js":"three", "mledoze/countries":"world-countries"}[source] || source.split("/")[1];
  return "https://github.com/" + source + "\n" + readFileSync("node_modules/" + name + "/LICENSE", "utf8");
}).join("\n\n").replace(/[ \t]+$/gm, "").trimEnd() + "\n");

// Only the vector and matrix operations used by the orthographic canvas renderer.
const bundle = dep("esbuild").buildSync({
  stdin: { contents: 'export {Vector3} from "three/src/math/Vector3.js"; export {Matrix4} from "three/src/math/Matrix4.js";', resolveDir: process.cwd() },
  format: "esm", bundle: true, write: false, minify: true
});
save("three-math.mjs", bundle.outputFiles[0].contents);

// Simplify shared borders together; keep country IDs aligned with the traffic data.
const map = dep("world-atlas/countries-50m.json");
const { presimplify, simplify } = dep("topojson-simplify");
const { quantize } = dep("topojson-client");
const codes = new Map(dep("world-countries").map(c => [c.ccn3, c.cca2]));
delete map.objects.land;
for (const shape of map.objects.countries.geometries) {
  shape.id = codes.get(shape.id) || (shape.properties.name === "Kosovo" ? "XK" : null);
  delete shape.properties;
}
const topology = quantize(simplify(presimplify(map), 0.02), 10000);
const geo = dep("esbuild").buildSync({
  stdin: { contents: 'export {geoArea,geoOrthographic,geoPath} from "d3-geo"; export {feature} from "topojson-client";', resolveDir: process.cwd() },
  format: "esm", bundle: true, write: false, minify: true
});
save("geography.mjs", geo.outputFiles[0].contents);
save("countries.mjs", "// Simplified Natural Earth boundaries from world-atlas. See NOTICE.txt.\nexport default " + JSON.stringify(topology) + ";\n");

const flags = [];
const places = {};
for (const { cca2, latlng } of dep("world-countries").sort((a,b) => a.cca2.localeCompare(b.cca2))) {
  const i = flags.length;
  const svg = readFileSync("node_modules/flag-icons/flags/4x3/" + cca2.toLowerCase() + ".svg");
  flags.push({input: await sharp(svg).resize(48,36).png().toBuffer(), left: (i % 16)*48, top: Math.floor(i/16)*36});
  places[cca2] = [i, ...latlng];
}
save("flags.webp", await sharp({create:{width:768,height:576,channels:4,background:"#fff"}})
  .composite(flags).webp({lossless:true}).toBuffer());
save("places.mjs", "// Coordinates adapted from mledoze/countries, ODbL 1.0 (see NOTICE.txt).\nexport default " + JSON.stringify(places) + ";\n");

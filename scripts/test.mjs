import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const filenames = ['model.js', 'presets.js', 'stl.js'];
const sources = await Promise.all(filenames.map(filename =>
  readFile(new URL('../src/' + filename, import.meta.url), 'utf8')));
const {model, presets, stl} = vm.runInNewContext(
  sources.join('\n') + '\n({model: DrawerSideModel, presets: DrawerPresets, stl: DrawerStl})',
  {atob, TextEncoder, TextDecoder, URL, performance, setTimeout, clearTimeout},
);

function near(actual, expected) {
  assert(Math.abs(actual - expected) < 0.002, `${actual} ≠ ${expected} mm`);
}

function triangles(binary) {
  const view = new DataView(binary);
  const count = view.getUint32(80, true);
  assert(count > 0);
  assert.equal(binary.byteLength, 84 + 50 * count);
  return Array.from({length: count}, (_, index) =>
    Array.from({length: 3}, (_, vertex) =>
      Array.from({length: 3}, (_, axis) =>
        view.getFloat32(84 + index * 50 + 12 + vertex * 12 + axis * 4, true))));
}
// Intersect an axis-aligned line with the STL, interpolating on each triangle's projection.
function intersections(mesh, axis, u, v) {
  const horizontal = (axis + 1) % 3;
  const vertical = (axis + 2) % 3;
  const values = [];
  for (const [origin, cornerB, cornerC] of mesh) {
    const [ax, ay] = [cornerB[horizontal] - origin[horizontal], cornerB[vertical] - origin[vertical]];
    const [bx, by] = [cornerC[horizontal] - origin[horizontal], cornerC[vertical] - origin[vertical]];
    const [dx, dy] = [u - origin[horizontal], v - origin[vertical]];
    const determinant = ax * by - ay * bx;
    if (Math.abs(determinant) < 1e-9) continue;
    const a = (dx * by - dy * bx) / determinant;
    const b = (ax * dy - ay * dx) / determinant;
    if (a >= -1e-8 && b >= -1e-8 && a + b <= 1 + 1e-8) {
      values.push(origin[axis] + a * (cornerB[axis] - origin[axis]) + b * (cornerC[axis] - origin[axis]));
    }
  }
  return values;
}

const state = {...model.defaults, cabinetWidth:330, railLength:300, sideClearance:12.8, sideThickness:12,
  endThickness:12, drawerDepth:300, height:60, bottomThickness:7, sideStyle:'chamfered', sideWebThickness:6};
const stock = model.solve(state);
assert.equal(stock.errors.length, 0, stock.errors.join('\n'));
near(stock.dimensions.width, 304.4);
near(stock.fit.mountingWidth, 330);
near(stock.dimensions.frontHeight, 60);
near(stock.dimensions.backHeight, 60);
for (const [widthMode, drawerWidth] of [['inside', 280.4], ['outside', 304.4]]) {
  const result = model.solve({...state, widthMode, drawerWidth, cabinetWidth:null});
  assert.equal(result.errors.length, 0, result.errors.join('\n'));
  near(result.dimensions.insideWidth, 280.4);
  near(result.dimensions.width, 304.4);
  near(result.fit.mountingWidth, 330);
}

for (const [id, extension] of [['black-ji200yi-12', 0], ['black-ji200yi-12-extended', 12]]) {
  const preset = presets.presets[id];
  assert.equal(preset.frontExtension, extension);
  const features = presets.holes(preset, 0, 28);
  for (const floorKind of ['printed', 'plywood']) {
    const result = model.solve({...state, floorKind, drawerDepth:300 + extension,
      frontExtension:extension, frontHeight:75, backHeight:40}, features);
    assert.equal(result.errors.length, 0, result.errors.join('\n'));
    const {width, depth, sideHeight, frontHeight, backHeight, height, t, f, b} = result.dimensions;
    assert.deepEqual([sideHeight, frontHeight, backHeight, height], [60, 75, 40, 75]);
    near(depth, 300 + extension);
    near(result.fit.minimumCabinetDepth, stock.fit.minimumCabinetDepth);
    assert.equal(result.features.length, 4);
    const mesh = triangles(await stl.binary(result));
    for (const y of [25, 121]) {
      const pair = result.features.filter(feature => feature.y === y + extension);
      assert.equal(pair.length, 2);
      for (const feature of pair) {
        near(depth - feature.y, 300 - y);
        near(feature.z, 28);
        near(feature.diameter, 5.6);
        near(feature.depth, 9.5);
      }
      const bore = intersections(mesh, 0, y + extension, 28);
      near(Math.min(...bore), 9.5);
      near(Math.max(...bore), width - 9.5);
      near(Math.min(...intersections(mesh, 0, y + extension, 30.75)), 9.5);
      near(Math.min(...intersections(mesh, 0, y + extension, 30.85)), 0);
    }
    near(Math.max(...intersections(mesh, 2, t / 4, depth / 2)), 60);
    near(Math.max(...intersections(mesh, 2, width / 2, f / 2)), 75);
    near(Math.max(...intersections(mesh, 2, width / 2, depth - f / 2)), 40);
    const floor = intersections(mesh, 2, width / 2, depth / 2);
    if (floorKind === 'printed') near(Math.max(...floor), b);
    else assert.equal(floor.length, 0, 'The plywood panel must remain outside the STL.');
  }
}

console.log('Drawer width modes, slide presets, wall heights, floor options, and STL pilots passed.');

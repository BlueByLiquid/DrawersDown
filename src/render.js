const DrawerSideCabinet = (() => {
  function number(value) {
    if (typeof value === 'number') return value;
    if (typeof value === 'string' && value.trim()) return Number(value);
    return NaN;
  }

  function solve(state, rows = []) {
    const dimensions = {
      width: number(state.cabinetWidth),
      depth: number(state.cabinetDepth),
      height: number(state.cabinetHeight),
    };
    const sideClearance = number(state.sideClearance);
    const railSetback = number(state.cabinetRailSetback);
    const drawerRaised = number(state.drawerRaised);
    const errors = [];
    const warnings = [];
    const holes = [];

    for (const [name, value] of Object.entries(dimensions)) {
      if (!Number.isFinite(value) || value <= 0) errors.push('Cabinet ' + name + ' must be positive.');
    }
    if (!(sideClearance >= 0 && sideClearance * 2 < dimensions.width)) {
      errors.push('Side clearance must leave room between the cabinet rails.');
    }
    if (!(railSetback >= 0 && railSetback < dimensions.depth)) {
      errors.push('The fixed rail front must be within the cabinet depth.');
    }
    if (!(drawerRaised >= 0 && drawerRaised < dimensions.height)) {
      errors.push('The raised drawer must start within the cabinet opening.');
    }
    if (errors.length) return { dimensions, railSetback, drawerRaised, holes, errors, warnings };

    const marked = new Set();
    for (const [sourceIndex, row] of rows.entries()) {
      if (!row || row.enabled === false) continue;
      const suppliedLabel = typeof row.label === 'string' ? row.label.trim() : '';
      const label = suppliedLabel || 'Rail hole ' + (sourceIndex + 1);
      const offset = number(row.offset);
      const height = number(row.height);
      const y = railSetback + offset;
      if (!['left', 'right', 'both'].includes(row.side)) {
        errors.push(label + ' needs a cabinet side.');
        continue;
      }
      if (!Number.isFinite(offset) || !Number.isFinite(height)) {
        errors.push(label + ' needs its rail-front offset and height above the opening bottom.');
        continue;
      }
      if (offset < 0 || y > dimensions.depth || height < 0 || height > dimensions.height) {
        errors.push(label + ' is outside the cabinet drilling face.');
        continue;
      }
      const sides = row.side === 'both' ? ['left', 'right'] : [row.side];
      for (const side of sides) {
        const key = [side, y, height].join(':');
        if (marked.has(key)) warnings.push(label + ' repeats a center on the ' + side + ' cabinet side.');
        marked.add(key);
        const x = side === 'left' ? -sideClearance : dimensions.width - sideClearance;
        holes.push({
          x, y, z: height - drawerRaised, side, label, sourceIndex, offset, height,
          measured: row.measured !== false,
        });
      }
    }
    return { dimensions, railSetback, drawerRaised, holes, errors, warnings };
  }

  function csv(layout) {
    if (layout.errors.length || !layout.holes.length) {
      throw new Error('Enter valid rail hole centers to export a cabinet drilling guide.');
    }
    const rows = [[
      'Cabinet side',
      'Drill guide point',
      'Distance from cabinet opening front (mm)',
      'Height above cabinet opening bottom (mm)',
      'Distance from fixed steel rail front (mm)',
      'Position source',
    ]];
    for (const hole of layout.holes) {
      rows.push([hole.side, hole.label, hole.y, hole.height, hole.offset,
        hole.measured ? 'Measured' : 'Hardware reference']);
    }
    function field(value) {
      if (typeof value === 'number') return String(Number(value.toFixed(5)));
      const text = /^\s*[=+@-]/.test(value) ? "'" + value : value;
      return /["\r\n,]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
    }
    return rows.map(row => row.map(field).join(',')).join('\r\n') + '\r\n';
  }

  function escapeXml(value) {
    const escaped = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
    return String(value).replace(/[&<>"']/g, character => escaped[character]);
  }

  function svg(layout, { side = 'left', unit = 'mm' } = {}) {
    const { depth, height } = layout.dimensions;
    const prefix = '<svg xmlns="http://www.w3.org/2000/svg" role="img" font-family="system-ui" font-size="12" fill="#192c37"';
    if (![depth, height].every(value => Number.isFinite(value) && value > 0)) {
      return prefix + ' viewBox="0 0 640 60"><title>Cabinet drilling centers</title>'
        + '<text x="20" y="35">Enter cabinet dimensions to see the fixed-rail mounting face.</text></svg>';
    }

    const canvasWidth = 640;
    const floorY = 171;
    const scale = Math.min((canvasWidth - 56) / depth, 123 / height);
    const left = (canvasWidth - depth * scale) / 2;
    const toX = value => left + value * scale;
    const toY = value => floorY - value * scale;
    const display = value => Number((unit === 'in' ? value / 25.4 : value).toFixed(3)) + (unit === 'in' ? ' in' : ' mm');
    const holes = layout.holes.filter(hole => hole.side === side);
    const name = side === 'right' ? 'Right cabinet side' : 'Left cabinet side';
    const marks = holes.map((hole, index) => {
      const x = toX(hole.y);
      const y = toY(hole.height);
      const details = escapeXml(hole.label) + ' · ' + display(hole.y) + ' from opening front · ' + display(hole.height) + ' above opening bottom';
      return '<g><title>' + details + '</title>'
        + '<circle cx="' + x + '" cy="' + y + '" r="4" fill="#fff" stroke="#155c76" stroke-width="1.4"/>'
        + '<path d="M ' + (x - 5) + ' ' + y + ' h 10 m -5 -5 v 10" stroke="#155c76" fill="none"/>'
        + '<text x="' + (x + 6) + '" y="' + (y - 6) + '" fill="#155c76">' + (index + 1) + '</text></g>';
    }).join('');
    const legend = holes.map((hole, index) => {
      const row = (index + 1) + '. ' + hole.label + ' · ' + display(hole.y) + ' from front · '
        + display(hole.height) + ' high' + (hole.measured ? '' : ' · Hardware reference');
      return '<text x="22" y="' + (228 + index * 19) + '">' + escapeXml(row) + '</text>';
    }).join('');
    const fixedRailFront = Number.isFinite(layout.railSetback) && layout.railSetback >= 0 && layout.railSetback < depth
      ? '<line x1="' + toX(layout.railSetback) + '" y1="' + toY(height) + '" x2="' + toX(layout.railSetback) + '" y2="'
        + floorY + '" stroke="#92652d" stroke-dasharray="3 4"><title>Front of fixed steel rail</title></line>'
      : '';
    const note = holes.length ? legend : '<text x="22" y="228">Enter the rail hole centers to mark this face.</text>';
    const canvasHeight = 222 + Math.max(1, holes.length) * 19;
    return prefix + ' viewBox="0 0 ' + canvasWidth + ' ' + canvasHeight + '"><title>' + name + ' drilling centers</title>'
      + '<rect width="100%" height="100%" rx="6" fill="#f4f7f8"/>'
      + '<text x="22" y="23" font-size="15" font-weight="600">' + name + '</text>'
      + '<rect x="' + left + '" y="' + toY(height) + '" width="' + (depth * scale) + '" height="' + (height * scale) + '" fill="#fff" stroke="#a3bac6"/>'
      + fixedRailFront + marks
      + '<text x="' + left + '" y="190" fill="#4d6370">Opening front</text>'
      + '<text x="' + toX(depth) + '" y="190" text-anchor="end" fill="#4d6370">Cabinet back</text>'
      + '<text x="22" y="207" fill="#4d6370">Center marks · Dashed line at fixed rail front · Vertical datum at opening bottom</text>'
      + note + '</svg>';
  }

  return { solve, csv, svg };
})();

const DrawerRenderer = (() => {
  const TAU = Math.PI * 2;
  const RAD = Math.PI / 180;
  const EPSILON = 0.00001;
  const BORE_SEGMENTS = 28;
  const FOCUS_INK = "#88460e";
  const orbit = [34 * RAD, 34 * RAD];
  const views = {
    iso: orbit,
    orbit,
    inside: [57 * RAD, 32 * RAD],
    underside: [0, -Math.PI / 2],
    bottom: [0, -Math.PI / 2],
    rear: [Math.PI, 0],
    back: [Math.PI, 0],
    top: [0, Math.PI / 2],
    front: [0, 0],
    frontDetail: [0, 14 * RAD],
    side: [Math.PI / 2, 0],
    leftSide: [-Math.PI / 2, 0],
    rightSide: [Math.PI / 2, 0],
  };
  const palette = {
    polymer: [[83, 122, 143], [112, 150, 170], [166, 196, 211]],
    plywood: [[177, 130, 87], [195, 153, 108], [224, 188, 143]],
    bore: [[92, 73, 58], [92, 73, 58], [92, 73, 58]],
    rail: [[100, 122, 136], [151, 174, 185], [196, 212, 217]],
    carrier: [[76, 104, 118], [112, 140, 152], [160, 181, 191]],
    slide: [[120, 140, 149], [175, 194, 200], [216, 226, 226]],
    bracket: [[104, 120, 131], [143, 158, 166], [185, 200, 209]],
    fastener: [[130, 151, 164], [183, 202, 212], [216, 227, 233]],
    lock: [[32, 45, 55], [45, 61, 71], [82, 101, 110]],
    latch: [[155, 62, 36], [201, 85, 52], [229, 105, 69]],
    cabinet: [[174, 155, 132], [208, 189, 165], [234, 221, 200]],
    frame: [[165, 147, 125], [200, 179, 151], [225, 209, 183]],
  };

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const dot = (one, two) => one[0] * two[0] + one[1] * two[1] + one[2] * two[2];
  const bounds = points => [
    [0, 1].map(axis => Math.min(...points.map(point => point[axis]))),
    [0, 1].map(axis => Math.max(...points.map(point => point[axis]))),
  ];
  const shift = (coords, y, z = 0) => [coords[0], coords[1] + y, coords[2] + z];
  const color = (values, amount = 0) => {
    const channels = values.map(value => clamp(Math.round(value + amount), 0, 255));
    return `rgb(${channels.join(", ")})`;
  };

  function quad(axis, plane, umin, umax, vmin, vmax) {
    const uAxis = (axis + 1) % 3;
    const vAxis = (axis + 2) % 3;
    return [[umin, vmin], [umax, vmin], [umax, vmax], [umin, vmax]].map(([u, v]) => {
      const point = [0, 0, 0];
      point[axis] = plane;
      point[uAxis] = u;
      point[vAxis] = v;
      return point;
    });
  }

  function rectFace(faces, axis, sign, plane, umin, umax, vmin, vmax, material, drillings = []) {
    if (umax - umin < EPSILON || vmax - vmin < EPSILON) return;
    const corners = quad(axis, plane, umin, umax, vmin, vmax);
    faces.push({ axis, sign, plane, corners, vertices: corners, material, drillings });
  }

  function box(faces, min, max, material, cutouts = [], extra) {
    for (let axis = 0; axis < 3; axis++) {
      const u = (axis + 1) % 3;
      const v = (axis + 2) % 3;
      for (const sign of [-1, 1]) {
        const plane = (sign > 0 ? max : min)[axis];
        const drillings = cutouts.filter(hole => hole.axis === axis && hole.sign === sign);
        const before = faces.length;
        rectFace(faces, axis, sign, plane, min[u], max[u], min[v], max[v], material, drillings);
        if (extra && faces.length > before) Object.assign(faces.at(-1), extra);
      }
    }
  }

  function chamferedSide(faces, firstFace, side, reinforcement, min, max, move, lift) {
    const sign = side === "left" ? 1 : -1;
    const bays = reinforcement.bays.filter(bay => bay.side === side && bay.recessDepth > EPSILON)
      .sort((one, two) => one.from - two.from);
    if (!bays.length) return;
    const faceIndex = faces.findIndex((face, index) => index >= firstFace && face.axis === 0 && face.sign === sign);
    if (faceIndex < 0) return;
    const [inside] = faces.splice(faceIndex, 1);
    const x = inside.plane;
    const low = reinforcement.baseHeight + lift;
    const high = reinforcement.topHeight + lift;
    const land = (start, end, lower, upper) => {
      if (end - start < EPSILON || upper - lower < EPSILON) return;
      faces.push({ ...inside, vertices: quad(0, x, start, end, lower, upper) });
    };
    land(min[1], max[1], min[2], low);
    land(min[1], max[1], high, max[2]);

    let last = min[1];
    for (const bay of bays) {
      const from = bay.from + move;
      const to = bay.to + move;
      const depth = bay.recessDepth;
      land(last, from, low, high);
      last = to;
      const insetX = x - sign * depth;
      const mouth = quad(0, x, from, to, low, high);
      const floor = quad(0, insetX, from + depth, to - depth, low + depth, high - depth);
      const normals = [[sign, 0, 1], [sign, -1, 0], [sign, 0, -1], [sign, 1, 0]];
      const shading = [14, -5, -24, 7];
      for (let edge = 0; edge < 4; edge++) {
        const next = (edge + 1) % 4;
        const vertices = [mouth[edge], mouth[next], floor[next], floor[edge]];
        faces.push({
          ...inside, vertices, corners: vertices, normal: normals[edge], shade: shading[edge],
        });
      }
      faces.push({ ...inside, plane: insetX, corners: floor, vertices: floor, shade: -13 });
    }
    land(last, max[1], low, high);
  }

  function boreRing(x, y, z, radius) {
    return Array.from({ length: BORE_SEGMENTS }, (_, index) => {
      const angle = TAU * index / BORE_SEGMENTS;
      return [x + radius * Math.cos(angle), y, z + radius * Math.sin(angle)];
    });
  }

  function frontPanel(faces, min, max, features, lift) {
    const [left, front, low] = min;
    const [right, back, high] = max;
    const { mounts, pull } = features;
    const openings = (mounts ?? []).map(({ x, z, diameter }) => ({
      frontRing: boreRing(x, front, z + lift, diameter / 2),
      backRing: boreRing(x, back, z + lift, diameter / 2),
    }));
    const material = "polymer";
    const side = (axis, sign, plane, umin, umax, vmin, vmax) => {
      rectFace(faces, axis, sign, plane, umin, umax, vmin, vmax, material);
    };
    side(0, -1, left, front, back, low, high);
    side(0, 1, right, front, back, low, high);
    side(2, -1, low, left, right, front, back);

    if (!pull) {
      side(2, 1, high, left, right, front, back);
    } else {
      const shoulderLeft = pull.left + pull.depth;
      const shoulderRight = pull.right - pull.depth;
      const bottom = pull.bottom + lift;
      side(2, 1, high, left, pull.left, front, back);
      side(2, 1, high, pull.right, right, front, back);
      side(2, 1, bottom, shoulderLeft, shoulderRight, front, back);
      const slope = (outer, inner, sign, shade) => {
        const vertices = [
          [outer, front, high], [outer, back, high], [inner, back, bottom], [inner, front, bottom],
        ];
        faces.push({ axis: 2, sign: 1, normal: [sign, 0, 1], material, shade,
          corners: vertices, vertices, drillings: [] });
      };
      slope(pull.left, shoulderLeft, 1, 4);
      slope(pull.right, shoulderRight, -1, -13);
    }

    for (const [y, sign, ringKey] of [[front, -1, "frontRing"], [back, 1, "backRing"]]) {
      const corners = [[left, y, low], [right, y, low], [right, y, high], [left, y, high]];
      const face = { axis: 1, sign, plane: y, corners, material, drillings: [],
        through: openings.map(opening => opening[ringKey]) };
      if (!pull) {
        faces.push({ ...face, vertices: corners });
        continue;
      }
      const bottom = pull.bottom + lift;
      const shoulderLeft = pull.left + pull.depth;
      const shoulderRight = pull.right - pull.depth;
      const outline = [...corners.slice(0, 3), [pull.right, y, high], [shoulderRight, y, bottom],
        [shoulderLeft, y, bottom], [pull.left, y, high], corners[3]];
      const regions = [
        [[left, y, low], [right, y, low], [right, y, bottom], [left, y, bottom]],
        [[left, y, bottom], [shoulderLeft, y, bottom], [pull.left, y, high], [left, y, high]],
        [[shoulderRight, y, bottom], [right, y, bottom], [right, y, high], [pull.right, y, high]],
      ];
      for (const vertices of regions) faces.push({ ...face, corners: outline, vertices });
    }

    for (const { frontRing, backRing } of openings) {
      for (let i = 0; i < BORE_SEGMENTS; i++) {
        const next = (i + 1) % BORE_SEGMENTS;
        const angle = TAU * (i + 0.5) / BORE_SEGMENTS;
        const normal = [-Math.cos(angle), 0, -Math.sin(angle)];
        const vertices = [frontRing[i], frontRing[next], backRing[next], backRing[i]];
        faces.push({ axis: 1, sign: 0, normal, material: "bore", shade: normal[2] * 25,
          corners: vertices, vertices, drillings: [] });
      }
    }
  }

  function notchedBack(faces, min, max, notches, drillings) {
    const [left, front, lower] = min;
    const [right, rear, upper] = max;
    const stops = [...new Set([left, right, ...notches.flatMap(notch => [notch.x, notch.x + notch.width])])];
    stops.sort((a, b) => a - b);
    const segments = stops.slice(1).map((x, index) => {
      const from = stops[index];
      const center = (from + x) / 2;
      const heights = notches.filter(notch => center > notch.x && center < notch.x + notch.width)
        .map(notch => notch.z + notch.height);
      return { from, to: x, floor: Math.max(lower, ...heights) };
    });
    rectFace(faces, 2, 1, upper, left, right, front, rear, "polymer");
    const addWall = (x, sign, low, high) => {
      rectFace(faces, 0, sign, x, front, rear, low, high, "polymer");
    };
    addWall(left, -1, segments[0].floor, upper);
    addWall(right, 1, segments.at(-1).floor, upper);
    const silhouette = (plane, sign, faceDrillings) => {
      const outline = [[left, plane, upper], [right, plane, upper]];
      for (const part of [...segments].reverse()) {
        outline.push([part.to, plane, part.floor], [part.from, plane, part.floor]);
      }
      for (const part of segments) {
        const corners = quad(1, plane, part.floor, upper, part.from, part.to);
        faces.push({
          axis: 1, sign, plane, corners: outline, vertices: corners,
          material: "polymer", drillings: faceDrillings,
        });
      }
    };
    silhouette(front, -1, []);
    silhouette(rear, 1, drillings);

    for (const [index, part] of segments.entries()) {
      rectFace(faces, 2, -1, part.floor, part.from, part.to, front, rear, "polymer");
      if (!index) continue;
      const previous = segments[index - 1].floor;
      const sign = part.floor > previous ? 1 : -1;
      rectFace(faces, 0, sign, part.from, front, rear, Math.min(previous, part.floor),
        Math.max(previous, part.floor), "polymer");
    }
  }

  function cabinetSize(model, options) {
    const { width, depth, height, t, r } = model.dimensions;
    const supplied = options.cabinetLayout?.dimensions;
    const sideMount = options.mount === "side";
    const sideProfile = sideMount ? options.sideMount : undefined;
    const mountingWidth = [supplied?.width, model.fit?.mountingWidth]
      .find(value => Number.isFinite(value) && value > width);
    const gap = sideMount && mountingWidth !== undefined ? (mountingWidth - width) / 2
      : Number.isFinite(model.fit?.sideGap) ? model.fit.sideGap : sideMount ? 12.7 : 21 - t;
    const left = -gap;
    const right = width + gap;
    const suppliedDepth = supplied?.depth ?? sideProfile?.cabinetDepth;
    const suppliedHeight = supplied?.height ?? sideProfile?.cabinetHeight;
    const back = suppliedDepth > 0 ? suppliedDepth : depth + 55;
    const cabinetHeight = suppliedHeight > 0 ? suppliedHeight : height + 55;
    const base = options.mount === "side" ? (sideProfile?.cabinetBase ?? 0) : r - 27.5;
    return { left, right, back, base, top: base + cabinetHeight };
  }

  function cabinetBodies(faces, size, faceFrame, markers, lift, highlightWidth) {
    const { left, right, back, base, top } = size;
    const thickness = 16;
    const mountY = faceFrame ? 19 : 0;
    const outsideLeft = left - (faceFrame ? 33 : thickness);
    const outsideRight = right + (faceFrame ? 33 : thickness);
    const visible = (opacity, cutaway) => ({
      cabinet: true, opacity, cutaway, highlighted: highlightWidth && (cutaway === "left" || cutaway === "right"),
    });
    const bore = (part, sign, side) => markers
      .filter(marker => marker.measured && marker.type === part && (!side || marker.side === side))
      .map(marker => ({
        axis: part === "rail" ? 0 : 1,
        sign,
        center: [marker.x, marker.y, marker.z],
        diameter: marker.diameter,
      }));

    box(faces, [outsideLeft, 0, base - thickness], [outsideRight, back + thickness, base],
      "cabinet", [], visible(0.62));
    box(faces, [outsideLeft, back, base], [outsideRight, back + thickness, top],
      "cabinet", bore("bracket", -1), visible(0.58, "back"));
    // Ghost the nearer side to expose the slide while retaining both measured mounting planes.
    box(faces, [outsideLeft, mountY, base], [left, back, top],
      "cabinet", bore("rail", 1, "left"), visible(0.53, "left"));
    box(faces, [right, mountY, base], [outsideRight, back, top],
      "cabinet", bore("rail", -1, "right"), visible(0.53, "right"));
    if (faceFrame) {
      box(faces, [outsideLeft, 0, base - thickness], [left, mountY, top + 18],
        "frame", [], visible(0.83));
      box(faces, [right, 0, base - thickness], [outsideRight, mountY, top + 18],
        "frame", [], visible(0.83));
      // Lift the upper rail with the exploded section to leave the opening clear.
      box(faces, [left, 0, top + lift], [right, mountY, top + lift + 18], "frame", [], visible(0.78));
    }
  }

  function hardwareBodies(faces, size, model, motion, options, markers) {
    const { width, depth, t, r } = model.dimensions;
    const { left, back, base } = size;
    const { move, lift, travel, explosion } = motion;
    const yFront = Number.isFinite(options.railSetback) && options.railSetback >= 0 ? options.railSetback : 4;
    const yRear = yFront + 319;
    const featureMarkers = markers.filter(marker => marker.owner === "drawer");
    const alignments = [];
    for (const side of ["left", "right"]) {
      const rightSide = side === "right";
      const mirror = x => rightSide ? width - x : x;
      const railBox = (x0, x1, y0, y1, z0, z1, material) => {
        const x = [mirror(x0), mirror(x1)];
        box(faces, [Math.min(...x), y0, z0], [Math.max(...x), y1, z1], material);
      };
      const reach = Math.min(27, Math.max(9, (width - 2 * t) / 4));
      const inset = 5 * explosion;
      railBox(left + inset, left + inset + 1.8, yFront, yRear, base, base + 39, "rail");
      railBox(left + inset + 1.8, t + reach + inset, yFront, yRear, base, base + 2.3, "rail");
      railBox(t + 0.8, t + reach - 1.8, yFront - travel * 0.5, yRear - travel * 0.5,
        base + 2.3, base + 9, "carrier");
      railBox(t + 2, t + reach - 4, 3 - travel, depth - 2 - travel, base + 9, r - 0.8, "slide");
      railBox(t + 3, t + reach - 6, 3 - travel, depth - 2 - travel, r - 2.6, r - 0.8, "fastener");

      // The images show the rear bracket's bent flange and its support under the fixed track.
      const end = options.assembly ? back : yRear + 15;
      const bracketY = end - 12 * explosion;
      const shelfFront = Math.min(bracketY - 2, yRear - 10);
      railBox(left + 1, t + reach + 1, shelfFront, bracketY, base, base + 2.9, "bracket");
      railBox(left + 1, t + reach + 1, bracketY - 2.3, bracketY, base + 2.9, base + 42, "bracket");
      const matchedBrackets = markers.filter(marker => marker.type === "bracket" && marker.side === side);
      for (const marker of matchedBrackets) {
        if (marker.measured && marker.z >= base + 3 && marker.z <= base + 40) {
          const localX = mirror(marker.x);
          if (localX >= left + 1 && localX <= t + reach + 1) {
            railBox(localX - 2.6, localX + 2.6, bracketY - 3.8, bracketY - 1.4,
              marker.z - 2.6, marker.z + 2.6, "fastener");
          }
        }
        if (explosion > 0 && options.showGuides !== false) {
          alignments.push({ start: marker.center, end: [marker.x, bracketY, marker.z], owner: "cabinet" });
        }
      }
      const railMarks = markers.filter(marker => marker.type === "rail" && marker.side === side);
      for (const marker of railMarks) {
        if (marker.measured && marker.y >= yFront && marker.y <= yRear && marker.z <= base + 39) {
          railBox(left + inset + 1.4, left + inset + 3.7, marker.y - 2.6, marker.y + 2.6,
            marker.z - 2.6, marker.z + 2.6, "fastener");
        }
        if (explosion > 0 && options.showGuides !== false) {
          alignments.push({
            start: marker.center, end: [mirror(left + inset + 3.7), marker.y, marker.z], owner: "cabinet",
          });
        }
      }

      // Use the already positioned marks to place the schematic clip underneath.
      const clips = featureMarkers.filter(marker => marker.type === "clip" && marker.side === side);
      const clipXs = clips.map(marker => mirror(marker.x));
      const clipYs = clips.map(marker => marker.y);
      const lockLeft = clipXs.length ? Math.min(t + 4, Math.min(...clipXs) - 5) : t + 3;
      const lockRight = clipXs.length ? Math.max(t + reach + 8, Math.max(...clipXs) + 5) : t + reach + 8;
      const lockFront = clipYs.length ? Math.min(model.dimensions.f, Math.min(...clipYs) - 5) : model.dimensions.f;
      const lockBack = clipYs.length ? Math.max(model.dimensions.f + 31, Math.max(...clipYs) + 5) : model.dimensions.f + 31;
      const lockZ = r + lift - 14 * explosion;
      const front = lockFront + move;
      const endOfLock = lockBack + move;
      railBox(lockLeft, lockRight, front, endOfLock, lockZ - 5, lockZ - 0.25, "lock");
      railBox(lockLeft, lockLeft + 8, front + 7, endOfLock + 4, lockZ - 10, lockZ - 5, "lock");
      railBox(lockLeft + 6, lockRight - 5, endOfLock - 12, endOfLock - 2, lockZ - 8, lockZ - 4.8, "carrier");
      railBox(lockRight - 7, lockRight + 9, front + 6, front + 15, lockZ - 10, lockZ - 5, "latch");
      railBox(lockRight + 3, lockRight + 14, front + 12, front + 22, lockZ - 10, lockZ - 6.5, "latch");
      for (const marker of clips.filter(candidate => candidate.measured)) {
        const x = mirror(marker.x);
        const y = marker.y + move;
        railBox(x - 2.6, x + 2.6, y - 2.6, y + 2.6, lockZ - 6.8, lockZ - 4.4, "fastener");
      }
      if (explosion > 0 && options.showGuides !== false) {
        for (const marker of clips) {
          alignments.push({
            start: marker.center,
            end: [marker.center[0], marker.center[1], lockZ],
            owner: "drawer",
          });
        }
      }

      const pin = featureMarkers.find(marker => marker.type === "hook" && marker.side === side);
      const px = pin ? mirror(pin.x) : t + 14;
      const pz = pin?.z ?? r + 6;
      const pinY = depth - travel;
      const pinRadius = 2;
      railBox(px - 4, px + 4, pinY - 3, pinY + 6, r - 2, Math.max(r + 3, pz + 2), "bracket");
      railBox(px - pinRadius, px + pinRadius, pinY - 7, pinY + 6, pz - pinRadius, pz + pinRadius, "fastener");
      if (pin && explosion > 0 && options.showGuides !== false) {
        alignments.push({ start: pin.center, end: [pin.center[0], pinY, pz], owner: "drawer" });
      }
    }
    return alignments;
  }

  function sideHardwareBodies(faces, size, model, motion, options, markers) {
    const { depth } = model.dimensions;
    const profile = options.sideMount ?? {};
    const railLength = profile.length > 0 ? profile.length : depth;
    const railHeight = profile.height > 0 ? profile.height : 45.7;
    const cabinetFront = profile.setback ?? options.railSetback ?? 0;
    const drawerTravel = motion.travel + motion.installOffset;
    const drawerFront = (profile.drawerSetback ?? motion.installOffset) - drawerTravel;
    const railBottom = profile.baseHeight ?? 0;
    const railTop = railBottom + railHeight;
    const alignments = [];
    const gap = -size.left;
    if (gap <= 0) return alignments;

    for (const side of ["left", "right"]) {
      const left = side === "left";
      const mirror = offset => left ? size.left + offset : size.right - offset;
      const outerWeb = gap * 0.19;
      const innerWeb = gap * 0.75;
      const lip = railHeight * 0.065;
      const railBox = (x0, x1, y0, y1, z0, z1, material, cutouts = []) => {
        const a = mirror(x0);
        const b = mirror(x1);
        box(faces, [Math.min(a, b), y0, z0], [Math.max(a, b), y1, z1], material, cutouts);
      };
      const guideHoles = (owner, xOffset, exteriorSign, yOffset, zOffset, lowY, highY, lowZ, highZ) => (
        markers.filter(marker => {
          if (!marker.measured || marker.side !== side || marker.owner !== owner) return false;
          if (owner === "drawer" && marker.activeMount === false) return false;
          const y = marker.y + yOffset;
          const z = marker.z + zOffset;
          const radius = marker.diameter / 2;
          return y - radius >= lowY && y + radius <= highY && z - radius >= lowZ && z + radius <= highZ;
        }).map(marker => ({
          axis: 0, sign: left ? exteriorSign : -exteriorSign,
          center: [mirror(xOffset), marker.y + yOffset, marker.z + zOffset], diameter: marker.diameter,
        }))
      );
      // The three rectangular members are schematic. Cut marks derive solely
      // from entered hardware measurements, in the coordinate frame of each member.
      railBox(0, outerWeb, cabinetFront, cabinetFront + railLength, railBottom, railTop, "rail",
        guideHoles("cabinet", outerWeb, 1, 0, 0, cabinetFront, cabinetFront + railLength, railBottom, railTop));
      railBox(outerWeb, gap * 0.64, cabinetFront, cabinetFront + railLength, railBottom, railBottom + lip, "rail");
      railBox(outerWeb, gap * 0.64, cabinetFront, cabinetFront + railLength, railTop - lip, railTop, "rail");
      const intermediateFront = cabinetFront - motion.travel / 2;
      railBox(gap * 0.27, gap * 0.53, intermediateFront, intermediateFront + railLength,
        railBottom + lip * 1.6, railTop - lip * 1.6, "carrier");
      const innerBottom = railBottom + lip * 2.25;
      const innerTop = railTop - lip * 2.25;
      railBox(innerWeb, gap, drawerFront, drawerFront + railLength, innerBottom, innerTop, "slide",
        guideHoles("drawer", innerWeb, -1, -drawerTravel, 0,
          drawerFront, drawerFront + railLength, innerBottom, innerTop));
      if (motion.explosion > 0 && options.showGuides !== false && options.showDrawerGuides !== false) {
        for (const marker of markers) {
          if (marker.owner !== "drawer" || marker.side !== side || marker.activeMount === false) continue;
          alignments.push({
            start: marker.center,
            end: [mirror(innerWeb), marker.y - drawerTravel, marker.z],
            owner: "drawer",
          });
        }
      }
    }
    return alignments;
  }

  function highlightedPanel(dimension, name) {
    const side = name.startsWith("left side") || name.startsWith("right side");
    switch (dimension) {
      case "widthOutside":
      case "widthInside":
      case "sideHeight":
        return side;
      case "drawerDepth":
        return name === "front" || name === "back";
      case "frontHeight":
        return name === "front";
      case "backHeight":
        return name === "back";
      case "bottomThickness":
        return name === "bottom" || name === "plywood bottom";
      default:
        return false;
    }
  }

  function scene(model, options) {
    const faces = [];
    const frontMounts = [];
    const sideMount = options.mount === "side";
    const showAssembly = options.assembly || options.hardware;
    const explosion = showAssembly ? clamp(Number(options.explosion) || 0, 0, 1) : 0;
    const travelLimit = sideMount ? (options.sideMount?.travel ?? options.sideMount?.length ?? model.dimensions.depth) : 244;
    const travel = showAssembly ? clamp(Number(options.extension) || 0, 0, 1) * travelLimit : 0;
    const mountOffset = options.sideMount?.mountOffset;
    const mountingShift = Number.isFinite(mountOffset) ? mountOffset : 0;
    const installOffset = sideMount && showAssembly
      ? Math.max(0, model.dimensions.frontExtension ?? 0) + mountingShift : 0;
    const move = -travel - installOffset - 34 * explosion;
    const lift = explosion * 68;
    const motion = { move, lift, travel, explosion, installOffset };
    const drawerCoordinateTypes = sideMount ? ["side"] : ["clip", "hook"];
    const drawerCoordinates = options.drawerGuides ?? (model.features || [])
      .filter(feature => drawerCoordinateTypes.includes(feature.type))
      .map(feature => ({ ...feature, measured: true }));
    const marks = [
      ...drawerCoordinates.map(marker => ({
        ...marker, owner: "drawer", center: shift([marker.x, marker.y, marker.z], move, lift),
      })),
      ...(options.assembly ? (options.cabinetGuides ?? []).map(marker => ({
        ...marker, owner: "cabinet", center: [marker.x, marker.y, marker.z],
      })) : []),
    ].filter(marker => marker.center.every(Number.isFinite));
    const markers = sideMount ? marks
      .filter(marker => marker.owner === "drawer" ? marker.type === "side" : marker.type !== "bracket")
      .map(marker => marker.owner === "cabinet" ? { ...marker, type: "rail" } : marker) : marks;
    const size = cabinetSize(model, options);
    for (const panel of model.panels) {
      const firstFace = faces.length;
      const name = panel.name.toLowerCase();
      const plywood = name === "plywood bottom";
      if (plywood && options.showPlywood === false) continue;
      const min = shift(panel.min, move, lift);
      const max = shift(panel.max, move, lift);
      const panelSide = { "left side": "left", "right side": "right" }[name];
      const kind = sideMount ? (panelSide && "side") : { bottom: "clip", back: "hook" }[name];
      const drillings = (model.features || []).filter(feature => feature.type === kind && (
        kind !== "side" || feature.side === panelSide
      ))
        .map(feature => ({
          axis: kind === "side" ? 0 : kind === "clip" ? 2 : 1,
          sign: kind === "clip" || panelSide === "left" ? -1 : 1,
          center: shift([feature.x, feature.y, feature.z], move, lift),
          diameter: feature.diameter,
        }));
      const notches = name === "back" ? (model.features || []).filter(feature => feature.type === "notch")
        .map(notch => ({ ...notch, z: notch.z + lift })) : [];
      const frontFeatures = name === "front" && model.frontFeatures;
      if (frontFeatures && (frontFeatures.pull || frontFeatures.mounts?.length)) {
        frontPanel(faces, min, max, frontFeatures, lift);
        for (const [sourceIndex, { x, z, diameter }] of (frontFeatures.mounts ?? []).entries()) {
          const label = "F" + (sourceIndex + 1);
          frontMounts.push({
            type: "frontMount", owner: "front", measured: true, sourceIndex,
            x, y: panel.min[1], z, diameter, label, description: "Front screw " + label,
            exterior: [x, min[1], z + lift], interior: [x, max[1], z + lift],
          });
        }
      } else if (notches.length) {
        notchedBack(faces, min, max, notches, drillings);
      } else {
        box(faces, min, max, plywood ? "plywood" : "polymer", drillings);
        if (panelSide && model.sideReinforcement?.shape === "chamfered") {
          chamferedSide(faces, firstFace, panelSide, model.sideReinforcement, min, max, move, lift);
        }
      }
      const innerNormal = name === "front" ? 1 : name === "back" ? -1 : 0;
      const highlighted = highlightedPanel(options.activeDimension, name);
      for (let i = firstFace; i < faces.length; i++) {
        if (faces[i].axis === 1 && faces[i].sign === innerNormal) faces[i].shade = -21;
        if (highlighted && faces[i].material !== "bore") faces[i].highlighted = true;
      }
    }
    const makeHardware = sideMount ? sideHardwareBodies : hardwareBodies;
    const alignments = options.hardware ? makeHardware(faces, size, model, motion, options, markers) : [];
    const usefulBounds = selection => selection.reduce(
      (range, face) => face.vertices.reduce((limits, point) => [
        limits[0].map((edge, axis) => Math.min(edge, point[axis])),
        limits[1].map((edge, axis) => Math.max(edge, point[axis])),
      ], range),
      [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]],
    );
    const drawerBounds = usefulBounds(faces);
    const frontOccluders = frontMounts.length ? faces.slice() : [];
    if (options.assembly) {
      cabinetBodies(faces, size, options.cabinetStyle === "face-frame", markers, lift,
        options.activeDimension === "widthInstall");
    }
    return { tree: partition(faces), motion, markers, frontMounts, frontOccluders, alignments,
      size, frameBounds: usefulBounds(faces), drawerBounds };
  }

  // Split faces at each surface plane to keep the drawer, bevels and rails in
  // depth order as the camera orbits. Only bevels need arbitrary plane normals.
  function partition(faces) {
    if (!faces.length) return null;
    const splitter = faces[0];
    const { axis, normal } = splitter;
    const plane = normal ? dot(normal, splitter.vertices[0]) : splitter.plane;
    const front = [];
    const rear = [];
    const aligned = [];
    for (const face of faces) {
      const distances = face.vertices.map(vertex => (normal ? dot(normal, vertex) : vertex[axis]) - plane);
      const side = [distances.some(n => n > EPSILON), distances.some(n => n < -EPSILON)];
      if (!side[0] && !side[1]) {
        aligned.push(face);
      } else if (!side[1]) {
        front.push(face);
      } else if (!side[0]) {
        rear.push(face);
      } else {
        const positiveClip = [];
        const negativeClip = [];
        for (let i = 0; i < face.vertices.length; i++) {
          const j = (i + 1) % face.vertices.length;
          const a = face.vertices[i];
          const b = face.vertices[j];
          const d0 = distances[i];
          const d1 = distances[j];
          if (d0 >= -EPSILON) positiveClip.push(a);
          if (d0 <= EPSILON) negativeClip.push(a);
          if (d0 * d1 < -EPSILON * EPSILON && Math.abs(d0) > EPSILON && Math.abs(d1) > EPSILON) {
            const blend = d0 / (d0 - d1);
            const split = a.map((coordinate, component) => coordinate + (b[component] - coordinate) * blend);
            positiveClip.push(split);
            negativeClip.push(split);
          }
        }
        front.push({ ...face, vertices: positiveClip });
        rear.push({ ...face, vertices: negativeClip });
      }
    }
    return { axis, normal, front: partition(front), rear: partition(rear), aligned };
  }

  function trace(context, points) {
    context.moveTo(...points[0]);
    for (const point of points.slice(1)) context.lineTo(...point);
    context.closePath();
  }

  function path(context, points) {
    context.beginPath();
    trace(context, points);
  }

  function line(context, one, two) {
    context.beginPath();
    context.moveTo(...one);
    context.lineTo(...two);
    context.stroke();
  }

  function drawLayerTexture(context, face, project) {
    if (face.axis === 2) return;
    const along = 1 - face.axis;
    const lo = Math.min(...face.corners.map(point => point[along]));
    const hi = Math.max(...face.corners.map(point => point[along]));
    const bottom = Math.min(...face.corners.map(point => point[2]));
    const top = Math.max(...face.corners.map(point => point[2]));
    const spacing = Math.max(1.8, (top - bottom) / 66);
    context.lineWidth = 0.6;
    context.strokeStyle = "rgba(225,245,255,.15)";
    for (let z = Math.ceil(bottom / spacing) * spacing; z < top; z += spacing) {
      const start = [face.plane, face.plane, z];
      const end = [...start];
      start[along] = lo;
      end[along] = hi;
      line(context, project(start), project(end));
    }
  }

  function drawPlywoodGrain(context, face, project) {
    const along = face.axis === 0 ? 1 : 0;
    const across = face.axis === 2 ? 1 : 2;
    const min = axis => Math.min(...face.corners.map(point => point[axis]));
    const max = axis => Math.max(...face.corners.map(point => point[axis]));
    const start = min(along);
    const end = max(along);
    const from = min(across);
    const span = max(across) - from;
    const edge = face.axis !== 2;
    const count = edge ? clamp(Math.round(span / 1.6), 1, 7) : clamp(Math.round(span / 7), 3, 40);
    const point = (length, offset) => {
      const world = [0, 0, 0];
      world[face.axis] = face.plane;
      world[along] = length;
      world[across] = offset;
      return project(world);
    };
    context.lineWidth = 0.75;
    for (let index = 1; index <= count; index++) {
      const base = from + index * span / (count + 1);
      const wave = edge ? 0 : Math.min(span / 18, 0.7 + 1.8 * Math.abs(Math.sin(index * 3.41)));
      context.strokeStyle = index % 3 === 0 ? "rgba(255,242,214,.48)" : "rgba(112,69,37,.22)";
      context.beginPath();
      context.moveTo(...point(start, base));
      for (let step = 1; step <= 20; step++) {
        const distance = (end - start) * step / 20;
        const offset = wave * Math.sin(index * 0.71 + step * 0.40) * Math.sin(Math.PI * step / 20);
        context.lineTo(...point(start + distance, base + offset));
      }
      context.stroke();
    }
  }

  function drawDrilling(context, hole, project) {
    const u = (hole.axis + 1) % 3;
    const v = (hole.axis + 2) % 3;
    const ring = (radius, center) => Array.from({ length: 36 }, (_, index) => {
      const angle = TAU * index / 36;
      const point = [...center];
      point[u] += Math.cos(angle) * radius;
      point[v] += Math.sin(angle) * radius;
      return project(point);
    });
    const radius = hole.diameter / 2;
    const opening = ring(radius, hole.center);
    const center = project(hole.center);
    const [low, high] = bounds(opening);
    context.fillStyle = "#413327";
    path(context, opening);
    context.fill();
    if (high[1] - low[1] > 0.4) {
      const rim = context.createLinearGradient(center[0], low[1], center[0], high[1]);
      rim.addColorStop(0, "#302919");
      rim.addColorStop(0.62, "#524536");
      rim.addColorStop(1, "#86674a");
      context.fillStyle = rim;
      context.fill();
    }
    context.lineWidth = 0.65;
    context.strokeStyle = "rgba(49,37,27,.74)";
    context.stroke();
    const highlight = ring(radius + 0.8, hole.center);
    path(context, highlight);
    context.lineWidth = 0.7;
    context.strokeStyle = "rgba(251,240,216,.83)";
    context.stroke();
  }

  function paintFace(context, face, viewVector, project, hideCabinet) {
    const facing = face.normal ? dot(viewVector, face.normal) : viewVector[face.axis] * face.sign;
    if ((hideCabinet && face.cabinet) || facing < EPSILON) return;
    const polygon = face.vertices.map(project);
    const [[x0, y0], [x1, y1]] = bounds(polygon);
    if ((x1 - x0) * (y1 - y0) < 0.03) return;

    context.save();
    const nearCabinetFace = (face.cutaway === "right" && viewVector[0] > 0.08)
      || (face.cutaway === "left" && viewVector[0] < -0.08)
      || (face.cutaway === "back" && viewVector[1] > 0.08);
    context.globalAlpha = nearCabinetFace ? 0.23 : (face.opacity ?? 1);
    path(context, polygon);
    context.clip();
    const full = face.corners.map(project);
    const openings = face.through?.map(ring => ring.map(project));
    if (openings?.length) {
      path(context, full);
      for (const opening of openings) trace(context, opening);
      context.clip("evenodd");
    }
    const [start, end] = bounds(full);
    const paletteIndex = face.axis === 2 && face.sign > 0 ? 2 : face.axis === 0 ? 0 : 1;
    const material = palette[face.material][paletteIndex];
    const directionShade = face.axis === 2 && face.sign < 0 ? -17 : face.axis === 0 && face.sign > 0 ? -8 : 0;
    const shade = directionShade + (face.shade || 0);
    const gradient = context.createLinearGradient(start[0], start[1], end[0], end[1]);
    gradient.addColorStop(0, color(material, shade + 10));
    gradient.addColorStop(1, color(material, shade - 8));
    path(context, full);
    context.fillStyle = gradient;
    context.fill();
    if (face.highlighted) {
      context.fillStyle = face.cabinet ? "rgba(236,149,49,.54)" : "rgba(255,183,90,.28)";
      context.fill();
    }
    if (face.material === "polymer" && !face.normal) drawLayerTexture(context, face, project);
    if (face.material === "plywood") drawPlywoodGrain(context, face, project);
    for (const hole of face.drillings) drawDrilling(context, hole, project);
    if (face.material !== "bore") {
      path(context, full);
      if (openings) for (const opening of openings) trace(context, opening);
      context.strokeStyle = face.highlighted ? "rgba(136,70,14,.73)"
        : face.material === "polymer" ? "rgba(39,68,84,.42)" : "rgba(48,69,80,.57)";
      context.lineWidth = 1.35;
      context.stroke();
    }
    context.restore();
  }

  function paintTree(context, tree, viewVector, project, hideCabinet) {
    if (!tree) return;
    const { axis, normal, front, rear, aligned } = tree;
    const positive = (normal ? dot(viewVector, normal) : viewVector[axis]) > 0;
    paintTree(context, positive ? rear : front, viewVector, project, hideCabinet);
    for (const face of aligned) paintFace(context, face, viewVector, project, hideCabinet);
    paintTree(context, positive ? front : rear, viewVector, project, hideCabinet);
  }

  function drawAlignment(context, alignments, project, hideCabinet) {
    context.save();
    context.strokeStyle = "rgba(114,91,54,.59)";
    context.lineWidth = 1;
    context.setLineDash([3, 3]);
    for (const guide of alignments) {
      if (hideCabinet && guide.owner === "cabinet") continue;
      line(context, project(guide.start), project(guide.end));
    }
    context.restore();
  }

  function behindDrawerPart(center, viewer, faces) {
    for (const face of faces) {
      const normal = face.normal ?? [0, 1, 2].map(axis => axis === face.axis ? face.sign : 0);
      const toward = dot(normal, viewer);
      if (toward < EPSILON) continue;
      const distance = (dot(normal, face.vertices[0]) - dot(normal, center)) / toward;
      if (distance < EPSILON) continue;
      const point = center.map((coord, axis) => coord + viewer[axis] * distance);
      let winding = 0;
      let outside = false;
      for (let i = 0; i < face.vertices.length; i++) {
        const a = face.vertices[i];
        const b = face.vertices[(i + 1) % face.vertices.length];
        const [dx, dy, dz] = b.map((coord, axis) => coord - a[axis]);
        const [px, py, pz] = point.map((coord, axis) => coord - a[axis]);
        const edgeSide = dot(normal, [dy * pz - dz * py, dz * px - dx * pz, dx * py - dy * px]);
        if (Math.abs(edgeSide) < EPSILON) continue;
        if (winding && edgeSide * winding < 0) {
          outside = true;
          break;
        }
        winding = Math.sign(edgeSide);
      }
      if (!outside) return true;
    }
    return false;
  }

  function frontTargets(mounts, faces, viewer, project, zoom, viewName, unit) {
    if (Math.abs(viewer[1]) < 0.12) return [];
    const surface = viewer[1] < 0 ? "exterior" : "interior";
    const labelled = viewName === "front" || viewName === "frontDetail";
    const measure = n => unit === "in"
      ? `${Number((n / 25.4).toFixed(3))} in` : `${Number(n.toFixed(2))} mm`;
    const visible = [];
    for (const mount of mounts) {
      const center = mount[surface];
      if (behindDrawerPart(center, viewer, faces)) continue;
      const screen = project(center);
      const radius = clamp(mount.diameter * zoom / 2, 5, 8);
      visible.push({ ...mount, center, screen, radius, surface, labelled,
        status: `Ø${measure(mount.diameter)} · ${measure(mount.x)} from left · ${measure(mount.z)} up` });
    }
    if (labelled) {
      const compact = visible.length === 2 && Math.abs(visible[0].screen[0] - visible[1].screen[0]) < 32;
      for (const marker of visible) {
        const [x, y] = marker.screen;
        const direction = compact && marker.sourceIndex === 0 ? -1 : 1;
        marker.labelScreen = [x, y + direction * (marker.radius + 12)];
      }
    }
    return visible;
  }

  function paintFrontMarker(context, marker, active) {
    const [x, y] = marker.screen;
    const { radius } = marker;
    const ink = "#134c63";
    const outline = "rgba(251,254,255,.98)";
    context.save();
    context.beginPath();
    context.arc(x, y, radius, 0, TAU);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      context.moveTo(x + dx * 2.1, y + dy * 2.1);
      context.lineTo(x + dx * (radius + 2.5), y + dy * (radius + 2.5));
    }
    context.strokeStyle = outline;
    context.lineWidth = 3.3;
    context.stroke();
    context.strokeStyle = ink;
    context.lineWidth = 1.3;
    context.stroke();
    if (active) {
      context.beginPath();
      context.arc(x, y, radius + 4, 0, TAU);
      context.stroke();
    }
    if (marker.labelScreen) {
      const [lx, ly] = marker.labelScreen;
      context.beginPath();
      context.roundRect(lx - 12, ly - 8, 24, 16, 4);
      context.fillStyle = ink;
      context.fill();
      context.strokeStyle = outline;
      context.lineWidth = 1;
      context.stroke();
      context.font = "700 10px system-ui, sans-serif";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillStyle = outline;
      context.fillText(marker.label, lx, ly + 0.4);
    }
    context.restore();
  }

  function paintMarker(context, marker, active) {
    if (marker.type === "frontMount") {
      paintFrontMarker(context, marker, active);
      return;
    }
    const selectedMount = marker.activeMount === true;
    const alternateMount = marker.activeMount === false;
    const border = selectedMount ? "#773a11" : alternateMount ? "#4b6371"
      : marker.measured ? "#0e6982" : "#a55b16";
    const fill = selectedMount ? "#ffc77c" : alternateMount ? "#ebf1f5"
      : marker.measured ? "#177891" : "#fff4df";
    const { screen: [x, y], radius } = marker;
    context.save();
    context.lineWidth = alternateMount ? 1.05 : 1.55;
    context.beginPath();
    context.arc(x, y, radius + (alternateMount ? 0.9 : 1.6), 0, TAU);
    context.fillStyle = "rgba(250,253,254,.94)";
    context.fill();
    context.beginPath();
    context.arc(x, y, radius, 0, TAU);
    context.fillStyle = fill;
    context.strokeStyle = border;
    context.fill();
    context.stroke();
    if (active) {
      context.beginPath();
      context.arc(x, y, radius + 3.6, 0, TAU);
      context.strokeStyle = border;
      context.lineWidth = 1.15;
      context.stroke();
    }
    context.restore();
  }

  function markerTooltip(context, marker, width, height) {
    const label = marker.description || marker.label || "Mounting hole";
    const status = marker.status || (marker.activeMount === true ? "Selected rail position"
      : marker.activeMount === false ? "Alternate pocket"
        : marker.measured ? "Measured center" : "Schematic guide");
    const [x, y] = marker.screen;
    context.save();
    context.font = "600 12px system-ui, sans-serif";
    const boxWidth = Math.max(context.measureText(label).width, context.measureText(status).width) + 22;
    const left = clamp(x + 13, 5, Math.max(5, width - boxWidth - 5));
    const top = clamp(y - 45, 7, height - 50);
    context.fillStyle = "rgba(250,253,254,.97)";
    context.strokeStyle = "#9eb7c3";
    context.lineWidth = 1;
    context.beginPath();
    context.roundRect(left, top, boxWidth, 42, 5);
    context.fill();
    context.stroke();
    context.fillStyle = "#223944";
    context.textBaseline = "top";
    context.fillText(label, left + 11, top + 6);
    context.fillStyle = marker.measured ? "#0e6982" : "#934f13";
    context.font = "11px system-ui, sans-serif";
    context.fillText(status, left + 11, top + 24);
    context.restore();
  }

  function background(context, width, height) {
    const top = context.createLinearGradient(0, 0, width, height);
    top.addColorStop(0, "#f7f9fa");
    top.addColorStop(1, "#eaf0f2");
    context.fillStyle = top;
    context.fillRect(0, 0, width, height);
    context.fillStyle = "rgba(78,113,129,.15)";
    for (let x = 12; x < width; x += 20) {
      for (let y = 12; y < height; y += 20) context.fillRect(x, y, 1, 1);
    }
  }

  function ground(context, dimensions, move, project) {
    const { width, depth, r } = dimensions;
    const floor = r - 29;
    const corners = [[-6, move + 7, floor], [width + 6, move + 7, floor],
      [width + 6, move + depth + 9, floor], [-6, move + depth + 9, floor]];
    const projected = corners.map(project);
    context.save();
    context.filter = "blur(12px)";
    context.translate(4, 5);
    path(context, projected);
    context.fillStyle = "rgba(48,69,79,.29)";
    context.fill();
    context.restore();
  }

  function annotation(context, start, finish, offset, text, project, focusViewport) {
    const emphasized = Boolean(focusViewport);
    const a = project(start);
    const b = project(finish);
    const c = project(start.map((value, index) => value + offset[index]));
    const d = project(finish.map((value, index) => value + offset[index]));
    const length = Math.hypot(d[0] - c[0], d[1] - c[1]);
    if (!emphasized && length < 23) return;
    const ink = emphasized ? FOCUS_INK : "#354f5f";
    context.strokeStyle = emphasized ? FOCUS_INK : "rgba(56,78,89,.72)";
    context.lineWidth = emphasized ? 1.55 : 0.85;
    context.setLineDash([2, 3]);
    line(context, a, c);
    line(context, b, d);
    context.setLineDash([]);
    if (length >= 4) {
      line(context, c, d);
      const direction = [(d[0] - c[0]) / length, (d[1] - c[1]) / length];
      const tick = [(direction[0] - direction[1]) * 3.5, (direction[1] + direction[0]) * 3.5];
      for (const center of [c, d]) {
        line(context, [center[0] - tick[0], center[1] - tick[1]],
          [center[0] + tick[0], center[1] + tick[1]]);
      }
    }
    const middle = [(c[0] + d[0]) / 2, (c[1] + d[1]) / 2];
    if (emphasized) {
      const horizontal = Math.abs(d[0] - c[0]) >= Math.abs(d[1] - c[1]);
      middle[horizontal ? 1 : 0] += horizontal ? -13 : -16;
    }
    context.font = emphasized ? "700 11px system-ui, sans-serif" : "600 11px system-ui, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    const labelWidth = context.measureText(text).width + 13;
    if (emphasized) {
      const [viewportWidth, viewportHeight] = focusViewport;
      const inset = Math.min(labelWidth / 2 + 5, viewportWidth / 2);
      middle[0] = clamp(middle[0], inset, viewportWidth - inset);
      middle[1] = clamp(middle[1], 12, viewportHeight - 12);
    }
    context.fillStyle = emphasized ? "#fff4e6" : "#f7f9fa";
    context.beginPath();
    context.roundRect(middle[0] - labelWidth / 2, middle[1] - 9, labelWidth, 18, 4);
    context.fill();
    if (emphasized) {
      context.strokeStyle = "rgba(136,70,14,.43)";
      context.lineWidth = 0.8;
      context.stroke();
    }
    context.fillStyle = ink;
    context.fillText(text, ...middle);
  }

  function dimensionGuide(model, size, move, lift, viewingSide, key) {
    const { width, depth, height, t, f, b, r, insideWidth = width - 2 * t } = model.dimensions;
    const { sideHeight = height, frontHeight = height, backHeight = height } = model.dimensions;
    const rear = depth + move;
    const leftView = viewingSide === "left";
    const outerX = leftView ? 0 : width;
    const innerX = leftView ? t : width - t;
    const spread = leftView ? -25 : 25;
    switch (key) {
      case "widthOutside":
        return ["Outside width", width, [0, move, lift], [width, move, lift], [0, -23, -13]];
      case "widthInside": {
        const y = move + depth * 0.46;
        const z = lift + sideHeight;
        return ["Inside width", insideWidth, [t, y, z], [width - t, y, z], [0, 0, 12]];
      }
      case "widthInstall":
        return ["Install width", size.right - size.left, [size.left, 0, size.base],
          [size.right, 0, size.base], [0, -24, -14]];
      case "drawerDepth":
        return ["Total depth", depth, [outerX, move, lift], [outerX, rear, lift], [spread, 0, -12]];
      case "frontHeight":
        return ["Front height", frontHeight, [innerX, move, lift], [innerX, move, lift + frontHeight],
          [spread, -14, 0]];
      case "sideHeight": {
        const y = move + depth * 0.54;
        return ["Side height", sideHeight, [outerX, y, lift], [outerX, y, lift + sideHeight],
          [spread, 0, 0]];
      }
      case "backHeight":
        return ["Back height", backHeight, [innerX, rear, lift], [innerX, rear, lift + backHeight],
          [spread, 17, 0]];
      case "bottomThickness": {
        const low = lift + (model.floor?.ledgeHeight ?? r);
        const thickness = model.floor?.thickness ?? b;
        const y = move + f;
        return ["Bottom thickness", thickness, [innerX, y, low], [innerX, y, low + thickness],
          [spread, -13, 0]];
      }
      default:
        return null;
    }
  }

  function drawDimensions(context, dimensions, move, project, viewName, unit) {
    const { width, depth, height } = dimensions;
    const { sideHeight = height } = dimensions;
    const [front, back] = [move, depth + move];
    const value = n => unit === "in"
      ? `${(n / 25.4).toFixed(2).replace(/0$/, "").replace(/\.0$/, "")} in`
      : `${Number(n.toFixed(2))} mm`;
    if (["under", "underside", "bottom", "top"].includes(viewName)) {
      annotation(context, [0, front, 0], [width, front, 0], [0, -22, 0], value(width), project);
      annotation(context, [width, front, 0], [width, back, 0], [22, 0, 0], value(depth), project);
      return;
    }
    if (viewName === "rear" || viewName === "back") {
      annotation(context, [0, back, 0], [width, back, 0], [0, 0, -22], value(width), project);
      annotation(context, [0, back, 0], [0, back, sideHeight], [-22, 0, 0], value(sideHeight), project);
      return;
    }
    if (viewName === "leftSide" || viewName === "rightSide") {
      const side = viewName === "leftSide" ? 0 : width;
      annotation(context, [side, front, 0], [side, back, 0], [0, 0, -23], value(depth), project);
      annotation(context, [side, back, 0], [side, back, sideHeight], [0, 25, 0], value(sideHeight), project);
      return;
    }
    annotation(context, [0, front, 0], [width, front, 0], [0, -26, -10], value(width), project);
    annotation(context, [width, front, 0], [width, back, 0], [28, 0, -12], value(depth), project);
    annotation(context, [width, back, 0], [width, back, sideHeight], [28, 10, 0], value(sideHeight), project);
  }

  function axisMarker(context, width, height, right, up) {
    if (width < 190 || height < 170) return;
    const origin = [34, height - 36];
    const vectors = [["X", "#a76954"], ["Y", "#658270"], ["Z", "#47788f"]];
    for (const [axis, [name, stroke]] of vectors.entries()) {
      if (Math.hypot(right[axis], up[axis]) < 0.18) continue;
      const end = [origin[0] + right[axis] * 15, origin[1] - up[axis] * 15];
      const label = [origin[0] + right[axis] * 23, origin[1] - up[axis] * 23];
      context.strokeStyle = stroke;
      context.fillStyle = stroke;
      context.lineWidth = 1.4;
      line(context, origin, end);
      context.font = "600 9px system-ui, sans-serif";
      context.textBaseline = "middle";
      context.textAlign = "center";
      context.fillText(name, ...label);
    }
    context.beginPath();
    context.arc(...origin, 2.4, 0, TAU);
    context.fillStyle = "#657985";
    context.fill();
  }

  function create(canvas) {
    const context = canvas.getContext("2d");
    let model = null;
    let options = { hardware: true, assembly: true, dimensions: true, extension: 0, showGuides: true };
    let geometry = null;
    let [yaw, pitch] = orbit;
    let viewName = "iso";
    let scaleFactor = 1;
    let pointer = null;
    let hoverPoint = null;
    let targets = [];
    let frame = 0;
    canvas.style.touchAction = "none";
    canvas.style.cursor = "grab";
    if (!canvas.hasAttribute("tabindex")) canvas.tabIndex = 0;

    function draw() {
      frame = 0;
      const width = Math.round(canvas.clientWidth);
      const height = Math.round(canvas.clientHeight);
      if (!width || !height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const physicalWidth = Math.round(width * dpr);
      const physicalHeight = Math.round(height * dpr);
      if (canvas.width !== physicalWidth || canvas.height !== physicalHeight) {
        canvas.width = physicalWidth;
        canvas.height = physicalHeight;
      }
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      background(context, width, height);
      if (!geometry) {
        targets = [];
        return;
      }

      const x = Math.sin(yaw);
      const y = Math.cos(yaw);
      const p = Math.sin(pitch);
      const q = Math.cos(pitch);
      const right = [y, x, 0];
      const up = [-x * p, y * p, q];
      const viewer = [x * q, -y * q, p];
      const raw = point => [dot(right, point), -dot(up, point)];
      const { dimensions } = model;
      const { motion: { move, lift }, tree, size, frameBounds, drawerBounds, markers,
        frontMounts, frontOccluders, alignments } = geometry;
      const underside = ["under", "underside", "bottom"].includes(viewName);
      const rear = ["rear", "back"].includes(viewName);
      const hideCabinet = underside || rear;
      const viewingSide = viewer[0] > 0.1 ? "right" : viewer[0] < -0.1 ? "left" : null;
      const sideMount = options.mount === "side";
      const frameBox = hideCabinet ? drawerBounds : frameBounds;
      const framePoints = frameBox.map(point => point[0]).flatMap(x0 =>
        frameBox.map(point => point[1]).flatMap(y0 =>
          frameBox.map(point => raw([x0, y0, point[2]]))));
      const [[left, top], [rightEdge, bottom]] = bounds(framePoints);
      const fittedWidth = Math.max(1, rightEdge - left);
      const fittedHeight = Math.max(1, bottom - top);
      const zoom = Math.min(width * 0.80 / fittedWidth, height * 0.71 / fittedHeight) * scaleFactor;
      const tx = width / 2 - (left + rightEdge) * zoom / 2;
      const ty = height * 0.48 - (top + bottom) * zoom / 2;
      const project = point => {
        const [px, py] = raw(point);
        return [px * zoom + tx, py * zoom + ty];
      };
      if (pitch > 0.08) ground(context, dimensions, move, project);
      paintTree(context, tree, viewer, project, hideCabinet);
      const focused = dimensionGuide(model, size, move, lift, viewingSide, options.activeDimension);
      if (focused) {
        const [name, amount, start, finish, offset] = focused;
        const value = options.unit === "in" ? `${Number((amount / 25.4).toFixed(3))} in`
          : `${Number(amount.toFixed(2))} mm`;
        annotation(context, start, finish, offset, `${name} · ${value}`, project, [width, height]);
      } else if (options.dimensions) {
        drawDimensions(context, dimensions, move, point => project(shift(point, 0, lift)), viewName, options.unit);
      }
      drawAlignment(context, alignments, project, hideCabinet);
      const inspectionType = underside ? "clip" : "hook";
      targets = (options.showGuides === false || viewName === "frontDetail" ? [] : markers)
        .filter(marker => !hideCabinet || marker.type === inspectionType)
        .filter(marker => !sideMount || (!viewingSide || marker.side === viewingSide))
        .filter(marker => !sideMount || (
          marker.owner === "drawer" ? options.showDrawerGuides !== false : options.showCabinetGuides !== false
        ))
        .map(marker => ({
          ...marker,
          screen: project(marker.center),
          radius: marker.activeMount === false ? clamp((marker.diameter ?? 3) * zoom / 2, 2.3, 3.5)
            : marker.measured ? clamp((marker.diameter ?? 3) * zoom / 2, 3.75, 6.8) : 4.2,
        }));
      if (options.showFrontGuides !== false && frontMounts.length) {
        targets.push(...frontTargets(frontMounts, frontOccluders, viewer, project, zoom, viewName, options.unit));
      }
      targets.sort((a, b) => Number(a.activeMount === true) - Number(b.activeMount === true)
        || dot(viewer, a.center) - dot(viewer, b.center));
      const hovered = hoverPoint && !pointer?.dragged ? hit(hoverPoint) : null;
      for (const marker of targets) paintMarker(context, marker, marker === hovered);
      if (hovered) markerTooltip(context, hovered, width, height);
      axisMarker(context, width, height, right, up);
    }

    function schedule() {
      if (!frame) frame = window.requestAnimationFrame(draw);
    }

    function update(next, config = {}) {
      model = next;
      options = { ...options, ...config };
      geometry = model?.panels?.length && model.dimensions?.width > 0 ? scene(model, options) : null;
      schedule();
    }

    function view(name) {
      viewName = name;
      [yaw, pitch] = views[name] || orbit;
      scaleFactor = 1;
      schedule();
    }

    function zoom(amount) {
      scaleFactor = clamp(scaleFactor * (Number(amount) || 1), 0.45, 4);
      schedule();
    }

    function reset() {
      view("iso");
    }

    function rotate(dx, dy) {
      const changedView = viewName !== "iso" && viewName !== "orbit";
      viewName = "iso";
      yaw -= dx;
      pitch = clamp(pitch + dy, -Math.PI / 2, Math.PI / 2);
      if (changedView && typeof options.onManualOrbit === "function") options.onManualOrbit();
      schedule();
    }

    function localPoint(event) {
      const rect = canvas.getBoundingClientRect();
      return [event.clientX - rect.left, event.clientY - rect.top];
    }

    function hit(point) {
      let closest = null;
      let distance = Infinity;
      for (const target of targets) {
        let candidate = Math.hypot(point[0] - target.screen[0], point[1] - target.screen[1]);
        if (target.labelScreen) {
          const [x, y] = target.labelScreen;
          if (Math.abs(point[0] - x) <= 12 && Math.abs(point[1] - y) <= 8) {
            candidate = Math.min(candidate, Math.hypot(point[0] - x, point[1] - y) / 2);
          }
        }
        if (candidate <= Math.max(10, target.radius + 4) && candidate <= distance) {
          closest = target;
          distance = candidate;
        }
      }
      return closest;
    }

    canvas.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener("pointermove", event => {
      hoverPoint = localPoint(event);
      if (pointer?.id !== event.pointerId) {
        canvas.style.cursor = hit(hoverPoint) ? "pointer" : "grab";
        schedule();
        return;
      }
      const dx = event.clientX - pointer.x;
      const dy = event.clientY - pointer.y;
      if (!pointer.dragged && Math.hypot(dx, dy) < 4) return;
      pointer.dragged = true;
      canvas.style.cursor = "grabbing";
      rotate(dx * 0.009, dy * 0.009);
      pointer.x = event.clientX;
      pointer.y = event.clientY;
    });
    function release(event, pick) {
      if (pointer?.id !== event.pointerId) return;
      const marker = pick && !pointer.dragged ? hit(localPoint(event)) : null;
      pointer = null;
      canvas.style.cursor = marker ? "pointer" : "grab";
      if (marker && typeof options.onHoleClick === "function") options.onHoleClick(marker);
      schedule();
    }
    canvas.addEventListener("pointerup", event => release(event, true));
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener("lostpointercapture", release);
    canvas.addEventListener("pointerleave", () => {
      hoverPoint = null;
      schedule();
    });
    canvas.addEventListener("wheel", event => {
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 15 : 1);
      zoom(Math.exp(-clamp(delta, -180, 180) * 0.002));
    }, { passive: false });
    const keys = {
      ArrowLeft: () => rotate(-0.15, 0),
      ArrowRight: () => rotate(0.15, 0),
      ArrowUp: () => rotate(0, 0.15),
      ArrowDown: () => rotate(0, -0.15),
      "+": () => zoom(1.13),
      "=": () => zoom(1.13),
      "-": () => zoom(0.88),
      Home: reset,
    };
    canvas.addEventListener("keydown", event => {
      const action = keys[event.key];
      if (!action) return;
      event.preventDefault();
      action();
    });
    new ResizeObserver(schedule).observe(canvas);
    schedule();

    return { update, view, zoom, reset };
  }
  return { create };
})();

/*
manifold-3d 3.5.5 (Manifold contributors).
The distributed loader is adapted for a classic offline browser script.
Source: https://github.com/elalish/manifold/tree/v3.5.5

                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "[]"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright [yyyy] [name of copyright owner]

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.

*/

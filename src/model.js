const DrawerSideModel = (() => {
  const profile = Object.freeze({
    mode: 'side',
    depth: 304.8,
    railLength: 304.8,
    sideClearance: 12.7,
    railSetback: 0,
    minimumTopGap: 0,
  });

  const defaults = Object.freeze({
    cabinetWidth: 330,
    cabinetDepth: 360,
    cabinetHeight: 160,
    widthMode: 'install',
    drawerWidth: null,
    height: 100,
    sideThickness: 15,
    endThickness: 15,
    bottomThickness: 9,
    floorKind: 'printed',
    plywoodThickness: 9,
    ledgeWidth: 9,
    ledgeHeight: 4,
    panelClearance: 0.5,
    drawerDepth: profile.depth,
    frontExtension: 0,
    sideClearance: profile.sideClearance,
    railLength: profile.railLength,
    sideRailSetback: profile.railSetback,
    sideTopClearance: profile.minimumTopGap,
    frontMount: false,
    frontHoleDiameter: 4.5,
    frontHoleSpacing: null,
    frontHoleHeight: null,
    fingerPull: false,
    pullWidth: 90,
    pullDepth: 18,
    features: Object.freeze([]),
  });

  function readNumber(value, fallback) {
    if (value === undefined) return fallback;
    if (typeof value === 'number') return value;
    if (typeof value === 'string' && value.trim() !== '') return Number(value);
    return NaN;
  }

  function shown(value) {
    return Number(value.toFixed(3));
  }

  function plywoodFloor(state, insideWidth, insideDepth) {
    const thickness = readNumber(state.plywoodThickness, defaults.plywoodThickness);
    const ledgeWidth = readNumber(state.ledgeWidth, defaults.ledgeWidth);
    const ledgeHeight = readNumber(state.ledgeHeight, defaults.ledgeHeight);
    const clearancePerEdge = readNumber(state.panelClearance, defaults.panelClearance);
    return {
      kind:'plywood', thickness, ledgeWidth, ledgeHeight, clearancePerEdge,
      panelWidth:insideWidth - 2 * clearancePerEdge,
      panelDepth:insideDepth - 2 * clearancePerEdge,
    };
  }

  function validatePlywoodFloor(floor, insideWidth, insideDepth, height, errors) {
    const {thickness, ledgeWidth, ledgeHeight, clearancePerEdge, panelWidth, panelDepth} = floor;
    if (!Number.isFinite(thickness) || thickness <= 0) errors.push('Plywood thickness must be positive.');
    if (!Number.isFinite(ledgeHeight) || ledgeHeight <= 0) errors.push('Ledge height must be positive.');
    if (ledgeHeight + thickness >= height) {
      errors.push('The ledges and plywood must leave usable height inside the drawer.');
    }
    if (!Number.isFinite(ledgeWidth) || ledgeWidth <= 0 || 2 * ledgeWidth >= Math.min(insideWidth, insideDepth)) {
      errors.push('Ledge width must be positive and leave an open bottom between all four ledges.');
    }
    if (!Number.isFinite(clearancePerEdge) || clearancePerEdge < 0 || clearancePerEdge >= ledgeWidth) {
      errors.push('Panel clearance per edge must be nonnegative and less than the ledge width.');
    }
    if (panelWidth <= 0 || panelDepth <= 0) errors.push('Panel clearance must leave a positive plywood panel width and depth.');
  }

  function plywoodPanels(floor, {width, depth, t, f}) {
    const {ledgeWidth:w, ledgeHeight:h, thickness, clearancePerEdge:c} = floor;
    return [
      {name:'Left ledge', min:[t,f,0], max:[t+w,depth-f,h]},
      {name:'Right ledge', min:[width-t-w,f,0], max:[width-t,depth-f,h]},
      {name:'Front ledge', min:[t+w,f,0], max:[width-t-w,f+w,h]},
      {name:'Back ledge', min:[t+w,depth-f-w,0], max:[width-t-w,depth-f,h]},
      {name:'Plywood bottom', min:[t+c,f+c,h], max:[width-t-c,depth-f-c,h+thickness], previewOnly:true},
    ];
  }

  function splitBay(side, from, to) {
    const length = to - from;
    const dividerWidth = 6;
    const maximumClearSpan = 60;
    const count = Math.min(128, Math.ceil((length + dividerWidth) / (maximumClearSpan + dividerWidth)));
    const clearSpan = (length - (count - 1) * dividerWidth) / count;
    return Array.from({length:count}, (_, index) => {
      const start = from + index * (clearSpan + dividerWidth);
      return {side, from:start, to:index === count - 1 ? to : start + clearSpan};
    });
  }

  function recessedBays(side, depth, endBand, features) {
    const support = [[0,endBand], [depth-endBand,depth]];
    for (const feature of features) {
      if (feature.side !== side) continue;
      const margin = Math.max(10, feature.diameter / 2 + 5);
      support.push([Math.max(0, feature.y-margin), Math.min(depth, feature.y+margin)]);
    }
    support.sort((a,b) => a[0] - b[0]);
    const bays = [];
    let covered = 0;
    for (const [from,to] of support) {
      // Tiny gaps between ribs are better left as continuous material.
      if (from - covered >= 1) bays.push(...splitBay(side, covered, from));
      covered = Math.max(covered, to);
    }
    return bays;
  }

  function sideBaseHeight({sideHeight,b}, floor) {
    return floor ? Math.min(sideHeight, floor.ledgeHeight + floor.thickness + 1) : b;
  }

  function sideEndBand({depth,f}) {
    return Math.min(depth / 2, Math.max(f, 15));
  }

  function ribbedSides(dimensions, floor, features, webThickness) {
    const {width,depth,sideHeight,t} = dimensions;
    const baseHeight = sideBaseHeight(dimensions, floor);
    const endBand = sideEndBand(dimensions);
    const bays = [];
    const webs = [];
    const extensions = [];
    for (const side of ['left', 'right']) {
      const left = side === 'left';
      const label = left ? 'Left' : 'Right';
      const webStart = left ? 0 : width - webThickness;
      const webEnd = left ? webThickness : width;
      const insideStart = left ? webThickness : width - t;
      const insideEnd = left ? t : width - webThickness;
      const box = (name, from, to, low, high) => ({
        name:label + ' ' + name, min:[insideStart,from,low], max:[insideEnd,to,high],
      });
      webs.push({name:label + ' side', min:[webStart,0,0], max:[webEnd,depth,sideHeight]});
      extensions.push(box('side base', 0, depth, 0, baseHeight));
      if (baseHeight >= sideHeight) continue;
      const sideBays = recessedBays(side, depth, endBand, features);
      bays.push(...sideBays);
      let from = 0;
      for (const bay of sideBays) {
        if (bay.from > from) extensions.push(box('side rib', from, bay.from, baseHeight, sideHeight));
        from = bay.to;
      }
      if (from < depth) extensions.push(box('side rib', from, depth, baseHeight, sideHeight));
    }
    return {webs, extensions, sideReinforcement:{webThickness,baseHeight,bays}};
  }

  function chamferedSides(dimensions, floor, features, webThickness) {
    const {depth,sideHeight,t} = dimensions;
    const baseHeight = sideBaseHeight(dimensions, floor);
    const topHeight = sideHeight - 3;
    const endBand = sideEndBand(dimensions);
    const maximumDepth = Math.min(t - webThickness, (topHeight - baseHeight) / 2 - 1);
    const bays = [];
    if (maximumDepth > 0) {
      for (const side of ['left', 'right']) {
        for (const bay of recessedBays(side, depth, endBand, features)) {
          const recessDepth = Math.min(maximumDepth, (bay.to - bay.from) / 2 - 1);
          if (recessDepth > 0) bays.push({...bay, recessDepth});
        }
      }
    }
    return {shape:'chamfered', webThickness, baseHeight, topHeight, bays};
  }

  const frontMargin = 1;

  function fingerPullGeometry(state, {width,frontHeight,insideWidth}, floorTop, errors) {
    const opening = readNumber(state.pullWidth, defaults.pullWidth);
    const depth = readNumber(state.pullDepth, defaults.pullDepth);
    if (!Number.isFinite(opening) || !Number.isFinite(depth) || opening <= 0 || depth <= 0) {
      errors.push('Finger pull width and depth must be positive.');
      return null;
    }
    if (opening > insideWidth - 2 * frontMargin || opening - 2 * depth < frontMargin) {
      errors.push('Finger pull width must leave room beside the opening and between its angled sides.');
      return null;
    }
    const bottom = frontHeight - depth;
    if (bottom < floorTop + frontMargin) {
      errors.push('Finger pull must leave material above the drawer floor.');
      return null;
    }
    return {left:(width-opening)/2, right:(width+opening)/2, top:frontHeight, bottom, depth};
  }

  function segmentDistance(x, z, [ax,az], [bx,bz]) {
    const dx = bx - ax;
    const dz = bz - az;
    const projection = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz);
    const nearest = Math.min(1, Math.max(0, projection));
    return Math.hypot(x - (ax + nearest * dx), z - (az + nearest * dz));
  }

  function meetsFingerPull(x, z, clearance, pull) {
    const {left,right,top,bottom,depth} = pull;
    const inset = top - z;
    if (bottom <= z && z <= top && left + inset <= x && x <= right - inset) return true;
    const corners = [[left,top], [right,top], [right-depth,bottom], [left+depth,bottom]];
    return corners.some((corner, index) =>
      segmentDistance(x, z, corner, corners[(index + 1) % corners.length]) < clearance - 1e-9);
  }

  function frontMountingHoles(state, {width,frontHeight,insideWidth}, floorTop, pull, errors) {
    const diameter = readNumber(state.frontHoleDiameter, defaults.frontHoleDiameter);
    if (!Number.isFinite(diameter) || diameter <= 0) {
      errors.push('Front mounting hole diameter must be positive.');
      return [];
    }
    const clearance = diameter / 2 + frontMargin;
    const maximumSpacing = insideWidth - 2 * clearance;
    const spacing = state.frontHoleSpacing == null ? Math.min(width / 2, maximumSpacing) : readNumber(state.frontHoleSpacing);
    if (!Number.isFinite(spacing) || spacing < diameter + frontMargin || spacing > maximumSpacing) {
      errors.push('Front mounting hole spacing must leave material between the holes and beside both holes.');
      return [];
    }
    const minHeight = floorTop + clearance;
    const maxHeight = frontHeight - clearance;
    const autoHeight = state.frontHoleHeight == null;
    const centers = [(width-spacing)/2, (width+spacing)/2];
    let z = autoHeight ? (floorTop+frontHeight)/2 : readNumber(state.frontHoleHeight);
    if (autoHeight && pull && centers.some(x => meetsFingerPull(x, z, clearance, pull))) {
      z = Math.max(minHeight, Math.min(z, pull.bottom - clearance));
    }
    if (!Number.isFinite(z) || z < minHeight || z > maxHeight) {
      errors.push('Front mounting holes must fit above the floor and below the top edge.');
      return [];
    }
    if (pull && centers.some(x => meetsFingerPull(x, z, clearance, pull))) {
      errors.push('Front mounting holes are too close to the angled finger pull.');
      return [];
    }
    return centers.map(x => ({x,z,diameter}));
  }

  function frontGeometry(state, dimensions, floor, errors) {
    const floorTop = floor ? floor.ledgeHeight + floor.thickness : dimensions.b;
    const pull = state.fingerPull === true ? fingerPullGeometry(state, dimensions, floorTop, errors) : null;
    const mounts = state.frontMount === true ? frontMountingHoles(state, dimensions, floorTop, pull, errors) : [];
    return pull || mounts.length ? {mounts,pull} : null;
  }

  function solve(state = defaults, requestedFeatures = state.features) {
    const errors = [];
    const warnings = [];
    const features = [];
    const widthMode = state.widthMode === undefined ? defaults.widthMode : state.widthMode;
    const cabinetDepth = readNumber(state.cabinetDepth);
    const cabinetHeight = readNumber(state.cabinetHeight);
    const sideHeight = readNumber(state.height);
    const frontHeight = readNumber(state.frontHeight, sideHeight);
    const backHeight = readNumber(state.backHeight, sideHeight);
    const height = Math.max(sideHeight, frontHeight, backHeight);
    const shortestWall = Math.min(sideHeight, frontHeight, backHeight);
    const t = readNumber(state.sideThickness);
    const f = readNumber(state.endThickness);
    const depth = readNumber(state.drawerDepth, profile.depth);
    const frontExtension = readNumber(state.frontExtension, defaults.frontExtension);
    const sideGap = readNumber(state.sideClearance, profile.sideClearance);
    const railLength = readNumber(state.railLength, profile.railLength);
    const railSetback = readNumber(state.sideRailSetback, profile.railSetback);
    const minimumTopGap = readNumber(state.sideTopClearance, profile.minimumTopGap);
    const setInsideWidth = widthMode === 'inside';
    const setOutsideWidth = widthMode === 'outside';
    const enteredWidth = readNumber(setInsideWidth || setOutsideWidth ? state.drawerWidth : state.cabinetWidth);
    const width = setInsideWidth ? enteredWidth + 2 * t
      : setOutsideWidth ? enteredWidth : enteredWidth - 2 * sideGap;
    const insideWidth = setInsideWidth ? enteredWidth : width - 2 * t;
    const mountingWidth = widthMode === 'install' ? enteredWidth : width + 2 * sideGap;
    const insideDepth = depth - 2 * f;
    const floor = state.floorKind === 'plywood' ? plywoodFloor(state, insideWidth, insideDepth) : null;
    const b = floor ? floor.ledgeHeight : readNumber(state.bottomThickness);
    const ribbed = state.sideStyle === 'ribbed';
    const chamfered = state.sideStyle === 'chamfered';
    const webThickness = readNumber(state.sideWebThickness, Math.min(4, t/2));
    const dimensions = {width, insideWidth, depth, height, sideHeight, frontHeight, backHeight, frontExtension, t, f, b, r:0};

    if (!['install','inside','outside'].includes(widthMode)) errors.push('Choose a drawer width reference.');
    if (!Number.isFinite(enteredWidth) || enteredWidth <= 0) {
      const field = setInsideWidth ? 'Inside drawer width' : setOutsideWidth ? 'Outside drawer width' : 'Cabinet mounting-face width';
      errors.push(field + ' must be positive.');
    }
    if (!Number.isFinite(sideGap) || sideGap <= 0) errors.push('Slide clearance per side must be positive.');
    if (!Number.isFinite(t) || t <= 0) errors.push('Side thickness must be positive.');
    if ([enteredWidth,sideGap,t].every(Number.isFinite) && ![width,insideWidth,mountingWidth].every(Number.isFinite)) {
      errors.push('Calculated drawer and mounting widths must be finite.');
    }
    if ((ribbed || chamfered) && (!Number.isFinite(webThickness) || webThickness <= 0 || webThickness >= t)) {
      const style = chamfered ? 'Chamfered' : 'Ribbed';
      errors.push(style + ' side web thickness must be positive and less than the full side thickness.');
    }
    if (enteredWidth > 0 && insideWidth <= 0) {
      errors.push(setOutsideWidth
        ? 'Outside drawer width must leave room between both side walls.'
        : 'Cabinet width must leave room between the drawer walls after both slide clearances.');
    }
    if (!Number.isFinite(depth) || depth <= 0) errors.push('Drawer depth must be positive.');
    if (frontExtension !== 0 && frontExtension !== 12) {
      errors.push('The front extension must be 0 or 12 mm.');
    } else if (frontExtension >= depth) {
      errors.push('Drawer depth must exceed the front extension.');
    }
    if (!Number.isFinite(f) || f <= 0 || 2 * f >= depth) {
      errors.push('Front and back thickness must be positive and less than half the drawer depth.');
    }
    if (!Number.isFinite(sideHeight) || sideHeight <= 0) errors.push('Side wall height must be positive.');
    if (!Number.isFinite(frontHeight) || frontHeight <= 0) errors.push('Front wall height must be positive.');
    if (!Number.isFinite(backHeight) || backHeight <= 0) errors.push('Back wall height must be positive.');
    if (floor) {
      validatePlywoodFloor(floor, insideWidth, insideDepth, shortestWall, errors);
    } else if (!Number.isFinite(b) || b <= 0 || b >= shortestWall) {
      errors.push('Floor thickness must be positive and less than the shortest wall.');
    }

    const panels = errors.length ? [] : [
      {name:'Left side', min:[0,0,0], max:[t,depth,sideHeight]},
      {name:'Right side', min:[width-t,0,0], max:[width,depth,sideHeight]},
      {name:'Front', min:[t,0,0], max:[width-t,f,frontHeight]},
      {name:'Back', min:[t,depth-f,0], max:[width-t,depth,backHeight]},
      ...(floor ? plywoodPanels(floor, dimensions) : [{name:'Bottom', min:[t,f,0], max:[width-t,depth-f,b]}]),
    ];

    if (!Number.isFinite(railLength) || railLength <= 0) errors.push('Rail length must be positive.');
    if (!Number.isFinite(railSetback) || railSetback < 0) errors.push('Cabinet rail setback must be nonnegative.');
    if (!Number.isFinite(minimumTopGap) || minimumTopGap < 0) errors.push('Top clearance must be nonnegative.');
    const minimumCabinetDepth = Math.max(depth - frontExtension, railLength + railSetback);
    if (!Number.isFinite(cabinetDepth) || cabinetDepth <= 0) {
      errors.push('Clear cabinet depth must be positive.');
    } else if (cabinetDepth < minimumCabinetDepth) {
      errors.push(`The drawer and side rails need at least ${shown(minimumCabinetDepth)} mm of clear cabinet depth.`);
    }
    const minimumCabinetHeight = height + minimumTopGap;
    if (!Number.isFinite(cabinetHeight) || cabinetHeight <= 0) {
      errors.push('Clear cabinet height must be positive.');
    } else if (cabinetHeight < minimumCabinetHeight) {
      errors.push(`The drawer and chosen top clearance need at least ${shown(minimumCabinetHeight)} mm of clear cabinet height.`);
    }

    if (panels.length && Array.isArray(requestedFeatures)) {
      requestedFeatures.forEach((feature, sourceIndex) => {
        if (!feature || feature.enabled === false) return;
        const label = `Side hole ${sourceIndex + 1}`;
        const {type, side} = feature;
        if (type !== 'side' || !['left', 'right', 'both'].includes(side)) {
          errors.push(`${label} needs a side-mount hole type and a side.`);
          return;
        }
        const offset = readNumber(feature.offset);
        const along = readNumber(feature.along);
        const diameter = readNumber(feature.diameter);
        const boreDepth = readNumber(feature.depth);
        if (![offset, along, diameter, boreDepth].every(Number.isFinite) || diameter <= 0 || boreDepth <= 0) {
          errors.push(`${label} needs measured offsets and a positive bore diameter and depth.`);
          return;
        }
        const radius = diameter / 2;
        if (offset - radius <= 0 || offset + radius >= depth ||
            along - radius <= 0 || along + radius >= sideHeight) {
          errors.push(`${label} touches or crosses an edge of the drawer side.`);
          return;
        }
        if (boreDepth > t) {
          errors.push(`${label} drill depth exceeds the side wall thickness.`);
          return;
        }

        for (const boreSide of side === 'both' ? ['left', 'right'] : [side]) {
          const left = boreSide === 'left';
          features.push({
            type, side:boreSide, sourceIndex, x:left ? 0 : width, y:offset, z:along,
            offset, along, diameter, depth:boreDepth, axis:[left ? 1 : -1, 0, 0],
          });
        }
      });
    }

    for (const [index, first] of features.entries()) {
      for (const second of features.slice(index + 1)) {
        if (first.side !== second.side) continue;
        const distance = Math.hypot(first.y - second.y, first.z - second.z);
        if (distance <= (first.diameter + second.diameter) / 2) {
          errors.push(`Side holes ${first.sourceIndex + 1} and ${second.sourceIndex + 1} touch or overlap on the ${first.side} wall.`);
        }
      }
    }
    if (!features.length) warnings.push('Enter measured positions from the drawer-side rail to include mounting holes.');

    const frontFeatures = panels.length ? frontGeometry(state, dimensions, floor, errors) : null;
    let reinforcement;
    if (chamfered && panels.length) {
      reinforcement = chamferedSides(dimensions, floor, features, webThickness);
    } else if (ribbed && panels.length) {
      const sides = ribbedSides(dimensions, floor, features, webThickness);
      panels.splice(0, 2, ...sides.webs);
      panels.push(...sides.extensions);
      reinforcement = sides.sideReinforcement;
    }
    const fit = {mountingWidth, sideGap, minimumCabinetDepth, minimumCabinetHeight, topGap:cabinetHeight-height};
    return {
      mode:profile.mode, profile:{...profile, depth, sideClearance:sideGap, railLength, railSetback, minimumTopGap},
      dimensions, panels, features, errors, warnings, fit, ...(floor ? {floor} : {}),
      ...(reinforcement ? {sideReinforcement:reinforcement} : {}),
      ...(frontFeatures ? {frontFeatures} : {}),
    };
  }

  return {defaults, profile, solve};
})();


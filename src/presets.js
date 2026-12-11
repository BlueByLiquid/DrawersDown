const DrawerPresets = (() => {
  const standard = Object.freeze({
    label:'Black JI200YI 12" Side Mount Slides',
    frontExtension:0,
    railFrontOffsets:Object.freeze([25,121]),
    pocketDiameter:5.6,
    pocketDepth:9.5,
  });
  const presets = Object.freeze({
    'black-ji200yi-12':standard,
    'black-ji200yi-12-extended':Object.freeze({
      ...standard,
      label:'+12 mm front · ' + standard.label,
      frontExtension:12,
    }),
  });

  const rearPairShifts = [0,20,40,60,80,106];

  function pairs(preset, setback, includeRearPairs = false) {
    const shifts = includeRearPairs ? rearPairShifts : [0];
    return shifts.map(shift => ({
      shift,
      centers:preset.railFrontOffsets.map(offset =>
        Number.isFinite(setback) ? offset + setback + preset.frontExtension + shift : null),
    }));
  }

  function holes(preset, setback, railCenter, includeRearPairs = false) {
    return pairs(preset, setback, includeRearPairs).flatMap(({centers}) => centers.map(offset => ({
      type:'side', side:'both',
      offset,
      along:railCenter, diameter:preset.pocketDiameter, depth:preset.pocketDepth,
    })));
  }

  return {presets,pairs,holes};
})();

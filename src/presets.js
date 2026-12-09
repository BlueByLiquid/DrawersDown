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

  function holes(preset, setback, railCenter) {
    return preset.railFrontOffsets.map(offset => ({
      type:'side', side:'both',
      offset:Number.isFinite(setback) ? offset + setback + preset.frontExtension : null,
      along:railCenter, diameter:preset.pocketDiameter, depth:preset.pocketDepth,
    }));
  }

  return {presets,holes};
})();

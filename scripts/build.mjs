import { readFileSync, writeFileSync } from 'node:fs';

const sources = ['head.html', 'model.js', 'render.js', 'stl.js', 'presets.js', 'app.html'];
const license = readFileSync(new URL('../MANIFOLD-LICENSE.txt', import.meta.url), 'utf8');
const html = sources.map(source => readFileSync(new URL('../src/' + source, import.meta.url), 'utf8')).join('')
  .replace('<!doctype html>', '<!doctype html>\n<!-- Manifold 3.5.5 third-party license\n' + license + '\n-->');
writeFileSync(new URL('../DrawersDown.html', import.meta.url), html);

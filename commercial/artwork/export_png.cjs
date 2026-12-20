// Exports each TashmakArt design to artwork/png/<name>.png (1024 px, transparent) for HyperFrames.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('file://' + path.join(__dirname, 'preview.html'));
  await p.addScriptTag({ path: path.join(__dirname, 'artwork.js') });
  const out = await p.evaluate(async () => { await TashmakArt.fontsReady(); return TashmakArt.names.map(n => [n, TashmakArt.render(n, 1024).toDataURL('image/png')]); });
  fs.mkdirSync(path.join(__dirname, 'png'), { recursive: true });
  for (const [n, d] of out) fs.writeFileSync(path.join(__dirname, 'png', n + '.png'), Buffer.from(d.split(',')[1], 'base64'));
  console.log(out.map(o => o[0]).join(' ')); await b.close();
})();

// What a surface is to the touch, read from its material's name as the export writes it ("flat r0.9 m0.0 cloth",
// "tile · yellow-brick-x"). The page draws a nap on cloth, a grain on plaster, fine brush marks on metal, and relief where a picture has joints,
// threads or a grain of its own (its dark parts lie lower). relief is the depth in metres between its dark and its light.
const TILES = [
  [/^tile · (pashti|cushion|curtain|laundry|pram)/, 'cloth', 0.0012],
  [/^picture · .*carpet/, 'cloth', 0.002],
  [/^tile · (yellow-brick|detail-brick|roof-pavers|yard-paving|court-paving)/, 'stone', 0.004],
  [/^tile · (splashback|wall-tiles)/, 'glaze', 0.0015],
  [/^tile · asphalt/, 'road', 0.003],
  [/^tile · (concrete|earth|mulch)/, 'stone', 0.003],
  [/^tile · (wood|timber)/, 'wood', 0.0006],
  [/^tile · (bark|rattan|notice)/, 'wood', 0.004],
];

export function surfaceOf(name = '') {
  if (/^flat .* cloth$/.test(name)) return { kind: 'cloth', relief: 0 };
  if (/^flat .* plaster$/.test(name)) return { kind: 'plaster', relief: 0 };
  if (/^flat r0\.(3|45) m(0\.6|1\.0)$/.test(name)) return { kind: 'brushed', relief: 0 };   // polished chrome (r0.1) has no grain
  const hit = TILES.find(([is]) => is.test(name));
  return hit ? { kind: hit[1], relief: hit[2] } : { kind: '', relief: 0 };
}

/** Where a lamp sends its light: 0 all round, 1 down into the room (a ceiling lamp), 2 in a cone (a downlight). */
export function throwOf(kind) { return /down/.test(kind || '') ? 2 : /ceil/.test(kind || '') ? 1 : 0; }

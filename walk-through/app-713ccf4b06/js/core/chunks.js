// Changes to the library's shader text that need no graphics to be checked. Each one stops with words when a newer library reads otherwise.

/** By day a mapped surface takes nothing from the live lights: they are not worked out at all then, which is a third of the picture's cost. */
export function eveningOnly(chunk) {
  const from = '#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )', to = '#if defined( RE_IndirectDiffuse )', a = chunk.indexOf(from), b = chunk.indexOf(to);
  if (a < 0 || b < a) throw new Error('this three.js adds up its lights in another way');
  return `${chunk.slice(0, a)}#ifdef USE_LIGHTMAP\nif ( liveShare > 0.0 ) {\n#endif\n${chunk.slice(a, b)}#ifdef USE_LIGHTMAP\n}\n#endif\n${chunk.slice(b)}`;
}

/** By day the light round about (the probe's) is not added to a surface whose light is in its map: it is not looked up either. */
export function unlitByDay(chunk) {
  const add = 'irradiance += getIBLIrradiance( geometryNormal );';
  if (!chunk.includes(add)) throw new Error('this three.js lights from the surroundings in another way');
  return chunk.replace(add, `#ifdef TRUST_MAP\nif ( liveShare > 0.0 )\n#endif\n${add}`);
}

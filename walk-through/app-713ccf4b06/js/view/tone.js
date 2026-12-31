// Develops the picture on the graphics chip like the project's stills: white balance, exposure, AgX with "Medium High
// Contrast". The library has a slot for a tone curve of one's own; it gets one number, unpacked here (core/tone.js).
// The curve is fitted to Blender's own output on 150 greys; on colours it is off by 0.007 on average (0 to 1 scale).
import { ShaderChunk } from 'three';
import { unlitByDay } from '../core/chunks.js';
import { whiteBalance } from '../core/tone.js';

const CURVE = [-353.7824, 1175.175, -1321.0987, 357.8077, 390.7247, -340.7967, 106.1198, -13.8252, 0.6647, -0.0018];

/** Each entry of the white balance matrix as a parabola over 100000 / kelvin, through three temperatures. */
export function balanceTerms(kelvins = [3000, 5000, 9000]) {
  const x = kelvins.map((k) => 1e5 / k), m = kelvins.map((k) => whiteBalance(k)), out = [[], [], []];
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) { // column by column, as the chip wants it
    const [a, b, d] = m.map((q) => q[r][c]), s = (b - a) / (x[1] - x[0]), t = ((d - a) / (x[2] - x[0]) - s) / (x[2] - x[1]);
    out[2].push(t); out[1].push(s - t * (x[0] + x[1])); out[0].push(a - s * x[0] + t * x[0] * x[1]);
  }
  return out;
}

const f = (v) => { const s = v.toFixed(7); return s; }, mat = (v) => `mat3(${v.map(f).join(', ')})`;

export function installMapLight() { ShaderChunk.lights_fragment_maps = unlitByDay(ShaderChunk.lights_fragment_maps); }

/** Reflections come from a small picture taken from the eyes. Seen from elsewhere in the room they would slide about, so
 *  each ray is first followed to the wall of the room it is in, and the picture is asked for that spot. */
export function installRoomReflections() {
  const name = 'envmap_physical_pars_fragment', turn = 'reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );', chunk = ShaderChunk[name];
  if (!chunk.includes(turn)) throw new Error('this three.js reflects in another way');
  ShaderChunk[name] = `#ifdef ROOM_BOX
uniform vec3 roomLow; uniform vec3 roomHigh; uniform vec3 roomEye;
vec3 roomReflect( const in vec3 dir ) {
  vec3 at = cameraPosition - ( vec4( vViewPosition, 0.0 ) * viewMatrix ).xyz;
  if ( any( lessThan( at, roomLow - 0.12 ) ) || any( greaterThan( at, roomHigh + 0.12 ) ) ) return dir;
  vec3 far = ( mix( roomLow, roomHigh, step( vec3( 0.0 ), dir ) ) - at ) / ( dir + vec3( 1e-5 ) * ( step( vec3( 0.0 ), dir ) * 2.0 - 1.0 ) );
  return normalize( at + dir * max( 0.0, min( far.x, min( far.y, far.z ) ) ) - roomEye );
}
#endif
` + chunk.replace(turn, turn + '\n#ifdef ROOM_BOX\nreflectVec = roomReflect( reflectVec );\n#endif');
}

export function installTone() {
  const slot = 'vec3 CustomToneMapping( vec3 color ) { return color; }', chunk = ShaderChunk.tonemapping_pars_fragment;
  if (!chunk.includes(slot)) throw new Error('this three.js has no slot for a tone curve');
  const [w0, w1, w2] = balanceTerms();
  ShaderChunk.tonemapping_pars_fragment = chunk.replace(slot, `
vec3 CustomToneMapping( vec3 color ) {
  float tens = floor( toneMappingExposure / 64.0 ), stops = toneMappingExposure - tens * 64.0 - 32.0, m = 10000.0 / tens;
  mat3 balance = ${mat(w0)} + m * ${mat(w1)} + m * m * ${mat(w2)};
  color = max( balance * color, vec3( 0.0 ) ) * exp2( stops );
  const mat3 inset = mat3( 0.856627153, 0.137318973, 0.111898213, 0.095121241, 0.761241991, 0.076799419, 0.048251606, 0.101439036, 0.811302368 );
  const mat3 outset = mat3( 1.127100582, -0.141329763, -0.141329763, -0.110606643, 1.157823702, -0.110606643, -0.016493939, -0.016493939, 1.251936407 );
  vec3 x = clamp( ( log2( max( inset * ( LINEAR_SRGB_TO_LINEAR_REC2020 * color ), vec3( 1e-10 ) ) ) + 12.47393 ) / 16.5, 0.0, 1.0 ), y = vec3( ${f(CURVE[0])} );
  ${CURVE.slice(1).map((c) => `y = y * x + ${f(c).replace(/^-(.*)/, '( -$1 )')};`).join(' ')}
  color = pow( max( outset * clamp( y, 0.0, 1.0 ), vec3( 0.0 ) ), vec3( 2.2 ) );
  return clamp( LINEAR_REC2020_TO_LINEAR_SRGB * color, 0.0, 1.0 );
}`);
}

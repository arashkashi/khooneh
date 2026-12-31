// The fine relief of surfaces: the nap of cloth, the grain of plaster, joints, threads and wood grain that a picture only
// colours. The light maps know nothing of it (a texel is a centimetre), so the light a surface has from its map is given
// or taken a little by where each grain faces, as the probe's blurred picture of the room tells. Costs two looks at that
// picture; fades out before a grain is smaller than a pixel. No textures of its own.
import { surfaceOf } from '../core/surface.js';

const PARS = `
varying vec3 vRelief; float reliefShade = 1.0;
float grainAt( vec3 p ) { p = fract( p * vec3( 0.1031, 0.1130, 0.1370 ) ); p += dot( p, p.yzx + 33.33 ); return fract( ( p.x + p.y ) * p.z ); }
float grain( vec3 p ) {
  vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( grainAt( i ), grainAt( i + vec3( 1, 0, 0 ) ), f.x ), mix( grainAt( i + vec3( 0, 1, 0 ) ), grainAt( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
    mix( mix( grainAt( i + vec3( 0, 0, 1 ) ), grainAt( i + vec3( 1, 0, 1 ) ), f.x ), mix( grainAt( i + vec3( 0, 1, 1 ) ), grainAt( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ) - 0.5;
}
vec3 tilted( const in vec3 n, const in vec2 slope ) {
  vec3 sx = dFdx( - vViewPosition ), sy = dFdy( - vViewPosition ), a = cross( sy, n ), b = cross( n, sx ); float d = dot( sx, a );
  return normalize( abs( d ) * n - sign( d ) * ( slope.x * a + slope.y * b ) );
}`;

const KIND = {
  cloth: `float px = length( fwidth( vRelief ) ), fine = 1.0 - smoothstep( 0.35, 0.8, px * 420.0 ), wide = 1.0 - smoothstep( 0.35, 0.8, px * 130.0 );
float nap = grain( vRelief * 420.0 ) * fine + 0.3 * grain( vRelief * vec3( 130.0, 110.0, 130.0 ) ) * wide;
diffuseColor.rgb *= 1.0 + 0.13 * nap + 0.035 * grain( vRelief * 9.0 );
height += nap * 0.0007; float rim = 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ); reliefShade += 0.45 * rim * rim * rim;`,
  plaster: `float px = length( fwidth( vRelief ) ), fine = 1.0 - smoothstep( 0.35, 0.8, px * 160.0 );
float coat = grain( vRelief * 160.0 ) * fine;
diffuseColor.rgb *= 1.0 + 0.020 * coat + 0.035 * grain( vRelief * 2.3 ) + 0.02 * grain( vRelief * 11.0 );
height += coat * 0.0007 + grain( vRelief * 11.0 ) * 0.0004;`,
  // Asphalt: crushed stone in black binder, worn paler where wheels run, a little warm. The picture alone was one smooth blue-grey.
  road: `float px = length( fwidth( vRelief ) ), fine = 1.0 - smoothstep( 0.35, 0.9, px * 110.0 ), wide = 1.0 - smoothstep( 0.35, 0.9, px * 38.0 );
float chips = grain( vRelief * 110.0 ) * fine + 0.6 * grain( vRelief * 38.0 ) * wide, worn = grain( vRelief * 1.7 ) + 0.6 * grain( vRelief * 0.45 );
diffuseColor.rgb = mix( vec3( dot( diffuseColor.rgb, vec3( 0.3, 0.6, 0.1 ) ) ), diffuseColor.rgb, 0.3 ) * vec3( 0.86, 0.79, 0.70 ) * ( 1.0 + 0.75 * chips + 0.16 * worn );
height += chips * 0.0016;`,
  brushed: `float px = fwidth( vRelief.y ), fine = 1.0 - smoothstep( 0.3, 0.8, px * 700.0 ), wide = 1.0 - smoothstep( 0.3, 0.8, px * 160.0 );
float brush = grain( vRelief * vec3( 7.0, 700.0, 7.0 ) ) * fine + 0.3 * grain( vRelief * vec3( 3.0, 160.0, 3.0 ) ) * wide;
diffuseColor.rgb *= 1.0 + 0.12 * brush; roughnessFactor = clamp( roughnessFactor + 0.03 * brush, 0.05, 1.0 );`,
};

/** Adds the relief to a material's shader. Returns a key that tells its variants apart. */
export function addRelief(m, s) {
  const { kind, relief } = surfaceOf(m.name), pictured = relief > 0 && m.map;
  if (!kind || (!pictured && !KIND[kind])) return;
  s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec3 vRelief;\nvoid main() {').replace('#include <project_vertex>', '#include <project_vertex>\nvRelief = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
  s.fragmentShader = s.fragmentShader.replace('void main() {', PARS + '\nvoid main() {')
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
float height = 0.0; vec3 plainNormal = normal; vec2 slope;
${KIND[kind] || ''}
slope = vec2( dFdx( height ), dFdy( height ) );
${pictured ? `{ vec3 lum = vec3( 0.3, 0.6, 0.1 ); float here = dot( texture2D( map, vMapUv ).rgb, lum );
slope += ${relief.toFixed(5)} * vec2( dot( texture2D( map, vMapUv + dFdx( vMapUv ) ).rgb, lum ) - here, dot( texture2D( map, vMapUv + dFdy( vMapUv ) ).rgb, lum ) - here ); }` : ''}
normal = tilted( normal, slope );`)
    .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
#if defined( USE_ENVMAP ) && defined( USE_LIGHTMAP )
{ float now = dot( getIBLIrradiance( normal ), vec3( 0.2, 0.7, 0.1 ) ), flat_ = dot( getIBLIrradiance( plainNormal ), vec3( 0.2, 0.7, 0.1 ) );
reliefShade *= clamp( ( now + 1e-4 ) / ( flat_ + 1e-4 ), 0.55, 1.6 ) * ( 0.75 + 0.25 * clamp( 1.0 + 6.0 * ( dot( normal, plainNormal ) - 1.0 ), 0.0, 1.0 ) ) ; }
#endif`);
}

export const reliefKey = (m) => { const { kind, relief } = surfaceOf(m.name); return kind + relief + !!m.map; };

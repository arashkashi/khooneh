// Leaves drawn as leaves: an outline cut from the rectangle that core/leaf.js spreads each of them to, a midrib with side
// veins, two halves that catch the light differently, and here and there an older, yellower leaf. Nothing to download.
import { BufferAttribute } from 'three';
import { spreadKites } from '../core/leaf.js';

export function spreadLeaves(geometry) {
  if (geometry.attributes.leafAt || !geometry.index || geometry.attributes.position.isInterleavedBufferAttribute) return 0;
  const { at, kites } = spreadKites(geometry.attributes.position.array, geometry.index.array);
  geometry.setAttribute('leafAt', new BufferAttribute(at, 4, false)); geometry.attributes.position.needsUpdate = true; return kites;
}

const CUT = `
varying vec4 vLeaf;
// How far a point is inside the outline, in half widths. at.y runs from the stem (-1) to the tip (1).
float leafEdge( const in vec2 at, const in float shape ) {
  float t = 0.5 + 0.5 * at.y, x = abs( at.x );
  if ( shape > 2.5 ) { // a vine's leaf: five lobes round the point where the stem meets it
    vec2 d = vec2( at.x, t * 2.0 - 0.62 ); float a = atan( d.x, d.y ), r = length( d );
    return ( 0.60 + 0.30 * pow( abs( cos( a * 2.5 ) ), 0.7 ) + 0.09 * cos( a ) ) * ( 1.0 - 0.55 * smoothstep( 2.75, 3.14, abs( a ) ) ) + 0.03 * sin( a * 31.0 ) - r;
  }
  float w = shape > 1.5 ? 2.26 * pow( t, 0.45 ) * pow( 1.0 - t, 0.80 ) : 2.0 * sqrt( t * ( 1.0 - t ) );
  if ( shape > 1.5 ) w *= 1.0 - 0.10 * fract( t * 9.0 );
  return w - x;
}`;

/** Puts the outline and the veins into a leaf material's shader. */
export function cutLeaf(s) {
  s.vertexShader = s.vertexShader.replace('void main() {', 'attribute vec4 leafAt; varying vec4 vLeaf;\nvoid main() {\nvLeaf = vec4( leafAt.xy / 127.0, leafAt.zw );');
  s.fragmentShader = s.fragmentShader.replace('void main() {', CUT + '\nvoid main() {').replace('#include <color_fragment>', `#include <color_fragment>
if ( vLeaf.z > 0.5 ) {
  float inside = leafEdge( vLeaf.xy, vLeaf.z ), soft = max( fwidth( inside ), 1e-4 );
  diffuseColor.a = clamp( inside / soft + 0.5, 0.0, 1.0 ); if ( diffuseColor.a < 0.02 ) discard;
  float t = 0.5 + 0.5 * vLeaf.y, x = abs( vLeaf.x ), near = 1.0 - smoothstep( 0.10, 0.45, soft ), own = vLeaf.w / 127.0;
  float rib = 1.0 - smoothstep( 0.03, 0.07, x ), vein = vLeaf.z > 1.5 ? 1.0 - smoothstep( 0.0, 0.16, abs( fract( t * 6.0 - x * 1.4 ) - 0.5 ) ) : 0.0;
  diffuseColor.rgb *= 1.0 + near * ( 0.55 * rib + 0.16 * vein ) + 0.13 * sign( vLeaf.x ) - 0.10 * ( 1.0 - smoothstep( 0.0, 0.35, inside ) ) * near;
  diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 1.9, 1.35, 0.7 ), smoothstep( 0.55, 1.0, own ) * 0.7 );
}`);
}

// The last hand on the picture. The building is drawn into a picture of its own, already developed (tone, colours), which
// brings its depths along. From the depths come the soft dark where things meet: under a sofa, behind a door, along a
// skirting board, which the light maps are too coarse to hold. Polished floors and worktops mirror what stands on them;
// bright windows and lamps glow a little into their surroundings; what is far away fades towards the sky.
// How much of it is done follows the quality notch (core/quality.js); the lowest do none of it.
import { BufferAttribute, BufferGeometry, Camera, DepthTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, NoBlending, ShaderMaterial, SRGBColorSpace, UnsignedIntType, Vector2, Vector3, WebGLRenderTarget } from 'three';

const VERTEX = 'varying vec2 at; void main() { at = position.xy * 0.5 + 0.5; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';

// reach: near, far, and the half picture's width and height at one metre.
const DEPTHS = `varying vec2 at; uniform highp sampler2D depths; uniform vec4 reach;
float raw( vec2 p ) { return textureLod( depths, p, 0.0 ).r; }
float far( float d ) { return reach.x * reach.y / ( reach.y - d * ( reach.y - reach.x ) ); }
vec3 seen( vec2 p, float z ) { return vec3( ( p * 2.0 - 1.0 ) * reach.zw * z, - z ); }
float speckle( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
`;

// Contact shade: how much of the half space over a point is closed off by what stands within RADIUS of it.
const SHADE = `uniform vec2 dot_;
#define RADIUS 0.5
// The middle of the depth picture's own pixel: a depth belongs to that spot and to no other. Half a pixel off, flat walls got stripes.
vec2 own( vec2 p ) { return ( floor( p / dot_ ) + 0.5 ) * dot_; }
void main() {
  vec2 at = ( floor( gl_FragCoord.xy ) * 2.0 + 0.5 ) * dot_; float d = raw( at ); if ( d >= 1.0 ) { gl_FragColor = vec4( 1.0 ); return; }
  float z = far( d ); vec3 p = seen( at, z );
  float l = far( raw( at - vec2( dot_.x, 0.0 ) ) ), r = far( raw( at + vec2( dot_.x, 0.0 ) ) ), b = far( raw( at - vec2( 0.0, dot_.y ) ) ), t = far( raw( at + vec2( 0.0, dot_.y ) ) );
  vec3 dx = abs( l - z ) < abs( r - z ) ? p - seen( at - vec2( dot_.x, 0.0 ), l ) : seen( at + vec2( dot_.x, 0.0 ), r ) - p;
  vec3 dy = abs( b - z ) < abs( t - z ) ? p - seen( at - vec2( 0.0, dot_.y ), b ) : seen( at + vec2( 0.0, dot_.y ), t ) - p;
  vec3 n = normalize( cross( dx, dy ) ); vec2 wide = min( vec2( RADIUS ) / ( 2.0 * reach.zw * z ), vec2( 0.16 ) );
  // Sixteen turns in a square of four by four: EVEN averages just that square, so nothing of the pattern is left.
  ivec2 c = ivec2( gl_FragCoord.xy ) & 3; float mark = float( ( ( c.x ^ c.y ) & 1 ) * 8 + ( c.y & 1 ) * 4 + ( ( ( c.x ^ c.y ) >> 1 ) & 1 ) * 2 + ( c.y >> 1 ) ) / 16.0, turn = 6.2831853 * mark, sum = 0.0;
  for ( int i = 0; i < TAPS; i ++ ) {
    float k = ( float( i ) + fract( mark * 5.0 + 0.03 ) ) / float( TAPS ), a = turn + float( i ) * 2.3999632; vec2 q = own( at + wide * pow( k, 1.4 ) * vec2( cos( a ), sin( a ) ) );
    float e = raw( q ); if ( e >= 1.0 ) continue;
    vec3 v = seen( q, far( e ) ) - p; float vv = dot( v, v );
    sum += max( 0.0, dot( v, n ) - 0.006 - 0.0025 * z ) / sqrt( vv + 1e-4 ) * max( 0.0, 1.0 - vv / ( RADIUS * RADIUS ) );
  }
  float open = clamp( 1.0 - 2.5 * sum / float( TAPS ), 0.0, 1.0 );
  gl_FragColor = vec4( mix( open, 1.0, smoothstep( 18.0, 45.0, z ) ), 0.0, 0.0, 1.0 );
}`;

// Evens out the speckle of the shade, never across an edge.
const EVEN = `uniform sampler2D shade; uniform vec2 dot_; uniform vec2 back;
void main() {
  float z = far( raw( at - back ) ), sum = texture2D( shade, at ).r, all = 1.0;
  for ( int i = - 2; i <= 2; i ++ ) { if ( i == 0 ) continue; vec2 q = at + dot_ * float( i ); float w = max( 0.0, 1.0 - abs( far( raw( q - back ) ) - z ) / ( 0.03 * z + 0.01 ) ) * ( i * i == 4 ? 0.5 : 1.0 ); sum += w * texture2D( shade, q ).r; all += w; }
  gl_FragColor = vec4( sum / all, 0.0, 0.0, 1.0 );
}`;

const COPY = 'varying vec2 at; uniform sampler2D picture; void main() { gl_FragColor = vec4( texture2D( picture, at ).rgb, 1.0 ); }';

const LAST = `uniform sampler2D picture; uniform sampler2D shade; uniform sampler2D soft_; uniform vec3 up; uniform mat4 lens; uniform vec2 dot_; uniform vec4 haze; uniform float glow;
#if STEPS > 0
// What a level, polished surface mirrors: the ray is followed through the depths of the picture itself.
vec4 mirrored( vec3 p, vec3 dir, float start ) {
  float t = 0.03, was = 0.0;
  for ( int i = 0; i < STEPS; i ++ ) {
    float k = ( float( i ) + start ) / float( STEPS ); t = 0.03 + 5.0 * k * k;
    vec3 q = p + dir * t; if ( q.z > - 0.05 ) break;
    vec4 c = lens * vec4( q, 1.0 ); vec2 s = c.xy / c.w * 0.5 + 0.5; if ( s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0 ) break;
    float gap = - q.z - far( raw( s ) );
    if ( gap > 0.0 && gap < 0.12 + 1.3 * ( t - was ) ) {
      float a = was, b = t; for ( int j = 0; j < 4; j ++ ) { float m = 0.5 * ( a + b ); q = p + dir * m; c = lens * vec4( q, 1.0 ); s = c.xy / c.w * 0.5 + 0.5; if ( - q.z > far( raw( s ) ) ) b = m; else a = m; }
      // Bars thinner than a step are met by some rays and passed by others: a hit counts as far as it holds to both sides of it.
      vec2 aside = vec2( dot_.x * 6.0, 0.0 ); float here = far( raw( s ) ), sure = 0.5 * ( step( abs( far( raw( s + aside ) ) - here ), 0.05 * here ) + step( abs( far( raw( s - aside ) ) - here ), 0.05 * here ) );
      vec2 edge = smoothstep( vec2( 0.0 ), vec2( 0.12 ), min( s, 1.0 - s ) );
      return vec4( textureLod( soft_, s, clamp( 1.6 + log2( 1.0 + b * 4.0 ), 1.6, 4.5 ) ).rgb, sure * edge.x * edge.y * ( 1.0 - smoothstep( 3.0, 5.0, b ) ) );
    }
    was = t;
  }
  return vec4( 0.0 );
}
#endif
#ifdef SHADED
// The shade was worked out at half the size: of the nearest nine, those at this depth count.
float shadeAt( float z ) {
  vec2 half_ = dot_ * 2.0, o = ( floor( at / half_ ) + 0.5 ) * half_; float sum = 0.0, all = 1e-5;
  for ( int i = 0; i < 9; i ++ ) { vec2 q = o + vec2( i % 3 - 1, i / 3 - 1 ) * half_, e = abs( q - at ) / half_; float w = max( 0.0, 1.5 - e.x ) * max( 0.0, 1.5 - e.y ), g = abs( far( raw( q - 0.5 * dot_ ) ) - z ) / z; w *= 1.0 / ( 1.0 + 4000.0 * g * g ); sum += w * texture2D( shade, q ).r; all += w; }
  return sum / all;
}
#endif
void main() {
  vec4 c = texture2D( picture, at ); vec3 color = c.rgb;
#ifdef DEPTH
  float d = raw( at ), z = far( d ); vec3 p = seen( at, z );
  #ifdef SHADED
    // On an outline a pixel shows a little of both sides, but its depth is that of one: it gets the mean of their shades, or outlines turn into dots.
    float z1 = far( raw( at + vec2( dot_.x, 0.0 ) ) ), z2 = far( raw( at - vec2( dot_.x, 0.0 ) ) ), z3 = far( raw( at + vec2( 0.0, dot_.y ) ) ), z4 = far( raw( at - vec2( 0.0, dot_.y ) ) );
    float back_ = max( z, max( max( z1, z2 ), max( z3, z4 ) ) ), front_ = min( z, min( min( z1, z2 ), min( z3, z4 ) ) );
    float open = back_ - front_ > 0.04 * z ? 0.5 * ( shadeAt( min( back_, reach.y * 0.9 ) ) + shadeAt( front_ ) ) : shadeAt( z );
    vec3 own = color * color, lit = max( vec3( open ), ( ( open * ( 2.0404 * own - 0.3324 ) + ( 0.6417 - 4.7951 * own ) ) * open + ( 2.7552 * own + 0.6903 ) ) * open );
    // Light walls throw some of the lost light back, in their own colour (Jimenez and others, 2016): the shade of a cream corner is warm, not grey.
    color *= mix( clamp( lit, 0.0, 1.0 ), vec3( open ), 0.45 );
  #endif
  #if STEPS > 0
    if ( c.a < 0.985 && d < 1.0 ) { vec3 dir = reflect( normalize( p ), up ); vec4 m = mirrored( p + up * 0.004, dir, speckle( gl_FragCoord.xy ) ); color = mix( color, m.rgb, m.a * ( 1.0 - c.a ) ); }
  #endif
  if ( d < 1.0 ) color = mix( color, max( color, haze.rgb ), haze.a * ( 1.0 - exp( - max( 0.0, z - 25.0 ) / 260.0 ) ) );
#endif
#ifdef GLOWS
  vec3 b = max( textureLod( soft_, at, 2.0 ).rgb - 0.86, 0.0 ) * 0.5 + max( textureLod( soft_, at, 3.5 ).rgb - 0.80, 0.0 ) * 0.8 + max( textureLod( soft_, at, 5.0 ).rgb - 0.70, 0.0 );
  color = 1.0 - ( 1.0 - min( color, 1.0 ) ) * ( 1.0 - min( b * glow, 0.9 ) );
#endif
  gl_FragColor = vec4( color + ( speckle( gl_FragCoord.xy + 17.0 ) - 0.5 ) / 255.0, 1.0 );
}`;

export class Finish {
  constructor(renderer) {
    this.renderer = renderer; this.size = new Vector2(); this.camera = new Camera(); this.made = new Map();
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); this.sheet = new Mesh(g); this.sheet.frustumCulled = false;
    this.full = new WebGLRenderTarget(4, 4, { samples: 4, colorSpace: SRGBColorSpace, internalFormat: 'RGBA8', depthTexture: new DepthTexture(4, 4, UnsignedIntType) });
    this.full.isXRRenderTarget = true;    // the library's word for a target that is shown as it is: colours are developed while drawing, as on the screen
    const half = { depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter };
    this.shadeA = new WebGLRenderTarget(4, 4, half); this.shadeB = new WebGLRenderTarget(4, 4, half);
    this.soft = new WebGLRenderTarget(4, 4, { ...half, minFilter: LinearMipmapLinearFilter, generateMipmaps: true });
    const u = this.u = { depths: { value: this.full.depthTexture }, reach: { value: [0, 0, 0, 0] }, picture: { value: this.full.texture }, shade: { value: this.shadeA.texture }, soft_: { value: this.soft.texture }, up: { value: new Vector3() }, lens: { value: null }, haze: { value: [0, 0, 0, 0] }, glow: { value: 0 }, dot_: { value: new Vector2() } };
    this.pick = (...keys) => Object.fromEntries(keys.map((k) => [k, u[k]]));
  }

  fit() {
    const s = this.renderer.getDrawingBufferSize(this.size); if (this.full.width === s.x && this.full.height === s.y) return;
    this.full.setSize(s.x, s.y); const w = Math.max(1, s.x >> 1), h = Math.max(1, s.y >> 1); for (const t of [this.shadeA, this.shadeB, this.soft]) t.setSize(w, h);
  }

  material(name, fragment, defines, keys) {
    const key = name + JSON.stringify(defines); let m = this.made.get(key);
    if (!m) { m = new ShaderMaterial({ name, vertexShader: VERTEX, fragmentShader: fragment, defines, uniforms: { ...this.pick(...keys), dot_: { value: new Vector2() } }, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false }); this.made.set(key, m); }
    return m;
  }

  pass(target, m, x, y) { this.sheet.material = m; m.uniforms.dot_.value.set(x, y); this.renderer.setRenderTarget(target); this.renderer.render(this.sheet, this.camera); }

  /** q: a quality notch. look: { haze: [r, g, b, share], glow } as they show on the screen. */
  render(scene, camera, q, look) {
    const { renderer, u } = this; this.fit(); renderer.setRenderTarget(this.full); renderer.render(scene, camera);
    const auto = renderer.shadowMap.autoUpdate, w = this.full.width, h = this.full.height, hw = this.soft.width, hh = this.soft.height; renderer.shadowMap.autoUpdate = false;
    const e = camera.projectionMatrix.elements; u.reach.value = [camera.near, camera.far, 1 / e[0], 1 / e[5]]; u.lens.value = camera.projectionMatrix; u.up.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse); u.haze.value = look.haze; u.glow.value = look.glow;
    if (q.shade > 0) {
      this.pass(this.shadeA, this.material('shade', DEPTHS + SHADE, { TAPS: q.shade }, ['depths', 'reach']), 1 / w, 1 / h);
      const even = this.material('even', DEPTHS + EVEN, {}, ['depths', 'reach', 'shade']);
      even.uniforms.shade = { value: this.shadeA.texture }; even.uniforms.back = { value: [0.5 / w, 0.5 / h] }; this.pass(this.shadeB, even, 1 / hw, 0); even.uniforms.shade.value = this.shadeB.texture; this.pass(this.shadeA, even, 0, 1 / hh);
    }
    const soft = q.shade > 0 || q.gloss > 0; if (soft) this.pass(this.soft, this.material('copy', COPY, {}, ['picture']), 0, 0);
    const defines = { STEPS: q.gloss, ...(soft ? { DEPTH: '', GLOWS: '' } : {}), ...(q.shade > 0 ? { SHADED: '' } : {}) };
    this.pass(null, this.material('last', DEPTHS + LAST, defines, ['depths', 'reach', 'picture', 'shade', 'soft_', 'up', 'lens', 'haze', 'glow']), 1 / w, 1 / h);
    renderer.shadowMap.autoUpdate = auto;
  }
}

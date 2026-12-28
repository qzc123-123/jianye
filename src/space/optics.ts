import * as T from 'three';

// A single depth-aware pass. The editable text never enters the post-process.
// The focal plane follows the eye from the paper to the space beyond the desk.
export function optics(gl: T.WebGLRenderer) {
  const size = new T.Vector2();
  const hdr = gl.extensions.has('EXT_color_buffer_float');
  const target = new T.WebGLRenderTarget(1, 1, {
    type: hdr ? T.HalfFloatType : T.UnsignedByteType,
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
    samples: Math.min(gl.capabilities.maxSamples, 4),
  });
  const screen = new T.Scene(),
    quadCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const uniforms = {
    frame: { value: target.texture },
    depth: { value: target.depthTexture },
    px: { value: new T.Vector2() },
    focus: { value: 5 },
    aperture: { value: 1 },
    edges: { value: 0.25 },
    pitchBlack: { value: new T.Vector3(0.004, 0.0027, 0.0024) },
  };
  const material = new T.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      varying vec2 pos;
      void main(){ pos=uv;gl_Position=vec4(position.xy,0.,1.); }
    `,
    fragmentShader: `
      varying vec2 pos;
      uniform sampler2D frame,depth;
      uniform vec2 px;
      uniform float focus, aperture, edges;
      uniform vec3 pitchBlack;
      float grain(vec2 p){return fract(52.982*fract(.06711*p.x+.005837*p.y));}
      void main(){
        float z=texture2D(depth,pos).r;
        float d=.08*240./(240.-z*(240.-.08));
        float blur=smoothstep(.078,1.,abs(focus/d-1.))*aperture;
        vec3 source=texture2D(frame,pos).rgb;
        vec3 color=source;
        // Keep near text and bindings perfectly sharp.
        if(blur>.13){
          float total=1.;
          vec2 stepper=vec2(1.,0.);
          for(int i=0;i<12;i++){
            float r=sqrt((float(i)+1.)/12.);
            vec2 q=pos+px*blur*r*stepper;
            vec3 sampleColor=texture2D(frame,q).rgb;
            float weight=.94+.6*max(sampleColor.r,max(sampleColor.g,sampleColor.b));
            total+=weight;
            color+=weight*sampleColor;
            stepper=mat2(-.73737,-.67549,.67549,-.73737)*stepper;
          }
          color/=total;
        }
        vec2 delta=pos-vec2(.5,.49);
        float corners=smoothstep(.025,.48,dot(delta,delta));
        color*=1.-edges*corners;
        color=pow(max(color,vec3(0.)),vec3(1.12));
        color+=pitchBlack;
        // Highlight rolloff retains the cloth weave around a hot bulb.
        vec3 over=max(vec3(0.),color-.76);
        color=min(color,vec3(.76))+.245*(1.-exp(-over*4.1));
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
        gl_FragColor.rgb+=(grain(gl_FragCoord.xy)-.5)*.006;
      }
    `,
  });
  const plane = new T.PlaneGeometry(2, 2);
  screen.add(new T.Mesh(plane, material));
  return {
    draw(scene: T.Scene, camera: T.PerspectiveCamera, radius: number, rest: number, night: boolean) {
      gl.getDrawingBufferSize(size);
      if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y);
      uniforms.px.value.set(1 / size.x, 1 / size.y);
      uniforms.focus.value = T.MathUtils.lerp(radius, 9.5, rest);
      uniforms.aperture.value = T.MathUtils.lerp(1.8, 0.64, rest) * gl.getPixelRatio();
      uniforms.edges.value = night ? 0.645 : 0.487;
      gl.setRenderTarget(target);
      gl.render(scene, camera);
      gl.setRenderTarget(null);
      gl.render(screen, quadCamera);
    },
    dispose() {
      material.dispose();
      plane.dispose();
      target.dispose();
    },
  };
}

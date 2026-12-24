import * as THREE from 'three'

const vents = [
  {x:-4.1,y:-3.6,z:1.4,radius:0.27,height:7.4,spiral:0},
  {x:-0.65,y:-4.2,z:1.5,radius:0.43,height:8.2,spiral:0},
  {x:3.5,y:-3.2,z:0.1,radius:0.34,height:7.3,spiral:0},
  {x:1.35,y:-3.45,z:0.85,radius:1.38,height:4.0,spiral:1},
]

export function addReefBubbles(scene:THREE.Scene,compact:boolean) {
  const perVent = compact?14:30
  const sources:number[] = []
  const timing:number[] = []
  const profiles:number[] = []
  const extent = compact?0.52:1
  for (const vent of vents) {
    for (let i=0;i<perVent;i++) {
      sources.push(vent.x*extent,vent.y,vent.z)
      timing.push(i/perVent+Math.random()*0.042,0.071+Math.random()*0.084,Math.random()*2*Math.PI)
      profiles.push(vent.radius*extent,vent.height,vent.spiral,1.5+Math.pow(Math.random(),2.3)*6)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(sources,3))
  geometry.setAttribute('timing',new THREE.Float32BufferAttribute(timing,3))
  geometry.setAttribute('profile',new THREE.Float32BufferAttribute(profiles,4))
  const uniforms = {time:{value:0},pixelRatio:{value:1}}
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader:`
      uniform float time;
      uniform float pixelRatio;
      attribute vec3 timing;
      attribute vec4 profile;
      varying float opacity;
      varying float shape;
      void main() {
        float swirl = profile.z;
        float life = fract(timing.x + time * timing.y * mix(1.0,0.73,swirl));
        float angle = timing.z * mix(1.0,0.15,swirl) + life * mix(7.5,16.9,swirl) + time * mix(0.34,0.84,swirl);
        float widening = mix(0.38 + life,0.23 + 0.82 * sin(life * 3.14159),swirl);
        float radius = profile.x * widening * (0.75 + 0.25 * sin(timing.z + 1.18));
        vec3 p = position;
        p.x += cos(angle) * radius + life * mix(0.24,0.59,swirl);
        p.z += sin(angle) * radius * mix(1.0,0.45,swirl);
        p.y += life * profile.y;
        vec4 view = modelViewMatrix * vec4(p,1.0);
        gl_Position = projectionMatrix * view;
        float expansion = 0.74 + life * 0.46;
        gl_PointSize = clamp(profile.w * expansion * pixelRatio * (10.0 / -view.z),1.5,20.0);
        opacity = smoothstep(0.025,0.13,life) * (1.0 - smoothstep(0.78,1.0,life)) * mix(0.71,0.61,swirl);
        shape = sin(time * 2.35 + timing.z) * 0.15;
      }
    `,
    fragmentShader:`
      varying float opacity;
      varying float shape;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        uv.x += uv.y * shape * 0.52;
        float radius = length(uv * vec2(1.0 - shape,1.0 + shape));
        float edge = smoothstep(0.29,0.395,radius) * (1.0 - smoothstep(0.415,0.49,radius));
        float highlight = 1.0 - smoothstep(0.025,0.13,length(uv - vec2(-0.19,-0.23)));
        float inner = (1.0 - smoothstep(0.26,0.43,radius)) * 0.073;
        float side = 0.66 + 0.34 * clamp(0.58 - uv.x + uv.y * 0.62,0.0,1.0);
        float alpha = (edge * 0.62 * side + highlight * 0.52 + inner) * opacity;
        gl_FragColor = vec4(mix(vec3(0.48,0.82,0.87),vec3(0.93,1.0,0.97),highlight),alpha);
      }
    `,
    transparent:true,depthTest:false,depthWrite:false,
  })
  const bubbles = new THREE.Points(geometry,material)
  bubbles.frustumCulled = false
  bubbles.renderOrder = 2
  scene.add(bubbles)
  return uniforms
}

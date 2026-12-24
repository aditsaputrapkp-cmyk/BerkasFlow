import * as THREE from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import modelUrl from './assets/terumbu.glb?url'
import {addReefBubbles} from './reef-bubbles'
import {animateReefLife} from './reef-life'

export type ReefRenderer = {
  setRunning:(running:boolean)=>void
  dispose:()=>void
}

function addParticles(scene:THREE.Scene,count:number) {
  const geometry = new THREE.BufferGeometry()
  const positions = new Float32Array(count*3)
  for (let i=0;i<count;i++) {
    positions.set([(Math.random()-0.5)*29,-6+Math.random()*14,-11+Math.random()*14],i*3)
  }
  geometry.setAttribute('position',new THREE.BufferAttribute(positions,3))
  const material = new THREE.ShaderMaterial({
    uniforms:{time:{value:0}},
    vertexShader:`
      uniform float time;
      varying float glow;
      void main() {
        vec3 p = position;
        p.y += sin(time * 0.25 + p.x) * 0.15;
        p.x += sin(time * 0.17 + p.z) * 0.33;
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        glow = 0.45 + 0.28 * sin(time * 0.65 + position.x * 4.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(21.0 / -view.z, 1.0, 4.0);
      }
    `,
    fragmentShader:`
      varying float glow;
      void main() {
        float edge = length(gl_PointCoord - vec2(0.5));
        gl_FragColor = vec4(0.59, 0.88, 0.93, glow * (1.0 - smoothstep(0.1, 0.5, edge)));
      }
    `,
    transparent:true,depthWrite:false,
  })
  scene.add(new THREE.Points(geometry,material))
  return material.uniforms.time
}

function disposeScene(scene:THREE.Object3D) {
  const resourceSet = new Set<THREE.BufferGeometry|THREE.Material>()
  scene.traverse(object=>{
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Points)) return
    if (object instanceof THREE.InstancedMesh) object.dispose()
    resourceSet.add(object.geometry)
    for (const material of Array.isArray(object.material)?object.material:[object.material]) resourceSet.add(material)
  })
  for (const resource of resourceSet) resource.dispose()
}

export async function createReef(canvas:HTMLCanvasElement,compact:boolean,signal:AbortSignal,onError:()=>void):Promise<ReefRenderer> {
  signal.throwIfAborted()
  const renderer = new THREE.WebGLRenderer({canvas,alpha:true,antialias:!compact,powerPreference:'low-power'})
  renderer.setClearColor(0x071b2b,0)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.94

  const scene = new THREE.Scene()
  scene.fog = new THREE.FogExp2('#103249',0.067)
  const camera = new THREE.PerspectiveCamera(38,1,0.1,55)
  camera.position.set(0,0.84,8.6)
  camera.lookAt(0,0.76,-2.8)

  try {
    const response = await fetch(modelUrl,{signal})
    if (!response.ok) throw Error('Model terumbu tidak tersedia.')
    const asset = await new GLTFLoader().parseAsync(await response.arrayBuffer(),'')
    scene.add(asset.scene)
    signal.throwIfAborted()
  } catch (error) {
    disposeScene(scene)
    renderer.dispose()
    throw error
  }

  // The photographic reef supplies the visible surface. These meshes still
  // occlude animals that swim behind the modeled rocks and corals.
  for (const name of ['Reef','Sand']) {
    const mesh = scene.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>
    mesh.material.colorWrite = false
    mesh.renderOrder = -1
  }

  const fill = new THREE.HemisphereLight('#c4edf4','#2f4154',1.7)
  const sun = new THREE.DirectionalLight('#ffe3c6',2.59)
  sun.position.set(4,8,2)
  const bounce = new THREE.PointLight('#38afc4',23,16)
  bounce.position.set(-3,1,-4)
  scene.add(fill,sun,bounce)

  const animateAnimals = animateReefLife(scene,compact)
  const particleTime = addParticles(scene,compact?72:180)
  const bubbles = addReefBubbles(scene,compact)

  let frame = 0
  let time = 0
  let last = 0
  let running = false
  let width = 0
  let height = 0
  let pixelRatio = 0
  const milliseconds = compact?1000/28:1000/36
  const pixelBudget = compact?360_000:1_050_000

  function stop() {
    running = false
    cancelAnimationFrame(frame)
    last = 0
  }

  function draw(now:number) {
    if (!running || signal.aborted) return
    frame = requestAnimationFrame(draw)
    const delta = last ? now-last : milliseconds
    if (delta<milliseconds*0.92) return
    last = now
    const nextWidth = canvas.clientWidth
    const nextHeight = canvas.clientHeight
    if (!nextWidth || !nextHeight) return
    const nextRatio = Math.min(window.devicePixelRatio,compact?1:1.35,Math.sqrt(pixelBudget/(nextWidth*nextHeight)))
    if (nextWidth!==width || nextHeight!==height || nextRatio!==pixelRatio) {
      width = nextWidth
      height = nextHeight
      pixelRatio = nextRatio
      camera.aspect = width/height
      camera.fov = camera.aspect<1.22?51:42
      camera.updateProjectionMatrix()
      renderer.setDrawingBufferSize(width,height,pixelRatio)
    }
    time += Math.min(delta/1000,0.07)
    try {
      particleTime.value = bubbles.time.value = time
      bubbles.pixelRatio.value = pixelRatio
      animateAnimals(time)
      renderer.render(scene,camera)
    }
    catch {
      stop()
      onError()
    }
  }

  return {
    setRunning(next) {
      if (next===running) return
      if (next) {
        running = true
        frame = requestAnimationFrame(draw)
      } else stop()
    },
    dispose() {
      stop()
      disposeScene(scene)
      renderer.dispose()
    },
  }
}

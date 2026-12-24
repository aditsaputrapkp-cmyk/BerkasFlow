import {writeFile} from 'node:fs/promises'
import * as THREE from 'three'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {mergeGeometries, mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'

// GLTFExporter uses FileReader to embed binary buffers.
globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then(buffer=>{this.result=buffer;this.onloadend?.()})
  }
}

let seed = 48
function random() {
  seed = (1664525 * seed + 1013904223) >>> 0
  return seed / 4294967296
}

const vector = (x,y,z)=>new THREE.Vector3(x,y,z)
const up = vector(0,1,0)
const color = value=>new THREE.Color(value)
const groundHeight = (x,z)=>-1.78 + 0.072*Math.sin(x*2.1+z*0.7) + 0.045*Math.sin(z*3.5-x*1.4)
const reefPieces = []
const matte = new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.93})
const seaLife = new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.48})
const bellMaterial = new THREE.MeshStandardMaterial({color:'#6CE5EC',emissive:'#2A95A0',emissiveIntensity:0.4,
  transparent:true,opacity:0.58,side:THREE.DoubleSide,depthWrite:false,roughness:0.32})

function paint(geometry, tint, variation=0) {
  geometry.deleteAttribute('uv')
  const points = geometry.getAttribute('position')
  const colors = new Uint8Array(points.count*3)
  const base = color(tint)
  for (let i=0;i<points.count;i++) {
    const shade = 1+variation*Math.sin(12*points.getX(i)+24*points.getY(i)-16*points.getZ(i))
    colors.set([base.r,base.g,base.b].map(channel=>Math.round(Math.min(1,channel*shade)*255)),i*3)
  }
  geometry.setAttribute('color',new THREE.BufferAttribute(colors,3,true))
  return geometry
}

function mergedMesh(name,pieces,material) {
  const surfaces = pieces.map(piece=>piece.index ? piece.toNonIndexed() : piece)
  const geometry = mergeVertices(mergeGeometries(surfaces))
  for (const surface of new Set([...pieces,...surfaces])) surface.dispose()
  const mesh = new THREE.Mesh(geometry,material)
  mesh.name = name
  return mesh
}

function branch(from,to,base,tip,tint,sides=6) {
  const axis = to.clone().sub(from)
  const direction = new THREE.Quaternion().setFromUnitVectors(up,axis.clone().normalize())
  const middle = from.clone().lerp(to,0.5)
  const geometry = new THREE.CylinderGeometry(tip,base,axis.length(),sides,1,true)
  geometry.applyQuaternion(direction).translate(middle.x,middle.y,middle.z)
  return paint(geometry,tint,0.11)
}

function ovoid(x,y,z,sx,sy,sz,tint,detail=1) {
  const geometry = new THREE.IcosahedronGeometry(1,detail)
  return paint(geometry.scale(sx,sy,sz).translate(x,y,z),tint,0.17)
}

function staghorn(x,z,height,tint,tips) {
  function grow(from,direction,length,radius,depth) {
    const to = from.clone().addScaledVector(direction,length)
    reefPieces.push(branch(from,to,radius,radius*0.6,depth===0?tips:tint))
    if (depth===0) {
      reefPieces.push(ovoid(to.x,to.y,to.z,radius*0.63,radius*0.78,radius*0.63,tips,0))
      return
    }
    for (let i=0;i<(depth===3?3:2);i++) {
      const angle = i*2.4 + random()*1.3
      const fork = direction.clone().multiplyScalar(0.5)
        .add(vector(Math.cos(angle)*0.74,0.65,Math.sin(angle)*0.74)).normalize()
      grow(to,fork,length*(0.66+random()*0.13),radius*0.61,depth-1)
    }
  }
  const foot = vector(x,groundHeight(x,z)+0.15,z)
  for (let i=0;i<4;i++) {
    const angle = i*2+random()
    grow(foot,vector(Math.cos(angle)*0.56,0.85,Math.sin(angle)*0.56).normalize(),
      height*(0.34+random()*0.12),height*0.054,3)
  }
}

function fan(x,z,width,height,tint) {
  const foot = groundHeight(x,z)+0.23
  for (let rib=0;rib<11;rib++) {
    const spread = (rib-5)/5
    let from = vector(x,foot,z)
    for (let j=1;j<=7;j++) {
      const t = j/7
      const to = vector(x+spread*width*t**0.88,foot+height*t*(1-0.45*Math.abs(spread)**1.7),
        z+(spread*0.2+0.15*Math.sin(rib))*t)
      const radius = 0.021*(1.18-t)+0.004
      reefPieces.push(branch(from,to,radius,radius*0.72,tint,5))
      if (j>2 && rib<10) {
        const next = (rib+1-5)/5
        const heightOnNext = Math.min(1,t+0.09)
        const join = vector(x+next*width*heightOnNext**0.88,
          foot+height*heightOnNext*(1-0.45*Math.abs(next)**1.7),
          z+(next*0.2+0.15*Math.sin(rib+1))*heightOnNext)
        reefPieces.push(branch(from,join,radius*0.46,radius*0.34,tint,4))
      }
      from = to
    }
  }
}

function rockyPatch(x,z,size) {
  for (let i=0;i<12;i++) {
    const dx = (random()-0.5)*size*2.4
    const dz = (random()-0.5)*size*1.65
    const width = size*(0.19+random()*0.36)
    reefPieces.push(ovoid(x+dx,groundHeight(x+dx,z+dz)+width*0.18,z+dz,width,width*(0.36+random()*0.49),width*0.81,
      ['#325C69','#436E77','#244554','#5A7980'][i%4]))
  }
}

function sponge(x,z,size,tint) {
  for (let i=0;i<10;i++) {
    const dx = (random()-0.5)*size*1.2
    const dz = (random()-0.5)*size*0.8
    const height = size*(0.46+random()*0.65)
    const foot = groundHeight(x+dx,z+dz)+0.08
    const cups = new THREE.LatheGeometry([
      new THREE.Vector2(0,0),new THREE.Vector2(0.22,0),new THREE.Vector2(0.31,0.77),
      new THREE.Vector2(0.39,0.9),new THREE.Vector2(0.39,1),new THREE.Vector2(0.24,1),
      new THREE.Vector2(0.2,0.79),new THREE.Vector2(0,0.66),
    ],8)
    cups.scale(height,height,height).rotateZ((random()-0.5)*0.65).translate(x+dx,foot,z+dz)
    reefPieces.push(paint(cups,tint,0.18))
  }
}

const world = new THREE.Scene()
const bed = new THREE.PlaneGeometry(29,33,55,68).rotateX(-Math.PI/2).translate(0,0,-7)
const vertices = bed.getAttribute('position')
const sandColors = []
for (let i=0;i<vertices.count;i++) {
  const x = vertices.getX(i)
  const z = vertices.getZ(i)
  vertices.setY(i,groundHeight(x,z))
  const ripples = 0.5+0.5*Math.sin(z*14+x*1.11+Math.sin(x*1.3)*1.6)
  const shade = color('#B1A997').multiplyScalar(0.81+0.16*ripples+random()*0.06)
  sandColors.push(shade.r,shade.g,shade.b)
}
bed.deleteAttribute('uv')
bed.computeVertexNormals()
bed.setAttribute('color',new THREE.Float32BufferAttribute(sandColors,3))
const sand = new THREE.Mesh(bed,matte)
sand.name = 'Sand'
world.add(sand)

for (const [x,z,size] of [[-3.6,1.4,1.35],[3.6,0.8,1.5],[-2.65,-2.2,0.92],[3.2,-3.9,1.08],[-4.4,-5,1.4],[5.5,-6,1.6],[-5.5,-9,1.5]]) {
  rockyPatch(x,z,size)
}
staghorn(-2.85,0.45,1.88,'#E98271','#FFB496')
staghorn(2.65,0.27,1.73,'#FF856C','#FFC49C')
staghorn(-3.9,-2.6,1.56,'#477E90','#77C6CD')
staghorn(2.0,-2.35,1.02,'#498F91','#79CBC1')
staghorn(4.35,-3.75,1.7,'#AC7BA5','#CCA8CB')
fan(3.40,-1.30,1.43,2.5,'#F78872')
fan(-4.3,-0.7,1.22,1.94,'#AF8ECA')
fan(1.8,-4.72,0.91,1.47,'#74C2B7')
sponge(-2.21,1.12,0.57,'#51AAA7')
sponge(2.15,0.22,0.60,'#8E81AF')
sponge(-2.17,-2.47,0.47,'#B780AD')
sponge(4.7,-2.27,0.75,'#76BDAC')
for (let i=0;i<34;i++) {
  const side = i%2 ? 1 : -1
  const x = side*(1.6+random()*4.7)
  const z = 1.5-random()*12
  reefPieces.push(ovoid(x,groundHeight(x,z),z,0.12+random()*0.25,0.1+random()*0.18,0.12+random()*0.17,'#426873',0))
}
world.add(mergedMesh('Reef',reefPieces,matte))

const fish = new THREE.Group()
fish.name = 'Fish'
const fishProfile = [
  [0,-0.39],[0.028,-0.36],[0.047,-0.30],[0.079,-0.21],[0.112,-0.10],[0.125,0.02],
  [0.114,0.15],[0.086,0.25],[0.044,0.336],[0.019,0.37],[0,0.388],
]
const fishHull = new THREE.LatheGeometry(fishProfile.map(([radius,x])=>new THREE.Vector2(radius,x)),14)
fishHull.rotateZ(-Math.PI/2).scale(1,1,0.57)
paint(fishHull,'#779D9B')
const fishVertex = fishHull.getAttribute('position')
const fishColor = fishHull.getAttribute('color')
const underside = color('#B5C8BE')
const back = color('#4F858D')
const fishTint = new THREE.Color()
for (let i=0;i<fishVertex.count;i++) {
  fishTint.copy(underside).lerp(back,THREE.MathUtils.smoothstep(fishVertex.getY(i),-0.075,0.085))
  fishColor.setXYZ(i,fishTint.r,fishTint.g,fishTint.b)
}

function fishFin(shape,tint) {
  const fin = new THREE.ExtrudeGeometry(shape,{depth:0.008,bevelSize:0.006,bevelThickness:0.005,bevelSegments:1,curveSegments:5})
  return paint(fin.translate(0,0,-0.004),tint,0.18)
}

const dorsal = new THREE.Shape()
dorsal.moveTo(0.04,0.105)
dorsal.quadraticCurveTo(-0.032,0.183,-0.092,0.198)
dorsal.quadraticCurveTo(-0.162,0.144,-0.23,0.066)
dorsal.closePath()
fish.add(mergedMesh('FishBody',[
  fishHull,fishFin(dorsal,'#648F92'),
  ovoid(0.268,0.024,0.047,0.023,0.021,0.009,'#B8C5A2',1),
  ovoid(0.268,0.024,-0.047,0.023,0.021,0.009,'#B8C5A2',1),
  ovoid(0.272,0.024,0.055,0.013,0.014,0.007,'#142B34',1),
  ovoid(0.272,0.024,-0.055,0.013,0.014,0.007,'#142B34',1),
],seaLife))
const caudal = new THREE.Shape()
caudal.moveTo(0.039,0.026)
caudal.quadraticCurveTo(-0.087,0.07,-0.245,0.153)
caudal.quadraticCurveTo(-0.225,0.093,-0.137,0.006)
caudal.quadraticCurveTo(-0.197,-0.059,-0.229,-0.13)
caudal.quadraticCurveTo(-0.073,-0.061,0.039,-0.024)
caudal.closePath()
const tail = mergedMesh('FishTail',[
  fishFin(caudal,'#749C96'),
],seaLife)
tail.position.x = -0.376
fish.add(tail)
world.add(fish)

const turtle = new THREE.Group()
turtle.name = 'Turtle'
const turtleBody = [
  ovoid(0,0.044,0,0.72,0.33,0.46,'#776F42',4),
  ovoid(0,-0.10,0,0.67,0.17,0.43,'#ACA97E',3),
  ovoid(0.66,-0.015,0,0.23,0.105,0.104,'#769681',2),
  ovoid(0.87,0.012,0,0.163,0.124,0.128,'#96AE8C',3),
  ovoid(0.969,-0.016,0,0.086,0.058,0.093,'#99A67F',2),
  ovoid(-0.67,-0.092,0,0.21,0.047,0.05,'#769681',1),
]
for (const side of [-1,1]) {
  turtleBody.push(
    ovoid(0.914,0.044,side*0.107,0.038,0.027,0.019,'#303C36',1),
    ovoid(0.92,0.046,side*0.122,0.013,0.016,0.012,'#151D1A',1),
    ovoid(-0.52,-0.088,side*0.41,0.15,0.043,0.20,'#789C88',2),
  )
  const outline = new THREE.Shape()
  outline.moveTo(0.11,0)
  outline.bezierCurveTo(0.23,side*0.25,0.04,side*0.66,-0.45,side*0.84)
  outline.bezierCurveTo(-0.56,side*0.83,-0.49,side*0.72,-0.40,side*0.61)
  outline.bezierCurveTo(-0.25,side*0.46,-0.28,side*0.13,-0.15,0)
  outline.closePath()
  const paddle = new THREE.ExtrudeGeometry(outline,{depth:0.025,bevelThickness:0.026,bevelSize:0.035,bevelSegments:2,curveSegments:10})
  paddle.rotateX(Math.PI/2)
  const flipper = mergedMesh(side===1?'TurtleFinNear':'TurtleFinFar',[
    paint(paddle,'#759987',0.28),
  ],seaLife)
  flipper.position.set(0.32,-0.03,side*0.31)
  turtle.add(flipper)
}
turtle.add(mergedMesh('TurtleBody',turtleBody,seaLife))
world.add(turtle)

const jelly = new THREE.Group()
jelly.name = 'Jelly'
const bell = new THREE.Mesh(new THREE.SphereGeometry(0.3,18,9,0,Math.PI*2,0,Math.PI*0.57),bellMaterial)
bell.name = 'JellyBell'
bell.scale.y = 0.76
jelly.add(bell)
const tendrils = []
for (let i=0;i<10;i++) {
  const angle = i/10*Math.PI*2
  const radius = i%2===0 ? 0.24 : 0.16
  const length = 0.4+random()*0.35
  const x = Math.cos(angle)*radius
  const z = Math.sin(angle)*radius
  const curve = new THREE.CatmullRomCurve3([vector(x,0,z),vector(x+0.04,-length*0.4,z),
    vector(x-0.04,-length*0.8,z+0.03),vector(x+0.02,-length,z)])
  tendrils.push(paint(new THREE.TubeGeometry(curve,10,0.006,4,false),'#73CFCF'))
}
jelly.add(mergedMesh('JellyTendrils',tendrils,new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:0.63,depthWrite:false})))
world.add(jelly)

function horizontalFin(outline,tint) {
  const fin = new THREE.ExtrudeGeometry(outline,{depth:0.022,bevelThickness:0.018,bevelSize:0.023,bevelSegments:2,curveSegments:10})
  return paint(fin.rotateX(Math.PI/2),tint,0.16)
}

const whale = new THREE.Group()
whale.name = 'Whale'
const whaleProfile = [
  [0,-1.98],[0.09,-1.87],[0.18,-1.55],[0.35,-1.05],[0.55,-0.45],[0.62,0.18],
  [0.58,0.85],[0.45,1.43],[0.22,1.79],[0,1.95],
]
const whaleHull = new THREE.LatheGeometry(whaleProfile.map(([r,x])=>new THREE.Vector2(r,x)),24)
whaleHull.rotateZ(-Math.PI/2).scale(1,0.79,1)
const whaleParts = [paint(whaleHull,'#537F94',0.13),
  ovoid(0.83,-0.19,0,1.01,0.25,0.43,'#86A7B3',3),
  ovoid(-0.76,0.32,0,0.28,0.27,0.07,'#50778A',1).rotateZ(-0.13),
]
const flukes = []
for (const side of [-1,1]) {
  const flipper = new THREE.Shape()
  flipper.moveTo(1.07,side*0.29)
  flipper.bezierCurveTo(0.78,side*0.87,0.12,side*1.29,-0.43,side*1.28)
  flipper.bezierCurveTo(-0.43,side*1.15,0.04,side*0.88,0.38,side*0.37)
  flipper.closePath()
  whaleParts.push(horizontalFin(flipper,'#668A9B'),ovoid(1.36,0.025,side*0.42,0.045,0.031,0.025,'#172F3C',1))

  const shape = new THREE.Shape()
  shape.moveTo(0.13,0)
  shape.bezierCurveTo(0.16,side*0.39,-0.04,side*1.08,-0.47,side*1.1)
  shape.bezierCurveTo(-0.48,side*0.67,-0.31,side*0.32,-0.12,0)
  shape.closePath()
  flukes.push(horizontalFin(shape,'#50798D'))
}
whale.add(mergedMesh('WhaleBody',whaleParts,seaLife))
const whaleTail = mergedMesh('WhaleTail',flukes,seaLife)
whaleTail.position.x = -1.85
whale.add(whaleTail)
world.add(whale)

const seahorse = new THREE.Group()
seahorse.name = 'Seahorse'
const horseTailPoints = [vector(-0.08,0.01,0),vector(-0.11,-0.23,0)]
for (let i=0;i<=20;i++) {
  const angle = i/20*Math.PI*1.65
  const radius = 0.22-i*0.007
  horseTailPoints.push(vector(0.08-Math.cos(angle)*radius,-0.29-Math.sin(angle)*radius,0))
}
const horseTail = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(horseTailPoints),36,0.039,7,false)
const horseParts = [
  ovoid(0,0.19,0,0.16,0.27,0.093,'#BD8152',3),
  ovoid(0,0.436,0,0.096,0.17,0.075,'#C18A59',2).rotateZ(-0.15),
  ovoid(0.056,0.57,0,0.14,0.112,0.083,'#D49961',2),
  ovoid(0.185,0.542,0,0.131,0.046,0.047,'#D7A471',2).rotateZ(-0.12),
  ovoid(-0.158,0.216,0,0.098,0.144,0.018,'#DDAC73',2).rotateZ(-0.12),
  paint(horseTail,'#AD754B',0.27),
]
for (const side of [-1,1]) {
  horseParts.push(ovoid(0.12,0.611,side*0.075,0.028,0.024,0.017,'#342A22',1))
  for (let i=0;i<6;i++) {
    horseParts.push(ovoid(-0.022,0.051+i*0.052,side*(0.074+Math.sin(i/5*Math.PI)*0.014),
      0.097,0.007,0.024,'#F3B877',1))
  }
}
seahorse.add(mergedMesh('SeahorseBody',horseParts,seaLife))
world.add(seahorse)

const manta = new THREE.Group()
manta.name = 'Manta'
const mantaTail = new THREE.CatmullRomCurve3([
  vector(-0.33,-0.02,0),vector(-0.75,-0.045,0),vector(-1.19,-0.10,0.07),vector(-1.45,-0.08,0.14),
])
const mantaBody = [
  ovoid(0,0,0,0.54,0.115,0.29,'#4B687B',3),
  ovoid(0.05,-0.04,0,0.45,0.084,0.24,'#85A1AB',2),
  paint(new THREE.TubeGeometry(mantaTail,16,0.02,6,false),'#507084'),
]
for (const side of [-1,1]) {
  const shape = new THREE.Shape()
  shape.moveTo(0.41,0)
  shape.bezierCurveTo(0.55,side*0.59,0.01,side*1.09,-0.44,side*1.52)
  shape.bezierCurveTo(-0.46,side*1.15,-0.20,side*0.51,-0.42,0)
  shape.closePath()
  const wing = mergedMesh(side===1?'MantaNearWing':'MantaFarWing',[horizontalFin(shape,'#516D85')],seaLife)
  wing.position.z = side*0.13
  manta.add(wing)
  mantaBody.push(ovoid(0.40,0.008,side*0.23,0.20,0.036,0.048,'#708F9F',2))
}
manta.add(mergedMesh('MantaBody',mantaBody,seaLife))
world.add(manta)

const octopus = new THREE.Group()
octopus.name = 'Octopus'
octopus.add(mergedMesh('OctopusHead',[
  ovoid(0,0.22,0,0.24,0.33,0.24,'#A16C6D',3),
  ovoid(0,0.09,0.21,0.16,0.19,0.12,'#BC8080',2),
  ovoid(-0.129,0.16,0.24,0.046,0.04,0.032,'#64505A',2),
  ovoid(0.129,0.16,0.24,0.046,0.04,0.032,'#64505A',2),
],seaLife))
const arms = []
for (let i=0;i<8;i++) {
  const angle = i*Math.PI/4
  const points = Array.from({length:10},(_,j)=>{
    const t = j/9
    const width = 0.13+t*(0.48+(i%3)*0.095)
    return vector(Math.cos(angle+t*0.92)*width,-0.36*Math.sin(t*2.45),Math.sin(angle+t*0.92)*width)
  })
  const arm = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),15,0.034,6,false)
  arms.push(paint(arm,i%2?'#B27D7D':'#9F6970',0.16))
}
octopus.add(mergedMesh('OctopusArms',arms,seaLife))
world.add(octopus)

const glb = await new GLTFExporter().parseAsync(world,{binary:true})
await writeFile(new URL('../src/assets/terumbu.glb',import.meta.url),new Uint8Array(glb))
console.log(Math.round(glb.byteLength/1024)+' KB')

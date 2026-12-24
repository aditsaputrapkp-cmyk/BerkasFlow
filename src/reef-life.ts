import * as THREE from 'three'

const {sin,cos,PI,atan2,hypot} = Math
const smoothstep = THREE.MathUtils.smoothstep
type Mesh = THREE.Mesh<THREE.BufferGeometry,THREE.Material>
type Point = [number,number,number]

function fishSchools(root:THREE.Object3D,compact:boolean) {
  const template = root.getObjectByName('Fish')!
  const body = template.getObjectByName('FishBody') as Mesh
  const tail = template.getObjectByName('FishTail') as Mesh
  const routes = [
    {center:[-2.4,0.9,-2.5],span:5.9,depth:2.8,speed:0.26,start:0.82,weight:0.98,tint:'#eefff7'},
    {center:[1.8,2.35,-5.5],span:6.8,depth:2.6,speed:-0.19,start:1.08,weight:0.94,tint:'#b8e3ff'},
    {center:[2.65,0.23,-0.8],span:4.6,depth:2.1,speed:0.30,start:1.47,weight:0.83,tint:'#ffe0a2'},
    {center:[-2.5,-0.52,-0.45],span:4.7,depth:2.8,speed:-0.27,start:1.72,weight:1.12,tint:'#c0eddf'},
  ]
  const perSchool = compact?7:16
  const count = routes.length*perSchool
  const bodies = new THREE.InstancedMesh(body.geometry,body.material,count)
  const tails = new THREE.InstancedMesh(tail.geometry,tail.material,count)
  const pose = new THREE.Object3D()
  const tailPose = new THREE.Object3D()
  const tailMatrix = new THREE.Matrix4()
  tailPose.position.copy(tail.position)
  pose.rotation.order = 'YXZ'
  for (const mesh of [bodies,tails]) {
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    root.add(mesh)
  }
  template.removeFromParent()

  const fish = routes.flatMap(route=>Array.from({length:perSchool},(_,order)=>{
    const row = Math.floor(order/4)
    const lane = order%4-1.5
    return {route,lag:row*0.105+(lane+1.5)*0.035,phase:order*2.399,
      lane,vertical:sin(order*1.66)*0.43-lane*0.09,size:route.weight*(0.215+(order%5)*0.036)}
  }))
  fish.forEach(({route,phase},index)=>{
    const tint = new THREE.Color(route.tint).multiplyScalar(0.83+0.14*(0.5+0.5*sin(phase)))
    bodies.setColorAt(index,tint)
    tails.setColorAt(index,tint)
  })

  return (time:number)=>{
    fish.forEach(({route,lag,phase,lane,vertical,size},index)=>{
      const t = time+lag/route.speed
      const tempo = t*0.91+route.start*2.4
      const theta = route.start+t*route.speed+0.09*sin(tempo)
      const turnSpeed = route.speed+0.082*cos(tempo)
      const dx = -route.span*sin(theta)*turnSpeed
      const dz = route.depth*cos(theta)*turnSpeed
      const dy = 0.78*cos(2*theta+route.start)*turnSpeed
      const spacing = 0.24+0.05*sin(tempo)
      const [cx,cy,cz] = route.center
      pose.position.set(
        cx+route.span*cos(theta)+lane*spacing*sin(theta)+0.11*sin(t*1.32+phase),
        cy+0.39*sin(2*theta+route.start)+vertical+0.12*sin(t*1.5+phase),
        cz+route.depth*sin(theta)+lane*spacing*cos(theta),
      )
      const beat = t*(8.8+Math.abs(route.speed)*9)+phase
      pose.rotation.set(0.28*cos(theta)+0.09*sin(beat),atan2(-dz,dx)+sin(beat)*0.085,
        atan2(dy,hypot(dx,dz))+0.055*sin(beat+0.8))
      pose.scale.set(size,size*(1+0.11*sin(phase)),size)
      pose.updateMatrix()
      bodies.setMatrixAt(index,pose.matrix)
      tailPose.rotation.set(0,0.38*sin(beat-0.59)+0.12*sin(beat*2-0.63),0.08*cos(beat))
      tailPose.updateMatrix()
      tails.setMatrixAt(index,tailMatrix.multiplyMatrices(pose.matrix,tailPose.matrix))
    })
    bodies.instanceMatrix.needsUpdate = tails.instanceMatrix.needsUpdate = true
  }
}

function swimPass(animal:THREE.Object3D,points:Point[],period:number,duration:number,phase:number,size:number) {
  const route = new THREE.CatmullRomCurve3(points.map(point=>new THREE.Vector3(...point)))
  const tangent = new THREE.Vector3()
  animal.rotation.order = 'YXZ'
  return (time:number,roll:number,bob:number)=>{
    const age = (time+phase)%period
    const progress = age/duration
    animal.visible = progress<1
    if (!animal.visible) return age
    const cruise = progress-0.037*sin(2*PI*progress)
    route.getPointAt(cruise,animal.position)
    route.getTangentAt(cruise,tangent)
    animal.position.y += bob
    animal.rotation.set(roll,atan2(-tangent.z,tangent.x),atan2(tangent.y,hypot(tangent.x,tangent.z)))
    const presence = smoothstep(progress,0,0.10)*(1-smoothstep(progress,0.89,1))
    animal.scale.setScalar(size*presence)
    return age
  }
}

function jellyMotion(jelly:THREE.Object3D,offset:Point,phase:number) {
  const bell = jelly.getObjectByName('JellyBell')!
  const tentacles = jelly.getObjectByName('JellyTendrils') as Mesh
  tentacles.frustumCulled = false
  const tips = tentacles.geometry.getAttribute('position')
  if (tips instanceof THREE.BufferAttribute) tips.setUsage(THREE.DynamicDrawUsage)
  const rest = Float32Array.from(tips.array)
  const [x,y,z] = offset
  return (time:number)=>{
    const t = time+phase
    const pulse = (0.5+0.5*sin(t*1.65))**2
    jelly.position.set(x+sin(t*0.42)*0.49,y+sin(t*0.62)*0.23+pulse*0.095,z+sin(t*0.32)*0.54)
    jelly.rotation.set(0.14*sin(t*0.58),0.36*sin(t*0.29),0.21*sin(t*0.52))
    bell.scale.set(1.05-pulse*0.16,0.74+pulse*0.17,1.05-pulse*0.16)
    for (let i=0;i<tips.count;i++) {
      const px = rest[i*3], py = rest[i*3+1], pz = rest[i*3+2]
      const reach = -py
      tips.setXYZ(i,px+reach*0.23*sin(t*2.3-reach*7+pz*4),py*(1.02-pulse*0.12),
        pz+reach*0.18*cos(t*1.84-reach*6+px*3))
    }
    tips.needsUpdate = true
  }
}

function octopusMotion(octopus:THREE.Object3D,width:number) {
  const arms = octopus.getObjectByName('OctopusArms') as Mesh
  arms.frustumCulled = false
  const tips = arms.geometry.getAttribute('position')
  if (tips instanceof THREE.BufferAttribute) tips.setUsage(THREE.DynamicDrawUsage)
  const rest = Float32Array.from(tips.array)
  const armVertices = Array.from({length:tips.count},(_,index)=>{
    const x = rest[index*3]
    const z = rest[index*3+2]
    return {x,y:rest[index*3+1],z,reach:smoothstep(hypot(x,z),0.11,0.81),phase:atan2(z,x)}
  })
  return (time:number)=>{
    const jet = (0.5+0.5*sin(time*1.55))**2
    octopus.position.set((3.6+sin(time*0.29)*1.45)*width,-1.0+sin(time*0.58)*0.23+jet*0.14,-0.38+sin(time*0.45)*0.6)
    octopus.rotation.set(0.14+0.17*sin(time*0.47),0.44+0.54*sin(time*0.36),0.17*sin(time*0.62))
    armVertices.forEach(({x,y,z,reach,phase},index)=>{
      const ripple = sin(time*3.6-reach*3.5+phase*1.4)
      const curl = reach*(0.21*ripple-0.12*jet)
      tips.setXYZ(index,x*(1+curl)-z*reach*0.12*cos(time*2.5+phase),
        y+reach*(0.19*ripple+jet*0.16),z*(1+curl)+x*reach*0.12*cos(time*2.5+phase))
    })
    tips.needsUpdate = true
  }
}

export function animateReefLife(scene:THREE.Scene,compact:boolean) {
  const animateFish = fishSchools(scene,compact)
  const turtle = scene.getObjectByName('Turtle')!
  const turtleFins = [turtle.getObjectByName('TurtleFinNear')!,turtle.getObjectByName('TurtleFinFar')!]
  const moveTurtle = swimPass(turtle,[[-14,1.5,-8],[-5,2.15,-6.4],[3,1.43,-4.7],[10,2.2,-7.2],[15,2.7,-12]],
    43,27,12,0.92)
  const whale = scene.getObjectByName('Whale')!
  const whaleTail = whale.getObjectByName('WhaleTail')!
  const moveWhale = swimPass(whale,[[-24,3.75,-21],[-9,3.15,-16],[3,3.24,-13],[15,4.4,-17],[24,5,-20]],
    66,42,17,1.16)
  const manta = scene.getObjectByName('Manta')!
  const mantaFins = [manta.getObjectByName('MantaNearWing')!,manta.getObjectByName('MantaFarWing')!]
  const moveManta = swimPass(manta,[[14,1.7,-9],[6,0.56,-6],[0,-0.12,-4.1],[-5,0.82,-5.7],[-13,1.5,-10]],
    34,25,9,0.87)
  const jelly = scene.getObjectByName('Jelly')!
  const youngJelly = jelly.clone()
  const youngTentacles = youngJelly.getObjectByName('JellyTendrils') as Mesh
  youngTentacles.geometry = youngTentacles.geometry.clone()
  youngJelly.scale.setScalar(0.67)
  scene.add(youngJelly)
  const width = compact?0.57:1
  const moveJelly = jellyMotion(jelly,[1.47*width,0.66,-1.25],0.25)
  const moveYoungJelly = jellyMotion(youngJelly,[-2.85*width,1.91,-4.6],2.3)
  const seahorse = scene.getObjectByName('Seahorse')!
  seahorse.scale.setScalar(0.76)
  const octopus = scene.getObjectByName('Octopus')!
  octopus.scale.setScalar(0.71)
  const moveOctopus = octopusMotion(octopus,width)

  return (time:number)=>{
    animateFish(time)
    const turtleStroke = time*2.05
    moveTurtle(time,0.32+0.22*sin(time*0.66),0.07*sin(turtleStroke-0.8))
    turtleFins[0].rotation.x = 0.1+0.67*sin(turtleStroke)+0.16*sin(turtleStroke*2-0.8)
    turtleFins[1].rotation.x = -0.17-0.64*sin(turtleStroke+0.55)-0.17*sin(turtleStroke*2+0.5)
    turtleFins[0].rotation.y = 0.13*cos(turtleStroke-0.3)
    turtleFins[1].rotation.y = -0.17*cos(turtleStroke+0.3)

    const whaleStroke = time*1.36
    moveWhale(time,-0.15+0.11*sin(time*0.44),0.17*cos(whaleStroke-0.7))
    whaleTail.rotation.z = 0.3*sin(whaleStroke)+0.07*sin(whaleStroke*2)

    const wingStroke = time*2.48+0.48*sin(time*0.76)
    moveManta(time,0.28*sin(time*0.62),0.09*sin(wingStroke-0.4))
    mantaFins[0].rotation.x = 0.61*sin(wingStroke)+0.14*cos(wingStroke*2)
    mantaFins[1].rotation.x = -0.61*sin(wingStroke-0.24)-0.14*cos(wingStroke*2-0.44)

    moveJelly(time)
    moveYoungJelly(time)
    seahorse.position.set((2.65+sin(time*0.41)*0.93)*width,-0.51+sin(time*0.66)*0.49,0.18+sin(time*0.51)*0.46)
    seahorse.rotation.set(0.08*sin(time*0.75),0.61*sin(time*0.55),0.19*sin(time*0.94)+0.05*sin(time*4.8))
    moveOctopus(time)
  }
}

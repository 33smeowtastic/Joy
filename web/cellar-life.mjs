import * as T from 'three'
import {createDynamics} from './dynamics.mjs'

// The native project and the running game share model origins and transforms.
// A pose is [source, x, y, z, angle about Z, scaleX, scaleY, scaleZ, warm?].
const cargo = {barrel:'CargoCask', bottle:'CargoBottle', orange:'LifeOrange',
  cork:'LifeStopper', cup:'LifeMeasure'}

export function lifePoses(sim,put) {
  for(const b of sim.bodies) {
    put(cargo[b.kind],b.x,b.y,b.z,b.roll,b.size,b.size,b.size)
    if(b.kind==='cup') {
      const h=.147*b.size
      put('LifeCider',b.x-h*Math.sin(b.roll),b.y+h*Math.cos(b.roll),b.z,
        sim.liquid*.76-sim.angle*.24,b.size,b.size,b.size,b.warm)
    }
  }
  for(const s of sim.swings) {
    const sin=Math.sin(s.roll),cos=Math.cos(s.roll)
    const x=s.x+s.length*sin,y=s.y-s.length*cos
    const chain=s.length-.265
    const links=Math.max(1,Math.round(chain/.71))
    for(let j=0;j<links;j++) {
      const offset=j*chain/links
      put('LifeLinkage',s.x+offset*sin,s.y-offset*cos,s.z,s.roll,1,chain/links,1)
    }
    put(s.kind==='lamp'?'LifeLamp':'LifeBell',x,y,s.z,s.roll,1,1,1)
    const pivot=s.kind==='lamp'?-.265:.139
    put(s.kind==='lamp'?'LifeTassel':'LifeStriker',x-pivot*sin,y+pivot*cos,s.z,s.roll+s.bob,1,1,1)
  }
}

// The peel moves with the mesh. Fade the pores below pixel size to prevent
// glitter when the camera pulls back. No texture fetch or extra draw call.
function zest(m) {
  m.customProgramCacheKey=()=> 'joy-zest-2'
  m.onBeforeCompile=s=>{
    s.vertexShader='varying vec3 zestP;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nzestP=position/.158;')
    s.fragmentShader='varying vec3 zestP;\n'+s.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      vec3 cell=zestP*9.3+.22*sin(zestP.yzx*21.0+zestP.zxy*13.0);
      float pores=(1.-smoothstep(.042,.365,length(fract(cell)-.5)))
        *(1.-smoothstep(.6,1.32,length(fwidth(cell))));
      float bloom=sin(zestP.x*4.3+zestP.z*4.)*sin(zestP.y*6.3+zestP.x*3.);
      diffuseColor.rgb*=vec3(1.,1.+.24*bloom,.9)*(1.-.36*pores);
      roughnessFactor=clamp(roughnessFactor+.08*bloom+.29*pores,.22,.8);
    `)
  }
}

// The glTF contains one editable master for each assembly. Batch each metal,
// wood or glass submesh across all copies. No shadow-map updates are needed.
function assembly(root,name,count) {
  const source=root.getObjectByName(name)
  if(!source) throw Error('Missing cellar assembly '+name)
  source.visible=false
  // Cull the complete object, never a detached rim, hoop or handle.
  const bounds=new T.Box3()
  const meshes=source.children.filter(child=>child.isMesh).map(child=>{
    if(!child.geometry.boundingBox)child.geometry.computeBoundingBox()
    bounds.union(child.geometry.boundingBox)
    if(child.material.name==='Citrus.Zest')zest(child.material)
    const inst=new T.InstancedMesh(child.geometry,child.material,count)
    inst.name='Motion · '+name+' · '+child.material.name
    inst.frustumCulled=false
    inst.receiveShadow=true
    inst.instanceMatrix.setUsage(T.DynamicDrawUsage)
    root.add(inst)
    return inst
  })
  if(!meshes.length)throw Error('Empty cellar assembly '+name)
  return {meshes,index:0,sphere:bounds.getBoundingSphere(new T.Sphere())}
}

function detailBatch(root,name,geometry,material,count) {
  const m=new T.InstancedMesh(geometry,material,count)
  m.name=name
  m.instanceMatrix.setUsage(T.DynamicDrawUsage)
  m.frustumCulled=false
  root.add(m)
  return m
}

export function createLife(root,sim) {
  const counts=new Map(),models=new Map()
  lifePoses(sim,name=>counts.set(name,(counts.get(name)||0)+1))
  for(const [name,count] of counts) models.set(name,assembly(root,name,count))
  // Ruby wine and honey cider share the same draw and separate menisci.
  const cider=new T.Color(0xef690b),wine=new T.Color(0x9c0722)
  for(const mesh of models.get('LifeCider').meshes)if(mesh.material.name==='Life.Honey'){
    mesh.material=mesh.material.clone()
    mesh.material.color.setRGB(1,1,1)
    mesh.material.emissive.setRGB(.41,.016,.006)
    mesh.setColorAt(0,wine)
    mesh.instanceColor.setUsage(T.DynamicDrawUsage)
  }
  const dummy=new T.Object3D()
  const under=detailBatch(root,'Oak · contact shadows',
    new T.PlaneGeometry(2,2).rotateX(-Math.PI/2),new T.ShaderMaterial({
      transparent:true,depthWrite:false,
      vertexShader:`
        varying vec2 point;
        void main(){
          point=uv*2.-1.;
          gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        varying vec2 point;
        void main(){
          float d=clamp(1.-dot(point,point),0.,1.);
          gl_FragColor=vec4(.021,.004,.003,.62*d*d);
        }`
    }),sim.bodies.length)
  const droplet=new T.SphereGeometry(1,9,6)
  const pools=[0x9d1226,0xff9645].map((color,i)=>detailBatch(root,
    i?'Sparkling cider':'Red must',droplet,new T.MeshStandardMaterial({
      color,emissive:i?0xdf4d0a:0xb60b20,emissiveIntensity:.61,metalness:.42,roughness:.107
    }),136))
  const ripple=detailBatch(root,'First contact · glint',
    new T.RingGeometry(.81,1,16).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({color:0xffc576,transparent:true,opacity:.56,depthWrite:false}),136)
  function matrix(x,y,z,angle,a,b,c) {
    dummy.position.set(x,y,z)
    dummy.rotation.z=angle
    dummy.scale.set(a,b,c)
    dummy.updateMatrix()
    return dummy.matrix
  }
  const frustum=new T.Frustum(),projection=new T.Matrix4(),sphere=new T.Sphere()
  let cull=false
  function write(name,x,y,z,angle,a,b,c,warm) {
    const bin=models.get(name),pose=matrix(x,y,z,angle,a,b,c)
    if(cull&&!frustum.intersectsSphere(sphere.copy(bin.sphere).applyMatrix4(pose)))return
    for(const mesh of bin.meshes){
      mesh.setMatrixAt(bin.index,pose)
      if(mesh.instanceColor)mesh.setColorAt(bin.index,warm?cider:wine)
    }
    bin.index++
  }
  function update(dt,state=sim,camera) {
    // The camera has already been framed. Work in the same room space as
    // the poses, and retain full native order when sampling without a lens.
    cull=!!camera
    if(cull){
      root.updateWorldMatrix(true,false)
      projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(root.matrixWorld)
      frustum.setFromProjectionMatrix(projection)
    }
    for(const bin of models.values())bin.index=0
    lifePoses(state,write)
    for(const bin of models.values())for(const mesh of bin.meshes){
      mesh.count=bin.index
      mesh.visible=bin.index>0
      if(!mesh.visible)continue
      mesh.instanceMatrix.needsUpdate=true
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true
    }
    let idx=0
    for(const b of state.bodies) {
      const k=1-Math.min(.62,b.lift*5)
      under.setMatrixAt(idx++,matrix(b.x,b.deck.y+.006,b.z,0,
        1.89*b.r*k,1,(b.kind==='barrel'?1.53:1.69)*b.r*k))
    }
    under.instanceMatrix.needsUpdate=true
    ripple.count=0
    for(const m of pools)m.count=0
    for(const d of state.spray) {
      const m=pools[+d.warm], age=d.land/.29
      if(age>0) {
        const radius=d.r*(2.7+age)*(1-age)
        m.setMatrixAt(m.count++,matrix(d.x,d.y,d.z,0,radius,.008,radius*.82))
        if(age<.55) {
          const rr=d.r*(1.8+5*age)
          ripple.setMatrixAt(ripple.count++,matrix(d.x,d.y+.002,d.z,0,rr,1,rr))
        }
      } else {
        const l=1+.26*Math.abs(d.vy)
        m.setMatrixAt(m.count++,matrix(d.x,d.y,d.z,-Math.atan2(d.vx,d.vy),d.r,d.r*l,d.r))
      }
    }
    if(ripple.count)ripple.instanceMatrix.needsUpdate=true
    for(const m of pools)if(m.count)m.instanceMatrix.needsUpdate=true
  }
  update(0,sim)
  return update
}

// A 15 s rolling rehearsal for Blender. Sample only mechanical key frames,
// keeping the original unwrapped rotations when a barrel rolls many turns.
export function nativeSamples() {
  const sim=createDynamics({x:-11.1}),frames=[]
  for(let n=0;n<360;n++){
    if(n>0)sim.step(1/24,n<16?{}:{action:true,move:n>=78&&n<182?1:n>=242&&n<337?-1:0})
    if(n%3===0 || n===359) {
      const poses=[]
      lifePoses(sim,(...p)=>poses.push(p))
      frames.push([n+1,poses])
    }
  }
  return frames
}

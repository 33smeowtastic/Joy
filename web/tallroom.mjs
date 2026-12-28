import {Box3,Frustum,Matrix4,Vector3,InstancedMesh,Object3D,SphereGeometry,LatheGeometry,Mesh,MeshStandardMaterial,Vector2} from 'three'

const {abs,sin,cos,tan,hypot,exp,min,max}=Math

// The lower race is on the fixed keel. Superimpose a long wake from the
// emerging paddles and shorter ripples from the second discharge. Distances,
// falloff and spatial derivatives need computing only once per vertex.
function race(geometry){
  const {position:p,normal:n}=geometry.attributes
  function source(x,z,k,a,d){
    const r=hypot(x,z,.02)
    return {x:x/r,z:z/r,k,d,phase:r*k,amp:a*exp(-d*r)}
  }
  const points=Array.from({length:p.count},(_,i)=>{
    const x=p.getX(i),z=p.getZ(i)
    return [source(x+.604,z-3.936,3.18,.067,.314),source(x-6.664,z-4.44,3.872,.053,.394),
      source(x+5.934,z-3.936,2.765,.076,.253)]
  })
  return t=>{
    for(let i=0;i<points.length;i++){
      const [a,b,c]=points[i],u=a.phase-t*5.488,v=b.phase-t*4.373,w=c.phase-t*5.488+.551
      const r=sin(u),s=sin(v),l=sin(w)
      const da=a.amp*(a.k*cos(u)-a.d*r),db=b.amp*(b.k*cos(v)-b.d*s),dc=c.amp*(c.k*cos(w)-c.d*l)
      const nx=-a.x*da-b.x*db-c.x*dc,nz=-a.z*da-b.z*db-c.z*dc
      const f=1/Math.sqrt(1+nx*nx+nz*nz)
      p.setY(i,a.amp*r+b.amp*s+c.amp*l)
      n.setXYZ(i,nx*f,f,nz*f)
    }
    p.needsUpdate=n.needsUpdate=true
  }
}

// Only the flat cap and its outer edge move. The upper and lower limits of
// the tilt lie on the parallel part of the glass, clear of the curved neck.
function fill(geometry){
  const p=geometry.attributes.position,edge=[]
  for(let i=0;i<p.count;i++){
    if(abs(p.getY(i))<.002)edge.push([i,p.getX(i),p.getZ(i)])
  }
  return (bank,phase)=>{
    for(const [i,x,z] of edge)p.setY(i,bank*x+phase*z)
    p.needsUpdate=true
    geometry.computeVertexNormals()
  }
}

function discharge(geometry){
  const p=geometry.attributes.position
  const points=Array.from({length:p.count},(_,i)=>{
    const x=p.getX(i),z=p.getZ(i)
    const dist=(x>3?-11.962:-7.837)-p.getY(i)
    return {x,z,d:dist,amp:.016*dist*dist}
  })
  return t=>{
    for(let i=0;i<p.count;i++){
      const {x,z,d,amp}=points[i]
      p.setX(i,x+amp*sin(t*6.73-3.62*d))
      p.setZ(i,z+amp*.63*cos(t*7.17-2.8*d))
    }
    p.needsUpdate=true
  }
}

// The paddle pitches by 2π/16. Its front lip leaves the wine at x≈−5.78.
// Derive launch times from the actual wheel angle and impart each stave's
// tangential velocity. Recycle a single small mesh buffer for all releases.
function wetEdge(pit,material){
  const spin=.343,pitch=Math.PI/8,period=pitch/spin
  const seeds=[]
  for(let j=0;j<13;j++){
    const angle=-2.509-.493*(j/12)**1.4
    const x=3.468*cos(angle),y=3.468*sin(angle)
    const z=.493*sin(2.84*j+1.34)
    seeds.push({delay:(-.098-angle)/spin,x:x-3.18,y:y-11.28,z:z+2.65,
      vx:spin*y-.109,vy:-spin*x*.83,vz:z*.51,r:.039+.026*cos(j*.61)**2})
  }
  for(let j=0;j<8;j++){
    const a=j*2.39
    seeds.push({delay:(-.098+.731)/spin+.042*j,x:-.603,y:-13.553,z:2.65,
      vx:1.33*cos(a),vy:1.38+.536*cos(2.71*j),vz:1.83*sin(a),r:.052-.016*cos(a)})
  }
  const drops=new InstancedMesh(new SphereGeometry(1,7,4),material,seeds.length)
  drops.name='Tailrace drops'
  drops.frustumCulled=false
  drops.count=0
  drops.renderOrder=2
  const pose=new Object3D()
  pit.add(drops)
  return (t,reduced)=>{
    drops.visible=!reduced
    if(reduced)return
    let count=0
    for(const d of seeds){
      const u=(t-d.delay+8*period)%period
      const y=d.y+d.vy*u-4.905*u*u
      if(y< -13.605)continue
      const h=d.r*(1+.17*abs(d.vy-9.81*u))
      pose.position.set(d.x+d.vx*u,y,d.z+d.vz*u)
      pose.scale.set(d.r,h,d.r)
      pose.rotation.z=Math.atan2(-d.vx,d.vy-9.81*u)
      pose.updateMatrix()
      drops.setMatrixAt(count++,pose.matrix)
    }
    drops.count=count
    drops.instanceMatrix.needsUpdate=true
  }
}

// A rail less than one pixel thick scintillates as the camera retreats.
// Combine the mouldings into three rolled lips in the full-height view.
// Near the galleries the original fixings and radial ribs remain intact.
function soffit(root){
  const detail=root.getObjectByName('Crown_•_soffit')
  if(!detail)return ()=>{}
  const profile=[]
  for(const [radius,depth] of [[12.36,.176],[15.038,.207],[17.528,.238]]){
    for(const [x,y] of [[-1,.54],[-1,-.2],[-.71,-.8],[-.47,-1],[.62,-1],[.96,-.46],[1,.52]]){
      profile.push(new Vector2(radius+x*depth,13.603+depth*y))
    }
  }
  const bronze=new MeshStandardMaterial({color:0x612b1a,metalness:.61,roughness:.48})
  const apron=new Mesh(new LatheGeometry(profile,112,-Math.PI*.5-.014,Math.PI+.028),bronze)
  apron.position.z=-1
  apron.name='Crown • distant turned fascia'
  apron.visible=false
  detail.parent.add(apron)
  return camera=>{
    const z=camera.position.z
    const far=apron.visible?z>53:z>56
    apron.visible=far;detail.visible=!far
  }
}

export function createTallRoom(root){
  const get=name=>{
    const obj=root.getObjectByName(name)
    if(!obj)throw Error('Missing cellar component '+name)
    return obj
  }
  const eave=soffit(root)
  const crown=get('TallCrown'),pit=get('TallCellar'),wheel=get('TallWheel')
  const manifold=root.getObjectByName('TallManifold')
  if(manifold)manifold.traverse(o=>{if(o.isMesh)o.castShadow=false})
  // These assemblies are outside the one-shot, playable-room shadow map.
  for(const block of [crown,pit])block.traverse(o=>{if(o.isMesh)o.castShadow=false})
  const shape=name=>get(name).getObjectByProperty('isMesh',true).geometry
  const left=fill(shape('TallAmber')),right=fill(shape('TallClaret'))
  const ripple=race(shape('TallRace'))
  const stream=pit.children.find(o=>o.material?.name==='Ferment.Run')
  const fall=discharge(stream.geometry),droplets=wetEdge(pit,stream.material)
  const manifoldBox=new Box3(new Vector3(-13,-6.8,-4.6),new Vector3(13,-2.35,4.4))
  const crownBox=new Box3(new Vector3(-17,13.25,-18),new Vector3(17,41,7.5))
  const pitBox=new Box3(new Vector3(-17,-32,-18),new Vector3(17,-5.4,12))
  const frustum=new Frustum(),clip=new Matrix4(),local=new Matrix4()
  function seen(obj,box){
    obj.updateWorldMatrix(true,false)
    local.multiplyMatrices(clip,obj.matrixWorld)
    return frustum.setFromProjectionMatrix(local).intersectsBox(box)
  }
  let clock=0,roll=0,rate=0,last=-1,lastRoll=1,still=false
  return function update(dt,sim,camera){
    const showingCrown=crown.visible,showingPit=pit.visible
    if(camera){
      eave(camera)
      camera.updateWorldMatrix(true,false)
      clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
      crown.visible=seen(crown,crownBox)
      pit.visible=seen(pit,pitBox)
      if(manifold)manifold.visible=seen(manifold,manifoldBox)
    }
    if(!sim.reduced)clock+=dt
    if(sim.reduced){roll=-sim.angle;rate=0}
    else for(let d=min(.1,dt);d>0;){
      const h=min(d,1/72)
      rate+=h*(29*(-sim.angle-roll)-4.6*rate-1.1*sim.omega)
      roll+=h*rate
      d-=h
    }
    if(pit.visible)wheel.rotation.z=-(clock*.343)%(2*Math.PI)
    const resume=showingCrown!==crown.visible||showingPit!==pit.visible||still!==sim.reduced
    if(!resume&&clock-last<1/24&&(!sim.reduced||abs(roll-lastRoll)<.001))return
    last=clock;lastRoll=roll;still=sim.reduced
    if(pit.visible){ripple(clock);fall(clock);droplets(clock,sim.reduced)}
    if(crown.visible){
      const bank=max(-.19,min(.19,tan(roll)))
      left(bank,.013*sin(1.617*clock))
      right(bank,.017*sin(1.944*clock))
    }
  }
}

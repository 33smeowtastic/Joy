import * as T from 'three'
import {confine} from './vessel.mjs'

const {sin,cos,hypot,min,max,exp,PI}=Math
const {clamp,smoothstep,lerp}=T.MathUtils
const decay=(rate,dt)=>1-exp(-rate*dt)

// The eight hulls share one Blender batch per finish. Curl each around its
// woody root, carrying the seeds, the inlaid wires and their normals with it.
// Only one pose is uploaded, never the live vertex array.
function hinge(mesh){
  const g=mesh.geometry
  const p=g.getAttribute('position'),n=g.getAttribute('normal')
  if(!p||!n)return false
  const dp=new T.BufferAttribute(new Float32Array(3*p.count),3)
  const dn=new T.BufferAttribute(new Float32Array(3*p.count),3)
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),r=hypot(x,y)
    if(r<=.119)continue
    const a=Math.atan2(y,x)
    // Blend the hinges at their roots, where two adjacent hulls meet.
    const axis=a-.121*sin(8*a),u=cos(axis),v=sin(axis)
    const bend=smoothstep(r,.119,.219)*(.494+.044*cos(3*axis))
    const s=sin(bend),c=cos(bend)-1
    const d=x*u+y*v-.115,dr=d*c-z*s
    const radial=n.getX(i)*u+n.getY(i)*v,nz=n.getZ(i),nr=radial*c-nz*s
    dp.setXYZ(i,dr*u,dr*v,d*s+z*c)
    dn.setXYZ(i,nr*u,nr*v,radial*s+nz*c)
  }
  g.morphAttributes.position=[dp]
  g.morphAttributes.normal=[dn]
  g.morphTargetsRelative=true
  mesh.updateMorphTargets()
  return true
}

// A short trail left in the liquid, not attached to the rotating seed.
// Interpolate emissions in distance so sparse frames do not leave gaps.
function wake(root){
  const capacity=12
  const foam=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      varying vec3 n,v;
      void main(){
        vec4 q=modelViewMatrix*instanceMatrix*vec4(position,1.);
        n=normalMatrix*position;v=-q.xyz;
        gl_Position=projectionMatrix*q;
      }`,
    fragmentShader:`
      varying vec3 n,v;
      void main(){
        vec3 N=normalize(n),V=normalize(v);
        float rim=pow(max(0.,1.-dot(N,V)),1.45);
        float sun=pow(max(dot(reflect(-V,N),normalize(vec3(-.53,.81,.35))),0.),19.);
        vec3 c=vec3(1.12,.165,.048)+vec3(.98,.64,.41)*rim+vec3(2.3,1.99,1.49)*sun;
        gl_FragColor=vec4(c,.13+.79*rim+.66*sun);
      }`
  }),capacity)
  foam.name='AniseWake'
  foam.frustumCulled=false
  foam.instanceMatrix.setUsage(T.DynamicDrawUsage)
  root.add(foam)
  const drops=Array.from({length:capacity},()=>({at:new T.Vector3(),age:1}))
  const last=new T.Vector3(),dummy=new T.Object3D()
  let cursor=0,residue=0,charging=false
  function reset(pos){
    for(const d of drops)d.age=1
    foam.count=cursor=residue=0
    charging=foam.visible=false
    last.copy(pos)
  }
  function step(dt,pos,rush,quiet){
    if(quiet){if(charging||foam.visible)reset(pos);else last.copy(pos);return}
    const length=last.distanceTo(pos)
    if(charging&&length>0&&length<1.25){
      const stride=.148
      for(let i=stride-residue;i<=length;i+=stride){
        const d=drops[cursor++%capacity]
        d.at.lerpVectors(last,pos,i/length)
        d.age=-dt*i/length
      }
      residue=(length+residue)%stride
    }else residue=0
    charging=rush
    last.copy(pos)
    foam.count=0
    for(let i=0;i<capacity;i++){
      const d=drops[i]
      d.age+=dt
      const k=d.age/.49
      if(k>=1)continue
      dummy.position.copy(d.at)
      dummy.position.x+=.108*k*sin(i*2.4)
      dummy.position.y+=k*(.24+.148*cos(i*2.4))
      dummy.position.z+=k*.16*sin(i*1.65)
      dummy.scale.setScalar((.038+.012*sin(i*2.4))*(1-k*k))
      dummy.updateMatrix()
      foam.setMatrixAt(foam.count++,dummy.matrix)
    }
    foam.visible=foam.count>0
    if(foam.visible)foam.instanceMatrix.needsUpdate=true
  }
  return {reset,step}
}

export function createAnise(root){
  const star=root.getObjectByName('Drift13')
  if(!star)throw Error('Missing star anise in the cuvée')
  const origin=star.position.clone()
  const parts=new Map(),joints=[]
  star.traverse(o=>{if(o.isMesh)parts.set(o.material.name,o)})
  const pupil=parts.get('Anise.Pupil')
  const rind=parts.get('Anise.Rind')?.material,lip=parts.get('Anise.Pith')?.material
  let eye=parts.get('Anise.Ember')?.material
  if(eye){
    for(const [name,mesh] of parts){
      if((name.startsWith('Anise.')&&mesh!==pupil||name==='Cuvee.Gold')&&hinge(mesh))joints.push(mesh)
    }
  }else{
    // A cached cellar may still have the earlier shared spice material.
    const resin=parts.get('Cuvee.Gold')
    if(resin)eye=resin.material=resin.material.clone()
  }
  const trail=wake(root)
  const honey=new T.Color(0xffac3e),hot=new T.Color(0xff220f),tame=new T.Color(0xffdc86)
  const bark=rind?.emissive.clone(),cut=lip?.emissive.clone()
  const direction=new T.Vector3(),inv=new T.Quaternion()
  let ending=0,spin=0,flex=0,heat=0
  function reset(){
    ending=spin=flex=heat=0
    star.position.copy(origin)
    star.rotation.set(.09,-.08,0)
    star.scale.setScalar(1)
    for(const mesh of joints)mesh.morphTargetInfluences[0]=0
    if(pupil){pupil.position.set(0,0,0);pupil.scale.setScalar(1)}
    if(eye){eye.emissive.copy(honey);eye.emissiveIntensity=.91}
    if(rind){rind.emissive.copy(bark);rind.emissiveIntensity=.066}
    if(lip){lip.emissive.copy(cut);lip.emissiveIntensity=.082}
    trail.reset(origin)
  }
  function update(dt,t,p,game,quiet=false,turn=0){
    dt=clamp(dt,0,.1)
    const e=game.enemy,phase=e.phase
    const won=game.status==='won',lost=game.status==='lost'
    const warn=phase==='warn',rush=phase==='rush',chase=phase==='chase'
    const q=e.duration?clamp(e.phaseTime/e.duration,0,1):0
    if(won||lost)ending+=dt
    const settled=smoothstep(ending,0,.94)
    if(won){
      // Keep the same animal in view as it tucks in behind the swimmer.
      // Cap catch-up after a distant win and avoid slipping through the hull.
      direction.set(p.x-(p.face||1)*.86+(quiet?0:.12*cos(t)),p.y+.61+(quiet?0:.14*sin(t*1.73)),p.z-.48)
      confine(direction,turn,.3)
      direction.sub(star.position)
      const k=decay(6.5,dt)*smoothstep(ending,0,.31)
      star.position.addScaledVector(direction,min(k,dt*6.1/max(.001,direction.length())))
    }else{
      star.position.copy(e)
      if(lost)star.position.y=min(3.55,e.y+settled*.34)
    }
    if(won||lost)confine(star.position,turn,won?.3:.47)
    star.scale.setScalar(1-settled*(won?.47:.12))
    const charge=warn?.37+.63*smoothstep(q,0,.85):rush?1:0
    heat=lerp(heat,charge,decay(charge>heat?18:7.4,dt))
    // A single intake and release rather than a flashing warning.
    const close=warn?.22+.78*smoothstep(q,0,.88):lost?.63:chase?.21:.096
    const breath=quiet||warn||rush||lost?0:.057*sin(2.72*t)
    flex=lerp(flex,close+breath,decay(rush?22:9,dt))
    for(const m of joints)m.morphTargetInfluences[0]=flex*(quiet?.53:1)
    const speed=quiet?0:rush?3.48:warn?-.42:chase?.85:won?.47:lost?.08:.29
    spin=lerp(spin,speed,decay(8,dt))
    const soft=decay(6.2,dt)
    const pitch=quiet?.09:clamp(.13+.13*sin(1.14*t)-e.vy*.061,-.37,.44)
    const yaw=quiet?-.08:clamp(.17*cos(.81*t)+e.vx*.072,-.44,.44)
    star.rotation.set(lerp(star.rotation.x,pitch,soft),lerp(star.rotation.y,yaw,soft),
      (star.rotation.z+spin*dt)%(2*PI))
    if(eye){
      eye.emissive.lerpColors(honey,hot,heat)
      if(won)eye.emissive.lerp(tame,settled)
      eye.emissiveIntensity=.91+3.1*heat+(won?1.26:lost?-.81:0)*settled
    }
    if(rind){rind.emissive.lerpColors(bark,hot,.56*heat);rind.emissiveIntensity=.066+.26*heat}
    if(lip){lip.emissive.lerpColors(cut,hot,heat);lip.emissiveIntensity=.082+.96*heat}
    if(pupil){
      direction.copy(p).sub(star.position).normalize().applyQuaternion(inv.copy(star.quaternion).invert())
      pupil.position.set(direction.x*.014,direction.y*.011,-.001)
      const blink=!quiet&&phase==='recover'?sin(PI*min(q*4.8,1)):0
      pupil.scale.set(1-.42*heat+(won?.28*settled:0),1-.86*blink-(won?.23*settled:0),1)
    }
    trail.step(dt,star.position,rush,quiet)
  }
  reset()
  return {reset,update}
}

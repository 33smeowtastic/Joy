import {strokeFrom} from './breakwater.mjs'
import {createCrown,airborneDrops,pressurePulse} from './splash-crown.mjs'
import * as T from 'three'
import {insidePoint,leaving} from './membrane.mjs'
import {confine} from './vessel.mjs'
import {vintageWave} from './vintage-wave.mjs'
const {lerp,clamp,smootherstep:smooth,smoothstep:ease}=T.MathUtils
const {sin,cos,exp,abs,min,max,PI}=Math

// A single hanging drop stretches, releases under gravity, breaks the liquid
// surface, and drives the meniscus deformation in the coupe.
export function perlage(scene,coupe,signal){
  const drop=new T.Mesh(new T.SphereGeometry(1,24,16),new T.MeshStandardMaterial({
    color:0xf83f24,emissive:0xff8c28,emissiveIntensity:.43,metalness:.42,roughness:.09
  }))
  drop.name='Meniscus • drop'
  const ripples=new T.InstancedMesh(new T.SphereGeometry(1,12,8),new T.MeshStandardMaterial({
    color:0xffc74b,emissive:0xff952b,emissiveIntensity:.73,metalness:.33,roughness:.12
  }),12)
  const dots=new T.Object3D()
  ripples.frustumCulled=false
  scene.add(drop,ripples)
  let clock=0,fallen=false,impactTime=-1
  return (dt,sim,wet)=>{
    clock+=dt*(sim.reduced?.45:1)
    const t=clock%2.72
    if(t<1.7)fallen=false
    const f=max(0,t-1.72),d=min(1,t/1.7)
    const y=4.261-.056*d-4.905*f*f
    const h=coupe.surface()
    drop.visible=y>h
    drop.scale.set(.063*d,.076*d*(1+.53*sin(PI*d)+f),.063*d)
    drop.position.set(-sim.angle*4.905*f*f,y,-1)
    if(!fallen&&y<=h){fallen=true;impactTime=clock;coupe.impact(.73);if(!wet)signal('drip',.52,{x:0,y:h,z:-1})}
    const u=clock-impactTime
    ripples.count=0
    if(u<.46)for(let i=0;i<12;i++){
      const a=i*2.4,r=u*(.42+.068*i),y=(1.41+.58*sin(i))*u-4.905*u*u
      if(y<-.01)continue
      dots.position.set(r*cos(a),h+y,-1+r*sin(a))
      dots.scale.set(.014,.021,.014).multiplyScalar(min(1,3-6*u))
      dots.updateMatrix()
      ripples.setMatrixAt(ripples.count++,dots.matrix)
    }
    ripples.instanceMatrix.needsUpdate=true
  }
}

// Champagne jets rise out of the floor fittings. The next burst follows
// the actual jump axis, shedding drops under gravity as it loses pressure.
function fountain(scene,layer){
  const pulse=pressurePulse(layer),stream=airborneDrops(36)
  stream.name='Coupe • fountain spray'
  stream.frustumCulled=false
  stream.visible=false
  stream.renderOrder=5
  layer.add(stream)
  // A stretched specular rim, two lamp reflections and a tinted meniscus.
  // The nozzle spray remains transparent against the seats and other glass.
  const drops=new T.InstancedMesh(new T.SphereGeometry(1,16,11),new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`varying vec3 v,n;
      void main(){
        vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);
        v=-p.xyz;n=normalMatrix*normal;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`varying vec3 v,n;
      void main(){
        vec3 u=normalize(n),r=reflect(-normalize(v),u);
        float rim=pow(1.-clamp(dot(normalize(v),u),0.,1.),1.51);
        float key=pow(max(0.,dot(r,normalize(vec3(-.61,.71,-.21)))),9.);
        float bounce=pow(max(0.,dot(r,normalize(vec3(.17,-.73,.48)))),8.);
        float belt=pow(max(0.,1.-abs(r.y-.17)),13.)*max(.0,r.x);
        float a=.12+.58*rim+.73*key+.56*bounce+.31*belt;
        vec3 col=vec3(.41,.049,.017)+vec3(1.37,.76,.33)*(rim+bounce+belt)+vec3(2.67,1.96,.98)*key;
        gl_FragColor=vec4(col,min(.95,a));
      }`
  }),56)
  drops.frustumCulled=false;drops.renderOrder=5;scene.add(drops)
  const tmp=new T.Object3D(),sparks=[]
  const dot=(x,y,z,r,h)=>{
    if(r<=0||drops.count>=56)return
    tmp.position.set(x,y,z);tmp.scale.set(r,h,r);tmp.updateMatrix()
    drops.setMatrixAt(drops.count++,tmp.matrix)
  }
  function burst(p,n){
    // One short pressure pulse. The fastest beads part under the boots
    // and separate from the slower, spreading effervescence. They travel
    // on their own trajectories in the clear space in front of the vat.
    sparks.length=0
    pulse.fire(p,n<20)
    for(let i=0;i<n;i++){
      const a=i*2.399963,u=(i+.41)/n,scatter=(i*11%23)/23
      const lateral=.18+1.23*u+.23*scatter
      sparks.push({x:p.x+.074*cos(a),y:max(.04,p.y-.27),z:3.532+.072*sin(a),t:0,
        vx:cos(a)*lateral-.73*p.x+.086*p.vx,
        vy:21.18-.23-6.94*u**1.17-1.36*scatter,
        vz:-.18+.19*sin(a)*(.38+u),r:.009+.033*(1-u)*(.22+.93*scatter),
        life:.76+.318*(1-u)+.085*scatter})
    }
  }
  function step(dt,sim){
    drops.count=0
    const t=sim.time
    for(let i=0;i<26;i++){
      const u=(.049*i+t*(sim.reduced?.34:.85))%1
      const nozzle=(i%13-6)*.258,x=nozzle+.076*u*sin(t*2.4+i)
      const a=sin(PI*u)
      dot(x,.038+u*(.44+.29*sin(i*4.9)),3.254+.227*nozzle*nozzle/2.4+.063*u*cos(i*2.4),a*.024,a*.029)
    }
    // Two feed pipes terminate in the five bright apertures on each wing.
    // A short pressure pulse follows the approaching feet along the inlay.
    const player=sim.player
    for(const side of [-1,1]){
      const near=1-ease(abs(player.x-side*2.58)+.3*abs(player.y),.25,1.79)
      for(let j=0;j<5;j++){
        const nozzle=side*(2.15+j*.219),z=3.438+.016*(j-2)**2
        const crest=.13+.72*near+.15*sin(4*t-j*.65)
        const height=.14+crest*(.63+.18*cos(j-2))
        for(let n=0;n<3;n++){
          const u=(n/3+j*.063+t*(sim.reduced?.48:1.16))%1
          const puff=(.6+.4*cos(6.283*u))*u
          const r=(.021+.010*near)*sin(PI*u)**.57
          dot(nozzle-side*.073*puff,.024+height*u,z+.048*u*sin(t*3+j),r,1.35*r)
        }
      }
    }
    pulse.tick(dt)
    stream.count=0
    for(let i=sparks.length;i--;){
      const b=sparks[i]
      if((b.t+=dt)>=b.life||b.y<0){sparks.splice(i,1);continue}
      b.x+=b.vx*dt;b.y+=(b.vy-10.1*dt)*dt;b.z+=b.vz*dt;b.vy-=20.2*dt
      const r=b.r*ease(b.life-b.t,0,.271)
      tmp.position.set(b.x,b.y,b.z)
      tmp.scale.set(r,r*(1+.078*abs(b.vy)),r)
      tmp.rotation.z=-Math.atan2(b.vx,Math.max(2,b.vy))
      tmp.updateMatrix()
      stream.setMatrixAt(stream.count++,tmp.matrix)
    }
    tmp.rotation.z=0
    stream.visible=stream.count>0
    if(stream.visible)stream.instanceMatrix.needsUpdate=true
    drops.instanceMatrix.needsUpdate=true
  }
  return {burst,step}
}

export function createCrossing({scene,camera,sim,actors,view,dive,rig,coupe,signal}){
  const p=sim.player,q=dive.player
  const crownLayer=new T.Scene(),spray=fountain(scene,crownLayer)
  const swim=new T.Vector3(),from=new T.Vector3(),turn=new T.Quaternion()
  let age=9,wet=false,edge='',edgeTime=0,loss=0,result='',until=0
  let fromZoom=0,fromFov=0,blocked=false,air=false,spin=0
  let stroke=null,breach=null,moveDuration=1,gesture=.68,rescue=null,waitUp=false,heldAtTop=0
  const impact={p:new T.Vector3(),n:new T.Vector3(),age:10,quiet:false,release:false,
    wave:new T.Vector4(0,0,10,0),force:0}
  const crown=createCrown(scene,crownLayer)
  const lastEye=new T.Vector3(),lastTurn=new T.Quaternion()
  let lastField=37
  const upward=new T.Vector3(0,1,0)
  const delay=.265
  const calm=()=>view.calm||sim.reduced
  sim.membrane.setWave((x,z)=>vintageWave(x,z,sim.time,impact.wave,calm()?.35:1,sim.slosh))
  function input(raw){
    if(!raw.jump&&!raw.boost)blocked=false
    sim.allowWine=!view.aim&&!view.pendingShot
    view.routing=!!sim.route||wet
    if(wet){
      lastEye.copy(camera.position)
      lastTurn.copy(camera.quaternion)
      lastField=camera.fov
      return {}
    }
    if(blocked)return {...raw,jump:false}
    return raw
  }
  function strike(at,n,velocity,exit){
    impact.p.copy(at);impact.n.copy(n)
    impact.age=0;impact.quiet=calm();impact.release=exit
    impact.force=exit?-.72:clamp(abs(velocity.vy)/9,.55,1.14)
    impact.wave.set(at.x,at.z+1,0,impact.force)
    const vz=velocity.vz??-n.z*Math.max(3,Math.hypot(velocity.vx,velocity.vy))
    crown.strike(impact.p,n,{x:velocity.vx,y:velocity.vy,z:vz},impact.quiet,exit)
  }
  function diveIn(contact,raw){
    const point=insidePoint(contact,contact.route)
    const n=contact.normal??sim.membrane.normalAt(contact,sim.liquid)
    const foot=actors.cat?.parent?actors.cat.position:contact
    stroke=strokeFrom(contact,n,point,foot,calm())
    breach=rescue=null
    waitUp=raw.lift>.32;heldAtTop=0
    strike(stroke.wet,n,contact,false)
    arm=1;armSpeed=brake=0
    from.subVectors(camera.position,stroke.from)
    carry=stroke.calm?0:clamp((from.y+.38)*.33,.86,1.52)*(.74+.26*impact.force)
    turn.copy(camera.quaternion)
    fromFov=camera.fov;fromZoom=view.goal
    view.wide=false;view.aim=false
    blocked=!!(raw.jump||raw.boost)
    view.goal=view.zoom=0
    gesture=stroke.duration
    moveDuration=stroke.finish
    wet=true;air=false;age=edgeTime=loss=0;edge=result=''
    dive.enter(point,spin,stroke,sim.liquid,sim.time)
    swim.set(q.x,q.y,q.z)
    signal('immerse',.87)
  }
  function beginExit(direction,defeat){
    const point=sim.membrane.release(q,direction,sim.liquid,defeat)
    breach={age:0,duration:calm()?.49:defeat?.86:.84,direction,point,defeat,
      normal:sim.membrane.normalAt(point,sim.liquid)}
  }
  function exitThrough(raw){
    const {point,normal:n,defeat}=breach
    // At the actual seam K is exactly 1. The swim arm transports the
    // camera back to the hall without changing the pose or focal length.
    from.subVectors(camera.position,q)
    turn.copy(camera.quaternion);fromFov=camera.fov
    const won=dive.game.status==='won'
    dive.exit({release:true,duration:calm()?.21:.29})
    sim.surface(point)
    wet=false;edge='';edgeTime=age=0;air=true
    blocked=!!(raw.boost||raw.jump)
    result=defeat?'lost':won?'won':''
    until=sim.time+(defeat?4.1:2.82)
    gesture=calm()?.24:.367
    moveDuration=calm()?.41:.56
    view.wide=false;view.returning=true
    view.goal=fromZoom;view.zoom=0
    actors.update(0,{...p,angle:sim.angle,time:sim.time})
    strike({x:point.x,y:point.y+.406,z:point.z},n,point,true)
    signal('surface',.94)
    breach=stroke=null
  }
  function swimFrame(dt){
    const portrait=camera.aspect<.85
    const wide=max(view.scope,ease(-view.zoom,.44,1.62))
    // Do not chase each small buoyant correction. The first real stroke
    // restores the travelling lens continuously as the swimmer accelerates.
    const float=calm()||breach||rescue?0:ease(age,1.24,1.89)*(1-ease(Math.hypot(q.vx,q.vy,q.vz),.17,.62))
    const k=1-exp(-dt*(calm()?6.9:lerp(8.4,1.16,float)))
    // Follow the swimmer immediately, even on a stationary, vertical
    // entry. Only a deliberate wheel, pinch or overview asks for the room.
    const tracking=(portrait?max(7.98,3.47/camera.aspect):7.04)*exp(-clamp(view.zoom,-.49,.58))
    const dist=lerp(tracking,portrait?min(41,14.8/camera.aspect):18.4,wide)
    // Read the catch before leading a deliberate swimming stroke.
    const lead=calm()?0:(portrait?.152:.183)*smooth(age,.4,1.38)*(1-float)
    const x=q.x*lerp(portrait?.972:.929,.37,wide)+lead*q.vx
    // Keep the ears clear of the hunt line on short landscape displays.
    const headroom=portrait?0:.657*(1-ease(view.height??720,305,526))
    const y=lerp(q.y*.917-(portrait?.227:.126)+headroom,-.28,wide)+lead*q.vy
    swim.x=lerp(swim.x,x,k);swim.y=lerp(swim.y,y,k);swim.z=lerp(swim.z,q.z*.61,k)
    const limit=lerp(.106,.177,wide)*dist
    swim.x=clamp(swim.x,q.x-limit*camera.aspect,q.x+limit*camera.aspect)
    swim.y=clamp(swim.y,q.y-limit,q.y+limit)
    camera.fov=37;camera.near=.08;camera.far=95
    camera.up.set(0,1,0)
    const rise=breach?smooth(breach.age/breach.duration,.25,.99)*(1-wide):0
    camera.position.set(swim.x,swim.y-.38+rise*(calm()?.72:2.05),swim.z+dist)
    camera.lookAt(swim.x,swim.y,swim.z)
  }
  // The crane meets resistance as the lens enters the liquid. A damped
  // follower of the dry-to-wet arm keeps travelling when the body begins
  // to float. It affects neither the expanding glass nor the input clock.
  let arm=1,armSpeed=0,carry=0,brake=0
  function driftLens(dt,f){
    if(!carry||age>=4.8||brake>=.5)return
    // Tighten the spring under steering without discarding its velocity.
    // A comfort toggle can also arrive on the fastest frame of the dip.
    const drive=q.glide?0:ease(age,.25,.85)*ease(Math.hypot(q.vx,q.vy,q.vz),.64,2)
    const rate=3.3+2.9*drive,drag=3.3+9.1*drive
    if(brake||calm()||breach||rescue)brake+=dt
    const n=max(1,Math.ceil(dt*120)),h=dt/n
    for(let i=0;i<n;i++){
      const goal=1-smooth(age-(n-i-1)*h,0,moveDuration)
      armSpeed+=h*(rate*rate*(goal-arm)-drag*armSpeed)
      arm+=h*armSpeed
    }
    const wide=max(view.scope,ease(-view.zoom,.44,1.62))
    const distance=camera.position.z-q.z
    const room=clamp(distance/7.1,.43,1)*(1-wide)
    const lag=(arm-f)*carry*room*smooth(age,.18,.93)*(1-smooth(age,3.4,4.8))*(1-smooth(brake,0,.5))
    // The point of interest catches up before the eye. This produces
    // parallax across the suspended keepsakes without rolling the horizon.
    const space=lerp(.24,1,ease(view.height??720,300,490))
    const lift=lag*space
    camera.position.y+=lift
    camera.position.z+=.31*lag
    camera.rotateX(-Math.atan2(.57*lift,max(distance,2)))
  }
  const start=new T.Vector3()
  function align(dt){
    const f=1-smooth(age,0,moveDuration)
    if(f>0){
      // Retain the take-off attitude while the body passes through, then
      // lower the eye with the swim arm. Never jump to the far side of
      // the free surface, even when entering feet first.
      start.set(wet?q.x:p.x,wet?q.y:p.y+.400,wet?q.z:p.z).add(from)
      // Give the chest a short head start below the surface. The first
      // wet sample retains the exact landing transform, on either lens.
      if(wet)start.y+=clamp(stroke.origin.y-q.y,-.32,.94)*.232*ease(age,.048,.32)*(calm()?.34:1)
      camera.position.lerp(start,f)
      camera.quaternion.slerp(turn,f)
      camera.fov=lerp(camera.fov,fromFov,f)
      view.focus=lerp(view.focus,from.length(),f)
    }
    if(wet&&age<1.97){
      const slip=clamp(stroke.origin.x-q.x,-.41,.41)*ease(age,.06,.4)*(1-smooth(age,.88,1.97))
      camera.position.x+=slip*(calm()?.18:.69)*(breach?1-smooth(breach.age,0,.34):1)
    }
    if(wet)driftLens(dt,f)
    if(wet||f>0){camera.updateProjectionMatrix();camera.updateMatrixWorld()}
  }
  function step(dt,raw,rotation){
    spin=rotation
    age+=dt;impact.age+=dt
    impact.wave.z=impact.age
    if(!wet){
      if(!air&&sim.route){
        if(sim.arc==='surface')dive.prepareLeap()
        if(sim.route==='well'){coupe.impact(.6);spray.burst(p,calm()?11:36)}
        air=true
      }
      if(!sim.route)air=false
      if(sim.contact)diveIn(sim.contact,raw)
    }
    if(wet){
      const d=age===0?0:dt
      stroke.age=age
      if(breach){
        breach.age=Math.min(breach.age+dt,breach.duration)
        // A turning facet moves even during the final outward stroke.
        breach.point=sim.membrane.release(q,breach.direction,sim.liquid,breach.defeat)
        breach.normal=sim.membrane.normalAt(breach.point,sim.liquid)
      }
      if(waitUp&&!(raw.lift>.32))waitUp=false
      // After a failed hunt the current actually lifts the swimmer to the
      // surface. No second exit at the bottom, even for a deep last hit.
      if(rescue&&!breach){
        const t=clamp((loss-.22)/rescue.duration,0,1),a=.5*PI*t
        q.y=lerp(rescue.y,3.54,.5-.5*cos(2*a))
        q.vy=(3.54-rescue.y)*.5*PI*sin(2*a)/rescue.duration
        q.vx=q.vz=0
        confine(q,rotation)
      }
      if(d)dive.update(d,{...raw,rotation,boost:!!raw.boost&&!blocked,reduced:sim.reduced,breach,liquid:sim.liquid})
      const lost=dive.game.status==='lost'
      heldAtTop=waitUp&&q.y>3.465&&age>=stroke.finish?heldAtTop+d:0
      const near=leaving(q,null,waitUp?{}:raw)
      if(breach){
        dive.boundary(dt,null)
      }else if(lost){
        if(!rescue)rescue={y:q.y,duration:clamp((3.54-q.y)*.132,.3,1.49)}
        loss+=dt
        if(loss>.22+rescue.duration+d)beginExit('surface',true)
      }else{
        if(near.edge!==edge||near.clear>.057)edgeTime=0
        edge=near.edge
        if(edge&&near.clear<.058&&age>stroke.finish-.1){
          edgeTime+=dt
          if(edgeTime>=delay)beginExit('surface',false)
        }
        if(breach||!edge||age<stroke.finish-.23)dive.boundary(dt,null)
        else{
          const at=sim.membrane.release(q,'surface',sim.liquid)
          const normal=sim.membrane.surfaceNormal(at.x,at.z,sim.liquid)
          dive.boundary(dt,upward,normal,near.clear,edgeTime/delay,calm())
        }
      }
      swimFrame(d)
      if(breach&&breach.age>=breach.duration){
        // The last swimming view is the start of the airborne arc.
        camera.position.copy(lastEye);camera.quaternion.copy(lastTurn);camera.fov=lastField
        exitThrough(raw)
      }
    }
    crown.update(impact.age===0?0:dt,sim,wet?dive:null)
    if(!wet||age<.88)spray.step(dt,sim)
    align(age===0?0:dt)
    view.cross=wet?1:sim.route?ease(2.2-sim.membrane.gap(p,sim.liquid),0,2.05):0
    view.wet=+wet
  }
  return {input,step,dive,impact,crownLayer,get mode(){return wet?'wine':sim.route?'air':'hall'},
    get transitioning(){return wet?!!breach||age<moveDuration+.012:age<moveDuration||!!sim.route&&sim.route!=='out'},
    get wet(){return wet},get locked(){return wet&&(!!breach||dive.game.status==='lost')},
    get stroke(){return stroke},get breach(){return breach},
    // Progress drives only the action prompts. The 3D renderer reads
    // actual geometry, never a wipe radius or an opacity timeline.
    get film(){return min(1,age/gesture)},
    get releaseHint(){return wet&&heldAtTop>.48&&heldAtTop<3.68},
    get edge(){return edge},get leaving(){return edgeTime/delay},
    get result(){return sim.time<until?result:''}}
}

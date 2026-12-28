import * as T from 'three'
import {createCelebration} from './celebration.mjs'
// Asset boundary. The private site wires audio into archery through its sound argument.

// A pearl clears the front lip before curling back into the central well.
// It deals only with the animated jewellery of this room, in local metres.
export function pearlFlight(from,end){
  const edge=Math.abs(from.x)>5.18
  const route=[from.clone()]
  const knot=(x,y,z)=>route.push(new T.Vector3(x,y,z))
  if(edge){
    const hand=Math.sign(from.x),sill=from.y+.15
    knot(from.x-.22*hand,sill,Math.max(from.z+.36,5.52))
    if(Math.abs(from.x)>7.54)knot(hand*6.52,sill+.175,5.82)
    knot(hand*4.55,sill+.25,5.42)
  }
  const at=route.at(-1)
  if(end.z<1.1){
    const side=Math.sign(end.x)
    if(at.x*side<.4)knot(1.1*side,Math.max(3.44,(at.y+end.y)*.54),4.12)
    knot(4.12*side,end.y+.24,2.93)
    knot(4.42*side,end.y+.19,.68)
  }else{
    knot(at.x*.5+end.x*.5,(at.y+end.y)*.5+.37,Math.max(5.18,at.z))
  }
  route.push(end.clone())
  const path=new T.CatmullRomCurve3(route)
  path.arcLengthDivisions=96
  return path
}

// Hand socket, a curved tracer and a short, forgiving snap to a visible carrier.
export const QUICK_RANGE=7.25

// A plain click aims on the plane through the paw, perpendicular to the
// camera, so the range is the same after zoom, tilt and a window resize.
export function freeAim(camera,from,x,y,width,height){
  const ray=new T.Vector3(2*x/width-1,1-2*y/height,.2).unproject(camera).sub(camera.position)
  const front=camera.getWorldDirection(new T.Vector3())
  const direction=ray.multiplyScalar(new T.Vector3().subVectors(from,camera.position).dot(front)/ray.dot(front))
    .add(camera.position).sub(from)
  if(direction.lengthSq()<.00001)direction.set(0,1,0).applyQuaternion(camera.quaternion)
  return direction.setLength(QUICK_RANGE).add(from)
}
export function archery(w,sound,onmiss,onhit=()=>{}){
  const {actors,scene,sim,rig,view,project}=w
  const pearl=new T.MeshBasicMaterial({color:new T.Color(3.2,1.82,.59)})
  const hand=actors.bow
  const charm=w.root.getObjectByName('Joy_PearlCharm')
  if(!charm)throw Error('Missing pearl charm')
  hand.add(charm)
  hand.visible=false
  const ball=new T.Mesh(new T.SphereGeometry(.056,10,6),pearl)
  scene.add(ball)
  const dots=new T.InstancedMesh(new T.SphereGeometry(1,8,5),pearl,17)
  dots.frustumCulled=false;scene.add(dots)
  const celebration=createCelebration(scene,project)
  const dummy=new T.Object3D()
  let fly=null,focus=null,aimAt=null,catching=null
  const valid=()=>rig.targets.filter(q=>q.z>=-1.15&&!q.ready)
  function targetAt(x,y,threshold=64){
    const choices=valid().map(q=>{
      const pt=project(q.x,q.y,q.z)
      return {q,d:Math.hypot(x-pt.x,y-pt.y)}
    }).sort((a,b)=>a.d-b.d)
    return choices[0]?.d<threshold?choices[0].q:null
  }
  function pick(direction){
    const set=valid().sort((a,b)=>a.x-b.x)
    return direction?(direction<0?set[0]:set.at(-1)):set.find(t=>t.front)||set.sort((a,b)=>Math.abs(sim.player.x-a.x)-Math.abs(sim.player.x-b.x))[0]
  }
  function start(q){
    if(rig.busy||fly||rig.ready)return false
    focus=q||pick()
    if(!focus)return false
    view.aim=true;aimAt=null
    return true
  }
  function choose(dir){if(view.aim){focus=pick(dir);aimAt=null}}
  function cycle(){
    const choices=valid().sort((a,b)=>a.x-b.x)
    if(!view.aim)return
    if(choices.length<2){cancel();return}
    focus=choices[(choices.indexOf(focus)+1)%choices.length];aimAt=null
  }
  function point(x,y){
    if(!view.aim)return
    focus=targetAt(x,y,Math.max(54,innerHeight*.104))
    if(!focus){
      const v=new T.Vector3(x/innerWidth*2-1,1-y/innerHeight*2,.2).unproject(w.camera)
      const d=v.sub(w.camera.position).normalize()
      aimAt=w.camera.position.clone().addScaledVector(d,(1-w.camera.position.z)/d.z)
    }
  }
  function launchPoint(){
    return new T.Vector3(.038,0,.044).applyQuaternion(hand.quaternion).add(hand.position)
  }
  function quick(x,y,target){
    if(view.aim||rig.busy||fly||rig.ready)return false
    const from=launchPoint()
    const selected=target||targetAt(x,y,Math.max(24,Math.min(48,innerHeight*.045)))
    const near=selected&&from.distanceTo(selected)<=QUICK_RANGE
    const end=near?new T.Vector3(selected.x,selected.y,selected.z):freeAim(w.camera,from,x,y,innerWidth,innerHeight)
    // Only close targets interrupt the fixed flight. Loose pearls dissipate
    // at the end of their reach, with no repeated miss messages.
    fly={from,end,path:near?pearlFlight(from,end):null,goal:near?selected:null,id:near?selected.id:null,
      quick:true,short:!!selected&&!near,t:0,duration:sim.reduced?.16:Math.max(.16,from.distanceTo(end)/19.5)}
    hand.rotation.z=Math.atan2(end.y-from.y,end.x-from.x)
    sound.impact('loose',.68)
    return true
  }
  function release(){
    if(!view.aim)return
    view.aim=false
    const end=focus?new T.Vector3(focus.x,focus.y,focus.z):aimAt
    if(!end)return
    const from=launchPoint()
    const path=focus?pearlFlight(from,end):null
    fly={from,end,path,goal:focus,id:focus?.id,t:0,duration:sim.reduced?.18:Math.min(.68,.21+.023*(path?.getLength()||from.distanceTo(end)))}
    // A tap can draw and release between animation frames.
    view.lockedOn=focus
    focus=null;sound.impact('loose')
  }
  function cancel(){focus=null;view.aim=false;aimAt=null}
  function stow(){
    cancel()
    fly=null;catching=null;view.lockedOn=null;view.pendingShot=false
  }
  function update(dt){
    celebration.update(dt,sim,view)
    if(catching&&rig.phase!=='turn'){
      if(rig.phase==='lower'&&rig.selected===catching.id)celebration.settle(catching,sim,view)
      catching=null
    }
    const flick=fly?.quick&&fly.t<.135
    hand.visible=view.aim||!!flick;dots.count=0;ball.visible=!!fly
    const dest=flick?fly.end:focus||aimAt
    actors.target=hand.visible?dest:null
    if(hand.visible&&dest)hand.rotation.z=Math.atan2(dest.y-hand.position.y,dest.x-hand.position.x)
    if(fly){
      fly.t+=dt
      const t=Math.min(1,fly.t/fly.duration)
      for(let i=0;i<17;i++){
        const u=Math.max(0,t-i*.014)
        if(fly.path){
          fly.path.getPointAt(u,dummy.position)
          const swivel=T.MathUtils.smootherstep(u,.63,1)
          dummy.position.x+=(fly.goal.x-fly.end.x)*swivel
          dummy.position.y+=(fly.goal.y-fly.end.y)*swivel
        }else{
          dummy.position.lerpVectors(fly.from,fly.end,u)
          dummy.position.y+=u*(1-u)*2.35
        }
        if(i===0)ball.position.copy(dummy.position)
        dummy.scale.setScalar(.029*(1-i/17))
        dummy.updateMatrix();dots.setMatrixAt(dots.count++,dummy.matrix)
      }
      dots.instanceMatrix.needsUpdate=true
      if(t===1){
        if(fly.quick&&!fly.id){
          if(fly.short)onmiss('short')
          else sound.impact('pop',.26,fly.end)
        }else if(!fly.id||!rig.hit(fly.id))onmiss()
        else {
          celebration.burst(fly.goal,sim,view)
          catching=rig.phase==='turn'?fly.goal:null
          sound.impact('confetti',1,fly.goal)
          onhit(fly.id)
        }
        fly=null
      }
    }
  }
  return {start,quick,get quickShot(){return !!fly?.quick},choose,cycle,get choices(){return valid().length},point,targetAt,release,update,cancel,stow,get focus(){return focus},get busy(){return !!fly}}
}

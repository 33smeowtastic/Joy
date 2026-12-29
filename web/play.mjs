import * as T from 'three'
import {traceCoin,onLatch} from './coin-arc.mjs'
import {createCelebration} from './celebration.mjs'
import {createDartboard,dartFace,besideBoard,facePoint} from './dartboard.mjs'
// The host supplies impact sounds to createToss. No audio is bundled.

// A coin clears the front lip before curling back into the central well.
// It deals only with the animated jewellery of this room, in local metres.
export function tossRoute(from,end){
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
  route.push(new T.Vector3().copy(end))
  const path=new T.CatmullRomCurve3(route)
  path.arcLengthDivisions=96
  return path
}

// The short toss works independently of the hanging game modules.
const WIND=.17,RELEASE=.105,SETTLE=.245
export const QUICK_RANGE=2.4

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
export function createToss(w,sound,onmiss,onhit=()=>{}){
  const {actors,scene,sim,rig,view,project}=w
  const light=new T.MeshBasicMaterial({color:new T.Color(2.45,1.16,.27)})
  const hand=actors.coinGrip
  const coin=w.root.getObjectByName('Joy_LuckyCoin')
  if(!coin)throw Error('Missing coin casting')
  const board=createDartboard(w.root)
  // Walking away from the board edge, hopping in place and pausing do
  // not reset a visit. Only landing on another level gives a fresh try.
  let visit=null
  hand.add(coin)
  hand.visible=false
  // A single hand can follow through while several coins are still in the
  // air. Instances share the exact mesh and materials with the held token.
  const capacity=7,flights=[]
  const tokens=Array.from({length:capacity},(_,i)=>{
    const o=coin.clone()
    o.visible=false;o.name='Joy_Toss'+i
    scene.add(o)
    return o
  })
  const dots=new T.InstancedMesh(new T.SphereGeometry(1,7,4),light,13*capacity)
  dots.frustumCulled=false;scene.add(dots)
  const celebration=createCelebration(scene,project)
  const dummy=new T.Object3D(),temp=new T.Vector3()
  let catching=null,pull=null,trace=null,impact=null,follow=null,preparation=0,prepared=false
  let releasing=null
  const focus=()=>trace?.hit??null
  function start(mode='keys'){
    if(view.aim)return false
    impact=null;view.tossFlight=null
    const heading=board&&besideBoard(sim.player)?.48:sim.player.face<0?Math.PI-.66:.66
    // Even the keyboard and pad start on a neutral dial. The hardware
    // never selects a target, and an untouched dial cannot release a hit.
    pull={mode,age:preparation,x:Math.cos(heading),y:-Math.sin(heading),power:.46,heading,engaged:false}
    trace=null;view.aim=true
    return true
  }
  // Aim from the expected extension of the shoulder, never the retracting
  // fingers. The real moving fingertip owns the first frame of free flight.
  function launchPoint(dir){
    if(!actors.cat)return hand.position.clone()
    const p=sim.player
    return new T.Vector3(p.x+.23*dir.x,p.y+.37-.20*dir.y,actors.cat.position.z+.16)
  }
  function point(dx,dy,power){
    if(!view.aim||pull?.mode!=='pull')return
    const len=Math.hypot(dx,dy)
    if(!len)return
    pull.x=dx/len;pull.y=dy/len;pull.power=power
    pull.engaged=true
    sight()
  }
  function adjust(x,y,dt){
    if(!view.aim||!pull||pull.mode==='pull')return
    if(!x&&!y){pull.adjusting=0;return}
    if(pull.mode==='pad'){
      const len=Math.hypot(x,y)
      pull.x=x/len;pull.y=-y/len;pull.power=Math.min(1,len)
    }else{
      const speed=Math.min(dt,.055)
      const fine=board&&besideBoard(sim.player)
      const rate=fine?T.MathUtils.smoothstep(pull.adjusting||0,.115,.36):1
      pull.adjusting=(pull.adjusting||0)+speed
      pull.heading=T.MathUtils.clamp(pull.heading-x*speed*T.MathUtils.lerp(.32,1.53,rate),-1.35,fine?1.54:Math.PI+1.35)
      pull.x=Math.cos(pull.heading);pull.y=-Math.sin(pull.heading)
      pull.power=T.MathUtils.clamp(pull.power+y*speed*T.MathUtils.lerp(.146,.63,rate),0,1)
    }
    pull.engaged=true
  }
  function sight(){
    const local=board&&besideBoard(sim.player)
    // This bay frames the practice board, never a latch several metres
    // beyond it. A miss here cannot lower an offscreen game.
    const targets=local?[dartFace]:!pull.engaged?[]:rig.targets.filter(q=>q.id!==rig.selected)
    // A mirror drag gives the same release point and elevation on the
    // right walk. Preserve the signed direction on the overhead rail.
    const aim=local&&pull.x<0?{...pull,x:-pull.x}:pull
    trace=traceCoin(w.camera,launchPoint(aim),aim,targets,local?null:tossRoute,sim.angle)
    view.lockedOn=trace.hit
  }
  function enqueue(fly){
    const token=tokens.find(o=>!flights.some(f=>f.token===o))
    if(!token)return false
    flights.push(Object.assign(fly,{token,t:0,waiting:true,offset:new T.Vector3()}))
    return true
  }
  function quick(x,y){
    if(view.aim||flights.filter(f=>f.waiting).length>=2||flights.length>=capacity-1)return false
    if(impact)impact=view.tossFlight=null
    const from=launchPoint({x:0,y:0})
    const end=Number.isFinite(x)&&Number.isFinite(y)
      ?freeAim(w.camera,from,x,y,innerWidth,innerHeight)
      :new T.Vector3(sim.player.face||1,.27,0).setLength(QUICK_RANGE).add(from)
    // Keep the input bearing through a moving wind-up. A tap cannot
    // lower a pendant, even if the player clicks its centre.
    const ray=end.clone().sub(from)
    return enqueue({from,end,ray,quick:true,age:0,power:.52,duration:.34})
  }
  function release(){
    if(!view.aim||!trace||!pull?.engaged){cancel();return}
    const {from,end,hit,short,duration,power}=trace
    const fly={from,end,path:trace,goal:hit,id:hit?.id,short,duration,power,
      board:!!trace.board,age:Math.min(WIND,pull.age)}
    if(!enqueue(fly)){cancel();return}
    if(fly.board)fly.visit=visit??={thrown:false}
    view.tossFlight=fly
    view.lockedOn=hit
    cancel()
  }
  function cancel(){
    view.aim=false
    trace=pull=null
    preparation=0
    if(!flights.length)view.lockedOn=null
  }
  function stow(){
    cancel()
    for(const fly of flights)fly.token.visible=false
    hand.visible=false;dots.count=0
    actors.toss=actors.target=follow=releasing=null
    view.tossing=prepared=false
    flights.length=0;catching=impact=view.tossFlight=null;view.lockedOn=null;view.pendingShot=false
  }
  // Pass the gesture to the skeleton BEFORE updating its world matrix.
  // This also gives a one-frame click the full cock, cast and recovery.
  function prepare(dt){
    prepared=true
    const cast=flights.find(f=>f.waiting)
    let beat=null,dest=null
    const p=sim.player
    if(cast){
      follow=null
      cast.age=Math.min(WIND+RELEASE,cast.age+dt)
      const u=cast.age<WIND?cast.age/WIND:Math.min(1,(cast.age-WIND)/RELEASE)
      beat={phase:cast.age<WIND?'windup':'throw',u,power:cast.power}
      dest=cast.quick?temp.copy(cast.ray).add(launchPoint({x:0,y:0})):cast.path.launch
      if(cast.age>=WIND+RELEASE)releasing=cast
    }else if(pull||view.drawHeld){
      follow=null
      preparation=Math.min(WIND,(pull?pull.age:preparation)+dt)
      if(pull)pull.age=preparation
      beat={phase:preparation<WIND?'windup':'hold',u:preparation/WIND,power:pull?.power??.46}
      dest=trace?.launch||temp.set(p.x+(p.face||1),p.y+1,p.z)
    }else if(follow){
      follow.t+=dt
      if(follow.t>=SETTLE)follow=null
      else{
        beat={phase:'follow',u:follow.t/SETTLE,power:follow.power}
        dest=follow.dest
      }
    }else preparation=0
    actors.target=dest
    actors.toss=beat
    view.tossing=!!beat
    hand.visible=!!beat&&beat.phase!=='follow'
    if(hand.visible){
      const ease=beat.phase==='windup'?T.MathUtils.smootherstep(beat.u,0,.45):1
      hand.scale.setScalar(.1+.9*ease)
      hand.rotation.set(-.17+.26*beat.u,.11+.23*beat.power,.32-.53*beat.u)
    }
  }
  function letGo(fly){
    fly.waiting=false
    // A cancelled wind-up never counts. Resolve the order on release,
    // since a later, stronger throw can land before a slower one.
    if(fly.board){
      fly.first=!fly.visit.thrown
      fly.visit.thrown=true
    }
    const from=hand.position
    if(fly.quick){
      fly.from.copy(from)
      fly.end.copy(from).add(fly.ray)
    }else{
      // The saved guide is authoritative. Only the very first span is
      // joined to the actual fingers, which may move during a running hop.
      fly.offset.subVectors(from,fly.from)
    }
    fly.token.position.copy(from)
    fly.token.visible=true
    hand.visible=false
    follow={power:fly.power,t:0,dest:(fly.path?.launch??fly.end).clone()}
    sound.impact('loose',fly.quick?.72:.8+.2*fly.power,from)
  }
  function sample(fly,u,out){
    if(fly.path){
      const span=Math.min(.55,.137/fly.duration+.076*fly.offset.length())
      return fly.path.at(u,out).addScaledVector(fly.offset,1-T.MathUtils.smootherstep(u,0,span))
    }
    out.lerpVectors(fly.from,fly.end,u)
    out.y+=1.38*u*(1-u)*Math.cos(sim.angle||0)
    out.x+=1.38*u*(1-u)*Math.sin(sim.angle||0)
    return out
  }
  function bead(size){
    dummy.scale.setScalar(size)
    dummy.updateMatrix();dots.setMatrixAt(dots.count++,dummy.matrix)
  }
  function update(dt){
    if(!prepared)prepare(dt)
    prepared=false
    if(visit&&sim.player.grounded&&sim.player.platform!=='east2')visit=null
    board?.tick(dt,sim.reduced||view.calm)
    celebration.update(dt,sim,view)
    if(impact){
      impact.age+=dt
      if(impact.age>.325)impact=view.tossFlight=null
    }
    if(catching&&rig.phase!=='turn'){
      if(rig.phase==='lower'&&rig.selected===catching.id)celebration.settle(catching,sim,view)
      catching=null
    }
    if(pull)sight()
    dots.count=0
    for(let j=0;j<flights.length;){
      const fly=flights[j]
      if(fly===releasing)letGo(fly)
      else if(fly.waiting){j++;continue}
      else fly.t+=dt
      const t=Math.min(1,fly.t/fly.duration)
      const flip=fly.t*(sim.reduced||view.calm?8:25)
      const token=fly.token
      sample(fly,t,token.position)
      token.rotation.set(.08+Math.sin(flip)*.49,.253+flip,.245+flip*.86)
      for(let i=1;i<=12;i++){
        const u=t-i*Math.min(.019,.011/fly.duration)
        if(u<0)break
        sample(fly,u,dummy.position)
        bead(.021*(1-i/13))
      }
      if(t<1){j++;continue}
      flights.splice(j,1)
      token.visible=false
      if(fly.quick){sound.impact('tink',.55,fly.end);continue}
      if(fly.board){
        const rings=fly.id==='dart'?board.strike(fly.end):0
        if(view.tossFlight===fly){
          view.tossFlight=null
          impact={age:0,end:fly.end,scored:rings}
        }
        // Results belong to the flying coin even when the next gesture
        // already owns the camera. Never swallow a miss during a new aim.
        if(!rings){
          sound.impact('tink',.43+.38*fly.power,fly.end)
          onmiss('board',fly.path.miss,fly.end)
          continue
        }
        const bull=rings===10
        sound.impact('target',bull?1:.78,fly.end)
        if(bull){
          celebration.bullseye(facePoint(),sim,view,dartFace.yaw)
          sound.impact('glint',.8,fly.end)
          sound.impact('confetti',.76,fly.end)
        }
        onhit(bull?'bull':'dart',rings,fly.end,fly.first)
        continue
      }
      if(!fly.id||!onLatch(fly.end,fly.goal,.105)||!rig.hit(fly.id)){
        sound.impact('tink',.43+.38*fly.path.power,fly.end)
        if(view.tossFlight===fly&&!view.aim){
          impact={age:0,end:fly.end}
          onmiss(fly.short?'short':undefined)
        }
      }else{
        if(view.tossFlight===fly)view.tossFlight=null
        celebration.burst(fly.goal,sim,view)
        catching=rig.phase==='turn'?fly.goal:null
        sound.impact('confetti',1,fly.goal)
        onhit(fly.id)
      }
    }
    releasing=null
    if(dots.count)dots.instanceMatrix.needsUpdate=true
  }
  function showRing(contact){board?.showRing(contact,sim.reduced||view.calm)}
  return {start,quick,point,adjust,release,prepare,update,cancel,stow,showRing,
    // Only an aimed toss can move the rail. A quick coin must never
    // swallow E, Q or a second click on an already docked module.
    get aimedInFlight(){return flights.some(f=>!f.quick)},
    get quickShot(){return !view.aim&&flights.length>0&&flights.every(f=>f.quick)},get pulling(){return pull?.mode==='pull'},
    get mode(){return pull?.mode},get engaged(){return !!pull?.engaged},
    get impact(){return impact},get guide(){return trace},get shot(){return view.tossFlight&&!impact?view.tossFlight:null},
    get short(){return !!trace?.short},get focus(){return focus()},get busy(){return !!flights.length}}
}

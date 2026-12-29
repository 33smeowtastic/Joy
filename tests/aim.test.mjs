import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {freeAim,QUICK_RANGE} from '../web/play.mjs'

test('a mouse tap reaches one fixed distance for wide, narrow, tilted and zoomed cameras',()=>{
  assert.equal(QUICK_RANGE,2.4)
  for(const [w,h,z] of [[1280,720,10],[390,844,13],[740,360,45],[360,760,67]]){
    const cam=new T.PerspectiveCamera(31.7,w/h,.08,96)
    cam.position.set(.73,2.53,z)
    cam.lookAt(.43,1.7,3)
    cam.rotateZ(.09)
    cam.updateMatrixWorld()
    const eye=cam.getWorldDirection(new T.Vector3())
    const paw=new T.Vector3(.09,1.22,3.63)
    const p=paw.clone().project(cam)
    const x=(1+p.x)*w/2,y=(1-p.y)*h/2
    for(const [a,b] of [[0,0],[.5*w,h],[w,h],[w*.623,h*.27],[x,y]]){
      const to=freeAim(cam,paw,a,b,w,h)
      assert(Math.abs(to.distanceTo(paw)-QUICK_RANGE)<1e-7)
      assert(Math.abs(to.clone().sub(paw).dot(eye))<1e-7)
      const q=to.project(cam)
      const dx=(q.x-p.x)*w/2,dy=(p.y-q.y)*h/2
      assert(Math.abs(dx*(b-y)-dy*(a-x))<1e-5)
      if(x!==a||y!==b)assert(dx*(a-x)+dy*(b-y)>0)
    }
  }
})


import {createToss,tossRoute} from '../web/play.mjs'
import {traceCoin,onLatch} from '../web/coin-arc.mjs'

// The projected centres of both carriers are deliberately easy to tap.
function roomForAim(t,width=960,height=540,gallery=false){
  const old=[globalThis.innerWidth,globalThis.innerHeight]
  globalThis.innerWidth=width;globalThis.innerHeight=height
  t.after(()=>{[globalThis.innerWidth,globalThis.innerHeight]=old})
  const camera=new T.PerspectiveCamera(33,width/height,.05,100)
  camera.position.set(.45,2.2,16);camera.lookAt(0,2.3,3.5);camera.updateMatrixWorld()
  const project=(x,y,z)=>{
    const p=new T.Vector3(x,y,z).project(camera)
    return {x:(1+p.x)*width/2,y:(1-p.y)*height/2,visible:p.z>-1&&p.z<1}
  }
  const hits=[],sounds=[],miss=[],hitWishes=[]
  const targets=[{x:-3.4,y:5,z:3,id:'silverdemon'},{x:3.9,y:4,z:3,id:'glintile'}]
  const scene=new T.Scene(),root=new T.Group(),charm=new T.Group()
  charm.name='Joy_LuckyCoin';root.add(charm)
  const hand=new T.Group()
  hand.position.set(0,.74,3.5)
  const sim={player:{x:0,y:0,z:3.6,face:1}}
  const view={width,height}
  const actors={coinGrip:hand},marks=[]
  if(gallery){
    const board=new T.Group(),lamp=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial())
    board.name='JoyFortuneDart';lamp.material.name='Fortune.DartLamp'
    board.add(lamp);root.add(board)
    actors.cat=new T.Group()
    Object.assign(sim.player,{x:9.47,y:4.2,grounded:true,platform:'east2'})
    actors.cat.position.z=sim.player.z
    sim.angle=-.09946
    hand.position.set(9.67,4.66,3.6)
  }
  const toss=createToss({project,camera,root,scene,actors,sim,view,
    rig:{phase:'idle',targets,hit(id){hits.push(id);return true}}},
    {impact:k=>sounds.push(k)},(kind,side)=>{miss.push(kind);marks.push([kind,side])},
    (id,n,contact,first)=>{hitWishes.push(id);marks.push([id,n,first])})
  const centre=q=>project(q.x,q.y,q.z)
  const pull=q=>{
    const a=centre(q),b=centre(hand.position)
    return [a.x-b.x,a.y-b.y]
  }
  const finish=()=>{for(let i=0;i<85;i++)toss.update(1/60)}
  return {toss,targets,centre,pull,finish,hits,miss,hitWishes,sounds,view,camera,hand,marks,player:sim.player}
}

test('a visit counts the first deliberate release, even on a miss, and resets only on another landing',t=>{
  const {toss,marks,sounds,player,finish}=roomForAim(t,390,844,true)
  const ready=a=>{
    assert(toss.start('pull'))
    toss.point(Math.cos(a*Math.PI/180),-Math.sin(a*Math.PI/180),.766)
    finish()
  }
  const cast=a=>{ready(a);toss.release();finish()}
  const step=state=>{Object.assign(player,state);toss.update(1/60)}
  assert(toss.quick());finish()
  ready(25);toss.cancel();finish()
  ready(25);toss.release();toss.stow();finish()
  assert.deepEqual(marks,[])
  cast(19.1)
  step({grounded:false,platform:null})
  step({grounded:true,platform:'east2',x:7.91})
  step({x:9.47})
  cast(155)
  assert.deepEqual(marks.splice(0),[['dart',5,true],['bull',10,false]])
  step({platform:'east3'});step({platform:'east2'})
  cast(7);cast(25)
  assert.deepEqual(marks.splice(0),[['board','low'],['bull',10,false]])
  step({platform:'east1'});step({platform:'east2'})
  cast(25);cast(41);cast(19.1)
  assert.deepEqual(marks,[['bull',10,true],['board','high'],['dart',5,false]])
  assert.equal(sounds.filter(k=>k==='confetti').length,3)
})

test('pad diagonals share one elevation on the gallery and keys raise and lower it',t=>{
  const {toss}=roomForAim(t,1088,612,true)
  const a=25*Math.PI/180
  assert(toss.start('pad'))
  toss.adjust(.766*Math.cos(a),.766*Math.sin(a),1/60);toss.update(1/60)
  const positive=toss.guide.end
  toss.adjust(-.766*Math.cos(a),.766*Math.sin(a),1/60);toss.update(1/60)
  assert(toss.guide.end.distanceTo(positive)<1e-8)
  assert(Math.abs(positive.y-5.36)<.01)
  toss.cancel()
  assert(toss.start('keys'))
  toss.adjust(0,1,1/60);toss.update(1/60)
  const neutral=toss.guide.launch.y
  toss.adjust(-1,0,1/60);toss.update(1/60)
  assert(toss.guide.launch.y>neutral)
  toss.adjust(1,0,1/60);toss.update(1/60)
  toss.adjust(1,0,1/60);toss.update(1/60)
  assert(toss.guide.launch.y<neutral)
})

test('each quick click cocks and extends the hand before handing off the same free coin',t=>{
  const {toss,hand,sounds}=roomForAim(t)
  const order=[]
  const tap=()=>{
    assert(toss.quick())
    for(let i=0;i<43;i++){
      toss.prepare(1/60)
      // The arm is animated between input sampling and flight.
      if(i===16)hand.position.x+=.23
      toss.update(1/60)
      if(i<16){assert(hand.visible);assert.equal(sounds.length,0)}
      if(i===16){assert(!hand.visible);assert.deepEqual(sounds,['loose'])}
    }
    order.push(sounds.splice(0))
  }
  tap();tap()
  assert.deepEqual(order,[['loose','tink'],['loose','tink']])
})

test('a short toss cannot hide a new aim or take a live, longer arc away from the tracking lens',t=>{
  const {toss,view,finish}=roomForAim(t)
  assert(toss.quick());assert(toss.quickShot)
  for(let i=0;i<14;i++)toss.update(1/60)
  assert(toss.start('pull'))
  toss.point(.06,-1,.86)
  for(let i=0;i<19;i++)toss.update(1/60)
  assert(!toss.quickShot&&view.aim)
  toss.release()
  const path=view.tossFlight.path
  for(let i=0;i<9;i++)toss.update(1/60)
  assert(toss.quick())
  for(let i=0;i<38;i++){
    toss.update(1/60)
    assert(toss.aimedInFlight&&!toss.quickShot)
    assert.equal(view.tossFlight.path,path)
  }
  finish()
  assert(!toss.busy&&!view.tossFlight)
})

test('a previous high miss never overrides the next faster hit',t=>{
  const {toss,pull,targets,hits,hitWishes,miss,finish,view}=roomForAim(t)
  assert(toss.start('pull'))
  toss.point(0,-1,.9);toss.release()
  for(let i=0;i<17;i++)toss.update(1/60)
  assert(toss.busy)
  assert(toss.start('pull'))
  toss.point(...pull(targets[1]),.8);toss.release()
  // The second coin must be wound up and thrown before it can connect.
  for(let i=0;i<44;i++)toss.update(1/60)
  assert.deepEqual(hits,['glintile'])
  assert(toss.busy)
  assert.equal(view.tossFlight,null)
  assert.equal(toss.shot,null)
  finish()
  assert.deepEqual(miss,[])
  assert.deepEqual(hitWishes,hits)
})

test('a direct click even on a close pendant cannot lower it, play confetti or award a wish',t=>{
  const {toss,targets,hits,hitWishes,centre,finish,sounds}=roomForAim(t)
  for(const target of targets){
    Object.assign(target,{x:Math.sign(target.x)*1.12,y:1.72,z:3.44})
    const p=centre(target)
    assert(toss.quick(p.x,p.y,target))
    assert(toss.quickShot)
    finish()
  }
  assert.deepEqual(hits,[])
  assert.deepEqual(hitWishes,[])
  assert(!sounds.includes('confetti'))
})

test('only a powered, on-direction pull can ring a visible pendant, including on portrait screens',t=>{
  const {toss,targets,pull,finish,hits,miss,hitWishes,view}=roomForAim(t,390,844)
  for(const target of targets){
    const [dx,dy]=pull(target)
    assert(toss.start('pull'));assert(!toss.focus)
    toss.point(-dx,-dy,1);assert(!toss.focus)
    toss.release();finish();assert.equal(miss.at(-1),undefined)
    assert(toss.start('pull'));toss.point(dx,dy,.12)
    assert(!toss.focus);toss.release();finish();assert.equal(miss.at(-1),'short')
    assert(toss.start('pull'))
    toss.point(dx,dy-.145*Math.hypot(dx,dy),.85)
    assert.equal(toss.focus?.id,target.id)
    for(let i=0;i<4;i++)toss.update(1/60)
    toss.adjust(target.x<0?1:-1,1,.033)
    assert.equal(toss.focus?.id,target.id,'other controls must not retarget a pointer')
    toss.release();assert(!view.aim)
    assert(!toss.busy||hitWishes.length===hits.length)
    finish()
  }
  assert.deepEqual(hits,['silverdemon','glintile'])
  assert.deepEqual(hitWishes,hits)
  assert.deepEqual(miss,[undefined,'short',undefined,'short'])
})

test('while the camera moves, contact is rechecked before the pearl leaves the paw',t=>{
  const {toss,targets,pull,finish,hits,hand}=roomForAim(t)
  const target=targets[0]
  assert(toss.start('pull'));toss.point(...pull(target),1)
  assert.equal(toss.focus,target)
  hand.position.x=-5
  toss.update(1/60)
  assert(!toss.focus)
  toss.release();finish()
  assert.deepEqual(hits,[])
  target.z=-2
  assert(toss.start('pull'));toss.point(...pull(target),1)
  assert(!toss.focus)
  toss.cancel();finish()
  assert.deepEqual(hits,[])
})

test('a keyboard or pad hold without direction never engages a latch',t=>{
  const {toss,targets,hits,miss,finish,view}=roomForAim(t)
  for(const mode of ['keys','pad']){
    for(const q of targets){
      assert(toss.start(mode))
      finish()
      assert(view.aim&&toss.guide&&!toss.engaged&&!toss.focus)
      toss.release()
      assert(!view.aim&&!toss.shot&&!toss.busy)
      finish()
      assert(!hits.includes(q.id))
    }
  }
  assert.deepEqual(miss,[])
})

test('the last live path is the actual flight, with no chase and no reward when a carrier swings clear',t=>{
  const {toss,targets,hits,miss,finish,hitWishes,pull}=roomForAim(t)
  const target=targets[1],[x,y]=pull(target)
  Object.assign(target,{mountX:target.x,mountY:target.y})
  assert(toss.start('pull'))
  toss.point(x,y-.12*Math.hypot(x,y),.77)
  toss.update(1/60)
  assert.equal(toss.focus,target)
  const shown=toss.guide
  const end=shown.end.clone()
  const marker=shown.at(.55,new T.Vector3())
  toss.release()
  assert.equal(toss.shot.path,shown)
  target.x+=1.7
  toss.update(.03)
  assert.equal(toss.shot.end.distanceTo(end),0)
  assert.equal(toss.shot.path.at(.55,new T.Vector3()).distanceTo(marker),0)
  assert(!onLatch(end,target,.105))
  finish()
  assert.deepEqual(hits,[]);assert.deepEqual(hitWishes,[])
  assert.equal(miss.length,1)
})

function sideTrack(x=0.1){
  const cam=new T.PerspectiveCamera(33,16/9,.085,100)
  cam.position.set(0,4,25);cam.lookAt(0,4,0);cam.updateMatrixWorld()
  const origin=new T.Vector3(x,.67,3.6)
  const q={id:'glintile',mountX:5.65,mountY:5.106,x:5.65,y:5.106,z:-1}
  const a=origin.clone().project(cam),b=new T.Vector3(q.x,q.y,q.z).project(cam)
  const heading=Math.atan2(b.y-a.y,(b.x-a.x)*cam.aspect)
  const pull=(power,extra)=>{
    const theta=heading+extra
    return traceCoin(cam,origin,{x:Math.cos(theta),y:-Math.sin(theta),power},[q],tossRoute)
  }
  return {origin,q,pull}
}

test('steer above the projected bearing and pay for the detour to the side track',()=>{
  const {q,pull}=sideTrack()
  assert(!pull(.59,0).hit,'lining up the two centres ignores the bend')
  const weak=pull(.41,.14)
  assert(!weak.hit&&weak.short)
  assert(Math.abs(weak.range-weak.distance)<1e-6)
  const high=pull(.59,.22)
  assert(high.hit===q&&onLatch(high.end,q))
  assert(high.distance>high.end.distanceTo(high.from)+1)
  assert(high.distance<high.range)
  assert(high.end.distanceTo(new T.Vector3(q.x,q.y,q.z))>.01,'do not snap to centre')
  assert(!pull(1,.36).hit,'a steep overdraw still misses')
  // Same rail and grazing shot, different swing. Only contact changes.
  const grazing=pull(.75,.22)
  assert(grazing.hit===q&&onLatch(grazing.end,q))
  q.x+=.45
  const empty=pull(.75,.22)
  assert(!empty.hit)
  for(let i=0;i<=20;i++){
    const a=grazing.at(i/20,new T.Vector3())
    const b=empty.at(i/20*grazing.elapsed/empty.elapsed,new T.Vector3())
    assert(a.distanceTo(b)<1e-5,'the hanging ornament steered the guide')
  }
})

test('every sampled bead travels continuously in time including wall stops',()=>{
  const v=new T.Vector3(),last=new T.Vector3()
  for(const x of [-9.46,.1,8.9]){
    const {pull,origin}=sideTrack(x)
    for(let i=0;i<24;i++)for(const power of [.02,.21,.4,.76,1]){
      const path=pull(power,i*Math.PI/12)
      assert(path.distance>0&&path.distance<=path.range+1e-6)
      assert(path.duration>0&&path.duration<1.2&&path.elapsed>0)
      last.copy(origin)
      let travelled=0
      for(let j=1;j<=72;j++){
        path.at(j/72,v)
        assert(v.y>=.04-1e-6&&v.y<=13.73+1e-6&&Math.abs(v.x)<=13.22+1e-6)
        // A falling pearl speeds up, and crossing the rail adds depth.
        // No one tick can skip anything like a whole bend.
        const step=v.distanceTo(last)
        assert(step<=3.5*path.distance/72,'teleport on the pearl trail')
        travelled+=step
        last.copy(v)
      }
      assert(travelled>=.97*path.distance&&travelled<=path.distance+1e-6)
      assert(last.distanceTo(path.end)<1e-8)
    }
  }
})

test('a carrier just behind the hand cannot consume the shot or catch a pearl aimed away',()=>{
  const from=new T.Vector3(5.709844,4.487149,3.930121)
  const q={id:'glintile',x:5.676826,y:5.106093,z:-1,mountX:5.65,mountY:5.106}
  for(const [fov,w,h,y,z,rx,rw] of [
    [34.2,390,844,6.32,76.699031,-.00493277354,.9999878338],
    [31.7,1280,720,5.354003,24.367514,-.01742757,.999848128]
  ]){
    const c=new T.PerspectiveCamera(fov,w/h,.085,95)
    c.position.set(1.682033,y,z)
    c.quaternion.set(rx,0,0,rw).normalize();c.updateMatrixWorld()
    const start=from.clone().project(c)
    for(const power of [.13,.2,.25,.73,1]){
      const arc=traceCoin(c,from,{x:0,y:1,power},[q],tossRoute)
      assert(!arc.hit&&arc.distance>.24,'behind-the-hand contact')
      assert(Math.abs(arc.end.y-4.24)<1e-6,'the pearl pierced the east gallery')
      const delta=(start.y-arc.end.clone().project(c).y)*h*.5
      assert(delta>4,'the pearl stayed on the hand at '+power)
    }
  }
})

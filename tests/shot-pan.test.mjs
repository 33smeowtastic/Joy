import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,PerspectiveCamera,Scene,Vector3} from 'three'
import {createDynamics} from '../web/dynamics.mjs'
import {createFraming} from '../web/lens.mjs'
import {createToss} from '../web/play.mjs'

// The parked carriages are on the two side teeth. The paw is the one
// measured in the centre of the hall, with no character assets or WebGL.
function track(width,height,degrees,power,{calm=false,reduced=false,hz=60,waiting=64}={}){
  const origin={x:-.01,y:0,face:1,reduced}
  const sim=createDynamics(origin)
  const camera=new PerspectiveCamera(30,width/height,.16,95)
  const rig={phase:'idle',targets:[
    {id:'silverdemon',x:-5.65,y:5.106,z:-1},
    {id:'glintile',x:5.65,y:5.106,z:-1}
  ]}
  const {view,frame}=createFraming(camera,sim,rig,origin,reduced,calm)
  Object.assign(view,{width,height,intro:8})
  const scene=new Scene(),root=new Group(),hand=new Group(),charm=new Group()
  charm.name='Joy_LuckyCoin'
  root.add(charm)
  hand.position.set(.101,.382,3.759)
  const toss=createToss({scene,root,actors:{coinGrip:hand},camera,sim,rig,view},
    {impact(){}},()=>{})
  const dt=1/hz
  function tick(){
    view.inspect=toss.busy||!!toss.impact
    frame(dt)
    toss.update(dt)
  }
  for(let i=0;i<50;i++)frame(dt)
  const angle=degrees*Math.PI/180
  assert(toss.start('pull'))
  toss.point(Math.cos(angle),-Math.sin(angle),power)
  for(let i=0;i<Math.ceil(waiting*hz/60);i++)tick()
  assert(!view.tossFlight)
  assert(!toss.focus)
  toss.release()
  const shot=toss.shot
  assert(shot)
  const path=shot.path
  const v=new Vector3()
  function margin(point){
    v.copy(point).project(camera)
    assert(Math.abs(v.z)<1)
    return Math.min(width*(1-Math.abs(v.x)),height*(1-Math.abs(v.y)))/2
  }
  const head=new Vector3(sim.player.x,.86,3.6)
  const foot=new Vector3(sim.player.x,0,3.6)
  let pearl=Infinity,cat=Infinity,contact=Infinity,high=-Infinity
  const point=new Vector3()
  for(let i=0;i<Math.ceil(1.89*hz);i++){
    tick()
    if(!toss.busy&&!toss.impact)break
    const p=path.at(shot.t/shot.duration,point)
    high=Math.max(high,p.y)
    pearl=Math.min(pearl,margin(p))
    cat=Math.min(cat,margin(foot),margin(head))
    if(toss.impact)contact=Math.min(contact,margin(toss.impact.end))
  }
  const info=JSON.stringify({width,height,degrees,power,hz,calm,reduced,waiting,pearl,cat,contact,high})
  assert(!toss.busy&&!toss.impact,info)
  assert(Number.isFinite(contact)&&contact>=9,info)
  assert(pearl>=9&&cat>=9,info)
  return {high,landing:path.end}
}

test('steep misses and their impact stay on screen through the apex in landscape',()=>{
  for(const [w,h] of [[1088,612],[844,390]]){
    for(const [angle,power] of [[60,.9],[75,.8],[90,.9],[110,.75]]){
      const {high,landing}=track(w,h,angle,power)
      assert(high>8,'the shot must leave the old framing to exercise the pan')
      if(angle===90)assert(high>landing.y+.4,'the apex must sit above the landing')
    }
  }
})

test('sideways misses keep the cat and both ends of the flight visible on portrait phones',()=>{
  for(const [w,h] of [[390,844],[320,690]]){
    for(const angle of [10,170]){
      const {landing}=track(w,h,angle,.94)
      assert((angle===10?1:-1)*landing.x>7,'exercise both horizontal edges')
    }
  }
})

test('early release, reduced motion and comfort framing still show the impact',()=>{
  for(const mode of [{waiting:4},{reduced:true,hz:30},{calm:true}]){
    track(844,390,90,.9,mode)
    track(390,844,10,.88,mode)
  }
})

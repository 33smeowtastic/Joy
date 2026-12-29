import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {platforms,createDynamics} from '../web/dynamics.mjs'
import {createFraming} from '../web/lens.mjs'
import {dartFace,facePoint,scoreAt} from '../web/dartboard.mjs'
import {traceCoin,onLatch} from '../web/coin-arc.mjs'
import {tossRoute} from '../web/play.mjs'

function wall(x=9.472286,w=1088,h=612,calm=false){
  const start={x,y:4.2},sim=createDynamics(start)
  const camera=new PerspectiveCamera(30,w/h,.085,95)
  const {frame,view}=createFraming(camera,sim,{busy:false},start)
  const anchor={parent:{position:facePoint(0,0,-.25)},getWorldPosition:v=>v.copy(facePoint(0,0,-.05))}
  Object.assign(view,{width:w,height:h,intro:8,aim:true,calm,fortunes:{anchor:()=>anchor}})
  for(let i=0;i<98;i++){sim.step(1/30,{action:true});frame(1/30)}
  const p=sim.player
  assert(view.atDartboard&&p.platform==='east2')
  return (power,degrees,angle=sim.angle)=>{
    const a=degrees*Math.PI/180,dir={x:Math.cos(a),y:-Math.sin(a),power}
    const palm=new Vector3(p.x+.23*Math.abs(dir.x),p.y+.37-.20*dir.y,p.z+.16)
    return traceCoin(camera,palm,dir,[dartFace],null,angle)
  }
}

test('the vertical diameter scores on height alone, with the same wire rule above and below',()=>{
  for(let i=1;i<=10;i++)for(const sign of [-1,1])for(const side of [-.27,0,.27]){
    const at=r=>facePoint(side,sign*r)
    const wire=i*.0658
    assert.equal(scoreAt(at(wire-.0001)),11-i)
    assert.equal(scoreAt(at(wire)),11-i)
    assert.equal(scoreAt(at(wire+.0001)),10-i)
  }
  for(const bad of [null,{},facePoint(0,.66),facePoint(0,-.66)])assert.equal(scoreAt(bad),0)
})

test('at constant power, elevation alone sweeps every band from low through centre to high',()=>{
  for(const [w,h] of [[1088,612],[390,844],[320,700],[844,390]]){
    const toss=wall(9.472286,w,h)
    const changes=[]
    let previous=-Infinity
    for(let k=80;k<=400;k+=2){
      const shot=toss(.766,k/10),mirror=toss(.766,180-k/10)
      assert(shot.end.distanceTo(mirror.end)<1e-6)
      assert.equal(shot.miss,mirror.miss)
      assert.equal(shot.hit,mirror.hit)
      const n=shot.hit?scoreAt(shot.end):shot.miss
      if(changes.at(-1)!==n)changes.push(n)
      assert.equal(shot.from.z,dartFace.z)
      assert.equal(shot.end.z,dartFace.z)
      if(!shot.hit)continue
      assert(Math.abs(shot.end.x-dartFace.x)<1e-6&&point(shot,.999).x<dartFace.x)
      assert(shot.end.y>previous)
      previous=shot.end.y
      assert.equal(shot.miss,null)
      const curvature=t=>point(shot,t-.1).add(point(shot,t+.1)).addScaledVector(point(shot,t),-2)
      assert(curvature(.1).distanceTo(curvature(.9))<1e-9)
    }
    assert.deepEqual(changes,['low',1,2,3,4,5,6,7,8,9,10,9,8,7,6,5,4,3,2,1,'high'])
    for(const [force,a,direction] of [[.14,25,'low'],[.56,25,'low'],[.766,7,'low'],[.766,41,'high'],[.93,75,'high']]){
      const miss=toss(force,a)
      assert.equal(miss.hit,null)
      assert.equal(miss.miss,direction)
      if(force===.14||a===75)assert(miss.end.x<dartFace.x,'a short toss or a drum collision cannot reach the face')
    }
    for(const [p,a,n] of [[.766,25,10],[.766,33,3],[.766,19.15,5],[.684,25,7],[.93,25,6]]){
      const shot=toss(p,a)
      assert(shot.hit)
      assert.equal(scoreAt(shot.end),n)
    }
  }
})

test('distance, gravity and power still matter. A camera or comfort change cannot steer the coin',()=>{
  for(const [x,p,a] of [[8.14,.80,25.9],[11.39,.532,36.5],[12.3,.406,52.1]]){
    const toss=wall(x)
    assert.equal(scoreAt(toss(p,a).end),10)
    assert.notEqual(scoreAt(toss(.766,25).end),10)
  }
  const toss=wall(9.472286,390,844,true)
  assert.equal(scoreAt(toss(.766,25).end),10)
  const left=toss(.766,25,.108),right=toss(.766,25,-.108),t=.24
  assert(t<left.elapsed&&t<right.elapsed)
  const drift=point(right,t/right.elapsed).sub(point(left,t/left.elapsed))
  assert(Math.abs(drift.x-9.81*Math.sin(.108)*t*t)<1e-6)
  assert(Math.abs(drift.y)+Math.abs(drift.z)<1e-6)
  assert(Math.abs(left.elapsed-right.elapsed)>.01)
})

const side=(x,id)=>({id,x,y:5.106,z:-1,mountX:x,mountY:5.106})
const rail=[side(-5.65,'silverdemon'),side(5.65,'glintile')]
const paw=new Vector3(.14,.38,3.8)
const cam=new PerspectiveCamera(33,16/9,.085,100)
cam.position.set(0,4,25);cam.lookAt(0,4,0);cam.updateMatrixWorld()
function shoot(degrees,power,angle=0,from=paw){
  const t=degrees*Math.PI/180
  return traceCoin(cam,from,{x:Math.cos(t),y:-Math.sin(t),power},rail,tossRoute,angle)
}
const point=(arc,u)=>arc.at(u,new Vector3())

test('the same shallow heading lands beside the paw, midway and across the aisle by draw alone',()=>{
  for(const heading of [10,170]){
    const shots=[0,.1,.2,.25,.3,.5,.7,.9,1].map(p=>shoot(heading,p))
    const [zero,tiny,light,quarter,low,mid,firm,high,full]=shots.map(s=>Math.abs(s.end.x-paw.x))
    assert(zero<1e-8&&tiny<.12&&light<.4&&quarter<.7&&low<1)
    assert(mid>3&&mid<4&&firm>6&&high>9&&full>10)
    assert(shots.every((s,i)=>!s.hit&&Math.abs(s.end.y-.04)<1e-7&&
      (!i||Math.abs(s.end.x-paw.x)>Math.abs(shots[i-1].end.x-paw.x))))
  }
})

test('a slack or light pull cannot launch through a deck or take a depth detour',()=>{
  for(const deck of platforms){
    const x=deck.kind==='floor'?0:(deck.min+deck.max)/2
    const from=new Vector3(x,deck.y+.38,3.8)
    for(const tilt of [-.12,0,.12])for(const heading of [10,45,75,90,135,170]){
      for(const power of [0,.1,.25]){
        const p=shoot(heading,power,tilt,from)
        const info=JSON.stringify([deck.id,tilt,heading,power,p.end])
        assert(!p.hit&&Math.abs(p.end.y-deck.y-.04)<1e-6,info)
        assert(Math.abs(p.end.x-x)<.8,info)
        for(let i=0;i<=16;i++){
          const v=point(p,i/16)
          assert(v.y<=from.y+.19&&v.z===from.z,info)
          if(!power)assert(v.y<=from.y,info)
        }
        if(!power)assert(Math.abs(p.end.x-x+.34*Math.tan(tilt))<1e-6,info)
      }
    }
  }
})

test('equal time intervals accelerate downhill, slow at the apex and drop back onto the floor',()=>{
  for(const angle of [-.12,0,.12]){
    const p=shoot(90,.53,angle)
    const v=[0,.25,.5,.75,1].map(u=>point(p,u))
    assert(!p.hit&&Math.abs(p.end.y-.04)<1e-6)
    assert(v[2].y>v[0].y+3)
    assert(v[1].y-v[0].y>v[2].y-v[1].y)
    assert(v[3].y-v[4].y>v[2].y-v[3].y)
    const g=new Vector3(-Math.sin(angle),-Math.cos(angle),0).multiplyScalar(9.81)
    for(let i=1;i<=3;i++){
      const acceleration=v[i-1].clone().add(v[i+1]).addScaledVector(v[i],-2).divideScalar((p.elapsed/4)**2)
      assert(acceleration.distanceTo(g)<1e-6)
    }
    if(angle)assert((p.end.x-paw.x)*Math.sign(angle)<-1)
    for(const s of [0,.1,1,3])assert(shoot(90,0,angle).departure(s,new Vector3()).toArray().every(Number.isFinite))
  }
})

test('a nearly vertical pull crosses the front rail on the way up, without doubling back',()=>{
  const eye=new PerspectiveCamera(31.7,16/9,.085,100)
  eye.position.set(0,4.4,21.15)
  const from=new Vector3(.115,.43,3.8085)
  for(const tilt of [-.035,-1e-5,0,1e-5,.035]){
    eye.up.set(0,1,0).applyAxisAngle(new Vector3(0,0,1),-tilt)
    eye.lookAt(0,3.67,3.6);eye.updateMatrixWorld()
    for(const module of rail){
      const q={...module,x:.04,mountX:0,z:4.65}
      const release=(x,power)=>traceCoin(eye,from,{x,y:-Math.sqrt(1-x*x),power},[q],tossRoute,tilt)
      for(const x of [0,.001,-.001,.03,-.03]){
        const p=release(x,1)
        assert(p.hit===q&&p.duration<.4&&point(p,.85).y<p.end.y,
          JSON.stringify({tilt,x,hit:p.hit?.id,duration:p.duration,high:point(p,.5).y}))
      }
      assert(!release(0,.23).hit)
      assert(!release(.49,1).hit)
    }
  }
})

test('steep hand-directed draws can still catch either carriage at the front or on a side tooth',()=>{
  for(const portrait of [false,true])for(const tilt of [-.12,0,.12]){
    for(const target of rail)for(const offset of [0,2.28,4.14]){
      const x=offset*Math.sign(target.x)
      const q=offset?target:{...target,x:0,mountX:0,z:4.65}
      const camera=new PerspectiveCamera(portrait?34.2:31.7,portrait?390/844:16/9,.085,100)
      camera.position.set(x*.29,portrait?6.32:4.4,portrait?57:21.15)
      camera.up.set(0,1,0).applyAxisAngle(new Vector3(0,0,1),-tilt)
      camera.lookAt(x*.29,portrait?5.6:3.67,3.6);camera.updateMatrixWorld()
      const from=new Vector3(x,.38,3.8)
      const a=from.clone().project(camera),b=new Vector3(q.x,q.y,q.z).project(camera)
      const direct=Math.atan2(b.y-a.y,(b.x-a.x)*camera.aspect)
      for(const delta of [-.055,0,.055]){
        const theta=direct+.18*Math.cos(direct)+delta
        const pull={x:Math.cos(theta),y:-Math.sin(theta),power:.91}
        const targets=offset?rail:[q]
        const p=traceCoin(camera,from,pull,targets,tossRoute,tilt)
        assert(p.hit===q&&onLatch(p.end,q),JSON.stringify([q.id,offset,portrait,tilt,delta]))
        assert(!traceCoin(camera,from,{...pull,power:.25},targets,tossRoute,tilt).hit)
      }
    }
  }
})

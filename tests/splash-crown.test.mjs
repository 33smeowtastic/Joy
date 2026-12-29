import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createCrown} from '../web/splash-crown.mjs'
import {createDynamics} from '../web/dynamics.mjs'
import {createMembrane,datum} from '../web/membrane.mjs'
import {vintageWave} from '../web/vintage-wave.mjs'
import {smallScale} from '../web/breakwater.mjs'
import {normals} from './wine-geometry.mjs'

const v=(x,y,z)=>new T.Vector3(x,y,z)
const H=v(0,datum,-1),up=v(0,1,0)
function setup(cat){
  const scene=new T.Scene(),layer=new T.Scene()
  if(cat)scene.add(cat)
  const fx=createCrown(scene,layer),[lip,drops]=layer.children
  const sim={angle:0,liquid:0,time:2.3,slosh:.23,membrane:createMembrane(normals)}
  const drop=new T.Vector4()
  let energy,spin=0
  sim.membrane.setWave((x,z)=>vintageWave(x,z,sim.time,drop,energy,sim.slosh))
  function strike(point=H,velocity=v(1,-8,0),quiet=false,exit=false,normal=up){
    energy=quiet?.35:1
    drop.set(point.x,point.z+1,0,exit?-.72:T.MathUtils.clamp(Math.abs(velocity.y)/9,.55,1.14))
    fx.strike(point,normal,velocity,quiet,exit)
    fx.update(0,sim)
  }
  function tick(t,frames=1,dive=null){
    const dt=t/frames
    for(let i=0;i<frames;i++){
      sim.time+=dt;drop.z+=dt;spin+=.18*dt
      sim.membrane.rotate(spin)
      fx.update(dt,sim,dive)
    }
  }
  return {layer,lip,drops,sim,tick,strike}
}

function visible(lip){
  const g=lip.geometry,{position,normal,thickness}=g.attributes
  const ids=new Set(g.index.array.subarray(0,g.drawRange.count))
  const vertices=[]
  for(const i of ids){
    const a=thickness.getY(i)
    if(a<.003)continue
    const p=v().fromBufferAttribute(position,i).add(lip.position)
    assert.ok(v().fromBufferAttribute(normal,i).length()>.99)
    vertices.push({p,a,i})
  }
  return vertices
}
function measure(lip,sim){
  let reach=0,height=0,peak=0
  for(const {p,a} of visible(lip)){
    reach=Math.max(reach,Math.hypot(p.x-lip.position.x,p.z-lip.position.z))
    height=Math.max(height,p.y-sim.membrane.height(p.x,p.z,sim.liquid))
    peak=Math.max(peak,a)
  }
  return {reach,height,peak}
}
function bead(drops,index=0){
  assert.ok(drops.count>index)
  const m=new T.Matrix4()
  drops.getMatrixAt(index,m)
  assert.ok(m.determinant()>0)
  return {point:v().setFromMatrixPosition(m),radius:m.getMaxScaleOnAxis()}
}

test('Empty warm-up, no flash on contact, no ticking after settlement, reusable buffers',()=>{
  const {strike,tick,lip,drops,layer}=setup()
  const g=lip.geometry
  for(const o of [lip,drops]){
    assert.ok(o.visible&&!o.frustumCulled&&o.material.depthTest&&!o.material.depthWrite)
    o.onAfterRender(null,null,null,o.geometry,o.material)
    assert.equal(o.visible,false)
  }
  const point=H.clone()
  strike(point);point.x=20
  assert.equal(g.drawRange.count,0)
  assert.equal(drops.count,0)
  tick(.075)
  assert.ok(lip.position.x===0&&lip.visible&&g.drawRange.count>0)
  tick(.64)
  assert.ok(!lip.visible&&!drops.visible&&!drops.count)
  const version=g.attributes.position.version
  tick(.1,3)
  assert.equal(g.attributes.position.version,version)
  strike();tick(.05)
  assert.ok(lip.visible&&lip.geometry===g&&layer.children.length===2)
})

test('both actual gallery arcs raise their crown at the descending chest contact',()=>{
  for(const side of [-1,1])for(const fps of [20,60]){
    const room=createDynamics({x:side*6.44,y:8.419})
    room.membrane=createMembrane(normals)
    for(let f=0;f<fps*2&&!room.contact;f++){
      room.membrane.rotate(.18*(room.time+1/fps))
      room.step(1/fps,{move:-side,jump:!f})
    }
    const hit=room.contact
    assert.equal(hit?.route,'rim')
    assert(hit.vy<0&&hit.normal.y>.97)
    const {sim,strike,tick,lip,drops}=setup()
    sim.liquid=room.liquid;sim.angle=room.angle
    const at=v().copy(hit.touch)
    strike(at,v(hit.vx,hit.vy,hit.vz),false,false,hit.normal)
    tick(.135,3)
    assert(Math.hypot(lip.position.x-at.x,lip.position.z-at.z)<1e-6)
    assert(measure(lip,sim).height>.09&&drops.count>0,'a real landing should displace wine')
  }
})

test('No side or underside emission, no complete ring across the open top',()=>{
  const {strike,tick,lip,drops,sim}=setup()
  for(const n of [v(0,-1,0),v(1,0,0),v(-1,0,0),v(0,0,1),v(0,0,-1)]){
    strike(H,n.clone().multiplyScalar(-8),false,false,n);tick(.15)
    assert.ok(!lip.visible&&!drops.count)
  }
  strike()
  tick(.085)
  const first=measure(lip,sim),angles=visible(lip).map(({p})=>Math.atan2(p.z+1,p.x)).sort((a,b)=>a-b)
  assert.ok(first.height>.16&&first.height<.34&&first.reach<.47)
  angles.push(angles[0]+2*Math.PI)
  const gaps=angles.slice(1).map((a,i)=>a-angles[i]).filter(delta=>delta>.19)
  assert.ok(gaps.length>=3&&Math.max(...gaps)>.81)
  const early=drops.count
  tick(.08)
  assert.ok(drops.count>early&&drops.count<=12)
  tick(.084)
  const late=measure(lip,sim)
  assert.ok(late.height<first.height*.49&&late.reach>first.reach+.11)
})

test('Every visible foot follows the actual tilted and rippled surface as the interior grows',()=>{
  for(const exit of [false,true]){
    const {strike,tick,sim,lip}=setup()
    const point=v(.87,8.3,-1.5)
    sim.liquid=.175
    strike(point,v(-1.7,exit?9:-8,.23),false,exit)
    for(const growth of [0,.12,.58]){
      tick(.056,3,{growth})
      const tilt=sim.liquid*(1-growth)
      const level=p=>sim.membrane.height(p.x,p.z,tilt)
      const drawn=visible(lip)
      const feet=drawn.filter(({p})=>Math.abs(p.y-level(p))<1e-6)
      assert.ok(feet.length>40&&feet.length>=drawn.length*.09)
      assert.ok(Math.abs(lip.position.y-level(lip.position))<1e-8)
      assert.ok(drawn.every(({p})=>p.y>level(p)-.004))
    }
  }
})

test('Detached drops obey hall gravity across frame rates, emergence lifts and trails instead of spraying out',()=>{
  function path(angle,hz,exit=false){
    const {strike,tick,drops,sim,lip}=setup()
    sim.angle=angle
    strike(H,v(1,exit?8:-8,0),false,exit)
    tick(.2,hz/5)
    const a=bead(drops).point,reach=measure(lip,sim).reach
    tick(.1,hz/10)
    const b=bead(drops).point
    tick(.22,8)
    const trailing=drops.count
    tick(.28,8)
    assert.equal(drops.count,0)
    return {a,b,reach,trailing}
  }
  const right=path(.11,60),left=path(-.11,60),slow=path(.11,20),out=path(.11,60,true)
  assert.ok(slow.a.distanceTo(right.a)<1e-5&&slow.b.distanceTo(right.b)<1e-5)
  assert.ok(right.b.x<left.b.x-.018)
  assert.ok(right.b.y<right.a.y)
  assert.ok(out.b.y>right.b.y+.09&&out.reach<right.reach*.75)
  assert.ok(!right.trailing&&out.trailing>0)
})

test('Reduced motion shortens and softens both events',()=>{
  function sample(quiet,exit){
    const {strike,tick,lip,drops,sim}=setup()
    strike(H,v(2,exit?8:-9,0),quiet,exit)
    tick(.175,7)
    const raised={...measure(lip,sim),count:drops.count}
    tick(.24,7)
    return {...raised,late:drops.count}
  }
  for(const exit of [false,true]){
    const full=sample(false,exit),less=sample(true,exit)
    assert.ok(less.height<full.height*.59&&less.reach<full.reach&&less.peak<full.peak*.6)
    assert.ok(less.count<=4&&less.count<full.count&&!less.late)
  }
})

test('A rotating open crystal shears off the part of the splash that would cross a pane',()=>{
  const {strike,tick,lip,drops,sim}=setup()
  const n=normals.find(n=>n.y>0)
  const out=v(n.x,0,n.z).normalize()
  const point=H.clone().addScaledVector(out,2.75)
  assert.ok(sim.membrane.opening(point.x,point.z)>0)
  sim.liquid=.123
  strike(point,v(out.x*2,-9,out.z*2))
  let beads=0,clipped=0
  for(let f=0;f<14;f++){
    tick(.026)
    for(const {p} of visible(lip))assert.ok(sim.membrane.wall(p.x,p.y,p.z)<0)
    if(lip.visible){
      const {position,thickness}=lip.geometry.attributes
      for(let i=0;i<position.count;i++){
        const p=v().fromBufferAttribute(position,i).add(lip.position)
        if(sim.membrane.wall(p.x,p.y,p.z)>0){
          assert.ok(thickness.getY(i)<=0)
          clipped++
        }
      }
    }
    for(let i=0;i<drops.count;i++){
      const {point:p,radius:r}=bead(drops,i)
      assert.ok(sim.membrane.wall(p.x,p.y,p.z)<-r)
      assert.ok(p.y-r>=sim.membrane.height(p.x,p.z,sim.liquid)-1e-6)
      beads++
    }
  }
  assert.ok(clipped>30&&beads>8)
})

test('A moving joint keeps clear of both film and detached drops in either actor space',()=>{
  for(const wet of [true,false]){
    const cat=new T.Group(),joint=new T.Bone()
    cat.name='Meow-O';joint.name='Chest';cat.add(joint)
    const {strike,tick,lip,drops}=setup(cat)
    const root=new T.Group()
    root.position.set(1.17,-.52,.18);root.scale.setScalar(.37)
    const scale=wet?smallScale/root.scale.x:1
    strike()
    let hidden=0,shown=0,beads=0
    for(let f=0;f<10;f++){
      const centre=v(.3+.021*f,datum+.108,-1.09)
      joint.position.copy(centre)
      if(wet){
        joint.position.sub(H).divideScalar(scale).add(root.position)
        joint.position.y+=4.2*root.scale.y
      }
      tick(.022,1,wet?{root,growth:.15}:null)
      const {position,thickness}=lip.geometry.attributes
      for(let j=0;j<position.count;j++){
        const p=v().fromBufferAttribute(position,j).add(lip.position)
        if(p.distanceTo(centre)<.156*scale){
          assert.ok(thickness.getY(j)<=0)
          hidden++
        }else if(thickness.getY(j)>.1)shown++
      }
      for(let j=0;j<drops.count;j++){
        const {point,radius}=bead(drops,j)
        assert.ok(point.distanceTo(centre)>.156*scale+radius)
        beads++
      }
    }
    assert.ok(hidden>80&&shown>160&&beads>10)
  }
})

function trailSample(hz=60,quiet=false){
  const cat=new T.Group()
  cat.name='Meow-O'
  const joints=[]
  for(const [name,x,y,z] of [['BootL',-.071,.056,0],['BootR',.071,.056,0],['Tail13',.185,.188,-.191]]){
    const joint=new T.Bone()
    joint.name=name;joint.position.set(x,y,z)
    cat.add(joint);joints.push(joint)
  }
  cat.position.copy(H);cat.position.y-=.4
  const {strike,tick,drops}=setup(cat)
  strike(H,v(0,10,0),quiet,true)
  const snapshot=[]
  for(let i=1;i<=Math.round(hz*.9);i++){
    const t=i/hz
    cat.position.y=datum-.4+10*t-10*t*t
    tick(1/hz)
    if(Math.abs(t-.2)<1e-6){
      for(let j=0;j<drops.count;j++){
        const {point:p,radius:r}=bead(drops,j)
        const joint=joints.find(q=>Math.hypot(q.position.x-p.x,q.position.z-p.z-1)<.008)
        if(!joint)continue
        assert.ok(p.y+r<joint.getWorldPosition(v()).y-.09)
        snapshot.push(p)
      }
    }
  }
  assert.equal(drops.count,0)
  return snapshot
}

test('Soles and tail leave three staggered beads at the same locations on coarse and fine frames',()=>{
  const slow=trailSample(20),fast=trailSample(60)
  assert.equal(slow.length,3)
  assert.equal(fast.length,3)
  assert.equal(trailSample(60,true).length,0)
  for(let i=0;i<fast.length;i++){
    assert.ok(fast[i].distanceTo(slow[i])<.011)
    assert.ok(fast[i].y>datum+.33)
    if(i>0)assert.ok(fast[i].y>fast[i-1].y+.11)
  }
})

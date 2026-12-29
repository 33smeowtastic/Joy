import test from 'node:test'
import assert from 'node:assert/strict'
import {createMembrane,rimHeight,datum,faceDistance} from '../web/membrane.mjs'
import {createDynamics} from '../web/dynamics.mjs'
import {ports} from '../web/ports.mjs'
import {climb} from './gallery-walk.mjs'
import {normals} from './wine-geometry.mjs'

const pos=(x,y,z=-1)=>({x,y,z})
const wet=createMembrane(normals)
const simAt=(x,y)=>Object.assign(createDynamics({x,y}),{membrane:wet,allowWine:false})
const close=(actual,expected,eps=1e-6)=>assert(Math.abs(actual-expected)<eps,actual+' ≠ '+expected)

import {vintageWave} from '../web/vintage-wave.mjs'

test('an upward, lateral, grazing or unadmitted descending sweep cannot start a dive',()=>{
  const center=pos(0,6)
  for(let i=0;i<20;i++){
    wet.rotate(i*.183)
    for(const tilt of [-.147,0,.147]){
      for(const origin of [pos(-5,7),pos(5,7),pos(0,7,-6),pos(0,7,4),
        pos(0,2),pos(5,9.8),pos(0,8.5,-6),pos(0,9.86),pos(6,11.3),pos(-6,11.3)]){
        for(const [a,b] of [[origin,center],[center,origin]])
          assert.equal(wet.intersect(a,b,tilt),null,JSON.stringify({origin,tilt}))
      }
      const above=pos(.1,rimHeight+2)
      const fast=wet.intersect(above,pos(.105,3),tilt)
      assert(fast&&fast.normal.y>.98)
      close(fast.y,wet.height(fast.x,fast.z,tilt),.00017)
      assert.equal(wet.intersect(pos(0,datum-.15),pos(0,datum-.21),tilt,0,true),null)
      assert.equal(wet.throughRim(pos(4,rimHeight+.01),pos(4,rimHeight-.4)),false)
    }
  }
})

test('the rotating aperture agrees with the surviving GLB panes to a millimetre',()=>{
  for(let i=0;i<32;i++){
    const turn=i*.075,tilt=Math.sin(turn)*.12,t=1.08+.01*i
    wet.rotate(turn)
    wet.setWave((x,z)=>vintageWave(x,z,t,[.3,-.145,.2,1],1,.36))
    for(let j=0;j<32;j++){
      const a=.192*j,x=3.2*Math.cos(a),z=3.2*Math.sin(a)
      const expected=Math.min(...normals.map(n=>faceDistance-n.y*(rimHeight-datum)
        -(Math.cos(turn)*n.x+Math.sin(turn)*n.z)*x
        -(Math.cos(turn)*n.z-Math.sin(turn)*n.x)*z))
      close(wet.opening(x,z-1),expected,.0001)
      const hit=wet.intersect(pos(x*.43,12,z*.43-1),pos(x*.38,7.47,z*.38-1),tilt)
      assert(hit)
      close(hit.touch.y,wet.height(hit.x,hit.z,tilt))
      close(wet.gap(hit,tilt),0)
      const e=.0002
      const slope=(wet.height(hit.x+e,hit.z,tilt)-wet.height(hit.x-e,hit.z,tilt))/(2*e)
      close(-hit.normal.x/hit.normal.y,slope,.00001)
      assert(!wet.intersect(pos(hit.x,hit.y+.01,hit.z),pos(hit.x,hit.y-.01,hit.z),tilt))
    }
  }
  wet.setWave()
})

test('lower balconies, walks off either upper lip and a jump while aiming stay dry',()=>{
  for(const side of [-1,1])for(const hz of [15,60,120]){
    for(const [x,y,jump,allowed] of [[6.22,8.419,false,true],[6.22,8.419,true,false],
      [6.22,side<0?4.9:4.2,true,true],[6.22,side<0?4.9:4.2,false,true],[.12,0,true,false]]){
      const sim=simAt(side*x,y)
      sim.allowWine=allowed
      const p=sim.player
      for(let i=0;i<hz*2.73;i++){
        wet.rotate(1.86+.18*(i+1)/hz)
        sim.step(1/hz,{jump:jump&&i===0,move:i<hz*.83?-side:0})
        assert(!sim.contact&&sim.arc!=='surface')
        if(p.y>4.2&&p.y<rimHeight)assert(wet.wall(p.x,p.y,p.z)>.2)
      }
      assert(p.grounded)
    }
  }
})
test('a return cannot re-arm the wine on the way down, even with the jump button held',()=>{
  const s=simAt(6.32,8.419)
  s.allowWine=true
  const launch=()=>{
    for(let i=0;i<140&&!s.contact;i++)s.step(1/60,{jump:i===0})
    assert.equal(s.contact?.arc,'surface')
  }
  launch()
  s.surface(wet.release({x:0,vx:0,z:0,face:1},'surface',0))
  assert(!s.contact&&!s.player.touch)
  for(let i=0;i<140;i++){
    s.step(1/60,{jump:true})
    assert(!s.contact&&!s.player.touch)
  }
  assert(s.player.grounded&&s.player.platform==='floor')
  s.step(1/60)
  // Even a fresh press after landing is only a normal floor jump.
  for(let i=0;i<90;i++){
    s.step(1/60,{jump:i===0})
    assert(!s.contact&&s.player.y<3.2)
  }
  climb(s,command=>s.step(1/60,command),-1)
  launch()
})

test('reversing at take-off can cancel a gallery dive and return to dry land',()=>{
  for(const side of [-1,1])for(const y of [8.419,side<0?4.9:4.2]){
    const sim=simAt(side*6.2,y)
    sim.allowWine=true
    let z=sim.player.z
    for(let i=0;i<240;i++){
      wet.rotate((i+1)*.18/120)
      sim.step(1/120,{jump:i===0,move:i<12?-side:side})
      assert(!sim.contact)
      assert(Math.abs(z-sim.player.z)<.178)
      z=sim.player.z
      if(sim.player.grounded)break
    }
    assert(sim.player.grounded)
  }
})
test('both ground doors require a climb, then a running or standing leap crosses the turning rim',()=>{
  for(const id of ['lower14','lower0','upper0'])for(const fps of [20,60,120])for(const running of [false,true]){
    const sim=createDynamics(ports.find(p=>p.id===id))
    sim.membrane=wet
    const side=Math.sign(sim.player.x)
    const tick=input=>{
      wet.rotate((sim.time+1/fps)*.18)
      sim.step(1/fps,input)
      assert(!sim.events.some(e=>e.type==='recover'))
    }
    const p=climb(sim,tick,side,fps,running)
    assert(!sim.contact&&p.y===8.419)
    assert(running?p.vx*side<0:p.vx===0)
    let top=p.y
    for(let i=0;i<fps*2&&!sim.contact;i++){
      tick({move:running?-side:0,jump:!i})
      top=Math.max(top,p.y)
    }
    assert(top>rimHeight)
    assert.equal(sim.contact?.arc,'surface')
    assert.equal(sim.contact.route,'rim')
    assert(sim.contact.normal.y>.97&&sim.contact.vy<0)
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {normals} from './wine-geometry.mjs'
import {createMembrane,insidePoint,jumpRoute,leaving,rimHeight} from '../web/membrane.mjs'
import {createDynamics} from '../web/dynamics.mjs'

const wet=createMembrane(normals)
const simulate=(x,y=0)=>{
  const sim=createDynamics({x,y,face:x>0?-1:1})
  sim.membrane=wet;sim.allowWine=true
  return sim
}
test('The rotating liquid volume rejects air above the wine and empty space behind it',()=>{
  assert.equal(normals.length,15)
  assert.ok(wet.gap({x:0,y:7.8,z:-1},0)>0)
  assert.ok(wet.gap({x:0,y:6,z:-1},0)<0)
  assert.ok(wet.gap({x:0,y:7,z:3.6},0)>0)
  assert.ok(wet.gap({x:2,y:7.69,z:-1},-.12)>0)
  assert.ok(wet.gap({x:2,y:7.69,z:-1},.12)<0)
})
test('Ordinary jumps, a downward dismount and jogging past the fountain stay dry',()=>{
  for(const [x,y,keys] of [[8.9,0,{jump:true}],[6.2,4.2,{jump:true,down:true}],[6.1,4.2,{jump:true,move:1}],[-2.1,0,{move:1}]]){
    const sim=simulate(x,y)
    for(let i=0;i<120;i++){
      sim.step(1/60,keys)
      assert(!sim.contact&&!sim.route)
    }
  }
})
test('the whole floor including the former jets stays dry on single and repeated jumps',()=>{
  for(const side of [-1,1])for(const x of [0,1.79,1.8,1.81,2.58,2.88,3.18])for(const move of [0,-side,side]){
    const sim=simulate(x*side)
    assert.equal(jumpRoute(sim.player,move),'')
    for(let i=0;i<240;i++){
      sim.step(1/60,{jump:i===0||sim.player.grounded&&Math.abs(sim.player.x)<3.2,move})
      assert(!sim.contact&&sim.arc!=='surface')
      assert(sim.player.y<3.1)
    }
  }
})
test('only the upper galleries cross the physical opening before reaching the wine',()=>{
  let trials=0
  for(const s of [-1,1])for(const hz of [15,60,120])for(const angle of [0,.18,.42,.61,.88,1.09]){
    for(const [x,y,move] of [[5.65,8.419,-s],[6.6,8.419,0],[7.31,8.419,-s],[7.31,8.419,0]]){
      trials++
      const sim=simulate(x*s,y),p=sim.player
      assert.equal(jumpRoute(p,move),'rim')
      let clearance=0,peak=0
      for(let i=0;i<hz*1.94&&!sim.contact;i++){
        const last={...p}
        wet.rotate(angle+.18*(i+1)/hz)
        sim.step(1/hz,{jump:i===0,move})
        peak=Math.max(peak,p.y)
        if(p.y<rimHeight&&last.y>=rimHeight){
          assert(wet.throughRim(last,p))
          clearance++
        }
      }
      const q=sim.contact
      assert(q&&q.arc==='surface'&&q.vy<0&&q.normal.y>.97,JSON.stringify({s,x,y,move,hz,angle}))
      assert.equal(clearance,1)
      assert(peak>rimHeight+.97)
      assert(Math.abs(wet.gap(q,sim.liquid))<.035)
      assert(wet.opening(q.x,q.z)>.3)
      const u=insidePoint(q)
      assert(Math.abs(u.x)<5&&u.y<3.54&&Math.abs(u.z)<1.25)
    }
  }
  assert.equal(trials,144)
})
test('victory and rescue share the top exit and clear the moving lip before landing',()=>{
  for(const angle of [0,.21,.47,.627,.97])for(const defeat of [true,false])for(const x of [-9,0,9]){
    wet.rotate(angle)
    const sim=simulate(0)
    const point=wet.release({x,y:3.54,z:x/9,vx:1,vy:1,face:1},'surface',.06,defeat)
    assert(Math.abs(wet.gap(point,.06))<.00002)
    assert.equal(point.defeat,defeat)
    sim.resume();sim.surface(point)
    const p=sim.player
    let clear=false
    for(let i=0;i<240&&!p.grounded;i++){
      const last={...p}
      wet.rotate(angle+(i+1)*.18/120)
      sim.step(1/120)
      assert(!sim.contact)
      if(last.y<rimHeight&&p.y>=rimHeight){
        assert(wet.throughRim(p,last))
        clear=true
      }
      if(last.y>=rimHeight&&p.y<rimHeight)assert(!wet.throughRim(last,p,0))
      assert(Math.abs(p.z-last.z)<.205,JSON.stringify([point,last,p.z]))
    }
    assert(clear&&p.grounded&&p.z===3.6)
  }
})
test('only sustained upward swimming is eligible for release',()=>{
  for(const edge of ['west','east','base','front','back','']){
    const p={x:11,y:3.54,z:1.25,vx:2,vy:0}
    assert.throws(()=>wet.release(p,edge,.06),RangeError)
    for(const raw of [{},{move:1},{lift:-1},{depth:1},{depth:-1},{boost:true}])
      assert.equal(leaving(p,null,raw).edge,'')
    assert.equal(leaving(p,null,{lift:1}).edge,'surface')
  }
})

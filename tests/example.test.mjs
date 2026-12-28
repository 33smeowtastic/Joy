import test from 'node:test'
import assert from 'node:assert/strict'
import {sample} from '../scripts/example.mjs'
import {createDynamics} from '../web/dynamics.mjs'

test('the diagram ships with local resources, license and notice',()=>{
  const files=sample()
  const page=files.get('index.html').bytes.toString()
  for(const [,url] of page.matchAll(/(?:href|src)="([^"]+)"/g)){
    assert(url.startsWith('./'))
    assert(files.has(url.slice(2)),url)
  }
  for(const n of ['web/dynamics.mjs','web/membrane.mjs','LICENSE','NOTICE.md']){
    assert(files.get(n).bytes.length>0)
  }
  assert.deepEqual([...files.keys()].filter(name=>name.startsWith('web/')),
    ['web/dynamics.mjs','web/membrane.mjs'])
})

for(const reduced of [false,true]){
  test('the opening step, drop and reset work with reduced motion '+reduced,()=>{
    const sim=createDynamics({x:-11.1,reduced})
    const advance=(n,buttons={})=>{for(let i=0;i<n;i++)sim.step(1/60,buttons)}
    advance(27,{move:1})
    advance(5)
    advance(1,{jump:true})
    advance(72)
    assert.equal(sim.player.platform,'west1')
    assert(sim.angle>0)
    advance(1,{down:true,jump:true})
    advance(70,{down:true})
    assert.equal(sim.player.platform,'floor')
    sim.reset()
    assert.equal(sim.player.x,-11.1)
    assert.equal(sim.angle,0)
    assert.equal(sim.started,false)
  })
}

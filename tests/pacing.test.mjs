import test from 'node:test'
import assert from 'node:assert/strict'
import {createPacing} from '../web/pacing.mjs'
test('fractional refresh rates retain the presentation budget and actual elapsed time',()=>{
  for(const display of [24,30,50,59.94,60,75,90,120,144,165,240]){
    for(const rate of [60,30,18]){
      const c=createPacing()
      c.reset(35)
      let frames=0,seconds=0,previous=35
      for(let tick=1;tick<=Math.round(display*3);tick++){
        const now=35+tick*1000/display
        const dt=c.frame(now,rate)
        if(!dt)continue
        frames++
        assert.ok(Math.abs(dt-(now-previous)*.001)<.00001)
        previous=now
        seconds+=dt
      }
      assert.ok(Math.abs(frames-Math.min(rate,display)*3)<=1,[display,rate,frames])
      assert.ok(Math.abs(seconds-3)<.061)
    }
  }
})
test('alternating frame delivery at 60 Hz does not settle into a half-rate loop',()=>{
  for(const wobble of [.71,1.2,1.7,2.25])for(const sign of [1,-1]){
    const c=createPacing()
    c.reset(0)
    let seconds=0
    for(let tick=1;tick<=240;tick++){
      const dt=c.frame(tick*1000/60+sign*(tick%2?-wobble:wobble),60)
      assert(dt>0&&dt<.022,[tick,wobble,sign,dt])
      seconds+=dt
    }
    assert(Math.abs(seconds-4)<.003)
  }
})
test('after a stall, pausing and returning do not accrue a queue of catch-up frames',()=>{
  const c=createPacing()
  c.reset(5)
  assert.equal(c.frame(1005,60),1)
  assert.equal(c.frame(1010,60),0)
  assert.equal(c.frame(1011,30),0)
  c.reset(30050)
  assert.equal(c.frame(30063,60),0)
  assert.equal(c.frame(30067,60),.017)
})

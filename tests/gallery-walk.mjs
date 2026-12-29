import assert from 'node:assert/strict'

// Drive only normal movement and distinct jump presses. This works with
// either the fixed-step room or the integrated camera / crossing harness.
export function climb(sim,step,side,fps=60,running=false){
  const p=sim.player,wing=side<0?'west':'east'
  assert(side===-1||side===1)
  assert(p.grounded)
  function walk(x,stop){
    const move=Math.sign(x-p.x)
    for(let i=0;i<fps*6;i++){
      const speed=Math.max(0,move*p.vx)
      const brake=stop?speed*speed/74:0
      if(move*(x-p.x)<=brake+.5*speed/fps)break
      step({move})
      assert(p.grounded&&!sim.contact,'walk missed the gallery')
    }
    if(stop)for(let i=0;i<fps*.26;i++)step({})
    assert(Math.abs(p.x-x)<.31,'walk overshot '+x+' and came to '+p.x)
    if(stop)assert.equal(p.vx,0)
  }
  if(p.platform==='floor'){
    walk(side*9.47,true)
    for(let level=1;level<=4;level++){
      step({jump:true})
      assert(!p.grounded&&!sim.contact)
      for(let i=0;i<fps*1.6&&!p.grounded;i++)step({})
      assert.equal(p.platform,wing+level)
      step({})
    }
  }
  assert.equal(p.platform,wing+4)
  walk(side*6.44,!running)
  assert.equal(p.platform,wing+4)
  return p
}

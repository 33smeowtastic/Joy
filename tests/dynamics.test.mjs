import assert from 'node:assert/strict';
import test from 'node:test';
import {createDynamics, platforms} from '../web/dynamics.mjs';
import {ports} from '../web/ports.mjs';

const tick=1/120;
const advance=(sim,n,input={})=>{
  for(let i=0;i<n;i++) sim.step(tick,input);
};
const near=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,`${a} ≠ ${b}`);

test('all thresholds spawn on a supported surface; waiting and settings never release the latch',()=>{
  for(const port of ports) {
    const s=createDynamics(port);
    const before=structuredClone(s.bodies);
    advance(s,160,{reduced:true,move:.015});
    advance(s,160,{reduced:false});
    assert.equal(s.started,false);
    assert.equal(s.player.grounded,true);
    assert.notEqual(s.player.x,0);
    near(s.player.x,port.x);
    near(s.player.y,port.y);
    near(s.angle,0);
    near(s.heave,0);
    assert.deepEqual(s.bodies,before);
  }
});

test('latch takes up slack, drops, rebounds, settles, and never retriggers',()=>{
  for(const command of [{move:1},{jump:true},{action:true},{down:true}]) {
    const s=createDynamics();
    const heights=[],messages=[];
    for(let i=0;i<400;i++) {
      s.step(tick,i%140===0?command:{});
      messages.push(...s.events);
      heights.push(s.heave);
    }
    assert.ok(heights[11]>.035);
    const speed=(i)=>(heights[i]-heights[i-1])/tick;
    assert.ok(speed(29)<-4 && speed(44)>-2 && speed(52)>0);
    assert.ok(heights[47]<-.62 && heights[70]>-.49);
    near(s.heave,-.515);
    assert.equal(messages.filter(m=>m.type==='drop').length,1);
  }
});

test('from each low wall a sustained uphill run can return to stable, level ground',()=>{
  for(const dir of [-1,1]) {
    const s=createDynamics({x:dir*12.3});
    advance(s,500,{action:true});
    assert.ok(dir*s.angle<-.09);
    near(s.liquid+s.angle,0,.004);
    // Release by position. Five seconds is a stall guard for the uphill
    // walk, not the duration for which the direction is held.
    for(let n=0;n<5/tick && dir*s.player.x>.38;n++) s.step(tick,{move:-dir});
    assert.ok(Math.abs(s.player.x)<=.38,'reach the centre unassisted');
    advance(s,360);
    assert.ok(Math.abs(s.player.x)<.5);
    near(s.angle,0,.001);
    near(s.player.vx,0);
    near(s.liquid,0,.005);
    const x=s.player.x;
    advance(s,120);
    near(s.player.x,x);
  }
});

function jumpToDeck(s,down) {
  let maxDepth=0,dz=0;
  for(let i=0;i<200;i++) {
    const last=s.player.z;
    s.step(tick,{jump:i===0,down});
    const p=s.player;
    assert.ok(Math.abs(p.z-last)<.18,'no snapping between depth lanes');
    assert.ok(Math.abs(p.z-last-dz)<.05,'accelerate and brake on each bend');
    dz=p.z-last;
    maxDepth=Math.max(maxDepth,p.z);
    if(p.z<5.03) for(const d of platforms) {
      if(d.y<=p.y || p.x<d.min || p.x>d.max) continue;
      assert.ok(d.y-p.y>=.75+.86,'clear gallery skirt and ears');
      if(p.z<4.53) assert.ok(d.y-p.y>=.75+.70+.25-.001,'head must fit under the full skirt');
    }
    if(p.grounded) {
      assert.ok(maxDepth>5);
      assert.equal(s.events.filter(e=>e.type==='land').length,1,'one footfall at touchdown');
      near(p.z,3.6);
      return p.platform;
    }
  }
  assert.fail('no landing');
}

test('the two four-stage routes have an unobstructed return path',()=>{
  for(const [side,dir] of [['west',-1],['east',1]]) {
    const s=createDynamics({x:9.4*dir});
    for(const level of [1,2,3,4,3,2,1,0]) {
      const down=s.player.platform===side+(level+1);
      assert.equal(jumpToDeck(s,down),level?side+level:'floor');
      advance(s,12);
    }
    near(s.player.y,0);
  }
});

test('the low western ceiling and the far eastern rim allow both ends of the upper drum',()=>{
  for(const [side,dir] of [['west',-1],['east',1]]) for(const x of [9.025,10.1,11.15]){
    const s=createDynamics({x:x*dir,y:8.419});
    for(const level of [3,2,3,4]){
      const down=s.player.platform===side+(level+1);
      assert.equal(jumpToDeck(s,down),side+level);
      advance(s,12);
    }
  }
});

test('a step, a held sprint and an unassisted low glide have different speed profiles',()=>{
  for(const side of [-1,1])for(const reduced of [true,false]){
    const sim=createDynamics({x:0,face:side,reduced})
    const p=sim.player
    const run=(n,command)=>{for(let i=0;i<n;i++)sim.step(tick,command)}
    run(38,{move:side})
    assert(p.vx*side>2.5&&p.vx*side<3.2&&!p.sprinting)
    run(43,{move:side,boost:true})
    assert(p.sprinting&&!p.sliding&&p.vx*side>5.8)
    run(31,{move:side})
    assert(!p.sprinting&&p.vx*side<3.5)
    run(24,{})
    const x=p.x
    run(1,{slideTap:true})
    run(28,{})
    assert(p.sliding&&p.vx*side>3&&p.vx*side<5)
    run(80,{})
    assert(!p.sliding&&p.vx===0&&Math.abs(p.x-x)>1.3)
    run(255,{move:side,down:true})
    assert(p.braced&&p.sliding)
    run(42,{move:-side,down:true})
    assert(!p.braced&&p.vx*side<0)
  }
})

test('the chest stops the top landing only, leaving the lower corridor and return route open',()=>{
  for(const y of [0,4.9,8.419]){
    const s=createDynamics({x:-10,y})
    for(let i=0;i<150;i++)s.step(tick,{move:-1,boost:true})
    assert.equal(s.player.x,y===8.419?-11.22:-12.3)
    for(let i=0;i<32;i++)s.step(tick,{move:1})
    assert(s.player.vx>2)
  }
})

test('a downhill slide jump skips the first drum in either direction and either motion setting',()=>{
  for(const dir of [-1,1]) for(const reduced of [true,false]) {
    const s=createDynamics({x:-11.1*dir,reduced});
    for(let i=0;i<600&&!s.player.charged;i++) s.step(tick,{move:dir,down:true});
    assert.ok(s.player.charged);
    assert.ok(s.player.vx*dir>5.9 && s.angle*dir<0);
    s.step(tick,{move:dir,jump:true});
    assert.ok(s.events.some(e=>e.type==='vault'));
    for(let i=0;i<220&&!s.player.grounded;i++) s.step(tick,{move:dir});
    assert.equal(s.player.platform,dir>0?'east2':'west2');
    if(reduced) assert.ok(Math.abs(s.angle)<.04 && Math.abs(s.heave)<.2);
  }
});

test('reversals transfer momentum between loads without overlap, angle runaway or event storms',()=>{
  const s=createDynamics();
  let wet=0,hits=0,crossed=false,rolling=false,rocking=false;
  function inspect(move) {
    const previous=s.bodies[0].vx;
    s.step(tick,{move});
    if(previous*s.bodies[0].vx<0) crossed=true;
    assert.ok(Math.abs(s.angle)<=.12 && Math.abs(s.omega)<=.36);
    assert.ok(Math.abs(s.liquid)<=.26);
    assert.ok(s.events.length<=6);
    for(const event of s.events) {
      if(event.type==='splash') wet++;
      if(event.type==='hit') hits++;
    }
    for(const a of s.bodies) {
      assert.ok(a.x-a.extent>=a.min-1e-6 && a.x+a.extent<=a.max+1e-6);
      if(a.kind==='barrel'&&Math.abs(a.roll)>2) rolling=true;
      if(a.kind==='bottle'&&Math.abs(a.roll)>.055) rocking=true;
      for(const b of s.bodies) {
        if(a===b || a.deck!==b.deck) continue;
        assert.ok(Math.abs(a.x-b.x)+1e-6>=a.extent+b.extent);
      }
    }
  }
  // A change of heading near the centre does not reverse the load.
  // Visit both doors in every cycle and verify the room actually tips.
  for(let cycle=0;cycle<3;cycle++) for(const dir of [1,-1]) {
    for(let i=0;i<12/tick && dir*s.player.x<11.1;i++)inspect(dir);
    assert.ok(dir*s.player.x>=11.1);
    for(let i=0;i<150;i++)inspect(0);
    assert.ok(dir*s.angle<-.09);
  }
  assert.ok(crossed && rolling && rocking);
  assert.ok(hits>1 && wet>1 && hits<80);
});

test('identical input at 30, 60 and 144 Hz, including sub-tick presses and long frame recovery',()=>{
  const replay=hz=>{
    const s=createDynamics();
    for(const input of [{move:1},{move:1,down:true},{move:1,jump:true},{move:-1},{}]) {
      for(let i=0;i<hz;i++) s.step(1/hz,input);
    }
    return [s.angle,s.heave,s.liquid,s.player,s.bodies];
  };
  assert.deepEqual(replay(30),replay(60));
  assert.deepEqual(replay(60),replay(144));
  const s=createDynamics();
  s.step(1/300,{jump:true});
  s.step(1/180,{jump:false});
  assert.equal(s.player.grounded,false);
  s.step(30,{move:1});
  assert.ok(s.time<.15);
  s.player.x=NaN;
  s.step(tick);
  assert.ok(s.events.some(e=>e.type==='recover'));
  assert.ok(Number.isFinite(s.angle+s.liquid+s.player.x));
});

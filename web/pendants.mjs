import {airSteer,flightDepth} from './membrane.mjs'

// Indexed annular track. A registry slot is a physical tooth number, never a URL
// parameter. Existing mounts keep their angle and link when a new one is added.
// Use suspension(key, slot, materials) in studio/pendants.py, then model in
// its returned payload space (+Z faces the player, y=0 at the hit centre).
// The optional animate(root) hook returns a function of lid openness [0,1].
// For another 1.8 m wide payload leave at least one empty tooth on each side.
export const MODULES = Object.freeze([
  { id:'silverdemon', key:'Silver', slot:18, zh:'银翼恶魔整理货架', en:'SilverDemon',
    url:'https://silverdemon.game.brothforge.com/' },
  { id:'glintile', key:'Glint', slot:6, zh:'点灯匣', en:'Glintile',
    url:'https://glintile.game.brothforge.com/' },
].map(Object.freeze));

const TEETH = 24, PITCH = Math.PI*2/TEETH, R = 5.65, TOP = 8.98;
// Stop the last link high enough to leave the ears clear in the landing shot.
const home = 3.874, travel = 2.67;
const wrap = n => ((n % TEETH) + TEETH) % TEETH;
const clamp = (n,lo=0,hi=1) => Math.min(hi,Math.max(lo,n));
const ease = n => (n=clamp(n), n*n*(3-2*n));
const cam = u => .31*u + .69*ease(u/.78);
const governor = (t,from,ratio,hold) => {
  const rate=from+(ratio-from)*ease(t/.072);
  return rate+(1-rate)*ease((t-hold)/.173);
};
const normalRates=[1,.76,1.24,.45,1.54,.16,1.83,0,2.1];
const quietRates=[1,.76,1.24,.45,1.45,.16,0];
const fork = (root,name) => {
  const node = root.getObjectByName(name);
  if (!node) throw new Error('Joy hoist missing '+name);
  return node;
};

function painter(root,key) {
  if (key==='Silver') {
    const lid = fork(root,'Joy_Silver_Lid');
    return open => { lid.rotation.y = -1.18*open; };
  }
  if (key==='Glint') {
    const shade = fork(root,'Joy_Glint_Shade');
    const bowl = fork(root,'Joy_Glint_Bowl');
    const lights = {};
    root.traverse(node => {
      const name = node.material?.name;
      if (name?.startsWith('JoyLift_')) lights[name.slice(8)] = node.material;
    });
    return open => {
      shade.position.y = .08*open;
      bowl.position.y = -.067*open;
      const glow = ease((open-.07)*1.2);
      if (lights.star) lights.star.emissiveIntensity = .025 + 3.6*(1-glow);
      if (lights.heart) lights.heart.emissiveIntensity = .015 + 4.2*glow;
      if (lights.centre) lights.centre.emissiveIntensity = 3.2 + .95*glow;
    };
  }
  return () => {};
}

export function createPendants(sceneRoot,{tick=()=>{},modules=MODULES}={}) {
  const rotor = fork(sceneRoot,'JoyRotor'), pawl = fork(sceneRoot,'JoyPawl');
  const wheel=fork(sceneRoot,'JoyRingGear'),pinion=fork(sceneRoot,'JoyPinion'),click=fork(sceneRoot,'JoyClick');
  let rotation=0;
  const targets = [], ids = new Set(), slots = new Set(), keys = new Set();
  const trucks = modules.map(({id,key,slot,animate}) => {
    if (!id || ids.has(id) || !key || keys.has(key) || !Number.isInteger(slot) || wrap(slot)!==slot || slots.has(slot))
      throw new Error('Duplicate module or invalid track index: '+id);
    ids.add(id); slots.add(slot); keys.add(key);
    const mount = name => fork(sceneRoot,'Joy_'+key+'_'+name);
    const target = {id,x:0,y:0,z:0,front:false,ready:false};
    targets.push(target);
    return {id,slot,target,radius:key==='Glint'?.73:.90,truck:mount('Truck'),swing:mount('Suspension'),
      wire:mount('Wire'),payload:mount('Payload'),paint:animate?.(sceneRoot) ?? painter(sceneRoot,key),
      roll:0,yaw:0,vRoll:0,vYaw:0,seed:slot*3.81,weight:key==='Silver' ? 1.17 : .98};
  });
  let index = 0, travelIndex = 0, next = null, selected = null;
  let phase = 'idle', timer = 0, age = 0, tooth = 0, teeth = 0, sign = 0;
  let winch = 0, opening = 0, spring = 0, tracking = null;
  function enter(mode) { phase = mode; timer = 0; }

  function indexToModule() {
    selected = next?.hit ?? null;
    if (!next) {
      enter('idle'); tick('lock');
      return;
    }
    teeth = Math.abs(next.distance);
    sign = Math.sign(next.distance);
    next = null;
    tooth = 0;
    if (!teeth) { dock(); return; }
    enter('turn');
    tick('release');
  }
  function dock() {
    if (selected) {
      enter('lower');
      tick('release');
    } else {
      enter('idle');
    }
  }
  function moveTo(request) {
    next = request;
    tracking=request ? trucks.find(t=>wrap(index+request.distance+t.slot)===0)?.target:null;
    if (selected) {
      // The chain must retract completely before the pawl disengages.
      enter('lift');
      tick('release');
    } else {
      indexToModule();
    }
    return true;
  }
  function turn(dir=1) {
    if (phase!=='idle') return false;
    const s = dir<0 ? -1 : 1;
    let step = TEETH;
    for (const item of trucks) {
      const delta = wrap((index+item.slot)*s);
      if (delta>0 && delta<step) step = delta;
    }
    if (step===TEETH) return false;
    // A positive command brings the next module from the right. Half a
    // revolution has two equivalent paths, so retain the requested direction.
    return moveTo({distance:-s*step});
  }
  // Park the front carriage on a real tooth before the upward crossing.
  // Search both directions as new attachments can occupy any of the 24 slots.
  let parked=0, parkedId=null;
  function park(){
    if(phase!=='idle'||parked||parkedId)return false;
    parkedId=selected;
    let optimum=-1;
    for(let d=0;d<=TEETH/2;d++){
      for(const sense of [1,-1]){
        const step=d*sense;
        const clear=Math.min(...trucks.map(p=>{
          const tooth=wrap(index+p.slot+step);
          return Math.min(tooth,TEETH-tooth);
        }));
        if(clear>optimum){parked=step;optimum=clear;}
        if(clear>=5)break;
      }
      if(optimum>=5)break;
    }
    return (parked||selected)?moveTo({distance:parked}):false;
  }
  function restore(){
    if((!parked&&!parkedId)||phase!=='idle')return false;
    const distance=-parked,hit=parkedId;
    parked=0;parkedId=null;
    return moveTo({distance,hit});
  }
  function hit(id) {
    const item = trucks.find(p => p.id===id);
    if (!item || item.target.z < -1.15 || phase!=='idle' || selected===id) return false;
    const diff = wrap(-item.slot-index);
    return moveTo({hit:id,distance:diff > TEETH/2 ? diff-TEETH : diff});
  }
  function resumeDock(id){
    const cart=trucks.find(p=>p.id===id);
    if(!cart||phase!=='idle')return false;
    index=travelIndex=wrap(-cart.slot);
    rotation=index*PITCH;
    selected=id;tracking=cart.target;
    winch=opening=1;
    update(0);
    return true;
  }
  function raise() {
    if (!selected || phase!=='idle') return false;
    return moveTo(null);
  }

  // A mild brake on the escapement can let a swimmer cross first. If the
  // chain is there already, advance it instead. Never reverse a tooth, move
  // a carriage off the track, or change the player's launch time.
  let flight=null,shift=1,since=-1,fromRate=1,hold=0;
  const period=(n,reduced)=>(reduced?.069:.153)+(n===0||n===teeth-1?.033:0);
  function yieldTrack(route,p,dt,reduced,move){
    if(!p||route!=='drift'){flight=null;return}
    if(flight?.route!==route){
      // Only a dry fall crosses the chain race. A dive from either
      // upper gallery clears the rail from above.
      flight={route,t:0,from:3.6};
    }
    flight.laneZ=p.z;
    flight.t+=dt;
    // A jump can be abandoned in mid-air. Replan on a direction change,
    // starting at the *current* drive speed rather than snapping back.
    const intent=move;
    if(phase!=='turn'||flight.t>1.1||(flight.intent!=null&&Math.abs(intent-flight.intent)<.25))return;
    flight.intent=intent;
    const h=1/120,path=[],f={...flight},v={x:p.x,y:p.y,vx:p.vx,vy:p.vy};
    // Project only the short crossing of the annulus. The depth arc, including
    // the raised lip and the variable throw on exit, comes from the game.
    let z=p.z;
    for(let t=dt;t<1.15&&v.y>2.98;t+=h){
      if(!intent&&Math.hypot(v.x,z+1)<R-2)break;
      path.push({x:v.x,y:v.y,z,t});
      airSteer(v,f,move,h);
      v.x+=v.vx*h;
      v.y+=(v.vy-10*h)*h;
      v.vy-=20*h;
      z=flightDepth(v,f,h);
    }
    let best=-Infinity;
    fromRate=governor(age-since,fromRate,shift,hold);
    shift=1;since=age;
    const span=clamp((path.at(-1)?.t??0)-.05,.37,1);
    // A cancelled jump may cross the same chain a second time. If a
    // uniform change cannot clear both passes, release the brake earlier.
    plan:for(const duration of [span,.22,.36,.49])for(const ratio of reduced?quietRates:normalRates){
      let n=tooth,time=timer,margin=Infinity,previous=0;
      for(const {x,y,z,t} of path){
        time+=(t-previous)*governor((previous+t)*.5,fromRate,ratio,duration);
        previous=t;
        while(n<teeth&&time>=period(n,reduced)){time-=period(n,reduced);n++}
        if(n>=teeth)break;
        const at=index+sign*(n-tooth+cam(time/period(n,reduced)));
        for(const cart of trucks){
          const a=PITCH*(at+cart.slot);
          const roll=clamp(cart.roll+cart.vRoll*Math.min(t,.18),-.144,.144);
          const sway=clamp(TOP-y-.42,0,home)*Math.sin(roll);
          const d=Math.hypot(x-R*Math.sin(a)-sway,z+1-R*Math.cos(a));
          // The raised shell ends below 6.25 m. Above it only the clevis,
          // wire and small truck remain. Allow for head, tail and swing.
          const clearance=y<6.25?cart.radius+.52:.65;
          margin=Math.min(margin,d-clearance);
        }
      }
      if(margin>best){best=margin;shift=ratio;hold=duration}
      if(best>=0)break plan;
    }
  }

  function advance(dt,angle,reduced) {
    timer += dt*(phase==='turn'&&age-since<hold+.173?
      governor(age-since+.5*dt,fromRate,shift,hold):1);
    age += dt;
    if(phase!=='turn')since=-2;
    spring = 0;
    if (phase==='turn') {
      const duration = period(tooth,reduced);
      const u = clamp(timer/duration);
      // Cam profile accelerates, brakes against the pawl and leaves a short
      // dwell. A moving base rate keeps the carriage from stopping mid-orbit.
      travelIndex = index + sign*cam(u);
      spring = sign * .331 * ease(u/.75) * (1-ease((u-.75)*5));
      if (u===1) {
        index = wrap(index+sign);
        travelIndex = index;
        for (const item of trucks) {
          const a = (index+item.slot)*PITCH;
          item.vRoll += .033*sign*Math.cos(a);
          item.vYaw += .061*sign;
        }
        tooth++;
        timer -= duration;
        if (tooth===teeth) { tick('lock'); dock(); }
        else tick('tick');
      }
    } else if (phase==='lower') {
      const u = timer/(reduced ? .49 : 1.18);
      winch = ease(u/.77)+ (reduced ? 0 : .017*Math.sin(14*(u-.77))*ease((u-.77)*12)*(1-ease((u-.83)/.17)));
      opening = ease((u-.64)/.36);
      if (u>=1) {
        winch = opening = 1;
        enter('idle'); tick('land');
      }
    } else if (phase==='lift') {
      const u = timer/(reduced ? .43 : .97);
      opening = 1-ease(u/.33);
      winch = 1-ease((u-.21)/.79);
      if (u>=1) {
        winch = opening = 0;
        indexToModule();
      }
    }
    for (const p of trucks) {
      const lowered = selected===p.id ? winch : 0;
      const a = (p.slot+travelIndex)*PITCH;
      const drive = phase==='turn' ? -sign*Math.cos(a)*.1 : 0;
      const goal = -angle*(1-.57*lowered) +
        (reduced ? 0 : .013*Math.sin(age*1.37+p.seed)+drive);
      // Damped roll of the suspension and torsion of the swivel are independent.
      const k = (9.81*5.7)/((home+travel*lowered)*p.weight);
      p.vRoll += (k*(goal-p.roll) - (2.54+lowered*1.33)*p.vRoll)*dt;
      const roll = p.roll + p.vRoll*dt;
      // A rubber stop protects the gallery lip during an abrupt reversal.
      if (Math.abs(roll) > .144) p.vRoll *= -.12;
      p.roll = clamp(roll,-.144,.144);
      const yaw = -.19*Math.sin(a)+(reduced ? 0 : .042*Math.sin(age*.86+p.seed)+drive*1.87);
      p.vYaw += (14*(yaw-p.yaw) - 3.4*p.vYaw)*dt;
      p.yaw += p.vYaw*dt;
    }
  }

  function update(dt,{angle=0,reduced=false,route='',player,move=0}={}) {
    if(flight||route)yieldTrack(route,player,clamp(dt,0,.2),reduced,move);
    for (let left=clamp(dt,0,.2); left>1e-9;) {
      const step = Math.min(left,1/120);
      advance(step,angle,reduced);
      left -= step;
    }
    // Preserve continuous angles across tooth zero in both Blender and the browser.
    const tau=2*Math.PI;
    const delta=PITCH*travelIndex-rotation;
    rotation+=delta-Math.round(delta/tau)*tau;
    rotor.rotation.y=rotation;
    wheel.rotation.z=-rotation;
    pinion.rotation.z=3*rotation+.185;
    click.rotation.z=1.07*spring;
    pawl.rotation.y = spring;
    for (const p of trucks) {
      const active = selected===p.id;
      const length = home+(active ? travel*winch : 0);
      const a = (p.slot+travelIndex)*PITCH;
      const x = R*Math.sin(a), z = R*Math.cos(a)-1;
      p.truck.position.x = x;
      p.truck.position.z = z;
      p.swing.rotation.z = p.roll;
      p.wire.scale.y = length-2.345;
      p.payload.position.y = -length;
      p.payload.rotation.y = p.yaw;
      p.paint(active ? opening : 0);
      p.target.mountX=x;
      p.target.mountY=TOP-home;
      p.target.x = x + length*Math.sin(p.roll);
      p.target.y = TOP - length*Math.cos(p.roll);
      p.target.z = z;
      p.target.front = phase!=='turn' && wrap(index+p.slot)===0;
      p.target.ready = active && phase==='idle' && opening===1;
    }
  }
  update(0);
  return {targets,turn,hit,raise,update,park,restore,resumeDock,
    carriage(id){return trucks.find(t=>t.id===id)?.truck},
    get rotation(){return rotation;},
    get tracking(){return tracking;},
    get selected(){return selected;},
    get busy(){return phase!=='idle';},
    get ready(){return !this.busy && opening===1 ? selected : null;},
    get phase(){return phase;},
  };
}

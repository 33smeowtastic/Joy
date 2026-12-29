import {jumpRoute,launch,airSteer,flightDepth} from './membrane.mjs'
// Metres, seconds, radians. X right, Y up, +Z towards the audience.
// Both the Blender builder and the collision solver consume these deck edges.
export const platforms = Object.freeze([
  {id: 'floor',  kind: 'floor',   min: -12.7, max: 12.7, y: 0},
  {id: 'west1',  kind: 'step',    min: -10.025, max: -7.775, y: 2.45},
  {id: 'west2',  kind: 'gallery', min: -12.7, max: -5.6, y: 4.9},
  {id: 'west3',  kind: 'step',    min: -11.225, max: -8.975, y: 6.66},
  {id: 'west4',  kind: 'gallery', min: -12.7, max: -5.6, y: 8.419},
  {id: 'east1',  kind: 'step',    min: 7.775, max: 10.025, y: 2.1},
  {id: 'east2',  kind: 'gallery', min: 5.6, max: 12.7, y: 4.2},
  {id: 'east3',  kind: 'step',    min: 8.975, max: 11.225, y: 6.31},
  {id: 'east4',  kind: 'gallery', min: 5.6, max: 12.7, y: 8.419}
].map(deck => Object.freeze({...deck, z: 3.6})));

// Frontmost brass is at z≈5.14 on the east gallery. Leave room for
// the .25 m head probe while taking either drum from below.
// The low brass foot of the left chest occupies the very end of west4.
// Only its approach has a stop. The floor and lower gallery run underneath.
const CHEST_STOP=-11.22, CHEST_CLEAR=7.43;
const H = 1/120, GRAVITY = 9.81, JUMP_G = 20, EDGE = 12.3, LANE = 3.6, APRON = 5.44;
// Feet at y, centre of the head at y+.70, radius .25. The deepest skirt
// is .723 m below its deck. Keep a little daylight above the ears as the
// player returns from the apron, including on the 1.759 m western tier.
const HEADROOM = .70+.25+.75, PUSH_TIME = 16*H;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const approach = (x, goal, max) => x + clamp(goal - x, -max, max);
const smooth = t => (t = clamp(t, 0, 1), t*t*(3-2*t));
const finite = (n, fallback = 0) => Number.isFinite(n) ? n : fallback;
// Count the toe over a drum. The new, lower apex clears the ceiling
// half a tick earlier, before the centre of the boot has cleared the rim.
const supports = (deck, x) => {
  const toe=deck.kind==='step'?.055:.04;
  return x>=deck.min-toe && x<=deck.max+toe;
};
// A curved brass post projects 0.18 m into the inside of the gallery
// at either end. Walk around its front, including the start of a jump.
const galleryLane=(x,deck)=>deck?.kind==='gallery'?
  LANE+.12*smooth((6.36-Math.abs(x))/.36):LANE;
// The two gallery lips project towards the camera. Between them the chain
// hoist occupies the outside of the jump lane, even as it starts to descend.
// Ease behind its entire swing envelope, including a midair turn or a fall.
function jumpLane(x, y, z) {
  const wing = smooth((Math.abs(x)-2.22)/2.38);
  const behind = .32*(1-wing)*smooth((y-.018)/.59);
  return Math.min(z, LANE+(APRON-LANE)*wing)-behind;
}
function supportBelow(x, y) {
  let result = platforms[0];
  for (const deck of platforms) {
    if (deck.y > result.y && deck.y <= y + 1e-6 && supports(deck, x)) result = deck;
  }
  return result;
}

// Time, heave and tangent. One compression before the latch releases, then
// a fast fall, hydraulic braking and short, diminishing counter-strokes.
const DROP = [[0,0,0],[.104,.046,0],[.245,-.285,-4.6],[.398,-.64,0],
  [.586,-.47,0],[.798,-.525,0],[1.1,-.515,0]];
function stroke(t) {
  for (let i=1; i<DROP.length; i++) {
    const [b,y,v] = DROP[i];
    if (b<t) continue;
    const [a,x,u] = DROP[i-1], d=b-a, f=(t-a)/d;
    return x+(y-x)*smooth(f)+f*(1-f)*d*((1-f)*u-f*v);
  }
  return DROP.at(-1)[1];
}

// The copper return strips sit above the door sills. The narrow catch at the
// front keeps fruit and stoppers clear of the landing and follow lanes.
const catchRail=Object.freeze({id:'catch',kind:'catch',min:-5.82,max:5.82,y:.028,z:5.46});
// Paired copper end stops separate the small fruit run from both door
// returns. Keep tall cargo outside the reach of the dock and the throwing hand.
const barSpan=3.63, stopPair=.17;
export const rails=Object.freeze([
  ...[[-12.32,-barSpan-stopPair],[-barSpan,barSpan],[barSpan+stopPair,12.32]].map(([min,max],i)=>Object.freeze({
    id:['westReturn','barReturn','eastReturn'][i],kind:'floor',z:2.65,y:.09,min,max
  })),
  ...platforms.filter(d=>d.kind==='gallery').map(d=>Object.freeze({
    id:d.id,kind:d.kind,z:2.65,y:d.y+.072,
    min:d.id==='west4' ? -11.29 : d.id.startsWith('east') ? 6.8 : d.min+.38,
    max:d.id.startsWith('west') ? -6.8 : d.max-.38
  })),catchRail]);

// Mass, radius, height, rolling/sliding resistance, restitution and acceleration
// after the rotational inertia of the load is taken into account.
const materials={
  barrel: [9,.48,.96,.014,.40,.65],
  bottle: [1.3,.113,.66,.051,.38,0],
  orange: [.32,.16,.32,.009,.67,.714],
  cork:   [.078,.093,.186,.026,.59,.56],
  cup:    [.67,.145,.424,.036,.47,0]
};
function newBodies() {
  const result=[];
  function add(deck,x,kind,size=1,massScale=1) {
    const [m,radius,h,mu,bounce,rolling]=materials[kind], r=radius*size,height=h*size;
    // Stave seams, stamps and stems need not align after the previous shift.
    const phase=x*2.17+deck.y*.86;
    const roll=rolling ? (kind==='cork'?3.06:1.37)*Math.sin(phase) : 0;
    const z=deck.z+(kind==='barrel'||deck===catchRail ? 0 : .053*Math.sin(x*1.27+deck.y*.48));
    result.push({
      kind, x, y:deck.y+height/2, z, size, r, height, roll, vx:0, spin:0,
      lift:0, vy:0, rolling, mass:m*size**3*massScale, mu:mu*massScale**.28,
      bounce, deck, extent:r, min:deck.min,max:deck.max, warm:kind==='cup' && Math.sin(x+deck.y)>0
    });
  }
  for (const rail of rails) {
    if (rail.kind==='floor') {
      for (const item of [
        [-9.83,'cup'],[-8.4,'barrel'],[-6.53,'orange'],[-5.4,'bottle'],
        [-4.85,'cup',.9],[-4.34,'bottle',1.08],[-4.01,'cork'],
        [-2.68,'orange',.69],[-.93,'orange',.63],[2.26,'orange',.73],
        [3.99,'cork'],[4.42,'bottle',.91,.84],[5.12,'bottle',1.13,1.24],
        [6.2,'cup',1.09],[7.4,'barrel',.91,1.45],[8.52,'barrel',.71,.73],[9.54,'cup',.88]
      ]) if(item[0]>rail.min && item[0]<rail.max) add(rail,...item);
    } else if (rail===catchRail) {
      for (const [x,size,isFruit] of [[-4.63,.95,0],[-4.07,.73,1],[-3.64,.91,1],
        [-1.34,1,0],[.69,.95,0],[2.44,.75,1],[3.83,.86,1],[4.56,.91,0]]) {
        add(rail,x,isFruit?'orange':'cork',isFruit?size*.8:size);
      }
    } else {
      const s=Math.sign(rail.min), high=rail.y>8;
      add(rail,s*7.29,'cup',.91);
      add(rail,s*8.24,high&&s>0?'bottle':'barrel',high ? .75:.836);
      add(rail,s*9.48,'orange',.87);
      add(rail,s*10.3,'bottle',.9);
      add(rail,s*10.83,high?'cup':'cork');
      add(rail,rail.id==='west4'?-11.15:s*11.72,high&&s<0?'bottle':'barrel',high ? .77:.64);
    }
  }
  // Each strip is narrower than a pair of loads. Their order cannot reverse.
  return result.sort((a,b)=>a.deck.y-b.deck.y || a.x-b.x);
}

// Fixed chain eyes, separate links and freely moving inner clappers.
export const hangers=Object.freeze([
  [-7.11,4.18,2.59,.882,'lamp'], [7.12,3.48,2.6,1.18,'bell'],
  [-7.15,7.699,2.58,1.16,'bell'], [7.14,7.699,2.62,1.42,'lamp'],
  // Keep the shades above the fully open lid and the lifted coin sprays.
  [-7.78,13.6,2.28,1.54,'lamp'], [7.66,13.6,2.36,1.43,'lamp'],
  [-9.43,13.6,2.23,1.76,'bell'], [9.52,13.6,2.46,1.3,'bell'],
  [-11.58,13.6,.91,2.24,'lamp'], [11.87,13.6,.86,1.34,'lamp']
].map(([x,y,z,length,kind])=>Object.freeze({x,y,z,length,kind})));

function newSwings() {
  return hangers.map((eye,i)=>({...eye,phase:1.89*i,roll:0,spin:0,bob:0,tap:0,cool:0}));
}
function pendulums(swings,sim,alpha,impulse,emit) {
  for (const s of swings) {
    const l=s.length, attenuation=sim.reduced ? .16:1;
    const breeze=.014*attenuation*Math.sin(sim.time*1.64+s.phase);
    const pivot=clamp(alpha*s.y/l*.35,-2.6,2.6);
    // Integrate in the moving frame. Stops keep a full chain swing clear
    // of the annular track and pressure drums, even on abrupt reversals.
    const accel=-GRAVITY/l*Math.sin(s.roll+sim.angle-breeze)+pivot-.94*s.spin;
    s.spin+=H*accel+impulse*(.28+.055*Math.cos(s.phase))*Math.sign(s.x);
    const limit=Math.min(.285,.422/l);
    s.roll+=s.spin*H;
    if(Math.abs(s.roll)>limit) {
      s.roll=Math.sign(s.roll)*limit;
      s.spin*=-.26;
    }
    // Inertia of the striker relative to its glass skirt. Only audible
    // contacts ring, and the second swing is quieter than the first.
    s.cool-=H;
    const lever=s.kind==='bell' ? 1.5+l/.34 : 1.45;
    s.tap+=H*(-36*s.bob-1.9*s.tap-lever*accel)-impulse*.98*Math.sign(s.x);
    s.bob+=H*s.tap;
    const stop=s.kind==='bell' ? .225:.113;
    if(Math.abs(s.bob)>stop){
      s.bob=Math.sign(s.bob)*stop;
      if(s.kind==='bell'&&Math.abs(s.tap)>.45&&s.cool<0){
        emit('chime',{x:s.x+l*Math.sin(s.roll),y:s.y-l*Math.cos(s.roll),z:s.z},Math.abs(s.tap)*.44);
        s.cool=.86;
      }
      s.tap*=-.37;
    }
  }
}

// Impulse about the centre of mass. A low stopper kicks the foot out;
// a rolling cask strikes higher and knocks the neck the opposite way.
function rock(b,deltaV,y) {
  if(b.rolling)return;
  const h=b.height,com=h*(b.kind==='bottle'?.36:.53);
  const lever=clamp(y,.035,.68*h)-com;
  const inertia=.093*h*h+.25*b.r*b.r;
  b.spin-=clamp(.46*deltaV*lever/inertia,-2.4,2.4);
}
function cargo(bodies, angle, omega, alpha, impulse, hit) {
  const tangent = -GRAVITY*Math.sin(angle), normal = GRAVITY*Math.cos(angle);
  for (const b of bodies) {
    const a = tangent + alpha*b.y + omega*omega*b.x;
    const rolling=b.rolling;
    b.previous = b.x;
    // Static and kinetic friction. Include the moment of inertia of the barrel.
    b.vx = approach(b.vx + a*H*(rolling || 1), 0, normal*b.mu*H);
    b.vx = clamp(b.vx*(1-H*(rolling ? .086 : .2)),-4.25,4.25);
    b.x += b.vx*H;
    if (rolling) {
      if (b.kind!=='barrel') {
        const spring=b.kind==='orange' ? .59 : .41;
        b.vy+=impulse*(1.3+.22*Math.sin(b.x*3));
        if (b.deck===catchRail || b.deck.id==='barReturn') b.vy=Math.min(.71,b.vy);
        b.vy-=normal*H;
        b.lift+=b.vy*H;
        if (b.lift<=0) {
          b.lift=0;
          b.vy=b.vy<-.32 ? -spring*b.vy : 0;
        }
        b.y=b.deck.y+b.r+b.lift;
      }
    } else {
      const restore=(b.kind==='cup'?107:72)/b.size;
      b.spin += H*(restore*(-b.roll-angle*.24) - 4.3*b.spin) + impulse*.64*Math.sign(b.x);
      b.roll = clamp(b.roll + b.spin*H, -.26, .26);
      b.extent = b.r*Math.cos(b.roll) + b.height*.5*Math.abs(Math.sin(b.roll));
      b.y = b.deck.y + b.height*.5*Math.cos(b.roll) + b.r*Math.abs(Math.sin(b.roll));
    }
  }
  // Resolve compressive contacts only. Repeated passes keep a row of bottles
  // resting against an end stop from gradually creeping through it.
  for (let pass=0; pass<8; pass++) {
    let active = false;
    for (let i=0; i<bodies.length; i++) {
      const a = bodies[i];
      const b=bodies[i+1];
      if (b?.deck===a.deck) {
        const overlap=a.extent+b.extent-(b.x-a.x);
        if(overlap>1e-6) {
          active=true;
          const inv=1/a.mass+1/b.mass;
          a.x-=overlap/(a.mass*inv);
          b.x+=overlap/(b.mass*inv);
          const closing=a.vx-b.vx;
          if(closing>0) {
            const jn=(1+(!pass && closing>.16 ? Math.min(a.bounce,b.bounce) : 0))*closing/inv;
            a.vx-=jn/a.mass;
            b.vx+=jn/b.mass;
            // Corrective passes transmit compression, never fresh torque.
            if(!pass && closing>.16) {
              const y=a.rolling ? a.r+a.lift : b.rolling ? b.r+b.lift : .4*Math.min(a.height,b.height);
              rock(a,-jn/a.mass,y);
              rock(b,jn/b.mass,y);
            }
            if(closing>.37)hit(a,b,closing,1);
          }
        }
      }
      const stop = clamp(a.x, a.min+a.extent, a.max-a.extent);
      if (a.x===stop) continue;
      active = true;
      const n = Math.sign(a.x-stop);
      a.x = stop;
      if (n*a.vx>0) {
        if (Math.abs(a.vx)>.37) hit(a,null,Math.abs(a.vx),n);
        const incoming=a.vx;
        a.vx *= !pass && Math.abs(a.vx)>.16 ? -a.bounce : 0;
        if(!pass && Math.abs(incoming)>.16)rock(a,a.vx-incoming,.119);
      }
    }
    if (!active) break;
  }
  // Final geometric projection for a light bottle pinned between two heavy
  // barrels. Traverse in both directions so neither end stop can be crossed.
  for (let i=1; i<bodies.length; i++) {
    const a=bodies[i-1], b=bodies[i];
    if (a.deck===b.deck) b.x=Math.max(b.x,a.x+a.extent+b.extent);
  }
  for (let i=bodies.length-1; i>=0; i--) {
    const b=bodies[i], next=bodies[i+1];
    b.x=Math.min(b.x,(b.deck===next?.deck ? next.x-next.extent : b.max)-b.extent);
  }
  // Close the velocity constraint too. A stack compressed against its bumper
  // must not accumulate hidden downhill momentum while its positions are fixed.
  for(const dir of [1,-1]){
    let pinned=false,prev=null;
    for(let i=dir>0?0:bodies.length-1; i>=0&&i<bodies.length; i+=dir){
      const b=bodies[i];
      if(prev?.deck!==b.deck) {
        pinned=(dir>0 ? b.x-b.min : b.max-b.x)<b.extent+.0001;
      } else {
        pinned=pinned && Math.abs(b.x-prev.x)<b.extent+prev.extent+.0001;
      }
      if(pinned && dir*b.vx<0) b.vx=0;
      if(dir*b.vx>.001) pinned=false;
      prev=b;
    }
  }
  for(const b of bodies) {
    if (b.rolling) {
      b.roll -= (b.x-b.previous)/b.r;
      b.spin = -b.vx/b.r;
    } else b.spin=clamp(b.spin,-2.8,2.8);
  }
}

/**
 * Inputs are levels. A jump press is latched, even when the display runs
 * faster than the 120 Hz solver. Clock time is supplied in seconds.
 */
export function createDynamics({x=-11,y=0,face=1,reduced=false}={}) {
  const player = {}, bodies = newBodies(), contacts = new Map();
  const swings = newSwings(), spray=[];
  let seed=1947;
  const sim = {
    player, bodies, swings, spray, events:[], time:0, started:false, reduced, angle:0,
    heave:0, omega:0, liquid:0, slosh:0, step, reset, resume, surface, membrane:null, contact:null, route:"",
    get arc(){return flight?.arc??''},
    // Visual lead time only. Re-evaluate the support when steering off a lip.
    get landingIn(){
      const {x,y,vx,vy,grounded}=player;
      if(grounded||vy>=0||flight?.arc==='surface'&&!flight.abort)return Infinity;
      const down=flight?.down&&flight.t<=.78;
      let next=Infinity;
      for(const floor of platforms){
        if(y<floor.y||down&&floor.id===flight.support)continue;
        const t=down&&flight.base-flight.lower<2.55&&flight.lower===floor.y
          ? .78-flight.t : (Math.sqrt(vy*vy+2*JUMP_G*(y-floor.y))+vy)/JUMP_G;
        if(t>=next||t>=.25)continue;
        // A late steer can still reach the very edge of a drum. Project
        // to the collision tick, including this step's lateral acceleration.
        const dt=Math.ceil(t/H)*H;
        if(supports(floor,x+vx*dt+.5*airAccel*dt*(dt+H)))next=t;
      }
      return next;
    }
  };
  const home = {x,y,face};
  let airAccel=0, debt=0, elapsed=0, load=0, wave=0, buffered=0, jumpDown=false,
    jumpHeld=false, coyote=0, flight=null, deck, departure=null, charge=0, skidTime=0, scale=1;
  function place(point) {
    const px = clamp(finite(point.x,-11),point.y>=CHEST_CLEAR?CHEST_STOP:-EDGE,EDGE);
    deck = supportBelow(px,finite(point.y));
    Object.assign(player,{
      x:px,y:deck.y,z:galleryLane(px,deck),vx:0,vy:0,face:point.face<0?-1:1,
      grounded:true,platform:deck.id,sliding:false,sprinting:false,sprintBlocked:false,braced:false,charged:false
    });
    buffered=coyote=charge=skidTime=0;
    flight = departure = null; sim.contact=null; sim.route="";
    delete player.touch;
  }
  function reset(point=home) {
    place(point);
    debt=elapsed=wave=0;
    load=player.x;
    scale=sim.reduced ? .3 : 1;
    jumpHeld=false;
    Object.assign(sim,{time:0,started:false,angle:0,heave:0,omega:0,liquid:0,slosh:0});
    sim.events.length=0;
    contacts.clear(); seed=1947; spray.length=0;
    newSwings().forEach((s,i)=>Object.assign(swings[i],s));
    newBodies().forEach((body,i)=>Object.assign(bodies[i],body));
    return sim;
  }
  // Cross-origin controller trips can lose the back-forward cache. Only a
  // verified saved dock, never a URL parameter, can consume the first drop.
  function resume(){
    elapsed=sim.time=1.2;
    sim.started=true;
    sim.heave=stroke(elapsed)*scale;
  }
  function emit(type, at, power) {
    sim.events.push({type,x:at.x,y:at.y,z:at.z,power:clamp(power,0,1)});
  }
  function knock(a,b,speed,n) {
    const where = {x:a.x+n*a.extent, y:a.y, z:a.z};
    // One sound/spray per local collision, not one per contact solver pass.
    const prev=contacts.get(a.deck);
    if (prev && sim.time-prev.t<.085 && Math.abs(where.x-prev.x)<1.4) return;
    contacts.set(a.deck,{t:sim.time,x:where.x});
    const profiles=[a.kind,b?.kind];
    const light=profiles.includes('orange')||profiles.includes('cork');
    if(light) {
      for(const body of [a,b]) if(body?.rolling && body.kind!=='barrel' && body.lift<.03) {
        body.vy=Math.max(body.vy,Math.min(1.42,.74*speed));
      }
    }
    const flask=[a,b].find(t=>t && !t.rolling);
    emit(flask?'clink':light?'pop':'hit',where,speed*.44);
    // A bottle is corked and waxed. Only open measures can spill.
    const cup=a.kind==='cup'?a:b?.kind==='cup'?b:null;
    if (cup && speed>.89) splash(cup,Math.min(1,speed*.48),cup===a?n:-n);
  }
  function random() {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  function splash(flask,power,n) {
    const x=flask.x-flask.height*.48*Math.sin(flask.roll);
    const y=flask.y+flask.height*.49*Math.cos(flask.roll);
    const z=flask.z, deck=flask.deck;
    emit('splash',{x,y,z},power);
    if (sim.reduced) return;
    // A small ballistic fan leaves the lip. Elongated drops catch the key
    // before flattening and fading on the same deck, never the one below.
    for(let i=0;i<6+7*power && spray.length<136;i++) {
      const speed=.66+.48*power;
      const vy=Math.min(deck.kind==='gallery'?2.28:3.1,speed*(1.46+1.45*random()));
      spray.push({x,y,z,vx:(random()*2.3-1.15+.87*n)*speed,vy,vz:.12+.43*random(),
        r:.014+.032*random(),warm:flask.warm,base:deck.y,land:0,
        min:deck.min,max:deck.max});
    }
  }
  function drops() {
    if (sim.reduced) spray.length=0;
    for(let i=spray.length-1;i>=0;i--){
      const d=spray[i];
      if(d.land>0) {
        d.land+=H;
        if(d.land>.29) spray.splice(i,1);
        continue;
      }
      d.vx-=H*GRAVITY*Math.sin(sim.angle);
      d.vy-=H*GRAVITY*Math.cos(sim.angle);
      d.x+=H*d.vx; d.y+=H*d.vy; d.z+=H*d.vz;
      if(d.x<d.min || d.x>d.max) {
        d.x=clamp(d.x,d.min,d.max);
        d.vx*=-.31;
      }
      if(d.y<=d.base+.012) {
        d.land=H; d.y=d.base+.011;
      }
    }
  }
  function balance() {
    const before = elapsed;
    elapsed += H;
    const release = before<.37 && elapsed>=.37;
    scale = approach(scale,sim.reduced ? .3 : 1,H*1.85);
    sim.heave = stroke(elapsed)*scale;
    if (release) emit('drop',player,scale);
    // The load carriage lags behind the paws. An empty centre band prevents
    // hunting as the player comes to a standstill directly under the vat.
    load += (player.x-load)*H*9;
    const target = -.108*scale*Math.sign(load)*smooth((Math.abs(load)-.95)/10.3);
    const alpha = 26*(target*smooth((elapsed-.095)/.19)-sim.angle)-7.1*sim.omega;
    sim.omega = clamp(sim.omega+alpha*H,-.36,.36);
    sim.angle = clamp(sim.angle+sim.omega*H,-.12,.12);
    // The equilibrium waterline is horizontal in world space. Angular
    // acceleration excites a distinct, slower slosh mode inside the glass.
    wave += H*(-20*(sim.angle+sim.liquid)-2.9*wave-.63*alpha);
    if (release) wave -= .31*scale*Math.sign(player.x);
    sim.liquid = clamp(sim.liquid+wave*H,-.26,.26);
    sim.slosh = clamp(.16*Math.abs(alpha)+1.48*Math.abs(wave)
      +.18*Math.abs(sim.heave-stroke(before)*scale)/H,0,1);
    const kick=release?scale:0;
    cargo(bodies,sim.angle,sim.omega,alpha,kick,knock);
    pendulums(swings,sim,alpha,kick,emit);
    if(release) {
      const cup=bodies.filter(b=>b.kind==='cup'&&b.deck.kind==='floor')
        .sort((a,b)=>Math.abs(a.x-player.x)-Math.abs(b.x-player.x))[0];
      if(cup)splash(cup,.79*scale,Math.sign(cup.x));
    }
    drops();
  }
  function surface(point) {
    deck=departure=null;
    buffered=charge=coyote=skidTime=0;
    sim.contact=null;sim.route="out";
    Object.assign(player,point,{sliding:false,sprinting:false,sprintBlocked:false,braced:false,charged:false,grounded:false,platform:null});
    delete player.touch;
    flight={route:'out',edge:point.edge,t:0,side:point.face,from:point.z,base:point.y,laneZ:point.z,
      carry:point.carry,arc:'return'};
  }
  function takeOff(move) {
    const p = player;
    const down = jumpDown && p.y>.12;
    // During the short grace period after a lip, the same leap is available.
    const launchPoint=!p.grounded&&departure?{...p,grounded:true,platform:departure.id}:p;
    const route=sim.membrane&&sim.allowWine!==false&&jumpRoute(launchPoint,move,jumpDown);
    if(route){
      flight=launch(p,route);
      sim.route=route;
      buffered=coyote=charge=skidTime=0;
      p.grounded=p.sprinting=p.sliding=p.charged=false; p.platform=null; deck=null;
      emit('jump',p,.73);
      return;
    }
    sim.route="";
    const boost = !down && p.charged;
    const side = Math.sign(p.x+p.vx*.28) || p.face;
    // A jump goes *around* the front rim. It starts with a short outward
    // push, clears the higher deck, then bends back into the walking lane.
    const next = platforms.find(d => d.y>p.y+.14 && Math.sign(d.min)===side
      && (boost ? d.kind==='gallery' : d.y-p.y<2.75));
    const high = next?.y ?? p.y+2.02;
    const useApron = down || (!!next && Math.abs(p.x)>3.32);
    // The taller west gallery leaves only 1.759 m between the drum lid and
    // upper gallery. Limit the apex so even the cat's ears clear its cornice.
    const ceiling = platforms.find(d => Math.sign(d.min)===side && d.y>high+.01);
    const apex = Math.min(high+.52,(ceiling?.y ?? Infinity)-HEADROOM);
    const rise = apex-p.y;
    // The player can steer onto a drum after leaving the gallery. Allow
    // clearance for that intermediate level even when it starts off to one side.
    const lower=down ? platforms.findLast(d => Math.sign(d.min)===side && d.y<p.y-.2) : null;
    // Clear the rolling fruit before entering the front trough. Include
    // the heel radius and the farthest a slide can travel during the push.
    // The ease ends before either drum, where the original low tuck is needed.
    const reach=catchRail.max+.16+8.4*PUSH_TIME;
    const trough=useApron&&p.y===0 ? 1-smooth((Math.abs(p.x)-reach)/.5) : 0;
    const push=useApron ? .37+.18*trough : 0;
    flight = {
      down, useApron, trough, t:0, base:p.y, clear:high, from:p.z, laneZ:p.z,
      lower:lower?.y ?? 0, lipSpeed:Math.sqrt(2*JUMP_G*(apex-high)),
      speed:Math.sqrt(2*JUMP_G*(rise-push)),
      support:deck?.id
    };
    if (!down) emit(boost?'vault':'jump',p,boost?1:.55);
    buffered=coyote=charge=skidTime=0;
    deck=null;
    p.sprinting=p.sliding=p.charged=false;
    p.grounded=false;
    p.platform=null;
    p.vy=useApron ? 0 : flight.speed;
  }
  function vertical() {
    const p=player, old=p.y, f=flight;
    if (f?.useApron) {
      f.t += H;
      const duration = f.down ? .2 : PUSH_TIME;
      if (f.t<=duration+1e-7) {
        const u=f.t/duration;
        p.z=f.from+(APRON-f.from)*smooth(u);
        // A quadratic tuck clears the stoppers on the 13th substep.
        // Its end speed matches the drum push, and the apex stays fixed.
        const lift=.37*u+f.trough*(.55-.37*u);
        p.y=f.base+(f.down ? .055*Math.sin(u*Math.PI) : lift*u*u);
        p.vy=(p.y-old)/H;
        if (u>=1-1e-7) p.vy=f.down ? -1.15 : f.speed;
        return;
      }
    }
    if (f?.down && f.t<=.78 && f.base-f.lower<2.55) {
      // A controlled dismount. The feet tuck under the lip only after the
      // entire silhouette is below the fascia, including the 0.75 m skirt.
      const t=f.t-.2;
      if (t<.39) {
        p.y=f.base-HEADROOM*smooth(t/.39);
      } else {
        const u=(t-.39)/.19;
        p.z=APRON-(APRON-LANE)*smooth(u);
        const room=f.base-HEADROOM-f.lower;
        // Just six centimetres remain over the west drum. Lower the feet
        // late so the landing still has a discernible impact and footfall.
        p.y=f.base-HEADROOM-room*(room<.1?u**4:u*u);
      }
      p.vy=(p.y-old)/H;
    } else {
      p.y += (p.vy-.5*JUMP_G*H)*H;
      p.vy -= JUMP_G*H;
      if (f?.useApron) {
        if (f.down) {
          if (p.y<=f.base-HEADROOM) p.z=approach(p.z,LANE,H*8.8);
        } else {
          // Horizontal clearance lasts from the upward lip crossing to the
          // downward one. Integrating the vertical velocity gives a stable
          // phase even when either crossing falls between solver ticks.
          const over=(f.lipSpeed-p.vy)/JUMP_G;
          const span=Math.min(.30,2*f.lipSpeed/JUMP_G);
          p.z=APRON-(APRON-LANE)*smooth(over/span);
        }
      }
    }
    if(f?.route)p.z=flightDepth(p,f,H);
    if(f?.route==='drift'){
      // A reversal can bring the head back to the brass post before the
      // feet land. Keep the same clearance used by a gallery walker. Ease
      // in just outside the lip so landing cannot introduce a depth step.
      for(const d of platforms){
        if(d.kind!=='gallery'||Math.sign(d.min)!==Math.sign(p.x))continue;
        const past=Math.abs(p.x)-Math.min(Math.abs(d.min),Math.abs(d.max));
        const reach=smooth((past+.36)/.32)*smooth((HEADROOM-Math.abs(p.y-d.y))/.55);
        if(reach)p.z=Math.max(p.z,LANE+(galleryLane(p.x,d)-LANE)*reach);
      }
    }
    if (p.vy>0) return;
    const floor = supportBelow(p.x,old);
    if (p.y>floor.y || (f?.down && floor.id===f.support)) return;
    if (p.vy < -1) emit('land',{...p,y:floor.y},-p.vy*.087);
    deck=floor;
    sim.route="";
    flight=null;
    p.y=floor.y;
    p.z=galleryLane(p.x,floor);
    p.vy=0;
    p.grounded=true;
    p.platform=floor.id;
  }
  function moveCat(move,down,boost,autoRun) {
    const p=player,previousVX=p.vx;
    const slope=-Math.sin(sim.angle);
    if (move) p.face=Math.sign(move);
    // One push per contact, then coast. Down + jump still drops straight
    // through the current deck. A tap never latches that modifier.
    const begin=p.grounded && !p.sliding && (down || skidTime>0) && !buffered;
    if (begin) {
      skidTime=.41;
      const side=Math.sign(move)|| (Math.abs(p.vx)>.44?Math.sign(p.vx):
        Math.abs(slope)>.041*scale?Math.sign(slope):p.face);
      if(!move)p.face=side;
      if(p.vx*side>=-.35)p.vx=side*Math.min(8.4,Math.max(4.38,side*p.vx+1.92));
    }
    p.sliding=p.grounded && (down || skidTime>0);
    p.sprinting=!!(p.grounded && boost && move && !p.sliding);
    p.sprintBlocked=false;
    skidTime=p.grounded?Math.max(0,skidTime-H):0;
    if (p.sliding) {
      // Steering brakes before reversing. A strong slope builds more speed
      // than running, while open flats gradually absorb the initial push.
      const brake=p.vx*move<0;
      const drive=brake?26:9*(1-smooth((Math.abs(p.vx)-5.9)/.85));
      const drag=down?.69:2.5;
      p.vx=clamp(approach(p.vx+H*(drive*move+31*slope/scale),0,drag*H),-8.4,8.4);
    } else if (p.grounded) {
      const target=move*(p.sprinting?6.16:2.87)+slope*(p.sprinting?4.4:3.15)*Math.abs(move);
      const accel=!move?37:p.sprinting||p.vx*move<0?26:17.4;
      p.vx=approach(p.vx,target,H*accel);
      // Only a button-only stride protects the lip. Cap speed by the
      // distance needed to brake, including when the tap ends mid-run.
      // An explicit direction can still step off the same platform.
      if (autoRun && p.sprinting && deck) {
        const west=deck.y>=CHEST_CLEAR?CHEST_STOP:-EDGE;
        const gap=move>0?Math.min(EDGE,deck.max-.075)-p.x:p.x-Math.max(west,deck.min+.075);
        const limit=Math.sqrt(2*accel*Math.max(0,gap));
        if(limit<.1){p.vx=0;p.sprinting=false;p.sprintBlocked=true;}
        else if(p.vx*move>limit)p.vx=Math.sign(move)*limit;
      }
    } else if(flight?.route){
      airSteer(p,flight,move,H);
    } else {
      const steering = move ? 16 : 17;
      p.vx=approach(p.vx,move*5.65,H*steering)+JUMP_G*slope*H;
    }
    airAccel=deck?0:clamp((p.vx-previousVX)/H,-22,22);
    charge=Math.max(0,charge-H);
    if (p.sliding && p.y===0 && p.vx*p.x>0 && Math.abs(p.x)>=4.8 &&
      Math.abs(p.vx)>5.9 && slope*Math.sign(p.x)>.009*scale) charge=.24;
    if (p.vx*p.x<0) charge=0;
    p.charged=charge>0;
    if (p.grounded) coyote=.105;
    else coyote=Math.max(0,coyote-H);
    if (coyote>0 && buffered>0) takeOff(move);
    buffered=Math.max(0,buffered-H);
    const prev=p.x, previous=sim.membrane?{x:p.x,y:p.y,z:p.z}:null;
    const atop=p.y>=CHEST_CLEAR||!flight?.down&&flight?.clear>=8.419;
    const west=atop?CHEST_STOP:-EDGE;
    p.x=clamp(p.x+H*p.vx,west,EDGE);
    p.braced=p.sliding&&(p.x<=west||p.x>=EDGE)
    if (p.x<=west||p.x>=EDGE) {p.vx=0;p.sprinting=false;}
    // Catch the fascia only when approaching sideways on the inner lane.
    // This prevents steering back through an exposed edge after a missed jump.
    if (!deck && p.z<4.96) {
      for (const d of platforms) {
        if (p.y<d.y-.025 && p.y+1.64>d.y && !supports(d,prev) && supports(d,p.x)) {
          p.x=prev;
          p.vx=0;
          break;
        }
      }
    }
    if(deck)p.z=galleryLane(p.x,deck);
    if (deck && !supports(deck,p.x)) {
      departure=deck;
      deck=null;
      p.platform=null;
      p.grounded=false;
    }
    if (!deck) {
      // Non-launch falls follow a dry lane outside the walls.
      if(sim.membrane&&!flight?.route&&Math.abs(p.x)<5.56&&
          (p.y>3.81||p.y>3.1&&p.vy>2.1)&&
          (!flight?.useApron||flight.down||flight.t>=PUSH_TIME-1e-7)){
        if(flight?.down)p.vy=Math.min(0,p.vy);
        sim.route='drift';
        flight={route:'drift',t:0,side:Math.sign(p.x),base:p.y,from:p.z,laneZ:p.z};
      }
      // Keep the unbent path for the next integration step. The offset
      // vanishes at the floor, without snapping on the last frame.
      p.z=flight?.laneZ ?? LANE;
      vertical();
      if (flight) flight.laneZ=p.z;
      if (!deck&&!flight?.route) {
        p.z=jumpLane(p.x,p.y,p.z);
        const lip=supportBelow(p.x,p.y+.01);
        if(lip.kind==='gallery'&&p.y>lip.y-.01&&p.y<lip.y+1.15)
          p.z=Math.max(p.z,galleryLane(p.x,lip));
      }
    }
    // The opening is a separate plane above the wine. Only jumping over
    // the actual rotating lip arms a descending strike on this flight.
    if(previous&&flight?.route==='rim'&&flight.arc==='surface'&&!flight.abort){
      if(!flight.admitted)flight.admitted=sim.membrane.throughRim(previous,p)
      if(flight.admitted){
        const hit=sim.membrane.intersect(previous,p,sim.liquid,0,true)
        if(hit){
          // Timestamp the intersection within the final fixed substep.
          const t=clamp((previous.y-hit.y)/Math.max(1e-7,previous.y-p.y),0,1)
          const impactTime=sim.time-(1-t)*H
          Object.assign(p,hit)
          sim.contact={...p,route:sim.route,arc:'surface',vz:(p.z-previous.z)/H,impactTime}
          buffered=0
        }
      }
    }
    if (p.y<-.2 || p.y>15 || !Number.isFinite(p.x+p.y+p.z+p.vx+p.vy)) {
      place(home);
      emit('recover',p,0);
    }
  }
  function step(dt,input={}) {
    sim.events.length=0;
    if (!Number.isFinite(player.x+player.y+player.z+player.vx+player.vy)) {
      place(home);
      emit('recover',player,0);
    }
    if (input.reduced!=null) sim.reduced=Boolean(input.reduced);
    const move=clamp(finite(input.move),-1,1);
    const axis=Math.abs(move)<.04?0:move;
    if (input.jump && !jumpHeld) {
      buffered=.145;
      jumpDown=Boolean(input.down);
    }
    jumpHeld=Boolean(input.jump);
    if (input.slideTap && player.grounded && !input.jump) skidTime=.41;
    if (axis || input.jump || input.down || input.slideTap || input.action) sim.started=true;
    const before=sim.time;
    debt+=clamp(finite(dt),0,.125);
    while (debt>=H-1e-9) {
      debt-=H;
      sim.time+=H;
      if (!sim.started) { pendulums(swings,sim,0,0,emit); continue; }
      balance();
      if(!sim.contact)moveCat(axis,Boolean(input.down),input.boost,input.autoRun);
    }
    sim.flightStep=Math.max(0,(sim.contact?.impactTime??sim.time)-before);
    return sim;
  }
  return reset();
}

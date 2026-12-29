import {MathUtils} from 'three'

const {clamp,lerp,smoothstep:ease}=MathUtils
const {sin,cos,abs}=Math

// Sample the play clock directly. Slow motion affects the stride and scenery,
// but the paw still has to reach the release point on the coin's tick.
export function tossBeat({phase,u,power},quiet){
  const wind=phase==='windup',cast=phase==='throw',out=phase==='follow'
  const weight=wind?ease(u,0,.93):out?1-ease(u,.14,1):1
  const hip=out?1:cast?ease(u,0,.72):0
  // The palm is still rising at release. Finish the sweep in the first
  // 16 ms of the recovery instead of braking to a stop before let-go.
  const swing=out?1+u*(.245/.105):cast?u:0
  const arm=ease(swing,.075,1.15)
  const wrist=ease(swing,.24,1.104)
  const over=out?sin(Math.PI*ease(u,0,.64)):0
  const powerMix=clamp(power,0,1)
  const effort=(quiet?.68:1)*(.68+.32*powerMix)
  const press=weight*effort
  return {weight,arm,wrist,over,power:powerMix,passing:!out,
    bend:press*(.338*(1-hip)+.041*over),
    lean:press*lerp(-.126,.19,hip),
    turn:press*lerp(-.22,.205,hip),
    tilt:press*(lerp(-.126,.225,hip)+.073*over)}
}

function pose(bone,w,x,y,z){
  const r=bone.rotation
  r.set(lerp(r.x,x,w),lerp(r.y,y,w),lerp(r.z,z,w))
}

// A low backswing keeps the coin clear of the ears. The throwing elbow
// leads the fingers; the free hand counterbalances across the body.
export function tossArms(j,beat,heading,elevation,skid){
  const {weight:w,arm,wrist,over,power}=beat
  const side=heading>=0?1:-1
  const near=side>0?'R':'L',far=side>0?'L':'R'
  const show=ease(abs(heading),.07,1.16)
  const twist=beat.turn*side*show
  j.Chest.rotateY(twist)
  j.Chest.rotateX(beat.tilt*show)
  j.Head.rotateY(-twist*.83)
  j.Head.rotateX(-beat.tilt*.76*show)
  // Separate the raised token from the tip of the tail in silhouette.
  j.Tail00.rotateX(w*lerp(.034,-.25,arm))
  const rise=.83*elevation
  const shoulder=lerp(1.246+.39*power,-1.375-rise,arm)-j.Chest.rotation.x
  const elbow=lerp(-1.04-.34*power,-.368,wrist)-.36*skid*(1-arm)
  const flick=lerp(.53,-.53,wrist)+.36*over
  // Pass the rim between both paws in front of the waist when turning
  // through the camera. Switching shoulders at full reach pops the coin.
  const pass=-.78-.45*skid-j.Chest.rotation.x
  const grip=beat.passing?1-(1-w)*ease(abs(heading),.11,.75):w
  pose(j['Arm'+near],grip,lerp(pass,shoulder-.28*over,show*show),side*lerp(.8,0,show),side*lerp(.59,-.21,show))
  pose(j['Elbow'+near],grip,lerp(-1.01,elbow,show)-.45*sin(Math.PI*show),.10*side*(1-show),0)
  pose(j['Hand'+near],grip,lerp(-.16,flick,show),0,side*.14*show)
  pose(j['Arm'+far],grip,lerp(pass,lerp(-.91,.78,arm),show),-side*.8*(1-show),side*lerp(-.59,.17,show))
  pose(j['Elbow'+far],grip,lerp(-1.01,-.438-.25*arm,show),-side*.10*(1-show),0)
  pose(j['Hand'+far],grip,-.16,0,0)
}

// The local finger pads sit 30 mm below the wrist on the unscaled rig.
// The last 12 mm of the 93 mm rim stay pinched until the palm opens.
export function coinCentre(socket,hand,parent,beat,heading,ground){
  const show=ease(abs(heading),.07,1.16)
  const side=heading>=0?1:-1
  socket.localToWorld(hand.set(.003*side,-.03,.004))
  parent.worldToLocal(hand)
  const arc=lerp(lerp(Math.PI*1.5,2.91,show),.83*beat.elevation+.06,beat.wrist)
  // Pivot around the pinched edge during a very low sliding turn instead
  // of moving the centre vertically off the fingertips to clear the wood.
  const limit=Math.asin(clamp((ground+.099-hand.y)/.081,-1,1))
  const sweep=clamp(arc,limit,Math.PI-limit)
  hand.x+=side*.081*cos(sweep)
  hand.y+=.081*sin(sweep)
  hand.z+=.012
}

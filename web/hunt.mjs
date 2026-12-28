// All distances are metres in the magnified bowl. Keep the chase in real
// time, separate from the slower ornamental currents used for less motion.
import {confine} from './vessel.mjs'
const {exp,hypot,max,min,sin}=Math
const clamp=(v,lo,hi)=>max(lo,min(hi,v))
const tick=1/120
const observation=5.2
const seed={x:1.74,y:2.61,z:-1.22}
const gap=(a,b)=>hypot(a.x-b.x,a.y-b.y,a.z-b.z)

export function createHunt(){
  let spin=0
  function place(o,x,y,z){
    o.x=x;o.y=y;o.z=z
    confine(o,spin,.5)
  }
  const enemy={},caught=[false,false,false]
  const game={enemy,caught,reset,step,partCurrent}
  const start={},end={},last={},sample={}
  let debt=0,sampled=false

  function phase(name,duration=0){
    enemy.phase=name
    enemy.phaseTime=0
    enemy.duration=duration
  }
  function reset(spawn=seed){
    spin=0
    Object.assign(game,{hp:3,count:0,time:0,status:'playing',invulnerable:observation})
    caught.fill(false)
    place(enemy,spawn.x,spawn.y,spawn.z)
    Object.assign(enemy,{vx:0,vy:0,vz:0,aimX:enemy.x,aimY:enemy.y,aimZ:enemy.z})
    // Ride the upper current into the portrait shot before announcing the
    // first attack. Starting the chase early just releases this trajectory.
    const x=enemy.x+clamp((enemy.x<0?1:-1)-enemy.x,-2.74,2.74)
    arc(x,enemy.y+.08,enemy.z*.7)
    phase('grace',game.invulnerable)
    debt=0;sampled=false
    return game
  }
  // A plunge beside the star displaces its upper current. Wind this
  // up before the zoom finishes, then glide towards the edge of the
  // entry lane. Play never steers the attack away from a moving target.
  function partCurrent(x,progress){
    if(game.time||enemy.phase!=='grace')return
    const wind=clamp(x,0,1.96)*progress
    place(enemy,seed.x+1.09*wind,seed.y-.23*wind,seed.z-.18*wind)
    arc(clamp(x+1.31,-2.93,4.29),seed.y-.21,seed.z*.68)
  }
  function arc(x,y,z){
    place(start,enemy.x,enemy.y,enemy.z)
    place(end,x,y,z)
  }
  function followArc(duration=enemy.duration){
    const q=min(1,enemy.phaseTime/duration)
    const k=q*q*(3-2*q)
    place(enemy,start.x+(end.x-start.x)*k,start.y+(end.y-start.y)*k,start.z+(end.z-start.z)*k)
  }
  function finish(result){
    game.status=result
    game.invulnerable=0
    phase(result)
    enemy.vx=enemy.vy=enemy.vz=0
  }

  // Lock one point at the first warning. The star draws back to show its
  // heading and commits to the same ray even if the swimmer changes depth.
  function warn(p,reduced){
    const e=enemy
    e.aimX=p.x;e.aimY=p.y;e.aimZ=p.z
    let x=e.x-p.x,y=e.y-p.y,z=(e.z-p.z)*.38
    if(hypot(x,y)<.42)x=p.x>0?-1:1
    const k=1.82/hypot(x,y,z)
    arc(p.x+x*k,p.y+y*k,p.z+z*k)
    // If a wall cuts the run-up short, wind up from the open side.
    if(gap(end,p)<1.28)place(end,p.x+(p.x>0?-1.76:1.76),p.y,p.z)
    phase('warn',reduced?1.03:.79)
  }
  function rush(reduced){
    const e=enemy
    const x=e.aimX-e.x,y=e.aimY-e.y,z=e.aimZ-e.z
    const distance=hypot(x,y,z)
    const speed=(reduced?5.4:6.3)+.22*game.count
    const k=speed/distance
    e.vx=x*k;e.vy=y*k;e.vz=z*k
    phase('rush',(distance+1.13)/speed)
  }
  function recover(hit,reduced){
    const e=enemy
    const k=(hit?-1.63:.48)/max(.01,hypot(e.vx,e.vy,e.vz))
    arc(e.x+e.vx*k,e.y+e.vy*k,e.z+e.vz*k)
    if(gap(start,end)<.23)place(end,e.x+(e.x>0?-.47:.47),e.y+(e.y>0?-.38:.38),e.z)
    phase('recover',hit?1.23:reduced?1.04:.83)
  }

  function advance(p,player,reduced,events){
    const e=enemy
    const x=e.x,y=e.y,z=e.z
    e.phaseTime+=tick
    game.invulnerable=max(0,game.invulnerable-tick)
    const done=e.phaseTime>=e.duration-1e-9
    if(e.phase==='grace'){
      followArc(observation)
      if(!reduced)place(e,e.x,e.y+.086*sin(e.phaseTime*2.3),e.z)
      if(done)phase('chase')
    }else if(e.phase==='chase'){
      const d=gap(p,e)
      if(d<2.05&&e.phaseTime>=.1){
        warn(p,reduced)
        events.push({type:'warn',x,y,z})
      }else{
        const speed=(reduced?2.86:3.19)+game.count*.36
        const k=speed/max(.48,d),turn=1-exp(-tick*7.6)
        e.vx+=((p.x-x)*k-e.vx)*turn
        e.vy+=((p.y-y)*k-e.vy)*turn
        e.vz+=((p.z-z)*k-e.vz)*turn
        place(e,x+e.vx*tick,y+e.vy*tick,z+e.vz*tick)
      }
    }else if(e.phase==='warn'){
      followArc()
      if(done){
        rush(reduced)
        events.push({type:'rush',x:e.x,y:e.y,z:e.z})
        return
      }
    }else if(e.phase==='rush'){
      place(e,x+e.vx*tick,y+e.vy*tick,z+e.vz*tick)
      // Pickups are forgiving in depth, the hazard is an actual sphere.
      // Only this phase can damage. Contact ends the strike immediately.
      if(game.invulnerable<=0&&gap(p,e)<.63){
        game.hp--
        game.invulnerable=1.86
        const impulse=(reduced?.85:1.96)/hypot(e.vx,e.vy,e.vz)
        // The existing swim integrator owns position, drag and wall contact.
        player.vx=(player.vx||0)+impulse*e.vx
        player.vy=(player.vy||0)+impulse*e.vy
        player.vz=(player.vz||0)+impulse*e.vz
        events.push({type:'hit',hp:game.hp,x:p.x,y:p.y,z:p.z})
        if(!game.hp){
          finish('lost')
          events.push({type:'lost',x:p.x,y:p.y,z:p.z})
          return
        }
        recover(true,reduced)
      }else if(done)recover(false,reduced)
      else return
    }else if(e.phase==='recover'){
      followArc()
      if(done)phase('chase')
    }
    e.vx=(e.x-x)/tick;e.vy=(e.y-y)/tick;e.vz=(e.z-z)/tick
  }

  function step(dt,player,targets,reduced=false,rotation=0){
    spin=rotation
    const events=[]
    if(game.status!=='playing'||!Number.isFinite(dt)||dt<=0)return events
    debt+=min(dt,.1)
    const n=Math.floor((debt+1e-9)/tick)
    if(!n)return events
    debt-=n*tick
    // Sample both moving bodies on the same clock, including long display
    // frames. A reset or teleport must not sweep through unrelated pickups.
    const from=sampled&&gap(last,player)<1.1?last:player
    for(let s=1;s<=n&&game.status==='playing';s++){
      game.time+=tick
      const a=1-s/n
      sample.x=player.x+(from.x-player.x)*a
      sample.y=player.y+(from.y-player.y)*a
      sample.z=player.z+(from.z-player.z)*a
      // A final pickup wins a tie with the attacking tip.
      for(let i=0;i<caught.length;i++){
        if(caught[i]||!targets[i])continue
        const {x,y,z}=targets[i]
        if(!(hypot(x-sample.x,y-sample.y,(z-sample.z)*.45)<1.12))continue
        caught[i]=true
        game.count++
        events.push({type:'mark',index:i,x,y,z})
        if(game.count===caught.length){
          finish('won')
          events.push({type:'win',x,y,z})
          break
        }
        // A first-time visitor can take in the chamber. Starting a fast
        // collection run wakes the seed sooner, after a short head start.
        if(enemy.phase==='grace'&&game.count===1){
          enemy.duration=min(enemy.duration,max(1.35,enemy.phaseTime+.45))
          game.invulnerable=enemy.duration-enemy.phaseTime
        }
      }
      if(game.status==='playing')advance(sample,player,reduced,events)
    }
    last.x=player.x;last.y=player.y;last.z=player.z;sampled=true
    return events
  }
  return reset()
}

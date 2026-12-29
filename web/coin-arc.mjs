import * as T from 'three'
import {platforms} from './dynamics.mjs'
import {dartFace,scoreAt} from './dartboard.mjs'

// Use local cellar metres throughout. The player's pull fixes an arc in
// the camera plane. The overhead rail supplies depth only. Moving latches
// are tested against a completed path and can never steer it.
const {clamp,smoothstep}=T.MathUtils
const STEPS=72,G=9.81,R=.04
export const minDraw=.23
const toDepth=(eye,p,z,out)=>out.lerpVectors(eye,p,(eye.z-z)/(eye.z-p.z))
const silver=[.87,1.09],lantern=[.79,.85]
const radius=q=>q.id==='silverdemon'?silver:lantern
export function onLatch(p,q,grace=0){
  const [rx,ry]=radius(q)
  return Math.abs(p.z-q.z)<.36&&Math.hypot((p.x-q.x)/(rx+grace),(p.y-q.y)/(ry+grace))<=1
}

// The same guide rail remains in place whether a latch is upright, swinging
// or missed. Use the fixed trolley, never the moving ornament, for depth.
function carriage(eye,from,forward,samples,end,slots,range){
  const a=new T.Vector3(),b=new T.Vector3()
  let near=null,short=false
  for(const slot of slots){
    if(slot.z< -1.15||slot.ready)continue
    const x=slot.mountX??slot.x,y=slot.mountY??slot.y,z=slot.z
    toDepth(eye,from,z,a)
    const dx=x-a.x,dy=y-a.y
    const along=dx*forward.x+dy*forward.y
    // A close carrier can overlap the projected hand while sitting five
    // metres behind it. A shot leaving that carrier has no depth detour.
    if(along<=.025)continue
    if(along>range&&Math.abs(forward.x*dy-forward.y*dx)<1.05+.13*along)short=true
    if(range<Math.abs(z-from.z))continue
    let passedOnRise=false
    for(let i=1;i<=end;i++){
      toDepth(eye,samples[i],z,b)
      const u=b.x-a.x,v=b.y-a.y
      // A steep arc can cross the same pulley twice. Once the rising
      // path has crossed its central half metre, use that pass for depth.
      // A slightly closer return must not postpone contact until descent.
      if(passedOnRise&&v<0)break
      const f=clamp(((x-a.x)*u+(y-a.y)*v)/(u*u+v*v||1),0,1)
      const offset=(a.x+f*u-x)**2+(a.y+f*v-y)**2
      if(v>0&&offset<.5*.5)passedOnRise=true
      if(offset<6.25&&offset<(near?.offset??Infinity)){
        near??={point:new T.Vector3()}
        near.offset=offset;near.index=i-1+f
        near.point.lerpVectors(a,b,f)
      }
      a.copy(b)
    }
  }
  return {near,short}
}

// Intersect the swept segments, including off-centre hits. A segment can
// cross the small catch between samples; clamp it to the depth slab first.
function encounter(line,targets){
  let hit=null
  for(const q of targets){
    if(q.z< -1.15||q.ready)continue
    const [rx,ry]=radius(q)
    let best=Infinity
    for(let i=1;i<line.length;i++){
      const a=line[i-1],b=line[i]
      const reach=.33
      if(Math.min(a.z,b.z)>q.z+reach||Math.max(a.z,b.z)<q.z-reach)continue
      const z=b.z-a.z
      const first=z?(q.z-Math.sign(z)*reach-a.z)/z:0
      const last=z?(q.z+Math.sign(z)*reach-a.z)/z:1
      const x=(a.x-q.x)/rx,y=(a.y-q.y)/ry,u=(b.x-a.x)/rx,v=(b.y-a.y)/ry
      const f=clamp(-(x*u+y*v)/(u*u+v*v||1),Math.max(0,first),Math.min(1,last))
      const d=(x+u*f)**2+(y+v*f)**2
      if(d>1||d>=best)continue
      if(!hit||hit.q===q||i-1+f<hit.index){
        hit={i,f,index:i-1+f,q}
        best=d
      }
    }
  }
  return hit
}

// A gallery only catches a descending coin over its actual walking lane.
// The clear space in front of the lip and the suspended track stay open.
function stopBetween(a,b){
  let f=1
  if(b.y<R&&a.y>=R)f=(R-a.y)/(b.y-a.y)
  if(b.y>13.73&&a.y<=13.73)f=(13.73-a.y)/(b.y-a.y)
  if(Math.abs(b.x)>13.22&&Math.abs(a.x)<=13.22)f=Math.min(f,(Math.sign(b.x)*13.22-a.x)/(b.x-a.x))
  if(b.y>=a.y||Math.max(Math.abs(a.x),Math.abs(b.x))<5.6)return f
  for(const deck of platforms){
    const top=deck.y+R
    if(deck.kind==='floor'||a.y<top||b.y>top)continue
    const t=(top-a.y)/(b.y-a.y)
    if(t>=f)continue
    const x=T.MathUtils.lerp(a.x,b.x,t),z=T.MathUtils.lerp(a.z,b.z,t)
    if(x>=deck.min&&x<=deck.max&&Math.abs(z-deck.z)<=1.54)f=t
  }
  return f
}

// The right-hand gallery is a side-scroller. The coin flies in the cat's
// lane. It can hit a drum or the floor before reaching the wall, but it
// has no lateral error axis. The camera does not participate in the throw.
export function traceBoard(palm,pull,angle=0){
  const from=palm.clone().setZ(dartFace.z)
  const power=clamp(pull.power,0,1)
  const forward=Math.abs(pull.x),gravity=new T.Vector3(-G*Math.sin(angle),-G*Math.cos(angle),0)
  const direction=new T.Vector3(forward,-pull.y,0).normalize()
  const launch=direction.clone().multiplyScalar(2).add(from)
  const speed=11.52*power
  const velocity=direction.multiplyScalar(speed)
  const sample=(t,out)=>out.copy(from).addScaledVector(velocity,t).addScaledVector(gravity,.5*t*t)
  // First crossing of the wall's x coordinate. No closest approach,
  // depth compensation or correction toward the bullseye.
  const gap=dartFace.x-from.x
  const vx=velocity.x,vy=velocity.y,down=-gravity.y
  const root=vx*vx+2*gravity.x*gap
  const divisor=root>=0?vx+Math.sqrt(root):0
  const wall=gap>0&&divisor>1e-8?2*gap/divisor:Infinity
  const floor=(vy+Math.sqrt(vy*vy+2*down*Math.max(0,from.y-4.23)))/down
  let elapsed=Math.min(wall,floor)
  let stop=floor<wall?'low':null
  // The third drum has a rounded skirt. A steep throw can still knock
  // against the underside instead of passing through the wood.
  function blocked(p){
    if(p.y>=7.63)return true
    if(p.y<=5.58||p.x>=11.26)return false
    const radius=Math.abs(p.x-10.1)
    return radius<1.135&&p.y>=5.58+.59*smoothstep(radius,.55,1.16)**2
  }
  const tmp=new T.Vector3()
  for(let t=0;t<elapsed;t+=1/120){
    const next=Math.min(elapsed,t+1/120)
    if(!blocked(sample(next,tmp)))continue
    let lo=t,hi=next
    for(let j=0;j<8;j++){
      const mid=(lo+hi)/2
      if(blocked(sample(mid,tmp)))hi=mid
      else lo=mid
    }
    stop='high'
    elapsed=lo
    break
  }
  const end=sample(elapsed,new T.Vector3())
  const rings=stop?0:scoreAt(end)
  const miss=rings?null:stop||(end.y<dartFace.y?'low':'high')
  let distance=0
  const previous=from.clone()
  for(let j=1;j<=16;j++){
    sample(j*elapsed/16,tmp)
    distance+=previous.distanceTo(tmp)
    previous.copy(tmp)
  }
  const duration=clamp(elapsed,.21,.89)
  const at=(u,out)=>sample(elapsed*clamp(u,0,1),out)
  // Only show the beginning of the throw. No endpoint or hit prediction.
  const preview=Math.min(.165,.36*elapsed)
  const departure=(s,out)=>sample(Math.min(preview,s/Math.max(.05,speed)),out)
  return {board:true,from,launch,end,at,departure,hit:rings?dartFace:null,short:false,
    miss,range:distance,distance,duration,elapsed,power,x:forward,y:pull.y}
}

export function traceCoin(camera,from,pull,targets,around,angle=0){
  if(targets[0]?.id==='dart')return traceBoard(from,pull,angle)
  const power=clamp(pull.power,0,1)
  // A loose grip just drops the coin. Preserve the middle of the throw
  // for the rail and leave room above it for a high lob.
  const rise=12.5*smoothstep(power**2.5*(2.7-1.7*power),0,1)
  const speed=Math.sqrt(2*G*rise)
  const eye=camera.position
  const forward=new T.Vector3(pull.x,-pull.y,0).applyQuaternion(camera.quaternion)
  // Keep the pointer's screen direction on the plane through the paw.
  forward.addScaledVector(new T.Vector3().subVectors(from,eye),-forward.z/(from.z-eye.z)).normalize()
  const launch=from.clone().addScaledVector(forward,2)
  const gravity=new T.Vector3(-G*Math.sin(angle),-G*Math.cos(angle),0)
  const vy=speed*forward.y
  const fall=(vy+Math.sqrt(vy*vy-2*gravity.y*Math.max(0,from.y-R)))/-gravity.y
  const stride=fall/STEPS,samples=[from]
  for(let i=1;i<=STEPS;i++){
    const t=i*stride
    const p=from.clone().addScaledVector(forward,speed*t).addScaledVector(gravity,t*t*.5)
    samples.push(p)
    if(p.y>13.73||Math.abs(p.x)>13.22)break
  }
  const stop=samples.length-1
  const rail=carriage(eye,from,forward,samples,stop,targets,2*rise)
  const {near}=rail
  const crossing=near?Math.abs(near.point.z-from.z):0
  const depth=near&&power>=minDraw?(1-smoothstep(near.offset,1.96,6.25))*smoothstep(2*rise,crossing,crossing+1.5):0
  const span=near?Math.max(near.index,.0001):stop
  const z=T.MathUtils.lerp(from.z,near?.point.z??from.z,depth)
  const edge=Math.abs(from.x)>5.18
  const guard=depth&&around&&edge&&near.index>.1?around(from,near.point):null
  const line=[from],times=[0]
  const delta=new T.Vector3()
  let distance=0
  function append(p,time){
    const a=line.at(-1),f=stopBetween(a,p)
    if(f<=0)return false
    if(f<1)p.lerpVectors(a,p,f)
    distance+=p.distanceTo(a)
    times.push(T.MathUtils.lerp(times.at(-1),time,f));line.push(p)
    return f===1
  }
  const before=!depth?0:guard?Math.max(36,Math.ceil(span)):Math.ceil(span)
  let reached=true
  for(let i=1;i<=before;i++){
    const t=i/before,n=t*span,j=Math.floor(n)
    const p=new T.Vector3().lerpVectors(samples[j],samples[Math.min(j+1,stop)],n-j)
    // Only borrow depth from the outward detour. Its lateral knots
    // must never bend a player's shot across the projected gallery.
    let plane=from.z+(z-from.z)*smoothstep(t,z<1.1?.54:0,.97)
    if(guard){
      const front=from.z+(5.64-from.z)*smoothstep(t,0,.32)
      const skirt=T.MathUtils.lerp(front,guard.getPointAt(t,delta).z,smoothstep(t,.24,.78))
      plane=T.MathUtils.lerp(from.z,skirt,depth)
    }
    toDepth(eye,p,plane,p)
    if(!append(p,n*stride)){reached=false;break}
  }
  if(reached){
    for(let i=depth?Math.floor(span)+1:1;i<=stop;i++){
      const plane=z>from.z?T.MathUtils.lerp(z,from.z,smoothstep(i,span,stop)):z
      const p=samples[i]
      if(depth)toDepth(eye,p,plane,p)
      if(!append(p,i*stride))break
    }
  }
  const range=distance
  const touch=encounter(line,targets)
  let hit=null
  if(touch&&power>=minDraw){
    const {i,f,q}=touch
    for(let j=i+1;j<line.length;j++)distance-=line[j-1].distanceTo(line[j])
    distance-=(1-f)*line[i-1].distanceTo(line[i])
    line[i].lerpVectors(line[i-1],line[i],f)
    times[i]=T.MathUtils.lerp(times[i-1],times[i],f)
    line.length=times.length=i+1
    hit=q
  }else if(touch)rail.short=true
  // Time, not distance, advances the coin. Even a vertical miss slows
  // through its apex and accelerates back towards the tilted deck.
  const elapsed=times.at(-1)
  // A short projected hop may still cross several metres in depth.
  const duration=clamp(Math.max(elapsed*.68,distance/21),.18,1.06)
  function at(u,out){
    if(u<=0||!elapsed)return out.copy(from)
    if(u>=1)return out.copy(line.at(-1))
    const time=u*elapsed
    let a=0,b=times.length-1
    while(b-a>1){
      const m=(a+b)>>1
      if(times[m]<time)a=m
      else b=m
    }
    return out.lerpVectors(line[a],line[b],(time-times[a])/(times[b]-times[a]))
  }
  // The dial shows only the starting tangent. Limit curvature in this
  // short guide so a slack pull cannot invert the dots behind the paw.
  function departure(s,out){
    const bend=s*s/Math.max(4*rise,1+4*s)
    return out.copy(from).addScaledVector(forward,s).addScaledVector(gravity,bend/G)
  }
  return {at,departure,from,launch,end:line.at(-1),hit,short:!hit&&rail.short,
    range,distance,duration,elapsed,power,x:pull.x,y:pull.y}
}

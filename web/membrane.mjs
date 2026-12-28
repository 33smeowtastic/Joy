// Room coordinates in metres. The five upper panes have been removed along
// their common pentagon. A swimmer can only meet air at the open surface.
const {abs,hypot,cos,exp,max,min,sign,sin,sqrt,tan}=Math
const clamp=(x,l,h)=>min(h,max(l,x))
const ease=t=>(t=clamp(t,0,1),t*t*(3-2*t))
export const datum=8.16
export const rimHeight=datum+3.86/sqrt(5)
export const faceDistance=3.86*sqrt((5+2*sqrt(5))/15)
export const swimTop=3.54
const chest=.406
const quiet=()=>[0,0,0]
const normal=(x,z)=>{
  const d=hypot(x,1,z)
  return {x:-x/d,y:1/d,z:-z/d}
}

// Both copper sprays throw the traveller over the open rim. A running
// launch retains a little of its forward impulse, never a rear entrance.
export function jumpRoute(p,move=0,down=false){
  if(down||!p.grounded)return ''
  const x=abs(p.x)
  if(p.platform==='floor'&&(x<2||x<3.2&&move*p.x<=.31))return 'well'
  // Releasing the stick inside the indicated jump lane must still work.
  if(x>7.34||x<4.58||move*p.x>.31)return ''
  return /^(west|east)4$/.test(p.platform)?'rim':''
}

export function jumpHint(p){
  return jumpRoute(p,Math.abs(p.vx)>.25?Math.sign(p.vx):0)
}

export function createMembrane(normals){
  if(normals.length!==15)throw Error('Expected fifteen panes below the open pentagon')
  const planes=normals.map(n=>({x:n.x,y:n.y,z:n.z}))
  let wave=quiet
  function rotate(spin){
    const c=cos(spin),s=sin(spin)
    for(let i=0;i<planes.length;i++){
      const n=normals[i],k=planes[i]
      k.x=c*n.x+s*n.z;k.z=c*n.z-s*n.x
    }
  }
  // The five upper triangles of the belt form the sloping neck. The
  // aperture rotates with them. Keep the shoulders clear of the lip.
  function wall(x,y,z){
    let d=-Infinity
    for(const n of planes)d=max(d,n.x*x+n.y*(y-datum)+n.z*(z+1)-faceDistance)
    return d
  }
  const opening=(x,z)=>-wall(x,rimHeight,z)
  function throughRim(a,b,r=.32){
    if(a.y<rimHeight||b.y>=rimHeight||a.y<=b.y)return false
    const u=(a.y-rimHeight)/(a.y-b.y)
    return opening(a.x+(b.x-a.x)*u,a.z+(b.z-a.z)*u)>r
  }
  function height(x,z,tilt=0){
    return datum+x*tan(tilt)+wave(x,z+1)[0]
  }
  function surfaceNormal(x,z,tilt=0){
    const w=wave(x,z+1)
    return normal(tan(tilt)+w[1],w[2])
  }
  function gap(p,tilt=0){
    const q=p.touch??p,{x,z}=q,y=q.y+(p.touch?0:chest)
    const air=y-datum-x*tan(tilt)
    const solid=wall(x,y,z)
    if(solid>air+.21)return solid
    return max(solid,(air-wave(x,z+1)[0])*cos(tilt))
  }
  function normalAt(p,tilt=0){
    const q=p.touch??p,{x,z}=q,y=q.y+(p.touch?0:chest)
    let d=(y-height(x,z,tilt))*cos(tilt),face=null
    for(const n of planes){
      const h=n.x*x+n.y*(y-datum)+n.z*(z+1)-faceDistance
      if(h>d){d=h;face=n}
    }
    return face?{...face}:surfaceNormal(x,z,tilt)
  }
  // A crossing is a *descent* through an already traversed opening. No
  // radius test on the underside or the vertical facets can arm it.
  function intersect(a,b,tilt=0,margin=0,admitted=false){
    if(a.y<=b.y||b.y>9.22||a.y<7.04||(!admitted&&!throughRim(a,b)))return null
    if(b.y>datum+b.x*tan(tilt)+.18+margin)return null
    const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z
    const above=t=>a.y+dy*t-height(a.x+t*dx,a.z+t*dz,tilt)-margin
    // The player moves much faster than a wave. Allow the last fixed
    // step of crest motion, without accepting a submerged start.
    if(above(0)<-.021||above(1)>0)return null
    let l=0,h=1
    for(let i=0;i<16;i++){
      const m=(l+h)*.5
      if(above(m)>0)l=m
      else h=m
    }
    const x=a.x+dx*h,z=a.z+dz*h,y=height(x,z,tilt)
    if(wall(x,y,z)>-.27||opening(x,z)<.18)return null
    return {...b,x,y:y+margin,z,touch:{x,y,z},normal:surfaceNormal(x,z,tilt)}
  }
  function release(p,edge,tilt=0,defeat=false){
    if(edge!=='surface')throw RangeError('The glass is sealed below the lip')
    const x=clamp(p.x*.171,-1.52,1.52)
    const z=-.76+clamp(p.z*.43,-.54,.54)
    const y=height(x,z,tilt)-chest
    // The apex and return lane are both outside the rim. Even on a steep
    // slosh the feet must clear the moving lip before turning forward.
    const vy=sqrt(40*(10.98-y))
    return {x,y,z,vx:clamp(p.vx*.24-.618*x,-1.46,1.46),vy,
      face:p.face||1,edge,defeat,carry:vy/20}
  }
  return {rotate,gap,intersect,release,normalAt,wall,opening,throughRim,height,surfaceNormal,
    setWave(fn){wave=fn||quiet}}
}

export function launch(p,route){
  const side=sign(p.x)||p.face
  const start=p.x
  if(route==='well'){
    // Stay on the audience side of the glass until above the neck.
    p.vy=sqrt(40*11.01)
    p.vx=clamp(p.vx*.31-.48*p.x,-2.64,2.64)
  }else{
    p.face=-side
    p.vy=sqrt(40*(11.02-p.y))
    p.vx=-side*3.11
  }
  return {route,arc:'surface',t:0,from:p.z,side,base:p.y,laneZ:p.z,start,peak:p.vy/20}
}

export function airSteer(p,f,move,dt){
  if(f.route==='drift'){
    const steer=move?24:17
    p.vx+=clamp(move*5.85-p.vx,-steer*dt,steer*dt)
  }else if(f.route==='well'){
    const push=1.44*move-1.51*p.x
    p.vx+=(push-p.vx)*(1-exp(-dt*5.05))
  }else if(f.route==='out'){
    // The forward arc passes through the same narrow annulus between
    // the rail and the rim. Hand steering back below the machinery.
    const u=ease((f.t-f.carry-.34)/.42)
    const target=move*4.65*u-p.x*(1-u)
    p.vx+=clamp(target-p.vx,-13*dt,13*dt)
  }else if(f.route==='rim'){
    const side=f.side
    if(f.t<.192&&move*side>.15)f.abort=true
    if(f.abort){
      p.vx+=clamp(side*4.82-p.vx,-32*dt,32*dt)
      return
    }
    // Tuck knees above the track, then arc into the centre. Steering still
    // changes the landing spot. The launch side fixes the initial impulse.
    const x=abs(f.start||p.x)
    const drive=(x-.4)/.718
    const u=ease((f.t-.035)/.246)
    const slow=ease((f.t-.65)/.29)
    const v=-side*(3.11+(drive-3.11)*u)*(1-slow)+.92*move*slow
    p.vx=v
  }
}

export function flightDepth(p,f,dt){
  f.t+=dt
  f.laneZ??=f.from
  const h=f.t
  const radius=sqrt(max(0,4.025**2-p.x*p.x))-1
  if(f.route==='drift'){
    // A step off a balcony is a fall in front of the crystal. Leave dry
    // space both between the player and the panes and behind the hoists.
    const x=abs(p.x)
    const lane=3.6-.32*(1-ease((x-2.22)/2.38))*ease((p.y-.018)/.59)
    // On a middle-tier walk-off the truck may be exactly level with the
    // head. Keep the hips on the outside radius until the ears are below
    // both payloads. Ease back to the dry lane during the last metres.
    const apron=max(lane,sqrt(max(0,7.13**2-x*x))-1)
    const crossing=ease((p.y-.19)/2.62)
    const target=lane+(apron-lane)*crossing
    f.laneZ+=clamp(target-f.laneZ,-17*dt,17*dt)
    return f.laneZ
  }
  if(f.route==='rim'){
    if(f.abort)return f.from
    const u=ease((h-.216)/.532)
    return f.from+(-.96-f.from)*u
  }
  const clearance=.118*ease(p.y/1.09)*(1-ease((p.y-2.87)/.74))
  if(f.route==='out'){
    const arc=ease((h-f.carry+.24)/.492)
    const back=ease((5.62-p.y)/4.1)*(h>f.carry?1:0)
    return f.from+(radius-f.from)*arc+(3.6-radius)*back-clearance
  }
  const front=f.from+(radius-f.from)*ease(h/.23)-clearance
  return front+(-.86-front)*ease((h-f.peak+.25)/.504)
}

export function insidePoint(p){
  const q=p.touch??p
  return {x:clamp(q.x*2.1,-4.28,4.28),y:3.16,z:clamp((q.z+1)*.4,-.78,.78),
    face:p.face,vx:clamp(p.vx*.51,-2.76,2.76),vy:clamp(p.vy*.42,-4.48,-2.7),vz:0}
}

// Only a deliberate upward stroke can take a swimmer out. The sidewalls
// and the base have no exit trigger, including when the current is strong.
export function leaving(p,r,raw={}){
  const clear=swimTop-p.y
  return raw.lift>.36&&clear<=1.06?{edge:'surface',clear:max(0,clear)}:{edge:'',clear:Infinity}
}

import * as T from 'three'

const {sin,cos,exp,abs,min,max,PI}=Math
const {smoothstep,clamp}=T.MathUtils
const gold=[1.88,.77,.112],silver=[1.27,1.15,1.03],rose=[.91,.012,.046]
const ivory=[2.12,1.62,.92],amber=[2.34,.333,.019],fire=[4.7,3.55,1.96]
const flash=[2.38,1.31,.35],platinum=[1.22,.99,.76]
const petals=[rose,silver,gold,rose,ivory]
const tiles=[gold,amber,ivory,gold,ivory]

// Integrate linear air resistance exactly between changes of the room angle.
// The particles in a family share the gravitational displacement, not launch
// speeds. In particular a rolled floor never drags the whole shower sideways.
function flight(k){
  return {k,x:0,y:0,vx:0,vy:0,reach:0}
}
function advance(f,dt,angle){
  const decay=exp(-f.k*dt),area=(1-decay)/f.k,fall=(dt-area)/f.k
  const gx=-9.81*sin(angle),gy=-9.81*cos(angle)
  f.x+=f.vx*area+gx*fall
  f.y+=f.vy*area+gy*fall
  f.vx=f.vx*decay+gx*area
  f.vy=f.vy*decay+gy*area
  f.reach+=area*(1-f.k*f.reach)
}

// A single, reusable depth-tested surface. The two launch points are on
// the rose canes or the lamp's rolled rim, leaving the lid and lens clear.
export function createCelebration(scene,project){
  // 8 double-edged spirals, 56 folded leaves and 26 six-ray flashes.
  function buffer(size,count){
    return new T.BufferAttribute(new Float32Array(size*count),size).setUsage(T.DynamicDrawUsage)
  }
  // Leave room for the last tooth to shake loose 24 more chips and
  // 8 pinpoints while the first volley is still falling on the far side.
  const position=buffer(3,2176),colour=buffer(4,2176)
  const index=new T.BufferAttribute(new Uint16Array(6848),1).setUsage(T.DynamicDrawUsage)
  const geom=new T.BufferGeometry()
  geom.setAttribute('position',position)
  geom.setAttribute('color',colour)
  geom.setIndex(index)
  geom.setDrawRange(0,0)
  geom.boundingSphere=new T.Sphere(new T.Vector3(),7.5)
  // The glass pass reads scene depth. Keep foil in front of the wine, but
  // discard vanishing edges so a spent spark cannot cut a hole in the glass.
  const material=new T.MeshBasicMaterial({
    transparent:true,depthWrite:true,alphaTest:.18,vertexColors:true,side:T.DoubleSide,forceSinglePass:true
  })
  const mesh=new T.Mesh(geom,material)
  mesh.name='Joy_Toast'
  mesh.visible=false
  scene.add(mesh)

  let vertices=0,indices=0,time=0,life=0,edition=0
  let quiet=false,steady=false,coffin=false,scale=1,nozzle=0,shoulder=0,lip=0
  const pieces=[]
  let flights=[],spill=null
  function vertex(x,y,z,c,intensity,a,spec=0){
    position.setXYZ(vertices,x,y,z)
    colour.setXYZW(vertices,c[0]*intensity+spec,c[1]*intensity+.71*spec,c[2]*intensity+.39*spec,a)
    return vertices++
  }
  function triangle(a,b,c){
    index.array[indices++]=a
    index.array[indices++]=b
    index.array[indices++]=c
  }
  function stitch(){
    const i=vertices-4
    triangle(i,i+1,i+2)
    triangle(i+2,i+1,i+3)
  }

  // A hot pinpoint, a short shoulder and a fine taper. Keeping the high
  // radiance near the centre avoids a solid white cutout after tone mapping.
  function glint(x,y,z,r,phase,a){
    const centre=vertex(x,y,z,fire,1.16,a),count=coffin?8:12
    const rim=coffin?platinum:flash
    for(let i=0;i<count;i++){
      const theta=phase+2*PI*i/count
      const dx=cos(theta)*r,dy=sin(theta)*r
      const arm=i%2?.161:i%4?.73:1,core=i%2?.085:.204
      const j=vertex(x+dx*core,y+dy*core,z,rim,.84,a*.86)
      vertex(x+dx*arm,y+dy*arm,z,rim,.69,i%2?a*.39:a*.093)
      const next=i+1===count?centre+1:j+2
      triangle(centre,j,next)
      triangle(j,j+1,next)
      triangle(j+1,next,next+1)
    }
  }

  // Each foil chip is folded down its middle. Its two faces catch the light
  // at different points in its tumble. Rose petals taper to a narrow heel.
  function flake(p,x,y,z,a){
    const u=p.phase+p.spin*time,v=p.spin*time*.63
    const c=cos(u),s=sin(u),h=p.size,w=h*(p.petal?.76:.52)
    const vx=-s*cos(v),vy=c*cos(v),vz=sin(v)
    for(let j=-1;j<=1;j++){
      const k=j===0?1:p.petal?(j<0?.16:.69):.9
      const fold=j===0?.37:0
      const nx=x+j*h*c+s*fold*w*vz,ny=y+j*h*s-c*fold*w*vz,nz=z+fold*w*cos(v)
      const shine=abs(cos(v+j*.46)*.88+sin(u)*.12)
      const light=.136+.59*shine,spec=1.55*shine**14
      vertex(nx-vx*w*k,ny-vy*w*k,nz-vz*w*k,p.colour,light,a,spec)
      vertex(nx+vx*w*k,ny+vy*w*k,nz+vz*w*k,p.colour,light*.7,a,spec*.47)
      if(j>-1)stitch()
    }
  }

  // Unroll a helical strip in the launch plane and in depth. The loose end
  // trails the head as its trajectory bends down, with a narrower free tip.
  function ribbon(p,x,y,z,a){
    const angle=Math.atan2(p.vy-6.3*time,p.vx)
    const c=cos(angle),s=sin(angle),open=smoothstep(time,0,.225)
    // A streamer cannot unroll farther back than its launch tube.
    const length=min(p.length*open,max(0,x*p.hand-.525)/max(.001,abs(c)))
    for(let i=0;i<=36;i++){
      const t=i/36,turn=p.phase+p.twist*t+p.spin*time*.42
      const spiral=p.radius*(.33+.67*sin(t*PI))*open
      const side=sin(turn)*spiral
      const cx=x-c*length*t-s*side,cy=y-s*length*t+c*side
      const cz=z+cos(turn)*spiral-p.vz*.115*t*open
      const roll=turn*.7+.84,edge=cos(roll)
      const w=p.size*(1-.5*t**6),dx=-s*edge*w,dy=c*edge*w,dz=sin(roll)*w
      const front=abs(cos(turn+.47)),back=abs(cos(turn+.11))
      vertex(cx-dx,cy-dy,cz-dz,p.colour,.095+.41*front,a,1.38*front**16)
      vertex(cx+dx,cy+dy,cz+dz,p.colour,.21+.6*back,a,1.68*back**16)
      if(i)stitch()
    }
  }

  function draw(player){
    vertices=indices=0
    const fade=1-smoothstep(time,0,quiet?.36:.172)
    if(fade>0)for(const hand of [-1,1]){
      const x=hand*(nozzle+.11)
      glint(x,shoulder,lip+.03,(quiet?.26:.45)*scale,.34,fade)
      if(quiet){
        glint(x+hand*.2,shoulder+.33,lip,.13*scale,0,fade)
        glint(x-hand*.05,shoulder-.41,lip,.16*scale,.52,fade)
      }
    }
    for(const p of pieces){
      if(time>=p.until)continue
      const f=p.path,d=f.reach,drift=sin(p.phase+time*6)*d*p.drift
      const x=p.hand*nozzle+p.vx*d+f.x+drift
      const y=shoulder+p.vy*d+f.y
      const z=lip+p.vz*d-drift*.53
      let a=smoothstep(time,0,p.rise)*(1-smoothstep(time,p.until*.66,p.until))
      a*=smoothstep(mesh.position.y+y,.39,1.57)
      if(player){
        const dx=mesh.position.x+x-player.x,dy=mesh.position.y+y-player.y-.5
        a*=smoothstep(dx*dx+.65*dy*dy,.16,.86)
      }
      if(a<.003)continue
      if(p.kind==='ribbon')ribbon(p,x,y,z,a)
      else if(p.kind==='foil')flake(p,x,y,z,a)
      else{
        const u=time/p.until
        if(u<.63){
          const t=.59*(1-smoothstep(u,0,.63))
          const dx=p.vx*d*t,dy=p.vy*d*t,dz=p.vz*d*t
          const w=.017*scale*a
          vertex(x,y,z,fire,.86,a)
          vertex(x-.34*dx-dy*w,y-.34*dy+dx*w,z-.34*dz,gold,1.16,a*.69)
          vertex(x-.34*dx+dy*w,y-.34*dy-dx*w,z-.34*dz,gold,1.16,a*.69)
          vertex(x-dx,y-dy,z-dz,amber,.78,0)
          stitch()
        }
        glint(x,y,z,p.size*(1-.32*u),p.phase+time*p.spin*.09,a)
      }
    }
    if(spill){
      const {from,path,started,chips}=spill,age=time-started
      for(const p of chips){
        if(age>=p.until)continue
        const d=path.reach,u=age/p.until
        const x=from.x+p.hand*(nozzle+.093+p.vx*d)+path.x+.08*sin(age*6+p.phase)
        const y=from.y+shoulder-.12+p.vy*d+path.y
        const z=from.z+lip+p.vz*d
        const a=smoothstep(age,.0,.076)*(1-smoothstep(u,.54,1))*smoothstep(y+mesh.position.y,.6,1.68)
        if(a<=.005)continue
        if(p.star)glint(x,y,z,p.size*(1-u*.43),p.phase+.43*age,a)
        else flake(p,x,y,z,a)
      }
    }
    if(indices)for(const attr of [position,colour,index]){
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,attr===index?indices:attr.itemSize*vertices)
      attr.needsUpdate=true
    }
    geom.setDrawRange(0,indices)
    mesh.visible=indices>0
  }

  function burst(target,sim={},view={}){
    if(!target||![target.x,target.y,target.z].every(Number.isFinite))return false
    spill=null
    geom.boundingSphere.center.set(0,0,0)
    geom.boundingSphere.radius=7.5
    mesh.position.copy(target)
    time=0
    pieces.length=0
    quiet=!!sim.reduced
    steady=!!view.calm
    coffin=target.id==='silverdemon'
    nozzle=coffin?.61:.55
    shoulder=coffin?.31:.39
    lip=coffin?.235:.51
    const compact=min(view.width,view.height)<521
    // A side payload can be several times farther away than one at the
    // pier. Compensate only the width of the foil and the spark radius.
    // Sample once at release so the camera move never resizes live particles.
    let density=compact?49:72
    if(project){
      const {x,y,z}=target,low=project(x,y,z),high=project(x,y+1,z)
      density=Math.hypot(high.x-low.x,high.y-low.y)||density
    }
    scale=clamp((72/density)**.59,.71,1.95)*(steady?.78:1)
    const close=compact&&density>72
    let seed=++edition+(coffin?233:167)
    const rand=()=>((seed=Math.imul(1664525,seed)+1013904223)>>>0)/4294967296
    const pick=coffin?petals:tiles
    const streamers=coffin?[silver,rose,gold,silver]:[gold,ivory,amber,gold]
    life=quiet?.36:0
    flights=[flight(1.98),flight(2.91),flight(1.65)]
    if(!quiet)for(const hand of [-1,1]){
      const add=(kind,path,angle,speed,colour,size,duration)=>{
        const force=speed*(steady?.62:close?.75:compact?.87:1)
        const until=duration*(steady?.7:1)
        life=max(life,until)
        const p={kind,path,hand,colour,until,size:size*scale,
          vx:force*hand*cos(angle),vy:force*sin(angle),vz:(rand()-.28)*force*.68,
          spin:(rand()<.5?-1:1)*(5.1+rand()*7.2),phase:rand()*PI*2,
          rise:.04+.044*rand(),drift:kind==='foil'?.5:0}
        pieces.push(p)
        return p
      }
      const coils=steady?2:compact?3:4
      for(let i=0;i<coils;i++){
        const angle=(coffin?1.12:1.43)-(coffin?1.64:2.45)*i/(coils-1)
        const p=add('ribbon',flights[0],angle,4.2+rand()*2.2,streamers[i],.034,.91+.47*rand())
        p.radius=(.084+rand()*.049)*Math.sqrt(scale)
        p.length=(.92+.57*rand())*(steady?.51:compact?.86:1)
        p.twist=hand*PI*(3.18+rand()*1.7)
      }
      const chips=steady?9:compact?19:28
      for(let i=0;i<chips;i++){
        const colour=pick[i%pick.length],angle=(rand()-.41)*2.56
        const p=add('foil',flights[1],angle,3+rand()*5.1,colour,.054+rand()*.06,1.23+rand()*.87)
        p.petal=colour===rose
      }
      const rays=steady?4:compact?9:13
      for(let i=0;i<rays;i++){
        const angle=1.46-(i+rand()*.31)*(coffin?2.36:2.82)/(rays-1)
        add('star',flights[2],angle,4.9+rand()*3.51,fire,.091+rand()**1.43*.119,.42+rand()*.34)
      }
    }
    draw(sim.player)
    return true
  }

  // Some foil remains caught on a side carriage. The pawl stopping at
  // the front shakes it free. Cast from that point only, never re-parent
  // the already airborne streamers or play a second impact.
  function settle(target,sim={},view={}){
    if(spill||!life||quiet||steady||sim.reduced||view.calm||!target?.front||
       ![target.x,target.y,target.z].every(Number.isFinite))return false
    const from=new T.Vector3().subVectors(target,mesh.position)
    const path=flight(2.13),chips=[]
    const compact=min(view.width,view.height)<521
    const pick=coffin?petals:tiles
    flights.push(path)
    for(const hand of [-1,1])for(let i=0;i<(compact?13:16);i++){
      const a=i*2.39996+edition*.875+hand*.49,star=i%4===0
      const c=pick[(i+edition)%pick.length]
      chips.push({hand,star,phase:a,spin:(6+3.62*cos(a))*hand,colour:c,petal:c===rose,
        size:star?.113+.053*cos(a):.066+.032*cos(3*a),
        vx:1.48+.88*sin(2*a),vy:-.16+1.98*sin(a),vz:.6+.69*cos(a),
        until:star?.51+.18*sin(3*a):.96+.23*cos(a)})
    }
    spill={started:time,from,path,chips}
    life=max(life,time+1.2)
    geom.boundingSphere.center.copy(from).multiplyScalar(.5)
    geom.boundingSphere.radius=7.5+.5*from.length()
    return true
  }

  function update(dt,sim={},view={}){
    if(!life||!Number.isFinite(dt)||dt<=0)return
    time+=dt
    if(time>=life||(!quiet&&sim.reduced)||(!steady&&view.calm)){
      mesh.visible=false
      geom.setDrawRange(0,0)
      pieces.length=0
      spill=null
      life=0
      return
    }
    if(!quiet)for(const f of flights)advance(f,dt,sim.angle||0)
    draw(sim.player)
  }

  function dispose(){
    mesh.removeFromParent()
    life=0
    geom.dispose()
    material.dispose()
  }

  return {burst,settle,update,dispose,get active(){return life>0}}
}

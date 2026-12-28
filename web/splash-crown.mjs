import * as T from 'three'
import {smallScale} from './breakwater.mjs'
import {datum} from './membrane.mjs'
import {vintageHeight} from './vintage-wave.mjs'

const {sin,cos,exp,abs,sqrt,max,min,PI,tan,hypot,atan2}=Math
const {smoothstep,clamp}=T.MathUtils
const vec=()=>new T.Vector3()
const up=new T.Vector3(0,1,0),centre=new T.Vector3(0,datum,-1)
const columns=27,rows=9

// Uneven sectors of the displaced volume, measured from the direction of
// travel. The breaks are actual gaps, including between the first and last
// strip. The returning swimmer lifts two close threads and a smaller wake.
const plunge=[
  // centre, angular spread, lift, delay, main tip, smaller tip
  [-.19,1.41,.277,.000,.38,.77],
  [1.29,1.07,.211,.014,.58,.22],
  [2.72,.71,.130,.023,.65,.31],
  [4.35,1.09,.223,.004,.45,.71]
]
const emerge=[
  [.34,.81,.275,.017,.66,.31],
  [2.21,.63,.202,.005,.36,.74],
  [3.87,1.05,.306,.031,.44,.80]
]
const count=plunge.length*columns
const bell=x=>exp(-x*x)

// Clear sherry on the stretched sheet, darker wine in its folded edge.
// The highlights follow the three-dimensional normals as the sheet bends.
function wine(){
  return new T.ShaderMaterial({
    uniforms:{sceneDepth:{value:null},pixelSize:{value:new T.Vector2()}},
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      #ifndef USE_INSTANCING
        attribute vec2 thickness;
      #endif
      varying vec2 syrup;
      varying vec3 sight,wall;
      void main(){
        vec3 p=position,n=normal;
        #ifdef USE_INSTANCING
          p=(instanceMatrix*vec4(p,1.)).xyz;
          // Inverse transpose for the stretched passing drops.
          mat3 m=mat3(instanceMatrix);
          n=m*(n/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2])));
          syrup=vec2(.82,.95);
        #else
          syrup=thickness;
        #endif
        vec4 q=modelMatrix*vec4(p,1.);
        sight=cameraPosition-q.xyz;
        wall=mat3(modelMatrix)*n;
        gl_Position=projectionMatrix*viewMatrix*q;
      }`,
    fragmentShader:`
      uniform sampler2D sceneDepth;
      uniform vec2 pixelSize;
      varying vec3 sight,wall;
      varying vec2 syrup;
      void main(){
        if(syrup.y<.003)discard;
        float solid=texture2D(sceneDepth,gl_FragCoord.xy*pixelSize).r;
        if(gl_FragCoord.z>solid+.000001)discard;
        vec3 v=normalize(sight),n=normalize(wall),r=reflect(-v,n);
        float rim=pow(1.-clamp(abs(dot(v,n)),0.,1.),2.7);
        float key=pow(max(0.,dot(r,normalize(vec3(-.58,.78,.28)))),21.);
        float back=pow(max(0.,dot(r,normalize(vec3(.46,.39,-.78)))),10.);
        float rail=pow(max(0.,1.-abs(.16+r.y-.065*r.x)),29.);
        #ifdef SHED_DROP
          // A detached bead is a little lens. Preserve a clear centre,
          // the dark return from the ceiling and a lower arc of wine
          // opposite the small upper reflection. No sheet-edge highlight.
          float facing=clamp(abs(dot(v,n)),0.,1.);
          float band=1.-smoothstep(.015,.24,abs(facing-.65));
          float arc=band*smoothstep(-.24,.64,-n.y-.26*n.x);
          float glint=.77*key+.25*back+.39*rail+.24*rim;
          vec3 c=vec3(.31,.042,.018)+vec3(1.17,.50,.112)*(.39*rim+.77*arc)
                 +vec3(2.32,1.78,.92)*glint;
          float alpha=.214+.47*(1.-facing)+.49*glint+.41*arc;
        #else
          // The folded edge catches separate strips of reflected light.
          // A denser red band beneath them meets the moving liquid.
          float lip=syrup.x;
          float sky=smoothstep(.24,.90,lip)*(.18+.82*smoothstep(-.68,.56,r.y));
          vec3 body=mix(vec3(.176,.011,.017),vec3(.51,.061,.018),lip);
          vec3 c=body+vec3(1.29,.554,.154)*(.39*rim+.43*back+.61*sky)
                +vec3(2.21,1.47,.71)*(.73*rail+key+.17*rim);
          float alpha=(.30+.38*lip+.33*rim+.46*key+.33*rail+.18*back)*syrup.y;
        #endif
        gl_FragColor=vec4(c,min(.8,alpha));
      }`
  })
}

// The actor leaves the hall scene at contact. Transform the animated joints
// by the same similarity as registerEye so these keep-outs stay in metres.
function swimmer(scene){
  const cat=scene.getObjectByName('Meow-O')
  if(!cat)return null
  const parts=[],trails=[]
  function joint(name,r){
    const node=cat.getObjectByName(name)
    if(!node)return
    const p={node,r,at:vec(),size:0}
    parts.push(p)
    return p
  }
  const head=joint('Head',.222),left=joint('EarL',.092),right=joint('EarR',.092)
  joint('Chest',.156)
  for(const side of ['L','R']){
    joint('Hand'+side,.071)
    joint('Boot'+side,.090)
  }
  for(const k of ['03','08','13'])joint('Tail'+k,.054)
  if(!parts.length)return null
  // Drops on the boot tips and tail stay with the rising animal until
  // they clear the surface. Their release heights deliberately differ.
  for(const [name,level,radius,w] of [['BootL',.091,.029,.28],['BootR',.271,.022,.76],['Tail13',.439,.016,.46]]){
    const part=parts.find(p=>p.node.name===name)
    if(part)trails.push({part,level,radius,w,drag:1.08,prev:vec(),pos:vec(),v:vec()})
  }
  function pose(root){
    const scale=root?smallScale/root.scale.x:1
    for(const b of trails)b.prev.copy(b.part.at)
    for(const p of parts){
      p.node.getWorldPosition(p.at)
      if(root){
        p.at.sub(root.position)
        p.at.y-=4.2*root.scale.y
        p.at.multiplyScalar(scale).add(centre)
      }
      p.size=p.r*scale
    }
    // The head joint is at the neck. The ear roots locate the skull even
    // during the forward roll and the return to the landing pose.
    if(head&&left&&right)head.at.multiplyScalar(.44).addScaledVector(left.at,.28).addScaledVector(right.at,.28)
  }
  function room(x,y,z){
    let d=.22
    for(const p of parts){
      const a=x-p.at.x,b=y-p.at.y,c=z-p.at.z
      const r=a*a+b*b+c*c,limit=d+p.size
      if(limit>0&&r<limit*limit)d=sqrt(r)-p.size
    }
    return d
  }
  return {pose,room,trails}
}

function sheetMesh(material){
  const g=new T.BufferGeometry(),indices=[]
  const attr=n=>new T.BufferAttribute(new Float32Array(count*rows*n),n).setUsage(T.DynamicDrawUsage)
  g.setAttribute('position',attr(3))
  g.setAttribute('normal',attr(3))
  g.setAttribute('thickness',attr(2))
  for(let i=0;i<count;i++){
    if((i+1)%columns===0)continue
    for(let j=0;j<rows-1;j++){
      const a=i*rows+j,b=a+rows
      indices.push(a,a+1,b,b,a+1,b+1)
    }
  }
  g.setIndex(indices)
  g.setDrawRange(0,0)
  return new T.Mesh(g,material)
}

// Each strip can shed one main drop, a smaller bead from the second tip
// and at most two satellites. The streams have different birth times and
// air resistance. No random number generator or frame-based spawning.
function strips(layout){
  const spokes=[],seeds=[]
  for(const [i,[offset,width,lift,lag,peak,side]] of layout.entries()){
    for(let j=0;j<columns;j++){
      const u=j/(columns-1),e=sin(PI*u)
      const h=.34*e+.68*bell(6.8*(u-peak))+.37*bell(10*(u-side))
      spokes.push({offset:offset+width*(u-.5),lag:lag+.012*(1-e)+.007*(u-peak),
        length:.008+lift*h,edge:smoothstep(e,.01,.53),
        ripple:.029*sin(8*u+i*2)+.018*sin(16*u-i),
        c:0,s:0,bias:1})
    }
    const n=layout===emerge?[3,1,4][i]:[4,3,1,3][i]
    for(let k=0;k<n;k++){
      const u=[peak,side,peak+.044,peak-.070][k]
      const strand=spokes[i*columns+Math.round(u*(columns-1))]
      const w=((i+1)*.429+k*.677)%1
      seeds.push({strand,pos:vec(),v:vec(),w,main:k===0,drag:k===0?.93:1.72,
        birth:lag+.042+.046*w+.014*k+(layout===emerge?.028:0),
        radius:[.031,.018,.013,.009][k]*(.78+.4*w)})
    }
  }
  return {spokes,seeds}
}

// A pressure pulse from the tasting rail. Each cross-section describes
// fluid released a little later than the last. Gravity compresses the
// spacing near the apex and the thin threads separate before the rim.
// All three threads use the existing meniscus shader and one draw.
export function pressurePulse(layer){
  const ring=9,rows=49,lanes=3,batch=ring*rows
  const shell=new T.BufferGeometry(),indices=[]
  const attribute=size=>new T.BufferAttribute(new Float32Array(lanes*batch*size),size).setUsage(T.DynamicDrawUsage)
  const vertices=attribute(3),surface=attribute(2)
  shell.setAttribute('position',vertices)
  shell.setAttribute('thickness',surface)
  for(let i=0;i<lanes;i++)for(let j=1;j<rows;j++)for(let k=0;k<ring;k++){
    const a=i*batch+(j-1)*ring+k,b=a-k+(k+1)%ring
    indices.push(a,b,a+ring,b,b+ring,a+ring)
  }
  shell.setIndex(indices)
  const pulse=new T.Mesh(shell,wine())
  pulse.frustumCulled=false;pulse.visible=false;pulse.renderOrder=4
  pulse.name='Coupe • pressure pulse'
  layer.add(pulse)
  let age=2,initial=0,vx=0,quiet=false
  function fire(p,reduced){
    age=0;initial=p.x;vx=clamp(.12*p.vx-.77*p.x,-2.51,2.51)
    quiet=reduced
  }
  function tick(dt){
    if(age>.879)return
    age+=dt
    const life=1-smoothstep(age,quiet?.29:.48,quiet?.60:.84)
    pulse.visible=life>.002&&age>.001
    if(!pulse.visible)return
    for(let i=0;i<lanes;i++)for(let j=0;j<rows;j++){
      const s=j/(rows-1),lag=(.123-.021*i)*s*(1-.31*smoothstep(age,.14,.47))
      const t=max(0,age-lag)
      const dir=2.0944*i+.5+1.84*t+.91*s
      const crest=.071+.073*t+.118*i*t
      const speed=21.38-.252*i-(1.81+.79*i)*s*s
      const x=initial+vx*t+crest*cos(dir)+.042*sin(10.4*s+4.5*t+i)+.016*sin(25.7*s-6.7*t+i)
      const z=3.425-.31*t+.092*sin(dir)+.054*s
      const y=.042+t*(speed-10.29*t)
      // Surface tension pinches each thread in several different places
      // as the faster parcels pull away. Rounded tips detach first.
      const a=18.1*s-4.9*t+2*i+sin(12.7*s+i)
      const neck=.68+.24*sin(a)+.083*cos(2.48*a)
      const peel=smoothstep(age,.092,.494)*smoothstep(cos(1.72*a+.83*i),-.43,.78)
      const bulb=exp(-((s-.048)**2)*417.)
      const r=(.059-.008*i)*(.37+.63*life)*neck*(1-.966*peel)*
        (.52+.49*(1-s)+.57*bulb)*(quiet?.64:1)*Math.pow(max(0,sin(PI*s)),.253)
      for(let k=0;k<ring;k++){
        const f=k*2*Math.PI/ring,index=i*batch+j*ring+k
        vertices.setXYZ(index,x+r*cos(f),y,z+r*sin(f))
        surface.setXY(index,.72+.22*neck,life*min(1,t*18)*(1-peel)*(quiet?.61:.79))
      }
    }
    vertices.needsUpdate=surface.needsUpdate=true
    shell.computeVertexNormals()
  }
  return {fire,tick}
}

export function airborneDrops(capacity){
  const beads=new T.InstancedMesh(new T.SphereGeometry(1,13,9),wine(),capacity)
  beads.material.defines.SHED_DROP=1
  beads.material.side=T.FrontSide
  beads.instanceMatrix.setUsage(T.DynamicDrawUsage)
  beads.count=0
  return beads
}

export function createCrown(scene,layer=scene){
  const material=wine(),sheet=sheetMesh(material)
  const inward=strips(plunge),outward=strips(emerge),actor=swimmer(scene)
  if(actor)outward.seeds.push(...actor.trails)
  const capacity=max(inward.seeds.length,outward.seeds.length)
  const beads=airborneDrops(capacity)
  const g=sheet.geometry,{position,thickness}=g.attributes
  sheet.name='Wine • curled splash'
  beads.name='Wine • shed drops'
  let running=false,age=0,power=0,slip=0,quiet=false,exit=false,tilt=0
  let courseX=1,courseZ=0,slope=0,force=0,spokes,seeds
  const hit=vec(),gravity=vec(),direction=vec(),dummy=new T.Object3D()
  const drop=new T.Vector4()
  for(const o of [sheet,beads]){
    // Empty draws compile both shader variants during the first cellar frame.
    o.frustumCulled=false
    o.renderOrder=o===sheet?6:7
    o.onAfterRender=(_r,_s,_c,_g,m)=>{if(!running&&m===o.material)o.visible=false}
    layer.add(o)
  }

  function clear(){
    running=false;sheet.visible=beads.visible=false
    g.setDrawRange(0,0);beads.count=0
  }
  function strike(point,normal,velocity,less=false,out=false){
    clear()
    // Only the free surface can eject wine. Ignore stale facet contacts.
    if(normal.y<.7)return
    hit.copy(point)
    quiet=less;exit=out
    const x=velocity.x||0,z=velocity.z||0,speed=hypot(x,z)
    slip=min(1,speed/4.3)
    power=min(1,abs(velocity.y||0)/10+.14*slip)
    force=out?-.72:clamp(abs(velocity.y||0)/9,.55,1.14)
    const course=speed>.16?atan2(z,x):-.53+.71*sin(2*hit.x+hit.z)
    courseX=cos(course);courseZ=sin(course)
    const splash=exit?outward:inward
    spokes=splash.spokes;seeds=splash.seeds
    for(const s of spokes){
      const a=course+s.offset+.072*sin(2*s.offset+hit.x+hit.z)
      s.c=cos(a);s.s=sin(a)
      s.bias=1+.27*slip*cos(s.offset)
    }
    for(const b of seeds){
      b.active=b.detached=false
      if(b.part)b.birth=Infinity
    }
    age=0;running=true
    sheet.visible=beads.visible=true
  }

  function surface(sim,x,z){
    return sim.membrane?.height?.(x,z,tilt)??datum+x*slope
  }
  function room(sim,x,y,z){
    let d=sim.membrane?.wall?-sim.membrane.wall(x,y,z):1
    if(actor)d=min(d,actor.room(x,y,z))
    return d
  }
  // The lip and detached beads share this exact profile. The plunging
  // wake runs out along the vintage-wave crest. On emergence the wine
  // draws inward after the rising swimmer and breaks much closer to home.
  let fx,fy,fz,h,reach,bend,shear,opacity
  function crest(s,t,sim,birth=false){
    const a=max(0,t-s.lag)
    const rise=smoothstep(a,0,exit?.091:.057)
    const sink=1-smoothstep(a,exit?.138:.092,quiet?.227:exit?.337:.302)
    const size=quiet?.47:1
    const r=exit?.251+.091*rise*size-.067*(1-sink)
      :.165+1.63*t*(quiet?.59:1)
    const radius=r*(1+s.ripple+.043*slip*cos(s.offset))
    fx=hit.x+s.c*radius
    fz=hit.z+s.s*radius
    if(birth&&sim.time!=null&&sim.membrane?.height){
      // Evaluate the detachment point at its own time even on a missed
      // frame. Use the same local wave coordinates as the membrane.
      drop.set(hit.x,hit.z+1,t,force)
      fy=datum+fx*slope+vintageHeight(fx,fz+1,sim.time-age+t,drop,quiet?.35:1,sim.slosh)
    }else fy=surface(sim,fx,fz)
    h=.003+s.length*s.bias*(.68+.32*power)*rise*sink*size
    reach=(exit?-.26:.43)*h
    bend=.016+.11*h
    shear=(exit?.095:.156)*h*slip
    opacity=rise*sink*s.edge*(quiet?.5:1)
  }
  const lip=vec()
  function contour(s,k,curl){
    const dr=reach*k*k+bend*(.47*k-.61*curl)
    const x=s.c*dr+(courseX*shear+gravity.x*.006*h)*k*k
    const z=s.s*dr+courseZ*shear*k*k
    const y=h*(k+.112*sin(k*PI)-.044*curl)+x*slope
    return lip.set(fx+x,fy+y,fz+z)
  }
  function shape(sim){
    sheet.position.set(hit.x,surface(sim,hit.x,hit.z),hit.z)
    let present=false
    for(let i=0;i<spokes.length;i++){
      const s=spokes[i]
      crest(s,age,sim)
      for(let j=0;j<rows;j++){
        const k=j/(rows-1),curl=smoothstep(k,.681,1)
        const p=contour(s,k,curl)
        // Signed coverage is interpolated into the fragment shader. The
        // negative side clips cleanly instead of showing a transparent
        // triangle through a rotating pane or an animated paw.
        const margin=room(sim,p.x,p.y,p.z)-.012
        const a=min(opacity*(.24+.76*smoothstep(k,0,.43)),margin*16)
        const index=i*rows+j
        position.setXYZ(index,p.x-sheet.position.x,p.y-sheet.position.y,p.z-sheet.position.z)
        thickness.setXY(index,.119+.771*curl,a)
        if(a>.003)present=true
      }
    }
    sheet.visible=present
    g.setDrawRange(0,present?(columns-1)*(rows-1)*6*(spokes.length/columns):0)
    if(!present)return
    position.needsUpdate=thickness.needsUpdate=true
    g.computeVertexNormals()
  }
  function shed(b,sim){
    const s=b.strand
    crest(s,b.birth,sim,true)
    b.pos.copy(contour(s,1,1))
    if(room(sim,b.pos.x,b.pos.y,b.pos.z)<b.radius)return
    const kick=(.61+.39*power)*(quiet?.48:1)
    const radial=exit?.088+.41*b.w:.76+.81*b.w
    const lift=exit?1.47+.60*b.w:.64+.84*(1-b.w)
    const drift=slip*(exit?.61:.43)
    b.v.set(s.c*radial+courseX*drift,lift,s.s*radial+courseZ*drift).multiplyScalar(kick)
    b.active=true
  }
  function release(b,sim,dt){
    if(!dt||age>.26)return
    const {at,size}=b.part
    const y=surface(sim,at.x,at.z)+b.level+size+.026
    if(at.y<y||at.y<=b.prev.y)return
    // Solve the crossing between poses. Never teleport a bead up to the
    // latest displayed foot on a slow frame.
    const u=clamp((y-b.prev.y)/(at.y-b.prev.y),0,1)
    b.pos.lerpVectors(b.prev,at,u)
    b.pos.y-=size+.026
    b.v.subVectors(at,b.prev).multiplyScalar((.28+.17*b.w)/dt)
    b.v.clampLength(0,2.86)
    b.birth=age-dt*(1-u)
    b.active=b.detached=true
  }
  function spray(dt,sim){
    beads.count=0
    for(const b of seeds){
      if(quiet&&!b.main)continue
      if(b.part&&!b.detached)release(b,sim,dt)
      const t=age-b.birth
      if(t<0)continue
      if(!b.detached){b.detached=true;shed(b,sim)}
      if(!b.active)continue
      // Exact sub-frame solution under gravity and linear air resistance.
      const h=min(dt,t),drag=b.drag,q=(1-exp(-drag*h))/drag
      b.pos.addScaledVector(b.v,q).addScaledVector(gravity,(h-q)/drag)
      b.v.multiplyScalar(1-drag*q).addScaledVector(gravity,q)
      const {x,y,z}=b.pos
      const above=y-surface(sim,x,z)
      const stretch=1+(b.part?1.26:.59)*(1-smoothstep(t,0,.118))+.051*sin(t*51+b.w*7)
      const scale=b.radius*(quiet?.59:1)*smoothstep(t,0,.023)*(1-smoothstep(age,.735,.79))
      const r=min(scale,above/stretch,(room(sim,x,y,z)-.004)/stretch)
      if(r<=0&&t>0){b.active=false;continue}
      if(r<.001)continue
      dummy.position.copy(b.pos)
      dummy.quaternion.setFromUnitVectors(up,direction.copy(b.v).normalize())
      dummy.scale.set(r/sqrt(stretch),r*stretch,r/sqrt(stretch))
      dummy.updateMatrix()
      beads.setMatrixAt(beads.count++,dummy.matrix)
    }
    beads.visible=beads.count>0
    if(beads.count)beads.instanceMatrix.needsUpdate=true
  }
  function update(dt,sim,dive=null){
    if(!running)return
    age+=dt
    if(age>=(quiet?.48:exit?.79:.64)){clear();return}
    tilt=(sim.liquid||0)*(1-(dive?.growth||0))
    slope=tan(tilt)
    const a=sim.angle||0
    gravity.set(-9.81*sin(a),-9.81*cos(a),0)
    actor?.pose(dive?.root)
    if(age<(quiet?.284:.398))shape(sim)
    else{sheet.visible=false;g.setDrawRange(0,0)}
    spray(dt,sim)
  }
  return {strike,update}
}

import * as T from 'three'

// Ellipsoid of revolution matching studio/coupe.py. Work in the room frame.
const RX=1.806, RY=1.16, TOP=3.76, FILL=3.31
const beta=Math.acos((TOP-FILL)/RY), R=RX*Math.sin(beta)
const {sin,cos,abs,exp,sqrt}=Math

function rows(geometry,wall) {
  const pos=geometry.getAttribute('position')
  const entries=[]
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i),r=Math.hypot(x,z)
    const t=wall ? Math.asin(Math.min(1,r/(RX*.997)))/beta : r/(R*.997)
    entries.push({x:r?x/r:1,z:r?z/r:0,i,t:Math.min(1,t),dy:pos.getY(i)-FILL})
  }
  return {geometry,pos,entries}
}

// A coating on the actual double-walled surface. Preserve the material's
// environment reflections and lights. Add the oculus and the beer-line glints.
// The garnish is inspected from less than three metres on the lower passage.
// Use the local position of the peeled skin and the vein relief from Blender.
function garnish(m,maps) {
  const zest=m.name==='Coupe.Zest',cherry=m.name==='Citrus.Cherry',leaf=m.name==='Citrus.Leaf'
  if(!zest&&!cherry&&!leaf&&m.name!=='Citrus.Pith')return
  m.customProgramCacheKey=()=>m.name+'-peel3'
  if(zest){m.color.setRGB(.845,.291,.012);m.emissiveIntensity=.031;m.roughness=.29}
  if(cherry){m.color.setRGB(.539,.0037,.0161);m.roughness=.19}
  if(leaf)m.color.setRGB(.204,.172,.034)
  m.onBeforeCompile=s=>{
    s.uniforms.pores={value:maps.grain}
    s.vertexShader='varying vec3 fruit;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nfruit=position;')
    s.fragmentShader='varying vec3 fruit;uniform sampler2D pores;\n'+s.fragmentShader
    const tone=zest?`
      float gland=smoothstep(.46,.8,fiber.x);
      diffuseColor.rgb*=vec3(.88+.21*grain.a,.49+.61*fiber.b,.67+.37*grain.g)*(1.-.34*gland);
      roughnessFactor=clamp(.166+.25*fiber.b-.072*gland,.14,.47);`:
    cherry?`
      diffuseColor.rgb*=.51+.412*grain.b+.168*fiber.r;
      roughnessFactor=.127+.112*fiber.r;`:
    leaf?`
      diffuseColor.rgb*=.58+.67*grain.b+.36*fiber.a;
      roughnessFactor=.238+.27*fiber.r;`:`
      diffuseColor.rgb*=.68+.54*fiber.b+.09*grain.g;
      roughnessFactor=.49+.37*fiber.r;`
    s.fragmentShader=s.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      vec2 uvf=vec2(fruit.x+.51*fruit.y,fruit.y-.82*fruit.z);
      vec4 grain=texture2D(pores,uvf*.413);
      vec4 fiber=texture2D(pores,fruit.zy*.394+.59*uvf);
      ${tone}
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 u=dFdx(-vViewPosition),v=dFdy(-vViewPosition);
      vec3 x=cross(v,normal),y=cross(normal,u);
      float det=dot(u,x);
      float bump=${zest?'(.35*grain.r+fiber.r)*.0036':cherry?'(.5*fiber.r+.61*grain.g)*.00048':'fiber.r*.0012'};
      normal=normalize(normal-sign(det)*(x*dFdx(bump)+y*dFdy(bump))/max(.000001,abs(det)));
    `).replace('#include <opaque_fragment>',`
      vec3 look=normalize(vViewPosition);
      vec3 ref=reflect(-look,normal);
      float rim=pow(max(0.,1.-dot(look,normal)),2.16);
      float lamp=pow(max(0.,dot(ref,normalize(vec3(-.62,.7,.27)))),75.);
      ${cherry?'outgoingLight+=vec3(.46,.021,.009)*rim+vec3(2.61,1.97,1.37)*lamp;':
        zest?'outgoingLight+=vec3(.41,.179,.008)*rim+vec3(1.21,.89,.19)*lamp;':
        'outgoingLight+=vec3(.22,.131,.045)*rim;'}
      #include <opaque_fragment>
    `)
  }
}

function finish(item,maps,bathTime) {
  const m=item.material
  const wine=m.name==='Coupe.Wine', surface=m.name==='Coupe.Meniscus'
  const clear=m.name==='Coupe.Glass' || m.name==='Coupe.Stem'
  if(!clear&&!surface&&!wine) return garnish(m,maps)
  m.depthWrite=false
  m.side=T.FrontSide
  item.renderOrder=wine ? 5 : surface ? 6 : 7
  m.customProgramCacheKey=()=>m.name+'-coupe3'
  m.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 coupeP;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\ncoupeP=position;')
    shader.uniforms.bathTime=bathTime
    shader.uniforms.grainMap={value:maps.grain}
    shader.fragmentShader='varying vec3 coupeP;uniform float bathTime;uniform sampler2D grainMap;\n'+shader.fragmentShader
    const response=clear ? `
      float edge=pow(1.-clamp(dot(normal,eyeV),0.,1.),2.9);
      float window=pow(max(0.,cos(atan(rv.x,rv.z)*13.+.3)),42.);
      float oculus=pow(max(0.,1.-abs(rv.y-.74)*4.4),3.);
      outgoingLight+=vec3(1.,.762,.52)*((.06+1.25*edge)*window+.61*oculus+.282*edge);
      diffuseColor.a=clamp(diffuseColor.a*.5+edge*.61+window*.13+oculus*.164,.07,.95);`
    : `
      float v=smoothstep(2.58,3.4,coupeP.y);
      float focal=pow(max(0.,dot(rv,normalize(vec3(-.38,.57,.64)))),34.);
      float lace=pow(max(0.,sin(13.*coupeP.x+21.*coupeP.z+2.*rv.x)),20.);
      outgoingLight*=mix(vec3(.76,.17,.03),vec3(1.08,.83,.41),v);
      outgoingLight+=vec3(1.,.622,.26)*(.15*lace+1.77*focal+.28*(1.-v));
      vec2 uv=coupeP.xz*.18+vec2(.006,-.013)*bathTime;
      vec2 f=texture2D(grainMap,uv+.09*rv.xy).bg-.5;
      vec2 q=texture2D(grainMap,uv.yx*.63+.11*f-.04*rv.xz).ra-.5;
      float flute=exp(-14.*abs(q.y-.37*f.x));
      float bead=pow(max(0.,q.x+.54),4.);
      float ring=pow(max(0.,1.-5.*abs(length(coupeP.xz)-1.625)),3.);
      outgoingLight*=vec3(.62,.52,.45)*(.83+.51*flute);
      outgoingLight+=vec3(1.,.606,.152)*((.58*flute+1.31*ring)*(.12+.58*bead)+.23*bead);
      diffuseColor.a*=.75;`
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 eyeV=normalize(vViewPosition);
      vec3 rv=reflect(-eyeV,normal);
      ${response}
      #include <opaque_fragment>`)
  }
}

export function createCoupe(root,maps) {
  const bathTime={value:0}
  const cup=root.getObjectByName('Coupe')
  const pearls=root.getObjectByName('CoupePearls')
  const skins=[]
  cup.traverse(item=>{
    if(!item.isMesh)return
    const name=item.material.name
    if(name==='Coupe.Wine'||name==='Coupe.Meniscus') {
      const wall=name==='Coupe.Wine'
      skins.push({...rows(item.geometry,wall),wall})
    }
    finish(item,maps,bathTime)
  })
  pearls.visible=false
  const dots=new T.InstancedMesh(new T.SphereGeometry(1,8,6),pearls.children[0].material,154)
  const temp=new T.Object3D()
  dots.frustumCulled=false
  dots.renderOrder=3
  cup.add(dots)
  const seeds=Array.from({length:dots.count},(_,i)=>{
    const k=i%11, a=k*2.397, r=.154+k*.105
    return {x:r*cos(a),z:r*sin(a),phase:(i*.718732)%1,rate:.39+.31*(sin(i*3.17)+1)*.5,
            radius:.007+.021*(cos(i*1.34)*.5+.5)**3,lo:TOP-RY*sqrt(1-(r/RX)**2)+.036}
  })
  let clock=0, roll=0, rate=0, slope=0, centre=FILL, elapsed=20, amplitude=0
  let lastSlope=Infinity, wasRippling=false
  function wave(r) {
    const d=r-elapsed*1.72
    return amplitude*.044*exp(-14*d*d-1.06*elapsed)*sin(18*d)
  }
  function surface(x=0,z=-1) {
    return centre+x*slope+wave(Math.hypot(x,z+1))
  }
  function update(dt,sim) {
    const time=Math.min(.14,Math.max(0,dt))
    clock+=time*(sim.reduced?.28:1)
    bathTime.value=clock
    elapsed+=time
    for(let remain=time;remain>1e-7;) {
      const h=Math.min(remain,1/120)
      rate+=h*(31*(-sim.angle-roll)-3.57*rate-1.37*sim.omega)
      roll=T.MathUtils.clamp(roll+h*rate,-.196,.196)
      remain-=h
    }
    const next=Math.tan(roll)
    const tilted=abs(lastSlope-next)>.00025
    // Retain the last *rendered* plane for both sides of the seam while
    // only the small concentric ripple is changing.
    slope=tilted?next:lastSlope
    // Constant-volume plane cut of a half ellipsoid. In sphere coordinates
    // its signed distance to centre must stay the same for every inclination.
    centre=TOP-(TOP-FILL)*Math.hypot(1,slope*RX/RY)
    const h=TOP-centre, c=(h/RY)**2-1
    // Do not upload both shells every idle frame. Only the free surface
    // receives the ring wave. The bowl wall depends on inclination alone.
    const rippling=elapsed<1.46 && amplitude>0
    for(const {geometry,pos,entries,wall} of skins) {
      if(!tilted&&(wall || !(rippling||wasRippling)))continue
      for(const p of entries) {
        const q=p.x*slope, a=1/(RX*RX)+(q/RY)**2, b=h*q/(RY*RY)
        const radius=(b+sqrt(b*b-a*c))/a
        let r,y
        if(wall) {
          const t=p.t*Math.acos((h-q*radius)/RY)
          r=RX*.997*sin(t); y=TOP-RY*cos(t)+.003
        } else {
          r=p.t*radius*.997
          // The raised meniscus must meet the tilted wall at its outer
          // edge. Stop both the capillary ridge and the wave at that seam.
          const ridge=.013*(p.t**18-p.t**60)
          y=centre+q*r/.997+p.dy+ridge+wave(r)*(1-p.t**8)
        }
        pos.setXYZ(p.i,p.x*r,y,p.z*r)
      }
      pos.needsUpdate=true
      geometry.computeVertexNormals()
    }
    if(tilted)lastSlope=slope
    wasRippling=rippling
    seeds.forEach((seed,i)=>{
      const f=(seed.phase+clock*seed.rate)%1
      const x=seed.x+.019*sin(clock*3+i)-sim.angle*f*.31
      const z=seed.z+.014*sin(i+f*5)
      const height=surface(x,z-1)-seed.lo-.017
      temp.position.set(x,seed.lo+f*height,z)
      temp.scale.setScalar(seed.radius*Math.min(1,f*7,(1-f)*15)*Math.min(1,Math.max(0,height*8)))
      temp.updateMatrix()
      dots.setMatrixAt(i,temp.matrix)
    })
    dots.instanceMatrix.needsUpdate=true
  }
  Object.defineProperties(update,{height:{get:()=>centre},slope:{get:()=>slope}})
  update.surface=surface
  update.impact=(strength=1)=>{elapsed=0;amplitude=T.MathUtils.clamp(strength,0,1)}
  return update
}

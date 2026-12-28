import * as T from 'three'

// Seen through the central oculus. The liquid on the other side of the
// ceiling is driven in world metres, including its reflection in metal.
export function topLight(m,time,maps){
  m.color.setRGB(.024,.004,.008)
  m.emissive.setRGB(1.,.273,.061)
  m.emissiveIntensity=1
  m.customProgramCacheKey=()=> 'Joy-Oculus-5'
  m.onBeforeCompile=s=>{
    s.uniforms.sec=time
    s.uniforms.dregs={value:maps.grain}
    s.vertexShader='varying vec3 lid;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nlid=position;')
    s.fragmentShader='uniform float sec;uniform sampler2D dregs;varying vec3 lid;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',`
       vec2 o=lid.xz+vec2(0.,1.);
       float r=length(o);
       vec2 q=o*.17+vec2(.02,-.036)*sec;
       vec2 wobble=texture2D(dregs,q*.42).ab-.5;
       float pearls=0.;
       for(int i=1;i<4;i++){
         vec2 grid=(o+.66*wobble)*float(i)*1.29+vec2(0.,sec*.21);
         vec2 id=floor(grid);
         float s=fract(52.98*fract(dot(id,vec2(.371,.617))));
         vec2 p=fract(grid)-.5+.58*vec2(s-.5,fract(3.68*s)-.5);
         float d=length(p);
         float ring=1.-smoothstep(.0,.029+fwidth(d),abs(d-.26*s*s));
         pearls+=ring*(.48+.52*sin(s*43.-sec))*(.54+3.4*max(.0,p.y))*step(.48,s);
       }
       vec3 l=texture2D(dregs,q*1.67+.25*wobble).gba;
       float core=exp(-.673*(o.x-.26)*(o.x-.26)-.042*r*r);
       float hot=pow(1.-abs(sin(o.x*5.+o.y*2.+3.*l.g+.31*sec)),3.);
       float energy=.37+.45*l.y+2.08*core*core+2.51*hot*core+3.93*pearls;
       totalEmissiveRadiance=(vec3(2.6,.384,.155)+vec3(1.73,1.54,.761)*core)*energy;
       totalEmissiveRadiance*=.21+.79*(1.-smoothstep(3.03,3.79,r));
    `)
  }
}

// Each copper fermenter is a separate skin with its own damping. Its bottom
// ring remains bolted to the case. The free surface tilts in the glass liner.
export function makeFermenters(root){
  const tanks=[]
  root.traverse(o=>{
    if(!o.isMesh||!o.parent.name.startsWith('PressWine'))return
    const p=o.geometry.attributes.position,top=[]
    for(let j=0;j<p.count;j++){
      const y=p.getY(j)
      if(y>.25)top.push([j,p.getX(j),y,p.getZ(j)])
    }
    const seed=o.parent.position.x*2.16
    tanks.push({p,mesh:o,top,seed,w:4.4+1.08*Math.cos(seed),angle:0,omega:0,prev:0})
    o.castShadow=false
    p.setUsage(T.DynamicDrawUsage)
  })
  return (dt,sim,hidden=false)=>{
    for(const tank of tanks){
      const {p,mesh,seed,top,w}=tank
      for(let t=dt;t>1e-5;){
        const h=Math.min(t,1/90)
        const goal=-sim.angle-.17*sim.omega
        tank.omega+=(w*w*(goal-tank.angle)-w*.69*tank.omega)*h
        tank.angle=T.MathUtils.clamp(tank.angle+tank.omega*h,-.201,.201)
        t-=h
      }
      if(hidden||Math.abs(tank.angle-tank.prev)<.00026)continue
      tank.prev=tank.angle
      const slope=Math.tan(tank.angle)
      const wave=sim.reduced?0:Math.min(.041,Math.abs(tank.omega)*.136)
      for(const [i,x,y,z] of top){
        p.setY(i,y+x*slope+wave*Math.sin(x*3.1+z*1.87+seed+sim.time*w))
      }
      p.needsUpdate=true
      mesh.geometry.computeVertexNormals()
    }
  }
}

// A band of enamel studs picks up light from the crank, catches up with the
// moving pendant and runs down its actual suspension on the last detent.
export function indicators(root,rig){
  const wheel=root.getObjectByName('JoyRingGear')
  const m=wheel.children.find(n=>n.material?.name==='Winch.Enamel').material
  const heart=wheel.children.find(n=>n.material?.name==='Winch.Garnet').material
  const signal=new T.InstancedMesh(new T.SphereGeometry(1,10,6),
    new T.MeshBasicMaterial({color:new T.Color(5.3,2.53,.61)}),32)
  signal.name='Wheel • passing light'
  signal.frustumCulled=false
  signal.instanceMatrix.setUsage(T.DynamicDrawUsage)
  root.add(signal)
  const dummy=new T.Object3D()
  let age=0,shine=0,after=9,old='idle'
  return (dt,sim,view)=>{
    age+=dt
    if(rig.phase==='turn'&&old!==rig.phase){shine=1;after=0}
    if(rig.phase!=='turn')after+=dt
    old=rig.phase
    shine=Math.max(0,shine-dt*1.8)
    const look=sim.reduced||view.calm
    const quiet=look?.14:1
    const wake=sim.started?.27:.7
    m.emissiveIntensity=1.59+quiet*(wake*Math.sin(age*3.42)+2.04*shine)
    heart.emissiveIntensity=.26+.91*shine*quiet
    signal.count=0
    const track=rig.tracking
    if(look||!track||after>1.08||view.routing){signal.visible=false;return}
    function stud(x,y,z,r){
      if(r<.006)return
      dummy.position.set(x,y,z);dummy.scale.setScalar(r)
      dummy.updateMatrix()
      signal.setMatrixAt(signal.count++,dummy.matrix)
    }
    const a=Math.atan2(track.mountX,track.z+1)
    for(let i=0;i<24;i++){
      const t=i*Math.PI/12
      const amp=Math.max(0,Math.cos(t-a))**9
      stud(Math.sin(t)*5.662,9.134,-1+Math.cos(t)*5.662,(.032+.052*amp)*Math.max(0,1-after*2.37))
    }
    const u=T.MathUtils.smoothstep(after,.01,.96)
    for(let j=0;j<8;j++){
      const f=u-j*.043
      if(f<0)continue
      stud(T.MathUtils.lerp(5.65*Math.sin(a),track.x,f),T.MathUtils.lerp(9.02,track.y+.972,f),
        track.z+.083,(.069-.0059*j)*(1-u**8))
    }
    signal.visible=signal.count>0
    if(signal.visible)signal.instanceMatrix.needsUpdate=true
  }
}

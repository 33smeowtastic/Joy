import * as T from 'three'

// The free fall between the eastern racking nozzle and the decanter. Sample
// the *past* transverse acceleration of each parcel. New liquid at the lip
// responds first. The foot of the stream continues going in the old direction.
const g=9.81,span=5.37,v=1.94,h=1/120,steps=120,slices=96
const flight=distance=>(Math.sqrt(v*v+2*g*distance)-v)/g
const base=flight(span+.024)
const clamp=T.MathUtils.clamp
export function createPour(){
  const history=new Float64Array(steps+1),integral=new Float64Array(steps+1)
  let index=0,acc=0,lean=0,rate=0,was=0
  const stream={level:0,x:0,y:0,duration:base,clock:0,update,at,key}
  function at(u){
    const scaled=Math.min(steps-.001,u*stream.duration/h),i=Math.floor(scaled)
    return T.MathUtils.lerp(integral[i],integral[i+1],scaled-i)
  }
  function key(){
    const s=at(.5),x=stream.x
    return [x,(s-.25*x)*16/3,stream.y,stream.level]
  }
  function update(dt,room){
    const elapsed=clamp(dt,0,.145)
    stream.clock+=elapsed*(room.reduced?.246:1)
    acc+=elapsed
    while(acc>=h-1e-10){
      acc-=h
      const w=clamp(1-acc/Math.max(elapsed,1e-6),0,1)
      const a=T.MathUtils.lerp(was,room.angle,w)
      index=(index+1)%(steps+1)
      history[index]=-g*Math.sin(a)-.62*room.omega
      rate+=(34*(-a-lean)-3.6*rate-1.17*room.omega)*h
      lean=clamp(lean+rate*h,-.196,.196)
    }
    was=room.angle
    stream.level=Math.tan(lean)
    for(let k=0;k<steps;k++){
      const i=(index+steps+1-k)%(steps+1)
      integral[k+1]=integral[k]+(k+.5)*h*h*history[i]
    }
    for(let j=0;j<3;j++){
      stream.duration=flight(span+.024-stream.y)
      stream.x=at(1);stream.y=stream.x*stream.level
    }
  }
  return stream
}

function liquidSkin(maps,f){
  return new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{cellar:{value:maps.probe},age:f},
    vertexShader:`
      varying vec3 worldP,faceN;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        worldP=p.xyz;faceN=mat3(modelMatrix)*normal;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`
      uniform sampler2D cellar;
      varying vec3 worldP,faceN;
      uniform float age;
      vec3 bounce(vec3 r){
        return min(vec3(9.),texture2D(cellar,vec2(.5+atan(r.z,r.x)*.159155,.5+asin(clamp(r.y,-1.,1.))*.31831)).rgb);
      }
      void main(){
        vec3 n=normalize(faceN);
        vec3 eye=normalize(cameraPosition-worldP);
        float t=(sqrt(3.7636+19.62*max(.0,7.19-worldP.y))-1.94)*.101937;
        float ripple=sin(35.*(age-t)+n.x*3.2);
        float lace=sin(117.*(age-t)+.63*ripple);
        n=normalize(n+vec3(.047*lace,.076*ripple,.0));
        float fres=pow(1.-clamp(dot(n,eye),.0,1.),1.9);
        vec3 r=reflect(-eye,n);
        vec3 env=bounce(r),behind=bounce(refract(-eye,n,.751));
        float lip=pow(max(0.,1.-abs(r.x+.36+ripple*.11)),14.);
        float key=pow(max(0.,dot(r,normalize(vec3(-.38,.42,.79)))),16.);
        vec3 c=vec3(.29,.026,.019)+env*vec3(.58,.47,.39)+behind*vec3(.32,.03,.012);
        c+=vec3(1.,.65,.378)*((.86+.25*ripple)*fres+lip*(.26+.19*lace)+2.6*key);
        gl_FragColor=vec4(c,min(.94,.43+.43*fres+.28*key+.21*lip));
      }`
  })
}

export function bindPour(root,maps){
  const stream=createPour(),age={value:0}
  const origin=root.getObjectByName('RackingFlow')
  const bath=root.getObjectByName('RackingBath')
  const spray=root.getObjectByName('RackingFoam')
  const mesh=origin.children.find(m=>m.isMesh)
  const surface=bath.children.find(m=>m.isMesh)
  for(const item of [mesh,surface]){
    item.castShadow=false
    item.geometry.attributes.position.setUsage(T.DynamicDrawUsage)
    item.geometry.attributes.normal.setUsage(T.DynamicDrawUsage)
  }
  const pos=mesh.geometry.attributes.position,level=surface.geometry.attributes.position
  const rings=Array.from({length:slices+1},()=>[]),top=[]
  for(let i=0;i<pos.count;i++){
    const u=flight(-pos.getY(i))/base
    const k=clamp(Math.round(u*slices),0,slices)
    const len=Math.hypot(pos.getX(i),pos.getZ(i))
    rings[k].push({i,x:pos.getX(i)/len,z:pos.getZ(i)/len})
  }
  if(rings.some(r=>r.length<16))throw Error('incomplete racking jet')
  for(let i=0;i<level.count;i++){
    if(level.getY(i)<-.001)continue
    const x=level.getX(i),z=level.getZ(i)
    top.push({i,x,z,f:1-T.MathUtils.smoothstep(Math.hypot(x,z),.62,1.03)})
  }
  mesh.material=liquidSkin(maps,age)
  mesh.renderOrder=3
  mesh.geometry.computeBoundingSphere()
  mesh.geometry.boundingSphere.radius+=.78
  const particles=[]
  for(const item of spray.children){
    if(!item.isMesh)continue
    item.castShadow=false
    particles.push(item)
  }
  const watch=new T.Frustum(),box=new T.Box3(
    new T.Vector3(bath.position.x-1.3,.45,bath.position.z-1.26),
    new T.Vector3(bath.position.x+1.3,7.41,bath.position.z+1.26))
  const matrix=new T.Matrix4()
  return (dt,room,camera,hidden)=>{
    stream.update(dt,room)
    if(hidden||camera&&!watch.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)).intersectsBox(box))return
    const clock=age.value=stream.clock,slope=stream.level
    for(let j=0;j<=slices;j++){
      const u=j/slices,t=u*stream.duration
      const phase=clock-t
      const wobble=Math.sin(29.38*phase)+.39*Math.sin(51*phase)
      const x=stream.at(u)+.018*Math.sin(14.*phase)*Math.sin(Math.PI*u)
      const z=.019*Math.sin(27*phase)*Math.sin(Math.PI*u)
      const y=-t*(v+.5*g*t)
      const r=.097*Math.sqrt(v/(v+g*t))*(1+.16*wobble*u+.067*Math.sin(12*phase))
      for(const p of rings[j]){
        const w=r*(1+.043*p.x*p.z*wobble)
        pos.setXYZ(p.i,x+p.x*w,y,z+p.z*w)
      }
    }
    pos.needsUpdate=true
    mesh.geometry.computeVertexNormals()
    for(const p of top){
      const r=Math.hypot(p.x-stream.x,p.z)
      const wave=(.036*Math.sin(24*r-10.7*clock)*Math.exp(-3.1*r)-.048*Math.exp(-113*r*r))*p.f
      level.setY(p.i,slope*p.x+wave)
    }
    level.needsUpdate=true
    surface.geometry.computeVertexNormals()
    spray.position.x=bath.position.x+stream.x
    spray.position.y=bath.position.y+stream.y
    spray.rotation.z=Math.atan(slope)
    spray.rotation.y=.79*clock
    for(const [i,cloud] of particles.entries()){
      const energy=room.reduced?.035:.17
      cloud.scale.y=1+energy*Math.sin(clock*14.2+4*i)
    }
  }
}

import * as T from 'three'
export function garnish(root,scene,maps){
  let seed=63
  const random=()=>((seed=1664525*seed+1013904223>>>0)/4294967296)
  const focus={value:new T.Vector3(0,0,1)},clearing={value:0}
  // One convex volume per bead. The inradius of a unit icosahedron is
  // 0.79465447, so every ray reaching the exact unit sphere also crosses
  // this shell. Its facets are never shaded or used for depth. This keeps
  // the same smooth, round film at every distance without a mesh LOD pop.
  const bubbles=new T.InstancedMesh(new T.IcosahedronGeometry(1.261,0),new T.ShaderMaterial({
    uniforms:{picture:{value:maps.probe},focus,clearing},transparent:true,depthWrite:false,vertexShader:`
      varying vec3 view;
      flat out vec4 bead;
      flat out vec2 lens;
      void main(){
        vec4 centre=modelViewMatrix*instanceMatrix[3];
        bead=vec4(centre.xyz,instanceMatrix[0].x);
        lens=vec2(projectionMatrix[2][2],projectionMatrix[3][2]);
        vec4 p=centre+vec4(mat3(modelViewMatrix)*position*bead.w,0.);
        view=-p.xyz;
        gl_Position=projectionMatrix*p;
      }`,fragmentShader:`
      varying vec3 view;
      flat in vec4 bead;
      flat in vec2 lens;
      uniform sampler2D picture;
      uniform vec3 focus;
      uniform float clearing;
      vec3 world(vec3 d){
        d=normalize((vec4(d,0.)*viewMatrix).xyz);
        return texture2D(picture,vec2(.5+atan(d.z,d.x)*.159155,.5+asin(clamp(d.y,-1.,1.))*.31831)).rgb;
      }
      void main(){
        // Find the closest point on the eye ray first. Subtracting two
        // squared eye distances would lose a small bubble in a 98 m shot.
        vec3 v=normalize(view);
        float along=-dot(bead.xyz,v);
        vec3 offset=-along*v-bead.xyz;
        float chord2=bead.w*bead.w-dot(offset,offset);
        if(chord2<=0.)discard;
        float halfChord=sqrt(chord2);
        float depth=(along-halfChord)*v.z;
        if(depth<=0.)discard;
        gl_FragDepth=.5+.5*(lens.y/depth-lens.x);
        vec3 n=normalize(offset+halfChord*v);
        float a=clamp(dot(v,n),0.,1.);
        float f=pow(1.-a,2.3);
        vec3 q=reflect(-v,n);
        float g=pow(max(0.,dot(q,normalize(vec3(-.6,.85,.1)))),12.);
        float h=pow(max(0.,dot(q,normalize(vec3(.55,-.63,.34)))),7.);
        float stripe=pow(max(0.,1.-abs(q.y-.28)),23.)*max(0.,q.x);
        vec3 env=world(q),back=world(refract(-v,n,.776));
        vec3 tint=.84+.16*cos(17.*a+vec3(1.8,.4,5.1));
        vec3 shine=vec3(1.8,1.53,1.19)*g+vec3(1.14,.45,.21)*h+stripe*vec3(1.68,1.21,1.02);
        vec3 color=env*tint*1.38+.23*back+vec3(1.38,.54,.18)*f+shine;
        float opaque=dot(env,vec3(.39,.52,.09));
        float opacity=clamp(.076+.72*f+g*1.76+.57*h+stripe+.29*opaque,.052,.954);
        // Keep the original orb and its course. Only its film goes clear
        // where it crosses the face currently selected for a toss.
        if(clearing>.005){
          float range=length(focus);
          float off=length(focus-v*range);
          opacity*=1.-.96*clearing*(1.-smoothstep(.54,1.04,off));
        }
        gl_FragColor=vec4(color,opacity);
      }`}),384)
  bubbles.frustumCulled=false;bubbles.renderOrder=4;scene.add(bubbles)
  bubbles.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const frustum=new T.Frustum(),test=new T.Sphere(),vp=new T.Matrix4()
  const pool=Array.from({length:236},(_,i)=>{
    const inside=i<43,s=i%2?1:-1
    return {inside,x:(inside?random()*1.9:2.91+random()*3.63)*s,y:random(),z:inside?random()*1.82-1.42:random()*6-4.41,
      r:(inside?.062:.245)*(.16+random()**3),speed:.039+random()*.053,phase:random()*6}
  })
  // A narrow live updraft in the oculus, and two streams in front of the
  // distillers. These are real spheres, refracting the cellar capture.
  for(let i=0;i<104;i++){
    const roof=i<54
    const x=roof?(random()-.5)*5.47:(i%2?1:-1)*(3.37+random()*1.14)
    pool.push({inside:false,x,y:random(),z:roof?random()*2-2.38:random()*.57+1.54,
      r:(roof?.185:.145)*(.22+random()**2),speed:roof?.29+random()*.22:.045+random()*.067,
      phase:random()*6,roof})
  }
  // In a tall panorama the overflow streams continue into the condenser
  // and down the sides of the return well, in front of the two bearings.
  for(let i=0;i<44;i++){
    const top=i<21
    pool.push({outer:true,top,inside:false,x:(i%2?1:-1)*(6.86+random()*6.24),
      y:random(),z:random()*10+4.26,r:.093+.58*random()**3,
      speed:.031+.044*random(),phase:random()*6})
  }
  const points=new T.BufferGeometry(),dust=[]
  for(let i=0;i<780;i++)dust.push((random()-.5)*26,random()*13,random()*12-8)
  points.setAttribute('position',new T.Float32BufferAttribute(dust,3))
  const flecks=new T.Points(points,new T.PointsMaterial({color:0xffcd93,size:.031,opacity:.68,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
  scene.add(flecks)
  const liquid=root.getObjectByName('Must'),crystal=root.getObjectByName('Crystal')
  // The set carries fifteen glass panes around a five-sided mouth. The web
  // pass intersects those same planes per ray to avoid sorting translucent faces.
  liquid.visible=false
  crystal.traverse(o=>{if(o.material?.name==='CrystalWall')o.visible=false})
  const dummy=new T.Object3D()
  let clock=0
  let rotation=0
  return (dt,sim,elapsed,camera,hidden=false,subject=null)=>{
    clock+=dt
    rotation+=elapsed*.18
    crystal.rotation.y=rotation
    if(hidden)return
    if(subject)focus.value.copy(subject).applyMatrix4(camera.matrixWorldInverse).multiplyScalar(-1)
    clearing.value+=((subject?1:0)-clearing.value)*(1-Math.exp(-13*elapsed))
    if(camera)frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    flecks.position.y=.27*Math.sin(clock*.43)
    flecks.position.x=.14*Math.sin(clock*.7)
    bubbles.count=0
    for(let i=0;i<pool.length;i++){
      const b=pool[i],phase=(clock*b.speed+b.y)%1
      if(b.outer&&camera?.position.z<21)continue
      const y=b.outer?(b.top?14.03+phase*18.39:-19.84+phase*17.18):
        b.inside?5.88+phase*2.19:b.roof?12.41+phase*1.91:phase*13.17
      const x=b.x+Math.sin(clock*.82+b.phase+y*.85)*.17+sim.angle*(y-5)
      dummy.position.set(x,y,b.z)
      if(b.inside&&sim.cradle){
        dummy.position.x+=sim.cradle.x
        dummy.position.y+=sim.cradle.y
      }
      const wide=b.outer?T.MathUtils.smoothstep(camera.position.z,21,58):1
      dummy.scale.setScalar(b.r*Math.min(1,phase*9,(1-phase)*10)*wide)
      if(camera&&!frustum.intersectsSphere(test.set(dummy.position,dummy.scale.x)))continue
      dummy.updateMatrix()
      bubbles.setMatrixAt(bubbles.count++,dummy.matrix)
    }
    bubbles.visible=bubbles.count>0
    if(bubbles.visible)bubbles.instanceMatrix.needsUpdate=true
  }
}

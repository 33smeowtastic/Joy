import * as T from 'three'
import {topLight} from './ferment.mjs'
import {goldGate} from './amber.mjs'

export async function cellarMaps(stock){
  async function read(name,size){
    const buf=await stock.read(name)
    if(buf.byteLength!==size)throw Error('Lighting • incomplete '+name)
    return buf
  }
  const [room,surface,charge]=await Promise.all([read('room.half',768*384*8),read('veneer.bin',1024*512*4),read('lanterns.bin',128*64*96*4)])
  const probe=new T.DataTexture(new Uint16Array(room),768,384,T.RGBAFormat,T.HalfFloatType)
  probe.mapping=T.EquirectangularReflectionMapping
  probe.magFilter=probe.minFilter=T.LinearFilter
  probe.needsUpdate=true
  const grain=new T.DataTexture(new Uint8Array(surface),1024,512)
  grain.generateMipmaps=true
  grain.wrapS=grain.wrapT=T.RepeatWrapping
  grain.minFilter=T.LinearMipmapLinearFilter;grain.magFilter=T.LinearFilter
  grain.anisotropy=2;grain.needsUpdate=true
  const glow=new T.Data3DTexture(new Uint8Array(charge),128,64,96)
  glow.format=T.RGBAFormat;glow.type=T.UnsignedByteType;glow.unpackAlignment=1
  glow.minFilter=glow.magFilter=T.LinearFilter;glow.needsUpdate=true
  return {probe,grain,glow}
}

const vary='varying vec3 cutP;varying vec3 houseP;varying vec3 cutN;\n'
const finish=`
uniform sampler2D oak;
uniform highp sampler3D lamp;
uniform float seconds;
// Lanes in the vector select parquet and staves, worked metal, glass, vats.
uniform vec4 finishKind;
uniform float groundBoards;
vec2 lumber(vec3 p,vec3 n){
  vec3 k=abs(n);
  // Plank tops run along X. Door panels are quarter sawn vertically.
  bool top=k.y>max(k.x,k.z);
  vec2 side=k.z>=k.x ? p.xy : p.zy;
  vec2 uv=top?p.xz:side.yx;
  float stave=top?p.y:(k.z>k.x?p.z:p.x);
  return uv*vec2(.314,.792)+fract(stave*vec2(.835,3.419));
}
`
function coat(shader,kind,maps,time,boards){
  shader.uniforms.groundBoards={value:+boards}
  shader.uniforms.oak={value:maps.grain}
  shader.uniforms.lamp={value:maps.glow}
  shader.uniforms.seconds=time
  shader.uniforms.finishKind={value:kind}
  shader.vertexShader=vary+shader.vertexShader.replace('#include <project_vertex>',`
    #include <project_vertex>
    cutP=position;cutN=normal;
    houseP=cameraPosition+(vec4(mvPosition.xyz,0.)*viewMatrix).xyz;
  `)
  shader.fragmentShader=vary+finish+shader.fragmentShader
    .replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      // The seven-millimetre bevels subtend less than a pixel at a
      // grazing angle. Integrate them into the adjacent plank at distance.
      float deck=groundBoards*(1.-smoothstep(.0073,.0081,abs(houseP.y+.001)))
        *smoothstep(5.84,13.76,vViewPosition.z)*step(houseP.z,5.648);
      vec2 veneer=lumber(mix(cutP,vec3(cutP.x,-.001,cutP.z),deck),
        mix(cutN,vec3(0.,1.,0.),deck));
      vec4 grain=texture2D(oak,veneer);
      vec4 barks=texture2D(oak,veneer.yx*vec2(.64,.47)+vec2(.313,.735));
      float wood=finishKind.x,alloy=finishKind.y,glass=finishKind.z,tank=finishKind.w;
      float toning=.27+1.22*grain.r+.16*barks.b;
      diffuseColor.rgb*=mix(vec3(1.),vec3(toning,toning*(.9+.182*grain.r),toning*.98),wood);
      float patina=max(0.,.44-grain.b)*alloy;
      diffuseColor.rgb*=1.+alloy*(.079*(grain.g-.5)+.12*(barks.b-.5));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.114,.05,.047),patina*.41);
      float etch=grain.g-.5;
      float lip=alloy*(1.-smoothstep(.10,.27,abs(houseP.y-1.13)))*(1.-smoothstep(.22,.61,abs(length(houseP.xz-vec2(0.,-3.55))-4.91)));
      float stop=alloy*(1.-smoothstep(.02,.13,abs(houseP.y-.209)))*(1.-smoothstep(.49,.69,abs(houseP.z-2.65)));
      roughnessFactor=clamp(roughnessFactor+.082*lip+.225*stop+(.126*wood+.22*alloy+.047*glass)*etch+
        (.15*wood+.14*alloy)*(barks.b-.46)+patina*.23,.075,.95);
    `)
    .replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 up=mat3(viewMatrix)*vec3(0.,1.,0.);
      normal=normalize(mix(normal,up,deck));
      vec3 u=dFdx(-vViewPosition),v=dFdy(-vViewPosition);
      vec3 i=cross(v,normal),j=cross(normal,u);
      float delta=dot(u,i);
      float relief=(wood*.00146+alloy*.00061)*grain.a+alloy*.00078*grain.g+glass*.00082*barks.b;
      vec3 slope=sign(delta)*(dFdx(relief)*i+dFdy(relief)*j);
      normal=normalize(normal-slope*(1.-.63*deck)/max(.000028,abs(delta)));
    `)
    .replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      if(tank>.1){
        vec2 st=vec2(1.61*cutP.x+1.42*cutP.z,.64*cutP.y)-vec2(0.,.14*seconds);
        vec4 motes=texture2D(oak,st*.24);
        vec2 cell=st*vec2(8.,16.)+vec2(motes.g*1.64,-motes.a);
        vec2 key=floor(cell);
        vec3 hash=fract(vec3(key.xyx)*vec3(.1031,.1030,.0973));
        hash+=dot(hash,hash.yzx+33.33);
        vec3 id=fract((hash.xxy+hash.yzz)*hash.zyx);
        vec2 speck=fract(cell)-.5-.43*(id.xy-.5);
        speck.x+=.034*sin(seconds*1.79+24.*id.y);
        float radius=length(speck);
        float bead=pow(max(0.,1.-7.*abs(radius-(.057+.103*id.x))),3.)*step(.764,id.z);
        bead*=.73+.27*cos(id.y*31.+seconds*1.7);
        vec3 liquid=mix(vec3(.62,.029,.019),vec3(.32,.003,.011),smoothstep(.4,1.,motes.g));
        totalEmissiveRadiance+=liquid*(.071+.33*motes.b)+vec3(1.8,.34,.042)*bead;
      }
    `)
    .replace('#include <lights_fragment_begin>',`
      // Most of the ten local lights are out of range or behind this
      // surface. Both direct terms are then exactly zero. Skip their
      // GGX evaluation and lookups. A clear coat has its own normal.
      #if defined(RE_Direct) && !defined(USE_CLEARCOAT)
        #undef RE_Direct
        #define RE_Direct(l,p,n,v,cc,m,outLight) if(l.visible && dot(n,l.direction)>0.) RE_Direct_Physical(l,p,n,v,cc,m,outLight)
      #endif
      #include <lights_fragment_begin>
    `)
    .replace('#include <aomap_fragment>',`
      #include <aomap_fragment>
      vec3 normalW=(vec4(normal,0.)*viewMatrix).xyz;
      vec3 sampleP=(houseP+vec3(16.,1.,17.)+.195*normalW)/vec3(32.,16.,24.);
      vec4 lum=texture(lamp,sampleP);
      float cavity=clamp(1.-.72*lum.w,.33,1.);
      vec3 bounced=lum.rgb*lum.rgb*5.56;
      float storey=smoothstep(-6.8,.051,houseP.y)*(1.-smoothstep(13.47,21.51,houseP.y));
      storey*=1.-.91*smoothstep(5.5,11.9,houseP.z)*smoothstep(12.86,13.26,houseP.y);
      float upper=smoothstep(13.61,18.38,houseP.y);
      float lower=1.-smoothstep(-8.86,-4.35,houseP.y);
      float cell=max(upper,lower);
      if(cell>.0){
        vec3 a=houseP-vec3(-4.65,24.7,1.6);
        vec3 b=houseP-vec3(5.43,24.8,1.61);
        vec3 c=houseP-vec3(-3.18,-10.72,3.18);
        vec3 d=houseP-vec3(5.38,-9.93,3.34);
        vec3 upperLight=vec3(1.63,.76,.24)/(1.+.13*dot(a,a))+vec3(1.38,.38,.13)/(1.+.087*dot(b,b));
        vec3 lowerLight=vec3(1.62,.43,.136)/(1.+.19*dot(c,c))+vec3(1.25,.582,.192)/(1.+.131*dot(d,d));
        vec3 returnLamp=houseP-vec3(sign(houseP.x)*8.87,-3.83,1.82);
        lowerLight+=vec3(1.874,.623,.23)/(1.+.25*dot(returnLamp,returnLamp));
        vec3 daylight=vec3(.57,.336,.193)*exp(-.0091*houseP.x*houseP.x)*smoothstep(14.,31.,houseP.y);
        bounced=mix(bounced,upperLight+lowerLight+daylight,cell);
        storey=max(storey,cell*(.56*upper+.39*lower));
        cavity=mix(cavity,.91,cell);
      }
      reflectedLight.indirectDiffuse*=cavity;
      reflectedLight.indirectSpecular*=.56+.44*cavity;
      reflectedLight.directDiffuse*=.62+.38*cavity;
      reflectedLight.directSpecular*=.61+.39*cavity;
      float rim=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),2.);
      reflectedLight.indirectDiffuse+=bounced*diffuseColor.rgb*(.33+.49*cavity);
      reflectedLight.indirectSpecular+=bounced*(.017+rim*.091)*(.15+alloy+glass);
      // Red water caustics play across the back of the counter and the aisle.
      vec2 d=houseP.xz-vec2(0.,-1.);
      float beam=exp(-.037*dot(d,d))*max(.0,normalW.y);
      float f=sin(houseP.x*2.62+houseP.z*3.74+1.67*grain.b+.6*seconds);
      float g=sin(houseP.z*3.43-houseP.x*4.21+.44*seconds+1.91*barks.b);
      reflectedLight.indirectDiffuse+=vec3(.37,.056,.018)*beam*diffuseColor.rgb*pow(1.-min(1.,abs(f+.68*g)),3.);
      reflectedLight.directDiffuse*=.19+.81*storey;
      reflectedLight.indirectDiffuse*=.12+.88*storey;
      reflectedLight.indirectSpecular*=.166+.834*storey;
      reflectedLight.directSpecular*=(.156+.844*storey)*(1.-.45*stop);
    `)
}

export function finishSurfaces(root,maps,time){
  const seen=new Set()
  root.traverse(o=>{
    if(!o.isMesh)return
    const boards=o.parent.name==='Vault'&&['Oak.Cask','Oak.Parquet'].includes(o.material.name)
    const m=boards?(o.material=o.material.clone()):o.material
    const moving=o.parent.name.startsWith('Joy')||o.parent.name.startsWith('Cargo')||o.parent.name.startsWith('Life')||['Must','Crystal'].includes(o.parent.name)
    o.castShadow=!moving&&!m.transparent&&m.emissiveIntensity<1.5&&!['Wick.Light','Skylight','Watergate'].includes(m.name)
    o.receiveShadow=true
    if(seen.has(m))return
    seen.add(m)
    if(m.transparent){m.depthWrite=false;m.side=T.DoubleSide;m.forceSinglePass=true}
    if(m.name==='Watergate'){goldGate(m,time);return}
    if(m.name.startsWith('Coupe.'))return
    const wood=m.name.startsWith('Oak')||m.name.includes('Wood')
    const glass=/Glass|Bottle|Onyx|Redglass|Lacquer|Vial|Jar/.test(m.name)
    const steel=m.metalness>.55&&!glass&&!wood
    const tank=m.name.includes('Ferment')||m.name==='Cellar.Claret'
    if(m.name==='Skylight'){topLight(m,time,maps);return}
    if(m.name==='Wick.Light'){m.emissive.setRGB(1,.576,.3);m.emissiveIntensity=3.35}
    const kind=new T.Vector4(+wood,+steel,+glass,+tank)
    m.customProgramCacheKey=()=> 'joy-surface-15'
    m.onBeforeCompile=s=>coat(s,kind,maps,time,boards)
  })
}

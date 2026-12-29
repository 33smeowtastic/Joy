import {ingress,egress,smallScale} from './breakwater.mjs'
import {faceDistance,swimTop} from './membrane.mjs'
import {vintageWaveGLSL} from './vintage-wave.mjs'
import {confine} from './vessel.mjs'
import * as T from 'three'
import {createHunt} from './hunt.mjs'
import {createAnise} from './anise.mjs'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

const {clamp,lerp,smoothstep}=T.MathUtils
const tau=Math.PI*2
const {sin,cos,hypot}=Math
const tokens=['ReedLight','EnamelCarp','TeaFlower']
const byName=(o,name)=>{
  const found=o.getObjectByName(name)
  if(!found)throw Error('Missing cuvée part '+name)
  return found
}
function dice(seed){
  return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
}

export function createSwim(signal=()=>{}){
  const p={}
  // A stroke starts on a successful impulse, never on a held button or a
  // rejected tap in cooldown. Animation and the two wakes share this clock.
  const burst={age:Infinity,x:1,y:0,quiet:false}
  let accumulator=0,wasDown=false,charge=false,entrySide=0,plunge=false
  function reset(entry={},stroke=null){
    entrySide=stroke&&!stroke.calm?(entry.face<0?-1:1):0
    plunge=!!entrySide
    Object.assign(p,{x:0,y:1.7,z:0,vx:0,vy:-.63,vz:0,time:0,face:1,kick:0,glide:0,...entry})
    accumulator=0;wasDown=charge=false;burst.age=Infinity
  }
  reset()
  const h=1/120
  function update(dt,{move=0,lift=0,boost=false,rotation=0,reduced=false}={}){
    const n=Math.max(1,hypot(move,lift))
    move/=n;lift/=n
    charge=charge||!!(boost&&!wasDown)
    wasDown=!!boost
    accumulator+=clamp(dt,0,.1)
    while(accumulator>=h){
      accumulator-=h
      p.time+=h
      p.kick=Math.max(0,p.kick-h)
      if(Math.abs(move)>.09)p.face=Math.sign(move)
      if(charge&&p.kick<=0){
        const d=hypot(move,lift)
        burst.x=d>.15?move/d:p.face
        burst.y=d>.15?lift/d:.04
        burst.age=0;burst.quiet=reduced
        p.vx+=3.72*burst.x
        p.vy+=3.42*burst.y
        p.kick=.68
        signal('kick',.75,p)
      }
      charge=false
      burst.age+=h
      const t=p.time
      const current=.48*Math.exp(-3.1*(Math.abs(p.x)-4.47)**2)
      // The first passive stroke shares the player's collisions. A deliberate
      // input takes over immediately and releasing it never restarts the kick.
      if(entrySide&&(boost||hypot(move,lift)>.12||t>=2.2))entrySide=0
      const drift=entrySide?smoothstep(t,.19,.62)*(1-smoothstep(t,.73,1.47)):0
      // A held approach direction steers the swimmer, but it must not
      // arrest the falling body before the glass opens around the lens.
      // An intentional vertical stroke or kick takes over immediately.
      if(boost||Math.abs(lift)>.12||t>=1.96)plunge=false
      const dive=plunge?1-smoothstep(t,.3,.74):0
      const buoyancy=plunge?smoothstep(t,.78,1.18)*(1-smoothstep(t,1.31,1.96)):0
      p.glide=entrySide?smoothstep(t,.23,.63)*(1-smoothstep(t,1.23,2.18)):0
      const drag=1-Math.exp(-h*(p.kick>.4?3.3:5.45))
      const resistance=dive?1-Math.exp(-h*(5.45-2.8*dive)):drag
      // Oscillatory suspended motion at rest. Currents are much weaker than
      // paddling, including near the wall, so no cove can trap the swimmer.
      p.vx=lerp(p.vx,3.55*move+.79*drift*entrySide+(1-drift)*.067*sin(t*1.08+.32*p.y),drag)
      p.vy=lerp(p.vy,3.15*lift+.115*sin(1.41*t)+current-.68*dive+.48*buoyancy,resistance)
      // A gentle eddy retains depth through entry and recoil. No extra
      // steering axis can draw the player away from the three keepsakes.
      p.vz=lerp(p.vz,-.29*p.z+.08*cos(t*1.8)-.39*drift,drag)
      p.y+=h*p.vy
      p.z+=h*p.vz
      if(p.y>swimTop){p.y=swimTop;p.vy*=-.14}
      if(Math.abs(p.z)>1.25)p.vz*=-.13
      p.x+=h*p.vx
      confine(p,rotation)
    }
  }
  return {player:p,burst,reset,update}
}

// Light below the free surface. Facet normal and world position come from
// the same fifteen triangular panes as the Blender vessel, rotating in 3D.
const liquidVertex=/* glsl */`
varying vec3 p, norm;
void main(){
  p=(modelMatrix*vec4(position,1.)).xyz;
  norm=normalize(mat3(modelMatrix)*normal);
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}
`


const noise=/* glsl */`
float rand2(vec2 q){
  vec3 v=fract(q.xyx*.1031);
  v+=dot(v,v.yzx+33.33);
  return fract((v.x+v.y)*v.z);
}
float wineNoise(vec2 q){
  vec2 a=floor(q),f=fract(q); f=f*f*(3.-2.*f);
  return mix(mix(rand2(a),rand2(a+vec2(1,0)),f.x),mix(rand2(a+vec2(0,1)),rand2(a+1.),f.x),f.y);
}
float lens(vec2 q,float s){
  q.x+=.32*sin(1.72*q.y+s)+.24*sin(3.1*q.x-.7*s);
  q.y+=.34*sin(2.34*q.x+.47*s)+.17*cos(4.22*q.y-.23*s);
  float a=sin(5.3*q.x+.77*s)+cos(6.4*q.y-s)+.8*cos(4.*q.x+3.4*q.y+.6*s);
  float b=cos(3.*q.x-2.21*q.y+s)+.59*sin(5.11*q.y+.5*s);
  return .81*pow(max(0.,1.-.53*abs(a)),5.)+.37*pow(max(0.,1.-.58*abs(b)),4.);
}
`
const lanternField=/* glsl */`
uniform sampler2D cellarImage;
uniform bool cellarLight;
vec3 cellar(vec3 dir){
  if(!cellarLight)return vec3(.255,.043,.015);
  vec3 v=normalize(dir);
  vec2 uv=vec2(.5+atan(v.z,v.x)*.159154943,.5+asin(clamp(v.y,-1.,1.))*.318309886);
  vec3 glow=texture2D(cellarImage,uv).rgb;
  // Maintain the hue of actual bright lamps, compress only their intensity.
  return glow/(1.+.315*max(glow.r,max(glow.g,glow.b)));
}
`
const walls=/* glsl */`
uniform vec4 cell;
uniform vec3 sky;
uniform float secs;
varying vec3 p,norm;
`+noise+lanternField+/* glsl */`
void main(){
  if(dot(p-cell.xyz,sky)>.15*cell.w)discard;
  vec3 d=normalize(p-cameraPosition);
  vec3 n=-normalize(norm);
  vec3 through=refract(d,n,.917);
  // Refract each ray across the facet toward a much larger cylinder of
  // cellar light. Unlike a metal probe, no rectangular softboxes are imaged.
  float b=dot(p.xz,through.xz),a=max(.001,dot(through.xz,through.xz));
  float travel=(sqrt(max(.0,b*b-a*(dot(p.xz,p.xz)-784.)))-b)/a;
  vec3 q=p+travel*through;
  float azimuth=atan(q.z,q.x);
  float h=wineNoise(p.xy*.27+vec2(secs*.041,0.));
  float noise=wineNoise(q.xy*.16+vec2(.04*secs,.2*sin(azimuth)));
  float air=pow(smoothstep(-9.3,4.8,p.y),1.31);
  float incidence=clamp(abs(dot(d,n)),0.,1.);
  float crease=.43+.57*pow(incidence,.68);
  vec3 absorption=mix(vec3(.015,.0008,.009),vec3(.166,.004,.022),air);
  vec3 c=absorption*crease*(.46+.67*h+.25*noise);
  float low=sin(azimuth*11.+.07*secs)+.57*sin(azimuth*21.);
  float rib=cos(azimuth*32.+.25*low+.27*noise);
  float shelf=abs(sin(.188*q.y+.53+.17*noise));
  float bands=exp(-5.*shelf)+.26*exp(-35.*abs(shelf-.16));
  float lamps=pow(max(0.,rib),8.)*exp(-.052*pow(abs(q.y-2.45-.51*low),2.));
  float refracted=pow(max(.0,cos(azimuth*15.+.21*low)),31.)*(.4+.6*h);
  float broken=lens(p.xz*.38+p.xy*.184,secs*.53);
  float cone=exp(-.058*dot(p.xz,p.xz));
  c+=vec3(.49,.069,.021)*(.09*bands+.22*lamps+.17*air*refracted)*crease;
  c+=vec3(.39,.067,.018)*(.045+air*.44)*broken*(.23+.77*h);
  c+=vec3(.13,.013,.041)*pow(1.-incidence,2.);
  c+=vec3(.32,.068,.023)*max(0.,.19+cone)*air*h;
  if(cellarLight){
    // The cellar seen across the far wall has parallax. A gently warped
    // aperture lets the lit windows break up between moving facets.
    vec3 refractedDir=normalize(q+vec3(.98*h,1.36+.57*broken,.44*noise));
    vec3 spread=vec3(.008,.005,-.006)*(.76+1.14*noise);
    vec3 hall=cellar(refractedDir)*.52;
    hall+=.24*(cellar(refractedDir+spread)+cellar(refractedDir-spread));
    c+=vec3(.193,.126,.081)*hall*(.22+.78*air)*smoothstep(.2,.84,incidence);
  }
  gl_FragColor=vec4(c,1.);
}`
const waves=/* glsl */`
uniform float secs,waveClock,waveGain,waveSlosh;
uniform vec4 cell,waveDrop;
uniform vec3 sky;
${vintageWaveGLSL}
`
const levelVertex=liquidVertex.replace('void main()',waves+'void main()').replace('  gl_Position=',`
  float k=cell.w/${smallScale};
  vec2 q=(p.xz-cell.xz)/k;
  // Replace the baked preview displacement. The water is not attached to
  // the spinning pentagon, and metres stretch with the room around the cat.
  p.y=cell.y-(sky.x/sky.y)*(p.x-cell.x)+k*vintageHeight(q,waveClock,waveDrop,waveGain,waveSlosh);
  gl_Position=`)
const level=/* glsl */`
varying vec3 p,norm;
uniform float facetTurn;
`+noise+waves+lanternField+/* glsl */`
// Nearest of five rising and five falling belt triangles. At mean level
// their section is a decagon. Above or below it the two apothems differ.
float bankDistance(vec3 local){
  float angle=atan(local.z,local.x)+facetTurn-1.570796327;
  float a=mod(angle+.628318531,1.256637061)-.628318531;
  float r=length(local.xz)*.98224695;
  return ${faceDistance/smallScale}-max(r*cos(a)-.18759247*local.y,
    r*cos(.628318531-abs(a))+.18759247*local.y);
}
void main(){
  float k=cell.w/${smallScale};
  vec3 cam=cameraPosition-cell.xyz;
  float offset=dot(cam,sky);
  if(offset>.145*k)discard;
  if(offset>-.145*k && offset>sky.y*k*vintageHeight(cam.xz/k,waveClock,waveDrop,waveGain,waveSlosh))discard;
  vec3 local=(p-cell.xyz)/cell.w;
  float clearance=bankDistance(local);
  if(clearance<-.005)discard;
  vec2 q=local.xz;
  float grit=wineNoise(q*vec2(2.47,4.6)+vec2(.32,-.16)*secs);
  vec2 ripple=q+vec2(.23,-.14)*grit;
  vec2 metres=(p.xz-cell.xz)/k;
  vec3 w=vintageWave(metres,waveClock,waveDrop,waveGain,waveSlosh);
  vec2 slope=w.yz+waveGain*vintageFine(metres,waveClock,length(fwidth(metres)));
  vec3 v=normalize(p-cameraPosition);
  vec3 n=normalize(vec3(slope.x-sky.x/sky.y,-1.,slope.y));
  float incidence=clamp(-dot(v,n),0.,1.);
  vec3 r=reflect(v,n);
  vec3 transmitted=refract(v,n,1.345);
  float snell=1.-1.345*1.345*(1.-incidence*incidence);
  float window=smoothstep(0.,.178,snell);
  vec3 outside=vec3(0.);
  if(window>.001){
    vec3 sky=cellar(transmitted+vec3(.021,.24,0.));
    outside=vec3(.39,.137,.031)+sky*vec3(.58,.56,.45);
  }
  vec3 interior=cellar(r+.018*p);
  float shine=pow(max(0.,dot(r,normalize(vec3(.23,-.38,-.86)))),89.);
  float caustic=lens(ripple*1.27,secs*.66);
  float gold=exp(-.053*dot(q,q));
  // Low, nearly horizontal rays travel much farther in the wine. At
  // grazing incidence the surface reflects the cellar through that wine.
  float path=length(p-cameraPosition);
  float reach=smoothstep(5.6,18.6,path);
  float aperture=smoothstep(.12,.67,incidence);
  float fillet=pow(max(0.,1.-abs(r.y+.437)),51.)*(.33+.67*grit);
  vec3 port=mix(vec3(.053,.002,.012),vec3(.164,.015,.017),grit*.49+.46*gold);
  vec3 c=port+interior*vec3(.181,.172,.157)+vec3(.103,.027,.006)*gold;
  c=mix(c,outside,.77*window);
  c+=vec3(.9,.46,.178)*(.094*caustic+.041*aperture)*(.26+.74*gold);
  c+=vec3(1.74,1.18,.72)*(.68*shine+.48*fillet)*(.27+gold*.6);
  float bank=1.-smoothstep(.03,2.86,clearance);
  vec3 wine=vec3(.147,.005,.018)+vec3(.081,.014,.004)*(grit*.29+gold);
  c=mix(c,wine,vec3(.69,.81,.66)*reach+.12*bank);
  c+=vec3(.41,.114,.034)*exp(-9.4*abs(clearance-.067))*(.17+.83*grit);
  gl_FragColor=vec4(c,1.);
}`

// Refract the actual scene through each rising three-dimensional pearl. The
// separate depth sample clips even a large bubble against intervening solids.
const pearlVertex=/* glsl */`
uniform vec3 swimmer,sky;
uniform vec4 cell;
varying vec3 N,V;
varying float span,clarity;
void main(){
  mat4 m=modelViewMatrix*instanceMatrix;
  vec4 eye=m*vec4(position,1.);
  N=normalize(mat3(m)*normal); V=-eye.xyz;
  float radius=length(m[0].xyz);
  span=radius*projectionMatrix[1][1]/max(.01,-eye.z);
  vec3 guest=(viewMatrix*vec4(swimmer,1.)).xyz;
  vec3 centre=m[3].xyz;
  float scale=-guest.z/max(.1,-centre.z);
  float clear=length(guest.xy-centre.xy*scale)-radius*scale;
  float overlap=(1.-smoothstep(.29,.84,clear))*smoothstep(.028,.132,radius);
  clarity=(1.-.96*overlap*smoothstep(.0,.48,centre.z-guest.z))
         *(1.-.44*smoothstep(1.65,5.7,guest.z-centre.z));
  // The same physical bubble is visible through the glass before impact.
  // Its rim catches less light through a long column of ruby liquid.
  float submerged=-dot(instanceMatrix[3].xyz-cell.xyz,sky);
  clarity*=smoothstep(-radius*.31,radius*.74,submerged)*
           (.31+.69*smoothstep(.275,.714,cell.w));
  gl_Position=projectionMatrix*eye;
}
`
const pearlFragment=/* glsl */`
uniform sampler2D picture,depthMap;
uniform vec2 px;
varying vec3 N,V;
varying float span,clarity;
void main(){
  vec2 uv=gl_FragCoord.xy*px;
  if(gl_FragCoord.z>texture2D(depthMap,uv).r+.000002)discard;
  vec3 n=normalize(N),v=normalize(V);
  float facing=clamp(dot(n,v),0.,1.);
  float rim=pow(1.-facing,1.68);
  vec3 ref=refract(-v,n,.7518);
  vec2 offset=(ref+v).xy*span*.79;
  vec3 behind=texture2D(picture,clamp(uv+offset,.001,.999)).rgb;
  vec3 reflected=reflect(-v,n);
  float f1=pow(max(0.,dot(n,normalize(vec3(-.44,.64,.63)))),119.);
  float f2=pow(max(0.,dot(n,normalize(vec3(.41,.49,.91)))),278.);
  float lip=pow(max(0.,1.-abs(reflected.y+.66)),19.)*smoothstep(.01,.64,reflected.x);
  float arch=pow(max(0.,1.-abs(reflected.y-.83)),26.)*smoothstep(-.58,.28,-reflected.z);
  float glint=2.6*f1+1.48*f2+.73*lip+.65*arch;
  float sheen=pow(1.-facing,3.);
  vec3 c=pow(behind/(behind+.28),vec3(.53));
  c+=vec3(1.,.972,.89)*glint;
  vec3 film=.092*cos(vec3(0.,2.2,4.4)+13.*facing+3.1*n.y);
  c+=(mix(vec3(.76,.59,.72),vec3(1.2,.96,.61),.5+.5*n.x)+film)*(.44*rim+.59*sheen);
  gl_FragColor=vec4(c,clarity*min(1.,.127+.43*rim+.42*sheen+.92*glint));
}
`
const screenVertex=/* glsl */`
varying vec2 st;
void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}
`
// Identical radiance on both sides of the instant the camera is wholly
// inside the cell. This is applied to one live HDR buffer and its depth.
export const wineTransport=/* glsl */`
uniform mat4 inversePV;
uniform float secs,stir;
uniform vec3 swimmer,wetEye;
`+noise+lanternField+/* glsl */`
vec3 inWine(vec3 original,float amount){
  float z=texture2D(depthMap,st).r;
  vec4 raw=inversePV*vec4(2.*st-1.,2.*z-1.,1.);
  vec3 p=raw.xyz/raw.w;
  vec3 d=normalize(p-wetEye);
  float fog=smoothstep(1.1,11.8,-p.z);
  float density=smoothstep(-6.1,5.,p.y);
  vec3 c=original;
  float caustic=lens(p.xz*.62+p.yy*.19,secs*.84)*density;
  c*=vec3(1.)+amount*(vec3(0.,-.033,-.02)+vec3(.44,.38,.205)*caustic);
  // Red wavelengths reach farther through the wine. Keep the swimmer's
  // plane clear, even while moving in depth towards a keepsake.
  float volume=smoothstep(.32,3.8,swimmer.z-p.z);
  vec3 veil=vec3(.086,.002,.017)*(.31+.69*density);
  c=mix(c,veil,vec3(.21,.38,.32)*fog*volume*amount);
  // Follow each slice back up to a moving footprint at the free surface.
  // Narrow sunlit ribbons inside broad cones diverge with increasing depth.
  float light=0.;
  for(int i=0;i<3;i++){
    float dz=-5.28+float(i)*2.67;
    float u=(dz-wetEye.z)/min(-.1,d.z);
    vec3 hit=wetEye+d*u;
    float depth=max(0.,4.2-hit.y);
    float q=(hit.x+.14*depth+.126*dz)/(1.+.136*depth);
    float w=wineNoise(vec2(1.78*q+.07*secs,dz*.35+secs*.064));
    float k=wineNoise(vec2(8.68*q+2.39*w-.19*secs,.71*dz+.13*secs));
    float left=q+1.41-.29*w,right=q-1.89+.41*w;
    float fan=exp(-1.26*left*left)+.75*exp(-1.73*right*right);
    float rays=.077+.83*w*w+.5*k*k*k;
    float gate=smoothstep(-.24,.49,hit.z-p.z)*smoothstep(.0,.38,u);
    float fraction=smoothstep(-8.38,4.3,hit.y)*(1.-smoothstep(3.75,4.38,hit.y));
    light+=fan*rays*fraction*gate;
  }
  c+=vec3(.298,.135,.042)*light*(.047+.953*volume)*amount;
  vec3 halo=vec3(0.),blur=vec3(0.);
  float coc=smoothstep(.34,6.58,abs(swimmer.z-p.z));
  for(int i=0;i<5;i++){
    float a=float(i)*2.4;
    vec2 o=vec2(cos(a),sin(a))*(2.+float(i)*2.26)*px;
    halo+=max(vec3(0.),texture2D(picture,st+o).rgb-.85);
    blur+=texture2D(picture,st+o*.31*coc).rgb;
  }
  c+=.081*halo*amount;
  c+=.39*coc*amount*(blur*.2-original);
  c+=vec3(.072,.018,.009)*exp(-1.66*dot(p-swimmer,p-swimmer))*stir*amount;
  return c;
}`
const compose=/* glsl */`
uniform sampler2D picture,depthMap;
uniform vec2 px;
varying vec2 st;
`+wineTransport+/* glsl */`
void main(){
  vec3 c=inWine(texture2D(picture,st).rgb,1.);
  vec2 edge=st-.5;
  c*=1.034-.97*dot(edge,edge);
  c=max(c,vec3(.0));
  c=c*(2.25*c+.051)/(c*(2.18*c+.69)+.19);
  c=pow(clamp(c,.0,1.),vec3(.48,.47,.457));
  c*=1.-vec3(.326,.35,.308)*smoothstep(.05,.482,dot(edge,edge));
  gl_FragColor=vec4(c+.013*(rand2(gl_FragCoord.xy)-.5),1.);
}`


function lighting(scene,environment){
  scene.environment=environment||null
  scene.environmentIntensity=.43
  scene.fog=new T.FogExp2(0x761235,.024)
  scene.background=new T.Color(0x350817)
  scene.add(new T.HemisphereLight(0xffe1a8,0xb0485d,.89))
  const sun=new T.DirectionalLight(0xffdfb6,1.28)
  sun.position.set(-3.4,5,2.67)
  scene.add(sun)
  const add=(color,w,r,x,y,z)=>{
    const l=new T.PointLight(color,w,r,2)
    l.position.set(x,y,z)
    scene.add(l)
    return l
  }
  add(0xffac4f,23,11,-1.49,3.65,-1.27)
  add(0xff975a,17,12,4,2.68,2.1)
  const flame=add(0xffab4a,2,5,-3.1,1.5,-.54)
  const key=add(0xffe5ce,3.87,4,0,0,0)
  return (p,a,seam=0)=>{
    // Ease from the drier, more directional light at the lip to the
    // soft reflected key below it, in both directions of travel.
    key.intensity=3.87-.57*seam
    sun.intensity=1.28-.143*seam
    key.position.set(p.x+.53,p.y+.64,p.z+1.29)
    a.object.getWorldPosition(flame.position)
    flame.intensity=1.23+.09*sin(p.time*1.7)+a.state*1.75
  }
}

function firedEnamel(m,uniforms,loose){
  // Fruit oil glands, etched brass and satin on the fins share the same
  // object-space coordinates on both sides of an unwrapped moving piece.
  const fruit=/Pulp|Pith|Rind|Ruby|Pip/.test(m.name)
  const metal=/Metal|Gold/.test(m.name)
  if(!fruit&&!metal&&!/Leaves|Silk|Petal/.test(m.name))return
  const scale=metal?124:fruit?67:86
  m.customProgramCacheKey=()=> 'cuvee-grain-'+scale+(loose?'-leaf':'')
  m.onBeforeCompile=s=>{
    s.uniforms.fermentAge=uniforms.secs
    // Only the small leaves in the rear batch use positions in the room
    // frame. They ride the same current with different pitch and phase.
    const drift=loose?`
      float phase=position.x*.87-position.z*.72+fermentAge*.61;
      transformed.x+=.23*cos(phase)+.13*sin(phase*.66+position.y*.79);
      transformed.y+=.26*sin(.84*phase+position.y*.8);
      transformed.z+=.19*sin(phase+position.x*.66)+.066*cos(phase*2.15);
    `:''
    s.vertexShader='varying vec3 flavour;\nuniform float fermentAge;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      flavour=position;
      ${drift}
    `)
    s.fragmentShader='varying vec3 flavour;\n'+noise+s.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      vec2 bed=(flavour.xy+flavour.z*vec2(.68,.86))*`+scale+`.;
      float detail=1.-smoothstep(.53,1.6,length(fwidth(bed)));
      float broad=wineNoise(.136*bed);
      float pore=detail*(wineNoise(bed)-.5);
      float tooth=.14*detail*sin(bed.x*3.25+3.*broad);
      roughnessFactor=clamp(roughnessFactor+.21*pore+.19*tooth,.08,.96);
      diffuseColor.rgb*=vec3(.83,.78,.74)+vec3(.33,.34,.3)*(broad+.74*pore+tooth);
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      // A real change in surface normal catches the moving lamp on the
      // die-cut scales and rind. Suppress it below one visible pore.
      float relief=(pore+tooth*.38)*${metal?'.00047':fruit?'.00183':'.00074'};
      vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);
      vec3 hx=cross(sy,normal),hy=cross(normal,sx);
      float det=dot(sx,hx);
      vec3 delta=dFdx(relief)*hx+dFdy(relief)*hy;
      normal=normalize(normal-sign(det)*delta/max(.000025,abs(det)));
    `)
  }
}

// A single draw for the bell-shaped cultures far behind the swimmer.
// Keep their individual Blender transforms, but pulse the fluted cap
// independently of the softer filaments hanging below it.
function sporeBells(root,uniforms){
  const blooms=root.children.filter(o=>/^SporeBell\d+$/.test(o.name))
  if(!blooms.length)return
  const sample=blooms[0].children.find(o=>o.isMesh)
  const material=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:/* glsl */`
      uniform float secs;
      varying vec3 cell,world,facing;
      varying float beat;
      void main(){
        cell=position;
        vec3 p=position;
        vec3 base=instanceMatrix[3].xyz;
        float seed=base.x*.83-base.z*.47;
        float phase=secs*(1.74+.27*sin(seed))+seed;
        float skirt=1.-smoothstep(-.36,.0,p.y);
        beat=.5+.5*cos(phase);
        p.xz*=1.+(.18*beat-.096)*(1.-skirt);
        p.y*=1.04-.095*beat;
        p.x+=skirt*(.096*sin(phase-3.1*skirt)+.062*cos(phase*.32));
        p.z+=skirt*.055*sin(1.5*phase-2.36*skirt);
        mat4 frame=modelMatrix*instanceMatrix;
        world=(frame*vec4(p,1.)).xyz;
        world+=vec3(.42*cos(.38*secs+seed),.22*sin(.69*secs+seed)-.042*sin(phase),
                    .21*cos(.41*secs+seed));
        facing=normalize(mat3(frame)*normal);
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:/* glsl */`
      varying vec3 cell,world,facing;
      varying float beat;
      void main(){
        float edge=1.-min(1.,abs(dot(normalize(facing),normalize(world-cameraPosition))));
        float core=1.-smoothstep(.035,.11,length(cell.xz));
        float thread=1.-smoothstep(-.19,-.03,cell.y);
        float ribs=pow(max(0.,cos(5.*atan(cell.z,cell.x))),9.);
        float glare=.34*edge*edge+.15*ribs+.77*core;
        vec3 rose=mix(vec3(.194,.012,.021),vec3(.71,.154,.043),.28+.62*beat);
        vec3 c=rose+vec3(.72,.417,.144)*glare*(.44+.56*beat);
        float fade=.52+.48*smoothstep(-5.2,1.4,world.y);
        gl_FragColor=vec4(c,fade*(.21+.33*edge+.21*core+.19*thread));
      }`
  })
  const batch=new T.InstancedMesh(sample.geometry,material,blooms.length)
  for(const [i,b] of blooms.entries()){
    b.updateMatrix()
    batch.setMatrixAt(i,b.matrix)
    b.visible=false
  }
  batch.name='SporeColony'
  batch.frustumCulled=false
  root.add(batch)
}

function bath(root,uniforms){
  const vault=byName(root,'CuveeVault')
  const froth=byName(root,'CuveePearls')
  froth.visible=false
  const surface=new T.ShaderMaterial({uniforms,vertexShader:levelVertex,fragmentShader:level,side:T.DoubleSide})
  const crystal=new T.ShaderMaterial({
    uniforms,
    vertexShader:liquidVertex,fragmentShader:walls,side:T.BackSide
  })
  const wire=new T.ShaderMaterial({
    uniforms,vertexShader:liquidVertex,fragmentShader:`
      // Inner ribs are behind the wine.
      varying vec3 p,norm;
      uniform vec4 cell;
      uniform vec3 sky;
      void main(){
        if(p.z>cell.z+1.1*cell.w||dot(p-cell.xyz,sky)>.1*cell.w)discard;
        float rim=pow(max(0.,1.-abs(dot(normalize(p-cameraPosition),norm))),2.);
        float light=max(0.,dot(norm,normalize(vec3(.12,.84,.71))));
        gl_FragColor=vec4(vec3(.13,.008,.017)+vec3(.63,.15,.026)*(rim*.59+light*.49),1.);
      }`
  })
  // The inner wall stays behind the swimmer, even during the lift back
  // through the open neck. It always shares the same depth test.
  vault.renderOrder=-4
  vault.traverse(o=>{
    if(!o.isMesh)return
    o.material=o.material.name==='Cuvee.Cell'?crystal:wire
    o.renderOrder=o.material===crystal?-4:-3
  })
  byName(root,'CuveeLevel').traverse(o=>{if(o.isMesh)o.material=surface})
  const checked=new Set(),bottleGlass=new Map()
  root.traverse(o=>{
    if(!o.isMesh||o.material.isShaderMaterial)return
    const loose=o.parent.name==='Pomace'
    if(loose)o.material=o.material.clone()
    // The small bottles share both glass and luminous seeds with the lamp.
    // Let their reflected highlights through without a second apparent wick.
    if(/^Drift\d+$/.test(o.parent.name)&&/^Cuvee\.(Heat|Film)$/.test(o.material.name)){
      const source=o.material
      if(!bottleGlass.has(source)){
        const m=source.clone()
        m.emissiveIntensity*=m.name==='Cuvee.Heat'?.15:.34
        bottleGlass.set(source,m)
      }
      o.material=bottleGlass.get(source)
    }
    const m=o.material
    if(checked.has(m))return
    checked.add(m)
    firedEnamel(m,uniforms,loose)
    if(m.name==='Cuvee.Film'){m.transparent=true;m.opacity=.21;m.depthWrite=false}
    if(m.name==='Cuvee.Film'||m.name==='Cuvee.Leaves'||m.name==='Cuvee.Silk'||
       m.name==='Cuvee.Petal'||m.name==='Cuvee.Pip'||m.name==='Cuvee.Rind'||m.name==='Cuvee.Gold'){
      m.side=T.DoubleSide
    }
  })
  sporeBells(root,uniforms)
  return vault
}

function optics(renderer,scene,uniforms){
  const hdr=renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float')
  const buffer=new T.WebGLRenderTarget(1,1,{
    type:hdr?T.HalfFloatType:T.UnsignedByteType,depthTexture:new T.DepthTexture(1,1)
  })
  const size=new T.Vector2()
  const overlay=new T.Scene()
  const u={...uniforms,
    inversePV:{value:new T.Matrix4()},wetEye:{value:new T.Vector3()},
    px:{value:new T.Vector2()},
    picture:{value:buffer.texture},depthMap:{value:buffer.depthTexture}
  }
  const sheet=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:u,vertexShader:screenVertex,fragmentShader:compose,depthTest:false,depthWrite:false
  }))
  sheet.frustumCulled=false
  overlay.add(sheet)
  const pearl=new T.ShaderMaterial({
    uniforms:u,vertexShader:pearlVertex,fragmentShader:pearlFragment,
    transparent:true,depthWrite:false,depthTest:false
  })
  const motes=new T.InstancedMesh(new T.SphereGeometry(1,10,7),pearl,320)
  const pearls=new T.InstancedMesh(new T.SphereGeometry(1,27,18),pearl,72)
  for(const mesh of [motes,pearls]){
    mesh.frustumCulled=false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    overlay.add(mesh)
  }
  const dummy=new T.Object3D()
  function bubble(x,y,z,r,squash){
    const mesh=r>.105?pearls:motes
    if(r<.003||mesh.count>=mesh.instanceMatrix.count)return
    dummy.position.set(x,y,z)
    dummy.scale.set(r,r*squash,r)
    dummy.updateMatrix()
    mesh.setMatrixAt(mesh.count++,dummy.matrix)
  }
  function begin(){
    motes.count=pearls.count=0
    motes.instanceMatrix.needsUpdate=pearls.instanceMatrix.needsUpdate=true
  }
  function resize(w,h){
    if(w===buffer.width&&h===buffer.height)return
    buffer.setSize(w,h)
    u.px.value.set(1/w,1/h)
    renderer.initRenderTarget(buffer)
  }
  async function prepare(camera){
    // This scene always renders into the refraction buffer. Compiling it
    // against the window would also compile an unused set of sRGB variants.
    const saved=renderer.getRenderTarget()
    renderer.getDrawingBufferSize(size)
    resize(size.x,size.y)
    try{
      renderer.setRenderTarget(buffer)
      if(renderer.extensions.has('KHR_parallel_shader_compile'))await renderer.compileAsync(scene,camera)
      else renderer.compile(scene,camera)
    }finally{renderer.setRenderTarget(saved)}
  }
  function locate(camera){
    u.wetEye.value.copy(camera.position)
    u.inversePV.value.multiplyMatrices(camera.matrixWorld,camera.projectionMatrixInverse)
  }
  function addInside(camera,main){
    // One z buffer. Opaque geometry, paws, ears and the moving liquid
    // meet at real depths, with no capture of any earlier frame.
    const bg=scene.background,clear=renderer.autoClear
    try{
      scene.background=null;renderer.autoClear=false
      // Keep the guest readable in a deliberate wide shot. The lanterns
      // further behind still receive a longer column of scattering.
      scene.fog.density=.024*Math.min(1,14/Math.max(1,camera.position.distanceTo(uniforms.swimmer.value)))
      renderer.setRenderTarget(main)
      renderer.render(scene,camera)
      locate(camera)
    }finally{renderer.autoClear=clear;scene.background=bg}
  }
  function addBubbles(camera,colour,depth){
    const clear=renderer.autoClear
    try{
      sheet.visible=false;renderer.autoClear=false
      u.picture.value=colour;u.depthMap.value=depth
      renderer.render(overlay,camera)
    }finally{
      sheet.visible=true;renderer.autoClear=clear
      u.picture.value=buffer.texture;u.depthMap.value=buffer.depthTexture
    }
  }
  function draw(camera,dest=null){
    renderer.getDrawingBufferSize(size)
    resize(size.x,size.y)
    scene.fog.density=.024
    renderer.setRenderTarget(buffer)
    renderer.render(scene,camera)
    locate(camera)
    renderer.setRenderTarget(dest)
    renderer.render(overlay,camera)
  }
  return {begin,bubble,draw,resize,prepare,depth:buffer.depthTexture,addInside,addBubbles,u}
}

// Catch the displaced pearls at the actual soles. Their paired streams
// peel apart, decelerate and rise in the wake. Sample in game seconds so
// a mobile frame can release several pairs without piling them up.
// Reuse the existing refraction batch, including its real depth test.
function heelTrail(pass){
  const boots=[new T.Vector3(),new T.Vector3()]
  const drops=Array.from({length:22},(_,i)=>({
    at:new T.Vector3(),span:.29+.11*sin(2.14*i),r:.046+.025*cos(i*2.7)
  }))
  let previous=Infinity
  return function update(p,guest,burst){
    const {age,x,y,quiet}=burst
    if(age>.66){previous=Infinity;return}
    if(age<previous)previous=-1
    let sampled=false
    for(let i=0;i<drops.length;i++){
      const pair=i>>1
      if(quiet&&pair%3)continue
      const birth=pair*.021
      if(birth>=age)break
      const {at,span,r}=drops[i],t=age-birth,q=t/span
      if(q>=1)continue
      if(birth>=previous){
        if(!sampled){guest.heels(...boots);sampled=true}
        at.copy(boots[i%2])
        at.x-=p.vx*t;at.y-=p.vy*t;at.z-=p.vz*t
      }
      const drift=t*(1-.46*q)
      const back=drift*(quiet?.82:1.69)
      const spread=(i%2?1:-1)*drift*(.85+.36*cos(i))
      const radius=r*(1-q*q)*(quiet?.74:1)
      pass.bubble(at.x-back*x-spread*y,at.y-back*y+spread*x+.18*q*q,at.z+drift*.68*sin(i),radius,.91+.09*q)
    }
    previous=age
  }
}

function fermentation(scene,pass,root){
  const random=dice(1271)
  const grains=[]
  for(let i=0;i<920;i++)grains.push(20*random()-10,11*random()-6.8,11*random()-7)
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(grains,3))
  const spores=new T.Points(geo,new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    uniforms:{age:{value:0},surprise:{value:0}},
    vertexShader:`
      uniform float age,surprise;
      varying float shine;
      void main(){
        vec3 q=position;
        q.y=mod(q.y+6.8+age*(.075+.029*abs(q.z)),10.9)-6.8;
        q.x+=.28*sin(q.y*.76+age*.39);
        vec4 eye=modelViewMatrix*vec4(q,1.);
        shine=.23+.73*pow(.5+.5*sin(q.x*8.+age*1.73),6.)+.28*surprise;
        gl_Position=projectionMatrix*eye;
        gl_PointSize=clamp((19.+21.*shine)/max(.1,-eye.z),1.,7.);
      }`,
    fragmentShader:`
      varying float shine;
      void main(){
        float spot=1.-smoothstep(.04,.47,length(gl_PointCoord-.5));
        gl_FragColor=vec4(1.,.56,.21,shine*spot);
      }`}))
  spores.frustumCulled=false
  scene.add(spores)
  const columns=[[-7.53,-2.4],[-4.47,-.83],[-3.16,-.48],[-1.72,-4.3],[.97,-1.45],[3.87,-3.23],[4.47,.62],[6.68,-1.74],[7.96,-1.33]]
  const bubbles=Array.from({length:258},(_,i)=>{
    const col=i%columns.length,[x,z]=columns[col]
    const free=i>159
    return {
      x:free?17*random()-8.5:x+.55*(random()-.5),
      z:free?random()*8.69-5.33:z+.61*(random()-.5),
      phase:random()*tau,r:(free?.039:.018)+(free?.303:.138)*random()**3,
      pace:.46+.77*random(),h:random()*10.8,rx:0,rz:0,near:false
    }
  })
  const sparks=[]
  function spray(pos,n,scale=1){
    for(let i=0;i<n&&sparks.length<84;i++){
      const a=random()*tau,r=(.38+1.14*random())*scale
      sparks.push({x:pos.x,y:pos.y,z:pos.z,t:0,life:.58+.69*random(),
        vx:r*cos(a),vy:.61+sin(a)*r,vz:r*(random()-.5),radius:.019+.067*random()})
    }
  }
  function reset(){
    wake=cool=0
    sparks.length=0
    for(const b of bubbles){b.rx=b.rz=0;b.near=false}
  }
  const lips=new T.Vector3()
  let wake=0,cool=0
  function update(dt,t,p,signal,bright,breath){
    pass.begin()
    spores.position.copy(root.position);spores.scale.copy(root.scale)
    const m=root.scale.x,offset=root.position
    spores.material.uniforms.age.value=t
    spores.material.uniforms.surprise.value=bright
    wake-=dt;cool-=dt
    if(signal&&wake<=0){
      const speed=hypot(p.vx,p.vy,p.vz)
      wake=.39/(1+speed*1.45)
      spray(breath?breath(lips):lips.set(p.x,p.y+.13,p.z+.08),speed>2?2:1,.23)
    }
    for(const b of bubbles){
      const h=(b.h+(t*b.pace)%10.8)%10.8
      const y=offset.y+m*(h-6.68)
      const a=t*.85+b.phase+(h-6.68)*.81
      const x=offset.x+m*(b.x+.21*sin(a)+.069*sin(1.9*a))
      const z=offset.z+m*(b.z+.17*cos(a))
      const r=m*b.r*Math.min(1,h*2,(10.8-h)*3.1)
      const dx=x-p.x,dz=z-p.z,d=hypot(dx,dz,y-p.y)
      const touch=d<r+.39
      if(signal&&touch&&!b.near&&r>.106&&cool<=0){
        cool=.53;signal('pearl',Math.min(.95,.34+2.21*r),{x,y,z})
        spray({x,y,z},5,.52)
      }
      b.near=touch
      const drift=1-smoothstep(d,r+.16,r+.89)
      b.rx=lerp(b.rx,drift*(.62*Math.sign(dx)+.14*p.vx),1-Math.exp(-8*dt))
      b.rz=lerp(b.rz,drift*(.53*Math.sign(dz)+.11*p.vz),1-Math.exp(-8*dt))
      pass.bubble(x+b.rx,y,z+b.rz,r,.98+.053*sin(a*2.18)-.13*drift)
    }
    for(let i=sparks.length-1;i>=0;i--){
      const s=sparks[i]
      s.t+=dt
      if(s.t>=s.life||s.y>4.12){sparks.splice(i,1);continue}
      s.x+=s.vx*dt;s.y+=s.vy*dt;s.z+=s.vz*dt
      s.vx*=Math.exp(-dt*1.3)
      s.vy=lerp(s.vy,1.65,1-Math.exp(-dt*1.41))
      pass.bubble(s.x,s.y,s.z,s.radius*sin(Math.PI*s.t/s.life)**.47,.93)
    }
  }
  return {reset,update,spray,kick:heelTrail(pass)}
}


// Five beads of trapped light trace the handle, the carp's brow and the
// edge of the bud. They live inside the same depth pass as the keepsakes,
// refract behind other bubbles and never draw through the swimmer.
function gildedBubbles(root,hearts){
  const arcs=[
    [[.105,.855],[.244,.803],[.37,.713],[.488,.603],[.571,.478]],
    [[-.879,.018],[-.834,.164],[-.752,.296],[-.644,.404],[-.513,.476]],
    [[-.313,.683],[-.164,.758],[0,.783],[.164,.758],[.313,.683]]
  ]
  const radii=[.023,.036,.052,.036,.023]
  const beads=new T.InstancedMesh(new T.SphereGeometry(1,12,8),new T.MeshStandardMaterial({
    color:0xffe6aa,metalness:.48,roughness:.14,emissive:0xffbd42,emissiveIntensity:1.27
  }),hearts.length*radii.length)
  beads.name='CuveeGildedBubbles'
  beads.instanceMatrix.setUsage(T.DynamicDrawUsage)
  beads.frustumCulled=false
  const dummy=new T.Object3D(),gold=new T.Color()
  root.add(beads)
  return (t,quiet)=>{
    beads.count=0
    for(let i=0;i<hearts.length;i++){
      const {object,active,near}=hearts[i]
      if(active)continue
      // Follow the opening of the blossom but let its petals turn beneath
      // the bubbles. A rigid attachment would go edge-on twice each turn.
      const tilt=object.rotation.z,cs=cos(tilt),sn=sin(tilt)
      for(let j=0;j<radii.length;j++){
        const [x,h]=arcs[i][j]
        const phase=t*2.17-j*.58+i*1.67
        const breath=quiet?0:sin(phase)
        const y=h+.017*breath
        const light=smoothstep(near,.11*j,.11*j+.52)
        const radius=radii[j]*(1+.09*breath+.39*light)
        dummy.position.set(x*cs-y*sn,x*sn+y*cs,i===2?.31:.13).add(object.position)
        if(j===2)hearts[i].mark.copy(dummy.position)
        dummy.scale.setScalar(radius)
        dummy.updateMatrix()
        beads.setMatrixAt(beads.count,dummy.matrix)
        beads.setColorAt(beads.count++,gold.setScalar(.86+.13*breath+2.3*light))
      }
    }
    beads.visible=beads.count>0
    if(beads.visible)beads.instanceMatrix.needsUpdate=beads.instanceColor.needsUpdate=true
  }
}

function current(root,streams,signal){
  const vessel=byName(root,'CuveeVault')
  const petal=Array.from({length:10},(_,i)=>byName(root,'Bud'+i))
  const tail=byName(root,'CarpTail'),wick=byName(root,'ReedWick')
  const powder=byName(root,'Pomace')
  const hearts=tokens.map(id=>{
    const object=byName(root,id)
    return {object,rest:object.position.clone(),mark:new T.Vector3(),state:0,touched:false,active:false,near:0}
  })
  const glints=gildedBubbles(root,hearts)
  const botanicals=root.children.filter(n=>n.name!=='Drift13'&&/^Drift\d+$/.test(n.name)).map(object=>{
    const rest=object.position.clone(),base=object.rotation.clone()
    // Separate overlapping seeds in projection. Zest hangs at different
    // stages of unfurling as it softens and takes up the liquid.
    if(object.name==='Drift3')rest.set(-1.92,-.64,-4.48)
    if(object.name==='Drift10')rest.set(4.62,-1.77,-4.1)
    if(object.name==='Drift23'){base.y+=1.93;object.scale.y*=.76}
    if(object.name==='Drift24'){base.z-=.77;object.scale.multiplyScalar(.68)}
    if(object.name==='Drift26'){base.z+=.95;object.scale.y*=.74}
    return {object,rest,base,sway:0,v:0}
  })
  const star=createAnise(root),game=createHunt()
  const points=hearts.map(()=>new T.Vector3())
  const hitPoints=points.map(()=>new T.Vector3())
  // The swimmer and the heart display share one real-time contact clock.
  // The chase clock stops on defeat, but the final flinch still has to play.
  const sting={age:Infinity,side:0,quiet:false}
  let age=-1
  function reset(){
    age=-1;sting.age=Infinity
    for(const b of hearts){b.state=b.near=0;b.touched=b.active=false}
    for(const b of botanicals)b.sway=b.v=0
    game.reset()
    star.reset()
  }
  function update(dt,t,p,quiet,seconds,active){
    sting.age+=seconds
    // Lower intensity immediately, but never flash twice on a settings change.
    if(quiet)sting.quiet=true
    powder.position.x=.33*sin(.39*t)
    powder.position.y=.26*cos(.31*t)
    for(let i=0;i<botanicals.length;i++){
      const q=botanicals[i],b=q.rest,m=q.object
      const u=t*(.31+.06*(i%7))+2.39*i
      // A swimmer sees near fruit pass below the face; deep fruit can
      // simply drift behind. Account for the expanding frame at entry.
      const scale=root.scale.x
      const dx=(p.x-root.position.x)/scale-b.x,dy=(p.y-root.position.y)/scale-b.y
      const depth=(p.z-root.position.z)/scale-b.z
      const skim=(1-smoothstep(depth,-.41,.79))*(1-smoothstep(hypot(dx,dy*.86),.42,1.94))
      const occlusion=(1-smoothstep(hypot(dx,dy*.78),.32,1.51))*smoothstep(depth,.6,2.61)
      const along=Math.max(0,1-hypot(b.x-p.x,b.y-p.y,b.z-p.z)/2.7)
      q.v+=dt*(along*(.91*p.vx+.21*p.vy)-2.9*q.v-5.2*q.sway)
      q.sway+=q.v*dt
      m.position.set(b.x+.223*sin(u)+q.sway+.39*occlusion*sin(u),b.y+.165*cos(1.3*u)-.64*occlusion-.63*skim,b.z+.213*sin(.46*u)-.54*occlusion-skim*(1.7+Math.max(0,-depth)))
      m.rotation.set(q.base.x+.37*sin(u),q.base.y+.31*cos(.94*u)+.13*q.sway,q.base.z+.39*sin(u*.72)+.17*q.sway)
    }
    // Resolve all three in the same clock sample, before moving them aside
    // for the swim silhouette. The game decides last-pickup / last-heart ties.
    for(const [i,b] of hearts.entries()){
      const pos=b.rest,u=.83*t+i*1.67
      points[i].set(pos.x+(i===1?.33:.14)*sin(u),pos.y+.135*cos(u*1.14),pos.z+.057*sin(u*.89))
      hitPoints[i].copy(points[i]).multiplyScalar(root.scale.x).add(root.position)
    }
    if(active)for(const ev of game.step(seconds,p,hitPoints,quiet,vessel.rotation.y)){
      if(ev.type==='mark'){
        streams.spray(ev,quiet?6:19)
        if(game.count!==3)signal('glint',.75,ev)
      }else if(ev.type==='win'){
        age=0;signal('bloom',.75,ev)
        for(const b of hitPoints)streams.spray(b,quiet?3:9,1.41)
      }else if(ev.type==='hit'){
        sting.age=0;sting.quiet=quiet
        sting.side=clamp((ev.x-game.enemy.x)/.56,-1,1)
        streams.spray(p,quiet?4:15,.97);signal('sting',.87,p)
      }else if(ev.type==='lost')signal('empty',.79,p)
      else if(ev.type==='warn'||ev.type==='rush')signal(ev.type,.81,ev)
    }
    for(const [i,b] of hearts.entries()){
      const m=b.object,u=.83*t+i*1.67
      m.position.copy(points[i])
      const at=hitPoints[i]
      const d=hypot(at.x-p.x,at.y-p.y,(at.z-p.z)*.45)
      b.active=game.caught[i]
      b.near=1-smoothstep(d,1.12,2.91)
      b.state=lerp(b.state,b.active?1:.23*(1-smoothstep(d,1.15,2.65)),1-Math.exp(-dt*3.2))
      // Make room as the cat passes. The lift takes place behind the player.
      // In the small vessel the swimmer is still outside the collection
      // volume. Do not push the lantern back just for passing the lip.
      const proximity=(1-smoothstep(d,.51,1.4))*smoothstep(root.scale.x,smallScale,.59)
      const localDepth=(p.z-root.position.z)/root.scale.z
      m.position.z-=proximity*(.96+Math.max(0,-localDepth))
      if(i===0){
        m.rotation.z=.23*sin(u)+.11*b.state*cos(t*3)
        wick.rotation.y=t*(.91+.07*b.state)
        wick.scale.setScalar(.73+b.state*.59)
      }else if(i===1){
        m.rotation.set(.08*sin(t),.24*sin(u)+b.state*.76*sin(t*1.79),.21*cos(u*1.13))
        tail.rotation.y=(.42+.29*b.state)*sin(5.1*t)
        m.position.x+=.26*b.state*cos(u*2.1)
      }else{
        m.rotation.set(.44+.14*cos(u),t*.27,.25*sin(u))
        petal.forEach((o,j)=>{o.rotation.x=.033+.069*cos(u+.63*j)+b.state*(.963+.126*(j%2))})
      }
    }
    glints(t,quiet)
    star.update(seconds,t,p,game,quiet,vessel.rotation.y)
    if(age>=0)age+=dt
  }
  return {reset,update,hearts,game,sting,get bruise(){return Math.max(0,.61-sting.age)},
    get bright(){return age<0?0:smoothstep(age,0,.4)*(1-smoothstep(age,1.67,5.1))}}
}

export async function createDive({renderer,actors,asset,environment=null,signal=()=>{}}){
  asset??=await new GLTFLoader().loadAsync(new URL('./assets/cuvee.glb',import.meta.url).href)
  const scene=new T.Scene(),root=byName(asset.scene,'Cuvee')
  scene.add(root)
  const motion=createSwim(signal),p=motion.player,burst=motion.burst
  const usable=environment?.type===T.HalfFloatType&&environment?.image?.width===768&&environment?.image?.height===384
  const uniforms={
    cell:{value:new T.Vector4(0,4.2,0,1)},sky:{value:new T.Vector3(0,1,0)},waveDrop:{value:new T.Vector4()},waveClock:{value:0},waveGain:{value:1},waveSlosh:{value:0},
    secs:{value:0},swimmer:{value:new T.Vector3()},stir:{value:0},facetTurn:{value:0},
    cellarImage:{value:usable?environment:null},cellarLight:{value:!!usable}}
  const vault=bath(root,uniforms)
  const lantern=lighting(scene,environment)
  const pass=optics(renderer,scene,uniforms)
  const streams=fermentation(scene,pass,root)
  const life=current(root,streams,signal)
  let guest=null,elapsed=0,epoch=0,calm=false,spin=0,stroke=null,grow=1,started=false
  const pilot={x:-3,y:6,z:6,vx:0,vy:0,vz:0,kick:0,time:0,face:1}
  function pose(rotation,tilt){
    spin=rotation
    vault.rotation.y=spin
    uniforms.facetTurn.value=spin
    const slope=(1-grow)*tilt
    uniforms.cell.value.set(root.position.x,root.position.y+4.2*root.scale.y,root.position.z,root.scale.x)
    uniforms.sky.value.set(-Math.sin(slope),Math.cos(slope),0)
  }
  // Start a new display only as the next jump leaves the deck. The
  // camera can still see the old hunt through the open rim on the way out.
  function prepareLeap(){
    if(guest||elapsed===0)return
    life.reset()
    elapsed=0
  }
  function present(rotation,liquid,player,clock=0){
    // While approaching, the three objects and their neighbours are
    // already there behind the facets. Use the very same meshes at impact.
    if(guest)return
    grow=0
    root.scale.setScalar(smallScale)
    root.position.set(0,8.16-4.2*smallScale,-1)
    pose(rotation,liquid)
    pilot.x=player.x;pilot.y=player.y+.4;pilot.z=player.z
    uniforms.swimmer.value.set(pilot.x,pilot.y,pilot.z)
    uniforms.stir.value=0
    if(elapsed===0)life.update(0,0,pilot,calm,0,false)
    streams.update(0,clock,pilot,null,0)
    lantern(pilot,life.hearts[0])
  }
  function enter(point,rotation=0,approach=null,liquid=0,clock=0){
    if(guest)return
    foaming=false
    motion.reset(point,approach);streams.reset();life.reset()
    elapsed=0;epoch=clock;spin=rotation;stroke=approach;started=false
    guest=actors.immerse(scene)
    update(0,{rotation,liquid})
  }
  function exit(release){
    if(guest){guest.restore(release);guest=null;stroke=null}
    streams.reset()
    uniforms.secs.value=0
  }
  function update(dt,input={}){
    if(!guest)return
    dt=clamp(dt,0,.1)
    const quiet=calm||input.reduced
    const breach=input.breach
    started||=!!input.boost||Math.hypot(input.move||0,input.lift||0)>.05
    if(life.game.status!=='lost'&&!breach)motion.update(dt,input)
    else burst.age+=dt
    if(quiet)burst.quiet=true
    if(breach)grow=egress(root,p,breach)
    else if(stroke)grow=ingress(root,p,stroke)
    else{root.scale.setScalar(1);root.position.set(0,0,0);grow=1}
    const ambient=dt*(input.reduced?.31:1)
    elapsed+=ambient
    pose(input.rotation??spin+dt*.18,input.liquid||0)
    if(stroke&&!life.game.time){
      // The first passive glide displaces the same eddy as the landing.
      // Stop moving the current once the hunt clock takes over.
      const lane=stroke.origin.x+clamp(p.x-stroke.origin.x,-.55,.55)
      life.game.partCurrent(lane,smoothstep(stroke.age,.036,stroke.duration*.86))
    }
    // The world grows only once the body has moved through the tilted
    // boundary. A tiny passing trinket cannot count as an accidental catch.
    life.update(ambient,elapsed,p,quiet,dt,!breach&&(grow===1||(started&&grow>.47)))
    if(life.sting.age===0)burst.age=Infinity
    guest.swim(dt,p,stroke&&stroke.age<=stroke.duration?stroke:undefined,life.sting,burst)
    const edge=breach?smoothstep(breach.age/breach.duration,.67,.972):stroke?1-smoothstep(stroke.age,.021,.26):0
    lantern(p,life.hearts[0],edge)
    streams.update(ambient,epoch+elapsed,p,signal,life.bright,guest.breath)
    streams.kick(p,guest,burst)
    uniforms.secs.value=elapsed
    uniforms.swimmer.value.set(p.x,p.y,p.z)
    uniforms.stir.value=Math.max(smoothstep(p.kick,.28,.68),life.bright)
  }
  function wave(time,drop,gain,slosh){
    uniforms.waveClock.value=time
    uniforms.waveDrop.value.copy(drop)
    uniforms.waveGain.value=gain
    uniforms.waveSlosh.value=slosh
  }
  // Outflow is marked by bubbles reaching the one free surface. No
  // projected bubble or second screen-space membrane around the player.
  let foaming=false
  function boundary(dt,axis,normal,clear,t,quiet){
    if(!axis){foaming=false;return}
    if(!foaming&&t>.37){
      foaming=true
      streams.spray({x:p.x,y:p.y+.21,z:p.z},quiet?4:15,.76)
    }
  }
  return {scene,root,player:p,enter,exit,update,boundary,wave,prepareLeap,present,uniforms:pass.u,addInside:pass.addInside,addBubbles:pass.addBubbles,get growth(){return grow},draw:pass.draw,resize:pass.resize,prepare:pass.prepare,depth:pass.depth,keepsakes:life.hearts,game:life.game,
    set comfort(value){calm=!!value},
    get quietHit(){return life.sting.quiet},get bruise(){return life.bruise},get count(){return life.game.count},get surface(){return p.y>=3.18}}
}

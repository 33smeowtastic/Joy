// Metres in the hall, relative to the centre of the spinning crystal.
// p is (x,z), drop is (x,z,age,signed strength). Positive strikes plunge,
// negative strikes lift the wine. The sloping mean level is added by the
// caller. Neither the spin nor the expanding room moves the wave source.
//
// The CPU collision profile, the tessellated cap and the ray interface use
// the same coefficients. Only the final reflection gets the small ripples.
// Each row is (kx,kz,rate,initial phase,amplitude[,phase modulation]).
const swells=[
  [.973, 1.278,-1.43, .28,.0144],
  [1.874,-.73, 1.717,1.68,.008],
  [1.316, 3.473,2.192,-.61,.0036]
]
const silk=[
  [3.67,-6.95,-3.19, .49,.00179, .46],
  [-10.27,4.73,3.89,1.15,.00108,-.59],
  [7.07,16.81,-5.01,2.24,.00057, .83],
  [-5.46,30.75,6.32,-.41,.00024,1.16]
]
const {sin,cos,exp,sqrt,min,max}=Math
const ease=u=>{u=min(1,max(0,u));return u*u*(3-2*u)}

function field(x,z,time,drop,energy,slosh,slopes){
  const gain=energy*(1+.38*min(1,max(0,slosh)))
  let h=0,gx=0,gz=0
  for(const k of swells){
    const a=k[0]*x+k[1]*z+k[2]*time+k[3]
    h+=k[4]*sin(a)
    if(slopes){
      const g=k[4]*cos(a)
      gx+=k[0]*g;gz+=k[1]*g
    }
  }
  h*=gain;gx*=gain;gz*=gain
  // Also accept a named {x,z,age,strength} contact or a Three Vector4.
  const t=drop?.[2]??drop?.age??drop?.z
  const force=drop?.[3]??drop?.strength??drop?.w??1
  if(t>0&&t<2.24&&force!==0){
    const dx=x-(drop[0]??drop.x),dz=z-(drop[1]??(drop.age==null?drop.y:drop.z))
    const d2=dx*dx+dz*dz
    const front=.162+1.63*t,width=.208+.185*t
    const reach=front+4.3*width+.21
    if(d2<reach*reach){
      // A slightly asymmetric footprint. The soft core gives a unique
      // normal on the axis. Tangled short echoes stay outside that core.
      const mx=1.058*dx+.037*dz,mz=.037*dx+.949*dz
      const radius=sqrt(dx*mx+dz*mz+.0025)
      const u=3.81*dx-7.62*dz+.63*time,v=6.28*dx+3.11*dz-.48*time
      const wobble=.014*sin(u)+.011*sin(v)
      const fall=1/(.115+d2),edge=d2*fall
      const q=(radius+edge*wobble-front)/width
      // One travelling crest flanked by shallow troughs. The depression
      // under the body fills once, independently of the travelling wave.
      const t2=t*t
      const start=force*energy*ease(t/.079)*(1-ease((t-1.42)/.82))
      const core=.057*(16.4*t2-1)*exp(-10*t2-13*d2)
      const packet=.034*exp(-q*q)/(1+1.35*t+1.75*t2)
      const shape=1+q*(.31-2*q)
      h+=start*(core+packet*shape)
      if(slopes){
        const rise=packet*(.31-4*q-2*q*shape)/width
        const a=.014*cos(u),b=.011*cos(v)
        const grad=.23*fall*fall*wobble
        const rx=mx/radius+edge*(3.81*a+6.28*b)+grad*dx
        const rz=mz/radius+edge*(-7.62*a+3.11*b)+grad*dz
        gx+=start*(rise*rx-26*core*dx)
        gz+=start*(rise*rz-26*core*dz)
      }
    }
  }
  return slopes?[h,gx,gz]:h
}

export function vintageHeight(x,z,time,drop,energy=1,slosh=0){
  return field(x,z,time,drop,energy,slosh,false)
}
export function vintageWave(x,z,time,drop,energy=1,slosh=0){
  return field(x,z,time,drop,energy,slosh,true)
}

// Projected footprint in hall metres per pixel. Filter slopes before
// evaluating Fresnel so unresolved ripples do not turn into blinking sparks.
const frequency=silk.map(k=>Math.hypot(k[0],k[1]))
export function vintageFine(x,z,time,footprint=0){
  if(footprint>=.33)return [0,0]
  const flow=.971*x-1.38*z+.85*time,u=sin(flow),v=cos(flow)
  let gx=0,gz=0
  for(let i=0;i<silk.length;i++){
    const k=silk[i],phase=k[0]*x+k[1]*z+k[2]*time+k[3]+k[5]*u
    const g=k[4]*cos(phase)*(1-ease((footprint*frequency[i]-.46)/1.95))
    gx+=g*(k[0]+.971*k[5]*v);gz+=g*(k[1]-1.38*k[5]*v)
  }
  return [gx,gz]
}

// Pack the oscillators by component. No texture fetches or temporal buffers.
function vec(coefficients){
  const values=coefficients.map(n=>Number.isInteger(n)?n+'.':String(n))
  return 'vec'+values.length+'('+values.join(',')+')'
}
const swellCol=i=>vec(swells.map(k=>k[i]))
const fineCol=i=>vec(silk.map(k=>k[i]))
export const vintageWaveGLSL=/* glsl */`
vec3 vintageWave(vec2 p,float time,vec4 drop,float energy,float slosh){
  const vec3 kx=${swellCol(0)},kz=${swellCol(1)},amp=${swellCol(4)};
  vec3 a=kx*p.x+kz*p.y+${swellCol(2)}*time+${swellCol(3)};
  vec3 g=amp*cos(a);
  vec3 w=vec3(dot(amp,sin(a)),dot(g,kx),dot(g,kz))*
    (energy*(1.+.38*clamp(slosh,0.,1.)));
  float t=drop.z;
  if(t<=0.||t>=2.24||drop.w==0.)return w;
  vec2 d=p-drop.xy;
  float d2=dot(d,d);
  float front=.162+1.63*t,width=.208+.185*t,reach=front+4.3*width+.21;
  if(d2>=reach*reach)return w;

  vec2 m=d*vec2(1.058,.949)+.037*d.yx;
  float radius=sqrt(dot(d,m)+.0025);
  const vec2 ka=vec2(3.81,-7.62),kb=vec2(6.28,3.11),warp=vec2(.014,.011);
  vec2 phase=vec2(dot(ka,d),dot(kb,d))+vec2(.63,-.48)*time;
  float wobble=dot(warp,sin(phase));
  float fall=1./(.115+d2),edge=d2*fall;
  float q=(radius+edge*wobble-front)/width,t2=t*t;
  float start=drop.w*energy*smoothstep(0.,.079,t)*(1.-smoothstep(1.42,2.24,t));
  vec2 decay=exp(vec2(-10.*t2-13.*d2,-q*q));
  float core=.057*(16.4*t2-1.)*decay.x;
  float packet=.034*decay.y/(1.+1.35*t+1.75*t2);
  float shape=1.+q*(.31-2.*q);
  vec2 u=warp*cos(phase);
  vec2 dr=m/radius+edge*(ka*u.x+kb*u.y)+(.23*fall*fall*wobble)*d;
  float rise=packet*(.31-4.*q-2.*q*shape)/width;
  return w+start*vec3(core+packet*shape,rise*dr-26.*core*d);
}

// Selecting just the height lets GLSL drop the derivative terms.
float vintageHeight(vec2 p,float time,vec4 drop,float energy,float slosh){
  return vintageWave(p,time,drop,energy,slosh).x;
}
vec2 vintageFine(vec2 p,float time,float footprint){
  if(footprint>=.33)return vec2(0.);
  const vec4 kx=${fineCol(0)},kz=${fineCol(1)},warp=${fineCol(5)};
  const vec2 drift=vec2(.971,-1.38);
  float flow=dot(p,drift)+.85*time;
  vec4 phase=kx*p.x+kz*p.y+${fineCol(2)}*time+${fineCol(3)}+warp*sin(flow);
  vec4 band=1.-smoothstep(vec4(.46),vec4(2.41),${vec(frequency)}*footprint);
  vec4 g=${fineCol(4)}*cos(phase)*band;
  return vec2(dot(g,kx),dot(g,kz))+dot(g,warp)*cos(flow)*drift;
}
`

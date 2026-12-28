// Moving gold leaf at the mouth of the vat. Phase is continuous across the seam.
export const amberSurface=`
uniform float seconds;
float fleck(vec2 q){
  vec3 p=fract(vec3(q.xyx)*vec3(.11369,.13787,.10973));
  p+=dot(p,p.yzx+19.19);return fract((p.x+p.y)*p.z);
}
float flow2(vec2 q){
  vec2 p=floor(q),w=fract(q);
  w=w*w*(3.-2.*w);
  return mix(mix(fleck(p),fleck(p+vec2(1.,0.)),w.x),
             mix(fleck(p+vec2(0.,1.)),fleck(p+1.),w.x),w.y);
}
vec3 amber(vec2 uv){
  float r=length(uv),a=atan(uv.y,uv.x),t=seconds*.38;
  vec2 eddy=uv+vec2(.053*sin(3.61*uv.y+.313*t),.069*cos(4.22*uv.x-.34*t));
  float theta=atan(eddy.y,eddy.x)+.16*t+.53*sin(2.71*r-t)+2.5*r;
  vec2 k=vec2(cos(theta),sin(theta))*r;
  float warp=flow2(k*2.51+t*.36)+.38*flow2(k*7.1-t*.46)+.1*flow2(k*25.+t*.59);
  float d=r+.067*(warp-.72);
  float ripple=sin(d*23.+1.42*warp+t*4.)+.41*cos(3.*a+3.*t+r*26.+warp)+.28*sin(41.*d+6.75*k.x-3.2*k.y);
  float lace=abs(sin(17.32*d+warp*4.8+2.*t)+.5*ripple);
  float trace=exp(-6.*lace)*(.42+.72*warp);
  float kerr=exp(-8.6*abs(d-.89));
  float field=smoothstep(.07,1.,d);
  float honey=clamp(.21+.18*ripple+.39*warp,0.,1.);
  vec3 body=mix(vec3(.066,.003,.012),vec3(.42,.058,.008),honey*honey);
  vec3 edge=vec3(1.21,.342,.031)*(.16+trace+.86*kerr+1.32*smoothstep(.83,1.,d));
  vec3 c=body+edge*field+vec3(2.1,1.35,.52)*trace*trace*kerr;
  float fold=flow2(vec2(k.y*2.77,k.x*5.3)+vec2(.073*t,.26*t)+vec2(warp*.52));
  float stream=pow(max(.0,1.-abs(fold-.59)*4.),4.);
  c=mix(c,c*.56+vec3(.087,.025,.012)*fold,1.-smoothstep(.0,.628,r));
  c+=vec3(.85,.31,.089)*stream*(.18+.61*field);
  for(int i=0;i<2;i++){
    vec2 s=(uv+vec2(.094*warp-.081,-.15*t))*(3.08+4.72*float(i));
    vec2 n=floor(s),p=fract(s)-.5;
    float f=fleck(n);
    p-=.41*(vec2(f,fleck(n+6.))-.5);
    float radius=.021+.136*f*f;
    float z=length(p)/radius;
    float halo=exp(-8.*abs(z-1.));
    float pin=exp(-13.*pow(length(p/radius-vec2(-.43,.56)),2.));
    c+=vec3(1.32,.67,.174)*(.55*halo+pin)*(.34+.66*f)*step(.456,f);
  }
  for(int i=0;i<2;i++){
    vec2 s=k*(10.+13.*float(i))+vec2(.32*t,.12*t);
    vec2 n=floor(s),p=fract(s)-.5;
    float f=fleck(n);
    p-=.59*(vec2(f,fleck(n+6.))-.5);
    float size=.024+.043*pow(f,6.);
    float spark=(1.-smoothstep(size,size+.089,length(p)))*step(.67,f);
    c+=vec3(2.83,1.48,.381)*spark*(.37+.32*sin(31.*f+5.*t)+field);
  }
  return c;
}`
export function goldGate(m,time,centre=1.19,radius=1.16,foam=false){
  m.customProgramCacheKey=()=>['Joy-Amber',centre,radius,foam].join('-')
  m.vertexColors=false
  m.metalness=.4;m.roughness=.155
  m.onBeforeCompile=s=>{
    s.uniforms.seconds=time
    s.vertexShader='varying vec2 joyUv;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\njoyUv=(position.xy-vec2(0.,'+centre.toFixed(3)+'))/'+radius.toFixed(3)+';')
    s.fragmentShader='varying vec2 joyUv;\n'+amberSurface+'\n'+s.fragmentShader
    s.fragmentShader=s.fragmentShader.replace('#include <emissivemap_fragment>',
      'diffuseColor.rgb=vec3(.15,.024,.005);totalEmissiveRadiance='+(foam?'vec3(2.17,1.22,.456);':'amber(joyUv);'))
  }
  return m
}

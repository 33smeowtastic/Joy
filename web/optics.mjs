import {vintageWaveGLSL} from './vintage-wave.mjs'
import {faceDistance,rimHeight,datum} from './membrane.mjs'
import {wineMirror} from './cellar-mirror.mjs'
import {wineTransport} from './submerged.mjs'
import * as T from 'three'
import {platforms} from './dynamics.mjs'
import {foreground} from './cutaway.mjs'
import {footlight,sightline} from './footlight.mjs'
const landing=id=>platforms.find(p=>p.id===id).y.toFixed(4)

const vertexShader=`
varying vec2 st;
void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}
`
const optics=`
uniform sampler2D frame,depth,ballroom,stir,castMask;
uniform sampler2D closeup,closeDepth;
uniform float occluded,rail,cage;
uniform mat4 lightSpace;
uniform vec2 stage;
uniform vec3 normalList[15], eye, vatAt;
uniform mat4 unproject, projectWorld;
uniform float secs,liquid,surge,near,far,submerge;
uniform vec2 px,coupeLine;
uniform vec4 subject;
uniform float behindGlass;
varying vec2 st;

float distZ(vec2 v){return near*far/(far-texture2D(depth,v).r*(far-near));}
// Suppress displaced copies of the swimmer through the two dry walls.
vec2 sight(vec2 bent){
  if(subject.z<=0.)return bent;
  vec2 metres=vec2(px.y/px.x,1.)*subject.w;
  float d=min(length((st-subject.xy)*metres),length((bent-subject.xy)*metres));
  // A foreground boot cannot be reflected through the far pane.
  // Keep the screen sample on this ray when a refracted UV hits it.
  float nearBody=1.-smoothstep(.54,1.04,d);
  if(nearBody<=0.)return bent;
  float front=1.-smoothstep(.4,.78,abs(distZ(bent)-subject.z));
  return mix(bent,st,max(front,behindGlass)*nearBody);
}
float hash(vec2 p){return fract(52.982*sin(dot(p,vec2(93.52,27.709))));}
float grain2(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
}
// Independent eddies travel past the glass. Derivatives of this tiled
// stochastic field stay band limited in the long shot as well as at the lip.
vec2 stream(vec2 p){return texture2D(stir,p).rg-.5;}
float shimmer(vec2 p){
  vec2 arc=stream(.013*p+vec2(.0011,-.0023)*secs);
  vec2 q=p+.31*arc+.053*stream(p*.041+vec2(-.0042,.0061)*secs);
  vec2 wave=stream(q*vec2(.031,.095)+vec2(.0017,-.011)*secs);
  vec2 curl=stream(mat2(.77,-.638,.638,.77)*q*.076+vec2(.0071,.0032)*secs);
  return clamp(.5+.35*arc.g+dot(vec2(.42,.19),wave)+.26*curl.x,0.,1.);
}
vec3 gallery(vec3 d){
  return texture2D(ballroom,vec2(.5+atan(d.z,d.x)*.159155,.5+asin(clamp(d.y,-1.,1.))*.31831)).rgb;
}
// Ray enters the serving glass from the outside. Solve both ellipsoids in
// room metres. A ray through liquid bends a second time at the free surface.
// Keep the thin shell's own reflections from the raster pass.
vec2 cutGlass(vec3 p,vec3 d,vec3 radii){
  vec3 v=p/radii,w=d/radii;
  float a=dot(w,w),b=dot(v,w);
  float q=b*b-a*(dot(v,v)-1.);
  if(q<.0)return vec2(1.,-1.);
  float root=sqrt(q);
  return vec2(-b-root,-b+root)/a;
}
vec3 stemware(vec3 ray,vec3 bg,float bound){
  vec3 centre=vec3(0.,3.76,-1.);
  vec3 start=eye-centre;
  float t=-dot(start,ray);
  vec3 k=start+t*ray;
  if(t<0.||dot(k,k)>3.44)return bg;
  vec3 shell=vec3(1.841,1.232,1.841);
  vec3 liner=vec3(1.806,1.16,1.806);
  vec2 a=cutGlass(start,ray,shell);
  if(a.y<a.x||a.x>bound-.004||a.x<=0.)return bg;
  vec3 p=start+ray*a.x;
  if(p.y>.004||p.y< -1.212)return bg;
  vec3 n=normalize(p/(shell*shell));
  vec3 d=refract(ray,n,.68027);
  vec2 inner=cutGlass(p,d,liner);
  if(inner.y<inner.x)return bg;
  vec3 b=p+d*inner.x;
  vec3 m=normalize(b/(liner*liner));
  float height=b.y-coupeLine.x-coupeLine.y*b.x;
  float filled=1.-smoothstep(-.028,.015,height);
  vec3 transmit=refract(d,m,1.47/mix(1.,1.345,filled));
  if(dot(transmit,transmit)<.5)return bg+.085*min(vec3(2.13),gallery(reflect(ray,n)));
  // A bent ray stops at the cat, the other side, or the surface, whichever comes first.
  float rear=cutGlass(b,transmit,liner).y;
  float top=-height/(abs(transmit.y-coupeLine.y*transmit.x)<.0001?.0001:(transmit.y-coupeLine.y*transmit.x));
  float distanceIn=max(0.,min(rear,bound-a.x));
  if(top>0.&&filled>.01)distanceIn=min(distanceIn,top);
  vec3 exitP=b+transmit*distanceIn;
  vec4 hit=projectWorld*vec4(exitP+centre,1.);
  vec2 uv=hit.xy/max(.01,hit.w)*.5+.5;
  vec2 offset=uv-st;
  float scale=min(1.,.044/(length(offset)+.00001));
  uv=st+scale*offset;
  vec3 refracted=texture2D(frame,uv).rgb;
  float edge=pow(max(0.,1.-dot(n,-ray)),2.7);
  float margin=smoothstep(.002,.051,-p.y)*smoothstep(.0,.077,distanceIn);
  // Reveal the original silhouette through the envelope during the ascent.
  float traveller=smoothstep(.061,.208,submerge)*(1.-smoothstep(.56,.72,submerge));
  float centreBeam=exp(-.5*dot(b.xz,b.xz));
  float face=(1.-smoothstep(.63,1.23,abs(b.x)))*traveller;
  float weight=(.192+.26*filled)*margin*(1.-face);
  float foreground=1.-smoothstep(.0,.19,a.x-distZ(uv)/max(.41,-ray.z));
  vec3 glass=mix(bg,refracted,weight*foreground);
  glass*=exp(-distanceIn*filled*vec3(.045,.21,.418)*(.95-.7*face));
  vec3 rv=reflect(ray,n);
  vec3 env=min(vec3(4.47),gallery(rv));
  float annulus=exp(-16.*abs(rv.y-.73));
  float band=exp(-71.*abs(height));
  glass+=margin*(env*(.027+.19*edge)+vec3(1.,.771,.471)*(.45*annulus+.192*edge));
  glass+=vec3(.47,.147,.021)*filled*distanceIn*(.04+.084*centreBeam)*(1.-.77*face);
  glass+=vec3(1.31,.692,.234)*band*(.068+annulus+.43*edge);
  return glass;
}
// Fifteen real panes. The last clipping plane bounds the open mouth, and
// never participates in refraction, reflection or the brass edge highlight.
uniform vec4 waveDrop;
uniform vec3 guestAt;
uniform float physical,amount,units,waveGain,mirrorWeight;
uniform sampler2D liveWine;
uniform mat4 mirrorProjection;
${vintageWaveGLSL}
float levelGap(vec3 p,vec3 plane){
  float y=dot(p,plane);
  if(abs(y)>.145)return y;
  return y-plane.y*vintageHeight(p.xz,secs,waveDrop,waveGain,surge);
}
// Subpixel glass bevel on the five actual top edges. Project each segment
// normal to this ray, choose only the closest one, and depth-test it against
// the live scene. No disk, cover or luminous sheet spans the opening.
uniform vec3 mouth[5];
vec3 bevel(vec3 ray,vec3 col,float bound){
  vec3 centre=vatAt+vec3(0.,${rimHeight-datum},0.)-eye;
  vec3 closest=centre-ray*dot(centre,ray);
  if(dot(closest,closest)>12.88||dot(centre,ray)<-3.56)return col;
  float best=100.,dist=0.,u=0.;
  vec3 tangent=vec3(1.,0.,0.);
  for(int i=0;i<5;i++){
    vec3 a=mouth[i]-eye;
    vec3 span=mouth[(i+1)%5]-mouth[i];
    vec3 side=span-dot(span,ray)*ray;
    float f=clamp(-dot(a,side)/max(.00001,dot(side,side)),0.,1.);
    vec3 point=a+f*span;
    float along=dot(point,ray);
    vec3 d=point-ray*along;
    float r=dot(d,d);
    if(along>.05&&r<best){
      best=r;dist=along;u=f;tangent=normalize(span);
    }
  }
  float pixel=max(.001,.63*px.y*dist);
  float radius=.019+.53*pixel;
  if(best>9.*radius*radius||bound<dist-.076-1.85*pixel)return col;
  float g=sqrt(best)/radius;
  vec3 wall=normalize(cross(tangent,vec3(0.,1.,0.)));
  if(dot(wall,ray)>0.)wall=-wall;
  vec3 n=normalize(wall+vec3(0.,.51,0.));
  vec3 env=min(vec3(2.67),gallery(reflect(ray,n)));
  float corner=exp(-39.*min(u,1.-u));
  vec3 gild=vec3(.47,.159,.034)+vec3(.64,.422,.19)*env;
  gild+=vec3(1.37,.879,.316)*(.14+.95*corner);
  // The narrow shadow is the facet turning away from its polished cut.
  float feather=clamp(pixel/radius,.04,1.);
  float edge=1.-smoothstep(.39,.81+feather,g);
  float lining=1.-smoothstep(.87,1.87+feather,g);
  float weight=1.-smoothstep(.068,.19,dist-bound);
  if(subject.z>0.){
    vec2 local=(st-subject.xy)*vec2(px.y/px.x,1.)*subject.w;
    weight*=smoothstep(.37,.831,length((local*units-vec2(0.,.083))*vec2(1.28,.82)));
  }
  col=mix(col,vec3(.068,.012,.009),.86*lining*weight);
  return mix(col,gild,edge*weight);
}
// A low lobe of light from a window should roll off across a trough
// rather than turn into a hard block at the edge of the HDR probe.
vec3 wineLight(vec3 d,float blur){
  vec2 uv=vec2(.5+atan(d.z,d.x)*.159155,.5+asin(clamp(d.y,-1.,1.))*.31831);
  vec2 t=vec2(1./768.,1./384.)*blur;
  vec3 a=texture2D(ballroom,uv).rgb;
  vec3 b=texture2D(ballroom,uv+t*vec2(.69,.72)).rgb;
  vec3 c=texture2D(ballroom,uv+t*vec2(-.95,.26)).rgb;
  vec3 e=texture2D(ballroom,uv+t*vec2(.26,-.96)).rgb;
  return a*.34+.22*(b+c+e);
}
// The overhead view does not contain the skinned traveller. Follow only
// the reflected rays passing within an arm's length of the actual body.
// Reject missing depth, the rails and every sample already below the wine.
vec3 onWine(vec3 origin,vec3 bounce,vec3 level,vec3 shine,float ripple){
  vec3 gap=(guestAt-origin)*units;
  float reach=dot(bounce,gap);
  if(reach<-.45||reach>3.56||dot(gap,gap)-reach*reach>.58)return shine;
  // A close boot and its reflection meet. Longer paths fan out with
  // the reflected direction and lose definition along moving ripples.
  float tail=smoothstep(.28,1.46,reach);
  vec3 q=origin+bounce*(max(.02,reach-.144)/units);
  q.xz+=tail*stream(.156*origin.xz+secs*vec2(.021,-.043))*.076/units;
  vec4 projected=projectWorld*vec4(q,1.);
  if(projected.w<=0.)return shine;
  vec2 uv=.5+.5*projected.xy/projected.w;
  if(min(uv.x,uv.y)<.003||max(uv.x,uv.y)>.997)return shine;
  float z=texture2D(depth,uv).r;
  vec4 model=unproject*vec4(uv*2.-1.,z*2.-1.,1.);
  vec3 point=model.xyz/model.w;
  vec3 local=(point-guestAt)*units;
  float mask=1.-smoothstep(.43,.687,length(local*vec3(1.27,.82,1.23)));
  mask*=smoothstep(.006,.117,dot(point-origin,level)*units);
  vec3 delta=(point-origin)*units;
  mask*=1.-smoothstep(.108,.344,length(delta-bounce*dot(bounce,delta)));
  mask*=1.-smoothstep(.36,2.48,reach);
  vec3 coat=texture2D(frame,uv).rgb;
  return mix(shine,coat*vec3(.97,.86,.76),mask*(.83-.19*ripple));
}
vec3 wine(vec3 ray,vec3 bg,float bound,out vec3 air){
  air=vec3(1.);
  vec3 centre=vatAt;
  vec3 start=eye-centre;
  float closest=-dot(ray,start);
  vec3 gap=start+closest*ray;
  if(dot(gap,gap)>15.8404)return bg;
  float a=-500.,b=500.,second=-500.;
  vec3 norm=vec3(0.),exitNorm=vec3(0.);
  for(int i=0;i<15;i++){
    vec3 n=normalList[i];
    float den=dot(ray,n),num=${faceDistance}-dot(start,n);
    if(abs(den)<.000001){if(num<0.)return bg;continue;}
    float t=num/den;
    if(den<0.){
      if(t>a){second=a;a=t;norm=n;}
      else second=max(second,t);
    }else if(t<b){b=t;exitNorm=n;}
  }
  float ceiling=${rimHeight-datum}-start.y;
  bool openTop=a<0.;
  if(abs(ray.y)<.000001){
    if(ceiling<0.)return bg;
  }else{
    float t=ceiling/ray.y;
    if(ray.y<0.&&t>=a){a=t;openTop=true;}
    if(ray.y>0.&&t<b){b=t;exitNorm=vec3(0.,1.,0.);}
  }
  a=max(a,0.);
  if(b<=a||bound<a-.004)return bg;
  vec3 level=vec3(-sin(liquid),cos(liquid),0.);
  if(openTop)norm=level;
  float seen=1.-smoothstep(.003,.018,bound-b);
  float end=b;
  b=min(b,max(a,bound));
  vec3 front=start+a*ray,back=start+b*ray;
  float h=levelGap(front,level),h2=levelGap(back,level);
  if(openTop&&h>=0.&&h2>=0.)return bg;
  vec3 surface=eye+bound*ray;
  float hero=physical*(1.-smoothstep(.43,.72,length((surface-guestAt)*vec3(1.2,.84,1.16))*units));
  // Intersect the displaced plane in metres. At tangency bracket the
  // solution instead of dividing by a grazing ray's vertical component.
  bool split=(h<0.)!=(h2<0.);
  float filled=h<0.?1.:0.;
  float travel=a;
  vec3 hit=front,waterN=level;
  if(split){
    float dy=dot(ray,level);
    travel=mix(a,b,clamp(h/(h-h2),0.,1.));
    float lo=a,hi=b;
    for(int k=0;k<2;k++){
      vec3 p=start+ray*travel;
      float gap=levelGap(p,level);
      if((gap<0.)==(h<0.))lo=travel;else hi=travel;
      if(abs(gap)<.00016)break;
      float next=travel-gap/((dy<0.?-1.:1.)*max(.122,abs(dy)));
      travel=(next>lo&&next<hi)?next:.5*(lo+hi);
    }
    hit=start+ray*travel;
    float portion=clamp((travel-a)/max(.00001,b-a),0.,1.);
    filled=h<0.?portion:1.-portion;
    vec3 w=vintageWave(hit.xz,secs,waveDrop,waveGain,surge);
    float pixel=.71*px.y*travel/max(.073,abs(dy));
    vec2 slope=w.yz+waveGain*vintageFine(hit.xz,secs,pixel);
    waterN=normalize(level-vec3(slope.x,0.,slope.y)*level.y);
  }
  vec3 dir=openTop?ray:refract(ray,norm,.74627);
  if(split&&h>0.)dir=refract(ray,waterN,.743494);
  float fres=pow(clamp(1.-abs(dot(ray,norm)),0.,1.),3.);
  vec2 bend=(dir-ray).xy*(.05+.024*(b-a));
  vec2 uv=clamp(st+bend+exitNorm.xy*.016,.001,.999);
  vec3 through=mix(texture2D(frame,sight(uv)).rgb,bg,.21+.77*seen);
  // The clear wall is thin, but wine bends the ray before the rear facet.
  // Reproject that second interface, with the original depth as an upper bound.
  float normalPath=max(.015,dot(ray,exitNorm));
  float chord=(b-a)*clamp(normalPath/max(.015,dot(dir,exitNorm)),.57,1.31);
  float thick=filled*mix(b-a,chord,smoothstep(.05,.39,filled));
  if(thick>.02&&seen<.5){
    vec4 q=projectWorld*vec4(front+chord*dir+centre,1.);
    vec2 p=clamp(q.xy/max(q.w,.05)*.5+.5,.002,.998);
    float trans=.66*smoothstep(.0,1.65,thick);
    through=mix(through,texture2D(frame,sight(p)).rgb,trans);
  }
  // Light inside the liquid attenuates with the actual optical path to
  // each suspended object. A guest behind the vessel remains discernible.
  // The optical path in air is different for every ray. As the nearest
  // face travels past the lens the rim sweeps out of view. A thin far
  // object and the near face never share a transition coefficient.
  float airPath=max(.0,a+(h>0.?(b-a)*(1.-filled):0.))*units;
  float contactGlass=smoothstep(.04,.89,openTop?airPath:a*units);
  float clarity=1.-smoothstep(.0,8.4,airPath);
  // The expanded cell can also be inspected from outside. Resolve
  // distant enamels through their magnified, shorter optical depths.
  float magnified=smoothstep(2.29,3.86,units);
  float clarityIn=mix(.39,1.,smoothstep(1.,2.49,units));
  float window=max(hero,physical*seen*clarityIn*(.60+.40*max(clarity,.953*magnified)));
  vec3 atten=exp(-vec3(.74,3.22,2.64)*thick*(1.-.969*window)*contactGlass);
  // The skylight sits behind the glass. The near side still carries air
  // in front of the vessel, even where the wine hides the rear of the hall.
  air=mix(vec3(1.),vec3(.16,.041,.087)+vec3(.84,.959,.913)*atten,
      (1.-window)*smoothstep(.0,.47,thick));
  float glow=pow(max(0.,-front.y/3.78),6.18)*(1.-.98*window)*contactGlass;
  // The upper cut is empty space. Its constant y collapses every
  // highlight to a straight line if used as a vertical texture chart.
  // Follow the real liquid intersection, carrying the suspended flecks
  // along its refracted path. Keep the rising lees on the side walls.
  bool cap=openTop&&split&&h>0.;
  vec2 current=cap?hit.xz+.24*dir.xz+vec2(.009,-.023)*secs:front.xy-vec2(0.,secs*.21);
  float soft=grain2(current*3.3);
  float sparkle=grain2(current*(cap?31.:67.)+3.*soft);
  float fleck=cap?.213*(1.-smoothstep(.013,.056,.71*px.y*travel/max(.073,abs(dot(ray,level))))):1.04;
  // Sample bubbles at independent depths inside the two intersected faces.
  // Each plane stops at the free surface. The camera can pass between them.
  float effervescence=0.;
  float shade=0.;
  if(filled>.0)for(int i=0;i<5;i++){
    float k=float(i);
    float path=(start.z-2.52+.982*k)/max(.01,-ray.z);
    float inside=smoothstep(.01,.36,path-a)*smoothstep(.0,.142,b-path);
    if(inside<=.001)continue;
    vec3 mote=start+ray*path;
    float below=dot(mote,level);
    if(below>.024)continue;
    float freq=6.1+1.16*k;
    vec2 cellpos=mote.xy*freq+vec2(12.58*k,-secs*(1.2+.31*k)+15.38*k);
    cellpos.x+=.32*sin(mote.y*1.7+secs*.85+k)+.54*sin(.11*cellpos.y+3.1*k);
    cellpos.y+=.52*sin(.13*cellpos.x-.28*secs);
    vec2 cell=floor(cellpos);
    vec4 bead=textureLod(stir,(cell+.5)/128.,0.);
    vec2 v=fract(cellpos)-.229-.542*bead.yz;
    v.x+=.066*sin(2.4*secs+13.8*bead.w);
    v.y+=.11*sin(1.78*secs+5.72*bead.z);
    float rad=.037+.115*pow(bead.w,3.);
    float d=length(v);
    float aa=clamp(.41*px.y*path*freq,.007,.32);
    float halo=1.-smoothstep(.0,aa+.022,abs(d-rad));
    float light=smoothstep(.01,.92,(v.y-.63*v.x)/rad);
    float glint=1.-smoothstep(0.,aa+.39*rad,length(v-rad*vec2(-.41,.716)));
    float depth=inside*(1.-smoothstep(-.23,.02,below))*exp(-.391*(path-a));
    float local=depth*step(.62,bead.x)*(.32+.94*bead.z);
    effervescence+=local*(halo*(.176+.79*light*light)+glint*1.49)*(.044/(aa+.023));
    shade+=local*(1.-smoothstep(rad-aa,rad+aa,d));
  }
  vec2 mass=stream(.007*current+vec2(.0008,.0004)*secs);
  vec2 ink=stream(.022*(current+.61*mass)+vec2(-.002,.0017)*secs);
  float folds=clamp(.49+.87*mass.x+.62*ink.y,0.,1.);
  float sublight=1.-smoothstep(-1.98,-.14,h);
  vec3 ruby=vec3(.103,.00011,.0027)*(.22+soft*.91+sparkle*.14)*(.78+.63*sublight);
  ruby+=vec3(2.93,.095,.035)*glow*(.19+soft*1.74);
  ruby+=vec3(.129,.0014,.004)*pow(folds,6.);
  // A pool of transmitted caustic light focuses below the equator. The
  // glass above it keeps the real reflected brewery, with no front fill.
  vec2 flowUV=vec2(front.x*1.24,front.z*.32-front.y)+vec2(secs*.037,-secs*.075);
  vec2 weave=stream(flowUV*.043+.017*ink+.013*mass);
  float strands=abs(.7*ink.x+.48*weave.y+.51*mass.y);
  float bath=exp(-.96*front.x*front.x-2.54*(front.y+3.16)*(front.y+3.16));
  float crease=exp(-6.1*strands);
  ruby+=vec3(2.28,.135,.062)*bath*(.17+.66*sparkle+2.12*crease);
  ruby+=vec3(.289,.014,.004)*crease*crease*soft*soft;
  ruby+=vec3(.34,.034,.027)*sublight*pow(soft,2.68)*(.42+crease+folds);
  ruby+=vec3(7.71,2.36,.57)*bath*pow(max(0.,sparkle-.21)*1.23,11.);
  through+=vec3(.22,.006,.012)*exp(-abs(front.y+2.87)*2.71);
  vec3 col=(through*atten+ruby*(1.-atten))*(1.-min(.37,.43*shade));
  if(filled>0.){
    float gas=(.74+.77*soft+.57*bath)*(.52+.69*sublight);
    col+=vec3(1.,.41,.12)*(.58*gas*effervescence+fleck*pow(sparkle,16.))*(1.-.9*window)*
      (1.-.674*physical*smoothstep(1.,1.62,units));
    if(split){
      // The same slope controls both the transmitted ray above and the
      // reflected skylight below. Oblique views pick up the moving chain.
      float cosine=clamp(abs(dot(ray,waterN)),0.,1.);
      vec3 reflected=reflect(ray,waterN);
      float ripple=smoothstep(.012,.19,length(waterN-level));
      float spread=.69+1.61*ripple+min(1.46,11.*px.y*travel/(.13+cosine));
      vec3 env=wineLight(reflected,spread);
      float schlick=.02165+.97835*pow(1.-cosine,5.);
      if(h>0.){
        if(mirrorWeight>.001){
          // Pivot about the real hit. A slope tilts the reflected direction
          // twice as far as the normal, most visibly near the jumping cat.
          vec3 flatRay=reflect(ray,level);
          vec3 sampleAt=hit+centre+(reflected-flatRay)*min(4.8,travel*.61);
          vec4 mirror=mirrorProjection*vec4(sampleAt,1.);
          vec2 m=.5+.5*mirror.xy/max(mirror.w,.01);
          float edge=.5-max(abs(m.x-.5),abs(m.y-.5));
          float blend=mirrorWeight*smoothstep(0.,.069,edge)*step(.01,mirror.w);
          vec2 delta=vec2(.42/256.,.63/192.)*spread;
          vec4 local=texture2D(liveWine,m)*.4+.3*(texture2D(liveWine,m+delta)+texture2D(liveWine,m-delta));
          // Empty texels have alpha zero. Mix once at the coverage edge.
          env+=blend*.92*(local.rgb-local.a*env);
        }
        if(subject.z>0.&&units<1.36)env=onWine(hit+centre,reflected,level,env,ripple);
        float airLight=(1.-.72*window)*smoothstep(.0,.21,thick);
        vec3 light=env*vec3(.93,.723,.637)/(1.+.224*env);
        vec3 depthTint=vec3(.072,.0003,.0039)*(1.-atten);
        vec3 body=mix(col,col*vec3(.39,.27,.33)+depthTint,airLight);
        float mirror=schlick*(.453+.32*smoothstep(.21,.64,cosine))*(1.-.74*window);
        // Tiny, bright images of the overhead bulbs cover only part
        // of a pixel. Keep their glints on the same moving wave slopes.
        float gleam=smoothstep(.31,1.22,dot(light,vec3(.41,.46,.13)));
        mirror+=airLight*(.009+.047*gleam)*(1.-.81*window)*mirrorWeight;
        col=mix(body,light,mirror)+.012*airLight*light;
      }else{
        env=min(vec3(5.8),env);
        // Looking up through the side: beyond the critical angle only
        // the red return path is visible. There is no second water line.
        float snell=1.-1.345*1.345*(1.-cosine*cosine);
        float total=1.-smoothstep(-.03,.047,snell);
        vec3 inner=env*vec3(.377,.129,.083)*atten+vec3(.197,.008,.013)*(1.-atten);
        col=mix(col,inner,(1.-.91*window)*mix(schlick,.845,total));
      }
    }
    // A single meniscus where the wine touches the near pane.
    if(!openTop){
      float band=exp(-abs(h)/max(.017,.62*px.y*a));
      col+=vec3(.74,.089,.032)*band*(.21+.68*fres)*(1.-window);
    }
    col+=vec3(1.37,.134,.041)*pow(glow,1.84)*(.37+soft*.76);
  }
  if(!openTop){
    vec3 r=reflect(ray,norm);
    float shine=pow(max(0.,dot(r,normalize(vec3(-.42,.9,.23)))),16.);
    float bars=pow(max(0.,cos(atan(r.x,r.z)*19.)),22.)*smoothstep(.03,.5,abs(r.y));
    float line=exp(-abs(r.y-.55)*28.);
    vec3 reflection=vec3(1.,.61,.24)*(.17+bars*.51+line)+vec3(1.,.86,.63)*shine;
    vec3 card=gallery(r);
    reflection=reflection*.32+min(card,vec3(3.25))*vec3(.53,.406,.352);
    // Dye the internal reflection by its return path. Preserve the upper wall.
    float dark=smoothstep(.0,.89,filled);
    float pathShade=.23+.77*smoothstep(.05,2.47,thick);
    reflection*=mix(vec3(1.),vec3(.64,.267,.28),dark);
    reflection*=exp(-dark*pathShade*vec3(.43,1.06,.93));
    col=mix(col,reflection,(.027+.51*fres)*(1.-window))+.028*reflection*(1.-window);
    // Light bends in the wall before it can scatter in the wine.
    col+=vec3(.21,.062,.034)*pow(max(0.,dot(r,normalize(vec3(.57,.51,-.95)))),33.)*(1.-window);
    float seamLight=1.-.83*physical*smoothstep(1.,7.,a)*(1.-smoothstep(11.,21.,a));
    col+=vec3(1.,.69,.27)*(.19*exp(-abs(a-second)*34.)+.18*exp(-abs(a-b)*19.))*contactGlass*seamLight;
  }
  // Only the part of a body below the actual level and between the
  // two current faces gets a wet coat. The line travels from paw to paw.
  if(hero>.001){
    // Material depth is evaluated on the visible coat and paws, not on the
    // centre of the puppet. Dry ears keep their colour as the boots turn
    // through the interface. Stop displaced samples at silhouette breaks.
    float skin=units*max(max(a-bound,bound-end),levelGap(surface-centre,level));
    float red=1.-smoothstep(-.057,.032,skin);
    float stirLip=hero*exp(-6.*abs(skin));
    float column=thick*units;
    float soak=smoothstep(-.018,.14,-skin);
    float depthIn=min(2.94,column);
    vec2 micro=vec2(stream(.22*surface.xy+secs*.041).x,stream(.193*surface.yz-secs*.052).y);
    vec2 tilt=(waterN-level).xz;
    vec2 offset=(.083*tilt+micro*(.005+.009*stirLip))*vec2(px.x/px.y,1.);
    // Keep the high-frequency bend across a small face below a few
    // pixels, even at a grazing view. The boots and sleeves stay fluid.
    float hood=smoothstep(-.17,.037,(surface.y-guestAt.y)*units);
    offset*=.51+soak;
    vec2 pixels=offset/px;
    offset*=mix(1.,inversesqrt(1.+.151*dot(pixels,pixels)),hood);
    vec2 bent=clamp(st+offset,.001,.999);
    float valid=1.-smoothstep(.085,.295,abs(distZ(st)-distZ(bent))*units);
    vec3 coat=mix(bg,texture2D(frame,bent).rgb,valid*red*.79);
    float early=1.-smoothstep(.09,.83,amount);
    float depthShade=smoothstep(.018,.61,depthIn);
    vec3 absorb=exp(-vec3(.294,1.49,1.31)*min(1.32,depthIn));
    vec3 leaked=vec3(.092,.0031,.0073)*(1.-absorb);
    vec3 sub=coat*absorb+leaked;
    vec3 reflected=min(vec3(1.54),gallery(reflect(ray,waterN)));
    float glint=.042+.221*pow(1.-abs(dot(waterN,ray)),4.);
    sub+=reflected*glint*(.39+.61*depthShade)*step(.0,h)*(1.-.74*hood);
    float along=smoothstep(.22,1.74,depthIn);
    sub=mix(sub,col,.082+.13*along);
    // Let the first refracted flash recede from the face as it submerges.
    sub=mix(sub,coat*vec3(.973,.79,.694)+vec3(.008,.0004,.0002),.596*hood*along);
    coat=mix(coat,sub,soak*early);
    // A narrow moving contact line follows each visible part, including
    // gaps between the legs and the dry gap between the two ears.
    float bead=1.-smoothstep(.001,.013+px.y*bound*.41,abs(skin));
    float wick=(.22+.98*max(.0,-tilt.y))*(1.-.926*hood);
    coat+=vec3(.639,.244,.046)*bead*early*wick;
    col=mix(col,coat,hero*.988);
  }
  // Soft clip only at the camera's near plane. The visible surface
  // moves across the lens in perspective, never as a screen wipe.
  float entry=openTop?travel:a;
  if(entry<near*2.8)col=mix(bg,col,smoothstep(near*.68,near*2.8,entry));
  return col;
}
void main(){
  vec4 farPos=unproject*vec4(st*2.-1.,1.,1.);
  vec3 trace=farPos.xyz/farPos.w-eye;
  float span=length(trace);
  vec3 ray=trace/span;
  float z=distZ(st);
  vec3 bg=texture2D(frame,st).rgb;
  if(amount>=.9999){gl_FragColor=vec4(bg,1.);return;}
  float ao=0.;
  for(int j=0;j<10;j++){
    float a=float(j)*2.4;
    vec2 d=vec2(cos(a),sin(a))*(float(j)+2.)*px*1.3;
    float dz=z-distZ(st+d);
    ao+=smoothstep(.018,.17,dz)*(1.-smoothstep(.18,1.19,dz));
  }
  bg*=1.-.073*ao*(1.-amount);
  float path=z*span/far;
  vec3 p=eye+path*ray;
  float middle=p.x<0.?${landing("west2")}:${landing("east2")};
  float boardDist=min(abs(p.y-middle),abs(p.y-${landing("west4")}));
  bool upper=boardDist<.006&&abs(p.x)>5.57&&p.z>2.04&&p.z<5.18;
  if((abs(p.y)<.018&&p.z<5.69)||upper){
    // Trace only the polished boards, in the same depth buffer as the feet.
    float g=grain2(p.xz*vec2(4.,99.));
    vec3 bounce=reflect(ray,vec3(0.,1.,0.));
    bounce.y+=(upper?.067:.036)*(g-.5);
    float stepper=.052;
    vec3 reflection=vec3(.037,.015,.011)+min(gallery(bounce),vec3(1.43))*.129;
    vec4 origin=projectWorld*vec4(p,1.);
    vec4 travel=projectWorld*vec4(bounce,0.);
    for(int j=0;j<25;j++){
      stepper*=1.26;
      vec4 hit=origin+travel*stepper;
      vec2 uv=hit.xy/hit.w*.5+.5;
      if(min(uv.x,uv.y)<0.||max(uv.x,uv.y)>1.)break;
      float delta=hit.w-distZ(uv);
      if(delta>.037&&delta<.098+.28*stepper){
        vec3 rv=texture2D(frame,uv).rgb;
        rv+=texture2D(frame,uv+px*vec2(2.,-1.1)).rgb;
        reflection=mix(reflection,min(vec3(2.48),rv*.5),.85*smoothstep(.03,.16,uv.y));
        break;
      }
    }
    bg=mix(bg*(.76+.26*g),reflection,(upper?.51:1.)*(.137+.083*g));
  }
  if(stage.y>.001&&abs(p.y-stage.x)<.016&&p.z>2.07&&p.z<5.64){
    vec2 uv=(lightSpace*vec4(p,1.)).xy*.5+.5;
    vec2 edge=abs(uv-.5);
    if(max(edge.x,edge.y)<.5){
      float penumbra=texture2D(castMask,uv).r;
      for(int i=0;i<9;i++){
        float theta=2.4*float(i);
        vec2 tap=vec2(cos(theta),sin(theta))*sqrt(float(i)+.24);
        penumbra+=texture2D(castMask,uv+tap*vec2(.00338,.00451)).r;
      }
      float fade=1.-smoothstep(.397,.486,max(edge.x,edge.y));
      bg*=1.-vec3(1.,.91,.8)*stage.y*fade*(penumbra*.1);
    }
  }
  vec3 air;
  if(amount<.985)bg=stemware(ray,bg,path);
  vec3 col=bevel(ray,wine(ray,bg,path,air),path);
  // Scattering cones under the oculus. Integrate to the nearest surface.
  float travel=min(path,max(0.,-dot(eye-vec3(0.,8.,-1.),ray)));
  vec3 beam=eye+travel*ray;
  float haze=(1.-amount)*exp(-.18*dot(beam.xz-vec2(0.,-1.),beam.xz-vec2(0.,-1.)))*smoothstep(5.,14.,beam.y);
  col+=air*vec3(1.,.51,.31)*haze*(1.-smoothstep(12.5,14.,beam.y))*(.04+.071*grain2(vec2(beam.x*2.,beam.y*.09-.045*secs)));
  // Scattering to the depth of each object. Three stratified planes break up
  // the narrow shaft at the oculus without brightening a person in front.
  float volume=0.;
  if(path>6.8)for(int k=0;k<3;k++){
    float dz=1.3-float(k)*3.12;
    float u=(dz-eye.z)/min(-.02,ray.z);
    vec3 w=eye+u*ray;
    if(w.y<=.07||w.y>=13.58||path-u<=-.47||u<=-.15)continue;
    float sun=w.x+.17*(w.y-10.)-.11*dz;
    float r=abs(sun)/(.22+max(.1,1.-w.y/18.));
    float cone=exp(-.067*r*r);
    vec2 q=vec2(sun*.68+.024*secs+.15*float(k),dz+w.y*.059);
    float slat=grain2(q)*.77+.23*grain2(q*4.73);
    float bounds=smoothstep(.07,1.64,w.y)*(1.-smoothstep(12.41,13.58,w.y));
    volume+=bounds*max(0.,slat-.19)*cone*(.49+.51*smoothstep(.5,7.,w.y))*smoothstep(-.47,.91,path-u)*smoothstep(-.15,1.,u);
  }
  col+=air*vec3(.045,.015,.012)*volume*smoothstep(6.8,12.,path);
  float smoke=exp(-.037*beam.x*beam.x)*exp(-.1*(beam.y-2.1)*(beam.y-2.1));
  col+=air*vec3(.078,.025,.016)*smoke*smoothstep(8.1,14.,path)*(1.-submerge);
  // Light in dusty air stays behind the hero in the shallow tracking shot.
  vec2 carpet=vec2(abs(beam.x)-4.08,beam.y-1.18);
  float lowShaft=exp(-.275*dot(carpet,carpet))*smoothstep(-.13,.22,beam.y);
  col+=air*vec3(.157,.036,.028)*lowShaft*smoothstep(9.,18.,path)*(1.-submerge);
  // Copper neck, service shafts and discharge basin are lit geometry.
  // Only distant gaps receive air scattering at the ends of the bottle.
  float tall=smoothstep(21.,54.,eye.z);
  if(tall>.01){
    float len=max(0.,(eye.z-1.81)/max(.071,-ray.z));
    vec3 well=eye+len*ray;
    float shaft=smoothstep(13.5,18.,well.y);
    float pit=1.-smoothstep(-9.,-3.,well.y);
    float dust=grain2(well.xy*vec2(.54,.097)+vec2(0.,secs*.042));
    vec2 q=well.xy-vec2(1.4,26.);
    vec2 w=well.xy-vec2(-2.4,-11.6);
    vec3 haze=vec3(.174,.067,.016)*exp(-dot(q*q,vec2(.017,.011)))*shaft;
    haze+=vec3(.107,.018,.008)*exp(-dot(w*w,vec2(.011,.019)))*pit;
    float mist=smoothstep(.0,16.,path-len+3.2);
    col+=tall*haze*(.37+.64*dust)*mist;
    float falloff=1.-smoothstep(29.,37.,well.y)*.36-.31*(1.-smoothstep(-24.,-16.,well.y));
    col*=mix(1.,falloff,tall);
  }
  if(occluded>.001||rail>.001||cage>.001){
    float frontZ=texture2D(closeDepth,st).r;
    if(frontZ<texture2D(depth,st).r){
      vec3 m=texture2D(closeup,st).rgb;
      float w=near*far/(far-frontZ*(far-near));
      vec3 metal=eye+ray*w*span/far;
      float front=smoothstep(2.55,3.73,metal.z);
      float hidden=rail>.001&&metal.y>8.82?rail*front:occluded;
      // The actual metalwork and the swimmer share perspective. Separate
      // only the near strut where it eclipses the subject, not the entire
      // pentagon or the depth of the swimmer below it.
      if(cage>.5&&length(metal-vatAt)<4.08){
        vec2 local=(st-subject.xy)*vec2(px.y/px.x,1.)*subject.w*units;
        local.y-=.094;
        float radius=length(local*vec2(1.29,.82));
        float frontOfCat=smoothstep(.02,.39,(subject.z-w)*units)*step(.01,subject.z);
        hidden=frontOfCat*(1.-smoothstep(.347,.831,radius));
      }
      float softness=smoothstep(.04,.73,hidden);
      // Retain the peripheral edge through the focus pull. Avoid an outline
      // cut around the actor, and keep the crystal visible right up to contact.
      m=m/(1.+.87*softness*max(m.r,max(m.g,m.b)));
      col=mix(col,m,1.-smoothstep(0.,1.,hidden));
    }
  }
  // Keep a single invalid value or overbright specular sample out of both
  // separable bloom passes; linear filtering spreads it through the whole tile.
  if(any(isnan(col))||any(isinf(col)))col=vec3(.71,.24,.051);
  gl_FragColor=vec4(clamp(col,0.,64.),1.);
}
`
const soften=`
uniform sampler2D tex;
uniform vec2 delta;
uniform bool isolate;
varying vec2 st;
void main(){
  vec3 c=vec3(0.);
  for(int j=-5;j<=5;j++){
    vec3 rgb=texture2D(tex,st+delta*float(j)).rgb;
    if(!any(isnan(rgb))&&!any(isinf(rgb)))c+=clamp(rgb-(isolate?.88:0.),.0,9.)*exp(-.093*float(j*j));
  }
  gl_FragColor=vec4(c*.175,1.);
}`
const grade=`
uniform sampler2D tex, halo, veil, depth, traveller, travellerDepth;
uniform vec4 tile,subject;
uniform float near,far,focus,sharpSpan,strengthDOF,opening,loft,behindGlass;
uniform vec2 px;
varying vec2 st;
uniform float amount;
#define picture tex
#define depthMap depth
`+wineTransport+/* glsl */`
#undef depthMap
#undef picture
void main(){
  vec3 rgb=texture2D(tex,st).rgb;
  vec3 l=texture2D(tex,st-vec2(px.x,0.)).rgb;
  vec3 r=texture2D(tex,st+vec2(px.x,0.)).rgb;
  vec3 a=texture2D(tex,st-vec2(0.,px.y)).rgb;
  vec3 b=texture2D(tex,st+vec2(0.,px.y)).rgb;
  vec3 linearLuma=vec3(.28,.54,.18);
  vec2 dir=vec2(dot(a-b,linearLuma),dot(r-l,linearLuma));
  float strength=smoothstep(.06,.67,length(dir));
  vec2 edgeStep=dir/(.004+length(dir))*px*.68;
  vec3 aa=(texture2D(tex,st-edgeStep).rgb+texture2D(tex,st+edgeStep).rgb)*.5;
  rgb=mix(rgb,aa,strength*.64*(1.-amount));
  float z=near*far/(far-texture2D(depth,st).r*(far-near));
  float coc=clamp((abs(1.-clamp(z,focus,focus+sharpSpan)/max(.17,z))-.067)*.0079/px.y*strengthDOF,0.,4.33);
  if(coc>.37){
    vec3 fog=rgb;float total=1.;
    for(int i=0;i<10;i++){
      float theta=2.4*float(i);
      vec2 xy=st+vec2(cos(theta),sin(theta))*coc*px*sqrt((float(i)+.53)*.109);
      vec3 t=texture2D(tex,xy).rgb;
      float w=1.+min(1.,.437*dot(t,linearLuma));
      fog+=t*w;total+=w;
    }
    rgb=mix(rgb,fog/total,smoothstep(.37,1.6,coc));
  }
  vec3 scatter=texture2D(halo,st).rgb*.54+texture2D(veil,st).rgb*.55;
  // Do not wash over the cat with the crystal's out-of-focus ruby halo.
  // Use the true foreground depth, leaving air between the ears untouched.
  if(subject.z>0.){
    vec2 local=(st-subject.xy)*vec2(px.y/px.x,1.)*subject.w;
    float actor=1.-smoothstep(.36,.69,length(vec3(local*vec2(1.31,.88),z-subject.z)));
    scatter*=1.-.78*actor;
  }
  vec3 c=rgb+scatter*vec3(1.,.878,.86)*(1.-amount);
  if(tile.z>0.){
    vec2 q=(st-tile.xy)*tile.zw;
    if(clamp(q,.001,.999)==q){
      float at=texture2D(travellerDepth,q).r;
      float away=near*far/(far-at*(far-near));
      float eclipsed=(1.-step(.999985,at))*smoothstep(.038,.204,away-z);
      if(loft>.001&&at<.999985){
        // Keep the actual travelling silhouette legible even as the
        // polished lip and its highlight pass through this line of sight.
        vec3 coat=texture2D(traveller,q).rgb*vec3(1.17,1.036,.916)+vec3(.022,.006,.0019);
        c=mix(c,coat,loft*mix(.326+.576*behindGlass,.967,eclipsed));
      }else if(eclipsed>.001){
        float contour=0.;
        vec2 border=max(1.4*px*tile.zw,vec2(.007));
        for(int i=0;i<8;i++){
          float theta=.785398*float(i);
          vec2 xy=q+border*vec2(cos(theta),sin(theta));
          contour+=step(.99998,texture2D(travellerDepth,xy).r);
        }
        vec3 amber=texture2D(traveller,q).rgb*vec3(1.22,1.07,.89);
        amber+=vec3(.048,.016,.006)+vec3(1.42,.661,.128)*min(1.,.225*contour);
        c=mix(c,amber+.13*min(vec3(.72),c),.942*eclipsed);
      }
    }
  }
  if(amount>.0001)c=inWine(c,amount);
  float low=(1.-amount)*(1.-smoothstep(.052,.72,dot(c,linearLuma)));
  c=c*(1.+vec3(.06,.067,.13)*(1.-amount))+vec3(.0018,.0014,.0033)*low;
  c.b+=max(c.r-c.g,0.)*.017*low;
  c.g+=max(c.r-c.g,0.)*.013*low;
  vec2 edge=(st-.5)*mix(vec2(1.23,1.09),vec2(1.),amount);
  c*=mix(1.055*(1.-.827*dot(edge,edge)),1.034-.97*dot(edge,edge),amount);
  c=max(c,vec3(0.));
  c=c*(mix(2.3,2.25,amount)*c+mix(.054,.051,amount))/(c*(mix(2.22,2.18,amount)*c+mix(.64,.69,amount))+mix(.17,.19,amount));
  c=pow(clamp(c,.0,1.),mix(vec3(.484,.469,.459),vec3(.48,.47,.457),amount));
  // Hold the sky light and the cellar lamps behind the title. Work in
  // display space so even the brightest half-float glints fall off softly.
  float r2=dot(edge,edge);
  float rim=smoothstep(.055-.005*amount,.619-.137*amount,r2);
  float tall=smoothstep(.97,2.08,px.x/px.y);
  float high=smoothstep(mix(.69,.564,tall),.992,st.y);
  float lowStop=smoothstep(mix(.194,.129,tall),.5,.5-st.y);
  float stop=opening*(high*.74+lowStop*.65);
  c*=1.-mix(vec3(.368,.39,.359),vec3(.326,.35,.308),amount)*rim;
  c*=1.-vec3(.99,1.,.968)*stop;
  float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  gl_FragColor=vec4(c+.016*(grain-.5),1.);
}`

export function makeOptics(renderer,scene,camera,root,hdr,maps,actors,rig,dive){
  const eye=camera,apparent=new T.Vector3()
  const show=sightline(renderer,scene,actors.cat,rig,hdr)
  const cast=footlight(renderer,scene,actors)
  const gate=foreground(renderer,scene,rig,hdr)
  const pane=root.getObjectByName('Crystal').children.find(o=>o.material?.name==='CrystalWall')
  // Keep the GLB varnish, depth and authored bevel on the metal. The five
  // connecting glass strips, like the other fine glass, write no depth.
  const top=pane.geometry.getAttribute('position'),corners=[]
  for(let i=0;i<top.count;i++){
    const v=new T.Vector3().fromBufferAttribute(top,i)
    if(Math.abs(v.y-rimHeight+datum)<.001&&!corners.some(p=>p.distanceToSquared(v)<1e-8))corners.push(v)
  }
  if(corners.length!==5)throw Error('expected a single pentagonal glass opening')
  corners.sort((a,b)=>Math.atan2(a.z,a.x)-Math.atan2(b.z,b.x))
  const mouth=corners.map(p=>p.clone())
  const attr=pane.geometry.getAttribute('normal'),base=[]
  for(let i=0;i<attr.count;i++){
    const n=new T.Vector3().fromBufferAttribute(attr,i).normalize()
    if(!base.some(v=>v.dot(n)>.99999))base.push(n)
  }
  if(base.length!==15)throw Error('open crystal requires fifteen glass facets, got '+base.length)
  const normals=base.map(v=>v.clone())
  let state=33911
  const curls=Uint8Array.from({length:128*128*4},()=>((state=Math.imul(1664525,state)+1013904223)>>>24))
  const stir=new T.DataTexture(curls,128,128)
  stir.generateMipmaps=true
  stir.wrapS=stir.wrapT=T.RepeatWrapping
  stir.magFilter=T.LinearFilter;stir.minFilter=T.LinearMipmapLinearFilter
  stir.needsUpdate=true
  const target=(depth=false)=>new T.WebGLRenderTarget(1,1,{type:hdr?T.HalfFloatType:T.UnsignedByteType,depthBuffer:depth,depthTexture:depth?new T.DepthTexture(1,1):null})
  const main=target(true), crystal=target(),a=target(),b=target(),c=target(),d=target()
  const px=new T.Vector2(), inv=new T.Matrix4()
  const pass=(fs,args)=>new T.ShaderMaterial({vertexShader,fragmentShader:fs,depthWrite:false,depthTest:false,uniforms:Object.fromEntries(Object.entries(args).map(([k,value])=>[k,{value}]))})
  const cut=pass(optics,{stage:cast.floor,castMask:cast.mask,lightSpace:cast.lightSpace,stir,frame:main.texture,depth:main.depthTexture,ballroom:maps.probe,submerge:0,px,coupeLine:new T.Vector2(-.45,0),normalList:normals,eye:camera.position,unproject:inv,projectWorld:new T.Matrix4(),near:camera.near,far:camera.far,secs:0,liquid:0,surge:0})
  cut.uniforms.mouth={value:mouth}
  cut.uniforms.vatAt={value:pane.parent.position}
  const mirror=wineMirror(renderer,scene,root,hdr)
  Object.assign(cut.uniforms,mirror.uniforms)
  for(const k of ['waveDrop','waveGain'])cut.uniforms[k]=dive.uniforms[k]
  cut.uniforms.guestAt={value:apparent}
  cut.uniforms.units={value:1}
  cut.uniforms.physical={value:0}
  cut.uniforms.amount={value:0}
  cut.uniforms.closeup={value:gate.colour}
  cut.uniforms.closeDepth={value:gate.depth}
  cut.uniforms.occluded=gate.dim
  cut.uniforms.rail=gate.rail
  cut.uniforms.cage=gate.cage
  const glow=pass(soften,{tex:null,delta:new T.Vector2(),isolate:false})
  const subject=new T.Vector4(),chest=new T.Vector3()
  cut.uniforms.subject={value:subject}
  cut.uniforms.behindGlass={value:0}
  const final=pass(grade,{px,subject,tex:crystal.texture,halo:b.texture,veil:d.texture,depth:main.depthTexture,tile:show.rect,traveller:show.colour,travellerDepth:show.depth,near:camera.near,far:camera.far,focus:12,sharpSpan:0,strengthDOF:0,opening:0,loft:0})
  final.uniforms.behindGlass=cut.uniforms.behindGlass
  final.uniforms.amount=cut.uniforms.amount
  for(const k of ['inversePV','wetEye','secs','stir','swimmer','cellarImage','cellarLight'])
    final.uniforms[k]=dive.uniforms[k]
  const screen=new T.Mesh(new T.PlaneGeometry(2,2),cut), ortho=new T.OrthographicCamera(-1,1,1,-1,0,1)
  screen.frustumCulled=false
  function draw(material,dest){
    renderer.setRenderTarget(dest)
    screen.material=material
    renderer.render(screen,ortho)
  }
  function blur(src,dest,x,y,isolate=false){
    glow.uniforms.tex.value=src.texture
    glow.uniforms.delta.value.set(x/dest.width,y/dest.height)
    glow.uniforms.isolate.value=isolate
    draw(glow,dest)
  }
  return {
    faces:base,
    // Once during the existing load, draw the real posed travellers into
    // their small shadow mask. Otherwise both skinned mask programs are
    // first linked mid-dolly, as the foreground depth of field engages.
    prepareFootlight(player){
      cast.cast(player,{dof:1,cross:0},1)
      cast.floor.y=0
    },
    resize(w,h){
      gate.resize(w,h)
      main.setSize(w,h);crystal.setSize(w,h);px.set(1/w,1/h)
      for(const t of [a,b])t.setSize(Math.ceil(w/4),Math.ceil(h/4))
      for(const t of [c,d])t.setSize(Math.ceil(w/15),Math.ceil(h/15))
    },
    paint(sim,view,coupe,quality,crossing,space){
      const {hall:camera,wet,amount,scale,showCell}=space
      const {age}=crossing.impact
      cut.uniforms.eye.value=camera.position
      cut.uniforms.amount.value=amount
      cut.uniforms.units.value=scale
      cut.uniforms.physical.value=wet?1:Math.max(.0,view.cross)
      if(!wet)cast.cast(sim.player,view,quality)
      cut.uniforms.coupeLine.value.set(coupe.height-3.76,coupe.slope)
      cut.uniforms.submerge.value=view.cross
      cut.uniforms.near.value=camera.near
      final.uniforms.far.value=camera.far;final.uniforms.near.value=camera.near
      final.uniforms.opening.value=1-T.MathUtils.smootherstep(view.intro,1.62,4.32)
      final.uniforms.sharpSpan.value=wet?0:(view.sharpSpan||0)
      final.uniforms.focus.value=view.focus/scale;final.uniforms.strengthDOF.value=view.dof*(1.-amount)*
        (.16+.84*Math.min(T.MathUtils.smoothstep(age,.36,.61),wet?1:1-T.MathUtils.smoothstep(view.cross,.08,.835)))
      subject.z=0
      if(wet)apparent.subVectors(dive.player,eye.position).multiplyScalar(1/scale).add(camera.position)
      else{apparent.copy(actors.cat.position);apparent.y+=.402}
      if(wet||sim.route&&Math.abs(sim.player.x)<4.6){
        chest.copy(apparent)
        chest.y+=.064/scale
        chest.applyMatrix4(camera.matrixWorldInverse)
        const distance=-chest.z
        // The hall framing rig keeps following the abandoned launch point.
        // Across the wall the focal plane belongs to the swimming chest.
        if(wet)final.uniforms.focus.value=distance
        chest.applyMatrix4(camera.projectionMatrix)
        subject.set(.5+.5*chest.x,.5+.5*chest.y,distance,2*distance/camera.projectionMatrix.elements[5])
      }
      scene.fog.density=.0142*Math.min(1,32.7/Math.max(1,camera.position.z))
      const loft=!wet&&sim.arc?T.MathUtils.smoothstep(sim.player.y,4.18,6.07):0
      final.uniforms.loft.value=loft
      cut.uniforms.behindGlass.value=subject.z>0&&loft?loft*(1-T.MathUtils.smoothstep(sim.player.z,.22,2.63)):0
      // Every draw starts with the current hall. Contents added below
      // share perspective depth even while the two spaces change ratio.
      const near=wet?{x:apparent.x,y:apparent.y-.4/scale,z:apparent.z,grounded:false}:sim.player
      if((gate.render(main,camera,near,sim.route,showCell,scale)&&!loft)||wet)show.rect.set(0,0,0,0)
      else show.read(camera,sim.player,view,loft>0)
      if(showCell)dive.addInside(eye,main)
      cut.uniforms.projectWorld.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
      cut.uniforms.far.value=camera.far;inv.multiplyMatrices(camera.matrixWorld,camera.projectionMatrixInverse)
      const q=pane.parent.quaternion
      normals.forEach((n,i)=>n.copy(base[i]).applyQuaternion(q))
      mouth.forEach((p,i)=>p.copy(corners[i]).applyQuaternion(q).add(pane.parent.position))
      cut.uniforms.secs.value=sim.time;cut.uniforms.liquid.value=wet?sim.liquid*(1-dive.growth):(sim.cradle?.liquid??sim.liquid);cut.uniforms.surge.value=sim.slosh
      mirror.reflect(camera,cut.uniforms.liquid.value,sim.time,quality)
      draw(cut,crystal)
      // A flying drop has its own depth. Shading it through the distant
      // surface behind it would extinguish the highlight on the crest.
      if(crossing.crownLayer.children.some(o=>o.visible)){
        const auto=renderer.autoClear
        try{
          for(const o of crossing.crownLayer.children){
            o.material.uniforms.sceneDepth.value=main.depthTexture
            o.material.uniforms.pixelSize.value=px
          }
          renderer.autoClear=false
          renderer.setRenderTarget(crystal)
          renderer.render(crossing.crownLayer,camera)
        }finally{renderer.autoClear=auto}
      }
      blur(crystal,a,1,0,true);blur(a,b,0,1);blur(b,c,1,0);blur(c,d,0,1);draw(final,null)
      if(showCell)dive.addBubbles(eye,crystal.texture,main.depthTexture)
    }
  }
}

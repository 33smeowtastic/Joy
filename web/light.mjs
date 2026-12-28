import * as T from 'three'
import {finishSurfaces} from './varnish.mjs'
export {garnish} from './perlage.mjs'

export function setupLight(scene,root,maps){
  const time={value:0}
  scene.background=new T.Color(0x170d12)
  scene.fog=new T.FogExp2(0x58202a,.011)
  scene.environment=maps.probe
  scene.environmentIntensity=.47
  scene.add(new T.HemisphereLight(0xffebe4,0xe88b96,.238))
  const key=new T.DirectionalLight(0xffeddf,.52)
  key.position.set(-5,12,4.2)
  key.castShadow=true
  const c=key.shadow.camera
  Object.assign(c,{left:-16,right:16,bottom:-14,top:14,near:.1,far:47})
  key.target.position.set(0,4,-1)
  key.shadow.mapSize.set(1536,1536)
  key.shadow.normalBias=.022;key.shadow.bias=-.00021
  key.shadow.radius=2.7
  scene.add(key,key.target)
  const add=(x,y,z,w,color=0xffb772,d=14)=>{
    const l=new T.PointLight(color,w,d,2)
    l.position.set(x,y,z);scene.add(l);return l
  }
  // Put the lower light *behind* the stream. Nobody rises through a point lamp.
  const wick=add(.48,3.36,-3.74,48,0xff7d5a,10),crown=add(.36,12.65,-1.5,71,0xffc5a3,17)
  for(const s of [-1,1]){
    add(8.68*s,5.98,-1.84,s<0?47:58,s<0?0xff7849:0xffb47c,10.9)
    add(9.7*s,2.9,3.1,s<0?12:10,0xffd3ba,7)
    add(s*5.24,s>0?2.95:2.38,s>0?-5.15:-4.53,s>0?83:55,s>0?0xffac83:0xffa876,12.81)
  }
  const follower=add(-11,1.6,5,4.3,0xfff3de,4.2)
  const rim=add(0,1.4,0,5,0xffb18a,3.71)
  const warm=new T.DirectionalLight(0xffac9a,.595)
  warm.position.set(6,4,-11);scene.add(warm)
  finishSurfaces(root,maps,time)
  return (dt,p,sim,companion)=>{
    time.value+=dt*(sim.reduced?.46:1)
    // Skeleton steps 1.65 m towards us at the drums. Keep both fill
    // lights outside the two walkers' swept volumes. A light inside the
    // lantern or mask blows out the glazing and obliterates the eyes.
    const near=companion?(1-T.MathUtils.smoothstep(Math.abs(companion.x-p.x),1,2.2))*
      (1-T.MathUtils.smoothstep(Math.abs(p.y-companion.y),.7,2.15)):0
    const side=near*T.MathUtils.clamp((companion?.x??p.x)-p.x,-1,1)
    const out=near*Math.max(0,(companion?.z??p.z)-p.z-.22)
    const back=near*Math.max(0,p.z-(companion?.z??p.z))
    follower.position.set(p.x+.63-.51*side,p.y+1.41+.29*out,p.z+1.79+out)
    rim.position.set(p.x-.69-.41*side,p.y+1.4,p.z-.99-back)
    const k=T.MathUtils.smoothstep(p.z,.1,3.6)
    // The wine returns some of the lantern light into the shadow under
    // the traveller's fringe. Move the existing fill toward this source
    // over the last metre, on either side of the shared dry/wet seam.
    const nearSurface=sim.arc?(1-T.MathUtils.smoothstep(Math.abs(p.y-8.16),.16,1.63))*
      (1-T.MathUtils.smoothstep(Math.hypot(p.x,p.z+1),1.43,2.95)):0
    follower.position.y-=.318*nearSurface
    follower.position.z-=.391*nearSurface
    rim.intensity=1.35+5.58*k+1.25*nearSurface
    follower.intensity=(2.39+5.53*k)*(1+.26*out)+1.24*nearSurface
    wick.intensity=52+1.8*Math.sin(time.value*1.94)+1.6*sim.slosh
    crown.intensity=69+3*Math.sin(time.value*1.12)
  }
}

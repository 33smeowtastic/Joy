import {MathUtils,Vector3} from 'three'

// The game draws no prediction of arrival. Only a released shot can
// widen the frame. Fit the launch and the free arc together, including
// the top of a steep miss on landscape and the sides of a tall phone.
export function createShotPan(camera,sim,view){
  const {smootherstep,clamp}=MathUtils
  const right=new Vector3(),up=new Vector3(),rear=new Vector3(),sample=new Vector3()
  const translation=new Vector3(),offset=new Vector3()
  let carry=0
  return function frame(dt,aim,pos,fov){
    const bead=view.tossFlight
    if(bead?.path&&!bead.waiting&&!view.aim&&!view.wet&&!sim.route&&!view.wide){
      rear.subVectors(pos,aim).normalize()
      right.crossVectors(camera.up,rear).normalize()
      up.crossVectors(rear,right)
      const span=Math.tan(fov*Math.PI/360)
      const hx=Math.max(.034,span*camera.aspect*.818),hy=span*.788
      let x0=-Infinity,x1=Infinity,y0=-Infinity,y1=Infinity
      for(let i=0;i<=8;i++){
        bead.path.at(i/8,sample).sub(pos)
        const z=Math.max(1,-sample.dot(rear)),x=sample.dot(right),y=sample.dot(up)
        x0=Math.max(x0,x-hx*z);x1=Math.min(x1,x+hx*z)
        y0=Math.max(y0,y-hy*z);y1=Math.min(y1,y+hy*z)
      }
      // Back up just enough for the two extreme points to share a view.
      const back=clamp(Math.max((x0-x1)/(2*hx),(y0-y1)/(2*hy)),0,12)
      const centre=(a,b,r)=>a-b>2*r?.5*(a+b):clamp(0,a-r,b+r)
      const dx=centre(x0,x1,hx*back),dy=centre(y0,y1,hy*back)
      translation.copy(right).multiplyScalar(dx).addScaledVector(up,dy).addScaledVector(rear,back)
      translation.y=Math.min(translation.y,Math.max(0,12.72-pos.y))
      translation.multiplyScalar(smootherstep((bead.t+dt)/bead.duration,.015,.39))
      offset.lerp(translation,1-Math.exp(-dt*(view.calm||sim.reduced?11:18)))
      carry=.055
    }else if(carry>0)carry-=dt
    else offset.multiplyScalar(Math.exp(-dt*(view.calm?4.7:7.7)))
    if(offset.lengthSq()<1e-8)return
    pos.add(offset);aim.add(offset)
  }
}

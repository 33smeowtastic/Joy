// Physical swimming section of the open crystal. Radii and tilt agree with
// the Blender pivots in cellar.py and submerged.py. The 2.5D swim lane has
// some depth for dodging, but no inner bowl, invisible floor or side exit.
import {swimTop,faceDistance} from './membrane.mjs'
const {sin,cos,hypot,abs,min,max,sqrt}=Math
const d=faceDistance*14.9/3.86
const half=Math.PI/5
const normals=[]
for(let j=0;j<5;j++){
  // One lower triangle, one falling belt pane and one rising belt pane.
  for(const [y,phase] of [[-faceDistance/3.86,0],[-.18759247,0],[.18759247,half]]){
    const h=sqrt(1-y*y),a=half*j*2+phase
    normals.push([h*sin(a),y,h*cos(a)])
  }
}
export function confine(p,turn=0,padding=.51){
  const c=cos(turn),s=sin(turn)
  const lim=d-padding
  p.z=max(-1.25,min(1.25,p.z))
  p.y=min(p.y,swimTop)
  const dynamic=Number.isFinite(p.vy)
  // The projection is in the playable plane. A lateral stroke slides
  // along a slanted pane instead of being stopped by a smaller rectangle.
  if(p.y>-3.2&&abs(p.x)<8.65)return
  for(let k=0;k<5;k++){
    let moved=false
    for(const [u,v,w] of normals){
      const x=u*c+w*s,z=w*c-u*s
      const gap=x*p.x+v*(p.y-4.2)+z*p.z-lim
      if(gap<=.00001)continue
      const sq=x*x+v*v
      const shift=gap/sq
      p.x-=x*shift
      p.y-=v*shift
      if(dynamic){
        const into=(x*p.vx+v*p.vy+z*p.vz)/sq
        if(into>0){p.vx-=1.04*x*into;p.vy-=1.04*v*into}
      }
      moved=true
    }
    p.y=min(p.y,swimTop)
    if(!moved)break
  }
}

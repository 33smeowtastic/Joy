import {FORTUNES} from './fortune.mjs'
import {Vector3} from 'three'

const rewards=[
  ['chest','west4',9.216,-11.24,-10.61],
  ['tree','east4',9.735,11.84,12.7],
  ['slot','west2',6.101,-9.31,-6.85]
].map(([key,platform,y,left,right])=>Object.freeze({
  key,x:FORTUNES[key],y,platform,left,right,gift:true
}))

// Keep the upper door's spawn and the two dive lips clear. The machine is
// reached from the lower tasting walk, never from a pressure drum above it.
export function cabinetAt(p){
  if(!p.grounded||Math.abs(p.vx)>.15)return null
  return rewards.find(m=>p.platform===m.platform&&p.x>=m.left&&p.x<=m.right)||null
}

const pos=new Vector3()
export function overGift(w,key,x,y){
  const centre=w.fortunes.anchor(key)
  if(!centre)return false
  centre.getWorldPosition(pos)
  const a=w.project(pos.x,pos.y,pos.z)
  if(!a.visible)return false
  const b=w.project(pos.x,pos.y+1,pos.z)
  const unit=Math.hypot(b.x-a.x,b.y-a.y)
  const width=Math.max(22,unit*(key==='tree'?1.25:key==='slot'?.94:1.12))
  const height=Math.max(22,unit*(key==='tree'?1.33:key==='slot'?1.19:.82))
  return Math.abs(x-a.x)<=width&&Math.abs(y-a.y)<=height
}

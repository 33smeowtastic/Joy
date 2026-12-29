import {Mesh,MeshBasicMaterial,RingGeometry,Vector3,DoubleSide} from 'three'

// Authored in studio/dartboard.py. The face and its brass wires are in
// local XY. The bearing tilts on impact, the mount never moves.
const yaw=-.80,r=.658,cos=Math.cos(yaw),sin=Math.sin(yaw)
export const dartFace=Object.freeze({id:'dart',x:13.23,y:5.36,z:3.60,yaw,r,bull:r/10,rim:.83})
export const normal=Object.freeze(new Vector3(sin,0,cos))
export const besideBoard=p=>p.grounded&&p.platform==='east2'&&p.x>=8.12
export function facePoint(u=0,v=0,w=0){
  return new Vector3(dartFace.x+u*cos+w*sin,dartFace.y+v,dartFace.z-u*sin+w*cos)
}

// This is a direct-tap affordance only. The scoring path never reads the
// pointer's release position or the projected size of the dial.
export function touchesBoard(room,x,y){
  if(!room.view.atDartboard)return false
  const at=p=>room.project(p.x,p.y,p.z),a=at(dartFace)
  if(!a.visible)return false
  const b=at(facePoint(dartFace.rim)),c=at(facePoint(0,dartFace.rim))
  const ux=b.x-a.x,uy=b.y-a.y,vx=c.x-a.x,vy=c.y-a.y,dx=x-a.x,dy=y-a.y
  const area=Math.abs(ux*vy-uy*vx)
  return area>1&&Math.hypot(dx*vy-dy*vx,dy*ux-dx*uy)<=area
}

export function scoreAt(where){
  // The flight has already reached the wall. Only the height of the
  // coin's centre counts. Upper and lower halves share the same wires.
  const height=Math.abs(where?.y-dartFace.y)
  if(!(height<=r+1e-7))return 0
  return Math.min(10,11-Math.ceil((height-1e-7)/dartFace.bull))
}

// Only after contact: illuminate a single enamel track and leave a small
// two-tone impression at the actual impact. All geometry is reused.
function makeInlay(face){
  function insert(name,inner,outer,color,z){
    const mesh=new Mesh(new RingGeometry(inner,outer,80),
      new MeshBasicMaterial({color,transparent:true,depthWrite:false,side:DoubleSide}))
    mesh.name=name
    mesh.material.forceSinglePass=true
    mesh.position.z=z
    mesh.visible=false
    mesh.renderOrder=12+face.children.length
    face.add(mesh)
    return mesh
  }
  const band=insert('Joy_DartRing',.5,1,0xffda65,.069)
  const rim=insert('Joy_DartStamp',.018,.042,0x350919,.071)
  const dot=insert('Joy_DartContact',0,.026,0xffeed2,.073)
  const points=band.geometry.attributes.position,unit=points.array.slice()
  band.material.color.multiplyScalar(2.4)
  dot.material.color.multiplyScalar(3.6)
  function mark(n,v){
    const out=(11-n)*dartFace.bull-.003,inside=(10-n)*dartFace.bull+.003
    for(let j=0;j<points.count;j++){
      const x=unit[j*3],y=unit[j*3+1],k=x*x+y*y<.6?inside*2:out
      points.setXY(j,x*k,y*k)
    }
    points.needsUpdate=true
    band.geometry.computeBoundingSphere()
    dot.position.set(0,v,.073);rim.position.set(0,v,.071)
  }
  function fade(t,quiet){
    const strength=Math.max(0,1-t/(quiet?.44:.79))
    band.visible=strength>0
    band.material.opacity=strength*(quiet?.4:.71)
    dot.visible=rim.visible=t<1.055
    dot.material.opacity=rim.material.opacity=Math.min(1,Math.max(0,(1.055-t)*4))
  }
  return {mark,fade}
}

export function createDartboard(root){
  const face=root.getObjectByName('JoyFortuneDart')
  if(!face)return null
  const lamps=face.children.find(o=>o.material?.name==='Fortune.DartLamp')?.material
  const rest=lamps.emissiveIntensity,z=face.position.z
  const inlay=makeInlay(face)
  let t=Infinity,y=0,bull=false,marker=null,age=Infinity
  // The spring and sound respond on contact. The enamel and white pin
  // follow the specific coin being reported, including simultaneous hits.
  function showRing(contact,quiet){
    if(marker===contact)return
    marker=contact
    const n=contact?scoreAt(contact):0
    age=n?0:Infinity
    if(n)inlay.mark(n,contact.y-dartFace.y)
    inlay.fade(age,quiet)
  }
  function strike(where){
    const rings=scoreAt(where)
    if(!rings)return 0
    t=0;y=where.y-dartFace.y;bull=rings===10
    return rings
  }
  function tick(dt,quiet){
    if(age<1.08){
      age+=dt
      inlay.fade(age,quiet)
    }
    if(t>1.08)return
    t+=dt
    const pulse=t<1.08?Math.sin(t*32)*Math.exp(-t*6.9):0
    const tilt=quiet?0:pulse
    face.position.z=z-.059*tilt
    face.rotation.set(-.19*y*tilt,0,0)
    const glow=Math.max(0,1-t/(bull?1.08:.65))
    lamps.emissiveIntensity=rest+(quiet?1.2:bull?4.6:2.55)*glow*glow
  }
  return {strike,showRing,tick,face}
}

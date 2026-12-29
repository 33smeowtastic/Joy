import * as T from 'three'

// One lens and one depth buffer. The centres of both open crystals
// coincide under a similarity map. H and W are the GLB pivots, not the
// centre of the screen, and the swimmer is outside the scale transform.
export const smallScale=3.86/14.9
const H=new T.Vector3(0,8.16,-1)
const W=new T.Vector3(0,4.2,0)
const inner=new T.Vector3(0,6.6,-1)
const {smoothstep,smootherstep,lerp,clamp}=T.MathUtils
const point=new T.Vector3(),delta=new T.Vector3(),out=new T.Vector3()

// Dissipate the downward momentum over a body length. Preserve the lateral
// part of the jump before the first swimming stroke.
export function strokeFrom(contact,normal,origin,foot,calm=false){
  const wet=new T.Vector3().copy(contact.touch??contact)
  const first=new T.Vector3().copy(foot)
  first.y+=.4
  const flow=new T.Vector3().copy(normal).normalize()
  const into=inner.clone().sub(wet).normalize()
  const end=wet.clone().addScaledVector(into,.79).addScaledVector(flow,-.508)
  const tangent=new T.Vector3(contact.vx||0,contact.vy||0,contact.vz||0)
  tangent.addScaledVector(flow,-tangent.dot(flow)).clampLength(0,4.2)
  if(!calm)end.addScaledVector(tangent,.045)
  return {normal:flow,from:first,end,wet,tangent,origin:new T.Vector3().copy(origin),
    age:0,calm,duration:calm?.46:.67,pass:calm?.28:.422,
    start:calm?.235:.361,finish:calm?.79:1.206}
}

export function fitGlass(root,p,at,grow){
  const scale=lerp(smallScale,1,grow)
  root.scale.setScalar(scale)
  // A = p - at.  At contact C = H + A, so h = H + (w-C)/K
  // registers the actual glass with the swimmer's upright pose.
  root.position.copy(H).sub(at).add(p).addScaledVector(W,-smallScale).multiplyScalar(1-grow)
}

export function ingress(root,p,s){
  const k=clamp(s.age/s.pass,0,1)
  const push=1-(1-k)**2
  point.lerpVectors(s.from,s.end,push)
  point.addScaledVector(s.tangent,.13*k*(1-k)**2)
  // Strokes can still steer during the pull through the meniscus.
  delta.subVectors(p,s.origin).clampLength(0,1.47)
  point.addScaledVector(delta,.19*smoothstep(s.age,.075,.48))
  const grow=smootherstep(s.age,s.start,s.finish)
  fitGlass(root,p,point,grow)
  return grow
}
export function egress(root,p,s){
  // As the swimmer commits to the breach the near face passes the eye
  // first. The chest travels to the actual release point afterwards.
  const progress=clamp(s.age/s.duration,0,1)
  point.copy(s.point)
  point.y+=.4
  out.subVectors(inner,point).normalize()
  // The launch velocity comes from the same free-surface sample as
  // the dry parabola. A fixed quadratic used to reach only half of it
  // before the handoff, with another acceleration just above the water.
  const u=clamp((progress-.54)/.46,0,1),span=s.duration*.46
  out.multiplyScalar(.6).addScaledVector(s.normal,-.51)
  const power=clamp((s.point.vy??0)*span/Math.max(.19,-out.y),2,6)
  const lateral=1-u*u*(3-2*u)
  point.y+=out.y*(1-u**power)
  point.x+=out.x*lateral+(s.point.vx||0)*span*u*u*(u-1)
  point.z+=out.z*lateral
  const grow=1-smootherstep(progress,0,.845)
  fitGlass(root,p,point,grow)
  return grow
}

// Both cameras see the very same rays and have the same depth range in
// corresponding units. The hallway camera never enlarges the actor. Its
// shorter arm lets a near facet pass it naturally as the interior expands.
export function registerEye(hall,camera,root){
  const k=root.scale.x/smallScale
  hall.copy(camera,false)
  hall.position.sub(root.position).addScaledVector(W,-root.scale.x)
  hall.position.multiplyScalar(1/k).add(H)
  hall.near=camera.near/k;hall.far=camera.far/k
  hall.updateProjectionMatrix();hall.updateMatrixWorld()
  return k
}
export function enterLens(hall,root,sim,open){
  // Signed eye clearance against all fifteen moving panes and the rippled surface.
  const d=sim.membrane.gap({touch:hall.position},sim.liquid*(1-open))
  const clearance=-d*root.scale.x/smallScale
  return {clearance,immersion:smoothstep(clearance,-3.1,-.028)}
}

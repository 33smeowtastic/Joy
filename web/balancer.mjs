// The pit is fixed in gravity coordinates. Solve the two eyes of each
// cylinder in the moving room frame. Never stretch the chrome stroke.
export function createBalance(root){
  const found=name=>{
    const item=root.getObjectByName(name)
    if(!item)throw Error('Missing socket '+name)
    return item
  }
  const keel=found('JoyKeel')
  const jacks=['L','R','C'].map(key=>{
    const rod=found('JoyPiston'+key)
    return {x:rod.position.x,rod,body:found('JoySleeve'+key),collar:found('JoyCoupler'+key)}
  })
  return ({heave,angle})=>{
    const s=Math.sin(angle),c=Math.cos(angle)
    keel.position.x=-heave*s
    keel.position.y=-heave*c
    keel.rotation.z=-angle
    for(const {x,rod,body,collar} of jacks){
      const base=body.position
      base.x=x*c-(5.574+heave)*s
      base.y=-x*s-(5.574+heave)*c
      collar.position.lerpVectors(base,rod.position,.5)
      collar.rotation.z=body.rotation.z=rod.rotation.z=-Math.atan2(rod.position.x-base.x,rod.position.y-base.y)
    }
  }
}

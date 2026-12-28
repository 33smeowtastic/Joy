// Disambiguate small projected targets using their own on-screen centre and
// half-height. At portrait overview a cup, winch and coffin can be just 20 px
// apart. The bow's generous auto-aim is separate from direct manipulation.
export function objectAt(room,x,y,launchable){
  const {rig,project}=room
  let nearest=null,score=1
  function consider(key,cx,cy,cz,half,width=1,payload){
    const p=project(cx,cy,cz)
    if(!p.visible)return
    const upper=project(cx,cy+half,cz)
    const dx=upper.x-p.x,dy=upper.y-p.y
    const length=Math.max(.01,Math.hypot(dx,dy))
    const u=((x-p.x)*dy-(y-p.y)*dx)/length
    const v=((x-p.x)*dx+(y-p.y)*dy)/length
    const gap=Math.hypot(u/Math.max(22,length*width),v/Math.max(22,length))
    if(gap>=score)return
    score=gap
    nearest={key,side:u>0?-1:1,payload,distance:gap}
  }
  consider('crank',-2.28,1.92,.71,.64)
  for(const p of rig.targets){
    if(!rig.ready&&p.z>=-1.15)consider('shoot',p.x,p.y,p.z,1.09,.89,p)
    if(launchable&&p.ready)consider('open',p.x,p.y,p.z,1.13,.78)
  }
  return nearest
}

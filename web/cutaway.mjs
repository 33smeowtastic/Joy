import * as T from 'three'
const {smoothstep}=T.MathUtils

// Project the eye-to-chest ray at each real carriage. Only a foreground
// suspension can lose focus. Keep its internal visibility and depth intact
// so a lid, its back, the wire and the lamp do not each add another ghost.
export function foreground(renderer,scene,rig,hdr){
  const target=new T.WebGLRenderTarget(1,1,{
    type:hdr?T.HalfFloatType:T.UnsignedByteType,depthTexture:new T.DepthTexture(1,1)
  })
  const dim={value:0},rail={value:0}
  const beams=[],frames=[]
  // Keep the far ribs *in* the main depth buffer so they are refracted
  // by the wine and never fight the inside wall. Only the part of a near
  // strut that could overlap the player goes through the focus pass.
  const cage={value:0},ribs=[],anchor=new T.Vector3()
  const focus={value:new T.Vector4(0,0,0,0)},isolated={value:false}
  scene.getObjectByName('Crystal')?.traverse(o=>{
    if(!o.isMesh||o.material.transparent)return
    ribs.push(o)
    const source=o.material,metal=source.clone()
    metal.customProgramCacheKey=()=>source.customProgramCacheKey()+'-crystal-sight'
    metal.onBeforeCompile=(shader,device)=>{
      source.onBeforeCompile(shader,device)
      shader.uniforms.ribFocus=focus
      shader.uniforms.isolatedRib=isolated
      shader.fragmentShader='uniform vec4 ribFocus; uniform bool isolatedRib;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',`
        #include <clipping_planes_fragment>
        if(ribFocus.w>.0){
          float distanceToEye=max(.001,vViewPosition.z);
          vec2 local=(-vViewPosition.xy*ribFocus.z/distanceToEye-ribFocus.xy)*ribFocus.w;
          local.y-=.094;
          float d=length(local*vec2(1.21,.84));
          bool nearer=(ribFocus.z-distanceToEye)*ribFocus.w>.23;
          if(isolatedRib?(!nearer||d>1.04):(nearer&&d<.987))discard;
        }
      `)
    }
    o.material=metal
  })
  for(const name of ['JoyTrack','JoyRotor','JoyPawl']){
    const frame=scene.getObjectByName(name)
    if(frame){frames.push(frame);frame.traverse(o=>{if(o.isMesh)beams.push(o)})}
  }
  // The nearest lip of the return track lies in front of the glass.
  // Follow the actual sight line, including the upper arc, not the state
  // change at contact. The rear of the same circular track stays solid.
  function obstruction(camera,p){
    if(p.grounded||p.y<4.3||!beams.length)return 0
    const {x,y,z}=camera.position
    if(z<=3.4||p.z>=3.7)return 0
    const k=T.MathUtils.clamp((4.69-p.z)/(z-p.z),0,1)
    const height=T.MathUtils.lerp(p.y+.45,y,k)
    const offset=Math.abs(T.MathUtils.lerp(p.x,x,k))
    const near=1-smoothstep(Math.abs(height-9.35),.78,2.32)
    // Keep the foreground rail out of the pentagon while the body is
    // above it. The back half still provides a stationary depth cue.
    const diving=smoothstep(p.y,5.56,8.18)*(1-smoothstep(offset,3.16,5.48))
    return Math.max(near*(1-smoothstep(offset,2.81,5.84)),diving)*
      smoothstep(z,3.4,4.35)*smoothstep(p.y,4.3,5.48)
  }
  const pool=rig.targets.map(p=>{
    const object=rig.carriage(p.id),parts=[]
    object.traverse(o=>{if(o.isMesh)parts.push(o)})
    return {object,parts,p}
  })
  scene.traverse(o=>{if(o.isLight)o.layers.enable(10)})

  function select(camera,p,route){
    dim.value=0
    if(!route||p.grounded||p.y<.21||p.y>8.97)return null
    const eye=camera.position
    let choice=null
    for(const unit of pool){
      const {x,y,z}=unit.p
      if(!unit.object.visible||z<p.z-.23||eye.z<=z)continue
      const q=(z-p.z)/(eye.z-p.z)
      const dx=Math.abs(p.x+(eye.x-p.x)*q-x)
      const ray=p.y+.45+(eye.y-p.y-.45)*q
      const reach=(1-smoothstep(dx,.91,1.99))*smoothstep(ray-y,-2.29,-.94)
      const cut=reach*smoothstep(p.y,.21,1.19)*(1-smoothstep(p.y,8.21,8.97))
      if(cut>Math.max(dim.value,.006)){choice=unit;dim.value=cut}
    }
    return choice
  }
  let sized=false
  function resize(w,h){
    const ratio=Math.min(.96,823/Math.max(w,h))
    const width=Math.ceil(w*ratio),height=Math.ceil(h*ratio)
    if(sized&&target.width===width&&target.height===height)return
    target.setSize(width,height)
    renderer.initRenderTarget?.(target)
    sized=true
  }
  function render(main,camera,player,route,showCell=false,scale=1){
    const unit=select(camera,player,route)
    rail.value=obstruction(camera,player)
    const high=rail.value>.001
    const crossing=showCell&&ribs.length>0
    cage.value=+crossing
    if(crossing){
      anchor.set(player.x,player.y+.4/scale,player.z).applyMatrix4(camera.matrixWorldInverse)
      focus.value.set(anchor.x,anchor.y,-anchor.z,scale)
    }else focus.value.w=0
    if(!unit&&!high&&!crossing){
      renderer.setRenderTarget(main)
      renderer.render(scene,camera)
      return false
    }
    const parts=unit?unit.parts.slice():[]
    if(high)parts.push(...beams)
    if(crossing)parts.push(...ribs)
    const bg=scene.background,flags=camera.layers.mask,needs=renderer.shadowMap.needsUpdate
    resize(main.width,main.height)
    const masks=parts.map(o=>o.layers.mask)
    try{
      for(const o of parts)o.layers.enable(10)
      camera.layers.set(10)
      scene.background=null
      renderer.shadowMap.needsUpdate=false
      isolated.value=true
      renderer.setRenderTarget(target)
      renderer.render(scene,camera)
    }finally{
      isolated.value=false
      for(let i=0;i<parts.length;i++)parts[i].layers.mask=masks[i]
      camera.layers.mask=flags
      scene.background=bg
      renderer.shadowMap.needsUpdate=needs
      renderer.setRenderTarget(main)
    }
    const hidden=high?frames.filter(o=>o.visible):[]
    if(unit)hidden.push(unit.object)
    try{
      for(const o of hidden)o.visible=false
      renderer.render(scene,camera)
    }finally{for(const o of hidden)o.visible=true}
    return true
  }
  return {render,resize,colour:target.texture,depth:target.depthTexture,dim,rail,cage}
}

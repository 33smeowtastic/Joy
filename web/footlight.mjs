import * as T from 'three'
import {platforms} from './dynamics.mjs'

// Only the moving travellers enter this pass. Their original skinned meshes
// cast onto the deck reconstructed by optics.mjs, including the drum heads.
// No dynamic refresh of the whole house's 1536² architectural shadow map.
const {clamp,smoothstep}=T.MathUtils
export function footlight(renderer,scene,actors){
  const mask=new T.WebGLRenderTarget(256,192,{
    depthBuffer:false,format:T.RedFormat,type:T.UnsignedByteType,
    minFilter:T.LinearFilter,magFilter:T.LinearFilter
  })
  mask.texture.name='Cellar • moving shadows'
  const lamp=new T.OrthographicCamera(-3.29,3.29,2.47,-2.47,.1,17)
  lamp.layers.set(7)
  lamp.up.set(0,0,-1)
  const black=new T.Color(0),wax=new T.MeshBasicMaterial({
    color:0xffffff,side:T.DoubleSide,depthWrite:false,depthTest:false,toneMapped:false,fog:false
  })
  wax.forceSinglePass=true
  for(const [mesh,pass] of [[actors.cat,7],[actors.bone,8]]){
    mesh.traverse(o=>{if(o.isMesh)o.layers.enable(pass)})
  }
  const floor=new T.Vector2(),lightSpace=new T.Matrix4()
  function cast(p,view,quality){
    floor.y=0
    if(quality<.8||view.dof<.08||view.cross>.08)return
    let y=0
    for(const deck of platforms){
      if(p.x<deck.min-.092||p.x>deck.max+.092||deck.y>p.y+.026)continue
      y=Math.max(y,deck.y)
    }
    const height=Math.max(0,p.y-y),down=1-smoothstep(height,.036,1.62)
    if(down<.033)return
    const other=actors.bone.position
    const both=y===0&&Math.abs(other.x-p.x)<4.32
    if(both)lamp.layers.enable(8)
    else lamp.layers.disable(8)
    const x=p.x+(both?.5*clamp(other.x-p.x,-3.15,3.15):0)+.176
    const z=Math.max(4.014,p.z+.167)
    const dx=2.66+1.41*clamp(p.x/12,-1,1)
    lamp.position.set(x-dx,y+8,z-4.14)
    lamp.lookAt(x,y,z)
    lamp.updateMatrixWorld()
    lightSpace.multiplyMatrices(lamp.projectionMatrix,lamp.matrixWorldInverse)
    floor.set(y,.47*clamp(view.dof,0,1)*down*(1-smoothstep(view.cross,0,.08)))
    const oldTarget=renderer.getRenderTarget()
    const bg=scene.background,override=scene.overrideMaterial,oldUpdate=renderer.shadowMap.needsUpdate
    try{
      scene.background=black
      scene.overrideMaterial=wax
      renderer.shadowMap.needsUpdate=false
      renderer.setRenderTarget(mask)
      renderer.render(scene,lamp)
    }finally{
      renderer.shadowMap.needsUpdate=oldUpdate
      renderer.setRenderTarget(oldTarget)
      scene.background=bg
      scene.overrideMaterial=override
    }
  }
  return {cast,floor,lightSpace,mask:mask.texture}
}


// When a foreground carriage crosses Meow-O, sample only her current skinned
// pose. The main camera still decides occlusion. The grade uses both depths
// to bring a little transmitted light back through just the blocked pixels.
export function sightline(renderer,scene,cat,rig,hdr){
  const size=224
  const tile=new T.WebGLRenderTarget(size,size,{
    type:hdr?T.HalfFloatType:T.UnsignedByteType,
    depthTexture:new T.DepthTexture(size,size)
  })
  tile.texture.name='Amber • traveller behind the hoist'
  const crop=new T.PerspectiveCamera()
  const rect=new T.Vector4(),v=new T.Vector3()
  cat.traverse(o=>{if(o.isMesh)o.layers.enable(9)})
  scene.traverse(o=>{if(o.isLight)o.layers.enable(9)})
  function read(camera,p,view,overRim=false){
    rect.set(0,0,0,0)
    if(p.grounded||p.y<.18||view.wet||Math.abs(p.x)>4.1||
      !overRim&&!rig.targets.some(a=>a.z>p.z-.88&&Math.abs(a.x-p.x)<2.21&&a.y-p.y<2.53))return
    v.copy(cat.position);v.y+=.443
    const d=-v.applyMatrix4(camera.matrixWorldInverse).z
    if(d<.5)return
    v.applyMatrix4(camera.projectionMatrix)
    const side=1.96*camera.projectionMatrix.elements[5]/(2*d)
    const left=(.5+.5*v.x)*camera.aspect-.5*side,top=.5-.5*v.y-.5*side
    crop.copy(camera,false)
    crop.layers.set(9)
    crop.setViewOffset(camera.aspect,1,left,top,side,side)
    crop.updateMatrixWorld()
    const old=renderer.getRenderTarget(),bg=scene.background
    const needs=renderer.shadowMap.needsUpdate
    try{
      scene.background=null
      renderer.shadowMap.needsUpdate=false
      renderer.setRenderTarget(tile)
      renderer.render(scene,crop)
      rect.set(left/camera.aspect,1-top-side,camera.aspect/side,1/side)
    }finally{
      scene.background=bg
      renderer.setRenderTarget(old)
      renderer.shadowMap.needsUpdate=needs
    }
  }
  return {read,rect,colour:tile.texture,depth:tile.depthTexture}
}

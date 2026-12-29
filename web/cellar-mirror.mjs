import * as T from 'three'
import {datum} from './membrane.mjs'

// The view in a patch of wine is the main eye mirrored across its mean
// plane. Keep only the overhead works. Missing pixels use the cellar probe.
// The previous VP is kept with its texture so even at the reduced update
// rate the reflection stays attached to a world point, not to the camera.
export function wineMirror(renderer,scene,root,hdr){
  const capture=new T.WebGLRenderTarget(256,192,{
    type:hdr?T.HalfFloatType:T.UnsignedByteType,
    minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:true
  })
  renderer.initRenderTarget(capture)
  const lens=new T.PerspectiveCamera(),vp=new T.Matrix4(),up=new T.Vector3()
  const normal=new T.Vector3(),pivot=root.getObjectByName('Crystal')?.position??new T.Vector3(0,datum,-1),look=new T.Vector3()
  const weight={value:0}
  const uniforms={liveWine:{value:capture.texture},mirrorProjection:{value:vp},mirrorWeight:weight}
  const include=['Crown_•_soffit','Crown_•_condensers','JoyRotor','JoyTrack','JoyPawl','JoyGimbal','JoySuspensionWest','JoySuspensionEast','JoySuspensionRear']
  for(const name of include)root.getObjectByName(name)?.traverse(o=>{if(o.isMesh)o.layers.enable(11)})
  root.getObjectByName('Vault').traverse(o=>{
    if(o.material?.name==='Skylight'||o.material?.name==='Wick.Light')o.layers.enable(11)
  })
  scene.traverse(o=>{if(o.isLight)o.layers.enable(11)})
  let last=-Infinity
  const {smoothstep}=T.MathUtils
  function reflect(camera,tilt,time,quality){
    normal.set(-Math.sin(tilt),Math.cos(tilt),0)
    const height=look.subVectors(camera.position,pivot).dot(normal)
    const distance=look.length()
    weight.value=smoothstep(height,.03,.98)*(1-smoothstep(distance,16,23))
    // Warm this view once as the lens approaches the balcony. Reflecting the
    // ceiling from below the pool or during the long shot adds no detail.
    if(height<.01||distance>23){last=-Infinity;return}
    if(time>=last&&time-last<(quality<.68?.082:.052))return
    last=time
    lens.copy(camera,false)
    lens.layers.set(11)
    lens.position.addScaledVector(normal,-2*height)
    camera.getWorldDirection(look).reflect(normal).add(lens.position)
    lens.up.copy(up.set(0,1,0).applyQuaternion(camera.quaternion).reflect(normal).negate())
    lens.lookAt(look)
    lens.updateMatrixWorld()
    vp.multiplyMatrices(lens.projectionMatrix,lens.matrixWorldInverse)
    const previous=renderer.getRenderTarget(),bg=scene.background,alpha=renderer.getClearAlpha()
    const shadows=renderer.shadowMap,dirty=shadows.needsUpdate,auto=shadows.autoUpdate
    try{
      shadows.autoUpdate=shadows.needsUpdate=false
      scene.background=null
      renderer.setClearAlpha(0)
      renderer.setRenderTarget(capture)
      renderer.render(scene,lens)
    }finally{
      renderer.setRenderTarget(previous)
      scene.background=bg
      renderer.setClearAlpha(alpha)
      shadows.needsUpdate=dirty;shadows.autoUpdate=auto
    }
  }
  return {uniforms,reflect}
}

import * as T from 'three'

// Static sets from the Blender export. Keep movable equipment, glass, lights
// with displaced vertices and any future, unreviewed assemblies out of this pass.
const sets=new Set([
  'Vault','WestGallery','EastGallery','Bar','CooperL','CooperR','Service',
  'Arcade_•_east','Arcade_•_west','Crown_•_condensers','Eastern_•_incline',
  'Western_•_rose_must','Vintner_•_upper_works','Darkwell','HouseReturns'
])
const cellSize=2 // room metres
const bins=width=>Math.min(32,Math.max(1,Math.ceil(width/cellSize)))

function eligible(o,shared){
  const g=o.geometry,m=o.material,index=g?.index,p=g?.attributes.position
  return o.isMesh&&!o.isInstancedMesh&&!o.isSkinnedMesh&&sets.has(o.parent?.name)&&
    m?.isMeshStandardMaterial&&!m.transparent&&m.opacity===1&&!m.transmission&&
    !m.alphaTest&&!m.alphaHash&&!m.alphaMap&&!m.displacementMap&&!m.wireframe&&
    m.depthTest&&m.depthWrite&&(m.blending===T.NormalBlending||m.blending===T.NoBlending)&&
    index?.count>=3900&&index.count%3===0&&!shared.has(g)&&
    p?.itemSize===3&&p.array instanceof Float32Array&&!p.normalized&&!p.isInterleavedBufferAttribute&&
    !g.morphAttributes.position&&!g.groups.length&&g.drawRange.start===0&&g.drawRange.count>=index.count
}

// Stable counting sort on whole triangles, once before the first upload.
// Cell keys use the centroid, but bounds contain all three original vertices,
// including long boards and arches crossing several cells. Neither normals
// nor winding nor the vertex buffers are changed.
function partition(mesh,reorder){
  const g=mesh.geometry
  if(!g.boundingBox)g.computeBoundingBox()
  const extent=g.boundingBox.getSize(new T.Vector3())
  if(Math.max(extent.x,extent.y,extent.z)<3.9)return
  const nx=bins(extent.x),ny=bins(extent.y),nz=bins(extent.z)
  const mx=nx/(3*extent.x+1e-7),my=ny/(3*extent.y+1e-7),mz=nz/(3*extent.z+1e-7)
  const base=g.boundingBox.min.clone().multiplyScalar(3)
  const horizontal=extent.x>1.2*extent.y
  const index=g.index.array,p=g.attributes.position.array,point=new T.Vector3()
  // The left and right cooperages share indices but have different positions.
  // Their native order already follows the tiers. Bound runs of 128 triangles
  // independently without ever writing to the shared accessor.
  const keys=reorder?new Uint16Array(index.length/3):null
  const grid=new Array(reorder?nx*ny*nz:Math.ceil(index.length/384))
  for(let i=0,k=0;i<index.length;i+=3,k++){
    const a=3*index[i],b=3*index[i+1],c=3*index[i+2]
    let key=Math.floor(k/128)
    if(reorder){
      const x=Math.floor((p[a]+p[b]+p[c]-base.x)*mx)
      const y=Math.floor((p[a+1]+p[b+1]+p[c+1]-base.y)*my)
      const z=Math.floor((p[a+2]+p[b+2]+p[c+2]-base.z)*mz)
      key=(horizontal?x*ny+y:y*nx+x)*nz+z
      if(key<0||key>=grid.length||!Number.isInteger(key))return
      keys[k]=key
    }
    const part=grid[key]??={box:new T.Box3(),start:0,end:0}
    part.end+=3
    part.box.expandByPoint(point.fromArray(p,a))
    part.box.expandByPoint(point.fromArray(p,b))
    part.box.expandByPoint(point.fromArray(p,c))
  }
  const parts=grid.filter(Boolean)
  if(parts.length<2)return
  const box=new T.Box3()
  let cursor=0
  for(const part of parts){
    part.start=cursor
    cursor+=part.end
    part.end=reorder?part.start:cursor
    box.union(part.box.expandByScalar(.003))
  }
  if(reorder){
    const sorted=new index.constructor(index.length)
    for(let k=0,i=0;k<keys.length;k++,i+=3){
      const part=grid[keys[k]],j=part.end
      sorted[j]=index[i];sorted[j+1]=index[i+1];sorted[j+2]=index[i+2]
      part.end+=3
    }
    index.set(sorted)
    g.index.needsUpdate=true
  }
  return {mesh,box,parts,original:g.drawRange.count}
}

// A single contiguous interval per existing draw. If the visible cells are
// disjoint we still submit all cells in between. No index uploads per frame.
function restrict(batch,frustum){
  const {mesh,box,parts}=batch,g=mesh.geometry
  if(!frustum.intersectsBox(box)){g.setDrawRange(0,0);return}
  let lo=0,hi=parts.length-1
  while(lo<=hi&&!frustum.intersectsBox(parts[lo].box))lo++
  if(lo>hi){g.setDrawRange(0,0);return}
  while(hi>lo&&!frustum.intersectsBox(parts[hi].box))hi--
  const start=parts[lo].start
  g.setDrawRange(start,parts[hi].end-start)
}

// Call before a hall draw, after the final tracking/crossing camera pose.
// Pass the renderer's shadowMap so even a later shadow refresh sees all sets.
export function createOcclusion(root){
  const seen=new Set(),shared=new Set(),batches=[]
  root.traverse(o=>{
    const g=o.geometry
    if(!g?.index)return
    for(const key of [g,g.index.array.buffer]){
      if(seen.has(key))shared.add(key)
      seen.add(key)
    }
  })
  root.traverse(o=>{
    if(!eligible(o,shared))return
    const batch=partition(o,!shared.has(o.geometry.index.array.buffer))
    if(batch)batches.push(batch)
  })
  const frustum=new T.Frustum(),vp=new T.Matrix4(),local=new T.Matrix4()
  let full=true
  return function clip(camera,shadowMap){
    if(!camera||camera.position.z>=30||shadowMap?.autoUpdate||shadowMap?.needsUpdate){
      if(!full)for(const b of batches)b.mesh.geometry.setDrawRange(0,b.original)
      full=true
      return
    }
    full=false
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    let last=null
    for(const b of batches){
      b.mesh.updateWorldMatrix(true,false)
      const world=b.mesh.matrixWorld
      if(!last||!world.equals(last)){
        frustum.setFromProjectionMatrix(local.multiplyMatrices(vp,world))
        last=world
      }
      restrict(b,frustum)
    }
  }
}

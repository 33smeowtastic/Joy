// Reversible byte layout shared by the packer, browser decoder and tests.
// The GLB JSON, embedded images, non-interleaved padding and headers stay intact.
const widths={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}
const units={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4}
const verify=(ok)=>{if(!ok)throw Error('Unexpected scene layout')}
export function inspectGLB(bytes){
  const b=new DataView(bytes.buffer,bytes.byteOffset,bytes.length)
  verify(b.getUint32(0,true)===0x46546c67&&b.getUint32(4,true)===2&&b.getUint32(8,true)===bytes.length)
  const n=b.getUint32(12,true),offset=28+n
  verify(n>0&&offset<=bytes.length&&b.getUint32(16,true)===0x4e4f534a)
  const doc=JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+n)))
  verify(b.getUint32(offset-4,true)===0x004e4942&&offset+b.getUint32(offset-8,true)===bytes.length)
  verify(doc.buffers.length===1&&!doc.buffers[0].uri&&!doc.images?.some(img=>img.uri))
  return {doc,offset}
}
function spans(bytes,format){
  if(format!=='glb'){
    verify((format===4||format===8)&&bytes.length%format===0)
    return [[0,bytes.length,format]]
  }
  const {doc,offset}=inspectGLB(bytes),rows=[]
  const assigned=new Set()
  for(const item of doc.accessors){
    const {bufferView:i,type,componentType,count}=item
    const view=doc.bufferViews[i]
    verify(view&&view.buffer===0&&!view.byteStride&&!item.byteOffset&&!item.sparse&&!assigned.has(i))
    assigned.add(i)
    const width=widths[type]*units[componentType]
    const at=offset+(view.byteOffset??0),length=view.byteLength
    verify(Number.isSafeInteger(at)&&at>=offset&&at+length<=bytes.length&&
      Number.isSafeInteger(count)&&count>0&&width*count===length)
    rows.push([at,length,width])
  }
  rows.sort((a,b)=>a[0]-b[0])
  let previous=offset
  for(const [at,size] of rows){verify(at>=previous);previous=at+size}
  return rows
}
export function reorder(bytes,format,encode=false){
  const rows=spans(bytes,format)
  let temp=new Uint8Array(0)
  for(const [at,size,width] of rows){
    if(temp.length<size)temp=new Uint8Array(size)
    temp.set(bytes.subarray(at,at+size))
    const count=size/width
    for(let i=0;i<width;i++){
      let value=0,dst=at+i
      if(encode){
        for(let k=0,src=i;k<count;k++,src+=width){
          const next=temp[src]
          bytes[at+i*count+k]=next-value
          value=next
        }
      }else{
        for(let k=0,src=i*count;k<count;k++,dst+=width)bytes[dst]=value+=temp[src+k]
      }
    }
  }
  return bytes
}

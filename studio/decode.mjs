// A single short-lived module worker restores the seven game assets. The same
// module can also run on the main thread in browsers without module workers.
import {gunzipSync} from 'fflate'
import {reorder} from './layout.mjs'

export async function restore(input,{size,stored,format}){
  if(input.byteLength!==stored||new DataView(input).getUint32(stored-4,true)!==size)
    throw Error('Incomplete download')
  let raw=new Uint8Array(size)
  if(typeof DecompressionStream!=='undefined'){
    const reader=new Response(input).body.pipeThrough(new DecompressionStream('gzip')).getReader()
    let at=0
    for(;;){
      const {value,done}=await reader.read()
      if(done)break
      if(at+value.length>size){await reader.cancel();throw Error('Unexpected length')}
      raw.set(value,at)
      at+=value.length
    }
    if(at!==size)throw Error('Incomplete data')
  }else{
    raw=gunzipSync(new Uint8Array(input),{out:raw})
    if(raw.byteLength!==size)throw Error('Unexpected length')
  }
  return reorder(raw,format).buffer
}
if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
  self.onmessage=async({data:{id,input,spec}})=>{
    try{
      const buffer=await restore(input,spec)
      self.postMessage({id,buffer},[buffer])
    }catch{self.postMessage({id,error:true})}
  }
  self.postMessage({ready:true})
}

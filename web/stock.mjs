// Local editions read the original artist files. The static build replaces
// these two constants with a closed inventory of verified, lossless downloads.
const catalog=typeof __JOY_FILES__==='undefined'?null:__JOY_FILES__
const codec=typeof __JOY_CODEC__==='undefined'?null:__JOY_CODEC__
export const pocketScreen=()=>!!globalThis.matchMedia?.('(pointer:coarse), (max-width:650px)')?.matches
const source=name=>new URL('./assets/'+name,import.meta.url).href
const actorSet=small=>['actors/meow-o.glb',small?'actors/bone-lantern-mobile.glb':'actors/bone-lantern.glb']

export function localModel(loader,name,notify){
  return loader.loadAsync(source(name),notify)
}

// Blender exports self-contained scenes. Give the parser the same per-view
// buffers without making its second, full-sized copy of the binary chunk.
// Index buffers remain distinct because the cutaway uses their identity.
export async function parseSet(loader,bytes){
  const n=new DataView(bytes).getUint32(12,true),base=28+n
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,n)))
  if(doc.images?.length||doc.buffers.length!==1||doc.buffers[0].uri)throw Error('External scene data')
  const plugin=()=>({
    name:'JoyEmbeddedViews',
    loadBufferView(index){
      const v=doc.bufferViews[index],start=base+(v.byteOffset||0)
      if(!bytes||v.buffer!==0||start<base||start+v.byteLength>bytes.byteLength)throw Error('Invalid view')
      return Promise.resolve(bytes.slice(start,start+v.byteLength))
    }
  })
  loader.register(plugin)
  try{return await loader.parseAsync(doc,'')}
  finally{loader.unregister(plugin);bytes=null}
}

function decoder(){
  let next=0,thread,closed=false,deadline,unavailable
  const pending=new Map()
  const url=new URL(codec,import.meta.url)
  const ready=new Promise(resolve=>{
    unavailable=()=>{
      clearTimeout(deadline)
      thread?.terminate();thread=null
      for(const item of pending.values())item.reject(Error('Decoder unavailable'))
      pending.clear();resolve(false)
    }
    if(typeof Worker==='undefined'){resolve(false);return}
    try{
      thread=new Worker(url,{type:'module'})
      deadline=setTimeout(unavailable,15000)
      thread.onmessage=({data})=>{
        if(data.ready){clearTimeout(deadline);resolve(true);return}
        const task=pending.get(data.id)
        pending.delete(data.id)
        if(!task)return
        if(data.error)task.reject(Error('Incomplete game asset'))
        else task.resolve(data.buffer)
      }
      thread.onerror=e=>{e.preventDefault();unavailable()}
    }catch{unavailable()}
  })
  return {
    async open(input,spec){
      const active=await ready
      if(closed)throw Error('Cancelled')
      if(!active||!thread)return (await import(url.href)).restore(input,spec)
      return new Promise((resolve,reject)=>{
        const id=next++
        pending.set(id,{resolve,reject})
        thread.postMessage({id,input,spec},[input])
      })
    },
    close(){
      closed=true
      unavailable?.()
    }
  }
}

// Servers need not supply Content-Length. Sum actual compressed bytes from
// the manifest, reserving the last quarter for scene construction and warmup.
export function supply(progress,cover){
  const small=pocketScreen()
  const selected=['cellar.glb','cuvee.glb','room.half','veneer.bin','lanterns.bin',...actorSet(small)]
  const total=selected.reduce((sum,key)=>sum+(catalog?.[key]?.stored||0),0)
  const worker=catalog?decoder():null
  const cancel=new AbortController()
  let loaded=0
  async function unpack(name){
    const spec=catalog[name]
    if(!spec||!selected.includes(name))throw Error('Unknown asset')
    const input=new Uint8Array(spec.stored)
    const url=new URL(spec.file,import.meta.url)
    let high=0
    for(let attempt=0;;attempt++){
      try{
        const response=await fetch(url,{signal:cancel.signal,redirect:'error',cache:attempt?'reload':'default'})
        if(response.status!==200||!response.body)throw Error('Asset unavailable')
        const reader=response.body.getReader()
        let at=0
        for(;;){
          const {value,done}=await reader.read()
          if(done)break
          if(at+value.length>input.length){await reader.cancel();throw Error('Unexpected length')}
          input.set(value,at);at+=value.length
          if(at>high){loaded+=at-high;high=at;progress(.035+.705*loaded/total)}
        }
        if(at!==input.length)throw Error('Interrupted download')
        // Verify before interpreting GLB metadata or allocating decoder views.
        if(globalThis.crypto?.subtle){
          const bytes=await crypto.subtle.digest('SHA-256',input)
          const hash=Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')
          if(hash!==spec.digest)throw Error('Invalid resource')
        }
        break
      }catch(error){
        if(attempt||cancel.signal.aborted)throw error
      }
    }
    return worker.open(input.buffer,spec)
  }
  return {
    small,
    async model(loader,name){
      if(!catalog)return localModel(loader,name,name==='cellar.glb'?
        e=>progress(.035+.69*Math.min(1,e.loaded/(e.total||35125584))):undefined)
      // Parsing embedded pictures can itself start a driver. Wait for the
      // loading screen here as well, without delaying the byte transfers.
      const [bytes]=await Promise.all([unpack(name),cover])
      if(name==='cellar.glb'||name==='cuvee.glb')return parseSet(loader,bytes)
      return loader.parseAsync(bytes,'')
    },
    async read(name){
      if(catalog)return unpack(name)
      const response=await fetch(source(name))
      if(!response.ok)throw Error('Lighting • '+name+' '+response.status)
      return response.arrayBuffer()
    },
    close(){cancel.abort();worker?.close()}
  }
}

// Optional future route: wire to HEAD /joy-link/peer on the *approved Joy
// domain only*. Never included in a preview. Nothing from a visitor request
// is forwarded to Chora. This file cannot enable an unconfigured pairing.
import {linkVersion,production} from '../web/veranda.mjs'
const answer=(code,ready=false)=>new Response(null,{status:code,headers:{
  'Cache-Control':'no-store','X-Robots-Tag':'noindex',
  'Referrer-Policy':'no-referrer',...(ready?{'X-Joy-Link':'chora/'+linkVersion}:{})
}})

export async function checkChora(read=fetch){
  const target=production.chora+'/joy-link/ready'
  let timeout
  const controller=new AbortController()
  try{
    const limit=new Promise(resolve=>{
      timeout=setTimeout(()=>{resolve(null);controller.abort()},1800)
    })
    const result=await Promise.race([limit,read(target,{
      method:'HEAD',credentials:'omit',redirect:'manual',cache:'no-store',
      referrerPolicy:'no-referrer',signal:controller.signal
    })])
    return !!result&&[200,204].includes(result.status)&&!result.redirected&&
      (!result.url||result.url===target)&&result.headers.get('X-Joy-Link')==='chora/'+linkVersion
  }catch{return false}
  finally{clearTimeout(timeout)}
}

export async function onRequest({request}){
  const url=new URL(request.url)
  if(!production.joy||url.origin!==production.joy||url.pathname!=='/joy-link/peer'||url.search)
    return answer(404)
  if(request.method!=='HEAD')return answer(405)
  return await checkChora()?answer(204,true):answer(503)
}

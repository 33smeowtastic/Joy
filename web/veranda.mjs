// Shared by the two independent websites. A door names a landing, never
// an arbitrary URL. Enable production only with BOTH approved origins and
// corresponding availability endpoints, after the host has opened the route.
export const production = Object.freeze({joy:null, chora:'https://chora.brothforge.com'})
const pairs = []
if (production.joy && production.joy !== production.chora) {
  const url=new URL(production.joy)
  if (url.protocol==='https:' && url.origin===production.joy) pairs.push(production)
}

export const linkVersion = '1'
export const groundDoor = id => id === 'lower14' || id === 'lower0'
export const otherSite = site => site === 'joy' ? 'chora' : site === 'chora' ? 'joy' : null
export function peerOrigin(site, origin=globalThis.location?.origin) {
  const peer = otherSite(site)
  if (!peer || !origin) return null
  return pairs.find(pair=>pair[site]===origin)?.[peer] ?? null
}

export function doorURL(site, id, language, origin) {
  const to = peerOrigin(site, origin)
  if (!to || !groundDoor(id)) return null
  const lang = language === 'en' ? 'en' : 'zh'
  const query = site === 'joy' ? {gate:id, resume:'1', lang} : {entry:id, from:'chora', lang}
  return to+'/?'+new URLSearchParams(query)
}

// Each origin verifies its own peer. No cross-site cookie, shared storage,
// referrer, window.opener, query-driven redirect or scene assets are needed.
// A static export lacking this service remains playable with its doors closed.
export async function peerReady(site, origin=globalThis.location?.origin, read=globalThis.fetch) {
  if (!peerOrigin(site, origin)) return false
  let timer
  try {
    // Always bound the caller's wait, even when the transport ignores abort.
    const controller=typeof AbortController==='function'?new AbortController():null
    const timeout=new Promise(resolve=>{
      timer=setTimeout(()=>{resolve(null);controller?.abort()},2900)
    })
    const url=origin+'/joy-link/peer'
    const result=await Promise.race([timeout,read.call(globalThis,url,{
      method:'HEAD', cache:'no-store', mode:'same-origin', credentials:'omit',
      redirect:'error', referrerPolicy:'no-referrer', signal:controller?.signal
    })])
    if (!result || result.redirected || (result.url && result.url!==url)) return false
    const status=result.status===204 || result.status===200 && origin===production[site]
    return status && result.headers.get('X-Joy-Link')===otherSite(site)+'/'+linkVersion
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

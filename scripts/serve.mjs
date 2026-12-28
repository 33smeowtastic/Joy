import {createServer} from 'node:http'
import {sample} from './example.mjs'

const port=Number(process.env.PORT??4178)
if(!Number.isInteger(port)||port<1||port>65535) throw Error('Invalid PORT')
const host='127.0.0.1'
const files=sample()
const headers={
  'Cache-Control':'no-store',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
  'Referrer-Policy':'no-referrer',
  'X-Content-Type-Options':'nosniff',
  'X-Robots-Tag':'noindex'
}
createServer((req,res)=>{
  if(!['GET','HEAD'].includes(req.method)){
    res.writeHead(405,{...headers,Allow:'GET, HEAD'}).end()
    return
  }
  const path=req.url.split('?',1)[0]
  const entry=path.startsWith('/')&&files.get(path==='/'?'index.html':path.slice(1))
  if(!entry){
    res.writeHead(404,headers).end()
    return
  }
  res.writeHead(200,{...headers,'Content-Type':entry.type,'Content-Length':entry.bytes.length})
  res.end(req.method==='GET'?entry.bytes:undefined)
}).listen(port,host,()=>console.log('Joy · http://'+host+':'+port+'/'))

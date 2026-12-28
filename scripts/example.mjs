import {readFileSync} from 'node:fs'

// Both the local server and the static build publish this exact subset.
export const files=Object.freeze([
  'index.html','example/panel.css','example/panel.mjs','example/section.mjs',
  'web/dynamics.mjs','web/membrane.mjs','LICENSE','NOTICE.md'
])
const types={html:'text/html',mjs:'text/javascript',css:'text/css',md:'text/plain'}
export function sample(){
  return new Map(files.map(name=>{
    const file=name==='index.html'?'example/index.html':name
    const bytes=readFileSync(new URL('../'+file,import.meta.url))
    const type=(types[name.split('.').at(-1)]??'text/plain')+'; charset=utf-8'
    return [name,{bytes,type}]
  }))
}

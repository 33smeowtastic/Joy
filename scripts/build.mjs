import {lstatSync,mkdirSync,readdirSync,writeFileSync} from 'node:fs'
import {sample} from './example.mjs'

const files=sample()
const root=new URL('../dist/',import.meta.url)
const directories=new Set(['','web/','example/'])
// Never clean an arbitrary location. Refuse stale or unrelated output.
function inspect(base){
  const dir=new URL(base||'.',root)
  const info=lstatSync(new URL(dir.href.slice(0,-1)),{throwIfNoEntry:false})
  if(!info)return
  if(!info.isDirectory())throw Error('Expected output directory: dist/'+base)
  for(const entry of readdirSync(dir,{withFileTypes:true})){
    const name=base+entry.name
    if(entry.isDirectory()&&directories.has(name+'/'))inspect(name+'/')
    else if(!entry.isFile()||!files.has(name)||lstatSync(new URL(name,root)).nlink>1)
      throw Error('Unexpected output in dist/: '+name)
  }
}
inspect('')
for(const name of directories)mkdirSync(new URL(name||'.',root),{recursive:true})
for(const [name,{bytes}] of files)writeFileSync(new URL(name,root),bytes)
console.log('Built the local balance study in dist/ ('+files.size+' files).')

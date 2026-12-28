import {readdirSync,readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {posix} from 'node:path'
import {files} from './example.mjs'

const modules=new Set(['web','studio','tests','scripts','example'].flatMap(folder=>
  readdirSync(folder).filter(file=>file.endsWith('.mjs')).map(file=>folder+'/'+file)))
const published=new Set(files)
for(const file of modules){
  const result=spawnSync(process.execPath,['--check',file],{stdio:'inherit'})
  if(result.status!==0)throw result.error??Error('Invalid module: '+file)
  const src=readFileSync(file,'utf8')
  for(const match of src.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g)){
    const target=match[1]
    if(!target.startsWith('.')){
      if(published.has(file))throw Error('External dependency in example: '+target)
      continue
    }
    const id=posix.join(posix.dirname(file),target)
    if(!modules.has(id)||(published.has(file)&&!published.has(id)))
      throw Error('Missing dependency: '+file+' → '+target)
  }
}
console.log('Checked '+modules.size+' modules.')

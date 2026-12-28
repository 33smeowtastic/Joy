// Private tabs can refuse either the getter or a later storage write.
// Keep this visit playable and don't overwrite a previously saved choice.
const memory=new Map()
export function choice(key){
  if(memory.has(key))return memory.get(key)
  try{return localStorage.getItem(key)}
  catch{return null}
}
export function remember(key,value){
  try{localStorage.setItem(key,String(value));memory.delete(key)}
  catch{memory.set(key,String(value))}
}

// Single-range media transport for a local HTMLAudioElement, including a
// suffix request and WebKit's small initial sniff. Ignore unknown units.
export function rangeFor(header,size){
  if(!header||!/^bytes=/i.test(header))return {start:0,end:size-1,code:200}
  const pair=/^bytes=(\d*)-(\d*)$/i.exec(header.trim())
  if(!pair||!pair[1]&&!pair[2])return {code:416}
  const start=pair[1]?+pair[1]:Math.max(0,size-Number(pair[2]))
  const end=pair[1]&&pair[2]?Math.min(size-1,+pair[2]):size-1
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=size)return {code:416}
  return {start,end,code:206}
}

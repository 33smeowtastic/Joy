import {doorURL,groundDoor,peerReady} from './veranda.mjs'

// Exterior survey in Chora's Three.js frame, metres, not Joy's play coordinates.
// A physical jamb and an accessible address on the rail are distinct points.
function bottle(id, bay, high, x, label, english, rail) {
  const n = high ? 14 : 16
  const yaw = bay * 2 * Math.PI / n
  const floor = high ? 7.524 : -.895
  const flat = (high ? 5.178 : 5.96) * Math.cos(Math.PI / n)
  const outer = Object.freeze({
    host: 'chora', bay, n, yaw,
    x: 24.782 + Math.sin(yaw) * flat, y: floor, z: -45.68 + Math.cos(yaw) * flat,
    rail: rail && Object.freeze({ route:'veranda', ...rail })
  })
  return Object.freeze({ id, x, y: high ? 8.419 : 0, z:3.6, face:x < 0 ? 1 : -1,
    zh:'培养皿 · ' + label, en:'Chora · ' + english, outer })
}

export const ports = Object.freeze([
  bottle('lower14', 14, false, -11.1, '西廊', 'West walk', { distance:14.6730872, at:134.88440397 }),
  bottle('lower0', 0, false, 11.1, '南廊', 'South walk', { distance:18.5351075, at:136.81748300 }),
  bottle('upper0', 0, true, 11.1, '上层', 'Upper walk', null),
  // Inn's native walk.mjs uses Blender Z up. The guide remains on the Inn side.
  Object.freeze({ id:'inn', x:-7.25, y:0, z:3.6, face:1, zh:'小汤铺 · 琥珀色魔法门', en:'The Cauldron & Concoctions · Amber Magic Gate',
    outer:Object.freeze({ host:'inn', key:'portal', x:5.18, y:0, z:-4.61, yaw:0 }) })
])

export function entry(search = location.search) {
  const query = new URLSearchParams(search)
  const id = query.get('entry')
  if (query.getAll('entry').length!==1 || (query.has('from') && !groundDoor(id))) return ports[0]
  return ports.find(p => p.id === id) ?? ports[0]
}

function route(port) {
  const match = ports.find(p => p.id === port || p === port)
  if (!match) throw new RangeError('Unknown Joy threshold')
  return match.id
}

// Same-tab navigation leaves the Chora checkpoint on its own origin.
// Closed upper and magic doors have no outbound address.
export function returnURL(port, language, origin) {
  return doorURL('joy',route(port),language,origin)
}
export const hostAvailable = () => peerReady('joy')
export const enterURL = port => './?entry=' + route(port)

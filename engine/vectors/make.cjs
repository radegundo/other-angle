// Fixed cross-language fixture. No external recordings.
const fs = require('node:fs'), path = require('node:path');
const matcher = require('../reference.cjs');
const q16 = new Int16Array(matcher.scene(77).map(v => Math.round(v*24000)));
const query = Float32Array.from(q16, v=>v/32768);
const target = new Int16Array(80000);
let r = 11;
for(let i = 0; i < target.length; i++) {
    r = (Math.imul(r,1664525) + 1013904223) >>> 0;
    target[i] = Math.round((r / 2147483648 - 1) * 1120 + .81*(q16[i-19200]||0));
}
const packet = matcher.packet(query);
const result = matcher.scan(packet,Float32Array.from(target,v=>v/32768));
if(result.state!=='found'||result.first!==2.4) throw Error("Vector mismatch");
for(const [file,body] of Object.entries({'seed.pcm':q16.buffer,'seed.angle':packet,'target.pcm':target.buffer})){
 fs.writeFileSync(path.join(__dirname,file),Buffer.from(body))
}
console.log('Reference •', result.state, result.first, result.score, result.bytes);

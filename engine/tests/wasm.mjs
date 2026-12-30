import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
const read = p => readFileSync(new URL(p,import.meta.url));
const {instance:{exports:w}} = await WebAssembly.instantiate(read('../../web/public/angle.wasm'));
const samples = (name) => {
  const b = read('../vectors/'+name+'.pcm');
  return Float32Array.from(new Int16Array(b.buffer,b.byteOffset,b.byteLength/2),x=>x/32768);
};
function input(pcm) {
  const address=w.source(pcm.length);
  assert.notEqual(address,0);
  new Float32Array(w.memory.buffer,address,pcm.length).set(pcm);
}
function scan(pcm) {
  input(pcm);
  const n=w.scan();
  return new Float32Array(w.memory.buffer,w.scores(),n).slice();
}
assert.equal(w.source(39999),0);
assert.equal(w.source(2400001),0);
const seed=samples('seed');
input(seed);
assert.equal(w.encode(),1);
assert.equal(w.valid(),1);
const packet=read('../vectors/seed.angle');
assert.deepEqual(Buffer.from(w.memory.buffer,w.request(),7144),packet);
const sims=scan(samples('target'));
assert.equal(sims.length,251);
const best=sims.indexOf(Math.max(...sims));
assert.equal(best,120);
assert.ok(Math.abs(sims[best]-.782785)<1e-5);
const repeated = new Float32Array(88000);
repeated.set(seed);
repeated.set(seed,48000);
const duplicate=scan(repeated);
assert.ok(duplicate[0]>.999 && duplicate[300]>.999);
const silence=new Float32Array(40000);
assert.equal(scan(silence)[0],0);
input(silence);
assert.equal(w.encode(),0);
assert.equal(w.valid(),0);
new Uint8Array(w.memory.buffer,w.request(),7144).set(packet);
assert.equal(w.valid(),1);
assert.ok(scan(seed)[0]>.999);
console.log('Wasm • exact 7144-byte packet, 2.40 s match, repeated peak, invalid bounds and silence passed.');

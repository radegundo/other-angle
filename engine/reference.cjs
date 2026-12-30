/* The sample runs locally. Mel-band changes, 64 ms window, 20 ms stride.
   No search timestamps are supplied to the matcher. */
const OA=(()=>{
const R=8000,N=512,H=160,K=32,TRIM=12, LEN=5*R, tau=2*Math.PI;
const han=Float32Array.from({length:N},(_,i)=>.5-.5*Math.cos(tau*i/(N-1)));
const freqs=Array.from({length:K+2},(_,i)=>850*Math.pow(4450/850,i/(K+1))-700);
const filters=Array.from({length:K},(_,k)=>{
 let sum=0, a=[];
 for(let i=0;i<=N/2;i++){
  const hz=i*R/N, w=Math.min((hz-freqs[k])/(freqs[k+1]-freqs[k]),(freqs[k+2]-hz)/(freqs[k+2]-freqs[k+1]));
  if(w>0){a.push([i,w]);sum+=w}
 }
 return a.map(([i,w])=>[i,w/sum]);
});
const bits=Array.from({length:N},(_,i)=>{let b=0; for(let j=1;j<N;j*=2){b=b*2+(i&1);i>>=1}return b});
const reTw=Float64Array.from({length:N/2},(_,i)=>Math.cos(tau*i/N));
const imTw=Float64Array.from({length:N/2},(_,i)=>-Math.sin(tau*i/N));
function features(pcm){
 const m=Math.floor((pcm.length-N)/H)+1;
 const re=new Float64Array(N),im=new Float64Array(N),pow=new Float64Array(N/2+1),log=new Float64Array(m*K);
 for(let t=0;t<m;t++){
  for(let i=0;i<N;i++){re[bits[i]]=pcm[t*H+i]*han[i];im[i]=0}
  for(let half=1;half<N;half*=2){
   const stride=N/(half*2);
   for(let j=0;j<N;j+=2*half){
    for(let i=j,k=0;i<j+half;i++,k+=stride){
     const u=i+half,dr=re[u]*reTw[k]-im[u]*imTw[k],di=re[u]*imTw[k]+im[u]*reTw[k];
     re[u]=re[i]-dr;im[u]=im[i]-di;re[i]+=dr;im[i]+=di;
    }
   }
  }
  for(let i=0;i<pow.length;i++)pow[i]=re[i]*re[i]+im[i]*im[i];
  for(let k=0;k<K;k++){
   let tot=0;const f=filters[k];for(let j=0;j<f.length;j++)tot+=pow[f[j][0]]*f[j][1];
   log[t*K+k]=Math.log(Math.max(1e-10,tot))
  }
 }
 const q=new Int8Array(m*K),row=new Float64Array(K);
 for(let t=0;t<m;t++){
  let norm=0;
  for(let k=0;k<K;k++){
   let a=0,b=0;
   for(let d=-12;d<=12;d++){const v=log[Math.min(m-1,Math.max(0,t+d))*K+k];b+=v;if(Math.abs(d)<=1)a+=v}
   const diff=a/3-b/25;row[k]=diff;norm+=diff*diff;
  }
  norm=Math.max(Math.sqrt(norm),.35);
  for(let k=0;k<K;k++)q[t*K+k]=Math.round(127*row[k]/norm)
 }
 return q
}
function packet(pcm){
 if(pcm.length!==LEN)throw Error('Pick a five-second section.');
 const q=features(pcm).subarray(TRIM*K, -TRIM*K),pkt=new ArrayBuffer(8+q.length);
 const h=new DataView(pkt);h.setUint32(0,0x4f414631);h.setUint16(4,q.length/K,true);h.setUint16(6,K,true);
 new Int8Array(pkt,8).set(q);return pkt
}
function unit(q){
 const z=new Float32Array(q.length);let live=0;
 for(let t=0;t<q.length;t+=K){
  let s=0;for(let k=t;k<t+K;k++)s+=q[k]*q[k];
  s=Math.sqrt(s);if(s<25)continue;
  for(let k=t;k<t+K;k++)z[k]=q[k]/s;
  live++;
 }
 return {z,ok:live>=Math.floor(q.length/K/2)}
}
function scan(pkt,recording){
 if(recording.length<LEN)throw Error('The second recording must be at least five seconds.');
 const q=unit(new Int8Array(pkt,8)),x=unit(features(recording)).z, n=q.z.length/K;
 const sims=new Float32Array(Math.floor((recording.length-LEN)/H)+1);
 let a=0,b=-1;
 for(let j=0;j<sims.length;j++){
  const base=(j+TRIM)*K;let val=0;
  for(let i=0;i<q.z.length;i++) val+=q.z[i]*x[base+i];
  sims[j]=val/n;if(sims[j]>sims[a])a=j;
 }
 for(let j=0;j<sims.length;j++)if(Math.abs(j-a)>25&&(b<0||sims[j]>sims[b]))b=j;
 const state=!q.ok||sims[a]<.25?'absent':b>=0&&sims[a]-sims[b]<.07?'ambiguous':'found';
 return {state,first:a/50,second:b<0?null:b/50,score:sims[a],runner:b<0?null:sims[b],sims,bytes:pkt.byteLength};
}
function seeded(seed){let x=seed;return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/2147483648-1}}
function scene(seed){
 const r=seeded(seed),buf=new Float32Array(LEN);
 for(let j=0;j<93;j++){
  const start=Math.floor((r()+1)*LEN/2),span=Math.floor((.1+.065*r())*R),hz=400+2700*(r()+1)/2;
  for(let t=0;t<span&&start+t<LEN;t++){
   const swell=Math.sin(Math.PI*t/span);
   buf[start+t]+=swell*swell*(.09*Math.sin(tau*(hz*t/R+65*(t/R)**2))+.012*r())
  }
 }
 for(const hit of [.37,.76,1.18,2.42,3.29,3.95,4.43]){
  for(let i=0;i<R*.18;i++){
   const t=i/R;
   buf[Math.floor(hit*R)+i]+=(.13*Math.sin(tau*205*t)+.18*r())*Math.exp(-t*23)
  }
 }
 return buf
}
function sample(mode){
 const clip=scene(77),r=seeded(161),query=new Float32Array(LEN);
 for(let i=0;i<LEN;i++)query[i]=.87*clip[i]+.031*r();
 const target=Float32Array.from({length:20*R},()=>.033*r());
 const cuts=mode==='absent'?[]:mode==='ambiguous'?[1.86,12.12]:[7.34];
 for(const start of cuts){
  for(let i=0;i<LEN;i++)target[Math.round(start*R)+i]+=.53*clip[i]+.15*(clip[i-1]||0);
 }
 return scan(packet(query),target)
}
return {features,packet,scan,sample,scene};
})();
module.exports = OA;

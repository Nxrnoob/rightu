// One /api/event stream, two sessions in two folders at once; drop the stream while approvals wait, then recover.
import fs from 'node:fs';
const B=process.env.TEST_DIR,base='http://127.0.0.1:47611',pw=fs.readFileSync(B+'/oc/serve.log','utf8').match(/^server password (.+)$/m)[1];
const H={'content-type':'application/json',authorization:'Basic '+Buffer.from('opencode:'+pw).toString('base64')};
const api=async(m,p,b)=>{const r=await fetch(base+p,{method:m,headers:H,body:b?JSON.stringify(b):undefined});const t=await r.text();let j;try{j=JSON.parse(t)}catch{j=t}return{s:r.status,j}};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function stream(path,evs){const ac=new AbortController();(async()=>{const r=await fetch(base+path,{headers:H,signal:ac.signal});const d=new TextDecoder();let b='';for await(const c of r.body){b+=d.decode(c,{stream:true});let i;while((i=b.indexOf('\n\n'))>=0){const x=b.slice(0,i).split('\n').filter(l=>l.startsWith('data:')).map(l=>l.slice(5)).join('');b=b.slice(i+2);if(x)try{evs.push(JSON.parse(x))}catch{}}}})().catch(()=>{});return ()=>ac.abort()}
const waitFor=async(f,ms=40000)=>{const t=Date.now();while(Date.now()-t<ms){const v=f();if(v)return v;await sleep(20)}return null};
const e1=[];const stop1=stream('/api/event',e1);await sleep(500);
const mk=async d=>(await api('POST','/api/session',{title:'connector-multi',location:{directory:B+'/'+d},model:{providerID:'opencode',id:'deepseek-v4.1-flash-free'},permissions:[{action:'shell',resource:'*',effect:'ask'}]})).j.data.id;
const A=await mk('project'),C=await mk('project2');console.log({A,C});
await Promise.all([api('POST',`/api/session/${A}/prompt`,{text:'Run exactly this shell command once: echo hello-A   Then reply with its output only.'}),api('POST',`/api/session/${C}/prompt`,{text:'Run exactly this shell command once: echo hello-C   Then reply with its output only.'})]);
const ask=(ev,s)=>ev.find(e=>e.type==='permission.asked'&&e.data.sessionID===s);
const both=await waitFor(()=>ask(e1,A)&&ask(e1,C));console.log('both asks on ONE stream:',!!both,[A,C].map(s=>ask(e1,s)?.location?.directory));
stop1();await sleep(300);
for(const [n,s] of [['A',A],['C',C]]){const r=await api('GET',`/api/session/${s}/permission`);console.log('after drop, pending via GET session permission',n,r.s,JSON.stringify(r.j.data?.map(x=>[x.action,x.resources])))}
const lastSeq=Math.max(...e1.filter(e=>e.durable?.aggregateID===A).map(e=>e.durable.seq));
const e2=[];const stop2=stream('/api/event',e2);
// A approved while its log is followed; C interrupted while its approval waits
const r1=await api('POST',`/api/session/${A}/permission/${ask(e1,A).data.id}/reply`,{decision:'once'});
const t=performance.now();const r2=await api('POST',`/api/session/${C}/interrupt`);
const dA=await waitFor(()=>e2.find(e=>/^session\.execution\.(succ|fail|int)/.test(e.type)&&e.data.sessionID===A));
const dC=await waitFor(()=>e2.find(e=>/^session\.execution\.(succ|fail|int)/.test(e.type)&&e.data.sessionID===C),5000);
console.log('approve A',r1.s,dA?.type,'| interrupt C while approval pending',r2.s,JSON.stringify(r2.j),dC?.type||'no event seen on new stream');
console.log('C pending after cancel',JSON.stringify((await api('GET',`/api/session/${C}/permission`)).j.data));
const e3=[];const stop3=stream(`/api/experimental/session/${A}/log?after=${lastSeq}&follow=true`,e3);await sleep(1500);stop3();stop2();
console.log('replay of A after seq',lastSeq,':',e3.map(e=>e.type+(e.durable?'#'+e.durable.seq:'')).join(' '));
console.log('A text',e2.filter(e=>e.type==='session.text.ended'&&e.data.sessionID===A).map(e=>e.data.text));
await sleep(100);process.exit(0);

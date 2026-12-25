// usage: node http_test.mjs oc|kl <modelID> [steps]   Drives a PRIVATE server only (ports 47611/47612).
import fs from 'node:fs';import {execSync} from 'node:child_process';
const B=process.env.TEST_DIR, [,,tool,model,stepsArg]=process.argv;
const steps=(stepsArg||'write,follow,approve,deny,cancel,after').split(',');
const oc=tool==='oc', dir=B+'/project', base=`http://127.0.0.1:${oc?47611:47612}`;
const H={'content-type':'application/json'};
if(oc){const pw=fs.readFileSync(B+'/oc/serve.log','utf8').match(/^server password (.+)$/m)[1];H.authorization='Basic '+Buffer.from('opencode:'+pw).toString('base64');}
const q=oc?'':`?directory=${encodeURIComponent(dir)}`;
const api=async(m,p,b)=>{const r=await fetch(base+p+q,{method:m,headers:H,body:b?JSON.stringify(b):undefined});const t=await r.text();let j;try{j=JSON.parse(t)}catch{j=t}return{s:r.status,j}};
const raw=fs.createWriteStream(`${B}/${tool}_events_${process.pid}.jsonl`);
const mark=oc?'3711':'3712';const pg=()=>{try{return execSync(`pgrep -fx 'sleep ${mark}'`).toString().trim()}catch{return 'none'}};
let sid,evs=[],waiters=[];
const sidOf=e=>oc?e.data?.sessionID:(e.properties?.sessionID||e.properties?.info?.sessionID||e.properties?.part?.sessionID);
const ac=new AbortController();
(async()=>{const r=await fetch(base+(oc?'/api/event':'/event'+q),{headers:H,signal:ac.signal});console.log('event stream',r.status,r.headers.get('content-type'));
 let buf='';const d=new TextDecoder();for await(const c of r.body){buf+=d.decode(c,{stream:true});let i;while((i=buf.indexOf('\n\n'))>=0){const f=buf.slice(0,i);buf=buf.slice(i+2);
  const data=f.split('\n').filter(l=>l.startsWith('data:')).map(l=>l.slice(5)).join('');if(!data)continue;let e;try{e=JSON.parse(data)}catch{continue}
  e._t=performance.now();evs.push(e);raw.write(JSON.stringify(e)+'\n');waiters=waiters.filter(w=>!w(e));}}})().catch(e=>{if(e.name!=='AbortError')console.log('stream error',e.message)});
const until=(pred,ms)=>new Promise(res=>{const t=setTimeout(()=>res(null),ms);waiters.push(e=>{if(pred(e)){clearTimeout(t);res(e);return true}return false})});
const mine=e=>sidOf(e)===sid;
const isAsk=e=>mine(e)&&e.type==='permission.asked';
const isDone=e=>mine(e)&&(oc?/^session\.execution\.(succeeded|failed|interrupted)$/.test(e.type):e.type==='session.idle');
const isText=e=>mine(e)&&(oc?/^session\.(text|reasoning)\.delta$/.test(e.type):e.type==='message.part.delta');
async function turn(name,text,{onAsk,msg,cancelOnText,cancelAfterReply,ms=50000}={}){
 const from=evs.length,t0=performance.now();
 const done=until(isDone,ms),ask=onAsk?until(isAsk,ms):null,txt=until(isText,ms);
 const r=oc?await api('POST',`/api/session/${sid}/prompt`,{text}):await api('POST',`/session/${sid}/prompt_async`,{model:{providerID:'kilo',modelID:model},parts:[{type:'text',text}]});
 const ack=performance.now()-t0;const out={step:name,http:r.s,ackMs:Math.round(ack)};if(r.s>=300)out.err=r.j;
 if(onAsk){const a=await Promise.race([ask,done.then(()=>null)]);if(!a)out.ask='NO ASK SEEN';else{const d=a.data||a.properties;out.askMs=Math.round(a._t-t0);out.ask=d;
   const id=d.id;const rr=oc?await api('POST',`/api/session/${sid}/permission/${id}/reply`,{decision:onAsk,...(msg?{message:msg}:{})}):await api('POST',`/permission/${id}/reply`,{reply:onAsk,...(msg?{message:msg}:{})});out.reply=[onAsk,rr.s,rr.j];}}
 if(cancelOnText||cancelAfterReply){if(cancelOnText)await Promise.race([txt,done]);await new Promise(r=>setTimeout(r,cancelOnText?500:2000));if(cancelAfterReply)out.sleepBefore=pg();const c0=performance.now();
   const rr=oc?await api('POST',`/api/session/${sid}/interrupt`):await api('POST',`/session/${sid}/abort`);out.cancel=[rr.s,rr.j];out.cancelAckMs=Math.round(performance.now()-c0);const d=await done;out.cancelToDoneMs=d?Math.round(d._t-c0):'timeout';
   await new Promise(r=>setTimeout(r,3000));if(cancelAfterReply){out.sleepAtDone=pg();await new Promise(r=>setTimeout(r,3000));out.sleepAfter3s=pg();}out.textAfterDone=d?evs.filter(e=>isText(e)&&e._t>d._t).length:null;}
 const d=await done;const s=evs.slice(from).filter(e=>mine(e)&&e.type!=='session.created');
 out.firstEventMs=s[0]?Math.round(s[0]._t-t0):null;out.firstEvent=s[0]?.type;const ft=s.find(isText);out.firstTextMs=ft?Math.round(ft._t-t0):null;
 out.done=d?.type||'TIMEOUT';out.doneMs=d?Math.round(d._t-t0):null;const c={};for(const e of s)c[e.type]=(c[e.type]||0)+1;out.types=c;
 const fe=evs.slice(from).filter(e=>/file|diff/.test(e.type));out.fileEvents=fe.slice(0,3).map(e=>[e.type,JSON.stringify(e.data||e.properties).slice(0,200)]);
 out.tools=s.filter(e=>oc?/^session\.tool\.(called|success|failed)$/.test(e.type):e.type==='message.part.updated'&&e.properties.part.type==='tool').map(e=>oc?e.type+' '+JSON.stringify(e.data).slice(0,260):`${e.properties.part.tool}:${e.properties.part.state.status} ${(e.properties.part.state.output||e.properties.part.state.error||'').slice(0,150)}`).slice(-5);
 out.text=oc?s.filter(e=>e.type==='session.text.ended').map(e=>e.data.text).join('|').slice(0,200):s.filter(e=>e.type==='message.part.updated'&&e.properties.part.type==='text').map(e=>e.properties.part.text).pop()?.slice(0,200);
 const er=s.filter(e=>/error|failed|retry/.test(e.type)).slice(0,2);if(er.length)out.errors=er.map(e=>JSON.stringify(e.data||e.properties).slice(0,350));
 console.log(JSON.stringify(out,null,1));
}
await new Promise(r=>setTimeout(r,800));
const rules=['shell','bash'];
const cr=oc?await api('POST','/api/session',{title:'connector-test',location:{directory:dir},model:{providerID:'opencode',id:model},permissions:rules.map(a=>({action:a,resource:'*',effect:'ask'}))}):await api('POST','/session',{title:'connector-test',permission:[{permission:'bash',pattern:'*',action:'ask'}]});
sid=(cr.j.data||cr.j).id;console.log('create',cr.s,sid);if(!sid){console.log(cr.j);process.exit(1)}
const n=tool+'_'+process.pid;
const S={write:()=>turn('write',`Use the write tool to create ${n}.txt containing the word hi. Then reply with only: done`),
 follow:()=>turn('follow','What file name did you just create? Reply with the file name only. Do not use tools.'),
 approve:()=>turn('approve','Run exactly this shell command once: echo hello-connector   Then reply with its output only.',{onAsk:'once'}),
 deny:()=>turn('deny','Run exactly this shell command once: echo hello-denied   If it is refused, do not retry, reply: refused',{onAsk:'reject'}),
 cancel:()=>turn('cancel','Without tools, write a 900 word story about a lighthouse.',{cancelOnText:true}),
 denymsg:()=>turn('denymsg','Run exactly this shell command once: echo hello-denied   Then tell me what happened in one short sentence.',{onAsk:'reject',msg:'Do not run that. Just reply with the word skipped.'}),
 killshell:()=>turn('killshell',`Run exactly this shell command once: sleep ${mark}`,{onAsk:'once',cancelAfterReply:true}),
 after:()=>turn('after','Forget the story. Reply with only: ready')};
for(const s of steps)await S[s]();
ac.abort();raw.end();setTimeout(()=>process.exit(0),200);

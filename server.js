const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const root = path.join(__dirname, 'public');
const realRoot = fs.realpathSync(root);
const state = { orders: [], keys: new Map(), events: [], seq: 0 };
const scenarios = [
 {id:'offline',title:'Offline before send',fault:'client offline',phase:'before commit',lesson:'Queue locally until connectivity returns.'},
 {id:'precommit-timeout',title:'Timeout before commit',fault:'request timeout',phase:'before commit',lesson:'Retry is safe only when the server did not commit.'},
 {id:'postcommit-timeout',title:'Timeout after commit',fault:'response timeout',phase:'after commit',lesson:'A lost response makes blind retries ambiguous.'},
 {id:'http503-before',title:'503 before commit',fault:'HTTP 503',phase:'before commit',lesson:'Transient service failures need durable retry state.'},
 {id:'http503-after',title:'503 after commit',fault:'HTTP 503',phase:'after commit',lesson:'HTTP failure does not prove that no write committed.'},
 {id:'conflict',title:'Business conflict',fault:'HTTP 409',phase:'server reject',lesson:'Idempotency does not resolve business conflicts.'},
 {id:'double-replay',title:'Double replay',fault:'two retries',phase:'after commit',lesson:'Deduplication key must survive replay and scope the mutation.'},
 {id:'reload-recovery',title:'Reload recovery',fault:'page reload',phase:'before send',lesson:'IndexedDB outbox survives reload; memory-only queues do not.'}
];
const json=(res,status,obj)=>{res.writeHead(status,{'content-type':'application/json','access-control-allow-origin':'*'});res.end(JSON.stringify(obj));};
function log(type, details={}) { state.events.push({n:++state.seq,at:new Date().toISOString(),type,...details}); if(state.events.length>200)state.events.shift(); }
function clear(){state.orders=[];state.keys.clear();state.events=[];state.seq=0;}
function isWithinRoot(rootPath, candidatePath) {
 const relative = path.relative(path.resolve(rootPath), path.resolve(candidatePath));
 return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}
function resolveStaticPath(rootPath, requestPath) {
 let decoded;
 try { decoded = decodeURIComponent(requestPath); } catch { return null; }
 const relativeRequest = decoded.replace(/^[/\\]+/, '') || 'index.html';
 const candidate = path.resolve(rootPath, relativeRequest);
 return isWithinRoot(rootPath, candidate) ? candidate : null;
}
function commit(body, robust){
 const key=body.idempotencyKey;
 if(body.conflict){log('reject',{client:body.client,scenario:body.scenario,status:409});return {status:409,body:{error:'stock_conflict'}};}
 if(robust && key && state.keys.has(key)){const found=state.keys.get(key);log('dedupe',{client:body.client,key,orderId:found.id});return {status:200,body:{...found,duplicate:true}};}
 const order={id:`ord-${state.orders.length+1}`,client:body.client,scenario:body.scenario,key:key||null,amount:body.amount||24.50,createdAt:new Date().toISOString()};
 state.orders.push(order); if(robust&&key) state.keys.set(key,order); log('commit',{client:body.client,scenario:body.scenario,orderId:order.id,key:key||null});return {status:200,body:order};
}
async function route(req,res){
 const u=new URL(req.url,'http://local'); if(req.method==='OPTIONS'){res.writeHead(204,{'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'content-type,idempotency-key'});return res.end();}
 if(u.pathname==='/api/state')return json(res,200,{orders:state.orders,events:state.events,scenarios,health:'local'});
 if(u.pathname==='/api/reset'&&req.method==='POST'){clear();return json(res,200,{ok:true});}
 if(u.pathname==='/api/order'&&req.method==='POST'){
   let raw='';for await(const c of req)raw+=c;let b;try{b=JSON.parse(raw)}catch{return json(res,400,{error:'invalid_json'});}
   const robust=b.client==='resilient';const scenario=scenarios.find(x=>x.id===b.scenario); if(!scenario)return json(res,400,{error:'unknown_scenario'});
   const idempotencyKey=robust?(b.idempotencyKey||crypto.randomUUID()):null;b.idempotencyKey=idempotencyKey;
   const pre=['precommit-timeout','http503-before'];
   if(pre.includes(b.scenario)&&b.replayIndex===0){log('fault',{client:b.client,scenario:b.scenario,phase:'before_commit'});return json(res,b.scenario.startsWith('http')?503:504,{error:'injected_fault',committed:false});}
   const result=commit(b,robust);
   if(['postcommit-timeout','http503-after'].includes(b.scenario)&&b.replayIndex===0){log('fault',{client:b.client,scenario:b.scenario,phase:'after_commit'});return json(res,b.scenario==='http503-after'?503:504,{error:'injected_fault',committed:'unknown'});}
   if(b.scenario==='double-replay'&&b.replayIndex===0)return json(res,504,{error:'injected_fault',committed:'unknown'});
   return json(res,result.status,result.body);
 }
 if(u.pathname.startsWith('/')){
   const f=resolveStaticPath(root,u.pathname);if(!f)return json(res,403,{error:'forbidden'});
   fs.realpath(f,(e,real)=>{
     if(e)return json(res,404,{error:'not_found'});
     if(!isWithinRoot(realRoot,real))return json(res,403,{error:'forbidden'});
     fs.readFile(real,(readErr,d)=>{if(readErr)return json(res,404,{error:'not_found'});res.writeHead(200,{'content-type':f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':f.endsWith('.png')?'image/png':'text/html','cache-control':'no-store'});res.end(d);});
   });return;
 }
 json(res,404,{error:'not_found'});
}
const server=http.createServer((req,res)=>route(req,res).catch(e=>{console.error(e);json(res,500,{error:'internal'});}));
if(require.main===module)server.listen(PORT,HOST,()=>console.log(`SyncProof listening on http://${HOST}:${PORT}`));
module.exports={isWithinRoot,resolveStaticPath};

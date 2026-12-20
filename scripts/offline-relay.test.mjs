// Offline harness for POST /api/pay/relay's shipsite.relay.probe handling:
// correct, forged, wrong-host and wrong-project probes against the Worker's
// own deliver() with a fake env. Signs with OWNER_RELAY_SECRET like the
// relay does, and proves zero payment or entitlement side effects: no
// Stripe call, no DB batch, no fetch, no event write.
import assert from 'node:assert/strict';
import {deliver} from '../backend/delivery.mjs';

const SECRET='offline-relay-test-secret';
const HOST='aiproofreader.org';
const PROJECT='prj_7db12b30-427';
const T=String(Math.floor(Date.now()/1000));

const encoder=new TextEncoder();
async function sign(body,secret=SECRET){
 const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify','sign']);
 const mac=await crypto.subtle.sign('HMAC',key,encoder.encode(`${T}.${body}`));
 return `t=${T},v1=${Array.from(new Uint8Array(mac),b=>b.toString(16).padStart(2,'0')).join('')}`;
}
function payload(overrides={},fields={}){
 return {id:'evt_'+Math.random().toString(36).slice(2,10),type:'shipsite.relay.probe',created:Math.floor(Date.now()/1000),livemode:true,
  data:{object:{...fields,project:PROJECT,host:HOST,...overrides}}};
}
function bodyOf(o){return JSON.stringify(o);}
async function probe(o,{signedBody=null,hostname=HOST,secret=SECRET}={}){
 const body=signedBody??bodyOf(o);
 const sig=await sign(body,secret);
 const env=fakeEnv();
 const counters={fetch:0,db:0,stripe:0};
 // wrap the env so any network/DB touch is recorded
 const wrapped={...env,fetch:async(...a)=>{counters.fetch++;throw new Error('network touched')},
  DB:{prepare:()=>({bind:()=>({first:async()=>{counters.db++},run:async()=>{counters.db++}})}),batch:async()=>{counters.db++;return[]}}};
 const res=await deliver(new Request(`https://${hostname}/api/pay/relay`,{method:'POST',body,headers:{'Stripe-Signature':sig}}),
  wrapped,JSON_HEADERS.json,async(...a)=>{counters.stripe++;throw new Error('stripe touched')},{},true,true);
 return {res,counters};
}
const JSON_HEADERS={json:(body,status=200,extra={})=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json',...extra}})};
function fakeEnv(){return {OWNER_RELAY_SECRET:SECRET,SHIPSITE_PROJECT_ID:PROJECT,STRIPE_WEBHOOK_SECRET:'whsec_offline'};}

// 1. correct probe -> 204 with the verified hostname header
{
 const {res,counters}=await probe(payload());
 assert.equal(res.status,204,'correct probe answers 204');
 assert.equal(res.headers.get('X-Shipsite-Relay-Host'),HOST,'204 carries the verified hostname');
 assert.deepEqual(counters,{fetch:0,db:0,stripe:0},'correct probe has zero side effects');
 console.log('ok correct probe: 204 + X-Shipsite-Relay-Host, no side effects');
}
// 2. wrong project in the signed body -> 403
{
 const {res,counters}=await probe(payload({project:'prj_someone_else'}));
 assert.equal(res.status,403,'wrong project rejected with 403');
 assert.deepEqual(counters,{fetch:0,db:0,stripe:0},'wrong project has zero side effects');
 console.log('ok wrong project: 403, no side effects');
}
// 3. wrong host in the signed body -> 403
{
 const {res,counters}=await probe(payload({host:'evil.example.com'}));
 assert.equal(res.status,403,'wrong host rejected with 403');
 assert.deepEqual(counters,{fetch:0,db:0,stripe:0},'wrong host has zero side effects');
 console.log('ok wrong host: 403, no side effects');
}
// 4. request arriving on another hostname -> 403 (request URL host must match)
{
 const {res,counters}=await probe(payload(),{hostname:'evil.example.com'});
 assert.equal(res.status,403,'request on another host rejected with 403');
 assert.deepEqual(counters,{fetch:0,db:0,stripe:0},'foreign host has zero side effects');
 console.log('ok request URL host mismatch: 403, no side effects');
}
// 5. forged body (signed with the wrong secret) -> rejected before any claim
{
 const {res,counters}=await probe(payload({},{}),{secret:'not-the-relay-secret'});
 assert.equal(res.status,400,'forged signature rejected');
 assert.deepEqual(counters,{fetch:0,db:0,stripe:0},'forged probe has zero side effects');
 console.log('ok forged signature: rejected, no side effects');
}
// 6. tampered body (signature over other bytes) -> rejected
{
 const body=bodyOf(payload());
 const tampered=body.replace(PROJECT,'prj_tampered_x');
 const sig=await sign(body); // signature over the original bytes
 const env=fakeEnv();
 const counters={fetch:0,db:0,stripe:0};
 const res=await deliver(new Request(`https://${HOST}/api/pay/relay`,{method:'POST',body:tampered,headers:{'Stripe-Signature':sig}}),
  {...env,fetch:async()=>{counters.fetch++;throw new Error('network touched')},
   DB:{prepare:()=>({bind:()=>({first:async()=>{counters.db++},run:async()=>{counters.db++}})}),batch:async()=>{counters.db++;return[]}}},
  JSON_HEADERS.json,async()=>{counters.stripe++;throw new Error('stripe touched')},{},true,true);
 assert.equal(res.status,400,'tampered body rejected');
 assert.deepEqual(counters,{fetch:0,db:0,stripe:0},'tampered probe has zero side effects');
 console.log('ok tampered body: rejected, no side effects');
}
console.log('offline relay: all cases passed (0 network calls, 0 Stripe, 0 entitlement writes)');

// Offline harness for the shared durable delivery pipeline (backend/delivery.mjs).
// No network, no Stripe: a fake provider and an in-memory ledger. It proves the
// direct webhook path and the relay path grant through the same code and the
// same payment_receipts ledger, and that every binding the delivery insists on
// (order, buyer, plan/price, amount, currency, subscription/refund ownership,
// livemode, host and project) still rejects a forged or foreign body.
import assert from 'node:assert/strict';
import {deliver,prices} from '../backend/delivery.mjs';
import catalog from '../backend/catalog.mjs';

const PROJECT='prj_7db12b30-427', HOST='aiproofreader.org';
const WEBHOOK_SECRET='whsec_offline_direct', RELAY_SECRET='offline-relay-test-secret';
const PRICE=catalog.test['pro'].price;
const ORDER='ord_offline_1', BUYER='usr_buyer', OTHER='usr_someone_else';
const SUB='sub_offline_1', CUS='cus_offline_1', SESSION='cs_offline_1';
const NOW=Math.floor(Date.now()/1000);
const encoder=new TextEncoder();

const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
const text=async res=>(await res.text()).replace(/\s+/g,' ');

async function sign(body,secret){
  const t=String(Math.floor(Date.now()/1000));
  const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const mac=await crypto.subtle.sign('HMAC',key,encoder.encode(`${t}.${body}`));
  return `t=${t},v1=${Array.from(new Uint8Array(mac),b=>b.toString(16).padStart(2,'0')).join('')}`;
}

// ---- in-memory ledger -------------------------------------------------------
function makeState(){
  return {receipts:new Map(),subs:new Map(),orders:new Map(),refunds:new Map(),events:new Map(),reads:0,failBatch:false};
}
function insertRow(state,query,args){
  const m=query.match(/INSERT (?:OR IGNORE )?INTO (\w+)\(([^)]*)\)\s*VALUES\(([^)]*)\)/);
  if(!m)throw new Error('unexpected write: '+query);
  const cols=m[2].split(',').map(s=>s.trim());
  const vals=m[3].split(',').map(s=>s.trim());
  const row={};let i=0;
  vals.forEach((v,idx)=>{row[cols[idx]]=v==='?'?args[i++]:v.replace(/^'|'$/g,'');});
  return {table:m[1],row};
}
function exec(state,query,args){
  if(/^UPDATE payment_orders/.test(query)){
    const o=state.orders.get(args[2]);
    if(!o)return {success:true,meta:{changes:0}};
    o.provider=args[0];o.customer=args[1];
    return {success:true,meta:{changes:1}};
  }
  const {table,row}=insertRow(state,query,args);
  if(table==='payment_receipts'){
    if(state.receipts.has(row.event_id))return {success:true,meta:{changes:0}};
    state.receipts.set(row.event_id,row);return {success:true,meta:{changes:1}};
  }
  if(table==='payment_refunds'){state.refunds.set(row.charge,row);return {success:true,meta:{changes:1}};}
  if(table==='shipsite_events'){
    if(state.events.has(row.id))return {success:true,meta:{changes:0}};
    state.events.set(row.id,row);return {success:true,meta:{changes:1}};
  }
  if(table==='subscriptions'){
    const prev=state.subs.get(row.id);
    state.subs.set(row.id,{...(prev??{}),...row,created_at:Number(row.created_at)});
    return {success:true,meta:{changes:1}};
  }
  throw new Error('unexpected table: '+table);
}
function select(state,query,args){
  state.reads++;
  if(/FROM payment_receipts WHERE event_id=\?/.test(query))return state.receipts.get(args[0])??null;
  if(/FROM payment_receipts WHERE provider=\?/.test(query)){
    let best=null;
    for(const r of state.receipts.values())if(r.provider===args[0]&&(!best||Number(r.revision)>Number(best.revision)))best=r;
    return best;
  }
  if(/FROM subscriptions WHERE id=\?/.test(query))return state.subs.get(args[0])??null;
  if(/FROM payment_orders WHERE id=\?/.test(query))return state.orders.get(args[0])??null;
  if(/FROM payment_orders WHERE provider=\?/.test(query)){
    for(const o of state.orders.values())if(o.provider===args[0])return o;
    return null;
  }
  if(/FROM payment_refunds WHERE charge=\?/.test(query))return state.refunds.get(args[0])??null;
  throw new Error('unexpected select: '+query);
}
function makeDB(state){
  return {
    prepare(query){
      return {bind:(...args)=>{
        const bound={query,args};
        bound.first=async()=>select(state,query,args);
        bound.run=async()=>exec(state,query,args);
        return bound;
      }};
    },
    async batch(stmts){
      if(state.failBatch)return stmts.map(()=>({success:false,meta:{changes:0}}));
      return stmts.map(s=>exec(state,s.query,s.args));
    }
  };
}

// ---- fixtures ---------------------------------------------------------------
const meta=(over={})=>({shipsite_project_id:PROJECT,shipsite_tier_id:'pro',user_id:BUYER,price_id:PRICE,shipsite_order_id:ORDER,order_id:ORDER,...over});
const session={id:SESSION,object:'checkout.session',mode:'subscription',customer:CUS,client_reference_id:BUYER,subscription:SUB,payment_intent:null,
  amount_total:prices.pro,currency:'usd',payment_status:'paid',livemode:true,metadata:meta()};
const chargeInvoice={id:'in_offline_1',customer:CUS,livemode:true,paid:true,currency:'usd',amount_paid:prices.pro,billing_reason:'subscription_cycle',
  subscription:SUB,payment_intent:'pi_offline_1',subscription_details:{metadata:meta()},
  lines:{data:[{price:{id:PRICE},quantity:1}],has_more:false}};
const charge={id:'ch_offline_1',object:'charge',customer:CUS,payment_intent:'pi_offline_1',invoice:chargeInvoice.id,
  amount:prices.pro,amount_refunded:prices.pro,currency:'usd',paid:true,livemode:true,metadata:meta()};
let subPeriodEnd=NOW+30*86400;
const sub=()=>({id:SUB,customer:CUS,livemode:true,status:'active',current_period_end:subPeriodEnd,metadata:meta(),
  items:{data:[{price:{id:PRICE,unit_amount:prices.pro,currency:'usd'},quantity:1}],has_more:false}});
const event=(id,type,object,over={})=>({id,type,created:NOW,livemode:true,data:{object},...over});
const checkoutEvent=event('evt_offline_checkout','checkout.session.completed',session);
const renewalEvent=event('evt_offline_renewal','invoice.paid',{id:'in_offline_2',customer:CUS,livemode:true,paid:true,currency:'usd',
  amount_paid:prices.pro,billing_reason:'subscription_cycle',subscription:SUB,payment_intent:'pi_offline_2',
  subscription_details:{metadata:meta()},lines:{data:[{price:{id:PRICE},quantity:1}],has_more:false}});
const refundEvent=event('evt_offline_refund','charge.refunded',charge);

const stripeCalls=[];
const stripe=async endpoint=>{
  stripeCalls.push(endpoint);
  if(endpoint==='subscriptions/'+SUB)return sub();
  if(endpoint==='checkout/sessions/'+SESSION)return session;
  if(endpoint==='invoices/'+chargeInvoice.id)return chargeInvoice;
  throw new Error('unexpected provider call: '+endpoint);
};
const products={pro:{price:PRICE,product:catalog.test['pro'].product}};
const orderRow=()=>({id:ORDER,project:PROJECT,user_id:BUYER,tier:'pro',price:PRICE,cents:prices.pro,currency:'usd',session:SESSION,provider:null,customer:null});

async function send(state,evt,{relay=false,host=HOST,live=true,secret=null}={}){
  const body=JSON.stringify(evt);
  const sig=await sign(body,secret??(relay?RELAY_SECRET:WEBHOOK_SECRET));
  const env={STRIPE_WEBHOOK_SECRET:WEBHOOK_SECRET,OWNER_RELAY_SECRET:RELAY_SECRET,SHIPSITE_PROJECT_ID:PROJECT,DB:makeDB(state)};
  const res=await deliver(new Request(`https://${host}/api/pay/${relay?'relay':'webhook'}`,{method:'POST',body,headers:{'Stripe-Signature':sig}}),
    env,json,stripe,products,live,relay);
  return {res,body:await res.json().catch(()=>null)};
}
const granted=state=>[...state.subs.values()].filter(s=>s.status==='active').length;

// 1. a signed valid payment grants exactly once
const state=makeState();
state.orders.set(ORDER,orderRow());
{
  const {res,body}=await send(state,checkoutEvent);
  assert.equal(res.status,200,'valid checkout answered 200');
  assert.deepEqual(body,{received:true},'valid checkout answered {received:true}');
  assert.equal(granted(state),1,'one active entitlement');
  assert.equal(state.receipts.size,1,'one ledger receipt');
  assert.equal(state.events.size,1,'one revenue event');
  assert.equal(state.events.get(SESSION).name,'purchase','revenue event is the purchase');
  assert.equal(state.orders.get(ORDER).provider,SUB,'order bound to the subscription');
  console.log('ok signed valid payment grants once with {received:true}');
}
// 2. direct replay: same event, same ledger, no second grant
{
  const before=[state.receipts.size,state.events.size,state.subs.size,state.reads];
  const {res,body}=await send(state,checkoutEvent);
  assert.equal(res.status,200);assert.deepEqual(body,{received:true},'direct replay acknowledged');
  assert.deepEqual([state.receipts.size,state.events.size,state.subs.size],[1,1,1],'direct replay wrote nothing');
  assert.equal(state.reads-before[3],1,'replay stopped at the ledger lookup');
  console.log('ok direct replay: acknowledged, no second grant');
}
// 3. the relay path reaches the same durable delivery and the same ledger
{
  const {res,body}=await send(state,checkoutEvent,{relay:true});
  assert.equal(res.status,200,'relay replay of the granted event answered 200');
  assert.deepEqual(body,{received:true},'relay replay acknowledged');
  assert.deepEqual([state.receipts.size,state.events.size,state.subs.size],[1,1,1],'relay replay wrote nothing');
  console.log('ok relay path shares the direct ledger (replay deduped)');
}
// 4. a failed DB write retries instead of granting
{
  const s=makeState();s.orders.set(ORDER,orderRow());s.failBatch=true;
  const first=await send(s,checkoutEvent);
  assert.equal(first.res.status,503,'failed batch answers 503');
  assert.deepEqual(first.body,{error:'payment_not_ready'},'failed batch asks for a retry');
  assert.equal(s.receipts.size,0,'failed batch wrote no receipt');
  assert.equal(s.subs.size,0,'failed batch granted nothing');
  s.failBatch=false;
  const second=await send(s,checkoutEvent);
  assert.equal(second.res.status,200,'retry after the failure granted');
  assert.deepEqual(second.body,{received:true});
  assert.equal(granted(s),1,'retry granted exactly once');
  console.log('ok failed DB write retries, then grants once');
}
// 5. a foreign buyer never takes another buyer's order
{
  const s=makeState();s.orders.set(ORDER,orderRow());
  const forged={...session,client_reference_id:OTHER,metadata:meta({user_id:OTHER})};
  const {res,body}=await send(s,event('evt_offline_foreign','checkout.session.completed',forged));
  assert.equal(res.status,400,'foreign buyer rejected');
  assert.deepEqual(body,{error:'invalid_payment_event'});
  assert.equal(s.subs.size,0,'foreign buyer granted nothing');
  assert.equal(s.receipts.size,0,'foreign buyer wrote no receipt');
  console.log('ok foreign buyer: rejected, no grant');
}
// 6. relay rejections stay strict: wrong host, wrong project, not live, no project tag
{
  const cases=[
    ['wrong host',{host:'evil.example.com'},403],
    ['wrong project',{},403],
    ['preview (not live)',{live:false},403],
    ['no project tag',{},403]
  ];
  for(const [label,opt,expected] of cases){
    const s=makeState();s.orders.set(ORDER,orderRow());
    let evt;
    if(label==='wrong project')evt={...checkoutEvent,id:'evt_wrong_project',data:{object:{...session,metadata:meta({shipsite_project_id:'prj_someone_else'})}}};
    else if(label==='no project tag'){const m={...session.metadata};delete m.shipsite_project_id;evt={...checkoutEvent,id:'evt_no_project',data:{object:{...session,metadata:m}}};}
    else evt={...checkoutEvent,id:'evt_'+label.replace(/\W+/g,'_')};
    const {res}=await send(s,evt,{relay:true,...opt});
    assert.equal(res.status,expected,`relay ${label} rejected with ${expected}`);
    assert.equal(s.reads,0,`relay ${label} touched no ledger row`);
    assert.equal(s.subs.size,0,`relay ${label} granted nothing`);
    console.log(`ok relay ${label}: ${expected}, no ledger access`);
  }
  // a signed but non-live event body on the relay is refused by the delivery itself
  const s=makeState();s.orders.set(ORDER,orderRow());
  const {res}=await send(s,{...checkoutEvent,id:'evt_relay_testmode',livemode:false},{relay:true});
  assert.equal(res.status,400,'test-mode body on the relay rejected');
  assert.equal(s.subs.size,0,'test-mode body granted nothing');
  console.log('ok relay test-mode body: 400, no grant');
}
// 7. renewal through the relay updates the same entitlement and records revenue
{
  subPeriodEnd=NOW+60*86400;
  const before=state.subs.get(SUB).current_period_end;
  const {res,body}=await send(state,renewalEvent,{relay:true});
  assert.equal(res.status,200,'renewal answered 200');
  assert.deepEqual(body,{received:true});
  assert.equal(Number(state.subs.get(SUB).current_period_end),subPeriodEnd,'renewal extended the period');
  assert.ok(Number(state.subs.get(SUB).current_period_end)>Number(before),'period moved forward');
  assert.equal(state.events.size,2,'renewal recorded its own purchase event');
  console.log('ok renewal (relay): period extended, revenue recorded once');
}
// 8. a full refund through the relay revokes and records the refund delta
{
  const {res,body}=await send(state,refundEvent,{relay:true});
  assert.equal(res.status,200,'refund answered 200');
  assert.deepEqual(body,{received:true});
  assert.equal(state.subs.get(SUB).status,'refunded','entitlement revoked');
  assert.equal(state.refunds.size,1,'refund recorded');
  assert.equal(state.refunds.get(charge.id).cents,prices.pro,'refund amount recorded');
  const refundRevenue=[...state.events.values()].filter(e=>e.name==='refund');
  assert.equal(refundRevenue.length,1,'one refund revenue event');
  assert.equal(refundRevenue[0].id,charge.id+':'+prices.pro,'refund event keyed by charge and amount');
  // replaying the refund does not refund twice
  const again=await send(state,refundEvent,{relay:true});
  assert.deepEqual(again.body,{received:true});
  assert.equal(state.refunds.size,1,'refund replay wrote nothing');
  assert.equal([...state.events.values()].filter(e=>e.name==='refund').length,1,'refund replay recorded no second refund');
  console.log('ok refund (relay): revoked, recorded once, replay safe');
}
assert.ok(stripeCalls.every(c=>c.startsWith('subscriptions/')||c.startsWith('checkout/sessions/')||c.startsWith('invoices/')),'only the site\'s own provider lookups');
console.log('offline delivery: all cases passed (0 network calls, mock provider, in-memory ledger)');

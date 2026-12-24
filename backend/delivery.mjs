export const prices = { pro:995, 'pro-annual':9950, 'thesis-pass':1495 };

// Stripe reads the invoice's subscription and metadata from the API version
// pinned into the Stripe-Version header: basil (2025-03-31) moved them to
// invoice.parent.*. The webhook relay's body is verified against whatever
// version the account serves events at, so read both shapes. (The basil
// changelog documents the move: docs.stripe.com/changelog/basil/2025-03-31.)
const subDetails = invoice => invoice?.parent?.subscription_details ?? invoice?.subscription_details;
const invoiceSub = invoice => invoice?.parent?.subscription_details?.subscription ?? invoice?.subscription;
import catalog from './catalog.mjs';
const encoder = new TextEncoder();
const validId = (v,prefix) => typeof v==='string' && v.startsWith(prefix+'_') && /^[A-Za-z0-9_]+$/.test(v) && v.length>prefix.length+1;
const positive = n => Number.isSafeInteger(n) && n>0;

async function authentic(header,bytes,secret){
  const parts=header.split(',').map(p=>p.trim());
  const times=parts.filter(p=>p.startsWith('t='));
  const t=times[0]?.slice(2);
  if(!secret || times.length!==1 || !/^\d+$/.test(t) || Math.abs(Math.floor(Date.now()/1000)-Number(t))>300)return false;
  const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  const signed=new Uint8Array(t.length+1+bytes.length);
  signed.set(encoder.encode(t+'.'));
  signed.set(bytes,t.length+1);
  for(const part of parts){
    if(!/^v1=[a-f0-9]{64}$/i.test(part))continue;
    const mac=Uint8Array.from(part.slice(3).match(/../g),x=>parseInt(x,16));
    if(await crypto.subtle.verify('HMAC',key,mac,signed))return true;
  }
  return false;
}

// A signed body may claim any project or host; only these are the ones the
// relay verifies. Wrong values are a forged body, not a bad event: 403.
const relayForbidden=()=>new Response(JSON.stringify({error:'forbidden'}),{status:403,headers:{'content-type':'application/json'}});
const relayHost='aiproofreader.org';

// Direct webhook delivery: verify STRIPE_WEBHOOK_SECRET, then hand the verified
// event to the shared fulfiller. (Relayed events are verified by the mounted
// auth/relay modules and share the same fulfiller.)
export async function deliver(request,env,json,stripe,products,live,relay){
  const secret=relay?env.OWNER_RELAY_SECRET:env.STRIPE_WEBHOOK_SECRET;
  if(relay&&!secret)return json({error:'relay_not_configured'},503);
  const bytes=new Uint8Array(await request.arrayBuffer());
  if(!await authentic(request.headers.get('Stripe-Signature')||'',bytes,secret))return json({error:'invalid_signature'},400);
  let e;
  try{e=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{return json({error:'invalid_payment_event'},400)}
  const project=env.SHIPSITE_PROJECT_ID, host=new URL(request.url).host;
  if(!e || !project) return relay ? relayForbidden() : json({error:'invalid_payment_event'},400);
  const o=e.data?.object;
  if(relay && e.type==='shipsite.relay.probe'){
    // Never act on the body's claim: the configured project and the verified
    // hostname are the authority, and the request must arrive on that host.
    if(!live || host!==relayHost || host!==new URL(request.url).hostname) return relayForbidden();
    const p=o??e.data??e;
    const claimed=p.shipsite_project_id??p.project_id??p.projectId??p.project;
    if(claimed!==project) return relayForbidden();
    if(p.host!==relayHost) return relayForbidden();
    return new Response(null,{status:204,headers:{'X-Shipsite-Relay-Host':relayHost}});
  }
  if(relay){
    // A real relayed event continues only when it is live, arrives on this
    // site's own production host and is tagged for this exact project. Any
    // other body is foreign or forged: 403 before a single ledger read.
    if(!live || host!==relayHost) return relayForbidden();
    const claims=[e.shipsite_project_id,e.metadata?.shipsite_project_id,o?.shipsite_project_id,o?.project_id,o?.projectId,o?.project,o?.metadata?.shipsite_project_id,o?.subscription_details?.metadata?.shipsite_project_id].filter(v=>v!=null);
    if(!claims.length || claims.some(v=>v!==project)) return relayForbidden();
  }
  const ok=await fulfillStripeEvent(e,env);
  return ok ? json({received:true}) : json({error:'invalid_payment_event'},400);
}

// Shared fulfillment for a VERIFIED Stripe event: one order, buyer, plan,
// price, currency, amount, livemode, refund, subscription and entitlement
// rule set, deduped by Stripe event id on the payment_receipts ledger across
// the direct webhook and the mounted relay alike. Resolves true only after
// the DB batch commits; throws {code:'invalid'|'retry'} on failure.
export async function fulfillStripeEvent(e,env){
  const invalid=()=>{throw Object.assign(new Error('invalid_payment_event'),{code:'invalid'})};
  const retry=()=>{throw Object.assign(new Error('payment_not_ready'),{code:'retry'})};
  const live=env.SHIPSITE_ENVIRONMENT==='production';
  const key=live?env.PAYMENT_SECRET_KEY:env.PAYMENT_TEST_SECRET_KEY;
  const products=live?catalog.live:catalog.test;
  const stripe=async endpoint=>{
    // Read through the GA API version whose event shapes Stripe serves to the
    // account's webhooks; the pinned-version shape of the same fields is also
    // handled below (subscription_details/metadata on invoice and subscription).
    const res=await fetch(`https://api.stripe.com/v1/${endpoint}`,{headers:{Authorization:`Bearer ${key}`,'Stripe-Version':'2025-03-31.basil'}});
    if(!res.ok)retry();
    return res.json();
  };
  const project=env.SHIPSITE_PROJECT_ID;
  const o=e.data?.object;
  if(!validId(e.id,'evt') || !positive(e.created) || e.livemode!==live || !o || (o.livemode!=null && o.livemode!==live))return invalid();
  const checkout=['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(e.type);
  const lifecycle=['customer.subscription.created','customer.subscription.updated','customer.subscription.deleted'].includes(e.type);
  const renewal=e.type==='invoice.paid'; // "A subscription invoice was paid"
  // An invoice was marked paid; only a subscription cycle is a renewal.
  const chargeEvent=e.type==='charge.refunded';
  const refund=['refund.created','refund.updated'].includes(e.type);
  if(!checkout&&!lifecycle&&!renewal&&!chargeEvent&&!refund)return invalid();
  const sql=(query,...args)=>env.DB.prepare(query).bind(...args);
  const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(JSON.stringify([project,e.type,e.created,o]))))).join('.');
  const prior=await sql('SELECT fingerprint FROM payment_receipts WHERE event_id=?',e.id).first();
  if(prior)return prior.fingerprint===fingerprint;

  // Refund objects have no customer or line items. Follow their immutable
  // charge/invoice links, never the email or free-form refund metadata.
  let charge, invoice=renewal?o:null;
  if(refund){
    if(!validId(o.id,'re')||!validId(o.charge,'ch')||!positive(o.amount)||o.currency!=='usd')return invalid();
    if(o.status!=='succeeded')return retry();
    charge=await stripe('charges/'+o.charge);
    if(charge.id!==o.charge||charge.livemode!==live||charge.payment_intent!==o.payment_intent||o.amount>charge.amount_refunded)return invalid();
  }else if(chargeEvent)charge=o;
  if(charge){
    if(!validId(charge.id,'ch')||!validId(charge.payment_intent,'pi')||!positive(charge.amount_refunded)||charge.amount_refunded>charge.amount||charge.currency!=='usd'||charge.paid!==true)return invalid();
    if(charge.invoice){
      if(!validId(charge.invoice,'in'))return invalid();
      invoice=await stripe('invoices/'+charge.invoice);
      if(invoice.id!==charge.invoice||invoice.livemode!==live||invoice.payment_intent!==charge.payment_intent||invoice.customer!==charge.customer||invoice.amount_paid!==charge.amount)return invalid();
    }
  }
  const customer=(charge||o).customer;
  const provider=lifecycle?o.id:invoice?invoiceSub(invoice):charge?charge.payment_intent:o.subscription||o.payment_intent;
  const pass=validId(provider,'pi');
  if(!validId(customer,'cus') || !(pass||validId(provider,'sub')) || (pass&&(invoice||lifecycle)))return invalid();
  // Read revision before dependent state: any concurrent delivery invalidates
  // this whole snapshot via the unique constraint, including refund deltas.
  const last=await sql('SELECT revision,state_time FROM payment_receipts WHERE provider=? ORDER BY revision DESC LIMIT 1',provider).first();
  const existing=await sql('SELECT * FROM subscriptions WHERE id=?',provider).first();
  const meta=invoice?.subscription_details?.metadata??charge?.metadata??o.metadata;
  const orderId=meta?.shipsite_order_id??meta?.order_id;
  const order=orderId?await sql('SELECT * FROM payment_orders WHERE id=?',orderId).first():await sql('SELECT * FROM payment_orders WHERE provider=?',provider).first();
  if(orderId&&!order)return invalid();
  if(!order&&!existing)return (charge||renewal)?retry():invalid();
  const tier=order?.tier??existing.tier_id, buyer=order?.user_id??existing.user_id;
  if(!Object.hasOwn(products,tier)||!buyer||pass!==(tier==='thesis-pass'))return invalid();
  const price=products[tier].price;
  if(order&&(order.project!==project||order.price!==price||order.currency!=='usd'||(order.provider&&order.provider!==provider)||(order.customer&&order.customer!==customer)))return invalid();
  if(existing&&(existing.provider_customer_id!==customer||existing.user_id!==buyer||existing.tier_id!==tier||existing.provider_subscription_id!==(pass?null:provider)))return invalid();
  const expected={shipsite_project_id:project,shipsite_tier_id:tier,user_id:buyer,price_id:price,shipsite_order_id:order?.id,order_id:order?.id};
  const matches=m=>Object.entries(expected).every(([k,v])=>m?.[k]===undefined||m[k]===v);
  const tagged=m=>matches(m)&&m?.shipsite_project_id===project&&m.user_id===buyer&&m.shipsite_tier_id===tier;
  if((o.currency!=null&&o.currency!=='usd')||(o.customer!=null&&o.customer!==customer))return invalid();
  if(!matches(o.metadata)||!matches(charge?.metadata)||!matches(meta))return invalid();
  if((checkout||lifecycle)&&!tagged(o.metadata))return invalid();
  if(order&&(checkout||lifecycle)&&orderId!==order.id)return invalid();
  if(!order&&!tagged(meta))return invalid(); // pre-migration subscriptions only
  const initial=order?.cents??prices[tier];
  const lineOK=list=>list?.data?.length===1&&!list.has_more&&list.data[0].price?.id===price&&list.data[0].quantity===1;
  if(invoice){
    const cycle=invoice.billing_reason==='subscription_cycle';
    if(!validId(invoice.id,'in')||!invoice.paid||invoice.currency!=='usd'||!lineOK(invoice.lines)||invoice.amount_paid!==(cycle?prices[tier]:initial)||(!cycle&&invoice.billing_reason!=='subscription_create'))return invalid();
  }
  if(charge&&!invoice&&charge.amount!==initial)return invalid();
  if(checkout&&!order)return invalid();
  // A subscription or refund can arrive before the completion notification.
  // Bind only through the session created locally, not an arbitrary tagged sub.
  let session=checkout?o:null;
  if(order&&!checkout&&(!order.provider||!existing)){
    session=await stripe('checkout/sessions/'+order.session);
    if(session.livemode!==live)return invalid();
    if(!session.customer||!(session.subscription||session.payment_intent))return retry();
  }
  if(session){
    if(session.id!==order.session||session.customer!==customer||session.client_reference_id!==buyer||session.mode!==(pass?'payment':'subscription')||
       (pass?session.payment_intent:session.subscription)!==provider||session.amount_total!==initial||session.currency!=='usd'||!tagged(session.metadata)||
       session.metadata.shipsite_order_id!==order.id||session.metadata.price_id!==price||(session.line_items&&!lineOK(session.line_items)))return invalid();
    if(checkout&&session.payment_status!=='paid')return retry();
  }
  const writes=[];
  if(order&&!order.provider)writes.push(sql('UPDATE payment_orders SET provider=CASE WHEN provider IS NULL THEN ? ELSE provider END, customer=?, project=CASE WHEN provider IS NULL THEN project ELSE NULL END WHERE id=?',provider,customer,order.id));
  let time=last?.state_time??0, status=existing?.status, end=existing?.current_period_end;
  if(charge){
    const previous=await sql('SELECT * FROM payment_refunds WHERE charge=?',charge.id).first();
    if(previous&&previous.provider!==provider)return invalid();
    const delta=charge.amount_refunded-(previous?.cents??0);
    if(delta>0){
      writes.push(sql('INSERT INTO payment_refunds(charge,provider,cents) VALUES(?,?,?) ON CONFLICT(charge) DO UPDATE SET cents=excluded.cents',charge.id,provider,charge.amount_refunded));
      revenue('refund',charge.id+':'+charge.amount_refunded,delta);
    }
    if(charge.amount_refunded===charge.amount)status='refunded';
  }else{
    if(checkout)revenue('purchase',o.id,initial);
    if(renewal&&invoice.billing_reason==='subscription_cycle')revenue('purchase',invoice.id,invoice.amount_paid);
    let next='active', until;
    if(pass){
      if(!positive(o.created))return invalid();
      until=o.created+31*86400;
    }else{
      const sub=lifecycle?o:await stripe('subscriptions/'+provider);
      if(sub.id!==provider||sub.customer!==customer||!tagged(sub.metadata)||!lineOK(sub.items)||sub.items.data[0].price.unit_amount!==prices[tier]||sub.items.data[0].price.currency!=='usd'||(!lifecycle&&sub.livemode!==live))return invalid();
      next=e.type==='customer.subscription.deleted'?'canceled':sub.status;
      until=sub.current_period_end??sub.items.data[0].current_period_end;
      if(!positive(until)||!['active','canceled','past_due','unpaid','paused','incomplete','incomplete_expired'].includes(next))return invalid();
      if(!existing&&next==='active'&&session?.payment_status!=='paid')return retry();
    }
    if(!['refunded','canceled','incomplete_expired'].includes(status) &&
       (next==='canceled'||(e.created===time&&status==='incomplete'&&session?.payment_status==='paid')||e.created>time||(e.created===time&&(next!=='active'||(status==='active'&&until>end))))){
      status=next; end=until; time=Math.max(time,e.created);
    }
  }
  if(status&&(status!==existing?.status||end!==existing?.current_period_end)){
    writes.push(sql(`INSERT INTO subscriptions(id,user_id,tier_id,provider_customer_id,provider_subscription_id,status,current_period_end,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,unixepoch()) ON CONFLICT(id) DO UPDATE SET status=excluded.status,current_period_end=excluded.current_period_end,updated_at=excluded.updated_at`,provider,buyer,tier,customer,pass?null:provider,status,end??null,e.created));
  }
  function revenue(name,id,cents){
    const p={tier,amount_usd:cents/100};
    const sv=typeof env.SHIPSITE_EVENT_VERSION==='string'&&/^ver_[a-zA-Z0-9_.-]{1,124}$/.test(env.SHIPSITE_EVENT_VERSION)?env.SHIPSITE_EVENT_VERSION:'';
    if(sv)p.site_version_id=sv;
    writes.push(sql(`INSERT INTO shipsite_events(id,name,path,props,occurred_at) VALUES(?,?,'/pricing/',?,?) ON CONFLICT(id) DO NOTHING`,id,name,JSON.stringify(p),new Date(e.created*1000).toISOString()));
  }
  writes.unshift(sql('INSERT INTO payment_receipts(event_id,fingerprint,provider,revision,state_time) VALUES(?,?,?,?,?)',e.id,fingerprint,provider,(last?.revision??0)+1,time));
  const result=await env.DB.batch(writes);
  if(result.length!==writes.length||result.some(r=>!r.success)||result[0].meta.changes!==1)return retry();
  return true;
}

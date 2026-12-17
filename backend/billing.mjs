import catalog from './catalog.mjs';
const plans = {free:{chunks:0},pro:{chunks:40,monthlyChunks:40},'pro-annual':{chunks:40,monthlyChunks:40},'thesis-pass':{chunks:60,days:31}};
const offerEnd = '2027-01-08T23:59:59.000Z';
const offerActive = () => Date.now() <= Date.parse(offerEnd);
const now = () => Math.floor(Date.now()/1000);
async function valid(request,raw,secret){
 const parts=(request.headers.get('stripe-signature')||'').split(',');
 const t=parts.find(p=>p.startsWith('t='))?.slice(2);
 if(!secret||!t||!(Math.abs(now()-Number(t))<=300))return false;
 const enc=new TextEncoder();
 const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 for(const p of parts)if(/^v1=[0-9a-f]{64}$/.test(p)&&await crypto.subtle.verify('HMAC',key,Uint8Array.from(p.slice(3).match(/../g),v=>parseInt(v,16)),enc.encode(`${t}.${raw}`)))return true;
 return false;
}
export async function billing(request,env,user,json){
 const url=new URL(request.url), path=url.pathname.slice(9), project=env.SHIPSITE_PROJECT_ID;
 const live=env.SHIPSITE_ENVIRONMENT==='production';
 const key=live?env.PAYMENT_SECRET_KEY:env.PAYMENT_TEST_SECRET_KEY;
 const mode=/^[sr]k_live_/.test(key)?'live':'test';
 const products=live?catalog.live:catalog.test;
 const keysBound=!!key&&live===(mode==='live');
 const redirect=location=>Response.redirect(new URL(location,url),302);
 const db=env.DB;
 async function stripe(endpoint,params,idempotency){
  if(!keysBound||!project)throw Error('keys');
  const res=await fetch(`https://api.stripe.com/v1/${endpoint}`,{method:params?'POST':'GET',headers:{Authorization:`Bearer ${key}`,'Stripe-Version':'2024-06-20',...(idempotency?{'Idempotency-Key':idempotency}:{})},body:params?new URLSearchParams(params):undefined});
  if(!res.ok)throw Error('Stripe unavailable');
  return res.json();
 }
 async function record(meta,id,customer,sub,status,end,created){
  if(meta?.shipsite_project_id!==project||!Object.hasOwn(products,meta.shipsite_tier_id)||!meta.user_id)return;
  await db.prepare(`INSERT INTO subscriptions(id,user_id,tier_id,provider_customer_id,provider_subscription_id,status,current_period_end,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET tier_id=excluded.tier_id,status=excluded.status,current_period_end=excluded.current_period_end,updated_at=excluded.updated_at WHERE subscriptions.status!='refunded'`).bind(id,meta.user_id,meta.shipsite_tier_id,customer,sub,status,end,created,now()).run();
 }
 async function subscription(id){
  const s=await stripe('subscriptions/'+id);
  const tier=Object.keys(products).find(k=>products[k].price===s.items.data[0].price.id);
  await record({...s.metadata,shipsite_tier_id:tier},id,s.customer,id,s.status,s.current_period_end,s.created);
 }
 async function grant(s){
  if(s.payment_status!=='paid'||s.metadata?.shipsite_project_id!==project||!Object.hasOwn(products,s.metadata.shipsite_tier_id))return;
  if(s.subscription)await subscription(s.subscription);
  else if(s.metadata.shipsite_tier_id==='thesis-pass')await record(s.metadata,s.payment_intent,s.customer,null,'active',s.created+31*86400,s.created);
  await revenue('purchase',s.id,s.metadata.shipsite_tier_id,s.amount_total);
 }
 async function revenue(name,id,tier,cents){
  await db.prepare('INSERT OR IGNORE INTO shipsite_events(id,name,path,props,occurred_at) VALUES(?,?,?,?,?)').bind(id,name,'/pricing/',JSON.stringify({tier,amount_usd:cents/100}),new Date().toISOString()).run();
 }
 try{
  if(path==='status')return json({keysBound,mode,project,products:Object.values(products).map(p=>p.product),publicSales:true});
  if(path==='webhook'){
   const raw=await request.text();
   if(!await valid(request,raw,env.STRIPE_WEBHOOK_SECRET))return json({error:'invalid_signature'},400);
   const e=JSON.parse(raw),o=e.data.object;
   if(e.livemode!==live)return json({error:'mode'},400);
   if(['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(e.type))await grant(o);
   if(e.type.startsWith('customer.subscription.')&&o.metadata?.shipsite_project_id===project)await subscription(o.id);
   if(e.type==='invoice.paid'&&o.subscription){
    const row=await db.prepare('SELECT tier_id FROM subscriptions WHERE id=?').bind(o.subscription).first();
    if(row){await subscription(o.subscription);if(o.billing_reason==='subscription_cycle')await revenue('purchase',o.id,row.tier_id,o.amount_paid)}
   }
   if(e.type==='charge.refunded'){
    const id=o.invoice?(await stripe('invoices/'+o.invoice)).subscription:o.payment_intent;
    const row=id&&await db.prepare('SELECT tier_id FROM subscriptions WHERE id=?').bind(id).first();
    if(row){if(o.refunded)await db.prepare("UPDATE subscriptions SET status='refunded' WHERE id=?").bind(id).run();await revenue('refund',e.id,row.tier_id,o.amount_refunded-(e.data.previous_attributes?.amount_refunded||0))}
   }
   return json({received:true});
  }
  const session=url.searchParams.get('session_id');
  if((path==='plan'||path==='return')&&/^cs_(test|live)_[a-zA-Z0-9]+$/.test(session)){
   const s=await stripe('checkout/sessions/'+session);
   await grant(s);
   if(path==='return')return redirect('/?checkout=success');
  }
  const row=user&&await db.prepare(`SELECT * FROM subscriptions WHERE user_id=? AND status IN ('active','trialing') AND current_period_end>? ORDER BY updated_at DESC LIMIT 1`).bind(user.id,now()).first();
  if(path==='plan'){
   const tier=row?.tier_id||'free';return json({offers:[{plan:'pro',ends_at:offerEnd,active:offerActive()}],current:tier,tier,paid:!!row,limits:plans[tier],plans,publicSales:true,billingRequired:true});
  }
  if(!['checkout','portal'].includes(path))return json({error:'not_found'},404);
  const tier=url.searchParams.get('plan');
  if(path==='checkout'&&!Object.hasOwn(products,tier))return json({error:'invalid_plan'},400);
  if(!user&&request.headers.get('sec-fetch-mode')!=='navigate'&&!request.headers.get('accept')?.includes('text/html'))return json({error:'sign_in_required'},401);
  if(!user)return redirect('/api/auth/google/start?plan='+encodeURIComponent(tier||'portal'));
  if(path==='portal'||row?.provider_subscription_id){
   if(!row)return redirect('/pricing/');
   return redirect((await stripe('billing_portal/sessions',{customer:row.provider_customer_id,return_url:url.origin+'/pricing/'})).url);
  }
  const pass=tier==='thesis-pass';
  const metadata={shipsite_project_id:project,shipsite_tier_id:tier,user_id:user.id};
  const params={mode:pass?'payment':'subscription',customer_email:user.email,client_reference_id:user.id,'line_items[0][price]':products[tier].price,'line_items[0][quantity]':1,success_url:url.origin+'/api/pay/return?session_id={CHECKOUT_SESSION_ID}',cancel_url:url.origin+'/pricing/'};
  if(pass)params.customer_creation='always';
  for(const [k,v] of Object.entries(metadata)){
   params[`metadata[${k}]`]=v;
   params[`${pass?'payment_intent_data':'subscription_data'}[metadata][${k}]`]=v;
  }
  if(tier==='pro'&&offerActive()&&!await db.prepare('SELECT id FROM subscriptions WHERE user_id=? LIMIT 1').bind(user.id).first())params['discounts[0][coupon]']=products.pro.coupon;
  const checkout=await stripe('checkout/sessions',params,`${project}:${user.id}:${tier}:${Math.floor(now()/1800)}:${!!params['discounts[0][coupon]']}`);
  return redirect(checkout.url);
 }catch{return json({error:'billing_unavailable'},503)}
}

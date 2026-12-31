import {deliver, prices} from './delivery.mjs';
import catalog from './catalog.mjs';
const proLimits={cloud_edit_passes_per_month:100,max_document_words:25000,word_tracked_changes_exports_per_month:10};
const studioLimits={cloud_edit_passes_per_month:400,max_document_words:100000,word_tracked_changes_exports_per_month:50};
const plans={free:{cloud_edit_passes_per_month:0,max_check_words:50000},pro:{...proLimits,chunks:100,monthlyChunks:100},'pro-annual':{...proLimits,chunks:100,monthlyChunks:100},studio:{...studioLimits,chunks:400,monthlyChunks:400},'studio-annual':{...studioLimits,chunks:400,monthlyChunks:400},'thesis-pass':{chunks:60,days:31}};
const offerEnd = null;
const offerActive = () => offerEnd === null || Date.now() <= Date.parse(offerEnd);
const now = () => Math.floor(Date.now()/1000);
export async function localAccount(db,user){
 const subject=String(user.subject||'');
 if(!/^[A-Za-z0-9_.:-]{3,255}$/.test(subject))throw Error('account');
 const t=now();
 await db.prepare(`INSERT INTO users(id,google_sub,email,display_name,created_at,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(google_sub) DO NOTHING`)
  .bind(subject,subject,user.email,user.name||null,t,t).run();
 const row=await db.prepare('SELECT id FROM users WHERE google_sub=?').bind(subject).first();
 if(!row?.id)throw Error('account');
 return row.id;
}
export async function billing(request,env,user,json){
 const url=new URL(request.url), path=url.pathname.slice(9), project=env.SHIPSITE_PROJECT_ID;
 const live=env.SHIPSITE_ENVIRONMENT==='production';
 const key=live?env.PAYMENT_SECRET_KEY:env.PAYMENT_TEST_SECRET_KEY;
 const mode=/^[sr]k_live_/.test(key)?'live':'test';
 const products=live?catalog.live:catalog.test;
 const keysBound=!!key&&live===(mode==='live');
 const redirect=location=>Response.redirect(new URL(location,url),302);
 // A browser navigation (a link the visitor clicked) must end on a page; the
 // page's own fetch calls keep their JSON answers.
 const navigating=request.headers.get('sec-fetch-mode')==='navigate'||(request.headers.get('accept')||'').includes('text/html');
 const db=env.DB;
 // The paid cloud-editing route (POST /api/cloud/edit) is not connected to a
 // real editing backend and answers 503, so the paid units a plan advertises
 // cannot be delivered yet. Until an entitled user can run a real edit and
 // download a valid tracked-changes export, new purchases stay closed here and
 // on the pricing page, which reads this status. Existing subscriptions keep
 // their plan, the billing portal, receipts and refunds. No secret is read or
 // written by this gate: it only keeps the existing readiness check from
 // opening checkout. A visitor who still opens the checkout address is sent
 // to the pricing page (see the catch below), never to a raw error.
 const CLOUD_EDITING_CONNECTED=false;
 const ready=CLOUD_EDITING_CONNECTED && keysBound && !!project && (!live || (!!env.OWNER_RELAY_SECRET && env.PAYMENT_RELAY_VERIFIED==='true'));
 const {attribution,suffix}=checkoutTags(url);
 async function record(name,props,session){
  if(path!=='checkout')return;
  try{
   const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(session||crypto.randomUUID())));
   const id='evs_'+Array.from(digest.slice(0,8),n=>n.toString(16).padStart(2,'0')).join('');
   if(session)props.order_id=btoa(String.fromCharCode(...digest)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
   if(request.headers.get('x-shipsite-probe')==='1')props.probe=1;
   if(mode==='test')props.test=true;
   // Server-created events: version only from validated env, never a browser claim.
   delete props.site_version_id;
   const sv=typeof env.SHIPSITE_EVENT_VERSION==='string'&&/^ver_[a-zA-Z0-9_.-]{1,124}$/.test(env.SHIPSITE_EVENT_VERSION)?env.SHIPSITE_EVENT_VERSION:'';
   if(sv)props.site_version_id=sv;
   await db.prepare(`INSERT INTO shipsite_events(id,name,path,props,occurred_at) VALUES(?,?,'/pricing/',?,?) ON CONFLICT(id) DO NOTHING`)
    .bind(id,name,JSON.stringify(props),new Date().toISOString()).run();
  }catch{console.warn('Could not record checkout event');}
 }
 async function stripe(endpoint,params,idempotency){
  if(!keysBound||!project)throw Error('keys');
  const res=await fetch(`https://api.stripe.com/v1/${endpoint}`,{method:params?'POST':'GET',headers:{Authorization:`Bearer ${key}`,'Stripe-Version':'2024-06-20',...(idempotency?{'Idempotency-Key':idempotency}:{})},body:params?new URLSearchParams(params):undefined});
  if(!res.ok)throw Error('Stripe unavailable');
  return res.json();
 }
 try{
  if(path==='status')return json({keysBound,ready,mode,project,products:Object.values(products).map(p=>p.product),publicSales:true});
  if(path==='webhook'||path==='relay')return await deliver(request,env,json,stripe,products,live,path==='relay');
  if(path==='return')return redirect('/?checkout=success');
  const row=user&&await db.prepare(`SELECT * FROM subscriptions WHERE user_id=? AND status IN ('active','trialing') AND current_period_end>? ORDER BY updated_at DESC LIMIT 1`).bind(user.id,now()).first();
  if(path==='plan'){
   const offers=[{plan:'pro',first_month_usd:4.95,regular_usd:9.95,active:offerActive()}];
   // Cookie-free visitors: only the free plan and public limits. Buyer identity
   // and private grants (their tier, paid flag, paid-tier limits) are visible
   // only to a verified session.
   if(!user)return json({offers,current:'free',tier:'free',paid:false,limits:plans.free,plans,publicSales:true,billingRequired:true});
   const tier=row?.tier_id||'free';return json({offers,current:tier,tier,paid:!!row,limits:plans[tier],plans,publicSales:true,billingRequired:true});
  }
  if(!['checkout','portal'].includes(path))return json({error:'not_found'},404);
  const tier=url.searchParams.get('plan');
  if(path==='checkout'&&!Object.hasOwn(products,tier)){
   await record('checkout_error',{reason:'invalid_plan'});
   return navigating?redirect('/pricing/'):json({error:'invalid_plan'},400);
  }
  if(path==='checkout'&&!ready)throw Error('closed');
  if(!user)await record('login_requested',{plan_id:tier,...attribution});
  if(!user&&request.headers.get('sec-fetch-mode')!=='navigate'&&!request.headers.get('accept')?.includes('text/html'))return json({error:'sign_in_required'},401);
  if(!user)return redirect('/api/auth/google/start?returnTo='+encodeURIComponent(path==='portal'?'/api/pay/portal':'/api/pay/checkout?plan='+tier+suffix));
  if(path==='portal'||row?.provider_subscription_id){
   if(!row)return redirect('/pricing/');
   return redirect((await stripe('billing_portal/sessions',{customer:row.provider_customer_id,return_url:url.origin+'/pricing/'})).url);
  }
  if(live && (!env.OWNER_RELAY_SECRET || env.PAYMENT_RELAY_VERIFIED!=='true'))return navigating?redirect('/pricing/'):json({error:'checkout_not_verified'},503);
  // Orders and subscriptions point at the local users row. A kit session
  // carries the Google subject the sign-in module made durable; create its
  // local account once, keyed by that subject and never by email alone.
  if(user.subject&&!user.local)user.id=await localAccount(db,user);
  const pass=tier==='thesis-pass';
  const intro=tier==='pro'&&offerActive()&&!await db.prepare('SELECT id FROM subscriptions WHERE user_id=? LIMIT 1').bind(user.id).first();
  const cents=intro?495:prices[tier];
  const seed=JSON.stringify([project,user.id,tier,products[tier].price,cents,Math.floor(now()/1800)]);
  const order=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(seed))),b=>b.toString(16).padStart(2,'0')).join('');
  const metadata={shipsite_order_id:order,order_id:order,price_id:products[tier].price,shipsite_project_id:project,shipsite_tier_id:tier,user_id:user.id};
  const params={mode:pass?'payment':'subscription',customer_email:user.email,client_reference_id:user.id,'line_items[0][price]':products[tier].price,'line_items[0][quantity]':1,success_url:url.origin+'/api/pay/return?session_id={CHECKOUT_SESSION_ID}',cancel_url:url.origin+'/pricing/'};
  if(pass)params.customer_creation='always';
  metadata.shipsite_plan=tier;
  for(const [key,value] of Object.entries(attribution))metadata['shipsite_'+(key==='offer_id'?'offer':key)]=value;
  for(const [k,v] of Object.entries(metadata)){
   params[`metadata[${k}]`]=v;
   params[`${pass?'payment_intent_data':'subscription_data'}[metadata][${k}]`]=v;
  }
  if(intro)params['discounts[0][coupon]']=products.pro.coupon;
  const checkout=await stripe('checkout/sessions',params,order);
  if(!checkout.id||!checkout.url)throw Error('checkout');
  const saved=await db.prepare(`INSERT INTO payment_orders(id,project,user_id,tier,price,cents,currency,session)
    VALUES(?,?,?,?,?,?,'usd',?) ON CONFLICT(id) DO UPDATE SET session=excluded.session WHERE session=excluded.session RETURNING id`)
    .bind(order,project,user.id,tier,products[tier].price,cents,checkout.id).first();
  if(!saved)throw Error('order');
  await record('checkout_started',{plan_id:tier,provider:'stripe',...attribution},checkout.id);
  return redirect(checkout.url);
 }catch(error){
  await record('checkout_error',{reason:['TimeoutError','AbortError','TypeError'].includes(error?.name)?'timeout_or_network':'other'});
  if(navigating&&(path==='checkout'||path==='portal')){
   // Closed sales land on the pricing page, where the control says it is
   // coming soon; a failure of an open sale lands there with the retry hint.
   const plan=url.searchParams.get('plan');
   const retry=path==='checkout'&&error?.message!=='closed'&&Object.hasOwn(products,plan);
   return redirect(retry?'/pricing/?checkout=failed&plan='+encodeURIComponent(plan):'/pricing/');
  }
  return json({error:'billing_unavailable'},503);
 }
}

export function checkoutTags(url){
 const attribution={}, tags=new URLSearchParams();
 for(const [key,name] of Object.entries({sfr:'ref',offer:'offer_id',variant:'variant',moment:'moment'})){
  const value=url.searchParams.get(key);
  if(!value||!/^[a-z0-9][a-z0-9_.-]{0,39}$/.test(value))continue;
  if(key==='sfr'&&!/^[a-f0-9]{16}$/.test(value))continue;
  if(key==='moment'&&!['wait','limit','result','export','return','page'].includes(value))continue;
  attribution[name]=value;
  tags.set(key,value);
 }
 return {attribution,suffix:tags.size?'&'+tags.toString():''};
}

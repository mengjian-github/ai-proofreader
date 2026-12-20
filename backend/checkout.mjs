// Local checkout mapping, for the offline test harness only (never used by
// the Worker: backend/billing.mjs builds the live checkout request). Plans
// come from the frozen pricing contract's own list
// (.shipsite/plan/offline-checkout.json); prices come from this site's catalog
// so the harness can never drift from what checkout actually charges.
import { readFileSync } from 'node:fs';
// The approved pricing contract's own list (plans only, no provider ids or
// credentials); read at load so the module never needs a JSON import.
const plan = JSON.parse(readFileSync(new URL('../.shipsite/plan/offline-checkout.json', import.meta.url), 'utf8'));
import catalog from './catalog.mjs';

const PLANS=new Map((plan.plans||[]).map(p=>[p.planId,p]));
const PRICES=new Map(Object.entries(catalog.test).map(([tier,entry])=>[tier,entry.price]));

// mode/interval the approved contract names for each plan id
export function modeFor(tier){
 const p=PLANS.get(tier);if(!p)return null;
 return p.interval==='month'||p.interval==='year'?'subscription':p.interval==='none'?'payment':null;
}

// exact cents the approved plan lists for each plan id
export const amountCents=tier=>Math.round((PLANS.get(tier)?.amountUsd??0)*100);

// Throws {code} for anything the contract rejects: unknown_plan,
// missing_price, wrong_interval. Returns the exact provider request line for
// a known plan whose price matches this site's catalog.
export function checkoutRequest(tier,priceId){
 const p=PLANS.get(tier);
 if(!p)throw {code:'unknown_plan'};
 if(!priceId)throw {code:'missing_price'};
 if(PRICES.get(tier)!==priceId)throw {code:'wrong_interval'};
 const mode=modeFor(tier);
 if(!mode)throw {code:'wrong_interval'};
 const params=new URLSearchParams({
  mode,
  'line_items[0][price]':priceId,
  'line_items[0][quantity]':'1'
 });
 if(mode==='payment')params.set('customer_creation','always');
 return params.toString();
}

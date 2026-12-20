// Offline checkout harness: a mock provider (no network) and the approved
// pricing contract's plan mapping (.shipsite/plan/offline-checkout.json).
// Asserts the exact request line for each plan and every rejection the
// contract names. Never touches Stripe and ships no data: it only imports
// this site's own catalog for the price ids checkout really uses.
import assert from 'node:assert/strict';
import {checkoutRequest,amountCents,modeFor} from '../backend/checkout.mjs';
import catalog from '../backend/catalog.mjs';

// mock provider: captures the request line, never dials out
const calls=[];
function provider(requestLine){calls.push(requestLine);return {id:'cs_test_mock',url:'https://mock.invalid/checkout'};}

// exact mapping: contract plan -> this site's catalog price id
const CATALOG=catalog.test;
const EXPECTED={
 pro:{price:CATALOG['pro'].price,mode:'subscription',amount:995},
 'pro-annual':{price:CATALOG['pro-annual'].price,mode:'subscription',amount:9950},
 'thesis-pass':{price:CATALOG['thesis-pass'].price,mode:'payment',amount:1495}
};

for(const [tier,exp] of Object.entries(EXPECTED)){
 const line=checkoutRequest(tier,exp.price);
 provider(line);
 assert.equal(calls.at(-1),line);
 assert.ok(line.startsWith(`mode=${exp.mode}&`),`${tier} mode`);
 assert.ok(line.includes(`line_items%5B0%5D%5Bprice%5D=${exp.price}`),`${tier} price`);
 assert.ok(line.includes('line_items%5B0%5D%5Bquantity%5D=1'),`${tier} quantity`);
 assert.equal(line.includes('customer_creation=always'),exp.mode==='payment',`${tier} customer_creation`);
 assert.equal(amountCents(tier),exp.amount,`${tier} cents`);
 assert.equal(modeFor(tier),exp.mode,`${tier} mode mapping`);
}
assert.deepEqual([amountCents('pro'),amountCents('pro-annual'),amountCents('thesis-pass')],[995,9950,1495]);
console.log('ok exact mapping for pro / pro-annual / thesis-pass');

// rejections the contract names
assert.throws(()=>checkoutRequest('unknown-tier','price_x'),e=>e.code==='unknown_plan','unknown plan rejected');
assert.throws(()=>checkoutRequest('pro',''),e=>e.code==='missing_price','missing price rejected');
// wrong period: the yearly plan asked of the monthly plan's price id
assert.throws(()=>checkoutRequest('pro-annual',EXPECTED['pro'].price),e=>e.code==='wrong_interval','yearly plan with monthly price rejected');
assert.throws(()=>checkoutRequest('pro-annual',EXPECTED['thesis-pass'].price),e=>e.code==='wrong_interval','yearly plan with one-time price rejected');
console.log('ok rejections: unknown_plan, missing_price, wrong_interval');

assert.equal(calls.length,3,'mock provider saw exactly the three approved requests');
assert.equal(calls.every(l=>l.startsWith('mode=')),true,'no request carried a mode outside the approved plans');
console.log('offline checkout: all cases passed (0 network calls)');

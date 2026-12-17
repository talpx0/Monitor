import test from 'node:test';
import assert from 'node:assert/strict';
import {day,shift,parse,merge,key,reported,exchange,priceMetrics} from './update.mjs';
test('New York dates and date shifts',()=>{
  assert.equal(day(new Date('2026-12-17T01:00:00Z')),'2026-12-16');
  assert.equal(shift('2026-03-01',-1),'2026-02-28');
});
test('parsing preserves zeros and rejects invalid dates',()=>{
  const r=parse({symbol:' abc ',date:'2026-12-16',eps_actual:0,confirmed:false});
  assert.equal(r.ticker,'ABC');assert.equal(r.eps_actual,0);assert.equal(r.confirmed,false);
  assert.equal(reported(r),true);assert.equal(parse({symbol:'ABC',date:'2026-02-30'}),null);
  assert.equal(key(r),'2026-12-16|ABC|');
});
test('missing values never overwrite existing values',()=>{
  assert.deepEqual(merge({a:2,b:3},{a:null,b:0,c:false}),{a:2,b:0,c:false});
});
test('exchange mapping',()=>assert.equal(exchange('NYSE American'),'NYSEAMERICAN'));
const bars=[{date:'2026-12-11',o:90,c:100},{date:'2026-12-14',o:110,c:120},{date:'2026-12-15',o:126,c:132}];
test('before-open uses previous close',()=>{
  const r=priceMetrics({earnings_date:'2026-12-14',session:'before_open'},bars,'2026-12-15');
  assert.ok(Math.abs(r.earnings_open_gap-.1)<1e-10);assert.ok(Math.abs(r.price_change_since_earnings-.32)<1e-10);
});
test('after-close uses earnings-day close',()=>{
  const r=priceMetrics({earnings_date:'2026-12-14',session:'after_close'},bars,'2026-12-15');
  assert.ok(Math.abs(r.earnings_open_gap-.05)<1e-10);assert.ok(Math.abs(r.price_change_since_earnings-.1)<1e-10);
});
test('unknown timing and incomplete reaction remain blank',()=>{
  assert.equal(priceMetrics({earnings_date:'2026-12-14',session:'unknown'},bars,'2026-12-15').price_as_of,null);
  assert.equal(priceMetrics({earnings_date:'2026-12-14',session:'after_close'},bars,'2026-12-14').earnings_open_gap,null);
});

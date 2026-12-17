import test from 'node:test';
import assert from 'node:assert/strict';
import {day,shift,parse,merge,key,reported,exchange,priceMetrics,referenceBar,historicalTickers,bulkBars} from './update.mjs';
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
test('reference is the last available close strictly before earnings, regardless of session',()=>{
  assert.deepEqual(referenceBar('2026-12-14',bars),{date:'2026-12-11',o:90,c:100});
  for(const session of ['before_open','after_close','unknown']){
    const r=priceMetrics({earnings_date:'2026-12-14',session},bars,'2026-12-15');
    assert.equal(r.price_reference_date,'2026-12-11');
    assert.equal(r.price_reference_close,100);
    assert.ok(Math.abs(r.price_change_since_earnings-.32)<1e-10);
    assert.equal(r.earnings_open_gap,null);
  }
});
test('historical ticker requests are deduplicated',()=>{
  assert.deepEqual(historicalTickers([{ticker:'ABC',exchange:'NYSE'},{ticker:'ABC',exchange:'NYSE'},{ticker:'xyz',exchange:'NASDAQ'},{ticker:'OTC1',exchange:'OTC'}]),['ABC','XYZ']);
});
test('bulk daily bars use 10,000 page limit and consume every page token',async()=>{
  const originalFetch=globalThis.fetch, originalKey=process.env.ALPACA_API_KEY, originalSecret=process.env.ALPACA_API_SECRET;
  const calls=[];
  process.env.ALPACA_API_KEY='test';process.env.ALPACA_API_SECRET='test';
  globalThis.fetch=async url=>{
    const parsed=new URL(url);calls.push(parsed);
    const page=parsed.searchParams.get('page_token');
    const body=page===null
      ?{bars:{ABC:[{t:'2026-12-15T05:00:00Z',o:10,c:11}]},next_page_token:'page-2'}
      :{bars:{ABC:[{t:'2026-12-16T05:00:00Z',o:11,c:12}]},next_page_token:null};
    return new Response(JSON.stringify(body),{status:200,headers:{'content-type':'application/json'}});
  };
  try{
    const result=await bulkBars(['ABC'],'2026-08-01','2026-12-16',{batchSize:1000,feed:'iex',delayMs:0});
    assert.equal(calls.length,2);assert.equal(calls[0].searchParams.get('limit'),'10000');
    assert.equal(calls[0].searchParams.get('feed'),'iex');assert.equal(calls[1].searchParams.get('page_token'),'page-2');
    assert.deepEqual(result.get('ABC').map(b=>b.c),[11,12]);
  }finally{
    globalThis.fetch=originalFetch;
    if(originalKey===undefined)delete process.env.ALPACA_API_KEY;else process.env.ALPACA_API_KEY=originalKey;
    if(originalSecret===undefined)delete process.env.ALPACA_API_SECRET;else process.env.ALPACA_API_SECRET=originalSecret;
  }
});
test('return calculation does not depend on an opening gap',()=>{
  const r=priceMetrics({earnings_date:'2026-12-14',session:'unknown'},bars,'2026-12-15');
  assert.equal(r.earnings_open_gap,null);
  assert.ok(Math.abs(r.price_change_since_earnings-.32)<1e-10);
});
test('a bar on the earnings date is never selected as the reference',()=>{
  const r=priceMetrics({earnings_date:'2026-12-14',session:'unknown'},bars.filter(b=>b.date!=='2026-12-11'),'2026-12-15');
  assert.equal(r.price_reference_date,null);
  assert.equal(r.price_change_since_earnings,null);
});

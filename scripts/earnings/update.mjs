import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

const TZ = 'America/New_York';
const DIR = resolve(process.env.EARNINGS_DATA_DIR || 'data/earnings');
const RETENTION = 120, LOOKBACK = 14, MAX_CALLS = 45, INTERVAL = 15000;
const fields = ['earnings_date','ticker','company_name','exchange','session','eps_actual','eps_estimate','revenue_actual','revenue_estimate','market_cap','fiscal_period_end','confirmed'];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const finite = x => typeof x === 'number' && Number.isFinite(x) ? x : null;
export function day(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
  const p = Object.fromEntries(parts.map(x => [x.type,x.value]));
  return [p.year,p.month,p.day].join('-');
}
export function shift(d,n) {
  const t = new Date(d+'T12:00:00Z'); t.setUTCDate(t.getUTCDate()+n); return t.toISOString().slice(0,10);
}
const valid = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d+'T12:00:00Z').toISOString().slice(0,10) === d;
const monthEnd = d => new Date(Date.UTC(Number(d.slice(0,4)),Number(d.slice(5,7)),0)).toISOString().slice(0,10);
export const key = r => [r.earnings_date,r.ticker,r.fiscal_period_end||''].join('|');
export const reported = r => finite(r.eps_actual)!==null || finite(r.revenue_actual)!==null;
export function merge(old,r) {
  return {...old,...Object.fromEntries(Object.entries(r).filter(([k,v]) => v!==null && v!=='' && v!==undefined)), ...Object.fromEntries(Object.entries(r).filter(([k,v]) => !(k in (old||{})) && (v===null || v==='' || v===undefined)))};
}
export function parse(r) {
  const ticker=String(r?.symbol||'').trim().toUpperCase();
  if (!ticker || !valid(r?.date)) return null;
  return Object.fromEntries(fields.map((f,i)=>[f,[r.date,ticker,String(r.name||''),'',String(r.timing||''),finite(r.eps_actual),finite(r.eps_estimate),finite(r.revenue_actual_usd),finite(r.revenue_estimate_usd),finite(r.market_cap_usd),valid(r.fiscal_period_end)?r.fiscal_period_end:'',typeof r.confirmed==='boolean'?r.confirmed:null][i]]));
}
export function exchange(x) {
  const s=String(x||'').trim().toUpperCase();
  return ({NASDAQ:'NASDAQ',NYSE:'NYSE',AMEX:'NYSEAMERICAN','NYSE AMERICAN':'NYSEAMERICAN',NYSEAMERICAN:'NYSEAMERICAN',ARCA:'NYSEARCA','NYSE ARCA':'NYSEARCA',NYSEARCA:'NYSEARCA',BATS:'BATS','CBOE BZX':'BATS',IEX:'IEX',OTC:'OTC',TXSE:'TXSE'})[s]||'';
}
async function read(name, fallback) {
  try { return JSON.parse(await readFile(resolve(DIR,name),'utf8')); }
  catch(e) { if(e.code==='ENOENT') return fallback; throw e; }
}
async function save(name, data) {
  const p=resolve(DIR,name); await mkdir(dirname(p),{recursive:true});
  await writeFile(p+'.tmp',JSON.stringify(data,null,2)+'\n'); await rename(p+'.tmp',p);
}
async function savePublished(name, data) {
  const p=resolve(process.env.GITHUB_WORKSPACE||process.cwd(),'data',name);
  await mkdir(dirname(p),{recursive:true});
  await writeFile(p+'.tmp',JSON.stringify(data,null,2)+'\n'); await rename(p+'.tmp',p);
}
async function publishedPriceTimestamp() {
  try {
    const path=resolve(process.env.GITHUB_WORKSPACE||process.cwd(),'data','reverse-earnings.json');
    const value=JSON.parse(await readFile(path,'utf8'));
    return typeof value.priceUpdatedAt==='string'&&Number.isFinite(Date.parse(value.priceUpdatedAt))?value.priceUpdatedAt:null;
  } catch { return null; }
}
const publishedPercent = value => typeof value === 'number' && Number.isFinite(value) ? `${(value*100).toFixed(2)}%` : null;
async function request(url,headers) {
  const r=await fetch(url,{headers,signal:AbortSignal.timeout(60000)});
  if(!r.ok) throw new Error(new URL(url).hostname+' HTTP '+r.status);
  return r.json();
}
function requireEnv(name) { const v=process.env[name]?.trim(); if(!v) throw new Error('Missing '+name); return v; }
function auth() { return {'APCA-API-KEY-ID':requireEnv('ALPACA_API_KEY'),'APCA-API-SECRET-KEY':requireEnv('ALPACA_API_SECRET')}; }
class QuotaError extends Error {}
class PaginationError extends Error {}
async function earnings(from,to,state) {
  const rows=new Map(), seen=new Set(); let cursor=null;
  for(let page=0;page<12;page++) {
    const wait=INTERVAL-(Date.now()-(state.lastRequest||0)); if(wait>0) await sleep(wait);
    const utc=new Date().toISOString().slice(0,10);
    if(state.usageDate!==utc){state.usageDate=utc;state.usageCount=0;}
    if(state.usageCount>=MAX_CALLS) throw new QuotaError('Daily Tradytics request limit reached');
    state.usageCount++;state.lastRequest=Date.now(); await save('state.json',state);
    const q=new URLSearchParams({from,to,limit:'1000'});if(cursor)q.set('cursor',cursor);
    const body=await request('https://tradytics.com/api/public/v1/calendar/earnings?'+q,{Authorization:'Bearer '+requireEnv('TRADYTICS_API_KEY')});
    if(!Array.isArray(body?.data)||!(body.next_cursor===null||typeof body.next_cursor==='string'&&body.next_cursor)) throw new Error('Invalid Tradytics response');
    for(const item of body.data){const r=parse(item);if(r&&r.earnings_date>=from&&r.earnings_date<=to)rows.set(key(r),merge(rows.get(key(r)),r));}
    cursor=body.next_cursor;if(cursor===null)return [...rows.values()];
    if(seen.has(cursor))throw new Error('Repeated Tradytics cursor');seen.add(cursor);
  }
  throw new PaginationError('Tradytics pagination limit reached');
}
async function fetchRange(from,to,state) {
  try {return await earnings(from,to,state);}
  catch(e){if(!(e instanceof PaginationError)||from===to)throw e;
    const days=Math.floor((Date.parse(to)-Date.parse(from))/86400000);
    const mid=shift(from,Math.floor(days/2));
    return [...await fetchRange(from,mid,state),...await fetchRange(shift(mid,1),to,state)];
  }
}
async function directory() {
  const assets=await request('https://paper-api.alpaca.markets/v2/assets?asset_class=us_equity',auth());
  if(!Array.isArray(assets))throw new Error('Invalid Alpaca assets');
  const active=new Map(), inactive=new Map();
  for(const a of assets){const ticker=String(a.symbol||'').trim().toUpperCase(), ex=exchange(a.exchange), m=a.status==='active'?active:a.status==='inactive'?inactive:null;
    if(!ticker||!ex||!m)continue;if(!m.has(ticker))m.set(ticker,new Set());m.get(ticker).add(ex);}
  if(!active.get('AAPL')?.has('NASDAQ')||!active.get('IBM')?.has('NYSE'))throw new Error('Incomplete Alpaca directory');
  return {active,inactive};
}
function mapExchange(r,d,historical){
  const m=new Set(d.active.get(r.ticker)||[]);
  if(historical){if(exchange(r.exchange))return {...r,exchange:exchange(r.exchange)};for(const x of d.inactive.get(r.ticker)||[])m.add(x);}
  return {...r,exchange:m.size===1?[...m][0]:''};
}
export function priceMetrics(r,bars,asOf,options={}) {
  // Match the original before_open vs after_close cutoff, but do not assume unknown timing.
  const empty={price_change_since_earnings:null,earnings_open_gap:null,price_as_of:null,price_reference_close:null,price_basis:'completed_daily_sip_split_adjusted'};
  if(!['before_open','after_close'].includes(r.session))return empty;
  const cutoff=r.session==='before_open'?shift(r.earnings_date,-1):r.earnings_date;
  const sorted=bars.filter(b=>b.date<=asOf).sort((a,b)=>a.date.localeCompare(b.date));
  const base=sorted.filter(b=>b.date<=cutoff&&b.date>=shift(cutoff,-10)).at(-1);
  const reaction=sorted.find(b=>b.date>cutoff&&b.date<=shift(cutoff,10));
  const last=sorted.at(-1);
  const referenceClose=Number.isFinite(options.referenceClose)&&options.referenceClose>0?options.referenceClose:base?.c;
  const current=options.latestPrice||last;
  const openingGap=Number.isFinite(options.existingOpenGap)?options.existingOpenGap:reaction&&referenceClose>0?reaction.o/referenceClose-1:null;
  if(!Number.isFinite(referenceClose)||referenceClose<=0||!current||!Number.isFinite(current.c)||openingGap===null)return empty;
  return {...empty,price_change_since_earnings:current.c/referenceClose-1,earnings_open_gap:openingGap,price_as_of:current.date,price_reference_close:referenceClose};
}
export async function bulkBars(symbols,start,end,{batchSize=100,timeframe='1Day',feed='sip',delayMs=400}={}){
  const out=new Map();
  // Conservative URL-size batching. All symbols and all pages are consumed.
  let lastRequest=0;
  for(let i=0;i<symbols.length;i+=batchSize){
    let token=null;const seen=new Set();
    do{
      const q=new URLSearchParams({symbols:symbols.slice(i,i+batchSize).join(','),timeframe,start,end,limit:'10000',feed,adjustment:'split',sort:'asc'});
      if(token)q.set('page_token',token);
      const wait=delayMs-(Date.now()-lastRequest);if(wait>0)await sleep(wait);lastRequest=Date.now();
      const data=await request('https://data.alpaca.markets/v2/stocks/bars?'+q,auth());
      if(!data||!Object.hasOwn(data,'bars')||!Object.hasOwn(data,'next_page_token')||!(data.next_page_token===null||typeof data.next_page_token==='string'))throw new Error('Invalid Alpaca bars response');
      for(const [ticker,bars] of Object.entries(data.bars||{})){
        if(!Array.isArray(bars))throw new Error('Invalid bar list');
        if(!out.has(ticker))out.set(ticker,new Map());
        for(const b of bars){if(finite(b.o)===null||finite(b.c)===null||!Number.isFinite(Date.parse(b.t)))continue;
          const date=day(new Date(b.t));out.get(ticker).set(date,{date,o:b.o,c:b.c});}
      }
      token=data.next_page_token;if(token&&seen.has(token))throw new Error('Repeated Alpaca cursor');if(token)seen.add(token);
    }while(token);
  }
  return new Map([...out].map(([ticker,m])=>[ticker,[...m.values()]]));
}
const historySort=(a,b)=>b.earnings_date.localeCompare(a.earnings_date)||a.ticker.localeCompare(b.ticker)||String(b.fiscal_period_end||'').localeCompare(String(a.fiscal_period_end||''));
const forwardSort=(a,b)=>a.earnings_date.localeCompare(b.earnings_date)||a.ticker.localeCompare(b.ticker);
async function main(){
  requireEnv('TRADYTICS_API_KEY');auth();
  const today=day(), cutoff=shift(today,-RETENTION), start=shift(today,-LOOKBACK), end=monthEnd(today), asOf=shift(today,-1);
  let state=await read('state.json',{usageCount:0,next:cutoff,through:shift(start,-1),complete:false});
  const history=await read('historical.json',[]), upcoming=await read('upcoming.json',[]);
  if(!Array.isArray(history)||!Array.isArray(upcoming)||!valid(state.next)||!valid(state.through)||typeof state.complete!=='boolean')throw new Error('Invalid existing earnings data/state');
  const rows=new Map(history.filter(r=>valid(r.earnings_date)&&r.ticker&&reported(r)&&r.earnings_date>=cutoff&&r.earnings_date<=today).map(r=>[key(r),r]));
  const d=await directory();
  function add(incoming){for(const r of incoming)if(reported(r)&&r.earnings_date>=cutoff&&r.earnings_date<=today)rows.set(key(r),merge(rows.get(key(r)),r));}
  let nextUpcoming=upcoming;
  // Daily updates are independent from backfill progress. Save checkpoints only after successful data writes.
  if(state.lastDaily!==today || process.argv.includes('--refresh')){
    const recent=await fetchRange(start,end,state);add(recent);
    nextUpcoming=recent.filter(r=>r.earnings_date>=today&&r.earnings_date<=end&&!reported(r)&&!rows.has(key(r))).map(r=>mapExchange(r,d,false)).sort(forwardSort);
  }
  const dailyComplete=true;
  let next=state.next<cutoff?cutoff:state.next, complete=state.complete||next>state.through;
  while(!complete){
    const batchEnd=shift(next,20)<state.through?shift(next,20):state.through;
    try{add(await fetchRange(next,batchEnd,state));next=shift(batchEnd,1);complete=next>state.through;}
    catch(e){if(e instanceof QuotaError){console.log('Backfill paused at '+next);break;}throw e;}
  }
  let historical=[...rows.values()].map(r=>mapExchange(r,d,true)).sort(historySort);
  const symbols=[...new Set(historical.filter(r=>r.exchange!=='OTC'&&/^[A-Z0-9][A-Z0-9.\-]*$/.test(r.ticker)).map(r=>r.ticker))].sort();
  // Re-fetch the bounded 120-day window once per run, in bulk; no raw price-bar archive.
  // Split-adjusted prices avoid artificial split-day returns; dividends are not included.
  const prices=await bulkBars(symbols,shift(cutoff,-12),asOf);
  historical=historical.map(r=>{const {confirmed,...raw}=r;const metrics=priceMetrics(r,prices.get(r.ticker)||[],asOf);return {...raw,...Object.fromEntries(Object.entries(metrics).filter(([,value])=>value!==null&&value!==undefined))};});
  const filteredUpcoming=nextUpcoming.filter(r=>r.earnings_date>=today&&r.earnings_date<=end&&!rows.has(key(r)));
  await save('historical.json',historical);await save('upcoming.json',filteredUpcoming);
  state={...state,next,complete,lastDaily:dailyComplete?today:state.lastDaily};
  await save('state.json',state);
  const fetchedAt=new Date().toISOString();
  const publishedHistorical=historical.map(r=>({...r,price_change_since_earnings:publishedPercent(r.price_change_since_earnings),earnings_open_gap:publishedPercent(r.earnings_open_gap)}));
  const priceUpdatedAt=await publishedPriceTimestamp();
  await savePublished('reverse-earnings.json',{source:'Tradytics / Alpaca',fetchedAt,...(priceUpdatedAt?{priceUpdatedAt}:{}),rows:publishedHistorical});
  await savePublished('upcoming-earnings.json',{source:'Tradytics',fetchedAt,rows:filteredUpcoming});
  console.log('Historical '+historical.length+'; upcoming '+filteredUpcoming.length+'; price coverage '+historical.filter(r=>r.price_as_of).length+'; backfill '+(complete?'complete':next));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(e=>{console.error(e.message);process.exitCode=1;});

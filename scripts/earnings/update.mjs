import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

const TZ = 'America/New_York';
const DIR = resolve(process.env.EARNINGS_DATA_DIR || 'data');
const STATE_FILE = resolve(process.env.EARNINGS_STATE_FILE || '.state/earnings/state.json');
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
async function readState(fallback) {
  try { return JSON.parse(await readFile(STATE_FILE,'utf8')); }
  catch(e) { if(e.code==='ENOENT') return fallback; throw e; }
}
async function saveState(state) {
  await mkdir(dirname(STATE_FILE),{recursive:true});
  await writeFile(STATE_FILE+'.tmp',JSON.stringify(state,null,2)+'\n');
  await rename(STATE_FILE+'.tmp',STATE_FILE);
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
    state.usageCount++;state.lastRequest=Date.now(); await saveState(state);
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
export function referenceBar(earningsDate,bars) {
  return bars.filter(b=>b.date<earningsDate&&finite(b.c)!==null).sort((a,b)=>a.date.localeCompare(b.date)).at(-1)||null;
}
export function historicalTickers(rows) {
  return [...new Set(rows.filter(r=>r.exchange!=='OTC'&&typeof r.ticker==='string'&&/^[A-Z0-9][A-Z0-9.\-]*$/i.test(r.ticker)).map(r=>r.ticker.trim().toUpperCase()))].sort();
}
export function priceMetrics(r,bars,asOf,options={}) {
  // Earnings session is deliberately ignored for both the reference and return.
  const empty={price_change_since_earnings:null,earnings_open_gap:null,price_as_of:null,price_reference_date:null,price_reference_close:null,price_basis:'iex_split_adjusted'};
  const sorted=bars.filter(b=>b.date<=asOf).sort((a,b)=>a.date.localeCompare(b.date));
  const selected=referenceBar(r.earnings_date,sorted);
  const storedClose=finite(options.referenceClose)??finite(r.price_reference_close);
  const referenceClose=storedClose>0?storedClose:selected?.c;
  const referenceDate=typeof options.referenceDate==='string'?options.referenceDate:valid(r.price_reference_date)?r.price_reference_date:selected?.date;
  const current=options.latestPrice||sorted.at(-1);
  if(!(referenceClose>0)||!referenceDate||!current||finite(current.c)===null)return empty;
  return {...empty,price_change_since_earnings:current.c/referenceClose-1,price_as_of:current.date,price_reference_date:referenceDate,price_reference_close:referenceClose};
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
async function splitActions(symbols,start,end){
  const out=new Map();let lastRequest=0;
  for(let i=0;i<symbols.length;i+=1000){
    let token=null;const seen=new Set();
    do{
      const q=new URLSearchParams({symbols:symbols.slice(i,i+1000).join(','),types:'forward_split,reverse_split,unit_split',start,end,limit:'1000',sort:'asc'});
      if(token)q.set('page_token',token);
      const wait=400-(Date.now()-lastRequest);if(wait>0)await sleep(wait);lastRequest=Date.now();
      const data=await request('https://data.alpaca.markets/v1/corporate-actions?'+q,auth());
      const groups=data?.corporate_actions;
      if(!groups||typeof groups!=='object'||!Object.hasOwn(data,'next_page_token'))throw new Error('Invalid Alpaca corporate actions response');
      for(const kind of ['forward_splits','reverse_splits','unit_splits'])for(const action of Array.isArray(groups[kind])?groups[kind]:[]){
        const date=action.ex_date||action.effective_date||action.process_date;
        const id=String(action.id||`${kind}:${date}:${action.old_rate||''}:${action.new_rate||''}`);
        for(const ticker of new Set([action.symbol,action.old_symbol,action.source_symbol,action.new_symbol].filter(x=>typeof x==='string'&&x))){
          if(!out.has(ticker))out.set(ticker,[]);out.get(ticker).push({id,date});
        }
      }
      token=data.next_page_token;if(token&&seen.has(token))throw new Error('Repeated Alpaca corporate action cursor');if(token)seen.add(token);
    }while(token);
  }
  return out;
}
const historySort=(a,b)=>b.earnings_date.localeCompare(a.earnings_date)||a.ticker.localeCompare(b.ticker)||String(b.fiscal_period_end||'').localeCompare(String(a.fiscal_period_end||''));
const forwardSort=(a,b)=>a.earnings_date.localeCompare(b.earnings_date)||a.ticker.localeCompare(b.ticker);
async function main(){
  requireEnv('TRADYTICS_API_KEY');auth();
  const today=day(), cutoff=shift(today,-RETENTION), start=shift(today,-LOOKBACK), end=monthEnd(today), asOf=shift(today,-1);
  let state=await readState({usageCount:0,next:cutoff,through:shift(start,-1),complete:false});
  const historicalFile=await read('reverse-earnings.json',{rows:[]});
  const upcomingFile=await read('upcoming-earnings.json',{rows:[]});
  const history=historicalFile?.rows?.map(r=>({...r,
    price_change_since_earnings:typeof r.price_change_since_earnings==='string'&&r.price_change_since_earnings.endsWith('%')
      ? Number(r.price_change_since_earnings.slice(0,-1))/100 : r.price_change_since_earnings,
    earnings_open_gap:typeof r.earnings_open_gap==='string'&&r.earnings_open_gap.endsWith('%')
      ? Number(r.earnings_open_gap.slice(0,-1))/100 : r.earnings_open_gap,
  }));
  const upcoming=upcomingFile?.rows;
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
  const symbols=historicalTickers(historical);
  const actions=symbols.length?await splitActions(symbols,shift(cutoff,-14),today):new Map();
  const needsReference=r=>{
    const hasReference=valid(r.price_reference_date)&&finite(r.price_reference_close)>0;
    if(!hasReference)return true;
    const known=new Set(Array.isArray(r.price_reference_split_ids)?r.price_reference_split_ids:[]);
    return (actions.get(r.ticker)||[]).some(a=>valid(a.date)&&a.date>r.price_reference_date&&a.date<=today&&!known.has(a.id));
  };
  const referenceRows=historical.filter(needsReference);
  const referenceTickers=historicalTickers(referenceRows);
  // Fetch 120 days plus 14 calendar days for the earliest pre-earnings close, only for rows that need a reference.
  const prices=referenceTickers.length?await bulkBars(referenceTickers,shift(cutoff,-14),asOf,{batchSize:1000,feed:'iex',delayMs:400}):new Map();
  historical=historical.map(r=>{
    if(!needsReference(r)||r.exchange==='OTC')return r;
    const bars=prices.get(r.ticker)||[],reference=referenceBar(r.earnings_date,bars);
    if(!reference)return r;
    const applicable=(actions.get(r.ticker)||[]).filter(a=>valid(a.date)&&a.date>reference.date&&a.date<=today).map(a=>a.id);
    const metrics=priceMetrics(r,bars,asOf,{referenceDate:reference.date,referenceClose:reference.c});
    const next={...r,price_reference_date:reference.date,price_reference_close:reference.c,price_reference_split_ids:applicable,price_basis:'iex_split_adjusted'};
    // The daily job initializes missing values but never rolls back a newer intraday value.
    if(finite(r.price_change_since_earnings)===null&&finite(metrics.price_change_since_earnings)!==null){next.price_change_since_earnings=metrics.price_change_since_earnings;next.price_as_of=metrics.price_as_of;}
    if(!r.price_updated_at&&finite(metrics.price_change_since_earnings)!==null)next.price_as_of=metrics.price_as_of;
    return next;
  });
  const filteredUpcoming=nextUpcoming.filter(r=>r.earnings_date>=today&&r.earnings_date<=end&&!rows.has(key(r)));
  state={...state,next,complete,lastDaily:dailyComplete?today:state.lastDaily};
  await saveState(state);
  const fetchedAt=new Date().toISOString();
  const publishedHistorical=historical.map(r=>({...r,price_change_since_earnings:publishedPercent(r.price_change_since_earnings),earnings_open_gap:publishedPercent(r.earnings_open_gap)}));
  const priceUpdatedAt=await publishedPriceTimestamp();
  await save('reverse-earnings.json',{source:'Tradytics / Alpaca',fetchedAt,...(priceUpdatedAt?{priceUpdatedAt}:{}),rows:publishedHistorical});
  await save('upcoming-earnings.json',{source:'Tradytics',fetchedAt,rows:filteredUpcoming});
  console.log('Historical '+historical.length+'; upcoming '+filteredUpcoming.length+'; price coverage '+historical.filter(r=>r.price_as_of).length+'; backfill '+(complete?'complete':next));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(e=>{console.error(e.message);process.exitCode=1;});

import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { day, key, priceMetrics } from './update.mjs';

const file = resolve('data/reverse-earnings.json');
const finite = value => typeof value === 'number' && Number.isFinite(value) ? value : null;
const parsePercent = value => {
  if (typeof value === 'number' && Number.isFinite(value)) return value / 100;
  if (typeof value !== 'string') return null;
  const normalized = value.replace(/%$/, '').trim();
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed / 100 : null;
};
const pct = value => Number.isFinite(value) ? `${(value * 100).toFixed(2)}%` : null;
const etParts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const clock = date => { const p = Object.fromEntries(etParts.formatToParts(date).map(x => [x.type, x.value])); return Number(p.hour) * 60 + Number(p.minute); };
const validTicker = ticker => /^[A-Z0-9][A-Z0-9.\-]*$/.test(ticker);
const env = name => { const value = process.env[name]?.trim(); if (!value) throw new Error(`Missing ${name}`); return value; };
const PRICE_MAX_BATCH = 1000; // Alpaca latest-bars API caps symbols at 1,000 per request.

async function latestBars(tickers) {
  const result = new Map();
  const headers = { 'APCA-API-KEY-ID': env('ALPACA_API_KEY'), 'APCA-API-SECRET-KEY': env('ALPACA_API_SECRET') };
  for (let i = 0; i < tickers.length; i += PRICE_MAX_BATCH) {
    const symbols = tickers.slice(i, i + PRICE_MAX_BATCH);
    const url = new URL('https://data.alpaca.markets/v2/stocks/bars/latest');
    url.searchParams.set('symbols', symbols.join(','));
    url.searchParams.set('feed', 'iex');
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(60000) });
    if (!response.ok) throw new Error(`Alpaca latest bars HTTP ${response.status}`);
    const body = await response.json();
    if (!body?.bars || typeof body.bars !== 'object') throw new Error('Invalid Alpaca latest bars response');
    for (const [ticker, bar] of Object.entries(body.bars)) {
      const timestamp = Date.parse(bar?.t);
      if (!Number.isFinite(timestamp) || !Number.isFinite(bar?.c)) continue;
      result.set(ticker, { date: new Date(timestamp), c: bar.c });
    }
  }
  return result;
}

async function main() {
  const payload = JSON.parse(await readFile(file, 'utf8'));
  if (!Array.isArray(payload.rows)) throw new Error('Invalid reverse earnings JSON');
  if (process.argv.includes('--if-fresh')) {
    const minutesIndex = process.argv.indexOf('--minutes');
    const minutes = minutesIndex >= 0 ? Number(process.argv[minutesIndex + 1]) : 15;
    if (!Number.isFinite(minutes) || minutes < 0) throw new Error('Invalid freshness interval');
    const timestamp = Date.parse(payload.priceUpdatedAt || '');
    const age = Date.now() - timestamp;
    const fresh = Number.isFinite(timestamp) && age >= 0 && age < minutes * 60 * 1000;
    if (process.env.GITHUB_OUTPUT) {
      const { appendFile } = await import('node:fs/promises');
      await appendFile(process.env.GITHUB_OUTPUT, `fresh=${fresh}\n`);
    }
    console.log(fresh ? 'Recent successful price update; skipping.' : 'Prices are stale; continuing.');
    return;
  }
  const now = new Date(), nowMs = now.getTime(), today = day(now);
  const minute = clock(now);
  if (minute < 240 || minute > 1215) { console.log('Outside configured ET price-update window; no changes.'); return; }
  const eligible = payload.rows.filter(r => validTicker(r.ticker) && r.exchange !== 'OTC'
    && typeof r.price_reference_date === 'string' && finite(r.price_reference_close) > 0);
  const tickers = [...new Set(eligible.map(r => r.ticker))].sort();
  const latest = await latestBars(tickers);
  const usable = new Map([...latest].filter(([, bar]) => day(bar.date) === today && clock(bar.date) >= 240 && clock(bar.date) <= 1215 && nowMs - bar.date.getTime() <= 30 * 60 * 1000));

  let updated = 0;
  const rows = payload.rows.map(row => {
    const bar = usable.get(row.ticker);
    if (!bar || typeof row.price_reference_date !== 'string' || !(finite(row.price_reference_close) > 0) || row.exchange === 'OTC') return row;
    const metrics = priceMetrics(row, [], today, {
      referenceDate: row.price_reference_date,
      referenceClose: row.price_reference_close,
      latestPrice: { c: bar.c, date: bar.date.toISOString() },
    });
    if (!(metrics.price_reference_close > 0) || !Number.isFinite(metrics.price_change_since_earnings)) return row;
    updated++;
    return { ...row, price_reference_close: metrics.price_reference_close,
      price_change_since_earnings: pct(metrics.price_change_since_earnings),
      price_as_of: metrics.price_as_of, price_updated_at: now.toISOString(),
      price_basis: 'iex_split_adjusted' };
  });
  if (!updated) { console.log('No fresh IEX bars; existing prices preserved.'); return; }
  const next = { ...payload, ...(updated ? { priceUpdatedAt: now.toISOString() } : {}), rows };
  await atomicWrite(file,next);
  const historyFile=resolve('data/earnings/historical.json');
  try {
    const history=JSON.parse(await readFile(historyFile,'utf8'));
    if(Array.isArray(history)){
      const priceByKey=new Map(rows.filter(r=>r.price_updated_at===now.toISOString()).map(r=>[key(r),r]));
      const updatedHistory=history.map(r=>{
        const published=priceByKey.get(key(r));
        if(!published)return r;
        return {...r,price_change_since_earnings:parsePercent(published.price_change_since_earnings),price_as_of:published.price_as_of,
          price_updated_at:published.price_updated_at,price_reference_date:published.price_reference_date,
          price_reference_close:published.price_reference_close,price_basis:published.price_basis};
      });
      await atomicWrite(historyFile,updatedHistory);
    }
  } catch(error) { if(error.code!=='ENOENT')throw error; }
  console.log(`Updated intraday prices for ${updated} earnings rows.`);
}

async function atomicWrite(path,value){
  await mkdir(dirname(path),{recursive:true});
  await writeFile(path+'.tmp',JSON.stringify(value,null,2)+'\n');
  await rename(path+'.tmp',path);
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });

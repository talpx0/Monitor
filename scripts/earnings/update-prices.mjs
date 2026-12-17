import { readFile, writeFile, rename } from 'node:fs/promises';
import { resolve } from 'node:path';
import { bulkBars, day, priceMetrics, shift } from './update.mjs';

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
  const eligible = payload.rows.filter(r => ['before_open', 'after_close'].includes(r.session) && validTicker(r.ticker) && r.exchange !== 'OTC');
  const tickers = [...new Set(eligible.map(r => r.ticker))].sort();
  const latest = await latestBars(tickers);
  const usable = new Map([...latest].filter(([, bar]) => day(bar.date) === today && clock(bar.date) >= 240 && clock(bar.date) <= 1215 && nowMs - bar.date.getTime() <= 30 * 60 * 1000));

  // Bootstrap the reference close once for older rows; subsequent runs reuse it.
  const missing = eligible.filter(r => !(finite(r.price_reference_close) > 0)).map(r => r.ticker);
  const baselines = new Map();
  if (missing.length) {
    const symbols = [...new Set(missing)].sort();
    const start = shift(today, -125);
    const daily = await bulkBars(symbols, start, today, { batchSize: 1000, feed: 'iex', delayMs: 400 });
    for (const [ticker, bars] of daily) baselines.set(ticker, bars);
  }

  let updated = 0, initialized = 0;
  const rows = payload.rows.map(row => {
    let nextRow = row;
    if (!(finite(row.price_reference_close) > 0)) {
      const baselineMetrics = priceMetrics(row, baselines.get(row.ticker) || [], today, {
        existingOpenGap: parsePercent(row.earnings_open_gap),
      });
      if (baselineMetrics.price_reference_close > 0) {
        nextRow = { ...row, price_reference_close: baselineMetrics.price_reference_close };
        initialized++;
      }
    }
    const bar = usable.get(row.ticker);
    if (!bar || !['before_open', 'after_close'].includes(row.session) || row.exchange === 'OTC') return nextRow;
    const reference = finite(nextRow.price_reference_close);
    const metrics = priceMetrics(nextRow, baselines.get(row.ticker) || [], today, {
      referenceClose: reference,
      existingOpenGap: parsePercent(row.earnings_open_gap),
      latestPrice: { c: bar.c, date: bar.date.toISOString() },
    });
    if (!(metrics.price_reference_close > 0) || !Number.isFinite(metrics.price_change_since_earnings)) return nextRow;
    updated++;
    return { ...row, price_reference_close: metrics.price_reference_close,
      price_change_since_earnings: pct(metrics.price_change_since_earnings),
      earnings_open_gap: pct(metrics.earnings_open_gap), price_as_of: metrics.price_as_of,
      price_updated_at: now.toISOString() };
  });
  if (!updated && !initialized) { console.log('No fresh IEX bars; existing prices preserved.'); return; }
  const next = { ...payload, ...(updated ? { priceUpdatedAt: now.toISOString() } : {}), rows };
  await writeFile(file + '.tmp', JSON.stringify(next, null, 2) + '\n');
  await rename(file + '.tmp', file);
  console.log(`Updated intraday prices for ${updated} rows; initialized ${initialized} reference closes.`);
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });

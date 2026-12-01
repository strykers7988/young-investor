// Strategy logic — a line-by-line translation of the group notebook's Python functions
// backtest(), cumulative(), drawdown() and performance(). Same formulas, same data (data.js).

const DEFAULTS = {
  weights: { 'Global equity': 0.60, 'EM equity': 0.15, 'Euro bonds': 0.15, 'Gold': 0.10 },
  rebalance: 'Quarterly',
  costBps: 10,                // 0.1% of the amount traded
  currency: 'EUR',
};
const BENCH_WEIGHTS = { 'Global equity': 1.0 };
const FREQUENCIES = {
  'Monthly': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  'Quarterly': [3, 6, 9, 12],
  'Annual': [12],
  'Never': [],
};

// ---- small statistics helpers (pandas / numpy conventions: sample std, ddof = 1) ----
const sum = a => a.reduce((s, x) => s + x, 0);
const mean = a => sum(a) / a.length;
function cov(a, b) {
  const ma = mean(a), mb = mean(b);
  let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i] - ma) * (b[i] - mb);
  return s / (a.length - 1);
}
const variance = a => cov(a, a);
const std = a => Math.sqrt(variance(a));
const monthOf = d => Number(d.slice(5, 7));

// ---- backtest: drift between rebalancing dates, turnover and transaction costs ----
// rtn: {asset: [monthly returns]}, dates: ['YYYY-MM-DD', ...] (month ends)
function backtest(rtn, dates, assets, targetWeights, rebalanceMonths, transactionCost) {
  const wTarget = assets.map(a => targetWeights[a] || 0);
  let w = wTarget.slice();                                   // weights at the start of the first month
  const out = { rtn: [], turnover: [], tc: [], rtn_net: [] };
  for (let t = 0; t < dates.length; t++) {
    const r = assets.map(a => rtn[a][t]);
    const rp = sum(w.map((wi, i) => wi * r[i]));             // portfolio return in month t
    const wEnd = w.map((wi, i) => wi * (1 + r[i]) / (1 + rp)); // weights at the end of month t (drift)
    let turnover;
    if (rebalanceMonths.includes(monthOf(dates[t]))) {
      turnover = sum(wTarget.map((wt, i) => Math.abs(wt - wEnd[i])));
      w = wTarget.slice();                                   // rebalance: back to target weights
    } else {
      turnover = 0;
      w = wEnd;                                              // no trade: weights keep drifting
    }
    const tc = turnover * transactionCost;
    out.rtn.push(rp);
    out.turnover.push(turnover);
    out.tc.push(tc);
    out.rtn_net.push((1 + rp) * (1 - tc) - 1);
  }
  return out;
}

// previous month end of a 'YYYY-MM-DD' month-end date
function prevMonthEnd(d) {
  const y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7));
  const last = new Date(Date.UTC(y, m - 1, 0));              // day 0 of this month = last day of previous
  return last.toISOString().slice(0, 10);
}

// cumulative value of 1 unit, with a first row = 1 one month before the first return
function cumulative(rtn, dates) {
  const values = [1.0];
  let v = 1.0;
  for (const r of rtn) { v *= (1 + r); values.push(v); }
  return { dates: [prevMonthEnd(dates[0])].concat(dates), values };
}

// drawdown from the high water mark: (HWM - V) / HWM
function drawdown(values) {
  let hwm = -Infinity;
  return values.map(v => { hwm = Math.max(hwm, v); return (hwm - v) / hwm; });
}

function performance(rtn, benchRtn, rf, dates) {
  const ex = rtn.map((r, i) => r - rf[i]);                   // excess return of the portfolio
  const exB = benchRtn.map((r, i) => r - rf[i]);             // excess return of the benchmark
  const active = rtn.map((r, i) => r - benchRtn[i]);         // return above the benchmark

  const annRtn = mean(rtn) * 12;
  const annVol = std(rtn) * Math.sqrt(12);
  const sharpe = mean(ex) / std(ex) * Math.sqrt(12);
  const beta = cov(ex, exB) / variance(exB);
  const alpha = (mean(ex) - beta * mean(exB)) * 12;
  const sdActive = std(active);
  const infoRatio = sdActive > 0 ? mean(active) / sdActive * Math.sqrt(12) : NaN;   // NaN: benchmark vs itself
  const cum = cumulative(rtn, dates);
  const maxDD = Math.max(...drawdown(cum.values));

  return {
    annRtn: annRtn * 100, annVol: annVol * 100, sharpe, beta,
    alpha: alpha * 100, infoRatio, maxDD: maxDD * 100,
    finalValue: cum.values[cum.values.length - 1],
  };
}

// ---- one full run with a set of assumptions (what the page shows) ----
// opts: {weights, rebalance, costBps, currency, from, to}  (from/to = indices into DATA.dates)
function runStrategy(DATA, opts) {
  const o = Object.assign({}, DEFAULTS, opts);
  const from = o.from ?? 0, to = o.to ?? DATA.dates.length - 1;
  const dates = DATA.dates.slice(from, to + 1);
  const src = o.currency === 'USD' ? DATA.rtn_usd : DATA.rtn_eur;
  const rtn = {};
  for (const a of DATA.assets) rtn[a] = src[a].slice(from, to + 1);
  const rf = DATA.rf.slice(from, to + 1);

  const strat = backtest(rtn, dates, DATA.assets, o.weights, FREQUENCIES[o.rebalance], o.costBps / 10000);
  const bench = backtest(rtn, dates, DATA.assets, BENCH_WEIGHTS, [], 0);

  const perf = {
    net: performance(strat.rtn_net, bench.rtn_net, rf, dates),
    gross: performance(strat.rtn, bench.rtn_net, rf, dates),
    bench: performance(bench.rtn_net, bench.rtn_net, rf, dates),
  };
  const cumS = cumulative(strat.rtn_net, dates), cumB = cumulative(bench.rtn_net, dates);
  const nYears = dates.length / 12;
  return {
    dates, strat, bench, perf,
    cum: { dates: cumS.dates, strategy: cumS.values, benchmark: cumB.values },
    dd: { strategy: drawdown(cumS.values), benchmark: drawdown(cumB.values) },
    stats: {
      nRebalances: strat.turnover.filter(x => x > 0).length,
      turnoverPerYear: sum(strat.turnover) / nYears,
      costPerYear: (mean(strat.rtn) - mean(strat.rtn_net)) * 12,
      nMonths: dates.length,
    },
  };
}

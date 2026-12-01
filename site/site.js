// Young Investor monitor — the interface. Reads the assumptions, runs strategy.js and draws the results.
// Every change is shown at once: figures count to their new value and the lines glide to their new path.

const ASSETS = {
  'Global equity': { name: 'World equities', ticker: 'URTH', short: 'World', css: '--a0' },
  'EM equity':     { name: 'Emerging markets', ticker: 'EEM', short: 'EM', css: '--a1' },
  'Euro bonds':    { name: 'Euro gov. bonds', ticker: 'EUNH.DE', short: 'Bonds', css: '--a2', light: true },
  'Gold':          { name: 'Gold', ticker: 'GLD', short: 'Gold', css: '--a3', light: true },
};
// risk profiles: the prospectus portfolio plus alternatives to compare it with (weights in %)
const PROFILES = {
  'Cautious':   [30, 10, 45, 15],
  'Balanced':   [45, 10, 30, 15],
  'Prospectus': [60, 15, 15, 10],
  'Growth':     [70, 20, 5, 5],
  'All equity': [80, 20, 0, 0],
};
const FREQ_NOTES = { Monthly: 'every month end', Quarterly: 'each quarter', Annual: 'every December', Never: 'buy-and-hold' };
const COST_LEVELS = [0, 10, 25, 50, 100];

const $ = id => document.getElementById(id);
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const minus = s => String(s).replace('-', '−');
const fmtM = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const LAST = DATA.dates.length - 1;
const idxOf = ym => DATA.dates.findIndex(d => d.startsWith(ym));
const now = () => Date.now();          // (window.performance is shadowed by the notebook's performance())
const ease = p => 1 - Math.pow(1 - p, 3);
// next animation frame, or a short timer when the browser pauses frames (hidden tab or pane)
function tick(fn) { let done = false; const go = () => { if (!done) { done = true; fn(); } }; requestAnimationFrame(go); setTimeout(go, 34); }

const state = {};
function setDefaults() {
  state.weights = {};
  DATA.assets.forEach((a, i) => { state.weights[a] = PROFILES.Prospectus[i]; });
  state.rebalance = DEFAULTS.rebalance;
  state.costBps = DEFAULTS.costBps;
  state.currency = DEFAULTS.currency;
  state.from = 0;
  state.to = LAST;
}
const weightList = () => DATA.assets.map(a => state.weights[a]);
const activeProfile = () => Object.keys(PROFILES).find(p => PROFILES[p].every((w, i) => w === weightList()[i])) || null;
const WINDOWS = [
  ['Full sample', 0, LAST],
  ['Last 10 years', idxOf('2016-01'), LAST],
  ['Last 5 years', idxOf('2021-01'), LAST],
  ['2012–2019', 0, idxOf('2019-12')],
  ['Since 2020', idxOf('2020-01'), LAST],
];

// a profile can be preselected from the briefing page: monitor.html?profile=Growth
(function readQuery() {
  setDefaults();
  const p = new URLSearchParams(window.YI_QUERY ?? location.search).get('profile');
  if (p && PROFILES[p]) DATA.assets.forEach((a, i) => { state.weights[a] = PROFILES[p][i]; });
})();

// ======================================================== controls
function seg(id, items, opts) {
  const box = $(id);
  box.innerHTML = items.map(([v, label]) =>
    `<button type="button" role="${opts.role || 'radio'}" data-v="${v}">${label}</button>`).join('');
  box.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { opts.pick(b.dataset.v); schedule(); }));
}

function buildControls() {
  seg('profiles', Object.keys(PROFILES).map(p => [p, p]), {
    pick: p => DATA.assets.forEach((a, i) => { state.weights[a] = PROFILES[p][i]; }),
  });
  $('alloc').innerHTML = DATA.assets.map(a =>
    `<i style="background:var(${ASSETS[a].css})" class="${ASSETS[a].light ? 'light' : ''}"></i>`).join('');
  $('weights').innerHTML = DATA.assets.map((a, i) => `
    <div class="weight">
      <span class="sw" style="background:var(${ASSETS[a].css})"></span>
      <label for="w${i}">${ASSETS[a].name} <span class="muted">${ASSETS[a].ticker}</span></label>
      <output id="wo${i}" for="w${i}"></output>
      <input type="range" id="w${i}" min="0" max="100" step="1">
    </div>`).join('');
  DATA.assets.forEach((a, i) => $('w' + i).addEventListener('input', e => { state.weights[a] = Number(e.target.value); schedule(); }));

  seg('rebalance', Object.keys(FREQUENCIES).map(f => [f, f]), { pick: v => { state.rebalance = v; } });
  $('cost').addEventListener('input', e => { state.costBps = Number(e.target.value); schedule(); });
  seg('currency', [['EUR', 'Euros'], ['USD', 'Dollars']], { pick: v => { state.currency = v; } });
  seg('windows', WINDOWS.map(([n], i) => [i, n]), { role: 'button', pick: i => { state.from = WINDOWS[i][1]; state.to = WINDOWS[i][2]; } });
  const opts = DATA.dates.map((d, i) => `<option value="${i}">${fmtM(d)}</option>`).join('');
  $('from').innerHTML = opts; $('to').innerHTML = opts;
  $('from').addEventListener('change', e => { state.from = Number(e.target.value); schedule(); });
  $('to').addEventListener('change', e => { state.to = Number(e.target.value); schedule(); });

  $('reset').addEventListener('click', () => { setDefaults(); schedule(); });
  $('replay').addEventListener('click', replay);
  $('pdf').addEventListener('click', printMemo);
  $('pdf-foot').addEventListener('click', printMemo);
  $('pdf-link').addEventListener('click', e => { e.preventDefault(); printMemo(); });
  addEventListener('beforeprint', () => fillMemo(memoImages));
  $('method-toggle').addEventListener('click', () => {
    const body = $('method-body'), open = body.hidden;
    body.hidden = !open;
    $('method-toggle').textContent = open ? 'Hide' : 'Show';
    $('method-toggle').setAttribute('aria-expanded', String(open));
  });
  document.querySelectorAll('a[href="#method"]').forEach(a => a.addEventListener('click', () => {
    if ($('method-body').hidden) $('method-toggle').click();
  }));

  const k = [['ret', 'Annual return'], ['vol', 'Volatility'], ['sharpe', 'Sharpe ratio'], ['dd', 'Max drawdown'], ['fv', 'Value of 1 EUR']];
  $('kpis').innerHTML = k.map(([id, label]) =>
    `<div><dt id="k-${id}-l">${label}</dt><dd><span id="k-${id}">–</span><small id="k-${id}-u"></small></dd><span class="vs" id="k-${id}-vs"></span></div>`).join('');
}

function syncControls() {
  DATA.assets.forEach((a, i) => { $('w' + i).value = state.weights[a]; $('wo' + i).textContent = state.weights[a] + '%'; });
  const prof = activeProfile();
  const mark = (id, test, attr = 'aria-checked') =>
    $(id).querySelectorAll('button').forEach(b => b.setAttribute(attr, String(test(b.dataset.v))));
  mark('profiles', v => v === prof);
  mark('rebalance', v => v === state.rebalance);
  mark('currency', v => v === state.currency);
  mark('windows', i => WINDOWS[i][1] === state.from && WINDOWS[i][2] === state.to, 'aria-pressed');
  $('cost').value = state.costBps;
  $('cost-out').textContent = `${state.costBps} bps · ${(state.costBps / 100).toFixed(2)}%`;
  $('from').value = state.from; $('to').value = state.to;

  const total = weightList().reduce((s, w) => s + w, 0);
  [...$('alloc').children].forEach((el, i) => {
    const w = weightList()[i];
    el.style.flexGrow = w;
    el.textContent = w >= 9 ? `${ASSETS[DATA.assets[i]].short} ${w}%` : '';
  });
  const sum = $('weight-sum');
  if (total === 100) { sum.className = 'sum ok'; sum.textContent = 'Weights add up to 100%.'; }
  else { sum.className = 'sum bad'; sum.textContent = `Weights add up to ${total}%: ${total > 100 ? 'remove' : 'add'} ${Math.abs(total - 100)} points.`; }

  const d = defaults();
  $('controls-sub').textContent = d.all ? 'Prospectus portfolio, as in the notebook'
    : `${prof ? prof + ' profile' : 'Your own mix'} · changed from the prospectus`;
  $('case').textContent = DATA.assets.map(a => `${ASSETS[a].short} ${state.weights[a]}%`).join(' · ') +
    ` · ${state.rebalance.toLowerCase()} · ${state.costBps} bps · in ${state.currency} · ` +
    `${fmtM(DATA.dates[state.from])} – ${fmtM(DATA.dates[state.to])}`;
}

function defaults() {
  const d = {
    weights: weightList().every((w, i) => w === PROFILES.Prospectus[i]),
    rebalance: state.rebalance === DEFAULTS.rebalance, cost: state.costBps === DEFAULTS.costBps,
    currency: state.currency === DEFAULTS.currency, period: state.from === 0 && state.to === LAST,
  };
  d.all = Object.values(d).every(Boolean);
  return d;
}

// ======================================================== run and render
function opts(extra) {
  const weights = {};
  DATA.assets.forEach(a => { weights[a] = state.weights[a] / 100; });
  return Object.assign({ weights, rebalance: state.rebalance, costBps: state.costBps,
                         currency: state.currency, from: state.from, to: state.to }, extra);
}

// a slider fires many times a frame: compute once per frame
let pending = false;
function schedule() {
  syncControls();
  if (pending) return;
  pending = true;
  const run = () => { if (!pending) return; pending = false; refresh(); };
  tick(run);
}

let current = null;
function refresh() {
  syncControls();
  const total = weightList().reduce((s, w) => s + w, 0);
  const months = state.to - state.from + 1;
  const canvas = document.querySelector('.canvas'), title = document.querySelector('.title');
  if (total !== 100 || months < 24) {
    canvas.classList.add('is-invalid'); title.classList.add('is-warning');
    $('verdict').textContent = total !== 100 ? `The weights add up to ${total}%, not 100%.` : `${months} months is too short a window.`;
    $('verdict-sub').textContent = total !== 100
      ? `${total > 100 ? 'Take away' : 'Add'} ${Math.abs(total - 100)} percentage points, or pick a risk profile.`
      : 'Choose at least 24 months: shorter samples give unreliable statistics.';
    $('pdf').disabled = true; $('pdf-foot').disabled = true;
    return;
  }
  canvas.classList.remove('is-invalid'); title.classList.remove('is-warning');
  $('pdf').disabled = false; $('pdf-foot').disabled = false;
  current = analyse();
  render(current);
}

// everything the screen and the memo show, from one set of assumptions
function analyse() {
  const res = runStrategy(DATA, opts());
  res.freq = Object.keys(FREQUENCIES).map(f => [f, runStrategy(DATA, opts({ rebalance: f }))]);
  const levels = [...new Set(COST_LEVELS.concat([state.costBps]))].sort((x, y) => x - y);
  res.costs = levels.map(c => [c, runStrategy(DATA, opts({ costBps: c }))]);
  res.fx = ['EUR', 'USD'].map(c => [c, runStrategy(DATA, opts({ currency: c }))]);
  const fx0 = DATA.fx[state.from], fx1 = DATA.fx[state.to + 1];
  res.fxMove = { fx0, fx1, d0: DATA.fx_dates[state.from], d1: DATA.fx_dates[state.to + 1], chg: (fx1 / fx0 - 1) * 100 };
  res.verdict = verdict(res);
  return res;
}

function verdict(res) {
  const cur = state.currency, n = res.perf.net, b = res.perf.bench;
  const volCut = 1 - n.annVol / b.annVol, gap = n.annRtn - b.annRtn;
  return {
    head: `1 ${cur} grows to ${n.finalValue.toFixed(2)} ${cur}, with ${Math.abs(volCut * 100).toFixed(0)}% ` +
          `${volCut >= 0 ? 'less' : 'more'} volatility than the market.`,
    sub: `${gap >= 0 ? 'Ahead of' : 'Behind'} 100% MSCI World by ${Math.abs(gap).toFixed(2)} pp a year; Sharpe ratio ` +
         `${n.sharpe.toFixed(2)} against ${b.sharpe.toFixed(2)}; worst fall ${n.maxDD.toFixed(2)}% against ${b.maxDD.toFixed(2)}%.` +
         (defaults().all ? ' Prospectus assumptions: these are the notebook’s numbers.' : ''),
  };
}

function render(res) {
  const cur = state.currency, n = res.perf.net, b = res.perf.bench;
  $('verdict').textContent = res.verdict.head;
  $('verdict-sub').textContent = res.verdict.sub;

  const kpi = (id, val, bench, dec, unit, lowerBetter, label) => {
    if (label) $(`k-${id}-l`).textContent = label;
    count($(`k-${id}`), val, dec);
    $(`k-${id}-u`).textContent = unit;
    const d = val - bench, good = lowerBetter ? d < 0 : d > 0;
    $(`k-${id}-vs`).innerHTML = `<span class="delta ${Math.abs(d) < 5e-3 ? '' : good ? 'good' : 'bad'}">` +
      `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(dec)}${unit === '%' ? ' pp' : ''}</span> vs ${bench.toFixed(dec)}${unit === '%' ? '%' : ''}`;
  };
  kpi('ret', n.annRtn, b.annRtn, 2, '%', false);
  kpi('vol', n.annVol, b.annVol, 2, '%', true);
  kpi('sharpe', n.sharpe, b.sharpe, 2, '', false);
  kpi('dd', n.maxDD, b.maxDD, 2, '%', true);
  kpi('fv', n.finalValue, b.finalValue, 2, '', false, `Value of 1 ${cur}`);

  drawCharts(res);

  $('perf-sub').textContent = `${fmtM(res.dates[0])} – ${fmtM(res.dates[res.dates.length - 1])}, ${res.stats.nMonths} monthly returns in ${cur}`;
  $('perf').innerHTML = perfTable(res, true);

  const maxTO = Math.max(...res.freq.map(([, r]) => r.stats.turnoverPerYear), 1e-9);
  rank('freq', res.freq.map(([f, r]) => ({
    v: f, on: f === state.rebalance, name: f, note: FREQ_NOTES[f],
    bar: r.stats.turnoverPerYear / maxTO, barLabel: `${(r.stats.turnoverPerYear * 100).toFixed(2)}% turnover a year`,
    val: r.perf.net.annRtn.toFixed(2) + '%', valNote: 'net a year',
  })), v => { state.rebalance = v; });

  const maxC = Math.max(...res.costs.map(([, r]) => r.stats.costPerYear), 1e-9);
  rank('costs', res.costs.map(([c, r]) => ({
    v: c, on: c === state.costBps, name: `${c} bps`, note: `${(c / 100).toFixed(2)}% per trade`,
    bar: r.stats.costPerYear / maxC, barLabel: `costs ${(r.stats.costPerYear * 100).toFixed(3)}% a year`,
    val: r.perf.net.annRtn.toFixed(2) + '%', valNote: 'net a year',
  })), v => { state.costBps = Number(v); });
  $('costs-foot').textContent = state.rebalance === 'Never'
    ? 'Never rebalanced, the portfolio never trades, so the cost per trade does not matter.'
    : `At ${state.rebalance.toLowerCase()} rebalancing the portfolio trades ${(res.stats.turnoverPerYear * 100).toFixed(2)}% of its value a year, on ${res.stats.nRebalances} dates.`;

  const maxV = Math.max(...res.fx.map(([, r]) => r.perf.net.annVol));
  rank('fx', res.fx.map(([c, r]) => ({
    v: c, on: c === state.currency, name: c === 'EUR' ? 'In euros' : 'In dollars', note: c === 'EUR' ? 'our client' : 'a US investor',
    bar: r.perf.net.annVol / maxV, barLabel: `volatility ${r.perf.net.annVol.toFixed(2)}%`,
    val: r.perf.net.annRtn.toFixed(2) + '%', valNote: 'a year',
  })), v => { state.currency = v; });
  $('fx-foot').textContent = fxSentence(res.fxMove);
}

function fxSentence(m) {
  return `EUR/USD went from ${m.fx0.toFixed(4)} (${fmtM(m.d0)}) to ${m.fx1.toFixed(4)} (${fmtM(m.d1)}), ${minus(m.chg.toFixed(1))}%. ` +
    (m.chg < 0 ? 'The euro lost value against the dollar, which raised the euro value of the dollar funds.'
               : 'The euro gained against the dollar, which cut the euro value of the dollar funds.');
}

function perfTable(res, keys) {
  const cur = state.currency, n = res.perf.net, b = res.perf.bench, g = res.perf.gross;
  const rows = [['Annualized return (%)', 'annRtn'], ['Annualized volatility (%)', 'annVol'], ['Sharpe ratio', 'sharpe'],
                ['Beta', 'beta'], ['Alpha (% per year)', 'alpha'], ['Information ratio', 'infoRatio'],
                ['Maximum drawdown (%)', 'maxDD'], [`Final value of 1 ${cur}`, 'finalValue']];
  const cell = (p, k, bench) => (bench && (k === 'alpha' || k === 'infoRatio')) || Number.isNaN(p[k]) ? '–' : minus(p[k].toFixed(2));
  const key = (c, dash) => keys ? `<span class="key${dash ? ' key--dash' : ''}" style="color:var(${c})"></span>` : '';
  return `<thead><tr><th scope="col"><span class="sr">Measure</span></th>` +
    `<th scope="col">${key('--strategy')}Strategy, net</th><th scope="col">Strategy, gross</th>` +
    `<th scope="col">${key('--bench', true)}Benchmark</th></tr></thead><tbody>` +
    rows.map(([l, k]) => `<tr><td>${l}</td><td class="strong">${cell(n, k)}</td><td>${cell(g, k)}</td><td>${cell(b, k, true)}</td></tr>`).join('') +
    '</tbody>';
}

// ranked rows, updated in place so the bars slide instead of being redrawn
function rank(id, rows, pick) {
  const box = $(id);
  const sameKeys = box.children.length === rows.length &&
    rows.every((r, i) => box.children[i].firstElementChild.dataset.v === String(r.v));
  if (!sameKeys) {
    box.innerHTML = rows.map(r => `<li><button type="button" data-v="${r.v}">
        <span class="rank__name"></span>
        <span class="rank__mid"><span class="rank__bar"><s></s></span><em></em></span>
        <span class="rank__val"></span></button></li>`).join('');
    box.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { pick(b.dataset.v); schedule(); }));
  }
  rows.forEach((r, i) => {
    const b = box.children[i].firstElementChild;
    b.setAttribute('aria-pressed', String(r.on));
    b.querySelector('.rank__name').innerHTML = `${r.name}<small>${r.note}</small>`;
    b.querySelector('s').style.width = (r.bar * 100).toFixed(1) + '%';
    b.querySelector('em').textContent = r.barLabel;
    b.querySelector('.rank__val').innerHTML = `${minus(r.val)}<small>${r.valNote}</small>`;
  });
}

// figures count from their last value to the new one
function count(el, to, dec) {
  const from = Number(el.dataset.v ?? to);
  el.dataset.v = to;
  if (reduceMotion || from === to) { el.textContent = minus(to.toFixed(dec)); return; }
  const t0 = now(), dur = 360;
  const step = () => {
    if (Number(el.dataset.v) !== to) return;               // a newer value took over
    const p = Math.min(1, (now() - t0) / dur);
    el.textContent = minus((from + (to - from) * ease(p)).toFixed(dec));
    if (p < 1) tick(step);
  };
  tick(step);
}

// ======================================================== charts: the lines glide to their new path
const CONFIG = { displayModeBar: false, responsive: true };
let shown = null;          // what is on screen now: {x, s, b, ds, db}
let tween = 0, replaying = false;

function layout(yTitle, ySuffix) {
  return {
    margin: { l: 54, r: 52, t: 30, b: 34 },
    paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
    font: { family: "'EB Garamond', Garamond, serif", color: css('--ink-soft'), size: 15 },
    hovermode: 'x unified',
    hoverlabel: { bgcolor: css('--sheet'), bordercolor: css('--rule'), font: { color: css('--ink'), size: 15 } },
    legend: { orientation: 'h', x: 0, y: 1.02, yanchor: 'bottom', font: { color: css('--ink'), size: 15 } },
    xaxis: { showgrid: false, linecolor: css('--rule'), hoverformat: '%b %Y' },
    yaxis: { title: { text: yTitle, font: { size: 15 } }, gridcolor: 'rgba(54,95,133,0.12)', zeroline: false, ticksuffix: ySuffix },
  };
}

function paint(f) {
  const cur = state.currency, x = f.x, end = x.length - 1;
  const L = layout(`Value of 1 ${cur}`, '');
  const label = (y, color) => ({ x: x[end], y, text: y.toFixed(2), showarrow: false, xanchor: 'left', xshift: 6, font: { color, size: 16 } });
  L.annotations = [label(f.s[end], css('--strategy')), label(f.b[end], css('--ink-soft'))];
  L.shapes = [{ type: 'line', xref: 'paper', x0: 0, x1: 1, y0: 1, y1: 1, line: { color: css('--rule'), width: 1, dash: 'dot' } }];
  Plotly.react('chart-cum', [
    { x, y: f.s, name: 'Young Investor portfolio, net of costs', type: 'scatter', mode: 'lines',
      line: { color: css('--strategy'), width: 2.6 }, hovertemplate: `%{y:.2f} ${cur}` },
    { x, y: f.b, name: 'Benchmark: 100% MSCI World', type: 'scatter', mode: 'lines',
      line: { color: css('--bench'), width: 2, dash: 'dash' }, hovertemplate: `%{y:.2f} ${cur}` },
  ], L, CONFIG);

  let iMin = 0;
  f.ds.forEach((v, i) => { if (v < f.ds[iMin]) iMin = i; });
  const D = layout('Drawdown', '%');
  D.annotations = [{ x: x[iMin], y: f.ds[iMin], text: `${minus(f.ds[iMin].toFixed(2))}%, ${fmtM(x[iMin])}`, showarrow: true,
                     arrowhead: 0, arrowcolor: css('--strategy'), ax: 40, ay: 26, font: { color: css('--ink'), size: 15 }, bgcolor: css('--card') }];
  Plotly.react('chart-dd', [
    { x, y: f.ds, name: 'Young Investor portfolio', type: 'scatter', mode: 'lines', fill: 'tozeroy',
      fillcolor: 'rgba(54,95,133,0.16)', line: { color: css('--strategy'), width: 2 }, hovertemplate: '%{y:.2f}%' },
    { x, y: f.db, name: 'Benchmark', type: 'scatter', mode: 'lines',
      line: { color: css('--bench'), width: 2, dash: 'dash' }, hovertemplate: '%{y:.2f}%' },
  ], D, CONFIG);
}

function drawCharts(res) {
  if (typeof Plotly === 'undefined' || replaying) return;
  $('cum-title').textContent = `Growth of 1 ${state.currency}`;
  const neg = a => a.map(d => -d * 100);
  const target = { x: res.cum.dates, s: res.cum.strategy, b: res.cum.benchmark, ds: neg(res.dd.strategy), db: neg(res.dd.benchmark) };
  const from = shown;
  // same months on the axis: glide from what is on screen; otherwise (a new period) redraw at once
  if (reduceMotion || !from || from.x.length !== target.x.length || from.x[0] !== target.x[0]) {
    tween++; shown = target; paint(target); return;
  }
  const id = ++tween, t0 = now(), dur = 420;
  const mix = (a, b, p) => a.map((v, i) => v + (b[i] - v) * p);
  const step = () => {
    if (id !== tween) return;                            // a newer change took over, from where this one is now
    const p = ease(Math.min(1, (now() - t0) / dur));
    shown = { x: target.x, s: mix(from.s, target.s, p), b: mix(from.b, target.b, p),
              ds: mix(from.ds, target.ds, p), db: mix(from.db, target.db, p) };
    paint(shown);
    if (p < 1) tick(step); else shown = target;
  };
  tick(step);
}

// replay: draw the two growth paths month by month, as the investor would have lived them
function replay() {
  if (!current || typeof Plotly === 'undefined' || replaying || reduceMotion) return;
  const res = current, n = res.cum.dates.length, cur = state.currency;
  replaying = true; tween++;
  const L = layout(`Value of 1 ${cur}`, '');
  const ys = res.cum.strategy.concat(res.cum.benchmark);
  L.xaxis.range = [res.cum.dates[0], res.cum.dates[n - 1]];
  L.yaxis.range = [Math.min(...ys) * 0.95, Math.max(...ys) * 1.05];
  L.shapes = [{ type: 'line', xref: 'paper', x0: 0, x1: 1, y0: 1, y1: 1, line: { color: css('--rule'), width: 1, dash: 'dot' } }];
  const t0 = now(), dur = 2600;
  const frame = () => {
    const k = Math.max(2, Math.round(Math.min(1, (now() - t0) / dur) * n));
    const x = res.cum.dates.slice(0, k);
    L.annotations = [{ x: x[k - 1], y: res.cum.strategy[k - 1], text: fmtM(x[k - 1]), showarrow: false, xanchor: 'left', xshift: 8,
                       font: { color: css('--ink'), size: 15 } }];
    Plotly.react('chart-cum', [
      { x, y: res.cum.strategy.slice(0, k), name: 'Young Investor portfolio, net of costs', type: 'scatter', mode: 'lines', line: { color: css('--strategy'), width: 2.6 } },
      { x, y: res.cum.benchmark.slice(0, k), name: 'Benchmark: 100% MSCI World', type: 'scatter', mode: 'lines', line: { color: css('--bench'), width: 2, dash: 'dash' } },
    ], L, CONFIG);
    if (k < n) tick(frame);
    else { replaying = false; shown = null; drawCharts(current); }
  };
  tick(frame);
}

// ======================================================== the memo (PDF)
let memoImages = null;
async function chartImages() {
  const opt = { format: 'png', width: 1100, height: 440, scale: 2 };
  const img = async id => {
    const el = $(id);
    const fig = { data: el.data, layout: Object.assign({}, el.layout, { paper_bgcolor: '#ffffff', plot_bgcolor: '#ffffff',
      font: Object.assign({}, el.layout.font, { size: 17 }) }) };
    return Plotly.toImage(fig, opt);
  };
  return { cum: await img('chart-cum'), dd: await img('chart-dd') };
}

async function printMemo() {
  if (!current) return;
  const btn = $('pdf'), label = btn.textContent;
  btn.disabled = true; btn.textContent = 'Preparing…';
  try {
    tween++; shown = null; drawCharts(current);          // the charts show the final path, not a frame of a glide
    memoImages = await chartImages();
    fillMemo(memoImages);
    await new Promise(r => setTimeout(r, 120));
    window.print();
  } finally { btn.disabled = false; btn.textContent = label; }
}

function fillMemo(images) {
  if (!current) return;
  const res = current, cur = state.currency, n = res.perf.net, b = res.perf.bench;
  const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const prof = activeProfile();
  const d = defaults();
  const kp = (label, v, bv, unit) => `<div><span>${label}</span><b>${minus(v)}${unit}</b><i>Benchmark ${minus(bv)}${unit}</i></div>`;
  const tbl = (head, rows) => `<table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>` +
    rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('') + '</tbody></table>';
  const mark = (on, s) => on ? `<b>${s}</b> (chosen)` : s;

  $('print-root').innerHTML = `<article class="memo">
    <div class="memo__band"><b>Young Investor · portfolio analysis</b><span>2270 Financial Modeling · Nova SBE · Group CI · ${today}</span></div>
    <div class="memo__head">
      <h1>${res.verdict.head}</h1>
      <p class="memo__lead">${res.verdict.sub}</p>
      <div class="memo__kpis">
        ${kp('Annual return', n.annRtn.toFixed(2), b.annRtn.toFixed(2), '%')}
        ${kp('Volatility', n.annVol.toFixed(2), b.annVol.toFixed(2), '%')}
        ${kp('Sharpe ratio', n.sharpe.toFixed(2), b.sharpe.toFixed(2), '')}
        ${kp('Max drawdown', n.maxDD.toFixed(2), b.maxDD.toFixed(2), '%')}
        ${kp(`Value of 1 ${cur}`, n.finalValue.toFixed(2), b.finalValue.toFixed(2), '')}
      </div>
    </div>

    <section>
      <h2>Assumptions</h2>
      ${tbl(['', 'This analysis', 'Prospectus'], [
        ['Weights: world equities (URTH) · EM (EEM) · euro bonds (EUNH.DE) · gold (GLD)',
         `${weightList().join(' · ')}%${prof ? ' (' + prof + ')' : ''}`, '60 · 15 · 15 · 10%'],
        ['Rebalancing', state.rebalance, 'Quarterly'],
        ['Transaction cost', `${state.costBps} bps`, '10 bps'],
        ['Currency', state.currency, 'EUR'],
        ['Monthly returns', `${fmtM(res.dates[0])} – ${fmtM(res.dates[res.dates.length - 1])} (${res.stats.nMonths})`, 'Feb 2012 – Dec 2025 (167)'],
        ['Benchmark', '100% MSCI World (URTH), buy-and-hold, no costs', 'same'],
      ])}
      <p class="note">${d.all ? 'These are the prospectus assumptions: every figure equals the group notebook.'
        : 'Assumptions changed from the prospectus; the method and the data are those of the group notebook.'}</p>
    </section>

    ${images ? `<figure><img src="${images.cum}" alt="Growth of 1 ${cur}: strategy against benchmark">
      <figcaption>Growth of 1 ${cur}: strategy net of costs (solid) against 100% MSCI World (dashed). Source: Yahoo Finance, ECB; own calculations.</figcaption></figure>` : ''}

    <div class="memo__page2">
      ${images ? `<figure><img src="${images.dd}" alt="Drawdowns of strategy and benchmark">
        <figcaption>Drawdown from the previous peak, in %. Source: Yahoo Finance, ECB; own calculations.</figcaption></figure>` : ''}
      <section>
        <h2>Performance measures</h2>
        <table>${perfTable(res, false)}</table>
        <p class="note">Alpha and the information ratio are relative to the benchmark and shown as “–” for the benchmark itself. Beta is not annualized.</p>
      </section>
      <div class="memo__cols">
        <section>
          <h2>Rebalancing compared</h2>
          ${tbl(['Rebalancing', 'Turnover a year', 'Net return'], res.freq.map(([f, r]) =>
            [mark(f === state.rebalance, f), (r.stats.turnoverPerYear * 100).toFixed(2) + '%', r.perf.net.annRtn.toFixed(2) + '%']))}
          <h2>Currency</h2>
          ${tbl(['Counted in', 'Return', 'Volatility'], res.fx.map(([c, r]) =>
            [mark(c === cur, c), r.perf.net.annRtn.toFixed(2) + '%', r.perf.net.annVol.toFixed(2) + '%']))}
          <p class="note">${fxSentence(res.fxMove)}</p>
        </section>
        <section>
          <h2>Cost of trading</h2>
          ${tbl(['Cost per trade', 'Cost a year', 'Net return'], res.costs.map(([c, r]) =>
            [mark(c === state.costBps, c + ' bps'), (r.stats.costPerYear * 100).toFixed(3) + '%', r.perf.net.annRtn.toFixed(2) + '%']))}
          <h2>Method</h2>
          <p class="note">Monthly simple returns from Yahoo Finance adjusted prices, dollar funds converted at EUR/USD; risk-free rate:
            ECB deposit facility rate of the previous month / 12. Weights drift between rebalancing dates; turnover = Σ|w<sub>target</sub> − w<sub>end</sub>|,
            cost = turnover × cost per trade, net return = (1 + R<sub>p</sub>)(1 − tc) − 1. Return = mean × 12; volatility = std × √12;
            Sharpe and information ratio × √12; beta not annualized; alpha × 12; drawdown = (HWM − V)/HWM.</p>
        </section>
      </div>
      <section class="memo__legal">
        <h2>Important information</h2>
        ${DISCLAIMERS.map(t => `<p class="note">${t}</p>`).join('')}
      </section>
      <p class="memo__foot">Source: Yahoo Finance, ECB; own calculations. Group CI: Vincenzo Bove, Matilde Cigliano, Natan Karol Rubin,
        Giada Nascimbeni, Raphaël Reuter, Cosmina Serban.</p>
    </div>
  </article>`;
}

// the same disclaimers as at the foot of every page
const DISCLAIMERS = [
  '<b>Not investment advice.</b> An educational project for the course 2270 Financial Modeling at Nova SBE. Nothing here is a recommendation to buy or sell any security or fund, and it does not consider any person’s circumstances, objectives or tax position.',
  '<b>Simulated results.</b> All figures come from a backtest: they show how a fixed set of rules would have behaved on past prices, not the results of real trading. Past performance is not a reliable indicator of future results; the value of investments can go down as well as up.',
  '<b>Simplified costs.</b> Transaction costs are modelled as a share of the amount traded; taxes, bid-ask spreads and the cost of the first purchase are not included. Fund fees are reflected only as far as they are in the funds’ adjusted prices.',
  '<b>Currency risk.</b> Three of the four funds are priced in US dollars; for a euro investor their value also moves with the EUR/USD exchange rate.',
  '<b>Data.</b> Prices from Yahoo Finance and the risk-free rate from the ECB Data Portal, downloaded once and not updated after 31 December 2025. Third-party data may contain errors.',
];

// ======================================================== start
buildControls();
refresh();

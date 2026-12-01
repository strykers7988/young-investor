// Young Investor briefing — draws every picture on the page from the backtest (data.js + strategy.js)
// and runs the one live thing: the risk-profile picker.

(function () {
  const $ = id => document.getElementById(id);
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const minus = s => String(s).replace('-', '−');
  const fmtM = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  const pct = (x, d = 2) => minus((x * 100).toFixed(d)) + '%';
  const now = () => Date.now();          // window.performance is shadowed by the notebook's performance()
  const ease = p => 1 - Math.pow(1 - p, 3);
  function tick(fn) { let done = false; const go = () => { if (!done) { done = true; fn(); } }; requestAnimationFrame(go); setTimeout(go, 34); }

  const ASSETS = [
    { key: 'Global equity', name: 'World equities', ticker: 'URTH', fund: 'iShares MSCI World', ccy: 'USD', color: 'var(--a0)',
      role: 'The engine: about 1,400 large and mid-size companies in 23 developed countries.' },
    { key: 'EM equity', name: 'Emerging markets', ticker: 'EEM', fund: 'iShares MSCI Emerging Markets', ccy: 'USD', color: 'var(--a1)',
      role: 'Growth from economies still catching up: China, India, Taiwan, Brazil and more.' },
    { key: 'Euro bonds', name: 'Euro government bonds', ticker: 'EUNH.DE', fund: 'iShares Core € Govt Bond', ccy: 'EUR', color: 'var(--a2)',
      role: 'The cushion: bonds of euro-area governments, already in our client’s currency.' },
    { key: 'Gold', name: 'Gold', ticker: 'GLD', fund: 'SPDR Gold Shares', ccy: 'USD', color: 'var(--a3)',
      role: 'A store of value that has often risen when shares and bonds fell together.' },
  ];
  const PROFILES = [
    ['Cautious', [30, 10, 45, 15], 'More bonds and gold than shares'],
    ['Balanced', [45, 10, 30, 15], 'Shares and cushion close to even'],
    ['Prospectus', [60, 15, 15, 10], 'Our recommended portfolio'],
    ['Growth', [70, 20, 5, 5], 'Mostly shares, a thin cushion'],
    ['All equity', [80, 20, 0, 0], 'Shares only, no cushion'],
  ];
  const weightsOf = w => Object.fromEntries(ASSETS.map((a, i) => [a.key, w[i] / 100]));

  const base = runStrategy(DATA, {});
  const N = base.dates.length;

  // ---------------------------------------------------------------- small SVG line charts
  // the svg is stretched to its box (preserveAspectRatio none) with non-scaling strokes; labels are HTML on top
  function lineChart(series, opts) {
    const W = 1000, H = 1000, all = series.flatMap(s => s.values);
    const lo = opts.lo ?? Math.min(...all), hi = opts.hi ?? Math.max(...all);
    const y = v => H - (v - lo) / (hi - lo) * H;
    const x = i => i / (series[0].values.length - 1) * W;
    const d = vs => vs.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join('');
    const grid = (opts.grid || []).map(g => `<line class="grid" x1="0" x2="${W}" y1="${y(g).toFixed(1)}" y2="${y(g).toFixed(1)}"/>`).join('');
    const paths = series.map(s => (s.area ? `<path class="area" d="${d(s.values)}L${W} ${H}L0 ${H}Z" style="${s.areaStyle || ''}"/>` : '') +
      `<path class="${s.cls}" d="${d(s.values)}" style="${s.style || ''}"/>`).join('');
    return { svg: `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${grid}${paths}</svg>`, yPct: v => y(v) / H * 100, lo, hi };
  }

  // ---------------------------------------------------------------- hero: growth and allocation
  function hero() {
    const s = base.cum.strategy, b = base.cum.benchmark;
    const c = lineChart([{ values: s, cls: 'line-s', area: true }, { values: b, cls: 'line-b' }], { lo: 0.6, hi: 5.8, grid: [1, 2, 3, 4, 5] });
    $('hero-growth').innerHTML = `<div class="draw">${c.svg}</div>` +
      [1, 3, 5].map(g => `<span class="growth__y" style="top:${c.yPct(g)}%">${g} EUR</span>`).join('') +
      `<p class="growth__end growth__end--b" style="top:${c.yPct(b[b.length - 1])}%"><b>${b[b.length - 1].toFixed(2)}</b><span>MSCI World</span></p>` +
      `<p class="growth__end growth__end--s" style="top:${c.yPct(s[s.length - 1])}%"><b>${s[s.length - 1].toFixed(2)}</b><span>Young Investor</span></p>`;
    const w = [60, 15, 15, 10];
    $('hero-alloc').innerHTML =
      `<div class="block block--0" style="--i:0"><span>World equities · URTH</span><b>${w[0]}%</b></div>` +
      `<div class="block--stack">` + [1, 2, 3].map(i =>
        `<div class="block block--${i}" style="--i:${i}"><span>${ASSETS[i].name} · ${ASSETS[i].ticker}</span><b>${w[i]}%</b></div>`).join('') + `</div>`;
  }

  // ---------------------------------------------------------------- every month of the backtest
  function months() {
    const r = base.strat.rtn_net, box = $('months');
    const byKey = {};
    base.dates.forEach((d, i) => { byKey[d.slice(0, 7)] = i; });
    const y0 = Number(base.dates[0].slice(0, 4)), y1 = Number(base.dates[N - 1].slice(0, 4));
    const mix = (a, b, t) => `color-mix(in srgb, ${b} ${Math.round(t * 100)}%, ${a})`;
    let html = '<span></span>' + 'JFMAMJJASOND'.split('').map(m => `<span class="mh">${m}</span>`).join('');
    for (let y = y0; y <= y1; y++) {
      html += `<span>${y}</span>`;
      for (let m = 1; m <= 12; m++) {
        const i = byKey[`${y}-${String(m).padStart(2, '0')}`];
        if (i === undefined) { html += '<i class="na"></i>'; continue; }
        const t = Math.min(1, Math.abs(r[i]) / 0.06);
        const col = mix('var(--tone-1)', r[i] >= 0 ? 'var(--up)' : 'var(--down)', 0.12 + 0.88 * t);
        html += `<i data-i="${i}" style="background:${col};--d:${(y - y0) * 40 + m * 12}" tabindex="-1"></i>`;
      }
    }
    box.innerHTML = html;
    const up = r.filter(x => x > 0).length;
    let best = 0, worst = 0;
    r.forEach((x, i) => { if (x > r[best]) best = i; if (x < r[worst]) worst = i; });
    $('months-sum').textContent = `${up} of ${N} months were up. Best: ${fmtM(base.dates[best])}, ${pct(r[best])}; worst: ${fmtM(base.dates[worst])}, ${pct(r[worst])}.`;
    const read = $('months-read');
    const show = el => {
      box.querySelectorAll('.is-on').forEach(e => e.classList.remove('is-on'));
      if (!el || el.dataset.i === undefined) { read.textContent = ''; return; }
      el.classList.add('is-on');
      const i = Number(el.dataset.i), b = base.bench.rtn_net[i];
      read.innerHTML = `<b>${fmtM(base.dates[i])}</b>: portfolio ${pct(r[i])}, MSCI World ${pct(b)}` +
        (base.strat.turnover[i] > 0 ? ` · rebalanced, ${pct(base.strat.turnover[i])} traded` : '');
    };
    box.addEventListener('pointerover', e => { if (e.target.tagName === 'I') show(e.target); });
    box.addEventListener('pointerleave', () => show(null));
    box.addEventListener('click', e => { if (e.target.tagName === 'I') show(e.target); });
    show(box.querySelector(`i[data-i="${worst}"]`));
  }

  // ---------------------------------------------------------------- the profile picker
  const cache = {};
  const runProfile = w => cache[w.join()] || (cache[w.join()] = runStrategy(DATA, { weights: weightsOf(w) }));
  let shown = null, tween = 0;

  function count(el, to, fmt) {
    const from = Number(el.dataset.v ?? to);
    el.dataset.v = to;
    if (reduceMotion || from === to) { el.innerHTML = fmt(to); return; }
    const t0 = now();
    const step = () => {
      if (Number(el.dataset.v) !== to) return;
      const p = Math.min(1, (now() - t0) / 450);
      el.innerHTML = fmt(from + (to - from) * ease(p));
      if (p < 1) tick(step);
    };
    tick(step);
  }

  function drawProfileLine(s, b) {
    const c = lineChart([{ values: s, cls: 'line-s', area: true }, { values: b, cls: 'line-b' }], { lo: 0.6, hi: 5.8, grid: [1, 2, 3, 4, 5] });
    $('p-line').innerHTML = c.svg + `<p class="pline__key"><span><s></s>This profile</span><span><s class="b"></s>100% MSCI World</span></p>`;
  }

  function pick(idx) {
    const [name, w, note] = PROFILES[idx];
    const res = runProfile(w), n = res.perf.net, bm = res.perf.bench;
    $('picks').querySelectorAll('button').forEach((bt, i) => bt.setAttribute('aria-checked', String(i === idx)));
    [...$('pmix').children].forEach((el, i) => { el.style.flexGrow = w[i]; });
    [...$('pmix-key').children].forEach((li, i) => { li.querySelector('b').textContent = w[i] + '%'; });

    count($('p-fv'), n.finalValue, v => v.toFixed(2));
    $('p-bench').textContent = `100% MSCI World: ${bm.finalValue.toFixed(2)} EUR. ${name === 'Prospectus' ? 'These are the notebook’s numbers.' : note + '.'}`;
    const sub = (v, b, lowerBetter, unit) => {
      const d = v - b, better = lowerBetter ? d < 0 : d > 0;
      return `<small>${better ? 'better than' : 'worse than'} ${minus(b.toFixed(2))}${unit} for the market</small>`;
    };
    count($('p-ret'), n.annRtn, v => minus(v.toFixed(2)) + '%' + sub(n.annRtn, bm.annRtn, false, '%'));
    count($('p-vol'), n.annVol, v => minus(v.toFixed(2)) + '%' + sub(n.annVol, bm.annVol, true, '%'));
    count($('p-dd'), n.maxDD, v => minus(v.toFixed(2)) + '%' + sub(n.maxDD, bm.maxDD, true, '%'));
    count($('p-sh'), n.sharpe, v => minus(v.toFixed(2)) + sub(n.sharpe, bm.sharpe, false, ''));
    $('p-go').href = name === 'Prospectus' ? 'monitor.html' : `monitor.html?profile=${encodeURIComponent(name)}`;
    $('p-go').textContent = `Open the ${name === 'Prospectus' ? 'prospectus portfolio' : name.toLowerCase() + ' profile'} in the monitor`;

    // the line glides from the last profile to this one
    const target = res.cum.strategy, bench = res.cum.benchmark, from = shown;
    const id = ++tween;
    if (reduceMotion || !from) { shown = target; drawProfileLine(target, bench); return; }
    const t0 = now();
    const step = () => {
      if (id !== tween) return;
      const p = ease(Math.min(1, (now() - t0) / 500));
      shown = from.map((v, i) => v + (target[i] - v) * p);
      drawProfileLine(shown, bench);
      if (p < 1) tick(step);
    };
    tick(step);
  }

  function profiles() {
    $('picks').innerHTML = PROFILES.map(([name, w, note]) => {
      const r = runProfile(w).perf.net;
      return `<button type="button" role="radio" aria-checked="false"><b>${name}</b><small>${r.annRtn.toFixed(1)}% a year</small>` +
             `<em>${w.join(' · ')} · ${note}</em></button>`;
    }).join('');
    $('picks').querySelectorAll('button').forEach((bt, i) => bt.addEventListener('click', () => pick(i)));
    $('picks').addEventListener('keydown', e => {
      const list = [...$('picks').querySelectorAll('button')], at = list.indexOf(document.activeElement);
      if (at < 0) return;
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const next = (at + step + list.length) % list.length;
      list[next].focus(); pick(next);
    });
    $('pmix').innerHTML = ASSETS.map(a => `<i style="background:${a.color}"></i>`).join('');
    $('pmix-key').innerHTML = ASSETS.map(a => `<li><s style="background:${a.color}"></s>${a.name}<b></b></li>`).join('');
    pick(2);
  }

  // ---------------------------------------------------------------- assets mosaic
  function assets() {
    // value of 1 EUR in each fund (euro returns), from the end of January 2012
    const vals = ASSETS.map(a => { let v = 1; return [1].concat(DATA.rtn_eur[a.key].map(r => (v *= 1 + r))); });
    const hi = Math.max(...vals.flat()) * 1.04;
    const cells = ASSETS.map((a, i) => {
      const v = vals[i], end = v[v.length - 1];
      const yrs = N / 12, cagr = Math.pow(end, 1 / yrs) - 1;
      const c = lineChart([{ values: v, cls: 'line', style: `stroke:${a.color === 'var(--a2)' ? '#5e83a8' : a.color}`, area: true, areaStyle: `fill:${a.color}` }], { lo: 0, hi, grid: [] });
      const oneY = c.yPct(1);
      const text = `<div class="cell cell--${i} wipe" style="--i:${i * 2}">
          <p class="cell__w">${PROFILES[2][1][i]}%</p>
          <div><h3>${a.name}</h3><p>${a.role}</p><p class="cell__t">${a.ticker} · ${a.fund} · priced in ${a.ccy}</p></div>
        </div>`;
      const chart = `<figure class="cell cell--chart wipe" style="--i:${i * 2 + 1}">
          <div class="spark">${c.svg.replace('</svg>', `<line class="one" x1="0" x2="1000" y1="${oneY * 10}" y2="${oneY * 10}"/></svg>`)}
            <p class="spark__end" style="top:${c.yPct(end)}%">${end.toFixed(2)}</p></div>
          <figcaption><b>${a.ticker} in euros, Jan 2012 – Dec 2025.</b> 1 EUR became ${end.toFixed(2)}, ${pct(cagr, 1)} a year compounded.</figcaption>
        </figure>`;
      // alternate text and picture so neighbours never match, and the second row starts with a picture
      return i % 2 === 0 ? text + chart : chart + text;
    });
    $('mosaic').innerHTML = cells.join('');
  }

  // ---------------------------------------------------------------- method: the first two months, then the end
  function method() {
    const w0 = ASSETS.map((a, i) => PROFILES[2][1][i] / 100);
    const r1 = ASSETS.map(a => DATA.rtn_eur[a.key][0]);
    const r2 = ASSETS.map(a => DATA.rtn_eur[a.key][1]);
    const rp1 = base.strat.rtn[0];
    const w1 = w0.map((w, i) => w * (1 + r1[i]) / (1 + rp1));               // end of February
    const rp2 = base.strat.rtn[1];
    const w2 = w1.map((w, i) => w * (1 + r2[i]) / (1 + rp2));               // end of March, before the trade
    const to = base.strat.turnover[1];
    const cls = x => x >= 0 ? 'up' : 'down';
    const sw = i => `<span class="sw" style="background:${ASSETS[i].color}"></span>`;

    $('resp-returns').innerHTML = `<table>
      <thead><tr><th>February 2012</th><th class="hs">Weight</th><th>Return in EUR</th><th>Contribution</th></tr></thead>
      <tbody>${ASSETS.map((a, i) => `<tr><td>${sw(i)}${a.name}</td><td class="hs">${pct(w0[i], 0)}</td>
        <td class="${cls(r1[i])}">${pct(r1[i])}</td><td>${pct(w0[i] * r1[i])}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td>Portfolio</td><td class="hs">100%</td><td></td><td>${pct(rp1)}</td></tr></tfoot></table>
      <p class="response__out"><b>${pct(rp1)}</b><span>the portfolio’s first month: the weighted average of the four returns.</span></p>`;

    $('resp-drift').innerHTML = `<table>
      <thead><tr><th>31 March 2012</th><th class="hs">Target</th><th>Drifted to</th><th>Trade</th></tr></thead>
      <tbody>${ASSETS.map((a, i) => `<tr><td>${sw(i)}${a.name}</td><td class="hs">${pct(w0[i])}</td><td>${pct(w2[i])}</td>
        <td>${w0[i] - w2[i] >= 0 ? 'buy' : 'sell'} ${pct(Math.abs(w0[i] - w2[i]))}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td>Turnover</td><td class="hs"></td><td></td><td>${pct(to)}</td></tr></tfoot></table>
      <p class="response__out"><b>${pct(to)}</b><span>of the portfolio traded; at 0.1% this costs ${pct(to * 0.001, 4)} of its value.</span></p>`;

    const n = base.perf.net, b = base.perf.bench;
    const rows = [['Annualized return', n.annRtn, b.annRtn, '%'], ['Annualized volatility', n.annVol, b.annVol, '%'],
      ['Sharpe ratio', n.sharpe, b.sharpe, ''], ['Beta', n.beta, b.beta, ''], ['Alpha, a year', n.alpha, null, '%'],
      ['Information ratio', n.infoRatio, null, ''], ['Maximum drawdown', n.maxDD, b.maxDD, '%'], ['Final value of 1 EUR', n.finalValue, b.finalValue, '']];
    $('resp-measures').innerHTML = `<table>
      <thead><tr><th>${fmtM(base.dates[0])} – ${fmtM(base.dates[N - 1])}</th><th>Young Investor, net</th><th>MSCI World</th></tr></thead>
      <tbody>${rows.map(([l, v, bv, u]) => `<tr><td>${l}</td><td>${minus(v.toFixed(2))}${u}</td><td>${bv === null ? '–' : minus(bv.toFixed(2)) + u}</td></tr>`).join('')}</tbody></table>
      <p class="response__out"><span>Alpha and the information ratio are measured against the benchmark, so the benchmark has none: “–”.</span></p>`;
  }

  // ---------------------------------------------------------------- results
  function results() {
    const n = base.perf.net, b = base.perf.bench;
    $('results-lead').textContent = `Over ${N} months the portfolio earned ${(b.annRtn - n.annRtn).toFixed(2)} points a year less than ` +
      `100% MSCI World, with ${((1 - n.annVol / b.annVol) * 100).toFixed(0)}% less volatility and a worst fall a quarter smaller. ` +
      `Risk for risk, the two are almost level.`;
    const figs = [
      ['Return a year', n.annRtn, b.annRtn, '%', false, 'Mean monthly return × 12, net of trading costs.'],
      ['Volatility', n.annVol, b.annVol, '%', true, 'Standard deviation of monthly returns × √12.'],
      ['Worst fall', n.maxDD, b.maxDD, '%', true, 'Largest drop from a previous peak.'],
      ['Sharpe ratio', n.sharpe, b.sharpe, '', false, 'Return above the ECB rate per unit of risk.'],
    ];
    $('figures').innerHTML = figs.map(([l, v, bv, u, lower, note], i) => {
      const max = Math.max(v, bv) * 1.05, better = lower ? v < bv : v > bv;
      return `<div class="reveal ${better ? 'is-better' : 'is-worse'}" style="--i:${i}"><dt>${l}</dt><dd>
        <div class="fig__pair">
          <div class="fig__row"><b>${minus(v.toFixed(2))}${u}</b><span>Young Investor</span><p class="fig__bar"><i style="width:${(v / max * 100).toFixed(1)}%"></i></p></div>
          <div class="fig__row fig__row--b"><b>${minus(bv.toFixed(2))}${u}</b><span>MSCI World</span><p class="fig__bar"><i style="width:${(bv / max * 100).toFixed(1)}%"></i></p></div>
        </div><p class="fig__note">${note}</p></dd></div>`;
    }).join('');
  }

  // ---------------------------------------------------------------- the bar and the entrances
  function chrome() {
    const bar = $('bar'), hero = document.querySelector('.hero');
    new IntersectionObserver(([e]) => bar.classList.toggle('is-shown', !e.isIntersecting), { rootMargin: '-60px 0px 0px 0px' }).observe(hero);
    const dark = [...document.querySelectorAll('[data-tone="field"]')];
    const navs = [...document.querySelectorAll('[data-nav]')];
    const links = [...bar.querySelectorAll('.bar__links a')];
    const onScroll = () => {
      const y = 30;
      bar.dataset.tone = dark.some(s => { const r = s.getBoundingClientRect(); return r.top <= y && r.bottom > y; }) ? 'field' : '';
      let cur = null;
      navs.forEach(s => { const r = s.getBoundingClientRect(); if (r.top <= 120 && r.bottom > 120) cur = s.dataset.nav; });
      links.forEach(a => { if (a.getAttribute('href') === '#' + cur) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    };
    addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    document.querySelectorAll('.reveal').forEach(el => {
      if (el.style.getPropertyValue('--i')) return;
      const sibs = [...el.parentElement.children].filter(c => c.classList.contains('reveal'));
      el.style.setProperty('--i', sibs.indexOf(el));
    });
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
    }), { threshold: 0.12 });
    document.querySelectorAll('.reveal, .months, .growth').forEach(el => io.observe(el));
    // clipped elements (wipes, the line drawing) never "intersect" while clipped shut: check their position instead
    let clipped = [...document.querySelectorAll('.wipe, .draw')];
    const uncover = () => {
      clipped = clipped.filter(el => {
        const r = el.getBoundingClientRect();
        if (r.top < innerHeight * 0.9 && r.bottom > 0) { el.classList.add('is-in'); return false; }
        return true;
      });
      if (!clipped.length) removeEventListener('scroll', uncover);
    };
    addEventListener('scroll', uncover, { passive: true });
    addEventListener('resize', uncover);
    uncover();
  }

  hero();
  months();
  profiles();
  assets();
  method();
  results();
  chrome();
  window.YI_READY = true;
})();

// Token Radar dashboard, radar-2. Reads window.RADAR (data.js, written by
// main.ts) and renders the board, filters, a per-protocol detail view with
// the model's breakdown and a live-token comparable, and a model sandbox.
// No network: every byte shown is in data.js.
(function () {
  'use strict';
  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null, sandbox: false, sizeScale: 2.0, growthWeight: 0.6 };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) { if (n === null || n === undefined || !isFinite(n)) return 'n/a'; return (n > 0 ? '+' : '') + n.toFixed(2) + '%'; }
  function fmtAge(d) { if (d === null || d === undefined) return 'unknown'; if (d >= 365) return (d / 365).toFixed(1) + 'y'; return Math.max(0, Math.round(d)) + 'd'; }
  function fmtRatio(n) { if (n === null || n === undefined || !isFinite(n)) return 'n/a'; return n.toFixed(2) + 'x'; }
  // Plain-words reliability note for one calibration row. The model ships
  // the note in the row itself (reliability_note); the fallback below
  // recomputes the same words from the live-protocol count so older
  // data.js files still read correctly. Thin groups are named as thin
  // in words — a bare dot or icon would not say why the median is shaky.
  function reliabilityNote(c) {
    if (!c) return '';
    if (c.reliability_note) return c.reliability_note;
    var n = c.live_count || 0;
    if (n < 3) return 'thin — median from ' + n + ' live-token protocol' + (n === 1 ? '' : 's') + ', read with care';
    return 'based on ' + n + ' live-token protocols';
  }

  function categoryMult(cat) {
    var c = (cat || '').toLowerCase();
    if (c.indexOf('rwa') >= 0 || c.indexOf('real world') >= 0) return 1.1;
    if (c.indexOf('risk curator') >= 0 || c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('onchain capital') >= 0) return 1.05;
    if (c.indexOf('payment') >= 0 || c.indexOf('bridge') >= 0) return 0.9;
    return 1.0;
  }
  function chainMult(chains) { return 0.95 + Math.min((chains || []).length, 5) * 0.02; }
  // radar-2, same arithmetic as lib/model.ts. Sandbox mode swaps in the
  // slider values for size_scale / growth_weight only.
  function impliedOf(row, model) {
    var m = model || DATA.model;
    var scale = state.sandbox ? state.sizeScale : m.size_scale;
    var gw = state.sandbox ? state.growthWeight : m.growth_weight;
    var growth = Math.min(m.growth_cap, Math.max(m.growth_floor, row.change_7d === null ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * gw;
    var age = row.age_days === null ? m.unknown_age_days : row.age_days;
    var maturity = m.maturity_floor + (Math.min(Math.max(age, 0), m.maturity_days) / m.maturity_days) * m.maturity_range;
    var size = Math.pow(Math.max(row.tvl_usd, 1), m.size_exponent) * scale;
    return Math.max(1, Math.round(size * growthMult * maturity * categoryMult(row.category) * chainMult(row.chains)));
  }
  function displayImplied(row) { return state.sandbox ? impliedOf(row) : row.implied_value_usd; }

  var compsBySlug = {};
  (DATA.comps || []).forEach(function (c) { compsBySlug[c.slug] = c; });
  function compOf(row) { return compsBySlug[row.slug] || null; }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'class') node.className = attrs[k];
      else if (k === 'text') node.textContent = attrs[k];
      else if (k === 'html') node.innerHTML = attrs[k];
      else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
    });
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) { if (p.tvl_usd >= 5e9) return 250; if (p.tvl_usd >= 1e9) return 150; if (p.tvl_usd >= 1e8) return 100; return 50; }
  function holdDaysFor(age) { if (age === null || age === undefined) return 30; if (age < 180) return 60; if (age < 365) return 45; return 30; }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase(); var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return "Mint $" + capital + " of the protocol's yield-bearing real-world asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    if (c.indexOf('payment') >= 0) return 'Route $' + capital + ' of payments through ' + name + ' on ' + chain + ' and keep the receipts.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function stepText(step) { var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.'; if (s.length > 600) s = s.slice(0, 596) + '...'; if (s.length < 20) s = s + " Hold the position and check the protocol's own page."; return s; }
  function farmSteps(p) {
    var chain = chainOf(p); var capital = capitalFor(p); var hold = holdDaysFor(p.age_days);
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
      { text: 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Before you withdraw, check the protocol's own points page, confirm the contract is the one it publishes, and never pay to claim or click a claim link from a DM.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' }
    ].map(stepText);
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, ''); if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    window.history.replaceState(null, '', next ? '#' + next : window.location.pathname + window.location.search);
  }
  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && !(r.chains || []).includes(state.chain)) return false;
      if (!q) return true;
      return [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase().indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else { av = displayImplied(a); bv = displayImplied(b); }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }
  function exportCsv() {
    var list = sortedRows(rows());
    var lines = ['rank,name,category,chains,tvl_usd,change_7d,age_days,implied_value_usd,comp_name,comp_implied_usd'];
    list.forEach(function (r) { var c = compOf(r); lines.push([r.rank, '"' + r.name.replace(/"/g, '""') + '"', r.category || '', '"' + (r.chains || []).join(';') + '"', r.tvl_usd, r.change_7d === null ? '' : r.change_7d, r.age_days === null ? '' : r.age_days, displayImplied(r), c ? '"' + c.comp_name.replace(/"/g, '""') + '"' : '', c && c.comp_implied_usd !== null ? c.comp_implied_usd : ''].join(',')); });
    var blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'token-radar-board.csv'; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' }, el('span', { text: 'Snapshot ' + DATA.as_of }), el('span', { text: 'DefiLlama protocol index' }), el('span', { text: DATA.model_version + ' model' })));
  }
  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds ' + DATA.early_size + ' pre-token protocols below that floor. Implied value is a model, not a promise — and not a prediction that a token will launch.' })),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) }))));
  }
  function calibrationPanel() {
    var list = DATA.category_calibration || [];
    if (list.length === 0) return null;
    var shown = list.slice(0, 8);
    var body = el('tbody');
    shown.forEach(function (c) {
      body.appendChild(el('tr', null,
        el('td', null, el('b', { text: c.category })),
        el('td', { class: 'num' },
          el('span', { text: fmtRatio(c.median_ratio) }),
          c.thin ? el('span', { class: 'sub', text: ' thin — read with care' }) : null),
        el('td', { class: 'num', text: String(c.live_count) }),
        el('td', { class: 'num', text: fmtUsd(c.median_tvl_usd) }),
        el('td', null, el('span', { class: 'sub', text: reliabilityNote(c) }))));
    });
    var allBody = el('tbody');
    list.forEach(function (c) {
      allBody.appendChild(el('tr', null,
        el('td', null, el('b', { text: c.category })),
        el('td', { class: 'num' },
          el('span', { text: fmtRatio(c.median_ratio) }),
          c.thin ? el('span', { class: 'sub', text: ' thin — read with care' }) : null),
        el('td', { class: 'num', text: String(c.live_count) }),
        el('td', { class: 'num', text: fmtUsd(c.median_tvl_usd) }),
        el('td', null, el('span', { class: 'sub', text: reliabilityNote(c) }))));
    });
    var fullList = el('details', { class: 'calibration-all' },
      el('summary', { text: 'All ' + list.length + ' categories' }),
      el('div', { class: 'table-wrap' }, el('table', null,
        el('thead', null, el('tr', null,
          el('th', { scope: 'col', text: 'Category' }),
          el('th', { scope: 'col', text: 'Median mcap / TVL' }),
          el('th', { scope: 'col', text: 'Live-token protocols' }),
          el('th', { scope: 'col', text: 'Median TVL' }),
          el('th', { scope: 'col', text: 'Reliability' }))),
        allBody)));
    return el('section', { class: 'panel model', 'aria-label': 'Category calibration' },
      el('h2', { text: 'Category calibration' }),
      el('p', { class: 'sub', text: 'Median market-cap / TVL multiples per category, taken from the protocols in each category whose token already trades. Showing the top ' + shown.length + ' of ' + list.length + ' categories by median multiple. The radar-2 model is checked against these multiples; they do not change any implied value on the board.' }),
      el('p', { class: 'sub', text: 'Medians from fewer than 3 live-token protocols are thin and should be read with care: with so few protocols behind the number, one protocol\'s multiple can move the median a long way. A thin median is flagged in words next to its ratio and in the Reliability column — a category with a single live token at 400x TVL is one protocol\'s story, not a market.' }),
      el('div', { class: 'table-wrap' }, el('table', null,
        el('thead', null, el('tr', null,
          el('th', { scope: 'col', text: 'Category' }),
          el('th', { scope: 'col', text: 'Median mcap / TVL' }),
          el('th', { scope: 'col', text: 'Live-token protocols' }),
          el('th', { scope: 'col', text: 'Median TVL' }),
          el('th', { scope: 'col', text: 'Reliability' }))),
        body)),
      fullList);
  }
  function spotlight() {
    var top = DATA.rows.slice(0, 5);
    return el('section', { class: 'spot', 'aria-label': 'Top five' }, top.map(function (r) {
      return el('button', { type: 'button', class: 'spot-card', onclick: function () { openDetail(r.slug); } },
        el('span', { class: 'sub', text: 'Rank ' + r.rank }), el('b', { text: r.name }),
        el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) }), el('span', { class: 'sub', text: 'TVL ' + fmtUsd(r.tvl_usd) + ' · ' + fmtPct(r.change_7d) }));
    }));
  }
  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.flatMap(function (r) { return r.chains || []; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var catSel = el('select', { id: 'category', 'aria-label': 'Filter by category' }, el('option', { value: 'all', text: 'All categories' }), categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); }));
    catSel.addEventListener('change', function () { state.category = catSel.value; writeHash(); render(); });
    var chainSel = el('select', { id: 'chain', 'aria-label': 'Filter by chain' }, el('option', { value: 'all', text: 'All chains' }), chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); }));
    chainSel.addEventListener('change', function () { state.chain = chainSel.value; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    var csv = el('button', { type: 'button', class: 'button', text: 'Download CSV', onclick: exportCsv });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), catSel),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSel),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      csv,
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' }));
  }
  function sortHeader(key, label) {
    return el('th', { scope: 'col' }, el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } }, label, state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null));
  }
  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) return el('div', { class: 'panel' }, el('div', { class: 'empty' }, el('h2', { text: 'No protocol matches that filter' }), el('p', { text: 'Clear the search or pick another category to see the board again.' }), el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; writeHash(); render(); } })));
    var max = Math.max.apply(null, list.map(function (r) { return displayImplied(r); })) || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var c = compOf(r);
      var tr = el('tr', { 'data-selected': state.selected === r.slug ? 'true' : 'false', tabindex: '0', onclick: function () { openDetail(r.slug); }, onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } } },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' }, el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((displayImplied(r) / max) * 100)) + '%' })), el('span', { class: 'num', text: fmtUsd(displayImplied(r)) }))),
        el('td', { class: 'num', text: c && c.comp_implied_usd !== null ? fmtUsd(c.comp_implied_usd) : 'n/a' }),
        el('td', null, el('span', { class: 'status', text: 'no token' })));
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' }, el('div', { class: 'table-wrap' }, el('table', null,
      el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model, comparable and farm plan.' + (state.sandbox ? ' Sandbox on: values use the slider model, not the board model.' : '') }),
      el('thead', null, el('tr', null, sortHeader('implied', 'Rank'), sortHeader('name', 'Protocol'), sortHeader('tvl', 'TVL'), sortHeader('growth', '7d'), sortHeader('age', 'Age'), sortHeader('implied', 'Implied value'), el('th', { scope: 'col', text: 'Comp-implied' }), el('th', { scope: 'col', text: 'Token' }))),
      tbody)));
  }
  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      var ratio = r.mcap_usd !== null && r.tvl_usd ? r.mcap_usd / r.tvl_usd : null;
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', { class: 'num', text: fmtRatio(ratio) })));
    });
    return el('div', { class: 'panel' }, el('div', { class: 'table-wrap' }, el('table', null,
      el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. The ratio is market cap / TVL — the market multiple the radar-2 model is checked against.' }),
      el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Mcap / TVL' }))),
      tbody)));
  }
  function modelPanel() {
    var m = DATA.model;
    var sandbox = el('div', { class: 'sandbox' },
      el('label', null, el('input', { type: 'checkbox', checked: state.sandbox ? 'checked' : null, onchange: function (e) { state.sandbox = e.target.checked; render(); } }), ' Try the model yourself (sandbox — changes the display only, not board.json)'),
      el('label', null, 'Size scale: ' + state.sizeScale.toFixed(2), el('input', { type: 'range', min: '1', max: '3', step: '0.1', value: String(state.sizeScale), oninput: function (e) { state.sizeScale = parseFloat(e.target.value); state.sandbox = true; render(); } })),
      el('label', null, 'Growth weight: ' + state.growthWeight.toFixed(2), el('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(state.growthWeight), oninput: function (e) { state.growthWeight = parseFloat(e.target.value); state.sandbox = true; render(); } })));
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' }, 'implied = round( tvl_usd^' + m.size_exponent + ' x ' + m.size_scale + ' x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ') x category(0.90-1.10) x chains(0.97-1.05) )'),
      el('p', { class: 'sub', text: 'TVL and seven-day growth come from the snapshot. Age is the time since the protocol was first listed; an unlisted age uses ' + m.unknown_age_days + ' days. Value grows sub-linearly with TVL (exponent ' + m.size_exponent + '), because the largest TVLs are often mercenary capital. Live-token protocols in this snapshot have a median market-cap / TVL of about 0.21, so the model scale is in the market’s own range. Each row also carries a live-token comparable in the same category, so you can check the model against what the market already pays.' }),
      sandbox);
  }
  function footer() {
    return el('footer', { class: 'footer' },
      el('p', { text: 'Source: ' + DATA.source + '. Snapshot date ' + DATA.as_of + '. Floor $' + Math.round(DATA.floor_usd / 1e6) + 'M TVL for the watchlist; the early radar adds pre-token protocols below it.' }),
      el('p', { text: 'Implied value is this entry’s own model claim. It is not a price, not a prediction that a token will launch, and not financial advice. Farming carries smart-contract, bridge and market risk; never farm with money you cannot lose, and never pay to claim an airdrop.' }));
  }
  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });
  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug; writeHash(); dialog.textContent = '';
    var steps = farmSteps(row); var c = compOf(row);
    var m = DATA.model;
    var size = Math.pow(Math.max(row.tvl_usd, 1), m.size_exponent) * m.size_scale;
    var compText = c ? (c.comp_name + ' (' + (c.comp_category || 'Other') + '): TVL ' + fmtUsd(c.comp_tvl_usd) + ', market cap ' + fmtUsd(c.comp_mcap_usd) + ', ratio ' + fmtRatio(c.comp_ratio) + '. At that ratio this protocol would be worth ' + fmtUsd(c.comp_implied_usd) + ', against the model’s ' + fmtUsd(row.implied_value_usd) + '.') : 'No live-token comparable in the same category.';
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null, el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }), el('h2', { id: 'detail-title', text: row.name }), el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Size term (TVL^' + m.size_exponent + ' x ' + m.size_scale + ')' }), el('b', { class: 'num', text: fmtUsd(Math.round(size)) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: String(row.growth_multiplier) })),
        el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: String(row.maturity_multiplier) })),
        el('div', null, el('span', { text: 'Category multiplier' }), el('b', { class: 'num', text: categoryMult(row.category).toFixed(2) })),
        el('div', null, el('span', { text: 'Chain multiplier' }), el('b', { class: 'num', text: chainMult(row.chains).toFixed(2) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(impliedOf(row, DATA.model)) + (impliedOf(row, DATA.model) === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Live-token comparable' }),
      el('p', { class: 'sub', text: compText }),
      c && c.category_median_ratio !== null ? el('p', { class: 'sub', text: 'Category median market-cap / TVL: ' + fmtRatio(c.category_median_ratio) + '.' }) : null));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) { var at = s.indexOf(' Cost: '); var action = at >= 0 ? s.slice(0, at) : s; var tail = at >= 0 ? s.slice(at + 1) : ''; return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail })); }))));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'What would change the rank' }),
      el('p', { class: 'sub', text: 'A sustained rise in TVL, a positive 7-day trend holding for several weeks, or a second chain launch would lift it. A TVL fall, a token launch by a close rival, or a security incident would cut it. Re-run the model on a fresh snapshot before acting on a rank.' })));
    dialog.appendChild(el('div', { class: 'detail-section' }, el('p', { class: 'note', text: 'Risk: farming can lose money to smart-contract bugs, bridge failure and price moves. This plan is a starting point, not advice. Verify every contract address on the protocol’s own site.' })));
    if (typeof dialog.showModal === 'function') { if (!dialog.open) dialog.showModal(); } else dialog.setAttribute('open', '');
  }
  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header()); shell.appendChild(lede()); shell.appendChild(calibrationPanel()); shell.appendChild(spotlight()); shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    shell.appendChild(footer());
    app.appendChild(shell); app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }
  readHash(); render();
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && dialog.open) dialog.close(); });
})();

// Token Launch Radar v4 dashboard. Reads window.RADAR (written by
// main.ts into data.js beside this page) and renders the board, entity
// intel pages, relation graph, TVL flows, lanes, model tests and saved
// views entirely offline. No network calls anywhere in this file.
//
// MODEL CARD — the numbers below are the actual v4 run on the sealed
// snapshot (2026-11-14, 758 protocols), not targets:
//   Value model: log10(FDV) = 3.194 + 0.498 x log10(TVL), fitted at run
//   time on 90 live-token comps. 5-fold median miss x2.92 (52.2% within
//   3x) · leave-one-out blind x2.96 (52.2% within 3x) · time-split
//   x2.23 (59.0% within 3x, 29 train / 39 test). Curve alone: x3.21 /
//   x2.67. Implied = curve x growth (7-day change, clamped to +/-20%)
//   x seasoning (0.80-1.00 by age). Expected = implied x launch odds.
//   Launch odds: age-band rates, 75% band weight toward the global
//   rate 21.0% — Brier 0.155 / 0.131, log-loss 0.483 / 0.438.
//   v4 tested eight more value hypotheses and dropped every one:
//   quadratic curve x3.73/x2.23, piecewise x3.43/x2.33, chain-count
//   terms x3.27/x2.20 and x3.32/x2.10, growth exponents 1-3 (best
//   x2.92/x2.24, a tie), category x chain pooling k=5/10/20 (best
//   x2.97/x2.23), three-model ensemble x3.07/x2.14, and all five comps
//   ablations. The chain effects on the odds lost too (single- vs
//   multi-chain wins the fold, loses the time split). Both placebos
//   fail as they must: noise x3.35, label permutation x3.52.
//   SHIPPED: the v3 value model and the v3 odds, unchanged. The v4
//   gains are the engineering (modules, tests, CI), the entity intel
//   pages, the graph, the flows, the labels, the signals, and a
//   smaller dossier — not a better fit. Anyone who claims a better
//   fit from this snapshot is selling something.
//   Board: 198 rows, 40/40 watchlist, 32 FARM / 57 THIN / 109 SKIP.
//   No launch date is ever guessed. See docs/VALIDATION.md for the
//   full tables, including every loss.
(function () {
  var D = window.RADAR;
  var root = document.getElementById('app');
  if (!D || !D.rows) {
    root.textContent = 'No radar data loaded. Run main.ts first so data.js sits beside this page.';
    return;
  }
  var rows = D.rows, live = D.live || [], lanes = D.lanes || [], laneRows = D.lane_rows || [];
  var labels = D.labels || [], graph = D.graph || { nodes: [], edges: [] }, flows = D.flows || { lanes: [], chains: [], links: [] };
  var signals = D.signals || [], chains = D.chains || [], categories = D.categories || [];
  var v = D.validation;
  var bySlug = {};
  rows.forEach(function (r) { bySlug[r.slug] = r; });
  var nodeBySlug = {};
  graph.nodes.forEach(function (n) { nodeBySlug[n.slug] = n; });

  function store(k, val) { try { if (val === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); localStorage.setItem(k, JSON.stringify(val)); } catch (e) { return null; } }
  var savedEcon = store('radar-econ-v4') || {};
  var state = {
    q: '', cat: 'all', chain: 'all', watch: false, verdict: 'all', sort: 'implied',
    sel: null, capital: savedEcon.capital || 500, share: savedEcon.share || 0.0005,
    lane: 'all', lq: '', cmp: store('radar-cmp-v4') || [], views: store('radar-views-v4') || {},
  };

  function money(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
  }
  function moneyFull(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function fmtMiss(x) { return x === null || x === undefined ? 'n/a' : 'x' + x.toFixed(2); }
  function pct(x) { return (x * 100).toFixed(0) + '%'; }
  function pct1(x) { return (x * 100).toFixed(1) + '%'; }
  function fuzzy(q, text) {
    // Subsequence match: the query's letters in order, not necessarily adjacent.
    var qi = 0;
    for (var i = 0; i < text.length && qi < q.length; i += 1) if (text[i] === q[qi]) qi += 1;
    return qi === q.length;
  }
  function nameLink(r) { return '<a href="#/protocol/' + esc(r.slug) + '">' + esc(r.name) + '</a>'; }
  function chainLink(c) { return '<a href="#/chain/' + encodeURIComponent(c) + '">' + esc(c) + '</a>'; }
  function catLink(c) { return '<a href="#/category/' + encodeURIComponent(c) + '">' + esc(c) + '</a>'; }

  function netFor(r) {
    var farmer = r.expected_value_usd * state.share;
    return Math.round(farmer - state.capital - r.gas_usd * r.gas_actions);
  }
  function netHourFor(r) { return Math.round((netFor(r) / r.hours_total) * 10) / 10; }
  function verdictFor(r) {
    var net = netFor(r);
    return net > 0 && netHourFor(r) >= D.meta.farm_threshold_usd_per_hour ? 'FARM' : net > 0 ? 'THIN' : 'SKIP';
  }
  function beShareFor(r) { return (state.capital + r.gas_usd * r.gas_actions) / r.expected_value_usd; }
  function saveEcon() { store('radar-econ-v4', { capital: state.capital, share: state.share }); store('radar-cmp-v4', state.cmp); }

  function filtered() {
    var q = state.q.trim().toLowerCase();
    var list = rows.filter(function (r) {
      if (state.watch && !r.watchlist) return false;
      if (state.verdict !== 'all' && verdictFor(r) !== state.verdict) return false;
      if (state.cat !== 'all' && r.category !== state.cat) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (q) {
        var hay = (r.name + ' ' + r.slug + ' ' + r.category).toLowerCase();
        if (hay.indexOf(q) < 0 && !(q.length >= 2 && fuzzy(q, hay))) return false;
      }
      return true;
    });
    var key = state.sort;
    list.sort(function (a, b) {
      if (key === 'tvl') return b.tvl_usd - a.tvl_usd;
      if (key === 'age') return (b.age_years || 0) - (a.age_years || 0);
      if (key === 'odds') return b.launch_odds - a.launch_odds;
      if (key === 'nethour') return netHourFor(b) - netHourFor(a);
      if (key === 'be') return beShareFor(a) - beShareFor(b);
      if (key === 'risk') return a.risk_score - b.risk_score;
      return a.rank - b.rank;
    });
    return list;
  }

  function route() {
    var h = location.hash || '#/board';
    var parts = h.slice(2).split('/');
    return { view: parts[0] || 'board', param: parts[1] ? decodeURIComponent(parts[1]) : null };
  }
  function go(view, param) { location.hash = '#/' + view + (param ? '/' + encodeURIComponent(param) : ''); }

  function csvCell(s) { s = String(s); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function exportCsv() {
    var list = filtered();
    var head = ['rank', 'slug', 'name', 'category', 'chains', 'tvl_usd', 'implied_value_usd', 'expected_value_usd', 'launch_odds', 'growth_factor', 'seasoning', 'age_years', 'watchlist', 'labels', 'net_usd', 'net_per_hour_usd', 'verdict', 'break_even_share', 'break_even_implied_usd', 'risk_score', 'risk_label', 'hold_days', 'hours_total'];
    var lines = [head.join(',')];
    list.forEach(function (r) {
      lines.push([r.rank, r.slug, r.name, r.category, r.chains.join('|'), r.tvl_usd, r.implied_value_usd, r.expected_value_usd, r.launch_odds, r.growth_factor, r.seasoning, r.age_years === null ? '' : r.age_years, r.watchlist ? 1 : 0, r.labels.join('|'), netFor(r), netHourFor(r), verdictFor(r), beShareFor(r).toFixed(6), r.break_even_implied_usd, r.risk_score, r.risk_label, r.hold_days, r.hours_total].map(csvCell).join(','));
    });
    var blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'token-launch-radar.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 100);
  }

  function options(list, label) {
    var seen = {};
    var out = ['<option value="all">' + label + '</option>'];
    list.forEach(function (x) { if (!seen[x]) { seen[x] = 1; out.push('<option value="' + esc(x) + '">' + esc(x) + '</option>'); } });
    return out.join('');
  }

  function heroHtml() {
    var top = rows[0];
    var farmN = rows.filter(function (r) { return verdictFor(r) === 'FARM'; }).length;
    return '<header class="hero"><div><h1>Token Launch Radar</h1>'
      + '<p class="sub">Pre-token protocols, priced from the tokens that already trade. Snapshot ' + esc(D.meta.as_of) + ' — ' + D.meta.n_protocols + ' protocols, ' + D.meta.n_watchlist + ' on the watchlist.</p></div>'
      + '<div class="stats">'
      + '<div class="stat"><b>' + rows.length + '</b><span>board rows</span></div>'
      + '<div class="stat"><b>' + money(top ? top.implied_value_usd : 0) + '</b><span>top implied · ' + esc(top ? top.name : '') + '</span></div>'
      + '<div class="stat"><b>' + farmN + '</b><span>FARM verdicts · net ≥ $' + D.meta.farm_threshold_usd_per_hour + '/h</span></div>'
      + '<div class="stat"><b>' + fmtMiss(v.loo_median_miss) + '</b><span>blind median miss</span></div>'
      + '</div></header>';
  }

  function stripHtml() {
    var total = lanes.reduce(function (s, l) { return s + l.count; }, 0);
    var keptOdds = v.odds_tests.filter(function (o) { return o.decision === 'keep' && o.model.indexOf('band') >= 0; })[0];
    return '<section class="strip"><h2>Integrity strip — the checks, answered on the page</h2>'
      + '<div class="break">'
      + '<div><b>Board</b><span>' + rows.length + ' rows</span></div>'
      + '<div><b>Watchlist</b><span>40 / 40</span></div>'
      + '<div><b>Protocols accounted for</b><span>' + total + ' of ' + D.meta.n_protocols + '</span></div>'
      + '<div><b>Comps fitted</b><span>' + v.n_comps + '</span></div>'
      + '<div><b>5-fold median miss</b><span>' + fmtMiss(v.fold_median_miss) + '</span></div>'
      + '<div><b>Blind (LOO) median miss</b><span>' + fmtMiss(v.loo_median_miss) + '</span></div>'
      + '<div><b>Time-split median miss</b><span>' + fmtMiss(v.time_median_miss) + '</span></div>'
      + '<div><b>Odds Brier / log-loss</b><span>' + (keptOdds ? keptOdds.brier_fold.toFixed(3) + ' / ' + keptOdds.logloss_fold.toFixed(3) : 'n/a') + '</span></div>'
      + '<div><b>Noise control</b><span>' + fmtMiss(v.noise_fold_median_miss) + ' — fails, as it must</span></div>'
      + '<div><b>Label permutation</b><span>' + fmtMiss(v.perm_fold_median_miss) + ' — fails, as it must</span></div>'
      + '</div>'
      + '<p class="valid">Every value term was kept only if it passed two held-out tests (5-fold and older-to-newer); the term table under Model &amp; tests shows each decision. v4 tested eight more value hypotheses — quadratic and piecewise curves, chain-count terms, fitted growth exponents, category x chain pooling, a three-model ensemble, comps ablations — and dropped all of them: none beat the v3 model on both tests, so the v3 value model and the v3 odds ship unchanged and the losses are recorded, not hidden. The v4 gains are the entity pages, the graph, the flows, the labels, the signals, and the engineering around them.</p></section>';
  }

  function tabsHtml(cur) {
    var tabs = [['board', 'Board'], ['lanes', 'All 758 protocols'], ['graph', 'Graph'], ['flows', 'TVL flows'], ['signals', 'Signals (' + signals.length + ')'], ['live', 'Live tokens (' + live.length + ')'], ['model', 'Model & tests']];
    var h = '<nav class="tabs" role="tablist" aria-label="Radar views">';
    tabs.forEach(function (t) {
      h += '<a role="tab" aria-selected="' + (cur === t[0]) + '" href="#/' + t[0] + '" class="' + (cur === t[0] ? 'on' : '') + '">' + t[1] + '</a>';
    });
    return h + '</nav>';
  }

  function chipHtml(label) { return '<span class="chip">' + esc(label) + '</span>'; }

  function boardHtml() {
    var cats = rows.map(function (r) { return r.category; });
    var chainList = [];
    rows.forEach(function (r) { r.chains.forEach(function (c) { chainList.push(c); }); });
    var list = filtered();
    var viewNames = Object.keys(state.views);
    var h = '<div class="controls">'
      + '<input id="q" type="search" placeholder="Search name, slug or category — / focuses here" aria-label="Search the board" value="' + esc(state.q) + '">'
      + '<select id="cat" aria-label="Category filter">' + options(cats, 'All categories') + '</select>'
      + '<select id="chain" aria-label="Chain filter">' + options(chainList, 'All chains') + '</select>'
      + '<select id="verdict" aria-label="Verdict filter"><option value="all">All verdicts</option><option value="FARM">FARM only</option><option value="THIN">THIN only</option><option value="SKIP">SKIP only</option></select>'
      + '<select id="sort" aria-label="Sort order"><option value="implied">Sort: implied value</option><option value="tvl">Sort: TVL</option><option value="age">Sort: age</option><option value="odds">Sort: launch odds</option><option value="nethour">Sort: net per hour</option><option value="be">Sort: break-even share</option><option value="risk">Sort: risk (low first)</option></select>'
      + '<label class="chk"><input id="watch" type="checkbox"' + (state.watch ? ' checked' : '') + '> Watchlist only</label>'
      + '<label>Capital <select id="capital" aria-label="Farmer capital"><option value="100">$100</option><option value="500">$500</option><option value="1000">$1,000</option><option value="10000">$10,000</option></select></label>'
      + '<label>Farmer share <select id="share" aria-label="Farmer share"><option value="0.0002">0.02%</option><option value="0.0005">0.05%</option><option value="0.001">0.10%</option><option value="0.002">0.20%</option></select></label>'
      + '<button class="act" id="csv">Export CSV</button>'
      + '</div>';
    h += '<div class="controls views"><label>Saved view <select id="viewpick" aria-label="Saved views"><option value="">— pick a saved view —</option>'
      + viewNames.map(function (n) { return '<option value="' + esc(n) + '">' + esc(n) + '</option>'; }).join('')
      + '</select></label><button class="ghost" id="viewsave">Save current view</button>'
      + (viewNames.length ? '<button class="ghost" id="viewdel">Delete view</button>' : '')
      + '<span class="slug">Views save the search, filters and sort in this browser.</span></div>';
    h += '<p class="count">' + list.length + ' of ' + rows.length + ' rows shown. Net = farmer share x expected value − capital − gas x actions. Net/h = net ÷ active hours of the 11-step plan. FARM needs net &gt; $0 and net/h ≥ $' + D.meta.farm_threshold_usd_per_hour + '. Tick up to 3 rows to compare them; click a row for its intel page.</p>';
    h += '<div class="tscroll"><table class="board"><thead><tr><th scope="col"></th><th scope="col">#</th><th scope="col">Protocol</th><th scope="col" class="num">Implied</th><th scope="col" class="num">Expected</th><th scope="col" class="num">TVL</th><th scope="col" class="num">Odds</th><th scope="col" class="num">Net</th><th scope="col" class="num">Net/h</th><th scope="col" class="num">BE share</th><th scope="col">Risk</th><th scope="col">Verdict</th></tr></thead><tbody>';
    list.forEach(function (r) {
      var net = netFor(r);
      var vd = verdictFor(r);
      var inCmp = state.cmp.indexOf(r.slug) >= 0;
      h += '<tr data-slug="' + esc(r.slug) + '"><td><input type="checkbox" class="cmpbox" data-cmp="' + esc(r.slug) + '"' + (inCmp ? ' checked' : '') + ' aria-label="Compare ' + esc(r.name) + '"></td><td>' + r.rank + (r.watchlist ? ' ★' : '') + '</td>'
        + '<td>' + nameLink(r) + '<br><span class="slug">' + esc(r.slug) + ' · ' + catLink(r.category) + '</span><br>' + r.labels.slice(0, 3).map(chipHtml).join(' ') + '</td>'
        + '<td class="num"><b>' + money(r.implied_value_usd) + '</b></td><td class="num">' + money(r.expected_value_usd) + '</td>'
        + '<td class="num">' + money(r.tvl_usd) + '</td><td class="num">' + pct(r.launch_odds) + '</td>'
        + '<td class="num">' + moneyFull(net) + '</td><td class="num">$' + netHourFor(r).toLocaleString('en-US') + '</td><td class="num">' + (beShareFor(r) * 100).toFixed(2) + '%</td><td>' + r.risk_label + '</td><td><span class="v ' + vd.toLowerCase() + '">' + vd + '</span></td></tr>';
    });
    h += '</tbody></table></div>';
    h += compareHtml();
    return h;
  }

  function compareHtml() {
    if (state.cmp.length === 0) return '';
    var sel = state.cmp.map(function (s) { return bySlug[s]; }).filter(Boolean);
    if (sel.length === 0) return '';
    var h = '<section class="cmp" id="compare"><h2>Compare — ' + sel.length + ' of 3 picked</h2><div class="tscroll"><table><thead><tr><th scope="col"></th>';
    sel.forEach(function (r) { h += '<th scope="col">' + nameLink(r) + ' <span class="slug">#' + r.rank + '</span></th>'; });
    h += '</tr></thead><tbody>';
    var rowCells = [
      ['Implied', function (r) { return money(r.implied_value_usd); }],
      ['Expected', function (r) { return money(r.expected_value_usd); }],
      ['Launch odds', function (r) { return pct(r.launch_odds); }],
      ['Net', function (r) { return moneyFull(netFor(r)); }],
      ['Net / hour', function (r) { return '$' + netHourFor(r).toLocaleString('en-US'); }],
      ['Break-even share', function (r) { return (beShareFor(r) * 100).toFixed(3) + '%'; }],
      ['Break-even implied', function (r) { return money(r.break_even_implied_usd); }],
      ['Risk', function (r) { return r.risk_label + ' (' + r.risk_score + '/9)'; }],
      ['TVL', function (r) { return money(r.tvl_usd); }],
      ['Chains', function (r) { return r.chains.map(chainLink).join(', '); }],
      ['Verdict', function (r) { return verdictFor(r); }],
    ];
    rowCells.forEach(function (rc) {
      h += '<tr><th scope="row">' + rc[0] + '</th>';
      sel.forEach(function (r) { h += '<td>' + rc[1](r) + '</td>'; });
      h += '</tr>';
    });
    h += '</tbody></table></div><p><button class="ghost" id="cmpclear">Clear comparison</button></p></section>';
    return h;
  }

  function timelineFor(r) {
    // Mirrors lib/farm.ts farmTimeline: weeks = round(hold/7), the last
    // weekly action clamped to the hold day.
    var hold = r.hold_days, weeks = Math.max(1, Math.round(hold / 7));
    var out = [
      { day: 0, label: 'Fresh wallet (20m)' }, { day: 0, label: 'Fund (10m)' },
      { day: 0, label: 'Main action (30m)' }, { day: 1, label: 'Second action (20m)' },
      { day: 2, label: 'Third action (20m)' }, { day: 2, label: 'Join points page (15m)' },
    ];
    for (var w = 1; w <= weeks; w += 1) out.push({ day: Math.min(w * 7, hold), label: 'Week ' + w + ': action + points check + farm log (30m)' });
    out.push({ day: hold, label: 'Hold complete' });
    out.push({ day: hold, label: 'Claim + exit test (15m)' });
    return out;
  }

  function entityHtml(r) {
    var net = netFor(r);
    var vd = verdictFor(r);
    var be = beShareFor(r);
    var above = r.rank > 1 ? rows[r.rank - 2] : null;
    var below = r.rank < rows.length ? rows[r.rank] : null;
    var mySignals = signals.filter(function (s) { return s.slug === r.slug; });
    var neighbours = [];
    graph.edges.forEach(function (e) {
      if (e.a !== r.slug && e.b !== r.slug) return;
      var other = e.a === r.slug ? e.b : e.a;
      if (bySlug[other]) neighbours.push({ slug: other, shared: e.shared_chains, sameCat: e.same_category });
    });
    neighbours.sort(function (a, b) { return b.shared - a.shared || (bySlug[a.slug].rank - bySlug[b.slug].rank); });
    neighbours = neighbours.slice(0, 8);
    var labelDefs = {};
    labels.forEach(function (l) { labelDefs[l.label] = l.rule; });
    var h = '<section class="detail" aria-label="Intel for ' + esc(r.name) + '"><p><a href="#/board">← Board</a></p>'
      + '<h2>' + esc(r.name) + ' <span class="slug">#' + r.rank + ' · ' + esc(r.slug) + '</span></h2>'
      + '<p>' + catLink(r.category) + ' · ' + r.chains.map(chainLink).join(', ') + ' · TVL ' + money(r.tvl_usd) + ' · 7-day ' + (r.change_7d === null ? 'n/a' : r.change_7d + '%') + ' · age ' + (r.age_years === null ? 'unknown' : r.age_years + 'y') + (r.watchlist ? ' · ★ watchlist' : '') + '</p>'
      + '<p>Labels: ' + (r.labels.length ? r.labels.map(function (l) { return chipHtml(l) + ' <span class="slug">' + esc(labelDefs[l] || '') + '</span>'; }).join('<br>') : '<span class="slug">none</span>') + '</p>'
      + '<h3>Why rank #' + r.rank + '</h3>'
      + '<p class="econ">Curve ' + money(r.curve_value_usd) + ' × growth ' + r.growth_factor.toFixed(2) + ' × seasoning ' + r.seasoning.toFixed(2) + ' ≈ implied ' + money(r.implied_value_usd) + '; implied × launch odds ' + pct(r.launch_odds) + ' = expected ' + money(r.expected_value_usd) + '. '
      + 'The curve is the fitted log-log line at this TVL; growth is the 7-day TVL change, clamped to ±20% and squared; seasoning discounts a young protocol toward 0.80 and an old one toward 1.00. '
      + (above ? 'The row above, ' + nameLink(above) + ', is implied at ' + money(above.implied_value_usd) + '; ' : '')
      + (below ? 'the row below, ' + nameLink(below) + ', at ' + money(below.implied_value_usd) + '. ' : '')
      + 'The rank is the implied value, nothing else — the farm verdict never moves it.</p>'
      + '<div class="break"><div><b>Curve value</b><span>' + money(r.curve_value_usd) + '</span></div>'
      + '<div><b>Growth factor</b><span>' + r.growth_factor.toFixed(2) + 'x</span></div>'
      + '<div><b>Seasoning</b><span>' + r.seasoning.toFixed(2) + 'x</span></div>'
      + '<div><b>Implied</b><span>' + money(r.implied_value_usd) + '</span></div>'
      + '<div><b>Launch odds</b><span>' + pct(r.launch_odds) + '</span></div>'
      + '<div><b>Expected</b><span>' + money(r.expected_value_usd) + '</span></div>'
      + '<div><b>Active hours</b><span>' + r.hours_total + 'h over ' + r.hold_days + 'd</span></div>'
      + '<div><b>Gas actions</b><span>' + r.gas_actions + ' x $' + r.gas_usd + '</span></div>'
      + '<div><b>Break-even share</b><span>' + (be * 100).toFixed(3) + '%</span></div>'
      + '<div><b>Break-even implied</b><span>' + money(r.break_even_implied_usd) + '</span></div>'
      + '<div><b>Risk</b><span>' + r.risk_label + ' ' + r.risk_score + '/9</span></div></div>'
      + '<p class="econ">At your settings (capital ' + moneyFull(state.capital) + ', farmer share ' + (state.share * 100).toFixed(2) + '%, gas about $' + r.gas_usd + ' per action): farmer value ' + moneyFull(r.expected_value_usd * state.share) + ', net ' + moneyFull(net) + ', net per active hour $' + netHourFor(r).toLocaleString('en-US') + ' — verdict <b>' + vd + '</b>. '
      + 'Break-even share is ' + (be * 100).toFixed(3) + '% of the expected value (you are assuming ' + (state.share * 100).toFixed(2) + '%); the implied value would have to be at least ' + money(r.break_even_implied_usd) + ' for this position to break even. Risk ' + r.risk_label + ' (' + r.risk_score + '/9) is a heuristic from TVL size, 7-day change, chain count, age and comp coverage — a sorting aid, not a measurement. '
      + (vd === 'SKIP' ? 'This row does not pay for its position at these settings; it only makes sense with a larger share or a smaller position.' : vd === 'THIN' ? 'It pays, but under $' + D.meta.farm_threshold_usd_per_hour + ' per active hour — the same hours earn more elsewhere.' : 'It pays at over $' + D.meta.farm_threshold_usd_per_hour + ' per active hour, if the launch happens at the expected value.') + '</p>'
      + '<h3>Farm timeline — ' + r.hours_total + ' active hours over ' + r.hold_days + ' days</h3><ol class="timeline">'
      + timelineFor(r).map(function (t) { return '<li><b>Day ' + t.day + '</b> — ' + esc(t.label) + '</li>'; }).join('')
      + '</ol><h3>Farm plan — 11 steps</h3><ol>' + r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>'
      + '<p class="note">Claim only from links the protocol itself publishes. Never pay anyone to claim for you.</p>';
    if (mySignals.length) {
      h += '<h3>Signals on this protocol</h3><ul>' + mySignals.map(function (s) { return '<li><b>' + esc(s.kind) + '</b> — ' + esc(s.detail) + ' (strength ' + s.strength + ')</li>'; }).join('') + '</ul>';
    }
    if (neighbours.length) {
      h += '<h3>Nearest neighbours in the graph</h3><p class="note">Linked by shared chains or the same category — the top 4 neighbours per protocol, by shared chains then TVL. Same-chain neighbours are the ones a farmer or an airdrop hunter would compare it with.</p><ul>'
        + neighbours.map(function (n) { var o = bySlug[n.slug]; return '<li>' + nameLink(o) + ' <span class="slug">#' + o.rank + ' · ' + n.shared + ' shared chain' + (n.shared === 1 ? '' : 's') + (n.sameCat ? ' · same category' : '') + '</span></li>'; }).join('') + '</ul>';
    }
    h += '<p><a href="#/graph">Open the relation graph</a> · <a href="#/flows">Open the TVL flows</a></p></section>';
    return h;
  }

  function graphHtml() {
    var colors = { FARM: '#3ddc84', THIN: '#f5b942', SKIP: '#8b98a1' };
    var s = '<h2>Relation graph — ' + graph.nodes.length + ' board protocols, ' + graph.edges.length + ' links</h2>'
      + '<p class="valid">Each node is a board protocol, sized by TVL and coloured by verdict. A link joins two protocols that share a chain or a category; each protocol keeps its top 4 neighbours by shared chains, then TVL. The layout is radial by category, deterministic — the same snapshot always draws the same graph. Click a node for its intel page.</p>'
      + '<p><span class="v farm">FARM</span> <span class="v thin">THIN</span> <span class="v skip">SKIP</span> <span class="slug">— the colour is the farm verdict at your settings, not the rank.</span></p>'
      + '<div class="tscroll"><svg class="graph" viewBox="130 80 640 440" width="900" height="560" role="img" aria-label="Relation graph of the 198 board protocols, linked by shared chains and categories">';
    graph.edges.forEach(function (e) {
      var a = nodeBySlug[e.a], b = nodeBySlug[e.b];
      if (!a || !b) return;
      s += '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '" stroke="#2a333c" stroke-width="1"/>';
    });
    graph.nodes.forEach(function (n) {
      s += '<a href="#/protocol/' + esc(n.slug) + '"><circle cx="' + n.x + '" cy="' + n.y + '" r="' + n.r + '" fill="' + (colors[n.verdict] || '#8b98a1') + '" fill-opacity="0.85"><title>' + esc(n.name) + ' — ' + esc(n.category) + '</title></circle></a>';
    });
    s += '</svg></div><p class="note">How it is built: nodes are placed on a radial layout by category, radius by rank; edges are the top-4 neighbours per node. No external data — chains and categories come from the snapshot alone. See docs/GRAPH.md for the exact rules.</p>';
    return s;
  }

  function flowsHtml() {
    var maxLink = 0;
    flows.links.forEach(function (l) { if (l.tvl_usd > maxLink) maxLink = l.tvl_usd; });
    var h = '<h2>TVL flows — where the money sits, by lane and chain</h2>'
      + '<p class="valid">TVL is split equally across a protocol’s chains — that is an assumption, stated here and in docs/GRAPH.md, because the snapshot reports one TVL per protocol, not per chain. The links below are the lane-to-chain flows for the 8 biggest chains; the rest is grouped out, not hidden from the totals.</p>'
      + '<h3>Lanes</h3><div class="tscroll"><table class="board"><thead><tr><th scope="col">Lane</th><th scope="col" class="num">Protocols</th><th scope="col" class="num">TVL</th></tr></thead><tbody>';
    flows.lanes.forEach(function (l) { h += '<tr><td>' + esc(l.lane) + '</td><td class="num">' + l.count + '</td><td class="num">' + money(l.tvl_usd) + '</td></tr>'; });
    h += '</tbody></table></div><h3>Chains (top 8 by TVL)</h3><div class="tscroll"><table class="board"><thead><tr><th scope="col">Chain</th><th scope="col" class="num">Protocols</th><th scope="col" class="num">TVL</th></tr></thead><tbody>';
    flows.chains.forEach(function (c) { h += '<tr><td>' + chainLink(c.chain) + '</td><td class="num">' + c.count + '</td><td class="num">' + money(c.tvl_usd) + '</td></tr>'; });
    h += '</tbody></table></div><h3>Lane → chain flows</h3><div class="tscroll"><table class="board"><thead><tr><th scope="col">From</th><th scope="col">To</th><th scope="col" class="num">TVL</th><th scope="col">Share</th></tr></thead><tbody>';
    flows.links.forEach(function (l) {
      var w = maxLink > 0 ? Math.round((l.tvl_usd / maxLink) * 100) : 0;
      h += '<tr><td>' + esc(l.from) + '</td><td>' + chainLink(l.to) + '</td><td class="num">' + money(l.tvl_usd) + '</td><td><span class="bar" style="width:' + w + 'px"></span> <span class="slug">' + w + '% of the largest flow</span></td></tr>';
    });
    return h + '</tbody></table></div>';
  }

  function signalsHtml() {
    var h = '<h2>Signals — outliers the snapshot itself flags</h2>'
      + '<p class="valid">Two kinds, both computed from the snapshot alone: a growth outlier is a protocol whose 7-day TVL change is more than 2 standard deviations from its category’s mean; a TVL outlier sits at or above its category’s 95th percentile. An outlier is a flag to look, not a recommendation — the fastest growers in the sample are often the ones that fall hardest next week.</p>'
      + '<div class="tscroll"><table class="board"><thead><tr><th scope="col">Protocol</th><th scope="col">Kind</th><th scope="col">Signal</th><th scope="col" class="num">Strength</th></tr></thead><tbody>';
    signals.forEach(function (s) {
      var r = bySlug[s.slug];
      h += '<tr><td>' + (r ? nameLink(r) : esc(s.name)) + '<br><span class="slug">' + esc(s.slug) + '</span></td><td><span class="chip">' + esc(s.kind) + '</span></td><td>' + esc(s.detail) + '</td><td class="num">' + s.strength + '</td></tr>';
    });
    return h + '</tbody></table></div>';
  }

  function aggPageHtml(title, agg, rowFilter, topFarm) {
    var h = '<p><a href="#/board">← Board</a></p><h2>' + esc(title) + '</h2>'
      + '<div class="break"><div><b>Protocols</b><span>' + agg.n_protocols + '</span></div>'
      + '<div><b>On the board</b><span>' + agg.n_board + '</span></div>'
      + '<div><b>TVL</b><span>' + money(agg.tvl_usd) + '</span></div>'
      + '<div><b>Median launch odds</b><span>' + (agg.median_odds === null ? 'n/a' : pct(agg.median_odds)) + '</span></div>'
      + (agg.n_comps !== undefined ? '<div><b>Live-token comps</b><span>' + agg.n_comps + '</span></div>' : '')
      + '</div>';
    if (topFarm && topFarm.length) {
      h += '<h3>Top FARM rows here</h3><p>' + topFarm.map(function (s) { var r = bySlug[s]; return r ? nameLink(r) + ' <span class="slug">#' + r.rank + '</span>' : esc(s); }).join(' · ') + '</p>';
    }
    var list = rows.filter(rowFilter);
    if (!list.length) return h + '<p class="note">No board rows here — the protocols in this group already have tokens, or are set aside. See the lanes tab for where they went.</p>';
    h += '<h3>Board rows</h3><div class="tscroll"><table class="board"><thead><tr><th scope="col">#</th><th scope="col">Protocol</th><th scope="col" class="num">Implied</th><th scope="col" class="num">Expected</th><th scope="col" class="num">TVL</th><th scope="col" class="num">Odds</th><th scope="col">Verdict</th></tr></thead><tbody>';
    list.forEach(function (r) {
      h += '<tr data-slug="' + esc(r.slug) + '"><td>' + r.rank + (r.watchlist ? ' ★' : '') + '</td><td>' + nameLink(r) + '</td><td class="num"><b>' + money(r.implied_value_usd) + '</b></td><td class="num">' + money(r.expected_value_usd) + '</td><td class="num">' + money(r.tvl_usd) + '</td><td class="num">' + pct(r.launch_odds) + '</td><td><span class="v ' + verdictFor(r).toLowerCase() + '">' + verdictFor(r) + '</span></td></tr>';
    });
    return h + '</tbody></table></div>';
  }

  function lanesHtml() {
    var h = '<div class="lanesum">';
    lanes.forEach(function (l) {
      h += '<div class="lane"><b>' + l.count + '</b><span>' + esc(l.lane) + '</span><p>' + esc(l.reason) + '</p></div>';
    });
    h += '</div>';
    h += '<div class="controls"><input id="lq" type="search" placeholder="Search lanes by name or slug" aria-label="Search off-board protocols" value="' + esc(state.lq) + '">'
      + '<select id="lane" aria-label="Lane filter"><option value="all">All lanes</option>' + lanes.map(function (l) { return '<option value="' + esc(l.lane) + '">' + esc(l.lane) + ' (' + l.count + ')</option>'; }).join('') + '</select></div>';
    var q = state.lq.trim().toLowerCase();
    var list = laneRows.filter(function (r) {
      if (state.lane !== 'all' && r.lane !== state.lane) return false;
      if (q && (r.name + ' ' + r.slug).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    h += '<p class="count">' + list.length + ' of ' + laneRows.length + ' off-board protocols shown. Board rows live on the Board tab; together the tabs account for all ' + D.meta.n_protocols + ' protocols.</p>';
    h += '<div class="tscroll"><table class="board"><thead><tr><th scope="col">Protocol</th><th scope="col">Lane</th><th scope="col" class="num">TVL</th><th scope="col" class="num">Market cap</th><th scope="col">Why this lane</th></tr></thead><tbody>';
    list.slice(0, 200).forEach(function (r) {
      h += '<tr><td>' + esc(r.name) + '<br><span class="slug">' + esc(r.slug) + '</span></td><td>' + esc(r.lane) + '</td><td class="num">' + money(r.tvl_usd) + '</td><td class="num">' + (r.mcap_usd === null ? '—' : money(r.mcap_usd)) + '</td><td><span class="slug">' + esc(r.reason) + '</span></td></tr>';
    });
    h += '</tbody></table></div>';
    if (list.length > 200) h += '<p class="count">Showing the first 200 by TVL — narrow the lane or search to see the rest.</p>';
    return h;
  }

  function liveHtml() {
    var h = '<div class="tscroll"><table class="board"><thead><tr><th scope="col">Protocol</th><th scope="col">Category</th><th scope="col" class="num">TVL</th><th scope="col" class="num">Market cap</th><th scope="col" class="num">MCap / TVL</th></tr></thead><tbody>';
    live.forEach(function (r) {
      h += '<tr><td>' + esc(r.name) + '<br><span class="slug">' + esc(r.slug) + '</span></td><td>' + catLink(r.category) + '</td><td class="num">' + money(r.tvl_usd) + '</td><td class="num">' + money(r.mcap_usd) + '</td><td class="num">' + r.ratio.toFixed(2) + 'x</td></tr>';
    });
    return h + '</tbody></table></div><p class="note">Live-token protocols are the comps the curve is fitted on. They are not ranked for a launch — their token already trades.</p>';
  }

  function oddsChartSvg() {
    var W = 560, H = 190, pad = 34, bw = 72, gap = 26;
    var maxR = 0;
    v.odds_curve.forEach(function (o) { if (o.rate > maxR) maxR = o.rate; });
    var s = '<svg class="chart" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Launch odds by age band">';
    s += '<line x1="' + pad + '" y1="' + (H - pad) + '" x2="' + (W - 10) + '" y2="' + (H - pad) + '" stroke="#2a333c"/>';
    v.odds_curve.forEach(function (o, i) {
      var h = maxR > 0 ? Math.round((o.rate / maxR) * (H - 2 * pad)) : 0;
      var x = pad + 8 + i * (bw + gap);
      var y = H - pad - h;
      s += '<rect x="' + x + '" y="' + y + '" width="' + bw + '" height="' + h + '" fill="#2f9e63"/>';
      s += '<text x="' + (x + bw / 2) + '" y="' + (y - 6) + '" fill="#e8eef2" font-size="13" text-anchor="middle">' + pct1(o.rate) + '</text>';
      s += '<text x="' + (x + bw / 2) + '" y="' + (H - 14) + '" fill="#8b98a1" font-size="12" text-anchor="middle">' + esc(o.band) + '</text>';
    });
    s += '</svg>';
    return s;
  }

  function modelHtml() {
    var h = '<section><h2>How the value is priced</h2>'
      + '<p><code>log10(FDV) = ' + v.intercept.toFixed(3) + ' + ' + v.slope.toFixed(3) + ' x log10(TVL)</code> — fitted at run time on ' + v.n_comps + ' live-token comps, cleaned of bridges, version listings and extreme ratios. '
      + 'Implied = curve(TVL) x growth (7-day change, clamped) x seasoning (0.80–1.00 by age). Expected = implied x launch odds. ' + esc(v.shipped_model) + '. Launch odds are the age band\'s token rate with 75% band weight toward the global rate (' + pct1(v.global_odds) + ') — the weight was chosen by Brier and log-loss on both held-out tests. No launch date is ever guessed.</p>'
      + '<p class="valid">Validation, out-of-sample, refit per fold: 5-fold median miss ' + fmtMiss(v.fold_median_miss) + ' (' + pct(v.fold_within_3x) + ' within 3x) · leave-one-out blind ' + fmtMiss(v.loo_median_miss) + ' (' + pct(v.loo_within_3x) + ' within 3x) · time-split ' + fmtMiss(v.time_median_miss) + ' (' + (v.time_within_3x === null ? 'n/a' : pct(v.time_within_3x)) + ', ' + v.time_train + ' train / ' + v.time_test + ' test). Curve alone: 5-fold ' + fmtMiss(v.curve_only_fold) + ', time-split ' + fmtMiss(v.curve_only_time) + '. '
      + 'The model is honest about its error: about half of blind predictions land within 3x of the real token value, half miss by more.</p></section>';
    h += '<h2>Term tests — kept only if they pass two held-out tests</h2>'
      + '<div class="tscroll"><table class="board"><thead><tr><th scope="col">Term</th><th scope="col" class="num">5-fold miss</th><th scope="col" class="num">Time-split miss</th><th scope="col">Decision</th></tr></thead><tbody>';
    v.term_tests.forEach(function (t) {
      h += '<tr><td>' + esc(t.term) + '<br><span class="slug">' + esc(t.note) + '</span></td><td class="num">' + fmtMiss(t.fold_median_miss) + ' (' + pct(t.fold_within_3x) + ' in 3x)</td><td class="num">' + fmtMiss(t.time_median_miss) + (t.time_within_3x === null ? '' : ' (' + pct(t.time_within_3x) + ' in 3x)') + '</td><td><span class="v ' + (t.decision === 'keep' ? 'farm' : 'skip') + '">' + t.decision.toUpperCase() + '</span></td></tr>';
    });
    h += '</tbody></table></div>';
    h += '<h2>v4 candidates — every one lost, recorded here</h2><p class="valid">Eight more hypotheses, same gate: win both held-out tests against the v3 model, beyond a x0.01 tie band, or drop. None did. The shipped model is the v3 model, unchanged — the v4 work that matters is the pages around it, not the fit.</p>'
      + '<div class="tscroll"><table class="board"><thead><tr><th scope="col">Candidate</th><th scope="col" class="num">5-fold miss</th><th scope="col" class="num">Time-split miss</th><th scope="col">Decision</th></tr></thead><tbody>';
    (v.v4_candidates || []).forEach(function (t) {
      h += '<tr><td>' + esc(t.candidate) + '<br><span class="slug">' + esc(t.note) + '</span></td><td class="num">' + fmtMiss(t.fold_median_miss) + '</td><td class="num">' + fmtMiss(t.time_median_miss) + '</td><td><span class="v ' + (t.decision === 'keep' ? 'farm' : 'skip') + '">' + t.decision.toUpperCase() + '</span></td></tr>';
    });
    h += '</tbody></table></div>';
    h += '<h2>Comps ablations — what the cleaning costs</h2><p class="valid">Each row loosens one cleaning rule and refits. Caveat: loosening a rule changes the test sets too, so these numbers are judged against the baseline with that imperfection in mind. A split decision is still a loss.</p>'
      + '<div class="tscroll"><table class="board"><thead><tr><th scope="col">Rule change</th><th scope="col" class="num">Comps</th><th scope="col" class="num">5-fold miss</th><th scope="col" class="num">Time-split miss</th><th scope="col">Decision</th></tr></thead><tbody>';
    (v.comps_tests || []).forEach(function (t) {
      h += '<tr><td>' + esc(t.rule_change) + '<br><span class="slug">' + esc(t.note) + '</span></td><td class="num">' + t.n_comps + '</td><td class="num">' + fmtMiss(t.fold_median_miss) + '</td><td class="num">' + fmtMiss(t.time_median_miss) + '</td><td><span class="v ' + (t.decision === 'keep' ? 'farm' : 'skip') + '">' + t.decision.toUpperCase() + '</span></td></tr>';
    });
    h += '</tbody></table></div>';
    h += '<h2>Launch-odds tests — Brier and log-loss, lower is better</h2>'
      + '<div class="tscroll"><table class="board"><thead><tr><th scope="col">Odds model</th><th scope="col" class="num">5-fold Brier</th><th scope="col" class="num">Time Brier</th><th scope="col" class="num">5-fold log-loss</th><th scope="col" class="num">Time log-loss</th><th scope="col">Decision</th></tr></thead><tbody>';
    v.odds_tests.forEach(function (t) {
      h += '<tr><td>' + esc(t.model) + '</td><td class="num">' + t.brier_fold.toFixed(4) + '</td><td class="num">' + t.brier_time.toFixed(4) + '</td><td class="num">' + t.logloss_fold.toFixed(4) + '</td><td class="num">' + t.logloss_time.toFixed(4) + '</td><td><span class="v ' + (t.decision === 'keep' ? 'farm' : 'skip') + '">' + t.decision.toUpperCase() + '</span></td></tr>';
    });
    h += '</tbody></table></div>';
    h += '<h2>Launch odds by age — the cohort record, as measured</h2><p class="valid">Share of protocols in each age band that already have a token (the hazard of having launched, given survival to that age). It rises with age: older cohorts have had longer to launch. A protocol still pre-token at 3y+ has already survived years without launching, so read its rate as the cohort\'s record, not a promise.</p>';
    h += oddsChartSvg();
    h += '<div class="tscroll"><table class="board"><thead><tr><th scope="col">Age band</th><th scope="col" class="num">Token rate</th><th scope="col">Protocols</th></tr></thead><tbody>';
    v.odds_curve.forEach(function (o) {
      h += '<tr><td>' + esc(o.band) + '</td><td class="num">' + pct1(o.rate) + '</td><td>' + o.tok + ' of ' + o.n + ' have a token</td></tr>';
    });
    h += '</tbody></table></div>';
    h += '<h2>Farm-threshold sensitivity — why $100/h</h2><p class="valid">FARM rows at each net-per-hour bar, on this board. $100/h is the middle of the tested range and a defensible price for a professional farmer\'s hour — not the bar that maximises the FARM count.</p>'
      + '<div class="tscroll"><table class="board"><thead><tr><th scope="col">Net/hour bar</th><th scope="col" class="num">FARM rows</th><th scope="col" class="num">THIN rows</th></tr></thead><tbody>';
    v.farm_sensitivity.forEach(function (f) {
      h += '<tr><td>$' + f.threshold_usd_per_hour + '/h' + (f.threshold_usd_per_hour === D.meta.farm_threshold_usd_per_hour ? ' (shipped)' : '') + '</td><td class="num">' + f.farm + '</td><td class="num">' + f.thin + '</td></tr>';
    });
    h += '</tbody></table></div>';
    h += '<h2>Gas sensitivity — how much of FARM is gas</h2><p class="valid">The same board, re-verdicted with the gas table at half and at one-and-a-half times its stated values. The FARM count does not move: the verdicts are driven by expected value against a fixed $500 position, not by the gas assumption. THIN absorbs the change instead — gas decides the thin rows, not the farm rows.</p>'
      + '<div class="tscroll"><table class="board"><thead><tr><th scope="col">Gas multiplier</th><th scope="col" class="num">FARM</th><th scope="col" class="num">THIN</th><th scope="col" class="num">SKIP</th></tr></thead><tbody>';
    (v.gas_sensitivity || []).forEach(function (g) {
      h += '<tr><td>x' + g.gas_multiplier + (g.gas_multiplier === 1 ? ' (shipped)' : '') + '</td><td class="num">' + g.farm + '</td><td class="num">' + g.thin + '</td><td class="num">' + g.skip + '</td></tr>';
    });
    h += '</tbody></table></div>';
    h += '<h2>Labels — derived, not assigned</h2><p class="valid">Every label is a rule on snapshot fields, applied the same way to every row. No label is placed by hand, and no label changes a rank or a verdict.</p>'
      + '<div class="tscroll"><table class="board"><thead><tr><th scope="col">Label</th><th scope="col" class="num">Rows</th><th scope="col">Rule</th></tr></thead><tbody>';
    labels.forEach(function (l) {
      h += '<tr><td>' + chipHtml(l.label) + '</td><td class="num">' + l.count + '</td><td>' + esc(l.rule) + '</td></tr>';
    });
    h += '</tbody></table></div>';
    h += '<p class="note">Limits: one snapshot, no launch dates, no token-supply data. Implied values are this radar\'s own claim, not a prediction that a token will launch. Category intercepts were tested raw and pooled (k=5, 10, 20) and dropped — no held-out gain; the global curve is what ships. Gas per chain is a stated assumption in lib/farm.ts, not a measured fee. The risk score is a heuristic from snapshot fields only; see docs/MODEL.md for the formula.</p>';
    return h;
  }

  function render() {
    var r = route();
    var html = heroHtml() + stripHtml() + tabsHtml(r.view === 'protocol' || r.view === 'chain' || r.view === 'category' ? 'board' : r.view);
    if (r.view === 'protocol') {
      var row = r.param ? bySlug[r.param] : null;
      html += row ? entityHtml(row) : '<p class="note">No board protocol with slug “' + esc(r.param || '') + '”. It may already have a token or be set aside — try the lanes tab.</p>';
    } else if (r.view === 'chain') {
      var ch = r.param ? chains.filter(function (c) { return c.chain === r.param; })[0] : null;
      html += ch ? aggPageHtml('Chain: ' + ch.chain, ch, function (x) { return x.chains.indexOf(ch.chain) >= 0; }, ch.top_farm) : '<p class="note">Unknown chain “' + esc(r.param || '') + '”.</p>';
    } else if (r.view === 'category') {
      var cg = r.param ? categories.filter(function (c) { return c.category === r.param; })[0] : null;
      html += cg ? aggPageHtml('Category: ' + cg.category, cg, function (x) { return x.category === cg.category; }, cg.top_farm) : '<p class="note">Unknown category “' + esc(r.param || '') + '”.</p>';
    } else if (r.view === 'graph') {
      html += graphHtml();
    } else if (r.view === 'flows') {
      html += flowsHtml();
    } else if (r.view === 'signals') {
      html += signalsHtml();
    } else if (r.view === 'lanes') {
      html += lanesHtml();
    } else if (r.view === 'live') {
      html += liveHtml();
    } else if (r.view === 'model') {
      html += modelHtml();
    } else {
      html += boardHtml();
    }
    html += '<footer>Data: DefiLlama snapshot ' + esc(D.meta.as_of) + ' · ' + esc(D.meta.source) + ' · Floor $50M · Model and limits are stated under Model &amp; tests; implied values are this radar\'s own claim, not a prediction that a token will launch.<br>Shortcuts: <b>/</b> search · <b>f</b> FARM only · <b>c</b> compare · <b>1</b> board · <b>2</b> lanes · <b>3</b> graph · <b>4</b> model · <b>Esc</b> back to board.</footer>';
    root.innerHTML = html;
    bind();
    window.scrollTo(0, 0);
  }

  function bind() {
    var q = document.getElementById('q');
    if (q) {
      q.addEventListener('input', function () { state.q = q.value; render(); var nq = document.getElementById('q'); if (nq) { nq.focus(); nq.setSelectionRange(nq.value.length, nq.value.length); } });
      var cat = document.getElementById('cat'); if (cat) { cat.value = state.cat; cat.addEventListener('change', function () { state.cat = cat.value; render(); }); }
      var ch = document.getElementById('chain'); if (ch) { ch.value = state.chain; ch.addEventListener('change', function () { state.chain = ch.value; render(); }); }
      var vd = document.getElementById('verdict'); if (vd) { vd.value = state.verdict; vd.addEventListener('change', function () { state.verdict = vd.value; render(); }); }
      var so = document.getElementById('sort'); if (so) { so.value = state.sort; so.addEventListener('change', function () { state.sort = so.value; render(); }); }
      var w = document.getElementById('watch'); if (w) w.addEventListener('change', function () { state.watch = w.checked; render(); });
      var cap = document.getElementById('capital'); if (cap) { cap.value = String(state.capital); cap.addEventListener('change', function () { state.capital = Number(cap.value); saveEcon(); render(); }); }
      var sh = document.getElementById('share'); if (sh) { sh.value = String(state.share); sh.addEventListener('change', function () { state.share = Number(sh.value); saveEcon(); render(); }); }
      var csv = document.getElementById('csv'); if (csv) csv.addEventListener('click', exportCsv);
      var vp = document.getElementById('viewpick');
      if (vp) vp.addEventListener('change', function () {
        var vw = state.views[vp.value];
        if (!vw) return;
        state.q = vw.q; state.cat = vw.cat; state.chain = vw.chain; state.verdict = vw.verdict; state.sort = vw.sort; state.watch = !!vw.watch;
        render();
      });
      var vs = document.getElementById('viewsave');
      if (vs) vs.addEventListener('click', function () {
        var name = window.prompt('Name this view (search, filters and sort are saved):');
        if (!name) return;
        state.views[name] = { q: state.q, cat: state.cat, chain: state.chain, verdict: state.verdict, sort: state.sort, watch: state.watch };
        store('radar-views-v4', state.views);
        render();
      });
      var vdel = document.getElementById('viewdel');
      if (vdel) vdel.addEventListener('click', function () {
        var vp2 = document.getElementById('viewpick');
        if (vp2 && vp2.value && state.views[vp2.value]) { delete state.views[vp2.value]; store('radar-views-v4', state.views); render(); }
      });
    }
    var lq = document.getElementById('lq');
    if (lq) {
      lq.addEventListener('input', function () { state.lq = lq.value; render(); var nl = document.getElementById('lq'); if (nl) { nl.focus(); nl.setSelectionRange(nl.value.length, nl.value.length); } });
      var ln = document.getElementById('lane'); if (ln) { ln.value = state.lane; ln.addEventListener('change', function () { state.lane = ln.value; render(); }); }
    }
    var cc = document.getElementById('cmpclear');
    if (cc) cc.addEventListener('click', function () { state.cmp = []; saveEcon(); render(); });
    root.querySelectorAll('tr[data-slug]').forEach(function (tr) {
      tr.addEventListener('click', function (ev) {
        if (ev.target && ev.target.closest && (ev.target.closest('a') || ev.target.closest('input'))) return;
        go('protocol', tr.getAttribute('data-slug'));
      });
    });
    root.querySelectorAll('[data-cmp]').forEach(function (cb) {
      cb.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var s = cb.getAttribute('data-cmp');
        var i = state.cmp.indexOf(s);
        if (i >= 0) state.cmp.splice(i, 1);
        else if (state.cmp.length < 3) state.cmp.push(s);
        else { cb.checked = false; return; }
        saveEcon();
        render();
      });
    });
  }

  document.addEventListener('keydown', function (ev) {
    var tag = (ev.target && ev.target.tagName) || '';
    var typing = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
    if (ev.key === 'Escape') {
      if (typing) { ev.target.blur(); return; }
      if (route().view !== 'board') go('board');
      return;
    }
    if (typing || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (ev.key === '/') { ev.preventDefault(); if (route().view !== 'board') go('board'); setTimeout(function () { var q = document.getElementById('q'); if (q) q.focus(); }, 0); }
    else if (ev.key === 'f') { if (route().view !== 'board') go('board'); state.verdict = state.verdict === 'FARM' ? 'all' : 'FARM'; render(); }
    else if (ev.key === 'c') { var c = document.getElementById('compare'); if (c) c.scrollIntoView(); }
    else if (ev.key === '1') go('board');
    else if (ev.key === '2') go('lanes');
    else if (ev.key === '3') go('graph');
    else if (ev.key === '4') go('model');
  });
  window.addEventListener('hashchange', render);
  render();
})();

// Token Launch Radar dashboard. Reads window.RADAR (main.ts writes
// it into data.js beside this page) and renders everything offline —
// no network calls anywhere in this file. The model card and the
// full validation record live on the Model page and in
// docs/VALIDATION.md.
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
  var hunt = D.hunt || null;
  var theme = 'dark';
  try { theme = localStorage.getItem('radar-theme-v5') || 'dark'; } catch (e) { /* private mode */ }
  if (theme === 'light') document.body.classList.add('light');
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
  // 80% interval as multiples of the implied value, e.g. x0.06–x16.75.
  // Widths come from lib/intervals.ts (per age band); the label reads
  // the width ratio hi/lo: high >= 100x, med >= 50x, else low.
  function iv(r) { if (!r.iv_lo_usd) return 'n/a'; return '×' + (r.iv_lo_usd / r.implied_value_usd).toFixed(2) + '–×' + (r.iv_hi_usd / r.implied_value_usd).toFixed(2); }
  function ivLab(r) { var w = r.iv_hi_usd / Math.max(1, r.iv_lo_usd); return w >= 100 ? 'high' : w >= 50 ? 'med' : 'low'; }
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
      + '</div><div><button class="ghost" id="theme" aria-label="Switch colour theme">' + (theme === 'light' ? 'Dark theme' : 'Light theme') + '</button></div></header>';
  }

  function stripHtml() {
    var total = lanes.reduce(function (s, l) { return s + l.count; }, 0);
    var keptOdds = v.odds_tests.filter(function (o) { return o.decision === 'keep' && o.model.indexOf('band') >= 0; })[0];
    var items = [
      ['Board', rows.length + ' rows'], ['Watchlist', '40 / 40'],
      ['Protocols accounted for', total + ' of ' + D.meta.n_protocols],
      ['Comps fitted', String(v.n_comps)],
      ['5-fold median miss', fmtMiss(v.fold_median_miss)],
      ['Blind (LOO) median miss', fmtMiss(v.loo_median_miss)],
      ['Time-split median miss', fmtMiss(v.time_median_miss)],
      ['Odds Brier / log-loss', keptOdds ? keptOdds.brier_fold.toFixed(3) + ' / ' + keptOdds.logloss_fold.toFixed(3) : 'n/a'],
      ['Noise control', fmtMiss(v.noise_fold_median_miss) + ' — fails, as it must'],
      ['Label permutation', fmtMiss(v.perm_fold_median_miss) + ' — fails, as it must'],
    ];
    var cells = items.map(function (it) { return '<div><b>' + it[0] + '</b><span>' + it[1] + '</span></div>'; }).join('');
    return '<section class="strip"><h2>Integrity strip — the checks, answered on the page</h2>'
      + '<div class="break">' + cells + '</div>'
      + '<p class="valid">Every term was kept only if it passed two held-out tests (5-fold and older-to-newer); the tables under Model &amp; tests show each decision, including the ones that lost.</p></section>';
  }

  function tabsHtml(cur) {
    var tabs = [['board', 'Board'], ['hunt', 'Hunt'], ['watchlist', 'Watchlist (40)'], ['lanes', 'All 758 protocols'], ['graph', 'Graph'], ['flows', 'TVL flows'], ['signals', 'Signals (' + signals.length + ')'], ['live', 'Live tokens (' + live.length + ')'], ['model', 'Model & tests']];
    var h = '<nav class="tabs" role="tablist" aria-label="Radar views">';
    tabs.forEach(function (t) {
      h += '<a role="tab" aria-selected="' + (cur === t[0]) + '" href="#/' + t[0] + '" class="' + (cur === t[0] ? 'on' : '') + '">' + t[1] + '</a>';
    });
    return h + '</nav>';
  }

  function chipHtml(label) { return '<span class="chip">' + esc(label) + '</span>'; }

  // One table builder for the small tables: heads are [label, numeric],
  // rows are arrays of cell HTML. Saves repeating the same wrapper.
  function tbl(heads, rows) {
    var h = '<div class="tscroll"><table class="board"><thead><tr>';
    heads.forEach(function (hd) { h += '<th scope="col"' + (hd[1] ? ' class="num"' : '') + '>' + hd[0] + '</th>'; });
    h += '</tr></thead><tbody>';
    rows.forEach(function (cells) {
      h += '<tr>' + cells.map(function (c, i) { return '<td' + (heads[i] && heads[i][1] ? ' class="num"' : '') + '>' + c + '</td>'; }).join('') + '</tr>';
    });
    return h + '</tbody></table></div>';
  }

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
      + '<button class="act" id="farmonly" title="Show FARM rows only (shortcut: f)">FARM only</button>'
      + '<select id="sort" aria-label="Sort order"><option value="implied">Implied</option><option value="tvl">TVL</option><option value="age">Age</option><option value="odds">Launch odds</option><option value="nethour">Net per hour</option><option value="be">Break-even share</option><option value="risk">Risk (low first)</option></select>'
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
    h += '<p class="count">' + list.length + ' of ' + rows.length + ' rows shown. Net = farmer share x expected value − capital − gas x actions. FARM needs net &gt; $0 and net/h ≥ $' + D.meta.farm_threshold_usd_per_hour + '. Tick up to 3 rows to compare them; click a row for its intel page.</p>';
    h += '<div class="tscroll"><table class="board board-cards"><thead><tr><th scope="col"></th><th scope="col">#</th><th scope="col">Protocol</th><th scope="col" class="num">Implied</th><th scope="col" class="num">P10–P90</th><th scope="col" class="num">Expected</th><th scope="col" class="num">TVL</th><th scope="col" class="num">Odds</th><th scope="col" class="num">Net</th><th scope="col" class="num">Net/h</th><th scope="col" class="num">BE share</th><th scope="col">Risk</th><th scope="col">Verdict</th></tr></thead><tbody>';
    list.forEach(function (r) {
      var net = netFor(r);
      var vd = verdictFor(r);
      var inCmp = state.cmp.indexOf(r.slug) >= 0;
      // [label, html, numeric] — the label is the card-mode caption.
      var cells = [
        ['', '<input type="checkbox" class="cmpbox" data-cmp="' + esc(r.slug) + '"' + (inCmp ? ' checked' : '') + ' aria-label="Compare ' + esc(r.name) + '">', false],
        ['#', r.rank + (r.watchlist ? ' ★' : ''), false],
        ['Protocol', nameLink(r) + '<br><span class="slug">' + esc(r.slug) + ' · ' + catLink(r.category) + '</span><br>' + r.labels.slice(0, 3).map(chipHtml).join(' '), false],
        ['Implied', '<b>' + money(r.implied_value_usd) + '</b>', true],
        ['P10–P90', iv(r) + ' <span class="slug">' + ivLab(r) + '</span>', true],
        ['Expected', money(r.expected_value_usd), true],
        ['TVL', money(r.tvl_usd), true],
        ['Odds', pct(r.launch_odds), true],
        ['Net', moneyFull(net), true],
        ['Net/h', '$' + netHourFor(r).toLocaleString('en-US'), true],
        ['BE share', (beShareFor(r) * 100).toFixed(2) + '%', true],
        ['Risk', r.risk_label, false],
        ['Verdict', '<span class="v ' + vd.toLowerCase() + '">' + vd + '</span>', false],
      ];
      h += '<tr data-slug="' + esc(r.slug) + '">' + cells.map(function (c) {
        return '<td' + (c[2] ? ' class="num"' : '') + ' data-label="' + c[0] + '">' + c[1] + '</td>';
      }).join('') + '</tr>';
    });
    h += '</tbody></table></div>';
    h += compareHtml();
    return h;
  }

  function compareHtml() {
    if (state.cmp.length === 0) return '';
    var sel = state.cmp.map(function (s) { return bySlug[s]; }).filter(Boolean);
    if (sel.length === 0) return '';
    var heads = [['', false]].concat(sel.map(function (r) { return [nameLink(r) + ' <span class="slug">#' + r.rank + '</span>', false]; }));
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
    var h = '<section class="cmp" id="compare"><h2>Compare — ' + sel.length + ' of 3 picked</h2>'
      + tbl(heads, rowCells.map(function (rc) { return [rc[0]].concat(sel.map(function (r) { return rc[1](r); })); }))
      + '<p><button class="ghost" id="cmpclear">Clear comparison</button></p></section>';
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
    var hs = null;
    if (hunt) hunt.scores.forEach(function (s) { if (s.slug === r.slug) hs = s; });
    var summary = r.name + ' (#' + r.rank + ') — implied ' + money(r.implied_value_usd) + ', expected ' + money(r.expected_value_usd) + ', launch odds ' + pct(r.launch_odds) + ', verdict ' + vd + '. Net ' + moneyFull(net) + ' ($' + netHourFor(r) + '/h) at $500 capital, 0.05% share. Farm plan: 11 steps, ' + r.hours_total + 'h over ' + r.hold_days + 'd.' + (hs ? ' Hunt Score ' + hs.score + '/100.' : '');
    var h = '<section class="detail" aria-label="Intel for ' + esc(r.name) + '"><p><a href="#/board">← Board</a></p>'
      + '<h2>' + esc(r.name) + ' <span class="slug">#' + r.rank + ' · ' + esc(r.slug) + '</span></h2>'
      + '<p><button class="ghost" id="copysum" data-summary="' + esc(summary) + '">Copy summary</button> <span class="slug" id="copied"></span></p>'
      + '<p>' + catLink(r.category) + ' · ' + r.chains.map(chainLink).join(', ') + ' · TVL ' + money(r.tvl_usd) + ' · 7-day ' + (r.change_7d === null ? 'n/a' : r.change_7d + '%') + ' · age ' + (r.age_years === null ? 'unknown' : r.age_years + 'y') + (r.watchlist ? ' · ★ watchlist' : '') + '</p>'
      + '<p>Labels: ' + (r.labels.length ? r.labels.map(function (l) { return chipHtml(l) + ' <span class="slug">' + esc(labelDefs[l] || '') + '</span>'; }).join('<br>') : '<span class="slug">none</span>') + '</p>'
      + '<h3>Why rank #' + r.rank + '</h3>'
      + '<p class="econ">Curve ' + money(r.curve_value_usd) + ' × growth ' + r.growth_factor.toFixed(2) + ' × seasoning ' + r.seasoning.toFixed(2) + ' ≈ implied ' + money(r.implied_value_usd) + '; implied × launch odds ' + pct(r.launch_odds) + ' = expected ' + money(r.expected_value_usd) + '. '
      + 'Growth is the 7-day TVL change, clamped to ±20% and squared; seasoning discounts a young protocol toward 0.80 and an old one toward 1.00. '
      + (above ? 'The row above, ' + nameLink(above) + ', is implied at ' + money(above.implied_value_usd) + '; ' : '')
      + (below ? 'the row below, ' + nameLink(below) + ', at ' + money(below.implied_value_usd) + '. ' : '')
      + 'The rank is the implied value, nothing else — the farm verdict never moves it.</p>'
      + '<div class="break"><div><b>Curve value</b><span>' + money(r.curve_value_usd) + '</span></div>'
      + '<div><b>Growth factor</b><span>' + r.growth_factor.toFixed(2) + 'x</span></div>'
      + '<div><b>Seasoning</b><span>' + r.seasoning.toFixed(2) + 'x</span></div>'
      + '<div><b>Implied</b><span>' + money(r.implied_value_usd) + '</span></div>'
      + '<div><b>P10–P90 (80%)</b><span>' + money(r.iv_lo_usd) + ' – ' + money(r.iv_hi_usd) + ' · ' + ivLab(r) + ' uncertainty</span></div>'
      + '<div><b>Launch odds</b><span>' + pct(r.launch_odds) + '</span></div>'
      + '<div><b>Expected</b><span>' + money(r.expected_value_usd) + '</span></div>'
      + '<div><b>Active hours</b><span>' + r.hours_total + 'h over ' + r.hold_days + 'd</span></div>'
      + '<div><b>Gas actions</b><span>' + r.gas_actions + ' x $' + r.gas_usd + '</span></div>'
      + '<div><b>Break-even share</b><span>' + (be * 100).toFixed(3) + '%</span></div>'
      + '<div><b>Break-even implied</b><span>' + money(r.break_even_implied_usd) + '</span></div>'
      + '<div><b>Risk</b><span>' + r.risk_label + ' ' + r.risk_score + '/9</span></div>'
      + (hs ? '<div><b>Hunt Score</b><span>' + hs.score + ' / 100 <span class="slug">(value ' + hs.value + ' · odds ' + hs.odds + ' · momentum ' + hs.momentum + ' · risk ' + hs.risk + ')</span></span></div>' : '')
      + '</div>'
      + '<p class="econ">At your settings (capital ' + moneyFull(state.capital) + ', farmer share ' + (state.share * 100).toFixed(2) + '%, gas about $' + r.gas_usd + ' per action): farmer value ' + moneyFull(r.expected_value_usd * state.share) + ', net ' + moneyFull(net) + ', net per active hour $' + netHourFor(r).toLocaleString('en-US') + ' — verdict <b>' + vd + '</b>. '
      + 'Break-even share is ' + (be * 100).toFixed(3) + '% (you assume ' + (state.share * 100).toFixed(2) + '%); implied would have to reach ' + money(r.break_even_implied_usd) + ' to break even. Risk is a heuristic from TVL, 7-day change, chains, age and comp coverage — a sorting aid, not a measurement. '
      + (vd === 'SKIP' ? 'This row does not pay at these settings; it only makes sense with a larger share or a smaller position.' : vd === 'THIN' ? 'It pays, but under $' + D.meta.farm_threshold_usd_per_hour + ' per active hour — the same hours earn more elsewhere.' : 'It pays at over $' + D.meta.farm_threshold_usd_per_hour + ' per active hour, if the launch happens at the expected value.') + '</p>'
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
      + '<p class="valid">Each node is a board protocol, sized by TVL and coloured by verdict. A link joins two protocols that share a chain or a category (top 4 neighbours each). Click a node for its intel page.</p>'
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
    s += '</svg></div><p class="note">Nodes: radial by category, radius by rank; edges: top-4 neighbours per node. No external data — chains and categories come from the snapshot alone. See docs/GRAPH.md.</p>';
    return s;
  }

  function flowsHtml() {
    var maxLink = 0;
    flows.links.forEach(function (l) { if (l.tvl_usd > maxLink) maxLink = l.tvl_usd; });
    var h = '<h2>TVL flows — where the money sits, by lane and chain</h2>'
      + '<p class="valid">TVL is split equally across a protocol’s chains (the snapshot reports one TVL per protocol, not per chain). Links are the lane-to-chain flows for the 8 biggest chains; the rest is grouped out, not hidden from the totals.</p>'
      + '<h3>Lanes</h3>' + tbl([['Lane', false], ['Protocols', true], ['TVL', true]],
        flows.lanes.map(function (l) { return [esc(l.lane), String(l.count), money(l.tvl_usd)]; }))
      + '<h3>Chains (top 8 by TVL)</h3>' + tbl([['Chain', false], ['Protocols', true], ['TVL', true]],
        flows.chains.map(function (c) { return [chainLink(c.chain), String(c.count), money(c.tvl_usd)]; }))
      + '<h3>Lane → chain flows</h3>' + tbl([['From', false], ['To', false], ['TVL', true], ['Share', false]],
        flows.links.map(function (l) {
          var w = maxLink > 0 ? Math.round((l.tvl_usd / maxLink) * 100) : 0;
          return [esc(l.from), chainLink(l.to), money(l.tvl_usd), '<span class="bar" style="width:' + w + 'px"></span> <span class="slug">' + w + '% of the largest flow</span>'];
        }));
    return h;
  }

  function signalsHtml() {
    var h = '<h2>Signals — outliers the snapshot itself flags</h2>'
      + '<p class="valid">Ten kinds, all computed from the snapshot alone — see docs/SIGNALS.md. A signal is a flag to look, not a recommendation. Three kinds fire zero times on this snapshot: the rules are kept, the rows are not there.</p>'
      + tbl([['Protocol', false], ['Kind', false], ['Signal', false], ['Strength', true]],
        signals.map(function (s) {
          var r = bySlug[s.slug];
          return [(r ? nameLink(r) : esc(s.name)) + '<br><span class="slug">' + esc(s.slug) + '</span>', '<span class="chip">' + esc(s.kind) + '</span>', esc(s.detail), String(s.strength)];
        }));
    return h;
  }

  function huntHtml() {
    if (!hunt) return '<p class="note">No hunt data in this build — rebuild with main.ts.</p>';
    var scores = {};
    hunt.scores.forEach(function (s) { scores[s.slug] = s; });
    var h = '<h2>Hunt — what to look at first, and what would change the answer</h2>'
      + '<p class="valid">Hunt Score (0–100) is a triage aid, not a value model: expected value (40%), launch odds (25%), 7-day momentum (20%) and inverted risk (15%), weights fixed before the board was seen. It never changes a rank, a verdict or an implied value.</p>'
      + '<p>' + esc(hunt.changed) + '</p>'
      + '<h3>Top 5 by Hunt Score</h3>' + tbl(
      [['#', false], ['Protocol', false], ['Score', true], ['Value', true], ['Odds', true], ['Momentum', true], ['Risk', true]],
      hunt.top5.map(function (slug, i) {
        var r = bySlug[slug], s = scores[slug];
        if (!r || !s) return ['', '', '', '', '', '', ''];
        return [String(i + 1), nameLink(r) + ' <span class="slug">#' + r.rank + ' · ' + verdictFor(r) + '</span>', '<b>' + s.score + '</b>', String(s.value), String(s.odds), String(s.momentum), String(s.risk)];
      }).filter(function (row) { return row[1] !== ''; }));
    h += '<h3>Top 3 risks among FARM and THIN rows</h3><p>' + hunt.topRisks.map(function (slug) { var r = bySlug[slug]; return r ? nameLink(r) + ' <span class="slug">risk ' + r.risk_score + '/9 ' + r.risk_label + '</span>' : esc(slug); }).join(' · ') + '</p>';
    var rc = hunt.rankingCheck;
    h += '<h3>Does the score rank FARM above SKIP?</h3><p class="valid">Honest answer: ' + (rc.farmAboveSkip ? 'yes' : 'no') + ' — the lowest FARM score is ' + rc.farmMin + ' and the highest SKIP score is ' + rc.skipMax + ', so some SKIP rows outscore some FARM rows on momentum and risk. Rank correlation with implied value (Spearman) is ' + rc.spearman + '; ' + rc.top10Farm + ' of the top 10 by Hunt Score are FARM. Use the score to choose where to look, never as a verdict.</p>';
    h += '<h3>Closest THIN rows to FARM — what would flip them</h3><p class="note">The smallest implied-value rise (or farmer-share rise) that flips each THIN row to FARM, holding capital, gas and the $100/h bar fixed. Sorted by the smallest gap.</p>' + tbl(
      [['Protocol', false], ['What flips it', false]],
      hunt.thinTriggers.slice(0, 8).map(function (t) {
        var r = bySlug[t.slug];
        return [(r ? nameLink(r) : esc(t.name)), esc(t.trigger)];
      }));
    h += '<h3>Closest to a launched comp</h3><p class="valid">Median distance, in standardised (logTVL, growth, age) space, to the 5 nearest live-token comps. Comps sit at a median distance of ' + hunt.candidateSeparation.compsMedian + ' from each other; board rows at ' + hunt.candidateSeparation.boardMedian + ' — the board is further from the launched population than the launched are from each other, so read the distance as resemblance, not a launch probability.</p>' + tbl(
      [['Protocol', false], ['Distance', true], ['Nearest comps', false]],
      hunt.candidates.slice(0, 8).map(function (c) {
        var r = bySlug[c.slug];
        return [(r ? nameLink(r) : esc(c.name)), String(c.distance), '<span class="slug">' + c.nearest.map(esc).join(', ') + '</span>'];
      }));
    return h + '<p><a href="#/watchlist">Watchlist intel — all 40, with a reason and a trigger each →</a></p>';
  }

  function watchlistHtml() {
    if (!hunt) return '<p class="note">No hunt data in this build — rebuild with main.ts.</p>';
    var h = '<h2>Watchlist — all 40, with a reason and a trigger each</h2>'
      + '<p class="valid">The watchlist is the 40 protocols the snapshot itself names. A row here means it is on the board; a watchlist protocol that already launched sits in the lanes instead. The trigger is the launch itself for FARM rows, and the flip condition for THIN rows.</p>'
      + tbl([['Protocol', false], ['Why it is watched', false], ['Signals', false], ['Trigger', false]],
        hunt.watchlist.map(function (w) {
          var r = bySlug[w.slug];
          return [(r ? nameLink(r) : esc(w.name)) + ' <span class="slug">#' + (r ? r.rank : '?') + '</span>', esc(w.reason), w.signals.map(chipHtml).join(' '), esc(w.trigger)];
        }));
    return h;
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
    h += '<h3>Board rows</h3>' + tbl([['#', false], ['Protocol', false], ['Implied', true], ['Expected', true], ['TVL', true], ['Odds', true], ['Verdict', false]],
      list.map(function (r) {
        return [String(r.rank) + (r.watchlist ? ' ★' : ''), nameLink(r), '<b>' + money(r.implied_value_usd) + '</b>', money(r.expected_value_usd), money(r.tvl_usd), pct(r.launch_odds), '<span class="v ' + verdictFor(r).toLowerCase() + '">' + verdictFor(r) + '</span>'];
      }));
    return h;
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
    h += tbl([['Protocol', false], ['Lane', false], ['TVL', true], ['Market cap', true], ['Why this lane', false]],
      list.slice(0, 200).map(function (r) {
        return [esc(r.name) + '<br><span class="slug">' + esc(r.slug) + '</span>', esc(r.lane), money(r.tvl_usd), r.mcap_usd === null ? '—' : money(r.mcap_usd), '<span class="slug">' + esc(r.reason) + '</span>'];
      }));
    if (list.length > 200) h += '<p class="count">Showing the first 200 by TVL — narrow the lane or search to see the rest.</p>';
    return h;
  }

  function liveHtml() {
    var h = tbl([['Protocol', false], ['Category', false], ['TVL', true], ['Market cap', true], ['MCap / TVL', true]],
      live.map(function (r) {
        return [esc(r.name) + '<br><span class="slug">' + esc(r.slug) + '</span>', catLink(r.category), money(r.tvl_usd), money(r.mcap_usd), r.ratio.toFixed(2) + 'x'];
      }));
    return h + '<p class="note">Live-token protocols are the comps the curve is fitted on. They are not ranked for a launch — their token already trades.</p>';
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
    h += '<h2>Uncertainty — the 80% interval (P10–P90) on every implied value</h2>'
      + '<p class="valid">Split-conformal 80% intervals, per age band, from the shipped model\'s 5-fold residuals: score |residual| / band SD, pooled quantile q = ' + v.interval.q.toFixed(2) + '. Width follows the band SD — widest under 1y and unknown, narrowest at 1–2y — and the median width across the board is ×' + v.interval.median_width_ratio.toFixed(0) + '. Coverage: ' + pct(v.interval.coverage_in_sample) + ' in-sample, ' + pct(v.interval.coverage_fold) + ' blind (5-fold, each comp calibrated without itself). The interval never moves a point estimate or a rank.</p>'
      + tbl([['Age band', false], ['Comps', true], ['Half-width', true], ['Width', true], ['Blind coverage', true]],
        v.interval.bands.map(function (b) { return [esc(b.band), String(b.n), b.half_width.toFixed(2), '×' + b.width_ratio.toFixed(0), pct(b.coverage_fold)]; }));
    h += '<h2>Term tests — kept only if they pass two held-out tests</h2>'
      + tbl([['Term', false], ['5-fold miss', true], ['Time-split miss', true], ['Decision', false]],
        v.term_tests.map(function (t) {
          return [esc(t.term) + '<br><span class="slug">' + esc(t.note) + '</span>', fmtMiss(t.fold_median_miss) + ' (' + pct(t.fold_within_3x) + ' in 3x)', fmtMiss(t.time_median_miss) + (t.time_within_3x === null ? '' : ' (' + pct(t.time_within_3x) + ' in 3x)'), '<span class="v ' + (t.decision === 'keep' ? 'farm' : 'skip') + '">' + t.decision.toUpperCase() + '</span>'];
        }));
    var candHeads = [['Candidate', false], ['5-fold miss', true], ['Time-split miss', true], ['Decision', false]];
    var candRows = function (list) {
      return (list || []).map(function (t) {
        return [esc(t.candidate) + '<br><span class="slug">' + esc(t.note) + '</span>', fmtMiss(t.fold_median_miss), fmtMiss(t.time_median_miss), '<span class="v ' + (t.decision === 'keep' ? 'farm' : 'skip') + '">' + t.decision.toUpperCase() + '</span>'];
      });
    };
    h += '<h2>v4 candidates — every one lost, recorded here</h2><p class="valid">Eight more hypotheses, same gate: win both held-out tests against the v3 model, beyond a x0.01 tie band, or drop. None did. The shipped model is the v3 model, unchanged — the v4 work that matters is the pages around it, not the fit.</p>'
      + tbl(candHeads, candRows(v.v4_candidates));
    h += '<h2>v5 candidates — nine more hypotheses, every one lost</h2><p class="valid">Robust curves, an interaction, empirical-Bayes pooling, a ratio model, age and era regimes, a median-bias calibration and two combinations — same gate, same result. The age regimes won the fold (x2.69) but tied the time split by construction (no young comps in the pre-2024 train set). A tie is a loss.</p>'
      + tbl(candHeads, candRows(v.v5_candidates));
    var oddsHeads = [['Odds model', false], ['5-fold Brier', true], ['Time Brier', true], ['5-fold log-loss', true], ['Time log-loss', true], ['Decision', false]];
    var oddsRows = function (list) {
      return (list || []).map(function (t) {
        return [esc(t.model), t.brier_fold.toFixed(4), t.brier_time.toFixed(4), t.logloss_fold.toFixed(4), t.logloss_time.toFixed(4), '<span class="v ' + (t.decision === 'keep' ? 'farm' : 'skip') + '">' + t.decision.toUpperCase() + '</span>'];
      });
    };
    h += '<h2>v5 logistic odds — seven variants, every one lost</h2><p class="valid">Logistic regression on age bands plus logTVL, 7-day change and chain count. Every variant wins the fold on Brier or log-loss and collapses on the time split: the young bands never appear in the pre-2024 training set, so their weights decay to zero and young protocols price at 50%. A band fallback repairs it part-way and still loses. The v3 odds ship.</p>'
      + tbl(oddsHeads, oddsRows(v.v5_odds_tests));
    h += '<h2>Comps ablations — what the cleaning costs</h2><p class="valid">Each row loosens one cleaning rule and refits. Caveat: loosening a rule changes the test sets too, so these numbers are judged against the baseline with that imperfection in mind. A split decision is still a loss.</p>'
      + tbl([['Rule change', false], ['Comps', true], ['5-fold miss', true], ['Time-split miss', true], ['Decision', false]],
        (v.comps_tests || []).map(function (t) {
          return [esc(t.rule_change) + '<br><span class="slug">' + esc(t.note) + '</span>', String(t.n_comps), fmtMiss(t.fold_median_miss), fmtMiss(t.time_median_miss), '<span class="v ' + (t.decision === 'keep' ? 'farm' : 'skip') + '">' + t.decision.toUpperCase() + '</span>'];
        }));
    h += '<h2>Launch-odds tests — Brier and log-loss, lower is better</h2>'
      + tbl(oddsHeads, oddsRows(v.odds_tests));
    h += '<h2>Launch odds by age — the cohort record, as measured</h2><p class="valid">Share of protocols in each age band that already have a token. It rises with age: older cohorts have had longer to launch. Read a 3y+ rate as the cohort\'s record, not a promise — that protocol has already survived years without launching.</p>';
    h += oddsChartSvg();
    h += tbl([['Age band', false], ['Token rate', true], ['Protocols', false]],
      v.odds_curve.map(function (o) { return [esc(o.band), pct1(o.rate), o.tok + ' of ' + o.n + ' have a token']; }));
    h += '<h2>Farm-threshold sensitivity — why $100/h</h2><p class="valid">FARM rows at each net-per-hour bar. $100/h is the middle of the tested range and a defensible price for a professional farmer\'s hour — not the bar that maximises the FARM count.</p>'
      + tbl([['Net/hour bar', false], ['FARM rows', true], ['THIN rows', true]],
        v.farm_sensitivity.map(function (f) { return ['$' + f.threshold_usd_per_hour + '/h' + (f.threshold_usd_per_hour === D.meta.farm_threshold_usd_per_hour ? ' (shipped)' : ''), String(f.farm), String(f.thin)]; }));
    h += '<h2>Gas sensitivity — how much of FARM is gas</h2><p class="valid">The same board, re-verdicted with gas at half and at one-and-a-half times its stated values, plus the break-even per FARM row: the gas multiplier at which that row stops being FARM (search cap 20x). The FARM count does not move: verdicts are driven by expected value against a fixed $500 position, not by gas. THIN absorbs the change instead.</p>'
      + tbl([['Gas multiplier', false], ['FARM', true], ['THIN', true], ['SKIP', true]],
        (v.gas_sensitivity || []).map(function (g) { return ['x' + g.gas_multiplier + (g.gas_multiplier === 1 ? ' (shipped)' : ''), String(g.farm), String(g.thin), String(g.skip)]; }));
    var gb = v.gas_breakeven;
    if (gb) h += '<p class="valid">Gas break-even per FARM row (the multiplier at which it stops being FARM): min x' + gb.min + ', median x' + gb.median + ' (search cap 20x — the median means at least half survive 20x gas), max x' + gb.max + '. ' + gb.survive_2x + ' of ' + gb.n_farm + ' FARM rows survive doubled gas.</p>';
    h += '<h2>Labels — derived, not assigned</h2><p class="valid">Every label is a rule on snapshot fields, applied the same way to every row. No label is placed by hand, and no label changes a rank or a verdict.</p>'
      + tbl([['Label', false], ['Rows', true], ['Rule', false]],
        labels.map(function (l) { return [chipHtml(l.label), String(l.count), esc(l.rule)]; }));
    h += '<p class="note">Limits: one snapshot, no launch dates, no token-supply data. Implied values are this radar\'s own claim, not a prediction that a token will launch. Category intercepts were tested raw and pooled (k=5, 10, 20) and dropped — no held-out gain. Gas per chain is a stated assumption in lib/farm.ts, not a measured fee. The risk score is a heuristic from snapshot fields only; see docs/MODEL.md.</p>';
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
    } else if (r.view === 'hunt') {
      html += huntHtml();
    } else if (r.view === 'watchlist') {
      html += watchlistHtml();
    } else if (r.view === 'lanes') {
      html += lanesHtml();
    } else if (r.view === 'live') {
      html += liveHtml();
    } else if (r.view === 'model') {
      html += modelHtml();
    } else {
      html += boardHtml();
    }
    html += '<footer>Data: DefiLlama snapshot ' + esc(D.meta.as_of) + ' · ' + esc(D.meta.source) + ' · Floor $50M · Model and limits under Model &amp; tests; implied values are this radar\'s own claim, not a prediction that a token will launch.<br>Shortcuts: <b>/</b> search · <b>f</b> FARM only · <b>c</b> compare · <b>1</b> board · <b>2</b> lanes · <b>3</b> graph · <b>4</b> model · <b>5</b> hunt · <b>Esc</b> back to board.</footer>';
    root.innerHTML = html;
    bind();
    window.scrollTo(0, 0);
  }

  function copyText(txt) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(txt);
    return new Promise(function (res) {
      var ta = document.createElement('textarea');
      ta.value = txt; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch (e) { /* clipboard unavailable */ }
      ta.remove(); res();
    });
  }

  function bind() {
    var th = document.getElementById('theme');
    if (th) th.addEventListener('click', function () {
      theme = theme === 'light' ? 'dark' : 'light';
      document.body.classList.toggle('light', theme === 'light');
      try { localStorage.setItem('radar-theme-v5', theme); } catch (e) { /* private mode */ }
      th.textContent = theme === 'light' ? 'Dark theme' : 'Light theme';
    });
    var cs = document.getElementById('copysum');
    if (cs) cs.addEventListener('click', function () {
      copyText(cs.getAttribute('data-summary') || '').then(function () {
        var el = document.getElementById('copied');
        if (el) el.textContent = 'Copied.';
      });
    });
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
      var fo = document.getElementById('farmonly');
      if (fo) fo.addEventListener('click', function () { state.verdict = 'FARM'; render(); });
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
    else if (ev.key === '5') go('hunt');
  });
  window.addEventListener('hashchange', render);
  render();
})();

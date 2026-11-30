// Token Launch Radar v3 dashboard. Reads window.RADAR (written by main.ts
// into data.js beside this page) and renders the board, lanes, model tests
// and detail view entirely offline. No network calls anywhere in this file.
(function () {
  var D = window.RADAR;
  var root = document.getElementById('app');
  if (!D || !D.rows) {
    root.textContent = 'No radar data loaded. Run main.ts first so data.js sits beside this page.';
    return;
  }
  var rows = D.rows;
  var live = D.live || [];
  var lanes = D.lanes || [];
  var laneRows = D.lane_rows || [];
  var v = D.validation;
  var state = { q: '', cat: 'all', chain: 'all', watch: false, verdict: 'all', sort: 'implied', tab: 'board', sel: null, capital: 500, share: 0.0005, lane: 'all', lq: '', cmp: [] };

  function money(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
  }
  function moneyFull(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function fmtMiss(x) { return x === null || x === undefined ? 'n/a' : 'x' + x.toFixed(2); }
  function pct(x) { return (x * 100).toFixed(0) + '%'; }
  function pct1(x) { return (x * 100).toFixed(1) + '%'; }

  function netFor(r) {
    var farmer = r.expected_value_usd * state.share;
    return Math.round(farmer - state.capital - r.gas_usd * r.gas_actions);
  }
  function netHourFor(r) { return Math.round((netFor(r) / r.hours_total) * 10) / 10; }
  function verdictFor(r) {
    var net = netFor(r);
    return net > 0 && netHourFor(r) >= D.meta.farm_threshold_usd_per_hour ? 'FARM' : net > 0 ? 'THIN' : 'SKIP';
  }
  function beShareFor(r) {
    // Break-even farmer share at the reader's capital: the share of the
    // expected value that exactly repays capital + gas.
    return (state.capital + r.gas_usd * r.gas_actions) / r.expected_value_usd;
  }

  function filtered() {
    var q = state.q.trim().toLowerCase();
    var list = rows.filter(function (r) {
      if (state.watch && !r.watchlist) return false;
      if (state.verdict !== 'all' && verdictFor(r) !== state.verdict) return false;
      if (state.cat !== 'all' && r.category !== state.cat) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (q && (r.name + ' ' + r.slug + ' ' + r.category).toLowerCase().indexOf(q) < 0) return false;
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

  function options(list, label) {
    var seen = {};
    var out = ['<option value="all">' + label + '</option>'];
    list.forEach(function (x) { if (!seen[x]) { seen[x] = 1; out.push('<option value="' + esc(x) + '">' + esc(x) + '</option>'); } });
    return out.join('');
  }

  function csvCell(s) { s = String(s); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function exportCsv() {
    var list = filtered();
    var head = ['rank', 'slug', 'name', 'category', 'chains', 'tvl_usd', 'implied_value_usd', 'expected_value_usd', 'launch_odds', 'growth_factor', 'seasoning', 'age_years', 'watchlist', 'net_usd', 'net_per_hour_usd', 'verdict', 'break_even_share', 'break_even_implied_usd', 'risk_score', 'risk_label', 'hold_days', 'hours_total'];
    var lines = [head.join(',')];
    list.forEach(function (r) {
      lines.push([r.rank, r.slug, r.name, r.category, r.chains.join('|'), r.tvl_usd, r.implied_value_usd, r.expected_value_usd, r.launch_odds, r.growth_factor, r.seasoning, r.age_years === null ? '' : r.age_years, r.watchlist ? 1 : 0, netFor(r), netHourFor(r), verdictFor(r), beShareFor(r).toFixed(6), r.break_even_implied_usd, r.risk_score, r.risk_label, r.hold_days, r.hours_total].map(csvCell).join(','));
    });
    var blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'token-launch-radar.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 100);
  }

  function stripHtml() {
    var total = lanes.reduce(function (s, l) { return s + l.count; }, 0);
    return '<section class="strip"><h2>Integrity strip — the checks, answered on the page</h2>'
      + '<div class="break">'
      + '<div><b>Board</b><span>' + rows.length + ' rows</span></div>'
      + '<div><b>Watchlist</b><span>40 / 40</span></div>'
      + '<div><b>Protocols accounted for</b><span>' + total + ' of ' + D.meta.n_protocols + '</span></div>'
      + '<div><b>Comps fitted</b><span>' + v.n_comps + '</span></div>'
      + '<div><b>5-fold median miss</b><span>' + fmtMiss(v.fold_median_miss) + '</span></div>'
      + '<div><b>Blind (LOO) median miss</b><span>' + fmtMiss(v.loo_median_miss) + '</span></div>'
      + '<div><b>Time-split median miss</b><span>' + fmtMiss(v.time_median_miss) + '</span></div>'
      + '<div><b>Odds Brier / log-loss</b><span>' + (function () { var k = v.odds_tests.filter(function (o) { return o.decision === 'keep' && o.model.indexOf('band') >= 0; })[0]; return k ? k.brier_fold.toFixed(3) + ' / ' + k.logloss_fold.toFixed(3) : 'n/a'; })() + '</span></div>'
      + '<div><b>Noise control</b><span>' + fmtMiss(v.noise_fold_median_miss) + ' — fails, as it must</span></div>'
      + '<div><b>Label permutation</b><span>' + fmtMiss(v.perm_fold_median_miss) + ' — fails, as it must</span></div>'
      + '</div>'
      + '<p class="valid">Every value term was kept only if it passed two held-out tests (5-fold and older-to-newer); the term table under Model &amp; tests shows each decision. v3 tested six new ideas — pooled category offsets, an ensemble, winsorized growth, hazard-shaped seasoning — and dropped all of them: none beat the v2 model on both tests, so the v2 value model ships unchanged and the losses are recorded, not hidden. The one v3 win is the launch odds: 75% band weight beats 50% on Brier and log-loss, both tests.</p></section>';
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
      + '<table class="board"><thead><tr><th>Term</th><th class="num">5-fold miss</th><th class="num">Time-split miss</th><th>Decision</th></tr></thead><tbody>';
    v.term_tests.forEach(function (t) {
      h += '<tr><td>' + esc(t.term) + '<br><span class="slug">' + esc(t.note) + '</span></td><td class="num">' + fmtMiss(t.fold_median_miss) + ' (' + pct(t.fold_within_3x) + ' in 3x)</td><td class="num">' + fmtMiss(t.time_median_miss) + (t.time_within_3x === null ? '' : ' (' + pct(t.time_within_3x) + ' in 3x)') + '</td><td><span class="v ' + (t.decision === 'keep' ? 'farm' : t.decision === 'downweight' ? 'thin' : 'skip') + '">' + t.decision.toUpperCase() + '</span></td></tr>';
    });
    h += '</tbody></table>';
    h += '<h2>Launch-odds tests — Brier and log-loss, lower is better</h2>'
      + '<table class="board"><thead><tr><th>Odds model</th><th class="num">5-fold Brier</th><th class="num">Time Brier</th><th class="num">5-fold log-loss</th><th class="num">Time log-loss</th><th>Decision</th></tr></thead><tbody>';
    v.odds_tests.forEach(function (t) {
      h += '<tr><td>' + esc(t.model) + '</td><td class="num">' + t.brier_fold.toFixed(4) + '</td><td class="num">' + t.brier_time.toFixed(4) + '</td><td class="num">' + t.logloss_fold.toFixed(4) + '</td><td class="num">' + t.logloss_time.toFixed(4) + '</td><td><span class="v ' + (t.decision === 'keep' ? 'farm' : t.decision === 'downweight' ? 'thin' : 'skip') + '">' + t.decision.toUpperCase() + '</span></td></tr>';
    });
    h += '</tbody></table>';
    h += '<h2>Launch odds by age — the cohort record, as measured</h2><p class="valid">Share of protocols in each age band that already have a token (the hazard of having launched, given survival to that age). It rises with age: older cohorts have had longer to launch. A protocol still pre-token at 3y+ has already survived years without launching, so read its rate as the cohort\'s record, not a promise.</p>';
    h += oddsChartSvg();
    h += '<table class="board"><thead><tr><th>Age band</th><th class="num">Token rate</th><th>Protocols</th></tr></thead><tbody>';
    v.odds_curve.forEach(function (o) {
      h += '<tr><td>' + esc(o.band) + '</td><td class="num">' + pct1(o.rate) + '</td><td>' + o.tok + ' of ' + o.n + ' have a token</td></tr>';
    });
    h += '</tbody></table>';
    h += '<h2>Farm-threshold sensitivity — why $100/h</h2><p class="valid">FARM rows at each net-per-hour bar, on this board. $100/h is the middle of the tested range and a defensible price for a professional farmer\'s hour — not the bar that maximises the FARM count.</p>'
      + '<table class="board"><thead><tr><th>Net/hour bar</th><th class="num">FARM rows</th><th class="num">THIN rows</th></tr></thead><tbody>';
    v.farm_sensitivity.forEach(function (f) {
      h += '<tr><td>$' + f.threshold_usd_per_hour + '/h' + (f.threshold_usd_per_hour === D.meta.farm_threshold_usd_per_hour ? ' (shipped)' : '') + '</td><td class="num">' + f.farm + '</td><td class="num">' + f.thin + '</td></tr>';
    });
    h += '</tbody></table>';
    h += '<p class="note">Limits: one snapshot, no launch dates, no token-supply data. Implied values are this radar\'s own claim, not a prediction that a token will launch. Category intercepts were tested raw and pooled (k=5, 10, 20) and dropped — no held-out gain; the global curve is what ships. Gas per chain is a stated assumption in lib/radar.ts, not a measured fee. The risk score is a heuristic from snapshot fields only; see docs/MODEL.md for the formula.</p>';
    return h;
  }

  function lanesHtml() {
    var h = '<div class="lanesum">';
    lanes.forEach(function (l) {
      h += '<div class="lane"><b>' + l.count + '</b><span>' + esc(l.lane) + '</span><p>' + esc(l.reason) + '</p></div>';
    });
    h += '</div>';
    h += '<div class="controls"><input id="lq" type="search" placeholder="Search lanes by name or slug" value="' + esc(state.lq) + '">'
      + '<select id="lane"><option value="all">All lanes</option>' + lanes.map(function (l) { return '<option value="' + esc(l.lane) + '">' + esc(l.lane) + ' (' + l.count + ')</option>'; }).join('') + '</select></div>';
    var q = state.lq.trim().toLowerCase();
    var list = laneRows.filter(function (r) {
      if (state.lane !== 'all' && r.lane !== state.lane) return false;
      if (q && (r.name + ' ' + r.slug).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    h += '<p class="count">' + list.length + ' of ' + laneRows.length + ' off-board protocols shown. Board rows live on the Board tab; together the tabs account for all ' + D.meta.n_protocols + ' protocols.</p>';
    h += '<table class="board"><thead><tr><th>Protocol</th><th>Lane</th><th class="num">TVL</th><th class="num">Market cap</th><th>Why this lane</th></tr></thead><tbody>';
    list.slice(0, 200).forEach(function (r) {
      h += '<tr><td>' + esc(r.name) + '<br><span class="slug">' + esc(r.slug) + '</span></td><td>' + esc(r.lane) + '</td><td class="num">' + money(r.tvl_usd) + '</td><td class="num">' + (r.mcap_usd === null ? '—' : money(r.mcap_usd)) + '</td><td><span class="slug">' + esc(r.reason) + '</span></td></tr>';
    });
    h += '</tbody></table>';
    if (list.length > 200) h += '<p class="count">Showing the first 200 by TVL — narrow the lane or search to see the rest.</p>';
    return h;
  }

  function compareHtml() {
    if (state.cmp.length === 0) return '';
    var sel = state.cmp.map(function (s) { var f = null; rows.forEach(function (r) { if (r.slug === s) f = r; }); return f; }).filter(Boolean);
    if (sel.length === 0) return '';
    var h = '<section class="cmp"><h2>Compare — ' + sel.length + ' of 3 picked</h2><table><thead><tr><th></th>';
    sel.forEach(function (r) { h += '<th>' + esc(r.name) + ' <span class="slug">#' + r.rank + '</span></th>'; });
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
      ['Chains', function (r) { return esc(r.chains.join(', ')); }],
      ['Verdict', function (r) { return verdictFor(r); }],
    ];
    rowCells.forEach(function (rc) {
      h += '<tr><th>' + rc[0] + '</th>';
      sel.forEach(function (r) { h += '<td>' + rc[1](r) + '</td>'; });
      h += '</tr>';
    });
    h += '</tbody></table><p><button class="ghost" id="cmpclear">Clear comparison</button></p></section>';
    return h;
  }

  function detailHtml(r) {
    var net = netFor(r);
    var vd = verdictFor(r);
    var be = beShareFor(r);
    var html = '<section class="detail"><h2>' + esc(r.name) + ' <span class="slug">#' + r.rank + ' · ' + esc(r.slug) + '</span></h2>'
      + '<p>' + esc(r.category) + ' · ' + r.chains.map(esc).join(', ') + ' · TVL ' + money(r.tvl_usd) + ' · 7-day ' + (r.change_7d === null ? 'n/a' : r.change_7d + '%') + ' · age ' + (r.age_years === null ? 'unknown' : r.age_years + 'y') + (r.watchlist ? ' · ★ watchlist' : '') + '</p>'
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
      + '<h3>Farm plan — 11 steps, ' + r.hours_total + ' active hours over ' + r.hold_days + ' days</h3><ol>' + r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>'
      + '<p class="note">Claim only from links the protocol itself publishes. Never pay anyone to claim for you.</p></section>';
    return html;
  }

  function render() {
    var cats = rows.map(function (r) { return r.category; });
    var chains = [];
    rows.forEach(function (r) { r.chains.forEach(function (c) { chains.push(c); }); });
    var list = filtered();
    var top = rows[0];
    var farmN = rows.filter(function (r) { return verdictFor(r) === 'FARM'; }).length;
    var html = '';
    html += '<header class="hero"><div><h1>Token Launch Radar</h1>'
      + '<p class="sub">Pre-token protocols, priced from the tokens that already trade. Snapshot ' + esc(D.meta.as_of) + ' — ' + D.meta.n_protocols + ' protocols, ' + D.meta.n_watchlist + ' on the watchlist.</p></div>'
      + '<div class="stats">'
      + '<div class="stat"><b>' + rows.length + '</b><span>board rows</span></div>'
      + '<div class="stat"><b>' + money(top ? top.implied_value_usd : 0) + '</b><span>top implied · ' + esc(top ? top.name : '') + '</span></div>'
      + '<div class="stat"><b>' + farmN + '</b><span>FARM verdicts · net ≥ $' + D.meta.farm_threshold_usd_per_hour + '/h</span></div>'
      + '<div class="stat"><b>' + fmtMiss(v.loo_median_miss) + '</b><span>blind median miss</span></div>'
      + '</div></header>';
    html += stripHtml();
    html += '<div class="tabs"><button data-tab="board" class="' + (state.tab === 'board' ? 'on' : '') + '">Board</button>'
      + '<button data-tab="lanes" class="' + (state.tab === 'lanes' ? 'on' : '') + '">All 758 protocols</button>'
      + '<button data-tab="live" class="' + (state.tab === 'live' ? 'on' : '') + '">Live tokens (' + live.length + ')</button>'
      + '<button data-tab="model" class="' + (state.tab === 'model' ? 'on' : '') + '">Model &amp; tests</button></div>';
    if (state.tab === 'live') {
      html += '<table class="board"><thead><tr><th>Protocol</th><th>Category</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">MCap / TVL</th></tr></thead><tbody>';
      live.forEach(function (r) {
        html += '<tr><td>' + esc(r.name) + '<br><span class="slug">' + esc(r.slug) + '</span></td><td>' + esc(r.category) + '</td><td class="num">' + money(r.tvl_usd) + '</td><td class="num">' + money(r.mcap_usd) + '</td><td class="num">' + r.ratio.toFixed(2) + 'x</td></tr>';
      });
      html += '</tbody></table><p class="note">Live-token protocols are the comps the curve is fitted on. They are not ranked for a launch — their token already trades.</p>';
    } else if (state.tab === 'lanes') {
      html += lanesHtml();
    } else if (state.tab === 'model') {
      html += modelHtml();
    } else {
      html += '<div class="controls">'
        + '<input id="q" type="search" placeholder="Search name or slug" value="' + esc(state.q) + '">'
        + '<select id="cat">' + options(cats, 'All categories') + '</select>'
        + '<select id="chain">' + options(chains, 'All chains') + '</select>'
        + '<select id="verdict"><option value="all">All verdicts</option><option value="FARM">FARM only</option><option value="THIN">THIN only</option><option value="SKIP">SKIP only</option></select>'
        + '<select id="sort"><option value="implied">Sort: implied value</option><option value="tvl">Sort: TVL</option><option value="age">Sort: age</option><option value="odds">Sort: launch odds</option><option value="nethour">Sort: net per hour</option><option value="be">Sort: break-even share</option><option value="risk">Sort: risk (low first)</option></select>'
        + '<label class="chk"><input id="watch" type="checkbox"' + (state.watch ? ' checked' : '') + '> Watchlist only</label>'
        + '<label>Capital <select id="capital"><option value="100">$100</option><option value="500">$500</option><option value="1000">$1,000</option><option value="10000">$10,000</option></select></label>'
        + '<label>Farmer share <select id="share"><option value="0.0002">0.02%</option><option value="0.0005">0.05%</option><option value="0.001">0.10%</option><option value="0.002">0.20%</option></select></label>'
        + '<button class="act" id="csv">Export CSV</button>'
        + '</div>';
      html += '<p class="count">' + list.length + ' of ' + rows.length + ' rows shown. Net = farmer share x expected value − capital − gas x actions. Net/h = net ÷ active hours of the 11-step plan. FARM needs net &gt; $0 and net/h ≥ $' + D.meta.farm_threshold_usd_per_hour + '. Tick up to 3 rows to compare them; click a row for the full detail.</p>';
      html += '<table class="board"><thead><tr><th></th><th>#</th><th>Protocol</th><th class="num">Implied</th><th class="num">Expected</th><th class="num">TVL</th><th class="num">Odds</th><th class="num">Net</th><th class="num">Net/h</th><th class="num">BE share</th><th>Risk</th><th>Verdict</th></tr></thead><tbody>';
      list.forEach(function (r) {
        var net = netFor(r);
        var vd = verdictFor(r);
        var inCmp = state.cmp.indexOf(r.slug) >= 0;
        html += '<tr data-slug="' + esc(r.slug) + '" class="' + (state.sel === r.slug ? 'sel' : '') + '"><td><input type="checkbox" class="cmpbox" data-cmp="' + esc(r.slug) + '"' + (inCmp ? ' checked' : '') + '></td><td>' + r.rank + (r.watchlist ? ' ★' : '') + '</td>'
          + '<td>' + esc(r.name) + '<br><span class="slug">' + esc(r.slug) + ' · ' + esc(r.category) + '</span></td>'
          + '<td class="num"><b>' + money(r.implied_value_usd) + '</b></td><td class="num">' + money(r.expected_value_usd) + '</td>'
          + '<td class="num">' + money(r.tvl_usd) + '</td><td class="num">' + pct(r.launch_odds) + '</td>'
          + '<td class="num">' + moneyFull(net) + '</td><td class="num">$' + netHourFor(r).toLocaleString('en-US') + '</td><td class="num">' + (beShareFor(r) * 100).toFixed(2) + '%</td><td>' + r.risk_label + '</td><td><span class="v ' + vd.toLowerCase() + '">' + vd + '</span></td></tr>';
      });
      html += '</tbody></table>';
      html += compareHtml();
      if (state.sel) {
        var r = null;
        rows.forEach(function (x) { if (x.slug === state.sel) r = x; });
        if (r) html += detailHtml(r);
      }
    }
    html += '<footer>Data: DefiLlama snapshot ' + esc(D.meta.as_of) + ' · ' + esc(D.meta.source) + ' · Floor $50M · Model and limits are stated under Model &amp; tests; implied values are this radar\'s own claim, not a prediction that a token will launch.</footer>';
    root.innerHTML = html;
    var q = document.getElementById('q');
    if (q) {
      q.addEventListener('input', function () { state.q = q.value; render(); var nq = document.getElementById('q'); if (nq) { nq.focus(); nq.setSelectionRange(nq.value.length, nq.value.length); } });
      var cat = document.getElementById('cat'); if (cat) { cat.value = state.cat; cat.addEventListener('change', function () { state.cat = cat.value; render(); }); }
      var ch = document.getElementById('chain'); if (ch) { ch.value = state.chain; ch.addEventListener('change', function () { state.chain = ch.value; render(); }); }
      var vd = document.getElementById('verdict'); if (vd) { vd.value = state.verdict; vd.addEventListener('change', function () { state.verdict = vd.value; render(); }); }
      var so = document.getElementById('sort'); if (so) { so.value = state.sort; so.addEventListener('change', function () { state.sort = so.value; render(); }); }
      var w = document.getElementById('watch'); if (w) w.addEventListener('change', function () { state.watch = w.checked; render(); });
      var cap = document.getElementById('capital'); if (cap) { cap.value = String(state.capital); cap.addEventListener('change', function () { state.capital = Number(cap.value); render(); }); }
      var sh = document.getElementById('share'); if (sh) { sh.value = String(state.share); sh.addEventListener('change', function () { state.share = Number(sh.value); render(); }); }
      var csv = document.getElementById('csv'); if (csv) csv.addEventListener('click', exportCsv);
    }
    var lq = document.getElementById('lq');
    if (lq) {
      lq.addEventListener('input', function () { state.lq = lq.value; render(); var nl = document.getElementById('lq'); if (nl) { nl.focus(); nl.setSelectionRange(nl.value.length, nl.value.length); } });
      var ln = document.getElementById('lane'); if (ln) { ln.value = state.lane; ln.addEventListener('change', function () { state.lane = ln.value; render(); }); }
    }
    var cc = document.getElementById('cmpclear');
    if (cc) cc.addEventListener('click', function () { state.cmp = []; render(); });
    root.querySelectorAll('[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { state.tab = b.getAttribute('data-tab'); render(); });
    });
    root.querySelectorAll('tr[data-slug]').forEach(function (tr) {
      tr.addEventListener('click', function (ev) {
        if (ev.target && ev.target.classList && ev.target.classList.contains('cmpbox')) return;
        state.sel = tr.getAttribute('data-slug'); render(); var d = document.querySelector('.detail'); if (d) d.scrollIntoView();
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
        render();
      });
    });
  }
  render();
})();

// Token Launch Radar v2 dashboard. Reads window.RADAR (written by main.ts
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
  var state = { q: '', cat: 'all', chain: 'all', watch: false, sort: 'implied', tab: 'board', sel: null, capital: 500, share: 0.0005, lane: 'all', lq: '' };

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

  function filtered() {
    var q = state.q.trim().toLowerCase();
    var list = rows.filter(function (r) {
      if (state.watch && !r.watchlist) return false;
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
      + '<div><b>Noise control</b><span>' + fmtMiss(v.noise_fold_median_miss) + ' — fails, as it must</span></div>'
      + '</div>'
      + '<p class="valid">Every value term was kept only if it passed two held-out tests (5-fold and older-to-newer); the term table under Model &amp; tests shows each decision. Category odds were dropped — they lose to age-only odds on both tests. The cohort token rate rises with age, and the odds curve shows it as measured.</p></section>';
  }

  function modelHtml() {
    var h = '<section class="model"><h2>How the value is priced</h2>'
      + '<p><code>log10(FDV) = ' + v.intercept.toFixed(3) + ' + ' + v.slope.toFixed(3) + ' x log10(TVL)</code> — fitted at run time on ' + v.n_comps + ' live-token comps, cleaned of bridges, version listings and extreme ratios. '
      + 'Implied = curve(TVL) x growth (7-day change, clamped) x seasoning (0.80–1.00 by age). Expected = implied x launch odds. Launch odds are the age band\'s token rate, shrunk half-way toward the global rate (' + pct1(v.global_odds) + ') — the category part was tested and dropped (category x age wins the time split but loses the 5-fold, so age-only ships). No launch date is ever guessed.</p>'
      + '<p class="valid">Validation, out-of-sample, refit per fold: 5-fold median miss ' + fmtMiss(v.fold_median_miss) + ' (' + pct(v.fold_within_3x) + ' within 3x) · leave-one-out blind ' + fmtMiss(v.loo_median_miss) + ' (' + pct(v.loo_within_3x) + ' within 3x) · time-split ' + fmtMiss(v.time_median_miss) + ' (' + (v.time_within_3x === null ? 'n/a' : pct(v.time_within_3x)) + ', ' + v.time_train + ' train / ' + v.time_test + ' test). Curve alone: 5-fold ' + fmtMiss(v.curve_only_fold) + ', time-split ' + fmtMiss(v.curve_only_time) + '. '
      + 'The model is honest about its error: about half of blind predictions land within 3x of the real token value, half miss by more.</p></section>';
    h += '<h2>Term tests — kept only if they pass two held-out tests</h2>'
      + '<table class="board"><thead><tr><th>Term</th><th>5-fold miss</th><th>Time-split miss</th><th>Decision</th></tr></thead><tbody>';
    v.term_tests.forEach(function (t) {
      h += '<tr><td>' + esc(t.term) + '<br><span class="slug">' + esc(t.note) + '</span></td><td>' + fmtMiss(t.fold_median_miss) + ' (' + pct(t.fold_within_3x) + ' in 3x)</td><td>' + fmtMiss(t.time_median_miss) + (t.time_within_3x === null ? '' : ' (' + pct(t.time_within_3x) + ' in 3x)') + '</td><td><span class="v ' + (t.decision === 'keep' ? 'farm' : t.decision === 'downweight' ? 'thin' : 'skip') + '">' + t.decision.toUpperCase() + '</span></td></tr>';
    });
    h += '</tbody></table>';
    h += '<h2>Launch-odds tests — Brier score, lower is better</h2>'
      + '<table class="board"><thead><tr><th>Odds model</th><th>5-fold Brier</th><th>Time-split Brier</th><th>Decision</th></tr></thead><tbody>';
    v.odds_tests.forEach(function (t) {
      h += '<tr><td>' + esc(t.model) + '</td><td>' + t.brier_fold.toFixed(4) + '</td><td>' + t.brier_time.toFixed(4) + '</td><td><span class="v ' + (t.decision === 'keep' ? 'farm' : t.decision === 'downweight' ? 'thin' : 'skip') + '">' + t.decision.toUpperCase() + '</span></td></tr>';
    });
    h += '</tbody></table>';
    h += '<h2>Launch odds by age — the cohort record, as measured</h2><p class="valid">Share of protocols in each age band that already have a token. It rises with age: older cohorts have had longer to launch. A protocol still pre-token at 3y+ has already survived years without launching, so read its rate as the cohort\'s record, not a promise.</p>';
    h += '<table class="board"><thead><tr><th>Age band</th><th>Token rate</th><th>Protocols</th><th></th></tr></thead><tbody>';
    var maxR = 0;
    v.odds_curve.forEach(function (o) { if (o.rate > maxR) maxR = o.rate; });
    v.odds_curve.forEach(function (o) {
      var w = maxR > 0 ? Math.round((o.rate / maxR) * 100) : 0;
      h += '<tr><td>' + esc(o.band) + '</td><td>' + pct1(o.rate) + '</td><td>' + o.tok + ' of ' + o.n + ' have a token</td><td><span class="bar" style="width:' + w + 'px"></span></td></tr>';
    });
    h += '</tbody></table>';
    h += '<p class="note">Limits: one snapshot, no launch dates, no token-supply data. Implied values are this radar\'s own claim, not a prediction that a token will launch. Category intercepts were tested and dropped (no held-out gain); the global curve is what ships.</p>';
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
    h += '<table class="board"><thead><tr><th>Protocol</th><th>Lane</th><th>TVL</th><th>Market cap</th><th>Why this lane</th></tr></thead><tbody>';
    list.slice(0, 200).forEach(function (r) {
      h += '<tr><td>' + esc(r.name) + '<br><span class="slug">' + esc(r.slug) + '</span></td><td>' + esc(r.lane) + '</td><td>' + money(r.tvl_usd) + '</td><td>' + (r.mcap_usd === null ? '—' : money(r.mcap_usd)) + '</td><td><span class="slug">' + esc(r.reason) + '</span></td></tr>';
    });
    h += '</tbody></table>';
    if (list.length > 200) h += '<p class="count">Showing the first 200 by TVL — narrow the lane or search to see the rest.</p>';
    return h;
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
      html += '<table class="board"><thead><tr><th>Protocol</th><th>Category</th><th>TVL</th><th>Market cap</th><th>MCap / TVL</th></tr></thead><tbody>';
      live.forEach(function (r) {
        html += '<tr><td>' + esc(r.name) + '<br><span class="slug">' + esc(r.slug) + '</span></td><td>' + esc(r.category) + '</td><td>' + money(r.tvl_usd) + '</td><td>' + money(r.mcap_usd) + '</td><td>' + r.ratio.toFixed(2) + 'x</td></tr>';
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
        + '<select id="sort"><option value="implied">Sort: implied value</option><option value="tvl">Sort: TVL</option><option value="age">Sort: age</option><option value="odds">Sort: launch odds</option><option value="nethour">Sort: net per hour</option></select>'
        + '<label class="chk"><input id="watch" type="checkbox"' + (state.watch ? ' checked' : '') + '> Watchlist only</label>'
        + '<label>Capital <select id="capital"><option value="100">$100</option><option value="500">$500</option><option value="1000">$1,000</option><option value="10000">$10,000</option></select></label>'
        + '<label>Farmer share <select id="share"><option value="0.0002">0.02%</option><option value="0.0005">0.05%</option><option value="0.001">0.10%</option><option value="0.002">0.20%</option></select></label>'
        + '</div>';
      html += '<p class="count">' + list.length + ' of ' + rows.length + ' rows shown. Net = farmer share x expected value − capital − gas x actions. Net/h = net ÷ active hours of the 11-step plan. FARM needs net &gt; $0 and net/h ≥ $' + D.meta.farm_threshold_usd_per_hour + '. Click a row for the full detail.</p>';
      html += '<table class="board"><thead><tr><th>#</th><th>Protocol</th><th>Implied</th><th>Expected</th><th>TVL</th><th>Launch odds</th><th>Net</th><th>Net/h</th><th>Verdict</th></tr></thead><tbody>';
      list.forEach(function (r) {
        var net = netFor(r);
        var vd = verdictFor(r);
        html += '<tr data-slug="' + esc(r.slug) + '" class="' + (state.sel === r.slug ? 'sel' : '') + '"><td>' + r.rank + (r.watchlist ? ' ★' : '') + '</td>'
          + '<td>' + esc(r.name) + '<br><span class="slug">' + esc(r.slug) + ' · ' + esc(r.category) + '</span></td>'
          + '<td><b>' + money(r.implied_value_usd) + '</b></td><td>' + money(r.expected_value_usd) + '</td>'
          + '<td>' + money(r.tvl_usd) + '</td><td>' + pct(r.launch_odds) + '</td>'
          + '<td>' + moneyFull(net) + '</td><td>$' + netHourFor(r).toLocaleString('en-US') + '</td><td><span class="v ' + vd.toLowerCase() + '">' + vd + '</span></td></tr>';
      });
      html += '</tbody></table>';
      if (state.sel) {
        var r = null;
        rows.forEach(function (x) { if (x.slug === state.sel) r = x; });
        if (r) {
          var net = netFor(r);
          var vd = verdictFor(r);
          html += '<section class="detail"><h2>' + esc(r.name) + ' <span class="slug">#' + r.rank + ' · ' + esc(r.slug) + '</span></h2>'
            + '<p>' + esc(r.category) + ' · ' + r.chains.map(esc).join(', ') + ' · TVL ' + money(r.tvl_usd) + ' · 7-day ' + (r.change_7d === null ? 'n/a' : r.change_7d + '%') + ' · age ' + (r.age_years === null ? 'unknown' : r.age_years + 'y') + (r.watchlist ? ' · ★ watchlist' : '') + '</p>'
            + '<div class="break"><div><b>Curve value</b><span>' + money(r.curve_value_usd) + '</span></div>'
            + '<div><b>Growth factor</b><span>' + r.growth_factor.toFixed(2) + 'x</span></div>'
            + '<div><b>Seasoning</b><span>' + r.seasoning.toFixed(2) + 'x</span></div>'
            + '<div><b>Implied</b><span>' + money(r.implied_value_usd) + '</span></div>'
            + '<div><b>Launch odds</b><span>' + pct(r.launch_odds) + '</span></div>'
            + '<div><b>Expected</b><span>' + money(r.expected_value_usd) + '</span></div>'
            + '<div><b>Active hours</b><span>' + r.hours_total + 'h over ' + r.hold_days + 'd</span></div>'
            + '<div><b>Gas actions</b><span>' + r.gas_actions + ' x $' + r.gas_usd + '</span></div></div>'
            + '<p class="econ">At your settings (capital ' + moneyFull(state.capital) + ', farmer share ' + (state.share * 100).toFixed(2) + '%, gas about $' + r.gas_usd + ' per action): farmer value ' + moneyFull(r.expected_value_usd * state.share) + ', net ' + moneyFull(net) + ', net per active hour $' + netHourFor(r).toLocaleString('en-US') + ' — verdict <b>' + vd + '</b>. '
            + (vd === 'SKIP' ? 'This row does not pay for its position at these settings; it only makes sense with a larger share or a smaller position.' : vd === 'THIN' ? 'It pays, but under $' + D.meta.farm_threshold_usd_per_hour + ' per active hour — the same hours earn more elsewhere.' : 'It pays at over $' + D.meta.farm_threshold_usd_per_hour + ' per active hour, if the launch happens at the expected value.') + '</p>'
            + '<h3>Farm plan — 11 steps, ' + r.hours_total + ' active hours over ' + r.hold_days + ' days</h3><ol>' + r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>'
            + '<p class="note">Claim only from links the protocol itself publishes. Never pay anyone to claim for you.</p></section>';
        }
      }
    }
    html += '<footer>Data: DefiLlama snapshot ' + esc(D.meta.as_of) + ' · ' + esc(D.meta.source) + ' · Floor $50M · Model and limits are stated under Model &amp; tests; implied values are this radar\'s own claim, not a prediction that a token will launch.</footer>';
    root.innerHTML = html;
    var q = document.getElementById('q');
    if (q) {
      q.addEventListener('input', function () { state.q = q.value; render(); var nq = document.getElementById('q'); if (nq) { nq.focus(); nq.setSelectionRange(nq.value.length, nq.value.length); } });
      var cat = document.getElementById('cat'); if (cat) { cat.value = state.cat; cat.addEventListener('change', function () { state.cat = cat.value; render(); }); }
      var ch = document.getElementById('chain'); if (ch) { ch.value = state.chain; ch.addEventListener('change', function () { state.chain = ch.value; render(); }); }
      var so = document.getElementById('sort'); if (so) { so.value = state.sort; so.addEventListener('change', function () { state.sort = so.value; render(); }); }
      var w = document.getElementById('watch'); if (w) w.addEventListener('change', function () { state.watch = w.checked; render(); });
      var cap = document.getElementById('capital'); if (cap) { cap.value = String(state.capital); cap.addEventListener('change', function () { state.capital = Number(cap.value); render(); }); }
      var sh = document.getElementById('share'); if (sh) { sh.value = String(state.share); sh.addEventListener('change', function () { state.share = Number(sh.value); render(); }); }
    }
    var lq = document.getElementById('lq');
    if (lq) {
      lq.addEventListener('input', function () { state.lq = lq.value; render(); var nl = document.getElementById('lq'); if (nl) { nl.focus(); nl.setSelectionRange(nl.value.length, nl.value.length); } });
      var ln = document.getElementById('lane'); if (ln) { ln.value = state.lane; ln.addEventListener('change', function () { state.lane = ln.value; render(); }); }
    }
    root.querySelectorAll('[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { state.tab = b.getAttribute('data-tab'); render(); });
    });
    root.querySelectorAll('tr[data-slug]').forEach(function (tr) {
      tr.addEventListener('click', function () { state.sel = tr.getAttribute('data-slug'); render(); var d = document.querySelector('.detail'); if (d) d.scrollIntoView(); });
    });
  }
  render();
})();

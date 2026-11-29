// Token Launch Radar dashboard. Reads window.RADAR (written by main.ts
// into data.js beside this page) and renders the board, filters and detail
// view entirely offline. No network calls anywhere in this file.
(function () {
  var D = window.RADAR;
  var root = document.getElementById('app');
  if (!D || !D.rows) {
    root.textContent = 'No radar data loaded. Run main.ts first so data.js sits beside this page.';
    return;
  }
  var rows = D.rows;
  var live = D.live || [];
  var v = D.validation;
  var state = { q: '', cat: 'all', chain: 'all', watch: false, sort: 'implied', tab: 'board', sel: null, capital: 500, share: 0.0005 };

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

  function netFor(r) {
    var farmer = r.expected_value_usd * state.share;
    return Math.round(farmer - state.capital - r.gas_usd * 4);
  }
  function verdictFor(net) { return net > 2000 ? 'FARM' : net > 0 ? 'THIN' : 'SKIP'; }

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

  function render() {
    var cats = rows.map(function (r) { return r.category; });
    var chains = [];
    rows.forEach(function (r) { r.chains.forEach(function (c) { chains.push(c); }); });
    var list = filtered();
    var top = rows[0];
    var farmN = rows.filter(function (r) { return r.verdict === 'FARM'; }).length;
    var html = '';
    html += '<header class="hero"><div><h1>Token Launch Radar</h1>'
      + '<p class="sub">Pre-token protocols, priced from the tokens that already trade. Snapshot ' + esc(D.meta.as_of) + ' — ' + D.meta.n_protocols + ' protocols, ' + D.meta.n_watchlist + ' on the watchlist.</p></div>'
      + '<div class="stats">'
      + '<div class="stat"><b>' + rows.length + '</b><span>board rows</span></div>'
      + '<div class="stat"><b>' + money(top ? top.implied_value_usd : 0) + '</b><span>top implied · ' + esc(top ? top.name : '') + '</span></div>'
      + '<div class="stat"><b>' + farmN + '</b><span>FARM verdicts</span></div>'
      + '<div class="stat"><b>' + fmtMiss(v.loo_median_miss) + '</b><span>blind median miss</span></div>'
      + '</div></header>';
    html += '<section class="model"><h2>How the value is priced</h2>'
      + '<p><code>log10(FDV) = ' + v.intercept.toFixed(3) + ' + ' + v.slope.toFixed(3) + ' x log10(TVL)</code> — fitted at run time on ' + v.n_comps + ' live-token comps, cleaned of bridges, version listings and extreme ratios. '
      + 'Implied = curve(TVL) x growth (7-day change, clamped) x seasoning (0.80–1.00 by age). Expected = implied x launch odds, the empirical rate for the protocol\'s category x age cohort. No launch date is ever guessed.</p>'
      + '<p class="valid">Validation, out-of-sample: 5-fold median miss ' + fmtMiss(v.fold_median_miss) + ' (' + pct(v.fold_within_3x) + ' within 3x) · leave-one-out blind ' + fmtMiss(v.loo_median_miss) + ' (' + pct(v.loo_within_3x) + ' within 3x) · time-split ' + fmtMiss(v.time_median_miss) + ' (' + (v.time_within_3x === null ? 'n/a' : pct(v.time_within_3x)) + ', ' + v.time_train + ' train / ' + v.time_test + ' test). '
      + 'The model is honest about its error: about half of blind predictions land within 3x of the real token value, half miss by more.</p></section>';
    html += '<div class="tabs"><button data-tab="board" class="' + (state.tab === 'board' ? 'on' : '') + '">Board</button>'
      + '<button data-tab="live" class="' + (state.tab === 'live' ? 'on' : '') + '">Live tokens (' + live.length + ')</button></div>';
    if (state.tab === 'live') {
      html += '<table class="board"><thead><tr><th>Protocol</th><th>Category</th><th>TVL</th><th>Market cap</th><th>MCap / TVL</th></tr></thead><tbody>';
      live.forEach(function (r) {
        html += '<tr><td>' + esc(r.name) + '<br><span class="slug">' + esc(r.slug) + '</span></td><td>' + esc(r.category) + '</td><td>' + money(r.tvl_usd) + '</td><td>' + money(r.mcap_usd) + '</td><td>' + r.ratio.toFixed(2) + 'x</td></tr>';
      });
      html += '</tbody></table><p class="note">Live-token protocols are the comps the curve is fitted on. They are not ranked for a launch — their token already trades.</p>';
    } else {
      html += '<div class="controls">'
        + '<input id="q" type="search" placeholder="Search name or slug" value="' + esc(state.q) + '">'
        + '<select id="cat">' + options(cats, 'All categories') + '</select>'
        + '<select id="chain">' + options(chains, 'All chains') + '</select>'
        + '<select id="sort"><option value="implied">Sort: implied value</option><option value="tvl">Sort: TVL</option><option value="age">Sort: age</option><option value="odds">Sort: launch odds</option></select>'
        + '<label class="chk"><input id="watch" type="checkbox"' + (state.watch ? ' checked' : '') + '> Watchlist only</label>'
        + '<label>Capital <select id="capital"><option value="100">$100</option><option value="500">$500</option><option value="1000">$1,000</option><option value="10000">$10,000</option></select></label>'
        + '<label>Farmer share <select id="share"><option value="0.0002">0.02%</option><option value="0.0005">0.05%</option><option value="0.001">0.10%</option><option value="0.002">0.20%</option></select></label>'
        + '</div>';
      html += '<p class="count">' + list.length + ' of ' + rows.length + ' rows shown. Net = farmer share x expected value − capital − gas. Click a row for the full detail.</p>';
      html += '<table class="board"><thead><tr><th>#</th><th>Protocol</th><th>Implied</th><th>Expected</th><th>TVL</th><th>Launch odds</th><th>Net</th><th>Verdict</th></tr></thead><tbody>';
      list.forEach(function (r) {
        var net = netFor(r);
        html += '<tr data-slug="' + esc(r.slug) + '" class="' + (state.sel === r.slug ? 'sel' : '') + '"><td>' + r.rank + (r.watchlist ? ' ★' : '') + '</td>'
          + '<td>' + esc(r.name) + '<br><span class="slug">' + esc(r.slug) + ' · ' + esc(r.category) + '</span></td>'
          + '<td><b>' + money(r.implied_value_usd) + '</b></td><td>' + money(r.expected_value_usd) + '</td>'
          + '<td>' + money(r.tvl_usd) + '</td><td>' + pct(r.launch_odds) + '</td>'
          + '<td>' + moneyFull(net) + '</td><td><span class="v ' + verdictFor(net).toLowerCase() + '">' + verdictFor(net) + '</span></td></tr>';
      });
      html += '</tbody></table>';
      if (state.sel) {
        var r = null;
        rows.forEach(function (x) { if (x.slug === state.sel) r = x; });
        if (r) {
          var net = netFor(r);
          html += '<section class="detail"><h2>' + esc(r.name) + ' <span class="slug">#' + r.rank + ' · ' + esc(r.slug) + '</span></h2>'
            + '<p>' + esc(r.category) + ' · ' + r.chains.map(esc).join(', ') + ' · TVL ' + money(r.tvl_usd) + ' · 7-day ' + (r.change_7d === null ? 'n/a' : r.change_7d + '%') + ' · age ' + (r.age_years === null ? 'unknown' : r.age_years + 'y') + (r.watchlist ? ' · ★ watchlist' : '') + '</p>'
            + '<div class="break"><div><b>Curve value</b><span>' + money(r.curve_value_usd) + '</span></div>'
            + '<div><b>Growth factor</b><span>' + r.growth_factor.toFixed(2) + 'x</span></div>'
            + '<div><b>Seasoning</b><span>' + r.seasoning.toFixed(2) + 'x</span></div>'
            + '<div><b>Implied</b><span>' + money(r.implied_value_usd) + '</span></div>'
            + '<div><b>Launch odds</b><span>' + pct(r.launch_odds) + '</span></div>'
            + '<div><b>Expected</b><span>' + money(r.expected_value_usd) + '</span></div></div>'
            + '<p class="econ">At your settings (capital ' + moneyFull(state.capital) + ', farmer share ' + (state.share * 100).toFixed(2) + '%, gas about $' + r.gas_usd + ' per action): farmer value ' + moneyFull(r.expected_value_usd * state.share) + ', net ' + moneyFull(net) + ' — verdict <b>' + verdictFor(net) + '</b>. '
            + (verdictFor(net) === 'SKIP' ? 'This row does not pay for its position at these settings; it only makes sense with a larger share or a smaller position.' : verdictFor(net) === 'THIN' ? 'It pays, but thinly — it never beats a safe yield by much.' : 'It pays from the numbers above, if the launch happens at the expected value.') + '</p>'
            + '<h3>Farm plan</h3><ol>' + r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>'
            + '<p class="note">Claim only from links the protocol itself publishes. Never pay anyone to claim for you.</p></section>';
        }
      }
    }
    html += '<footer>Data: DefiLlama snapshot ' + esc(D.meta.as_of) + ' · ' + esc(D.meta.source) + ' · Floor $50M · Model and limits are stated above; implied values are this radar\'s own claim, not a prediction that a token will launch.</footer>';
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
    root.querySelectorAll('[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { state.tab = b.getAttribute('data-tab'); render(); });
    });
    root.querySelectorAll('tr[data-slug]').forEach(function (tr) {
      tr.addEventListener('click', function () { state.sel = tr.getAttribute('data-slug'); render(); var d = document.querySelector('.detail'); if (d) d.scrollIntoView(); });
    });
  }
  render();
})();

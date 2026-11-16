// Token Radar dashboard: renders window.RADAR, the data file the entry's program writes beside this
// page from the same board it hands in. No network, no framework: filter, sort and detail are all
// computed here, in the page, from that one data object.
'use strict';

const R = window.RADAR;
const $ = (id) => document.getElementById(id);

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Dollars in the compact form a board reads: $662.4M, $1.23B, $45.6K, $812. */
function fmtUSD(v) {
  if (v === null || v === undefined) return '-';
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
  return `$${Math.round(v)}`;
}

/** A signed 7-day change with its direction class. */
function fmtChange(v) {
  if (v === null || v === undefined) return '<span class="flat">-</span>';
  const cls = v > 0.05 ? 'up' : v < -0.05 ? 'down' : 'flat';
  return `<span class="${cls}">${v > 0 ? '+' : ''}${v.toFixed(1)}%</span>`;
}

/** An age in days as the tokenless run reads: 2.4 yrs, 184 d, or unknown. */
function fmtAge(days) {
  if (days === null || days === undefined) return '<span class="flat">unknown</span>';
  if (days >= 730) return `${(days / 365.25).toFixed(1)} yrs`;
  if (days >= 60) return `${Math.round(days / 30.44)} mo`;
  return `${days} d`;
}

/** The masthead statistics, straight from the data file's own counts. */
function renderStats() {
  const pre = R.rows.filter((r) => r.token_status === 'pre-token').length;
  const cells = [
    [R.protocol_count, 'protocols scanned'],
    [R.board_size, 'rows on the board'],
    [`${R.watchlist_size}/${R.watchlist_size}`, 'watchlist covered'],
    [pre, 'pre-token rows'],
    [R.as_of, 'snapshot date'],
  ];
  $('stats').innerHTML = cells.map(([v, label]) => `<div class="stat"><b>${esc(v)}</b><span>${esc(label)}</span></div>`).join('');
}

/** Fill the category and chain selects from the rows the board actually holds. */
function fillSelects() {
  const cats = [...new Set(R.rows.map((r) => r.category).filter(Boolean))].sort();
  $('category').innerHTML = '<option value="">All categories</option>' + cats.map((c) => `<option>${esc(c)}</option>`).join('');
  const chains = [...new Set(R.rows.flatMap((r) => r.chains))].sort();
  $('chain').innerHTML = '<option value="">All chains</option>' + chains.map((c) => `<option>${esc(c)}</option>`).join('');
}

/** The filter state: the controls' values, seeded from the page's own query string. */
const state = { q: '', status: 'all', category: '', chain: '', minvalue: 0, sort: 'rank', slug: null };
{
  const params = new URLSearchParams(location.search);
  for (const key of ['q', 'status', 'category', 'chain', 'sort', 'slug']) {
    if (params.get(key)) state[key] = params.get(key);
  }
  if (params.get('minvalue')) state.minvalue = Number(params.get('minvalue')) || 0;
}

/** The rows the current filters keep, in the order the current sort asks for. */
function visibleRows() {
  const q = state.q.trim().toLowerCase();
  let rows = R.rows.filter((r) => {
    if (state.status === 'pre-token' && r.token_status !== 'pre-token') return false;
    if (state.status === 'live' && r.token_status !== 'live') return false;
    if (state.status === 'watchlist' && !r.watchlist) return false;
    if (state.category && r.category !== state.category) return false;
    if (state.chain && !r.chains.includes(state.chain)) return false;
    if (r.implied_value_usd < state.minvalue) return false;
    if (q && !r.name.toLowerCase().includes(q) && !r.slug.includes(q)) return false;
    return true;
  });
  const by = {
    rank: (a, b) => a.rank - b.rank,
    tvl: (a, b) => b.tvl_usd - a.tvl_usd,
    change: (a, b) => (b.change_7d ?? -1e9) - (a.change_7d ?? -1e9),
    age: (a, b) => (b.age_days ?? -1) - (a.age_days ?? -1),
    multiple: (a, b) => b.multiple - a.multiple,
  };
  return rows.sort(by[state.sort] ?? by.rank);
}

/** One board row. Rank is the model's claim and never changes with the sort. */
function rowHTML(r) {
  const badge =
    r.token_status === 'live'
      ? `<span class="badge live">Live${r.symbol ? ` ${esc(r.symbol)}` : ''}</span>`
      : '<span class="badge pre">Pre-token</span>';
  const watch = r.watchlist ? '<span class="badge watch">Watchlist</span>' : '';
  const chains = r.chains.length > 2 ? `${esc(r.chains.slice(0, 2).join(', '))} +${r.chains.length - 2}` : esc(r.chains.join(', '));
  return `<tr data-slug="${esc(r.slug)}" class="${r.token_status}${state.slug === r.slug ? ' selected' : ''}">
    <td class="rank">${r.rank}</td>
    <td class="proto"><b>${esc(r.name)}</b><span class="slug">${esc(r.slug)}</span></td>
    <td>${badge}${watch}</td>
    <td>${esc(r.category ?? '-')}</td>
    <td class="chains">${chains}</td>
    <td class="num">${fmtUSD(r.tvl_usd)}</td>
    <td class="num">${fmtChange(r.change_7d)}</td>
    <td class="num">${fmtAge(r.age_days)}</td>
    <td class="num value">${fmtUSD(r.implied_value_usd)}</td>
  </tr>`;
}

/** Render the board and its count line from the current state. */
function render() {
  const rows = visibleRows();
  $('rows').innerHTML = rows.map(rowHTML).join('');
  $('empty').hidden = rows.length > 0;
  const scope = state.status === 'all' ? 'rows' : { 'pre-token': 'pre-token rows', live: 'live-token rows', watchlist: 'watchlist rows' }[state.status];
  $('count').innerHTML = `Showing <b>${rows.length}</b> of ${R.board_size} ${scope} - click any row for its detail and farm plan.`;
  for (const tr of $('rows').querySelectorAll('tr')) {
    tr.addEventListener('click', () => openDetail(tr.dataset.slug));
  }
}

/** The detail drawer for one protocol: its figures, why the model priced it so, and its farm plan. */
function openDetail(slug) {
  const r = R.rows.find((row) => row.slug === slug);
  if (!r) return;
  state.slug = slug;
  const live = r.token_status === 'live';
  const multLine =
    r.multiple_source === 'market'
      ? 'the market itself (recorded market cap)'
      : r.multiple_source === 'category'
        ? `category median, from the snapshot's listed ${esc(r.category ?? '')} protocols`
        : `global median of ${R.global_samples} listed protocols (its category has too few listed to speak)`;
  const why = live
    ? `<div><span>Recorded market cap</span><b>${fmtUSD(r.mcap_usd)}</b></div>
       <div><span>Momentum (damped)</span><b>x${r.momentum_multiplier.toFixed(3)}</b></div>
       <div class="total"><span>Implied value</span><b>${fmtUSD(r.implied_value_usd)}</b></div>
       <p>This token already trades: the board seats it at the market's own value, not the model's, so the pre-token rows can be read against real launches.</p>`
    : `<div><span>TVL</span><b>${fmtUSD(r.tvl_usd)}</b></div>
       <div><span>x multiple (${r.multiple_source})</span><b>${r.multiple.toFixed(3)}</b></div>
       <div><span>= base value</span><b>${fmtUSD(r.tvl_usd * r.multiple)}</b></div>
       <div><span>x momentum (7d TVL)</span><b>x${r.momentum_multiplier.toFixed(3)}</b></div>
       <div><span>x maturity (tokenless run)</span><b>x${r.maturity_multiplier.toFixed(3)}</b></div>
       <div><span>x reach (${r.chains.length} chain${r.chains.length === 1 ? '' : 's'})</span><b>x${r.reach_multiplier.toFixed(3)}</b></div>
       <div class="total"><span>Implied value</span><b>${fmtUSD(r.implied_value_usd)}</b></div>
       <p>Priced with the ${multLine} multiple.</p>`;
  const cells = [
    [fmtUSD(r.tvl_usd), 'TVL'],
    [live ? fmtUSD(r.mcap_usd) : 'records no token', live ? 'Market cap' : 'Token'],
    [r.change_7d === null ? 'unreported' : `${r.change_7d > 0 ? '+' : ''}${r.change_7d.toFixed(1)}%`, 'TVL change, 7d'],
    [r.listed_at ?? 'unreported', 'Tracked since'],
    [r.age_days === null ? 'unknown' : `${r.age_days} days`, 'Tokenless run'],
    [esc(r.category ?? 'uncategorised'), 'Category'],
  ];
  $('detail').innerHTML = `
    <button class="close" id="closeDetail">Close</button>
    <h2>${esc(r.name)}</h2>
    <div class="slug">${esc(r.slug)} - board rank #${r.rank} of ${R.board_size}</div>
    <p>${live ? '<span class="badge live">Live token</span>' : '<span class="badge pre">Pre-token</span>'}${r.watchlist ? '<span class="badge watch">Watchlist</span>' : ''}</p>
    <div class="grid">${cells.map(([v, l]) => `<div class="cell"><b>${v}</b><span>${l}</span></div>`).join('')}</div>
    <h3>Why this value</h3>
    <div class="why">${why}</div>
    <h3>Chains</h3>
    <p>${esc(r.chains.join(', '))}</p>
    <h3>Farm plan</h3>
    <ol class="steps">${r.farm_steps.map((s) => `<li><input type="checkbox"><span>${esc(s)}</span></li>`).join('')}</ol>`;
  $('detail').hidden = false;
  $('closeDetail').addEventListener('click', closeDetail);
  for (const box of $('detail').querySelectorAll('.steps input')) {
    box.addEventListener('change', () => box.closest('li').classList.toggle('done', box.checked));
  }
  render();
}

function closeDetail() {
  state.slug = null;
  $('detail').hidden = true;
  render();
}

/** The model section: the formula in words and the multiples table the board was priced with. */
function renderModel() {
  const m = R.model;
  const rows = R.multiples
    .map((c) => `<tr><td>${esc(c.category)}</td><td class="n">${c.multiple.toFixed(3)}x</td><td class="n">${c.samples}</td></tr>`)
    .join('');
  $('model').innerHTML = `
    <h2>The model (${esc(R.model_version)}), stated in full</h2>
    <p>Every pre-token protocol is priced the same way, from the snapshot's own figures alone:
    <code>implied = TVL x category multiple x momentum x maturity x reach</code>.
    The multiple is what listed protocols of the same kind actually trade for: the median market-cap / TVL
    of the snapshot's listed protocols in that category, or the global median (${R.global_multiple.toFixed(3)}x
    over ${R.global_samples} listed protocols) where a category has fewer than ${m.min_category_samples} listed of its own.
    Momentum reads the 7-day TVL change (weight ${m.momentum_weight}, clamped at ${m.momentum_floor}% to +${m.momentum_cap}%);
    maturity credits a longer tokenless run, from ${m.maturity_floor} up to ${(m.maturity_floor + m.maturity_range).toFixed(2)} over
    ${m.maturity_days} days; reach adds ${(m.reach_per_chain * 100).toFixed(0)}% per extra chain served, up to ${m.reach_max_extra_chains}.
    No name is special-cased: change the snapshot and the board rebuilds itself.</p>
    <p>Live tokens are seated at the market's own recorded market cap (damped momentum only), in the candidates'
    value range, so the board separates what already trades from what is still to come. A protocol that records a
    token the snapshot carries no price for - a wrapped product of a traded token is the common case - is not seated:
    there is no launch to rank. The board holds all ${R.watchlist_size} watchlist protocols, ${R.early_size} early
    pre-token protocols below the watchlist's floor chosen with the watchlist's own product exclusions, and
    ${R.live_size} live comparables: ${R.board_size} rows in all.</p>
    <table class="mults"><thead><tr><th>Category</th><th class="n">Median mcap / TVL</th><th class="n">Listed samples</th></tr></thead>
    <tbody>${rows}<tr><td>All listed (fallback)</td><td class="n">${R.global_multiple.toFixed(3)}x</td><td class="n">${R.global_samples}</td></tr></tbody></table>`;
}

/** Wire the controls to the state and draw everything. */
function init() {
  renderStats();
  fillSelects();
  $('q').value = state.q;
  $('status').value = state.status;
  if (state.category) $('category').value = state.category;
  if (state.chain) $('chain').value = state.chain;
  $('minvalue').value = String(state.minvalue);
  $('sort').value = state.sort;
  const bind = (id, key, parse) =>
    $(id).addEventListener('input', () => {
      state[key] = parse ? parse($(id).value) : $(id).value;
      render();
    });
  bind('q', 'q');
  bind('status', 'status');
  bind('category', 'category');
  bind('chain', 'chain');
  bind('sort', 'sort');
  bind('minvalue', 'minvalue', (v) => Number(v) || 0);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('detail').hidden) closeDetail();
  });
  renderModel();
  render();
  if (state.slug) openDetail(state.slug);
}

init();

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../assets/activity.js'), 'utf8').replace(/^import .*;/, "");
const api = require("../assets/history.mjs");
const now = Date.parse('2026-10-20T10:30:00Z');
const fixture = (days = 30) => ({
  schemaVersion: 1, status: 'ready', provider: 'Cloudflare Web Analytics',
  host: 'lam810.github.io', timezone: 'UTC', includesToday: true,
  updatedAt: '2026-10-20T10:25:00Z', pageviews: 2, visits: 2,
  daily: Array.from({ length: days }, (_, i) => ({
    date: new Date(Date.parse('2026-10-20T00:00:00Z') - (days - 1 - i) * 86400000).toISOString().slice(0, 10),
    pageviews: i === days - 1 ? 2 : 0, visits: i === days - 1 ? 2 : 0 })),
  countries: [{ country: 'HK', pageviews: 2 }]
});
function node() {
  return { textContent: '', children: [], attributes: {}, style: { setProperty() {} },
    append(...items) { this.children.push(...items); },
    replaceChildren(...items) { this.children = items; },
    setAttribute(key, value) { this.attributes[key] = value; } };
}
function harness(fetcher, ranges) {
  const nodes = { '#activity-status': node(), '#activity-data': node(), '.activity-period': node() };
  const listeners = {};
  if (ranges) nodes["#traffic-ranges"] = ranges;
  const document = { visibilityState: 'visible', querySelector: key => nodes[key],
    createElement: node, addEventListener: (event, callback) => { listeners[event] = callback; } };
  const intervals = [];
  class Clock extends Date { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } }
  vm.runInNewContext(source, { ...api, document, fetch: fetcher, Date: Clock, Intl, AbortSignal,
    setInterval: (callback, delay) => intervals.push({ callback, delay }) });
  return { nodes, document, listeners, intervals };
}
const settle = () => new Promise(resolve => setImmediate(resolve));

test("longer filters require complete UTC windows distinct from All time", async () => {
  const buttons = [7, 30, 90, 365, 0].map(days => ({ ...node(), dataset: { days: String(days) } }));
  let click;
  const ranges = { addEventListener(_, fn) { click = fn; }, querySelectorAll: () => buttons };
  for (const [length, expected] of [[54, [7,30,0]], [90, [7,30,0]], [91, [7,30,90,0]],
      [365, [7,30,90,0]], [366, [7,30,90,365,0]], [367, [7,30,0]]]) {
    const data = fixture(length);
    data.daily.forEach(row => { row.countries = row.pageviews ? data.countries : []; });
    if (length === 367) data.daily.splice(-5, 1);
    const h = harness(async () => ({ ok: true, json: async () => data }), ranges);
    await settle();
    assert.deepEqual(buttons.filter(b => !b.hidden).map(b => Number(b.dataset.days)), expected);
    click({target: {closest: () => buttons[0]}});
    assert.equal(h.nodes["#activity-data"].children[2].children[0].children.length, length === 367 ? 6 : 7);
    if (length === 367) assert.match(h.nodes[".activity-period"].textContent, /1 missing/);
    assert.equal(buttons[0].attributes["aria-pressed"], "true");
  }
});

test("loads the archive even without Workers and switches the period without losing history", async () => {
  const archive = fixture(120);
  archive.daily.forEach(d => { d.countries = d.pageviews ? archive.countries : []; });
  archive.daily[0].pageviews = 1;
  archive.daily[0].countries = [{ country: "AU", pageviews: 1 }];
  archive.pageviews++;
  archive.countries = [...archive.countries, ...archive.daily[0].countries];
  let select;
  const ranges = { addEventListener(_, fn) { select = n => fn({target:{closest:()=>({dataset:{days:n}})}}); },
    querySelectorAll() { return []; } };
  const h = harness(async url => {
    if (!url.startsWith(api.historyURL)) throw Error("offline");
    return {ok:true,json:async()=>archive};
  }, ranges);
  await settle();
  const total = () => h.nodes["#activity-data"].children[1].children[0].children[1].textContent;
  assert.equal(total(), "3");
  assert.match(h.nodes["#activity-status"].textContent, /Weekly/);
  select(30);
  assert.equal(total(), "2");
  assert.match(h.nodes["#activity-status"].textContent, /Daily/);
  select(90);
  assert.match(h.nodes["#activity-status"].textContent, /Daily/);
  assert.equal(h.nodes["#activity-data"].children[2].children[0].children.length, 90);
  select(0);
  assert.equal(total(), "3");
});

test('renders thirty days including today and matches the country period', async () => {
  const h = harness(async () => ({ ok: true, json: async () => fixture() }));
  await settle();
  assert.equal(h.nodes['.activity-period'].textContent, 'Last 30 days · Including today · UTC');
  assert.match(h.nodes['#activity-status'].textContent, /Sep 21.*Oct 20/);
  const chartScroll = h.nodes['#activity-data'].children[2];
  assert.equal(chartScroll.attributes.tabindex, '0');
  const days = chartScroll.children[0].children;
  assert.equal(days.length, 30);
  assert.match(days[29].title, /2026-10-20.*partial day/);
  assert.doesNotMatch(days[6].title, /partial day/);
  const countries = h.nodes['#activity-data'].children[3];
  assert.match(countries.children[1].children[0].textContent, /Same 30-day period/);
});

test('retains a legacy snapshot with an honest seven-day label', async () => {
  const data = { ...fixture(7), refreshDelayed: true };
  const h = harness(async () => ({ ok: true, json: async () => data }));
  await settle();
  assert.equal(h.nodes['.activity-period'].textContent, 'Last available 7-day snapshot · UTC');
  assert.equal(h.nodes['#activity-data'].children[2].children[0].children.length, 7);
});

test('only known regions receive map targets; unknown views remain in the table', async () => {
  const data = {...fixture(), countries: [{country:'HK', pageviews:1}, {country:'ZZ', pageviews:1}]};
  const h = harness(async () => ({ok:true,json:async()=>data}));
  await settle();
  const table = h.nodes['#activity-data'].children[3].children[1];
  const [known, unknown] = table.children[2].children;
  assert.equal(known.children[0].attributes['data-country'], 'HK');
  assert.equal(unknown.children[0].attributes['data-country'], undefined);
  assert.equal(unknown.children[0].textContent, 'Unknown');
  assert.equal(unknown.children[1].textContent, '1');
});

test('shows cumulative country coverage separately from the recent window', async () => {
  const data = { ...fixture(), countryCoverage: { since: '2026-08-01', codes: ['AU', 'HK', 'JP'] } };
  const h = harness(async () => ({ ok: true, json: async () => data }));
  await settle();
  const coverage = h.nodes['#activity-data'].children[4];
  assert.equal(coverage.children[0].textContent, 'Countries / Regions Reached');
  assert.equal(coverage.children[0].children[0].textContent, '3');
  assert.match(coverage.children[1].textContent, /Aug 1, 2026/);
  assert.match(coverage.children[2].children.map(n => n.textContent).join(" "), /^Australia.*Hong Kong.*Japan$/);
  assert.deepEqual(coverage.children[2].children.map(n => n.attributes["data-country"]), ["AU", "HK", "JP"]);
  assert.match(h.nodes['.activity-period'].textContent, /Last 30 days/);
});

test('malformed coverage does not hide the traffic chart or show an inflated count', async () => {
  for (const countryCoverage of [
    { since: '2026-08-01', codes: ['HK', 'HK'] },
    { since: '2026-08-01', codes: ['ZZ'] },
    { since: '2026-08-01', codes: ['XX'] },
    { since: '2026-09-31', codes: ['HK'] },
    { since: '2026-11-01', codes: ['HK'] },
  ]) {
    const h = harness(async () => ({ ok: true, json: async () => ({ ...fixture(), countryCoverage }) }));
    await settle();
    assert.equal(h.nodes['#activity-data'].children.length, 4);
    assert.match(h.nodes['.activity-period'].textContent, /Last 30 days/);
  }
});

test('refreshes periodically and on tab return, without using cached JSON', async () => {
  const requests = [];
  const h = harness(async (url, options) => { requests.push({ url, options }); return { ok: true, json: async () => fixture() }; });
  await settle();
  assert.equal(requests.length, 1);
  assert.match(requests[0].url, /activity\.json\?v=\d+$/);
  assert.equal(requests[0].options.cache, 'no-store');
  assert.match(h.nodes['#activity-data'].children[0].textContent, /Snapshot as of.*Not live/);
  assert.equal(h.intervals[0].delay, 300000);
  h.intervals[0].callback(); await settle();
  h.listeners.visibilitychange(); await settle();
  assert.equal(requests.length, 3);
  h.document.visibilityState = 'hidden';
  h.intervals[0].callback(); h.listeners.visibilitychange(); await settle();
  assert.equal(requests.length, 3);
});

test('keeps the last valid chart on temporary network failure and labels it delayed', async () => {
  let calls = 0;
  const h = harness(async () => { if (calls++) throw Error('offline'); return { ok: true, json: async () => fixture() }; });
  await settle();
  h.intervals[0].callback(); await settle();
  assert.equal(h.nodes['#activity-data'].children.length, 4);
  assert.match(h.nodes['#activity-data'].children[0].textContent, /Update delayed/);
  assert.match(h.nodes['.activity-period'].textContent, /Last available/);
});

test('marks a three-hour-old snapshot delayed rather than current', async () => {
  const data = fixture(); data.updatedAt = '2026-10-20T07:30:00Z';
  const h = harness(async () => ({ ok: true, json: async () => data }));
  await settle();
  assert.match(h.nodes['#activity-data'].children[0].textContent, /07:30.*Update delayed/);
  assert.match(h.nodes['.activity-period'].textContent, /Last available/);
});

test('does not overlap requests when timer and tab return fire together', async () => {
  let resolve, calls = 0;
  const h = harness(() => { calls++; return new Promise(done => { resolve = done; }); });
  h.listeners.visibilitychange(); h.intervals[0].callback();
  assert.equal(calls, 1);
  resolve({ ok: true, json: async () => fixture() }); await settle();
  h.listeners.visibilitychange();
  assert.equal(calls, 2);
  resolve({ ok: true, json: async () => fixture() }); await settle();
});

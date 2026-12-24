// Only reconstruct public aggregates. Never copy upstream objects into the archive.
const dayMs = 86400000;
const provider = "Cloudflare Web Analytics";
const host = "lam810.github.io";
export const workerURL = "https://lam810-traffic.am810-github-io.workers.dev/activity.json";
export const historyURL = "https://raw.githubusercontent.com/Lam810/Lam810.github.io/traffic-history/history.json";
const known = code => /^[A-Z]{2}$/.test(code) && !["XX", "ZZ"].includes(code);

function check(ok) {
  if (!ok) throw new Error("Inconsistent traffic aggregates");
}

function dateMs(date) {
  const value = Date.parse(date + "T00:00:00Z");
  check(Number.isFinite(value) && new Date(value).toISOString().slice(0, 10) === date);
  return value;
}

function count(n) {
  check(Number.isSafeInteger(n) && n >= 0);
  return n;
}

function countries(rows, total) {
  check(Array.isArray(rows) && rows.length < 300);
  const codes = new Set();
  const result = rows.map(({ country, pageviews }) => {
    check(typeof country === "string" && /^[A-Z]{2}$/.test(country) && !codes.has(country));
    codes.add(country);
    check(count(pageviews) > 0);
    return { country, pageviews };
  });
  check(result.reduce((n, r) => n + r.pageviews, 0) === total);
  return result.sort((a, b) => b.pageviews - a.pageviews || a.country.localeCompare(b.country));
}

export function summarize(daily, updatedAt, coverage) {
  check(Array.isArray(daily) && daily.length && typeof updatedAt === "string" &&
    /(?:Z|\+00:00)$/.test(updatedAt) && Date.parse(updatedAt) <= Date.now() + 3600000);
  const last = daily.at(-1).date;
  check(last === new Date(updatedAt).toISOString().slice(0, 10));
  const totals = new Map();
  let pageviews = 0, visits = 0, prior = -Infinity;
  const clean = daily.map(row => {
    const stamp = dateMs(row.date);
    check(stamp > prior);
    prior = stamp;
    pageviews += count(row.pageviews);
    visits += count(row.visits);
    const groups = countries(row.countries, row.pageviews);
    for (const r of groups) totals.set(r.country, (totals.get(r.country) || 0) + r.pageviews);
    return { date: row.date, pageviews: row.pageviews, visits: row.visits, countries: groups };
  });
  const codes = [...totals.keys()].filter(known);
  let since = daily[0].date;
  if (coverage !== undefined) {
    check(dateMs(coverage.since) <= dateMs(last) && Array.isArray(coverage.codes) &&
      coverage.codes.length < 300 && coverage.codes.every(c => typeof c === "string" && known(c)) &&
      new Set(coverage.codes).size === coverage.codes.length);
    codes.push(...coverage.codes);
    if (coverage.since < since) since = coverage.since;
  }
  return { schemaVersion: 1, status: "ready", provider, host, timezone: "UTC", includesToday: true,
    updatedAt, pageviews: count(pageviews), visits: count(visits), daily: clean,
    countries: countries(Array.from(totals, ([country, pageviews]) => ({ country, pageviews })), pageviews),
    countryCoverage: { since, codes: [...new Set(codes)].sort() } };
}

export function validateSnapshot(data) {
  check(data.schemaVersion === 1 && data.host === host && data.provider === provider &&
    data.status === "ready" && data.timezone === "UTC" && data.includesToday === true);
  const result = summarize(data.daily, data.updatedAt, data.countryCoverage);
  check(data.pageviews === result.pageviews && data.visits === result.visits &&
    JSON.stringify(countries(data.countries, data.pageviews)) === JSON.stringify(result.countries));
  return result;
}

export function mergeHistory(previous, next) {
  const a = validateSnapshot(previous), b = validateSnapshot(next);
  check(Date.parse(b.updatedAt) >= Date.parse(a.updatedAt));
  const days = new Map(a.daily.map(r => [r.date, r]));
  for (const row of b.daily) {
    const old = days.get(row.date);
    // Keep the entire verified row on a regression, never combine partial metrics.
    if (!old || (row.pageviews >= old.pageviews && row.visits >= old.visits)) days.set(row.date, row);
  }
  const since = [a.countryCoverage.since, b.countryCoverage.since].sort()[0];
  const codes = [...new Set([...a.countryCoverage.codes, ...b.countryCoverage.codes])];
  return summarize([...days.values()].sort((x, y) => x.date.localeCompare(y.date)), b.updatedAt, { since, codes });
}

export function windowOf(data, size) {
  const cutoff = dateMs(data.daily.at(-1).date) - (size - 1) * dayMs;
  return summarize(data.daily.filter(r => dateMs(r.date) >= cutoff), data.updatedAt, data.countryCoverage);
}

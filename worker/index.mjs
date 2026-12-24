import { historyURL, mergeHistory, summarize, validateSnapshot, windowOf } from "../assets/history.mjs";

const origin = "https://lam810.github.io";
const day = 86400000;

async function fetchDay(env, date, sites) {
  const end = new Date(Date.parse(date) + day).toISOString().slice(0, 10);
  if (!/^[0-9a-f]{32}$/i.test(env.ACCOUNT_ID) || !env.ANALYTICS_READ_TOKEN) {
    throw new Error("Missing analytics configuration");
  }
  const query = `{viewer {accounts(filter:{accountTag:"${env.ACCOUNT_ID}"}) {
    daily:rumPageloadEventsAdaptiveGroups(limit:300,filter:{
      requestHost:"lam810.github.io",datetime_geq:"${date}T00:00:00Z",datetime_lt:"${end}T00:00:00Z"
    }) {count sum {visits} dimensions {date countryName siteTag}}
  }}}`;
  const response = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST", headers: { Authorization: "Bearer " + env.ANALYTICS_READ_TOKEN,
      "Content-Type": "application/json" }, redirect: "manual",
    body: JSON.stringify({ query }), signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error("Analytics HTTP " + response.status);
  const body = await response.json();
  if (body.errors?.length) {
    const messages = body.errors.map(e => e.message).join(" ");
    const kind = /auth|forbidden|permission|denied|token/i.test(messages) ? "access"
      : /unknown|cannot query|not defined|syntax|parse/i.test(messages) ? "schema"
      : /limit|quota/i.test(messages) ? "limit" : "query";
    throw new Error("Analytics GraphQL " + kind);
  }
  const accounts = body.data?.viewer?.accounts;
  const rows = accounts?.[0]?.daily;
  if (accounts?.length !== 1 || !Array.isArray(rows) || rows.length >= 300)
    throw new Error("Incomplete analytics response");
  const groups = new Map();
  let pageviews = 0, visits = 0;
  for (const row of rows) {
    const { countryName, siteTag, date: actual } = row.dimensions;
    sites.add(siteTag);
    if (actual !== date || !/^[a-f0-9]{32}$/i.test(siteTag) || sites.size > 1 ||
        ![row.count, row.sum?.visits].every(x => Number.isFinite(x) && x >= 0))
      throw new Error("Unexpected analytics row");
    const country = [null, "", "XX", "T1"].includes(countryName) ? "ZZ" : countryName;
    pageviews += Math.round(row.count);
    visits += Math.round(row.sum.visits);
    groups.set(country, (groups.get(country) || 0) + Math.round(row.count));
  }
  return { date, pageviews, visits,
    countries: Array.from(groups, ([country, pageviews]) => ({ country, pageviews })).filter(r => r.pageviews) };
}

export async function refresh(env, now = new Date(), progress = {}) {
  progress.stage = "read";
  const previous = validateSnapshot(await env.TRAFFIC.get("snapshot", "json"));
  if (Date.parse(previous.updatedAt) >= now.getTime()) return;
  // Until a read-only token is bound, mirror GitHub without claiming a new observation.
  if (!env.ANALYTICS_READ_TOKEN) {
    progress.stage = "mirror";
    const response = await fetch(historyURL, { redirect: "manual", signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error("Archive unavailable");
    const archive = validateSnapshot(await response.json());
    if (Date.parse(archive.updatedAt) <= Date.parse(previous.updatedAt)) return;
    const next = windowOf(mergeHistory(previous, archive), 30);
    if (next.daily.length !== 30) throw new Error("Archive incomplete");
    await env.TRAFFIC.put("snapshot", JSON.stringify(next));
    return;
  }
  // Re-read the previous two dates for late reports and catch up after downtime.
  const last = Date.parse(previous.daily.at(-1).date);
  const today = Date.parse(now.toISOString().slice(0, 10));
  const start = Math.max(today - 29 * day, Math.min(last, today - 2 * day));
  const daily = [], sites = new Set();
  progress.stage = "query";
  for (let t = start; t <= today; t += day) {
    daily.push(await fetchDay(env, new Date(t).toISOString().slice(0, 10), sites));
  }
  progress.stage = "merge";
  const merged = mergeHistory(previous, summarize(daily, now.toISOString()));
  const next = windowOf(merged, 30);
  if (next.daily.length !== 30) throw new Error("Incomplete refresh");
  progress.stage = "store";
  await env.TRAFFIC.put("snapshot", JSON.stringify(next));
}

export default {
  async scheduled(event, env) {
    const progress = {};
    try {
      await refresh(env, new Date(event.scheduledTime), progress);
    } catch (error) {
      // Keep only bounded diagnostic categories, never GraphQL payloads or headers.
      const allowed = /^(Analytics HTTP \d{3}|Analytics GraphQL (access|schema|query|limit)|Incomplete analytics response|Unexpected analytics row|Missing analytics configuration|Inconsistent traffic aggregates|Incomplete refresh)$/;
      const reason = allowed.test(error.message) ? error.message :
        ["TypeError", "SyntaxError", "RangeError", "TimeoutError", "ReferenceError"].includes(error.name) ? error.name : "runtime";
      const line = error.stack?.match(/\.m?js:(\d+):/)?.[1];
      const failure = { at: event.scheduledTime, stage: progress.stage, reason, line };
      await env.TRAFFIC.put("last-failure", JSON.stringify(failure), { expirationTtl: 86400 });
      throw new Error("Traffic refresh failed: " + progress.stage + ": " + reason);
    }
  },
  async fetch(request, env) {
    if (new URL(request.url).pathname !== "/activity.json") return new Response(null, { status: 404 });
    if (request.method !== "GET") return new Response(null, { status: 405 });
    const headers = { "Access-Control-Allow-Origin": origin, "Cache-Control": "no-store" };
    try {
      const data = validateSnapshot(await env.TRAFFIC.get("snapshot", "json"));
      return Response.json(data, { headers });
    } catch {
      return new Response(null, { status: 503, headers });
    }
  }
};

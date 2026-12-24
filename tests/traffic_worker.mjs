import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mergeHistory, windowOf, validateSnapshot, historyURL } from "../assets/history.mjs";
import worker, { refresh } from "../worker/index.mjs";

const archive = JSON.parse(readFileSync(new URL("../assets/activity.json", import.meta.url)));
const current = windowOf(archive, 30);
const later = new Date(Date.parse(current.updatedAt) + 60000);
function setup() {
  let value = current;
  return { ACCOUNT_ID: "a".repeat(32), TRAFFIC: {
    get: async () => value,
    put: async (_, json) => { value = JSON.parse(json); }
  }};
}

test("archive replay is idempotent, strips extra fields and rejects bad totals", () => {
  assert.deepEqual(mergeHistory(archive, { ...current, privateField: true }), validateSnapshot(archive));
  assert.throws(() => mergeHistory(archive, { ...current, visits: 99999 }));
  assert.throws(() => mergeHistory(archive, { ...current, host: "wrong" }));
});

test("a tokenless mirror keeps the observation timestamp", async t => {
  const env = setup();
  const updatedAt = new Date(Date.parse(current.updatedAt) + 1000).toISOString();
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(url, historyURL);
    assert.equal(opts.redirect, "manual");
    return Response.json({ ...archive, updatedAt });
  });
  await refresh(env, later);
  assert.deepEqual(await env.TRAFFIC.get(), { ...current, updatedAt });
});

test("a failed RUM query never replaces the saved snapshot", async t => {
  const env = { ...setup(), ANALYTICS_READ_TOKEN: "fixture" };
  t.mock.method(globalThis, "fetch", async () => Response.json({ errors: [{}] }));
  await assert.rejects(refresh(env, later));
  assert.deepEqual(await env.TRAFFIC.get(), current);
});

test("Workers reject redirects without following them or changing saved data", async t => {
  const env = { ...setup(), ANALYTICS_READ_TOKEN: "fixture" };
  const calls = t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(opts.redirect, "manual");
    return Response.redirect("https://example.org/", 302);
  });
  await assert.rejects(refresh(env, later), /Analytics HTTP 302/);
  assert.equal(calls.mock.callCount(), 1);
  assert.deepEqual(await env.TRAFFIC.get(), current);
});

test("scheduled diagnostics never retain upstream error text or overwrite counters", async t => {
  const env = { ...setup(), ANALYTICS_READ_TOKEN: "fixture" };
  let diagnostic;
  env.TRAFFIC.put = async (key, json, options) => {
    assert.equal(key, "last-failure");
    assert.equal(options.expirationTtl, 86400);
    diagnostic = JSON.parse(json);
  };
  t.mock.method(globalThis, "fetch", async () => Response.json({errors:[{message:"authorization: fixture"}]}));
  await assert.rejects(worker.scheduled({ scheduledTime: later.getTime() }, env), /query: Analytics GraphQL access/);
  assert.equal(diagnostic.stage, "query");
  assert.doesNotMatch(JSON.stringify(diagnostic), /fixture/);
});

test("new country is merged once; empty responses do not erase previous dates", async t => {
  const env = { ...setup(), ANALYTICS_READ_TOKEN: "fixture" };
  const date = current.daily.at(-1).date;
  const n = current.daily.at(-1).pageviews + 2;
  t.mock.method(globalThis, "fetch", async (_, opts) => {
    const rows = JSON.parse(opts.body).query.includes('datetime_geq:"' + date)
      ? [{count:n, sum:{visits:n}, dimensions:{date, countryName:"FR", siteTag:"b".repeat(32)}}] : [];
    return Response.json({ data: { viewer: { accounts: [{daily:rows}] } } });
  });
  await refresh(env, later);
  const result = await worker.fetch(new Request("https://example.org/activity.json"), env);
  const data = validateSnapshot(await result.json());
  assert.equal(data.pageviews, current.pageviews + 2);
  assert.ok(data.countryCoverage.codes.includes("FR"));
  assert.equal(result.headers.get("Access-Control-Allow-Origin"), "https://lam810.github.io");
  assert.equal((await worker.fetch(new Request("https://example.org/activity.json",{method:"POST"}),env)).status,405);
});

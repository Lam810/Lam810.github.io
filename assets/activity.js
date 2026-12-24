import { historyURL, workerURL, mergeHistory, validateSnapshot, windowOf } from "./history.mjs";

(() => {
  "use strict";
  const status = document.querySelector("#activity-status");
  const container = document.querySelector("#activity-data");
  if (!status || !container) return;

  const number = new Intl.NumberFormat("en");
  const dayLabel = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
  const coverageDate = new Intl.DateTimeFormat("en", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
  const timestamp = new Intl.DateTimeFormat("en", {
    month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC"
  });
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const count = (value) => Number.isSafeInteger(value) && value >= 0;
  const regions = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
  const share = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });
  let loading = false;
  let lastData = null;
  const ranges = document.querySelector("#traffic-ranges");
  let days = 0;
  let history = null;
  let chartObserver;
  let globeObserver;
  let stopGlobe;
  const fullDate = date => coverageDate.format(new Date(date + "T00:00:00Z"));
  if (ranges) ranges.addEventListener("click", event => {
    const button = event.target.closest("button[data-days]");
    if (!button || button.hidden) return;
    days = Number(button.dataset.days);
    if (history) showHistory();
  });

  function showHistory() {
    const { daily } = history;
    const buttons = ranges.querySelectorAll("button");
    // Offer a longer window only when it is complete and distinct from All time.
    for (const button of buttons) {
      const n = Number(button.dataset.days);
      if (n <= 30) continue;
      button.hidden = daily.length <= n ||
        Date.parse(daily.at(-1).date) - Date.parse(daily.at(-n).date) !== (n - 1) * 86400000;
      if (button.hidden && days === n) days = 0;
    }
    for (const button of buttons) button.setAttribute("aria-pressed", String(Number(button.dataset.days) === days));
    const selection = days ? windowOf(history, days) : history;
    render(selection, true);
  }

  function groupDays(rows, unit) {
    if (unit === "Daily") return rows;
    const buckets = new Map();
    for (const row of rows) {
      const d = new Date(row.date);
      d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
      const key = unit === "Monthly" ? row.date.slice(0, 7) : d.toISOString().slice(0, 10);
      const bucket = buckets.get(key) || { date: row.date, pageviews: 0, visits: 0 };
      bucket.pageviews += row.pageviews;
      bucket.visits += row.visits;
      bucket.end = row.date;
      buckets.set(key, bucket);
    }
    return [...buckets.values()];
  }

  function validate(data) {
    if (data.schemaVersion !== 1 || data.provider !== "Cloudflare Web Analytics") throw new Error("Invalid source");
    if (data.status === "unconfigured") return false;
    if (data.status !== "ready" || data.timezone !== "UTC" || data.host !== "lam810.github.io") throw new Error("Invalid scope");
    const updated = Date.parse(data.updatedAt);
    if (!Number.isFinite(updated) || updated > Date.now() + 3600000) throw new Error("Invalid timestamp");
    if (!Array.isArray(data.daily) || ![7, 30].includes(data.daily.length)) throw new Error("Invalid range");
    data.daily.forEach((day, index) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day.date) || !count(day.pageviews) || !count(day.visits)) throw new Error("Invalid day");
      const value = Date.parse(`${day.date}T00:00:00Z`);
      if (!Number.isFinite(value) || new Date(value).toISOString().slice(0, 10) !== day.date) throw new Error("Invalid date");
      if (index && value - Date.parse(`${data.daily[index - 1].date}T00:00:00Z`) !== 86400000) throw new Error("Missing day");
    });
    const lastDay = Date.parse(`${data.daily.at(-1).date}T00:00:00Z`);
    const today = new Date(updated).setUTCHours(0, 0, 0, 0);
    if (lastDay !== today - (data.includesToday === true ? 0 : 86400000)) throw new Error("Invalid date range");
    const sum = (metric) => data.daily.reduce((total, day) => total + day[metric], 0);
    if (!count(data.pageviews) || !count(data.visits) || data.pageviews !== sum("pageviews") || data.visits !== sum("visits")) throw new Error("Invalid totals");
    if (data.countries !== undefined) {
      if (!Array.isArray(data.countries) || data.countries.length >= 300) throw new Error("Invalid countries");
      const codes = new Set();
      let total = 0;
      for (const row of data.countries) {
        if (!/^[A-Z]{2}$/.test(row.country) || codes.has(row.country) || !count(row.pageviews) || !row.pageviews) throw new Error("Invalid country");
        codes.add(row.country);
        total += row.pageviews;
      }
      if (!count(total) || total !== data.pageviews) throw new Error("Invalid country totals");
    }
    return true;
  }

  function countryDistribution(data) {
    const section = element("div", "activity-countries");
    const heading = element("h3", "", "Countries / Regions");
    section.append(heading);
    if (!data.countries?.length) {
      section.append(element("p", "activity-country-empty", data.countries ? "No country data for this period." : "Country data will appear after the next update."));
      return section;
    }
    const rows = [...data.countries].sort((a, b) => b.pageviews - a.pageviews || a.country.localeCompare(b.country));
    const known = rows.filter(row => !["XX", "ZZ"].includes(row.country));
    const visible = known.slice(0, 5).map(row => ({
      country: row.country, label: regions?.of(row.country) || row.country, pageviews: row.pageviews
    }));
    if (known.length > 5) visible.push({label: "Other countries", pageviews: known.slice(5).reduce((sum, row) => sum + row.pageviews, 0)});
    const unknown = rows.reduce((n, row) => n + (["XX", "ZZ"].includes(row.country) ? row.pageviews : 0), 0);
    if (unknown) visible.push({label: "Unknown", pageviews: unknown});
    const table = element("table", "activity-country-table");
    const caption = element("caption", "", `Page views by country / region · Same ${data.daily.length}-day period`);
    table.append(caption);
    const header = element("tr");
    for (const text of ["Country / Region", "Page views", "Share"]) {
      const cell = element("th", "", text);
      cell.scope = "col";
      header.append(cell);
    }
    const head = element("thead");
    head.append(header);
    const body = element("tbody");
    for (const row of visible) {
      const item = element("tr");
      const label = element("th", "", row.label);
      if (row.country) label.setAttribute("data-country", row.country);
      label.scope = "row";
      const value = element("td", "", number.format(row.pageviews));
      const ratio = element("td", "activity-country-share");
      const bar = element("span", "activity-country-bar");
      bar.setAttribute("aria-hidden", "true");
      bar.style.setProperty("--country-share", `${row.pageviews / data.pageviews * 100}%`);
      ratio.append(bar, element("span", "", share.format(row.pageviews / data.pageviews)));
      item.append(label, value, ratio);
      body.append(item);
    }
    table.append(head, body);
    section.append(table);
    section.append(element("p", "activity-country-note", "Approximate network location; VPNs and proxies may affect attribution."));
    return section;
  }

  function countryCoverage(data) {
    const coverage = data.countryCoverage;
    if (!coverage || !Array.isArray(coverage.codes) || coverage.codes.length >= 300
        || new Set(coverage.codes).size !== coverage.codes.length
        || coverage.codes.some(code => typeof code !== "string" || !/^[A-Z]{2}$/.test(code) || ["XX", "ZZ"].includes(code))
        || typeof coverage.since !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(coverage.since)
        || coverage.since > data.daily.at(-1).date) return null;
    const since = new Date(`${coverage.since}T00:00:00Z`);
    if (!Number.isFinite(since.getTime()) || since.toISOString().slice(0, 10) !== coverage.since) return null;

    const section = element("div", "activity-country-coverage");
    const heading = element("h3", "", "Countries / Regions Reached");
    heading.append(element("span", "activity-coverage-count", number.format(coverage.codes.length)));
    const labels = coverage.codes.map(code => ({code, name: regions?.of(code) || code}))
      .sort((a, b) => a.name.localeCompare(b.name, "en"));
    const list = element("div", "activity-coverage-list", labels.length ? "" : "No known locations recorded yet.");
    for (const {code, name} of labels) {
      const label = element("span", "", name);
      label.setAttribute("data-country", code);
      list.append(label);
    }
    section.append(heading,
      element("p", "activity-coverage-period", `Tracked since ${coverageDate.format(since)} (UTC)`),
      list);
    return section;
  }

  function render(data, archived = false) {
    const totals = element("dl", "activity-totals");
    for (const [label, value] of [["Page views", data.pageviews], ["Visits", data.visits]]) {
      const pair = element("div");
      pair.append(element("dt", "", label), element("dd", "", number.format(value)));
      totals.append(pair);
    }
    const unit = data.daily.length > 365 ? "Monthly" : data.daily.length > 90 ? "Weekly" : "Daily";
    const rows = groupDays(data.daily, unit);
    const chart = element("ol", "activity-chart");
    const ticks = [];
    chart.setAttribute("aria-label", unit + " page views, UTC");
    chart.style.setProperty("--day-count", rows.length);
    const max = Math.max(1, ...rows.map(day => day.pageviews));
    for (const day of rows) {
      const label = unit === "Monthly" ? day.date.slice(0, 7) : dayLabel.format(new Date(day.date));
      const item = element("li");
      const partial = data.includesToday === true && day === rows.at(-1);
      const span = day.end ? day.date + " to " + day.end : day.date;
      item.title = `${span}: ${number.format(day.pageviews)} page views, ${number.format(day.visits)} visits${partial ? " (partial day)" : ""}`;
      item.setAttribute("aria-label", item.title);
      const track = element("div", "activity-track");
      track.setAttribute("aria-hidden", "true");
      const bar = element("span", "activity-bar");
      bar.style.setProperty("--bar-height", `${day.pageviews / max * 100}%`);
      const value = element("span", "activity-value", number.format(day.pageviews));
      const date = element("span", "activity-date", label);
      ticks.push({ value, date, views: day.pageviews });
      bar.append(value);
      track.append(bar);
      item.append(track, date);
      chart.append(item);
    }
    const chartScroll = element("div", "activity-chart-scroll");
    chartScroll.setAttribute("tabindex", "0");
    chartScroll.setAttribute("role", "region");
    chartScroll.setAttribute("aria-label", unit + " traffic chart");
    chartScroll.append(chart);
    const endsToday = data.daily.at(-1).date === new Date().toISOString().slice(0, 10);
    const delayed = data.refreshDelayed === true || Date.now() - Date.parse(data.updatedAt) > 45 * 60000;
    const updated = element("p", "activity-updated", `Snapshot as of ${timestamp.format(new Date(data.updatedAt))} UTC · Not live${data.includesToday ? " · Partial day" : ""}${delayed ? " · Update delayed" : ""}`);
    container.replaceChildren(updated, totals, chartScroll, countryDistribution(data));
    chartObserver?.disconnect();
    // Keep the entire date range visible. Thin labels, not the underlying observations.
    const fitLabels = () => {
      const width = chart.clientWidth || 900;
      const pitch = width / ticks.length;
      const steps = Math.min(ticks.length - 1, Math.max(1, Math.floor(width / 86)));
      const dates = new Set([0]);
      for (let i = 1; i <= steps; i++) dates.add(Math.round(i * (ticks.length - 1) / steps));
      const ranked = ticks.map((tick, i) => i).sort((a, b) => ticks[b].views - ticks[a].views);
      const shown = [];
      const minGap = Math.max(16, number.format(max).length * 7 + 2);
      for (const i of ranked) {
        const tick = ticks[i];
        tick.date.hidden = !dates.has(i);
        tick.value.hidden = !tick.views || shown.some(j => Math.abs(i - j) * pitch < minGap);
        if (!tick.value.hidden) shown.push(i);
      }
    };
    fitLabels();
    if (typeof ResizeObserver !== "undefined") {
      chartObserver = new ResizeObserver(fitLabels);
      chartObserver.observe(chart);
    }
    const coverage = countryCoverage(data);
    if (coverage) container.append(coverage);
    // Keep the plain table available if the visual assets cannot load.
    globeObserver?.disconnect();
    stopGlobe?.();
    stopGlobe = undefined;
    if (typeof IntersectionObserver !== "undefined") {
      const section = container.querySelector(".activity-countries");
      const observer = new IntersectionObserver(async ([entry]) => {
        if (!entry.isIntersecting || !section.isConnected) return;
        observer.disconnect();
        try {
          const { showRegions } = await import("./globe/regions.mjs");
          if (section.isConnected) stopGlobe = showRegions(section, coverage, data.countries || []);
        } catch (error) {
          console.warn("Traffic map unavailable", error);
        }
      }, {rootMargin: "360px"});
      globeObserver = observer;
      observer.observe(section);
    }
    const period = document.querySelector(".activity-period");
    if (archived) {
      const first = data.daily[0].date, last = data.daily.at(-1).date;
      const gaps = 1 + (Date.parse(last) - Date.parse(first)) / 86400000 - data.daily.length;
      status.textContent = `${fullDate(first)} – ${fullDate(last)} · ${unit} page views`;
      if (period) period.textContent = `${data.daily.length} recorded days · UTC` +
        (gaps ? ` · ${gaps} missing` : "") + (days > data.daily.length ? " · Available history only" : "");
      return;
    }
    if (period) period.textContent = delayed || (data.includesToday && !endsToday)
      ? `Last available ${data.daily.length}-day snapshot · UTC`
      : data.includesToday ? `Last ${data.daily.length} days · Including today · UTC` : `Last ${data.daily.length} complete days · UTC`;
    status.textContent = `${dayLabel.format(new Date(`${data.daily[0].date}T00:00:00Z`))} – ${dayLabel.format(new Date(`${data.daily.at(-1).date}T00:00:00Z`))} · Daily page views`;
  }

  async function read(url) {
    const response = await fetch(url + "?v=" + Math.floor(Date.now() / 60000),
      { cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error("Unavailable");
    return response.json();
  }

  async function loadHistory() {
    // Show the bundled archive immediately; slower networks can fill in newer dates later.
    const sources = [historyURL, workerURL];
    if (!history) sources.push("assets/activity.json");
    await Promise.allSettled(sources.map(async url => {
      const data = validateSnapshot(await read(url));
      history = !history ? data : Date.parse(data.updatedAt) < Date.parse(history.updatedAt)
        ? mergeHistory(data, history) : mergeHistory(history, data);
      showHistory();
    }));
    if (!history) throw new Error("No verified traffic data");
  }

  async function load() {
    if (loading) return;
    loading = true;
    try {
      if (ranges) return await loadHistory();
      const data = await read("assets/activity.json");
      if (!validate(data)) {
        status.textContent = "Awaiting analytics connection.";
        return;
      }
      lastData = data;
      render(data);
    } catch {
      if (lastData) {
        render({ ...lastData, refreshDelayed: true });
      } else {
        container.replaceChildren();
        status.textContent = "Statistics temporarily unavailable.";
      }
    } finally {
      loading = false;
    }
  }
  load();
  setInterval(() => {
    if (document.visibilityState === "visible") load();
  }, 5 * 60000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") load();
  });
})();

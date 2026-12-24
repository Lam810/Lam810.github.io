# Zeteng Lin personal homepage

Source for [https://lam810.github.io/](https://lam810.github.io/).

GitHub Pages serves the public shell, styles and statistics scripts. The page
body and its tests live separately with the content Worker, not in this repo.
Update the private template and deploy that Worker for content changes.
Do not embed the body in this shell or add a static fallback. GitHub serves
the shell with HTTP 200; the content endpoint can return 404 independently.

## Traffic history

- Pages publishes static files on main pushes or manual dispatch. It never queries Analytics.
- The homepage combines the bundled fallback, the public [UTC archive](https://github.com/Lam810/Lam810.github.io/blob/traffic-history/history.json)
  and the latest Worker snapshot. All time means all **recorded** dates, not the life of the domain.
  The 7/30-day views end at the last observation. The 90/365-day views appear when
  those windows are complete and an earlier date exists. Long windows use weekly or monthly bars.
  Visits are not unique people. Country shares include unknown locations in the denominator.
- The independent Archive daily traffic workflow requests a refresh at minutes 17 and 47 UTC.
  If the Worker is stale, unavailable, or no newer than GitHub, the workflow queries
  Cloudflare Web Analytics using the existing repository secrets CLOUDFLARE_API_TOKEN,
  CLOUDFLARE_ACCOUNT_ID and optional CLOUDFLARE_SITE_TAG. Scheduling can be delayed.
- Only validated daily counts and country codes are committed to traffic-history/history.json.
  UTC dates are merged without summing overlaps. Regressions retain the earlier whole day.
  Missing dates are not backfilled with zero. No individual events or IP addresses are published.
  The initial archive combined exports from November 25 and December 19, 2026.
- To replay a trusted snapshot, run `node scripts/archive.mjs history.json snapshot.json result.json`
  and review before committing. Never replace the full archive with the 30-day response.

## Worker operations

The lam810-traffic Worker reads a KV binding TRAFFIC, key snapshot. Its public GET
/activity.json is read-only. Cron runs at minutes 7,22,37,52 every hour.
Without the ANALYTICS_READ_TOKEN secret it mirrors GitHub without advancing the timestamp.
With a scoped Account Analytics Read token, it queries RUM directly for this host, reconciles
recent UTC dates, and catches up after downtime. The GitHub fallback remains enabled.

Deploy via `wrangler deploy --config worker/wrangler.local.jsonc --keep-vars`.
Local config (not committed) uses main index.mjs, compatibility_date 2025-10-01,
workers_dev true, vars.ACCOUNT_ID, kv_namespaces binding TRAFFIC and triggers.crons
["7,22,37,52 * * * *"]. Seed a new namespace with a verified 30-day snapshot before activation.
Do not log or commit API tokens. Run `node --test tests/activity_ui.cjs tests/traffic_worker.mjs`
and `python -m unittest discover -s tests` before deployment.

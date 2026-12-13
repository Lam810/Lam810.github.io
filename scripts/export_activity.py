"""Publish only daily aggregate Cloudflare RUM counts, never raw events or credentials."""
from datetime import datetime, timedelta, timezone
from pathlib import Path
import argparse
import json
import math
import os
import re
import sys
import time
import urllib.error
import urllib.request

ENDPOINT = "https://api.cloudflare.com/client/v4/graphql"
HOST = "lam810.github.io"
ENV_KEYS = ("CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_SITE_TAG")
COUNTRY_LIMIT = 300
WINDOW_DAYS = 30
PUBLISHED_SNAPSHOT = f"https://{HOST}/assets/activity.json"


def utc_timestamp(value):
    if value.tzinfo is None:
        raise ValueError("Analytics timestamps must be timezone-aware")
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def query_for_day(account, site, day):
    if not all(re.fullmatch(r"[0-9a-fA-F]{32}", value) for value in (account, site)):
        raise ValueError("Account ID and Web Analytics Site Tag must each contain 32 hexadecimal characters")
    end = day + timedelta(days=1)
    values = [json.dumps(value) for value in (account, site, HOST, utc_timestamp(day), utc_timestamp(end))]
    account, site, host, start, end = values
    return f"""{{ viewer {{ accounts(filter: {{accountTag: {account}}}) {{
      daily: rumPageloadEventsAdaptiveGroups(limit: {COUNTRY_LIMIT}, filter: {{
        siteTag: {site}, requestHost: {host}, datetime_geq: {start}, datetime_lt: {end}
      }}) {{ count sum {{ visits }} dimensions {{ date countryName }} }}
    }} }} }}"""


def graphql(token, query):
    payload = json.dumps({"query": query}).encode()
    request = urllib.request.Request(ENDPOINT, data=payload, headers={
        "Authorization": f"Bearer {token}", "Content-Type": "application/json",
        "User-Agent": "homepage-aggregate-analytics/1.0",
    })
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=45) as response:
                data = json.load(response)
            return data
        except urllib.error.HTTPError as error:
            if error.code not in (429, 500, 502, 503, 504) or attempt == 2:
                raise RuntimeError(f"Cloudflare HTTP {error.code}; check read-only access") from None
        except urllib.error.URLError:
            if attempt == 2:
                raise RuntimeError("Cloudflare network request failed") from None
        time.sleep(2 ** attempt)


def account_rows(data, field):
    if data.get("errors"):
        # Classify errors without publishing upstream messages or private identifiers.
        messages = " ".join(str(error.get("message", "")) for error in data["errors"]).lower()
        if any(word in messages for word in ("auth", "permission", "access denied")):
            raise RuntimeError("Cloudflare rejected analytics access; verify Account Analytics Read permission and account scope")
        if any(word in messages for word in ("unknown", "not defined", "cannot query")):
            raise RuntimeError("Cloudflare analytics schema rejected the query")
        raise RuntimeError("Cloudflare GraphQL query failed; verify permissions and the RUM schema")
    accounts = data.get("data", {}).get("viewer", {}).get("accounts")
    if not isinstance(accounts, list) or len(accounts) != 1:
        raise RuntimeError("Cloudflare account is not available to this API token")
    rows = accounts[0].get(field)
    if not isinstance(rows, list):
        raise ValueError("Missing aggregate groups")
    return rows


def discover_site_tag(token, account, now, requester=graphql):
    if not re.fullmatch(r"[0-9a-fA-F]{32}", account):
        raise ValueError("Account ID must contain 32 hexadecimal characters")
    end = now.astimezone(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1)
    # One-day windows also work with restricted RUM query-range limits.
    for offset in range(WINDOW_DAYS):
        stop = end - timedelta(days=offset)
        start = stop - timedelta(days=1)
        query = f"""{{ viewer {{ accounts(filter: {{accountTag: {json.dumps(account)}}}) {{
          properties: rumPageloadEventsAdaptiveGroups(limit: 2, filter: {{
            requestHost: {json.dumps(HOST)}, datetime_geq: {json.dumps(utc_timestamp(start))},
            datetime_lt: {json.dumps(utc_timestamp(stop))}
          }}) {{ dimensions {{ siteTag }} }}
        }} }} }}"""
        rows = account_rows(requester(token, query), "properties")
        tags = {row.get("dimensions", {}).get("siteTag") for row in rows}
        if any(not isinstance(tag, str) or not re.fullmatch(r"[0-9a-fA-F]{32}", tag) for tag in tags):
            raise ValueError("Cloudflare returned an invalid Web Analytics property identifier")
        if len(tags) > 1:
            raise RuntimeError("Multiple Web Analytics properties match this homepage; set CLOUDFLARE_SITE_TAG explicitly")
        if tags:
            print("Identified the homepage Web Analytics property automatically")
            return tags.pop()
    raise RuntimeError("No recent homepage traffic found for property discovery; set CLOUDFLARE_SITE_TAG from Web Analytics")


def fetch_day(token, account, site, day):
    return parse_day(graphql(token, query_for_day(account, site, day)), day)


def metric(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or value < 0:
        raise ValueError("Invalid aggregate count")
    rounded = round(value)
    if rounded > 9007199254740991:
        raise ValueError("Aggregate count exceeds browser precision")
    return rounded


def parse_day(data, day):
    # GraphQL can return HTTP 200 while reporting authorization or schema errors.
    rows = account_rows(data, "daily")
    if len(rows) >= COUNTRY_LIMIT:
        raise ValueError("Country query may be truncated; refusing to publish incomplete totals")
    views = visits = 0
    countries = {}
    for row in rows:
        if row.get("dimensions", {}).get("date") != day.astimezone(timezone.utc).date().isoformat():
            raise RuntimeError("Cloudflare returned data for another UTC date; previous published snapshot preserved")
        country = row.get("dimensions", {}).get("countryName")
        if country is None or country in ("", "XX", "T1"):
            country = "ZZ"
        if not isinstance(country, str) or not re.fullmatch(r"[A-Z]{2}", country):
            raise ValueError("Unexpected country code in Cloudflare aggregates")
        pageviews = metric(row.get("count"))
        views += pageviews
        visits += metric(row.get("sum", {}).get("visits"))
        countries[country] = countries.get(country, 0) + pageviews
    return {"date": day.date().isoformat(), "pageviews": views, "visits": visits,
            "countries": country_rows(countries)}


def country_rows(counts):
    return [{"country": code, "pageviews": value} for code, value in
            sorted(counts.items(), key=lambda item: (-item[1], item[0])) if value > 0]


def public_day(row):
    result = {key: row[key] for key in ("date", "pageviews", "visits")}
    if "countries" in row:
        if not isinstance(row["countries"], list):
            raise ValueError("Invalid daily countries")
        counts = {}
        for entry in row["countries"]:
            code = entry["country"]
            if not isinstance(code, str) or not re.fullmatch(r"[A-Z]{2}", code) or code in counts:
                raise ValueError("Invalid daily country code")
            counts[code] = metric(entry["pageviews"])
        if sum(counts.values()) != row["pageviews"]:
            raise ValueError("Daily country totals do not match page views")
        result["countries"] = country_rows(counts)
    return result


def public_countries(data):
    if "countries" not in data:
        return None
    rows = data["countries"]
    if not isinstance(rows, list) or len(rows) >= COUNTRY_LIMIT:
        raise ValueError("Invalid previous countries")
    counts = {}
    for row in rows:
        code = row["country"]
        if not isinstance(code, str) or not re.fullmatch(r"[A-Z]{2}", code) or code in counts:
            raise ValueError("Invalid previous country code")
        counts[code] = metric(row["pageviews"])
    if sum(counts.values()) != data["pageviews"]:
        raise ValueError("Invalid previous country totals")
    return country_rows(counts)


def known_country(code):
    return isinstance(code, str) and re.fullmatch(r"[A-Z]{2}", code) and code not in ("XX", "ZZ")


def country_coverage(*snapshots):
    """Merge only previously observed country codes, not overlapping traffic counts."""
    starts, codes = [], set()
    for data in snapshots:
        if data is None or data.get("status") != "ready":
            continue
        if "countryCoverage" in data:
            history = data["countryCoverage"]
            start, old_codes = history["since"], history["codes"]
            if (datetime.strptime(start, "%Y-%m-%d").date().isoformat() != start
                    or start > data["daily"][-1]["date"] or not isinstance(old_codes, list)
                    or len(old_codes) >= COUNTRY_LIMIT or not all(known_country(code) for code in old_codes)
                    or len(set(old_codes)) != len(old_codes)):
                raise ValueError("Invalid previous country coverage")
            starts.append(start)
            codes.update(old_codes)
        countries = public_countries(data)
        if countries is not None:
            starts.append(data["daily"][0]["date"])
            codes.update(row["country"] for row in countries if known_country(row["country"]))
    if starts:
        return {"since": min(starts), "codes": sorted(codes)}
    return None


def previous_daily(data):
    if data is None:
        return {}
    if (not isinstance(data, dict) or data.get("schemaVersion") != 1
            or data.get("provider") != "Cloudflare Web Analytics"):
        raise ValueError("Invalid previous analytics snapshot")
    if data.get("status") in ("unconfigured", "unavailable"):
        return {}
    if data.get("status") != "ready" or data.get("host") != HOST or data.get("timezone") != "UTC":
        raise ValueError("Invalid previous analytics snapshot")
    rows = data.get("daily")
    # Accept the previous seven-day format during the first 30-day deployment.
    if not isinstance(rows, list) or len(rows) not in (7, WINDOW_DAYS):
        raise ValueError("Invalid previous analytics date range")
    by_date = {}
    previous_date = None
    for row in rows:
        date = datetime.strptime(row["date"], "%Y-%m-%d").date()
        if date.isoformat() != row["date"] or (previous_date and date - previous_date != timedelta(days=1)):
            raise ValueError("Invalid previous analytics dates")
        previous_date = date
        metric(row["pageviews"])
        metric(row["visits"])
        by_date[row["date"]] = public_day(row)
    for key in ("pageviews", "visits"):
        metric(data.get(key))
        if sum(row[key] for row in rows) != data[key]:
            raise ValueError("Invalid previous analytics totals")
    return by_date


def load_previous_snapshot():
    for attempt in range(3):
        request = urllib.request.Request(PUBLISHED_SNAPSHOT + f"?check={time.time_ns()}", headers={
            "Cache-Control": "no-cache", "Accept": "application/json",
            "User-Agent": "homepage-aggregate-analytics/1.0",
        })
        try:
            with urllib.request.urlopen(request, timeout=15) as response:
                raw = response.read(131073)
            break
        except urllib.error.HTTPError as error:
            if error.code == 404:
                return None
            if error.code not in (429, 500, 502, 503, 504) or attempt == 2:
                raise RuntimeError("Could not verify previous published analytics; deployment stopped") from None
        except (urllib.error.URLError, TimeoutError):
            if attempt == 2:
                raise RuntimeError("Could not verify previous published analytics; deployment stopped") from None
        time.sleep(2 ** attempt)
    if len(raw) > 131072:
        raise ValueError("Previous analytics snapshot exceeds size limit")
    data = json.loads(raw)
    previous_daily(data)
    return data


def verify_history(daily, previous, now, values, fetcher):
    old = previous_daily(previous)
    today = now.astimezone(timezone.utc).date().isoformat()
    for index, row in enumerate(daily):
        baseline = old.get(row["date"])
        if row["date"] >= today or baseline is None:
            continue
        erased = [key for key in ("pageviews", "visits") if baseline[key] > 0 and row[key] == 0]
        if not erased:
            continue
        print(f"Rechecking unexpectedly empty historical aggregate for {row['date']}")
        day = datetime.strptime(row["date"], "%Y-%m-%d").replace(tzinfo=timezone.utc)
        checked = fetcher(*values, day)
        if checked["date"] == row["date"] and not any(checked[key] == 0 for key in erased):
            daily[index] = checked
            continue
        # Older snapshots lack per-day attribution; do not infer it.
        print(f"Cloudflare returned an incomplete historical aggregate for {row['date']}; reusing verified totals")
        daily[index] = {
            "date": row["date"],
            "pageviews": old[row["date"]]["pageviews"],
            "visits": old[row["date"]]["visits"],
            "countries": baseline.get("countries", country_rows({"ZZ": baseline["pageviews"]})),
        }
    return daily


def snapshot(now, daily):
    if len(daily) != WINDOW_DAYS:
        raise ValueError(f"Exactly {WINDOW_DAYS} UTC dates including today are required")
    end = now.astimezone(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1)
    expected = [(end - timedelta(days=offset)).date().isoformat() for offset in range(WINDOW_DAYS, 0, -1)]
    if [item["date"] for item in daily] != expected:
        raise ValueError("Daily data must be contiguous and end on today's UTC date")
    countries = {}
    for item in daily:
        metric(item["pageviews"])
        metric(item["visits"])
        rows = item["countries"]
        if sum(row["pageviews"] for row in rows) != item["pageviews"]:
            raise ValueError("Country totals do not match daily page views")
        seen = set()
        for row in rows:
            country = row["country"]
            if not isinstance(country, str) or not re.fullmatch(r"[A-Z]{2}", country) or country in seen:
                raise ValueError("Invalid or duplicate country code")
            seen.add(country)
            countries[country] = countries.get(country, 0) + metric(row["pageviews"])
    return {
        "schemaVersion": 1, "status": "ready", "provider": "Cloudflare Web Analytics",
        "includesToday": True,
        "host": HOST, "timezone": "UTC", "updatedAt": now.astimezone(timezone.utc).isoformat(),
        "pageviews": sum(item["pageviews"] for item in daily),
        "visits": sum(item["visits"] for item in daily),
        "daily": [public_day(item) for item in daily],
        "countries": country_rows(countries),
    }


def export(path, env=os.environ, now=None, fetcher=fetch_day, discoverer=discover_site_tag, previous=None):
    values = [env.get(key, "").strip() for key in ENV_KEYS]
    if not all(values[:2]):
        if any(values) or (previous and previous.get("status") == "ready"):
            raise ValueError("Cloudflare configuration is incomplete; API token and Account ID are required")
        print("::notice::Cloudflare analytics secrets are not configured; publishing the connection-pending state")
        return False
    now = now or datetime.now(timezone.utc)
    if not values[2]:
        values[2] = discoverer(values[0], values[1], now)
    end = now.astimezone(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1)
    daily = [fetcher(*values, end - timedelta(days=offset)) for offset in range(WINDOW_DAYS, 0, -1)]
    daily = verify_history(daily, previous, now, values, fetcher)
    result = snapshot(now, daily)
    result["countryCoverage"] = country_coverage(previous, result)
    # An allowlisted schema prevents raw API responses from reaching the public site.
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    temporary.replace(path)
    print(f"Published {WINDOW_DAYS} days of aggregate homepage traffic")
    return True


def retained_snapshot(previous, now):
    """Retain validated public aggregates, never arbitrary upstream fields."""
    days = previous_daily(previous)
    if not days:
        raise ValueError("No previous ready snapshot")
    updated = datetime.fromisoformat(previous["updatedAt"].replace("Z", "+00:00"))
    if updated.tzinfo is None or updated > now + timedelta(hours=1):
        raise ValueError("Invalid previous timestamp")
    includes_today = previous.get("includesToday", False)
    if not isinstance(includes_today, bool):
        raise ValueError("Invalid previous date range")
    last = updated.astimezone(timezone.utc).date() - timedelta(days=not includes_today)
    if previous["daily"][-1]["date"] != last.isoformat():
        raise ValueError("Invalid previous date range")
    result = {key: previous[key] for key in (
        "schemaVersion", "status", "provider", "host", "timezone", "updatedAt", "pageviews", "visits"
    )}
    result["includesToday"] = includes_today
    result["daily"] = list(days.values())
    if (countries := public_countries(previous)) is not None:
        result["countries"] = countries
    if (coverage := country_coverage(previous)) is not None:
        result["countryCoverage"] = coverage
    result["refreshDelayed"] = True
    return result


def publish(path, allow_stale=False, loader=load_previous_snapshot, exporter=export, now=None):
    # Replacing an unreadable public snapshot could erase accumulated country coverage.
    previous = loader()
    try:
        return exporter(path, previous=previous)
    except (RuntimeError, ValueError, KeyError, TypeError):
        if not allow_stale:
            raise
        try:
            result = retained_snapshot(previous, now or datetime.now(timezone.utc))
        except (ValueError, KeyError, TypeError, AttributeError):
            if previous and previous.get("status") == "ready":
                raise RuntimeError("Could not retain previous published analytics; deployment stopped") from None
            result = {"schemaVersion": 1, "status": "unavailable", "provider": "Cloudflare Web Analytics"}
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix(".tmp")
        temporary.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
        temporary.replace(path)
        # Avoid logging arbitrary exception text that could contain upstream identifiers.
        print("::warning::Analytics refresh failed; publishing the homepage with retained statistics "
              "marked as delayed, or an unavailable state. No replacement counts were invented.")
        return False


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=Path("assets/activity.json"))
    parser.add_argument("--allow-stale", action="store_true",
                        help="Allow homepage publishing with a validated last-known snapshot if analytics fails")
    args = parser.parse_args()
    try:
        publish(args.output, allow_stale=args.allow_stale)
    except (RuntimeError, ValueError, KeyError, TypeError, json.JSONDecodeError) as error:
        print(f"::error::{error}", file=sys.stderr)
        sys.exit(1)

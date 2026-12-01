#!/usr/bin/env python3
"""Read-only Moodle API smoke test. Reads LMS_USER / LMS_PASS from .env.
One request at a time, 2s apart, stops dead on 429/503. Prints a markdown table."""
import json, os, sys, time, urllib.parse, urllib.request, urllib.error

BASE = "https://lms.sitpune.edu.in"
UA = "semTrack/0.1 (personal student project, read-only)"
DELAY = 2  # seconds between calls, stays under the 1-2 req/s rule in init/apifetch.md

env = dict(l.strip().split("=", 1) for l in open(".env") if "=" in l and not l.startswith("#"))

def call(path, params):
    time.sleep(DELAY)
    req = urllib.request.Request(f"{BASE}{path}", urllib.parse.urlencode(params, doseq=True).encode(), {"User-Agent": UA})
    t = time.time()
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            body = json.load(r)
    except urllib.error.HTTPError as e:
        if e.code in (429, 503):
            sys.exit(f"STOP: HTTP {e.code}, server is throttling. Retry-After={e.headers.get('Retry-After')}")
        raise
    return body, time.time() - t

tok, dt = call("/login/token.php", {"username": env["LMS_USER"], "password": env["LMS_PASS"], "service": "moodle_mobile_app"})
if "token" not in tok:
    sys.exit(f"token.php failed: {tok}")
token = tok["token"]
print(f"| login/token.php | OK | {dt:.2f}s | token received |")

def ws(fn, **args):
    body, dt = call("/webservice/rest/server.php", {"wstoken": token, "wsfunction": fn, "moodlewsrestformat": "json", **args})
    err = isinstance(body, dict) and body.get("exception")
    print(f"| {fn} | {'FAIL ' + body.get('errorcode', '') if err else 'OK'} | {dt:.2f}s | {summary(fn, body) if not err else body.get('message')} |")
    return None if err else body

def summary(fn, b):
    if isinstance(b, list): return f"{len(b)} items"
    if fn == "core_webservice_get_site_info":
        names = {f["name"] for f in b.get("functions", [])}
        wanted = [n for n in names if n.startswith(("mod_attendance", "mod_assign", "mod_forum", "core_calendar", "core_course_get_contents"))]
        return f"Moodle {b.get('release')}, userid {b['userid']}, {len(names)} functions; relevant: {', '.join(sorted(wanted))}"
    return ", ".join(f"{k}: {len(v) if isinstance(v, list) else v}" for k, v in b.items() if k != "warnings")[:200]

info = ws("core_webservice_get_site_info")
courses = ws("core_enrol_get_users_courses", userid=info["userid"]) or []
ids = [c["id"] for c in courses]
ws("mod_assign_get_assignments", **{f"courseids[{i}]": c for i, c in enumerate(ids)})
ws("core_calendar_get_action_events_by_timesort", timesortfrom=int(time.time()) - 7 * 86400)
ws("mod_forum_get_forums_by_courses", **{f"courseids[{i}]": c for i, c in enumerate(ids)})
if ids:
    contents = ws("core_course_get_contents", courseid=ids[0]) or []
    att = [m for s in contents for m in s.get("modules", []) if m["modname"] == "attendance"]
    print(f"<!-- attendance modules in course {ids[0]}: {[(m['instance'], m['name']) for m in att]} -->")
    if att:
        ws("mod_attendance_get_sessions", attendanceid=att[0]["instance"])

> [!CAUTION]
> # 🪨 RULE #1: NEVER GET BANNED OR RATE-LIMITED (FIRST PRIORITY, OVERRIDES EVERYTHING)
> Not getting the LMS account banned, throttled or flagged beats every feature, every test and every deadline. When in doubt, make FEWER requests.
> - **Never** stress-test, burst or probe for the rate limit. Finding the limit means hitting it.
> - Sequential only, **≥2s between requests**, never parallel or concurrent.
> - On **HTTP 429 / 503** or any throttle sign: **stop immediately**, back off exponentially (30s → 1m → 5m → …), never retry in a loop.
> - Reuse the WS token and web session. Never log in per request.
> - Cache locally. Full sync at most every 1–4h. Heavy syncs (per-subject attendance logs) at most daily. Manual refresh is rate-limited too.
> - Prefer one bulk call or page over many small ones (e.g. the attendance `mode=1` summary page).
> - Identify the client honestly: `User-Agent: semTrack/<ver> (personal student project, read-only)`.
> - During testing: state the request count before running, and keep it minimal.
> - A feature that can only work by breaking this rule does not get built.


> I have created a folder named claudeBrain. It is your own knowledge centre, store whatever you keep understanding from project, or any understanding you need for project, here in brain, in md format. You are free to create seperate md files (decide seperation on your own), for better knowledge graph (by linking the md files within brain, if necessary)

> [!WARNING] Currently, this app is only for one and only user, so initial login page will only have secure login id and password, that cannot even be cracked using developers tool. No register page, I will provide you what will be login id and password (this is seperate from lms credentials, the lms logging will only be enabled once this single user logs in from the init login)



All APIs are should be read only, no api is intended for manipulating any data to my lms account whatsoever.
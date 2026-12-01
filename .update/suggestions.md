# semTrack: suggestions

How to use this file: under each item, fill the **Verdict** line (`yes` / `no` / `later` / `change: ...`).
Effort: **S** about an hour, **M** about half a day, **L** a day or more.
Priority: **P1** fixes a risk or makes the app trustworthy, **P2** noticeably better, **P3** nice to have.

Rule #1 from CLAUDE.md applies to everything here: nothing below makes extra LMS requests.
Items marked *LMS phase* only get built when we start the sync, and they follow the rate-limit rules.

---

## A. Data safety (do first)

Everything lives in one browser's localStorage. If you clear site data, switch phones or reinstall the app, a semester of attendance is gone. This is the biggest risk right now.

### A1. Save data on the server (P1, L)
Store your data in a small database on Vercel (for example Vercel KV or Upstash Redis, free tier), saved per login, with the browser copy kept as an offline cache. This gives you the same data on phone and laptop, and it is required before LMS sync anyway.
- Needs a new dependency and a new environment variable, so I'd confirm the choice with you first.
- Conflict rule: last save wins, with a version number so an old tab can't overwrite a newer save (today the page just reloads).
- **Verdict: do it asap**
- **Status (2026-12-01):** Built. Data is saved to the server on every change (Upstash Redis on Vercel, a local file in `npm run dev`) with version checks, so an old tab or phone can never overwrite newer data; the server also keeps a daily snapshot for 30 days. **Needs one setup step from you:** Vercel → Storage → add Upstash Redis to the project (free); until then the app says "Local only" and keeps working on the device.

### A2. Automatic local backups (P1, S)
Keep the last 7 daily snapshots in localStorage, with "Restore from snapshot" on the home page. Cheap protection against a bad import or a bad edit while A1 doesn't exist yet.
- **Verdict: not needed in my opinion since evverything will be on server**
- **Status (2026-12-01):** Not built, per your verdict. (The server's daily 30-day snapshots cover the same risk.)

### A3. Backup reminder (P2, S)
A quiet notice on the home page when your last export is more than 14 days old.
- **Verdict: bring a "sync" button on header**
- **Status (2026-12-01):** Built as a Sync button in the header: shows Saving… / Synced / Offline / Sync conflict / Local only; tap to sync now. A conflict asks which copy to keep.

### A4. Undo for deletes and "Mark all" (P2, M)
A "Deleted subject. Undo" bar for about 8 seconds. Deleting a subject currently removes its classes, attendance, assignments and tests, and that is hard to recover from.
- **Verdict: Do it, also enable editing already present records, attendance, marks etc, in case I want to change anything by going back**
- **Status (2026-12-01):** Built: deletes and bulk marks ("Mark all present", "No classes", removing a timetable change, imports) show an Undo for 8 seconds. Everything can be edited later: attendance on any past day (calendar → tap a day), assignments (all fields, also done ones), test marks, subjects.

---

## B. Daily-use features

### B1. Daily "close the day" flow (P1, M)
One screen for the end of the day, in order: mark today's classes → add assignments for each subject that had class → done. Today these are on two different tabs. This matches how you said you'd use the app.
- **Verdict: can have close the day button on dashboard, not in header**
- **Status (2026-12-01):** Built: a "Close the day" button on the Assignments dashboard opens one screen: mark today's classes, then add what's due per subject that had class.

### B2. Past-day "not marked yet" nudge (P1, S)
When you open the app and there are unmarked classes from earlier days, show a banner on the home page with a link to the first one. The Attendance tab already lists these, but you only see them if you open it.
- **Verdict: this should be shown as a warning, but not a hard rule to be implemented**
- **Status (2026-12-01):** Built as a soft warning on the dashboard and on the home cards ("N classes not marked"), linking to the first unmarked day. Nothing is blocked.

### B3. Holidays and exam weeks (P1, M)
A list of non-teaching dates per semester (holidays, exam weeks) that automatically removes classes on those days. Today you have to mark each class cancelled by hand, and "best possible attendance" still counts those days as open classes.
- **Verdict: this keeps changing, there is no fixed thing. Better option will be to mark myself absent for specific classes, according to timetable I will add **
- **Status (2026-12-01):** No change, per your verdict: mark classes Cancelled or Absent yourself on the day.

### B4. Timetable changes mid-semester (P2, M)
Let a timetable change start from a date ("from 3 Feb, DS moves to Thursday"). Right now an edit affects every future class, and old classes are protected only because their records keep a snapshot.
- **Verdict: yes, timetable can keep changing mid semester, it is a necessary feature, shift it to P1**
- **Status (2026-12-01):** Built (P1): Settings → Timetable → "Timetable changes from…" starts a new timetable from a date (copied from the current one, then edit it). Earlier days keep the old timetable; already-marked classes never change.

### B5. Extra and make-up class shortcuts (P2, S)
Remember the last "Add extra class" subject and time, and offer "Add make-up class" on a cancelled class.
- **Verdict: need more clarity on this feature**
- **Status (2026-12-01):** Clarification: when a class is cancelled and the teacher takes a make-up class another day, today you add it with "Add extra class" and type the subject, time, kind and points again. The shortcut would offer "Add make-up" right on the cancelled class (pre-filled), and remember your last extra class. Small (S). Say yes/no.
- verdict :- add extra class feature is a go, let me choose an option to replace it with any existing class on timetable or leave it, since I will manage attendance of the classes being shown on timetable by neither marking present or absent, marking it "NA"
- **Status (2026-12-01):** Built. "Cancelled" is now called **NA** everywhere (not held, doesn't count). "Add extra class" has a date, Present/Absent, and a **Replaces** choice: "Nothing (an additional class)" or one of that day's timetable classes, which is then marked NA. An NA class shows "Add make-up" (form pre-filled), and the form remembers your last extra class. Undo works for all of it.

### B6. Assignment details (P2, S)
Optional notes, a link, and a priority flag per assignment. A "due this week" filter and a sort by due date as well as by age.
- **Verdict: by notes, max I should be there is a single textbox, to hold any info regarding that assignment, not much complex. all links everything can go inside that text box, and filters and priority flags needed.**
- **Status (2026-12-01):** Built: one notes box per assignment (links etc. go in it), a Priority flag, and filters (subject; all / overdue / due this week / priority; sort by age or due date).

### B7. Reminders (P2, M)
Phone notifications need server push and a stored subscription, so this depends on A1. A cheaper version: a banner inside the app for assignments due within 2 days, with no push at all.
- **Verdict: no notification system needed. User is responsible to check app time to time**
- **Status (2026-12-01):** Not built, per your verdict.

---

## C. Attendance and grades

### C1. Per-subject threshold (P2, S)
Some subjects or labs have a different required percentage than the 75% semester default.
- **Verdict: as of now, every subject needs 75 minimum, and 75 overall**
- **Status (2026-12-01):** No change needed: one 75% threshold per semester applies to every subject and to the overall figure (Settings → General).

### C2. Attendance calendar view (P2, M)
A month grid with a colour per day (all present, some absent, cancelled, unmarked), tap a day to edit it. Faster to scan than the list.
- **Verdict: Do it, also add attendance predictor, how many classes I can skip in order to maintain x percent (I can add this x), basically a mini calculator**
- **Status (2026-12-01):** Built: a month calendar in Attendance (colour + symbol per day, tap to edit that day) and a predictor where you type a target % and see, per subject, how many classes you can skip now and by the end of the semester, or that it's out of reach.

### C3. "What if" planner (P2, M)
"If I skip these 5 classes, where do I end up?" Pick classes, see the projected percentage per subject, without saving anything.
- **Verdict: basically what I wrote in C2**
- **Status (2026-12-01):** Merged into C2.

### C4. Test weightage and final grade calculator (P1, M)
Right now the grade estimate is the plain total of test scores as a percentage. Real courses weight tests differently (CA1 20%, CA2 20%, end-sem 60%). Add a weight per test and a "marks needed in the end-sem to reach grade X" calculator.
- **Verdict: yeah, something like, if a test is of 20 marks, but it will be reduced to 10 marks, something like ratio**
- **Status (2026-12-01):** Built: each test has an optional "Counts as" (e.g. 20 marks reduced to 10); subject percentages and grade estimates use the scaled marks.

### C5. Check the grade scale and credits against SIT's rules (P1, S)
The default scale (O 80, A+ 70 ...) is a guess based on a common 10-point scale. Please send me the real SIT grading table and credit rules so CGPA matches the official one. Until this is confirmed the CGPA figure is an estimate.
- **Verdict: will attach the 4 year syllabus here. Add subjects based on that for now. added in Docs folder. Add a new section somewhere in semester screen, which explains grading system dynamically, and in a better way, based on trget cgpa I will write. Basically grading guide page**
- **Status (2026-12-01):** Built from docs/SIT PuneBTech CSE.pdf: semesters 4-6 are pre-filled with their courses, credits and CA/ESE split (electives as placeholders; pick yours in Settings → Subjects → Add from syllabus). New Grades tab: the official rules (relative grading, O=10 … P=4, 40% per head to pass, 160 credits), your target CGPA, the average grade point the remaining credits need, per-subject weight in SGPA and the end-sem % needed. Note: SIT grades are relative, so the % bands remain estimates.

### C6. Semester wise result entry (P3, S)
When the official result comes out, enter the final grade points per subject. Already possible through the subject's final grade field; this would just add a "Result declared" mode that locks the estimate.
- **Verdict: bring it**
- **Status (2026-12-01):** Built: "Result declared" per semester (Settings → General or the Grades tab). Once on, only the official grades you enter count; test estimates are ignored.

---

## D. Analytics

### D1. Trends and a weekly summary (P2, M)
A weekly card: attendance change this week, assignments added and finished, tests taken. Shown on the home page on Sundays or via a "This week" button.
- **Verdict:**

### D2. Risk list (P1, S)
One list at the top of Analytics: subjects below the threshold, subjects that can't reach it any more, assignments overdue. Today the information exists but is spread across tabs.
- **Verdict:**

### D3. Semester comparison (P3, M)
Compare attendance and SGPA across semesters 4, 5 and 6 side by side.
- **Verdict:**

### D4. CGPA what-if (P3, S)
"What SGPA do I need this semester to reach a CGPA of X?"
- **Verdict:**

---

## E. App and design

### E1. Edit semesters (P2, S)
Add or delete a semester from the home page (an "Add semester" button exists; deleting does not).
- **Verdict:**

### E2. Per-theme polish pass (P2, M)
I only looked at some pages in some themes. A full pass over every page in all six themes at phone and desktop widths, plus fixing the two minor layout warnings (three bordered icons flagged as "icon chips" on one semester page, a 96px blank gap on Home).
- **Verdict:**

### E3. Keyboard shortcuts on desktop (P3, S)
Left/right arrows to change the day on Attendance, `p` / `a` / `c` to mark the focused class.
- **Verdict:**

### E4. Accessibility check (P2, S)
Screen reader labels, focus order and colour contrast in each theme, run with an automated check.
- **Verdict:**

### E5. More theme options (P3, S)
Accent colour choice per theme, "reduce glow" switch for Neon, Batman and Jarvis.
- **Verdict:**

### E6. Install and offline check on your real phone (P1, S)
I only tested in a desktop browser. We need to check the install button, the home-screen icon, offline opening, and the status bar colour on your actual phone.
- **Verdict:**

---

## F. Security and login

### F1. Login attempt limit (P1, M)
The login only adds a 1.5 second delay; it can't count failed attempts because the server keeps no memory between requests. With A1 (a database) we can lock for 15 minutes after 5 failures. Without a database, the options are limited.
- **Verdict:**

### F2. Stronger secrets and rotation notes (P1, S)
A short checklist in the brain notes: how to rotate `SESSION_SECRET` (logs out every device) and how to change the password in Vercel. Also confirm the Vercel password is long and random.
- **Verdict:**

### F3. Security headers review (P2, S)
Add `Strict-Transport-Security` and `Permissions-Policy`, and re-check the CSP now that it allows style attributes for the charts. Longer term, replace the chart library's style attributes so that exception can be removed.
- **Verdict:**

### F4. Offline copy after session ends (P3, S)
If you are offline after your session expired, the cached app pages still open (your data is on the device anyway). We can make the service worker require a recent login to show them.
- **Verdict:**

---

## G. Testing and quality

### G1. Browser tests that click through the app (P1, M)
Automated tests that drive the sandbox in a real browser: mark attendance, add a subject, edit the timetable, check the numbers on screen. Today the unit tests cover the maths but not the buttons.
- **Verdict:**

### G2. More sandbox scenarios (P2, S)
Named scenarios you can load with one command: "new semester", "falling behind", "all done", "exam week", "empty semester", plus a "jump to date X" command. Helps reproduce bugs.
- **Verdict:**

### G3. Data format tests (P2, S)
Tests that load old backups (v1, hand-edited, corrupt) into the importer, so an update never loses your data.
- **Verdict:**

### G4. Continuous checks on GitHub (P2, S)
A GitHub Actions workflow that runs `npm test` and the semester simulation on every push, so a broken change is caught before Vercel deploys it.
- **Verdict:**

### G5. Error log (P3, S)
Keep the last 20 errors in the app and show them in a "Diagnostics" section, so a problem on your phone can be reported without developer tools.
- **Verdict:**

---

## H. LMS sync (later phase)

Everything here follows Rule #1: sequential, at least 2 seconds apart, cached, stop on 429/503, read-only calls only.

### H1. Import courses and subjects (P2, M, LMS phase)
Fill the subject list from your LMS courses with one call (`core_enrol_get_users_courses`), instead of typing them. Manual entry stays as an option.
- **Verdict:**

### H2. Import assignments and deadlines (P2, M, LMS phase)
From the calendar call (the best single source of deadlines). They appear in the Assignments list marked as "from LMS", and your manual items stay separate.
- **Verdict:**

### H3. Compare attendance with the LMS (P2, M, LMS phase)
Fetch the attendance summary page (one request) and show where it disagrees with your manual marks, instead of overwriting anything. Useful for catching a class the teacher marked differently.
- **Verdict:**

### H4. Announcements (P3, M, LMS phase)
Read the announcements forum per subject and flag the ones that mention an assignment or task.
- **Verdict:**

### H5. Sync safety rails (P1 for the LMS phase, M)
A visible sync budget (last sync time, next allowed time), a manual refresh button that is itself rate-limited, an automatic stop and exponential back-off on any 429/503, and a log of every request. No LMS feature is built before these exist.
- **Verdict:**

---

## Suggested order

1. **Safety first:** A2, E6, F2, G4 (all small, all lower risk).
2. **Trust in the numbers:** C5, C4, B3.
3. **Daily use:** B1, B2, D2.
4. **Server storage and login lock:** A1, then F1.
5. **Polish and tests:** G1, E2, E4, G2.
6. **LMS sync:** H5 first, then H1 to H4.

## Questions for you

1. Do you want the data on more than one device? That decides A1.
2. Can you send the real SIT grading table and credit rules? (C5)
3. Do all subjects use the same 75% threshold? (C1)
4. Are there exam weeks and holidays that should be excluded from attendance? (B3)
5. Anything you want removed or simplified in what exists now?

## My own notes
(Add your own ideas here.)

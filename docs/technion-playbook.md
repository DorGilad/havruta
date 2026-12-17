# Technion pilot playbook · פיילוט בכיתה אחת בטכניון

A short plan for trying Havruta with one course at the Technion. No server is involved, so there is nothing to set up for the class beyond sharing a link.

## Before (owner, ~30 minutes)

1. Pick one course where you know a few students. A course with weekly homework works best: the deadlines and the group board get used right away.
2. Check the live site yourself: connect your own Technion Moodle (desktop: "Connect without an extension"), open the course, the planner and grades.
3. Open the course feed and post a short welcome (no personal details). An empty feed is the main reason people leave.
4. Create one study group for the course and keep its invite link ready. Remember the invite link is the group's key: share it only in a closed WhatsApp group.

## The message to the class (copy and adapt)

> היי, בניתי כלי חינמי ללימודים שמתחבר ל-Moodle של הטכניון: כל ההגשות של כל הקורסים במקום אחד עם תזכורות, ממוצע לפי נ״ז, מתכנן שבועי, כרטיסיות למבחן ופיד לקורס. הכול נשמר אצלכם בדפדפן, בלי שרת. אפשר לנסות קודם במצב הדגמה בלי להתחבר: https://havruta-app.github.io

## What to ask testers to try (10 minutes each)

1. Try it without connecting (demo mode), then leave the demo.
2. Connect Moodle on a computer. On a phone: on the computer, Settings → "Connect your phone" → "Show QR to connect your phone", scan it, and type the pairing code.
3. Check that their upcoming deadlines match Moodle (including any extension they have).
4. Add one personal extension (miluim) to a deadline and see it in the calendar export.
5. Post one question in the course feed, or answer one.

## Collecting feedback without personal data

- Moodle problems: Settings → "Moodle connection check" → **Copy report**. It has no names, tokens, course titles or grades.
- Network or study-room problems: Settings → "Network check (feed and study rooms)" → Copy report.
- Crashes: the recovery screen has **Copy error details (anonymous)**.
- Ask for screenshots only of the problem area, and ask people to cover their name and grades.

Never ask testers to send a password, a token, a pairing code or an invite link in a public place.

## What to watch

| Question | How to tell |
|---|---|
| Does connecting work for everyone? | How many testers needed help; the Moodle check reports |
| Are the deadlines right? | Testers compare against Moodle in week 1 |
| Do people come back? | Ask after a week; the optional visit counter shows rough numbers |
| Does the feed get used? | Posts in the course feed after two weeks |
| Do study rooms connect on campus Wi-Fi? | One test with two laptops in the library; if not, set a TURN server |

## Known Technion specifics

- Moodle sites by year: `moodle24`/`moodle25`/`moodle26.technion.ac.il` all work. Each year is a separate account in Havruta, and each one can be collapsed on the dashboard.
- Course codes carry a term code. Havruta strips it, so past exams and earlier semesters of the same course are shared across years.
- Staff roles found so far: `teachingassistant` (מתרגל) and `teachingsupporter` (תומך הוראה) count as staff.
- Many courses submit outside Moodle (WebCourse, Git, labs): add them in the planner as external assignments, so they get reminders and appear in the calendar export.

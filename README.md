# Havruta · חברותא

Course-centric social learning that runs entirely in the browser. It works with Moodle, the cloud storage of the user's choice (Google Drive, OneDrive, Dropbox or a local folder) and your own AI key, and needs no backend.

> [עברית למטה](#עברית)

## What works in this MVP

| Area | Status |
|---|---|
| Hebrew / English UI with full RTL/LTR switching | ✅ |
| Local-first storage (Dexie / IndexedDB) | ✅ |
| Encrypted vault: PBKDF2 (310k) → AES-GCM-256, PIN-derived and never stored | ✅ |
| Moodle: multiple institutions, connect with password or pasted token; courses, materials, assignments, deadlines | ✅ (tested against a mocked Moodle) |
| Guided assignment submission: save a draft in Moodle, then an explicit "submit for grading" confirmation | ✅ (never automatic) |
| BYOK AI: Claude (Opus 5.5 / Sonnet 5.5 / Haiku 5.5) streaming from the browser, plus OpenAI and Gemini; monthly budget and cost estimate | ✅ |
| Course feed over Nostr: signed posts, threaded replies to questions, one upvote per person, "New" / "Top" sorting, tags picked from the course's Moodle units and assignments (click a tag to filter), file attachments shared as view links from the author's Google Drive or Dropbox, hide post or author | ✅ (offline outbox) |
| Study groups: invite link and QR; the AES key is in the URL fragment and group posts are end-to-end encrypted | ✅ |
| **Grades**: the Moodle grade report per course (weights through categories, class average and rank when shown, feedback), a weighted average by credits with semester filter and typed grades, a "what do I need on the exam" calculator with a protective-exam option, and a notification when a grade is published (without the grade). Stored on the device; encrypted in cloud backups | ✅ |
| **Deadline reminders**: everything with a due time from the Moodle calendar (assignments, quizzes, forums…), minus submitted work and courses you teach. System notifications at chosen times (a week / 3 days / a day / 6 hours / an hour before) while the app is open; reminders missed while closed collapse into one. Export to any calendar (.ics with alarms) or Google Calendar per item, for reminders when the app is closed | ✅ |
| **Live study rooms** per group: voice (with mute), chat, shared notes and a shared Pomodoro timer. A WebRTC mesh; signaling goes as ephemeral Nostr events encrypted with the group key, and media/data flow peer to peer. Optional TURN server (password kept in the vault) | ✅ (tested with 2 and 3 people through a local relay) |
| Cloud of the user's choice: Google Drive, OneDrive, Dropbox, or a folder on the computer (works with iCloud / desktop sync apps). Two-way merge with version checks, auto-sync every 10 min, optional zero-knowledge vault backup | ✅ Folder works with no setup; the other three need a free app registration (below) |
| Ads: on-device contextual matching, "Sponsored" label, lazy loading, collapses when offline, static JSON manifest | ✅ |
| PWA with offline app shell | ✅ |
| **Browser extension**: one-click Moodle token, SSO included (`extension/`) | ✅ (tested end to end with a fake SSO Moodle) |
| **Course roles**: detects whether you teach a course (lecturer / TA) or take it; separate dashboard sections; staff badge and "verified answer" in the feed; recitation and FAQ AI tools for staff | ✅ |

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests
npm run build      # static site in dist/
```

## Setup you do once

All three cloud registrations are free. Each one gives a public ID (not a secret), which you put in a repository variable (Settings → Secrets and variables → Actions → Variables) so every visitor gets it. A user can also paste their own ID under Settings → Cloud → Advanced.

1. **Google Drive** → variable `GOOGLE_CLIENT_ID`. In Google Cloud Console: create a project, enable the **Google Drive API**, configure the OAuth consent screen (External; scope `drive.file`), then Credentials → OAuth client ID → *Web application* with the authorized JavaScript origin `https://dorgilad.github.io`. The `drive.file` scope only lets Havruta see files it created, in a "Havruta" folder.
2. **Dropbox** → variable `DROPBOX_APP_KEY`. In the Dropbox App Console: Create app → Scoped access → **App folder**. Permissions: `files.content.read`, `files.content.write`, `account_info.read`. Redirect URI: `https://dorgilad.github.io/havruta/`. Enable "Allow public clients (Implicit Grant & PKCE)". Copy the App key.
3. **Microsoft (OneDrive)** → variable `MSAL_CLIENT_ID`. In Microsoft Entra: App registrations → New → *Accounts in any organizational directory and personal Microsoft accounts* → platform **Single-page application**, redirect URI `https://dorgilad.github.io/havruta/`. API permissions: delegated `Files.ReadWrite.AppFolder` and `User.Read`.
4. **Hosting**: the workflow in `.github/workflows/pages.yml` deploys to GitHub Pages on every push to `main` and passes the three variables to the build.

The **folder on this computer** option needs no registration. It uses the File System Access API (Chrome / Edge on desktop). Pointing it at an iCloud Drive, Google Drive or Dropbox desktop folder gives cloud sync through the desktop app.

## Browser extension (Moodle token in one click)

`extension/` is a Chrome/Edge extension (Manifest V3). In Havruta → Connect → "Paste a token", the user clicks **Get token automatically**:

1. The extension opens an approval page that shows the Moodle address. The user clicks Allow, and Chrome asks for permission for that one site only.
2. The tab opens Moodle's own mobile-login page (`/admin/tool/mobile/launch.php`), the same page the official Moodle app uses. The user logs in there as usual, SSO included.
3. Moodle answers with `moodlemobile://token=…`. The extension checks Moodle's signature (`md5(wwwroot + passport)`), closes the tab, and passes the token **only** to the Havruta tab that asked.

The extension stores nothing, sends nothing anywhere else, and runs its bridge script only on Havruta pages.

**Install (until it's on the Chrome Web Store):** download `havruta-extension.zip` from the site's Connect page → unzip → `chrome://extensions` → turn on Developer mode → **Load unpacked** → choose the folder.

If you host Havruta somewhere else, add that address to `content_scripts.matches` in `extension/manifest.json` and to `APP_ORIGINS` in `extension/background.js`.

## Course roles

Havruta asks Moodle for *your* roles in each course (`core_user_get_course_user_profiles`). If that fails, it falls back to the course administration options: someone who can edit the course or open the gradebook counts as staff. Roles are classified in `src/moodle/roles.ts`. That file covers Moodle's defaults and common Hebrew custom role names (מרצה, מתרגל/ת, עוזר/ת הוראה, בודק/ת). Add your institution's role names there if needed.

**Staff badges in the feed:** a staff member's post carries their Moodle name. Each reader's Havruta checks that name against the reader's *own* Moodle participant list for the course, and shows the 🎓 badge only if the name is listed as teaching staff. This blocks people who aren't staff, but someone could still copy a real staff member's name. Stronger, key-based verification is future work.

## Why connecting can't be fully automatic

Moodle deliberately gives tokens only to its official app: `launch.php` redirects to the `moodlemobile://` scheme, which is the default `forcedurlscheme`. Students usually can't see "Security keys" either, because only managers have `moodle/webservice:createtoken` by default. A web page can't read another site's redirect, so a browser extension, or the institution's cooperation, is required. To make installation one click, publish the extension to the Chrome Web Store (see `docs/chrome-web-store.md`). For a zero-click login, the university's Moodle admin would need to partner with Havruta.

## Known limits

- **SSO universities** (most in Israel): the password login does not work there. Use the browser extension, or paste a token from Moodle → Preferences → Security keys. An institution can turn off mobile access entirely; then no method works.
- **Moodle CORS**: `webservice/rest/server.php` allows browser calls. `login/token.php` and `webservice/upload.php` may not on older sites. In that case use the proxy.
- **Nostr relays** are public. Course rooms are only as private as the course hash. Group posts are encrypted, and public course posts are not.
- Institution URLs marked "not verified" in `src/moodle/institutions.ts` are guesses. Confirm each one before launch.
- First load is ~570 KB of JavaScript. Pages, the Claude SDK and MSAL load on demand.
- File attachments are view links: anyone with the link can open the file, including in encrypted group posts.
- Dropbox attachments need the `sharing.write` permission on the Dropbox app (App Console → Permissions); users who connected before it was added reconnect once.
- Study rooms are a full mesh: best up to about 6 people. Without a TURN server, some networks (often university Wi-Fi) block direct connections.
- Reminders: without a server there is no Web Push, so notifications only fire while Havruta is open. The calendar export covers the closed case. On iPhone, notifications need the app on the Home Screen (iOS 16.4+).
- OneDrive has no direct connection until an app registration is available. Windows users can pick a folder inside their OneDrive folder instead.

---

## עברית

**חברותא** היא פלטפורמת למידה חברתית שבנויה סביב הקורסים ורצה כולה בדפדפן. היא מתחברת ל-Moodle, לענן שהמשתמש בוחר (Google Drive, OneDrive, Dropbox או תיקייה במחשב) ולמפתח AI אישי, ואין לה שרת.

**הרצה מקומית:** `npm install`, ואז `npm run dev`.

**הגדרה חד-פעמית:** "תיקייה במחשב" עובדת בלי שום הגדרה. עבור Google Drive, Dropbox ו-OneDrive צריך רישום חינמי אחד לכל שירות, ולשים את המזהה שמתקבל כמשתנה במאגר. את הפרטים המלאים אפשר למצוא בחלק האנגלי.

**מגבלות שכדאי להכיר:**
- באוניברסיטאות שמתחברות דרך מערכת ההזדהות של המוסד (SSO): תוסף הדפדפן שבתיקייה `extension/` מביא את הטוקן בלחיצה אחת.
- כתובות המוסדות שמסומנות "לא אומתו" דורשות בדיקה.
- הפוסטים הציבוריים בפיד לא מוצפנים. הפוסטים בקבוצות כן מוצפנים.

# Havruta · חברותא

Course-centric social learning that runs entirely in the browser. It works with Moodle, OneDrive and your own AI key, and needs no backend.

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
| Course feed over Nostr: signed posts, upvotes, kind and unit tags, hide post or author | ✅ (offline outbox) |
| Study groups: invite link and QR; the AES key is in the URL fragment and group posts are end-to-end encrypted | ✅ |
| OneDrive approot backup, two-way merge with ETag, zero-knowledge vault backup | ✅ (needs your Microsoft client ID) |
| Ads: on-device contextual matching, "Sponsored" label, lazy loading, collapses when offline, static JSON manifest | ✅ |
| PWA with offline app shell | ✅ |

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests
npm run build      # static site in dist/
```

## Setup you do once

1. **Microsoft (OneDrive)**: in Microsoft Entra, go to App registrations → New → *Accounts in any organizational directory and personal Microsoft accounts* → platform **Single-page application**, with the redirect URI set to your site URL. Then go to API permissions → add the delegated `Files.ReadWrite.AppFolder` and `User.Read`. Paste the client ID into Settings, or set `VITE_MSAL_CLIENT_ID` at build time.
2. **Hosting**: push to GitHub. The workflow in `.github/workflows/pages.yml` deploys to GitHub Pages. Set the repository variable `MSAL_CLIENT_ID`.
3. **AI key**: each user pastes their own key in Settings. The key is encrypted with their PIN and sent only to the provider.
4. **Optional Moodle proxy**: `tools/moodle-proxy-worker.js` is a Cloudflare Worker with a host allowlist, for sites whose CORS blocks the browser.

## Known limits

- **SSO universities** (most in Israel): the password login does not work there. Users paste a token from Moodle → Preferences → Security keys. Some sites hide that page; a browser-extension bridge is the planned fix.
- **Moodle CORS**: `webservice/rest/server.php` allows browser calls. `login/token.php` and `webservice/upload.php` may not on older sites. In that case use the proxy.
- **Nostr relays** are public. Course rooms are only as private as the course hash. Group posts are encrypted, and public course posts are not.
- Institution URLs marked "not verified" in `src/moodle/institutions.ts` are guesses. Confirm each one before launch.
- The bundle is ~1.3 MB (360 KB gzipped). Code-splitting the AI and MSAL SDKs is the next optimization.

---

## עברית

**חברותא** היא פלטפורמת למידה חברתית שבנויה סביב הקורסים ורצה כולה בדפדפן. היא מתחברת ל-Moodle, ל-OneDrive ולמפתח AI אישי, ואין לה שרת.

**הרצה מקומית:** `npm install`, ואז `npm run dev`.

**הגדרה חד-פעמית:** צריך לרשום אפליקציה ב-Microsoft Entra כדי לקבל מזהה (Client ID) עבור OneDrive, ולפרסם את האתר ב-GitHub Pages. את הפרטים המלאים אפשר למצוא בחלק האנגלי.

**מגבלות שכדאי להכיר:**
- באוניברסיטאות שמתחברות דרך מערכת ההזדהות של המוסד (SSO) צריך להדביק טוקן ידנית.
- כתובות המוסדות שמסומנות "לא אומתו" דורשות בדיקה.
- הפוסטים הציבוריים בפיד לא מוצפנים. הפוסטים בקבוצות כן מוצפנים.

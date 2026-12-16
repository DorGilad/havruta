# Publishing the extension for free (Edge and Firefox)

The package `public/havruta-extension.zip` (built by `npm run build`) is the same for every store.
It has no localhost permissions and works with Chrome, Edge and Firefox.

## Microsoft Edge Add-ons (free)
1. Sign up at https://partner.microsoft.com/dashboard/microsoftedge (free developer account).
2. **Create new extension** → upload `havruta-extension.zip`.
3. Reuse the texts from `docs/chrome-web-store.md` (description, permission reasons, privacy policy https://havruta-app.github.io/privacy.html).
4. Review usually takes a few business days.

## Firefox Add-ons (free)
1. Sign in at https://addons.mozilla.org/developers/ → **Submit a New Add-on** → **On this site**.
2. Upload the same zip. The manifest already has the Firefox id (`havruta@havruta-app.github.io`) and
   declares that it collects no data (`data_collection_permissions: none`).
3. Firefox asks the user for site permissions: the extension asks for each Moodle site when the user clicks "Allow".
4. Check before uploading: `npx web-ext lint --source-dir <unzipped folder>` (expected: 0 errors; one warning that
   Firefox ignores `background.service_worker`, since it uses `background.scripts`).

## What the extension handles (0.4.0)
- Moodle's HTTP redirect to `<scheme>://token=…` (any scheme a site forces).
- Moodle's launch page with a link instead of a redirect (after a confirmed SSO login, or iOS user agents).
- Logins that end in another tab: the token is matched by its one-time passport.
- `wwwroot` differences: `http`/`https`, `www.`, letter case, trailing slash. The app then stores Moodle's own address.

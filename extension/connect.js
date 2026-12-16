const he = navigator.language.startsWith("he");
const T = he ? {
  title: "חיבור Moodle לחברותא",
  body: "חברותא מבקשת טוקן גישה לאתר ה-Moodle הזה:",
  points: ["אם צריך, תתבקשו להתחבר ל-Moodle כרגיל, כולל דרך מערכת ההזדהות של המוסד.", "הטוקן יועבר רק ללשונית חברותא שביקשה אותו.", "התוסף לא שומר את הטוקן ולא שולח אותו לשום מקום אחר."],
  allow: "אישור והתחברות", cancel: "ביטול", expired: "הבקשה פגה. חזרו לחברותא ונסו שוב.", denied: "לא ניתנה הרשאה לאתר הזה.",
} : {
  title: "Connect Moodle to Havruta",
  body: "Havruta is asking for an access token for this Moodle site:",
  points: ["If needed, you'll log in to Moodle as usual, including your institution's SSO.", "The token goes only to the Havruta tab that asked for it.", "The extension doesn't keep the token or send it anywhere else."],
  allow: "Allow and log in", cancel: "Cancel", expired: "This request expired. Go back to Havruta and try again.", denied: "Permission for this site was not granted.",
};
document.documentElement.lang = he ? "he" : "en";
document.documentElement.dir = he ? "rtl" : "ltr";
const $ = (id) => document.getElementById(id);
$("title").textContent = T.title;
$("body").textContent = T.body;
$("allow").textContent = T.allow;
$("cancel").textContent = T.cancel;
for (const p of T.points) { const li = document.createElement("li"); li.textContent = p; $("points").append(li); }

const id = new URLSearchParams(location.search).get("id");
const showError = (m) => { $("error").textContent = m; $("error").hidden = false; };

const req = await chrome.runtime.sendMessage({ type: "havruta:get-request", id });
if (!req?.ok) {
  showError(T.expired);
  $("allow").disabled = true;
} else {
  $("site").textContent = req.siteUrl;
  $("allow").addEventListener("click", async () => {
    const origin = `${new URL(req.siteUrl).origin}/*`;
    const has = await chrome.permissions.contains({ origins: [origin] });
    const granted = has || (await chrome.permissions.request({ origins: [origin] }));
    if (!granted) return showError(T.denied);
    $("allow").disabled = true;
    const res = await chrome.runtime.sendMessage({ type: "havruta:launch", id });
    if (!res?.ok) showError(T.expired);
  });
}
$("cancel").addEventListener("click", () => chrome.runtime.sendMessage({ type: "havruta:cancel", id }));

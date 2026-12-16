const he = navigator.language.startsWith("he");
document.documentElement.dir = he ? "rtl" : "ltr";
document.getElementById("title").textContent = he ? "חברותא – מחבר Moodle" : "Havruta – Moodle connector";
document.getElementById("body").textContent = he
  ? "פתחו בחברותא את 'חיבור מוסד לימודים' ולחצו 'קבלת טוקן אוטומטית'. התוסף יעשה את השאר."
  : "In Havruta, open 'Connect an institution' and click 'Get token automatically'. The extension does the rest.";
document.getElementById("open").textContent = he ? "פתיחת חברותא ←" : "Open Havruta →";

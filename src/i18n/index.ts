import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import he from "./he.json";
import en from "./en.json";

export const LANGUAGES = [
  { code: "he", label: "עברית", dir: "rtl" },
  { code: "en", label: "English", dir: "ltr" },
] as const;

const saved = localStorage.getItem("havruta.lang");
const initial = saved ?? (navigator.language.startsWith("he") ? "he" : "en");

function applyDir(lng: string) {
  const dir = LANGUAGES.find((l) => l.code === lng)?.dir ?? "ltr";
  document.documentElement.lang = lng;
  document.documentElement.dir = dir;
}

i18n.use(initReactI18next).init({
  resources: { he: { translation: he }, en: { translation: en } },
  lng: initial,
  fallbackLng: "en",
  interpolation: { escapeValue: false },
});
applyDir(initial);
i18n.on("languageChanged", (lng) => { localStorage.setItem("havruta.lang", lng); applyDir(lng); });

export default i18n;

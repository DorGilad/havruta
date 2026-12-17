import i18n from "i18next";
import { initReactI18next } from "react-i18next";

export const LANGUAGES = [
  { code: "he", label: "עברית", dir: "rtl" },
  { code: "en", label: "English", dir: "ltr" },
] as const;
type Lang = (typeof LANGUAGES)[number]["code"];

// Each language is its own file, downloaded only when used: the first screen carries one, not both.
const LOADERS: Record<Lang, () => Promise<{ default: Record<string, unknown> }>> = {
  he: () => import("./he.json"),
  en: () => import("./en.json"),
};
const isLang = (l: string): l is Lang => l in LOADERS;

const saved = localStorage.getItem("havruta.lang");
const initial: Lang = saved && isLang(saved) ? saved : navigator.language.startsWith("he") ? "he" : "en";

function applyDir(lng: string) {
  const dir = LANGUAGES.find((l) => l.code === lng)?.dir ?? "ltr";
  document.documentElement.lang = lng;
  document.documentElement.dir = dir;
}

async function ensureLoaded(lng: Lang) {
  if (i18n.hasResourceBundle(lng, "translation")) return;
  i18n.addResourceBundle(lng, "translation", (await LOADERS[lng]()).default, true, true);
}

/** Load every language's strings, for text written in both languages at once (e.g. a bilingual announcement). */
export async function loadAllLanguages() { await Promise.all(LANGUAGES.map((l) => ensureLoaded(l.code))); }

/** Switch language: load its file first, then change. */
export async function setLanguage(lng: string) {
  if (!isLang(lng)) return;
  await ensureLoaded(lng);
  await i18n.changeLanguage(lng);
}

/** Resolves once the starting language is ready; render after this. */
export const i18nReady = (async () => {
  await i18n.use(initReactI18next).init({
    resources: {},
    partialBundledLanguages: true,
    lng: initial,
    fallbackLng: false,
    interpolation: { escapeValue: false },
  });
  await ensureLoaded(initial);
  await i18n.changeLanguage(initial);
  applyDir(initial);
  i18n.on("languageChanged", (lng) => { localStorage.setItem("havruta.lang", lng); applyDir(lng); });
})();

export default i18n;

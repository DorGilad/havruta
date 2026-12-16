export type AuthMethod = "password" | "sso" | "manual-token";

export interface Institution {
  id: string;
  name: { he: string; en: string };
  country: string; // ISO-3166 alpha-2
  /** Base URL of the Moodle site. `{yy}` is replaced by the 2-digit academic year when the site rotates yearly. */
  baseUrl: string;
  rotatesYearly?: boolean;
  /** Login methods we expect to work. SSO sites need the manual-token or extension bridge. */
  auth: AuthMethod[];
  /** true = URL confirmed from the institution's own pages; false = best guess, user should verify. */
  verified: boolean;
  notes?: string;
}

/**
 * Seed registry. Users can add any Moodle site via "Custom institution".
 * Entries marked verified:false are educated guesses and must be confirmed by the user.
 */
export const INSTITUTIONS: Institution[] = [
  { id: "il-tau", name: { he: "אוניברסיטת תל אביב", en: "Tel Aviv University" }, country: "IL", baseUrl: "https://moodle.tau.ac.il", auth: ["sso", "manual-token"], verified: true },
  { id: "il-technion", name: { he: "הטכניון", en: "Technion" }, country: "IL", baseUrl: "https://moodle{yy}.technion.ac.il", rotatesYearly: true, auth: ["sso", "manual-token"], verified: true, notes: "Yearly instance (moodle24, moodle25…)" },
  { id: "il-huji", name: { he: "האוניברסיטה העברית", en: "Hebrew University" }, country: "IL", baseUrl: "https://moodle.huji.ac.il", auth: ["sso", "manual-token"], verified: true, notes: "moodle.huji.ac.il is repointed to the current year after Rosh HaShana" },
  { id: "il-bgu", name: { he: "אוניברסיטת בן-גוריון", en: "Ben-Gurion University" }, country: "IL", baseUrl: "https://moodle.bgu.ac.il/moodle", auth: ["password", "sso", "manual-token"], verified: true },
  { id: "il-haifa", name: { he: "אוניברסיטת חיפה", en: "University of Haifa" }, country: "IL", baseUrl: "https://moodle.haifa.ac.il", auth: ["sso", "manual-token"], verified: false },
  { id: "il-biu", name: { he: "אוניברסיטת בר-אילן", en: "Bar-Ilan University" }, country: "IL", baseUrl: "https://lemida.biu.ac.il", auth: ["sso", "manual-token"], verified: false },
  { id: "il-openu", name: { he: "האוניברסיטה הפתוחה", en: "Open University of Israel" }, country: "IL", baseUrl: "https://opal.openu.ac.il", auth: ["sso", "manual-token"], verified: false },
  { id: "il-ariel", name: { he: "אוניברסיטת אריאל", en: "Ariel University" }, country: "IL", baseUrl: "https://moodle.ariel.ac.il", auth: ["sso", "manual-token"], verified: false },
  { id: "il-runi", name: { he: "אוניברסיטת רייכמן", en: "Reichman University" }, country: "IL", baseUrl: "https://moodle.runi.ac.il", auth: ["sso", "manual-token"], verified: false },
  { id: "uk-ou", name: { he: "The Open University (UK)", en: "The Open University (UK)" }, country: "GB", baseUrl: "https://learn2.open.ac.uk", auth: ["sso", "manual-token"], verified: false },
  { id: "es-ub", name: { he: "Universitat de Barcelona", en: "Universitat de Barcelona" }, country: "ES", baseUrl: "https://campusvirtual.ub.edu", auth: ["sso", "manual-token"], verified: false },
  { id: "de-tud", name: { he: "TU Darmstadt", en: "TU Darmstadt" }, country: "DE", baseUrl: "https://moodle.tu-darmstadt.de", auth: ["sso", "manual-token"], verified: false },
  { id: "demo", name: { he: "אתר הדגמה של Moodle", en: "Moodle demo sandbox" }, country: "XX", baseUrl: "https://sandbox.moodledemo.net", auth: ["password", "manual-token"], verified: true, notes: "Public sandbox, resets hourly. Try student / sandbox" },
];

/** Academic year that starts in the autumn of the current calendar year (Sept switch). */
export function academicYY(now = new Date()): string {
  const y = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
  return String(y % 100).padStart(2, "0");
}

export function resolveBaseUrl(inst: Pick<Institution, "baseUrl">, yy = academicYY()): string {
  return inst.baseUrl.replace("{yy}", yy).replace(/\/+$/, "");
}

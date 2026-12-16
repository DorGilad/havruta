import { useTranslation } from "react-i18next";
import { Button } from "../components/ui";

const FEATURES = ["courses", "reminders", "feed", "rooms", "ai", "cloud"] as const;
const ICONS: Record<(typeof FEATURES)[number], string> = { courses: "📚", reminders: "⏰", feed: "💬", rooms: "🎧", ai: "✨", cloud: "☁️" };

/** First thing a new visitor sees: what Havruta is, why it is private, and one way in. */
export function Welcome({ onStart, started }: { onStart: () => void; started?: boolean }) {
  const { t } = useTranslation();
  const cta = <Button onClick={onStart} className="!px-6 !py-3 text-base">{started ? t("welcome.back") : t("welcome.cta")}</Button>;
  return (
    <div className="mx-auto max-w-4xl space-y-14 pb-6">
      <section className="pt-6 text-center">
        <img src="./favicon.svg" alt="" className="mx-auto mb-4 h-16 w-16" />
        <h1 className="text-3xl font-extrabold leading-tight text-brand-700 sm:text-4xl">{t("welcome.title")}</h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-slate-700">{t("welcome.subtitle")}</p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {cta}
          <a href="#how" onClick={(e) => { e.preventDefault(); document.getElementById("how")?.scrollIntoView({ behavior: "smooth" }); }} className="text-sm font-medium text-brand-700 hover:underline">{t("welcome.how")}</a>
        </div>
        <ul className="mt-6 flex flex-wrap justify-center gap-2 text-xs text-slate-600">
          {(["free", "noServer", "languages", "moodle"] as const).map((k) => <li key={k} className="rounded-full bg-white px-3 py-1 shadow-sm ring-1 ring-slate-200">{t(`welcome.badges.${k}`)}</li>)}
        </ul>
      </section>

      <section aria-labelledby="features">
        <h2 id="features" className="sr-only">{t("welcome.featuresTitle")}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <article key={f} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
              <div className="mb-2 text-3xl" aria-hidden>{ICONS[f]}</div>
              <h3 className="font-bold">{t(`welcome.features.${f}.title`)}</h3>
              <p className="mt-1 text-sm text-slate-600">{t(`welcome.features.${f}.body`)}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="rounded-2xl bg-brand-700 p-6 text-white sm:p-8">
        <h2 className="text-xl font-bold">🔒 {t("welcome.privacyTitle")}</h2>
        <p className="mt-2 text-white/90">{t("welcome.privacyBody")}</p>
        <ul className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
          {(["p1", "p2", "p3", "p4"] as const).map((k) => <li key={k} className="flex gap-2"><span aria-hidden>✓</span>{t(`welcome.privacy.${k}`)}</li>)}
        </ul>
      </section>

      <section id="how" className="scroll-mt-20">
        <h2 className="mb-4 text-center text-xl font-bold">{t("welcome.howTitle")}</h2>
        <ol className="grid gap-4 sm:grid-cols-3">
          {(["s1", "s2", "s3"] as const).map((k, i) => (
            <li key={k} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
              <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-full bg-brand-50 font-bold text-brand-700">{i + 1}</div>
              <h3 className="font-bold">{t(`welcome.steps.${k}.title`)}</h3>
              <p className="mt-1 text-sm text-slate-600">{t(`welcome.steps.${k}.body`)}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="rounded-2xl bg-violet-50 p-6 ring-1 ring-violet-200">
        <h2 className="font-bold text-violet-900">🎓 {t("welcome.staffTitle")}</h2>
        <p className="mt-1 text-sm text-violet-900/80">{t("welcome.staffBody")}</p>
      </section>

      <section className="text-center">
        <h2 className="mb-2 text-xl font-bold">{t("welcome.finalTitle")}</h2>
        <p className="mb-4 text-sm text-slate-600">{t("welcome.install")}</p>
        {cta}
      </section>
    </div>
  );
}

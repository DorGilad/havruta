import { useTranslation } from "react-i18next";
import { exitDemo, isDemo } from "../demo/mode";

/** Always-visible strip while the sample data is shown, with the two ways out. */
export function DemoBanner() {
  const { t } = useTranslation();
  if (!isDemo()) return null;
  return (
    <div role="status" className="border-b border-violet-200 bg-violet-50 text-violet-900">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2 text-sm">
        <span aria-hidden>🧪</span>
        <span className="font-semibold">{t("demo.banner")}</span>
        <span className="text-violet-800">{t("demo.bannerHint")}</span>
        <span className="ms-auto flex gap-2">
          <button onClick={() => void exitDemo("#/")} className="min-h-9 rounded-lg bg-violet-700 px-3 text-xs font-semibold text-white hover:opacity-90">{t("demo.connect")}</button>
          <button onClick={() => void exitDemo("#/")} className="min-h-9 rounded-lg border border-violet-200 px-3 text-xs font-medium hover:bg-violet-100">{t("demo.exit")}</button>
        </span>
      </div>
    </div>
  );
}

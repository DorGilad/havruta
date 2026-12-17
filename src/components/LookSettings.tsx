import { useState } from "react";
import { useTranslation } from "react-i18next";
import { getDensity, getTheme, setDensity, setTheme, type Density, type ThemeChoice } from "../theme";

/** Theme and density pickers, as two small segmented controls. */
export function LookSettings() {
  const { t } = useTranslation();
  const [theme, setT] = useState<ThemeChoice>(getTheme);
  const [density, setD] = useState<Density>(getDensity);
  return (
    <div className="space-y-3">
      <Segmented label={t("look.theme")} value={theme}
        options={(["light", "dark", "system"] as const).map((v) => ({ v, label: t(`look.${v}`) }))}
        onChange={(v) => { setTheme(v); setT(v); }} />
      <Segmented label={t("look.density")} value={density}
        options={(["comfortable", "compact"] as const).map((v) => ({ v, label: t(`look.${v}`) }))}
        onChange={(v) => { setDensity(v); setD(v); }} />
    </div>
  );
}

function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { v: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="space-y-1">
      <div className="text-sm font-medium text-slate-700">{label}</div>
      <div className="inline-flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
        {options.map((o) => (
          <button key={o.v} type="button" role="radio" aria-checked={value === o.v} onClick={() => onChange(o.v)}
            className={`min-h-9 rounded-lg px-3 text-sm transition ${value === o.v ? "bg-white font-semibold text-brand-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

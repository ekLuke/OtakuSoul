import { useEffect, useState } from 'react';
import { useTranslation } from '../../i18n';
import { loadThighBulge, onThighBulgeChange, saveThighBulge } from '../../services/avatarThighBulge';

export function ThighBulgeSettings({ path, authored }: { path: string; authored: number }) {
  const { t } = useTranslation();
  const [override, setOverride] = useState(() => loadThighBulge(path));
  const [error, setError] = useState(false);
  useEffect(() => onThighBulgeChange((changed) => {
    if (!changed || changed === path) setOverride(loadThighBulge(path));
  }), [path]);
  const change = (value: number | undefined) => {
    const saved = saveThighBulge(path, value);
    setError(!saved);
    if (saved) setOverride(value);
  };
  return <section className="space-y-2 rounded-lg border border-slate-700 p-3 text-sm">
    <h3 className="font-semibold">{t('thighBulge.title')}</h3>
    <p className="text-xs text-slate-400">{t('thighBulge.hint')}</p>
    <label className="flex items-center gap-2">
      {t('thighBulge.percent')}
      <input aria-label={t('thighBulge.percent')} className="min-w-0 flex-1" type="range" min={0} max={100} step={1}
        value={Math.round((override ?? authored) * 100)} onChange={(e) => change(Number(e.target.value) / 100)} />
      <output>{Math.round((override ?? authored) * 100)}%</output>
    </label>
    <button className="rounded border border-slate-700 px-3 py-1" type="button" disabled={override === undefined} onClick={() => change(undefined)}>{t('thighBulge.restore')}</button>
    {error && <p role="alert">{t('thighBulge.error')}</p>}
  </section>;
}

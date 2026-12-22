import { useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../i18n';
import { checkMotionPatch, installMotionPatch, setMotionPatchEnabled, type MotionPatchCheck } from '../../services/motionPatches';

export function MotionPatchPanel({ checkNumber, disabled }: { checkNumber: number; disabled: boolean }) {
  const { t } = useTranslation();
  const [result, setResult] = useState<MotionPatchCheck | null>(null);
  const [state, setState] = useState<'checking' | 'ready' | 'applying' | 'applied' | 'error'>('checking');
  const id = useRef(0);
  useEffect(() => {
    const request = ++id.current;
    // oxlint-disable-next-line react/set-state-in-effect -- An external update check is starting.
    setState('checking');
    setResult(null);
    void checkMotionPatch().then((next) => {
      if (id.current !== request) return;
      setResult(next);
      setState('ready');
    }).catch(() => { if (id.current === request) setState('error'); });
    return () => { id.current += 1; };
  }, [checkNumber]);
  async function apply() {
    if (!result?.available || state !== 'ready') return;
    const request = ++id.current;
    setState('applying');
    try {
      const applied = await installMotionPatch(result.available);
      if (id.current !== request) return;
      setResult({ ...result, current: applied.revision, available: null, bytes: null, enabled: true });
      setState('applied');
    } catch { if (id.current === request) setState('error'); }
  }
  async function toggle() {
    if (!result?.current || (state !== 'ready' && state !== 'applied')) return;
    const request = ++id.current;
    setState('applying');
    try {
      const applied = await setMotionPatchEnabled(!result.enabled);
      if (id.current !== request) return;
      setResult({ ...result, enabled: applied.enabled });
      setState('ready');
    } catch { if (id.current === request) setState('error'); }
  }
  return <section className="space-y-2 bg-app border border-slate-800 rounded-xl p-3">
    <h3 className="text-sm font-bold text-slate-100">{t('updater.motionTitle')}</h3>
    <p className="text-xs text-slate-400">{t('updater.motionHint')}</p>
    <div role="status" className="text-xs text-slate-300">
      {state === 'checking' ? t('updater.checking') : state === 'error' ? t('updater.motionError') : state === 'applying' ? t('updater.motionApplying') : state === 'applied' ? t('updater.motionApplied') : result ? t('updater.motionCurrent', { revision: result.current, channel: t(result.channel === 'beta' ? 'updater.channelBeta' : 'updater.channelStable') }) : null}
    </div>
    {state === 'ready' && result?.available != null && <button type="button" disabled={disabled} onClick={() => void apply()} className="px-3 py-2 rounded-lg bg-accent-600 text-white text-xs disabled:opacity-50">{t('updater.motionInstall', { revision: result.available, size: Math.max(1, Math.ceil((result.bytes ?? 0) / 1024)) })}</button>}
    {result && result.current > 0 && (state === 'ready' || state === 'applied') && <button type="button" disabled={disabled} onClick={() => void toggle()} className="px-3 py-2 rounded-lg bg-slate-800 text-slate-200 text-xs disabled:opacity-50">{t(result.enabled ? 'updater.motionDisable' : 'updater.motionEnable')}</button>}
    {state === 'ready' && result?.check_failed && <p role="alert" className="text-xs text-slate-400">{t('updater.motionError')}</p>}
    {state === 'ready' && result && !result.check_failed && result.available === null && <p className="text-xs text-slate-400">{t('updater.motionNone')}</p>}
  </section>;
}

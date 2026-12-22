import React, { useCallback, useState, useEffect, useRef } from 'react';
import { useStoreFields } from '../../store/useAppStore';
import { useTranslation } from '../../i18n';
import { openUrl } from '@tauri-apps/plugin-opener';
import { invoke } from '@tauri-apps/api/core';
import { check, Update } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { api } from '../../services/api';
import { errorMessage } from '../../utils/errors';
import type { UpdateInfo } from '../../types';
import {
  X,
  RefreshCw,
  Sparkles,
  Download,
  CheckCircle2,
  Package,
  Calendar,
} from 'lucide-react';
import { ModalOverlay } from '../ui/ModalOverlay';
import { MotionPatchPanel } from './MotionPatchPanel';

const FORK_RELEASES = 'https://github.com/ekLuke/OtakuSoul/releases';
const CHANNEL_KEY = 'otakusoul.updateChannel';
type UpdateChannel = 'stable' | 'beta';
type CheckResult = { info: UpdateInfo | null; signed: Update | null };
type BetaCheck = { info: UpdateInfo; signedUpdate: ConstructorParameters<typeof Update>[0] | null };

function loadChannel(): UpdateChannel {
  try {
    return localStorage.getItem(CHANNEL_KEY) === 'beta' ? 'beta' : 'stable';
  } catch {
    return 'stable';
  }
}

export const UpdaterModal: React.FC = () => {
  const { isUpdaterOpen, setIsUpdaterOpen, checkForUpdates } = useStoreFields(
    'isUpdaterOpen', 'setIsUpdaterOpen', 'checkForUpdates',
  );
  const { t, currentLanguage } = useTranslation();

  const [isChecking, setIsChecking] = useState(false);
  const [patchCheckNumber, setPatchCheckNumber] = useState(0);
  const [channel, setChannel] = useState<UpdateChannel>(loadChannel);
  const [result, setResult] = useState<CheckResult | null>(null);
  const checkId = useRef(0);
  const signedUpdate = result?.signed ?? null;
  const updateInfo = result?.info ?? null;
  const checkFailed = result !== null && !updateInfo && !signedUpdate;
  const [install, setInstall] = useState<
    { phase: 'idle' } | { phase: 'downloading'; percent: number | null } | { phase: 'restarting' } | { phase: 'failed'; error: string }
  >({ phase: 'idle' });

  const handleCheck = useCallback(async () => {
    const id = ++checkId.current;
    setPatchCheckNumber((n) => n + 1);
    setIsChecking(true);
    setResult(null);
    let next: CheckResult;
    if (channel === 'beta') {
      // The native command constructs a validated fork URL and returns a Tauri update resource.
      const beta = await invoke<BetaCheck>('check_fork_beta_updates').catch(() => null);
      next = { info: beta?.info ?? null, signed: beta?.signedUpdate ? new Update(beta.signedUpdate) : null };
    } else {
      const [info, signed] = await Promise.all([checkForUpdates(), check().catch(() => null)]);
      next = { info, signed };
    }
    if (id !== checkId.current) {
      void next.signed?.close().catch(() => {});
      return;
    }
    setResult(next);
    setIsChecking(false);
  }, [channel, checkForUpdates]);

  const changeChannel = (next: UpdateChannel) => {
    if (next === channel) return;
    // In-flight checks can't reintroduce a button for the previously selected channel.
    checkId.current += 1;
    setResult(null);
    setIsChecking(true);
    setInstall({ phase: 'idle' });
    setChannel(next);
    try {
      localStorage.setItem(CHANNEL_KEY, next);
    } catch {
      // The choice works for this session even if storage is unavailable.
    }
  };

  useEffect(() => () => {
    void signedUpdate?.close().catch(() => {});
  }, [signedUpdate]);

  const handleInstall = async () => {
    if (!signedUpdate) return;
    let total = 0;
    let downloaded = 0;
    setInstall({ phase: 'downloading', percent: null });
    try {
      // Restarting keeps the start arguments; without this, an app started at login would come back hidden.
      await api.showNextStart(true).catch(() => {});
      await signedUpdate.downloadAndInstall((event) => {
        if (event.event === 'Started') total = event.data.contentLength ?? 0;
        if (event.event === 'Progress') {
          downloaded += event.data.chunkLength;
          setInstall({ phase: 'downloading', percent: total ? Math.round((downloaded / total) * 100) : null });
        }
      });
      setInstall({ phase: 'restarting' });
      await relaunch();
    } catch (e) {
      void api.showNextStart(false).catch(() => {});
      setInstall({ phase: 'failed', error: errorMessage(e) });
    }
  };

  useEffect(() => {
    if (isUpdaterOpen) {
      // oxlint-disable-next-line react/set-state-in-effect -- Opening the modal starts its async update check state.
      void handleCheck();
    }
    return () => { checkId.current += 1; };
  }, [handleCheck, isUpdaterOpen]);

  if (!isUpdaterOpen) return null;

  const handleOpenReleaseUrl = async () => {
    try {
      await openUrl(FORK_RELEASES);
    } catch {
      window.open(FORK_RELEASES, '_blank', 'noopener,noreferrer');
    }
  };

  const checkedRelease = updateInfo;
  const installing = install.phase === 'downloading' || install.phase === 'restarting';
  const hasUpdate = Boolean(signedUpdate) || checkedRelease?.has_update || false;
  const latestVersion = signedUpdate?.version ?? checkedRelease?.latest_version;
  const unknownStatus = isChecking || checkFailed || !latestVersion;
  const currentVersion = updateInfo?.current_version ?? signedUpdate?.currentVersion;

  return (
    <ModalOverlay onClose={() => setIsUpdaterOpen(false)} className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-lg max-h-[92vh] shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-app/70">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-accent-600/20 border border-accent-500/40 flex items-center justify-center text-accent-400 shadow-md">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-100">{t('updater.title')}</h2>
              <p className="text-xs text-slate-400">{t('updater.subtitle')}</p>
            </div>
          </div>

          <button
            onClick={() => setIsUpdaterOpen(false)}
            aria-label={t('common.close')}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-5 text-sm overflow-y-auto">
          <label className="flex items-center justify-between gap-3 text-xs text-slate-300">
            {t('updater.channel')}
            <select
              value={channel}
              onChange={(event) => changeChannel(event.target.value === 'beta' ? 'beta' : 'stable')}
              disabled={installing}
              className="rounded-lg border border-slate-700 bg-app px-2 py-1.5 text-slate-100"
            >
              <option value="stable">{t('updater.channelStable')}</option>
              <option value="beta">{t('updater.channelBeta')}</option>
            </select>
          </label>
          <p className="text-xs text-slate-400">{t('updater.channelHint')}</p>
          <h3 className="font-bold text-slate-100">{t('updater.coreTitle')}</h3>
          {/* Status Card */}
          <div
            className={`p-4 rounded-xl border flex items-start gap-3.5 transition ${
              hasUpdate
                ? 'bg-accent-950/30 border-accent-500/40'
                : unknownStatus
                  ? 'bg-slate-950/20 border-slate-700'
                  : 'bg-emerald-950/20 border-emerald-500/30'
            }`}
          >
            {hasUpdate ? (
              <Sparkles className="w-6 h-6 text-accent-400 shrink-0 mt-0.5 animate-pulse" />
            ) : unknownStatus ? (
              <Package className="w-6 h-6 text-slate-400 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
            )}
            <div>
              <h3 className="text-sm font-bold text-slate-100">
                {isChecking ? t('updater.checking')
                  : checkFailed ? t('updater.checkFailed')
                    : !latestVersion ? t('updater.noForkRelease')
                      : hasUpdate ? t('updater.updateAvailable') : t('updater.upToDate')}
              </h3>
              {!unknownStatus && (
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  {hasUpdate
                    ? t('updater.newVersionText', { version: latestVersion ?? '' })
                    : t('updater.upToDateText', { version: currentVersion ?? '' })}
                </p>
              )}
            </div>
          </div>

          {/* Versions Grid */}
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-app border border-slate-800 rounded-xl p-3">
              <span className="text-[11px] uppercase font-bold text-slate-400 block mb-1">
                {t('updater.current')}
              </span>
              <span className="font-mono text-sm font-bold text-slate-200">
                {currentVersion ? `v${currentVersion}` : '–'}
              </span>
            </div>

            <div className="bg-app border border-slate-800 rounded-xl p-3">
              <span className="text-[11px] uppercase font-bold text-slate-400 block mb-1">
                {t('updater.latest')}
              </span>
              <span className="font-mono text-sm font-bold text-accent-300">
                {latestVersion ? `v${latestVersion}` : '–'}
              </span>
            </div>
          </div>

          {/* Release Notes */}
          {checkedRelease?.release_notes && (
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-400 block">
                {t('updater.releaseNotes')}:
              </span>
              <div className="bg-app border border-slate-800 rounded-xl p-3.5 max-h-40 overflow-y-auto text-xs text-slate-300 whitespace-pre-wrap leading-relaxed font-sans">
                {checkedRelease.release_notes}
              </div>
            </div>
          )}

          {install.phase !== 'idle' && (
            <div
              role={install.phase === 'failed' ? 'alert' : 'status'}
              className={`rounded-xl border p-3 text-xs ${install.phase === 'failed' ? 'border-rose-500/40 text-rose-200' : 'border-accent-500/40 text-slate-200'}`}
            >
              {install.phase === 'downloading' &&
                (install.percent === null ? t('updater.downloading') : t('updater.downloadingPercent', { percent: install.percent }))}
              {install.phase === 'restarting' && t('updater.restarting')}
              {install.phase === 'failed' && t('updater.installFailed', { error: install.error })}
              {install.phase === 'downloading' && install.percent !== null && (
                <div className="mt-2 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div className="h-full bg-accent-500 transition-all" style={{ width: `${install.percent}%` }} />
                </div>
              )}
            </div>
          )}

          <MotionPatchPanel checkNumber={patchCheckNumber} disabled={installing} />
          <p className="text-xs text-slate-400">{t('updater.contentHint')}</p>
          {checkedRelease?.published_at && (
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <Calendar className="w-3.5 h-3.5" />
              <span>{t('updater.publishedOn', { date: new Date(checkedRelease.published_at).toLocaleDateString(currentLanguage) })}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-app/70 border-t border-slate-800 flex items-center justify-between">
          <button
            onClick={handleCheck}
            disabled={isChecking || installing}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`} />
            <span>{isChecking ? t('updater.checking') : t('updater.checkAgain')}</span>
          </button>

          {signedUpdate ? (
            <button
              onClick={() => void handleInstall()}
              disabled={isChecking || installing}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-accent-600 hover:bg-accent-500 disabled:opacity-50 text-white text-xs font-medium shadow-md shadow-accent-600/30 transition"
            >
              <Download className="w-4 h-4" />
              <span>{t('updater.installNow')}</span>
            </button>
          ) : (
            <button
              onClick={handleOpenReleaseUrl}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-accent-600 hover:bg-accent-500 text-white text-xs font-medium shadow-md shadow-accent-600/30 transition"
            >
              <Download className="w-4 h-4" />
              <span>{t('updater.openForkReleases')}</span>
            </button>
          )}
        </div>
      </div>
    </ModalOverlay>
  );
};

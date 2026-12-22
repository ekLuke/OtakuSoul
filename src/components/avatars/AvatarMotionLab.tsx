import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation, type TranslationKey } from '../../i18n';
import { api } from '../../services/api';
import type { AvatarMotion } from '../../types';
import { VrmViewer, type AvatarViewerProps } from '../avatar/VrmViewer';
import type { AvatarStage } from '../avatar/avatarStage';
import { RECOVER_PHASES, type HangGrip } from '../avatar/hangTimeline';
import type { SeatPose } from '../avatar/proceduralBody';
import { WALK_PACE } from '../companion/petPhysics';
import { ModalOverlay } from '../ui/ModalOverlay';
import { PREVIEW_DEFAULT_TURN, PREVIEW_MIN_ZOOM, PREVIEW_MAX_ZOOM } from '../avatar/motionPreviewCamera';
import { createPortal } from 'react-dom';

export function playableVrmMotions(motions: AvatarMotion[]) {
  return motions.filter(({ kind }) => ['vrma', 'fbx', 'vmd'].includes(kind));
}

type Scenario = {
  id: string;
  label: TranslationKey;
  duration: number;
  walk?: boolean;
  seat?: NonNullable<AvatarViewerProps['seat']>;
  pose?: SeatPose;
  grip?: HangGrip;
  recover?: 'back' | 'head' | 'feet';
};

export const MOTION_TESTS: readonly Scenario[] = [
  { id: 'P04', label: 'motionLab.walk', walk: true, duration: 3700 },
  { id: 'P05', label: 'motionLab.stopWalk', walk: true, duration: 3600 },
  { id: 'P08', label: 'motionLab.hugKnees', seat: 'floor', pose: 'hugKnees', duration: 3600 },
  { id: 'P09', label: 'motionLab.relaxedLegs', seat: 'floor', pose: 'relaxedLegs', duration: 3600 },
  { id: 'P10', label: 'motionLab.sideSit', seat: 'floor', pose: 'sideSit', duration: 3600 },
  { id: 'P11', label: 'motionLab.crissCross', seat: 'floor', pose: 'crissCross', duration: 3600 },
  { id: 'P12a', label: 'motionLab.dangle', seat: 'edge', pose: 'dangle', duration: 3600 },
  { id: 'P12b', label: 'motionLab.crossed', seat: 'edge', pose: 'crossed', duration: 3600 },
  { id: 'P12c', label: 'motionLab.lean', seat: 'edge', pose: 'lean', duration: 3600 },
  { id: 'P14', label: 'motionLab.grabHip', grip: 'hip', duration: 2600 },
  { id: 'P15', label: 'motionLab.grabFeet', grip: 'feet', duration: 2600 },
  { id: 'P16a', label: 'motionLab.grabHand', grip: 'hand', duration: 2600 },
  { id: 'P16b', label: 'motionLab.grabShoulder', grip: 'shoulder', duration: 2600 },
  { id: 'P17', label: 'motionLab.dropHip', grip: 'hip', recover: 'back', duration: 1600 + RECOVER_PHASES.back.total * 1000 },
  { id: 'P18', label: 'motionLab.dropFeet', grip: 'feet', recover: 'head', duration: 1600 + RECOVER_PHASES.head.total * 1000 },
  { id: 'P19', label: 'motionLab.dropRegular', recover: 'feet', duration: 1700 },
];

const anchor: Record<HangGrip, { x: number; y: number }> = {
  hip: { x: 0.06, y: 0.51 },
  feet: { x: 0.06, y: 0.48 },
  hand: { x: 0.13, y: 0.34 },
  shoulder: { x: 0, y: 0.31 },
};
const GRAB_AT = { ...anchor, feet: { x: 0.05, y: 0.87 } };

type Run = { id: number; clip: { motion: AvatarMotion; id: number } | null; scenario?: Scenario };
type PreviewPose = Pick<AvatarViewerProps, 'loop' | 'seat' | 'seatPose' | 'hang' | 'recover'>;

export function motionTestPose(scenario: Scenario, id: number, elapsed: number): PreviewPose {
  const grip = scenario.grip;
  const dropAt = grip ? 1400 : 350;
  const dropped = !!scenario.recover && elapsed >= dropAt;
  const hang = grip && !dropped ? { grip, at: GRAB_AT[grip], anchor: anchor[grip] } : null;
  const recover = scenario.recover && dropped ? { id, kind: scenario.recover } : null;
  return {
    loop: scenario.walk && (scenario.id !== 'P05' || elapsed < 2150) ? 'walk' : scenario.recover && !dropped && elapsed >= dropAt - 300 ? 'fall' : null,
    seat: scenario.seat ?? null,
    seatPose: scenario.pose ?? null,
    hang,
    recover,
  };
}

export function AvatarMotionLab({ path, name, onClose }: { path: string; name: string; onClose: () => void }) {
  const { t } = useTranslation();
  const heading = useId();
  const [inventory, setInventory] = useState<AvatarMotion[] | null>(null);
  const [inventoryError, setInventoryError] = useState(false);
  const [selected, setSelected] = useState('P04');
  const [ready, setReady] = useState(false);
  const [run, setRun] = useState<Run | null>(null);
  const [pose, setPose] = useState<PreviewPose>({});
  const [failed, setFailed] = useState(false);
  const [turn, setTurn] = useState(PREVIEW_DEFAULT_TURN);
  const [zoom, setZoom] = useState(100);
  const [expanded, setExpanded] = useState(false);
  const stage = useRef<AvatarStage | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const nextId = useRef(0);

  useEffect(() => {
    let current = true;
    void api.scanAvatarMotions().then(
      (items) => { if (current) setInventory(playableVrmMotions(items ?? [])); },
      () => { if (current) setInventoryError(true); },
    );
    return () => { current = false; };
  }, []);
  const pet = useMemo(() => ({
    onStage: (current: AvatarStage | null) => {
      stage.current = current;
      if (current) {
        current.setActivity?.(true);
        current.setFrameRate(60);
      }
    },
    onFloorSit: (loaded: boolean) => {
      setReady(loaded);
    },
  }), []);


  useEffect(() => {
    const scenario = run?.scenario;
    if (!scenario || !run) return;
    let animation = 0;
    const start = performance.now();
    let last = start;
    let phase = '';
    const tick = (now: number) => {
      const elapsed = now - start;
      const frame = motionTestPose(scenario, run.id, elapsed);
      const key = [frame.loop, frame.seat, frame.hang?.grip, frame.recover?.kind].join(':');
      if (phase !== key) { phase = key; setPose(frame); }
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      if (frame.loop === 'walk') {
        const brake = scenario.id === 'P05' ? Math.min(1, Math.max(0, (2150 - elapsed) / 300)) : 1;
        stage.current?.addWindowMove((viewport.current?.clientHeight || 320) * (window.devicePixelRatio || 1) * WALK_PACE * dt * Math.min(elapsed / 300, 1) * brake, 0);
      }
      if (elapsed < scenario.duration) animation = requestAnimationFrame(tick);
      else {
        setPose({});
        setRun(null);
      }
    };
    animation = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animation);
  }, [run]);

  const selectedScenario = MOTION_TESTS.find((entry) => entry.id === selected);
  const selectedMotion = inventory?.find((motion) => 'clip:' + motion.file === selected);
  const stop = () => { setPose({}); setRun(null); };
  const play = () => {
    setFailed(false);
    const id = ++nextId.current;
    if (selectedScenario) {
      setPose(motionTestPose(selectedScenario, id, 0));
      setRun({ id, clip: null, scenario: selectedScenario });
    } else if (selectedMotion) {
      setPose({});
      setRun({ id, clip: { motion: selectedMotion, id } });
    }
  };
  const scenarioClips = useMemo(() => inventory?.filter((motion) => motion.role === 'walk' || motion.role === 'idle') ?? [], [inventory]);

  const close = () => { stop(); onClose(); };
  return createPortal(
    <ModalOverlay onClose={close} aria-labelledby={heading} className="fixed inset-0 z-[100] grid place-items-center bg-black/70 p-3">
      <section className={`max-h-[calc(100dvh-1.5rem)] min-h-0 w-full space-y-3 overflow-y-auto rounded-card border border-slate-700 bg-app p-4 ${expanded ? 'max-w-none' : 'max-w-6xl'}`}>
        <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded bg-app py-2">
          <h2 id={heading} className="text-lg font-semibold">{t('motionLab.title')} · {name}</h2>
          <button type="button" className="ml-auto rounded border border-slate-700 px-3 py-1 text-sm" aria-pressed={expanded} onClick={() => setExpanded(!expanded)}>{t(expanded ? 'motionLab.reduce' : 'motionLab.expand')}</button>
          <button type="button" className="rounded border border-slate-700 px-3 py-1 text-sm" onClick={close}>{t('motionLab.close')}</button>
        </header>
        <p className="text-sm text-slate-300">{t('motionLab.hint')}</p>
        <p className="text-xs text-slate-400">{t('motionLab.cameraHint')}</p>
        <div ref={viewport} className={`min-h-52 overflow-hidden rounded-lg border border-slate-800 bg-slate-950 ${expanded ? 'h-[75vh]' : 'h-[65vh]'}`}>
          <VrmViewer modelPath={path} pet={pet} motions={run?.clip ? undefined : scenarioClips} {...pose}
            motionTest={{ clip: run?.clip ?? null,
              onCameraChange: ({ turn, zoom }) => { setTurn(turn); setZoom(zoom); },
              onResult: (ok) => { if (!ok) { setFailed(true); stop(); } },
              onEnd: () => setRun(null),
            }}
          />
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 text-sm">
            {t('motionLab.select')}
            <select className="mt-1 block w-full min-w-0 rounded border border-slate-700 bg-app px-2 py-1.5" value={selected}
              onChange={(event) => { stop(); setFailed(false); setSelected(event.target.value); }}>
              <optgroup label={t('motionLab.scenarios')}>
                {MOTION_TESTS.map((entry) => <option key={entry.id} value={entry.id}>{entry.id} · {t(entry.label)}</option>)}
              </optgroup>
              <optgroup label={t('motionLab.files')}>
                {inventory?.map((motion) => <option key={motion.file} value={'clip:' + motion.file}>{motion.file}</option>)}
              </optgroup>
            </select>
          </label>
          <button type="button" disabled={!ready || (!selectedMotion && !selectedScenario)} onClick={play}
            className="rounded bg-accent-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">{t(run ? 'motionLab.replay' : 'motionLab.play')}</button>
          <button type="button" disabled={!run} onClick={stop} className="rounded border border-slate-700 px-3 py-1.5 text-sm disabled:opacity-40">{t('motionLab.stop')}</button>
        </div>
        <label className="flex items-center gap-2 text-sm">
          {t('motionLab.turn')}
          <input type="range" min={-180} max={180} value={turn} onChange={(event) => { const next = Number(event.target.value); setTurn(next); stage.current?.setMotionPreviewTurn?.(next); }} />
        </label>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-2">{t('motionLab.zoom')}<input type="range" aria-label={t('motionLab.zoom')} aria-valuetext={`${zoom}%`} min={PREVIEW_MIN_ZOOM} max={PREVIEW_MAX_ZOOM} step={1} value={zoom} onChange={(event) => { const next = Number(event.target.value); setZoom(next); stage.current?.setMotionPreviewZoom?.(next); }} /><output>{zoom}%</output></label>
          <button type="button" className="rounded border border-slate-700 px-3 py-1" onClick={() => { setZoom(100); setTurn(PREVIEW_DEFAULT_TURN); stage.current?.resetView(); }}>{t('motionLab.resetView')}</button>
        </div>
        {inventoryError && <p role="alert" className="text-sm text-slate-300">{t('motionLab.inventoryError')}</p>}
        {failed && <p role="alert" className="text-sm text-red-300">{t('motionLab.clipError')}</p>}
      </section>
    </ModalOverlay>, document.body
  );
}

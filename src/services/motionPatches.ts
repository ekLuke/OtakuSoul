import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { DEFAULT_MOTION_TUNING, parseMotionTuning, type MotionTuning } from '../components/avatar/motionTuning';

export interface MotionPatchInfo { revision: number; channel: 'stable' | 'beta'; enabled: boolean; }
export interface MotionPatchCheck { channel: 'stable' | 'beta'; current: number; available: number | null; bytes: number | null; enabled: boolean; check_failed: boolean }
export function checkMotionPatch(): Promise<MotionPatchCheck> { return invoke('check_motion_patch'); }
export function installMotionPatch(revision: number): Promise<MotionPatchInfo> { return invoke('install_motion_patch', { revision }); }
export function setMotionPatchEnabled(enabled: boolean): Promise<MotionPatchInfo> { return invoke('set_motion_patch_enabled', { enabled }); }

/** Each webview reads the verified snapshot from native storage, never from event payloads.
 * Hold a single last-known-good profile in the renderer; no IPC in the frame loop. */
export function watchMotionTuning(onChange: (tuning: MotionTuning) => void): () => void {
  let alive = true;
  let generation = 0;
  const read = async () => {
    const id = ++generation;
    try {
      const raw = await invoke<unknown>('load_motion_tuning');
      const tuning = raw === null ? DEFAULT_MOTION_TUNING : parseMotionTuning(raw);
      if (alive && id === generation && tuning) onChange(tuning);
    } catch { /* Bundled values keep running when native IPC is unavailable. */ }
  };
  const subscription = Promise.resolve().then(() => listen('motion-patch-changed', () => void read())).then((unlisten) => {
    if (alive) void read();
    return unlisten;
  }).catch(() => { if (alive) void read(); return null; });
  return () => { alive = false; void subscription.then((unlisten) => unlisten?.()); };
}

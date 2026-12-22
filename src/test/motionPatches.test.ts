import { beforeEach, describe, expect, it, vi } from 'vitest';
import { watchMotionTuning } from '../services/motionPatches';
import { DEFAULT_MOTION_TUNING } from '../components/avatar/motionTuning';

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), listen: vi.fn(), unlisten: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen: mocks.listen }));

describe('live motion patch reload', () => {
  beforeEach(() => vi.resetAllMocks());
  it('reads the native snapshot initially and on change without trusting event data', async () => {
    let changed!: () => void;
    mocks.listen.mockImplementation(async (_event, callback) => { changed = callback; return mocks.unlisten; });
    const tuning = { ...DEFAULT_MOTION_TUNING, strideFront: .11 };
    mocks.invoke.mockResolvedValueOnce(null).mockResolvedValueOnce(tuning).mockResolvedValueOnce({ cycleHz: 999 });
    const apply = vi.fn();
    const dispose = watchMotionTuning(apply);
    await vi.waitFor(() => expect(apply).toHaveBeenCalledWith(DEFAULT_MOTION_TUNING));
    changed();
    await vi.waitFor(() => expect(apply).toHaveBeenLastCalledWith(tuning));
    changed();
    await vi.waitFor(() => expect(mocks.invoke).toHaveBeenCalledTimes(3));
    expect(apply).toHaveBeenCalledTimes(2);
    dispose();
    await vi.waitFor(() => expect(mocks.unlisten).toHaveBeenCalledTimes(1));
  });
  it('ignores an outdated read and cleans up on unmount', async () => {
    let changed!: () => void;
    let finish!: (value: unknown) => void;
    mocks.listen.mockImplementation(async (_event, callback) => { changed = callback; return mocks.unlisten; });
    const latest = { ...DEFAULT_MOTION_TUNING, cycleHz: 1.05 };
    mocks.invoke.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; })).mockResolvedValueOnce(latest);
    const apply = vi.fn();
    const dispose = watchMotionTuning(apply);
    await vi.waitFor(() => expect(mocks.invoke).toHaveBeenCalledTimes(1));
    changed();
    await vi.waitFor(() => expect(apply).toHaveBeenCalledWith(latest));
    finish(DEFAULT_MOTION_TUNING);
    await Promise.resolve();
    expect(apply).toHaveBeenCalledTimes(1);
    dispose();
    await vi.waitFor(() => expect(mocks.unlisten).toHaveBeenCalledTimes(1));
  });
});

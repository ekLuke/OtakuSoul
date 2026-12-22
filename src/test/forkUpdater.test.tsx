// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UpdaterModal } from '../components/updater/UpdaterModal';

const mocks = vi.hoisted(() => ({
  releaseCheck: vi.fn(),
  nativeCheck: vi.fn(),
  openUrl: vi.fn(),
  betaCheck: vi.fn(),
  close: vi.fn(),
  patchCheck: vi.fn(),
  patchInstall: vi.fn(),
  patchToggle: vi.fn(),
}));
vi.mock('../store/useAppStore', () => ({
  useStoreFields: () => ({ isUpdaterOpen: true, updateInfo: null, checkForUpdates: mocks.releaseCheck }),
}));
vi.mock('../i18n', () => ({ useTranslation: () => ({ t: (key: string) => key, currentLanguage: 'en' }) }));
vi.mock('../services/api', () => ({ api: {} }));
vi.mock('../services/motionPatches', () => ({ checkMotionPatch: mocks.patchCheck, installMotionPatch: mocks.patchInstall, setMotionPatchEnabled: mocks.patchToggle }));
vi.mock('../utils/errors', () => ({ errorMessage: String }));
vi.mock('@tauri-apps/plugin-opener', () => ({ openUrl: mocks.openUrl }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.betaCheck }));
vi.mock('@tauri-apps/plugin-updater', () => ({
  check: mocks.nativeCheck,
  Update: class {
    version: string;
    currentVersion: string;
    close = mocks.close;

    constructor(metadata: { version: string; currentVersion: string }) {
      this.version = metadata.version;
      this.currentVersion = metadata.currentVersion;
    }
  },
}));
vi.mock('@tauri-apps/plugin-process', () => ({ relaunch: vi.fn() }));

describe('fork updater dialog', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.nativeCheck.mockRejectedValue(new Error('No signed endpoint'));
    mocks.close.mockResolvedValue(undefined);
    mocks.patchCheck.mockResolvedValue({ channel: 'beta', current: 0, available: null, bytes: null, enabled: false, check_failed: false });
  });

  it('applies a data-only patch even when no core update exists', async () => {
    mocks.releaseCheck.mockResolvedValue({ latest_version: '0.8.5', current_version: '0.8.5', has_update: false });
    mocks.patchCheck.mockResolvedValue({ channel: 'beta', current: 1, available: 2, bytes: 530, enabled: true, check_failed: false });
    mocks.patchInstall.mockResolvedValue({ channel: 'beta', revision: 2, enabled: true });
    render(<UpdaterModal />);
    fireEvent.click(await screen.findByText('updater.motionInstall'));
    expect(await screen.findByText('updater.motionApplied')).toBeInTheDocument();
    expect(mocks.patchInstall).toHaveBeenCalledWith(2);
    mocks.patchToggle.mockResolvedValue({ channel: 'beta', revision: 2, enabled: false });
    fireEvent.click(screen.getByText('updater.motionDisable'));
    expect(await screen.findByText('updater.motionEnable')).toBeInTheDocument();
    expect(mocks.patchToggle).toHaveBeenCalledWith(false);
    expect(screen.queryByText('updater.installNow')).not.toBeInTheDocument();
  });

  it('allows disabling the last verified patch when the network check fails', async () => {
    mocks.releaseCheck.mockResolvedValue(null);
    mocks.patchCheck.mockResolvedValue({ channel: 'beta', current: 2, available: null, bytes: null, enabled: true, check_failed: true });
    mocks.patchToggle.mockResolvedValue({ channel: 'beta', revision: 2, enabled: false });
    render(<UpdaterModal />);
    expect(await screen.findByText('updater.motionError')).toBeInTheDocument();
    fireEvent.click(screen.getByText('updater.motionDisable'));
    expect(await screen.findByText('updater.motionEnable')).toBeInTheDocument();
  });

  it('states that there is no published fork release, without offering an install', async () => {
    mocks.releaseCheck.mockResolvedValue({ latest_version: '', current_version: '0.8.4' });
    render(<UpdaterModal />);
    expect(await screen.findByText('updater.noForkRelease')).toBeInTheDocument();
    expect(screen.queryByText('updater.installNow')).not.toBeInTheDocument();
    expect(screen.queryByText('updater.upToDate')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('updater.openForkReleases'));
    expect(mocks.openUrl).toHaveBeenCalledWith('https://github.com/ekLuke/OtakuSoul/releases');
  });

  it('shows a check failure instead of claiming to be current', async () => {
    mocks.releaseCheck.mockResolvedValue(null);
    render(<UpdaterModal />);
    expect(await screen.findByText('updater.checkFailed')).toBeInTheDocument();
    expect(screen.queryByText('updater.upToDate')).not.toBeInTheDocument();
  });

  it('offers in-app installation only if the native updater finds an update', async () => {
    mocks.releaseCheck.mockResolvedValue(null);
    mocks.nativeCheck.mockResolvedValue({ version: '0.8.5', currentVersion: '0.8.4', close: mocks.close });
    render(<UpdaterModal />);
    await waitFor(() => expect(screen.getByText('updater.installNow')).toBeInTheDocument());
  });

  it('defaults to Stable and saves the opt-in Beta channel', async () => {
    mocks.releaseCheck.mockResolvedValue({ latest_version: '0.8.5', current_version: '0.8.5', has_update: false });
    mocks.betaCheck.mockResolvedValue({
      info: { latest_version: '0.8.6-beta.1', current_version: '0.8.5', has_update: true },
      signedUpdate: { version: '0.8.6-beta.1', currentVersion: '0.8.5', rid: 42, rawJson: {} },
    });
    render(<UpdaterModal />);
    expect(await screen.findByText('updater.upToDate')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'updater.channel' })).toHaveValue('stable');
    expect(mocks.betaCheck).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'beta' } });
    expect(await screen.findByText('updater.installNow')).toBeInTheDocument();
    expect(mocks.betaCheck).toHaveBeenCalledWith('check_fork_beta_updates');
    expect(localStorage.getItem('otakusoul.updateChannel')).toBe('beta');

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'stable' } });
    expect(await screen.findByText('updater.upToDate')).toBeInTheDocument();
    expect(screen.queryByText('updater.installNow')).not.toBeInTheDocument();
    expect(mocks.close).toHaveBeenCalled();
    expect(localStorage.getItem('otakusoul.updateChannel')).toBe('stable');
  });

  it('does not reintroduce a stale Beta installer after the user switches channels', async () => {
    localStorage.setItem('otakusoul.updateChannel', 'beta');
    let finishBeta!: (value: unknown) => void;
    mocks.betaCheck.mockImplementation(() => new Promise((resolve) => { finishBeta = resolve; }));
    mocks.releaseCheck.mockResolvedValue({ latest_version: '0.8.5', current_version: '0.8.5', has_update: false });
    render(<UpdaterModal />);
    expect(screen.getByRole('combobox')).toHaveValue('beta');
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'stable' } });
    expect(await screen.findByText('updater.upToDate')).toBeInTheDocument();
    finishBeta({ info: null, signedUpdate: { version: '0.8.6-beta.1', currentVersion: '0.8.5', rid: 42, rawJson: {} } });
    await waitFor(() => expect(mocks.close).toHaveBeenCalled());
    expect(screen.queryByText('updater.installNow')).not.toBeInTheDocument();
  });
});

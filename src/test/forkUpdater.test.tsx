// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UpdaterModal } from '../components/updater/UpdaterModal';

const mocks = vi.hoisted(() => ({
  releaseCheck: vi.fn(),
  nativeCheck: vi.fn(),
  openUrl: vi.fn(),
}));
vi.mock('../store/useAppStore', () => ({
  useStoreFields: () => ({ isUpdaterOpen: true, updateInfo: null, checkForUpdates: mocks.releaseCheck }),
}));
vi.mock('../i18n', () => ({ useTranslation: () => ({ t: (key: string) => key, currentLanguage: 'en' }) }));
vi.mock('../services/api', () => ({ api: {} }));
vi.mock('../utils/errors', () => ({ errorMessage: String }));
vi.mock('@tauri-apps/plugin-opener', () => ({ openUrl: mocks.openUrl }));
vi.mock('@tauri-apps/plugin-updater', () => ({ check: mocks.nativeCheck }));
vi.mock('@tauri-apps/plugin-process', () => ({ relaunch: vi.fn() }));

describe('fork updater dialog', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.nativeCheck.mockRejectedValue(new Error('No signed endpoint'));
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
    mocks.nativeCheck.mockResolvedValue({ version: '0.8.5', currentVersion: '0.8.4' });
    render(<UpdaterModal />);
    await waitFor(() => expect(screen.getByText('updater.installNow')).toBeInTheDocument());
  });
});

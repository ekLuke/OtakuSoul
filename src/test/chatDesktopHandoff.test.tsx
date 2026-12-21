// @vitest-environment jsdom
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import itLocale from '../../presets/locales/ui/it.json';

vi.mock('../services/api', async () => (await import('./mockApi')).apiModule);
vi.mock('../services/soundFx', () => ({ soundFx: new Proxy({}, { get: () => vi.fn() }) }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async () => () => {}),
  emitTo: vi.fn(async () => {}),
}));
vi.mock('../components/companion/PetFramePreview', () => ({ PetFramePreview: () => null }));

import { listen, type EventCallback } from '@tauri-apps/api/event';
import { ModernChatBar } from '../components/chat/ModernChatBar';
import { DesktopPetTab } from '../components/companion/tabs/DesktopPetTab';
import { useDesktopPetBridge } from '../hooks/useDesktopPetBridge';
import { LOCALES } from '../i18n';
import { PET_OPEN_CHAT_EVENT } from '../services/desktopPet';
import { useAppStore } from '../store/useAppStore';
import type { CharacterProfile } from '../types';

const initial = useAppStore.getState();
const character = (id: string, name: string) => ({
  id, card: { data: { name, extensions: {}, tags: [] } }, bound_lorebooks: [],
}) as unknown as CharacterProfile;
const ruru = character('ruru', 'Ruru');
const mel = character('mel', 'Mel');
const selectCharacter = vi.fn(async (selected: CharacterProfile) => {
  useAppStore.setState({ activeCharacter: selected, activeChatId: `${selected.id}-session` });
});
const toggleDesktopPet = vi.fn(async () => true);

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  LOCALES.it = itLocale;
  useAppStore.setState({
    ...initial,
    appLanguage: 'it',
    activeCharacter: ruru,
    activeChatId: 'ruru-session',
    activeTab: 'companion',
    settingsLoaded: true,
    availableCharacters: [ruru, mel],
    selectCharacter,
    toggleDesktopPet,
  }, true);
});

afterEach(cleanup);

describe('chat and desktop handoff', () => {
  it.each(['glow', 'pop'] as const)('shows the active character on the desktop from the %s chat', async (variant) => {
    const off = { on: false, set: vi.fn() };
    render(<ModernChatBar variant={variant} sessionsOpen={false} onToggleSessions={vi.fn()} searchOpen={false}
      onToggleSearch={vi.fn()} avatar={off} avatarRight={off} everyone={null} compact={off}
      onVoice={vi.fn()} onPromptLog={vi.fn()} onSelfie={null} onDelete={null} />);
    await userEvent.click(screen.getByRole('button', { name: 'Mostra l’avatar sul desktop' }));
    expect(toggleDesktopPet).toHaveBeenCalledExactlyOnceWith(true);
    expect(useAppStore.getState()).toMatchObject({ activeCharacter: ruru, activeChatId: 'ruru-session' });
    expect(selectCharacter).not.toHaveBeenCalled();
  });

  it('opens the same existing chat from Companion without hiding the overlay', async () => {
    render(<DesktopPetTab />);
    await userEvent.click(screen.getByRole('button', { name: 'Apri chat' }));
    expect(useAppStore.getState()).toMatchObject({ activeTab: 'chat', activeCharacter: ruru, activeChatId: 'ruru-session' });
    expect(selectCharacter).not.toHaveBeenCalled();
    expect(toggleDesktopPet).not.toHaveBeenCalled();
  });

  it('keeps the active session when the pet matches, or opens the pet character if it differs', async () => {
    renderHook(() => useDesktopPetBridge());
    const route = vi.mocked(listen).mock.calls.find(([event]) => event === PET_OPEN_CHAT_EVENT)?.[1] as EventCallback<string>;
    expect(route).toBeDefined();
    await act(async () => { await route({ id: 1, event: PET_OPEN_CHAT_EVENT, payload: 'ruru' }); });
    expect(useAppStore.getState()).toMatchObject({ activeTab: 'chat', activeCharacter: ruru, activeChatId: 'ruru-session' });
    expect(selectCharacter).not.toHaveBeenCalled();

    useAppStore.setState({ activeTab: 'companion' });
    await act(async () => { await route({ id: 2, event: PET_OPEN_CHAT_EVENT, payload: 'mel' }); });
    expect(selectCharacter).toHaveBeenCalledExactlyOnceWith(mel);
    expect(useAppStore.getState()).toMatchObject({ activeTab: 'chat', activeCharacter: mel, activeChatId: 'mel-session' });
    expect(toggleDesktopPet).not.toHaveBeenCalled();
  });
});

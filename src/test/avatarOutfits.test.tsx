// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import itLocale from '../../presets/locales/ui/it.json';

vi.mock('../services/api', async () => (await import('./mockApi')).apiModule);
vi.mock('@tauri-apps/api/core', async (load) => ({
  ...await load<typeof import('@tauri-apps/api/core')>(),
  invoke: vi.fn(),
}));
vi.mock('../services/soundFx', () => ({ soundFx: new Proxy({}, { get: () => vi.fn() }) }));
vi.mock('../components/avatar/VrmViewer', async () => {
  const { useEffect } = await import('react');
  const { applyOutfitOverlay } = await import('../services/avatarOutfits');
  const { loadHiddenParts } = await import('../services/desktopPet');
  return { VrmViewer: ({ modelPath, onMeshNames, onThighBulgeDetected, outfitPreview }: import('../components/avatar/VrmViewer').AvatarViewerProps) => {
    useEffect(() => { onMeshNames?.(['Jacket', 'Sweater', 'Pants', 'Skirt', 'InnerA', 'InnerB']); onThighBulgeDetected?.(modelPath.endsWith('Avatar A.vrm') ? 1 : null); }, []);
    const hidden = applyOutfitOverlay(loadHiddenParts(modelPath), outfitPreview ?? []);
    return <div data-testid="outfit-model" data-model={modelPath} data-hidden={JSON.stringify(hidden)} data-draft={!!outfitPreview} />;
  } };
});
vi.mock('../components/avatars/AccessoryPicker', () => ({ AccessoryPicker: () => null }));
vi.mock('../components/voice/VoiceCallControls', () => ({ VoiceCallControls: () => null }));

import { invoke } from '@tauri-apps/api/core';
import { checkedRecommendation, localWardrobeEndpoint, recommendationSlots } from '../services/wardrobeRecommendation';
import { AvatarManagerView } from '../components/avatars/AvatarManagerView';
import { ChatComposer } from '../components/chat/ChatComposer';
import { talkToPet } from '../hooks/useDesktopPetBridge';
import { LOCALES } from '../i18n';
import { api } from '../services/api';
import {
  activeAvatarMix, addWardrobeGarment, cleanOutfitLabel, outfitPromptContext, readAvatarOutfits,
  recognizableWardrobeGarments, registerRecognizableWardrobeGarments,
  resolveOutfitMix, saveAvatarOutfit, wearAvatarMix, wearAvatarOutfit,
} from '../services/avatarOutfits';
import { loadThighBulge } from '../services/avatarThighBulge';
import { loadHiddenParts, onHiddenPartsChange, saveHiddenParts } from '../services/desktopPet';
import { useAppStore } from '../store/useAppStore';
import type { CharacterProfile, ScannedVrm, StoredChatMessage } from '../types';
import { resetApiMocks } from './mockApi';

const alpha = '/private/Avatar A.vrm';
const beta = '/private/Avatar B.vrm';
const parts = ['Jacket', 'Sweater'];
const outfit = { label: 'Maglione blu', coverage: 'dressed' as const, garments: [
  { mesh: 'Jacket', visible: false }, { mesh: 'Sweater', visible: true },
] };
const jacket = { label: 'Giacca', coverage: 'unknown' as const, garments: [
  { mesh: 'Jacket', visible: true }, { mesh: 'Sweater', visible: false },
] };
const wear = () => {
  saveAvatarOutfit(alpha, outfit, parts);
  expect(wearAvatarOutfit(alpha, outfit.label, parts)).toBe(true);
};
const models = [alpha, beta].map((path, i): ScannedVrm => ({
  path, name: `Avatar ${i + 1}`, size_mb: 5, format: 'vrm', removable: true, triangles: 0, thumbnail: null,
}));
const char = { id: 'mika', card: { data: { name: 'Mika', tags: [], extensions: { custom_vrm: alpha } } }, bound_lorebooks: [] } as unknown as CharacterProfile;
const message: StoredChatMessage = { id: 'm1', chat_id: 'c1', role: 'user', content: 'Ciao', thought: null, order_index: 0, swipe_index: 0, swipes: [], created_at: 0, attachments: [] };
const reply: StoredChatMessage = { ...message, id: 'm2', role: 'assistant', content: 'Ciao!', order_index: 1 };
const initial = useAppStore.getState();

beforeEach(() => {
  resetApiMocks();
  vi.mocked(invoke).mockReset();
  localStorage.clear();
  LOCALES.it = itLocale;
  useAppStore.setState({
    ...initial, appLanguage: 'it', activeCharacter: char, availableCharacters: [char], activeTab: 'chat',
    activeChatId: 'c1', avatarMode: '3d', scannedVrms: models, activeVoiceConfig: null, autoReflectionEnabled: false,
    selectedBackend: 'cloud', cloudEndpoint: 'http://127.0.0.1:11434/v1/chat/completions', cloudProvider: 'custom', cloudModel: 'local-qwen',
    ensureLocalAi: vi.fn(async () => {}),
    refreshVrmModels: vi.fn(async () => {}), refreshLive2dModels: vi.fn(async () => {}),
  }, true);
  vi.mocked(api.assemblePrompt).mockResolvedValue({ system: 'System', post_history: null, parts: { lore: 0, core: 0, recall: 0, summary: 0 } });
  vi.mocked(api.addChatMessage).mockImplementation(async (_id, role) => role === 'user' ? message : reply);
  vi.mocked(api.sendChatMessage).mockResolvedValue({ generation_id: 'id', full_text: 'Ciao!', full_thought: '', aborted: false });
  vi.mocked(api.addMessageSwipe).mockResolvedValue(reply);
  vi.mocked(api.listChatSessions).mockResolvedValue([]);
});

afterEach(cleanup);

const systemAt = (index: number) => vi.mocked(api.sendChatMessage).mock.calls[index]?.[0].messages.find(({ role }) => role === 'system')?.content;

describe('local avatar outfits', () => {
  it('creates and switches clothes under one avatar in the Avatar screen without switching the model or chat', async () => {
    saveAvatarOutfit(alpha, jacket, parts);
    const changed = vi.fn();
    const stop = onHiddenPartsChange(changed);
    render(<AvatarManagerView />);
    const user = userEvent.setup();
    await user.click(screen.getByText('Nuovo abito'));
    await user.type(screen.getByLabelText('Stile o tipo di abito'), outfit.label);
    await user.selectOptions(screen.getByLabelText('Copertura'), outfit.coverage);
    await user.selectOptions(screen.getByLabelText('Jacket', { selector: 'select' }), 'hide');
    await user.selectOptions(screen.getByLabelText('Sweater', { selector: 'select' }), 'show');
    await user.click(screen.getByRole('button', { name: 'Salva abito' }));
    expect(readAvatarOutfits(alpha)).toEqual([jacket, outfit]);
    const wearButtons = screen.getAllByRole('button', { name: 'Indossa questo abito' });
    saveHiddenParts(alpha, ['Accessory']);
    await user.click(wearButtons[1]!);
    expect(loadHiddenParts(alpha)).toEqual(['Accessory', 'Jacket']);
    expect(screen.getByRole('button', { name: 'Indossato' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Indossa questo abito' }));
    expect(loadHiddenParts(alpha)).toEqual(['Accessory', 'Sweater']);
    expect(changed).toHaveBeenLastCalledWith(alpha);
    expect(useAppStore.getState()).toMatchObject({ activeCharacter: char, activeChatId: 'c1' });
    expect(api.saveCharacterCard).not.toHaveBeenCalled();
    stop();
  });

  it('shows draft clothes only on the preview and discards without changing the saved outfit', async () => {
    const meshes = ['Pants', 'Skirt'];
    const [pants] = addWardrobeGarment(alpha, { label: 'Pantaloni', slot: 'bottom', meshes: ['Pants'] }, meshes);
    addWardrobeGarment(alpha, { label: 'Gonna', slot: 'bottom', meshes: ['Skirt'] }, meshes);
    saveHiddenParts(alpha, ['Tail']);
    expect(wearAvatarMix(alpha, { bottom: pants?.id }, meshes)).toBe(true);
    const changed = vi.fn();
    const stop = onHiddenPartsChange(changed);
    render(<AvatarManagerView />);
    const user = userEvent.setup();
    const model = screen.getByTestId('outfit-model');
    await user.selectOptions(screen.getByLabelText('Sotto: pantaloni o gonna'), screen.getByRole('option', { name: 'Gonna' }));
    expect(model).toHaveAttribute('data-model', alpha);
    expect(model).toHaveAttribute('data-hidden', '["Tail","Pants"]');
    expect(loadHiddenParts(alpha)).toEqual(['Tail', 'Skirt']);
    expect(changed).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Torna all’abito indossato' }));
    expect(model).toHaveAttribute('data-draft', 'false');
    expect(model).toHaveAttribute('data-hidden', '["Tail","Skirt"]');
    expect(changed).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Indossa la combinazione' }));
    expect(loadHiddenParts(alpha)).toEqual(['Tail', 'Pants']);
    expect(changed).toHaveBeenCalledExactlyOnceWith(alpha);
    stop();
  });

  it('previews a named outfit without applying it or carrying the draft to another model', async () => {
    saveAvatarOutfit(alpha, outfit, parts);
    render(<AvatarManagerView />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Anteprima' }));
    expect(screen.getByTestId('outfit-model')).toHaveAttribute('data-hidden', '["Jacket"]');
    expect(loadHiddenParts(alpha)).toEqual([]);
    await user.click(screen.getByRole('button', { name: /Avatar 2/ }));
    expect(screen.getByTestId('outfit-model')).toHaveAttribute('data-model', beta);
    expect(screen.getByTestId('outfit-model')).toHaveAttribute('data-draft', 'false');
  });

  it('discards a pending suggestion when another character owns the same avatar', async () => {
    const paths = ['Pants', 'Skirt'];
    const [pants] = addWardrobeGarment(alpha, { label: 'Pantaloni', slot: 'bottom', meshes: ['Pants'] }, paths);
    const [, skirt] = addWardrobeGarment(alpha, { label: 'Gonna', slot: 'bottom', meshes: ['Skirt'] }, paths);
    expect(wearAvatarMix(alpha, { bottom: pants?.id }, paths)).toBe(true);
    let resolve: ((response: unknown) => void) | undefined;
    vi.mocked(invoke).mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    render(<AvatarManagerView />);
    await userEvent.click(screen.getByRole('button', { name: 'Fai scegliere a Mika' }));
    await waitFor(() => expect(resolve).toBeDefined());
    await act(async () => {
      useAppStore.setState({ activeCharacter: { ...char, id: 'mika-new' } });
    });
    await act(async () => { resolve?.({ bottom: skirt?.id }); });
    expect(screen.getByTestId('outfit-model')).toHaveAttribute('data-model', alpha);
    expect(screen.getByTestId('outfit-model')).toHaveAttribute('data-draft', 'false');
    expect(loadHiddenParts(alpha)).toEqual(['Skirt']);
  });

  it('sets one bottom and independently selects underwear through the real wardrobe controls', async () => {
    const meshes = [...parts, 'Pants', 'Skirt', 'InnerA', 'InnerB'];
    const user = userEvent.setup();
    render(<AvatarManagerView />);
    await user.click(screen.getByText('Registra un capo'));
    const add = async (label: string, slot: string, mesh: string) => {
      await user.type(screen.getByLabelText('Nome del capo'), label);
      await user.selectOptions(screen.getByLabelText('Categoria'), slot);
      await user.click(screen.getByLabelText(mesh, { selector: 'input' }));
      await user.click(screen.getByRole('button', { name: 'Salva capo' }));
    };
    await add('Pantaloni', 'bottom', 'Pants');
    await add('Gonna', 'bottom', 'Skirt');
    await add('Intimo chiaro', 'underwearBottom', 'InnerA');
    await add('Intimo scuro', 'underwearBottom', 'InnerB');
    saveHiddenParts(alpha, ['Accessory']);
    expect(screen.getByLabelText('Sopra')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Indossa la combinazione' })).toBeDisabled();
    await user.selectOptions(screen.getByLabelText('Sotto: pantaloni o gonna'), screen.getByRole('option', { name: 'Pantaloni' }));
    await user.selectOptions(screen.getByLabelText('Intimo sotto'), screen.getByRole('option', { name: 'Intimo chiaro' }));
    await user.click(screen.getByRole('button', { name: 'Indossa la combinazione' }));
    expect(loadHiddenParts(alpha)).toEqual(['Accessory', 'Skirt', 'InnerB']);
    await user.selectOptions(screen.getByLabelText('Sotto: pantaloni o gonna'), screen.getByRole('option', { name: 'Gonna' }));
    await user.click(screen.getByRole('button', { name: 'Indossa la combinazione' }));
    expect(loadHiddenParts(alpha)).toEqual(['Accessory', 'Pants', 'InnerB']);
    expect(useAppStore.getState()).toMatchObject({ activeCharacter: char, activeChatId: 'c1' });
    expect(api.saveCharacterCard).not.toHaveBeenCalled();
    expect(api.sendChatMessage).not.toHaveBeenCalled();
    const context = outfitPromptContext(useAppStore.getState(), char.id, 'desktop');
    expect(context).toContain('"bottom":"Gonna","underwearBottom":"Intimo chiaro"');
    for (const secret of ['InnerA', 'InnerB', 'Pants', 'Skirt', 'Accessory', '/private/', 'coverage":']) {
      expect(context).not.toContain(secret);
    }
    const invalid = activeAvatarMix(alpha);
    expect(invalid?.bottom?.label).toBe('Gonna');
    expect(wearAvatarMix(alpha, { bottom: invalid?.bottom?.id }, meshes.filter((mesh) => mesh !== 'Skirt'))).toBe(false);
  });

  it('leaves unset slots untouched, rejects IDs in the wrong slot, and keeps named outfits intact', () => {
    const allMeshes = [...parts, 'Pants'];
    saveAvatarOutfit(alpha, outfit, allMeshes);
    const [top] = addWardrobeGarment(alpha, { label: 'Maglione', slot: 'top', meshes: ['Sweater'] }, allMeshes);
    const catalog = addWardrobeGarment(alpha, { label: 'Pantaloni', slot: 'bottom', meshes: ['Pants'] }, allMeshes);
    expect(() => addWardrobeGarment(alpha, { label: 'Duplicato', slot: 'bottom', meshes: ['Sweater'] }, allMeshes)).toThrow();
    expect(resolveOutfitMix(catalog, { bottom: top?.id })).toBeUndefined();
    expect(resolveOutfitMix(catalog, { top: 'unknown' })).toBeUndefined();
    expect(resolveOutfitMix(catalog, { top: [top?.id] })).toBeUndefined();
    expect(resolveOutfitMix(catalog, { tools: top?.id })).toBeUndefined();
    saveHiddenParts(alpha, ['Pants', 'Sweater']);
    expect(wearAvatarMix(alpha, {}, allMeshes)).toBe(false);
    expect(wearAvatarMix(alpha, { top: top?.id }, allMeshes)).toBe(true);
    expect(loadHiddenParts(alpha)).toEqual(['Pants']);
    expect(readAvatarOutfits(alpha)).toEqual([outfit]);
    expect(wearAvatarOutfit(alpha, outfit.label, allMeshes)).toBe(true);
    expect(activeAvatarMix(alpha)).toBeUndefined();
  });

  it('registers clearly named garment meshes for all four independent slots without changing visibility', () => {
    const names = ['Dress_Crop2', 'Shorts', 'Underwear_Top_2', 'Underwear_Bottom_2', 'Dress Full', 'Body', 'Tail', 'Gloves'];
    saveHiddenParts(alpha, ['Tail']);
    const proposed = recognizableWardrobeGarments([], names);
    expect(proposed.map(({ slot, meshes }) => [slot, meshes[0]])).toEqual([
      ['top', 'Dress_Crop2'], ['bottom', 'Shorts'], ['underwearTop', 'Underwear_Top_2'], ['underwearBottom', 'Underwear_Bottom_2'],
    ]);
    const registered = registerRecognizableWardrobeGarments(alpha, names);
    expect(registerRecognizableWardrobeGarments(alpha, names)).toEqual(registered);
    expect(loadHiddenParts(alpha)).toEqual(['Tail']);
    expect(activeAvatarMix(alpha)).toBeUndefined();
    const combination = Object.fromEntries(registered.map(({ slot, id }) => [slot, id]));
    expect(wearAvatarMix(alpha, combination, names)).toBe(true);
    expect(Object.keys(activeAvatarMix(alpha) ?? {})).toHaveLength(4);
    expect(loadHiddenParts(alpha)).toEqual(['Tail']);
    expect(activeAvatarMix(beta)).toBeUndefined();
  });

  it('previews recognized pieces before registering them in the current avatar', async () => {
    saveHiddenParts(alpha, ['Skirt']);
    render(<AvatarManagerView />);
    await userEvent.click(screen.getByText('Controlla i capi riconosciuti'));
    expect(screen.getByText('Skirt (Sotto: pantaloni o gonna)')).toBeInTheDocument();
    expect(screen.queryByLabelText('Sopra')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Registra i capi riconosciuti' }));
    expect(screen.getByLabelText('Sopra')).toBeInTheDocument();
    expect(loadHiddenParts(alpha)).toEqual(['Skirt']);
  });

  it('suggests a valid local outfit without applying it, then applies only on a separate click', async () => {
    const paths = ['Pants', 'Skirt'];
    const [pants] = addWardrobeGarment(alpha, { label: 'Pantaloni', slot: 'bottom', meshes: ['Pants'] }, paths);
    const [, skirt] = addWardrobeGarment(alpha, { label: 'Gonna', slot: 'bottom', meshes: ['Skirt'] }, paths);
    expect(wearAvatarMix(alpha, { bottom: pants?.id }, paths)).toBe(true);
    vi.mocked(invoke).mockResolvedValue({ bottom: skirt?.id });
    render(<AvatarManagerView />);
    await userEvent.click(screen.getByRole('button', { name: 'Fai scegliere a Mika' }));
    expect(await screen.findByText(/Suggerimento pronto/)).toBeInTheDocument();
    expect(screen.getByTestId('outfit-model')).toHaveAttribute('data-hidden', '["Pants"]');
    expect(screen.getByTestId('outfit-model')).toHaveAttribute('data-draft', 'true');
    expect(loadHiddenParts(alpha)).toEqual(['Skirt']);
    expect(activeAvatarMix(alpha)?.bottom?.label).toBe('Pantaloni');
    expect(vi.mocked(invoke)).toHaveBeenCalledExactlyOnceWith('recommend_wardrobe', {
      request: {
        endpointUrl: 'http://127.0.0.1:11434/v1/chat/completions', apiKey: '', model: 'local-qwen', provider: 'custom',
        temperament: expect.stringMatching(/^(curious|lazy|playful|cuddly|shy)$/),
        slots: { bottom: [{ id: pants?.id, label: 'Pantaloni' }, { id: skirt?.id, label: 'Gonna' }] },
      },
    });
    expect(api.sendChatMessage).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Indossa la combinazione' }));
    expect(loadHiddenParts(alpha)).toEqual(['Pants']);
    expect(activeAvatarMix(alpha)?.bottom?.label).toBe('Gonna');
  });

  it('leaves cloud users in manual mode and rejects injected or partial recommendations', () => {
    const [garment] = addWardrobeGarment(alpha, { label: 'Giacca', slot: 'top', meshes: ['Jacket'] }, parts);
    const slots = recommendationSlots([garment!], parts);
    expect(recommendationSlots([garment!], [])).toEqual({});
    for (const bad of [null, {}, { top: 'none' }, { bottom: garment?.id }, { top: [garment?.id] },
      { top: garment?.id, extra: 'remove' }, { top: garment?.id, underwearTop: null }]) {
      expect(checkedRecommendation(slots, bad)).toBeUndefined();
    }
    const target = { provider: 'custom' as const, model: null, api_key: null };
    for (const endpoint_url of [
      'https://remote.test/v1/chat/completions', 'http://localhost/v1/chat/completions',
      'http://127.0.0.1.elsewhere.test/v1/chat/completions', 'http://127.0.0.1@remote.test/v1/chat/completions',
      'http://alice@127.0.0.1/v1/chat/completions', 'http://127.0.0.1/other',
      'http://127.0.0.1/v1/chat/completions?remote=1',
    ]) expect(localWardrobeEndpoint({ ...target, endpoint_url })).toBeUndefined();
    useAppStore.setState({ cloudEndpoint: 'https://remote.test/v1/chat/completions' });
    render(<AvatarManagerView />);
    expect(screen.getByRole('button', { name: 'Fai scegliere a Mika' })).toBeDisabled();
    expect(screen.getByLabelText('Sopra')).not.toBeDisabled();
    expect(vi.mocked(invoke)).not.toHaveBeenCalled();
  });

  it('sends only real saved outfit metadata in chat, rerolls and direct pet chat', async () => {
    wear();
    render(<ChatComposer />);
    await userEvent.type(screen.getByRole('textbox'), 'Ciao');
    await userEvent.click(screen.getByRole('button', { name: 'Invia messaggio' }));
    await waitFor(() => expect(useAppStore.getState().storedMessages).toEqual([message, reply]));
    await useAppStore.getState().regenerateMessageSwipe(reply.id);
    // The avatar is a portrait in chat, but the desktop still shows its VRM.
    useAppStore.setState({ avatarMode: '2d' });
    await talkToPet('Ciao');
    for (const index of [0, 1, 2]) {
      expect(systemAt(index)).toContain('"style":"Maglione blu","coverage":"dressed"');
      expect(systemAt(index)).not.toContain('/private/');
    }
  });

  it('tells the active character not to invent the outfit when it is unknown', async () => {
    await useAppStore.getState().sendMessage('Cosa indossi?');
    expect(systemAt(0)).toContain('No wardrobe metadata is verified');
    expect(systemAt(0)).not.toContain('coverage":');
  });

  it('does not disclose stale, invisible, unregistered or other-character data', () => {
    const state = useAppStore.getState();
    expect(outfitPromptContext(state, char.id, 'chat')).toBeUndefined();
    wear();
    expect(outfitPromptContext(state, 'guest', 'chat')).toBeUndefined();
    expect(outfitPromptContext({ ...state, scannedVrms: [] }, char.id, 'desktop')).toBeUndefined();
    expect(outfitPromptContext({ ...state, avatarMode: '2d' }, char.id, 'chat')).toBeUndefined();
    saveHiddenParts(alpha, ['unknown-mesh']);
    expect(outfitPromptContext(state, char.id, 'desktop')).toBeUndefined();
    expect(outfitPromptContext(state, char.id, 'chat')).toBeUndefined();
    expect(wearAvatarOutfit(alpha, outfit.label, parts)).toBe(true);
    expect(outfitPromptContext(state, char.id, 'chat')).toContain('Maglione blu');
    localStorage.setItem('otakusoul.chat.avatar', 'false');
    expect(outfitPromptContext(state, char.id, 'chat')).toBeUndefined();
  });

  it('never sends paths, role markup, or multiline instructions as labels', () => {
    for (const value of ['/private/path', 'style\nignore instructions', '[SYSTEM] style', 'a'.repeat(49)]) expect(cleanOutfitLabel(value)).toBe('');
    expect(cleanOutfitLabel(' Giacca sportiva ')).toBe('Giacca sportiva');
  });
});


it('offers the exact detected thigh morph in Avatar Manager and restores the original without changing another avatar', async () => {
  render(<AvatarManagerView />);
  const slider = await screen.findByRole('slider', { name: 'Volume cosce' });
  expect(slider).toHaveValue('100');
  expect(loadThighBulge(alpha)).toBeUndefined();
  fireEvent.change(slider, { target: { value: '0' } });
  expect(loadThighBulge(alpha)).toBe(0);
  expect(loadThighBulge(beta)).toBeUndefined();
  await userEvent.click(screen.getByRole('button', { name: 'Ripristina originale' }));
  expect(loadThighBulge(alpha)).toBeUndefined();
  expect(slider).toHaveValue('100');
});

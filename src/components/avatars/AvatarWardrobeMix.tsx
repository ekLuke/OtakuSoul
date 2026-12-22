import { useEffect, useId, useRef, useState } from 'react';
import { useAppStore, useStoreFields } from '../../store/useAppStore';
import { llmTarget } from '../../store/helpers';
import { petCharacter } from '../companion/pet/petCard';
import { leaning } from '../companion/pet/petTemperament';
import { localWardrobeEndpoint, recommendationSlots, recommendWardrobe } from '../../services/wardrobeRecommendation';
import { useTranslation, type TranslationKey } from '../../i18n';
import {
  activeAvatarMix, addWardrobeGarment, cleanOutfitLabel, GARMENT_SLOTS, readWardrobeGarments, wearAvatarMix,
  outfitMixVisibility, recognizableWardrobeGarments, registerRecognizableWardrobeGarments, type GarmentSlot, type OutfitMix, type OutfitVisibility,
} from '../../services/avatarOutfits';
import { toast } from '../ui/feedback';

const SLOT_LABELS: Record<GarmentSlot, TranslationKey> = {
  top: 'outfit.mix.top',
  bottom: 'outfit.mix.bottom',
  underwearTop: 'outfit.mix.underwearTop',
  underwearBottom: 'outfit.mix.underwearBottom',
};

export function AvatarWardrobeMix({ path, meshes, onPreview }: {
  path: string; meshes: string[]; onPreview: (visibility?: OutfitVisibility) => void;
}) {
  const { t } = useTranslation();
  const character = useAppStore((state) => state.activeCharacter);
  const modelState = useStoreFields('selectedBackend', 'cloudEndpoint', 'cloudApiKey', 'cloudModel', 'cloudProvider', 'serverConfig');
  const target = llmTarget(modelState);
  const generating = useAppStore((state) => state.isGenerating);
  const [requestPending, setRequestPending] = useState(false);
  const [hasSuggestion, setHasSuggestion] = useState(false);
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const id = useId();
  const [catalog, setCatalog] = useState(() => readWardrobeGarments(path));
  const [selection, setSelection] = useState<OutfitMix>(() => Object.fromEntries(
    Object.entries(activeAvatarMix(path) ?? {}).map(([slot, item]) => [slot, item.id]),
  ));
  const [slot, setSlot] = useState<GarmentSlot>('top');
  const [label, setLabel] = useState('');
  const [chosenMeshes, setChosenMeshes] = useState<string[]>([]);
  const unassigned = meshes.filter((mesh) => !catalog.some((item) => item.meshes.includes(mesh)));

  const recognized = recognizableWardrobeGarments(catalog, meshes);
  const endpoint = localWardrobeEndpoint(target);
  const slots = recommendationSlots(catalog, meshes);
  const ask = async () => {
    if (!character || !endpoint || !Object.keys(slots).length || busy.current) return;
    busy.current = true;
    setRequestPending(true);
    setHasSuggestion(false);
    try {
      await useAppStore.getState().ensureLocalAi();
      const matchesRequest = () => {
        const state = useAppStore.getState();
        const currentTarget = llmTarget(state);
        return mounted.current && state.activeCharacter?.id === character.id && !state.isGenerating
          && localWardrobeEndpoint(currentTarget) === endpoint
          && currentTarget.provider === target.provider && currentTarget.model === target.model
          && currentTarget.api_key === target.api_key;
      };
      if (!matchesRequest()) return;
      const [temperament] = leaning(petCharacter(character.id, character.card.data).nature);
      const recommendation = await recommendWardrobe(target, slots, temperament);
      if (!recommendation) throw new Error('Invalid recommendation');
      if (!matchesRequest()) return;
      // This only populates the form. Wear still requires a separate click.
      setSelection(recommendation);
      onPreview(outfitMixVisibility(catalog, recommendation, meshes));
      setHasSuggestion(true);
    } catch {
      if (mounted.current) toast.error(t('outfit.mix.suggestFailed'));
    } finally {
      busy.current = false;
      if (mounted.current) setRequestPending(false);
    }
  };

  return (
    <section className="space-y-2 border-t border-slate-800 pt-3" aria-labelledby={id}>
      <h4 id={id} className="text-sm font-semibold text-slate-200">{t('outfit.mix.title')}</h4>
      <p className="text-xs text-slate-400">{t('outfit.mix.hint')}</p>
      {catalog.length > 0 && (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            {GARMENT_SLOTS.map((category) => {
              const available = catalog.filter((garment) => garment.slot === category);
              return (
                <label key={category} className="text-xs text-slate-300">
                  {t(SLOT_LABELS[category])}
                  <select
                    className="mt-1 block w-full min-w-0 rounded border border-slate-700 bg-app px-2 py-1.5 text-sm disabled:opacity-40"
                    value={selection[category] ?? ''}
                    disabled={!available.length || requestPending}
                    onChange={(event) => {
                      const next = { ...selection };
                      if (event.target.value) next[category] = event.target.value;
                      else delete next[category];
                      setSelection(next);
                      onPreview(outfitMixVisibility(catalog, next, meshes));
                      setHasSuggestion(false);
                    }}
                  >
                    <option value="">{t(available.length ? 'outfit.unmanaged' : 'outfit.mix.empty')}</option>
                    {available.map((garment) => <option key={garment.id} value={garment.id}>{garment.label}</option>)}
                  </select>
                </label>
              );
            })}
          </div>
          <button
            type="button"
            disabled={requestPending || !meshes.length || !Object.keys(selection).length}
            className="rounded bg-accent-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-600 disabled:opacity-40"
            onClick={() => {
              try {
                if (wearAvatarMix(path, selection, meshes)) {
                  setHasSuggestion(false);
                  onPreview();
                  return;
                }
              } catch { /* Report the same failure if local storage is unavailable. */ }
              toast.error(t('outfit.wearFailed'));
            }}
          >
            {t('outfit.mix.wear')}
          </button>
          {character && (
            <button
              type="button"
              disabled={requestPending || generating || !endpoint || !Object.keys(slots).length}
              className="ms-2 rounded border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-40"
              onClick={() => void ask()}
            >
              {requestPending ? t('outfit.mix.suggesting') : t('outfit.mix.suggest', { name: character.card.data.name })}
            </button>
          )}
          {!endpoint && <p className="text-xs text-slate-400">{t('outfit.mix.localOnly')}</p>}
          {hasSuggestion && <p role="status" className="text-xs text-accent-200">{t('outfit.mix.review')}</p>}
        </>
      )}
      {recognized.length > 0 && (
        <details>
          <summary className="cursor-pointer text-xs font-semibold text-accent-200">{t('outfit.mix.recognized')}</summary>
          <ul className="my-2 space-y-1 text-xs text-slate-400">
            {recognized.map((entry) => (
              <li key={entry.meshes[0]}>{entry.label} ({t(SLOT_LABELS[entry.slot])})</li>
            ))}
          </ul>
          <button
            type="button"
            disabled={requestPending}
            className="rounded border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-40"
            onClick={() => {
              try {
                setCatalog(registerRecognizableWardrobeGarments(path, meshes));
                setChosenMeshes([]);
              } catch {
                toast.error(t('outfit.saveFailed'));
              }
            }}
          >
            {t('outfit.mix.registerRecognized')}
          </button>
        </details>
      )}
      <details>
        <summary className="cursor-pointer text-xs font-semibold text-accent-200">{t('outfit.mix.add')}</summary>
        <form
          className="mt-2 space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            try {
              setCatalog(addWardrobeGarment(path, { label, slot, meshes: chosenMeshes }, meshes));
              setLabel('');
              setChosenMeshes([]);
            } catch {
              toast.error(t('outfit.saveFailed'));
            }
          }}
        >
          <div className="flex flex-wrap gap-2">
            <label className="min-w-0 flex-1 text-xs text-slate-300">
              {t('outfit.mix.name')}
              <input
                className="mt-1 w-full rounded border border-slate-700 bg-app px-2 py-1.5 text-sm"
                maxLength={48}
                value={label}
                onChange={(event) => setLabel(event.target.value)}
              />
            </label>
            <label className="text-xs text-slate-300">
              {t('outfit.mix.slot')}
              <select
                className="mt-1 block rounded border border-slate-700 bg-app px-2 py-1.5 text-sm"
                value={slot}
                onChange={(event) => setSlot(event.target.value as GarmentSlot)}
              >
                {GARMENT_SLOTS.map((category) => <option key={category} value={category}>{t(SLOT_LABELS[category])}</option>)}
              </select>
            </label>
          </div>
          <fieldset>
            <legend className="text-xs text-slate-300">{t('outfit.parts')}</legend>
            <div className="max-h-48 space-y-1 overflow-y-auto">
              {unassigned.map((mesh) => (
                <label key={mesh} className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={chosenMeshes.includes(mesh)}
                    onChange={(event) => setChosenMeshes(event.target.checked ? [...chosenMeshes, mesh] : chosenMeshes.filter((part) => part !== mesh))}
                  />
                  <span className="min-w-0 truncate" title={mesh}>{mesh}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <button type="submit" disabled={requestPending || !cleanOutfitLabel(label) || !chosenMeshes.length} className="rounded border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-40">
            {t('outfit.mix.save')}
          </button>
        </form>
      </details>
    </section>
  );
}

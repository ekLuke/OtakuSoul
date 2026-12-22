import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation, type TranslationKey } from '../../i18n';
import {
  activeAvatarMix, activeAvatarOutfit, cleanOutfitLabel, OUTFIT_COVERAGE, readAvatarOutfits, saveAvatarOutfit, wearAvatarOutfit,
  type AvatarOutfit, type OutfitCoverage, type OutfitVisibility,
} from '../../services/avatarOutfits';
import { loadHiddenParts, onHiddenPartsChange } from '../../services/desktopPet';
import { toast } from '../ui/feedback';
import { AvatarWardrobeMix } from './AvatarWardrobeMix';

const coverageLabel: Record<OutfitCoverage, TranslationKey> = {
  unknown: 'outfit.unknown',
  dressed: 'outfit.dressed',
  partly_dressed: 'outfit.partlyDressed',
  undressed: 'outfit.undressed',
};

export function AvatarOutfitEditor({ path, meshes, onPreview }: {
  path: string; meshes: string[]; onPreview: (visibility?: OutfitVisibility) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const editor = useRef<HTMLDetailsElement>(null);
  const [outfits, setOutfits] = useState(() => readAvatarOutfits(path));
  const [active, setActive] = useState(() => activeAvatarOutfit(path)?.label);
  const [mixActive, setMixActive] = useState(() => !!activeAvatarMix(path));
  const [draft, setDraft] = useState<AvatarOutfit>({ label: '', coverage: 'unknown', garments: [] });
  const cleanLabel = cleanOutfitLabel(draft.label);
  const invalid = !!draft.label.trim() && !cleanLabel;

  useEffect(() => onHiddenPartsChange((model) => {
    if (!model || model === path) {
      setActive(activeAvatarOutfit(path)?.label);
      setMixActive(!!activeAvatarMix(path));
    }
  }), [path]);

  return (
    <section className="space-y-3 rounded-lg border border-slate-800 p-3" aria-labelledby={id}>
      <h3 id={id} className="text-sm font-semibold text-slate-200">{t('outfit.title')}</h3>
      <p className="text-xs text-slate-400">{t('outfit.hint')}</p>
      {meshes.length === 0 && <p className="text-xs text-slate-400">{t('outfit.noParts')}</p>}
      {outfits.length > 0 && (
        <ul className="space-y-1">
          {outfits.map((outfit) => (
            <li key={outfit.label} className="flex items-center gap-2 rounded border border-slate-800 p-1.5">
              <span className="min-w-0 flex-1 truncate text-sm">{outfit.label}</span>
              <button type="button" className="text-xs text-accent-300 underline" onClick={() => {
                setDraft(outfit);
                if (editor.current) editor.current.open = true;
              }}>
                {t('outfit.edit')}
              </button>
              <button type="button" className="text-xs text-accent-300 underline"
                disabled={!outfit.garments.every(({ mesh }) => meshes.includes(mesh))}
                onClick={() => onPreview(outfit.garments)}>
                {t('outfit.preview')}
              </button>
              <button
                type="button"
                aria-pressed={active === outfit.label}
                className="rounded bg-accent-700 px-2 py-1 text-xs text-white hover:bg-accent-600 disabled:opacity-40"
                disabled={!meshes.length}
                onClick={() => {
                  try {
                    if (wearAvatarOutfit(path, outfit.label, meshes)) {
                      setActive(outfit.label);
                      onPreview();
                      return;
                    }
                  } catch { /* the generic error is also shown when storage is not available */ }
                  toast.error(t('outfit.wearFailed'));
                }}
              >
                {t(active === outfit.label ? 'outfit.wearing' : 'outfit.wear')}
              </button>
            </li>
          ))}
        </ul>
      )}
      <details ref={editor}>
        <summary className="cursor-pointer text-xs font-semibold text-accent-200">{t('outfit.create')}</summary>
        <form
          className="mt-2 space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!cleanLabel || !draft.garments.length) return;
            try {
              setOutfits(saveAvatarOutfit(path, draft, meshes));
              setActive(activeAvatarOutfit(path)?.label);
              setDraft({ label: '', coverage: 'unknown', garments: [] });
            } catch {
              toast.error(t('outfit.saveFailed'));
            }
          }}
        >
          <div className="flex flex-wrap gap-2">
            <label className="min-w-0 flex-1 text-xs text-slate-300">
              {t('outfit.style')}
              <input
                className="mt-1 w-full rounded border border-slate-700 bg-app px-2 py-1.5 text-sm"
                value={draft.label}
                maxLength={48}
                onChange={(event) => setDraft({ ...draft, label: event.target.value })}
                aria-invalid={invalid}
              />
            </label>
            <label className="text-xs text-slate-300">
              {t('outfit.coverage')}
              <select
                className="mt-1 block rounded border border-slate-700 bg-app px-2 py-1.5 text-sm"
                value={draft.coverage}
                onChange={(event) => setDraft({ ...draft, coverage: event.target.value as OutfitCoverage })}
              >
                {OUTFIT_COVERAGE.map((choice) => <option key={choice} value={choice}>{t(coverageLabel[choice])}</option>)}
              </select>
            </label>
          </div>
          {invalid && <p className="text-xs text-amber-300">{t('outfit.invalid')}</p>}
          <fieldset>
            <legend className="text-xs font-medium text-slate-300">{t('outfit.parts')}</legend>
            <div className="max-h-56 space-y-1 overflow-y-auto">
              {meshes.map((mesh) => {
                const garment = draft.garments.find((entry) => entry.mesh === mesh);
                return (
                  <label key={mesh} className="flex items-center justify-between gap-2 text-xs">
                    <span className="min-w-0 truncate" title={mesh}>{mesh}</span>
                    <select
                      className="rounded border border-slate-700 bg-app p-1"
                      value={garment ? (garment.visible ? 'show' : 'hide') : ''}
                      onChange={(event) => {
                        const value = event.target.value;
                        const remaining = draft.garments.filter((entry) => entry.mesh !== mesh);
                        setDraft({
                          ...draft,
                          garments: value ? [...remaining, { mesh, visible: value === 'show' }] : remaining,
                        });
                      }}
                    >
                      <option value="">{t('outfit.unmanaged')}</option>
                      <option value="show">{t('outfit.showPart')}</option>
                      <option value="hide">{t('outfit.hidePart')}</option>
                    </select>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <button type="submit" disabled={!cleanLabel || !draft.garments.length} className="rounded border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-40">
            {t('outfit.save')}
          </button>
        </form>
      </details>
      <AvatarWardrobeMix path={path} meshes={meshes} onPreview={onPreview} />
      {!active && !mixActive && loadHiddenParts(path).length > 0 && <p className="text-xs text-slate-400">{t('outfit.noPreset')}</p>}
    </section>
  );
}

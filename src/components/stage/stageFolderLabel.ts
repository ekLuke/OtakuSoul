import type { TranslationKey } from '../../i18n';

/** Built-in folder IDs stay unchanged in storage and API calls. Only their display labels are localized. */
export function stageFolderLabel(folder: string, t: (key: TranslationKey) => string): string {
  switch (folder) {
    case 'Alle': return t('lobby.folderAll');
    case 'Eigene Szenen': return t('lobby.folderCustom');
    case 'Starter-Geschichten': return t('gallery.collectionStarter');
    case 'Die Gruft der vergessenen Schatten': return t('gallery.collectionCrypt');
    default: return folder;
  }
}

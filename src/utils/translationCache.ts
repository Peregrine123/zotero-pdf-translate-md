interface TranslationCacheTask {
  type: string;
  raw: string;
  service: string;
  langfrom?: string;
  langto?: string;
  itemId?: number;
  status: string;
  cacheContextFree?: boolean;
  cacheProviderRevision?: number;
}

export function canReuseTranslation(
  candidate: TranslationCacheTask,
  current: TranslationCacheTask,
  attachPaperContext: boolean,
): boolean {
  // Context can change even if the item ID doesn't (e.g. its abstract is edited).
  return (
    !attachPaperContext &&
    candidate !== current &&
    candidate.status === "success" &&
    candidate.cacheContextFree === true &&
    candidate.raw === current.raw &&
    candidate.type === current.type &&
    candidate.service === current.service &&
    candidate.cacheProviderRevision === current.cacheProviderRevision &&
    candidate.itemId === current.itemId &&
    !!current.langfrom &&
    !!current.langto &&
    candidate.langfrom === current.langfrom &&
    candidate.langto === current.langto
  );
}

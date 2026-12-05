function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n?/g, "\n");
}

/** Keep PDF line structure and distinguish compatibility glyphs like x² and x₂. */
export function prepareTranslationSource(text: string): string {
  // eslint-disable-next-line no-control-regex
  return normalizeLineEndings(text).replace(
    /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/gu,
    " ",
  );
}

/** Compact extra blank lines without flattening Markdown in rich-preview mode. */
export function normalizeTranslationWhitespace(
  text: string,
  richPreview: boolean,
): string {
  const normalized = normalizeLineEndings(text).replace(/^\n+/, "");
  return richPreview
    ? normalized.replace(/\n(?:[ \t]*\n){2,}/g, "\n\n")
    : normalized.replace(/\n+/g, " ");
}

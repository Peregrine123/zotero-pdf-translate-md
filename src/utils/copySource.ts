interface SourceField {
  readonly value: string;
}

interface PlainTextClipboard {
  addText(text: string, flavor: "text/plain"): PlainTextClipboard;
  copy(): void;
}

/** Copy the current editor source, never the rendered preview or cached task. */
export function copyTranslationSource(
  field: SourceField | null,
  Clipboard: new () => PlainTextClipboard,
): boolean {
  const text = field?.value;
  if (!text?.trim()) return false;
  new Clipboard().addText(text, "text/plain").copy();
  return true;
}

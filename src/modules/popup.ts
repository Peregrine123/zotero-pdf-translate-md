import { SVGIcon } from "../utils/config";
import { config } from "../../package.json";
import { getString } from "../utils/locale";
import { getPref, setPref } from "../utils/prefs";
import { copyTranslationSource } from "../utils/copySource";
import { PreviewEditState } from "../utils/previewEditState";
import { addTranslateTask, getLastTranslateTask } from "../utils/task";
import { slice } from "../utils/str";
import { updateMarkdownPreview } from "../utils/markdownPreviewStyle";

const popupEdits = new WeakMap<HTMLTextAreaElement, PreviewEditState>();

function popupEditState(textarea: HTMLTextAreaElement): PreviewEditState {
  let state = popupEdits.get(textarea);
  if (!state) {
    state = new PreviewEditState();
    popupEdits.set(textarea, state);
  }
  return state;
}

function ensurePopupPreviewStyles(doc: Document): void {
  const head = doc.head || doc.documentElement;
  if (!head) return;

  const ensureLink = (id: string, href: string) => {
    if (doc.getElementById(id)) return;
    const link = doc.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href = href;
    head.appendChild(link);
  };

  ensureLink(
    `${config.addonRef}-markdown-preview-css`,
    `chrome://${config.addonRef}/content/styles/markdownPreview.css`,
  );
}

function hidePopupPreview(textarea: HTMLTextAreaElement, preview: HTMLElement) {
  preview.style.display = "none";
  textarea.style.removeProperty("visibility");
}

function showPopupPreview(
  popup: HTMLElement,
  textarea: HTMLTextAreaElement,
  preview: HTMLElement,
) {
  const doc = popup.ownerDocument;
  ensurePopupPreviewStyles(doc);

  // Ensure the popup is a positioning context for our absolute overlay.
  const win = doc.defaultView;
  if (win?.getComputedStyle(popup)?.position === "static") {
    popup.style.position = "relative";
  }

  updateMarkdownPreview(textarea, preview, textarea.value);

  // Position overlay to match the textarea box.
  const popupRect = popup.getBoundingClientRect();
  const rect = textarea.getBoundingClientRect();
  preview.style.position = "absolute";
  preview.style.top = `${rect.top - popupRect.top}px`;
  preview.style.left = `${rect.left - popupRect.left}px`;
  preview.style.width = `${rect.width}px`;
  preview.style.height = `${rect.height}px`;

  preview.style.display = "block";
  textarea.style.visibility = "hidden";
}

function syncPopupPreview(
  popup: HTMLElement,
  textarea: HTMLTextAreaElement,
  preview: HTMLElement | null,
) {
  if (!preview) return;

  const enabled = (getPref("enableMathRendering") as boolean) === true;
  const hasText = !!textarea.value?.trim();
  const isEditing = textarea.ownerDocument.activeElement === textarea;

  if (!enabled || !hasText || textarea.hidden || isEditing) {
    hidePopupPreview(textarea, preview);
    return;
  }
  showPopupPreview(popup, textarea, preview);
}

export function updateReaderPopup() {
  const popup = addon.data.popup.currentPopup;
  if (!popup) {
    return;
  }
  const enablePopup = getPref("enablePopup");
  const hidePopupTextarea = getPref("enableHidePopupTextarea") as boolean;
  Array.from(popup.querySelectorAll(`.${config.addonRef}-readerpopup`)).forEach(
    (elem) => ((elem as HTMLElement).hidden = !enablePopup),
  );

  const idPrefix = popup?.getAttribute(`${config.addonRef}-prefix`);
  const makeId = (type: string) => `${idPrefix}-${type}`;
  const audiobox = popup?.querySelector(
    `#${makeId("audiobox")}`,
  ) as HTMLDivElement;
  const translateButton = popup?.querySelector(
    `#${makeId("translate")}`,
  ) as HTMLDivElement;
  const textarea = popup?.querySelector(
    `#${makeId("text")}`,
  ) as HTMLTextAreaElement;
  const preview = popup?.querySelector(
    `#${makeId("preview")}`,
  ) as HTMLDivElement | null;
  const copyButton = popup.querySelector<HTMLButtonElement>(
    `#${makeId("copy-translation")}`,
  );
  const addToNoteButton = popup?.querySelector(
    `#${makeId("addtonote")}`,
  ) as HTMLDivElement;

  const updateHidden = (elem: HTMLElement, hidden: boolean) => {
    if (hidden) {
      elem.style.display = "none";
    } else {
      elem.style.removeProperty("display");
    }
  };

  if (!enablePopup) {
    updateHidden(audiobox, true);
    updateHidden(translateButton, true);
    updateHidden(textarea, true);
    if (preview) updateHidden(preview, true);
    if (copyButton) updateHidden(copyButton, true);
    updateHidden(addToNoteButton, true);
    return;
  }
  const task = getLastTranslateTask({ type: "text" });
  if (!task) {
    if (copyButton) updateHidden(copyButton, true);
    return;
  }
  popup.setAttribute("translate-task-id", task.id);

  if (task.audio.length > 0 && getPref("showPlayBtn")) {
    audiobox.innerHTML = "";
    updateHidden(audiobox, false);
    ztoolkit.UI.appendElement(
      {
        tag: "fragment",
        children: task.audio.map((audioData) => ({
          tag: "button",
          namespace: "html",
          classList: ["toolbar-button", "wide-button"],
          attributes: {
            tabindex: "-1",
            title: audioData.text,
          },
          properties: {
            innerHTML: `🔊 ${audioData.text}`,
            onclick: () => {
              new (ztoolkit.getGlobal("Audio"))(audioData.url).play();
            },
          },
          styles: { whiteSpace: "nowrap", flexGrow: "1" },
        })),
      },
      audiobox,
    );
  }

  if (task.audio.length > 0 && getPref("showPlayBtn") && getPref("autoPlay")) {
    const firstAudio = task.audio[0];
    const audio = new (ztoolkit.getGlobal("Audio"))(firstAudio.url);
    audio.play();
  }

  const hideTranslateButton = task.status !== "waiting";
  updateHidden(translateButton, hideTranslateButton);

  const isEditing = textarea.ownerDocument.activeElement === textarea;
  textarea.hidden = hidePopupTextarea || !hideTranslateButton;
  const latestText = task.result || task.raw;
  if (isEditing) popupEditState(textarea).update(latestText);
  else textarea.value = latestText;
  if (copyButton) {
    updateHidden(
      copyButton,
      textarea.hidden || task.status !== "success" || !task.result.trim(),
    );
  }
  textarea.style.fontSize = `${getPref("fontSize")}px`;
  textarea.style.lineHeight = `${
    Number(getPref("lineHeight")) * Number(getPref("fontSize"))
  }px`;

  const enableAddToNote = getPref("enableNote") as boolean;
  if (
    !Zotero.getMainWindow().ZoteroContextPane.activeEditor ||
    !enableAddToNote
  ) {
    updateHidden(addToNoteButton, true);
  }

  updatePopupSize(popup, textarea);
  syncPopupPreview(popup, textarea, preview);
}

export function buildReaderPopup(
  event: _ZoteroTypes.Reader.EventParams<"renderTextSelectionPopup">,
) {
  const { reader, doc, append } = event;
  const annotation = event.params.annotation;
  const popup = doc.querySelector(".selection-popup") as HTMLDivElement;
  addon.data.popup.currentPopup = popup;
  popup.style.maxWidth = "none";
  popup.setAttribute(
    `${config.addonRef}-prefix`,
    `${config.addonRef}-${reader._instanceID}`,
  );

  const ZoteroContextPane = Zotero.getMainWindow().ZoteroContextPane;

  const colors = popup.querySelector(".colors") as HTMLDivElement;
  colors.style.width = "100%";
  colors.style.justifyContent = "space-evenly";

  const keepSize = getPref("keepPopupSize") as boolean;

  const makeId = (type: string) =>
    `${config.addonRef}-${reader._instanceID}-${type}`;

  const hidePopupTextarea = getPref("enableHidePopupTextarea") as boolean;
  append(
    ztoolkit.UI.createElement(doc, "fragment", {
      children: [
        {
          tag: "div",
          id: makeId("audiobox"),
          classList: [`${config.addonRef}-readerpopup`],
          styles: {
            display: "flex",
            width: "calc(100% - 4px)",
            marginLeft: "2px",
            justifyContent: "space-evenly",
          },
          ignoreIfExists: true,
        },
        {
          tag: "button",
          namespace: "html",
          id: makeId("translate"),
          classList: [
            "toolbar-button",
            "wide-button",
            `${config.addonRef}-readerpopup`,
          ],
          properties: {
            innerHTML: `${SVGIcon}${getString("readerpopup-translate-label")}`,
            hidden: getPref("enableAuto"),
          },
          listeners: [
            {
              type: "click",
              listener: (ev: Event) => {
                addon.hooks.onTranslate({
                  noCheckZoteroItemLanguage: true,
                  noCache: true,
                });
                const button = ev.target as HTMLDivElement;
                button.hidden = true;
                (
                  button.ownerDocument.querySelector(
                    `#${makeId("text")}`,
                  ) as HTMLTextAreaElement
                ).hidden = hidePopupTextarea;
              },
            },
          ],
          ignoreIfExists: true,
        },
        {
          tag: "textarea",
          id: makeId("text"),
          attributes: {
            rows: "3",
            columns: "10",
          },
          classList: [
            `${config.addonRef}-popup-textarea`,
            `${config.addonRef}-readerpopup`,
          ],
          styles: {
            fontSize: `${getPref("fontSize")}px`,
            fontFamily: "inherit",
            lineHeight: `${
              Number(getPref("lineHeight")) * Number(getPref("fontSize"))
            }px`,
            width: keepSize ? `${getPref("popupWidth")}px` : "-moz-available",
            // Minimum width to prevent the textarea from being smaller than the popup
            minWidth: "184px",
            height: `${Math.max(
              keepSize ? Number(getPref("popupHeight")) : 30,
            )}px`,
            marginInline: "2px",
            border: "none",
            background: "var(--color-sidepane)",
            borderRadius: "6px",
            padding: "5px",
          },
          properties: {
            onpointerup: (e: Event) => e.stopPropagation(),
            ondragstart: (e: Event) => e.stopPropagation(),
            spellcheck: false,
            value: addon.data.translate.selectedText,
          },
          ignoreIfExists: true,
          listeners: [
            {
              type: "mousedown",
              listener: (_ev) => {
                _ev.target?.addEventListener(
                  "mousemove",
                  onTextAreaResize as (ev: Event) => void,
                );
              },
            },
            {
              type: "mouseup",
              listener: (_ev) => {
                _ev.target?.removeEventListener(
                  "mousemove",
                  onTextAreaResize as (ev: Event) => void,
                );
              },
            },
            {
              type: "input",
              listener: (ev) => {
                popupEditState(
                  ev.currentTarget as HTMLTextAreaElement,
                ).markEdited();
              },
            },
            {
              type: "focus",
              listener: (ev) => {
                const textarea = ev.currentTarget as HTMLTextAreaElement;
                popupEditState(textarea).begin();
                const preview = popup.querySelector(
                  `#${makeId("preview")}`,
                ) as HTMLDivElement | null;
                syncPopupPreview(popup, textarea, preview);
              },
            },
            {
              type: "blur",
              listener: (ev) => {
                const textarea = ev.currentTarget as HTMLTextAreaElement;
                const pending = popupEditState(textarea).finish();
                if (pending !== undefined) textarea.value = pending;
                const preview = popup.querySelector(
                  `#${makeId("preview")}`,
                ) as HTMLDivElement | null;
                syncPopupPreview(popup, textarea, preview);
              },
            },
            {
              type: "dblclick",
              listener: (_ev) => {
                const textarea = popup.querySelector(
                  `#${makeId("text")}`,
                ) as HTMLTextAreaElement;
                textarea.selectionStart = 0;
                textarea.selectionEnd = textarea.value.length;
                const text = textarea.value.slice(
                  textarea.selectionStart,
                  textarea.selectionEnd,
                );
                new ztoolkit.Clipboard().addText(text, "text/plain").copy();
                new ztoolkit.ProgressWindow("Copied to Clipboard")
                  .createLine({
                    text: slice(text, 50),
                    progress: 100,
                    type: "default",
                  })
                  .show();
              },
            },
          ],
        },
        {
          tag: "div",
          id: makeId("preview"),
          classList: [
            `${config.addonRef}-popup-preview`,
            `${config.addonRef}-readerpopup`,
            "markdown-preview",
          ],
          styles: {
            display: "none",
            overflow: "auto",
            border: "none",
            background: "var(--color-sidepane)",
            borderRadius: "6px",
          },
          properties: {
            onpointerup: (e: Event) => e.stopPropagation(),
            ondragstart: (e: Event) => e.stopPropagation(),
          },
          ignoreIfExists: true,
          listeners: [
            {
              type: "dblclick",
              listener: (event: Event) => {
                if ((event.target as Element | null)?.closest("a")) return;
                const textarea = popup.querySelector(
                  `#${makeId("text")}`,
                ) as HTMLTextAreaElement;
                textarea.focus();
              },
            },
          ],
        },
        {
          tag: "button",
          namespace: "html",
          id: makeId("copy-translation"),
          classList: [
            "toolbar-button",
            "wide-button",
            `${config.addonRef}-readerpopup`,
          ],
          attributes: {
            type: "button",
            title: getString("readerpopup-copySource-tooltip"),
          },
          styles: { display: "none" },
          properties: {
            textContent: getString("readerpopup-copySource-label"),
          },
          ignoreIfExists: true,
          listeners: [
            {
              type: "mousedown",
              // A mouse click should not blur an edited text area before copying.
              listener: (event: Event) => event.preventDefault(),
            },
            {
              type: "click",
              listener: (event: Event) => {
                event.stopPropagation();
                copyTranslationSource(
                  popup.querySelector<HTMLTextAreaElement>(
                    `#${makeId("text")}`,
                  ),
                  ztoolkit.Clipboard,
                );
              },
            },
          ],
        },
        {
          tag: "button",
          namespace: "html",
          id: makeId("addtonote"),
          classList: [
            "toolbar-button",
            "wide-button",
            `${config.addonRef}-readerpopup`,
          ],
          styles: {
            marginTop: "8px",
          },
          properties: {
            innerHTML: `${SVGIcon}${getString("readerpopup-addToNote-label")}`,
          },
          ignoreIfExists: true,
          listeners: [
            {
              type: "click",
              listener: async (ev) => {
                const noteEditor =
                  ZoteroContextPane && ZoteroContextPane.activeEditor;
                if (!noteEditor) {
                  return;
                }
                const editorInstance = noteEditor.getCurrentInstance();
                if (!editorInstance) {
                  return;
                }
                const task = addTranslateTask(
                  addon.data.translate.selectedText,
                  reader.itemID,
                  "addtonote",
                );
                if (!task) {
                  return;
                }
                await addon.hooks.onTranslate(task, {
                  noCheckZoteroItemLanguage: true,
                  noDisplay: true,
                });
                if (task.status !== "success") {
                  return;
                }
                const replaceMode = getPref("enableNoteReplaceMode") as boolean;
                if (replaceMode) {
                  annotation.text = task.result;
                } else {
                  annotation.comment = task.result;
                }
                // @ts-ignore should be fixed in the zotero-types
                reader._addToNote([annotation]);
              },
            },
          ],
        },
      ],
    }),
  );
}

function onTextAreaResize(ev: MouseEvent) {
  if (getPref("keepPopupSize")) {
    const textarea = ev.target as HTMLTextAreaElement;
    setPref("popupWidth", textarea.offsetWidth);
    setPref("popupHeight", textarea.offsetHeight);
  }
}

function getOnTextAreaCopy(selectionMenu: HTMLElement, targetId: string) {
  return (ev: KeyboardEvent) => {
    const textarea = selectionMenu.querySelector(
      `#${targetId}`,
    ) as HTMLTextAreaElement;
    const isMod = ev.ctrlKey || ev.metaKey;
    if (ev.key === "c" && isMod) {
      ztoolkit.getGlobal("setTimeout")(() => {
        new ztoolkit.Clipboard()
          .addText(
            textarea.value.slice(
              textarea.selectionStart,
              textarea.selectionEnd,
            ),
            "text/plain",
          )
          .copy();
      }, 10);
      ev.stopPropagation();
    } else if (ev.key === "a" && isMod) {
      textarea.selectionStart = 0;
      textarea.selectionEnd = textarea.value.length;
      ev.stopPropagation();
    } else if (ev.key === "x" && isMod) {
      new ztoolkit.Clipboard()
        .addText(
          textarea.value.slice(textarea.selectionStart, textarea.selectionEnd),
          "text/plain",
        )
        .copy();
      textarea.value = `${textarea.value.slice(
        0,
        textarea.selectionStart,
      )}${textarea.value.slice(textarea.selectionEnd)}`;
      ev.stopPropagation();
    }
  };
}

function updatePopupSize(
  selectionMenu: HTMLDivElement,
  textarea: HTMLTextAreaElement,
  resetSize: boolean = true,
): void {
  const keepSize = getPref("keepPopupSize") as boolean;
  if (keepSize || textarea.hidden) {
    return;
  }
  if (resetSize) {
    textarea.style.width = "-moz-available";
    textarea.style.height = "30px";
  }
  const viewer = selectionMenu.ownerDocument.body;
  const viewportHeight =
    selectionMenu.ownerDocument.defaultView?.innerHeight ?? viewer.clientHeight;
  // Get current H & W
  const textHeight = textarea.scrollHeight;
  const textWidth = textarea.scrollWidth;
  const newWidth = textWidth + 20;
  // Check until H/W<0.75 and don't overflow viewer border
  if (
    textHeight / textWidth > 0.75 &&
    selectionMenu.offsetLeft + newWidth < viewer.offsetWidth
  ) {
    // Update width
    textarea.style.width = `${newWidth}px`;
    updatePopupSize(selectionMenu, textarea, false);
    return;
  }
  // Update height
  // Leave room for the popup in the reader; the preview itself scrolls.
  const maxHeight = Math.max(30, Math.floor(viewportHeight * 0.6));
  textarea.style.height = `${Math.min(textHeight + 3, maxHeight)}px`;
}

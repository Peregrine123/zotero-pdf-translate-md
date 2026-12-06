# ![Zotero PDF Translate MD](addon/chrome/content/icons/favicon.png) Zotero PDF Translate MD

[![zotero target version](https://img.shields.io/badge/Zotero-7%E2%80%9310-green?style=flat-square&logo=zotero&logoColor=CC2936)](https://www.zotero.org)
[![Using Zotero Plugin Template](https://img.shields.io/badge/Using-Zotero%20Plugin%20Template-blue?style=flat-square&logo=github)](https://github.com/windingwind/zotero-plugin-template)

Zotero PDF Translate MD is a [Zotero](https://www.zotero.org/) plugin based on
[windingwind’s Zotero PDF Translate](https://github.com/windingwind/zotero-pdf-translate).
This fork adds Markdown and LaTeX rendering and supports DeepSeek Official or one
custom LLM provider. It retains the original add-on ID so this fork can be
upgraded in place; Zotero cannot install both variants side by side.

[中文文档](https://zotero.yuque.com/books/share/4443494c-c698-4e08-9d1e-ed253390346d)

![](docs/res/translate.gif)

# Quick Start Guide

## Install

- Download this fork's `zotero-pdf-translate-md.xpi` from its
  [GitHub Releases](https://github.com/Peregrine123/zotero-pdf-translate-md/releases).
  If there is no suitable release, build this checkout with `npm ci` and
  `npm run build`, then use `build/zotero-pdf-translate-md.xpi` if the build succeeds.
  The upstream release does not include this fork's changes.

  _Note_ If you're using Firefox as your browser, right-click the `.xpi` and select "Save As.."

- In Zotero click `Tools` in the top menu bar and then click `Plugins`
- Go to the Extensions page and then click the gear icon in the top right.
- Select `Install Plugin from file`.
- Browse to where you downloaded the `.xpi` file and select it.
- Finish!

## Usage

Open any PDF/EPub/webpage in the Zotero reader.

When Markdown + LaTeX preview is enabled, use `$...$` or `\(...\)` for inline
math, and put `$$...$$` or `\[...\]` on its own line (or multiple lines) for
display math. For ambiguous dollar expressions, prefer explicit `\(...\)`.
The preview does not interpret math inside Markdown code spans or code blocks.

- Select text, the translations are shown on the pop-up and the item pane(v0.2.0).
  ![](docs/res/en2zh.jpg)

- Highlight/Underline some text, the translations are added to the annotation comment(v0.3.0); Modify & retranslate the annotation text in the item pane and click the `Update Annotation` to modify the annotation text and translation(v0.6.6);
- Add selected text along with translation to note(v0.4.0); _Only works when a note editor is active._
  ![](docs/res/addtonote.jpg)

- Translate item titles with right-click menu or shortcut `Ctrl+T`(v0.6.0).
- Translate item abstract with right-click menu(v0.8.0). Thanks @iShareStuff
- Standalone translation window available(v0.7.0). View & compare translations from multiply services in one window!
  ![](docs/res/standalone.jpg)

- SentenceBySentence Translation(v1.1.0). After a translation, press `shift`+`P` and select `Translate Sentences`. _Only for en2zh and en2en now_. Thanks @MuiseDestiny
- Since v2.2.0, the concat mode shortcut is ctrl (on Windows/Linux) or ⌘ (on macOS).

### Q&A

**Q** I want to translate manually.  
**A** Go to `Tools → Translation Settings`, uncheck the `Automatically Translate Selection`. Click the `Translate` button on the pop-up or item pane to translate.

**Q** I want a translate shortcut.  
**A**
Press shortcut `Ctrl+T` after you selected some text. If you are in the collection view, the titles' translation will show/hide.

**Q** I want to concat different selections and translate them together.  
**A** Press `Ctrl/⌘` or select the `Concat Mode` check box on item pane when selecting text in PDF/EPub/webpage.

**Q** Not the language I want.  
**A** The default target language is the same as your Zotero language. Go to `Tools → Translation Settings` and change the language settings.

**Q** Translation not correct or report an error.  
**A** See _Language Settings_ above and FAQ([#6](https://github.com/windingwind/zotero-pdf-translate/issues/6)). Make sure you use the right secret.

**Q** I want to change the font size.  
**A** Go to `Tools → Translation Settings → Advanced` and set the font size.

**Q** I want to resize the raw and result text area in the translate panel.  
**A** Drag the separator up and down to adjust the size. Double-click the separator to reset the size.

## Settings

Open **Tools → Translation Settings**. Quick Settings shows the active model,
language, automatic selection translation, and a sample Markdown/LaTeX preview.
**Configure API** opens the connection drawer. The preview and saving configuration
do not make an API request. **Test connection** sends one short request using
the selected model and streaming setting. It does not send paper content or
change the saved settings.

- **DeepSeek Official:** uses `https://api.deepseek.com/chat/completions`. Supply your
  own DeepSeek API key and select `deepseek-flash` (default) or `deepseek-v4-pro`.
  See the [official DeepSeek API guide](https://api-docs.deepseek.com/).
- **Custom Provider:** enter an OpenAI-compatible Chat Completions or Responses
  endpoint, its model ID, and a key if required. A compatible base URL ending in
  `/v1` is expanded to `/chat/completions`. Use HTTPS for remote servers; HTTP is
  supported only on loopback. An existing key is not reused on a different origin.

Switching providers or model settings invalidates cached translations. Existing
Custom Provider 1 settings stay in place; inactive legacy preferences and keys
are not imported into DeepSeek or erased by the new settings page.
**Advanced Settings** contains reading, notes, display, and text-processing options.
When **Paper Context** is enabled, the selected provider receives the paper title
and abstract as reference data. The plugin only displays the translated block
after its boundaries are validated, including for streaming requests.

## Development & Contributing

This plugin is built based on the [Zotero Plugin Template](https://github.com/windingwind/zotero-plugin-template). See the setup and debug details there.

To startup, run

```bash
git clone https://github.com/Peregrine123/zotero-pdf-translate-md.git
cd zotero-pdf-translate-md
npm install
npm run build
```

The plugin is built to `./build/*.xpi`.

### Contributing

**Add new translate service**

1. Copy `src/modules/services/_template.ts` > `src/services/<your-service-id>.ts`;
2. Fill in the required fields (id, type, and translate) and optional fields (name, helpUrl, defaultSecret, secretValidator(secret), and config(settings)) following the introduction. The translation function sets the translation result to `data.result` if runs successfully and throws an error if fails;
3. Import the new service object in `src/modules/services/index.ts`.
4. Add locale string `service.${serviceId}` and `service-<your-service-id>-dialog-xxx`(if necessary) in `addon/locale/${lang}/addon.ftl`.
5. Build and test.

## Disclaimer

Use this code under AGPL. No warranties are provided. Keep the laws of your locality in mind!

## My Zotero Plugins

- [Better Notes for Zotero](https://github.com/windingwind/zotero-better-notes): Everything about note management. All in Zotero.
- [Actions & Tags for Zotero](https://github.com/windingwind/zotero-tag): Customize your Zotero workflow.
- [Bionic for Zotero](https://github.com/windingwind/bionic-for-zotero): Bionic reading experience with Zotero.

## Sponsors

Thanks
[peachgirl100](https://github.com/peachgirl100),
[youngfish42](https://github.com/youngfish42),
and other anonymous sponsors!

If you want to leave your name here, please email me or leave a message with the donation.

## Contributors

<a href="https://github.com/windingwind/zotero-pdf-translate/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=windingwind/zotero-pdf-translate" />
</a>

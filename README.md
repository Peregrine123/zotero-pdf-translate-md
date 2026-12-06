![TeXAlong for Zotero：翻译论文，原位渲染 LaTeX](docs/brand/hero.svg)

# TeXAlong for Zotero · 划词翻译与 LaTeX 渲染

**在 Zotero 里划词翻译，让 LaTeX 公式和译文一起显示。** 适合读公式多的论文：悬浮窗和侧栏都能显示行内公式与独立公式；需要做笔记时，复制按钮保留 Markdown 和 LaTeX 源码。

[下载稳定版 XPI](https://github.com/Peregrine123/zotero-pdf-translate-md/releases/latest/download/zotero-pdf-translate-md.xpi) · [发布记录](https://github.com/Peregrine123/zotero-pdf-translate-md/releases) · [反馈问题](https://github.com/Peregrine123/zotero-pdf-translate-md/issues/new)

> TeXAlong 是项目的新品牌。当前稳定包 v2.4.4 在 Zotero 插件列表中显示为 **Zotero PDF Translate MD**，不影响安装或使用。

## 看公式怎么显示

![在 Zotero PDF 中划词，悬浮窗显示中文译文和 LaTeX 分式](docs/brand/latex-in-reader.gif)

悬浮窗和侧栏使用同一套 Markdown 与 LaTeX 渲染规则。复制时会保留公式源码，例如 `\(d_k\)`，便于粘贴到笔记里继续编辑。

## 安装和连接模型

1. 下载上面的 `.xpi`。在 Zotero 打开 **工具 → 插件 → 齿轮 → 从文件安装插件**。
2. 到 **设置 → PDF 翻译 → 配置 API**，从以下两种服务中选一种：
   - **DeepSeek 官方**：选择模型，填写自己的 DeepSeek API Key。
   - **自定义 Provider**：填写 OpenAI 兼容接口和模型 ID。支持 Chat Completions 或 Responses；接口要求 Key 时再填。
3. 点 **测试连接**。这个按钮只发一条简短请求，不发送论文内容，也不会自动保存。成功后点 **保存配置**，打开 PDF 划词即可翻译。

![打开 API 配置，测试模型连接，再返回设置首页](docs/brand/test-connection.gif)

演示录自 Zotero 10.0.10，使用本地演示接口和示例 PDF，不代表线上模型的响应速度。v2.4.4 的安装包声明兼容 Zotero 7–10。这个分支沿用原插件 ID，可以覆盖升级测试版；不能与同 ID 的上游插件同时安装。

## 公式和数据的边界

- 渲染的是译文里的 LaTeX。如果 PDF 选区已经丢失分数线、上下标或矩阵结构，插件不能保证还原原式。遇到歧义请对照原文。
- 翻译时，选中文本发给你配置的服务商。只有开启「附带论文上下文」才会额外发送标题和摘要。若模型没按约定分离译文和上下文，插件会隐藏未通过校验的结果。
- 报问题时可以附版本号、模型名、报错文字和一小段可公开的原文。请勿附 API Key 或未公开稿件。

## About

**TeXAlong for Zotero** is an independent Zotero add-on for selected-text translation with native-looking LaTeX rendering. You can read equations in place and copy the underlying Markdown and TeX.

本项目基于 [windingwind / Zotero PDF Translate](https://github.com/windingwind/zotero-pdf-translate) 独立维护，遵循 [AGPL-3.0](LICENSE)，并非 Zotero 官方产品。

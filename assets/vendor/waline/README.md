# Waline Client 自托管资源

- 来源：npm 包 `@waline/client@3.18.0`（MIT License，见 `3.18.0/LICENSE`）
- 文件：`3.18.0/waline.js`（ESM 完整版）、`3.18.0/waline.css`
- 处理：移除了 dist 文件末尾的 `sourceMappingURL` 注释，避免请求未包含的 `.map` 文件。
- 升级：下载新版 `@waline/client` 的 `dist/waline.js`、`dist/waline.css`、`LICENSE` 放入新的版本目录，并同步修改 `assets/features/waline/script.js` 中的 `VERSION` 常量。

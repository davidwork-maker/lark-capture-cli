# Lark Capture CLI

一个面向 Lark 的浏览器自动化导出工具，用于在登录态下稳定输出高清幻灯片图片和 PDF。

这个公开仓库只保留主程序本身。浏览器登录态、采集产物、调试日志和真实测试链接都应留在本地，不能进入版本控制。

English version: [README.md](./README.md)

## 特性

- 只聚焦 Lark
- 只使用浏览器自动化
- 面向 PPT / PDF viewer 的高 DPR 截图
- 严格模式语义：
  - `auto` 可以退化为图片
  - `pdf` 必须失败，不能偷偷降级
- 默认保留可见浏览器，方便人工登录和尾页渲染兜底

## 当前范围

- 支持入口：
  - Lark 文件直链 viewer
  - Lark Wiki 包装页中的文档 / 幻灯片 viewer
- 当前导出链路：
  - 逐页图片采集
  - 基于图片的 PDF 合成

## 安装

```bash
npm install
```

## 使用方式

```bash
npx capture-lark "<LARK_URL>" \
  --mode auto \
  --out ./artifacts \
  --profile ./profile \
  --debug-dir ./artifacts/debug
```

## 模式说明

- `auto`：先采集页图，再尝试合成 PDF；如果 PDF 合成失败，则保留图片结果。
- `pdf`：先采集页图，并要求 PDF 合成成功；否则整单失败。
- `images`：只输出逐页图片。

## 开发命令

```bash
npm test
node ./src/cli.js --help
```

## 仓库结构

- `src/`：主程序
- `test/`：轻量单元测试
- `AGENTS.md`：给 AI 编码助手使用的仓库说明
- `README.md`：英文说明

## 隐私要求

- 不要提交真实 Lark 链接、浏览器 profile、截图、PDF 或调试 manifest。
- 本地验证产物应放在已忽略的目录中，例如 `profile/`、`run-*-artifacts/`。
- 文档示例统一使用 `<LARK_URL>` 这类占位符。

## 方向说明

当前仓库仍然以 Lark 主程序为核心，但公开文档已经按后续“插件化采集能力”方向做了整理，方便后面继续演进。

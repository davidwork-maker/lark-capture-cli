# AGENTS

This file is intentionally bilingual so coding agents can work well in either English or Chinese.

## English

### Goal

Maintain a Lark-first capture CLI that exports high-resolution page images and PDFs from logged-in Lark viewers.

### What belongs in this public repo

- `src/`: the main runtime
- `test/`: unit tests
- `README.md` and `README.zh-CN.md`: human-facing docs
- minimal project metadata such as `package.json`

### What must not be committed

- real Lark links
- browser profile data
- screenshots, exported PDFs, and debug artifacts
- private notes or operator-specific setup files

### Working rules

- Keep the project Lark-focused unless the user explicitly expands scope.
- Favor stability first, then speed. Avoid expensive DOM observers unless they solve a proven root cause.
- Preserve the mode contract:
  - `auto` may end with images
  - `pdf` must fail if PDF output cannot be produced
- Prefer root-cause fixes over broad rewrites.
- Use placeholder examples such as `<LARK_URL>` in public docs and tests.

### Useful commands

```bash
npm install
npm test
node ./src/cli.js --help
```

## 中文

### 目标

维护一个面向 Lark 的采集 CLI，在登录态下稳定导出高清页图和 PDF。

### 哪些内容可以进公开仓库

- `src/`：主程序
- `test/`：单元测试
- `README.md` 和 `README.zh-CN.md`：对外文档
- `package.json` 这类最小项目元数据

### 哪些内容不能提交

- 真实 Lark 链接
- 浏览器登录态 profile
- 截图、导出的 PDF、调试产物
- 私人说明或仅面向操作者的配置文件

### 协作规则

- 默认只做 Lark，不擅自扩到别的平台。
- 优先保证稳定，再追求速度。除非确实解决根因，否则不要引入高成本 DOM 观察逻辑。
- 保持模式语义不变：
  - `auto` 可以最终只产出图片
  - `pdf` 如果不能生成 PDF，就必须失败
- 优先修根因，不做大而散的改写。
- 对外文档和测试样例统一使用 `<LARK_URL>` 这类占位符。

### 常用命令

```bash
npm install
npm test
node ./src/cli.js --help
```

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## MUSICSEULE 产品方向

**让还没有被流量看见的作品，也有机会被认真听见。**

所有迭代和改动都要符合 [产品原则](docs/product-principles.md)。动手前先读这份文档，结合 [README](README.md) 区分现有体验与长期愿景。

- 需求、交互、视觉、文案、推荐和商业化都要尊重音乐人的自主表达，保留听众主动探索中国独立音乐的空间。取舍时优先保护新人与低曝光作品获得聆听和真实反馈的机会。
- 实现前明确这次改动帮助谁、改善了哪个具体体验。若方案可能挤压发现机会、干扰聆听或削弱创作者控制权，先说明影响并调整方案。
- 验收时按改动范围选择产品原则中的相关场景，验证结果。技术维护以受影响的行为和可靠性为准。区分已验证的结果、仍需观察的效果和未来设想。

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

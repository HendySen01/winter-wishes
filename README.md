# Winter Wishes · 冬日来信

Winter Wishes 是一款交互式 3D 圣诞礼物应用。本仓库当前交付 Phase 00–01 的本地场景。打开页面后，粒子汇聚成树冠，金色螺旋灯带逐圈点亮，装饰球和树顶星随后亮起。

## 本地运行

使用 Node.js 22.12+（22.x）或 24.x。本阶段使用 Node.js 24.21.0 和 npm 11.19.0 进行验收。

```sh
npm ci
npm run dev
```

默认地址为 [http://localhost:5173](http://localhost:5173)。使用支持 WebGL 2 的浏览器。桌面端拖动旋转、滚轮缩放。触屏单指滑动、双指缩放。键盘聚焦树体区域后，方向键旋转或调俯仰，`+` 与 `-` 缩放。底部控制栏可重播、暂停或继续旋转、复位及全屏。

## 工程检查

```sh
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
```

- [产品设计](docs/产品设计.md)
- [架构设计](docs/架构设计.md)
- [视觉设计规范](docs/视觉设计规范.md)
- [开发路线与交接计划](docs/开发路线.md)
- [进度与验收记录](docs/进度.md)

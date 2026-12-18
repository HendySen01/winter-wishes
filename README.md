# Winter Wishes · 冬日来信

Winter Wishes 是一款双语交互式 3D 圣诞礼物应用。可匿名体验三款模板、编辑本机礼物，或在「我的礼物」登录并管理多份私人草稿。访客示例入口为 `/?template=crystal&magic=demo&view=gift`。

## 本地运行

使用 Node.js 22.12+（22.x）或 24.x。本阶段使用 Node.js 24.21.0 和 npm 11.19.0 进行验收。

```sh
npm ci
npm run dev
```

默认地址为 [http://localhost:5173](http://localhost:5173)。使用支持 WebGL 2 的浏览器。桌面端拖动旋转、滚轮缩放。触屏单指滑动、双指缩放。键盘聚焦树体区域后，方向键旋转或调俯仰，`+` 与 `-` 缩放。底部控制栏可重播、暂停或继续旋转、复位及全屏。

右上角可切换简体中文和英文。首次使用时读取浏览器首选语言，切换后在当前浏览器保存偏好。

## 带账号的本机生产预览

普通 dev 和 preview 只提供前端。完整流程需空的隔离开发 PostgreSQL 库、可建表的迁移账号和运行账号。把 [.env.example](.env.example) 复制为本机的 `.env.local`，仅填入服务端变量。保持预览地址和端口不变。使用独立的 32 字节以上随机密钥，可用密码管理器生成。禁止使用生产库，禁止加 `VITE_` 前缀。

| 变量                | 用途                                                                           |
| ------------------- | ------------------------------------------------------------------------------ |
| BETTER_AUTH_URL     | 固定可信源，预览用 `http://127.0.0.1:4185`，不带末尾斜线。未来托管环境用 HTTPS |
| BETTER_AUTH_SECRET  | 独立高熵密钥，跨进程保持一致                                                   |
| DATABASE_URL_DIRECT | 同库直连，仅迁移命令需要                                                       |
| DATABASE_URL        | 运行时连接，本地可与直连相同。Neon 用同分支池化地址，保留 TLS 和证书校验       |

```sh
npm run db:migrate
npm run build
npm run preview:cloud
```

打开[本机工作台](http://127.0.0.1:4185/)，选「我的礼物」。注册或登录后可新建空白礼物或明确导入本机礼物。修改后回到「我的礼物」点「保存修改」。刷新后重新从列表打开。冲突时可另存为新礼物。断网或登录失效时请保留标签页，重试或登录原账号。未保存内容不会写入浏览器持久存储。登录、导入草稿和普通保存只记录本机文件占位，切换礼物会释放本机文件。尚无邮件验证、找回密码或正式分享。详见[服务端契约与验收](docs/架构设计.md#phase-05a-账号与云端草稿)。

## Phase 05B 私有媒体

仅限隔离测试，使用仓库样例或合成文件。先把服务端变量 `WISH_MEDIA_DIR` 指向仓库外、静态服务不可达的独立绝对目录，固定使用 127.0.0.1 回环源，数据库与文件目录一一配对。未启用存储时仍能使用本机文件和文案草稿。

1. 编辑器选照片或音乐。已有占位可逐张「替换文件」，保留顺序、挂点与配文。
2. 在「我的礼物」登录，新建或导入草稿。点「上传私人文件」才会发送当前可用的本机照片和所选音轨。图片发送最长边 1600 的浏览图，音轨发送原字节，可能含音频标签。
3. 上传中可取消，失败后再点上传。已完成的引用留在编辑器，点「保存修改」或冲突另存后才关联到云端草稿。刷新或换浏览器后登录并打开同一份礼物。资源暂不可用时可关闭提示继续读信，恢复后重开。
4. 仅对隔离开发库，先核对配对目录，再按需执行 `node --env-file=.env.local --import tsx scripts/collect-local.ts --apply-local`。每批最多检查 100 项，会删除终态临时分片及无引用超过 24 小时的资源。该命令没有云端模式。

目标适配器只支持 [Private Vercel Blob](https://vercel.com/docs/vercel-blob/private-storage)。待另行授权隔离云资源后，移除本机目录设置，服务端设置 `WISH_MEDIA_STORE=private-blob` 并绑定私有库的 SDK 凭据。严禁放进前端、日志或提交。云端、独立安全运行验收和 iOS 真机仍待验证。详见[契约与回收](docs/架构设计.md#phase-05b-私有媒体)。

## 独立集成验收

从 05A 升级的隔离开发库先运行 `npm run db:migrate` 应用缺失的 002 和 003，再启动新预览并刷新旧标签页。退出时服务端撤销会话，浏览器中可能仍可见已失效的 HttpOnly Cookie，下一次登录会替换它。详见[会话边界](docs/架构设计.md#phase-05a1-会话边界与礼物名称)。

先构建，关闭占用 4185 的预览进程。测试机需安装 PostgreSQL 工具并可运行 initdb，加入 PATH 或指定 `PG_BIN` 目录。顺序执行 `npm run check:cloud -- api`、`npm run check:cloud -- session`、`npm run check:cloud -- browser`、`npm run check:cloud -- media` 和 `npm run check:cloud -- files`。session 使用本机 Chrome 做时序测试，browser 使用 Chrome 和 Edge，非默认 Windows 路径可设 `CHROME_PATH` 和 `EDGE_PATH`。

每次自建临时集群（回环 56494，随机凭据），重复迁移两次，用独立测试身份运行后停止。脚本输出临时数据目录，使用测试机临时目录的清理策略。报告分次保存在 `artifacts/phase-05b/`。不要直接对已有服务运行内部脚本。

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

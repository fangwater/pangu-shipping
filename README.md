# Pangu Shipping

海运头程平台使用 Go、PostgreSQL、原生 JavaScript 和 ECharts。业务数据由私有工作区生成。线上页面从数据库读取当前截面。

本仓库公开，仅存放可公开的源码和文档。业务数据、合同、账单、访问密钥和运行配置保留在仓库之外。

## WorkBuddy 航运截面 API

[OpenAPI 3.1](https://198.84.104.201/shipping/api/v1/openapi.json) · [仓库内的接口定义](openapi.json)

数据调用使用 HTTPS。服务端登记 WorkBuddy 已有的 Ed25519 公钥。客户端在本机用对应的 OpenSSH 私钥签发 120 秒的 Bearer JWT。该凭证仅可校验、写入航运截面和读取摘要，不能读取台账正文或下载附件。密钥、令牌、私有数据不得提交或打印到日志。

### 客户端

Python 3.9+，依赖 cryptography。默认密钥路径为 ~/.ssh/pangu-purchase-deploy，可通过 PANGU_SHIPPING_KEY 指定其他路径。

```sh
python3 -m pip install cryptography
python3 ops/snapshots.py status
python3 ops/snapshots.py validate /path/to/private/data.js
python3 ops/snapshots.py put /path/to/private/data.js
python3 ops/snapshots.py status
```

客户端只解析 JSON 或 window.HEADWAY = {...} 包装，不执行导入脚本。传输正文为 UTF-8 JSON 对象，最大 50 MiB。仅输入私有工作区导出的完整截面，不提交单票增量。上传后核对 date、shipments、fees 和 id。接口保留未知字段，金额沿用原币。

### HTTP 契约

基础地址为 `https://198.84.104.201/shipping/api/v1`。使用 `Authorization: Bearer <JWT>` 和 `Content-Type: application/json`。JWT 头为 EdDSA、JWT，载荷包含 iss=workbuddy、aud=pangu-shipping:snapshots、iat、exp，时间以 Unix 秒计。客户端实现见 [ops/snapshots.py](ops/snapshots.py)。

| 方法 | 资源 | 结果 |
|---|---|---|
| POST | /snapshots/validate | 校验 today、必需字段、提单号唯一性，返回摘要，不写入 |
| PUT | /snapshots/{YYYY-MM-DD} | 全量写入，路径日期必须等于 today。新日期返回 201，同日修订或相同内容返回 200 |
| GET | /snapshots/current | 最新截面摘要，空库返回 empty |
| GET | /snapshots/{YYYY-MM-DD} | 指定日期的最新摘要及 ETag，缺失返回 404 |

已导入截面不可变。同日修订时先查询当前 id，确认需要替换后执行 `python3 ops/snapshots.py put /path/to/private/data.js --if-match 5`，把 5 换成查询到的 id。HTTP 客户端传入对应的带双引号的 ETag。缺少前置条件返回 428，版本冲突返回 412，早于当前业务日期返回 409。重复提交相同 JSON 返回 unchanged。校验失败和写入失败均不会切换当前截面。变更或移除的提单撤销原复核，附件按提单号保留。截面不包含附件原件。

## 服务

线上入口为 [航运](https://198.84.104.201/shipping/)。管理页面由 Nginx 认证和 SHIPPING_ADMINS 白名单双重限制。站点使用内嵌静态资源，页面导入与 REST 接口共用截面校验和事务。复核、附件索引和阈值保存在独立库 pangu_shipping，附件原件保存于 /var/lib/pangu-shipping/uploads。数据备份使用 VPS 的 pangu-shipping-backup.timer。

服务使用 Go 1.26 与 PostgreSQL。配置 DATABASE_URL、SHIPPING_ADMINS、SHIPPING_UPLOADS 和 SHIPPING_WORKBUDDY_PUBLIC_KEY（32 字节原始公钥的标准 Base64 编码）。默认仅监听 127.0.0.1:18131。Nginx 覆盖客户端身份请求头，业务 API 与管理站点分别处理鉴权。数据库用户仅需本库权限。生产配置文件保存在服务器，禁止提交。

服务端按 main 自动构建，健康检查失败恢复上个二进制版本。ops 下的服务、代理、发布脚本由管理员在服务器单独安装。推送不会替换系统配置。

## 页面

| 路由 | 页面 | 内容 |
|---|---|---|
| `#/overview` | 总览驾驶舱 | 可折算总费用、月度四段堆叠、费用段占比、目的港/货代分布、待核事项、数据完整度 |
| `#/expenses` | 历史费用中心 | 柜票资料包：按柜归档，完整性槽位 + 文件数 + 缺口；可切「费用行台账」 |
| `#/pack/:bl` | 资料包详情 | 柜子详情、资料槽位、费用 / 卡派 / 付款 / 待核 / 文件 / 采购侧 Tab（支持 `?tab=` 深链） |
| `#/audit` | 对账单审核 | 规则引擎（阈值可调）、合同逐项比对、差异记录 |
| `#/transit` | 在途柜子监控 | 未出账清单、状态看板、到港时间轴、整柜费用预估、预警、数据缺口 |
| `#/ocean` | 海运监控 | 海运费单价趋势（横轴按实际发船日到日、逐柜一点、可筛目的港）、各柜全费总价（含在途与平均每柜）、货代对比、实际航程、环比波动、散货计价 |
| `#/payment` | 待付款中心 | 应付/已付/账龄、未来 30 天应付、按货代分布、审核联动存疑金额、票明细 |
| `#/settings` | 基础配置 | 货代、合同价目、月度汇率、异常阈值、数据源可信度 |

口径：原币金额只读，整理阶段不改任何金额；展示 USD 为派生，仅用于横向比较；未知不补 0。

## 离线预览

`web/index.html` 默认在 `assets/data.js` 取数（`window.HEADWAY`），该文件是业务数据、不入仓库。先放入数据文件，再双击 `index.html` 即可在浏览器打开，无需服务器、无需联网（ECharts 已本地化）。

数据由私有数据工作区（头程数据/`_构建`）的各 `build_*.py` 从账单与总表生成，不在本仓库内。

## 验收

```sh
cd tests
npm ci
HEADWAY_DATA=fixture.js node test.js
cd ..
go test ./...
```

`tests/test.js` 在 jsdom 中加载 `web/index.html`，遍历 7 条路由，检查视图渲染、无脚本错误、图表配置、资料包列表与详情；ECharts 用空壳桩替代（不需要 canvas）。
数据默认读 `web/assets/data.js`，也可用环境变量 `HEADWAY_DATA=/path/to/data.js` 指定。

## 开发与发布

- 直接在 `main` 分支开发并提交，不另开分支。
- 部署远端（`origin`）：`ssh://shipping-git@198.84.104.201/pangu-shipping.git`
- 推送到 `main` 后服务器自动同步并发布：

  ```sh
  git push origin main
  ```

- 查询已运行的提交：

  ```sh
  ssh shipping-git@198.84.104.201 pangu-shipping-status
  ```

- 也可以整链走 `./ops/ci-deploy`：前端脚本语法检查 → 本地验收 → 推送 `main` → 轮询 `pangu-shipping-status` 直到与提交一致。
- GitHub 仓库：<https://github.com/fangwater/pangu-shipping>

### SSH

复用采购模块同一台服务器、同一把部署私钥（`~/.ssh/pangu-purchase-deploy`），账号 `shipping-git`。该登录只接受本仓库的 Git 操作与 `pangu-shipping-status`，不提供其他 shell 命令。

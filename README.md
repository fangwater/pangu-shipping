# Pangu Shipping

海运头程平台使用 Go、PostgreSQL、原生 JavaScript 和 ECharts。业务数据由私有工作区生成。线上页面从数据库读取当前截面。

本仓库公开，仅存放可公开的源码和文档。业务数据、合同、账单、访问密钥和运行配置保留在仓库之外。

## WorkBuddy 航运 REST API

[OpenAPI 3.1](https://198.84.104.201/shipping/api/v1/openapi.json) · [仓库内的接口定义](openapi.json)

数据调用使用 HTTPS。服务端登记 WorkBuddy 已有的 Ed25519 公钥。客户端在本机用对应的 OpenSSH 私钥签发 120 秒的 Bearer JWT。该凭证可校验和写入截面、上传附件、查询截面摘要和附件元数据。不能读取台账正文或下载原件。密钥、令牌、私有数据不得提交或打印到日志。

### 客户端

Python 3.9+，依赖 cryptography。默认密钥路径为 ~/.ssh/pangu-purchase-deploy，可通过 PANGU_SHIPPING_KEY 指定其他路径。

```sh
python3 -m pip install cryptography
python3 ops/snapshots.py status
python3 ops/snapshots.py validate /private/snapshot.json
python3 ops/snapshots.py put /private/snapshot.json
python3 ops/snapshots.py upload /private/BL001-发票.pdf --bl BL001 --snapshot-id 5 --label 货代发票
python3 ops/snapshots.py file --id 12
python3 ops/snapshots.py status
```

命令中的 5 为 PUT 回执的 `id`，12 为附件上传回执的 `id`。使用实际的提单号、文件路径和回执 ID。

从私有工作区直接生成完整的 UTF-8 JSON 对象，扩展名为 `.json`，上限 50 MiB。不接受脚本、赋值语句、注释、BOM、尾随分号或单票增量。数据结构见 [Snapshot 和 Shipment](openapi.json)，[合成测试数据](tests/fixture.json) 仅供开发验收。未知字段原样保留，金额沿用原币。

### HTTP 契约

基础地址为 `https://198.84.104.201/shipping/api/v1`。请求使用 `Authorization: Bearer <JWT>`。截面正文用 `application/json`，附件用 `multipart/form-data`。JWT 头为 EdDSA、JWT，载荷包含 iss=workbuddy、aud=pangu-shipping:snapshots、iat、exp，时间以 Unix 秒计。客户端实现见 [ops/snapshots.py](ops/snapshots.py)。

| 方法 | 资源 | 结果 |
|---|---|---|
| POST | /snapshots/validate | 校验 today、必需字段、提单号唯一性，返回摘要，不写入 |
| PUT | /snapshots/{YYYY-MM-DD} | 全量写入，路径日期必须等于 today。新日期返回 201，同日修订或相同内容返回 200 |
| GET | /snapshots/current | 最新截面摘要，空库返回 empty |
| GET | /snapshots/{YYYY-MM-DD} | 指定日期的最新摘要及 ETag，缺失返回 404 |
| POST | /files | 上传单个附件，首次保存返回 201，相同请求重试返回 200 |
| GET | /files/{id} | 查询文件名、提单号、类型、字节数和 SHA-256 等元数据 |

已导入截面不可变。同日修订时先查询当前 id，确认需要替换后执行 `python3 ops/snapshots.py put /private/snapshot.json --if-match 5`，把 5 换成查询到的 id。HTTP 客户端传入对应的带双引号的 ETag。缺少前置条件返回 428，版本冲突返回 412，早于当前业务日期返回 409。重复提交相同 JSON 返回 unchanged。校验失败和写入失败均不会切换当前截面。变更或移除的提单撤销原复核，附件按提单号保留。截面不包含附件原件。

提交成功后核对 `date`、`shipments`、`fees`。附件每次上传一个，表单包含 `snapshotId`、`bl`、`file` 和可选的 `label`。使用 PUT 回执中的截面 ID，校验接口返回的 ID 只表示校验时的当前截面。附件仅限 PDF、JPG、JPEG、PNG、OFD，单文件上限 50 MiB，文件名需含本票提单号、柜号或托单号。附件上传独立提交，失败时可以单独重试。上传后按回执核对 `size` 和 `sha256`。

当前截面不存在或已变化返回 409，提单不存在返回 404。同一提单的同名文件若内容与标签均相同，返回原附件 ID 和首次上传的截面 ID。内容或标签不同返回 409，保留原件。出现冲突时先核对当前截面和原件，不自动覆盖。

## 服务

线上入口为 [航运](https://198.84.104.201/shipping/)。浏览器权限由[账户中心](https://198.84.104.201/accounts/)分配，支持只读、读写，管理员还需通过 SHIPPING_ADMINS 校验。代理配置依赖站点的认证子请求和 Bearer 令牌映射。站点使用内嵌静态资源，截面写入仅通过授权 REST 接口。页面从 `api/state` 读取数据，保留复核、阈值和附件管理。复核、附件索引和阈值保存在独立库 pangu_shipping，附件原件保存于 /var/lib/pangu-shipping/uploads。数据备份使用 VPS 的 pangu-shipping-backup.timer。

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

## 验收

```sh
(cd tests && npm ci && node test.js)
go test ./...
go vet ./...
```

前端测试用合成截面模拟服务端响应，检查七个页面、图表和资料包详情。PostgreSQL 与 HTTPS 客户端集成测试需指定独立测试库 `SHIPPING_TEST_DATABASE`，数据库名以 `pangu_shipping_test_` 开头。设置 `SHIPPING_TEST_PYTHON` 为安装了 cryptography 的 Python 解释器路径后执行 `go test -count=1 -v ./...`。测试仅使用临时表、临时签名密钥及本机 HTTPS 端口。

## 开发与发布

代码仓库为 [fangwater/pangu-shipping](https://github.com/fangwater/pangu-shipping)。使用主分支 `main`，`git push origin main` 后 us_dev 从 GitHub 自动同步和发布。部署状态由服务器上的 `pangu-shipping-sync.service` 和 `pangu-shipping-deploy.service` 记录。WorkBuddy 也可使用受限的 `shipping-git` 账号和 `ops/ci-deploy` 提交代码。Git 不传输业务数据和附件。

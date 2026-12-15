# Pangu Shipping

海运头程可视化平台。`web/` 是纯前端静态站点（原生 JS + ECharts，无框架、无构建）；业务数据不在仓库里，由私有数据工作区生成。

本仓库公开，仅存放可公开的源码和文档。业务数据、合同、账单、访问密钥和运行配置保留在仓库之外。

## 目录

```
pangu-shipping/
├── web/
│   ├── index.html          页面骨架（左侧导航 + 内容区 + 抽屉/弹窗容器）
│   └── assets/
│       ├── app.css         样式
│       ├── app.js          全部视图逻辑（原生 JS + ECharts，无框架、无构建）
│       ├── echarts.min.js  Apache ECharts 5.6.1（本地化）
│       ├── proc-bridge.js  采购 ↔ 海运打通样板（默认不加载）
│       └── data.js         平台数据（生成产物，.gitignore，不入仓库）
├── tests/                  本地验收（jsdom）
├── ops/ci-deploy           CI：语法检查 + 验收 + 推送 + 核对线上版本
└── README.md
```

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
| `#/settings` | 基础配置 | 货代、合同价目、月度汇率、异常阈值、数据源可信度、平台边界 |

口径：原币金额只读，整理阶段不改任何金额；展示 USD 为派生，仅用于横向比较；未知不补 0。

## 本地运行

`web/index.html` 默认在 `assets/data.js` 取数（`window.HEADWAY`），该文件是业务数据、不入仓库。先放入数据文件，再双击 `index.html` 即可在浏览器打开，无需服务器、无需联网（ECharts 已本地化）。

数据由私有数据工作区（头程数据/`_构建`）的各 `build_*.py` 从账单与总表生成，不在本仓库内。

## 验收

```sh
cd tests
npm ci
node test.js
```

`tests/test.js` 在 jsdom 中加载 `web/index.html`，遍历 7 条路由，检查视图渲染、无脚本错误、图表配置、资料包列表与详情；ECharts 用空壳桩替代（不需要 canvas）。
数据默认读 `web/assets/data.js`，也可用环境变量 `HEADWAY_DATA=/path/to/data.js` 指定。

## 开发与发布

- 直接在 `main` 分支开发并提交，不另开分支。
- 部署远端（`origin`）：`ssh://shipping-git@198.84.104.201/pangu-shipping.git`
- 推送到 `main` 后服务器自动同步最新代码：

  ```sh
  git push origin main
  ```

- 查询服务器当前同步到的提交：

  ```sh
  ssh shipping-git@198.84.104.201 pangu-shipping-status
  ```

- 也可以整链走 `./ops/ci-deploy`：前端脚本语法检查 → 有数据文件时跑本地验收 → 推送 `main` → 轮询 `pangu-shipping-status` 直到与提交一致。
- GitHub 镜像：<https://github.com/fangwater/pangu-shipping>

### SSH

复用采购模块同一台服务器、同一把部署私钥（`~/.ssh/pangu-purchase-deploy`），账号 `shipping-git`。该登录只接受本仓库的 Git 操作与 `pangu-shipping-status`，不提供其他 shell 命令。

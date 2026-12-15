/* 采购 ↔ 海运 数据打通桥（默认不加载）
 * ---------------------------------------------------------------------------
 * 本文件是「预留口子」的可执行样板，index.html 默认**不引入**它，所以平台当前只显示
 * 海运侧档案。要打通时二选一：
 *
 * 方式 A（最省事）：在 index.html 的 assets/data.js 之前加一行采购数据：
 *     <script src="../../海运与采购/采购模块/采购价格数据中心/data/pdc-data.js"></script>
 *   app.js 检测到 window.PDC 就会自动按 柜号 → 提单号 匹配，无需本文件。
 *
 * 方式 B（自定义来源）：保留本文件，在 app.js 之前引入，并把下方 SOURCE 换成自己的取数逻辑。
 *
 * 契约（与 build_platform_data.py 的 procBridge 一致）：
 *   window.HEADWAY_PROC = {
 *     shipments: [{
 *       id, container, bl: [..], month,
 *       files: { '采购': [...], '报关': [...] },
 *       checklist: { contract:{ok}, customs:{ok}, packing:{ok}, bl:{ok} },
 *       contractCount, amount
 *     }],
 *     contracts: [ { shipmentId, ... } ]   // 可选，用于统计合同份数
 *   }
 *
 * 打通后平台会：
 *   1) 资料包列表多出「采购侧」列：已关联 / 未关联；
 *   2) 资料包详情多出「采购侧」Tab，显示采购文件数、合同份数；
 *   3) 采购有柜、本侧没有账单的柜子，以「未出账」状态出现在打通说明里（不伪造费用金额）。
 * ---------------------------------------------------------------------------
 */
(function () {
  'use strict';
  // 方式 B：直接复用采购数据中心的全局对象
  if (window.PDC && window.PDC.shipments) {
    window.HEADWAY_PROC = { shipments: window.PDC.shipments, contracts: window.PDC.contracts || [] };
    return;
  }
  // 方式 B'：从别的接口取，自己拼成契约结构（示例留空，接入时填）
  // fetch('/api/procurement/shipments').then(r => r.json()).then(list => {
  //   window.HEADWAY_PROC = { shipments: list, contracts: [] };
  // });
})();

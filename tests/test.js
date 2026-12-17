/* 本地验收：在 jsdom 中加载页面，遍历全部路由，收集脚本错误与关键断言
   用法：cd tests && npm ci && node test.js
*/
const fs = require("fs");
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");

const ROOT = path.join(__dirname, "..", "web");
const errors = [];
const vc = new VirtualConsole();
vc.on("jsdomError", (e) => { if (!/Not implemented/.test(e.message)) errors.push("jsdomError: " + (e.stack || e.message)); });
vc.on("error", (...a) => errors.push("console.error: " + a.join(" ")));

const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8").replace(/<script[\s\S]*?<\/script>/g, "");
const dom = new JSDOM(html, {
  runScripts: "dangerously",
  pretendToBeVisual: true,
  url: "https://shipping.local/#/overview",
  virtualConsole: vc,
});
const w = dom.window;
w.onerror = (m) => errors.push("window.onerror: " + m);

// ECharts 空壳桩：只记录配置，不需要 canvas
const charts = [];
w.echarts = {
  init(node) {
    return {
      setOption(o) { charts.push({ id: node.id, o }); },
      dispose() { },
      resize() { },
    };
  },
};

function evalFile(file) {
  try { w.eval(fs.readFileSync(file, "utf8")); }
  catch (e) { errors.push(`eval ${file}: ${e.message}\n${e.stack}`); }
}
const dataset = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixture.json'), 'utf8'));
w.fetch = async (url) => {
  if (url !== 'api/state') throw new Error('unexpected URL ' + url);
  return { ok: true, json: async () => ({ dataset, canWrite: true, version: 1, thresholds: {r1:15,r2:20,r8:0}, reviews: {}, uploads: {} }) };
};
const append = w.document.body.appendChild.bind(w.document.body);
w.document.body.appendChild = (el) => {
  if (el.tagName !== 'SCRIPT') return append(el);
  if (el.getAttribute('src') !== 'assets/app.js') throw new Error('unexpected script ' + el.src);
  evalFile(path.join(ROOT, 'assets', 'app.js'));
  el.onload();
  return el;
};
evalFile(path.join(ROOT, 'assets', 'online.js'));

const tick = (ms = 80) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const fail = [];
  const ck = (cond, msg) => { if (!cond) fail.push(msg); };
  const view = () => w.document.getElementById("view");
  const text = () => (view() ? view().textContent.replace(/\s+/g, " ") : "");

  await tick(150);

  const D = w.shipping.dataset;
  ck(!!D && Array.isArray(D.shipments) && D.shipments.length > 0, "数据未载入 window.shipping.dataset");
  ck(w.document.querySelectorAll("#nav .nav-item").length === 7, "侧栏导航不是 7 项");

  // ---- 七个路由逐页渲染 ----
  const ROUTES = [
    ["overview", /总览|总费用/],
    ["expenses", /历史费用中心|资料包/],
    ["audit", /对账单审核|差异|规则/],
    ["transit", /在途/],
    ["ocean", /海运监控|单价趋势/],
    ["payment", /待付款|应付/],
    ["settings", /基础配置|价目|汇率/],
  ];
  for (const [route, re] of ROUTES) {
    const before = errors.length;
    w.location.hash = "#/" + route;
    await tick();
    const t = text();
    const fresh = errors.slice(before);
    ck(fresh.length === 0, `${route} 渲染报错：${fresh.slice(0, 2).join(" | ")}`);
    ck(!!view() && view().innerHTML.length > 800, `${route} 视图内容过短`);
    ck(re.test(t), `${route} 视图文字不含预期关键词 ${re}`);
    ck(!/NaN|undefined|\[object Object\]/.test(t), `${route} 视图出现 NaN/undefined/[object Object]`);
  }

  // ---- 海运监控：单价趋势与总价表 ----
  {
    w.location.hash = "#/ocean";
    await tick();
    const t = text();
    ck(!!w.document.getElementById("c-ocean"), "海运监控缺单价趋势图容器");
    const c = charts.filter((x) => x.id === "c-ocean").pop();
    if (c) {
      const o = c.o;
      ck(o.xAxis && o.xAxis.type === "category", "趋势图横轴应为类目轴");
      const cats = (o.xAxis && o.xAxis.data) || [];
      ck(cats.length > 0 && cats.every((x) => /^\d{4}-\d{2}-\d{2}$/.test(String(x))), "趋势图横轴刻度应全部为 YYYY-MM-DD");
      ck(!!o.tooltip && o.tooltip.trigger === "item", "趋势图 tooltip 应为逐点触发");
      const dots = (o.series || []).filter((s) => s.type === "scatter");
      ck(dots.length >= 2, "趋势图缺逐柜散点系列（已出账 / 在途）");
      const lines = (o.series || []).filter((s) => s.type === "line");
      ck(lines.length >= 1, "趋势图缺地区均线");
    }
    ck(!!w.document.getElementById("oc-pod"), "趋势图缺目的港筛选");
    ck(!!w.document.getElementById("oc-pod-t"), "总价表缺目的港筛选");
    ck(/各柜全费总价/.test(t), "缺「各柜全费总价」表");
    // 目的港筛选：选一个存在的港区后，均线只剩该港
    const sel = w.document.getElementById("oc-pod");
    const opt = Array.from(sel.options).find((x) => x.value && x.value !== "ALL");
    if (opt) {
      sel.value = opt.value;
      sel.dispatchEvent(new w.Event("change"));
      await tick();
      const c2 = charts.filter((x) => x.id === "c-ocean").pop();
      const lines2 = ((c2 && c2.o.series) || []).filter((s) => s.type === "line");
      ck(lines2.length === 1, "选目的港后均线应只剩 1 条");
    }
  }

  // ---- 历史费用中心与资料包详情 ----
  {
    w.location.hash = "#/expenses";
    await tick();
    const packs = w.document.querySelectorAll("[data-pack]").length;
    ck(packs === D.shipments.length, `资料包列表行数 ${packs} 与票数 ${D.shipments.length} 不符`);

    const s = D.shipments.find((x) => x.bl) || D.shipments[0];
    w.location.hash = "#/pack/" + encodeURIComponent(s.bl);
    await tick();
    const t = text();
    ck(t.indexOf(s.bl) >= 0 || t.indexOf(String(s.container || "")) >= 0, "资料包详情未显示该票提单号/柜号");
    ck(/费用|卡派|付款/.test(t), "资料包详情缺费用 Tab 内容");
  }

  // ---- 带查验标记的票，字段可透传（有则验，无则跳过）----
  {
    const sp = D.shipments.find((x) => x.inspected);
    if (sp) ck(!!sp.pickup, "mark 了查验的票缺提柜日");
  }

  // 服务器暂无截面时，页面不应回退到本地数据或显示导入控件。
  w.shipping.dataset = null;
  w.location.hash = "#/overview";
  await tick();
  ck(text().includes("未导入航运数据"), "空库状态错误");
  ck(!w.document.querySelector("#importData,#dataFile"), "仍存在页面导入入口");

  // ---- 全程汇总错误 ----
  ck(errors.length === 0, "存在未收集的脚本错误：" + errors.slice(0, 3).join(" | "));

  console.log(`路由 ${ROUTES.length} 个，图表捕获 ${charts.length} 次，票 ${D ? D.shipments.length : 0} 条，脚本错误 ${errors.length} 条`);
  if (fail.length) {
    console.log(`失败 ${fail.length} 项：`);
    fail.forEach((f) => console.log("  - " + f));
    process.exit(1);
  }
  console.log("全部断言通过");
})();

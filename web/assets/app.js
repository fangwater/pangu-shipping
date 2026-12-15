/* 海运头程可视化平台 · 前端逻辑
 * 数据来源：assets/data.js（由 头程数据/_构建 脚本从 v8 总表生成）
 * 口径：原币金额只读；展示 USD 为派生，仅用于横向比较；未知不补 0。
 */
(function () {
  'use strict';

  const D = window.HEADWAY;
  const S = D.shipments;
  const TODAY = new Date(D.today + 'T00:00:00');

  /* ------------------------------------------------------------------ 常量 */
  const SEG_COLOR = {
    '国内段费用': '#6366f1',
    '海运费': '#2563eb',
    '海外段费用': '#0ea5e9',
    '卡派费用': '#14b8a6',
    '整票一口价': '#94a3b8'
  };
  const SUP_COLOR = {
    '传美（胜马）': '#2563eb',
    '东立信': '#0e7490',
    '东一国际': '#7c3aed',
    '达派思': '#b45309'
  };
  const SUPPLIERS = Object.keys(SUP_COLOR);
  const VERDICT = {
    '存疑': 'c-warn',
    '提示': 'c-info',
    '已关闭': 'c-gray',
    '不合理': 'c-bad'
  };
  const NAV = [
    { id: 'overview', label: '总览驾驶舱', icon: 'i-grid', sub: '全量口径' },
    { group: '业务模块' },
    { id: 'expenses', label: '历史费用中心', icon: 'i-list', badge: () => S.length, sub: '柜票资料包' },
    { id: 'audit', label: '对账单审核', icon: 'i-shield', badge: () => D.issues.length, sub: '规则引擎与差异清单' },
    { id: 'transit', label: '在途柜子监控', icon: 'i-ship', badge: () => D.tracking.length, sub: '状态机 · ETA · 价格预测' },
    { id: 'ocean', label: '海运监控', icon: 'i-trend', sub: '单价趋势与波动' },
    { id: 'payment', label: '待付款中心', icon: 'i-wallet', badge: () => pendingPays().length, sub: '应付 / 已付 / 账龄' },
    { group: '配置' },
    { id: 'settings', label: '基础配置', icon: 'i-slider', sub: '价目 · 汇率 · 阈值' }
  ];
  const ICONS = {
    'i-grid': '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    'i-list': '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    'i-shield': '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z"/><path d="M9 12l2 2 4-4"/>',
    'i-ship': '<path d="M3 17l1.5-6h15L21 17"/><path d="M12 11V6H7"/><path d="M2 20c2 0 2.5-1.5 5-1.5S9.5 20 12 20s2.5-1.5 5-1.5S19.5 20 22 20"/>',
    'i-trend': '<path d="M3 17l5-5 4 3 6-7"/><path d="M15 8h4v4"/>',
    'i-wallet': '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18M16 14.5h2"/>',
    'i-slider': '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>'
  };

  /* ------------------------------------------------------------------ 工具 */
  const $ = (s, r) => (r || document).querySelector(s);
  const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const isNum = (v) => v !== null && v !== undefined && v !== '' && !isNaN(v);
  const n2 = (v) => isNum(v) ? Number(v).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—';
  const n0 = (v) => isNum(v) ? Number(v).toLocaleString('zh-CN', { maximumFractionDigits: 0 }) : '—';
  const n1 = (v) => isNum(v) ? Number(v).toLocaleString('zh-CN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '—';
  const usd = (v) => isNum(v) ? '$' + n2(v) : '—';
  const cny = (v) => isNum(v) ? '¥' + n2(v) : '—';
  const pc = (v, d) => isNum(v) ? (Number(v) * 100).toFixed(d == null ? 1 : d) + '%' : '—';
  const sum = (arr, f) => arr.reduce((a, x) => a + (isNum(f(x)) ? Number(f(x)) : 0), 0);
  const uniq = (arr) => [...new Set(arr)];
  const dparse = (s) => s ? new Date(s + 'T00:00:00') : null;
  const dayDiff = (a, b) => Math.round((a - b) / 86400000);
  const fmtDate = (s) => s || '—';
  /* 报关单里是 20260803 这种紧凑日期，展示前拆成 2026-08-03；不是 8 位就原样返回 */
  const d8 = (v) => {
    const s = String(v == null ? '' : v);
    return /^\d{8}$/.test(s) ? s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6) : (s || '—');
  };
  const mmdd = (s) => { const d = dparse(s); return d ? (d.getMonth() + 1) + '/' + d.getDate() : '—'; };
  const initials = (v) => (v || '').slice(0, 2);
  const monthLabel = (m) => m ? m.replace('-', '/').slice(2) : '—';

  function segTotals(list) {
    const o = {};
    D.segs.forEach((k) => { o[k] = sum(list, (x) => x.seg[k]); });
    return o;
  }
  /* 票级「原币直接折」与行级「逐行折完再相加」会差几分钱；
     两者同屏出现时要显式给出，不然看着像算错。 */
  function feeRowSum(s) {
    // 只算货代账单内的行：ARP另付 是账单外成本，混进来会让票头与表格合计对不上
    return (s.fees || []).reduce((a, f) => a + (isNum(f.usd) && !f.arpOut ? f.usd : 0), 0);
  }
  function feeRowDiff(s) {
    return isNum(s.showUsd) && Math.abs(feeRowSum(s) - s.showUsd) > 0.005;
  }
  function pendingPays() { return D.payments.filter((p) => p.付款类别 !== '已付款'); }
  function paidPays() { return D.payments.filter((p) => p.付款类别 === '已付款'); }
  function overduePays() {
    return pendingPays().filter((p) => p.付款到期日 && dparse(p.付款到期日) < TODAY);
  }
  function dueSoonPays(days) {
    return pendingPays().filter((p) => {
      if (!p.付款到期日) return false;
      const gap = dayDiff(dparse(p.付款到期日), TODAY);
      return gap >= 0 && gap <= (days || 30);
    });
  }
  function worstOf(list) {
    if (list.some((x) => x.判定 === '存疑' || x.判定 === '不合理')) return '存疑';
    if (list.some((x) => x.判定 === '提示')) return '提示';
    if (list.length) return '已关闭';
    return '';
  }

  /* ------------------------------------------------------------------ 状态 */
  const state = {
    route: 'overview',
    filters: { supplier: '', pod: '', month: '', seg: '', q: '', issueOnly: false, gapOnly: false },
    view: 'ticket',
    expView: 'pack',
    packTab: 'fee',
    sortDesc: true,
    thresholds: { r1: 15, r8: 0, r2: 20 },
    boardExpand: false,
    tlAll: false,
    oceanSort: 'total',
    oceanPod: 'ALL',
    oceanPodT: 'ALL'
  };
  let charts = [];

  function mkChart(node, option) {
    if (!node) return null;
    const c = echarts.init(node, null, { renderer: 'canvas' });
    c.setOption(option);
    charts.push(c);
    return c;
  }
  function disposeCharts() { charts.forEach((c) => { try { c.dispose(); } catch (e) { } }); charts = []; }

  const TIP = {
    backgroundColor: '#fff', borderColor: '#e4e8ef', borderWidth: 1, padding: [8, 11],
    textStyle: { color: '#0d1526', fontSize: 12 }, extraCssText: 'box-shadow:0 8px 24px rgba(16,24,40,.12);border-radius:8px;'
  };
  const AXIS = {
    axisLine: { lineStyle: { color: '#e4e8ef' } },
    axisTick: { show: false },
    axisLabel: { color: '#98a2b3', fontSize: 10.5 },
    splitLine: { lineStyle: { color: '#eef1f6' } }
  };
  const GRID = { left: 6, right: 14, top: 26, bottom: 6, containLabel: true };

  /* ------------------------------------------------------------------ 计算：预测 */
  function historyFor(podGroup, mode) {
    return S.filter((s) => s.podGroup === podGroup && (!mode || s.mode === mode));
  }
  function predictParts(podGroup, mode) {
    const list = historyFor(podGroup, mode);
    const part = {};
    D.segs.filter((k) => k !== '整票一口价').forEach((k) => {
      const vals = list.map((s) => s.seg[k]).filter((v) => isNum(v) && v > 0);
      part[k] = vals.length
        ? { avg: sum(vals, (v) => v) / vals.length, min: Math.min.apply(null, vals), max: Math.max.apply(null, vals), n: vals.length }
        : { avg: 0, min: 0, max: 0, n: 0 };
    });
    return { parts: part, n: list.length };
  }

  /* ------------------------------------------------------------------ 导航 */
  function renderNav() {
    const nav = $('#nav');
    nav.innerHTML = NAV.map((item) => {
      if (item.group) return '<div class="nav-group">' + item.group + '</div>';
      const badge = item.badge ? item.badge() : null;
      return '<button class="nav-item' + (state.route === item.id ? ' active' : '') + '" data-route="' + item.id + '">'
        + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + ICONS[item.icon] + '</svg>'
        + '<span>' + item.label + '</span>'
        + (badge ? '<i class="badge tnum">' + badge + '</i>' : '')
        + '</button>';
    }).join('');
  }

  /* ------------------------------------------------------------------ 组件 */
  function kpiCard(o) {
    return '<div class="card kpi' + (o.accent ? ' accent' : '') + '">'
      + '<div class="k-label">' + esc(o.label) + (o.hint ? '<span title="' + esc(o.hint) + '" style="cursor:help;color:#c3cad6">ⓘ</span>' : '') + '</div>'
      + '<div class="k-val">' + o.value + (o.unit ? '<small>' + o.unit + '</small>' : '') + '</div>'
      + (o.sub ? '<div class="k-sub">' + o.sub + '</div>' : '')
      + '</div>';
  }
  function segBar(seg, h) {
    const tot = sum(D.segs, (k) => seg[k]);
    if (!tot) return '<span class="sub2">—</span>';
    return '<div class="msb" style="height:' + (h || 6) + 'px">' + D.segs.map((k) => {
      const w = (seg[k] || 0) / tot * 100;
      return w > 0.4 ? '<i style="width:' + w.toFixed(2) + '%;background:' + SEG_COLOR[k] + '" title="' + k + ' ' + usd(seg[k]) + '"></i>' : '';
    }).join('') + '</div>';
  }
  function segLegend() {
    return '<div class="legend">' + D.segs.map((k) => '<span><i style="background:' + SEG_COLOR[k] + '"></i>' + k + '</span>').join('') + '</div>';
  }
  function verdictChip(v) { return v ? '<span class="chip ' + (VERDICT[v] || 'c-gray') + ' c-dot">' + v + '</span>' : '<span class="sub2">—</span>'; }
  function payChip(p) {
    if (!p) return '<span class="chip c-gray">无付款记录</span>';
    if (p.category === '已付款') return '<span class="chip c-ok c-dot">已付</span>';
    if (p.category === '待确认') return '<span class="chip c-gray c-dot">待确认</span>';
    const od = p.due && dparse(p.due) < TODAY;
    return '<span class="chip ' + (od ? 'c-bad' : 'c-warn') + ' c-dot">' + (od ? '待付·逾期' : '待付') + '</span>';
  }
  function supTag(s) {
    return '<span class="chip" style="background:' + (SUP_COLOR[s] || '#64748b') + '14;color:' + (SUP_COLOR[s] || '#64748b') + '">' + esc(s) + '</span>';
  }
  /* ARP = 仓库（American Retail Partner / 永立科技）的提柜账单，不是货代。
     有 ARP 的票在货代后面加一个小框，说明这票的卡派是仓库自己提柜、费用另有出处。 */
  function arpTag(s, out) {
    const tip = out
      ? 'ARP 提柜费未进货代账单，属账单外成本，单列不并入守恒'
      : 'ARP（永立科技）仓库提柜账单，已含在货代「派送/清关」内，不重复计';
    return '<i class="chip ' + (out ? 'arp-out' : 'arp') + '" style="font-style:normal;margin-left:4px" title="'
      + esc(tip) + '">' + (out ? 'ARP另付' : 'ARP') + '</i>';
  }
  function miniBars(rows, max) {
    const m = max || Math.max.apply(null, rows.map((r) => r.v).concat([1]));
    return rows.map((r) => '<div class="bar-line"><span class="lb" title="' + esc(r.label) + '">' + esc(r.label) + '</span>'
      + '<span class="track"><i style="width:' + Math.max(1, r.v / m * 100).toFixed(1) + '%;background:' + (r.color || '#2563eb') + '"></i></span>'
      + '<span class="v">' + (r.text || n0(r.v)) + '</span></div>').join('');
  }
  function emptyRow(cols, msg) { return '<tr><td colspan="' + cols + '"><div class="empty">' + (msg || '当前筛选无数据') + '</div></td></tr>'; }

  function downloadCsv(name, header, rows) {
    const esc2 = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const csv = '\ufeff' + [header.map(esc2).join(',')].concat(rows.map((r) => r.map(esc2).join(','))).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }

  /* ================================================================== 总览 */
  function viewOverview() {
    /* 折算口径：只有拿到账单月汇率的票才进「可折算」合计；
       达派思 4 票缺确认开航日，原币原样保留但不折算、不进趋势。 */
    const convList = S.filter((s) => isNum(s.showUsd));
    const showTotal = sum(convList, (s) => s.showUsd);
    const rmbTotal = sum(S, (s) => s.origRmb);
    const usdTotal = sum(S, (s) => s.origUsd);
    const noConv = S.filter((s) => !isNum(s.showUsd));
    const noConvRmb = sum(noConv, (s) => s.origRmb);
    const noConvUsd = sum(noConv, (s) => s.origUsd);
    const seg = segTotals(convList);
    const pend = pendingPays();
    const pendConv = sum(pend, (p) => p.折RMB);
    const od = overduePays();
    const openIssues = D.issues.filter((i) => i.判定 !== '已关闭');
    const doubt = D.issues.filter((i) => i.判定 === '存疑');
    const fcl = S.filter((s) => s.mode === 'FCL' && s.country === 'US' && isNum(s.showUsd));
    const avgFcl = fcl.length ? sum(fcl, (s) => s.showUsd) / fcl.length : 0;
    const noEta = S.filter((s) => !s.eta).length;
    const noCart = S.filter((s) => !s.cartage.length).length;

    const months = uniq(S.map((s) => s.month).filter(Boolean)).sort();
    const trend = months.map((m) => {
      const list = S.filter((s) => s.month === m);
      return { m: m, seg: segTotals(list), n: list.length };
    });

    const pods = uniq(S.map((s) => s.podGroup)).filter((p) => sum(S.filter((s) => s.podGroup === p), (s) => s.showUsd) > 0);
    const podRows = pods.map((p) => {
      const list = S.filter((s) => s.podGroup === p);
      return { label: (list[0] && list[0].podShort) || p, v: sum(list, (s) => s.showUsd), n: list.length };
    }).sort((a, b) => b.v - a.v);

    const supRows = SUPPLIERS.map((sp) => {
      const list = S.filter((s) => s.supplier === sp);
      return { label: sp, v: sum(list, (s) => s.showUsd), n: list.length, color: SUP_COLOR[sp] };
    }).filter((r) => r.v > 0).sort((a, b) => b.v - a.v);

    /* 待核事项：存疑优先，其次按金额，最后提示/关闭 */
    const rank = { '存疑': 0, '不合理': 0, '提示': 1, '已关闭': 2 };
    const recent = openIssues.slice().sort((a, b) => {
      const ra = rank[a.判定] - rank[b.判定];
      if (ra) return ra;
      return (Number(b.金额) || 0) - (Number(a.金额) || 0);
    }).slice(0, 8);

    const html = ''
      + '<div class="page-head"><div><h1>总览驾驶舱</h1>'
      + '<p>' + esc(D.meta.scope) + '　·　整理自《资料整理设计规范》阶段 0，费用金额与币种原样保留，展示 USD 仅为派生比较口径。</p></div>'
      + '<div style="display:flex;gap:8px"><button class="btn btn-ghost btn-sm" id="ov-tour">数据怎么读</button>'
      + '<button class="btn btn-primary btn-sm" id="ov-export">导出总览 CSV</button></div></div>'

      + '<div class="grid g6" style="margin-bottom:14px">'
      + kpiCard({ label: '总费用（可折算）', value: usd(showTotal), accent: true, sub: '原币 RMB ' + n2(rmbTotal) + ' ＋ USD ' + n2(usdTotal) + '<br>另 ' + noConv.length + ' 票缺开航日未折算' })
      + kpiCard({ label: '累计票数', value: n0(S.length), unit: '票',
        sub: '美整柜 ' + S.filter((s) => s.mode === 'FCL' && s.country === 'US').length
          + ' · 加整柜 ' + S.filter((s) => s.mode === 'FCL' && s.country !== 'US').length
          + ' · 美散货 ' + S.filter((s) => s.mode !== 'FCL').length })
      + kpiCard({ label: '待付款（折RMB）', value: n0(pendConv), unit: '', sub: pend.length + ' 票 · 逾期 ' + od.length + ' 票 · 另 ' + noConv.length + ' 票仅原币' })
      + kpiCard({ label: '存疑费用', value: n0(doubt.length), unit: '条', sub: '未关闭 ' + openIssues.length + ' 条 · 无一条判「不合理」' })
      + kpiCard({ label: '在办柜子', value: n0(D.tracking.length), unit: '柜',
        sub: (D.pendingStat ? D.pendingStat.loaded + ' 已装柜 / ' + D.pendingStat.notLoaded + ' 待装柜 · 预估 ' + usd(D.pendingStat.estTotal) : '在途/待订舱手工跟踪') })
      + kpiCard({ label: '美国单柜平均成本', value: usd(avgFcl), sub: '美国整柜 ' + fcl.length + ' 票均值' })
      + '</div>'

      + ((D.pendingStat && D.pendingStat.n) ? '<div class="note info" style="margin-bottom:14px"><div>'
        + '<b>另有 ' + D.pendingStat.n + ' 柜尚未出账</b>（东立信 ' + esc(D.pendingStat.asOf) + ' 清单：'
        + D.pendingStat.loaded + ' 柜已装柜 / ' + D.pendingStat.notLoaded + ' 柜待装柜，其中 '
        + (D.pendingStat.byStatus['已到港未出账'] || 0) + ' 柜已到港未出账）。'
        + '海运费报价 ' + usd(D.pendingStat.oceanUsd) + '，其他三段按同货代同港区历史估 ' + usd(D.pendingStat.estOther)
        + '，<b>预估总价 ' + usd(D.pendingStat.estTotal) + '</b>（' + usd(D.pendingStat.estLo) + '–' + usd(D.pendingStat.estHi) + '）。'
        + '这笔钱<b>不在本页任何合计里</b>——本页只统计已出账的 ' + S.length + ' 票。'
        + '<a href="#/transit" style="color:#1d4ed8">去在途柜子监控看明细 ›</a></div></div>' : '')

      + '<div class="grid g2-1" style="margin-bottom:14px">'
      + '<div class="card"><div class="card-h"><h3>月度费用结构</h3><span class="sub">按开航月归集 · 堆叠为四段＋整票一口价</span></div>'
      + '<div class="card-b"><div class="chart" id="c-trend" style="height:262px"></div>' + segLegend() + '</div></div>'
      + '<div class="card"><div class="card-h"><h3>费用段占比</h3><span class="sub">可折算口径</span></div>'
      + '<div class="card-b"><div class="chart" id="c-donut" style="height:238px"></div>'
      + '<div class="sub2" style="margin-top:4px">仅含可折算票。费用行全量口径为 ' + n0(showTotal + noConvUsd)
      + '（多出未折算票的 USD ' + n0(noConvUsd) + '）。</div></div></div>'
      + '</div>'

      + '<div class="grid g1-2" style="margin-bottom:14px">'
      + '<div class="card"><div class="card-h"><h3>目的港费用分布</h3><span class="sub">展示USD</span></div>'
      + '<div class="card-b">' + miniBars(podRows.slice(0, 7).map((r) => ({ label: r.label, v: r.v, text: n0(r.v) })))
      + '<div class="sub2" style="margin-top:8px">仅列可折算票；「目的港待核」1 票无金额，未列。</div></div></div>'
      + '<div class="card"><div class="card-h"><h3>货代主体分布</h3><span class="sub">展示USD · 括号为票数</span></div>'
      + '<div class="card-b">' + miniBars(supRows.map((r) => ({ label: r.label, v: r.v, color: r.color, text: n0(r.v) + '（' + r.n + '）' })))
      + '<div class="note" style="margin-top:9px"><div>达派思 4 票缺确认开航日，原币 USD ' + n2(noConvUsd) + ' / RMB ' + n2(noConvRmb)
      + ' 保留但未折算，故不在本图与月度趋势中。</div></div></div></div>'
      + '</div>'

      + '<div class="grid g2-1">'
      + '<div class="card"><div class="card-h"><h3>待核事项（未关闭）</h3>'
      + '<button class="btn btn-ghost btn-sm" data-route="audit">查看全部 ' + openIssues.length + ' 条</button></div>'
      + '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>提单号 / 单号</th><th>项目</th><th>规则</th><th class="r">金额</th><th>判定</th></tr></thead><tbody>'
      + (recent.length ? recent.map((i) => '<tr><td class="bl">' + esc(i.提单号) + '<small>' + esc(i.货代主体) + '</small></td>'
        + '<td>' + esc(i.异常项目) + '</td><td><span class="chip c-gray">' + i.规则编号 + '</span></td>'
        + '<td class="r">' + (isNum(i.金额) && Number(i.金额) > 0 ? n2(i.金额) + ' ' + esc(i.币种) : '—') + '</td>'
        + '<td>' + verdictChip(i.判定) + '</td></tr>').join('') : emptyRow(5, '没有未关闭事项'))
      + '</tbody></table></div></div>'

      + '<div class="card"><div class="card-h"><h3>数据完整度</h3><span class="sub">缺什么就显示缺</span></div><div class="card-b" style="display:flex;flex-direction:column;gap:11px">'
      + barLine('有卡派单据', S.length - noCart, S.length, '#14b8a6')
      + barLine('有实际到港日', S.length - noEta, S.length, '#0ea5e9')
      + barLine('有确认开航日', S.length - 4, S.length, '#6366f1')
      + barLine('有银行付款凭证', 0, S.length, '#94a3b8')
      + '<div class="note" style="margin-top:2px"><div>付款状态来自货代系统表与人工确认，<b>尚无银行流水</b>；汇率 15 个月为转引中间价月均，非一手。缺凭证的项目在平台一律留空，不补 0。</div></div>'
      + '</div></div>'
      + '</div>';

    $('#view').innerHTML = html;

    /* 图 */
    mkChart($('#c-trend'), {
      tooltip: Object.assign({ trigger: 'axis', axisPointer: { type: 'shadow' } }, TIP, {
        formatter: (ps) => {
          const it = trend[ps[0].dataIndex];
          let t = '<b>' + it.m + '</b>　' + it.n + ' 票<br/>';
          let total = 0;
          D.segs.forEach((k) => { if (it.seg[k] > 0) { total += it.seg[k]; t += '<span style="display:inline-block;width:7px;height:7px;border-radius:2px;background:' + SEG_COLOR[k] + ';margin-right:5px"></span>' + k + '　<b>' + n2(it.seg[k]) + '</b><br/>'; } });
          return t + '<span style="color:#667085">合计 ' + n2(total) + ' USD</span>';
        }
      }),
      grid: GRID,
      xAxis: Object.assign({ type: 'category', data: trend.map((t) => monthLabel(t.m)) }, AXIS, { splitLine: { show: false } }),
      yAxis: Object.assign({ type: 'value', name: 'USD', nameTextStyle: { color: '#98a2b3', fontSize: 10 } }, AXIS),
      series: D.segs.map((k, i) => ({
        name: k, type: 'bar', stack: 'a', barMaxWidth: 30,
        itemStyle: { color: SEG_COLOR[k], borderRadius: i === D.segs.length - 1 ? [3, 3, 0, 0] : 0 },
        data: trend.map((t) => Math.round(t.seg[k] || 0))
      }))
    });

    const donutData = D.segs.filter((k) => seg[k] > 0).map((k) => ({ name: k, value: Math.round(seg[k]), itemStyle: { color: SEG_COLOR[k] } }));
    mkChart($('#c-donut'), {
      tooltip: Object.assign({ trigger: 'item', formatter: (p) => p.name + '<br/><b>' + n2(p.value) + '</b> USD　' + p.percent + '%' }, TIP),
      series: [{
        type: 'pie', radius: ['58%', '80%'], center: ['50%', '48%'], avoidLabelOverlap: true,
        itemStyle: { borderColor: '#fff', borderWidth: 2 },
        label: { show: true, position: 'outside', fontSize: 10.5, color: '#667085', formatter: (p) => p.name + '\n' + p.percent + '%' },
        labelLine: { length: 8, length2: 8, lineStyle: { color: '#d6dce6' } },
        data: donutData
      }],
      graphic: [{
        type: 'text', left: 'center', top: '42%',
        style: { text: '合计', fill: '#98a2b3', fontSize: 10.5, align: 'center' }
      }, {
        type: 'text', left: 'center', top: '46%',
        style: { text: n0(showTotal), fill: '#0d1526', fontSize: 17, fontWeight: 600, align: 'center' }
      }]
    });

    $('#ov-export').onclick = () => downloadCsv('海运头程_总览_' + D.today + '.csv',
      ['指标', '数值', '口径'],
      [['总费用_展示USD', showTotal.toFixed(2), '原币按账单月汇率折算'],
      ['原币RMB合计', rmbTotal.toFixed(2), '未改动'],
      ['原币USD合计', usdTotal.toFixed(2), '未改动'],
      ['票数', S.length, '44 票'],
      ['待付款_折RMB', pendConv.toFixed(2), '缺开航 4 票未折算'],
      ['存疑条数', doubt.length, '未判不合理']].concat(
        D.segs.map((k) => ['费用段_' + k, (seg[k] || 0).toFixed(2), '展示USD'])));
    $('#ov-tour').onclick = () => openGlossary();
  }

  function barLine(label, v, total, color) {
    const pcv = total ? Math.min(100, v / total * 100) : 0;
    return '<div class="bar-line"><span class="lb">' + label + '</span><span class="track">'
      + '<i style="width:' + pcv.toFixed(1) + '%;background:' + color + '"></i></span>'
      + '<span class="v">' + v + '/' + total + '</span></div>';
  }

  /* ================================================================== 费用中心 */
  function filteredShipments() {
    const f = state.filters;
    const q = f.q.trim().toLowerCase();
    return S.filter((s) => {
      if (f.supplier && s.supplier !== f.supplier) return false;
      if (f.pod && s.podGroup !== f.pod) return false;
      if (f.month && s.month !== f.month) return false;
      if (f.issueOnly && !s.issueCount) return false;
      if (q) {
        const hay = [s.bl, s.order, s.container, s.vessel, s.voyage, s.shipCall, s.mbl, s.pod, s.supplier,
          s.link ? s.link.related.join(' ') + ' ' + s.link.relation + ' ' + (s.link.short || '') : '',
          s.arp ? s.arp.map((a) => a.container).join(' ') : ''].join(' ').toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
  }
  function filteredFees() {
    const f = state.filters;
    const q = f.q.trim().toLowerCase();
    const out = [];
    filteredShipments().forEach((s) => {
      s.fees.forEach((x) => {
        if (f.seg && x.seg !== f.seg) return;
        if (f.issueOnly && !x.flag) return;
        if (q && [s.bl, s.order, s.container, x.name, x.raw].join(' ').toLowerCase().indexOf(q) < 0) return;
        out.push(Object.assign({ _s: s }, x));
      });
    });
    const segRank = { '国内段费用': 0, '海运费': 1, '海外段费用': 2, '卡派费用': 3, '整票一口价': 4 };
    return out.sort((a, b) => {
      const d = (b._s.etd || '').localeCompare(a._s.etd || '');
      if (d) return d;
      return (segRank[a.seg] || 0) - (segRank[b.seg] || 0);
    });
  }

  /* ================================================================== 费用中心 · 柜票资料包
   * 一票柜 = 一个资料包。列表只展示档案完整性与状态；费用金额仍来自标准表，原币只读。
   * 与「采购价格数据中心」的打通走 window.HEADWAY_PROC / window.PDC 适配器，本文件不内置采购数据。
   */
  const PACK_ST = { '已归档': 'c-ok', '待复核': 'c-warn', '待补全': 'c-bad' };
  const BRIDGE = D.procBridge || {};
  const packList = () => S.filter((s) => s.pack);

  /* ---- 采购桥接适配器：采购侧按柜号 → 提单号 → 托单号 依次匹配 ---- */
  const PROC = (function () {
    const src = window.HEADWAY_PROC || window.PDC || null;
    if (!src || !src.shipments) return { on: false, list: [], orphan: [], count: 0, match: () => null };
    const contracts = src.contracts || [];
    const list = src.shipments.map((x) => {
      const files = x.files || {};
      return {
        id: x.id || '',
        container: String(x.container || '').trim(),
        bl: [].concat(x.bl || []).filter(Boolean).map(String),
        month: x.month || '',
        nPurchase: (files['采购'] || []).length,
        nCustoms: (files['报关'] || []).length,
        checklist: x.checklist || {},
        contractCount: x.contractCount != null ? x.contractCount
          : contracts.filter((c) => c.shipmentId === x.id).length,
        amount: x.amount != null ? x.amount : null
      };
    });
    const byC = new Map();
    const byB = new Map();
    list.forEach((p) => {
      if (p.container) byC.set(p.container.toUpperCase(), p);
      p.bl.forEach((b) => byB.set(b.toUpperCase(), p));
    });
    function match(s) {
      if (!s) return null;
      if (s.container && byC.has(String(s.container).toUpperCase())) return byC.get(String(s.container).toUpperCase());
      if (s.bl && byB.has(String(s.bl).toUpperCase())) return byB.get(String(s.bl).toUpperCase());
      return null;
    }
    const used = new Set();
    S.forEach((s) => { const p = match(s); if (p) used.add(p.id); });
    return { on: true, list, match, orphan: list.filter((p) => !used.has(p.id)), count: list.length };
  })();

  /* 采购侧匹配：优先用构建期快照（data.js 的 pack.proc），运行时若接了采购数据则以其为准 */
  function procOf(s) {
    if (!s) return null;
    if (PROC.on) {
      const rt = PROC.match(s);
      if (rt) return { runtime: true, matchBy: 'runtime', packs: [rt], containers: rt.container ? [rt.container] : [] };
    }
    const st = s.pack && s.pack.proc;
    return st && st.linked ? { runtime: false, matchBy: st.matchBy, packs: st.packs, containers: st.containers } : null;
  }
  /* 柜号：账单原值优先；其次人工建档的柜票关系（退运改配后柜号变了）；最后用采购资料包按提单号反查 */
  function contOf(s) {
    const p = (s && s.pack) || {};
    if (p.container) return { v: p.container, src: 'bill' };
    if (s && s.containerSrc === 'linkage' && s.container) return { v: s.container, src: 'linkage' };
    if (p.containerResolved) return { v: p.containerResolved, src: 'proc' };
    const pr = procOf(s);
    if (pr && pr.containers && pr.containers.length) return { v: pr.containers[0], src: 'proc' };
    return { v: '', src: 'none' };
  }
  /* 来源文件字段里可能带绝对路径，界面上只显示文件名 */
  function baseName(v) {
    const t = String(v == null ? '' : v).trim();
    if (!t) return '';
    return t.split('#')[0].split('!')[0].replace(/\\/g, '/').split('/').pop();
  }
  function packStatusChip(st) {
    return '<span class="chip ' + (PACK_ST[st] || 'c-gray') + ' c-dot">' + esc(st) + '</span>';
  }

  /* ---- 复核登记（本机）：只记「人已经看过并确认」，不改金额、不改档案、不删提示 ---- */
  const RV_KEY = 'HV_REVIEW_V1';
  function reviewsAll() {
    try { return JSON.parse(localStorage.getItem(RV_KEY) || '{}'); } catch (e) { return {}; }
  }
  function reviewOf(bl) { return reviewsAll()[bl] || null; }
  function saveReview(bl, rec) {
    const all = reviewsAll();
    if (rec) all[bl] = rec; else delete all[bl];
    try { localStorage.setItem(RV_KEY, JSON.stringify(all)); } catch (e) { }
  }
  /* 状态展示：已复核只覆盖「待复核」这一档（缺文件的仍显示待补全，两件事不混） */
  function packStatusView(s) {
    const st = (s.pack && s.pack.status) || '';
    const rv = reviewOf(s.bl);
    if (rv && st === '待复核') return { label: '已复核', cls: 'c-ok', raw: st, rv };
    return { label: st, cls: PACK_ST[st] || 'c-gray', raw: st, rv };
  }
  function packStatusOf(s) {
    const v = packStatusView(s);
    const tip = v.rv
      ? '本机已确认复核：' + v.rv.at + (v.rv.note ? '　备注：' + v.rv.note : '') + '（提示仍保留在页面上）'
      : (v.label === '待复核'
        ? '必传资料已齐，但有 ' + (s.issueCount || 0) + ' 条提示/存疑待你确认；在「提示与待核」点「确认复核」可标记已复核'
        : '');
    return '<span class="chip ' + v.cls + ' c-dot"' + (tip ? ' title="' + esc(tip) + '"' : '')
      + '>' + esc(v.label) + '</span>';
  }

  function meter(pct, cls) {
    return '<div class="meter ' + cls + '"><i style="width:' + Math.max(0, Math.min(100, Math.round(pct * 100))) + '%"></i></div>';
  }
  function packFiltered() {
    const f = state.filters;
    const q = f.q.trim().toLowerCase();
    return S.filter((s) => {
      if (!s.pack) return false;
      if (f.supplier && s.supplier !== f.supplier) return false;
      if (f.pod && s.podGroup !== f.pod) return false;
      if (f.month && s.month !== f.month) return false;
      if (f.issueOnly && !s.issueCount) return false;
      if (f.gapOnly && !s.pack.missing.length) return false;
      if (q) {
        const hay = [s.bl, s.order, s.container, s.vessel, s.voyage, s.shipCall, s.mbl, s.pod, s.supplier, s.pack.status,
          s.link ? s.link.related.join(' ') + ' ' + s.link.relation : '',
          s.arp ? s.arp.map((a) => a.container).join(' ') : '']
          .join(' ').toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
  }

  function viewExpenses() {
    if (state.expView === 'fee') { viewFeeLedger(); return; }
    const f = state.filters;
    const list = packFiltered().slice().sort((a, b) => (b.etd || '').localeCompare(a.etd || ''))
      .sort((a, b) => (b.month || '').localeCompare(a.month || ''));
    const all = packList();
    const pods = uniq(S.map((s) => s.podGroup));
    const months = uniq(all.map((s) => s.month).filter(Boolean)).sort().reverse();
    const cnt = { 已归档: 0, 待复核: 0, 待补全: 0 };
    let rvN = 0;
    list.forEach((s) => {
      const v = packStatusView(s);          /* 已复核的从「待复核」里移出，单独计数 */
      cnt[v.label] = (cnt[v.label] || 0) + 1;
      if (v.label === '已复核') rvN++;
    });
    const gapN = sum(list, (s) => s.pack.missing.length);
    const rmb = sum(list, (s) => s.origRmb);
    const usd0 = sum(list, (s) => s.origUsd);
    const hasRmb = list.some((s) => isNum(s.origRmb));
    const hasUsd = list.some((s) => isNum(s.origUsd));
    const linked = PROC.on ? list.filter((s) => procOf(s)).length : 0;

    const html = ''
      + '<div class="page-head"><div><h1>历史费用中心</h1>'
      + '<p>一票柜 = 一个资料包。账单、发票、报关、卡派文件按票归档，缺口直接标出；费用口径与原币金额不在本页改写。</p></div>'
      + '<div class="actions"><div class="seg-ctl">'
      + '<button class="' + (state.expView !== 'fee' ? 'on' : '') + '" data-exp="pack">资料包</button>'
      + '<button class="' + (state.expView === 'fee' ? 'on' : '') + '" data-exp="fee">费用行台账</button></div>'
      + '<button class="btn btn-ghost btn-sm" id="ex-export">导出清单</button></div></div>'

      + '<div class="grid g4" style="margin-bottom:14px">'
      + kpiCard({ label: '资料包', value: list.length + '<small>票</small>',
        sub: '覆盖 ' + uniq(list.map((s) => s.month).filter(Boolean)).length + ' 个账单月 · 全量 ' + all.length + ' 票' })
      + kpiCard({ label: '待复核', value: (cnt['待复核'] || 0) + '<small>票</small>',
        sub: '已复核 ' + rvN + ' · 待补全 ' + (cnt['待补全'] || 0) + ' · 已归档 ' + (cnt['已归档'] || 0), accent: true })
      + kpiCard({ label: '原币费用合计',
        value: (hasRmb ? '<span style="font-size:19px">¥' + n0(rmb) + '</span>' : '')
          + (hasUsd ? '<span style="font-size:16px;color:#667085"> / $' + n0(usd0) + '</span>' : ''),
        sub: '账单原币只读，未折算；单票折算见详情' })
      + kpiCard({ label: '必传缺口', value: gapN + '<small>项</small>',
        sub: gapN ? '缺费用账单等，不阻断查看' : '本次筛选无缺口' })
      + '</div>'

      + '<div class="card">'
      + '<div class="filters">'
      + '<div class="field">货代<select id="f-sup"><option value="">全部</option>' + SUPPLIERS.map((x) => '<option value="' + x + '"' + (f.supplier === x ? ' selected' : '') + '>' + x + '</option>').join('') + '</select></div>'
      + '<div class="field">目的港<select id="f-pod"><option value="">全部</option>' + pods.map((p) => {
        const t = (S.find((s) => s.podGroup === p) || {}).podShort || p;
        return '<option value="' + esc(p) + '"' + (f.pod === p ? ' selected' : '') + '>' + esc(t) + '</option>';
      }).join('') + '</select></div>'
      + '<div class="field">账单月<select id="f-month"><option value="">全部</option>' + months.map((m) => '<option value="' + m + '"' + (f.month === m ? ' selected' : '') + '>' + m + '</option>').join('') + '</select></div>'
      + '<input type="search" id="f-q" placeholder="柜号 / 提单号 / 托单号 / 船班号 / 主单" value="' + esc(f.q) + '" style="width:214px">'
      + '<label class="switch"><input type="checkbox" id="f-gap"' + (f.gapOnly ? ' checked' : '') + '><i></i>只看缺口</label>'
      + '<label class="switch"><input type="checkbox" id="f-issue"' + (f.issueOnly ? ' checked' : '') + '><i></i>只看异常</label>'
      + '<span style="margin-left:auto;font-size:11.5px;color:#98a2b3">命中 ' + list.length + ' 票'
      + (PROC.on ? ' · 采购已关联 ' + linked + ' 票' : '') + '</span>'
      + '</div>'
      + packTable(list)
      + '</div>'

      + '<div class="note" style="margin-top:14px"><div><b>资料口径</b>：档案内共 '
      + (D.packMeta ? D.packMeta.scannedFiles : '—') + ' 个原始文件，其中 '
      + (D.packMeta ? D.packMeta.ticketFiles : '—') + ' 个可归属到具体柜票，'
      + (D.packMeta ? D.packMeta.sharedFiles : '—') + ' 个是货代月度汇总（一份账单覆盖多票，不重复计入单票）。'
      + '「已具备」只代表档案里有对应文件，不代表金额已核准。'
      + '<a href="javascript:void(0)" id="open-bridge" style="color:#1d4ed8;margin-left:6px">采购打通接口说明 ›</a></div></div>'

      + shipLiftNote();

    $('#view').innerHTML = html;

    $('#f-sup').onchange = (e) => { f.supplier = e.target.value; render(); };
    $('#f-pod').onchange = (e) => { f.pod = e.target.value; render(); };
    $('#f-month').onchange = (e) => { f.month = e.target.value; render(); };
    $('#f-q').oninput = (e) => { f.q = e.target.value; render(); restoreFocus('#f-q'); };
    $('#f-gap').onchange = (e) => { f.gapOnly = e.target.checked; render(); };
    $('#f-issue').onchange = (e) => { f.issueOnly = e.target.checked; render(); };
    document.querySelectorAll('[data-exp]').forEach((b) => {
      b.onclick = () => { state.expView = b.dataset.exp; render(); };
    });
    document.querySelectorAll('[data-pack]').forEach((r) => {
      r.onclick = (e) => {
        if (e.target.closest('a') || e.target.closest('button')) return;
        openPack(r.dataset.pack);
      };
    });
    $('#open-bridge').onclick = openBridge;
    if (state.hl) {
      const bl = state.hl;
      const row = document.querySelector('[data-pack="' + bl.replace(/"/g, '') + '"]');
      if (row) {
        const y = row.getBoundingClientRect().top + window.scrollY - 130;
        window.scrollTo(0, Math.max(0, y));
        row.classList.add('hl');
        setTimeout(() => row.classList.remove('hl'), 2600);
        state.hl = null;
      } else {
        const f2 = state.filters;
        if (f2.q || f2.issueOnly || f2.gapOnly || f2.supplier || f2.pod || f2.month) {
          f2.q = ''; f2.issueOnly = false; f2.gapOnly = false; f2.supplier = ''; f2.pod = ''; f2.month = '';
          render({ keepScroll: true });
          return;
        }
      }
    }
    $('#ex-export').onclick = () => {
      downloadCsv('海运头程_柜票资料包清单.csv',
        ['账单月', '柜号', '柜号来源', '提单号', '托单号', '船班号', '主单B/L', '报关出口日', '开航日', '到港日', '到港依据', '海运天数', '货代', '目的港', '资料状态', '必传已具备', '必传总数', '缺口项', '票级文件数', '提柜/派送费USD', '提柜费来源', 'ARP提柜USD', 'ARP核对', '账单外成本USD', '关联票', '柜票关系', '异常条数', '采购关联'],
        list.map((s) => {
          const c = contOf(s);
          const pr = procOf(s);
          return [s.month, c.v, c.src === 'bill' ? '账单原件' : c.src === 'linkage' ? '柜票关系人工确认' : c.src === 'proc' ? '采购资料包反查' : '无',
            s.bl, s.order, s.shipCall || '', s.mbl || '', s.declExport ? d8(s.declExport) : '',
            s.etd || '', s.eta || '', s.etaSrc || '', s.transitDays != null ? s.transitDays : '',
            s.supplier, s.pod, s.pack.status,
            s.pack.reqOk, s.pack.reqTotal, s.pack.missing.join('、'), s.pack.fileCount,
            s.lift && isNum(s.lift.amt) ? s.lift.amt : '', (s.lift && s.lift.label) || '',
            s.arp && s.arp.length ? sum(s.arp, (a) => a.usd) : '',
            s.arp && s.arp.length ? s.arp.map((a) => a.status).join('；') : '无 ARP 提柜记录',
            s.arpOutside || '',
            s.link ? s.link.related.join('、') : '', s.link ? s.link.relation : '',
            s.issueCount,
            pr ? '已关联 ' + pr.packs.map((k) => k.id).join(' ; ') : '未关联'];
        }));
    };
  }

  /* 船班号与提柜费来源的覆盖口径（数据层算好，这里只排版） */
  function shipLiftNote() {
    const st = D.shipStat || null;
    if (!st) return '';
    const w = st.byWay || {};
    const miss = st.total - st.withCall;
    const ls = D.liftStat || {};
    const order = ['ARP仓库账单', '费用确认书', '推断得出', '无'];
    return '<div class="note info" style="margin-top:10px"><div>'
      + '<b>船班号</b>：' + st.withCall + ' / ' + st.total + ' 票已取到（报关单按柜号 '
      + (w['报关单·柜号'] || 0) + ' · 报关单按提单号 ' + (w['报关单·提单号'] || 0)
      + ' · 费用表 ' + (w['费用表'] || 0) + '），' + (miss ? '缺 ' + miss + ' 票待向货代索取；' : '')
      + '其中船名已解析 ' + st.named + ' 票、主单 B/L ' + st.withMbl + ' 票。'
      + (D.transitStat ? '<br><b>海运天数</b>：' + D.transitStat.n + ' / ' + D.transitStat.total + ' 票可算，'
        + '中位 ' + D.transitStat.median + ' 天 · 均值 ' + D.transitStat.avg + ' 天（'
        + D.transitStat.min + '–' + D.transitStat.max + ' 天），口径为 到港日 − 开航日；'
        + (D.transitStat.supplemented.length ? D.transitStat.supplemented.length + ' 票到港日按公开舱单补录（带「补」标）；' : '')
        + (D.transitStat.missing.length ? '缺 ' + D.transitStat.missing.length + ' 票（无开航日或无船班号）留空不猜。' : '') : '')
      + '<br><b>提柜费来源</b>：' + order.filter((k) => ls[k]).map((k) => {
        return liftChip(k) + ' ' + ls[k] + ' 票';
      }).join('　')
      + (D.arpStat && D.arpStat.n ? '<br><b>ARP 提柜账单逐柜核对</b>：'
        + D.arpStat.bills.length + ' 张月账单、' + D.arpStat.n + ' 柜、合计 ' + usd(D.arpStat.totalUSD)
        + '——已并入货代「派送/清关」' + D.arpStat.nInside + ' 柜 ' + usd(D.arpStat.insideUSD)
        + (D.arpStat.nOutside ? '；<span style="color:#b42318">账单外成本 ' + D.arpStat.nOutside + ' 柜 ' + usd(D.arpStat.outsideUSD)
          + '（' + D.arpStat.outside.map((o) => o.bl + ' / ' + o['柜号']).join('、') + '）</span>' : '')
        + (D.arpStat.nUnmatched ? '；<span style="color:#b42318">无对应海运票 ' + D.arpStat.nUnmatched + ' 柜 '
          + usd(D.arpStat.unmatched.reduce((a, u) => a + u.USD, 0)) + '（'
          + D.arpStat.unmatched.map((u) => u['柜号']).join('、') + '，柜号在 44 票和采购资料包里都查不到）</span>' : '') : '')
      + (function () {
        const lk = S.filter((x) => x.link);
        if (!lk.length) return '';
        const rels = uniq(lk.map((x) => x.link.relation));
        const conts = uniq(lk.map((x) => contOf(x).v).filter(Boolean));
        return '<br><b>柜票关系</b>：' + lk.length + ' 票有人工建档的跨票关系（' + rels.map(esc).join('、')
          + '），涉及柜号 ' + conts.map(esc).join('、')
          + '。这些票账单没写柜号，柜号按<b>柜票关系人工确认</b>显示（带「人工确认」标）；'
          + '两段运费各自成票、金额各自保留，不合并、不互相冲销。';
      })()
      + '<br><span class="sub2">提柜费来源只说明这笔钱从哪份单据来的：'
      + 'ARP仓库账单是逐柜原件；费用确认书里提柜费与清关合并一列、未单列；'
      + '推断得出是按常用价拆的测算，不能当付款依据。</span>'
      + '</div></div>';
  }

  function packTable(list) {
    return '<div class="tbl-wrap"><table class="tbl"><thead><tr>'
      + '<th style="width:74px">账单月</th><th>柜票</th><th>货代 / 目的港</th>'
      + '<th class="r">原币费用</th><th>文件</th><th style="width:132px">完整性</th>'
      + '<th>采购侧</th><th>状态</th><th></th></tr></thead><tbody>'
      + (list.length ? list.map((s) => {
        const p = s.pack;
        const pr = procOf(s);
        const cont = contOf(s);
        const nBill = p.slots.bill.count;
        const nInv = p.slots.invoice.count;
        const tone = p.status === '已归档' ? 'ok' : p.status === '待复核' ? 'warn' : 'bad';
        return '<tr class="clickable" data-pack="' + esc(s.bl) + '">'
          + '<td class="sub2 nowrap">' + esc(s.month || '缺开航日') + '</td>'
          + '<td><div class="pack-row">'
          + '<span class="pack-ico ' + tone + '">' + esc((cont.v || s.bl).replace(/[^0-9A-Za-z]/g, '').slice(0, 2) || '—') + '</span>'
          + '<div style="min-width:0"><div class="strong mono">' + esc(cont.v || '无柜号')
          + (cont.src === 'proc' ? '<i class="cmark" title="账单未写柜号，按提单号从采购资料包反查">采购</i>' : '')
          + (cont.src === 'linkage' ? '<i class="cmark" style="background:#fef0c7;color:#b54708" title="账单未写柜号，柜号来自柜票关系人工建档（' + esc((s.link && s.link.relation) || '') + '）">人工确认</i>' : '')
          + '</div>'
          + '<div class="sub2 mono">' + esc(s.bl) + '</div>'
          + (s.link && s.link.related && s.link.related.length
            ? '<div class="sub2" style="color:#b54708" title="' + esc(s.link.short || '') + '">⇄ ' + esc(s.link.relation)
              + '：' + esc(s.link.related.join('、')) + '</div>' : '')
          + (s.shipCall
            ? '<div class="sub2" style="color:#8b95a7" title="船班号来源：' + esc(s.shipMatch || '—')
              + (s.declExport ? '　报关出口 ' + esc(d8(s.declExport)) : '')
              + (s.mbl ? '　主单 ' + esc(s.mbl) : '') + '">' + esc(s.shipCall) + '</div>'
            : '<div class="sub2" style="color:#c3cad6" title="' + (s.link
              ? '该票从香港出境，没有大陆出口报关单，所以查不到船班号（属单据缺失，不是漏整理）；重出段航次需向货代索取'
              : '报关单与费用表都没有船班号，待向货代索取') + '">船班号待补</div>')
          + '</div></div></td>'
          + '<td>' + supTag(s.supplier) + (s.hasArp ? arpTag(s, s.arpOutside > 0) : '')
          + '<div class="sub2">' + esc(s.podShort) + ' · ' + esc(s.mode === 'FCL' ? '整柜' : s.mode)
          + (s.transitDays != null ? ' · <span style="color:#475467">' + s.transitDays + ' 天</span>' : '')
          + (s.etaSupp ? '<i class="cmark" style="background:#eef2ff;color:#4f46e5" title="到港日按公开舱单补录：' + esc(s.etaSupp.from_ || '') + '">补</i>' : '')
          + (s.inspected ? '<i class="cmark" style="background:#fef3f2;color:#b42318" title="目的港海关查验：查验费与滞箱费见费用明细，提柜日 ' + esc(s.pickup || '—') + '">查验</i>' : '')
          + '</div></td>'
          + '<td class="r tnum">' + (isNum(s.origUsd) ? '$' + n0(s.origUsd) : '')
          + (isNum(s.origRmb) ? (isNum(s.origUsd) ? '<div class="sub2">¥' + n0(s.origRmb) + '</div>' : '¥' + n0(s.origRmb)) : '')
          + (!isNum(s.origUsd) && !isNum(s.origRmb) ? '<span class="sub2">—</span>' : '') + '</td>'
          + '<td class="nowrap"><span class="tag ' + (nBill ? 'ok' : 'bad') + '">账单 ' + nBill + '</span>'
          + '<span class="tag ' + (nInv ? 'ok' : 'muted') + '">发票 ' + nInv + '</span>'
          + (p.missing.length ? '<span class="tag bad" title="缺：' + esc(p.missing.join('、')) + '">缺 ' + p.missing.length + '</span>' : '')
          + '</td>'
          + '<td>' + meter(p.reqTotal ? p.reqOk / p.reqTotal : 0, p.reqOk === p.reqTotal ? 'ok' : p.reqOk ? 'warn' : 'bad')
          + '<div class="sub2" style="margin-top:4px">' + p.reqOk + '/' + p.reqTotal + ' 必传已具备</div></td>'
          + '<td>' + (pr
            ? '<span class="tag ok">已关联</span><div class="sub2">' + pr.packs.length + ' 个资料包'
              + (pr.packs[0] && pr.packs[0].contractCount ? ' · ' + pr.packs[0].contractCount + ' 份合同' : '') + '</div>'
              + (pr.matchBy === 'bl' || pr.matchBy === 'bl-suffix' ? '<div class="sub2">按提单号</div>' : '')
            : '<span class="tag muted">未关联</span><div class="sub2">采购无此柜</div>') + '</td>'
          + '<td>' + packStatusOf(s)
          + (s.issueCount ? '<div class="sub2">' + s.issueCount + ' 条待核</div>' : '')
          + (p.status === '待复核' && reviewOf(s.bl) ? '<div class="sub2">' + esc(reviewOf(s.bl).at.slice(5)) + ' 复核</div>' : '')
          + '</td>'
          + '<td style="text-align:right;color:#c3cad6">›</td></tr>';
      }).join('') : emptyRow(9, '当前筛选没有资料包'))
      + '</tbody></table></div>';
  }

  function openPack(id) {
    location.hash = '#/pack/' + encodeURIComponent(id);
  }

  /* ------------------------------------------------------------ 采购打通接口说明 */
  function openBridge() {
    const b = BRIDGE;
    const IX = D.procIndex || { meta: {}, stat: {}, orphans: [], unmatched: [] };
    const st = IX.stat || {};
    const linked = S.filter((s) => procOf(s)).length;
    const rescued = S.filter((s) => contOf(s).src === 'proc').length;
    const rows = [
      ['匹配状态', '已匹配 ' + linked + ' / ' + S.length + ' 票（柜号 ' + (st.container || 0)
        + ' · 提单号 ' + (st.bl || 0) + ' · 后缀 ' + (st['bl-suffix'] || 0) + ' · 未匹配 ' + (st.none || 0) + '）'],
      ['柜号回填', rescued + ' 票账单没有柜号，显示的是采购资料包反查出来的柜号（标注「采购」）'
        + (S.filter((s) => contOf(s).src === 'linkage').length
          ? '；另有 ' + S.filter((s) => contOf(s).src === 'linkage').length
            + ' 票柜号变了（退运改配），按柜票关系人工确认的柜号显示（标注「人工确认」）' : '')],
      ['匹配顺序', '柜号 → 提单号 → 提单号后缀（如 2315711194 ⊂ OOLU2315711194，长度差 ≤ 5）'],
      ['采购侧规模', (IX.meta.sourceStats ? IX.meta.sourceStats.shipments : '—') + ' 个柜票资料包 · '
        + ((IX.meta.sourceStats && IX.meta.sourceStats.contracts) || '—') + ' 份合同'],
      ['数据快照', IX.meta.generatedAt + '（采购模块只读，不改采购文件）'],
      ['未出账柜', (IX.orphans || []).length + ' 个采购柜在本侧没有账单，按你的要求不伪造金额，只列出'],
    ];
    const un = IX.unmatched || [];
    openModal('采购 ↔ 海运 柜票匹配', ''
      + '<div class="note info" style="margin-bottom:12px"><div>两边都按柜整理：采购按柜建档，海运按票出账。'
      + '账单没写柜号时，用提单号去采购资料包反查柜号；采购有柜但本侧还没出账单的，单独列出。</div></div>'
      + '<table class="tbl"><tbody>' + rows.map((r) => '<tr><th style="width:110px">' + esc(r[0]) + '</th><td>' + esc(r[1]) + '</td></tr>').join('') + '</tbody></table>'
      + (un.length ? '<div class="dr-sec" style="margin-top:14px"><h4>未匹配到采购的 ' + un.length + ' 票</h4>'
        + un.map((u) => '<div class="note" style="margin-bottom:6px;display:block"><b class="mono">' + esc(u.bl) + '</b>'
          + '<span class="sub2" style="margin-left:8px">' + esc(u.supplier) + '</span></div>').join('')
        + '<div class="sub2" style="margin-top:4px">这几票采购资料库里没有对应柜票，多为散货或采购尚未建档，不做猜测填充。</div></div>' : '')
      + '<div class="dr-sec"><h4>采购有柜、本侧未出账单 ' + (IX.orphans || []).length + ' 个</h4>'
      + '<div class="up-list" style="max-height:260px;overflow:auto">'
      + (IX.orphans || []).slice(0, 40).map((o) => '<div class="up-i">'
        + '<span class="mono strong">' + esc(o.container || o.id) + '</span>'
        + '<span class="sub2">' + esc(o.month) + '</span>'
        + '<span class="sub2">' + (o.contractCount || 0) + ' 份合同 · ' + (o.nPurchase || 0) + ' 采购文件</span>'
        + '<span class="sub2" style="margin-left:auto">' + esc((o.bl || []).join(' / ')) + '</span></div>').join('')
      + '</div><div class="sub2" style="margin-top:6px">这些柜子采购侧资料已归档，海运账单还没到，所以本侧没有费用行——不是零费用。</div></div>'
      + '<div class="dr-sec"><h4>运行时接入（可选）</h4>'
      + '<pre class="code-blk">&lt;script src="../../海运与采购/采购模块/采购价格数据中心/data/pdc-data.js"&gt;&lt;/script&gt;\n'
      + '&lt;!-- 引入后 app.js 检测到 window.PDC，会用实时数据覆盖本页快照 --&gt;</pre>'
      + '<div class="sub2" style="margin-top:6px">当前页面用的是构建期快照；接实时数据后以实时为准。</div></div>');
  }

  /* ================================================================== 资料包详情 / 复核 */
  const UP_KEY = 'headway.uploads.v1';
  function uploadsOf(id) {
    try { return (JSON.parse(localStorage.getItem(UP_KEY) || '{}')[id]) || []; } catch (e) { return []; }
  }
  function saveUploads(id, arr) {
    let all = {};
    try { all = JSON.parse(localStorage.getItem(UP_KEY) || '{}'); } catch (e) { all = {}; }
    all[id] = arr;
    try { localStorage.setItem(UP_KEY, JSON.stringify(all)); } catch (e) { }
  }
  function bytes(n) {
    if (!isNum(n)) return '—';
    return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  }

  /* 原币费用：美元在前、字号最大（美元是主口径），人民币在后 */
  function moneyPair(s) {
    /* 0 不等于「有金额」：纯人民币票的 origUsd 是 0，不能渲染成「$0」抢占主位 */
    const usd = isNum(s.origUsd) && s.origUsd > 0 ? s.origUsd : null;
    const rmb = isNum(s.origRmb) && s.origRmb > 0 ? s.origRmb : null;
    /* 整数就不显示小数，有分就保留到分——原账单 12,256.24 或 10,353.55 被截成整数，
       对账时会差几分钱说不清，所以这里按值判断位数，不统一四舍五入 */
    const fx = (v) => (Math.abs(v - Math.round(v)) < 0.005 ? n0(v) : n2(v));
    const out = [];
    if (usd != null) out.push(['$' + fx(usd), true]);
    if (rmb != null) out.push(['¥' + fx(rmb), usd == null]);
    if (!out.length) return '—';
    return out.map(([t, big], i) => '<span style="font-size:' + (big ? 21 : 15) + 'px;'
      + (big ? '' : 'color:#667085') + (i ? ';margin-left:6px' : '') + '">' + t + '</span>').join('');
  }

  /* 柜子详情：把散落在票对象里的基本信息排成一组，不用来回翻抽屉。
     票头那行只有「账单月·货代·提单·目的港·托单」，柜型、航程、件重体、船名航次都在对象里但页面上看不到。 */
  function cabFacts(s, cont) {
    const cell = (label, val, note, miss) => '<div class="f' + (miss ? ' miss' : '') + '">'
      + '<b>' + esc(label) + '</b><em>' + esc(val == null || val === '' ? '—' : String(val)) + '</em>'
      + (note ? '<u>' + esc(note) + '</u>' : '') + '</div>';
    const num = (v, unit) => (isNum(v) ? n0(v) + (unit || '') : null);
    const contNote = cont.src === 'proc' ? '采购资料包反查' : cont.src === 'linkage' ? '人工建档确认' : '报关单';
    const etaNote = s.etaSupp ? '舱单补录 · ' + (s.etaSupp.pod || '') : (s.etaSrc || '账单到港日');
    // 一行 4 项、共 3 行（用户 2026-11-26 要求）：开航日/到港日/航程同一行，件数/毛重/体积同一行。
    // 顺序按「航线与箱型 → 时间 → 货量与单据」排，读起来是一句话：哪条船、什么时候、装了多少。
    const cells = [
      cell('起运港', s.origin, ''),
      cell('目的港', s.pod || s.podShort, s.country === 'CA' ? '加拿大' : ''),
      cell('柜型', s.mode === 'FCL' ? '整柜 · ' + (s.box || '—') : '散货 · ' + (s.box || 'LCL'), ''),
      cell('柜号', cont.v || '待核', cont.v ? contNote : ''),
      cell('开航日', s.etd || '待开船', s.etd ? '' : '总表未给'),
      cell('到港日', s.eta || '待核', s.eta ? etaNote : '缺到港日'),
      cell('航程', isNum(s.transitDays) ? s.transitDays + ' 天' : '不可算', isNum(s.transitDays) ? '到港 − 开航' : '缺开航或到港'),
      cell('船名 / 航次', s.shipCall || '待补', s.vesselSrc || ''),   /* 不用 shipBasis：那是一整条文件路径，撑垮卡片 */
      cell('件数', num(s.pieces, ' 件'), '', !isNum(s.pieces)),
      cell('毛重', num(s.gw, ' KG'), '', !isNum(s.gw)),
      cell('体积', num(s.cbm, ' CBM'), '', !isNum(s.cbm)),
      cell('主单 B/L', s.mbl || '待补', s.order ? '托单 ' + s.order : ''),
    ];
    return '<div class="card" style="margin-bottom:14px">'
      + '<div class="card-h"><h3>柜子详情</h3>'
      + '<span class="sub">船期与柜型信息，金额口径见下方费用明细</span></div>'
      + '<div class="card-b"><div class="facts">' + cells.join('') + '</div></div></div>';
  }

  /* 提示与待核：票头下方一条汇总。存疑与提示分开列（要做的动作不同）；
     口径说明统一压成末尾灰色小字，不跟标题抢位置。 */
  function packAlerts(s, p, pr) {
    const rows = [];
    const miss = (p && p.missing) || [];
    if (miss.length) rows.push(['bad', '必传资料缺 ' + miss.length + ' 项', miss.join('、'), '需补齐后才算资料完整', 'file']);
    const iss = s.issues || [];
    const doubt = iss.filter((i) => i.verdict === '存疑');
    const tips = iss.filter((i) => i.verdict === '提示');
    const closed = iss.filter((i) => i.verdict === '已关闭');
    if (doubt.length) {
      rows.push(['warn', '待核 ' + doubt.length + ' 条',
        doubt.map((i) => i.item + '（' + i.rule + '）').join('；'),
        '有缺口，需补凭证或向货代核实', 'issue']);
    }
    if (tips.length) {
      rows.push(['info', '提示 ' + tips.length + ' 条',
        tips.map((i) => i.item + '（' + i.rule + '）').join('；'),
        '金额已确认，仅列示供核', 'issue']);
    }
    /* 已关闭＝问题已澄清或已按最新账单冲正。以前并进「提示」里，会让人以为还挂着待办；
       现在单列一档，说明写清「已关闭」，避免核对时把历史项当新问题。 */
    if (closed.length) {
      rows.push(['ok', '已关闭 ' + closed.length + ' 条',
        closed.map((i) => i.item + '（' + i.rule + '）').join('；'),
        '已澄清或已冲正，保留记录供追溯，不需跟进', 'issue']);
    }
    if (s.arpOutside) rows.push(['warn', '账单外成本 US$' + n0(s.arpOutside),
      'ARP 提柜费未进本票货代账单', '算全成本要加，算对货代应付不要加', 'cartage']);
    if (s.etaSupp) rows.push(['info', '到港日按舱单补录 ' + (s.eta || ''),
      (s.etaSupp.pod || '') + ' · ' + (s.etaSupp.why || '非账单原值'), '属二手证据', null]);
    if (!s.shipCall) rows.push(['info', '船班号待补',
      '报关单与费用表都没有船班号', '待向货代索取', null]);
    if (p && p.status === '待补全' && !miss.length) rows.push(['info', '资料待补全',
      '必传项已齐，建议/可选槽位为空', '不影响对账，可后补', 'file']);

    const rv = reviewOf(s.bl);
    const pending = rows.length;
    const act = rv
      ? '<span class="pk-rvtag" title="' + esc(rv.at) + (rv.note ? '　备注：' + esc(rv.note) : '') + '">✓ 已复核 '
        + esc(rv.at.slice(5)) + '</span>'
        + '<button class="btn btn-ghost btn-sm" data-rv="undo">撤销</button>'
      : (pending ? '<button class="btn btn-primary btn-sm" data-rv="do">确认复核</button>' : '');

    if (!rows.length && !rv) return '';
    const cls = { bad: '#b42318', warn: '#b54708', info: '#1d4ed8', ok: '#0f766e' };
    const headSub = pending
      ? pending + ' 项待办 · ' + (rv ? '已复核，提示仍保留' : '逐条确认后可标记已复核')
      : '没有待办；当时确认过的提示仍保留';
    return '<div class="card pk-alerts" style="margin-bottom:14px">'
      + '<div class="card-h"><h3>提示与待核</h3>'
      + '<span class="sub" style="flex:1">' + headSub + '</span>'
      + '<div class="pk-rv">' + act + '</div></div>'
      + (rows.length ? '<div class="card-b" style="display:flex;flex-direction:column;gap:8px;padding-top:4px">'
        + rows.map((r) => '<div class="pk-al" style="border-left-color:' + cls[r[0]] + '">'
          + '<b class="pk-al-t" style="color:' + cls[r[0]] + '">' + esc(r[1]) + '</b>'
          + (r[2] ? '<span class="pk-al-d">' + esc(r[2]) + '</span>' : '')
          + (r[3] ? '<span class="pk-al-n">' + esc(r[3]) + '</span>' : '')
          + (r[4] ? '<button class="btn btn-ghost btn-sm" data-jump="' + r[4] + '">查看明细</button>' : '')
          + '</div>').join('')
        + '</div>' : '')
      + '</div>';
  }

  /* 复核弹窗：把「要复核什么」逐条摊开；确认后只记本机结论，不改数据 */
  function openReviewModal(s, p) {
    const iss = s.issues || [];
    const doubt = iss.filter((i) => i.verdict === '存疑');
    const miss = (p && p.missing) || [];
    const line = (i) => '<tr><td><span class="chip ' + (i.verdict === '存疑' ? 'c-warn' : 'c-gray') + '">'
      + esc(i.verdict) + '</span></td>'
      + '<td><b>' + esc(i.item) + '</b><div class="sub2">' + esc(i.rule) + ' ' + esc(i.ruleName || '') + '</div></td>'
      + '<td class="r tnum">' + (isNum(i.amt) ? esc(i.ccy) + ' ' + n2(i.amt) : '—') + '</td>'
      + '<td class="sub2">' + esc(i.memo || '') + '</td></tr>';
    openModal('复核 · ' + (s.bl || ''), ''
      + '<div class="note info" style="margin-bottom:12px"><div><b>复核要确认什么</b>：下面每条都已按规则核过金额——'
      + '要么是「金额已确认、只是高于常用价」（提示），要么是「还有缺口、要补凭证」（存疑）。'
      + '确认复核＝你已逐条看过并认可现有金额与口径，本票标记「已复核」；'
      + '<b>提示不会删除</b>，金额、原始档案、规则判定都不改动。</div></div>'
      + (miss.length ? '<h4>必传资料缺项</h4><p>' + esc(miss.join('、')) + '：补齐后才算资料完整，与金额复核分开。</p>' : '')
      + (iss.length ? '<h4>逐条明细（' + iss.length + ' 条）</h4>'
        + '<table class="tbl"><thead><tr><th style="width:62px">判定</th><th>异常项目</th>'
        + '<th class="r" style="width:112px">金额</th><th style="width:44%">说明</th></tr></thead><tbody>'
        + iss.map(line).join('') + '</tbody></table>' : '<p>本票没有异常记录。</p>')
      + (doubt.length ? '<div class="note warn" style="margin-top:12px"><div><b>注意</b>：其中 ' + doubt.length
        + ' 条是「存疑」。确认复核只代表你看过，<b>不代表缺口已补</b>；凭证到齐后要在待核事项里更新结论。</div></div>' : '')
      + '<h4 style="margin-top:14px">复核备注（可空）</h4>'
      + '<textarea id="rv-note" rows="2" placeholder="例如：与货代口头确认，税金按账单保留" '
      + 'style="width:100%;border:1px solid var(--line);border-radius:8px;padding:8px 10px;font-size:12.5px;font-family:inherit;resize:vertical"></textarea>'
      + '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">'
      + '<button class="btn btn-ghost" id="rv-cancel">取消</button>'
      + '<button class="btn btn-primary" id="rv-ok">确认已完成复核</button></div>');
    const nb = $('#rv-note');
    if (nb) nb.focus();
    $('#rv-cancel').onclick = closeModal;
    $('#rv-ok').onclick = () => {
      const note = (nb && nb.value || '').trim();
      const d = new Date();
      const z = (x) => String(x).padStart(2, '0');
      saveReview(s.bl, {
        at: d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate())
          + ' ' + z(d.getHours()) + ':' + z(d.getMinutes()),
        n: iss.length, doubt: doubt.length, miss: miss.length, note: note
      });
      closeModal();
      render({ keepScroll: true });
    };
  }

  /* 吸顶头高度：标签栏现在也在吸顶区内，滚动定位要把它让开 */
  function stickyH() {
    const h = $('#pk-head');
    return h ? h.getBoundingClientRect().height : 0;
  }
  function scrollUnderHead(el, gap) {
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - stickyH() - (gap == null ? 8 : gap);
    window.scrollTo(0, Math.max(0, top));
  }

  /* 标签切换：不调用整页重排的 scrollTo，改用「标签栏锚点」保持视觉位置 */
  function switchPackTab(key) {
    const bar = document.querySelector('.tabs');
    const before = bar ? bar.getBoundingClientRect().top : null;
    state.packTab = key;
    render({ keepScroll: true });
    const bar2 = document.querySelector('.tabs');
    if (before != null && bar2) {
      const d = bar2.getBoundingClientRect().top - before;
      if (Math.abs(d) > 1) window.scrollBy(0, d);
    }
  }

  function viewPack(id) {
    const s = S.find((x) => x.bl === id);
    if (!s || !s.pack) { location.hash = '#/expenses'; return; }
    const p = s.pack;
    const pr = procOf(s);
    const cont = contOf(s);
    const ups = uploadsOf(id);
    const tab = state.packTab || 'fee';
    const pct = p.reqTotal ? p.reqOk / p.reqTotal : 0;

    const slotHtml = (D.slotDef || []).map((def) => {
      const v = p.slots[def.key] || { ok: null, count: 0, files: [] };
      const isCross = def.tier === 'cross';
      const isRes = def.tier === 'reserved';
      const ok = isCross ? (pr ? true : null) : v.ok;
      const must = def.tier === 'required' || (def.tier === 'conditional' && v.required);
      const neutral = ok === null || (ok === false && !must);      /* 非必传且未具备 → 中性，不标红 */
      const cls = ok ? 'ok' : (ok === false && must) ? 'miss' : 'idle';
      const ic = ok ? '✓' : neutral ? '—' : '×';
      const tierText = { required: '必传', conditional: '卡派柜必传', suggested: '建议', optional: '可选', reserved: '预留', cross: '跨模块' }[def.tier] || '可选';
      const state2 = ok ? '已具备'
        : v.onlyRebuilt ? '仅重建件'
          : isRes ? '待补（预留）'
            : isCross ? '采购侧未关联'
              : must ? '缺少' : '未归档';
      return '<div class="slot ' + cls + (def.key === 'bill' ? ' primary' : '') + '"' + (v.count ? ' data-slot="' + def.key + '"' : '') + '>'
        + '<span class="ic">' + ic + '</span>'
        + '<div style="flex:1;min-width:0">'
        + '<div class="t">' + esc(def.label)
        + ' <span class="rq ' + (def.tier === 'required' ? 'req' : def.tier === 'suggested' ? 'sug' : def.tier === 'reserved' ? 'res' : def.tier === 'cross' ? 'cross' : 'opt') + '">' + tierText + '</span></div>'
        + '<div class="d">' + state2 + (v.count ? ' · ' + v.count + ' 份' : '') + '</div>'
        + '<div class="d2">' + esc(def.desc) + '</div>'
        + '</div></div>';
    }).join('');

    const tabDef = [
      ['fee', '费用明细', s.fees.length],
      ['cartage', '卡派对照', s.cartage.length],
      ['pay', '付款与账期', s.payment ? 1 : 0],
      ['issue', '待核事项', s.issues.length],
      ['file', '文件清单', p.fileCount],
      ['proc', '采购侧', pr ? pr.packs.length : 0]
    ];

    $('#view').innerHTML = ''
      + '<div class="pk-head" id="pk-head">'
      + '<div class="page-head pk-ph"><div><h1>' + esc(cont.v || s.bl) + ' ' + packStatusOf(s)
      + (cont.src === 'proc' ? ' <i class="cmark lg" title="账单未写柜号，按提单号从采购资料包反查">柜号来自采购</i>' : '')
      + (cont.src === 'linkage' ? ' <i class="cmark lg" style="background:#fef0c7;color:#b54708" title="账单未写柜号，柜号来自柜票关系人工建档">柜号人工确认</i>' : '') + '</h1>'
      + '<p>' + esc(s.month || '缺开航日') + ' 账单 · ' + esc(s.supplier)
      // 有 ARP 提柜账单的票，货代后面标明「+ ARP」：卡派不是货代派送，是仓库提柜
      + (s.hasArp ? arpTag(s, s.arpOutside > 0) : '')
      + ' · 提单 ' + esc(s.bl)
      + ' · ' + esc(s.podShort) + (s.order ? ' · 托单 ' + esc(s.order) : '') + '</p></div>'
      + '<div class="actions"><button class="btn btn-ghost btn-sm" id="pk-drawer">费用抽屉</button>'
      + '<button class="btn btn-primary btn-sm" id="pk-upload">上传资料</button></div></div>'
      + '<div class="tabs pk-tabs">' + tabDef.map(([k, label, n]) => '<button class="' + (tab === k ? 'on' : '') + '" data-tab="' + k + '">'
        + label + (n ? ' <span class="tnum" style="opacity:.6">' + n + '</span>' : '') + '</button>').join('') + '</div>'
      + '</div>'

      + '<div class="grid g4" style="margin-bottom:14px">'
      + kpiCard({ label: '原币费用',
        value: moneyPair(s),
        // 票级是「原币直接折」，行级是「逐行折完再相加」，两者会差几分钱。
        // 同屏出现两个数字必须说清，否则看着像算错。
        sub: '展示USD ' + (isNum(s.showUsd) ? n2(s.showUsd) : '待折算')
          + (feeRowDiff(s) ? '（逐行合计 ' + n2(feeRowSum(s)) + '）' : '')
          + ' · 账单月 ' + (s.month || '—') })
      + kpiCard({ label: '费用行', value: s.fees.length + '<small>行</small>', sub: '四段 + 整票一口价，来源逐行可追' })
      + kpiCard({ label: '必传完整度', value: p.reqOk + '/' + p.reqTotal, sub: p.missing.length ? '缺：' + p.missing.join('、') : '必传项已齐', accent: true })
      + kpiCard({ label: '卡派 / 待核', value: (s.cartage.length || 0) + ' / ' + (s.issueCount || 0), sub: '卡派柜 ' + (s.cartage.length ? '已对照 ARP' : '非卡派') })
      + '</div>'

      + cabFacts(s, cont)

      + packAlerts(s, p, pr)

      + (s.link ? '<div class="card" style="margin-bottom:14px">'
        + '<div class="card-h"><h3>柜票关系：' + esc(s.link.relation) + '</h3>'
        + '<span class="sub">柜号按人工建档确认 · 两段运费各自成票</span></div>'
        + '<div class="card-b">' + linkBlock(s, true) + '</div></div>' : '')

      + '<div class="grid g1-2" style="margin-bottom:14px;align-items:start">'
      + '<div class="card"><div class="card-h"><h3>资料完整性</h3><span class="sub">' + (D.slotDef || []).length + ' 个槽位</span></div>'
      + '<div class="card-b"><div class="slots">' + slotHtml + '</div>'
      + '<div class="sub2" style="margin-top:10px">勾选状态来自档案扫描结果；「采购合同」为跨模块槽位，不在本页上传。</div></div></div>'

      + '<div class="card"><div class="card-h"><h3>上传资料</h3>'
      + '<span class="sub">PDF / JPG / PNG / OFD，≤ 50MB，文件名需含本票柜号或提单号</span></div>'
      + '<div class="card-b">'
      + '<div class="drop" id="pk-drop"><b>拖拽文件到此处，或点击选择</b><span>文件名须含 ' + esc([cont.v, s.bl].filter(Boolean).join(' 或 ')) + '</span></div>'
      + '<input type="file" id="pk-file" multiple accept=".pdf,.jpg,.jpeg,.png,.ofd" style="display:none">'
      + '<div id="pk-up-list">' + upListHtml(ups) + '</div>'
      + '<div class="note info" style="margin-top:10px"><div>仅做文件级校验（格式 / 大小 / 命名 / 重复），不解析正文、不做 OCR。'
      + '登记结果保存在本机浏览器，不会上传到服务器，也不改动档案内的原始文件。</div></div>'
      + '</div></div></div>'

      + '<div class="card">'
      + '<div class="card-b" id="pk-tab">' + packTabBody(s, tab, pr) + '</div>'
      + '</div>'

      + '<div class="note" style="margin-top:14px"><div><b>溯源</b>：原始账单 <span class="mono">' + esc(baseName(s.srcFile))
      + '</span>　·　汇总底表 ' + esc(D.meta.source) + ' · ' + esc(s.sheet) + ' 第 ' + s.row + ' 行'
      + (pr && pr.packs[0] ? '　·　采购资料包 <span class="mono">' + esc(pr.packs[0].id) + '</span>' : '') + '</div></div>';

    $('#pk-drawer').onclick = () => openTicket(s.bl);
    const headEl = $('#pk-head');
    if (state._pkScroll) window.removeEventListener('scroll', state._pkScroll);
    if (headEl) {
      const onScroll = () => headEl.classList.toggle('stuck', window.scrollY > 8);
      onScroll();
      window.addEventListener('scroll', onScroll, { passive: true });
      state._pkScroll = onScroll;
    }
    document.querySelectorAll('[data-tab]').forEach((b) => {
      b.onclick = () => switchPackTab(b.dataset.tab);
    });
    document.querySelectorAll('.slot[data-slot]').forEach((n) => {
      n.onclick = () => switchPackTab('file');
    });
    bindUpload(s, p);

    const tabsEl = $('#pk-tab');
    if (tabsEl) tabsEl.querySelectorAll('[data-file-rel]').forEach((b) => {
      b.onclick = () => {
        const rel = b.dataset.fileRel;
        if (navigator.clipboard) navigator.clipboard.writeText(rel);
        b.textContent = '已复制';
        setTimeout(() => { b.textContent = '复制路径'; }, 1400);
      };
    });
    const pb = $('#pk-bridge');
    if (pb) pb.onclick = openBridge;
    document.querySelectorAll('#view [data-open]').forEach((n) => {
      n.onclick = () => openTicket(n.dataset.open);
    });
    document.querySelectorAll('[data-jump]').forEach((b) => {
      b.onclick = () => jumpToTab(b.dataset.jump);
    });
    document.querySelectorAll('[data-rv]').forEach((b) => {
      b.onclick = () => {
        if (b.dataset.rv === 'do') { openReviewModal(s, p); return; }
        saveReview(s.bl, null);
        render({ keepScroll: true });
      };
    });
  }

  /* 「查看明细」：切到对应标签页并把内容滚到吸顶头下方 */
  function jumpToTab(tab) {
    state.packTab = tab;
    render({ keepScroll: true });
    requestAnimationFrame(() => scrollUnderHead($('#pk-tab'), 14));
  }

  function upListHtml(ups) {
    if (!ups.length) return '';
    return '<div class="up-list"><div class="up-h">本次会话已登记 ' + ups.length + ' 个文件</div>'
      + ups.map((u) => '<div class="up-i"><span class="tag ' + (u.status === 'ok' ? 'ok' : 'bad') + '">' + esc(u.typeLabel || '未分类') + '</span>'
        + '<span class="up-n">' + esc(u.name) + '</span><span class="sub2">' + bytes(u.size) + '</span>'
        + '<span class="sub2">' + esc(u.msg || '校验通过') + '</span>'
        + '<button class="btn btn-ghost btn-sm" data-rm="' + esc(u.name) + '">移除</button></div>').join('')
      + '</div>';
  }

  function bindUpload(s, p) {
    const drop = $('#pk-drop');
    const fi = $('#pk-file');
    const list = $('#pk-up-list');
    if (!drop || !fi) return;
    const pick = () => fi.click();
    drop.onclick = pick;
    $('#pk-upload').onclick = pick;
    drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); handle(e.dataTransfer.files); };
    fi.onchange = () => handle(fi.files);

    list.querySelectorAll('[data-rm]').forEach((b) => {
      b.onclick = () => {
        saveUploads(s.bl, uploadsOf(s.bl).filter((u) => u.name !== b.dataset.rm));
        list.innerHTML = upListHtml(uploadsOf(s.bl));
        bindUpload(s, p);
      };
    });

    function handle(files) {
      const keys = [p.container, p.containerResolved, s.bl, s.order].filter(Boolean);
      const cur = uploadsOf(s.bl);
      const results = [];
      Array.prototype.forEach.call(files, (f) => {
        const ext = (f.name.split('.').pop() || '').toLowerCase();
        const allow = ['pdf', 'jpg', 'jpeg', 'png', 'ofd'];
        let status = 'ok', msg = '', typeLabel = '其他资料';
        if (['xls', 'xlsx', 'csv'].indexOf(ext) >= 0) { status = 'bad'; msg = '账单与发票不接受 Excel / CSV，请提供 PDF 或扫描件'; }
        else if (allow.indexOf(ext) < 0) { status = 'bad'; msg = '不支持的格式 .' + ext + '，仅接受 PDF / JPG / PNG / OFD'; }
        else if (f.size > 50 * 1024 * 1024) { status = 'bad'; msg = '超过 50MB 上限'; }
        else if (!keys.some((k) => f.name.indexOf(k) >= 0)) { status = 'bad'; msg = '文件名未包含本票柜号/提单号/托单号'; }
        if (/发票|INVOICE/i.test(f.name)) typeLabel = '货代发票';
        else if (/报关|放行/.test(f.name)) typeLabel = '报关/放行件';
        else if (/提柜|卡派/.test(f.name)) typeLabel = '卡派提柜账单';
        else if (/费用确认|账单|对账/.test(f.name)) typeLabel = '费用账单';
        if (status === 'ok' && cur.some((u) => u.name === f.name)) { msg = '同名文件已登记，将保留最新一份'; }
        results.push({ name: f.name, size: f.size, status: status, msg: msg, typeLabel: typeLabel, at: new Date().toISOString() });
      });
      /* 只登记通过校验的文件；未通过的只在校验弹窗里提示，不进档案清单 */
      const okOnes = results.filter((r) => r.status === 'ok');
      const next = cur.filter((u) => !okOnes.some((r) => r.name === u.name)).concat(okOnes);
      saveUploads(s.bl, next);
      list.innerHTML = upListHtml(next);
      bindUpload(s, p);
      const bad = results.filter((r) => r.status !== 'ok');
      if (bad.length) {
        openModal('有文件未通过校验', '<div class="up-list">' + bad.map((b) => '<div class="up-i"><span class="tag bad">未通过</span>'
          + '<span class="up-n">' + esc(b.name) + '</span><span class="sub2">' + esc(b.msg) + '</span></div>').join('') + '</div>');
      }
    }
  }

  function packTabBody(s, tab, pr) {
    const p = s.pack;
    const cont = contOf(s);
    if (tab === 'cartage') {
      if (!s.cartage.length) return '<div class="empty">本票不是卡派柜，没有卡派对照记录</div>';
      return '<table class="tbl"><thead><tr><th>柜号</th><th>账期月</th><th>路线</th><th class="r">实际 USD</th>'
        + '<th class="r">ARP 标准</th><th class="r">差异</th><th>并入口径</th><th>匹配</th></tr></thead><tbody>'
        + s.cartage.map((c) => '<tr><td class="mono">' + esc(c.container) + '</td><td class="sub2">' + esc(c.month) + '</td>'
          + '<td>' + esc(c.route) + '</td><td class="r tnum">' + n2(c.actual) + '</td><td class="r tnum sub2">' + n2(c.std) + '</td>'
          + '<td class="r tnum ' + (isNum(c.diff) && c.diff > 0 ? 'up' : 'down') + '">' + (isNum(c.diff) ? (c.diff > 0 ? '+' : '') + n2(c.diff) : '—') + '</td>'
          + '<td class="sub2">' + esc(c.merge) + '</td><td class="sub2">' + esc(c.status) + '</td></tr>').join('')
        + '</tbody></table>'
        + '<div class="note" style="margin-top:10px"><div>卡派金额为账单原值（USD），ARP 标准价来自基础配置；差异不做自动判罚，需看差异原因。</div></div>';
    }
    if (tab === 'pay') {
      if (!s.payment) return '<div class="empty">本票在付款计划表中没有对应记录</div>';
      const p2 = s.payment;
      return '<dl class="kv">'
        + kv('付款类别 / 状态', p2.category + ' · ' + p2.status)
        + kv('到期日', (p2.due || '待确认') + (isNum(p2.days) ? '（距到期 ' + p2.days + ' 天）' : ''))
        + kv('人民币 / 美元', (p2.rmb ? n2(p2.rmb) : '—') + ' / ' + (p2.usd ? n2(p2.usd) : '—'))
        + kv('折 RMB', n2(p2.conv)) + kv('原始单据号', p2.origin)
        + '</dl>' + (p2.note ? '<div class="note" style="margin-top:9px"><div>' + esc(p2.note) + '</div></div>' : '');
    }
    if (tab === 'issue') {
      if (!s.issues.length) return '<div class="empty">本票没有差异记录</div>';
      return s.issues.map((i) => '<div class="note' + (i.verdict === '存疑' ? ' warn' : '') + '" style="margin-bottom:7px;display:block">'
        + '<div style="display:flex;gap:7px;align-items:center;margin-bottom:3px">' + verdictChip(i.verdict)
        + '<b>' + esc(i.item) + '</b><span class="chip c-gray">' + esc(i.rule) + '</span>'
        + (isNum(i.amt) && Number(i.amt) > 0 ? '<span style="margin-left:auto" class="tnum">' + n2(i.amt) + ' ' + esc(i.ccy) + '</span>' : '') + '</div>'
        + '<div class="issue-memo">' + esc(i.memo) + '</div></div>').join('');
    }
    if (tab === 'file') {
      const own = [];
      (D.slotDef || []).forEach((def) => {
        const v = p.slots[def.key] || { files: [] };
        v.files.forEach((f) => own.push(Object.assign({ slot: def.label }, f)));
      });
      const trustChip = (t) => t === '原件' ? '<span class="chip c-ok">原件</span>'
        : t === '拆分原件' ? '<span class="chip c-teal">拆分原件</span>'
        : t === '非原件' ? '<span class="chip c-warn">重建件</span>' : '';
      const verOf = (f) => f.match === 'archive' ? '逐票归档'
        : (f.match === 'source' || f.match === 'source-fuzzy' ? '标准表登记' : '文件名匹配');
      const rows = own.map((f) => '<tr><td><span class="chip c-gray">' + esc(f.slot) + '</span></td>'
        + '<td class="mono" style="max-width:420px;overflow:hidden;text-overflow:ellipsis">'
        + (f.trust ? trustChip(f.trust) + ' ' : '') + esc(f.name) + '</td>'
        + '<td class="sub2 nowrap">' + bytes(f.size) + '</td>'
        + '<td class="sub2">' + verOf(f) + '</td>'
        + '<td style="text-align:right"><button class="btn btn-ghost btn-sm" data-file-rel="' + esc(f.rel) + '">复制路径</button></td></tr>').join('');
      const shared = (p.supFiles || []).map((f) => '<tr><td><span class="chip c-gray">货代月账</span></td>'
        + '<td class="mono" style="max-width:420px;overflow:hidden;text-overflow:ellipsis">' + esc(f.name) + '</td>'
        + '<td class="sub2 nowrap">' + bytes(f.size) + '</td><td class="sub2">跨票共享</td>'
        + '<td style="text-align:right"><button class="btn btn-ghost btn-sm" data-file-rel="' + esc(f.rel) + '">复制路径</button></td></tr>').join('');
      return '<table class="tbl"><thead><tr><th style="width:110px">槽位</th><th>文件</th><th>大小</th><th>归属依据</th><th></th></tr></thead><tbody>'
        + (rows || '<tr><td colspan="5"><div class="empty">本票没有可归属的文件</div></td></tr>')
        + shared + '</tbody></table>'
        + '<div class="note" style="margin-top:10px"><div>「货代月账」是该货代的月度汇总文件，一份覆盖多票，列出供追溯但<b>不重复计入</b>单票文件数。</div>'
        + '<div style="margin-top:4px">文件名前的标签是凭证可信度：<span class="chip c-ok">原件</span> 与货代来件字节一致；'
        + '<span class="chip c-teal">拆分原件</span> 从多票合表按票拆分、内容未改；'
        + '<span class="chip c-warn">重建件</span> 无原发确认书，按同版式重建，<b>不得作为付款依据</b>。</div></div>';
    }
    if (tab === 'proc') {
      const keyRows = '<table class="tbl" style="margin-top:12px"><thead><tr><th>打通键</th><th>本票取值</th><th>匹配结果</th></tr></thead><tbody>'
        + '<tr><td class="mono">账单柜号</td><td class="mono">' + esc(p.container || '（账单未写）') + '</td>'
        + '<td class="sub2">' + (p.container ? '有柜号，优先按柜号匹配' : '缺失 → 回退提单号') + '</td></tr>'
        + '<tr><td class="mono">提单号</td><td class="mono">' + esc(s.bl) + '</td>'
        + '<td class="sub2">' + (pr ? { container: '按柜号命中', bl: '按提单号命中', 'bl-suffix': '按提单号后缀命中', runtime: '运行时匹配' }[pr.matchBy] || '命中' : '采购侧无此提单号') + '</td></tr>'
        + '<tr><td class="mono">采购反查柜号</td><td class="mono">' + esc(cont.src === 'proc' ? cont.v : '—') + '</td>'
        + '<td class="sub2">' + (cont.src === 'proc' ? '账单未写柜号，显示采购侧柜号' : '无需回填') + '</td></tr>'
        + '</tbody></table>';
      if (!pr) {
        return '<div class="note"><div><b>采购侧没有匹配到本票。</b>已按 柜号 → 提单号 → 提单号后缀 三级尝试，'
          + '采购资料库里没有对应柜票（常见于该柜采购资料尚未建档，或本票是散货/私人地址柜）。</div></div>' + keyRows;
      }
      const cards = pr.packs.map((k) => '<div class="pp-card">'
        + '<div class="pp-h"><b class="mono">' + esc(k.container || k.id) + '</b>'
        + '<span class="tag info">' + esc(k.month) + ' 采购</span>'
        + (k.fullConfirmed ? '<span class="tag ok">资料齐</span>' : '<span class="tag warn">待补</span>')
        + '</div>'
        + '<div class="pp-b">'
        + '<span>合同 <b>' + (k.contractCount || 0) + '</b> 份</span>'
        + '<span>采购文件 <b>' + (k.nPurchase || 0) + '</b> 份</span>'
        + '<span>报关 <b>' + (k.nCustoms || 0) + '</b> 份</span>'
        + (isNum(k.purchaseTotalCNY) ? '<span>采购额 <b>¥' + n0(k.purchaseTotalCNY) + '</b></span>' : '')
        + '</div>'
        + '<div class="pp-f mono">' + esc(k.id) + '</div>'
        + (k.missingNote ? '<div class="pp-f sub2">' + esc(k.missingNote) + '</div>' : '')
        + '</div>').join('');
      return '<div class="note info" style="margin-bottom:12px"><div><b>已关联 ' + pr.packs.length + ' 个采购资料包</b>'
        + (pr.runtime ? '（实时读取）' : '（采购数据快照 ' + ((D.procIndex && D.procIndex.meta && D.procIndex.meta.generatedAt) || '—') + '）')
        + '。采购按柜建档，海运账单按票出账，两边靠柜号/提单号对上。</div></div>'
        + cards
        + '<div class="note" style="margin-top:12px"><div>只做<b>资料关联与柜号回填</b>：采购侧合同额、报关额与海运账单口径不同，不在本页对账，也不改写任何金额。</div></div>'
        + keyRows;
    }
    /* fee */
    if (!s.fees.length) return '<div class="empty">本票没有费用明细行</div>';
    /* 四大项分类固定顺序：国内段 → 海运费 → 海外段 → 卡派；「整票一口价」是账单汇总项，排最后 */
    const GRP = ['国内段费用', '海运费', '海外段费用', '卡派费用'];
    const extra = uniq(s.fees.map((x) => x.seg)).filter((k) => GRP.indexOf(k) < 0);
    const TOT = sum(s.fees, (x) => x.usd) || 0;
    const pctOf = (v) => (TOT > 0 && isNum(v) ? (v / TOT * 100) : null);
    const pctTxt = (v) => (pctOf(v) == null ? '—' : (pctOf(v) < 0.05 && v > 0 ? '<0.1' : pctOf(v).toFixed(1)) + '%');
    /* 组内原币合计：同一组可能混币种（拖车人民币、海运美元），按币种分别加，不折算 */
    const SYM = { CNY: '¥', USD: '$', HKD: 'HK$', EUR: '€', GBP: '£' };
    const ccySum = (rs) => {
      const g = new Map();
      rs.forEach((x) => { g.set(x.ccy, (g.get(x.ccy) || 0) + (isNum(x.amt) ? x.amt : 0)); });
      if (!g.size) return '<span class="sub2">—</span>';
      return Array.from(g.entries()).map(([c, v]) =>
        (SYM[c] || c + ' ') + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      ).join('<span class="sub2"> · </span>');
    };
    return '<table class="tbl fee-tbl"><thead><tr><th>费用段</th><th>名目</th><th>币种</th><th class="r">原币金额</th>'
      + '<th class="r">展示USD</th><th class="r" title="该行展示USD ÷ 本票展示USD 合计">占比</th>'
      + '<th>来源</th><th>分摊</th><th>规则</th></tr></thead><tbody>'
      + GRP.concat(extra).map((seg) => {
        const rs = s.fees.filter((x) => x.seg === seg);
        if (!rs.length) return '';
        const gUsd = sum(rs, (x) => x.usd);
        const nArp = rs.filter((x) => x.arp).length;
        return '<tr class="seg-band"><td colspan="3">'
          + '<span class="seg-dot" style="background:' + (SEG_COLOR[seg] || '#98a2b3') + '"></span>'
          + '<b>' + esc(seg) + '</b> <span class="sub2">' + rs.length + ' 行'
          + (nArp ? '（含 ARP 提柜 ' + nArp + ' 项）' : '')
          + (GRP.indexOf(seg) < 0 ? ' · 账单汇总项，未拆到具名科目' : '') + '</span></td>'
          + '<td class="r tnum">' + (rs.length > 1 ? ccySum(rs) : '<span class="sub2">—</span>') + '</td>'
          + '<td class="r tnum">' + n2(gUsd) + '</td>'
          + '<td class="r tnum sub2">' + pctTxt(gUsd) + '</td>'
          + '<td colspan="3"></td></tr>'
          + rs.map((x) => {
            const codes = x.rule ? uniq(x.rule.match(/R\d/g) || []) : [];
            return '<tr>'
              + '<td><span class="chip" style="background:' + (SEG_COLOR[seg] || '#98a2b3') + '12;color:' + (SEG_COLOR[seg] || '#667085') + '">' + esc(x.seg) + '</span></td>'
              + '<td>' + esc(x.name) + (x.arp ? ' ' + arpTag(null, x.arpOut) : '')
              + (x.name !== x.raw ? '<div class="sub2">原文 ' + esc(x.raw) + '</div>' : '') + '</td>'
              + '<td>' + esc(x.ccy) + '</td><td class="r tnum">' + n2(x.amt)
              + (x.price == null ? '' : '<div class="sub2 tnum" style="font-weight:400">@' + n2(x.price) + ' × '
                + (isNum(x.qty) ? (Math.round(x.qty) === x.qty ? x.qty : n2(x.qty)) : 1) + '</div>')
              + '</td><td class="r tnum">' + n2(x.usd) + '</td>'
              + '<td class="r tnum" style="color:' + (pctOf(x.usd) >= 30 ? 'var(--ink)' : '#8b95a7') + '">' + pctTxt(x.usd) + '</td>'
              + '<td class="sub2">' + esc(x.src) + '</td><td>'
              + (x.alloc === '分摊' ? '<span class="chip c-gray">分摊</span>'
                : (x.arpOut ? '<span class="chip arp-out">ARP另付</span>'
                  : (x.arp ? '<span class="chip arp">ARP</span>' : '<span class="sub2">原件</span>'))) + '</td>'
              + '<td>' + (codes.length ? codes.map((c) => '<span class="chip c-warn" style="font-size:10px;padding:0 4px;margin-right:3px">' + c + '</span>').join('') : '<span class="sub2">—</span>') + '</td></tr>';
          }).join('');
      }).join('')
      + '</tbody><tfoot><tr class="total-row"><td colspan="4">合计 ' + s.fees.length + ' 行'
      + (s.arpOutside > 0 ? '（含 ARP另付 ' + n2(s.arpOutside) + '）' : '') + '</td>'
      + '<td class="r tnum">' + n2(TOT) + '</td><td class="r tnum">100%</td><td colspan="3" class="sub2">'
      + D.segs.map((k) => k + ' ' + (s.seg[k] ? n0(s.seg[k]) : 0)).join(' · ') + '</td></tr></tfoot></table>'
      + '<div class="sub2" style="margin-top:9px">分类口径：国内段（人民币/港币：拖车、港杂、报关、国内待时）→ 海运费 → 海外段（美元：税金、舱单、查验）→ 卡派（清关、提柜、派送，含车架与目的港待时；名目直接写「卡派」的不论币种都归这里）；'
      + '金额下方小字「@单价 × 数量」只取自《费用确认书》原始行，账单没给单价就不显示，不推算。'
      + '<b>港币行</b>只出现在香港起运的票上，保留港币原值，按该单自带的 0.88 折人民币后再折展示USD。'
      + '「整票一口价」为账单只给总价、无任何分项的整票，单列不摊派。'
      + '占比＝该行展示USD ÷ 本票展示USD 合计，只反映结构；原币金额不折算、不参与占比。</div>'
      + (s.hasArp ? '<div class="sub2" style="margin-top:6px">带 <span class="chip arp" style="font-size:10px">ARP</span> 的行来自 ARP（永立科技）月度提柜账单，'
        + '是把货代「派送/清关」那一行拆开后的明细：清关费归货代，车架/拖车/燃油归仓库，合起来与原账单一致。'
        + '本票 ARP 合计 USD ' + n2(s.arpUSD) + '。</div>' : '')
      + (s.arpOutside > 0 ? '<div class="note warn" style="margin-top:8px"><div>其中 <b>ARP另付 USD '
        + n2(s.arpOutside) + '</b> 是仓库提柜费，本票货代账单里没有「派送/清关」这一行，'
        + '所以它<b>不计入四段占比、也不参与与原账单的守恒校验</b>；算全成本要加，算对货代应付不要加。</div></div>' : '');
  }

  /* ------------------------------------------------------------ 费用行台账（保留原视图） */
  function viewFeeLedger() {
    const f = state.filters;
    const pods = uniq(S.map((s) => s.podGroup));
    const months = uniq(S.map((s) => s.month).filter(Boolean)).sort().reverse();
    const list = filteredShipments();
    $('#view').innerHTML = ''
      + '<div class="page-head"><div><h1>历史费用中心</h1>'
      + '<p>逐费用行台账。每行带费用段与来源；原币只读，展示 USD 为派生列。</p></div>'
      + '<div class="actions"><div class="seg-ctl">'
      + '<button data-exp="pack">资料包</button><button class="on" data-exp="fee">费用行台账</button></div>'
      + '<button class="btn btn-ghost btn-sm" id="ex-export">导出费用行</button></div></div>'
      + '<div class="card"><div class="filters">'
      + '<div class="field">货代<select id="f-sup"><option value="">全部</option>' + SUPPLIERS.map((x) => '<option value="' + x + '"' + (f.supplier === x ? ' selected' : '') + '>' + x + '</option>').join('') + '</select></div>'
      + '<div class="field">目的港<select id="f-pod"><option value="">全部</option>' + pods.map((p) => '<option value="' + esc(p) + '"' + (f.pod === p ? ' selected' : '') + '>' + esc((S.find((s) => s.podGroup === p) || {}).podShort || p) + '</option>').join('') + '</select></div>'
      + '<div class="field">账单月<select id="f-month"><option value="">全部</option>' + months.map((m) => '<option value="' + m + '"' + (f.month === m ? ' selected' : '') + '>' + m + '</option>').join('') + '</select></div>'
      + '<div class="field">费用段<select id="f-seg"><option value="">全部</option>' + D.segs.map((k) => '<option value="' + k + '"' + (f.seg === k ? ' selected' : '') + '>' + k + '</option>').join('') + '</select></div>'
      + '<input type="search" id="f-q" placeholder="提单号 / 托单号 / 柜号 / 船班号 / 名目" value="' + esc(f.q) + '" style="width:200px">'
      + '<label class="switch"><input type="checkbox" id="f-issue"' + (f.issueOnly ? ' checked' : '') + '><i></i>只看异常</label>'
      + '<span style="margin-left:auto;font-size:11.5px;color:#98a2b3">命中 ' + list.length + ' 票</span></div>'
      + feeTable() + '</div>';
    $('#f-sup').onchange = (e) => { f.supplier = e.target.value; render(); };
    $('#f-pod').onchange = (e) => { f.pod = e.target.value; render(); };
    $('#f-month').onchange = (e) => { f.month = e.target.value; render(); };
    $('#f-seg').onchange = (e) => { f.seg = e.target.value; render(); };
    $('#f-q').oninput = (e) => { f.q = e.target.value; render(); restoreFocus('#f-q'); };
    $('#f-issue').onchange = (e) => { f.issueOnly = e.target.checked; render(); };
    document.querySelectorAll('[data-exp]').forEach((b) => { b.onclick = () => { state.expView = b.dataset.exp; render(); }; });
    document.querySelectorAll('[data-open]').forEach((r) => {
      r.onclick = (e) => {
        if (r.tagName !== 'A' && e.target.closest('a')) return;
        if (e.preventDefault) e.preventDefault();
        openTicket(r.dataset.open);
      };
    });
    $('#ex-export').onclick = () => {
      downloadCsv('海运头程_费用明细行.csv',
        ['提单号', '费用段', '名目', '币种', '原币金额', '账单月', '汇率', '展示USD', '来源', '分摊', '命中规则'],
        filteredFees().map((x) => [x._s.bl, x.seg, x.name, x.ccy, x.amt, x._s.month, x.rate, x.usd, x.src, x.alloc, x.rule]));
    };
  }

  function restoreFocus(sel) {
    const n = $(sel);
    if (n) { n.focus(); const v = n.value; n.value = ''; n.value = v; }
  }

  function feeTable() {
    const rows = filteredFees();
    const tot = D.segs.reduce((o, k) => (o[k] = 0, o), {});
    rows.forEach((x) => { if (x.usd) tot[x.seg] += x.usd; });
    return '<div class="tbl-wrap"><table class="tbl"><thead><tr>'
      + '<th>提单号</th><th>费用段</th><th>费用名目</th><th>币种</th><th class="r">原币金额</th>'
      + '<th class="r" title="人民币行＝账单月 USD/CNY；港币行＝该单自带的 HKD/CNY 0.88；美元行留空（原币即美元）">折算汇率</th>'
      + '<th class="r">展示USD</th><th>来源</th><th>分摊</th><th>异常</th></tr></thead><tbody>'
      + (rows.length ? rows.slice(0, 400).map((x) => '<tr>'
        + '<td><a href="javascript:void(0)" data-open="' + esc(x._s.bl) + '" class="bl" style="color:#1d4ed8">' + esc(x._s.bl) + '</a></td>'
        + '<td><span class="chip" style="background:' + SEG_COLOR[x.seg] + '12;color:' + SEG_COLOR[x.seg] + '">' + x.seg + '</span></td>'
        + '<td>' + esc(x.name) + (x.name !== x.raw ? '<span class="sub2">（原文 ' + esc(x.raw) + '）</span>' : '') + '</td>'
        + '<td>' + x.ccy + '</td>'
        + '<td class="r tnum">' + n2(x.amt) + '</td>'
        + '<td class="r tnum sub2">' + (x.rate ? x.rate + (x.ccy === 'HKD' ? ' <span title="港币兑人民币，取自该单合计反算">HKD→RMB</span>' : '') : '—') + '</td>'
        + '<td class="r tnum">' + n2(x.usd) + '</td>'
        + '<td class="sub2">' + esc(x.src) + '</td>'
        + '<td>' + (x.alloc === '分摊' ? '<span class="chip c-gray">分摊</span>' : '<span class="sub2">原件</span>') + '</td>'
        + '<td>' + (x.flag ? '<span class="chip ' + VERDICT[x.flag] + '">' + x.flag + '</span>' : '<span class="sub2">—</span>') + '</td></tr>').join('') : emptyRow(10))
      + '</tbody><tfoot><tr class="total-row"><td colspan="6">合计 ' + rows.length + ' 行</td>'
      + '<td class="r tnum">' + n2(sum(rows, (x) => x.usd)) + '</td><td colspan="3" class="sub2">'
      + D.segs.map((k) => k + ' ' + n0(tot[k])).join(' · ') + '</td></tr></tfoot></table></div>';
  }

  /* ================================================================== 单据抽屉 */
  /* 柜票关系：退运改配这类「一票货两段航程、柜号还变了」的，单列时间线与口径提醒 */
  function linkBlock(s, inner) {
    const L = s && s.link;
    if (!L) return '';
    const rel = (L.related || []).map((b) => (S.some((x) => x.bl === b)
      ? '<a href="javascript:void 0" data-open="' + esc(b) + '" class="mono" style="color:#b54708;text-decoration:underline">' + esc(b) + '</a>'
      : '<span class="mono">' + esc(b) + '</span>')).join('、');
    const ev = (L.events || []).map((e) => '<tr>'
      + '<td class="sub2 nowrap mono">' + esc(e.date) + '</td>'
      + '<td>' + esc(e.what) + '</td>'
      + '<td class="sub2" style="word-break:break-all">' + esc(e.src || '—') + '</td></tr>').join('');
    const inner2 = '<div class="note warn" style="display:block">'
      + '<div><b>' + esc(L.short || '') + '</b></div>'
      + '<div class="sub2" style="margin-top:4px">关联票：' + (rel || '—')
      + (L.batch ? '　·　采购批次 ' + esc(L.batch) : '')
      + (L.status ? '　·　状态 ' + esc(L.status) : '')
      + '</div></div>'
      + '<div class="tbl-wrap" style="margin-top:9px"><table class="tbl"><thead><tr>'
      + '<th style="width:92px">日期</th><th>发生了什么</th><th style="width:190px">依据</th>'
      + '</tr></thead><tbody>' + (ev || '<tr><td colspan="3" class="sub2">无时间线</td></tr>') + '</tbody></table></div>'
      + (L.notes && L.notes.length ? L.notes.map((n) => '<div class="sub2" style="margin-top:7px;line-height:1.6">· '
        + esc(n) + '</div>').join('') : '')
      + '<div class="sub2" style="margin-top:8px">关联票各自成票、金额各自保留：两段运费都真实发生，'
      + '<b>不合并、不互相冲销</b>，也不因为柜号变了就把两段拼成一张票。</div>';
    return inner ? inner2 : '<div class="dr-sec"><h4>柜票关系：' + esc(L.relation) + '</h4>' + inner2 + '</div>';
  }

  function openTicket(bl) {
    const s = S.find((x) => x.bl === bl);
    if (!s) return;
    const p = s.payment;
    const body = ''
      + '<div class="dr-sec"><h4>票面</h4><dl class="kv">'
      + kv('提单号', s.bl) + kv('托单号', s.order) + kv('货代', s.supplier) + kv('目的港', s.pod)
      + kv('起运港', s.origin) + kv('柜号', contOf(s).v ? contOf(s).v + (contOf(s).src === 'proc' ? '（账单未写，采购资料包反查）' : contOf(s).src === 'linkage' ? '（账单未写，柜票关系人工确认）' : '') : '') + kv('船班号', s.shipCall || '待补')
      + kv('主单 B/L', s.mbl || '—')
      + kv('柜型', (s.box || '').replace(/'/g, ''))
      + kv('开航 / 到港', (s.etd || '—') + ' → ' + (s.eta || '待核')
        + (s.etaSupp ? '（补录·' + (s.etaSupp.pod || '') + '）' : ''))
      + kv('海运天数', s.transitDays != null ? s.transitDays + ' 天' + (s.transitDeclDays != null && Math.abs(s.transitDeclDays - s.transitDays) >= 3 ? '（报关口径 ' + s.transitDeclDays + ' 天）' : '') : '待补')
      + (s.declExport ? kv('报关出口', d8(s.declExport)) : '')
      + kv('件数 / 毛重', (isNum(s.pieces) ? n0(s.pieces) : '—') + ' / ' + (isNum(s.gw) ? n0(s.gw) + ' kg' : '—'))
      + kv('体积', isNum(s.cbm) ? n0(s.cbm) + ' CBM' : '—')
      + kv('账单月 / 汇率', (s.month || '缺开航日') + ' / ' + (s.rate || '未折算'))
      + '</dl>'
      + ((s.shipCall || s.podConflict) ? '<div class="note' + (s.podConflict ? ' warn' : '') + '" style="margin-top:9px;display:block">'
        + (s.shipCall ? '<div>船班号来自' + esc(s.shipMatch || '—')
          + (s.declContainer ? '（报关单柜号 ' + esc(s.declContainer) + '）' : '')
          + (s.imo ? '　IMO ' + esc(s.imo) : '')
          + (s.vesselSrc ? '　船名来源：' + esc(s.vesselSrc) : '') + '</div>' : '')
        + (s.imo ? '<div style="margin-top:3px"><a href="https://www.vesselfinder.com/vessels/details/'
          + esc(s.imo) + '" target="_blank" rel="noopener" style="color:#1d4ed8">查该船历史挂靠 / 航程 ›</a>'
          + '<span class="sub2" style="margin-left:6px">按 IMO 打开公开船舶库，用航次号对日期即可核实际开船与到港</span></div>' : '')
        + (s.shipBasis ? '<div class="sub2" style="margin-top:3px;word-break:break-all">依据：' + esc(s.shipBasis) + '</div>' : '')
        + (s.podConflict ? '<div' + (s.shipCall ? ' style="margin-top:5px"' : '') + '>' + esc(s.podConflict) + '</div>' : '')
        + '</div>' : '')
      + (s.etaSupp ? '<div class="note info" style="margin-top:9px;display:block">'
        + '<div><b>到港日补录</b>：标准表原值为空，按公开舱单补 ' + esc(s.eta || '') + '（卸港 ' + esc(s.etaSupp.pod || '—') + '）</div>'
        + '<div class="sub2" style="margin-top:3px">来源：' + esc(s.etaSupp.from_ || '—') + '　置信：' + esc(s.etaSupp.conf || '—') + '</div>'
        + (s.etaSupp.why ? '<div class="sub2" style="margin-top:3px">' + esc(s.etaSupp.why) + '</div>' : '')
        + '</div>' : '')
      + '</div>'

      + linkBlock(s)

      + '<div class="dr-sec"><h4>原账单（付款口径，只读）</h4>'
      + '<div class="grid g2" style="gap:10px">'
      + '<div class="card" style="box-shadow:none"><div class="card-b" style="padding:11px 13px">'
      + '<div class="k-label">人民币原账单</div><div style="font-size:17px;font-weight:600" class="tnum">' + cny(s.origRmb) + '</div>'
      + (s.onePrice ? '<div class="sub2">其中一口价 ' + cny(s.onePrice) + '（已含，不再加）</div>' : '') + '</div></div>'
      + '<div class="card" style="box-shadow:none"><div class="card-b" style="padding:11px 13px">'
      + '<div class="k-label">美元原账单</div><div style="font-size:17px;font-weight:600" class="tnum">' + usd(s.origUsd) + '</div>'
      + '<div class="sub2">展示USD ' + (isNum(s.showUsd) ? usd(s.showUsd) : '待折算') + '</div></div></div>'
      + '</div></div>'

      + '<div class="dr-sec"><h4>费用段构成</h4>' + segBar(s.seg, 9)
      + '<table class="tbl" style="margin-top:9px"><thead><tr><th>费用段</th><th class="r">展示USD</th><th class="r">占比</th><th>说明</th></tr></thead><tbody>'
      + D.segs.map((k) => s.seg[k] > 0 ? '<tr><td><span class="chip" style="background:' + SEG_COLOR[k] + '12;color:' + SEG_COLOR[k] + '">' + k + '</span></td>'
        + '<td class="r tnum">' + n2(s.seg[k]) + '</td><td class="r tnum">' + pc(s.seg[k] / s.segTotal) + '</td>'
        + '<td class="sub2">' + D.segDesc[k] + '</td></tr>' : '').join('')
      + '<tr class="total-row"><td>合计</td><td class="r tnum">' + n2(s.segTotal) + '</td><td class="r">100%</td><td class="sub2">折算式，非付款金额</td></tr>'
      + '</tbody></table></div>'

      + '<div class="dr-sec"><h4>费用明细 ' + s.fees.length + ' 行</h4>'
      + '<table class="tbl"><thead><tr><th>名目</th><th>币种</th><th class="r">原币</th><th class="r">展示USD</th><th>来源</th></tr></thead><tbody>'
      + s.fees.map((x) => {
        const codes = x.rule ? uniq(x.rule.match(/R\d/g) || []) : [];
        return '<tr><td>' + esc(x.name)
          + (codes.length ? '<div style="margin-top:2px">' + codes.map((c) => '<span class="chip c-warn" style="font-size:10px;padding:0 4px;margin-right:3px">' + c + '</span>').join('') + '</div>' : '')
          + '</td><td>' + x.ccy + '</td><td class="r tnum">' + n2(x.amt) + '</td><td class="r tnum">' + n2(x.usd) + '</td>'
          + '<td class="sub2" style="white-space:nowrap">' + esc(x.src) + (x.alloc === '分摊' ? ' · 分摊' : '') + '</td></tr>';
      }).join('')
      + '</tbody></table></div>'

      + (s.cartage.length ? '<div class="dr-sec"><h4>卡派对照（ARP）</h4>'
        + s.cartage.map((c) => '<div class="note" style="margin-bottom:8px;display:block">'
          + '<b>' + esc(c.route) + '</b>　实际 ' + usd(c.actual) + ' / 标准 ' + usd(c.std)
          + (isNum(c.diff) ? '　<span class="' + (c.diff > 0 ? 'up' : 'down') + '">差异 ' + (c.diff > 0 ? '+' : '') + n2(c.diff) + '</span>' : '')
          + '<div class="sub2" style="margin-top:3px">' + esc(c.reason || '无附加') + '　·　' + esc(c.merge) + '</div></div>').join('')
        + '</div>' : '')

      + (s.lift ? '<div class="dr-sec"><h4>提柜与派送</h4>'
        + '<div class="note' + (s.lift.label === '推断得出' ? ' warn' : '') + '" style="display:block">'
        + '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:4px">'
        + liftChip(s.lift.label)
        + '<b class="tnum">' + (isNum(s.lift.amt) ? usd(s.lift.amt) : '无金额') + '</b>'
        + (s.lift.file ? '<span class="sub2" style="word-break:break-all">' + esc(s.lift.file) + '</span>' : '')
        + '</div><div class="sub2">' + esc(s.lift.why) + '</div></div>'
        + (s.arp && s.arp.length ? '<div class="tbl-wrap" style="margin-top:8px"><table class="tbl"><thead><tr>'
          + '<th>ARP 账期</th><th>柜号</th><th class="r">提柜费USD</th><th>核对</th></tr></thead><tbody>'
          + s.arp.map((a) => '<tr><td class="sub2 nowrap">' + esc(a.month) + '</td><td class="mono">' + esc(a.container)
            + '</td><td class="r tnum">' + n2(a.usd) + '</td><td>'
            + (a.status.indexOf('已并入') === 0 ? '<span class="chip c-ok">已并入派送/清关</span>'
              : '<span class="chip c-bad">账单外成本</span>') + '</td></tr>').join('')
          + '</tbody></table></div>'
          + (s.arpOutside ? '<div class="note warn" style="margin-top:8px;display:block"><div>'
            + '这 ' + usd(s.arpOutside) + ' 是仓库直接开给我们的提柜费，货代账单里没有「派送/清关」列，'
            + '所以没进原账单费用行。<b>算全成本要加，算对货代应付不要加</b>——两者不能混。</div></div>' : '')
          : '<div class="sub2" style="margin-top:8px">ARP（永立科技）四张月账单里没有这个柜的提柜费记录。</div>')
        + '</div>' : '')

      + (p ? '<div class="dr-sec"><h4>付款</h4><dl class="kv">'
        + kv('类别 / 状态', p.category + ' · ' + p.status)
        + kv('到期日', (p.due || '待确认') + (p.days !== null && isNum(p.days) ? '（距到期 ' + p.days + ' 天）' : ''))
        + kv('人民币 / 美元', (p.rmb ? n2(p.rmb) : '—') + ' / ' + (p.usd ? n2(p.usd) : '—'))
        + kv('折RMB', n2(p.conv))
        + '</dl>' + (p.note ? '<div class="note" style="margin-top:8px"><div>' + esc(p.note) + '</div></div>' : '') + '</div>' : '')

      + (s.issues.length ? '<div class="dr-sec"><h4>待核事项 ' + s.issues.length + ' 条</h4>'
        + s.issues.map((i) => '<div class="note' + (i.verdict === '存疑' ? ' warn' : '') + '" style="margin-bottom:7px;display:block">'
          + '<div style="display:flex;gap:7px;align-items:center;margin-bottom:3px">' + verdictChip(i.verdict)
          + '<b>' + esc(i.item) + '</b><span class="chip c-gray">' + i.rule + '</span>'
          + (isNum(i.amt) && Number(i.amt) > 0 ? '<span style="margin-left:auto" class="tnum">' + n2(i.amt) + ' ' + esc(i.ccy) + '</span>' : '') + '</div>'
          + '<div class="sub2">' + esc(i.memo) + '</div></div>').join('') + '</div>' : '')

      + '<div class="dr-sec"><h4>来源与追溯</h4><dl class="kv">'
      + kv('原始账单', baseName(s.srcFile)) + kv('汇总底表', D.meta.source + ' · ' + s.sheet + ' 第 ' + s.row + ' 行')
      + kv('提柜日', s.pickup ? s.pickup + '（实际提柜）' : '未取得')
      + kv('口岸查验', s.inspected ? '是 · 目的港海关查验（查验费＋滞箱费见费用明细）' : '否')
      + kv('数据标记', s.flags || '无') + '</dl>'
      + (s.note ? '<div class="note" style="margin-top:9px"><div>' + esc(s.note) + '</div></div>' : '')
      + '<div style="margin-top:10px"><a href="#/pack/' + encodeURIComponent(s.bl) + '" class="btn btn-ghost btn-sm" id="dr-pack">打开柜票资料包 ›</a></div>'
      + '<div class="note" style="margin-top:9px"><div>本抽屉只读展示整理结果。原始金额与币种未做任何改写；展示USD 用 ' + (s.month || '—') + ' 月汇率 ' + (s.rate || '—') + ' 折算。</div></div>'
      + '</div>';

    openDrawer(s.bl + ' · ' + s.podShort, (s.supplier + ' · ' + (s.mode === 'FCL' ? '整柜' : '散货') + ' · 开航 ' + (s.etd || '待核')), body);
    const dp = $('#dr-pack');
    if (dp) dp.onclick = () => { closeDrawer(); openPack(s.bl); };
    document.querySelectorAll('#drawer [data-open]').forEach((n) => {
      n.onclick = () => openTicket(n.dataset.open);
    });
  }
  function kv(k, v) { return '<dt>' + k + '</dt><dd>' + esc(v == null || v === '' ? '—' : v) + '</dd>'; }

  /* 提柜费来源标签：ARP仓库账单（逐柜原件）> 费用确认书（合并列）> 推断得出（测算）> 无 */
  function liftChip(label) {
    const tone = { 'ARP仓库账单': 'c-ok', '费用确认书': 'c-warn', '推断得出': 'c-bad', '无': 'c-gray' }[label] || 'c-gray';
    const why = (D.liftDesc && D.liftDesc[label]) || '';
    return '<span class="chip ' + tone + '" title="' + esc(why) + '">' + esc(label || '无') + '</span>';
  }

  function openDrawer(title, sub, html) {
    const dr = $('#drawer');
    dr.innerHTML = '<div class="dr-h"><div><h2>' + esc(title) + '</h2><div class="sub">' + esc(sub) + '</div></div>'
      + '<button class="x" id="dr-x">✕</button></div><div class="dr-b">' + html + '</div>';
    dr.classList.add('on');
    $('#scrim').classList.add('on');
    $('#dr-x').onclick = closeDrawer;
    $('#scrim').onclick = closeDrawer;
  }
  function closeDrawer() {
    $('#drawer').classList.remove('on');
    $('#scrim').classList.remove('on');
  }

  /* ================================================================== 审核中心 */
  function eastCompare() {
    const ct = {};
    D.contract.filter((c) => c.货代主体 === '东立信').forEach((c) => {
      (ct[c.费用名目] = ct[c.费用名目] || {})[c.目的港] = c.标准价;
    });
    const items = [
      { key: '拖车费', label: '拖车费', unit: 'CNY' },
      { key: '港杂费', label: '港杂费', unit: 'CNY' },
      { key: '报关费', label: '报关费', unit: 'CNY' },
      { key: '舱单AMS', label: '舱单AMS', unit: 'USD' }
    ];
    return D.shipments.filter((s) => s.supplier === '东立信').map((s) => {
      const row = { s: s, cells: [] };
      items.forEach((it) => {
        const billed = s.fees.filter((f) => f.name === it.key).reduce((a, f) => a + f.amt, 0);
        const has = s.fees.some((f) => f.name === it.key);
        const map = ct[it.key] || {};
        let std = map[s.podGroup];
        if (std === undefined && map.ALL !== undefined) std = map.ALL;
        row.cells.push({ key: it.key, billed: has ? billed : 0, has: has, std: std, unit: it.unit });
      });
      return row;
    });
  }

  function ruleHits() {
    const t = state.thresholds;
    const r1 = D.cartage.filter((c) => isNum(c.ARP标准价) && c.ARP标准价 > 0 && isNum(c.实际价USD)
      && (c.实际价USD - c.ARP标准价) / c.ARP标准价 * 100 > t.r1);
    const east = eastCompare();
    let r8 = [];
    east.forEach((row) => row.cells.forEach((c) => {
      if (!isNum(c.std)) return;
      const dev = c.billed - c.std;
      const p = c.std > 0 ? dev / c.std * 100 : (dev > 0 ? 100 : 0);
      if (dev > 0.01 && p > t.r8) r8.push({ bl: row.s.bl, key: c.key, dev: dev, p: p });
    }));
    const r2 = [];
    uniq(S.map((s) => s.podGroup)).forEach((pod) => {
      const list = S.filter((s) => s.podGroup === pod && s.mode === 'FCL');
      const vals = list.map((s) => s.fees.filter((f) => f.name === '海运费').reduce((a, f) => a + f.amt, 0)).filter((v) => v > 0);
      if (vals.length < 3) return;
      const avg = sum(vals, (v) => v) / vals.length;
      vals.forEach((v, i) => { const p = (v - avg) / avg * 100; if (Math.abs(p) > t.r2) r2.push({ bl: list[i].bl, pod: pod, v: v, p: p }); });
    });
    return { r1: r1, r8: r8, r2: r2, east: east };
  }

  function viewAudit() {
    const counts = { 存疑: 0, 提示: 0, 已关闭: 0 };
    D.issues.forEach((i) => { counts[i.判定] = (counts[i.判定] || 0) + 1; });
    /* 差异记录与票的关联在数据层已按「提单号或托单号」双向匹配，这里直接数 */
    const covered = S.filter((s) => s.issueCount).length;
    const hits = ruleHits();
    const doubtAmtUsd = sum(D.issues.filter((i) => i.判定 === '存疑' && i.币种 === 'USD'), (i) => i.金额);
    const doubtAmtCny = sum(D.issues.filter((i) => i.判定 === '存疑' && i.币种 === 'CNY'), (i) => i.金额);

    const cnt = (code) => D.issues.filter((i) => i.规则编号 === code).length;
    const ruleRows = [
      ['R1', '卡派超 ARP 标准价', '超标准价提示，超出阈值判需说明', hits.r1.length + ' 柜（实时）'],
      ['R2', '同港同柜型海运单价偏离均价', '偏离 ±阈值提示复核', hits.r2.length + ' 票（实时）'],
      ['R3', '疑似重复收费', '同柜＋同名目＋同金额 → 存疑', cnt('R3') + ' 条'],
      ['R4', '约定外/未拆分名目', '合同外名目或无明细 → 存疑，需说明', cnt('R4') + ' 条'],
      ['R5', '汇率折算异常', '偏离账单月均 ±3% → 核对', cnt('R5') + ' 条（仅展示层折算）'],
      ['R6', '散货计费异常', '计费体积/重量偏离报关 → 提示', cnt('R6') + ' 条'],
      ['R7', '一口价柜二次收费', '一口价柜出现已含名目 → 不合理', cnt('R7') + ' 条'],
      ['R8', '合同价/报价偏差', '实际 > 报价 → 按差额阈值提示', hits.r8.length + ' 项（实时）'],
      ['D1', '开航日期口径冲突', '确认书与系统表不一致 → 提示，取系统表', cnt('D1') + ' 条'],
      ['D2', '提单号口径冲突', '系统表与账单不一致 → 提示，取账单', cnt('D2') + ' 条']
    ];

    const html = ''
      + '<div class="page-head"><div><h1>对账单审核中心</h1>'
      + '<p>东立信走合同价精确比对，其余主体走「历史均价／常用价 + 阈值」。判定分三档：合理 / 存疑 / 需说明；'
      + '证据不足时不判「不合理」——这一点比多打几个红标更重要。</p></div>'
      + '<button class="btn btn-primary btn-sm" id="au-export">导出差异记录表</button></div>'

      + '<div class="grid g4" style="margin-bottom:14px">'
      + kpiCard({ label: '存疑（待货代说明）', value: counts.存疑, unit: '条', accent: true,
        // 多条同因的项按下表「单票偏差」入账，这里把口径写明，免得被读成三票合计；
        // 币种与金额之间不断行，否则卡片窄的时候会折成「RMB / 832.00」两行
        sub: '涉及金额（单票口径相加）USD\u00a0' + n2(doubtAmtUsd) + ' · RMB\u00a0' + n2(doubtAmtCny) })
      + kpiCard({ label: '提示（仅列示）', value: counts.提示 || 0, unit: '条', sub: '比价类、口径类，不构成扣款依据' })
      + kpiCard({ label: '已关闭', value: counts.已关闭 || 0, unit: '条', sub: '已按最新账单冲正/取消，金额列 0' })
      + kpiCard({ label: '涉及差异票数', value: covered, unit: '票 / ' + S.length, sub: '其余票只做了台账归集 ≠ 已核实合理' })
      + '</div>'

      + '<div class="grid g1-2" style="margin-bottom:14px">'
      + '<div class="card"><div class="card-h"><h3>上传对账单</h3><span class="sub">设计位</span></div><div class="card-b">'
      + '<div class="drop" id="au-drop"><div style="font-size:22px;margin-bottom:6px">⇪</div>'
      + '<b>把货代对账单拖到这里</b><span>支持 .xlsx / .csv　·　当前为静态展示，未接入解析引擎</span></div>'
      + '<div class="hr"></div>'
      + '<div style="font-size:11.5px;color:#667085;line-height:2.05">'
      + '<div><b style="color:#344054">① 识别</b>　货代主体 / 提单号 / 柜号 / 名目 / 币种</div>'
      + '<div><b style="color:#344054">② 归集</b>　按柜拆分，落 tbl_fee</div>'
      + '<div><b style="color:#344054">③ 比对</b>　合同价（东立信）或历史均价</div>'
      + '<div><b style="color:#344054">④ 判定</b>　合理 / 存疑 / 需说明</div>'
      + '<div><b style="color:#344054">⑤ 复核</b>　人工确认后才回写结论</div>'
      + '</div>'
      + '<div class="note" style="margin-top:11px"><div>本平台是<b>数据整理产物的只读视图</b>，不做在线解析与写入。'
      + '假的上传成功比没有上传更危险，所以这里只说明流程。</div></div>'
      + '</div></div>'

      + '<div class="card"><div class="card-h"><h3>规则命中（阈值可调）</h3><span class="sub">调整后即时重算</span></div>'
      + '<div class="card-b" style="padding-top:10px">'
      + '<div class="filters" style="padding:0 0 10px;border:0;background:transparent">'
      + thField('卡派溢价阈值 R1', 'r1', '%')
      + thField('报价偏差阈值 R8', 'r8', '%')
      + thField('均价偏离阈值 R2', 'r2', '%')
      + '</div>'
      + '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>编号</th><th>规则</th><th>判定口径</th><th class="r">当前命中</th></tr></thead><tbody>'
      + ruleRows.map((r) => '<tr><td><span class="chip c-gray">' + r[0] + '</span></td><td>' + r[1] + '</td>'
        + '<td class="sub2">' + r[2] + '</td><td class="r tnum">' + r[3] + '</td></tr>').join('')
      + '</tbody></table></div></div></div>'
      + '</div>'

      + '<div class="card" style="margin-bottom:14px"><div class="card-h"><h3>东立信 · 合同价逐项比对</h3>'
      + '<span class="sub">拖车 1500(LA/LB)/1550(NY/SAV) · 港杂 2100 含一票报关 · AMS 30</span></div>'
      + '<div class="tbl-wrap" style="max-height:420px"><table class="tbl"><thead><tr>'
      + '<th>提单号</th><th>柜号</th><th>目的港</th>'
      + '<th class="r">拖车 报价/账单</th><th class="r">港杂 报价/账单</th><th class="r">报关 报价/账单</th><th class="r">AMS 报价/账单</th><th>结论</th>'
      + '</tr></thead><tbody>'
      + hits.east.map((row) => {
        const s = row.s;
        let bad = 0, unknown = 0;
        const cells = row.cells.map((c) => {
          let cls = '';
          if (!isNum(c.std)) { unknown++; cls = 'muted'; }
          else if (c.billed - c.std > 0.01) { bad++; cls = 'up'; }
          return '<td class="r tnum ' + cls + '">' + (isNum(c.std) ? n2(c.std) : '无专项') + ' / ' + n2(c.billed) + '</td>';
        }).join('');
        return '<tr><td class="bl">' + esc(s.bl) + '<small>' + esc(s.order) + '</small></td>'
          + '<td class="sub2">' + esc(s.container || '—') + '</td><td>' + esc(s.podShort) + '</td>' + cells
          + '<td>' + (bad ? '<span class="chip c-warn">' + bad + ' 项高于报价</span>' : (unknown ? '<span class="chip c-gray">口径待确认</span>' : '<span class="chip c-ok">一致</span>')) + '</td></tr>';
      }).join('')
      + '</tbody></table></div></div>'

      + '<div class="card"><div class="card-h"><h3>差异记录表</h3><span class="sub">' + D.issues.length + ' 条 · '
        + '费用异常 ' + D.issues.filter((i) => !/^D/.test(i.规则编号)).length
        + ' ＋ 日期冲突 ' + D.issues.filter((i) => i.规则编号 === 'D1').length
        + ' ＋ 提单号冲突 ' + D.issues.filter((i) => i.规则编号 === 'D2').length + '</span></div>'
      + '<div class="tbl-wrap" style="max-height:640px"><table class="tbl"><thead><tr>'
      + '<th>#</th><th>提单号 / 单号</th><th>货代</th><th>异常项目</th><th class="r">金额</th><th>规则</th><th>判定</th><th>说明</th></tr></thead><tbody>'
      + D.issues.map((i) => '<tr><td class="sub2">' + i.序号 + '</td>'
        // 一行挂多票时提单号会很长（最多 3 个 20 位单号），不给出断行点就会横着压到「货代」那格上。
        // 只在斜杠后加零宽空格：换行落在单号之间，不会把 20 位单号从中间劈开。
        + '<td class="bl" style="max-width:210px">' + esc(i.提单号).replace(/\//g, '/\u200b') + '</td><td>' + supTag(i.货代主体) + '</td>'
        + '<td>' + esc(i.异常项目) + '</td>'
        + '<td class="r tnum">' + (isNum(i.金额) && Number(i.金额) > 0 ? n2(i.金额) + '<span class="sub2"> ' + esc(i.币种) + '</span>' : '—') + '</td>'
        + '<td><span class="chip c-gray">' + i.规则编号 + '</span></td><td>' + verdictChip(i.判定) + '</td>'
        + '<td class="sub2" style="min-width:280px">' + esc(i.说明) + '</td></tr>').join('')
      + '</tbody></table></div></div>';

    $('#view').innerHTML = html;
    ['r1', 'r8', 'r2'].forEach((k) => {
      const inp = $('#th-' + k);
      if (inp) inp.onchange = (e) => { state.thresholds[k] = Number(e.target.value) || 0; render(); };
    });
    $('#au-drop').onclick = () => openModal('关于「上传对账单」', ''
      + '<p>这是一个<b>静态数据视图</b>，没有后端、没有解析服务、也不会写入任何文件。所以这里的上传区只做设计位说明。</p>'
      + '<h4>为什么不直接做一个能拖文件的假上传</h4>'
      + '<p>因为拖进去也不会真的识别柜号、费用名目和币种，只会给你一个「上传成功」的假象。对账场景里，假成功比没功能危险得多。</p>'
      + '<h4>接入后的真实流程</h4><ul>'
      + '<li>识别货代主体与账单结构（东立信《费用确认书》、传美《费用确认通知书》、ARP 提柜账单各有版式）</li>'
      + '<li>按柜归集 → 与 tbl_contract / 历史均价逐项比对</li>'
      + '<li>套 R1–R8 规则 → 输出 合理 / 存疑 / 需说明 + 命中规则</li>'
      + '<li>人工复核 → 生成可导出的审核报告，并把结论回写 tbl_fee</li>'
      + '</ul>');
    $('#au-export').onclick = () => downloadCsv('海运头程_差异记录表.csv',
      ['序号', '提单号', '货代', '异常项目', '金额', '币种', '规则', '规则名称', '判定', '说明', '来源'],
      D.issues.map((i) => [i.序号, i.提单号, i.货代主体, i.异常项目, i.金额, i.币种, i.规则编号, i.规则名称, i.判定, i.说明, i.数据来源]));
  }

  function thField(label, key, unit) {
    return '<div class="field">' + label + '<input type="number" id="th-' + key + '" value="' + state.thresholds[key] + '" style="width:62px;padding:5px 7px">' + unit + '</div>';
  }

  /* ================================================================== 在途监控 */
  function trackingStage(t) {
    const etd = dparse(t.ETD), eta = dparse(t.ETA);
    if (!etd) return { key: 'S1', label: '代采购', hint: '未定柜 / 待订舱' };
    if (etd > TODAY) return { key: 'S2', label: '已采购', hint: '已订舱待开航' };
    if (!eta) return { key: 'S3', label: '在途', hint: '缺 ETA，需登记' };
    if (TODAY < eta) return { key: 'S3', label: '在途', hint: '航行中 ' + dayDiff(eta, TODAY) + ' 天到港' };
    return { key: 'S4', label: '已到港', hint: '到港 ' + dayDiff(TODAY, eta) + ' 天，未登记提柜' };
  }

  function viewTransit() {
    const rows = D.tracking.map((t) => Object.assign({ _stage: trackingStage(t) }, t));
    const cols = [
      { key: 'S1', name: '代采购', desc: '未定柜' },
      { key: 'S2', name: '已采购', desc: '海运费已定' },
      { key: 'S3', name: '在途', desc: '已发船' },
      { key: 'S4', name: '已到港', desc: '待提柜 → 出账' },
      { key: 'S5', name: '待出账', desc: '催对账单' },
      { key: 'S6', name: '待付款', desc: '次月初 60 天内' }
    ];
    const pending = S.filter((s) => s.payment && s.payment.category !== '已付款');
    const board = {};
    cols.forEach((c) => board[c.key] = []);
    rows.forEach((r) => board[r._stage.key].push({
      kind: 'track', id: r.柜号 || r.提单号 || r.SO || '待订舱', sup: r.船公司, pod: r.目的港,
      eta: r.ETA, etd: r.ETD, amount: r.成交价USD, note: r._stage.hint, stage: r._stage.key, raw: r
    }));
    pending.forEach((s) => board.S6.push({
      kind: 'bill', id: s.bl, sup: s.supplier, pod: s.podShort,
      eta: s.eta, etd: s.etd, amount: s.payment.conv, note: s.payment.due ? '到期 ' + s.payment.due : '账期待确认',
      stage: 'S6', raw: s, overdue: s.payment.due && dparse(s.payment.due) < TODAY
    }));

    const overdueArr = rows.filter((r) => r._stage.key === 'S4');
    const noEta = S.filter((s) => !s.eta).length;

    /* 东立信未出账清单（只给海运费，其他三段是预估）*/
    const PD = D.pending || [];
    const PS = D.pendingStat || null;
    const pendRows = rows.filter((r) => r.pending);
    const arrived = pendRows.filter((r) => r._stage.key === 'S4');
    const flagged = pendRows.filter((r) => (r.风险提示 || []).length);

    /* 预测：有预估的（东立信清单）直接用清单口径，其余走同目的港历史均价 */
    const preds = rows.map((t) => {
      const pg = t.目的港 === 'Long Beach' ? 'LONG BEACH, CA' : t.目的港;
      const pr = predictParts(pg, 'FCL');
      const ocean = t.成交价USD;
      const low = sum(D.segs.filter((k) => k !== '整票一口价'), (k) => pr.parts[k].min);
      const mid = sum(D.segs.filter((k) => k !== '整票一口价'), (k) => pr.parts[k].avg);
      const high = sum(D.segs.filter((k) => k !== '整票一口价'), (k) => pr.parts[k].max);
      const e = t.预估;
      return {
        t: t, pg: pg, pr: pr, ocean: ocean, low: low, mid: mid, high: high,
        est: e || null,
        parts: e ? { '国内段费用': e.segs['国内段费用'], '海外段费用': e.segs['海外段费用'], '卡派费用': e.segs['卡派费用'] }
          : { '国内段费用': pr.parts['国内段费用'].avg, '海外段费用': pr.parts['海外段费用'].avg, '卡派费用': pr.parts['卡派费用'].avg }
      };
    });

    /* 预警：全部由数据推，不写死日期 */
    const warns = [];
    if (arrived.length) {
      const oldest = arrived.slice().sort((a, b) => (a.ETA || '').localeCompare(b.ETA || ''))[0];
      warns.push(['bad', arrived.length + ' 柜已到港但仍未出账',
        '最早已于 ' + oldest.ETA + ' 到港 ' + dayDiff(TODAY, dparse(oldest.ETA)) + ' 天（' + oldest.柜号 + ' / ' + oldest.船公司
        + '）；共 ' + arrived.length + ' 柜要催东立信出对账单，出账后按实收替换预估。']);
    }
    /* 日期存疑：只认「需核 / 笔误 / 存疑」这类未解决的，已被用户更正的航程偏差不算 */
    const NEED = (f) => /需核|笔误|存疑|需确认/.test(f) && !/已按用户更正/.test(f);
    const etaFlag = pendRows.filter((r) => (r.风险提示 || []).some(NEED));
    if (etaFlag.length) {
      warns.push(['warn', etaFlag.length + ' 柜日期存疑',
        etaFlag.map((r) => r.柜号 + '：' + (r.风险提示 || []).filter(NEED)[0]).join('；') + '。']);
    }
    const supRows = pendRows.filter((r) => r.更正);
    if (supRows.length) {
      warns.push(['info', supRows.length + ' 柜已按用户更正日期/船名',
        supRows.map((r) => r.柜号 + '（' + (r.更正.notes || []).join('，') + '）').join('；')
        + '。清单原值保留，未改原始 Excel。']);
    }
    const noCont = pendRows.filter((r) => r.柜号已定 === false);
    if (noCont.length) {
      warns.push(['warn', noCont.length + ' 柜柜号未定',
        noCont.map((r) => '清单写「' + r.柜号 + '」，ETD ' + r.ETD).join('、') + '；装柜后要补真实柜号，否则无法与采购/报关对上。']);
    }
    const noPend = rows.filter((r) => !r.pending && !r.ETD);
    if (noPend.length) {
      warns.push(['', noPend.length + ' 柜仍未订舱', noPend.map((r) => r.目的港).join('、') + '；需重新询价，旧报价已过期。']);
    }
    if (noEta) {
      warns.push(['', noEta + ' 票历史柜缺 ETA',
        '含 4 票达派思缺确认开航日，无法折算月度趋势，也未纳入到港时间轴。']);
    }

    const html = ''
      + '<div class="page-head"><div><h1>在途柜子监控</h1>'
      + '<p>以「柜」为单位跟踪生命周期。' + (PD.length
        ? '东立信给了 ' + PD.length + ' 柜「未出账 / 在途 / 待装柜」清单（' + (PS.loaded) + ' 柜已装柜、'
          + (PS.notLoaded) + ' 柜待装柜），只有海运费是报价、其他费用尚未出账；'
        : '当前只有 ') + S.length + ' 票历史柜无船司节点，状态由账单与付款倒推，标「推算」而不冒充实时。</p></div>'
      + '<button class="btn btn-ghost btn-sm" id="tr-gloss">状态怎么来的</button></div>'

      + '<div class="grid g4" style="margin-bottom:14px">'
      + kpiCard({ label: '在办柜子', value: rows.length, unit: '柜', accent: true,
        sub: PD.length ? PD.length + ' 柜来自东立信清单（' + PS.loaded + ' 已装柜 / ' + PS.notLoaded + ' 待装柜）' : '—' })
      + kpiCard({ label: '已到港 · 未出账', value: arrived.length, unit: '柜',
        sub: arrived.length ? '最早已到港 ' + Math.max.apply(null, arrived.map((r) => dayDiff(TODAY, dparse(r.ETA)))) + ' 天，应催对账单' : '暂无' })
      + kpiCard({ label: '预估总价（未出账）', value: 'US$' + n0(PS ? PS.estTotal : 0), unit: '',
        sub: PS ? '海运费 ' + n0(PS.oceanUsd) + ' 已定 ＋ 其他 ' + n0(PS.estOther) + ' 预估' : '—' })
      + kpiCard({ label: '待付款柜子', value: pending.length, unit: '票', sub: '折RMB ' + n0(sum(pending, (s) => s.payment.conv)) })
      + '</div>'

      + '<div class="card" style="margin-bottom:14px"><div class="card-h"><h3>生命周期看板</h3>'
      + '<span class="sub">S1 → S6 状态即进度；已结清 ' + paidPays().length + ' 票归档在待付款中心</span></div>'
      + '<div class="card-b"><div class="board">'
      + cols.map((c) => {
        const cards = board[c.key];
        const shown = state.boardExpand ? cards : cards.slice(0, 5);
        return '<div class="col"><div class="col-h"><b>' + c.name + '</b><span class="n">' + cards.length + '</span></div>'
          + '<div class="col-body">'
          + (shown.length ? shown.map((x) => '<div class="tcard" ' + (x.kind === 'bill' ? 'data-open="' + esc(x.id) + '"' : 'data-track="' + esc(x.id) + '"') + '>'
            + '<div class="tc-top"><span class="tc-id">' + esc(x.id) + '</span>' + (x.overdue ? '<span class="chip c-bad">逾期</span>' : '') + '</div>'
            + '<div class="tc-meta">' + esc(x.sup) + ' · ' + esc(x.pod || '—') + '</div>'
            + '<div class="tc-foot"><span>' + esc(x.note) + '</span><b class="tnum">' + (isNum(x.amount)
              ? (x.kind === 'bill' ? '¥' + n0(x.amount) : '$' + n0(x.amount))
              : (x.kind === 'bill' ? '<span class="sub2">原币待折算</span>' : '待报价')) + '</b></div>'
            + '</div>').join('') : '<div class="empty">' + c.desc + '<br>暂无柜子</div>')
          + (cards.length > 5 && !state.boardExpand ? '<button class="btn btn-ghost btn-sm" id="bd-more">展开其余 ' + (cards.length - 5) + ' 条</button>' : '')
          + '</div></div>';
      }).join('')
      + '</div>'
      + '<div class="note" style="margin-top:12px"><div><b>看板按「柜」计：</b>东立信清单的 ' + pendRows.length + ' 柜按 ETD/ETA 自动落到 已采购 / 在途 / 已到港，'
      + '已到港的 ' + arrived.length + ' 柜就是<b>该催对账单</b>的柜；「待出账」列在历史数据里已全部出账，故为空。'
      + '状态只按日期推，不冒充船司实时节点。</div></div>'
      + '</div></div>'

      + (PD.length ? '<div class="card" style="margin-bottom:14px"><div class="card-h">'
        + '<h3>东立信未出账清单：' + PD.length + ' 柜</h3>'
        + '<span class="sub">' + esc((D.pendingMeta || {}).source || '') + ' · 清单日 ' + esc((PS || {}).asOf || '')
        + '　·　海运费为报价，其他三段为预估</span>'
        + '<button class="btn btn-ghost btn-sm" id="pd-export" style="margin-left:auto">导出清单</button></div>'
        + '<div class="card-b"><div class="tbl-wrap"><table class="tbl"><thead><tr>'
        + '<th style="width:88px">状态</th><th>柜号 / 提单号 / 船班</th><th style="width:88px">目的港</th>'
        + '<th>ETD 发船</th><th>ETA 到港</th><th class="r">天数</th><th class="r">海运费</th>'
        + '<th class="r">预估其他</th><th class="r">预估总价</th><th>预估依据</th><th>风险</th>'
        + '</tr></thead><tbody>'
        + PD.map((r) => {
          const e = r.est || {};
          const st = PD_ST[r.status] || 'c-gray';
          const spn = (r.supp && r.supp.notes) || [];
          const supEtd = spn.some((n) => n.indexOf('ETD') === 0);
          const supEta = spn.some((n) => n.indexOf('ETA') === 0);
          const supTip = spn.concat(['清单原值保留，不改数']).join('；');
          return '<tr>'
            + '<td><span class="chip ' + st + ' c-dot">' + esc(r.status) + '</span></td>'
            + '<td class="mono">' + (r.containerOk === false
              ? '<span class="sub2">' + esc(r.container || '待定') + '</span>'
              : '<b>' + esc(r.container || '—') + '</b>')
            + '<div class="sub2 mono">' + esc(r.blMain || r.bl) + '</div>'
            + (r.blCarrier ? '<div class="sub2 mono">' + esc(r.blCarrier) + '</div>' : '')
            + '<div class="sub2" style="color:#98a2b3">' + esc(r.shipCall || '船班号待补') + '</div></td>'
            + '<td class="nowrap">' + esc(r.podShort || r.pod) + '</td>'
            + '<td class="sub2 nowrap">' + esc(r.etd || '—')
            + (supEtd ? '<i class="cmark" style="background:#ecfdf5;color:#047857" title="' + esc(supTip) + '">更正</i>' : '')
            + '</td>'
            + '<td class="sub2 nowrap">' + esc(r.eta || '—')
            + (r.etaNote ? '<i class="cmark" style="background:#eef2ff;color:#4f46e5" title="' + esc(r.etaNote) + '">推定</i>' : '')
            + (supEta ? '<i class="cmark" style="background:#ecfdf5;color:#047857" title="' + esc(supTip) + '">更正</i>' : '')
            + '</td>'
            + '<td class="r tnum">' + (r.transitDays != null ? r.transitDays : '—') + '</td>'
            + '<td class="r tnum">' + n0(r.oceanUsd) + '</td>'
            + '<td class="r tnum" title="国内段 ' + n2(e['国内段费用']) + ' ＋ 海外段 ' + n2(e['海外段费用'])
              + ' ＋ 卡派 ' + n2(e['卡派费用']) + '">' + n0(r.estOther)
            + '<div class="sub2 nowrap" style="font-size:10px">' + n0(e['国内段费用']) + '+' + n0(e['海外段费用'])
              + '+' + n0(e['卡派费用']) + '</div></td>'
            + '<td class="r tnum"><b>' + n0(r.estTotal) + '</b>'
            + '<div class="sub2 nowrap" style="font-size:10px">' + n0(r.estLo) + '–' + n0(r.estHi) + '</div></td>'
            + '<td class="sub2 nowrap" title="参考历史票：' + esc((r.basisRefs || []).join('、'))
              + '">' + esc(r.basis || '') + ' ' + (r.basisN || 0) + ' 票</td>'
            + '<td>' + ((r.flags || []).length
              ? '<span class="chip c-warn" title="' + esc(r.flags.join('；')) + '">⚠ ' + r.flags.length + '</span>'
              : '<span class="sub2">—</span>') + '</td></tr>';
        }).join('')
        + '</tbody><tfoot><tr class="total-row"><td colspan="6">合计 ' + PD.length + ' 柜（已定部分 + 预估部分）</td>'
        + '<td class="r tnum">' + n0(PS.oceanUsd) + '</td><td class="r tnum">' + n0(PS.estOther) + '</td>'
        + '<td class="r tnum"><b>' + n0(PS.estTotal) + '</b><div class="sub2">' + n0(PS.estLo) + '–' + n0(PS.estHi) + '</div></td>'
        + '<td colspan="2" class="sub2">USD · 预估非账单</td></tr></tfoot></table></div>'
        + '<div class="note warn" style="margin-top:11px"><div><b>预估怎么来的：</b>清单只给了海运费，其他费用东立信还没出账。'
        + '这里用<b>同一货代（东立信）同一港区历史已出账票的分段中位数</b>补三段——国内段（拖车/港杂/报关）、'
        + '海外段（税金/舱单/查验）、卡派（清关/提柜/派送/车架/目的港待时）——再与清单海运费相加得总价。'
        + '历史样本：' + pendBasisText() + '。'
        + '样本 < 2 票的港区退回全货代同港区中位数，并在「预估依据」列标出。'
        + '</div></div>'
        + '<div class="note" style="margin-top:9px"><div><b>口径纪律：</b>预估只用于<b>提前备钱和比价</b>，'
        + '不是应付金额、不进已出账 44 票的四段合计、不参与逐票守恒；东立信出账后以账单原值替换，'
        + '差额单独记录。柜号未定的 ' + (PD.filter((r) => r.containerOk === false).length) + ' 柜按清单原名显示，装柜后补真实柜号。</div></div>'
        + '</div></div>' : '')

      + '<div class="card" style="margin-bottom:14px"><div class="card-h"><h3>到港时间轴</h3>'
      + '<span class="sub">蓝＝东立信清单（' + pendRows.length + ' 柜）· 灰虚线＝订舱推算 · 彩色实线＝已出账历史票　·　红线＝今天 ' + D.today + '</span></div>'
      + '<div class="card-b" id="tl-box">' + timeline(rows) + '</div></div>'

      + '<div class="card" style="margin-bottom:14px"><div class="card-h"><h3>整柜费用预测</h3>'
      + '<span class="sub">已定部分取实值，未定部分用同目的港同柜型历史均价，给出低/中/高三档</span></div>'
      + '<div class="card-b"><div class="tbl-wrap"><table class="tbl"><thead><tr>'
      + '<th>柜 / 单号</th><th>目的港</th><th class="r">海运费（已定）</th><th class="r">国内段（预）</th>'
      + '<th class="r">海外段（预）</th><th class="r">卡派（预）</th><th class="r">合计 低 / 中 / 高</th><th>样本</th></tr></thead><tbody>'
      + preds.map((x) => {
        const known = isNum(x.ocean);
        const e = x.est;
        const tri = e
          ? n0(e.lo) + ' / ' + n0(e.total) + ' / ' + n0(e.hi)
          : (known ? n0(x.ocean + x.low) + ' / ' + n0(x.ocean + x.mid) + ' / ' + n0(x.ocean + x.high)
            : n0(8850 + x.mid) + ' / ' + n0(8925 + x.mid) + ' / ' + n0(9240 + x.mid));
        return '<tr><td class="bl">' + esc(x.t.柜号 || x.t.提单号 || x.t.SO || '休斯顿待订舱')
          + '<small>' + esc(x.t.提单号 || '') + (x.t.船公司 ? ' · ' + esc(x.t.船公司) : '') + '</small></td>'
          + '<td>' + esc(x.t.目的港) + '</td>'
          + '<td class="r tnum">' + (known ? n0(x.ocean) : '<span class="sub2">报价 8850–9240</span>') + '</td>'
          + '<td class="r tnum">' + n0(x.parts['国内段费用']) + '</td>'
          + '<td class="r tnum">' + n0(x.parts['海外段费用']) + '</td>'
          + '<td class="r tnum">' + n0(x.parts['卡派费用']) + '</td>'
          + '<td class="r tnum"><b>' + tri + '</b></td>'
          + '<td class="sub2">' + (e ? esc(e.basis) + ' ' + e.basisN + ' 票<br>低=历史最小 高=历史最大'
            : x.pr.n + ' 票同港历史<br>低=历史最小 高=历史最大') + '</td></tr>';
      }).join('')
      + '</tbody></table></div>'
      + '<div class="note warn" style="margin-top:11px"><div><b>预测不等于报价。</b>东立信清单里的柜用「同货代同港区历史中位数」估其他三段，'
      + '海运费取清单原值；其余柜的三档来自同目的港全部历史柜的实际费用区间。两者都不含当次特殊附加（查验、滞箱、异提）。'
      + '休斯顿待订舱那一柜尚未定价，按三家报价区间代入，中档取阳明 8,925。</div></div>'
      + '</div></div>'

      + '<div class="grid g2">'
      + '<div class="card"><div class="card-h"><h3>预警</h3><span class="sub">按当前日期推算 · ' + TODAY.toISOString().slice(0, 10) + '</span></div>'
      + '<div class="card-b" style="display:flex;flex-direction:column;gap:9px">'
      + warns.map((w) => warnItem(w[0], w[1], w[2])).join('')
      + '</div></div>'

      + '<div class="card"><div class="card-h"><h3>数据缺口</h3><span class="sub">这块决定模块可信度</span></div><div class="card-b" style="display:flex;flex-direction:column;gap:11px">'
      + barLine('有 ETD + ETA 节点', D.tracking.filter((t) => t.ETD && t.ETA).length, S.length + D.tracking.length, '#0e7490')
      + barLine('有实际 ATD/ATA 证据', 0, S.length + D.tracking.length, '#94a3b8')
      + '<div class="note"><div>ETD/ETA 来自《已订舱船期跟踪》手工录入，<b>ETA 为航程推算值</b>；'
      + '历史 ' + S.length + ' 票只有开航日与到港日，没有船司 ATD/ATA、没有柜动态、没有提柜回执。'
      + '要把它做成真正的实时在途，需要接入船司或货代接口，或至少每周人工登记一次。</div></div>'
      + '</div></div>'
      + '</div>';

    $('#view').innerHTML = html;
    document.querySelectorAll('[data-open]').forEach((n) => { n.onclick = () => openTicket(n.dataset.open); });
    document.querySelectorAll('[data-track]').forEach((n) => {
      n.onclick = () => {
        const t = rows.find((r) => (r.柜号 || r.提单号 || r.SO || '待订舱') === n.dataset.track);
        if (t) openTrack(t);
      };
    });
    const more = $('#bd-more'); if (more) more.onclick = () => { state.boardExpand = true; render(); };
    const pdx = $('#pd-export');
    if (pdx) pdx.onclick = () => downloadCsv('东立信_未出账在途待装柜_预估.csv',
      ['序号', '状态', '柜号', '提单号', '主单号', '承运人单号', '起运港', '目的港', '船班号', 'ETD发船', 'ETA到港',
        'ETD清单原值', 'ETA原始值', '用户更正', '海运天数', '海运费USD', '预估国内段USD', '预估海外段USD', '预估卡派USD', '预估其他USD',
        '预估总价USD', '预估下限USD', '预估上限USD', '预估依据', '参考票数', '参考提单号', '风险提示', '来源文件'],
      PD.map((r, i) => [i + 1, r.status, r.container, r.bl, r.blMain, r.blCarrier, r.pol, r.pod, r.shipCall,
        r.etd, r.eta, r.etdRaw || '', r.etaRaw,
        ((r.supp && r.supp.notes) || []).join('；') || (r.supp && r.supp.note) || '',
        r.transitDays != null ? r.transitDays : '', r.oceanUsd,
        r.est['国内段费用'], r.est['海外段费用'], r.est['卡派费用'], r.estOther, r.estTotal, r.estLo, r.estHi,
        r.basis, r.basisN, (r.basisRefs || []).join('、'), (r.flags || []).join('；'),
        (D.pendingMeta || {}).source]));
    $('#tr-gloss').onclick = () => openModal('状态是怎么推出来的', ''
      + '<p>设计文档定义 6 个状态。但数据里没有船司节点，所以这里的实现方式是「<b>有节点的用节点，没节点的用账单与付款倒推</b>」，并标注依据。</p>'
      + '<h4>有 ETD/ETA（东立信清单 ' + pendRows.length + ' 柜 + 未订舱 1 柜）</h4><ul>'
      + '<li>未订舱 → <b>S1 代采购</b></li><li>已订舱未开航 → <b>S2 已采购</b></li>'
      + '<li>已开航未到港 → <b>S3 在途</b></li><li>已过 ETA → <b>S4 已到港待出账</b>（不写「已提柜」，因为没有提柜回执）</li></ul>'
      + '<h4>44 票历史柜</h4><ul>'
      + '<li>付款类别为待付款/待确认 → <b>S6 待付款</b></li>'
      + '<li>已付款 → 归档为「已结清」，不进看板主线</li>'
      + '<li>S5 待出账在历史数据里没有落点（这些柜都已出账），所以列为空列</li></ul>'
      + '<p>空列不是没做，而是<b>这批数据里确实没有处于该状态的柜子</b>。硬造几张卡片填满看板，反而会骗自己。</p>');
  }

  /* 未出账清单的状态色 */
  const PD_ST = { '待装柜': 'c-gray', '待开船': 'c-info', '在途': 'c-warn', '已到港未出账': 'c-bad', '待定': 'c-gray' };

  /* 预估样本说明：每个港区用了多少票、哪家 */
  function pendBasisText() {
    const B = D.pendingBasis || {};
    const NAME = { USNY: '纽约', USSAV: '萨凡纳', USHOU: '休斯顿', USLAX: '美西 LA/LB' };
    const out = [];
    Object.keys(NAME).forEach((fam) => {
      const d = (B[fam] || {});
      const b = d['东立信'] || d['全货代'];
      if (b && b.n) out.push(NAME[fam] + ' ' + b.n + ' 票' + (b.scope && b.scope !== '东立信' ? '（全货代）' : ''));
    });
    return out.length ? out.join('、') : '无同港历史，按 0 估';
  }

  function warnItem(level, title, text) {
    const c = level === 'bad' ? '#b42318' : (level === 'warn' ? '#b54708'
      : (level === 'info' ? '#1d4ed8' : '#475467'));
    const bg = level === 'bad' ? '#fdeceb' : (level === 'warn' ? '#fff6e6'
      : (level === 'info' ? '#eef4ff' : '#f7f9fc'));
    return '<div style="display:flex;gap:9px;padding:9px 11px;border-radius:8px;background:' + bg + '">'
      + '<span style="width:6px;height:6px;border-radius:50%;background:' + c + ';margin-top:7px;flex:0 0 6px"></span>'
      + '<div><b style="font-size:12px;color:' + c + '">' + esc(title) + '</b>'
      + '<div class="sub2" style="margin-top:2px">' + esc(text) + '</div></div></div>';
  }

  function openTrack(t) {
    const st = trackingStage(t);
    const e = t.预估;
    const sup = t.更正 || null;
    const head = '<div class="dr-sec"><h4>当前阶段</h4><div class="note info"><div><b>' + st.label + '</b>　' + st.hint
      + '<div class="sub2" style="margin-top:3px">依据：' + (t.pending
        ? '东立信清单登记的 ETD/ETA' + (sup ? '，其中日期已按用户 2026-11-25 更正' : '（清单原值，不是推算）')
          + '；状态按今天日期推'
        : (t.ETD ? '手工登记 ETD/ETA（ETA 为推算值）' : '未订舱，仅有备货与询价记录')) + '</div></div></div></div>';

    const booking = '<div class="dr-sec"><h4>订舱信息</h4><dl class="kv">'
      + (t.柜号 ? kv('柜号', t.柜号 + (t.柜号已定 === false ? '（清单写的是装柜日，柜号未定）' : '')) : '')
      + kv('提单号', t.提单号) + kv('SO / 订单号', t.SO) + kv('船公司', t.船公司)
      + kv('船名 / 航次', [t.船名, t.航次].filter(Boolean).join(' / ')) + kv('ETD（发船）', t.ETD || '待定')
      + kv('ETA（到港）', (t.ETA || '待定') + (t.pending ? '' : (t.ETA ? '（推算）' : '')))
      + kv('航程', isNum(t.航程天) ? t.航程天 + ' 天' : '—')
      + kv('起运 / 目的港', (t.起运港 || '—') + ' → ' + t.目的港) + kv('柜型', t.柜型)
      + kv('成交价（海运费）', isNum(t.成交价USD) ? usd(t.成交价USD) : '待报价')
      + (t.原始 && t.原始.ETA ? kv('原手工登记', 'ETD ' + t.原始.ETD + ' / ETA ' + t.原始.ETA + '（订舱时推算，已被清单替换）') : '')
      + '</dl></div>';

    const curV = [t.船名, t.航次].filter(Boolean).join(' ');
    const supRows = [];
    if (sup) {
      if (sup.etdRaw && sup.etdRaw !== t.ETD) supRows.push(['ETD（发船）', sup.etdRaw, t.ETD]);
      if (sup.etaRaw0 && sup.etaRaw0 !== t.ETA) supRows.push(['ETA（到港）', sup.etaRaw0, t.ETA]);
      if (sup.vesselRaw && sup.vesselRaw.replace(/\s+/g, '') !== curV.replace(/\s+/g, ''))
        supRows.push(['船名 / 航次', sup.vesselRaw, curV]);
    }
    const supB = supRows.length ? '<div class="dr-sec"><h4>用户更正（2026-11-25）</h4>'
      + '<div class="note info" style="display:block"><div>按用户口述更正，<b>以更正值为准</b>；'
      + '清单原值保留在下表，原始 Excel 未改动。</div></div>'
      + '<table class="tbl" style="margin-top:8px"><thead><tr><th>字段</th><th>清单原值</th><th>更正后（采用）</th></tr></thead><tbody>'
      + supRows.map((r) => '<tr><td>' + esc(r[0]) + '</td><td class="sub2 mono">' + esc(r[1])
        + '</td><td class="mono"><b>' + esc(r[2]) + '</b></td></tr>').join('')
      + '</tbody></table>'
      + ((sup.note ? '<div class="sub2" style="margin-top:8px">' + esc(sup.note) + '</div>' : '')) + '</div>' : '';

    const est = e ? '<div class="dr-sec"><h4>费用预估（未出账）</h4>'
      + '<div class="note warn" style="display:block"><div><b>只有海运费是东立信报的，其余三段是预估。</b>'
      + '预估方法：同一货代同一港区历史已出账票的分段中位数（本次样本 ' + esc(e.basis) + ' ' + e.basisN + ' 票'
      + (e.refs && e.refs.length ? '，参考 ' + esc(e.refs.slice(0, 4).join('、')) : '') + '）。</div></div>'
      + '<table class="tbl" style="margin-top:9px"><thead><tr><th>费用段</th><th class="r">金额 USD</th><th>性质</th></tr></thead><tbody>'
      + '<tr><td>海运费</td><td class="r tnum">' + n2(t.成交价USD) + '</td><td class="sub2">清单报价（已定）</td></tr>'
      + '<tr><td>国内段费用</td><td class="r tnum">' + n2(e.segs['国内段费用']) + '</td><td class="sub2">预估 · 拖车/港杂/报关</td></tr>'
      + '<tr><td>海外段费用</td><td class="r tnum">' + n2(e.segs['海外段费用']) + '</td><td class="sub2">预估 · 税金/舱单/查验</td></tr>'
      + '<tr><td>卡派费用</td><td class="r tnum">' + n2(e.segs['卡派费用']) + '</td><td class="sub2">预估 · 清关/提柜/派送</td></tr>'
      + '<tr class="total-row"><td>预估总价</td><td class="r tnum"><b>' + n2(e.total) + '</b></td>'
      + '<td class="sub2">区间 ' + n2(e.lo) + ' – ' + n2(e.hi) + '</td></tr>'
      + '</tbody></table>'
      + '<div class="sub2" style="margin-top:8px">区间下限/上限＝历史样本里「其他三段合计」的最小/最大值 + 本柜海运费；'
      + '不是承诺价，出账后以账单替换。</div></div>' : '';

    const risk = (t.风险提示 && t.风险提示.length) ? '<div class="dr-sec"><h4>待核事项 ' + t.风险提示.length + ' 条</h4>'
      + t.风险提示.map((f) => '<div class="note warn" style="margin-bottom:7px;display:block"><div>' + esc(f) + '</div></div>').join('')
      + '</div>' : '';

    openDrawer(t.柜号 || t.提单号 || '休斯顿待订舱', (t.船公司 || '') + ' · ' + t.目的港
      + (t.状态 ? ' · ' + t.状态 : ''),
      head + booking + supB + est + risk
      + (t.备注 ? '<div class="dr-sec"><h4>备注</h4><div class="note"><div>' + esc(t.备注) + '</div></div></div>' : '')
      + '<div class="dr-sec"><h4>来源</h4><dl class="kv">' + kv('文件', t.来源文件) + kv('数据性质', t.数据性质) + '</dl>'
      + (t.pending
        ? '<div class="note warn" style="margin-top:9px"><div>该柜费用<b>尚未出账</b>，所以没有四段实收与卡派对照；表中除海运费外都是预估。'
          + '东立信出账后应转入历史费用中心，并用账单原值替换预估，差额单独记录。</div></div>'
        : '<div class="note warn" style="margin-top:9px"><div>该柜费用尚未出账，因此没有四段费用与卡派对照。出账后应转入历史费用中心，并按实收替换预测值。</div></div>')
      + '</div>');
  }

  /* 时间轴：标签固定 150px，轨道等宽；刻度、网格、今天线都用轨道内的百分比，避免 calc 混算 */
  function timeline(rows) {
    const items = [];
    rows.forEach((t) => {
      if (!t.ETD) return;
      const podS = (D.shipments.find((x) => x.pod === t.目的港) || {}).podShort || t.目的港.replace(/,.*/, '');
      items.push({
        label: (t.柜号 || t.提单号 || '待订舱') + ' · ' + podS.replace(/\s.*/, ''),
        start: dparse(t.ETD), end: dparse(t.ETA) || dparse(t.ETD),
        pred: !t.pending, color: t.pending ? '#0e7490' : '#6366f1',
        tip: (t.船公司 || '') + ' ' + (t.提单号 || '') + (t.柜号 ? ' · ' + t.柜号 : '')
          + '　ETD ' + t.ETD + '　ETA ' + (t.ETA || '待核')
          + (t.pending ? '（东立信清单）' : '（推算）')
          + (t.预估 ? '　预估总价 ' + usd(t.预估.total) : '')
      });
    });
    const recent = S.filter((s) => s.etd && s.eta).sort((a, b) => (b.etd || '').localeCompare(a.etd || '')).slice(0, 10);
    recent.forEach((s) => {
      items.push({
        label: s.podShort + ' · ' + (s.container || s.bl.slice(-7)),
        start: dparse(s.etd), end: dparse(s.eta), pred: false,
        color: SUP_COLOR[s.supplier] || '#0ea5e9',
        tip: s.bl + '　' + s.etd + ' → ' + s.eta + '　' + (s.transitDays != null ? s.transitDays + ' 天' : '—') + '　' + s.supplier + (s.etaSupp ? '（到港按舱单补录）' : ''),
        bl: s.bl
      });
    });
    if (!items.length) return '<div class="empty">无可用日期</div>';

    const min = new Date(Math.min.apply(null, items.map((i) => i.start).concat([TODAY])) - 12 * 86400000);
    const max = new Date(Math.max.apply(null, items.map((i) => i.end).concat([TODAY])) + 12 * 86400000);
    const span = max - min;
    const p = (d) => Math.max(0, Math.min(100, (d - min) / span * 100));

    const ticks = [];
    const cur = new Date(min.getFullYear(), min.getMonth(), 1);
    while (cur <= max) {
      if (cur >= min) ticks.push({ x: p(cur), label: (cur.getMonth() + 1) + '月' });
      cur.setMonth(cur.getMonth() + 1);
    }
    const gridHtml = ticks.map((t) => '<i class="tl-grid" style="left:' + t.x.toFixed(3) + '%"></i>').join('');
    const nowX = p(TODAY);

    const head = '<div class="tl-row tl-head"><div class="tl-label"></div><div class="tl-track">'
      + ticks.map((t) => '<span class="tl-tick" style="left:' + t.x.toFixed(3) + '%">' + t.label + '</span>').join('')
      + '<span class="tl-flag" style="left:' + nowX.toFixed(3) + '%">今天 ' + mmdd(D.today) + '</span>'
      + '</div></div>';

    const body = items.map((i) => {
      const l = p(i.start);
      const w = Math.max(0.8, p(i.end) - l);
      return '<div class="tl-row"><div class="tl-label" title="' + esc(i.tip) + '">' + esc(i.label) + '</div>'
        + '<div class="tl-track">' + gridHtml
        + '<b class="tl-bar' + (i.pred ? ' pred' : '') + '" style="left:' + l.toFixed(3) + '%;width:' + w.toFixed(3) + '%;background:' + i.color + '" title="' + esc(i.tip) + '"></b>'
        + '<i class="tl-nowline" style="left:' + nowX.toFixed(3) + '%"></i>'
        + '</div></div>';
    }).join('');

    return '<div class="tl"><div class="tl-inner">' + head + body + '</div></div>'
      + '<div class="legend" style="margin-top:10px"><span><i class="sw" style="background:#6366f1"></i>订舱跟踪（ETA 推算）</span>'
      + SUPPLIERS.map((sp) => '<span><i class="sw" style="background:' + SUP_COLOR[sp] + '"></i>' + sp + '</span>').join('')
      + '<span class="muted">条长＝开航→到港；未登记 ETA 的柜不画</span></div>';
  }

  /* ================================================================== 海运监控 */

  /* 洛杉矶与长滩同属一个港区：船司按同一港区报价，柜子也常同一航次挂两港。
     分成两条线每条样本都被砍一半，航程图甚至会一格「无数据」——统一并成一条读。
     （在途清单本身就带 podFam：USLAX / USNY / USHOU / USSAV，这里对齐同一套键。） */
  const POD_REGION = {
    'LOS ANGELES, CA': ['USLAX', '洛杉矶 / 长滩 LA+LB'],
    'LONG BEACH, CA': ['USLAX', '洛杉矶 / 长滩 LA+LB'],
    'NEW YORK, NY': ['USNY', '纽约 NY'],
    'HOUSTON, TX': ['USHOU', '休斯顿 HOU'],
    'SAVANNAH, GA': ['USSAV', '萨凡纳 SAV'],
    'TORONTO, ON': ['CAYYZ', '多伦多 YYZ']
  };
  const REGION_LABEL = {};
  Object.keys(POD_REGION).forEach((k) => { REGION_LABEL[POD_REGION[k][0]] = POD_REGION[k][1]; });
  const regionOf = (s) => (POD_REGION[s.podGroup] || [])[0] || s.podGroup || '未知';

  function viewOcean() {
    const fcl = S.filter((s) => s.mode === 'FCL');
    const oceanFee = (s) => s.fees.filter((f) => f.name === '海运费').reduce((a, f) => a + f.amt, 0);
    const withOcean = fcl.filter((s) => oceanFee(s) > 0);
    const avgOcean = withOcean.length ? sum(withOcean, oceanFee) / withOcean.length : 0;
    const avgTotal = fcl.length ? sum(fcl, (s) => s.showUsd) / fcl.length : 0;
    const withCbm = S.filter((s) => isNum(s.cbm) && s.cbm > 0 && isNum(s.showUsd));
    const avgCbm = withCbm.length ? sum(withCbm, (s) => s.showUsd / s.cbm) / withCbm.length : 0;
    const oceanShare = sum(S, (s) => s.seg['海运费']) / sum(S, (s) => s.segTotal);

    /* 在途柜：东立信清单里海运费是「已定报价」，其他三段才是预估。
       海运费能进单价口径，但没有货代账单，一律单列标「在途」，不并进已出账均值。 */
    const pend = (D.pending || []).filter((x) => isNum(x.oceanUsd) && x.oceanUsd > 0);
    const pendAll = (D.pending || []);
    const pendOcean = sum(pend, (x) => x.oceanUsd);
    const billOcean = sum(withOcean, oceanFee);
    const allOceanUsd = billOcean + pendOcean;
    const allOceanN = withOcean.length + pend.length;
    const pendMonthOf = (x) => (x.etd || '').slice(0, 7);

    const months = uniq(fcl.map((s) => s.month).filter(Boolean)
      .concat(pend.map(pendMonthOf).filter(Boolean))).sort();
    const lblOf = (m) => monthLabel(m);
    /* 2026-11-27 用户口径：「按照发出的时间显示，不要显示在一个月上，精确到日」。
       所以 x 轴改成时间轴，点按真实发船日（已出账取提单开航日、在途取清单 ETD）落位；
       月均值线仍在，但锚点挪到该月各柜发船日的平均日，不再堆在「月初那一格」。 */
    const pad2 = (n) => (n < 10 ? '0' + n : '' + n);
    const dayOf = (s) => (s || '').slice(0, 10);
    const midOf = (m) => m + '-15';
    const anchorOf = (reg, m) => {
      const ds = fcl.filter((s) => s.month === m && regionOf(s) === reg && oceanFee(s) > 0 && s.etd)
        .map((s) => dparse(s.etd).getTime()).filter((x) => !isNaN(x));
      if (!ds.length) return midOf(m);
      const avg = ds.reduce((a, b) => a + b, 0) / ds.length;
      const d = new Date(avg);
      return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    };

    /* 地区：LA 与 LB 合并（USLAX），键空间与在途清单的 podFam 一致 */
    const regsBill = uniq(fcl.map(regionOf));
    const regsAllAll = uniq(regsBill.concat(pend.map((x) => x.podFam || '未知')));
    /* 目的港筛选：用户点图例只能「关掉」某一条，看不到「只剩某一条」，且 tooltip 会把别的港也列出来。
       这里给一个显式下拉，选中后只渲染该港的线与点。 */
    const ocPod = state.oceanPod && state.oceanPod !== 'ALL' && regsAllAll.indexOf(state.oceanPod) >= 0
      ? state.oceanPod : 'ALL';
    const regsAll = ocPod === 'ALL' ? regsAllAll : [ocPod];
    const regColor = {};
    const podColors = ['#2563eb', '#0e7490', '#7c3aed', '#b45309', '#059669', '#db2777', '#0891b2'];
    regsAll.forEach((r, i) => { regColor[r] = podColors[i % podColors.length]; });
    const regName = (r) => REGION_LABEL[r] || r;

    /* 月度单价（按地区）：只把真有海运费明细的票计入，避免 0 值把月均拉塌 */
    const regions = regsBill.filter((p) => fcl.filter((s) => regionOf(s) === p).length >= 2);
    const monthlyOcean = (reg, m) => {
      const list = fcl.filter((s) => s.month === m && regionOf(s) === reg && oceanFee(s) > 0);
      return list.length ? sum(list, oceanFee) / list.length : null;
    };

    /* 逐柜点：已出账按账单里的海运费行，在途按清单报价（空心圆，2026-11-27 由菱形改来） */
    const dots = [];
    withOcean.forEach((s) => {
      if (!s.month) return;
      const d = dayOf(s.etd) || midOf(s.month);
      dots.push({ d: d, m: s.month, lbl: lblOf(s.month), reg: regionOf(s), amt: oceanFee(s),
        container: s.container, bl: s.bl, sup: s.supplier, pend: false, note: '',
        podFull: s.podShort || s.pod || '' });
    });
    pend.forEach((x) => {
      const m = pendMonthOf(x);
      if (!m) return;
      const d = dayOf(x.etd) || midOf(m);
      dots.push({ d: d, m: m, lbl: lblOf(m), reg: x.podFam || '未知', amt: x.oceanUsd,
        container: x.container, bl: x.blMain || x.bl, sup: '东立信', pend: true, note: x.status || '在途',
        podFull: x.podShort || x.pod || '' });
    });
    const regOn = (r) => ocPod === 'ALL' || r === ocPod;
    const dotsOn = dots.filter((d) => regOn(d.reg));

    /* 横轴用「真实发船日」做类目，而不是日历刻度的月初格：
       时间轴（type: time）虽然按真实间隔排布，但 ECharts 会把刻度自动吸到每月 1 号，
       看上去还是「按月」。改成只列出真正出现过的日期，刻度就一定是某柜的发船日。 */
    const anchorMap = {};
    regions.filter(regOn).forEach((reg) => {
      months.forEach((m) => {
        if (monthlyOcean(reg, m) !== null) anchorMap[reg + '|' + m] = anchorOf(reg, m);
      });
    });
    const cats = uniq(dotsOn.map((d) => d.d).concat(Object.keys(anchorMap).map((k) => anchorMap[k]))).sort();

    const series = [];
    regions.filter(regOn).forEach((reg) => {
      const pts = months
        .map((m) => ({ m: m, v: monthlyOcean(reg, m) }))
        .filter((x) => x.v !== null)
        .map((x) => [anchorMap[reg + '|' + x.m], Math.round(x.v)]);
      series.push({
        name: regName(reg), type: 'line', smooth: false, showSymbol: false, connectNulls: false,
        lineStyle: { width: 2 }, itemStyle: { color: regColor[reg] }, z: 2,
        data: pts
      });
    });
    /* 只有月均线时看不出「同月不同价」，所以每个柜子单独一个点：
       实心圆＝已出账（货代账单海运费行），空心圆＝在途（清单报价，未出账）。
       2026-11-27 用户把在途标记从空心菱形改成空心圆——菱形在同色系里容易和「异常点」看混。 */
    regsAll.filter(regOn).forEach((reg) => {
      const list = dotsOn.filter((d) => d.reg === reg);
      if (!list.length) return;
      const bill = list.filter((d) => !d.pend);
      if (bill.length) {
        series.push({
          /* 散点与均线同名：图例点一次能把这一区的线和点一起关掉，不然只关线会看成「这区没数据」 */
          name: regName(reg), type: 'scatter', symbol: 'circle', symbolSize: 7, z: 5,
          itemStyle: { color: regColor[reg], borderColor: '#fff', borderWidth: 1 },
          data: bill.map((d) => ({ value: [d.d, Math.round(d.amt)], name: d.container || d.bl, meta: d }))
        });
      }
      const pl = list.filter((d) => d.pend);
      if (pl.length) {
        series.push({
          name: regName(reg), type: 'scatter', symbol: 'circle', symbolSize: 9, z: 6,
          itemStyle: { color: '#fff', borderColor: regColor[reg], borderWidth: 1.7 },
          data: pl.map((d) => ({ value: [d.d, Math.round(d.amt)], name: d.container || d.bl, meta: d }))
        });
      }
    });

    /* 货代对比 */
    const supBar = SUPPLIERS.map((sp) => {
      const list = fcl.filter((s) => s.supplier === sp && oceanFee(s) > 0);
      return {
        name: sp, n: list.length,
        ocean: list.length ? sum(list, oceanFee) / list.length : 0,
        total: fcl.filter((s) => s.supplier === sp).length ? sum(fcl.filter((s) => s.supplier === sp), (s) => s.showUsd) / fcl.filter((s) => s.supplier === sp).length : 0
      };
    }).filter((x) => x.n > 0);

    /* 航程：按合并后的地区算，LA+LB 12 票才够看区间 */
    const voyage = regions.map((reg) => {
      const list = fcl.filter((s) => regionOf(s) === reg && s.etd && s.eta);
      const days = list.map((s) => s.transitDays != null ? s.transitDays : dayDiff(dparse(s.eta), dparse(s.etd))).filter((d) => d > 0 && d < 90);
      return { pod: regName(reg), n: days.length, avg: days.length ? sum(days, (d) => d) / days.length : 0, min: days.length ? Math.min.apply(null, days) : 0, max: days.length ? Math.max.apply(null, days) : 0 };
    }).filter((x) => x.n > 0);

    /* 波动：只在相邻月份之间比较，跨月不做环比 */
    const fluct = [];
    const mIndex = (m) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7));
    regions.forEach((reg) => {
      const vals = months.map((m) => ({ m: m, v: monthlyOcean(reg, m), n: 1 })).filter((x) => x.v);
      for (let i = 1; i < vals.length; i++) {
        if (mIndex(vals[i].m) - mIndex(vals[i - 1].m) !== 1) continue;
        const p = (vals[i].v - vals[i - 1].v) / vals[i - 1].v * 100;
        if (Math.abs(p) >= 20) fluct.push({ pod: regName(reg), from: vals[i - 1], to: vals[i], p: p });
      }
    });

    const lcl = S.filter((s) => s.mode !== 'FCL');
    /* 运费是否只给总额：看费用行，不看 seg 合计——CNY 一口价票缺汇率时 seg 展示USD 为 0，用 seg 判会误判成「有分项」 */
    const isFlat = (s) => s.fees.length > 0 && s.fees.every((f) => f.seg === '整票一口价');

    /* ---------------- 各柜全费总价（统一 USD） ----------------
       已出账按货代账单四段（票级展示USD），在途按「海运费已定＋其余三段预估」；
       ARP另付 是账单外成本，单独一列，只有 2 柜有，其余 12 柜的 ARP 已在卡派段内，不重复计。 */
    const flatCols = [['国内段费用', '国内段'], ['海运费', '海运费'], ['海外段费用', '海外段'], ['卡派费用', '卡派']];
    const ocIdx = flatCols.findIndex((c) => c[0] === '海运费');
    /* 整票一口价（达派思退运票 USD 7,900）不单开一列：那票四段全是「—」，
       列宽 80px 只服务一行，改成在合计那行的口径里注明，宽度留给金额列。 */
    const flatOne = sum(fcl, (s) => (isNum(s.seg['整票一口价']) ? s.seg['整票一口价'] : 0));

    const tRows = [];
    fcl.forEach((s) => {
      const base = isNum(s.showUsd) ? s.showUsd : (isNum(s.segTotal) ? s.segTotal : null);
      const out = isNum(s.arpOutside) ? s.arpOutside : 0;
      const vals = flatCols.map((c) => (isNum(s.seg[c[0]]) ? s.seg[c[0]] : 0));
      const one = (s.seg['整票一口价'] || 0) > 0;
      tRows.push({
        kind: 'bill', container: s.container, bl: s.bl, sup: s.supplier,
        etd: s.etd, pod: s.podShort || s.pod || '—',
        vals: vals, ocean: vals[ocIdx] || 0, arpOut: out,
        total: base == null ? null : base + out,
        note: (one ? '整票一口价 · 无分项' : '') + (base == null ? '（缺开航月汇率，按原币 USD 列）' : ''),
        arpKind: s.hasArp ? (out ? 'out' : 'in') : '',
        inspected: !!s.inspected, pickup: s.pickup || ''
      });
    });
    pendAll.forEach((x) => {
      const e = x.est || {};
      const vals = flatCols.map((c) => (c[0] === '海运费' ? (x.oceanUsd || 0) : (isNum(e[c[0]]) ? e[c[0]] : 0)));
      tRows.push({
        kind: 'pend', container: x.container, bl: x.blMain || x.bl, sup: '东立信',
        etd: x.etd, pod: x.podShort || x.pod || '—',
        vals: vals, ocean: x.oceanUsd || 0, arpOut: 0, total: x.estTotal,
        note: x.status || '在途', arpKind: ''
      });
    });

    /* 2026-11-27 用户要求：这张表加一个目的港筛选。选项按表内实际出现的港拼出来，
       不带「未填」这种空值项；筛完合计与平均价都跟着重算，不留全量数字在表尾。 */
    const podsAll = uniq(tRows.map((r) => r.pod).filter((x) => x && x !== '—')).sort();
    const ocPodT = state.oceanPodT && state.oceanPodT !== 'ALL' && podsAll.indexOf(state.oceanPodT) >= 0
      ? state.oceanPodT : 'ALL';
    const tRowsV = ocPodT === 'ALL' ? tRows : tRows.filter((r) => r.pod === ocPodT);

    const ocSort = state.oceanSort || 'total';
    const tSorted = tRowsV.slice().sort((a, b) => {
      /* 默认把已出账排在前面：预估混在真实账单里，最容易看错「哪几柜是真花的钱」 */
      const byTotal = (b.total || 0) - (a.total || 0);
      if (ocSort === 'total') return a.kind === b.kind ? byTotal : (a.kind === 'bill' ? -1 : 1);
      if (ocSort === 'etd') return (b.etd || '').localeCompare(a.etd || '') || byTotal;
      if (ocSort === 'pod') return (a.pod || '').localeCompare(b.pod || '', 'zh') || byTotal;
      if (ocSort === 'ocean') return (b.ocean || 0) - (a.ocean || 0);
      return byTotal;
    });
    const bRows = tRowsV.filter((r) => r.kind === 'bill');
    const pRows = tRowsV.filter((r) => r.kind === 'pend');
    const cSum = (list, i) => sum(list, (r) => r.vals[i]);

    const money = (v, est) => (v ? ((est ? '<span class="sub2">≈</span>' : '') + n2(v)) : '<span class="sub2">—</span>');

    const tHead = '<tr><th class="stick" style="width:158px">柜号 / 提单号</th><th style="width:116px">货代</th>'
      + '<th style="width:106px">开航日</th><th style="width:88px">目的港</th>'
      + flatCols.map((c) => '<th class="r">' + c[1] + '</th>').join('')
      + '<th class="r" title="ARP 提柜费未进货代账单的部分，属账单外成本">ARP另付</th>'
      + '<th class="r">合计 USD</th><th style="width:112px">口径</th></tr>';

    const tBody = tSorted.map((r) => {
      const est = r.kind === 'pend';
      return '<tr' + (est ? ' data-est="1"' : '') + '>'
        + '<td class="mono nw stick"><b>' + esc(r.container || '待定') + '</b>'
        + (r.inspected ? '<i class="cmark" style="background:#fef3f2;color:#b42318" title="目的港海关查验，提柜日 ' + esc(r.pickup || '—') + '">查验</i>' : '')
        + '<div class="sub2 mono">' + esc(r.bl) + '</div></td>'
        + '<td class="nw">' + supTag(r.sup) + (r.arpKind ? arpTag('', r.arpKind === 'out') : '') + '</td>'
        + '<td class="mono nw">' + (est ? '<span class="sub2">计划</span> ' : '') + esc(fmtDate(r.etd)) + '</td>'
        + '<td class="nw">' + esc(r.pod) + '</td>'
        + flatCols.map((c, i) => '<td class="r tnum nw">' + money(r.vals[i], est) + '</td>').join('')
        + '<td class="r tnum nw">' + (r.arpOut ? '<b class="up">' + n2(r.arpOut) + '</b>' : '<span class="sub2">—</span>') + '</td>'
        + '<td class="r tnum nw"><b>' + (r.total == null ? '<span class="sub2">待折算</span>' : (est ? '<span class="sub2">≈</span>' : '') + n2(r.total)) + '</b></td>'
        + '<td class="nw">' + (est
          ? '<span class="chip c-warn c-dot">在途·预估</span><div class="sub2">' + esc(r.note) + '</div>'
          : '<span class="chip c-ok c-dot">已出账</span>' + (r.note ? '<div class="sub2">' + esc(r.note) + '</div>' : ''))
        + '</td></tr>';
    }).join('');

    const tFoot = '<tr class="total-row"><td colspan="4">已出账 ' + bRows.length + ' 柜 · 货代账单合计</td>'
      + flatCols.map((c, i) => '<td class="r tnum">' + n2(cSum(bRows, i)) + '</td>').join('')
      + '<td class="r tnum">' + n2(sum(bRows, (r) => r.arpOut)) + '</td>'
      + '<td class="r tnum">' + n2(sum(bRows, (r) => r.total)) + '</td>'
      + '<td class="sub2" style="font-weight:400">' + (flatOne ? '另含整票一口价 ' + n2(flatOne) : '') + '</td></tr>'
      + '<tr data-est="1"><td colspan="4">在途 / 待装柜 ' + pRows.length + ' 柜 · 海运费已定＋其余预估</td>'
      + flatCols.map((c, i) => '<td class="r tnum">' + (cSum(pRows, i) ? '<span class="sub2">≈</span>' + n2(cSum(pRows, i)) : '<span class="sub2">—</span>') + '</td>').join('')
      + '<td class="r tnum"><span class="sub2">—</span></td>'
      + '<td class="r tnum"><span class="sub2">≈</span>' + n2(sum(pRows, (r) => r.total)) + '</td><td></td></tr>'
      + '<tr class="total-row"><td colspan="4">合计 ' + tRowsV.length + ' 柜（含在途预估）</td>'
      + flatCols.map((c, i) => '<td class="r tnum">' + n2(cSum(tRowsV, i)) + '</td>').join('')
      + '<td class="r tnum">' + n2(sum(tRowsV, (r) => r.arpOut)) + '</td>'
      + '<td class="r tnum">' + n2(sum(tRowsV, (r) => r.total)) + '</td><td></td></tr>';

    const html = ''
      + '<div class="page-head"><div><h1>海运监控中心</h1>'
      + '<p>只统计海运费这一项（O/F 及随海运计收的附加费），不把清关、税金、卡派混进来，否则单价趋势会被目的港杂费带跑。</p></div></div>'

      + '<div class="grid g4" style="margin-bottom:14px">'
      + kpiCard({ label: '平均海运费（已出账）', value: usd(avgOcean), unit: '/柜', accent: true,
        sub: '整柜 ' + withOcean.length + ' 票有海运费明细' })
      + kpiCard({ label: '单柜平均总成本', value: usd(avgTotal), sub: '整柜 ' + fcl.length + ' 票（含加拿大 1 票）' })
      + kpiCard({ label: '单 CBM 平均成本', value: usd(avgCbm), unit: '/CBM', sub: '仅 ' + withCbm.length + ' 票有体积数据' })
      + kpiCard({ label: '海运费占成本', value: pc(oceanShare, 1), sub: '全量展示USD 中 O/F 占比' })
      + '</div>'

      + '<div class="note" style="margin:-4px 0 14px"><div>'
      + '<b>海运费口径（2026-11-26 起把在途柜并进来读）：</b>'
      + '已出账 ' + withOcean.length + ' 柜合计 ' + usd(billOcean) + '、均价 ' + usd(avgOcean) + '；'
      + '在途 ' + pend.length + ' 柜的海运费是<b>已定报价</b>（' + usd(pendOcean) + '，均价 ' + usd(pend.length ? pendOcean / pend.length : null) + '），'
      + '但这 ' + pend.length + ' 柜<b>还没出货代账单</b>，所以只并进下面的逐柜单价与总价表，<b>不混进已出账均价</b>；'
      + '两者并读共 ' + allOceanN + ' 柜、均价 ' + usd(allOceanN ? allOceanUsd / allOceanN : null) + '。'
      + '</div></div>'

      + '<div class="card" style="margin-bottom:14px"><div class="card-h"><h3>海运费单价趋势</h3>'
      + '<span class="sub">USD/柜 · 按实际发船日 · 每个柜子一个点（实心＝已出账，空心＝在途报价）</span>'
      + '<span style="margin-left:auto;display:flex;gap:8px;align-items:center">'
      + '<div class="field">目的港<select id="oc-pod">'
      + [['ALL', '全部港区']].concat(regsAllAll.map((r) => [r, regName(r)]))
        .map((o) => '<option value="' + esc(o[0]) + '"' + (o[0] === ocPod ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('')
      + '</select></div>'
      + '</span></div>'
      + '<div class="card-b"><div class="chart" id="c-ocean" style="height:320px"></div>'
      + '<div class="legend" style="margin-top:8px">'
      + '<span><i style="width:9px;height:9px;border-radius:50%;background:#475467"></i>实心圆＝已出账单柜（货代账单海运费行）</span>'
      + '<span><i style="width:9px;height:9px;border-radius:50%;background:#fff;box-shadow:inset 0 0 0 1.7px #475467"></i>空心圆＝在途柜（清单报价，未出账）</span>'
      + '<span><i style="width:14px;height:2px;background:#475467;vertical-align:3px"></i>细线＝同地区当月均值</span>'
      + '</div>'
      + '<div class="note" style="margin-top:8px"><div>横轴是<b>实际发船日</b>，精确到日，不再把一个月里的柜子压在同一格；'
      + '刻度只列真正有柜子的日期（同一天合到一格），所以相邻刻度的<b>间隔不按天数等比</b>，要看真实间隔请 hover 看具体日期；'
      + '线是同地区当月<b>均值</b>（只算真有海运费明细的票，锚点落在该月各柜发船日的平均日），点才是每个柜子的实际价格。'
      + '洛杉矶与长滩按<b>同一港区</b>合并成一条（柜子常同一航次挂两港，拆开每条样本都太少），hover 点会写出落地港。'
      + '目的港下拉与图例都能筛，两者叠加生效。</div></div>'
      + '</div></div>'

      + '<div class="card" style="margin-bottom:14px"><div class="card-h"><h3>各柜全费总价（USD）</h3>'
      + '<span class="sub">' + tRowsV.length + ' 柜' + (ocPodT === 'ALL' ? '' : '（' + esc(ocPodT) + '）')
      + ' · 已出账 ' + bRows.length + ' ＋ 在途 ' + pRows.length + ' · 统一折美元 · 左右可滑</span>'
      + '<span style="margin-left:auto;display:flex;gap:8px;align-items:center">'
      + '<div class="field">目的港<select id="oc-pod-t">'
      + [['ALL', '全部目的港']].concat(podsAll.map((x) => [x, x]))
        .map((o) => '<option value="' + esc(o[0]) + '"' + (o[0] === ocPodT ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('')
      + '</select></div>'
      + '<div class="field">排序<select id="oc-sort">'
      + [['total', '合计降序（已出账在前）'], ['ocean', '海运费降序'], ['etd', '开航日倒序'], ['pod', '目的港']]
        .map((o) => '<option value="' + o[0] + '"' + (ocSort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('')
      + '</select></div>'
      + '<button class="btn btn-ghost btn-sm" id="oc-export">导出 CSV</button></span></div>'
      /* 表高固定，合计行会滚出视野，所以顶部先给一条常驻汇总 */
      + '<div style="display:flex;gap:16px;flex-wrap:wrap;padding:10px 16px;border-bottom:1px solid var(--line-soft);background:#fcfdff;font-size:12px;color:var(--ink2)">'
      + '<span>已出账 ' + bRows.length + ' 柜 <b class="tnum">' + usd(sum(bRows, (r) => r.total)) + '</b></span>'
      + '<span>在途 ' + pRows.length + ' 柜（预估）<b class="tnum" style="color:#b54708">≈' + usd(sum(pRows, (r) => r.total)) + '</b></span>'
      + '<span>合计 ' + tRowsV.length + ' 柜 <b class="tnum">' + usd(sum(tRowsV, (r) => r.total)) + '</b></span>'
      + '<span>平均每柜 <b class="tnum">' + usd(bRows.length ? sum(bRows, (r) => r.total) / bRows.length : null)
      + '</b><span class="sub2">（已出账口径）</span></span>'
      + '<span class="sub2">含在途的平均 ≈' + usd(tRowsV.length ? sum(tRowsV, (r) => r.total) / tRowsV.length : null) + '</span>'
      + '<span class="sub2">其中海运费 已出账 ' + usd(billOcean) + ' ＋ 在途 ' + usd(pendOcean) + '（已定报价）</span>'
      + '</div>'
      + '<div class="tbl-wrap" style="max-height:560px"><table class="tbl tbl-dense"><thead>' + tHead + '</thead><tbody>'
      + (tBody || emptyRow(flatCols.length + 6))
      + '</tbody><tfoot>' + tFoot + '</tfoot></table></div>'
      + '<div class="card-b" style="padding-top:0">'
      + '<div class="note"><div><b>合计 = 货代账单四段（国内段＋海运费＋海外段＋卡派）＋ ARP另付＋整票一口价。</b>'
      + 'ARP另付只有 <b>W226834909（650.00）</b> 与 <b>022G533562（690.00）</b> 两柜——这两柜的提柜费本来就不在货代账单里；'
      + '其余 12 柜的 ARP 已含在货代「派送/清关」内，不重复加。'
      + '达派思那票（DPSECO260126009）账单只给一个总价，四段全空、合计就是 7,900，所以表尾单独注明，不是漏列。'
      + '带 <span class="sub2">≈</span> 的是<b>预估</b>：在途柜只有海运费是报价，其他三段按东立信同港区历史中位数推，出账后按实收替换。'
      + '散货 5 票没有柜号，不在本表（在下面「散货计价」里按票看）；表宽超出时左右滑，柜号列固定不动。</div></div>'
      + '<div class="note warn" style="margin-top:6px"><div>'
      + '这张表是<b>成本口径</b>，不是应付账款：达派思 1 票（DPSECO260126009，USD 7,900 一口价）没有开航月汇率，按原币美元直接列、不折算也不补 0；'
      + '在途 ' + pRows.length + ' 柜一分钱还没出账，别拿去当已发生成本对账。</div></div>'
      + '</div></div>'

      + '<div class="grid g2" style="margin-bottom:14px">'
      + '<div class="card"><div class="card-h"><h3>货代对比</h3><span class="sub">USD/柜 · 海运费 vs 单柜总成本</span></div>'
      + '<div class="card-b"><div class="chart" id="c-sup" style="height:250px"></div></div></div>'
      + '<div class="card"><div class="card-h"><h3>实际航程</h3><span class="sub">到港日 − 开航日 · 天</span></div>'
      + '<div class="card-b">'
      + (voyage.length ? voyage.map((v) => '<div class="bar-line" style="margin-bottom:9px"><span class="lb">' + esc(v.pod) + '</span>'
        + '<span class="track"><i style="width:' + (v.avg / 45 * 100).toFixed(1) + '%;background:#0e7490"></i></span>'
        + '<span class="v">' + n0(v.avg) + ' 天</span></div>'
        + '<div class="sub2" style="margin:-4px 0 10px 121px">' + v.n + ' 票 · 区间 ' + v.min + '–' + v.max + ' 天</div>').join('')
        : '<div class="empty">无同时具备开航与到港日期的柜子</div>')
      + '<div class="note" style="margin-top:6px"><div>航程＝到港日−开航日，来自总表日期，不是船司 ATD/ATA；含周末与港口排队，仅作节奏参考。</div></div>'
      + '</div></div></div>'

      + '<div class="grid g2">'
      + '<div class="card"><div class="card-h"><h3>环比波动预警</h3><span class="sub">阈值 ±20%</span></div>'
      + '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>航线</th><th>月份</th><th class="r">上月</th><th class="r">本月</th><th class="r">环比</th></tr></thead><tbody>'
      + (fluct.length ? fluct.sort((a, b) => Math.abs(b.p) - Math.abs(a.p)).map((f) => '<tr>'
        + '<td>' + esc(f.pod) + '</td><td class="sub2">' + f.from.m + ' → ' + f.to.m + '</td>'
        + '<td class="r tnum">' + n0(f.from.v) + '</td><td class="r tnum">' + n0(f.to.v) + '</td>'
        + '<td class="r tnum"><b class="' + (f.p > 0 ? 'up' : 'down') + '">' + (f.p > 0 ? '+' : '') + f.p.toFixed(1) + '%</b></td></tr>').join('')
        : '<tr><td colspan="5"><div class="empty">没有超过 ±20% 的月度波动</div></td></tr>')
      + '</tbody></table></div>'
      + '<div class="card-b" style="padding-top:0"><div class="note"><div>按月均价比较会掩盖同月不同船期的差异；单价异常应回到单票看，而不是直接用月均价下结论。</div></div></div>'
      + '</div>'

      + '<div class="card"><div class="card-h"><h3>散货（LCL）计价</h3><span class="sub">'
      + lcl.length + ' 票 · ' + lcl.filter((s) => isNum(s.billW)).length + ' 票有「费率 × 计费重」'
      + ' · ' + lcl.filter((s) => s.fees.some((f) => f.seg === '整票一口价')).length + ' 票运费仍是整票一口价'
      + '</span></div>'
      + '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>单号 / 账单性质</th><th>货代</th><th class="r">账单金额</th>'
      + '<th class="r" title="货代确认书上的计费重（KG）与费率">计费重 / 费率</th><th class="r">¥/KG</th></tr></thead><tbody>'
      + (lcl.length ? lcl.slice().sort((a, b) => {
        const pa = (isNum(a.billW) && a.origRmb) ? a.origRmb / a.billW : ((isNum(a.gw) && a.gw > 0 && a.origRmb) ? a.origRmb / a.gw : -1);
        const pb = (isNum(b.billW) && b.origRmb) ? b.origRmb / b.billW : ((isNum(b.gw) && b.gw > 0 && b.origRmb) ? b.origRmb / b.gw : -1);
        return pb - pa;
      }).map((s) => {
        const flat = isFlat(s);
        /* 有计费重就按计费重摊（这是货代自己的分母），没有才退回报关毛重并标「约」 */
        const w = isNum(s.billW) && s.billW > 0 ? s.billW : (isNum(s.gw) && s.gw > 0 ? s.gw : null);
        const per = (w && isNum(s.origRmb) && s.origRmb > 0) ? s.origRmb / w : null;
        const names = s.fees.filter((f) => f.seg !== '整票一口价').map((f) => f.name);
        const lump = s.fees.some((f) => f.seg === '整票一口价');
        return '<tr><td class="bl">' + esc(s.bl) + '<div class="sub2">'
          + (flat ? '整票一口价 · 无分项'
            : (lump ? '整票一口价＋' : '') + esc(names.slice(0, 2).join('＋'))
              + (names.length > 2 ? ' 等 ' + names.length + ' 项' : ''))
          + '</div></td><td>' + supTag(s.supplier) + '</td>'
          + '<td class="r tnum">' + (s.origRmb ? '¥' + n2(s.origRmb) : '') + (s.origUsd ? ' + $' + n2(s.origUsd) : '') + '</td>'
          + '<td class="r tnum">'
          + (isNum(s.billW)
            ? n0(s.billW) + ' KG<div class="sub2">货代价率 ¥' + s.billRate.toFixed(2) + ' · ' + esc(s.billItem || '') + '</div>'
            : ((isNum(s.gw) && s.gw > 0)
              ? '<span class="sub2">报关毛重</span> ' + s.gw.toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' KG'
                + '<div class="sub2">无计费重 · 无费率</div>'
              : '<span class="sub2">缺</span><div class="sub2">无计费重 · 无毛重</div>'))
          + '</td>'
          + '<td class="r tnum">' + (per
            ? (isNum(s.billW) ? '' : '<span class="sub2">约</span> ') + '¥' + per.toFixed(2)
            : '<span class="sub2">不可算</span>') + '</td>'
          + '</tr>';
      }).join('') : emptyRow(5))
      + '</tbody></table></div>'
      + '<div class="card-b" style="padding-top:0"><div class="note warn"><div>'
      + '<b>2026-11-26 起这张表分两种数，别再混着读：</b>'
      + '标了「货代价率」的那几票，分母是货代确认书上的<b>计费重</b>、单价是货代写的<b>费率</b>，'
      + '这才是报价口径（`CM26E0044`：合德快线私人卡派 9.8 元/KG × 2,622 KG，加报关费 100 后全票 9.84）；'
      + '其余票只有总额，只能把总价摊到<b>报关毛重</b>上，前面加「约」、且分不清运费与报关，<b>不是计费单价</b>。'
      + '既没计费重也没毛重的记「不可算」，不补 0、不估算。</div></div>'
      + '<div class="note" style="margin-top:6px"><div>为什么不能拿毛重反推：`DY003117` 账单 ¥30,356、报关毛重 2,120.9KG，'
      + '按毛重是 ¥14.31/KG；但货代按计费重 3,590KG 计，摊下来只有 ¥8.46/KG——<b>同一票相差约 69%</b>。'
      + '剩下 4 票要把单价做准，仍需索取计费重（CBM 或 KG）与费率、拼箱分拨清单，已列入待补凭证。</div></div></div>'
      + '</div></div>';

    $('#view').innerHTML = html;

    const ocSel = $('#oc-sort');
    if (ocSel) ocSel.onchange = () => { state.oceanSort = ocSel.value; render({ keepScroll: true }); };
    const ocPodSel = $('#oc-pod');
    if (ocPodSel) ocPodSel.onchange = () => { state.oceanPod = ocPodSel.value; render({ keepScroll: true }); };
    const ocPodTSel = $('#oc-pod-t');
    if (ocPodTSel) ocPodTSel.onchange = () => { state.oceanPodT = ocPodTSel.value; render({ keepScroll: true }); };
    const ocEx = $('#oc-export');
    if (ocEx) {
      ocEx.onclick = () => downloadCsv('各柜全费总价_USD_' + D.today + '.csv',
        ['柜号', '提单号', '货代', '开航日', '目的港', '口径']
          .concat(flatCols.map((c) => c[1] + '(USD)')).concat(['ARP另付(USD)', '合计(USD)']),
        tSorted.map((r) => [r.container || '待定', r.bl, r.sup, r.etd || '', r.pod,
          r.kind === 'pend' ? '在途预估（' + r.note + '）' : (r.note ? '已出账·' + r.note : '已出账')]
          .concat(r.vals.map((v) => (v ? Number(v.toFixed(2)) : '')))
          .concat([r.arpOut ? Number(r.arpOut.toFixed(2)) : '', r.total == null ? '' : Number(r.total.toFixed(2))])));
    }

    mkChart($('#c-ocean'), {
      tooltip: Object.assign({ trigger: 'item' }, TIP, {
        /* 2026-11-27：改成逐点触发。原来按 axis 触发，一次把同一横坐标上所有港口的柜子都列出来，
           用户筛了休斯顿，tooltip 里还是混着纽约、萨凡纳——看着像筛选没生效。
           现在 hover 哪个点就只说哪个柜子，日期精确到日。 */
        formatter: (pm) => {
          const d = (pm.data && pm.data.meta) ? pm.data.meta : null;
          if (d) {
            return '<b>' + esc(d.d) + '</b>　<span style="color:#98a2b3">' + esc(regName(d.reg)) + '</span><br/>'
              + '<i style="display:inline-block;width:7px;height:7px;margin-right:5px;vertical-align:1px;border-radius:50%;'
              + (d.pend
                ? 'background:#fff;box-shadow:inset 0 0 0 1.6px ' + (regColor[d.reg] || '#98a2b3')
                : 'background:' + (regColor[d.reg] || '#98a2b3'))
              + '"></i><b>' + esc(d.container || '待定') + '</b>　$' + n2(d.amt)
              + '<div style="color:#98a2b3;margin-top:2px">' + esc(d.sup || '') + '　提单 ' + esc(d.bl || '') + '</div>'
              + (d.pend ? '<div style="color:#b54708;margin-top:2px">在途·未出账（清单报价）</div>' : '')
              + (d.reg === 'USLAX' && d.podFull ? '<div style="color:#98a2b3">落地港 ' + esc(d.podFull) + '</div>' : '');
          }
          /* 均线点：给的是该月均值，锚点日写清楚，别让人以为那是某一柜的实际日期 */
          const v = pm.value && pm.value[0];
          const dt = v instanceof Date ? v : new Date(v);
          const ym = !isNaN(dt.getTime()) ? dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) : '';
          return '<b>' + esc(ym) + ' 月均</b>　' + esc(pm.seriesName) + '<br/>'
            + '<span style="color:#98a2b3">同月各柜海运费均值　$' + n2(pm.value[1]) + '</span>';
        }
      }),
      legend: {
        data: regions.map(regName), top: 0, right: 0, icon: 'roundRect',
        itemWidth: 10, itemHeight: 6, textStyle: { fontSize: 11, color: '#667085' }
      },
      grid: { left: 6, right: 34, top: 34, bottom: 6, containLabel: true },
      xAxis: Object.assign({}, AXIS, {
        type: 'category', boundaryGap: false, data: cats, splitLine: { show: false },
        axisLabel: Object.assign({}, AXIS.axisLabel, {
          hideOverlap: true,
          /* 类目轴给的是 'YYYY-MM-DD' 字符串；万一被换成 Date（含跨 realm 的 Date）也照常缩成 26-11-05 */
          formatter: (v) => {
            if (v && typeof v === 'object' && typeof v.getFullYear === 'function' && !isNaN(v.getTime())) {
              return pad2(v.getFullYear() % 100) + '-' + pad2(v.getMonth() + 1) + '-' + pad2(v.getDate());
            }
            return String(v || '').slice(2);
          }
        })
      }),
      yAxis: Object.assign({ type: 'value', name: 'USD/柜', nameTextStyle: { color: '#98a2b3', fontSize: 10 } }, AXIS),
      series: series
    });

    mkChart($('#c-sup'), {
      tooltip: Object.assign({ trigger: 'axis', axisPointer: { type: 'shadow' } }, TIP, { valueFormatter: (v) => '$' + n2(v) }),
      legend: { top: 0, right: 0, itemWidth: 8, itemHeight: 8, textStyle: { fontSize: 11, color: '#667085' } },
      grid: { left: 6, right: 12, top: 34, bottom: 6, containLabel: true },
      xAxis: Object.assign({ type: 'category', data: supBar.map((x) => x.name) }, AXIS, { splitLine: { show: false } }),
      yAxis: Object.assign({ type: 'value', name: 'USD', nameTextStyle: { color: '#98a2b3', fontSize: 10 } }, AXIS),
      series: [
        { name: '平均海运费', type: 'bar', barMaxWidth: 26, itemStyle: { color: '#2563eb', borderRadius: [3, 3, 0, 0] }, data: supBar.map((x) => Math.round(x.ocean)) },
        { name: '单柜总成本', type: 'bar', barMaxWidth: 26, itemStyle: { color: '#c7d7fe', borderRadius: [3, 3, 0, 0] }, data: supBar.map((x) => Math.round(x.total)) }
      ]
    });
  }

  /* ================================================================== 待付款 */
  function viewPayment() {
    const pend = pendingPays();
    const paid = paidPays();
    const od = overduePays();
    const soon = dueSoonPays(30);
    const pendConv = sum(pend, (p) => p.折RMB);
    const paidConv = sum(paid, (p) => p.折RMB);
    const doubt = D.issues.filter((i) => i.判定 === '存疑');

    /* 2026-11-27 用户要求：已付款那张卡「显示美元」，并且新增一张「未来一个月内需要支付的人民币及美元账单」。
       付款行的原币是美元＋人民币两条腿，所以折美元时人民币按该票账单月汇率折，缺汇率的票单列、不硬折。 */
    const shipRate = {};
    D.shipments.forEach((s) => { shipRate[s.bl] = isNum(s.rate) && s.rate > 0 ? s.rate : null; });
    const usdOf = (p) => {
      const r = shipRate[p.提单号];
      let u = isNum(p.美元金额) ? p.美元金额 : 0;
      const hasRmb = isNum(p.人民币金额) && p.人民币金额 > 0;
      if (hasRmb && r) u += p.人民币金额 / r;
      return { usd: u, orphanRmb: hasRmb && !r };
    };
    const paidUsd = sum(paid, (p) => usdOf(p).usd);
    const paidNoRate = paid.filter((p) => usdOf(p).orphanRmb).length;
    const soonRmb = sum(soon, (p) => (isNum(p.人民币金额) ? p.人民币金额 : 0));
    const soonUsdRaw = sum(soon, (p) => (isNum(p.美元金额) ? p.美元金额 : 0));
    const soonUsd = sum(soon, (p) => usdOf(p).usd);
    const soonNoRate = soon.filter((p) => usdOf(p).orphanRmb).length;

    const gapOf = (p) => p.付款到期日 ? dayDiff(dparse(p.付款到期日), TODAY) : null;
    const buckets = [
      { label: '逾期 > 30 天', list: pend.filter((p) => gapOf(p) !== null && gapOf(p) < -30), bad: true },
      { label: '逾期 0–30 天', list: pend.filter((p) => gapOf(p) !== null && gapOf(p) < 0 && gapOf(p) >= -30), bad: true },
      { label: '30 天内到期', list: pend.filter((p) => gapOf(p) !== null && gapOf(p) >= 0 && gapOf(p) <= 30) },
      { label: '30 天以上到期', list: pend.filter((p) => gapOf(p) !== null && gapOf(p) > 30) },
      { label: '账期待确认', list: pend.filter((p) => gapOf(p) === null) }
    ];
    const bySup = SUPPLIERS.map((sp) => ({
      sp: sp,
      pend: sum(pend.filter((p) => p.货代主体.indexOf(sp.replace('（胜马）', '')) >= 0 || p.货代主体 === sp), (p) => p.折RMB),
      paid: sum(paid.filter((p) => p.货代主体.indexOf(sp.replace('（胜马）', '')) >= 0 || p.货代主体 === sp), (p) => p.折RMB),
      n: pend.filter((p) => p.货代主体.indexOf(sp.replace('（胜马）', '')) >= 0 || p.货代主体 === sp).length
    })).filter((x) => x.pend + x.paid > 0);

    const all = pend.concat(paid).sort((a, b) => {
      const ra = a.付款到期日 ? dparse(a.付款到期日) : new Date(8.64e15);
      const rb = b.付款到期日 ? dparse(b.付款到期日) : new Date(8.64e15);
      return ra - rb;
    });

    const html = ''
      + '<div class="page-head"><div><h1>待付款中心</h1>'
      + '<p>应付与已付均按原币记录，折RMB 仅用于汇总。付款状态来自货代系统表与人工确认，<b>尚无银行流水核销</b>。'
      + '2026-11-26 按用户口述更正一次：东立信 <b>9.30 账期 5 笔</b>与 <b>10.31 账期 3 笔未付</b>，'
      + '7.31 五笔与达派思全部已付；只翻状态、未推断付款日期、未改金额。</p></div>'
      + '<button class="btn btn-primary btn-sm" id="pm-export">导出付款清单</button></div>'

      + '<div class="grid g4" style="margin-bottom:14px">'
      + kpiCard({ label: '待付款（折RMB）', value: n0(pendConv), accent: true })
      + kpiCard({ label: '已付款（USD）', value: usd(paidUsd),
        sub: paid.length + ' 票 · 人民币行按账单月汇率折美元' + (paidNoRate ? ' · ' + paidNoRate + ' 票缺汇率未折' : '') })
      + kpiCard({ label: '逾期', value: od.length, unit: '票', sub: '按到期日 vs ' + D.today })
      + kpiCard({ label: '未来 30 天应付', value: '¥' + n0(soonRmb),
        sub: '美元腿 ' + usd(soonUsdRaw) + '（原币）· 折合合计 ≈' + usd(soonUsd) + ' · '
          + soon.length + ' 票到期在 30 天内' + (soonNoRate ? ' · ' + soonNoRate + ' 票缺汇率未折' : '') })
      + '</div>'

      + '<div class="grid g1-2" style="margin-bottom:14px">'
      + '<div class="card"><div class="card-h"><h3>账龄分布</h3><span class="sub">票数 / 折RMB</span></div><div class="card-b">'
      + buckets.map((b) => '<div class="bar-line" style="margin-bottom:10px"><span class="lb">' + b.label + '</span>'
        + '<span class="track"><i style="width:' + (b.list.length / Math.max(1, pend.length) * 100).toFixed(1) + '%;background:' + (b.bad ? '#d92d20' : '#0ea5e9') + '"></i></span>'
        + '<span class="v">' + b.list.length + ' 票</span></div>'
        + '<div class="sub2" style="margin:-6px 0 10px 121px">折RMB ' + n0(sum(b.list, (p) => p.折RMB)) + '</div>').join('')
      + '<div class="sub2" style="margin-top:2px">合计 ' + pend.length + ' 票 · 折RMB ' + n0(pendConv) + '；达派思 4 票已付，无折RMB，按原币单列</div>'
      + '</div></div>'
      + '<div class="card"><div class="card-h"><h3>按货代：待付 vs 已付</h3><span class="sub">折RMB</span></div>'
      + '<div class="card-b"><div class="chart" id="c-pay" style="height:230px"></div></div></div>'
      + '</div>'

      + '<div class="card" style="margin-bottom:14px"><div class="card-h"><h3>审核联动：存疑金额</h3>'
      + '<span class="sub">不是扣款依据，只是谈判筹码</span></div><div class="card-b">'
      + '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>提单号</th><th>项目</th><th class="r">金额</th><th>规则</th><th>建议动作</th></tr></thead><tbody>'
      + (doubt.length ? doubt.map((i) => '<tr><td class="bl">' + esc(i.提单号) + '</td><td>' + esc(i.异常项目) + '</td>'
        + '<td class="r tnum">' + (isNum(i.金额) && Number(i.金额) > 0 ? n2(i.金额) + ' ' + esc(i.币种) : '—') + '</td>'
        + '<td><span class="chip c-gray">' + i.规则编号 + '</span></td>'
        + '<td class="sub2">' + (i.规则编号 === 'R1' || i.规则编号 === 'R8' ? '索取定价依据，确认后决定是否扣减' : '索取原始凭证与事前告知记录') + '</td></tr>').join('') : emptyRow(5))
      + '</tbody></table></div>'
      + '<div class="note warn" style="margin-top:11px"><div>按现行证据，<b>没有任何一条可以支持直接拒付</b>。'
      + '存疑金额要先拿到货代说明或发票，再决定扣减；系统里先挂着，不冲销应付。</div></div>'
      + '</div></div>'

      + '<div class="card"><div class="card-h"><h3>付款明细</h3><span class="sub">' + all.length + ' 票 · 按到期日升序，账期待确认置后</span></div>'
      + '<div class="tbl-wrap" style="max-height:660px"><table class="tbl"><thead><tr>'
      + '<th>提单号 / 单据号</th><th>货代</th><th>目的港</th><th>开航日</th><th>到期日</th>'
      + '<th class="r">人民币</th><th class="r">美元</th><th class="r">折RMB</th><th>状态</th><th>账龄</th></tr></thead><tbody>'
      + all.map((p) => {
        const paid = p.付款类别 === '已付款';
        const od = p.付款到期日 && dparse(p.付款到期日) < TODAY && !paid;
        // 已付的票再算「逾期多少天」没有意义，而且付款日期本来就没拿到（无回单），
        // 按到期日硬算会显示成「已付 · 逾期 387 天」这种自相矛盾的行。
        const age = (!paid && p.付款到期日) ? dayDiff(TODAY, dparse(p.付款到期日)) : null;
        const ship = S.find((s) => s.bl === p.提单号);
        return '<tr' + (ship ? ' class="clickable" data-open="' + esc(ship.bl) + '"' : '') + '>'
          + '<td class="bl">' + esc(p.提单号 || p.原始单据号) + '<small>' + esc(p.原始单据号) + '</small></td>'
          + '<td>' + esc(p.货代主体) + '</td><td>' + esc(ship ? ship.podShort : p.目的港) + '</td>'
          + '<td class="tnum sub2">' + fmtDate(p.开航日) + '</td>'
          + '<td class="tnum' + (od ? ' up' : '') + '">' + (p.付款到期日 || '<span class="sub2">待确认</span>') + '</td>'
          + '<td class="r tnum">' + (p.人民币金额 ? n2(p.人民币金额) : '—') + '</td>'
          + '<td class="r tnum">' + (p.美元金额 ? n2(p.美元金额) : '—') + '</td>'
          + '<td class="r tnum">' + n2(p.折RMB) + '</td>'
          + '<td>' + (paid ? '<span class="chip c-ok c-dot">已付</span>'
            : (od ? '<span class="chip c-bad c-dot">逾期</span>' : '<span class="chip c-warn c-dot">待付</span>')) + '</td>'
          + '<td class="sub2">' + (paid ? '已结清' : (age === null ? '—' : (age > 0 ? '逾期 ' + age + ' 天' : '剩 ' + (-age) + ' 天'))) + '</td></tr>';
      }).join('')
      + '</tbody></table></div></div>';

    $('#view').innerHTML = html;
    document.querySelectorAll('[data-open]').forEach((n) => { n.onclick = () => openTicket(n.dataset.open); });

    mkChart($('#c-pay'), {
      tooltip: Object.assign({ trigger: 'axis', axisPointer: { type: 'shadow' } }, TIP, { valueFormatter: (v) => '¥' + n0(v) }),
      legend: { top: 0, right: 0, itemWidth: 8, itemHeight: 8, textStyle: { fontSize: 11, color: '#667085' } },
      grid: { left: 6, right: 10, top: 30, bottom: 4, containLabel: true },
      xAxis: Object.assign({ type: 'category', data: bySup.map((x) => x.sp) }, AXIS, { splitLine: { show: false } }),
      yAxis: Object.assign({ type: 'value', name: 'RMB', nameTextStyle: { color: '#98a2b3', fontSize: 10 } }, AXIS),
      series: [
        { name: '待付', type: 'bar', stack: 'p', barMaxWidth: 30, itemStyle: { color: '#f79009' }, data: bySup.map((x) => Math.round(x.pend)) },
        { name: '已付', type: 'bar', stack: 'p', barMaxWidth: 30, itemStyle: { color: '#12b76a', borderRadius: [3, 3, 0, 0] }, data: bySup.map((x) => Math.round(x.paid)) }
      ]
    });

    $('#pm-export').onclick = () => downloadCsv('海运头程_付款清单.csv',
      ['提单号', '原始单据号', '货代', '目的港', '开航日', '到期日', '状态', '人民币', '美元', '折RMB', '账龄'],
      all.map((p) => [p.提单号, p.原始单据号, p.货代主体, p.目的港, p.开航日, p.付款到期日, p.状态,
        p.人民币金额, p.美元金额, p.折RMB,
        p.付款类别 === '已付款' ? '已结清' : (p.付款到期日 ? dayDiff(TODAY, dparse(p.付款到期日)) : '')]));
  }

  /* ================================================================== 配置 */
  function viewSettings() {
    const fx = D.fx.slice().sort((a, b) => a.账单月.localeCompare(b.账单月));
    const bySup = SUPPLIERS.map((sp) => {
      const list = S.filter((s) => s.supplier === sp);
      const pend = D.payments.filter((p) => (p.货代主体 || '').indexOf(sp.replace('（胜马）', '')) >= 0);
      const pendRows = pend.filter((p) => p.付款类别 !== '已付款');
      return {
        sp: sp, n: list.length, show: sum(list, (s) => s.showUsd),
        pend: sum(pendRows.filter((p) => isNum(p.折RMB)), (p) => p.折RMB),
        pendRmb: sum(pendRows, (p) => p.人民币金额), pendUsd: sum(pendRows, (p) => p.美元金额),
        conv: list.filter((s) => isNum(s.showUsd)).length
      };
    });

    const html = ''
      + '<div class="page-head"><div><h1>基础配置</h1>'
      + '<p>货代主体、合同价目、月度汇率、异常阈值。阈值改动会即时重算规则命中数——它不是摆设，是会改变审核结论的。</p></div></div>'

      + '<div class="grid g4" style="margin-bottom:14px">'
      + bySup.map((x) => '<div class="card kpi"><div class="k-label"><span class="chip" style="background:' + SUP_COLOR[x.sp] + '14;color:' + SUP_COLOR[x.sp] + '">' + x.sp + '</span></div>'
        + '<div class="k-val">' + x.n + '<small>票</small></div>'
        + '<div class="k-sub">展示USD ' + (x.conv ? n0(x.show) : '<span style="color:#b54708">待折算</span>')
        + '<br>' + (x.pend ? '待付折RMB ' + n0(x.pend) : (x.pendRmb || x.pendUsd
          ? '待付 原币 ¥' + n0(x.pendRmb) + ' + $' + n0(x.pendUsd) : '无待付')) + '</div></div>').join('')
      + '</div>'

      + '<div class="grid g2" style="margin-bottom:14px">'
      + '<div class="card"><div class="card-h"><h3>合同价目表</h3><span class="sub">tbl_contract · ' + D.contract.length + ' 条</span></div>'
      + '<div class="tbl-wrap" style="max-height:420px"><table class="tbl"><thead><tr><th>主体</th><th>名目</th><th>目的港</th><th class="r">标准价</th><th>币种</th><th>说明</th></tr></thead><tbody>'
      + D.contract.map((c) => '<tr><td><span class="chip" style="background:' + (SUP_COLOR[c.货代主体] || '#64748b') + '14;color:' + (SUP_COLOR[c.货代主体] || '#64748b') + '">' + c.货代主体 + '</span></td>'
        + '<td>' + esc(c.费用名目) + '</td><td class="sub2">' + esc(c.目的港) + '</td>'
        + '<td class="r tnum">' + n2(c.标准价) + '</td><td>' + c.币种 + '</td>'
        + '<td class="sub2" style="max-width:220px">' + esc(c.说明) + '</td></tr>').join('')
      + '</tbody></table></div></div>'

      + '<div class="card"><div class="card-h"><h3>月度汇率 USD/CNY</h3><span class="sub">' + fx.length + ' 个月 · 仅展示层使用</span></div>'
      + '<div class="card-b"><div class="chart" id="c-fx" style="height:150px"></div></div>'
      + '<div class="tbl-wrap" style="max-height:236px"><table class="tbl"><thead><tr><th>账单月</th><th class="r">USD/CNY</th><th>来源</th></tr></thead><tbody>'
      + fx.map((r) => '<tr><td class="tnum">' + r.账单月 + '</td><td class="r tnum">' + r.USD_CNY + '</td>'
        + '<td class="sub2"><a href="' + esc(r.来源网址) + '" target="_blank" rel="noopener" style="color:#1d4ed8">' + esc(r.来源网址.replace('https://', '')) + '</a></td></tr>').join('')
      + '</tbody></table></div>'
      + '<div class="card-b" style="padding-top:10px"><div class="note warn"><div><b>非一手来源。</b>' + esc(D.meta.fxNote)
      + '。缺开航日的 4 票不折算，也不拿账单日期代替开航日。</div></div></div>'
      + '</div></div>'

      + '<div class="grid g2">'
      + '<div class="card"><div class="card-h"><h3>异常阈值</h3><span class="sub">与审核中心共用</span></div><div class="card-b">'
      + '<div style="display:flex;flex-direction:column;gap:14px">'
      + thRow('R1 卡派超标准价', 'r1', '超出标准价多少百分比触发', '%', 0, 100)
      + thRow('R8 报价偏差', 'r8', '账单高于报价多少触发（0＝只要高出就提示）', '%', 0, 50)
      + thRow('R2 海运均价偏离', 'r2', '偏离同港均价多少触发', '%', 0, 100)
      + '</div>'
      + '<div class="note" style="margin-top:14px"><div>默认值取设计文档草稿：卡派 15%、均价 ±20%。'
      + 'R8 默认 0，因为东立信合同价是「约定值」，只要高出就应当有说明，不需要留容差。</div></div>'
      + '</div></div>'

      + '<div class="card"><div class="card-h"><h3>数据源与可信度</h3><span class="sub">整理规范 §2</span></div>'
      + '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>数据源</th><th>用途</th><th>可信度</th></tr></thead><tbody>'
      + '<tr><td>货代对账单原件</td><td>费用明细主数据</td><td><span class="chip c-ok">一手</span></td></tr>'
      + '<tr><td>ARP 月度提柜账单</td><td>卡派审核基准</td><td><span class="chip c-ok">一手</span></td></tr>'
      + '<tr><td>东立信报价单</td><td>合同价精确比对</td><td><span class="chip c-ok">最高</span></td></tr>'
      + '<tr><td>货代系统表（衣架.xlsx）</td><td>付款状态 / 应付总额</td><td><span class="chip c-warn">二手</span></td></tr>'
      + '<tr><td>汇总总表 v8</td><td>交叉校验底表</td><td><span class="chip c-warn">参考</span></td></tr>'
      + '<tr><td>月度汇率（我查网转引）</td><td>仅展示层折算</td><td><span class="chip c-warn">非一手</span></td></tr>'
      + '<tr><td>银行付款流水</td><td>核销凭证</td><td><span class="chip c-bad">尚缺</span></td></tr>'
      + '</tbody></table></div>'
      + '<div class="card-b" style="padding-top:0"><div class="note"><div>原则：<b>原件 &gt; 合同价 &gt; 总表</b>。总表与原件冲突时以原件为准并记差异。'
      + '本平台没有把「系统表应付」当成「已付款」，也没有把「转引汇率」当成官方牌价。</div></div></div>'
      + '</div></div>'

      + '<div class="card" style="margin-top:14px"><div class="card-h"><h3>平台边界</h3><span class="sub">读一遍再判断要不要上线</span></div>'
      + '<div class="card-b"><div class="grid g3" style="gap:12px">'
      + boundary('现在能做的', ['44 票费用台账与费用段拆分', '卡派标准价逐柜对照', '差异记录与规则命中', '月度趋势与单价对比', '待付款与账龄'], '#067647')
      + boundary('依赖人工的', ['ETD/ETA 手工登记（仅 3 柜）', '付款状态人工确认', '对账单上传后仍需人工复核', '异常阈值需业务校准'], '#b54708')
      + boundary('目前做不到', ['船司实时柜动态', '在线解析对账单 xlsx', '银行流水自动核销', '多用户登录与权限分级'], '#b42318')
      + '</div></div></div>';

    $('#view').innerHTML = html;
    ['r1', 'r8', 'r2'].forEach((k) => {
      const inp = $('#th-' + k), lab = $('#th-' + k + '-v');
      if (!inp) return;
      inp.oninput = (e) => {
        state.thresholds[k] = Number(e.target.value) || 0;
        if (lab) lab.textContent = state.thresholds[k] + '%';
      };
      inp.onchange = () => render();
    });

    mkChart($('#c-fx'), {
      tooltip: Object.assign({ trigger: 'axis' }, TIP),
      grid: { left: 4, right: 18, top: 12, bottom: 4, containLabel: true },
      xAxis: Object.assign({ type: 'category', data: fx.map((r) => monthLabel(r.账单月)), boundaryGap: false }, AXIS, { splitLine: { show: false }, axisLabel: { color: '#98a2b3', fontSize: 10, interval: 1 } }),
      yAxis: Object.assign({ type: 'value', min: 6.6, max: 7.2, name: 'CNY', nameTextStyle: { color: '#98a2b3', fontSize: 10 } }, AXIS),
      series: [{
        type: 'line', smooth: true, symbolSize: 5, lineStyle: { color: '#0e7490', width: 2 },
        itemStyle: { color: '#0e7490' }, areaStyle: { color: 'rgba(14,116,144,.08)' },
        data: fx.map((r) => r.USD_CNY)
      }]
    });
  }

  function thRow(label, key, desc, unit, min, max) {
    return '<div><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px">'
      + '<b style="font-size:12.5px">' + label + '</b>'
      + '<span style="font-size:12.5px;color:#1d4ed8;font-weight:600" id="th-' + key + '-v">' + state.thresholds[key] + unit + '</span></div>'
      + '<input type="range" id="th-' + key + '" min="' + min + '" max="' + max + '" value="' + state.thresholds[key] + '" style="width:100%;accent-color:#1d4ed8">'
      + '<div class="sub2" style="margin-top:3px">' + desc + '</div></div>';
  }
  function boundary(title, items, color) {
    return '<div style="border:1px solid var(--line);border-radius:10px;padding:12px 13px">'
      + '<div style="font-size:12px;font-weight:600;color:' + color + ';margin-bottom:7px">' + title + '</div>'
      + '<ul style="margin:0;padding-left:16px;font-size:12px;color:#344054;line-height:1.85">'
      + items.map((i) => '<li>' + i + '</li>').join('') + '</ul></div>';
  }

  /* ================================================================== 口径说明 */
  function openGlossary() {
    openModal('口径说明 · 这份数据该怎么读', ''
      + '<h4>1. 金额：只读，不折算回写</h4>'
      + '<p>整理阶段对任何费用都没有改金额、改币种。人民币还是人民币，美元还是美元。费用明细 '
      + sum(S, (s) => s.fees.length) + ' 行里，'
      + '`原币金额` 是唯一真实的数；`展示USD` 是 <code>原币 ÷ 账单月汇率</code> 的派生列，只用于横向比较，'
      + '不参与付款、不覆盖原币。44 票逐票做了守恒校验：分摊合计与原账单差额为 0。</p>'

      + '<h4>2. 费用段：美元＝海外段，人民币＝国内段</h4>'
      + '<p>海运费（O/F，含随海运计收的附加费）与卡派（清关/提柜/派送/车架/卡车/卡派）先按名目拎出来，'
      + '其余<b>按币种判段</b>：美元一律进<b>海外段</b>（税金/AMS/查验/滞箱/drop），人民币一律进<b>国内段</b>（拖车/港杂/报关）。'
      + '这样同一笔钱不会因为换了货代就被归到另一个段。</p>'
      + '<p><b>待时费按发生的口岸判段</b>：美元待时费是目的港卡车等柜/等车的时间费，进<b>卡派</b>；'
      + '人民币待时费是起运港国内卡车待时，进<b>国内段</b>。它不是提柜费，只是「等的时间」，所以卡派段写成'
      + '「清关/提柜/派送，含车架与目的港待时」，不把待时并进提柜名目。</p>'
      + '<p><b>名目直接写「卡派」的，不按币种走。</b>散货 <code>CM26E0044</code> 的「合德快线私人卡派 9.8 元/KG × 2622 KG」'
      + '是目的港私人地址派送，但用人民币计价——币种只是记账口径，不改变费用发生的环节，所以它进卡派段，'
      + '也是卡派段里唯一一行人民币。<code>EGLV149508582849</code> 的「运输费 $1050」同理：名目看不出环节，'
      + '备注写着「码头清洁100＋提送750＋车架200」，段判据会再看一眼备注里的卡派关键词。</p>'
      + '<p><b>港币是这个系统里的第三个币种。</b><code>022G533562</code>（香港起运）的人民币确认书里夹了 9 行港币，'
      + '合计 HKD 5,683。这些行<b>保留港币原值</b>，只把 0.88 的折算率记在行上——'
      + '该单自己的「合计:RMB 12,256.24」就是 7,255.20 ＋ 5,683×0.88 得来的，0.88 是货代用的率，不是我们另找的汇率。</p>'
      + '<p>账单只给总价、完全没有分项的整票，单列<b>整票一口价</b>，不硬塞进四段——硬塞就是伪造分类，'
      + '四段占比只解释已分类部分。费用明细优先按《费用确认书》<b>逐行还原</b>，'
      + '金额下方小字「@单价 × 数量」就是确认书原始行，账单没给单价就不显示。</p>'

      + '<h4>3. 一口价三票</h4>'
      + '<p>SW25E011689 / SW25E011690 / SW25E015024 原账单只有人民币一口价（合计 ¥185,118.42），明细是按常用价补全的：'
      + '税 $2670、派送 $2207、港杂 ¥3160、海运取系统值，差额归「一口价余项」。这三票的费用行标了 <code>分摊</code>，'
      + '折RMB 与原一口价完全对上（差额 0），分摊出来的美元不另外付款。'
      + '「一口价余项」不是费用单科目——三票的《费用确认书》只有「代理运费」一行，没有逐项可拆，'
      + '所以不再沿用「其他项」这种替代科目名，改在说明里写清它是差额归集。</p>'

      + '<h4>4. 展示 USD 会缺值</h4>'
      + '<p>达派思 4 票缺确认开航日，账单日期不是开航日，所以不折算、不进月度趋势，只保留原币。'
      + '趋势图里没有它们，不是漏了，是<b>明确不推算</b>。</p>'

      + '<h4>5. 判定只有三档，没有「不合理」</h4>'
      + '<p>' + D.issues.length + ' 条差异里：存疑 ' + D.issues.filter((i) => i.判定 === '存疑').length
      + '（等货代说明）、提示 ' + D.issues.filter((i) => i.判定 === '提示').length
      + '（只列示）、已关闭 ' + D.issues.filter((i) => i.判定 === '已关闭').length + '（已按最新账单冲正或已补齐凭证）。'
      + '没有一条判「不合理」——缺查验发票、缺休斯顿专属报价，证据不足以认定多收。</p>'

      + '<h4>6. 在途与预测</h4>'
      + '<p>只有 3 柜有手工登记的 ETD/ETA，其中 ETA 是航程推算值。预测用同目的港同柜型历史区间的'
      + '最低/均值/最高给出三档，属于「参照历史」，不是报价，也不含查验滞箱这类偶发费用。</p>'

      + '<h4>7. 付款</h4>'
      + '<p>付款状态来自货代系统表与人工确认，<b>没有银行流水</b>。所以「已付」是账面上的已付，不是核销完成。</p>'
      + '<p>2026-11-26 按用户口述更正过一次（「原资料/东立信/2026.7.31/ 这五票均已付款；2026.9.30 2/ 里的 5 票未付款；'
      + '达派思的所有柜子均已付款」）：东立信 ' + S.filter((s) => s.supplier === '东立信' && s.payStatus === '已付').length + ' 票已付、'
      + S.filter((s) => s.supplier === '东立信' && s.payStatus !== '已付').length + ' 票未付（9.30 账期 5 票 + 10.31 账期 3 票）；'
      + '达派思 4 票一并转已付。'
      + '<b>只翻了状态</b>，没有据此推断付款日期、没有动一分钱金额。东立信到期日另按'
      + '「到港日账期月结 60 天」整体重算（到港次月 1 日出账、出账后 60 天付清，即到港月＋2 的月末），'
      + '取代旧的「入仓日次月 1 日起 60 天」口径。</p>');
  }

  function openModal(title, html) {
    const w = $('#modalWrap');
    $('#modal').innerHTML = '<div class="modal-h"><h3>' + esc(title) + '</h3><button class="x" id="md-x">✕</button></div>'
      + '<div class="modal-b">' + html + '</div>';
    w.classList.add('on');
    $('#md-x').onclick = closeModal;
  }
  function closeModal() { $('#modalWrap').classList.remove('on'); }

  /* ================================================================== 路由 */
  function parseHash() {
    const raw = (location.hash || '').replace(/^#\/?/, '');
    const seg = raw.split('/');
    return { route: seg[0] || 'overview', param: seg.slice(1).join('/') };
  }
  function render(opts) {
    disposeCharts();
    const item = NAV.filter((x) => x.id === state.route)[0] || NAV[0];
    if (state.route === 'pack') {
      /* 面包屑「历史费用中心」可点：退回列表并定位到本票那一行 */
      $('#crumbMain').innerHTML = '<a href="javascript:void(0)" id="crumb-back" '
        + 'style="color:#1d4ed8;text-decoration:none" title="回到列表并定位到本票">历史费用中心</a>'
        + '<span class="sep">/</span><span>资料包</span>';
      const cb = $('#crumb-back');
      if (cb) cb.onclick = () => backToList(state.packId);
    } else {
      $('#crumbMain').textContent = item.label;
    }
    $('#crumbSub').textContent = state.route === 'pack' ? (state.packId || '') : (item.sub || '');
    document.querySelectorAll('.nav-item').forEach((n) => n.classList.toggle('active', n.dataset.route === state.route
      || (state.route === 'pack' && n.dataset.route === 'expenses')));
    if (!(opts && opts.keepScroll)) window.scrollTo(0, 0);
    const map = { overview: viewOverview, expenses: viewExpenses, audit: viewAudit, transit: viewTransit, ocean: viewOcean, payment: viewPayment, settings: viewSettings };
    if (state.route === 'pack') { viewPack(state.packId); return; }
    (map[state.route] || viewOverview)();
  }

  /* 回列表并定位到指定票：先按当前筛选找；找不到就清筛选再找一次 */
  function backToList(bl) {
    state.hl = bl || null;
    if (state.route === 'expenses') render();
    else location.hash = '#/expenses';
  }

  function go(route) {
    if (state.route === route) return;
    state.route = route;
    location.hash = '#/' + route;
    render();
  }

  /* ------------------------------------------------------------------ 启动 */
  document.addEventListener('click', (e) => {
    const nr = e.target.closest('[data-route]');
    if (nr) { go(nr.dataset.route); return; }
  });
  $('#nav').addEventListener('click', (e) => {
    const b = e.target.closest('.nav-item');
    if (b) go(b.dataset.route);
  });
  $('#btnGlossary').onclick = openGlossary;
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeDrawer(); closeModal(); }
  });
  window.addEventListener('resize', () => { charts.forEach((c) => { try { c.resize(); } catch (err) { } }); });

  /* #/pack/{提单号}[?tab=proc] → {id, tab} */
  function parsePackParam(raw) {
    const t = decodeURIComponent(raw || '');
    const qi = t.indexOf('?');
    const id = qi < 0 ? t : t.slice(0, qi);
    const q = qi < 0 ? '' : t.slice(qi + 1);
    const m = /(?:^|&)tab=([a-z]+)/.exec(q);
    return { id: id, tab: m ? m[1] : '' };
  }

  function syncFromHash() {
    const h = parseHash();
    if (h.route === 'pack') {
      const pk = parsePackParam(h.param);
      if (!pk.id) { location.hash = '#/expenses'; return; }
      state.route = 'pack';
      state.packId = pk.id;
      state.packTab = pk.tab || state.packTab || 'fee';
      render();
      return;
    }
    if (NAV.some((x) => x.id === h.route)) {
      const changed = h.route !== state.route;
      state.route = h.route;
      state.packId = '';
      if (changed) render();
    }
  }
  window.addEventListener('hashchange', syncFromHash);

  const initialH = parseHash();
  if (initialH.route === 'pack' && initialH.param) {
    const pk = parsePackParam(initialH.param);
    state.route = 'pack';
    state.packId = pk.id;
    if (pk.tab) state.packTab = pk.tab;
  } else if (NAV.some((x) => x.id === initialH.route)) {
    state.route = initialH.route;
  }
  // 侧栏底部原先是 index.html 里的死数字，补录账单后一直没跟上（写着 236 行、实际 276 行）。
  // 改成从数据算，以后只剩一个真来源。
  (function renderSideFoot() {
    const v = $('#footVer');
    const t = $('#footStat');
    if (v) v.textContent = '数据版本 ' + (D.today || '—');
    if (t) {
      const rows = sum(D.shipments, (s) => (s.fees ? s.fees.length : 0));
      t.textContent = D.shipments.length + ' 票 · ' + rows + ' 费用行 · '
        + ((D.pendingStat && D.pendingStat.n) || 0) + ' 柜未出账';
    }
  })();

  renderNav();
  render();
})();

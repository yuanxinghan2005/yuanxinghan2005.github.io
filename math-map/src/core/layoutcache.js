/* ==========================================================================
   数学星图 · 布局缓存（localStorage）
   --------------------------------------------------------------------------
   为什么要有它：`MG.computeLayout` 每次启动都要跑一遍
   「解领域中心 → 星团装箱 → 精化 → 行星-卫星锚点」，1460 个点要几百毫秒到
   一秒多。而布局**是确定性的**（layout.js 末尾自己写着「⛔ 不含随机，跑几次都
   一样」），所以完全可以算一次、存下来、下次直接用。

   ⛔ 三条边界（都很重要）：
     1. **只在签名一致时用缓存**。签名包含：内容版本、节点 id 顺序、团归属、
        星系基准中心、以及 `config.layout` / `config.cluster` 的**全部常量**。
        任何一项变了 ⇒ 缓存作废，重新算。宁可白算一次，不可用错坐标。
     2. **不缓存语义字段**。`n.target / n.degree / n.galaxy / n.regionObjs /
        n._sector` 这些是准备阶段算出来的（很便宜），每次仍然现算；
        缓存里只有坐标与几个半径 —— 它们是纯几何量。
     3. **任何异常都静默放过**。localStorage 可能被禁用（隐私模式）、
        可能满了、可能被别的东西写坏。缓存失败绝不能让星图打不开。
        ⭐ 读缓存时还要**逐项校验数值**：JSON 里 NaN/Infinity 会写成 null，
           `isFinite(null)` 却是 true（Number(null)===0）—— 只查数组长度会让
           `p=[null,"x",3,4]` 这种坏记录一路写进节点坐标，页面直接坏掉。
           形状/数值不对 ⇒ 删掉这条缓存、返回 false、走重算。

   存储格式（尽量小）：节点坐标取整后摊平成一个数组，团 / 星系的圆心与半径
   各一个数组。1460 点大约 20 KB，远低于配额。
   ========================================================================== */
(function (global) {
  'use strict';
  var MG = (global.MG = global.MG || {});

  /* v2（2026-11-09 ENG-013）：签名纳入 config.background（板块云半径用它）⇒ 旧缓存的
     sig 一定对不上；同时直接换 key，让 v1 记录一次性失效，用户不用手动清 localStorage。 */
  var KEY = 'localatlas.layout.v2';       /* ⛔ 改名 = 缓存失效（无损失，只是重算一次） */
  var CAM_KEY = 'localatlas.camera.v1';   /* 相机（k, tx, ty）单独存，与布局无关 */

  /* ---------------------------------------------------------------- 签名 */
  /* FNV-1a 32 位 + 长度。碰撞概率对「内容变了但签名没变」这种场景足够低；
     再加一个长度做二次校验。 */
  function hash32(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h >>> 0;
  }

  function signature(graph) {
    var parts = [];
    /* ① 内容版本（dist/graph.json 里 meta.contentVersion；页面内由 build 注入） */
    parts.push('v:' + (MG.contentVersion || MG.version || '?'));
    /* ② 节点 id 顺序（渲染与索引用的是同一个顺序，变了就不能复用坐标） */
    parts.push('n:' + graph.nodes.length);
    // A changed reference also changes the force layout.
    parts.push(graph.edges.map(function(e){return e.id}).join(','));
    parts.push(graph.nodes.map(function(n){return n.cluster}).join(','));
    var ids = [];
    for (var i = 0; i < graph.nodes.length; i++) ids.push(graph.nodes[i].id);
    /* ③ 团归属（装箱与锚点都按团走） */
    var cls = [];
    for (var c = 0; c < graph.clusters.length; c++) {
      var cl = graph.clusters[c];
      cls.push(cl.id + '=' + ((cl.nodes && cl.nodes.length) || 0));
    }
    /* ④ 星系基准中心（regions.js 的手写方位是布局输入） */
    var regs = [];
    for (var r = 0; r < graph.regions.length; r++) {
      var g = graph.regions[r];
      var base = g._baseCenter || g.center || { x: 0, y: 0 };
      regs.push(g.id + '@' + (base.x | 0) + ',' + (base.y | 0));
    }
    /* ⑤ 布局与团云的全部常量（改了任何一个，坐标/云半径就该重算）
       ⭐ 规则：**凡是 layout.js 在布局阶段读到的 config 都必须进这里**，
          不能只列 layout/cluster（那是 2026-11-09 ENG-013 的坑）。
          layout.js:879 `var bc = MG.config.background` 起、:915 用
          `background.cloudRadiusMin / cloudMargin` 算板块云半径；
          它们不进签名 ⇒ 改雾参数后旧缓存里的**旧半径**继续被复用，
          线上按旧半径烘雾、表现为「清 localStorage 才正常」。
          这里把整个 background 也放进去：宁可雾参数变了多算一次布局，
          也不能再让旧半径借尸还魂。 */
    var cfgTxt = '';
    try {
      cfgTxt = JSON.stringify(MG.config && MG.config.layout) + '|' +
        JSON.stringify(MG.config && MG.config.cluster) + '|' +
        JSON.stringify(MG.config && MG.config.background);
    } catch (e) { cfgTxt = 'cfg?'; }

    var payload = parts.join(';') + '|' + ids.join('\u0001') + '|' +
      cls.join(',') + '|' + regs.join(',') + '|' + cfgTxt;
    return ids.length + ':' + hash32(payload).toString(36);
  }

  /* ------------------------------------------------------- 路由签名（Task 3）
     路由是**具体坐标**的函数，所以签名 = 布局签名 + 全部节点坐标哈希 + 路由/节点尺寸配置。
     客户端冷算/localStorage 的坐标与构建期坐标不逐位相同（跨引擎差 ~25 世界单位），
     所以那两条路径上路由一律不匹配 ⇒ 回退旧的单汇合点画法；只有预计算布局才用新路由。 */
  function coordHash(graph) {
    var s = '';
    for (var i = 0; i < graph.nodes.length; i++) {
      var n = graph.nodes[i];
      s += n.id + ':' + n.x.toFixed(3) + ',' + n.y.toFixed(3) + ';';
    }
    return hash32(s).toString(36);
  }
  function routeSignature(graph) {
    var cfg = '';
    try { cfg = JSON.stringify(MG.config.route) + '|' + JSON.stringify(MG.config.node); } catch (e) { cfg = 'cfg?'; }
    return 'r' + hash32(signature(graph) + '|' + coordHash(graph) + '|' + cfg).toString(36);
  }
  /** 密度锚点签名：坐标 + 布局签名 + 密度配置（锚点是坐标的函数） */
  function densitySignature(graph) {
    var cfg = '';
    try { cfg = JSON.stringify(MG.config.background && MG.config.background.density); } catch (e) { cfg = 'cfg?'; }
    return 'd' + hash32(signature(graph) + '|' + coordHash(graph) + '|' + cfg).toString(36);
  }
  /** 预计算的标签锚点（已验签）：{region:{id:[x,y]},cluster:{},sector:{}}；不匹配返回 null */
  function anchorsFor(data, graph) {
    try {
      var b = data && data.bg;
      if (!b || b.sig !== densitySignature(graph)) return null;
      var out = { region: {}, cluster: {}, sector: {} };
      ['region', 'cluster', 'sector'].forEach(function (k) {
        var src = b[k] || {};
        Object.keys(src).forEach(function (id) { var v = src[id]; if (v && isNum(v[0]) && isNum(v[1])) out[k][id] = [v[0], v[1]]; });
      });
      return out;
    } catch (e) { return null; }
  }
  /** 预计算的静态密度纹理描述（已验签）：{W,H,x,y,w,h,alpha,png(base64)}；缺失/不合法返回 null。
      静态部分（密度场 + 颜色混合）与主题、可见性、缩放都无关：它们只在 draw 时做轻量合成。 */
  function densityTexFor(data, graph) {
    try {
      var b = data && data.bg, t = b && b.tex;
      if (!t || b.sig !== densitySignature(graph)) return null;
      if (!isNum(t.W) || !isNum(t.H) || !isNum(t.x) || !isNum(t.y) || !isNum(t.w) || !isNum(t.h) || !isNum(t.alpha)) return null;
      if (typeof t.png !== 'string' || t.png.length < 100) return null;
      return t;
    } catch (e) { return null; }
  }
  /** 预计算载荷里的路由（已验签）；不匹配/缺失返回 null（调用方回退旧画法）。 */
  function routesFor(data, graph) {
    try {
      var r = data && data.routes;
      if (!r || typeof r !== 'object' || !r.e || !r.f) return null;
      if (r.sig !== routeSignature(graph)) return null;
      return r;
    } catch (e) { return null; }
  }

  /** 把预计算路由（紧凑数组）解成每条边的线段表：{edgeId: [{a,b,source,target,w,fan,fanSource,bendEnd,hotPart}]}
      - source 段的 a、target 段的 b **取节点当前坐标**（逐位等于节点，不存副本）；
      - 汇合点/折点/分流点只是几何点，不进图。 */
  function decodeRoutes(graph, enc) {
    var out = Object.create(null);
    if (!enc || !enc.e) return out;
    var nodes = graph.nodes, byId = graph.byId, edgeBy = Object.create(null), i;
    for (i = 0; i < graph.edges.length; i++) if (graph.edges[i].id) edgeBy[graph.edges[i].id] = graph.edges[i];
    Object.keys(enc.e).forEach(function (id) {
      var rows = enc.e[id], e = edgeBy[id], tgt = e && byId[e.target];
      if (!e || !tgt) return;                       // 边已不存在：丢弃整条（回退旧画法）
      var segs = [], ok = true;
      for (var k = 0; k < rows.length; k++) {
        var r = rows[k], fl = r[5], src = r[6] >= 0 ? nodes[r[6]] : null;
        if ((r[6] >= 0 && !src) || !isNum(r[4])) { ok = false; break; }
        var a = src ? [src.x, src.y] : [r[0], r[1]], b = (fl & 1) ? [tgt.x, tgt.y] : [r[2], r[3]];
        if (!isNum(a[0]) || !isNum(a[1]) || !isNum(b[0]) || !isNum(b[1])) { ok = false; break; }
        var s = { a: a, b: b, source: src ? src.id : null, target: !!(fl & 1), w: r[4] };
        if (fl & 2) s.bendEnd = true;
        if (fl & 4) s.hotPart = 1; else if (fl & 8) s.hotPart = 2;
        if (r[7] >= 0 && enc.f[r[7]]) {
          s.fan = enc.f[r[7]][0];
          var fs = enc.f[r[7]][1]; if (fs >= 0 && nodes[fs]) s.fanSource = nodes[fs].id;
        } else if (r[8] >= 0 && nodes[r[8]]) s.fanSource = nodes[r[8]].id;
        segs.push(s);
      }
      if (ok && segs.length) out[id] = segs;
    });
    return out;
  }

  /* ---------------------------------------------------------------- 存取 */
  function store() {
    try { return global.localStorage || null; } catch (e) { return null; }
  }

  function readJSON(key) {
    var ls = store();
    if (!ls) return null;
    try {
      var raw = ls.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function writeJSON(key, val) {
    var ls = store();
    if (!ls) return false;
    try { ls.setItem(key, JSON.stringify(val)); return true; }
    catch (e) {
      /* 配额满了：把旧缓存删掉重试一次，还不行就算了 */
      try { ls.removeItem(key); ls.setItem(key, JSON.stringify(val)); return true; }
      catch (e2) { return false; }
    }
  }

  /* ------------------------------------------- 预计算布局（build 生成 / 内联） */
  /* ENG-015 阶段二：构建期把整份布局算好写进 dist/layout.json，单文件里内联成
     `window.MG_PRELAYOUT`。只要签名对得上，就**直接应用、完全不跑 computeLayout**。
     ⛔ 预计算优先于 localStorage：两者签名都匹配时用构建期那份（它是所有客户端
        共用的唯一真源；localStorage 只是这台机器上次冷算的结果）。
     ⛔ 签名不符 / 字段坏了就当作没有 —— 绝不能把旧坐标或 NaN 写进图。 */
  var PRE_V = 1;

  function preSource() {
    /* `?nopre=1`：强制走冷算（验收/排查用；线上永远不带这个参数） */
    try {
      if (global.location && /[?&]nopre=1(?:&|$)/.test(global.location.search)) return null;
    } catch (e) { /* 非浏览器环境忽略 */ }
    var d = global.MG_PRELAYOUT;
    return (d && typeof d === 'object' && d.v === PRE_V) ? d : null;
  }

  function preShapeOk(d, graph) {
    if (!d || !d.nodes || typeof d.nodes !== 'object') return false;
    for (var i = 0; i < graph.nodes.length; i++) {
      var p = d.nodes[graph.nodes[i].id];
      if (!p || p.length !== 2 || !isNum(p[0]) || !isNum(p[1])) return false;
    }
    return validRows(d.r, graph.regions.length, 6) &&
      validRows(d.c, graph.clusters.length, 4);
  }

  /** 返回可用的预计算数据（已验签 + 验形状）；没有/不可用返回 null。 */
  function preData(graph) {
    var d = preSource();
    if (!d) return null;
    if (d.sig !== signature(graph)) return null;
    if (!preShapeOk(d, graph)) return null;
    return d;
  }

  /** 把预计算数据写回 graph（只写坐标与几何统计；语义字段由 layout.js 的快路径补）。 */
  function applyData(data, graph) {
    var nodes = graph.nodes;
    for (var i = 0; i < nodes.length; i++) {
      var p = data.nodes[nodes[i].id];
      nodes[i].x = p[0];
      nodes[i].y = p[1];
    }
    var cfg = MG.config.layout;
    for (var r = 0; r < graph.regions.length; r++) {
      var reg = graph.regions[r];
      if (!reg._baseCenter && reg.center) reg._baseCenter = { x: reg.center.x, y: reg.center.y };
      if (reg._baseCenter) {
        reg.center = {
          x: reg._baseCenter.x * cfg.regionSpread,
          y: reg._baseCenter.y * cfg.regionSpread
        };
      }
      var rs = data.r && data.r[r];
      reg.stat = rs ? { cx: rs[0], cy: rs[1], nameX: rs[2], nameY: rs[3], count: rs[4], radius: rs[5] } : null;
    }
    for (var c = 0; c < graph.clusters.length; c++) {
      var cl = graph.clusters[c];
      var cs = data.c && data.c[c];
      if (!cs) { cl.stat = null; cl.center = null; continue; }
      cl.stat = { cx: cs[0], cy: cs[1], count: cs[2], radius: cs[3] };
      cl.center = { x: cs[0], y: cs[1] };
    }
    graph.layoutFromCache = true;
    graph.layoutMs = 0;
  }

  /* -------------------------------------------------------------- 恢复 */
  /* 数值校验：typeof 必须是 number 且有限。
     ⚠️ 不能用 isFinite(v)：JSON 把 NaN/Infinity 写成 null，而 Number(null)===0、
     isFinite(null) 是 true ⇒ 坏值会通过。必须先查 typeof。 */
  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  function validP(p, n) {
    if (!p || p.length !== n) return false;
    for (var i = 0; i < n; i++) if (!isNum(p[i])) return false;
    return true;
  }

  /* 星系 / 星团统计：允许 null（该条没有 stat），否则每一项都必须是有限数字 */
  function validRows(rows, n, cols) {
    if (!rows || rows.length !== n) return false;
    for (var i = 0; i < n; i++) {
      var row = rows[i];
      if (row === null) continue;
      if (!row || row.length !== cols) return false;
      for (var j = 0; j < cols; j++) if (!isNum(row[j])) return false;
    }
    return true;
  }

  function cacheShapeOk(data, graph) {
    if (!data) return false;
    return validP(data.p, graph.nodes.length * 2) &&
      validRows(data.r, graph.regions.length, 6) &&
      validRows(data.c, graph.clusters.length, 4);
  }

  /** 缓存坏了就整条删掉：坏值绝不能进图，也不能留着下次再读 */
  function drop() {
    var ls = store();
    if (ls) { try { ls.removeItem(KEY); } catch (e) { /* 忽略 */ } }
  }

  /** 把缓存里的坐标写回 graph。返回 true 表示**用得上的**缓存（调用方应跳过求解）。 */
  function restore(graph) {
    /* 预计算优先：签名一致就直接用构建期坐标，连 localStorage 都不读 */
    var pre = preData(graph);
    if (pre) {
      applyData(pre, graph);
      graph.layoutFromPre = true;
      return true;
    }
    var data = readJSON(KEY);
    if (!data || data.sig !== signature(graph)) return false;
    if (!cacheShapeOk(data, graph)) { drop(); return false; }

    var nodes = graph.nodes;
    for (var i = 0; i < nodes.length; i++) {
      nodes[i].x = data.p[i * 2];
      nodes[i].y = data.p[i * 2 + 1];
    }
    /* 星系：基准中心 + 外扩（与 computeLayout 第 0 步同口径），以及存下来的 stat */
    var cfg = MG.config.layout;
    for (var r = 0; r < graph.regions.length; r++) {
      var reg = graph.regions[r];
      if (!reg._baseCenter && reg.center) reg._baseCenter = { x: reg.center.x, y: reg.center.y };
      if (reg._baseCenter) {
        reg.center = {
          x: reg._baseCenter.x * cfg.regionSpread,
          y: reg._baseCenter.y * cfg.regionSpread
        };
      }
      var rs = data.r && data.r[r];
      reg.stat = rs ? { cx: rs[0], cy: rs[1], nameX: rs[2], nameY: rs[3], count: rs[4], radius: rs[5] } : null;
    }
    /* 星团：stat + center（画团级连线要用 center） */
    for (var c = 0; c < graph.clusters.length; c++) {
      var cl = graph.clusters[c];
      var cs = data.c && data.c[c];
      if (!cs) { cl.stat = null; cl.center = null; continue; }
      cl.stat = { cx: cs[0], cy: cs[1], count: cs[2], radius: cs[3] };
      cl.center = { x: cs[0], y: cs[1] };
    }
    graph.layoutFromPre = false;
    graph.layoutFromCache = true;
    graph.layoutMs = 0;
    return true;
  }

  /* -------------------------------------------------------------- 预判 */
  /** 只比对签名，不动数据 —— 供「加载文案」之类的场景用（便宜，不碰 localStorage 的写路径） */
  function peek(graph) {
    if (preData(graph)) return true;
    var data = readJSON(KEY);
    if (!data || data.sig !== signature(graph)) return false;
    if (!cacheShapeOk(data, graph)) { drop(); return false; }
    return true;
  }

  /* -------------------------------------------------------------- 保存 */
  function save(graph) {
    var nodes = graph.nodes;
    var p = new Array(nodes.length * 2);
    for (var i = 0; i < nodes.length; i++) {
      /* 取整：画布上不需要亚像素，四舍五入能把 JSON 体积压掉一半 */
      p[i * 2] = Math.round(nodes[i].x);
      p[i * 2 + 1] = Math.round(nodes[i].y);
    }
    var r = graph.regions.map(function (reg) {
      var s = reg.stat;
      return s ? [Math.round(s.cx), Math.round(s.cy), Math.round(s.nameX), Math.round(s.nameY), s.count, Math.round(s.radius)] : null;
    });
    var c = graph.clusters.map(function (cl) {
      var s = cl.stat;
      return s ? [Math.round(s.cx), Math.round(s.cy), s.count, Math.round(s.radius)] : null;
    });
    var ok = writeJSON(KEY, { sig: signature(graph), p: p, r: r, c: c });
    /* ENG-013：换 key 后 v1 的老记录永远不会再被读到，留着只占配额（~20 KB）⇒ 顺手清掉 */
    if (ok) {
      var ls = store();
      if (ls) { try { ls.removeItem('localatlas.layout.v1'); } catch (e) { /* 忽略 */ } }
    }
    return ok;
  }

  function clear() {
    var ls = store();
    if (!ls) return;
    try { ls.removeItem(KEY); } catch (e) { /* 忽略 */ }
    /* ENG-013 换 key 后的老记录：正常 save() 会顺手清，但 clear() 也应一起清干净 */
    try { ls.removeItem('localatlas.layout.v1'); } catch (e) { /* 忽略 */ }
  }

  /* -------------------------------------------------------------- 相机 */
  /* 「上次看到哪」也存一下：否则每次刷新都从「全部适配」重新开始动画。
     ⭐⭐ ENG-001（2026-11-05 用户拍板）：**存绝对 k + 世界中心**。
        k 就是「CSS px / 世界单位」，与视口无关；换窗口重开必须还是同一个显示大小
        （窗口变化只改「看得到多少」，不改 k、不改 LOD 档）。
        以前存 k/tx/ty —— tx/ty 是屏幕像素平移量，只有**同一个视口**才还原得对；
        现在改存可用区中心的世界坐标 (cx,cy)，恢复时对新视口 `centerOn` 即可。
        `v` 是格式版本：v2 起是 {k, cx, cy}。旧 v1 没有世界中心 ⇒ 返回 null（回默认视角）。 */
  // v3 只在布局相同时恢复视角，避免沿用旧网格的缩放和中心。
  var CAM_V = 3;
  function saveCam(cam,graph) {
    if (!cam || !isFinite(cam.k) || cam.k <= 0) return false;
    if (typeof cam.availRect !== 'function' || typeof cam.toWorld !== 'function') return false;
    var av = cam.availRect();
    var w = cam.toWorld(av.cx, av.cy);
    if (!isFinite(w.x) || !isFinite(w.y)) return false;
    return writeJSON(CAM_KEY, {
      v: CAM_V, sig: signature(graph), k: cam.k, cx: w.x, cy: w.y,
      /* 视口尺寸只做诊断；恢复不读它（读了就又跟视口绑死了） */
      vw: cam.viewW, vh: cam.viewH
    });
  }

  /** 读出相机；没有 / 不合法 / 明显跑到世界外面 ⇒ null。
      返回 { k, cx, cy }：k 是**绝对缩放**（与视口无关），调用方拿到后
      `cam.k = clamp(k); cam.centerOn(cx, cy)`。
      ⚠️ 旧 v2 记录里若有 fitK 一律忽略 —— 不再乘当前视口的 fit。 */
  function loadCam(graph) {
    var d = readJSON(CAM_KEY);
    if (!d || d.v !== CAM_V || d.sig !== signature(graph)) return null;
    /* ⚠️ 不能只用 isFinite：JSON 把 NaN 写成 null，而 isFinite(null) 是 **true**
       （Number(null) === 0）—— 这样坏值会一路流进来。必须逐字段查 typeof。 */
    if (typeof d.k !== 'number' || typeof d.cx !== 'number' || typeof d.cy !== 'number') return null;
    if (!isFinite(d.k) || !isFinite(d.cx) || !isFinite(d.cy)) return null;
    if (!(d.k > 0)) return null;
    var bb = graph.bbox && graph.bbox();
    if (bb) {
      /* 世界中心要求落在内容包围盒里（放宽一圈）—— 存档换了内容/设备时别乱跳 */
      var pad = 0.5 * Math.max(bb.maxX - bb.minX, bb.maxY - bb.minY) + 2000;
      var mx = (bb.minX + bb.maxX) / 2, my = (bb.minY + bb.maxY) / 2;
      var halfW = (bb.maxX - bb.minX) / 2 + pad, halfH = (bb.maxY - bb.minY) / 2 + pad;
      if (Math.abs(d.cx - mx) > halfW || Math.abs(d.cy - my) > halfH) return null;
    }
    return { k: d.k, cx: d.cx, cy: d.cy };
  }

  MG.layoutCache = {
    coordHash: coordHash, routeSignature: routeSignature, densitySignature: densitySignature, anchorsFor: anchorsFor, densityTexFor: densityTexFor, routesFor: routesFor, decodeRoutes: decodeRoutes,
    key: KEY, camKey: CAM_KEY,
    signature: signature,
    peek: peek,
    restore: restore,
    save: save,
    clear: clear,
    saveCam: saveCam,
    loadCam: loadCam,
    /* ENG-015 阶段二：预计算布局（build 生成 / 单文件内联） */
    pre: preData,
    applyData: applyData,
    preVersion: PRE_V
  };
})(typeof window !== 'undefined' ? window : globalThis);

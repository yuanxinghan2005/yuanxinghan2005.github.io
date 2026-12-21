/* ==========================================================================
   数学星图 · 布局求解（三层：星系 → 星团 → 恒星）
   --------------------------------------------------------------------------
   1) 星系：regions.js 里声明的中心 + 半径
   2) 星团：把一套「自足的装置」的节点聚成一团圆盘，多个星团在星系内按环状排布
   3) 恒星：节点在所属星团的圆盘里用向日葵螺旋匀布

   跨板块（多 region）的节点会被推向「朝着另一个星系」的那一侧边缘，
   于是仍然满足「内容交叉的节点落在边界上」。

   全程使用固定随机种子 → 每次打开星图长得一模一样。
   ========================================================================== */
(function (global) {
  'use strict';
  var MG = (global.MG = global.MG || {});
  var U = MG.util;

  var GOLDEN = Math.PI * (3 - Math.sqrt(5)); // ≈ 2.39996，向日葵螺旋的转角

  /** 一个圆盘里放 count 个点，需要多大半径 */
  function discRadius(count, factor) {
    var ideal = MG.config.layout.idealDist;
    return Math.sqrt(Math.max(count, 1) / Math.PI) * ideal * (factor || 1);
  }

  /** 节点的归属点（跨板块 → 按半径加权的交界点）；没有星团时才用得上 */
  function regionTarget(node, graph) {
    var rs = [];
    node.regions.forEach(function (id) { if (graph.regionById[id]) rs.push(graph.regionById[id]); });
    if (!rs.length) return { x: 0, y: 0 };
    if (rs.length === 1) return { x: rs[0].center.x, y: rs[0].center.y };
    var wsum = 0, x = 0, y = 0;
    rs.forEach(function (r) { wsum += r.radius; x += r.center.x * r.radius; y += r.center.y * r.radius; });
    return { x: x / wsum, y: y / wsum };
  }

  /* ==================================================================== */
  /* 行星-卫星锚点
     --------------------------------------------------------------------
     星团内部不是平铺的云，而是「**一颗行星 + 一圈卫星**」：

       1. **行星 = 星团的 hub** —— 就是 clusters.js 里手定的那个
          「这个装置是为了造出什么而存在的」节点。没有写 hub 时才退而取
          团内度数最高的定义节点。（渲染器本来就把 hub 画得更大更亮。）
       2. 其余节点是**卫星**，按「离行星的图距离」由近到远填轨道。
       3. **一圈装得下就只放一圈**（卫星紧贴着行星），装不下才一圈一圈往外加。
          第 $k$ 圈半径 = $k \\cdot$ minGap，容量 $= 6k$（周长 ÷ 最小间距）。
       4. 碰撞松弛：行星钉住不动，只推卫星，保证任意两点 ≥ minGap。

     ⇒ 每个星团看上去是一颗行星带着一圈卫星：**团内密、团间空**。          */

  /** 给星团 c 内所有节点写 anchor（以 cx,cy 为中心）；返回离中心最远的距离 */
  function planetaryAnchors(graph, c, cx, cy, opts) {
    opts = opts || {};
    var minGap = opts.minGap || 64;
    var oneRingMaxR = (opts.oneRingMax || 3.4) * minGap;   // 单圈允许的最大半径

    var ids = [];
    var idset = Object.create(null);
    c.nodes.forEach(function (n) { ids.push(n.id); idset[n.id] = true; });

    // 1) 行星：优先用星团手写的 hub
    var planet = (c.hub && idset[c.hub]) ? c.hub : null;
    if (!planet) {
      var defs = c.nodes.filter(function (n) { return n.type === 'definition'; });
      var pool = (defs.length ? defs : c.nodes).slice().sort(function (a, b) {
        var da = graph.adj[a.id] ? graph.adj[a.id].length : 0;
        var db = graph.adj[b.id] ? graph.adj[b.id].length : 0;
        if (db !== da) return db - da;
        return a.id < b.id ? -1 : 1;
      });
      planet = pool[0].id;
    }

    // 2) 卫星排序：离行星越近（图距离）越靠内圈
    var dist = Object.create(null);
    dist[planet] = 0;
    var frontier = [planet], depth = 0;
    while (frontier.length) {
      var nxt = [];
      frontier.forEach(function (u) {
        var nb = graph.adj[u];
        if (!nb) return;
        for (var i = 0; i < nb.length; i++) {
          var v = nb[i];
          if (idset[v] && !(v in dist)) { dist[v] = depth + 1; nxt.push(v); }
        }
      });
      frontier = nxt; depth++;
    }
    var sats = ids.filter(function (x) { return x !== planet; });
    sats.sort(function (a, b) {
      var da = (a in dist) ? dist[a] : 1e6, db = (b in dist) ? dist[b] : 1e6;
      if (da !== db) return da - db;
      return a < b ? -1 : 1;
    });

    // 3) 分圈
    var m = sats.length;
    var rings = [];
    if (m > 0) {
      var oneR = Math.max(minGap, m * minGap / (2 * Math.PI));
      if (oneR <= oneRingMaxR) {
        rings = [{ r: oneR, n: m, at: 0 }];
      } else {
        var K = 1;
        while (3 * K * (K + 1) < m) K++;      // 累计容量 6+12+…+6K = 3K(K+1)
        var caps = [], total = 0;
        for (var kk = 1; kk <= K; kk++) { caps.push(6 * kk); total += 6 * kk; }
        var placed = 0;
        for (var ri = 0; ri < K; ri++) {
          var take = (ri === K - 1) ? m - placed
                                    : Math.max(1, Math.round(m * caps[ri] / total));
          if (placed + take > m) take = m - placed;
          rings.push({ r: (ri + 1) * minGap, n: take, at: placed });
          placed += take;
        }
      }
    }

    // 4) 落位：行星在中心，卫星按圈均布（每圈错开相位，免得径向对齐）
    var posById = Object.create(null);
    posById[planet] = { x: 0, y: 0 };
    var phase = (U.hashString(c.id) % 628) / 100;
    rings.forEach(function (ring, i) {
      var th0 = phase + i * 0.618 * Math.PI;
      for (var j = 0; j < ring.n; j++) {
        var th = th0 + j * 2 * Math.PI / ring.n;
        posById[sats[ring.at + j]] = {
          x: ring.r * Math.cos(th),
          y: ring.r * Math.sin(th)
        };
      }
    });

    // 5) 碰撞松弛：行星固定，只推动卫星，保证任意两点 >= minGap
    var movers = ids.filter(function (x) { return x !== planet; });
    var fx = Object.create(null), fy = Object.create(null);
    for (var iter = 0; iter < 500; iter++) {
      movers.forEach(function (x) { fx[x] = 0; fy[x] = 0; });
      var changed = false;
      for (var a = 0; a < ids.length; a++) {
        for (var b = a + 1; b < ids.length; b++) {
          var u = ids[a], v = ids[b];
          var pu = posById[u], pv = posById[v];
          var dx = pu.x - pv.x, dy = pu.y - pv.y;
          var d = Math.sqrt(dx * dx + dy * dy) || 0.01;
          if (d >= minGap) continue;
          changed = true;
          var f = (minGap - d) * 0.5, ux = dx / d, uy = dy / d;
          if (u !== planet) { fx[u] += ux * f; fy[u] += uy * f; }
          if (v !== planet) { fx[v] -= ux * f; fy[v] -= uy * f; }
        }
      }
      movers.forEach(function (x) { posById[x].x += fx[x]; posById[x].y += fy[x]; });
      if (!changed) break;
    }

    // 6) 平移到星团中心并写 anchor，同时量出实际半径
    var far = 0;
    c.nodes.forEach(function (n) {
      var q = posById[n.id];
      if (!q) q = { x: 0, y: 0 };            // 兜底（不该发生）
      n.anchor = { x: cx + q.x, y: cy + q.y };
      var rr = Math.sqrt(q.x * q.x + q.y * q.y);
      if (rr > far) far = rr;
    });
    return far;
  }

  function layoutNow() {
    return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  }

  /* ==================================================================== */
  function computeLayout(graph) {
    var cfg = MG.config.layout;
    var ccfg = MG.config.cluster;
    var nodes = graph.nodes;
    if (!nodes.length) return;
    var tAll = layoutNow();

    /* -------------------------------------------------------- 0. 准备 */
    // 星系中心整体外扩：regions.js 里的坐标是手写的「大致方位」，这里按
    // `regionSpread` 等比拉开，给星团之间的空带腾地方。存一份基准值，
    // 反复调用 computeLayout 也不会越乘越大。
    graph.regions.forEach(function (r) {
      if (!r._baseCenter) r._baseCenter = { x: r.center.x, y: r.center.y };
      r.center = { x: r._baseCenter.x * cfg.regionSpread, y: r._baseCenter.y * cfg.regionSpread };
    });

    nodes.forEach(function (n) {
      n.target = regionTarget(n, graph);
      n.regionObjs = n.regions.map(function (id) { return graph.regionById[id]; }).filter(Boolean);
      n.isBorder = n.regionObjs.length > 1;
      n.degree = (graph.adj[n.id] || []).length;
      n.galaxy = n.clusterObj ? graph.galaxyOf(n.clusterObj) : (n.regionObjs[0] || null);
      /* 四层结构：节点属于哪个**大板块**（取主归属领域那一块）。
         只用来给跨板块的边打折，不影响任何坐标的语义。 */
      n._sector = (n.regionObjs[0] && n.regionObjs[0].sector) || '';
    });

    graph.regions.forEach(function (r) {
      r._cap = Math.max(discRadius(nodes.filter(function (n) { return n.regions.indexOf(r.id) >= 0; }).length,
        cfg.capacityFactor), 140);
    });

    /* -------------------------------------------- 1. 星团在星系内排布 */
    var liveClusters = [];
    graph.clusters.forEach(function (c) {
      c.nodes = c.nodes.filter(function (n) { return nodes.indexOf(n) >= 0; });
      if (!c.nodes.length) { c.center = null; c._cap = 0; return; }
      // 行星-卫星摆法：先把这一团真实占多大地方量出来 —— 星团的地盘 = 那一圈
      // 卫星的外接半径 + 一点余量。宁可团间留白，也不要两个星团的节点互相穿插。
      var ext = planetaryAnchors(graph, c, 0, 0, ccfg.planetary);
      c._cap = Math.max(ext + ccfg.cloudPadding, ccfg.minRadius);
      var g = graph.galaxyOf(c);
      c.center = g ? { x: g.center.x, y: g.center.y } : { x: 0, y: 0 };
      liveClusters.push(c);
    });

    /* ------------------------------------------- 1a. 布局缓存（可跳过求解）
       `MG.layoutCache` 存的是上一次算出来的坐标 + 团/星系的圆心与半径。
       签名（内容版本 / 节点顺序 / 团归属 / 星系基准中心 / 全部布局常量）一致才用。
       ⛔ 命中时**跳过** 1b–4（团间耦合、解领域中心、装箱、精化、行星锚点），
          那些是几百毫秒到一秒的开销；但收尾（包围盒 + 诊断）照常跑，
          保证两条路径产出的 graph 完全一致。
       ⛔ 缓存里没有语义字段（target / degree / galaxy …），它们在上面第 0 步刚算过。 */
    var _cacheHit = false;
    if (MG.layoutCache) {
      try { _cacheHit = MG.layoutCache.restore(graph); } catch (e) { _cacheHit = false; }
    }
    if (_cacheHit) {
      finishLayout(graph, liveClusters, 0, tAll);
      return;
    }

    /* -------------------------------------------- 1b. 团间耦合 → 摆放方向 */
    /* 每个团往「它连得最多的那些团所在的星系」那一侧靠。
       为什么需要：团的位置以前只由「星系内第几个」决定，于是范畴论里跟同调代数
       关系最紧的「拓扑斯」被摆到星系西缘、离同调 8000 —— 用户看到的
       「很多超长线」有一半是这么来的。这里只改**星系内的方位**，不动星系中心。
       ⚠️ 权重按边的语义分档：定义引用几乎占全部连线（1373/1637），
          如果按条数算，一个节点的定义被谁引用得多就会压过真正的推导关系。 */
    var KIND_W = { implication: 3, equivalence: 2, definition: 1, analogy: 0 };
    var pairW = Object.create(null);          // "a|b" → 权重
    graph.edges.forEach(function (e) {
      var w = KIND_W[e.kind] == null ? 1 : KIND_W[e.kind];
      if (!w) return;
      var ids = MG.graphUtil.edgeNodes(e);
      var cs = [];
      for (var i = 0; i < ids.length; i++) {
        var nd = graph.byId[ids[i]];
        if (nd && nd.cluster) cs.push(nd.cluster);
      }
      for (var a = 0; a < cs.length; a++) {
        for (var b = a + 1; b < cs.length; b++) {
          if (cs[a] === cs[b]) continue;
          var key = cs[a] < cs[b] ? cs[a] + '|' + cs[b] : cs[b] + '|' + cs[a];
          pairW[key] = (pairW[key] || 0) + w;
        }
      }
    });
    var clusterW = Object.create(null);        // cid → [{to, w}]
    Object.keys(pairW).forEach(function (key) {
      var p = key.split('|');
      (clusterW[p[0]] = clusterW[p[0]] || []).push({ to: p[1], w: pairW[key] });
      (clusterW[p[1]] = clusterW[p[1]] || []).push({ to: p[0], w: pairW[key] });
    });
    /* ⭐ 2026-10-19：**领域中心由跨领域边权解出来**（regions.js 的 center 降级成初始锚）。
       9 个点、无随机数：有关系对按权重拉向「两盘相切」，所有对都有排斥防止叠。
       ⚠️ 必须在 `_cap` 算完之后、星团打包之前调用。 */
    (function solveRegionCenters() {
      if (!cfg.regionSolve) return;
      var regs = graph.regions.filter(function (r) { return r._cap > 0 && r.center; });
      if (regs.length < 3) return;
      var wt = Object.create(null);
      graph.edges.forEach(function (e) {
        var ids = MG.graphUtil.edgeNodes(e);
        var pr = ids.map(function (id) { var nd = graph.byId[id]; return nd && nd.regions && nd.regions[0]; });
        for (var a = 0; a < pr.length; a++) for (var b = a + 1; b < pr.length; b++) {
          if (!pr[a] || !pr[b] || pr[a] === pr[b]) continue;
          var kk = pr[a] < pr[b] ? pr[a] + '|' + pr[b] : pr[b] + '|' + pr[a];
          wt[kk] = (wt[kk] || 0) + 1;
        }
      });
      var wsum0 = 0, wn0 = 0;
      Object.keys(wt).forEach(function (k2) { wsum0 += wt[k2]; wn0++; });
      var wMean = wn0 ? wsum0 / wn0 : 1;
      /* ⭐ 2026-11-02：「相切」按**画出来的云**结算，不是按容量盘。
         用户：「数学分析和集合论按理说不应该再近一点？中间有很多线但还有个空」
         量出来：两者的**容量盘**早就在相切以内（盘心距 1360 < 1020+586=1605），
         但**实际画的云**只有 687 + 422 = 1109 半径 ⇒ 中间稳定空出 250。
         病根就是容量盘（按节点数估的）比云（按节点实际分布量的 88 分位）大 30% 左右。
         取 touchK 把两者对齐：距离近到「云该碰上了」才停。 */
      var touchK = cfg.regionTouchK == null ? 0.78 : cfg.regionTouchK;
      /* ⭐ 2026-11-02：**按连通性径向排布**。
         ------------------------------------------------------------------
         用户：「实分析这一块和外面有一大圈空，说明它和别的团没啥关系啊，为啥会被
         算在星图的中间呢？」—— 量出来坐实了：实变函数只有 42 条跨星系边（倒数第 5），
         却比同调代数（164）、范畴论（146）、数学分析（91）更靠全域重心（803 vs
         1668 / 1704 / 2110），而且它最近的邻居（数论）之间**一条边都没有**。

         病根：下面那个循环里，**没边的星系对之间完全没有力**（只有 0.002 的微弱
         向心）⇒ 星系最终落在哪里，基本由 `regions.js` 的**种子坐标**决定。
         实变函数的种子 (170,1010) 本来就偏中间，于是它「不接线却被留在中心」。

         新增一项：先算每个星系的**跨星系度数**，归一化后映射到目标半径 ——
         最连通的靠近重心、孤岛推到外围。范围取当前地图的实际量级
         （离重心的实测区间 518~2361），所以世界盒不会因此变大。 */
      var deg = Object.create(null);
      Object.keys(wt).forEach(function (k3) {
        var p3 = k3.split('|');
        deg[p3[0]] = (deg[p3[0]] || 0) + wt[k3];
        deg[p3[1]] = (deg[p3[1]] || 0) + wt[k3];
      });
      var degMax = 1;
      regs.forEach(function (r) { degMax = Math.max(degMax, deg[r.id] || 0); });
      var rIn = cfg.regionRadialInner == null ? 520 : cfg.regionRadialInner;
      var rOut = cfg.regionRadialOuter == null ? 2300 : cfg.regionRadialOuter;
      var kRad = cfg.regionRadialK == null ? 0.02 : cfg.regionRadialK;
      var c0x = 0, c0y = 0;
      regs.forEach(function (r) { c0x += r.center.x; c0y += r.center.y; });
      c0x /= regs.length; c0y /= regs.length;
      for (var it = 0; it < 500; it++) {
        var damp = 0.5 * (1 - 0.6 * it / 500);
        regs.forEach(function (A, i) {
          var fx = 0, fy = 0;
          regs.forEach(function (B, j) {
            if (i === j) return;
            var dx = B.center.x - A.center.x, dy = B.center.y - A.center.y;
            var d = Math.sqrt(dx * dx + dy * dy) || 0.01, ux = dx / d, uy = dy / d;
            var key = A.id < B.id ? A.id + '|' + B.id : B.id + '|' + A.id;
            var w = wt[key] || 0, touch = (A._cap + B._cap) * touchK + 8;
            /* ⭐ 2026-10-19：权重不封顶 —— 原来 min(1, w/6) 让「一条 4400 长的强边」只拿到
               0.5 的权重，等于承认它不重要。现在按「相对平均权重」放大（上限 3×），
               强关系优先被拉近，长边清单才降得下来。 */
            if (w) { var mul = Math.min(3, w / Math.max(1, wMean)); var pull = (d - touch) * 0.05 * mul; fx += ux * pull; fy += uy * pull; }
            if (d < touch) { var push = (touch - d) * 0.25; fx -= ux * push; fy -= uy * push; }
          });
          fx += (c0x - A.center.x) * 0.002; fy += (c0y - A.center.y) * 0.002;
          /* ⭐ 连通性径向项：最连通的靠中心，孤岛推到外围（见上面那段注释） */
          if (cfg.regionRadial) {
            var dn = (deg[A.id] || 0) / degMax;
            var rWant = rIn + (rOut - rIn) * (1 - dn);
            var rx = A.center.x - c0x, ry = A.center.y - c0y;
            var rr = Math.sqrt(rx * rx + ry * ry);
            /* 正好在重心上时给一个确定性方向（用下标奇偶），不用随机数 */
            var uxr = rr > 1e-6 ? rx / rr : (i % 2 ? 1 : -1);
            var uyr = rr > 1e-6 ? ry / rr : 0;
            fx += uxr * (rWant - rr) * kRad;
            fy += uyr * (rWant - rr) * kRad;
          }
          A._fx = fx; A._fy = fy;
        });
        regs.forEach(function (A) {
          A.center.x += A._fx * damp; A.center.y += A._fy * damp;
          A._fx = 0; A._fy = 0;
        });
      }
    })();

    liveClusters.forEach(function (c) {
      var reg = graph.galaxyOf(c);
      var base = (U.hashString(c.id) % 628) / 100;   // 没有外连时的兜底角度
      var wsum = 0, vx = 0, vy = 0;
      (clusterW[c.id] || []).forEach(function (t) {
        var o = graph.clusterById[t.to];
        var r2 = (o && o.parent) ? graph.regionById[o.parent] : null;
        if (!r2) return;
        wsum += t.w; vx += r2.center.x * t.w; vy += r2.center.y * t.w;
      });
      c._extW = wsum;
      if (!wsum || !reg) { c._prefAngle = base; return; }
      var dx = vx / wsum - reg.center.x, dy = vy / wsum - reg.center.y;
      c._prefAngle = (Math.abs(dx) + Math.abs(dy) < 1) ? base : Math.atan2(dy, dx);
    });

    graph.regions.forEach(function (reg) {
      var mine = liveClusters.filter(function (c) { return c.parent === reg.id; });
      if (!mine.length) return;

      if (mine.length === 1) {
        mine[0].center = { x: reg.center.x, y: reg.center.y };
        reg._cap = Math.max(reg._cap, mine[0]._cap + 60);
        return;
      }

      /* ⭐ 紧凑圆盘打包（2026-10-18）。旧写法把所有团均布在**一条圆环**上：
         K 个团时 ringR = (2·maxCap + blank) / (2 sin(π/K))，K=17（分析学）时
         ≈ 2100 —— 团被甩到离星系中心 2000 外，两个星系的环在中间交叉，
         于是「预层」和「测度」摆到了同一块（用户原话），跨星系的线也跟着变长。
         新写法：从内往外一圈圈找空位，盘与盘只留 gap；方向优先朝向
         「它的边连得最多的那个星系」（_prefAngle）。
         ⇒ 星系是紧凑的圆盘而不是空心大环，团不会越界，外连多的团靠向对方。 */
      var gap = Math.max(48, ccfg.blank * 0.20);       // blank 300 → 60

      /* ⭐ 2026-10-27：**每个领域打两遍包，留好的那个**。
         ------------------------------------------------------------------
         病根：老的打包是「谁大谁先坐」，从中心往外一圈圈找空位 —— 一个团跟它的
         伙伴挨不挨着，纯靠运气。`_prefAngle` 也救不了：它累加的是伙伴团**所属
         领域**的中心，同领域的伙伴在那个和里等于自己的领域中心，到
         `vx/wsum − reg.center` 一步被整项减掉，贡献恒等于 0。
         实测「分析学」拆开之前 Σ(边权×距离)/Σ(边权×最小距离) = 2.72，全库最差。

         试过两条路，都不满意：
           · 直接全局改成「朝已摆好的伙伴摆」：耦合距离降了，但槽位被拉成链、
             盘变大 ⇒ 领域互相顶开 ⇒ `>2000` 的长边 77 → 87，而且「数学分析」
             自己反而更差（1.94 → 2.26）。**拿全局换局部。**
           · 摆好之后两两换座位（2-opt）：空操作。团是按大小降序放的，下标靠前的
             一定更大，把大盘塞进小盘占过的槽必然撞上，`fits()` 全部否决。

         所以：**同一套槽位规则，用两种朝向各打一遍，取分数低的那个**。
           判据 = 领域内 Σ(边权 × 距离) 更小，且**外接半径不许变大**（容忍 1）。
         半径不变 ⇒ `_cap` 不变 ⇒ 领域中心、跨领域的每一段距离、世界盒全都不动，
         变的只有领域内部谁跟谁挨着。老打法是候选之一 ⇒ **结果不可能比现在差**。 */
      function packRegion(list, useCoupling) {
        var placedLocal = [], pos = Object.create(null);
        list.forEach(function (c) {
          var aim = c._prefAngle;
          if (useCoupling) {
            var iw = 0, ix = 0, iy = 0, ew = 0;
            (clusterW[c.id] || []).forEach(function (t) {
              var o = graph.clusterById[t.to];
              var p = pos[t.to];
              if (p && o && o.parent === reg.id) { iw += t.w; ix += p.x * t.w; iy += p.y * t.w; return; }
              if (o && o.parent && o.parent !== reg.id) ew += t.w;
            });
            var an = Math.sqrt(ix * ix + iy * iy);
            if (iw > 1e-6 && an > 1e-6) {
              /* 比例固定 0.6 / 0.4，不用原始权重：领域内部的连边总数总是压过
                 跨领域的，按原始权重混合等于把 2026-10-18「朝伙伴星系」那条全盖掉。 */
              var wx = (ix / an) * 0.6, wy = (iy / an) * 0.6;
              if (ew > 0) { wx += Math.cos(c._prefAngle) * 0.4; wy += Math.sin(c._prefAngle) * 0.4; }
              if (Math.abs(wx) + Math.abs(wy) > 1e-6) aim = Math.atan2(wy, wx);
            }
          }
          var pick = null;
          for (var rr = 0; rr <= 3200 && !pick; rr += 50) {
            var slots = rr < 1 ? 1 : Math.max(6,
              Math.round(2 * Math.PI * rr / Math.max(150, (c._cap + gap) * 1.6)));
            for (var s = 0; s < slots; s++) {
              /* 从 aim 那个角度开始，左右交替试 —— 越近越优先 */
              var off = (s % 2 ? 1 : -1) * Math.ceil(s / 2) * (2 * Math.PI / slots);
              var th = aim + off;
              var x = Math.cos(th) * rr, y = Math.sin(th) * rr;
              var ok = true;
              for (var q = 0; q < placedLocal.length; q++) {
                var pp = placedLocal[q];
                var ddx = x - pp.x, ddy = y - pp.y;
                var need = c._cap + pp.c._cap + gap;
                if (ddx * ddx + ddy * ddy < need * need) { ok = false; break; }
              }
              if (ok) { pick = { x: x, y: y }; break; }
            }
          }
          if (!pick) pick = { x: 0, y: 0 };             // 兜底（不该发生）
          placedLocal.push({ c: c, x: pick.x, y: pick.y });
          pos[c.id] = pick;
        });
        return placedLocal;
      }

      function outerRadius(list) {
        var f = 0;
        list.forEach(function (p) {
          f = Math.max(f, Math.sqrt(p.x * p.x + p.y * p.y) + p.c._cap);
        });
        return f;
      }

      function couplingScore(list) {
        var sum = 0;
        for (var i = 0; i < list.length; i++) {
          for (var j = i + 1; j < list.length; j++) {
            var a = list[i], b = list[j];
            var key = a.c.id < b.c.id ? a.c.id + '|' + b.c.id : b.c.id + '|' + a.c.id;
            var w = pairW[key] || 0;
            if (!w) continue;
            sum += w * Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));
          }
        }
        return sum;
      }

      var order = mine.slice().sort(function (a, b) {
        /* 大的先放（占位能力强），连得多的次之 —— 免得大团被挤到外圈 */
        return (b._cap - a._cap) || (b._extW - a._extW) || (a.id < b.id ? -1 : 1);
      });

      var placed = packRegion(order, false);          // 老打法（基线）
      var far = outerRadius(placed);
      var alt = packRegion(order, true);              // 按耦合朝向
      var farAlt = outerRadius(alt);
      if (farAlt <= far + 1 && couplingScore(alt) < couplingScore(placed) - 1) {
        placed = alt; far = farAlt;
      }
      placed.forEach(function (p) {
        p.c.center = { x: reg.center.x + p.x, y: reg.center.y + p.y };
      });

      /* 星系圆盘 = 实际外接半径（不是环半径）；给跨星系节点/云留一点余量 */
      reg._cap = Math.max(reg._cap, far + 60);
    });

    /* ⭐ 2026-10-18 · 四层结构的最后一刀：**大板块聚成一团，板块之间留空**
       ------------------------------------------------------------------
       改之前 9 个领域的圆盘是「贴着长」的：最大的几对边缘只差 150~300
       世界单位（拓扑学 ↔ 凝聚态甚至**重叠** 446），于是全景是一片连绵的岛链，
       不像 4 块板。验收口径是用户转述的那句：**遮住标题也要认得出板块**。

       两条规则，都是纯几何（不动任何内容，不改星团/节点的摆法）：
         · **同板块内**：领域之间不该拉太开 —— 净空超过 `sectorInnerGap`
           就互相拉近（否则「数理逻辑」4 个点会孤零零飘在板块外面）。
         · **跨板块**：净空至少 `sectorGap`，不够就各让一半推开。

       ⚠️ 顺序是先收拢、再推开：反过来的话，收拢那一步会把好不容易推开的板块
          又拉回来。
       ⚠️ 位置在**星团打包之后、节点锚点之前**：这时 `reg._cap` 才是最终值
          （上面那行 `max(reg._cap, far+60)` 量的是星团真实外接半径）。
          早一步用「按节点数估的容量盘」会小看大领域，推了等于没推。
       ⚠️ 移动领域 = 连同它的星团一起平移（节点锚点在下一步才由星团中心算）。 */
    (function packSectors() {
      /* 领域中心已由 solveRegionCenters 解出 ⇒ 板块收拢/推开会把它压扁，整段跳过。 */
      if (cfg.regionSolve) return;
      var outer = cfg.sectorGap || 0;
      var inner = cfg.sectorInnerGap == null ? 160 : cfg.sectorInnerGap;
      var list = graph.regions.filter(function (r) { return !!r.center; });
      if (list.length < 2) return;

      function resolve(maxIt, damp, cross) {
        /* cross = true：**跨**板块，够不着就推开；false：**同**板块，太远就拉近 */
        var limit = cross ? outer : inner;
        for (var it = 0; it < maxIt; it++) {
          var worst = 0;
          for (var i = 0; i < list.length; i++) {
            for (var j = i + 1; j < list.length; j++) {
              var a = list[i], b = list[j];
              /* 没写板块的领域（理论上不该有）一律按「不同板块」处理，安全 */
              var sameSector = (a.sector && b.sector && a.sector === b.sector);
              if (cross === sameSector) continue;
              var dx = b.center.x - a.center.x, dy = b.center.y - a.center.y;
              var d = Math.sqrt(dx * dx + dy * dy) || 0.01;
              var need = a._cap + b._cap + limit;
              var delta = cross ? (need - d) : (d - need);
              if (delta <= 0.5) continue;
              if (delta > worst) worst = delta;
              var move = delta * 0.5 * damp;
              var ux = dx / d, uy = dy / d;
              /* ⚠️ 方向：`u` 是 a → b。收拢时 a 朝 b 走（+u），推开时 a 背离 b（−u）。
                 两条规则共用同一段代码，符号写反就会「越推越近」（踩过）。 */
              var sgn = cross ? -1 : 1;
              /* 稀疏时方向由 dx,dy 决定；两点重合时 dx,dy 会退化，前面 ||0.01 兜住 */
              a.center.x += ux * move * sgn; a.center.y += uy * move * sgn;
              b.center.x -= ux * move * sgn; b.center.y -= uy * move * sgn;
            }
          }
          if (worst < 0.5) break;
        }
      }

      var before = list.map(function (r) { return { x: r.center.x, y: r.center.y }; });
      if (inner >= 0) resolve(120, 0.5, false);       // 1) 板块内收拢
      if (outer > 0) resolve(240, 1.0, true);         // 2) 板块间推开
      list.forEach(function (r, i) {
        var mx = r.center.x - before[i].x, my = r.center.y - before[i].y;
        if (!mx && !my) return;
        graph.clusters.forEach(function (c) {
          if (c.parent !== r.id || !c.center) return;
          c.center = { x: c.center.x + mx, y: c.center.y + my };
        });
      });
    })();

    /* ⭐ 2026-11-02：**团心松弛（连通性 + 全对碰撞）**
       ------------------------------------------------------------------
       用户：「如果既然这种没关系的团都能离这么近，那有的有关系的团咋那么远」
       实测（`_tools/_clmetrics.js`）坐实了两头的毛病：
         · 没关系的一对，最近的只有 **36** 世界单位（algebra.numeric 与
           analysis.measurable 直接叠在一起）；102 个团里「到最近无关邻居」的
           中位数只有 **340**，比有关系那一对的中位（1069）小得多。
         · 有关系的一对，最远的有 **3700**（代数结构 ↔ 伴随函子）。
       原因：星团只在**自己星系内部**打过包（`packRegion`），跨星系的团之间
       没有碰撞保护 —— `config.layout.clusterGap` 一直是死配置（没有代码读它）。

       这一趟只动团心（节点锚点下一步才由它算），三股力：
         · 吸引：朝「与它有边的团」的加权重心（这是用户要的那一半：有关系的靠近）
         · 排斥：**所有**（不只有关系的）团对，只要圆盘叠了就推开（消除 36 那种重叠）
         · 回家：朝打包给它的位置，防止星系被拉散（这是代价最小的一档）
       ⚠️ 位移硬上限在各自星系容量盘的 45% 以内 —— 星系形状不能因此散掉。
       ⚠️ 无随机数：同样的内容跑几次结果一样（布局一直以来的规矩）。 */
    (function relaxClusterCenters() {
      if (!cfg.clusterRelax) return;
      var list = liveClusters.filter(function (c) { return c.center && c._cap > 0; });
      if (list.length < 3) return;
      var byId = Object.create(null);
      list.forEach(function (c) { byId[c.id] = c; });
      var R = cfg.clusterGap == null ? 24 : cfg.clusterGap;
      var kAttract = cfg.clusterAttract == null ? 0.10 : cfg.clusterAttract;
      var kRepel = cfg.clusterRepel == null ? 0.55 : cfg.clusterRepel;
      var kHome = cfg.clusterKeep == null ? 0.10 : cfg.clusterKeep;
      var maxStep = cfg.clusterMaxStep == null ? 18 : cfg.clusterMaxStep;
      var reachK = cfg.clusterReach == null ? 0.45 : cfg.clusterReach;
      var iters = cfg.clusterRelaxIters == null ? 140 : cfg.clusterRelaxIters;
      /* 无关团之间「多近就嫌近」的倍数，以及它的力度 */
      var kFar = cfg.clusterFar == null ? 1.7 : cfg.clusterFar;
      var kRepelFar = cfg.clusterRepelFar == null ? 0.20 : cfg.clusterRepelFar;
      var home = list.map(function (c) { return { x: c.center.x, y: c.center.y }; });
      /* ⭐ 中程斥力只对**跨星系的无关对**生效：同星系内的邻居挨着是星系内部结构，
         推它们只会把世界盒撑大、长边变多（实测 far 从 1.7 加到 2.1 时长边 72→93）。 */
      var ownG = list.map(function (c) { var reg = graph.galaxyOf(c); return reg ? reg.id : ""; });
      var crossGalaxy = list.map(function (_, i) {
        return list.map(function (__, j) { return ownG[i] !== ownG[j]; });
      });
      var reach = list.map(function (c) {
        var reg = graph.galaxyOf(c);
        return reachK * ((reg && reg._cap) || c._cap * 4);
      });

      for (var it = 0; it < iters; it++) {
        var damp = 1 - 0.85 * it / iters;
        var fx = new Array(list.length), fy = new Array(list.length);
        for (var i = 0; i < list.length; i++) { fx[i] = 0; fy[i] = 0; }

        /* 吸引：朝伙伴团的加权重心 */
        for (var i2 = 0; i2 < list.length; i2++) {
          var c = list[i2], nb = clusterW[c.id];
          if (!nb || !nb.length) continue;
          var w = 0, sx = 0, sy = 0;
          for (var q = 0; q < nb.length; q++) {
            var o = byId[nb[q].to];
            if (!o) continue;
            var ww = Math.min(6, nb[q].w);      // 封顶：一条超大权重的边不许独占方向
            w += ww; sx += o.center.x * ww; sy += o.center.y * ww;
          }
          if (w < 1e-6) continue;
          fx[i2] += ((sx / w) - c.center.x) * kAttract;
          fy[i2] += ((sy / w) - c.center.y) * kAttract;
        }

        /* 排斥：**所有**团对（这才是“没关系的不能叠”的保障） */
        for (var a = 0; a < list.length; a++) {
          for (var b = a + 1; b < list.length; b++) {
            var A = list[a], B = list[b];
            var dx = B.center.x - A.center.x, dy = B.center.y - A.center.y;
            var d2 = dx * dx + dy * dy;
            var need = A._cap + B._cap + R;
            var d = Math.sqrt(d2) || 0.01;
            var ux, uy, push = 0;
            var linked = false;
            var nbA = clusterW[A.id];
            if (nbA) for (var z = 0; z < nbA.length; z++) if (nbA[z].to === B.id) { linked = true; break; }
            if (d2 < need * need) {
              /* 叠了：硬推开（不分有没有关系） */
              ux = d2 > 1e-6 ? dx / d : ((a + b) % 2 ? 1 : -1);
              uy = d2 > 1e-6 ? dy / d : ((a * 7 + b) % 2 ? 1 : -1);
              push = (need - d) * kRepel;
            } else if (!linked && crossGalaxy[a][b] && d < need * kFar) {
              /* ⭐ 没关系的两团、已经靠得比「两盘相切」的 kFar 倍还近 ⇒ 中程斥力。
                 这一项就是用户那句话的直接对应：**没关系的别鬼鬼祟祟地挨着**。
                 只对**无边**的对生效，所以不会把有关系的拉开。 */
              ux = dx / d; uy = dy / d;
              var want = need * kFar;
              push = (want - d) / want * kRepelFar * (A._cap + B._cap);
            } else continue;
            fx[a] -= ux * push; fy[a] -= uy * push;
            fx[b] += ux * push; fy[b] += uy * push;
          }
        }

        /* 回家 + 限步 */
        for (var m = 0; m < list.length; m++) {
          var cc = list[m];
          var hx = home[m].x, hy = home[m].y;
          fx[m] += (hx - cc.center.x) * kHome;
          fy[m] += (hy - cc.center.y) * kHome;
          var vx = fx[m] * damp, vy = fy[m] * damp;
          var L = Math.sqrt(vx * vx + vy * vy);
          if (L > maxStep) { vx *= maxStep / L; vy *= maxStep / L; }
          var nx = cc.center.x + vx, ny = cc.center.y + vy;
          /* 不能跑出「自己星系容量盘的 45%」那么远 */
          var ddx = nx - hx, ddy = ny - hy, dd = Math.sqrt(ddx * ddx + ddy * ddy);
          if (dd > reach[m]) { nx = hx + ddx * reach[m] / dd; ny = hy + ddy * reach[m] / dd; }
          cc.center = { x: nx, y: ny };
        }
      }
    })();

    /* ------------------------------------------------ 2. 节点锚点 */
    var buckets = Object.create(null);   // 无星团节点按星系分桶
    var borders = [], orphans = [];

    // 2a. 有星团的节点：行星-卫星锚点
    liveClusters.forEach(function (c) {
      planetaryAnchors(graph, c, c.center.x, c.center.y, ccfg.planetary);

      // 跨板块：整颗「行星系」朝「另一个星系」那一侧挪，落在交界带
      c.nodes.forEach(function (node) {
        if (!node.isBorder) return;
        var others = node.regionObjs.filter(function (r) { return r.id !== c.parent; });
        if (!others.length) return;
        var t = others[0].center;
        var dx = t.x - c.center.x, dy = t.y - c.center.y;
        var L = Math.sqrt(dx * dx + dy * dy) || 1;
        var push = c._cap * 0.62;
        node.anchor.x += (dx / L) * push;
        node.anchor.y += (dy / L) * push;
      });
    });

    // 2b. 没有星团的节点：还在星系圆盘里铺（老逻辑）
    nodes.forEach(function (n) {
      if (n.clusterObj) return;
      if (!n.regionObjs.length) { orphans.push(n); return; }
      if (n.isBorder) { borders.push(n); return; }
      var rid = n.regionObjs[0].id;
      (buckets[rid] = buckets[rid] || []).push(n);
    });

    Object.keys(buckets).forEach(function (rid) {
      var region = graph.regionById[rid];
      var list = buckets[rid].slice().sort(function (a, b) {
        if (b.degree !== a.degree) return b.degree - a.degree;
        return a.id < b.id ? -1 : 1;
      });
      var n = list.length;
      var R = Math.max(region._cap * 0.8, 60);
      var phase = (U.hashString(rid) % 628) / 100;
      list.forEach(function (node, i) {
        var rr = R * Math.sqrt((i + 0.42) / n);
        var th = i * GOLDEN + phase;
        node.anchor = { x: region.center.x + rr * Math.cos(th), y: region.center.y + rr * Math.sin(th) };
      });
    });

    // 2c. 跨星系又没星团：沿「星系连线的法向」错开（老逻辑）
    borders.sort(function (a, b) { return a.id < b.id ? -1 : 1; });
    borders.forEach(function (node, i) {
      var ordered = node.regionObjs.slice().sort(function (a, b) { return a.id < b.id ? -1 : 1; });
      var first = ordered[0], last = ordered[ordered.length - 1];
      var dx = last.center.x - first.center.x, dy = last.center.y - first.center.y;
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      var nx = -dy / len, ny = dx / len;
      var side = (i % 2 === 0) ? 1 : -1;
      var rank = Math.floor(i / 2) + 1;
      var off = side * (44 + rank * 52);
      var along = ((i % 3) - 1) * 40;
      node.anchor = {
        x: node.target.x + nx * off + (dx / len) * along,
        y: node.target.y + ny * off + (dy / len) * along
      };
    });

    orphans.sort(function (a, b) { return a.id < b.id ? -1 : 1; });
    orphans.forEach(function (node, i) {
      node.anchor = { x: -180 + (i % 5) * 120, y: 820 + Math.floor(i / 5) * 120 };
    });

    nodes.forEach(function (n) { if (n.anchor) { n.x = n.anchor.x; n.y = n.anchor.y; } });

    /* ---------------------------------------------------- 3. 松弛 */
    var k = cfg.idealDist;
    var cutoff = k * 2.4, cutoff2 = cutoff * cutoff;
    var springLen = k * cfg.springLenFactor;

    var pairs = [];
    graph.edges.forEach(function (e) {
      var ids = MG.graphUtil.edgeNodes(e);
      var w = e.kind === 'implication' ? 1 : (e.kind === 'equivalence' ? 1.15 : 0.35);
      for (var a = 0; a < ids.length; a++) {
        for (var b = a + 1; b < ids.length; b++) {
          var ia = indexOf(nodes, ids[a]), ib = indexOf(nodes, ids[b]);
          if (ia < 0 || ib < 0) continue;
          pairs.push([ia, ib, w, nodes[ia]._sector !== nodes[ib]._sector]);
        }
      }
    });

    var N = nodes.length;
    var disp = new Float64Array(N * 2);
    var i, j, dx, dy, d, d2, f, ux, uy, step, n;

    var iters = cfg.iterations;
    var nodeGap = cfg.minGap;
    var ranIters = iters;

    for (var iter = 0; iter < iters; iter++) {
      var t = iter / Math.max(1, iters - 1);
      var temp = U.lerp(cfg.temp0, cfg.temp1, t * t);
      for (i = 0; i < N * 2; i++) disp[i] = 0;

      /* 3a. 排斥（O(n²)，cutoff 之外不算） */
      {
        for (i = 0; i < N; i++) {
          var ni = nodes[i];
          for (j = i + 1; j < N; j++) {
            var nj = nodes[j];
            dx = ni.x - nj.x; dy = ni.y - nj.y;
            d2 = dx * dx + dy * dy;
            if (d2 < 1e-6) { dx = 0.7 + (i - j) * 0.13; dy = 0.4; d2 = dx * dx + dy * dy; }
            if (d2 > cutoff2) continue;
            d = Math.sqrt(d2);
            f = (k * k / d) * cfg.repulsion;
            ux = dx / d; uy = dy / d;
            disp[i * 2] += ux * f; disp[i * 2 + 1] += uy * f;
            disp[j * 2] -= ux * f; disp[j * 2 + 1] -= uy * f;
          }
        }
      }

      /* 3b. 弹簧 */
      for (var s = 0; s < pairs.length; s++) {
        i = pairs[s][0]; j = pairs[s][1];
        dx = nodes[i].x - nodes[j].x; dy = nodes[i].y - nodes[j].y;
        d = Math.sqrt(dx * dx + dy * dy) || 1;
        f = ((d - springLen) / d) * cfg.spring * pairs[s][2] * k * 0.55;
        /* 跨大板块的边打折：关系照画，但别把四个板块往中间拽。 */
        if (pairs[s][3]) f *= (cfg.crossSectorPull == null ? 1 : cfg.crossSectorPull);
        if (f > cfg.springMax) f = cfg.springMax;
        else if (f < -cfg.springMax) f = -cfg.springMax;
        disp[i * 2] -= (dx / d) * f; disp[i * 2 + 1] -= (dy / d) * f;
        disp[j * 2] += (dx / d) * f; disp[j * 2 + 1] += (dy / d) * f;
      }

      /* 3c. 锚点拉力 + 星团软边界 */
      for (i = 0; i < N; i++) {
        n = nodes[i];
        if (n.pinned || !n.anchor) continue;
        f = n.isBorder ? cfg.borderPull : cfg.anchorPull;
        disp[i * 2] += (n.anchor.x - n.x) * f;
        disp[i * 2 + 1] += (n.anchor.y - n.y) * f;

        // 团容器：软墙（走出去就被按回来）
        if (n.clusterObj && n.clusterObj.center) {
          var cx = n.clusterObj.center.x, cy = n.clusterObj.center.y;
          var vx = n.x - cx, vy = n.y - cy;
          var vd = Math.sqrt(vx * vx + vy * vy) || 1;
          var lim = n.clusterObj._cap * 1.28 + 30;
          if (vd > lim) {
            var pull = (vd - lim) * 0.10;
            disp[i * 2] -= (vx / vd) * pull;
            disp[i * 2 + 1] -= (vy / vd) * pull;
          }
        }
      }

      /* 3d. 应用位移 */
      var cap = Math.max(temp, 0.05);
      for (i = 0; i < N; i++) {
        if (nodes[i].pinned) continue;
        var px = disp[i * 2], py = disp[i * 2 + 1];
        var pl = Math.sqrt(px * px + py * py);
        if (pl < 1e-9) continue;
        step = Math.min(pl, cap);
        nodes[i].x += (px / pl) * step;
        nodes[i].y += (py / pl) * step;
      }

      /* 3e. 硬性碰撞 */
      var collideFrom = cfg.iterations * 0.3;
      if (iter > collideFrom) {
        var minGap = nodeGap;
        for (i = 0; i < N; i++) {
          for (j = i + 1; j < N; j++) {
            dx = nodes[j].x - nodes[i].x; dy = nodes[j].y - nodes[i].y;
            d2 = dx * dx + dy * dy;
            if (d2 >= minGap * minGap || d2 < 1e-9) continue;
            d = Math.sqrt(d2);
            var push = (minGap - d) / 2;
            var qx = (dx / d) * push, qy = (dy / d) * push;
            nodes[j].x += qx; nodes[j].y += qy;
            nodes[i].x -= qx; nodes[i].y -= qy;
          }
        }
      }
    }

    /* ------------------------------------ 3z. 自由力导向松弛（Task 3 · Layout B）
       星团/星系只剩分类含义：松弛只受数学关系牵引，不再有团心/领域心锚力。 */
    var _free = null;
    if (cfg.free && cfg.free.enabled && MG.freeLayout) _free = MG.freeLayout.relax(graph, cfg.free);
    graph._freeLayout = !!_free;


    /* -------------------------------------------- 4. 云统计（星系 / 星团） */
    var bc = MG.config.background;
    graph.regions.forEach(function (r) {
      var list = nodes.filter(function (nd) { return nd.regions.indexOf(r.id) >= 0; });
      if (!list.length) { r.stat = null; return; }
      var singles = list.filter(function (nd) { return !nd.isBorder; });
      var basis = singles.length >= 2 ? singles : list;
      var cx = r.center.x, cy = r.center.y, maxd = 0;
      if (graph._freeLayout) {          // 自由布局：领域中心 = 实际成员质心（不再是求解出的锚）
        cx = 0; cy = 0;
        basis.forEach(function (nd) { cx += nd.x; cy += nd.y; });
        cx /= basis.length; cy /= basis.length;
        r.center = { x: cx, y: cy };
      }
      /* ⭐ 阶段 4：板块云的半径改用**92 分位**而不是最大值。
         用户指着左边那团粉雾说「糊成一片」—— 根因是几个离心很远的跨板块节点
         把 maxd 拉得很长，云半径跟着涨，而那里其实没什么点。
         分位数既保住了「云把内容包住」的观感，又不会为个别远点空摊一大片。 */
      var ds = basis.map(function (nd) { return U.dist(nd.x, nd.y, cx, cy); }).sort(function (a, b) { return a - b; });
      var maxd = ds.length ? ds[Math.min(ds.length - 1, Math.floor(ds.length * 0.88))] : 0;
      /* ⭐ 2026-10-20 领域名的落点改用**密度峰**（用户报「范畴论/拓扑学的名字飞太高」）。
         质心是把上下两端的跨领域节点平均出来的，会被拽到远离主团的地方；
         密度峰落在人最多的地方，才是「这块地的中心」。mean-shift，无随机数。 */
      var _pkx = cx, _pky = cy;
      (function () {
        var bw = Math.max(40, maxd * 0.35);
        var x = cx, y = cy;
        for (var _it = 0; _it < 12; _it++) {
          var sx = 0, sy = 0, sw = 0;
          for (var _i = 0; _i < basis.length; _i++) {
            var dx = basis[_i].x - x, dy = basis[_i].y - y;
            var d2 = dx * dx + dy * dy;
            if (d2 > bw * bw) continue;
            var w = 1 - d2 / (bw * bw); w *= w;
            sx += basis[_i].x * w; sy += basis[_i].y * w; sw += w;
          }
          if (sw <= 1e-9) break;
          x = sx / sw; y = sy / sw;
        }
        _pkx = x; _pky = y;
      })();
      r.stat = {
        cx: cx, cy: cy, nameX: _pkx, nameY: _pky, count: list.length,
        radius: Math.max(bc.cloudRadiusMin, maxd + bc.cloudMargin)
      };
    });

    graph.clusters.forEach(function (c) {
      if (!c.nodes.length) { c.stat = null; return; }
      var cx = 0, cy = 0;
      c.nodes.forEach(function (nd) { cx += nd.x; cy += nd.y; });
      cx /= c.nodes.length; cy /= c.nodes.length;
      var maxd = 0;
      c.nodes.forEach(function (nd) { maxd = Math.max(maxd, U.dist(nd.x, nd.y, cx, cy)); });
      c.stat = {
        cx: cx, cy: cy, count: c.nodes.length,
        radius: Math.max(ccfg.cloudMinRadius, maxd + ccfg.cloudPadding)
      };
      c.center = { x: cx, y: cy };   // 用实际重心，便于画星团级连线
    });

    finishLayout(graph, liveClusters, ranIters, tAll);
  }

  /* ------------------------------------------------------------------
     收尾：包围盒 + 诊断 + 耗时。缓存命中与正常计算**都**走这里，
     保证两条路径产出的 graph 字段完全一致。
     ------------------------------------------------------------------ */
  function finishLayout(graph, liveClusters, ranIters, tAll) {
    var nodes = graph.nodes;
    /* ------------------------------------------------ 5. 内容包围盒 */
    graph.bbox = function () {
      var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      nodes.forEach(function (nd) {
        if (nd.x < minX) minX = nd.x;
        if (nd.x > maxX) maxX = nd.x;
        if (nd.y < minY) minY = nd.y;
        if (nd.y > maxY) maxY = nd.y;
      });
      if (!nodes.length) return { minX: -1, minY: -1, maxX: 1, maxY: 1 };
      return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
    };

    /* 回执用：松弛诊断 / 总耗时（⛔ 不含随机，跑几次都一样） */
    var bb0 = graph.bbox();
    graph.layoutMs = Math.round(layoutNow() - tAll);
    /* ⭐ 长边巡检（2026-10-19）：布局是否局部性良好，用「超过 2000 世界单位的边」验收，
       不再靠肉眼发现。看 graph.layoutInfo.longEdges。 */
    var _long = [];
    graph.edges.forEach(function (e) { var ids = MG.graphUtil.edgeNodes(e); if (ids.length < 2) return;
      var a = graph.byId[ids[0]], b = graph.byId[ids[1]]; if (!a || !b) return;
      var dd = U.dist(a.x, a.y, b.x, b.y);
      if (dd > 2000) _long.push({ d: Math.round(dd), id: e.id, kind: e.kind }); });
    _long.sort(function (x, y) { return y.d - x.d; });
    graph.layoutInfo = {
      crossClusters: liveClusters.filter(function (c) { return !!c.cross; }).map(function (c) { return { id: c.id, cross: c.cross }; }),
      longEdges: _long.slice(0, 12),
      longCount: _long.length,
      longMax: _long.length ? _long[0].d : 0,
      ranIters: ranIters,
      bbox: { w: Math.round(bb0.maxX - bb0.minX), h: Math.round(bb0.maxY - bb0.minY) }
    };
  }

  /* ====================================================================
     预计算快路径（ENG-015 阶段二）
     --------------------------------------------------------------------
     构建期已把坐标、星系/星团统计算好（dist/layout.json，单文件内联）。
     这里只做 computeLayout 第 0 步的语义准备 + 把坐标写回 + 收尾，
     **不跑**求解循环（那是 6–8s 的全部来源）。
     ⛔ 与 computeLayout 的缓存路径同口径：两条路径最终 graph 字段必须一致。
     ==================================================================== */
  function applyPreLayout(graph, data) {
    var cfg = MG.config.layout;
    var nodes = graph.nodes;
    var tAll = layoutNow();

    /* 第 0 步：语义字段 + 星系外扩（很便宜，每次都必须现算） */
    graph.regions.forEach(function (r) {
      if (!r._baseCenter) r._baseCenter = { x: r.center.x, y: r.center.y };
      r.center = { x: r._baseCenter.x * cfg.regionSpread, y: r._baseCenter.y * cfg.regionSpread };
    });
    nodes.forEach(function (n) {
      n.target = regionTarget(n, graph);
      n.regionObjs = n.regions.map(function (id) { return graph.regionById[id]; }).filter(Boolean);
      n.isBorder = n.regionObjs.length > 1;
      n.degree = (graph.adj[n.id] || []).length;
      n.galaxy = n.clusterObj ? graph.galaxyOf(n.clusterObj) : (n.regionObjs[0] || null);
      n._sector = (n.regionObjs[0] && n.regionObjs[0].sector) || '';
    });
    graph.regions.forEach(function (r) {
      r._cap = Math.max(discRadius(nodes.filter(function (n) { return n.regions.indexOf(r.id) >= 0; }).length,
        cfg.capacityFactor), 140);
    });
    /* 星团成员过滤：图重建后 cluster.nodes 里可能混进已删节点 */
    var liveSet = Object.create(null);
    nodes.forEach(function (n) { liveSet[n.id] = true; });
    graph.clusters.forEach(function (c) {
      c.nodes = c.nodes.filter(function (n) { return liveSet[n.id]; });
    });

    /* 坐标 + 星系/星团统计（与 localStorage 恢复同一份数据形状） */
    MG.layoutCache.applyData(data, graph);
    graph.clusters.forEach(function (c) {
      if (c.stat) { c.center = { x: c.stat.cx, y: c.stat.cy }; c._cap = c.stat.radius; }
      else { c.center = null; c._cap = 0; }
    });

    var liveClusters = graph.clusters.filter(function (c) { return c.nodes.length && c.stat; });
    graph.layoutFromCache = true;
    graph.layoutFromPre = true;
    /* Task 3：构建期路由随预计算布局一起来；坐标一致才用（否则 null ⇒ 旧画法） */
    graph.densityAnchors = (MG.layoutCache && MG.layoutCache.anchorsFor) ? MG.layoutCache.anchorsFor(data, graph) : null;
    graph.densityTex = (MG.layoutCache && MG.layoutCache.densityTexFor) ? MG.layoutCache.densityTexFor(data, graph) : null;
    graph.routeData = (MG.layoutCache && MG.layoutCache.routesFor) ? MG.layoutCache.routesFor(data, graph) : null;
    graph.layoutFromPreMs = Math.round(layoutNow() - tAll);
    finishLayout(graph, liveClusters, 0, tAll);
    return true;
  }

  function indexOf(arr, v) { for (var i = 0; i < arr.length; i++) if (arr[i].id === v) return i; return -1; }

  MG.computeLayout = computeLayout;
  MG.applyPreLayout = applyPreLayout;
  MG.regionTarget = regionTarget;
})(typeof window !== 'undefined' ? window : globalThis);

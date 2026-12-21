/* ==========================================================================
   数学星图 · 详情面板
   --------------------------------------------------------------------------
   点节点 → 显示类型 / 板块 / 陈述 / 说明 + 相关连线（可点击跳转）
   点连线 → 显示推导过程（推出 / 等价 / 定义引用）
   ========================================================================== */
(function (global) {
  'use strict';
  var MG = (global.MG = global.MG || {});
  var U = MG.util;
  var T = MG.theme;
  var GU = MG.graphUtil;
  /* 界面语言（T2.4）：tf = 查表，缺键回落中文 */
  var tf = MG.t;

  function createPanel(panelEl, bodyEl, closeBtn, view, hooks) {
    var current = null;

    function hide() {
      current = null;
      panelEl.classList.add('hidden');
      hooks.onClose && hooks.onClose();
    }

    function show(what) {
      current = what;
      panelEl.classList.remove('hidden');
      panelEl.scrollTop = 0;
      /* 正文里 `节点 id` 要渲染成可点的中文名 ⇒ 先把 id 表交给 util（它不认识图）。
         在这里登记一次就够了：节点面板与连线面板的正文都由 U.md 出 HTML。
         ⚠️ 必须**在 renderNode / renderEdge 之前**；深链（#n=…）开局也会走到这儿
            —— 那时候 MG.app 还没赋值，所以别让 util 自己去摸 MG.app.graph。 */
      U.setNodeTable(view.graph && view.graph.byId);
      if (what.type === 'node') renderNode(view.graph.byId[what.id]);
      else renderEdge(findEdge(what.id));
    }

    function findEdge(id) {
      for (var i = 0; i < view.graph.edges.length; i++) if (view.graph.edges[i].id === id) return view.graph.edges[i];
      return null;
    }

    /* ------------------------------------------------------------ 零件 */
    function kindBadge(type) {
      var st = MG.typeStyle(type);
      return '<span class="pn-kind" style="background:' + st.color + '">' +
        '<span class="dot"></span>' + U.escapeHtml(st.name) + '</span>';
    }

    function regionChips(node) {
      var parts = MG.local.classification(view.graph, node);
      return '<div class="pn-regions">' + parts.map(function (part) {
        return '<span class="pn-chip" data-' + part.kind + '="' + U.escapeHtml(part.id) + '">' +
          '<span class="lg-swatch" style="background:' + part.color + '"></span>' +
          U.escapeHtml(part.name) + '</span>';
      }).join('') + '</div>';
    }

    /* 假设（T14/I6）：单独一行的小芯片，与星系/星团那一行分开 ——
       它回答的是「这条定理要什么条件」，不是「它属于哪里」。 */
    function hypothesisChips(node) {
      if (!node.hypotheses || !node.hypotheses.length) return '';
      return '<div class="pn-hyps">' + node.hypotheses.map(function (h) {
        return '<span class="pn-chip pn-hyp">' + U.escapeHtml(h) + '</span>';
      }).join('') + '</div>';
    }

    function nodeRow(n, prefix, keyword) {
      var st = MG.typeStyle(n.type);
      /* 英文模式：描述优先英文摘要/陈述，名字走 label_en（缺了回落中文）
         ⚠️ 用 `plainMath`（保留可读公式）而不是 `plain`（公式→空格）——
            否则这一行会出现「设 是偏序集， 。」这种空句。 */
      var desc = MG.isEn
        ? (U.plainMath(n.abstract_en) || U.plainMath(n.statement_en) || U.plainMath(n.notes_en) ||
           U.plainMath(n.statement) || U.plainMath(n.notes) || U.plain(n.title))
        : (U.plainMath(n.statement) || U.plainMath(n.notes) || U.plain(n.title));
      return '<div class="pn-link" data-kind="node" data-id="' + n.id + '">' +
        '<span class="dot" style="background:' + st.color + '"></span>' +
        (keyword ? '<span class="kw">' + U.escapeHtml(keyword) + '</span>' : '') +
        '<span><span class="nm">' + U.escapeHtml(MG.labelOf(n)) + '</span>' +
        '<div class="ds">' + U.escapeHtml(desc===n.label ? '' : U.truncate(desc, 56)) + '</div></span>' +
        '</div>';
    }

    function edgeRow(e, keyword) {
      var name = MG.edgeName(e.kind);
      var arrow = e.kind === 'implication' ? '→'
        : e.kind === 'equivalence' ? '⟺'
          : e.kind === 'analogy' ? '～' : '·';
      var head = edgeHead(e, 40);
      var snippet = '';
      if (e.proof) snippet = U.plain(e.proof);
      else if (e.proofs && e.proofs.length) snippet = e.proofs.map(function (p) { return p.label; }).join(' / ');
      else if (e.note) snippet = U.plain(e.note);
      return '<div class="pn-link" data-kind="edge" data-id="' + e.id + '">' +
        '<span class="dot" style="background:' + edgeDot(e) + '"></span>' +
        (keyword ? '<span class="kw">' + U.escapeHtml(keyword) + '</span>' : '') +
        '<span><span class="nm">' + U.titleHtml(head) + '</span>' +
        '<div class="ds">' + arrow + ' ' + U.escapeHtml(name) +
        (snippet ? ' · ' + U.escapeHtml(U.truncate(snippet, 48)) : '') + '</div></span>' +
        '</div>';
    }

    /* 边的强调色（面板圆点 / 顶部徽章共用）：
       - definition 用蓝；
       - **derived（`layer:false` 的回望推论）用主题里的粉** —— 画布上就是粉边，
         面板里不能退回墨黑，否则「同一张图、两个颜色」；
       - 其余（普通 implication / equivalence / analogy）保持墨色。
       ⚠️ 判据只调 `MG.graphUtil.isDerived`（单一真源），别在这里抄 `layer === false`。 */
    function edgeAccent(e) {
      if (e.kind === 'definition') return '#2A5BD7';
      if (MG.graphUtil && MG.graphUtil.isDerived && MG.graphUtil.isDerived(e)) {
        return (MG.config.derivedEdge && MG.config.derivedEdge.color) || '#E0446B';
      }
      return '#1C1C1E';
    }

    function edgeDot(e) {
      if (e.kind === 'definition') return 'rgba(60,112,245,0.75)';
      if (MG.graphUtil && MG.graphUtil.isDerived && MG.graphUtil.isDerived(e)) {
        return (MG.config.derivedEdge && MG.config.derivedEdge.color) || '#E0446B';
      }
      if (e.kind === 'equivalence') return '#1C1C1E';
      return '#1C1C1E';
    }

    /* 边的标题：中文模式 `e.title` 优先；英文模式**不能**用 `e.title`（只有中文），
       优先 `title_en`（内容侧将来可给），否则拼端点英文名（`shortLabel` → `MG.labelOf`）。 */
    function edgeHead(e, n) {
      var en = e.title_en == null ? '' : String(e.title_en).trim();
      /* 英文顺序：title_en → 端点英文名 → （仅兜底）中文 e.title。
         shortLabel 取的是端点 label_en/title_en，正常一定有值，所以第三条实际到不了；
         留着只是防御「端点标签缺失」的畸形数据，绝不让中文标题抢在英文名前面。 */
      if (MG.isEn) return en || shortLabel(e, n) || e.title;
      return e.title || en || shortLabel(e, n);
    }

    function shortLabel(e, n) {
      var g = view.graph;
      if (e.kind === 'analogy') {
        return U.truncate(lbl(g, e.a) + ' ～ ' + lbl(g, e.b), n);
      }
      if (e.kind === 'equivalence') {
        return U.truncate(lbl(g, e.a) + ' ⟺ ' + lbl(g, e.b), n);
      }
      if (e.kind === 'definition') {
        return U.truncate('「' + lbl(g, e.definition) + '」→ ' + lbl(g, e.usedBy), n);
      }
      var s = e.sources.map(function (id) { return lbl(g, id); }).join(' + ');
      return U.truncate(s + ' → ' + lbl(g, e.target), n);
    }

    function lbl(g, id) { var n = g.byId[id]; return n ? MG.labelOf(n) : id; }

    function section(title, html) {
      return '<div class="pn-sec"><h4>' + U.escapeHtml(title) + '</h4>' + html + '</div>';
    }

    /* --------------------------------------------- ENG-026 英文正文的回退规则
       ⚠️ `MG.isEn` 是整页重载时定下的**静态值**（i18n 初始化），这里不做热切换。
       pickText：英文模式优先 `*_en`；没有英文时回落中文，并用 fallback 标记让
       调用方**显式**告诉读者「这是缺翻译，不是界面没切过去」。中文模式行为不变。 */
    function pickText(obj, zhKey, enKey) {
      if (!MG.isEn) return { text: obj[zhKey] || '', fallback: false };
      var en = (obj[enKey] == null ? '' : String(obj[enKey])).trim();
      if (en) return { text: en, fallback: false };
      var zh = (obj[zhKey] == null ? '' : String(obj[zhKey])).trim();
      return { text: zh, fallback: !!zh };
    }
    function missingNote() {
      return MG.isEn
        ? '<div class="pn-note pn-fallback">English translation not available; showing the Chinese original.</div>'
        : '';
    }
    function proofOnlyZhNote() {
      return MG.isEn
        ? '<div class="pn-note pn-fallback">Proof text is currently only available in Chinese.</div>'
        : '';
    }

    /* --------------------------------------------- ENG-027 边 note 的英文
       `window.MG.i18nEdgeNotes` 由翻译侧旁挂生成：{ edgeId: { note: { en, status, basedOn } } }。
       文件可能还不存在（翻译侧后补）：页面加载与构建都不报错，只回落中文。
       缺条目或缺 `en` 时回落中文并显式提示；stale 用 MG.enFieldStatus 判（与
       statement_en 同一口径：内容版本或中文底稿指纹变了就过期）。 */
    function pickEdgeNote(e) {
      var zh = e.note == null ? '' : String(e.note);
      var out = { zh: zh, en: '', useEn: false, fallback: false, stale: false };
      if (!MG.isEn || !zh) return out;
      var rec = MG.i18nEdgeNotes && MG.i18nEdgeNotes[e.id];
      var note = rec && rec.note;
      var en = note && note.en != null ? String(note.en).trim() : '';
      if (!en) { out.fallback = true; return out; }
      out.en = en;
      out.useEn = true;
      if (MG.enFieldStatus) {
        try { out.stale = MG.enFieldStatus(note, zh) === 'stale'; } catch (err) {}
      }
      return out;
    }
    function edgeNoteNotice(r) {
      if (r.fallback) {
        return '<div class="pn-note pn-fallback">English translation of this note is not available; showing the Chinese original.</div>';
      }
      if (r.stale) {
        return '<div class="pn-note pn-fallback">English translation of this note may be out of date (the Chinese original changed).</div>';
      }
      return '';
    }

    function listOrNone(rows, emptyText) {
      if (!rows.length) return '<div class="pn-none">' + U.escapeHtml(emptyText) + '</div>';
      return '<div class="pn-list">' + rows.join('') + '</div>';
    }

    /* -------------------------------------------------------- 节点面板 */
    function renderNode(n) {
      if (!n) { hide(); return; }
      var g = view.graph;
      var html = '';
      html += kindBadge(n.type);
      /* ⭐ T2.4：英文模式下面板大标题走 title_en（缺了回落 label_en → 中文 title）
         ⭐ 2026-10-27：中文模式下，有英文名的节点在标题后补一个括号（用户要求：
            「点进去标题后加一个括号，里面写对应的英文名称」）。英文名来自
            title_en，缺了就用 label_en；两个都没有就不加括号。 */
      var _h1 = MG.isEn ? MG.titleOf(n) : n.title;
      if (!MG.isEn) {
        var _en = n.title_en || n.label_en;
        if (_en) _h1 += '（' + _en + '）';
      }
      html += '<h1 class="pn-h1">' + U.titleHtml(_h1) + '</h1>';
      html += '<div class="pn-h2">' + U.escapeHtml(n.id) + '</div>';
      /* 依赖深度：由连线现算（见 core/layers.js），不写在内容里 */
      if (typeof n.layer === 'number') {
        var pre = [], post = [];
        g.edges.forEach(function (e) {
          if (e.kind === 'implication') {
            if (e.target === n.id) pre.push(e); else if (e.sources.indexOf(n.id) >= 0) post.push(e);
          } else if (e.kind === 'definition') {
            if (e.usedBy === n.id) pre.push(e); else if (e.definition === n.id) post.push(e);
          }
        });
        html += '<div class="pn-h2">' +
          U.escapeHtml(tf('第 {n} 层 · 上游 {k} 个 · 下游 {m} 个',
            { n: n.layer + 1, k: pre.length, m: post.length })) + '</div>';
      }
      /* 「只看这个子图」的入口。真正的开关状态在图例里（不另开窗口）。 */
      html += '<div class="pn-btns">' +
        '<button class="pn-btn" data-sub="deps" title="' + U.escapeHtml(tf('显示所属主题或前置概念')) + '">' + U.escapeHtml(tf('只看上游')) + '</button>' +
        '<button class="pn-btn" data-sub="users" title="' + U.escapeHtml(tf('显示子概念或后续概念')) + '">' + U.escapeHtml(tf('只看下游')) + '</button>' +
        '<button class="pn-btn" data-sub="both" title="' + U.escapeHtml(tf('两个方向都要')) + '">' + U.escapeHtml(tf('看它周围')) + '</button>' +
        '</div>';
      html += regionChips(n);
      html += hypothesisChips(n);

      /* 「引用此节点」（T1.4）与「独立页面」（T1.5）。内容以 CC BY 4.0 授权，
         标 id + 版本是**请求** —— 「引用」按钮把这个请求变成一次点击
         （引文 = 节点 id + 内容版本 + 概念页地址）；「独立页面」是**普通链接**，
         指向构建期为每个节点产出的 `nodes/<id>.html` 单页版 ——
         方便复制地址、新标签页打开、浏览器翻译。
         ⚠️ panel 不碰剪贴板、也不知道站点地址：由 app 注入 onCite / pageHref；
            没注入就整块不出现（导出器复用面板时不会画出半个按钮）。 */
      var pageHref = hooks && hooks.pageHref ? hooks.pageHref(n.id) : '';
      if ((hooks && hooks.onCite) || pageHref) {
        html += '<div class="pn-cite-row">';
        if (pageHref) {
          html += '<a class="pn-btn pn-open" href="' + U.escapeHtml(pageHref) + '"' +
            ' target="_blank" rel="noopener"' +
            ' title="' + U.escapeHtml(tf('在新标签页打开这个概念页（普通网页，便于复制地址与浏览器翻译）')) + '">' +
            U.escapeHtml(tf('独立页面 ↗')) + '</a>';
        }
        if (hooks && hooks.onCite) {
          html += '<button class="pn-btn pn-cite" data-cite="' + U.escapeHtml(n.id) + '"' +
            ' title="' + U.escapeHtml(tf('复制引文（节点 id + 内容版本 + 概念页链接）')) + '">' +
            U.escapeHtml(tf('引用此节点')) + '</button>';
        }
        html += '</div>';
      }

      /* 已读标记 + **上游节点的已读情况**。
         ⚠️ 这里的说法改过一次（2026-10-16）：原来是「还差 N 条前置 / 前置都读过了」，
            读起来像「学完这些才能读、读完了就可以开始」—— 但那不成立：
              · 合起来的关系 = 推出的前提 + 陈述里引用的定义，既不是理解本陈述的
                必要条件，也不是能推出结论的充分条件（定义引用只是「用到了它」）；
              · 不同证明路线的来源被并在一起（紧 ⇒ 列紧 与 列紧 ⇒ 紧 互为来源）；
              · 「紧 ⇒ 完备」「列紧 ⇒ 完备」也不意味着学「完备」得先把两条都学完。
            ⇒ 只说**已读情况**：这几项还没标已读。⛔ 不宣称「可以开始学了」，
              也不据此推荐下一步（图里本来就没有那个入口）。
         判据与数据一字未动：还是 `hooks.missingPrereqs`（readstate.js）。 */
      if (hooks && hooks.onToggleRead) {
        var isRead = hooks.isRead ? !!hooks.isRead(n.id) : false;
        var tip = '';
        if (!isRead) {
          var miss = hooks.missingPrereqs ? hooks.missingPrereqs(n.id) : [];
          var why = tf('上游节点包括所属主题和直接前置概念。');
          if (!miss.length) {
            tip = '<span class="pn-read-tip ok" title="' + U.escapeHtml(why) + '">' +
              U.escapeHtml(tf('已标记全部上游节点')) + '</span>';
          } else {
            var names = miss.slice(0, 4).map(function (id) {
              var m = g.byId[id];
              return m ? U.escapeHtml(MG.labelOf(m)) : U.escapeHtml(id);
            }).join('、');
            tip = '<span class="pn-read-tip" title="' + U.escapeHtml(why) + '">' +
              U.escapeHtml(tf('上游节点中还有 {n} 项未标记已读：{名}',
                { n: miss.length, 名: names + (miss.length > 4 ? ' …' : '') })) +
              '</span>';
          }
        }
        /* ⚠️ 保存失败时如实说一句（无痕模式 / 受限的 file://）：以前是静默的，
           用户点了「标记已读」却不知道这次标记根本没留下。 */
        var warn = (hooks.readSaveOk && !hooks.readSaveOk())
          ? '<span class="pn-read-warn" title="' +
            U.escapeHtml(tf('浏览器不允许本地存储（无痕模式 / 受限的 file://）—— 这次标记只在本页有效')) +
            '">' + U.escapeHtml(tf('⚠ 没能保存')) + '</span>'
          : '';
        html += '<div class="pn-read">' +
          '<button class="pn-btn pn-read-btn' + (isRead ? ' on' : '') +
          '" data-read="' + U.escapeHtml(n.id) + '">' +
          U.escapeHtml(tf(isRead ? '✓ 已读 · 点一下取消' : '✓ 标记已读')) + '</button>' + tip + warn + '</div>';
      }

      /* 证明完成度徽章（T13/I5）：引用前的第一道筛子。
         ⚠️ 缺省不画 —— 大部分节点是 complete，不刷屏。 */
      if (n.status) {
        var stChip = n.status === 'skeleton' ? tf('骨架 · 只看陈述与思路，当不得完整证明')
          : n.status === 'external-input' ? tf('依赖本图外部的定理')
            : tf('完整');
        html += '<div class="pn-status pn-status-' + U.escapeHtml(n.status) + '">' +
          U.escapeHtml('⚠ ' + stChip) + '</div>';
      }
      /* ENG-026：英文模式优先 *_en；缺英文时回落中文并显式标注（不再静默混排）。 */
      var st = pickText(n, 'statement', 'statement_en');
      if (st.text) html += section(tf('陈述'),
        (st.fallback ? missingNote() : '') + '<div class="pn-body">' + U.md(st.text) + '</div>');
      var nt = pickText(n, 'notes', 'notes_en');
      if (nt.text) html += section(tf('说明 / 备注'),
        (nt.fallback ? missingNote() : '') + '<div class="pn-body">' + U.md(nt.text) + '</div>');
      if (n.refs && n.refs.length) {
        html += section(tf('参考'), '<div class="pn-body"><ul>' + n.refs.map(function (r) {
          return '<li>' + U.escapeHtml(r) + '</li>';
        }).join('') + '</ul></div>');
      }


      /* 私人批注（T17/I9）：只在你自己写了的时候出现。
         数据源是本地文件 `src/data/local/annotations.js`（**不进 git、不进构建产物**）。
         ⛔ 不要把它写进 n.notes —— 那是公共内容，会被发布。 */
      var myNote = (MG.localNotes && MG.localNotes[n.id]) || '';
      if (myNote) {
        html += section('📝 ' + tf('我的批注'),
          '<div class="pn-body pn-note-local">' + U.md(String(myNote)) + '</div>');
      }

      var data = MG.local.get(n.id);
      if (data.card) html += '<a class="pn-btn" target="_blank" rel="noopener" href="'+U.escapeHtml(data.card)+'">'+tf('打开本地概念卡片 ↗')+'</a>';
      for (var key of Object.keys(MG.local.titles)) {
        var others = data[key];
        if (!others.length) continue;
        if(key==='references'||key==='mentionedBy'){
          var chips=others.map(function(id){
            return '<a class="pn-btn" data-xlink="'+id+'" href="#n='+id+'">'+U.escapeHtml(lbl(g,id))+'</a>';
          }).join('');
          html+=section(tf(MG.local.titles[key])+'（'+others.length+'）','<div class="relation-list">'+chips+'</div>');
          continue;
        }
        html += section(tf(MG.local.titles[key])+'（'+others.length+'）',others.map(function(id) {
          return nodeRow(g.byId[id], '', '');
        }).join(''));
      }
      bodyEl.innerHTML = html;
      MG.local.attachFigures(bodyEl, data);
      /* 正文里出现的概念名 → 可点（跳过当前节点自己）。
         ⚠️ 必须在 innerHTML 之后做：linkify 是**对渲染好的 DOM 做后处理**。 */
      if (hooks.linkify) hooks.linkify(bodyEl, n.id);
      MG.local.attachNote(bodyEl, data);
    }

    /* -------------------------------------------------------- 连线面板 */
    function renderEdge(e) {
      if (!e) { hide(); return; }
      var g = view.graph;
      var name = MG.edgeName(e.kind);
      var color = edgeAccent(e);   // definition 蓝 / derived 粉 / 其余墨色
      var html = '';

      html += '<span class="pn-kind" style="background:' + color + '">' +
        '<span class="dot"></span>' + U.escapeHtml(name) + '</span>';
      html += '<h1 class="pn-h1">' + U.titleHtml(edgeHead(e, 120)) + '</h1>';
      html += '<div class="pn-h2">' + U.escapeHtml(e.id) + '</div>';

      /* 推导图式 */
      var gph = '';
      if (e.kind === 'implication') {
        gph = e.sources.map(function (id) {
          return '<span class="pn-link" data-kind="node" data-id="' + id + '" style="display:inline-flex;padding:0"><b>' +
            U.escapeHtml(lbl(g, id)) + '</b></span>';
        }).join('<span class="arrow">+</span>') +
          '<span class="arrow">→</span>' +
          '<span class="pn-link" data-kind="node" data-id="' + e.target + '" style="display:inline-flex;padding:0"><b>' +
          U.escapeHtml(lbl(g, e.target)) + '</b></span>';
      } else if (e.kind === 'equivalence' || e.kind === 'analogy') {
        gph = '<span class="pn-link" data-kind="node" data-id="' + e.a + '" style="display:inline-flex;padding:0"><b>' +
          U.escapeHtml(lbl(g, e.a)) + '</b></span>' +
          '<span class="arrow">' + (e.kind === 'analogy' ? '～' : '⟺') + '</span>' +
          '<span class="pn-link" data-kind="node" data-id="' + e.b + '" style="display:inline-flex;padding:0"><b>' +
          U.escapeHtml(lbl(g, e.b)) + '</b></span>';
      } else {
        gph = '「<b>' + U.escapeHtml(lbl(g, e.definition)) + '</b>」 ' + U.escapeHtml(tf('包含')) + ' ' +
          '<span class="pn-link" data-kind="node" data-id="' + e.usedBy + '" style="display:inline-flex;padding:0"><b>' +
          U.escapeHtml(lbl(g, e.usedBy)) + '</b></span> ' + U.escapeHtml('');
      }
      html += '<div class="pn-arith">' + gph + '</div>';

      /* 过程：等价线会把「被它遮住的同向箭头」的证明也一并列出来；
         ⭐ 2026-11-03（T15）**implication 也支持 proofs[]**（一种结论多种证法）：
         多个证法按 label 列成步骤，第一个展开、其余收进 <details>（不刷屏）。 */
      var steps = [];
      if (e.kind === 'equivalence') {
        (e.proofs || []).forEach(function (p) {
          steps.push({ label: p.label || '', text: p.text || '' });
        });
        if (MG.config.hideParallelImplications) {
          view.graph.edges.forEach(function (o) {
            if (o.kind !== 'implication' || o.sources.length !== 1) return;
            var s = o.sources[0];
            if ((s === e.a && o.target === e.b) || (s === e.b && o.target === e.a)) {
              steps.push({ label: o.title || (lbl(g, s) + ' ⇒ ' + lbl(g, o.target)), text: o.proof || '', tag: tf('箭头') });
            }
          });
        }
      }

      if (steps.length) {
        html += section(tf('为什么等价'), proofOnlyZhNote() + steps.map(function (p, i) {
          return '<div class="pn-step">' +
            '<div class="pn-step-title"><span class="badge">' + (p.tag || (i + 1)) + '</span>' +
            U.titleHtml(p.label || '') + '</div>' +
            '<div class="pn-body">' + U.md(p.text || '') + '</div></div>';
        }).join(''));
      } else if (e.kind === 'implication' && e.proofs && e.proofs.length > 1) {
        /* 多证法：第一个展开，其余折叠（用原生 <details>，零脚本） */
        html += section(tf('推导过程 · {n} 种证法', { n: e.proofs.length }),
          proofOnlyZhNote() + e.proofs.map(function (p, i) {
            var body = '<div class="pn-body">' + U.md(p.text || '') + '</div>';
            var head = U.titleHtml(p.label || tf('证法 {n}', { n: i + 1 }));
            return i === 0 ? '<div class="pn-step">' + head + body + '</div>'
              : '<details class="pn-step"><summary>' + head + '</summary>' + body + '</details>';
          }).join(''));
      } else if (e.proof) {
        html += section(tf(e.kind === 'implication' ? '推导过程' : '说明'),
          proofOnlyZhNote() + '<div class="pn-body">' + U.md(e.proof) + '</div>');
      } else if (e.kind === 'implication' || e.kind === 'analogy') {
        html += section(tf('说明'),'<div class="pn-body">'+U.escapeHtml(e.note)+'</div>');
      } else if (e.kind === 'definition') {
        var d = g.byId[e.definition];
        /* ENG-027：说明就是边自己的 note，英文模式下同样优先译文。 */
        if (e.note) {
          var dn = pickEdgeNote(e);
          html += section(tf('说明'), edgeNoteNotice(dn) +
            '<div class="pn-body">' + U.md(dn.useEn ? dn.en : dn.zh) + '</div>');
        } else {
          html += section(tf('说明'), '<div class="pn-body">' +
            U.md(tf('该结论的陈述中使用了定义「{名}」。', { 名: lbl(g, e.definition) })) + '</div>');
        }
        if (d) {
          /* ENG-026：主题笔记同样优先英文；缺英文时标注「显示的是中文原文」。 */
          var ds = pickText(d, 'statement', 'statement_en');
          if (ds.text) {
            html += section(tf('主题笔记 · {名}', { 名: MG.labelOf(d) }),
              (ds.fallback ? missingNote() : '') + '<div class="pn-body">' + U.md(ds.text) + '</div>');
          }
        }
      }

      if (e.note && (e.proofs || e.proof)) {
        var nb = pickEdgeNote(e);
        html += edgeNoteNotice(nb) + '<div class="pn-note">' + U.md(nb.useEn ? nb.en : nb.zh) + '</div>';
      }

      bodyEl.innerHTML = html;
      /* 边的证明里也会提到概念 —— 一样给链接（没有「自己」要跳过） */
      if (hooks.linkify) hooks.linkify(bodyEl, null);
    }

    /* ----------------------------------------------------------- 事件 */
    bodyEl.addEventListener('click', function (ev) {
      /* 正文里点的概念名：跳到那个节点。
         ⛔ 必须 preventDefault：这些 <a> 的 href 是 "#"，不拦会把地址栏的 hash
            冲成空的 —— 而 hash 就是星图的深链（#n= / #e= / #v=）。 */
      var xa = ev.target.closest ? ev.target.closest('[data-xlink]') : null;
      if (xa) {
        ev.preventDefault();
        hooks.onGoto && hooks.onGoto({ type: 'node', id: xa.getAttribute('data-xlink') });
        return;
      }
      /* ⚠️ 「只看子图」按钮要排在 [data-kind][data-id] 之前判：
         按钮将来若被塞进 pn-link 里，就会被当成跳转。 */
      var citeBtn = ev.target.closest ? ev.target.closest('[data-cite]') : null;
      if (citeBtn) {
        hooks.onCite && hooks.onCite(citeBtn.getAttribute('data-cite'), citeBtn);
        return;
      }
      var readBtn = ev.target.closest ? ev.target.closest('[data-read]') : null;
      if (readBtn) {
        hooks.onToggleRead && hooks.onToggleRead(readBtn.getAttribute('data-read'));
        return;
      }
      var subBtn = ev.target.closest ? ev.target.closest('[data-sub]') : null;
      if (subBtn) {
        if (current && current.type === 'node') {
          hooks.onSubgraph && hooks.onSubgraph(current.id, subBtn.getAttribute('data-sub'));
        }
        return;
      }
      var sector = ev.target.closest && ev.target.closest('[data-sector]');
      if (sector) {
        hooks.onSector(sector.getAttribute('data-sector'));
        return;
      }
      var cchip = ev.target.closest ? ev.target.closest('[data-cluster]') : null;
      if (cchip) {
        hooks.onCluster && hooks.onCluster(cchip.getAttribute('data-cluster'));
        return;
      }
      var chip = ev.target.closest ? ev.target.closest('[data-region]') : null;
      if (chip) {
        hooks.onRegion && hooks.onRegion(chip.getAttribute('data-region'));
        return;
      }
      var row = ev.target.closest ? ev.target.closest('[data-kind][data-id]') : null;
      if (!row) return;
      var kind = row.getAttribute('data-kind');
      var id = row.getAttribute('data-id');
      if (kind === 'node') hooks.onGoto && hooks.onGoto({ type: 'node', id: id });
      else hooks.onGoto && hooks.onGoto({ type: 'edge', id: id });
    });

    closeBtn.addEventListener('click', hide);

    return {
      show: show,
      hide: hide,
      get current() { return current; }
    };
  }

  MG.createPanel = createPanel;
})(typeof window !== 'undefined' ? window : globalThis);

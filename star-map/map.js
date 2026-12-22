/* 本地数据适配器。内容只来自「概念数据.js」。 */
(function (MG, data) {
  'use strict';
  const {topics,paths,links=[],details={}} = data;
  const nodes=[], edges=[], byId=new Map(), byName=new Map();
  MG.aliases={nodes:[],singleChar:['力','功','点','圆','球','角','零','幂','弧','商','群','环','域'],linkStop:['点数','能力','领域','循环']};
  MG.packs=[{name:'本地概念',nodes,edges}];
  MG.local={
    titles:{parents:'所属主题',children:'包含概念',before:'直接前置',after:'直接后续',references:'涉及概念',mentionedBy:'引用此概念'},
    get:id=>byId.get(id),
    find:name=>byName.get(name)
  };
  // 由名称生成固定标识。重新排列数据不会移动已读标记和书签。
  function key(s) {
    let k=5381;
    for(const c of s) k=(Math.imul(k,33)^c.codePointAt(0))>>>0;
    return k.toString(36);
  }
  function add(name,topic=false) {
    if(byName.has(name))return byName.get(name);
    const info=details[name]||{};
    const type=info.type || (topic?'topic':/定理|准则|法则/.test(name)?'theorem':'definition');
    const id=info.id || 'local.'+key(name);
    if(!/^[a-zA-Z0-9_.-]+$/.test(id)||byId.has(id))throw Error('请在 details 中为 '+name+' 指定唯一的英文 id');
    const n={id,type,label:name,title:info.title||name,statement:info.statement||'',notes:info.note||'',
      parents:[],children:[],before:[],after:[],references:[],mentionedBy:[],tags:info.tags||[]};
    n.figures=(info.figures||[]).map(file=>{
      const caption=data.figures?.[file];
      if(!/^[\p{L}\d_-]+\.(?:svg|png)$/u.test(file)||!caption?.trim())
        throw Error('无效的本地配图「'+name+'」'+file);
      return {file,caption};
    });
    if(info.card && !/^(?:[a-z]+:|[/\\])/i.test(info.card.trim())) n.card=new URL(info.card,location.href).href;
    const englishName=info.en || data.englishNames?.[name];
    if(englishName) n.label_en=englishName;
    byName.set(name,n);byId.set(id,n);nodes.push(n);
    const aka=[...(info.aliases||[]),name.normalize('NFKC').replace('σ','sigma').replace('ε','epsilon').replace('δ','delta').replaceAll('–','-')];
    MG.aliases.nodes.push({id,aka});
    return n;
  }
  function join(a,b,group=false) {
    if(a===b)return;
    const next=group?a.children:a.after;
    if(next.includes(b.id))return;
    next.push(b.id); (group?b.parents:b.before).push(a.id);
    const edge=group?{kind:'definition',definition:a.id,usedBy:b.id,layer:false} : {kind:'implication',sources:[a.id],target:b.id};
    edge.id=(group?'group.':'path.')+a.id+'.'+b.id;
    edge.title=a.label+(group?' · ':' → ')+b.label;
    edge.note=group?'「'+b.label+'」属于「'+a.label+'」这一主题。':'学习「'+b.label+'」之前，先了解「'+a.label+'」。';
    edges.push(edge);
  }
  for(const name of Object.keys(topics))add(name,true);
  for(const [name,members] of Object.entries(topics)){
    for(const member of members)join(byName.get(name),add(member),true);
  }
  for(const members of Object.values(data.measureGroups)){
    for(const name of members)add(name);
  }
  for(const row of [...paths,...links]){
    const list=row.map(name=>{
      if(!byName.has(name))throw Error('学习路径中的「'+name+'」没有对应节点');
      return byName.get(name);
    });
    list.slice(1).forEach((b,i)=>join(list[i],b));
  }
  // 复用侧栏的最长匹配规则。引用是弱连接，不改变原来的学习顺序。
  const terms=MG.createXLink({nodes,edges,byId:Object.fromEntries(byId)},MG.aliases);
  const pairs=new Set(edges.map(e=>[e.definition||e.sources[0],e.usedBy||e.target].sort().join('|')));
  function cite(n,target){
    if(!target)throw Error('缺少「'+n.label+'」引用的节点');
    if(n===target||n.references.includes(target.id))return;
    n.references.push(target.id);
    target.mentionedBy.push(n.id);
    const pair=[n.id,target.id].sort().join('|');
    if(pairs.has(pair))return;
    pairs.add(pair);
    edges.push({kind:'analogy',a:n.id,b:target.id,id:'ref.'+n.id+'.'+target.id,
      title:n.label+' · '+target.label,note:'「'+n.label+'」的陈述、说明或公式涉及「'+target.label+'」。'});
  }
  // 识别常见公式记号，不改写 KaTeX 输出。
  const notation={
    sum:'求和',prod:'乘积',sqrt:'平方根',sin:'正弦函数',cos:'余弦函数',exp:'自然指数函数',
    log:'对数函数',lim:'极限',liminf:'下极限',limsup:'上极限',sup:'上确界',inf:'下确界',
    max:'取最大值',min:'取最小值',top:'转置',nabla:'梯度',partial:'偏导数',circ:'复合函数',
    int:'积分',iint:'二重积分',iiint:'三重积分',infty:'无穷大',varnothing:'空集',
    subseteq:'子集',setminus:'差集',cup:'并集',cap:'交集',bigcup:'并集',bigcap:'交集',
    in:'元素',notin:'元素',forall:'全称量词',exists:'存在量词',iff:'充要条件',
    Rightarrow:'蕴含',land:'合取',lor:'析取',neg:'否定',ll:'绝对连续测度',
    Delta:'增量',approx:'近似值',uparrow:'递增收敛',mapsto:'映射',
    le:'不等式',ge:'不等式',lt:'不等式',gt:'不等式',ne:'不等',sim:'等价关系',
    leq:'不等式',geq:'不等式',neq:'不等',emptyset:'空集',lVert:'范数',
    lvert:'绝对值',subset:'子集',supseteq:'子集',implies:'蕴含',Leftrightarrow:'充要条件'
  };
  const numberSets={R:'实数',Q:'有理数',N:'自然数',Z:'整数',E:'期望',P:'概率'};
  const symbols={sum:'求和符号',prod:'乘积符号',int:'积分符号',iint:'积分符号',iiint:'积分符号'};
  for(const n of nodes){
    const content=[n.title,n.statement,n.notes,...n.figures.map(f=>f.caption)].join('\n');
    const plain=content.replace(/\$\$[\s\S]*?\$\$|\$[^$\n]*\$/g,' ').replace(/\*\*/g,'');
    for(const hit of terms.scan(plain,n.id,true))cite(n,byId.get(hit.id));
    for(const label of data.references?.[n.label]||[]){
      if(!byName.has(label))throw Error('「'+n.label+'」引用的「'+label+'」没有对应节点');
      cite(n,byName.get(label));
    }
    for(const [tex] of content.matchAll(/\$\$[\s\S]*?\$\$|\$[^$\n]*\$/g)){
      // 公式里的中文术语也需建边；显示仍由 KaTeX 负责。
      for(const [text] of tex.matchAll(/[\p{Script=Han}]+/gu)){
        for(const hit of terms.scan(text,n.id,true))cite(n,byId.get(hit.id));
      }
      for(const [,command] of tex.matchAll(/\\([a-zA-Z]+)/g)){
        if(command==='circ'&&tex.includes('^\\circ')){cite(n,byName.get('度'));continue}
        if(Object.hasOwn(notation,command))cite(n,byName.get(notation[command]));
        if(Object.hasOwn(symbols,command))cite(n,byName.get(symbols[command]));
      }
      if(tex.includes('\\|'))cite(n,byName.get('范数'));
      // 单竖线表示绝对值，双竖线表示范数。先去掉范数符号，兼容同式出现。
      if(/\|[^|]+\|/.test(tex.replaceAll('\\|','')))cite(n,byName.get('绝对值'));
      // 排除唯一存在量词 \exists! 和排版用的负间距 \!。
      if(tex.replace(/\\(?:exists)?!/g,'').includes('!'))cite(n,byName.get('阶乘'));
      if(tex.includes('\\exists!'))cite(n,byName.get('唯一存在'));
      if(tex.includes('\\sqrt'))cite(n,byName.get('算术平方根'));
      for(const [,letter] of tex.matchAll(/\\mathbb\b\s*\{?\s*([RQNZEP])/g))
        cite(n,byName.get(numberSets[letter]));
      if(/[<>]/.test(tex))cite(n,byName.get('不等式'));
      if(tex.includes('=')){cite(n,byName.get('等式'));cite(n,byName.get('等号'))}
      if(/\^(?:2(?!\d)|\{\s*2\s*\})/.test(tex))cite(n,byName.get('平方'));
      if(/\\[dt]?frac(?![a-zA-Z])|\//.test(tex))cite(n,byName.get('除法'));
      if(tex.includes('\\varepsilon')&&tex.includes('\\delta'))cite(n,byName.get('ε-δ 语言'));
      if(/\\mathbf(?![a-zA-Z])\s*\{?\s*1/.test(tex))cite(n,byName.get('指示函数'));
      if(/\\mathbb\b\s*(?:R|\{\s*R\s*\})\s*\^/.test(tex))cite(n,byName.get('欧氏空间'));
    }
  }
  const T=MG.theme;
  T.typeOrder.unshift('topic');
  T.nodeTypes.topic={name:'主题',nameEn:'Topic',color:'#7359cb',short:'主题'};
  Object.assign(T.nodeTypes.definition,{name:'概念',nameEn:'Concept',short:'概念'});
  Object.assign(T.edgeNames,{definition:'主题归属',implication:'前置关系',analogy:'正文引用'});
  Object.assign(T.edgeNamesEn,{definition:'Membership',implication:'Prerequisite',analogy:'Reference'});
  const C=MG.config;
  C.layout.localVersion=6;
  C.camera.startZoom=1.55;
  C.camera.fitPadding=innerWidth<=820?36:98;
  C.background.fogGlowLight=.135;
  C.node.baseRadius=6;
  MG.i18n={nodes:Object.fromEntries(nodes.filter(n=>n.label_en).map(n=>[n.id,{label_en:n.label_en,title_en:n.label_en}]))};




  if(MG.uiEn)Object.assign(MG.uiEn.strings,{
    '拖动画布平移，滚轮缩放。按 / 搜索，按 0 查看全图，按 Esc 关闭详情。':'Drag to pan, scroll to zoom. Press / to search, 0 to fit, and Esc to close.',
    '蓝线表示主题归属，灰色虚线表示正文引用，点「探索」以紫色突出显示。':'Blue lines group topics. Explore highlights references in purple.',
    '分层 · 共 1 层（{k}/{m}）':'Layers · 1 layer ({k}/{m})',
    '只显示前 {n} 层：':'First {n} layers only: ',
    '跳过前三层':'Skip the first three layers',
    '点色块 = 显示 / 隐藏 · 点名字 = 跳过去看':'Click a swatch to toggle visibility or a name to navigate',
    '探索模式：提亮正文引用并提前显示名称':'Highlight references and show names at overview zoom',
    '全部连线：聚焦时也保留其他关系的连线':'Keep background links visible when focused',
    '主题归属':'Membership','前置关系 →':'Prerequisite →','归属线':'Topics','全部概念':'All concepts','正文引用':'Reference','涉及概念':'Concepts used','引用此概念':'Mentioned by','所属主题':'Topics','包含概念':'Concepts',
    '点「探索」突出显示':'Highlight with Explore','直接前置':'Prerequisites','直接后续':'Next concepts','只看上游':'Upstream','只看下游':'Downstream',
    '第 {n} 层 · 上游 {k} 个 · 下游 {m} 个':'Layer {n} · {k} upstream · {m} downstream',
    '搜索节点：定理 / 定义 / 关键词…':'Search topics, concepts, keywords…',
    '已标记全部上游节点':'All upstream nodes read','上游节点中还有 {n} 项未标记已读：{名}':'Unread upstream ({n}): {名}',
    '打开本地概念卡片 ↗':'Local card ↗','显示 / 隐藏「主题归属」蓝线':'Show or hide topic links'
  });
  if(location.hash && !location.hash.includes('=')){
    const match=byName.get(decodeURIComponent(location.hash.slice(1)));
    if(match) location.replace('#n='+match.id);
  }
})(window.MG,window.concepts);

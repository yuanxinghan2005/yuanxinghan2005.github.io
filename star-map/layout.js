// 参考 MSC 2020 整理的本地导航，归属不表示学习顺序。每组依次写领域名、颜色、位置和主题。
(function (MG, data) {
  'use strict';
  const subjects=[
    ['logic','逻辑与集合论','Logic and set theory','#596acc',[
      ['数学逻辑','#7386ed',-1330,-610,['数学逻辑']],
      ['集合与映射','#687ac9',-840,-620,['集合论','函数与映射']]
    ]],
    ['arithmetic','算术与数论','Arithmetic and number theory','#8760c6',[
      ['数与运算','#9572db',-350,-880,['数','基本运算']],
      ['整数与同余','#af79ce',80,-1010,['整数']]
    ]],
    ['algebra','代数','Algebra','#c57828',[
      ['方程与多项式','#d1a350',470,-700,['方程','多项式']],
      ['抽象代数','#d9864a',1000,-970,['抽象代数']],
      ['线性代数','#e3a069',1250,-420,['线性代数']]
    ]],
    ['geometry','几何与拓扑','Geometry and topology','#25917d',[
      ['欧氏几何','#4caa8e',1310,140,['欧氏几何']],
      ['曲线与曲面','#64aaa2',1250,710,['曲线与曲面']],
      ['度量与拓扑','#349aa3',820,390,['度量空间','度量与拓扑']]
    ]],
    ['analysis','数学分析','Mathematical analysis','#299ada',[
      ['实数与实函数','#64a5e3',-230,-220,['实数系','实值函数','初等函数']],
      ['极限与连续','#518cd2',-530,310,['极限理论','数列与级数','函数列','连续性']],
      ['微分与近似','#41abd5',350,-80,['微分学','多元微积分','局部近似','泰勒定理']],
      ['积分与变差','#479bc6',310,620,['积分学','变差理论','积分与分割','路径积分']],
      ['泛函分析','#747fd2',-210,890,['函数空间']]
    ]],
    ['measure','测度论','Measure theory','#d75c89',[
      ['测度与可测性','#df719d',-1280,130,['测度论','可测空间','测度空间']],
      ['积分与乘积空间','#bb73a6',-1010,670,['勒贝格积分','可积性','乘积空间']]
    ]],
    ['probability','概率论','Probability theory','#7b983d',[
      ['事件与随机变量','#92ad60',-725,1130,['概率论']]
    ]]
  ];
  MG.sectors=[];
  MG.regions=[];
  MG.clusters=[];
  function groupHead(group){
    const hub=MG.local.find(group);
    if(!hub || !(data.topics[group] || data.measureGroups[group]))throw Error('未登记的主题「'+group+'」');
    return hub;
  }
  for(const [id,name,en,color,fields] of subjects){
    const sector={id,name,en,color,regions:[]};
    MG.sectors.push(sector);
    for(const [title,tint,x,y,groups] of fields){
      const fieldId='field.'+groupHead(groups[0]).id;
      MG.regions.push({id:fieldId,name:title,color:tint,center:{x,y},radius:320});
      sector.regions.push(fieldId);
      for(const group of groups){
        const hub=groupHead(group);
        const members=data.topics[group] ? [group,...data.topics[group]] : data.measureGroups[group];
        const cluster='group.'+hub.id;
        MG.clusters.push({id:cluster,parent:fieldId,name:group,color:tint,hub:hub.id});
        for(const label of members){
          const n=MG.local.find(label);
          // 一个概念可有多个主题链接，导航优先采用自身主题，其次采用首个归属。
          if(label!==group && (n.cluster || data.topics[label]))continue;
          n.region=fieldId;
          n.cluster=cluster;
        }
      }
    }
  }
  for(const n of MG.packs[0].nodes){
    if(!n.cluster)throw Error('缺少学科归属「'+n.label+'」');
  }
  // 地图和独立页使用同一条学科路径。同名的学科、领域和主题只显示一次。
  MG.local.classification=function(graph,node){
    const result=[];
    for(const id of node.regions){
      const sector=graph.sectorOf[id], field=graph.regionById[id];
      result.push({kind:'sector',id:sector.id,name:MG.isEn?sector.en:sector.name,color:sector.color});
      result.push({kind:'region',id,name:MG.regionName(field),color:field.color});
    }
    const group=graph.clusterById[node.cluster];
    if(group)result.push({kind:'cluster',id:group.id,name:MG.clusterName(group),color:group.color});
    return result.filter((entry,i)=>result.findIndex(e=>e.name===entry.name)===i);
  };
  // 保留按学科排列的区域，避免跨学科引用把同一主题拉散。
  MG.config.layout.free.enabled=false;
  MG.config.layout.regionSolve=false;
  MG.config.layout.regionSpread=1.25;
  MG.config.layout.sectorInnerGap=-1;
})(window.MG,window.concepts);

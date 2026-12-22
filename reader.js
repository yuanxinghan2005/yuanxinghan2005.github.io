// 笔记保存在当前浏览器，导出单篇 Markdown 时不包含本机路径。
(function(MG){
  'use strict';
  const U=MG.util, local=MG.local, en=MG.isEn;
  const copyright=document.getElementById('copyright');
  const tr=(zh,eng)=>en?eng:zh;
  function item(root,tag,name,cls){
    const el=document.createElement(tag);
    if(name)el.textContent=name;
    if(cls)el.className=cls;
    root.append(el);
    return el;
  }
  function enlarge(img) {
    const dialog=item(document.body,'dialog',null,'figure-view');
    dialog.setAttribute('aria-label',img.alt);
    const bar=item(dialog,'header');
    const zoom=item(bar,'button',tr('原始大小','Actual size'),'pn-btn');
    const close=item(bar,'button',tr('关闭','Close'),'pn-btn');
    const view=item(dialog,'div');
    view.append(img.cloneNode());
    zoom.onclick=()=>{
      zoom.textContent=view.classList.toggle('actual')?tr('适应窗口','Fit'):tr('原始大小','Actual size');
    };
    close.onclick=()=>dialog.close();
    dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
    dialog.onkeydown=e=>e.stopPropagation();
    dialog.onclose=()=>dialog.remove();
    dialog.showModal();
  }
  local.attachFigures=function(root,n){
    if(!n.figures.length)return;
    const body=root.querySelector('.pn-body');
    for(const {file,caption} of n.figures){
      const fig=item(body,'figure',null,'concept-figure');
      const button=item(fig,'button');
      button.type='button';
      button.setAttribute('aria-haspopup','dialog');
      button.title=tr('点击放大','Enlarge');
      const img=item(button,'img');
      img.alt=file.replace(/\.[^.]+$/,'');
      img.src='src/figures/'+file;
      button.onclick=()=>enlarge(img);
      item(fig,'figcaption').innerHTML=U.md(caption);
    }
  };
  local.attachNote=function(root,n){
    const key='atlas.personal.'+n.id;
    const box=item(root,'section',null,'my-note');
    const preview=item(box,'div',null,'pn-body');
    const editor=item(box,'textarea');
    editor.placeholder=tr('输入自己的理解，支持 Markdown 和 $…$ 公式','Markdown and $…$ formulas');
    editor.setAttribute('aria-label',tr('我的笔记','My notes'));
    editor.hidden=true;
    const row=item(box,'div',null,'note-row');
    const edit=item(row,'button','','pn-btn');
    const save=item(row,'button',tr('下载笔记','Download'),'pn-btn');
    const msg=item(box,'small');
    let stored=null;
    function refresh(){
      try{stored=localStorage.getItem(key)||''}catch{}
      editor.value=stored||'';
      preview.innerHTML=stored?U.md(stored):'';
      preview.hidden=!stored;
      save.hidden=!stored;
      edit.textContent=stored?tr('编辑我的笔记','Edit notes'):tr('＋ 写笔记','＋ Add notes');
    }
    refresh();
    editor.oninput=()=>{
      save.hidden=!editor.value;
      try{
        if(editor.value)localStorage.setItem(key,editor.value);
        else localStorage.removeItem(key);
        stored=editor.value;
        msg.textContent=tr('已保存在当前浏览器，可下载备份。','Saved in this browser. Download for backup.');
      }catch{msg.textContent=tr('浏览器未允许保存，请下载备份。','Storage unavailable. Download a copy.')}
    };
    edit.onclick=()=>{
      if(editor.hidden){
        preview.hidden=true;
        editor.hidden=false;
        edit.textContent=tr('完成','Done');
        editor.focus();
      }else{
        if(editor.value!==stored && editor.value){editor.oninput();if(editor.value!==stored)return}
        editor.hidden=true;refresh();
      }
    };
    save.onclick=()=>{
      const url=URL.createObjectURL(new Blob(['# '+n.label+'\n\n'+editor.value+'\n'],{type:'text/markdown;charset=utf-8'}));
      const a=document.createElement('a');a.href=url;a.download=n.label+'.md';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),5000);
    };
    box.addEventListener('keydown',e=>e.stopPropagation());
  };
  local.catalog=function(go){
    const dialog=item(document.body,'dialog',null,'atlas-index');
    dialog.setAttribute('aria-label',tr('全部概念','All concepts'));
    const bar=item(dialog,'header');
    const nodes=MG.packs[0].nodes;
    item(bar,'strong',tr('全部概念','All concepts')+' · '+nodes.length);
    const close=item(bar,'button',tr('关闭','Close'),'pn-btn');
    close.onclick=()=>dialog.close();
    dialog.onclose=()=>dialog.remove();
    dialog.onkeydown=e=>e.stopPropagation();
    const grid=item(dialog,'div',null,'index-grid');
    const seen=new Set();
    for(const r of MG.clusters){
      const members=nodes.filter(n=>n.cluster===r.id&&!seen.has(n.id));
      if(!members.length)continue;
      const group=item(grid,'section');
      const heading=item(group,'h2',r.name);
      heading.style.borderColor=r.color;
      for(const n of members){
        seen.add(n.id);
        const button=item(group,'button',n.label);
        button.onclick=()=>{dialog.close();go(n.id)};
      }
    }
    dialog.showModal();
  };
  local.read=function(id){
    const n=local.get(id);
    MG.loading.hide();
    document.body.className='reader';
    document.body.replaceChildren();
    const page=item(document.body,'article');
    const back=item(page,'a','← '+MG.t('星图'));
    back.href='index.html'+(n?'#n='+n.id:'');
    if(!n){item(page,'h1',tr('未找到该概念','Concept not found'));return}
    document.title=n.title+' · '+MG.t('星图');
    const graph=MG.buildGraph(MG.packs,MG.regions,MG.clusters);
    MG.computeLayers(graph);
    U.setNodeTable(graph.byId);
    const kind=MG.typeStyle(n.type);
    const level=graph.byId[id].layer+1;
    item(page,'div',kind.name+'  ·  '+tr('第 '+level+' 层','Layer '+level),'reader-kind').style.color=kind.color;
    const path=local.classification(graph,graph.byId[id]);
    item(page,'div',path.map(p=>p.name).join(' › '),'reader-subject');
    item(page,'h1').innerHTML=U.titleHtml(n.title);
    for(const [label,body] of [[tr('陈述','Statement'),n.statement],[tr('说明 / 备注','Notes'),n.notes]]){
      if(body){item(page,'h2',label);item(page,'div',null,'pn-body').innerHTML=U.md(body)}
    }
    local.attachFigures(page,n);
    const terms=MG.createXLink(graph,MG.aliases);
    terms.linkify(page,{fromId:id,only:'.pn-body',shortAka:true,repeat:true});
    for(const a of page.querySelectorAll('[data-xlink]'))a.href='?read='+a.dataset.xlink;
    if(n.card)item(page,'a',tr('打开本地概念卡片 ↗','Open local card ↗')).href=n.card;
    for(const [key,title] of Object.entries(local.titles)){
      if(!n[key].length)continue;
      item(page,'h2',MG.t(title));
      const list=item(page,'div',null,'relation-list');
      for(const other of n[key])item(list,'a',local.get(other).label+' ↗').href='?read='+other;
    }
    item(page,'h2',tr('我的笔记','My notes'));
    local.attachNote(page,n);
    MG.applyStatic(copyright);
    page.append(copyright);
  };
})(window.MG);

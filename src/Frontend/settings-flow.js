window.createFlowPanel=({currentItem,send,pageHead})=>{
  const $=selector=>document.querySelector(selector);
  const t=key=>AppI18n.translate(key);
  const nodeLabel=node=>{
    const localized=node.labels?.[AppI18n.language];
    return localized && localized!==node.target ? localized : node.label;
  };
  const colors={known:'#a8d6ff',unknown:'#9ba7b9',current:'#f0cc8d',related:'#d7ecff'};
  const cameras=new Map(),branches=new Map(),placements=new Map(),cards=new Map(),pathCache=new Map();
  let model,graph,shown,nodeById,routeById,reachable,shapeKey,viewKey,observer,frame;
  let observedItem,selectedNode,selectedEdge,selectedTrigger,draggedNode;
  let cardVersion=0,positions=new Map(),foldable=new Set(),outgoing=new Map(),incoming=new Map();

  function camera(){
    const id=currentItem()?.id;
    if(!cameras.has(id))cameras.set(id,{x:0,y:0,scale:1,placed:false});
    return cameras.get(id);
  }
  function collapsed(){
    const id=currentItem()?.id;
    if(!branches.has(id))branches.set(id,new Set());
    return branches.get(id);
  }
  function placed(){
    const id=currentItem()?.id;
    if(!placements.has(id))placements.set(id,new Map());
    return placements.get(id);
  }
  function make(tag,className,text){
    const element=document.createElement(tag);
    if(className)element.className=className;
    if(text)element.textContent=text;
    return element;
  }
  function button(text,click,className='subtle-button'){
    const element=make('button',className,text);
    element.type='button';element.onclick=click;
    return element;
  }
  function page(){
    return pageHead('Live2D 探索地图（实验性）','拖动空白处平移，拖动卡片可调整位置，点击卡片或路线查看详情。')+
     '<div class="flow-map">'+
      '<div class="flow-toolbar"><div class="flow-progress"><span id="flowProgress" role="status">正在读取流程…</span><progress id="flowMeter" value="0" max="1" aria-label="探索进度"></progress></div>'+
      '<button type="button" class="subtle-button" id="flowExpand" disabled>展开全部</button>'+
      '<button type="button" class="subtle-button" id="flowCurrent">定位当前场景</button>'+
      '<button type="button" class="subtle-button" id="flowFit">适配画布</button>'+
      '<button type="button" class="subtle-button" id="flowResetLayout" disabled>恢复自动布局</button>'+
      '<div class="flow-zoom"><button type="button" class="resource-icon" id="flowMinus" aria-label="缩小">−</button>'+
      '<output id="flowScale" aria-label="当前缩放">100%</output>'+
      '<button type="button" class="resource-icon" id="flowPlus" aria-label="放大">+</button></div></div>'+
      '<div class="flow-map-body"><div class="flow-viewport" id="flowViewport" tabindex="0" aria-label="流程画布">'+
      '<canvas id="flowEdges" aria-hidden="true"></canvas><div class="flow-world" id="flowWorld"></div>'+
      '<div class="flow-map-key"><span class="flow-key-visited">已探索路线</span><span class="flow-key-unknown">未探索路线</span><span class="flow-key-current">当前路线</span></div>'+
      '</div><aside class="flow-detail" id="flowDetail" aria-live="polite"></aside></div></div>';
  }

  function projectGraph(){
    nodeById=new Map(model.nodes.map(node=>[node.id,node]));
    routeById=new Map(AlwFlowLayout.groupRoutes(model.edges.filter(edge=>nodeById.has(edge.from)&&nodeById.has(edge.to)&&edge.to!==model.defaultId))
      .map(edge=>[edge.id,edge]));
    const edges=[...routeById.values()];
    const ordered=[...nodeById.keys()];
    const key=JSON.stringify([model.defaultId,ordered,edges.map(edge=>edge.id).sort()]);
    reachable=new Set(edges.filter(edge=>model.visits[edge.from]&&edge.triggers.some(trigger=>!trigger.declared)).map(edge=>edge.to));
    if(key===shapeKey)return false;
    graph=AlwFlowLayout.layout(ordered,edges,model.defaultId);shapeKey=key;
    return true;
  }
  function status(id){
    if(model.current===id&&model.playing)return 'playing';
    if(model.visits[id])return 'visited';
    return reachable.has(id)?'unlocked':'locked';
  }
  const stateText={playing:'正在播放',visited:'已探索',unlocked:'已解锁',locked:'未探索'};
  function selectNode(id){
    selectedNode=id;selectedEdge=selectedTrigger=null;updateSelection();updateDetail();schedulePaint();
  }
  function expose(position){
    if(!position)return;
    const viewport=$('#flowViewport'),view=camera();
    const left=position.x*view.scale+view.x,top=position.y*view.scale+view.y;
    if(left<28||top<26||left+position.width*view.scale>viewport.clientWidth-28||
       top+position.height*view.scale>viewport.clientHeight-51){
      view.x=viewport.clientWidth/2-(position.x+position.width/2)*view.scale;
      view.y=(viewport.clientHeight-24)/2-(position.y+position.height/2)*view.scale;
    }
  }
  function selectEdge(edge,trigger=null,keepNode=false){
    if(!keepNode)selectedNode=edge.to;
    selectedEdge=edge.id;selectedTrigger=trigger?.id??null;
    if(!shown.nodes.has(edge.to)){
      collapsed().delete(edge.from);updateMap();
      if(!shown.nodes.has(edge.to)){collapsed().clear();updateMap();}
    }
    expose(positions.get(edge.to));updateSelection();updateDetail();schedulePaint();
  }
  function toggleBranch(id){
    const fold=collapsed();
    if(fold.has(id))fold.delete(id);else fold.add(id);
    updateMap();
    cards.get(id)?.fold.focus({preventScroll:true});
  }
  function cardFor(id){
    const record=cards.get(id);
    if(record)return record;
    const element=make('article','flow-node');
    const select=button('',()=>selectNode(id),'flow-node-select');
    const image=make('span','flow-image'),caption=make('span','flow-node-label');
    const placeholder=make('span','flow-card-placeholder');placeholder.setAttribute('aria-hidden','true');
    image.append(placeholder);
    const name=make('strong'),tag=make('small');
    name.dataset.i18nIgnore='';
    caption.append(name,tag);select.append(image,caption);element.append(select);
    const fold=button('',()=>toggleBranch(id),'flow-fold');
    element.append(fold);
    element.dataset.flowNode=id;
    const next={element,select,image,name,tag,fold,placeholder,url:null,version:-1};
    cards.set(id,next);return next;
  }
  function updateCard(id,container,hasChildren){
    const record=cardFor(id),node=nodeById.get(id),point=positions.get(id),visit=model.visits[id];
    const seen=Boolean(visit),kind=status(id);
    const root=id===model.defaultId,isCurrent=id===model.current;
    const label=nodeLabel(node);
    record.element.dataset.status=kind;record.element.dataset.visited=String(seen);
    record.element.classList.toggle('current',isCurrent);
    record.element.classList.toggle('flow-root',root);
    Object.assign(record.element.style,{left:point.x+'px',top:point.y+'px',width:point.width+'px',height:point.height+'px'});
    record.select.setAttribute('aria-label',label+' · '+t(stateText[kind]));
    record.select.title=label;
    record.name.textContent=label;
    const url=visit?.image??null;
    record.tag.textContent=kind==='playing'?t('正在播放'):root?t('起点'):t(seen?'已探索':'未探索');
    record.placeholder.textContent=t(node.type==='pose'?'姿态节点':'动作节点');
    record.placeholder.hidden=Boolean(url);
    if(record.url!==url){
      record.image.querySelector('img')?.remove();record.url=url;
      if(url){
        const photo=new Image();photo.decoding='async';photo.alt='';photo.src=url;
        record.image.append(photo);
      }
    }
    record.version=cardVersion;
    record.fold.hidden=!hasChildren;
    const folded=collapsed().has(id);
    record.fold.textContent=folded?'+':'−';
    record.fold.title=t(folded?'展开分支':'折叠分支');
    record.fold.setAttribute('aria-label',record.fold.title);
    record.fold.setAttribute('aria-expanded',String(!folded));
    if(record.element.parentNode!==container)container.append(record.element);
  }

  function curveFor(edge){
    const cached=pathCache.get(edge.id);if(cached)return cached;
    const moving=edge.from===draggedNode||edge.to===draggedNode;
    const reverse=routeById.has(JSON.stringify([edge.to,edge.from]));
    const geometry=moving?new Map([[edge.from,positions.get(edge.from)],[edge.to,positions.get(edge.to)]]):positions;
    const {points,curved}=AlwFlowLayout.route(edge,geometry,reverse);
    const start=points[0],end=points.at(-1);
    const path=new Path2D();path.moveTo(start.x,start.y);
    if(curved){
      const middle=points[1];
      path.bezierCurveTo((start.x+2*middle.x)/3,(start.y+2*middle.y)/3,
        (end.x+2*middle.x)/3,(end.y+2*middle.y)/3,end.x,end.y);
    }else{
      for(let i=1;i+1<points.length;i++){
        const previous=points[i-1],point=points[i],next=points[i+1];
        const inLength=Math.hypot(point.x-previous.x,point.y-previous.y);
        const outLength=Math.hypot(next.x-point.x,next.y-point.y);
        const radius=Math.min(15,inLength/2,outLength/2);
        const ix=(point.x-previous.x)/(inLength||1),iy=(point.y-previous.y)/(inLength||1);
        const ox=(next.x-point.x)/(outLength||1),oy=(next.y-point.y)/(outLength||1);
        path.lineTo(point.x-radius*ix,point.y-radius*iy);
        path.bezierCurveTo(point.x-radius*.45*ix,point.y-radius*.45*iy,point.x+radius*.45*ox,point.y+radius*.45*oy,point.x+radius*ox,point.y+radius*oy);
      }
      path.lineTo(end.x,end.y);
    }
    const angle=Math.atan2(end.y-points.at(-2).y,end.x-points.at(-2).x);
    const value={path,end,angle,
      bounds:{left:Math.min(...points.map(point=>point.x)),right:Math.max(...points.map(point=>point.x)),
        top:Math.min(...points.map(point=>point.y)),bottom:Math.max(...points.map(point=>point.y))}};
    if(!moving)pathCache.set(edge.id,value);
    return value;
  }
  function updateSelection(){
    const selected=selectedNode||model?.current||model?.defaultId;
    const destination=routeById?.get(selectedEdge)?.to;
    for(const [id,{element,select}]of cards){
      element.dataset.selected=String(id===(destination||selected));
      select.setAttribute('aria-pressed',String(id===selected||id===destination));
    }
  }
  function viewCards(view,viewport,world){
    const margin=90,scale=view.scale;
    const left=(-view.x-margin)/scale,right=(viewport.clientWidth-view.x+margin)/scale;
    const top=(-view.y-margin)/scale,bottom=(viewport.clientHeight-view.y+margin)/scale;
    const visible=new Set();
    for(const [id,{x,y,width,height}] of positions){
      if(id===draggedNode||x<=right&&x+width>=left&&y<=bottom&&y+height>=top)visible.add(id);
    }
    for(const [id,record] of cards){
      if(!visible.has(id)&&!record.element.contains(document.activeElement)){record.element.remove();cards.delete(id);}
    }
    for(const id of visible){
      const record=cards.get(id);
      if(record?.version!==cardVersion||record.element.parentNode!==world)updateCard(id,world,foldable.has(id));
    }
    updateSelection();
  }
  function updateMap(){
    const world=$('#flowWorld');
    if(!world||!model||model.itemId!==currentItem()?.id)return;
    const isNew=projectGraph();
    const edges=[...routeById.values()],folded=collapsed();
    const nextKey=JSON.stringify([...folded].sort());
    const anchor=selectedNode||model.defaultId;
    const previous=positions.get(anchor);
    // Refresh trigger metadata even when the topology stays the same.
    shown=AlwFlowLayout.visible({...graph,edges},folded);
    if(isNew||viewKey!==nextKey){
      const visibleGraph=AlwFlowLayout.layout(shown.nodes,shown.edges,model.defaultId);
      positions=AlwFlowLayout.positionsFor(visibleGraph,model.defaultId,placed());
      viewKey=nextKey;pathCache.clear();
      const next=positions.get(anchor),view=camera();
      if(previous&&next&&view.placed){
        view.x+=(previous.x-next.x)*view.scale;view.y+=(previous.y-next.y)*view.scale;
      }
    }
    for(const [id,record] of cards)if(!shown.nodes.has(id)){record.element.remove();cards.delete(id);}
    foldable=new Set(edges.filter(edge=>graph.depth.get(edge.to)>graph.depth.get(edge.from)).map(edge=>edge.from));
    outgoing=new Map();
    incoming=new Map();
    for(const edge of edges){
      if(!outgoing.has(edge.from))outgoing.set(edge.from,[]);
      outgoing.get(edge.from).push(edge);
      if(!incoming.has(edge.to))incoming.set(edge.to,[]);
      incoming.get(edge.to).push(edge);
    }
    cardVersion++;
    const total=model.nodes.length;
    const visited=model.nodes.filter(node=>model.visits[node.id]).length;
    $('#flowProgress').textContent=AppI18n.format('探索度 {percent}% · {visited}/{total}',{percent:total?Math.round(visited*100/total):0,visited,total});
    const meter=$('#flowMeter');meter.max=total||1;meter.value=visited;
    $('#flowExpand').disabled=!folded.size;
    $('#flowResetLayout').disabled=!placed().size;
    if(!camera().placed&&positions.size)fit();
    else if(isNew&&selectedEdge&&!routeById.has(selectedEdge))selectedEdge=selectedTrigger=null;
    updateSelection();updateDetail();schedulePaint();
  }

  function detailsRow(label,value){
    const row=make('div','flow-fact');
    row.append(make('span',null,t(label)),make('strong',null,value));
    return row;
  }
  function gesture(edge){
    if(edge.gesture==='automatic')return t('动作结束后切换姿态');
    const template={hold:'长按 · {guide}',drag:'拖动 · {guide}',click:'点击 · {guide}'}[edge.gesture]||'点击 · {guide}';
    return AppI18n.format(template,{guide:edge.trigger});
  }
  function connectionStats(id,edges,direction){
    const incoming=direction==='in';
    const neighbor=incoming?'from':'to',selected=incoming?'to':'from';
    const confirmed=new Set(edges.map(edge=>edge[neighbor]));
    const pending=new Set((model.unverifiedEdges??[]).filter(edge=>edge[selected]===id&&!confirmed.has(edge[neighbor]))
      .map(edge=>edge[neighbor]));
    const used=edges.filter(edge=>edge.triggers.some(trigger=>trigger.actual)).length;
    let value=AppI18n.format('{count} · 已触发 {used}',{count:confirmed.size,used});
    if(pending.size)value+=' · '+AppI18n.format('旧记录待核验 {count}',{count:pending.size});
    return detailsRow(incoming?'指向此节点':'从此节点出发',value);
  }
  function updateDetail(){
    const aside=$('#flowDetail');if(!aside)return;
    const id=selectedNode||model?.current||model?.defaultId;
    const node=nodeById?.get(id);
    if(!node){aside.textContent=t('正在读取流程…');return;}
    const visit=model.visits[id],kind=status(id);
    const heading=make('div','flow-detail-heading');
    const name=make('h2',null,nodeLabel(node));
    name.dataset.i18nIgnore='';
    heading.append(name,make('span','flow-detail-state',t(stateText[kind])));
    const picture=make('div','flow-inspector-image');
    if(visit?.image){
      const img=new Image();img.src=visit.image;img.alt='';picture.append(img);
    }else picture.append(make('span',null,t(visit?'预览待生成':'探索后解锁预览')));
    const route=routeById.get(selectedEdge);
    const facts=make('div','flow-facts');
    facts.append(detailsRow('动画类型',t(node.type==='pose'?'姿态节点':'动作节点')));
    const available=outgoing.get(id)??[];
    facts.append(connectionStats(id,incoming.get(id)??[],'in'),connectionStats(id,available,'out'));
    if(visit?.at){
      const date=new Date(visit.at);
      if(Number.isFinite(date.getTime()))facts.append(detailsRow('首次探索',date.toLocaleString(document.documentElement.lang||undefined,{dateStyle:'short',timeStyle:'short'})));
    }
    const controls=make('div','flow-detail-actions');
    const next=make('div','flow-detail-routes');
    if(route){
      next.append(make('h3',null,t('触发条件')));
      const trigger=route.triggers.find(edge=>edge.id===selectedTrigger)??route.triggers[0];
      for(const edge of route.triggers){
        const action=button(gesture(edge),()=>selectEdge(route,edge,route.from===id));
        action.setAttribute('aria-pressed',String(edge===trigger));
        next.append(action);
      }
      if(model.visits[route.from]&&!trigger.declared){
        const destination=nodeById.get(trigger.poseDestination??route.to);
        controls.append(button(t(destination?.type==='pose'?'切换姿态':'播放动画'),()=>send('flow.go',{edge:trigger.playEdge??trigger.id}),'primary-button'));
      }
    }else if(visit){
      controls.append(button(t(node.type==='pose'?'切换姿态':'播放动画'),()=>send('flow.go',{node:id}),'primary-button'));
    }
    if(available.length){
      next.append(make('h3',null,t('可用交互')));
      for(const edge of available)for(const trigger of edge.triggers){
        if(edge.id===route?.id)continue;
        next.append(button(gesture(trigger),()=>selectEdge(edge,trigger,true)));
      }
    }
    aside.replaceChildren(heading,picture,facts,controls,next);
  }

  function schedulePaint(){
    if(frame)return;
    frame=requestAnimationFrame(()=>{frame=null;paint();});
  }
  function paint(){
    const viewport=$('#flowViewport'),canvas=$('#flowEdges'),world=$('#flowWorld');if(!viewport||!world)return;
    if(model?.itemId!==currentItem()?.id)return;
    const ratio=Math.min(devicePixelRatio||1,2),width=Math.round(viewport.clientWidth*ratio),height=Math.round(viewport.clientHeight*ratio);
    if(canvas.width!==width)canvas.width=width;
    if(canvas.height!==height)canvas.height=height;
    const view=camera(),ctx=canvas.getContext('2d');
    world.style.transform='translate('+view.x+'px,'+view.y+'px) scale('+view.scale+')';
    world.dataset.compact=String(view.scale<.55);
    ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,viewport.clientWidth,viewport.clientHeight);
    ctx.translate(view.x,view.y);ctx.scale(view.scale,view.scale);ctx.lineCap='round';
    const selected=selectedNode||model?.current;
    viewCards(view,viewport,world);
    const routes=(shown?.edges||[]).map(edge=>{
      const explored=edge.triggers.some(trigger=>trigger.actual);
      const current=edge.id===selectedEdge||!selectedEdge&&edge.triggers.some(trigger=>trigger.id===model.activeEdge);
      const related=edge.from===selected||edge.to===selected;
      return {edge,explored,current,related,priority:current?3:related?2:explored?1:0};
    }).sort((a,b)=>a.priority-b.priority);
    for(const {edge,current,related,explored}of routes){
      const {path,end,angle,bounds}=curveFor(edge);
      const left=bounds.left*view.scale+view.x,right=bounds.right*view.scale+view.x;
      const top=bounds.top*view.scale+view.y,bottom=bounds.bottom*view.scale+view.y;
      if(right < -12||left>viewport.clientWidth+12||bottom < -12||top>viewport.clientHeight+12)continue;
      const color=current?colors.current:explored?(related?colors.related:colors.known):colors.unknown;
      ctx.globalAlpha=current||explored ? 1 : related ? .74 : .48;
      const lineScale=view.scale<.18?.68:1;
      ctx.setLineDash(explored||current?[]:[5/view.scale,4/view.scale]);
      ctx.strokeStyle='#0b1220a0';ctx.lineWidth=(current?5.4:3.7)*lineScale/view.scale;ctx.stroke(path);
      ctx.strokeStyle=color;ctx.lineWidth=(current?2.7:related?2:1.5)*lineScale/view.scale;ctx.stroke(path);
      ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(end.x,end.y);
      const arrow=8*lineScale/view.scale;
      for(const side of [-1,1])ctx.lineTo(end.x-arrow*Math.cos(angle+side*.44),end.y-arrow*Math.sin(angle+side*.44));
      ctx.closePath();ctx.fill();
    }
    ctx.globalAlpha=1;ctx.setLineDash([]);
    $('#flowScale').value=Math.max(1,Math.round(view.scale*100))+'%';
  }

  function fit(){
    if(!positions.size)return;
    const viewport=$('#flowViewport'),view=camera();
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    const include=(x,y)=>{left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);};
    for(const rect of positions.values()){include(rect.x,rect.y);include(rect.x+rect.width,rect.y+rect.height);}
    for(const edge of shown.edges){
      const {left,top,right,bottom}=curveFor(edge).bounds;include(left,top);include(right,bottom);
    }
    const width=right-left,height=bottom-top;
    const whole=Math.min(1,(viewport.clientWidth-46)/width,(viewport.clientHeight-65)/height);
    view.scale=Math.max(.006,whole);
    view.x=(viewport.clientWidth-width*view.scale)/2-left*view.scale;
    view.y=(viewport.clientHeight-height*view.scale)/2-top*view.scale-12;
    view.placed=true;schedulePaint();
  }
  function zoom(factor,x,y){
    const viewport=$('#flowViewport'),view=camera();
    x??=viewport.clientWidth/2;y??=viewport.clientHeight/2;
    const next=Math.max(.006,Math.min(2.8,view.scale*factor));
    view.x=x-(x-view.x)*next/view.scale;view.y=y-(y-view.y)*next/view.scale;view.scale=next;schedulePaint();
  }
  function locate(){
    if(!graph)return;
    if(!shown.nodes.has(model.current)&&nodeById.has(model.current)){
      collapsed().clear();updateMap();
    }
    const id=shown.nodes.has(model.current)?model.current:model.defaultId;
    const position=positions.get(id);
    if(!position){selectNode(model.current);return;}
    const viewport=$('#flowViewport'),view=camera();
    view.scale=Math.max(view.scale,.72);
    view.x=viewport.clientWidth/2-(position.x+position.width/2)*view.scale;
    view.y=viewport.clientHeight/2-(position.y+position.height/2)*view.scale;
    selectNode(model.current||id);schedulePaint();
  }
  function edgeAt(event){
    if(!shown)return null;
    const viewport=$('#flowViewport').getBoundingClientRect(),view=camera();
    const x=(event.clientX-viewport.left-view.x)/view.scale,y=(event.clientY-viewport.top-view.y)/view.scale;
    const ctx=$('#flowEdges').getContext('2d');ctx.save();ctx.setTransform(1,0,0,1,0,0);
    ctx.setLineDash([]);
    let match;
    for(const width of [2,4,8,12]){
      ctx.lineWidth=width/view.scale;
      match=shown.edges.find(edge=>ctx.isPointInStroke(curveFor(edge).path,x,y));
      if(match)break;
    }
    ctx.restore();
    return match;
  }
  function bind(){
    const viewport=$('#flowViewport');if(!viewport)return;
    const id=currentItem()?.id;
    observer?.disconnect();observer=new ResizeObserver(schedulePaint);observer.observe(viewport);
    if(observedItem!==id){observedItem=id;selectedNode=selectedEdge=selectedTrigger=null;send('flow.observe',true);}
    if(model?.itemId===id)updateMap();
    let pointer;
    viewport.onpointerdown=event=>{
      if(event.button!==0||event.target.closest('.flow-fold'))return;
      const node=event.target.closest('.flow-node')?.dataset.flowNode;
      if(node&&node===model.defaultId)return;
      pointer={id:event.pointerId,x:event.clientX,y:event.clientY,node};
      if(!node)viewport.setPointerCapture(event.pointerId);
    };
    viewport.onpointermove=event=>{
      if(pointer?.id!==event.pointerId)return;
      const dx=event.clientX-pointer.x,dy=event.clientY-pointer.y;
      if(!pointer.dragging&&Math.hypot(dx,dy)<4)return;
      if(!pointer.dragging&&pointer.node){
        draggedNode=pointer.node;
        cards.get(pointer.node)?.element.classList.add('moving');
        viewport.setPointerCapture(event.pointerId);
      }
      pointer.dragging=true;viewport.classList.add('dragging');
      const view=camera();
      if(pointer.node){
        const rect=positions.get(pointer.node);
        if(rect){
          rect.x+=dx/view.scale;rect.y+=dy/view.scale;
          const record=cards.get(pointer.node);
          if(record){record.element.style.left=rect.x+'px';record.element.style.top=rect.y+'px';}
          for(const edge of shown.edges)if(edge.from===pointer.node||edge.to===pointer.node)pathCache.delete(edge.id);
        }
      }else{view.x+=dx;view.y+=dy;}
      pointer.x=event.clientX;pointer.y=event.clientY;schedulePaint();
    };
    const release=()=>{
      if(draggedNode){
        const rect=positions.get(draggedNode);
        if(rect){
          const neighbors=[...positions].filter(([id])=>id!==draggedNode).map(([,other])=>other);
          const moved=AlwFlowLayout.settle(rect,neighbors);
          placed().set(draggedNode,{...moved});positions.set(draggedNode,moved);cardVersion++;
        }
        cards.get(draggedNode)?.element.classList.remove('moving');
        $('#flowResetLayout').disabled=!placed().size;
        draggedNode=null;pathCache.clear();schedulePaint();
      }
      pointer=null;viewport.classList.remove('dragging');
    };
    viewport.onpointerup=event=>{
      if(pointer?.id!==event.pointerId)return;
      if(!pointer.dragging&&!pointer.node){const edge=edgeAt(event);if(edge)selectEdge(edge);}
      release();
    };
    viewport.onpointercancel=viewport.onlostpointercapture=release;
    viewport.onpointerleave=()=>{if(pointer&&!pointer.dragging&&!viewport.hasPointerCapture(pointer.id))release();};
    viewport.onwheel=event=>{
      event.preventDefault();const rect=viewport.getBoundingClientRect();
      zoom(Math.exp(-Math.max(-150,Math.min(150,event.deltaY))*.002),event.clientX-rect.left,event.clientY-rect.top);
    };
    viewport.onkeydown=event=>{
      if(event.target!==viewport)return;
      const view=camera();
      switch(event.key){
        case '+':case '=':zoom(1.2);break;
        case '-':zoom(1/1.2);break;
        case '0':fit();break;
        case 'ArrowLeft':view.x+=60;schedulePaint();break;
        case 'ArrowRight':view.x-=60;schedulePaint();break;
        case 'ArrowUp':view.y+=60;schedulePaint();break;
        case 'ArrowDown':view.y-=60;schedulePaint();break;
        default:return;
      }
      event.preventDefault();
    };
    $('#flowFit').onclick=()=>fit();$('#flowPlus').onclick=()=>zoom(1.2);$('#flowMinus').onclick=()=>zoom(1/1.2);
    $('#flowCurrent').onclick=locate;
    $('#flowExpand').onclick=()=>{collapsed().clear();updateMap();fit();};
    $('#flowResetLayout').onclick=()=>{placed().clear();viewKey=null;updateMap();fit();};
  }
  function leave(){
    observer?.disconnect();draggedNode=null;
    if(frame){cancelAnimationFrame(frame);frame=null;}
    cards.clear();
    if(observedItem){observedItem=null;send('flow.observe',false);}
  }
  function receive(message){
    if(message.type!=='flow.state')return false;
    if(message.itemId!==currentItem()?.id)return true;
    if(model?.itemId!==message.itemId){
      for(const record of cards.values())record.element.remove();
      cards.clear();pathCache.clear();graph=shown=shapeKey=viewKey=draggedNode=null;
      positions.clear();selectedNode=selectedEdge=selectedTrigger=null;
    }
    model=message;
    if(observedItem===message.itemId&&$('#flowWorld'))updateMap();
    return true;
  }
  return {render:page,bind,leave,receive};
};

globalThis.AlwFlowLayout = (() => {
  const card = {width:208,height:151};
  const turn = 2*Math.PI;
  const sector = turn/8;
  const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  const overlaps=(a,b,gap)=>a.x<b.x+b.width+gap&&b.x<a.x+a.width+gap
    &&a.y<b.y+b.height+gap&&b.y<a.y+a.height+gap;

  function groupRoutes(edges) {
    const groups = new Map();
    for (const edge of new Map(edges.map(edge=>[edge.id,edge])).values()) {
      const id = JSON.stringify([edge.from,edge.to]);
      if (!groups.has(id)) groups.set(id,{id,from:edge.from,to:edge.to,triggers:[]});
      groups.get(id).triggers.push(edge);
    }
    return [...groups.values()];
  }

  function shortenBranches(graph,positions,main,placed,gap) {
    const related=new Map([...positions.keys()].map(id=>[id,new Set()]));
    for(const {from,to} of graph.edges){
      related.get(from).add(to);related.get(to).add(from);
    }
    const movable=[...related].filter(([id,neighbors])=>id!==main&&!placed.has(id)
      &&!neighbors.has(main)&&neighbors.size>0&&neighbors.size<=3);
    // Keep the compass sectors around the root. Within a branch, use open
    // space near one or two links before sending its smaller offshoots farther out.
    for(const [id,neighbors] of movable.sort((a,b)=>b[1].size-a[1].size)){
      const current=positions.get(id);
      const anchors=[...neighbors].map(neighbor=>positions.get(neighbor));
      const middle={x:anchors.reduce((sum,point)=>sum+point.x,0)/anchors.length,
        y:anchors.reduce((sum,point)=>sum+point.y,0)/anchors.length};
      const separation=point=>anchors.reduce((sum,anchor)=>sum+distance(point,anchor),0);
      const score=point=>separation(point)+distance(point,current)*.19;
      const initial=score(current);
      let best=current,bestScore=initial-25;
      const start=Math.atan2(current.y-middle.y,current.x-middle.x);
      for(const origin of [middle,...anchors]){
        for(const radius of [0,235,290,350,420,510]){
          const directions=radius===0?1:16;
          for(let index=0;index<directions;index++){
            const angle=start+index*turn/directions;
            const candidate={...current,x:origin.x+radius*Math.cos(angle),y:origin.y+radius*Math.sin(angle)};
            const cost=score(candidate);
            if(cost>=bestScore)continue;
            let free=true;
            for(const [other,rect] of positions)if(other!==id&&overlaps(candidate,rect,gap)){
              free=false;break;
            }
            if(free){best=candidate;bestScore=cost;}
          }
        }
      }
      positions.set(id,best);
    }
  }

  function topology(nodes,edges,root) {
    const children=new Map(nodes.map(id=>[id,[]]));
    const outgoing=new Map(nodes.map(id=>[id,[]]));
    const incoming=new Map(nodes.map(id=>[id,0]));
    for(const edge of edges){
      outgoing.get(edge.from).push(edge);
      incoming.set(edge.to,incoming.get(edge.to)+1);
    }
    const depth=new Map(),roots=[];
    const order=[];
    // The spanning forest places each card once. The full graph still contains
    // every directed route, including converging branches and cycles.
    const candidates=[root,...nodes.filter(id=>!incoming.get(id)),...nodes];
    for(const seed of candidates){
      if(!outgoing.has(seed)||depth.has(seed))continue;
      const first=order.length;
      roots.push(seed);order.push(seed);depth.set(seed,0);
      for(let index=first;index<order.length;index++){
        const from=order[index];
        for(const {to} of outgoing.get(from)){
          if(depth.has(to))continue;
          depth.set(to,depth.get(from)+1);children.get(from).push(to);order.push(to);
        }
      }
    }
    return {children,depth,roots,order};
  }

  function visible(graph,collapsed) {
    const {edges,depth,roots}=graph;
    if(!collapsed.size)return {nodes:new Set(depth.keys()),edges};
    const outgoing=new Map([...depth.keys()].map(id=>[id,[]]));
    for(const {from,to} of edges)if(depth.get(to)>depth.get(from))outgoing.get(from).push(to);
    const nodes=new Set(roots);
    for(const id of nodes)if(!collapsed.has(id))for(const to of outgoing.get(id))nodes.add(to);
    return {nodes,edges:edges.filter(({from,to})=>nodes.has(from)&&nodes.has(to)&&!collapsed.has(from))};
  }

  function positionsFor(graph,root,placed=new Map()) {
    const {children,roots,order}=graph;
    const positions=new Map();
    if(!order.length)return positions;
    const main=children.has(root)?root:roots[0];
    const weight=new Map();
    for(let i=order.length-1;i>=0;i--){
      const id=order[i];
      weight.set(id,1+children.get(id).reduce((sum,to)=>sum+weight.get(to),0));
    }
    const branches=[...children.get(main),...roots.filter(id=>id!==main)];
    const sectors=Array.from({length:8},()=>({load:0,ids:[]}));
    // The compass directions are starting angles for fans of arbitrary size.
    for(const id of [...branches].sort((a,b)=>weight.get(b)-weight.get(a))){
      const compass=[0,4,2,6,1,5,3,7];
      const index=compass.reduce((best,next)=>sectors[next].load<sectors[best].load?next:best);
      sectors[index].load+=Math.sqrt(weight.get(id));sectors[index].ids.push(id);
    }
    const queue=[];
    function fan(ids,angle,span,radius){
      const weights=ids.map(id=>Math.sqrt(weight.get(id)));
      const total=weights.reduce((sum,value)=>sum+value,0);
      let cursor=angle-span/2;
      for(const [index,id] of ids.entries()){
        const width=span*weights[index]/total;
        queue.push({id,angle:cursor+width/2,span:width,radius});
        cursor+=width;
      }
    }
    const gap=62,step=302;
    function rectangle(x,y){return {x:x-card.width/2,y:y-card.height/2,...card};}
    positions.set(main,rectangle(0,0));
    for(const [id,rect] of placed)if(id!==main&&children.has(id))positions.set(id,{...rect});
    sectors.forEach(({ids},index)=>fan(ids,index*sector,sector*.94,step));
    for(let index=0;index<queue.length;index++){
      const {id,angle,span}=queue[index];
      let radius=queue[index].radius,rect;
      while(!placed.has(id)){
        rect=rectangle(Math.cos(angle)*radius,Math.sin(angle)*radius);
        if(![...positions.values()].some(other=>overlaps(rect,other,gap))){
          positions.set(id,rect);break;
        }
        radius+=step;
      }
      fan(children.get(id),angle,span,radius+step);
    }
    shortenBranches(graph,positions,main,placed,gap);
    return positions;
  }

  function settle(rect,neighbors){
    const blocked=point=>neighbors.some(other=>overlaps(point,other,20));
    if(!blocked(rect))return rect;
    for(let radius=30;;radius+=30){
      for(let direction=0;direction<16;direction++){
        const angle=direction*turn/16;
        const next={...rect,x:rect.x+radius*Math.cos(angle),y:rect.y+radius*Math.sin(angle)};
        if(!blocked(next))return next;
      }
    }
  }

  function layout(nodeIds,routes,root) {
    const ids=new Set(nodeIds);
    const edges=routes.filter(({from,to})=>from!==to&&to!==root&&ids.has(from)&&ids.has(to));
    return {...topology([...ids],edges,root),edges};
  }

  const center=rect=>({x:rect.x+rect.width/2,y:rect.y+rect.height/2});
  function port(rect,target,gap){
    const origin=center(rect);
    const dx=target.x-origin.x,dy=target.y-origin.y;
    const length=Math.hypot(dx,dy);
    if(!length)return origin;
    const scale=Math.min(rect.width/2/Math.abs(dx),rect.height/2/Math.abs(dy))+gap/length;
    return {x:origin.x+dx*scale,y:origin.y+dy*scale};
  }

  function intersects(a,b,rect,margin){
    // Trim the open segment against both dimensions of the obstacle. Running
    // along its clearance boundary is allowed.
    let first=0,last=1;
    for(const [axis,size] of [['x','width'],['y','height']]){
      const min=rect[axis]-margin+.001,max=rect[axis]+rect[size]+margin-.001;
      const delta=b[axis]-a[axis];
      if(!delta){
        if(a[axis]<=min||a[axis]>=max)return false;
        continue;
      }
      const near=(min-a[axis])/delta,far=(max-a[axis])/delta;
      first=Math.max(first,Math.min(near,far));last=Math.min(last,Math.max(near,far));
      if(first>=last)return false;
    }
    return true;
  }

  function aroundCards(start,end,obstacles,margin){
    const clear=(a,b)=>!obstacles.some(rect=>intersects(a,b,rect,margin));
    if(clear(start,end))return [start,end];
    const points=[start,end,...obstacles.flatMap(({x,y,width,height})=>[
      {x:x-margin,y:y-margin},{x:x+width+margin,y:y-margin},
      {x:x+width+margin,y:y+height+margin},{x:x-margin,y:y+height+margin}
    ])];
    const open=new Set([0]),scores=new Map([[0,0]]),parents=new Map(),visited=new Set();
    while(open.size){
      const next=[...open].reduce((best,id)=>scores.get(id)+distance(points[id],end)<scores.get(best)+distance(points[best],end)?id:best);
      if(next===1){
        const path=[];
        for(let id=1;id!==undefined;id=parents.get(id))path.push(points[id]);
        return path.reverse();
      }
      open.delete(next);visited.add(next);
      for(const [id,point] of points.entries()){
        if(visited.has(id))continue;
        const score=scores.get(next)+distance(points[next],point);
        if(score>=(scores.get(id)??Infinity)||!clear(points[next],point))continue;
        scores.set(id,score);parents.set(id,next);open.add(id);
      }
    }
    return [start,end];
  }

  function route(edge,positions,bidirectional){
    const a=positions.get(edge.from),b=positions.get(edge.to);
    const start=center(a),end=center(b),length=distance(start,end);
    const margin=21;
    const obstacles=[];
    for(const [id,rect] of positions){
      if(id===edge.from||id===edge.to)continue;
      obstacles.push(rect);
    }
    const bend=(bidirectional?36:18)/(length||1);
    const middle={x:(start.x+end.x)/2-(end.y-start.y)*bend,y:(start.y+end.y)/2+(end.x-start.x)*bend};
    const direct=[port(a,middle,1),middle,port(b,middle,6)];
    if(!obstacles.some(rect=>intersects(direct[0],middle,rect,margin)||intersects(middle,direct[2],rect,margin))){
      return {points:direct,curved:true};
    }
    const path=aroundCards(start,end,obstacles,margin);
    path[0]=port(a,path[1],1);path[path.length-1]=port(b,path.at(-2),6);
    return {points:path,curved:false};
  }

  return {groupRoutes,layout,visible,positionsFor,settle,route,intersects};
})();

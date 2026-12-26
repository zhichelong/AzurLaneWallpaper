import assert from 'node:assert/strict';
import '../src/Frontend/js/flow-layout.js';

const {groupRoutes,layout,visible,positionsFor,route,intersects,settle}=globalThis.AlwFlowLayout;
const makeEdge=(from,to)=>({id:from+'-'+to,from,to});
const click={...makeEdge('root','a'),id:'open-click',gesture:'click',actual:true};
const drag={...click,id:'open-drag',gesture:'drag',actual:false};
const reverse=makeEdge('a','root');
const groups=groupRoutes([click,drag,reverse,click]);
assert.equal(groups.length,2);
assert.deepEqual(groups[0].triggers,[click,drag]);
assert.equal(groups[1].triggers[0],reverse);

const ids=['root','a','b','c','merge','isolated'];
const edges=[click,makeEdge('root','b'),makeEdge('a','c'),makeEdge('c','merge'),makeEdge('b','merge'),makeEdge('merge','a'),reverse];
const graph=layout(ids,edges,'root');
assert.equal(graph.edges.length,edges.length-1);
assert.equal(visible(graph,new Set(['a'])).nodes.has('c'),false);
assert.equal(visible(graph,new Set(['a'])).nodes.has('merge'),true);
assert.equal(visible(graph,new Set(['root'])).nodes.has('isolated'),true);

const largeIds=['root',...Array.from({length:96},(_,i)=>'node'+i)];
const largeEdges=largeIds.slice(1,18).map(id=>makeEdge('root',id));
for(let i=19;i<75;i++)largeEdges.push(makeEdge(largeIds[i%17+1],largeIds[i]));
largeEdges.push(makeEdge('node23','node18'),makeEdge('node48','node28'),makeEdge('node24','node1'));
const large=layout(largeIds,largeEdges,'root');
const positions=positionsFor(large,'root');
assert.equal(positions.size,97);
assert.deepEqual(positions,positionsFor(large,'root'));
const home=positions.get('root');
const octants=new Set();
for(const {from,to} of largeEdges){
 if(from!=='root')continue;
 const rect=positions.get(to);
 const angle=Math.atan2(rect.y-home.y,rect.x-home.x)*4/Math.PI;
 octants.add((Math.round(angle)+8)%8);
}
assert.equal(octants.size,8);

for(const [id,rect] of positions){
 for(const [other,neighbor] of positions){
  if(id===other)continue;
  assert.ok(Math.abs(rect.x-neighbor.x)>=rect.width+61||Math.abs(rect.y-neighbor.y)>=rect.height+61,id+' crowds '+other);
 }
}
for(const edge of largeEdges){
 const {points,curved}=route(edge,positions,false);
 for(let index=1;index<points.length;index++){
  for(const [id,rect] of positions){
   if(id===edge.from||id===edge.to)continue;
   assert.equal(intersects(points[index-1],points[index],rect,curved?20:0),false,edge.id+' crosses '+id);
  }
 }
}
const moved=settle({...positions.get('node0'),x:home.x,y:home.y},[home]);
assert.notDeepEqual(moved,home);
assert.deepEqual(positionsFor(large,'root',new Map([['node0',moved]])).get('node0'),moved);
const pinned={...home,x:1950,y:600};
const branch=layout(['root','anchor','leaf'],[makeEdge('root','anchor'),makeEdge('anchor','leaf')],'root');
const compact=positionsFor(branch,'root',new Map([['anchor',pinned]]));
const leaf=compact.get('leaf');
assert.deepEqual(compact.get('anchor'),pinned);
assert.ok(Math.hypot(leaf.x-pinned.x,leaf.y-pinned.y)<350);
console.log('Flow layout passed: eight sectors, 97 cards, grouped and converging routes, collision-free channels, folding and manual placement.');

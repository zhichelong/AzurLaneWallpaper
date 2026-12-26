import assert from 'node:assert/strict';
import {installFlow} from '../src/Frontend/js/flow-runtime.js';

const key=(...parts)=>JSON.stringify(parts);
const root=key('pose','home','idle'),first=key('pose','home','idle1'),second=key('pose','home','idle2');
const transition=key('motion','touch_idle2');
const scoped={hitArea:'Next',enabledStates:['idle1'],effect:{type:'resourceRule',
  rule:{id:7,idle:2,trigger:{type:9,parameter:'Switch',num:1,action:'touch_idle2'}}}};
const unscoped={hitArea:'UnknownSource',effect:{type:'switchIdlePose',target:'idle2'}};
const interactions=[scoped,unscoped];
const seen=[];
let clock=0;
const engine={
  state:{sceneId:'home',idlePoseId:'idle'},
  emit(){},
  context(){return {sceneId:this.state.sceneId,idlePoseId:this.state.idlePoseId,mode:'default'};},
  matchesRuleCondition(){return true;}
};
const config={
  defaultState:{scene:'home',idlePose:'idle'},
  scenes:{home:{idlePoses:['idle','idle1','idle2']}},
  idlePoses:{idle:{},idle1:{},idle2:{}}
};
const model={
  engine,
  config:{
    config,
    listAll:()=>interactions,
    listScene:({idlePoseId})=>interactions.filter(rule=>!rule.enabledStates||rule.enabledStates.includes(idlePoseId))
  },
  animations:[{id:'touch_idle2',label:'Transition'}],
  resolver:{resolve:()=>({active:[unscoped]})},
  hitTester:{safePointFor:()=>null},
  capture:()=>null
};
const old={from:root,to:second,trigger:'UnknownSource',gesture:'click',actual:false};
const originalPerformance=globalThis.performance;
globalThis.performance={now:()=>clock};
const flow=installFlow(model,{resource:{id:'test',flow:{edges:[old]}}},message=>seen.push(message));
try {
  flow.observe(true);
  const initial=seen.findLast(message=>message.type==='flow.state');
  assert.deepEqual(initial.nodes.map(node=>node.id),[root,first,second,transition]);
  assert.deepEqual(Object.keys(initial.visits),[root]);
  assert.deepEqual(initial.edges.map(({from,to,gesture,declared})=>[from,to,gesture,declared]),
    [[first,transition,'click',true],[transition,second,'automatic',true]]);
  assert.equal(initial.edges[0].playEdge,key(first,'Next',second));
  assert.equal(seen.some(message=>message.type==='flow.routes'),false);
  assert.equal(initial.unverifiedEdges.length,1);

  // A box alone is insufficient, including for pre-existing hints.
  clock+=400;
  engine.emit();
  assert.equal(seen.findLast(message=>message.type==='flow.state').edges.length,2);
  // A real pointer hit promotes the hint without changing the pose's configured route.
  model.hitTester.safePointFor=()=>({clientX:10,clientY:20});
  clock+=1000;
  engine.emit();
  const updated=seen.findLast(message=>message.type==='flow.state');
  assert.ok(updated.edges.some(edge=>edge.from===root&&edge.to===second&&edge.hitVerified&&!edge.actual));
  assert.ok(updated.edges.some(edge=>edge.from===first&&edge.to===transition&&edge.declared));
  assert.equal(updated.unverifiedEdges.length,0);

  engine.state.idlePoseId='idle2';
  const played={trigger:'Next',ruleId:7,targetIdle:2,action:'touch_idle2',gesture:'click'};
  engine.onFlowRoute({sceneId:'home',idlePoseId:'idle1'},played);
  const actual=seen.findLast(message=>message.type==='flow.state').edges;
  assert.ok(actual.some(edge=>edge.from===first&&edge.to===transition&&edge.actual));
  assert.ok(actual.some(edge=>edge.from===transition&&edge.to===second&&edge.actual));
  assert.equal(actual.some(edge=>edge.from===first&&edge.to===second),false);
} finally {
  flow.dispose();
  globalThis.performance=originalPerformance;
}
assert.ok(seen.find(message=>message.type==='flow.routes').edges.every(edge=>!edge.declared));
console.log('Flow runtime passed: complete node catalog, transition entry and arrival, hit testing and isolated exploration history.');

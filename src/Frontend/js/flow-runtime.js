import { animationLabel } from './animation-catalog.js';

// The graph records the running model. Exports and preview workers never visit nodes.
export function installFlow(alw,host,post) {
 if(host.preview||!host.resource?.id)return {dispose(){},observe(){}};
 const config=alw.config.config;
 const poses=new Map();
 const motions=new Map();
 const routes=new Map();
 const hints=new Map();
 const visits=new Map(Object.entries(host.resource.flow?.visits||{}));
 const imageDone=new Set([...visits].filter(([,v])=>v.image).map(([id])=>id));
 const registered=new Set(alw.animations.map(item=>item.id));
 let observed=false,lastNode=null,lastContext=null,needsProbe=true,nextProbe=0,revision=0,disposed=false,timer,edgeTimer,activeEdge;
 const poseKey=(scene,pose)=>JSON.stringify(['pose',scene,pose]);
 const motionKey=motion=>JSON.stringify(['motion',motion]);
 const label=id=>alw.animations.find(item=>item.id===id)?.label||config.idlePoses[id]?.label||id;
 const labels=id=>Object.fromEntries(['zh-CN','en','ja'].map(language=>[language,animationLabel(id,language)]));
 for(const [scene,info]of Object.entries(config.scenes||{}))for(const pose of info.idlePoses||[]){
  if(config.idlePoses[pose]){const id=poseKey(scene,pose);poses.set(id,{id,type:'pose',scene,target:pose,label:label(pose),labels:labels(pose)});}
 }
 const defaultId=poseKey(config.defaultState.scene,config.defaultState.idlePose);
 function addMotion(motion){
  if(!motion||motion==='idle'||!registered.has(motion)||config.idlePoses[motion])return;
  const id=motionKey(motion);motions.set(id,{id,type:'motion',target:motion,label:label(motion),labels:labels(motion)});
 }
 for(const scene of Object.keys(config.scenes||{}))for(const interaction of alw.config.listAll(scene)){
  const effect=interaction.effect||{};
  addMotion(effect.motion);addMotion(effect.transition);
  for(const spec of [...(effect.rules||[effect.rule]),...(effect.clickRules||[])].filter(Boolean)){
   for(const trigger of [spec.trigger,...spec.trigger?.actionList||[]].filter(Boolean))for(const action of [trigger.action].flat())addMotion(action);
  }
 }
 for(const motion of config.skin?.actions||[])addMotion(motion);
 const allNodes=()=>[...poses.values(),...motions.values()];
 const authoredRules=new Map((config.skin?.drags||[]).map(rule=>[rule.id,rule]));
 function ruleActions(trigger={}){
  const steps=trigger.action===undefined&&trigger.actionList?.length?trigger.actionList:[trigger];
  return [...new Set(steps.flatMap(step=>[step.action].flat()).map(action=>action||null))];
 }
 function current(){
  const s=alw.engine.state;
  const motion=s.currentMotion;
  if(alw.engine.pending&&motions.has(motionKey(motion)))return motionKey(motion);
  return poseKey(s.sceneId,s.idlePoseId);
 }
 const hasNode=id=>poses.has(id)||motions.has(id);
 function transitionCandidates(route){
  if(route.action!==undefined)return [route.action];
  if(route.actions)return route.actions;
  const rule=authoredRules.get(route.ruleId);
  if(!rule||![rule.idle].flat().includes(route.targetIdle))return [];
  const actions=ruleActions(rule.trigger);
  return !route.actual||actions.length===1?actions:[];
 }
 function routeRecord(from,to,route,actual){
  if(from===to||!hasNode(from)||!hasNode(to))return null;
  if(to===defaultId&&!transitionCandidates(route).some(action=>motions.has(motionKey(action))))return null;
  const id=JSON.stringify([from,route.trigger,to]);
  return {id,from,to,...route,actual};
 }
 function addRoute(from,to,route,actual=false){
  const record=routeRecord(from,to,route,actual);
  if(!record)return;
  const previous=routes.get(record.id);
  if(previous?.actual||previous&&!actual)return;
  hints.delete(record.id);
  routes.set(record.id,record);
  revision++;
  clearTimeout(edgeTimer);
  edgeTimer=setTimeout(()=>{
   edgeTimer=null;
   persistRoutes();
  },220);
 }
 function persistRoutes(){
  post({type:'flow.routes',itemId:host.resource.id,edges:[...hints.values(),...routes.values()]});
 }
 for(const {from,to,trigger,gesture,ruleId,targetIdle,action,actions,actual,hitVerified} of host.resource.flow?.edges||[]){
  const source=poses.get(from);
  const native=source&&alw.config.listAll(source.scene).some(interaction=>interaction.hitArea===trigger);
  if(!native&&!actual)continue;
  const record=routeRecord(from,to,{trigger,gesture,ruleId,targetIdle,action,actions,hitVerified},actual===true);
  if(!record)continue;
  if(actual||hitVerified)routes.set(record.id,record);
  else hints.set(record.id,record);
 }
 function collectRoutes(context,interactions,add,live){
  const from=poseKey(context.sceneId,context.idlePoseId);
  const allows=action=>!live||alw.behavior?.allows(action)!==false;
  for(const interaction of interactions){
   const effect=interaction.effect||{};
   const route={trigger:interaction.hitArea,gesture:'click'};
   if(effect.type==='switchIdlePose')add(from,poseKey(context.sceneId,effect.target),{...route,action:effect.transition});
   else if(effect.type==='enterScene')add(from,poseKey(effect.scene,effect.idlePose||config.scenes[effect.scene]?.idlePoses?.[0]),
    {...route,action:effect.transition});
   else if(effect.type==='transientMotion'){
    if(!live||alw.engine.canShowClickGuide(interaction))add(from,motionKey(effect.motion),{...route,action:effect.motion});
   }else{
    const specs=[...(effect.rules||[effect.rule]),...(effect.clickRules||[])].filter(Boolean);
    for(const spec of specs){
     if(live&&!alw.engine.matchesRuleCondition(spec))continue;
     const trigger=spec.trigger||{};
     const eligible=ruleActions(trigger).filter(action=>!action||allows(action));
     if(!eligible.length)continue;
     const gesture=[3,8].includes(trigger.type)?'hold':[1,4].includes(trigger.type)?'drag':'click';
     const parameters={...route,ruleId:spec.id,gesture};
     if(spec.idle===undefined){
      for(const action of eligible)add(from,motionKey(action),{...parameters,action});
     }else for(const idle of [spec.idle].flat()){
      const target=idle===0?config.defaultState.idlePose:'idle'+idle;
      add(from,poseKey(context.sceneId,target),{...parameters,targetIdle:idle,actions:eligible});
     }
    }
   }
  }
 }
 let declaredRoutes;
 function configuredRoutes(){
  if(declaredRoutes)return declaredRoutes;
  declaredRoutes=new Map();
  const register=(from,to,route)=>{
   const record=routeRecord(from,to,route,false);
   if(record)declaredRoutes.set(record.id,{...record,declared:true});
  };
  function transitions(scene,interactions){
   const add=(motion,destination)=>register(motionKey(motion),destination,
    {trigger:motion,gesture:'automatic'});
   for(const {effect={}} of interactions){
    if(effect.type==='switchIdlePose'&&effect.transition)add(effect.transition,poseKey(scene,effect.target));
    if(effect.type==='enterScene'&&effect.transition){
     add(effect.transition,poseKey(effect.scene,effect.idlePose||config.scenes[effect.scene]?.idlePoses?.[0]));
    }
    for(const spec of [...(effect.rules||[effect.rule]),...(effect.clickRules||[])].filter(Boolean)){
     if(spec.idle===undefined)continue;
     const trigger=spec.trigger||{};
     for(const motion of ruleActions(trigger).filter(Boolean)){
      for(const idle of [spec.idle].flat())add(motion,poseKey(scene,idle===0?config.defaultState.idlePose:'idle'+idle));
     }
    }
   }
  }
  const scoped=(scene,interaction)=>Array.isArray(interaction.enabledStates)
    ||config.scenes[scene].idlePoses.length===1;
  const availableInScene=new Map(Object.keys(config.scenes).map(scene=>[scene,new Set()]));
  for(const {scene,target} of poses.values()){
   const modes=new Set([config.defaultState.interactionMode||config.interactionMode||'default',
    ...alw.config.listAll(scene).map(interaction=>interaction.mode).filter(Boolean)]);
   for(const mode of modes){
    const context={sceneId:scene,idlePoseId:target,mode};
    // Global hit areas in multi-pose scenes may only become visible on a
    // particular frame. Their targets are listed, and live discovery supplies
    // the source route when the hit area is resolved.
    const interactions=alw.config.listScene(context);
    for(const interaction of interactions)availableInScene.get(scene).add(interaction);
    collectRoutes(context,interactions.filter(interaction=>scoped(scene,interaction)),register,false);
   }
  }
  for(const [scene,interactions] of availableInScene)transitions(scene,interactions);
  return declaredRoutes;
 }
 function discoverRoutes(){
  if(alw.engine.pending)return;
  const context=alw.engine.context();
  const active=alw.resolver?.resolve(context).active||[];
  const byArea=new Map(active.map(interaction=>[interaction.hitArea,interaction]));
  const hits=new Map();
  collectRoutes(context,active,(from,to,route)=>{
   const record=routeRecord(from,to,route,false);
   if(!record||routes.has(record.id))return;
   if(!hits.has(route.trigger)){
    hits.set(route.trigger,Boolean(alw.hitTester?.safePointFor(byArea.get(route.trigger),context,active)));
   }
   if(hits.get(route.trigger))addRoute(from,to,{...route,hitVerified:true});
  },true);
 }
 alw.engine.onFlowRoute=(origin,route)=>{
  const from=poseKey(origin.sceneId,origin.idlePoseId);
  const target=poseKey(alw.engine.state.sceneId,alw.engine.state.idlePoseId);
  const to=target!==from?target:motionKey(route.action);
  const before=revision;
  addRoute(from,to,route,true);
  if(from!==to)activeEdge=routes.get(JSON.stringify([from,route.trigger,to]))?.id;
  if(observed&&revision!==before)report();
 };
 function visit(id){
  if(visits.has(id))return;
  const node=poses.get(id)||motions.get(id);
  if(!node)return;
  const at=new Date().toISOString();
  visits.set(id,{at});revision++;
  post({type:'flow.visit',itemId:host.resource.id,node:id});
 }
 function takeImage(id){
  if(imageDone.has(id)||disposed||current()!==id||poses.has(id)&&alw.engine.pending)return;
  try{
   const url=alw.capture({resolution:'512'});
   if(!url)return;
   const image=new Image();
   image.onload=()=>{
    if(disposed)return;
    const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;
    const context=canvas.getContext('2d');
    const scale=Math.min(320/image.width,180/image.height);
    context.drawImage(image,(320-image.width*scale)/2,(180-image.height*scale)/2,image.width*scale,image.height*scale);
    const data=canvas.toDataURL('image/png');canvas.width=canvas.height=1;
    imageDone.add(id);visits.set(id,{...visits.get(id),image:data});revision++;
    post({type:'flow.visit',itemId:host.resource.id,node:id,image:data});
    if(observed)report();
   };
   image.src=url;
  }catch(error){console.warn('Flow thumbnail failed',error);}
 }
 function projectedRoute(route){
  if(!poses.has(route.to))return [route];
  const actions=transitionCandidates(route);
  const options=actions.length?actions:[null];
  const links=[];
  for(const action of options){
   const motion=motionKey(action);
   if(!motions.has(motion)){
    if(route.to!==defaultId&&!links.includes(route))links.push(route);
    continue;
   }
   // Keep the recorded edge as the playback command. Split only the map so
   // selecting the first leg still runs the transition and enters its pose.
   links.push({...route,id:JSON.stringify([route.id,motion]),to:motion,playEdge:route.id,poseDestination:route.to});
   const arrival=routeRecord(motion,route.to,{trigger:action,gesture:'automatic'},route.actual);
   if(arrival&&route.to!==defaultId)links.push({...arrival,declared:true});
  }
  return links;
 }
 function report(){
  const saved=new Map([...configuredRoutes(),...routes]);
  const edges=new Map();
  const currentNode=current();
  let highlighted;
  for(const route of saved.values()){
   for(const edge of projectedRoute(route)){
    if(!edges.get(edge.id)?.actual)edges.set(edge.id,edge);
    if(route.id===activeEdge&&edge.to===currentNode)highlighted=edge.id;
   }
  }
  const unverifiedEdges=[...hints.values()].filter(edge=>!saved.has(edge.id))
    .flatMap(projectedRoute).filter(edge=>!edges.has(edge.id)&&edge.gesture!=='automatic');
  post({type:'flow.state',itemId:host.resource.id,nodes:allNodes(),edges:[...edges.values()],unverifiedEdges,defaultId,current:currentNode,
    playing:Boolean(alw.engine.pending),activeEdge:highlighted,visits:Object.fromEntries(visits),revision});
 }
 function poll(){
  if(disposed)return;
  const id=current();visit(id);
  if(id!==lastNode){lastNode=id;clearTimeout(timer);timer=setTimeout(()=>{timer=null;takeImage(id);},200);if(observed)report();}
  if(!alw.engine.pending&&current()===id&&!imageDone.has(id)&&timer==null)takeImage(id);
  const context=alw.engine.pending?null:id;
  const now=performance.now();
  if(lastContext!==context){lastContext=context;needsProbe=true;nextProbe=now+350;}
  if(context&&now>=nextProbe&&(observed||needsProbe)){
   needsProbe=false;nextProbe=now+900;
   const before=revision;discoverRoutes();if(observed&&before!==revision)report();
  }
 }
 const poller=setInterval(poll,250);
 const originalEmit=alw.engine.emit;
 alw.engine.emit=function(...args){const result=originalEmit.apply(this,args);poll();return result;};
 alw.flow={
  image(value){
   if(value.itemId!==host.resource.id||!visits.has(value.node))return;
   visits.set(value.node,{...visits.get(value.node),image:value.image});revision++;
   if(observed)report();
  },
  observe(value){observed=Boolean(value);if(observed){poll();report();}},
  async go(value){
   const edge=routes.get(value.edge);
   const from=poseKey(alw.engine.state.sceneId,alw.engine.state.idlePoseId);
   const id=edge?.to||value.node;
   const node=poses.get(id)||motions.get(id);
   if(!node||!edge&&!visits.has(id)||edge&&!visits.has(edge.from))return;
   if(alw.renderer.pausedState)alw.setPaused(false);
   activeEdge=edge?.id;
   let result;
   if(edge?.ruleId!==undefined&&node.type==='pose'&&edge.from===poseKey(alw.engine.state.sceneId,alw.engine.state.idlePoseId)){
    const rule=authoredRules.get(edge.ruleId);
    if(rule)result=await alw.engine.executeResourceRule(rule,{targetIdle:edge.targetIdle,bypassGate:true});
   }
   if(!result){
    if(node.type==='pose'){
     const transition=edge?.ruleId===undefined&&motions.has(motionKey(edge?.action))?edge.action:null;
     result=node.scene!==alw.engine.state.sceneId?await alw.engine.enterScene(node.scene,{idlePose:node.target,transition}):
      await alw.engine.switchIdlePose(node.target,{transition});
    }else result=await alw.engine.playTransient(node.target,{priority:'force',bypassGate:true});
   }
   if(edge?.from===from&&['SUCCESS','STATE_CHANGED','SCENE_CHANGED'].includes(result?.result)){
    const {id,from,to,actual,...details}=edge;
    if(result.motion)details.action=result.motion;
    addRoute(from,to,details,true);
   }
   poll();report();
  },
  dispose(){
   disposed=true;clearTimeout(timer);clearTimeout(edgeTimer);clearInterval(poller);
   if(edgeTimer)persistRoutes();
   alw.engine.emit=originalEmit;delete alw.engine.onFlowRoute;
  }
 };
 return alw.flow;
}

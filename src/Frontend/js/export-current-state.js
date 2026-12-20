// Retain authored interaction controls, not every animation/physics parameter.
// Reapplying this snapshot after pose preparation preserves weather, costume,
// expression and UI toggles without freezing the Live2D motion itself.
const copy=value=>structuredClone(value);
const fields=['value','target','from','elapsed','cycle','relationClock','relationActive','relationDueAt','firstRelationTick','removed','shown'];
export function interactionSnapshot(a){
 return {
  idle:a.engine.state.idlePoseId,
  behavior:a.behavior.snapshot(),
  behaviorState:{idleIndex:a.behavior.idleIndex,gate:copy(a.behavior.gate),rules:a.behavior.rules.map(r=>({id:r.spec.id,...Object.fromEntries(fields.filter(k=>r[k]!==undefined).map(k=>[k,copy(r[k])])),...(r.manualOverride!==undefined?{manualOverride:r.manualOverride}:{}),cycles:Object.fromEntries(Object.keys(r).filter(k=>k.startsWith('cycle:')).map(k=>[k,copy(r[k])]))}))},
  relation104:copy([...a.behavior.relation104Values]),appearance:copy(a.appearance.state),censored:Boolean(a.engine.runner.censored),
  drags:[...a.drags.rules.values()].map(r=>({id:r.spec.id,x:r.x,y:r.y,direct:r.direct?Object.fromEntries(['value','target','from','elapsed'].map(k=>[k,r.direct[k]])):null,values:copy(r.values),revertRemaining:r.revertRemaining,reverting:r.reverting,writeParameter:r.writeParameter})),
  progress:a.drags.progressRules.map(r=>({id:r.spec.id,...Object.fromEntries(['value','target','from','elapsed','sample','ticks','fired'].map(k=>[k,r[k]]))}))
 };
}
export function restoreInteractionControls(a,state){
 const index=Number(/^idle(\d+)$/.exec(a.engine.state.idlePoseId)?.[1]||0),samePose=!state.idle||state.idle===a.engine.state.idlePoseId;
 const skip=spec=>!samePose&&(spec.revertIdle===true||spec.revertIdle?.includes?.(index));
 a.behavior.clearManualOverrides();
 for(const saved of state.behaviorState?.rules||state.behavior||[]){
  const r=a.behavior.rules.find(r=>r.spec.id===saved.id);if(!r||skip(r.spec))continue;
  if(state.behaviorState){for(const key of fields)if(saved[key]!==undefined)r[key]=copy(saved[key]);for(const key of Object.keys(r))if(key.startsWith('cycle:'))delete r[key];Object.assign(r,copy(saved.cycles||{}));}
  else{r.value=r.from=saved.value;r.target=saved.target??saved.value;r.elapsed=0;}
  // Older queued exports used the original feature's field name.
  if (r.manualOverride !== undefined) r.manualOverride = (saved.manualOverride ?? saved.manualStockings) === true;
 }
 if(samePose&&state.behaviorState?.gate)a.behavior.gate=copy(state.behaviorState.gate);
 a.behavior.idleIndex=index;a.behavior.lastTime=a.model.elapsedTime;a.behavior.tickDebt=0;a.behavior.firstTick=false;
 for(const[id,saved]of state.relation104||[]){const r=a.behavior.relation104Values.get(id);if(r&&Number.isFinite(saved.value))Object.assign(r,copy(saved));}
 a.drags.reset();
 for(const saved of state.drags||[]){const spec=a.config.config.skin?.drags.find(s=>s.id===saved.id);if(!spec||skip(spec))continue;const r=a.drags.restoreRule(spec,copy(saved));for(const key of ['revertRemaining','reverting','writeParameter'])if(saved[key]!==undefined)r[key]=saved[key];}
 for(const saved of state.progress||[]){const r=a.drags.progressRules.find(r=>r.spec.id===saved.id);if(r&&!skip(r.spec))for(const key of ['value','target','from','elapsed','sample','ticks','fired'])if(saved[key]!==undefined)r[key]=saved[key];}
 a.drags.lastTime=a.model.elapsedTime;a.drags.tickDebt=0;a.drags.firstTick=false;
 for(const[key,stateName]of Object.entries(state.appearance||{}))if(Object.hasOwn(a.appearance.config[key]?.states||{},stateName))a.appearance.state[key]=stateName;
 if(typeof state.censored==='boolean')a.engine.runner.censored=state.censored;
}
export function installExportCurrentState(a,host){
 a.snapshotExportState=()=>({version:2,...interactionSnapshot(a),layerEffects:{parts:{...a.rawParts},meshes:{...a.rawMeshes}}});
 a.restoreExportState=async(state,applyLayerEffects=true,applyCurrentState=true)=>{
  applyLayerEffects=host.applyLayerEffects!==false&&applyLayerEffects;
  if(!applyLayerEffects)a.layers.reset();
  else if(state.layerEffects){a.layers.reset();Object.assign(a.rawParts,state.layerEffects.parts||{});Object.assign(a.rawMeshes,state.layerEffects.meshes||{});}
  a.exportInteractionState=applyCurrentState?copy(state):null;
  if(!applyCurrentState){a.drags.reset();a.behavior.reset();a.appearance.reset();return true;}
  if(state.idle&&a.engine.pose(state.idle))await a.engine.switchIdlePose(state.idle,{transition:null});
  restoreInteractionControls(a,state);return true;
 };
 a.applyExportCurrentState=options=>{
  a.exportCurrentStateRequested=options.applyCurrentState!==false;a.exportCurrentStateApplied=a.exportCurrentStateRequested&&!!a.exportInteractionState;
  if(a.exportCurrentStateApplied)restoreInteractionControls(a,a.exportInteractionState);
  else if(!a.exportCurrentStateRequested){
   // Pose entry clips can write the UI/weather toggle channels themselves.
   // Without retained state, use authored toggle defaults after entry while
   // keeping the pose's listener state and movement intact.
   for(const r of a.behavior.rules)if(r.spec.trigger?.type===2&&r.spec.trigger.target!==undefined){r.value=r.target=r.from=r.spec.start??0;r.elapsed=0;}
   a.behavior.clearManualOverrides();
  }
 };
 a.exportStateReport=()=>({requested:a.exportCurrentStateRequested!==false,available:!!a.exportInteractionState,applied:!!a.exportCurrentStateApplied,behavior:a.behavior.snapshot(),drags:[...a.drags.rules.values()].map(r=>({id:r.spec.id,param:r.spec.param,value:r.direct?.value,values:copy(r.values)})),appearance:copy(a.appearance.state)});
}

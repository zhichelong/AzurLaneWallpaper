export function installExportTimingInfo(a){
 let base;
 a.exportTimingInfo=()=>{
  if(!a.analysis||!a.config)return null;
  base??={motions:Object.fromEntries(Object.entries(a.analysis.groups).map(([name,g])=>[name,{name,duration:g.motions[0]?.duration||0,fps:g.motions[0]?.fps||0}])),poses:Object.fromEntries(Object.entries(a.config.config.idlePoses||{}).map(([id,p])=>[id,p.motionGroup])),targets:Object.fromEntries((a.config.config.skin?.drags||[]).filter(s=>Number.isInteger(s.idle)).flatMap(s=>(Array.isArray(s.trigger?.action)?s.trigger.action:[s.trigger?.action]).filter(Boolean).map(id=>[id,s.idle===0?a.config.config.defaultState.idlePose:'idle'+s.idle])))};
  return {...base,current:a.engine.state.idlePoseId,censored:Boolean(a.engine.runner.censored)};
 };
}

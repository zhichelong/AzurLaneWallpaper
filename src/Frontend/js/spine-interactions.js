const values=value=>value==null?[]:Array.isArray(value)?value:[value];
const matches=(value,current)=>value==null||values(value).includes(current);
const randomValue=(value,random)=>{const list=values(value);return list[Math.min(list.length-1,Math.floor(random()*list.length))];};
// Painting hit IDs shared by the game's assistant configuration.
const paintingTouchParts={1:'TouchSpecial',2:'TouchBody',3:'TouchHead',11:'TouchSpecial',22:'TouchBody',33:'TouchHead'};
const actionForHit={TouchBody:'touch_body',TouchHead:'touch_head',TouchSpecial:'touch_special'};

export function spineActionCueTime(clip){
 const event=clip?.timelines?.flatMap(timeline=>timeline.events||[]).find(event=>event?.data?.name==='action');
 return Number.isFinite(event?.time)?Math.max(0,event.time):0;
}

export function spineHitBounds(area){
 const [x,y]=area.position||[],[w,h]=area.size||[],[px,py]=area.pivot||[.5,.5];
 const [rx,ry]=area.rootPosition||[0,0],[sx,sy]=area.scale||[1,1];
 if(![x,y,w,h,px,py,rx,ry,sx,sy].every(Number.isFinite)||w<=0||h<=0||sx===0||sy===0)return null;
 const left=rx+x-w*px,bottom=ry+y-h*py;
 return {x:left+Math.min(0,w*sx),y:bottom+Math.min(0,h*sy),width:w*Math.abs(sx),height:h*Math.abs(sy)};
}

export function createSpineInteractionRules(model, descriptor, hasAnimation, random=Math.random){
 const rules=descriptor?.interaction||{};
 const drag=rules.drag_data;
 const entries=Array.isArray(drag?.config_client)?drag.config_client:[];
 const matchesState=(rule,context)=>matches(rule.idle,context.idle)&&matches(rule.skin,context.skin)
   && (typeof rule.favor!=='number'||rule.favor<=context.affinity);
 const areas=values(model?.hitAreas).map(area=>({...area,rect:spineHitBounds(area)})).filter(area=>typeof area.name==='string'&&area.rect);
 const authored=new Set(entries.filter(entry=>entry&&typeof entry==='object').map(entry=>entry.hit).filter(Boolean));
 const declaredAreas=values(rules.hit_area);
 if(entries.some(rule=>rule&&typeof rule==='object'&&!rule.hit))declaredAreas.forEach(name=>authored.add(name));
 const matchesHit=(rule,name)=>rule.hit?rule.hit===name:!declaredAreas.length||declaredAreas.includes(name);
 const standard={touch_head:'headtouch',touch_body:'touch',touch_special:'touch2',TouchHead:'headtouch',TouchBody:'touch',TouchSpecial:'touch2',event_login:'login',event_complete:'expedition',event_wedding:'propose'};
 const defaultIdle=values(entries.find(rule=>rule?.is_default)?.idle)[0];
 const idleClips=new Set(['normal',defaultIdle,rules.hx_idle,
  ...entries.filter(rule=>rule&&typeof rule==='object').flatMap(rule=>[...values(rule.idle),...values(rule.change_idle)])]);
 const eventName=name=>standard[name]||name;
 function allowed(action,context){
  return !values(rules.action_enable).some(gate=>(gate?.name===context.idle||gate?.name===context.action)&&values(gate.ignore).includes(action));
 }
 function fallback(name,context){
  if(authored.has(name))return null;
  const action=actionForHit[paintingTouchParts[name]||name]||name;
  if(!allowed(action,context))return null;
  const event=standard[action]||standard[name];
  const clips=hasAnimation(action)?[action]:[];
  if(!clips.length&&(!event||!(descriptor?.dialogue?.[event]||descriptor?.expressions?.standard?.[event])))return null;
  return {clips,event,nextIdle:context.idle};
 }
 function resolve(hit,context,dragged){
  const name=hit.name;
  if(!allowed(name,context))return null;
  if(drag?.type===3&&dragged&&entries.length&&entries.every(entry=>typeof entry==='string')){
   const clips=entries.filter(hasAnimation);
   if(clips.length)return {clips,nextIdle:context.idle};
  }
  for(const rule of entries){
   if(!rule||typeof rule!=='object'||!matchesHit(rule,name)||rule.active===false||
      !matchesState(rule,context)||(rule.click===true&&dragged)||(rule.click===false&&!dragged))continue;
   let clip,next;
   if(Array.isArray(rule.action)&&Array.isArray(rule.change_idle)){
    const index=Math.min(rule.action.length-1,Math.floor(random()*rule.action.length));
    clip=rule.action[index];next=rule.change_idle[index];
   }else if(Array.isArray(rule.idle)&&Array.isArray(rule.action))clip=rule.action[rule.idle.indexOf(context.idle)];
   clip??=randomValue(rule.action,random);next??=randomValue(rule.change_idle,random);
   if(clip&&(!hasAnimation(clip)||!allowed(clip,context)))continue;
   const chosen=randomValue(rule.event,random);
   const event=standard[chosen]||chosen||standard[clip]||standard[paintingTouchParts[name]||name];
   if(clip||event||next||rule.skin_change)return {clips:clip?[clip]:[],event,nextIdle:next||context.idle,skin:rule.skin_change,
    ...(Number.isFinite(rule.limitTime)?{cooldown:rule.limitTime}:{})};
  }
  return dragged?null:fallback(name,context);
 }
 function gestures(area,context){
  if(!allowed(area.name,context))return {click:false,drag:false};
  // Inspect availability without consuming random action selections.
  const eligible=entries.filter(rule=>rule&&typeof rule==='object'&&matchesHit(rule,area.name)&&rule.active!==false&&matchesState(rule,context)&&
    (values(rule.action).some(action=>hasAnimation(action)&&allowed(action,context))||rule.event||rule.skin_change||rule.change_idle));
  return {
   click:eligible.some(rule=>rule.click!==false)||Boolean(fallback(area.name,context)),
   drag:eligible.some(rule=>rule.click!==true)||drag?.type===3&&entries.some(entry=>typeof entry==='string'&&hasAnimation(entry))
  };
 }
 function active(area,context){
  const g=gestures(area,context);
  return g.click||g.drag;
 }
 function expressionFor(event,idle){
  const name=standard[event]||event;
  const expression=descriptor?.expressions?.standard?.[name];
  const offsets=values(rules.multiple_face).find(row=>Array.isArray(row)&&row[0]===idle);
  return typeof expression==='string'&&offsets&&Number.isFinite(Number(expression))&&expression
    ? String(Number(expression)+Number(offsets[1]||0)):expression;
 }
 function dialogueFor(event){
  const name=eventName(event);
  const main=/^main_(\d+)$/.exec(name);
  return descriptor?.dialogue?.[name]??(main&&typeof descriptor?.dialogue?.main==='string'
    ?descriptor.dialogue.main.split('|')[Number(main[1])-1]:undefined);
 }
 function selectAnimation(name,context,startup){
  const base=name.replace(/_hx$/,'');
  if(idleClips.has(base)||base===startup)return {idle:base};
  for(const rule of entries){
   if(!rule||typeof rule!=='object'||rule.active===false||!matchesState(rule,context))continue;
   const index=values(rule.action).indexOf(base);
   if(index<0)continue;
   return {
    clips:[name],event:eventName(values(rule.event)[index]??values(rule.event)[0]??base),
    nextIdle:values(rule.change_idle)[index]??values(rule.change_idle)[0]??context.idle,skin:rule.skin_change
   };
  }
  return {clips:[name],event:eventName(base),nextIdle:context.idle};
 }
 return {areas,active,gestures,resolve,expressionFor,dialogueFor,selectAnimation,defaultIdle,censoredIdle:rules.hx_idle};
}

import {HitTester} from './hit-tester.js';
import {InteractionResolver} from './interaction-resolver.js';
import {collectHitAreas, loadInteractionConfig} from './interaction-config.js';
import {coreInventory} from './model-analyzer.js';
import {guideClickRules, isLatchedGuideSwitch, variableGuideCatalog} from './variable-switches.js';
import {sampleCurve} from './motion-repeat.js';
import {BehaviorState} from './behavior-state.js';
import {InteractionEngine} from './interaction-engine.js';
import {fetchJson} from './utils.js';

const viewport = {width:1920, height:1080};
const durations = [0, .25, .5, .75];
const cubism = PIXI.live2d;
cubism.CubismConfig.setOpacityFromMotion = true;
const log = {info(){},warn(){}};
const bridge = window.chrome.webview;

async function scan({modelUrl, rootUrl}) {
  const [model3, hits] = await Promise.all([
    fetchJson(modelUrl).catch(error=>{throw Error('model3: '+error);}),
    fetchJson(new URL('hits.json', rootUrl)).catch(()=>({})),
  ]);
  const runtime = cubism.Live2DFactory.findRuntime(model3);
  if (!runtime) throw Error('Unsupported Cubism model');
  await runtime.ready();
  const refs = model3.FileReferences;
  const resourceOrigin = new URL(rootUrl).origin;
  const resourceUrl = file => {
    const url = new URL(file, modelUrl);
    if (url.origin !== resourceOrigin) throw Error('Live2D reference is outside the resource folder');
    return url;
  };
  const response = await fetch(resourceUrl(refs.Moc), {cache:"no-store"});
  if (!response.ok) throw Error('MOC ' + response.status);
  const moc = cubism.CubismMoc.create(await response.arrayBuffer());
  let core;
  try {
    core = moc.createModel();
    collectHitAreas(model3, core, hits);
    const inventory = coreInventory(core);
    const ranges = Object.fromEntries(inventory.parameters.map(({id,min,max})=>[id,{min,max}]));
    const config = await loadInteractionConfig(new URL('interactions.json', rootUrl), {model3,hits,core,analysis:{inventory}});
    const {parameters, parts, canvasinfo} = core._model;
    const partDefaults = parts.opacities.slice();
    const {CanvasWidth:width, CanvasHeight:height, PixelsPerUnit:unit} = canvasinfo;
    const skin = config.config.skin;
    const scale = skin ? (skin.scale ?? 52) * 1.5 * (skin.newMainScale ?? 1) / Math.max(1,unit)
      : Math.min(viewport.width/width, viewport.height/height);
    const [ox,oy] = skin?.offset ?? [0,0], [mx,my] = skin?.newMainOffset ?? [0,-10];
    const mainScale = 1.5 * (skin?.newMainScale ?? 1);
    const verticesByIndex = new Map();
    const model = {
      elapsedTime:0,
      toGlobal:({x,y})=>({x:(x-width/2)*scale+960+(skin ? mx+mainScale*ox : 0),
        y:(y-height/2)*scale+540-(skin ? my+mainScale*oy : 0)}),
      internalModel:{
        on(){}, off(){},
        getDrawableVertices(index) {
          if (verticesByIndex.has(index)) return verticesByIndex.get(index);
          const vertices = core.getDrawableVertices(index).slice();
          for (let i=0;i<vertices.length;i+=2) {
            vertices[i]=vertices[i]*unit+width/2;
            vertices[i+1]=-vertices[i+1]*unit+height/2;
          }
          verticesByIndex.set(index, vertices);
          return vertices;
        },
      },
    };
    const runner = {model, active:null, ownedParameters:new Set(), censored:false};
    const behavior = new BehaviorState({core,model,runner,skin,persistentSwitches:config.persistentSwitches});
    const engine = new InteractionEngine({model,core,runner,config:config.config,logger:log});
    engine.behavior=behavior;
    const probe = new HitTester({model,core,hits,config,canvas:{getBoundingClientRect:()=>({left:0,top:0,right:1920,bottom:1080})}});
    const resolver = new InteractionResolver({config,hitTester:probe,viewport,viewportMargin:config.config.settings?.viewportMargin ?? .25,isEnabled:hit=>engine.hasMatchingCondition(hit)});
    const {byScene, modes} = variableGuideCatalog(config, ranges, behavior.rules);
    const poses = [], clips = new Map();
    const behaviorRules = new Map(behavior.rules.map(rule=>[rule.spec,rule]));
    const versions = core._parameterIds.includes('l2d_hx') || Object.keys(refs.Motions || {}).some(id=>id.endsWith('_hx'))
      ? [false,true] : [false];
    async function load(clip) {
      const file = refs.Motions?.[clip]?.[0]?.File;
      if (!file) return null;
      if (!clips.has(file)) {
        const animation = cubism.CubismMotion.create(await fetchJson(resourceUrl(file)));
        clips.set(file, animation);
      }
      return clips.get(file);
    }
    for (const [sceneId,scene] of Object.entries(config.config.scenes)) {
      const bindings = byScene.get(sceneId);
      for (const poseId of scene.idlePoses ?? []) {
        const group = engine.pose(poseId)?.motionGroup;
        if (!group) continue;
        for (const censored of versions) {
          const clip = censored && refs.Motions?.[group+'_hx']?.length ? group+'_hx' : group;
          const motion = await load(clip);
          if (!motion) throw Error('Missing pose animation: '+clip);
          runner.active={group,clip,loop:true,motion};
          runner.censored=censored;
          const data=motion._motionData;
          const curves=data.curves.slice(0,data.curveCount).filter(curve=>curve.segmentCount && [1,2].includes(curve.type));
          for (const mode of modes) {
            const context={sceneId,idlePoseId:poseId,mode};
            const active=config.listScene(context);
            engine.state.sceneId=sceneId;
            engine.state.idlePoseId=poseId;
            engine.state.interactionMode=mode;
            const areas = new Set(), guides = new Map(), blockers = new Map();
            const clicks = new Map(active.map(hit => [hit, guideClickRules(hit)]).filter(([,rules])=>rules.length));
            const visible = () => active.filter(hit => resolver.isEnabled(hit) && resolver.isVisible(hit) && engine.canReceivePointer(hit));

            function samplePose(fraction) {
              parameters.values.set(parameters.defaultValues);
              parts.opacities.set(partDefaults);
              for (const curve of curves) {
                const value = sampleCurve(data, curve, (data.duration || 0) * fraction);
                if (curve.type === 2) core.setPartOpacityById(curve.id, value);
                else core.setParameterValueById(curve.id, value);
              }
            }

            function resetFrame(fraction) {
              samplePose(fraction);
              behavior.reset();
              behavior.idleChanged(Number(/^idle(\d+)$/.exec(poseId)?.[1] || 0));
            }

            function updateGeometry() {
              behavior.apply();
              core.update();
              verticesByIndex.clear();
            }

            function recordGuide(hit, visibleHits, opener, confirmed = false) {
              const control = engine.selectResourceRule(clicks.get(hit) ?? []);
              if (!bindings.get(hit)?.some(rule => rule.spec === control)) return;
              const key = JSON.stringify([hit.hitArea, control.param]);
              const previous = guides.get(key);
              if (previous && (!previous.opener || opener)) return;
              if (!confirmed && !probe.safePointFor(hit, context, visibleHits)) return;
              areas.add(hit.hitArea);
              guides.set(key, {variable:control.param, area:hit.hitArea, opener});
            }

            for (const fraction of durations) {
              resetFrame(fraction);
              updateGeometry();
              const base = visible();
              const openers = [];
              for (const hit of base) {
                const rule = engine.selectResourceRule(clicks.get(hit) ?? []);
                const canOpen = isLatchedGuideSwitch(rule) && ranges[rule.param] && behaviorRules.has(rule);
                if (!canOpen && areas.has(hit.hitArea) && !bindings.has(hit)) continue;
                if (!probe.safePointFor(hit, context, base)) continue;
                areas.add(hit.hitArea);
                recordGuide(hit, base, null, true);
                if (canOpen) openers.push({hit,spec:rule});
              }
              // A visible latch can reveal another group of guides without changing the idle.
              if (active.every(hit => !bindings.has(hit) || [...guides.values()].some(guide=>guide.area===hit.hitArea))) continue;
              for (const {hit, spec} of openers) {
                resetFrame(fraction);
                updateGeometry();
                const rule = behaviorRules.get(spec);
                const closedValue = rule.target;
                const applySwitch = value => {
                  behavior.setTarget(spec, spec.trigger.target, {switchValue:value});
                  behavior.activate(spec);
                  behavior.notify(2, spec.part);
                  rule.value = rule.from = rule.target;
                  // Reapply motion inputs before testing the new state.
                  samplePose(fraction);
                  updateGeometry();
                };
                applySwitch(closedValue === spec.trigger.target ? (spec.start ?? 0) : spec.trigger.target);
                const openValue = rule.target;
                const opened = visible();
                const opener = {area:hit.hitArea, ruleId:spec.id, value:openValue};
                for (const candidate of opened) recordGuide(candidate, opened, opener);
                if (!opened.includes(hit) || engine.selectResourceRule(clicks.get(hit)) !== spec ||
                    !probe.safePointFor(hit, context, opened)) continue;
                const hidden = openers.filter(candidate => candidate.hit !== hit &&
                  (!opened.includes(candidate.hit) || !probe.safePointFor(candidate.hit, context, opened)));
                if (!hidden.length) continue;

                applySwitch(closedValue);
                const restored = visible();
                for (const {hit:entry} of hidden) {
                  if (!restored.includes(entry) || !probe.safePointFor(entry, context, restored)) continue;
                  const key = JSON.stringify([entry.hitArea, spec.id, openValue]);
                  blockers.set(key, {blockedArea:entry.hitArea, area:hit.hitArea, ruleId:spec.id, openValue, value:closedValue});
                }
              }
            }
            const proven = [...guides.values()];
            poses.push({sceneId,poseId,mode,censored,label:engine.pose(poseId)?.label||poseId,sceneLabel:scene.label||sceneId,
              areas:[...areas],variables:[...new Set(proven.map(guide=>guide.variable))],guides:proven,blockers:[...blockers.values()]});
          }
        }
      }
    }
    return {poses, alternateVersion:versions.length>1};
  } finally {
    if(core) { core.release(); moc.deleteModel(core); }
    moc.release();
  }
}
window.scanInteractionIndex = async request => {
  try { bridge.postMessage({request:request.id,value:await scan(request)}); }
  catch(error) { bridge.postMessage({request:request.id,error:String(error)}); }
};

bridge.postMessage({ready:true});

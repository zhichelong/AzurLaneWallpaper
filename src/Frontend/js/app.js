import {installExportBackground} from './export-background.js';
import {loadCustomFonts} from './custom-fonts.js';
await loadCustomFonts(window.__HOST__?.resource?.customFonts||[]);
import {installLayerPicking,triangleContains} from './layer-picking.js';
import {
  applyBodyMode, forceGuide, host, isLively, isTest, wallpaperId, wallpaperUrl,
  model3Url, interactionsUrl, hitMapUrl
} from "./host.js";
import {installFlow} from './flow-runtime.js';
import {createBlackMasks} from './black-masks.js';
import {applySceneBackground} from './scene-background.js';
import {capturePalette} from './palette.js';
import {installViewControls,clampViewScale,setViewScaleRange,viewScaleLimits,cameraState,setViewOffsetPercents} from './view-controls.js';
import { Logger } from "./logger.js";
import { fetchJson, deferred } from "./utils.js";
import { analyzeModel } from "./model-analyzer.js";
import { collectHitAreas, loadInteractionConfig } from "./interaction-config.js";
import { HitTester } from "./hit-tester.js";
import { InteractionResolver } from "./interaction-resolver.js";
import { MotionRunner } from "./motion-runner.js";
import { motionProgressReporter } from './motion-progress.js';
import { AppearanceController } from "./appearance-controller.js";
import { InteractionEngine } from "./interaction-engine.js";
import { InteractionSessionController } from "./session-controller.js";
import { GuideOverlay } from "./guide-overlay.js";
import { Live2DRenderer } from "./live2d-renderer.js";
import { DragController } from "./drag-controller.js";
import { BehaviorState } from "./behavior-state.js";
import { MotionDefaults } from "./motion-defaults.js";
import { animationCatalog, animationLabel } from "./animation-catalog.js";
import { FocusController } from "./focus-controller.js";
import { AudioController } from "./audio-controller.js";
import { AutoPoses } from "./auto-poses.js";
import { LayerInspector } from './layer-inspector.js';
import {installLive2DExportFraming} from './live2d-export-framing.js';
import {installLayerAnalysis} from './layer-analysis.js';
import {synchronizeExportLoops,settleExportLoop} from './export-loop.js';
import {installExportCurrentState} from './export-current-state.js';
import {installExportTimingInfo} from './export-timing-info.js';
import {createSharedFrameStream} from './shared-frame-stream.js';
import { PhysicsInputBridge } from './physics-input-bridge.js';
import { installParameterRepeat } from './parameter-repeat.js';
import { BackgroundAudio } from "./background-audio.js";
import { Subtitles } from "./subtitles.js";
import { mergeDialogue, actionDialogue } from "./dialogue.js";
import { IdleChatter } from "./idle-chatter.js";
import { createWallpaperDetails } from "./wallpaper-details.js";
import { guideClickRules, isLatchedGuideSwitch, variableSwitches } from "./variable-switches.js";

const logger = new Logger(90);
const ready = deferred();
const hostBridge = host.webExport ? window.__ALW_WEB_BRIDGE__ : window.chrome?.webview || null;
const preferencesKey = `alw.preferences.v1:${host.resource?.id || wallpaperId}`;
function savePreferences() {
  if(host.preview)return;
  if (!alw.renderer) return;
  const w = alw.renderer.wallpaper;
  try {
    localStorage.setItem(preferencesKey, JSON.stringify({
      fit: w.fit, scale: w.scale, offsetX: w.offsetX, offsetY: w.offsetY,wheelZoom:Boolean(w.wheelZoom),dragPan:Boolean(w.dragPan),magnificationInterpolation:w.magnificationInterpolation!==false,
      offsetPercentX:w.offsetPercentX,offsetPercentY:w.offsetPercentY,renderEdge:w.renderEdge||0,
      fps: alw.renderer.app.ticker.maxFPS,
      cameraVersion: 2,background:alw.background,
      censored: Boolean(alw.engine?.runner?.censored),
      voiceVolume: alw.audio?.voice.volume ?? .5,voiceEnabled:alw.audio?.enabled!==false,voiceVariant:alw.audio?.voiceVariant,music:alw.music?.options,
      idleChatter: alw.chatter?.enabled !== false,
      idleInterval:alw.chatter?.interval||30,playbackSpeed:alw.renderer?.playbackSpeed||1,subtitles:alw.subtitles?.options,rawParts:alw.rawParts||{},rawMeshes:alw.rawMeshes||{},hideBlackMasks:alw.blackMaskPrefs?.hideBlackMasks===true,blackMasks:alw.blackMaskPrefs?.blackMasks||{},autoPoses:{enabled:alw.autoPoses?.enabled,interval:alw.autoPoses?.interval},
      mouseFollow: alw.mouseFollow, click: alw.clickEnabled,
      guide:Boolean(alw.guide?.visible),optimizeGuide: alw.guide?.optimize !== false
    }));
    if(host.resource?.id) postHost({type:'library.preferences',itemId:host.resource.id,value:JSON.parse(localStorage.getItem(preferencesKey))});
  } catch (error) { logger.warn("Preferences could not be saved", String(error)); }
}
const canvas = document.getElementById("stage");
const guideCanvas = document.getElementById("guide");
const loading = document.getElementById("loading");
const loadingText = document.getElementById("loadingText");
const errorBox = document.getElementById("error");
const errorText = document.getElementById("errorText");

const alw = {
  ready: ready.promise,
  host,
  wallpaperId,
  mode: host.mode,
  logger,
  error: null,
  model: null,
  core: null,
  renderer: null,
  engine: null,
  config: null,
  analysis: null,
  hitTester: null,
  guide: null,
  disposed: false
};
alw.settingsObserved=host.settingsObserved!==false;
window.__ALW__ = alw;
const wallpaperDetails = createWallpaperDetails({
  host, bridge:hostBridge, state:() => ({
    sceneId:alw.engine?.state.idlePoseId,
    motion:alw.engine?.runner.active?.group,
    paused:alw.renderer?.pausedState,
  }),
});

applyBodyMode();

function postHost(message) {
  try { hostBridge?.postMessage(message); } catch (_) {}
}
const motionProgress=motionProgressReporter(host.resource?.id,postHost,()=>alw.engine?.runner.timeline()??null);
let variableLocationSearch;

// The Live2D surface never renders logs. Every entry goes to the browser
// console and to the host so the independent Settings window can display it.
if(!host.preview)logger.subscribe((entry) => postHost({ type: "live2d.log", entry }));

let lastHostStatusAt = 0;
function sendHostStatus(force = false) {
  if (host.preview || !hostBridge || !alw.engine || !alw.model || (!alw.settingsObserved&&!force)) return;
  const now = performance.now();
  if (!force && now - lastHostStatusAt < 500) return;
  lastHostStatusAt = now;
  const status = alw.engine.status();
  const settings = {hideBlackMasks:alw.blackMaskPrefs?.hideBlackMasks===true,blackMasks:alw.blackMaskPrefs?.blackMasks||{},background:alw.background,
    fit: alw.renderer?.wallpaper?.fit || "contain",
    renderEdge:alw.renderer?.wallpaper?.renderEdge||0,offsetPercentX:alw.renderer?.wallpaper?.offsetPercentX||0,offsetPercentY:alw.renderer?.wallpaper?.offsetPercentY||0,
    scale: Number(alw.renderer?.wallpaper?.scale) || 1,wheelZoom:Boolean(alw.renderer?.wallpaper?.wheelZoom),dragPan:Boolean(alw.renderer?.wallpaper?.dragPan),magnificationInterpolation:alw.renderer?.wallpaper?.magnificationInterpolation!==false,
    offsetX: Number(alw.renderer?.wallpaper?.offsetX) || 0,
    offsetY: Number(alw.renderer?.wallpaper?.offsetY) || 0,
    fps: alw.renderer?.app?.ticker?.maxFPS || Math.round(alw.renderer?.app?.ticker?.FPS || 0) || 60,
    paused: Boolean(alw.renderer?.pausedState),
    guide: Boolean(alw.guide?.visible),
    optimizeGuide: alw.guide?.optimize !== false,
    inactive: Boolean(alw.guide?.showInactive),
    mouseFollow: Boolean(alw.mouseFollow),
    click: Boolean(alw.clickEnabled),
    censored: Boolean(alw.engine?.runner?.censored),
    audio: alw.audio?.snapshot(),music:alw.music?.snapshot(),subtitles:alw.subtitles?.options,idleInterval:alw.chatter?.interval||30,playbackSpeed:alw.renderer?.playbackSpeed||1,autoPoses:{enabled:alw.autoPoses?.enabled,interval:alw.autoPoses?.interval},heatmap:Boolean(alw.core?._model.alwHeatmap),recording:alw.recording,recorded:alw.recorded||[],
    idleChatter: alw.chatter?.enabled !== false
  };
  const resolved=alw.resolver?.resolve(alw.engine.context());
  const config = alw.config ? {
    activeHitAreas: resolved?.active.map(i=>i.hitArea)||[],
    inactiveHitAreas: resolved?.inactive.map(i=>i.hitArea)||[],
    pendingHitAreas: resolved?.pending.map(i=>i.hitArea)||[],
    viewerMappings: alw.listViewerMappings ? alw.listViewerMappings() : [],
    animations: alw.animations || [],
    exportTiming: alw.exportTimingInfo?.(),
    errors: alw.config.errors || [],
    warnings: alw.config.warnings || []
  } : null;
  const variables = alw.variables ? {itemId:host.resource.id, ...alw.variables.snapshot()} : null;
  postHost({ type: "live2d.status", status: { mode: host.mode, wallpaperId, title: alw.wallpaper?.title || wallpaperId, engine: status, model: alw.renderer?.metrics(), settings, config, variables } });
}

function setLoadingText(text) {
  if (loadingText) loadingText.textContent = text;
}

function showError(error) {
  const message = error?.stack || error?.message || String(error);
  alw.error = message;
  logger.error("FATAL", message);
  if (loading) loading.hidden = true;
  if (errorBox) errorBox.hidden = false;
  if (errorText) errorText.textContent = message;
  ready.reject(error);
}

function updateStatus(status) {
  alw.lastStatus = status;
  sendHostStatus();
}

function bindShortcuts() {
  if (host.webExport) return;
  window.addEventListener("keydown", (event) => {
    if (event.target && /input|textarea|select/i.test(event.target.tagName)) return;
    if (event.key === "g" || event.key === "G") {
      alw.guide?.toggle();
      sendHostStatus(true);
    } else if (event.key === "F10" || ((event.ctrlKey || event.metaKey) && event.key === ",")) {
      event.preventDefault();
      postHost({ type: "host.openSettings" });
    } else if (event.key === " ") {
      event.preventDefault();
      alw.setPaused?.(!alw.renderer?.pausedState);
      sendHostStatus(true);
    }
  });
  if (!isLively) {
    canvas.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      postHost({ type: "host.openSettings" });
    });
  }
}

async function goToVariablePose(target) {
  const {engine, renderer} = alw;
  const {sceneId, idlePoseId} = engine.context();
  if (sceneId!==target.sceneId || idlePoseId!==target.poseId || engine.pending) {
    if (renderer.pausedState) alw.setPaused(false);
    await engine.enterScene(target.sceneId,{idlePose:target.poseId, reason:'variable goto', fadeIn:0});
  }
  if (!target.opener) return;
  function clickableRule(step) {
    const hit = alw.config.find(engine.context(), step.area);
    const rule = hit && engine.selectResourceRule(guideClickRules(hit));
    return rule?.id === step.ruleId && isLatchedGuideSwitch(rule) && alw.getSafePoint(step.area) ? rule : null;
  }

  async function applyStep(step, rule) {
    if (renderer.pausedState) alw.setPaused(false);
    const result = await engine.executeResourceRule(rule, {switchValue:step.value});
    return result.result === 'SUCCESS';
  }

  let opened = false;
  const deadline = performance.now() + 6000;
  const closed = new Set();
  while (performance.now() < deadline) {
    if (alw.disposed || engine.state.sceneId!==target.sceneId || engine.state.idlePoseId!==target.poseId)
      return;
    if (!engine.runner.isTransitioning && !engine.pending) {
      if (alw.getSafePoint(target.area)) return;
      if (!opened) {
        const opener = clickableRule(target.opener);
        if (opener) {
          opened = await applyStep(target.opener, opener);
        } else {
          for (const blocker of target.blockers) {
            const state = engine.behavior.rules.find(rule => rule.spec.id === blocker.ruleId);
            if (!state || closed.has(blocker.ruleId) || state.target !== blocker.openValue) continue;
            const rule = clickableRule(blocker);
            if (rule && await applyStep(blocker, rule)) {
              closed.add(blocker.ruleId);
              break;
            }
          }
        }
      }
    }
    await new Promise(resolve=>setTimeout(resolve,32));
  }
  throw Error('The guide opener is unavailable in the target pose');
}

async function handleHostCommand(message) {
  if (!message || message.type !== "runtime.command") return;
  const command = String(message.command || "");
  const value = message.value;
  const settings = alw.config?.config?.settings || {};
  try {
    if(command==='flow.image'){alw.flow?.image(value);return;}
    if(command==='flow.observe'){alw.flow?.observe(value);return;}
    if(command==='flow.go'){await alw.flow?.go(value);return;}
    if(command==='variable.index'){
      if(alw.variables && value?.itemId===host.resource.id){
        alw.variables.setIndex(value.index ?? null);
        sendHostStatus(true);
      }
      return;
    }
    if(command==='variable.locations'){
      if(!alw.variables || value?.itemId!==host.resource.id || typeof value.name!=='string' || typeof value.request!=='string')return;
      const targets=alw.variables.locations(value.name);
      variableLocationSearch={request:value.request,name:value.name};
      postHost({type:'variable.locations',itemId:host.resource.id,request:value.request,targets});
      return;
    }
    if(command==='variable.goto'){
      if(!alw.variables || value?.itemId!==host.resource.id || value.request!==variableLocationSearch?.request)return;
      const target=alw.variables.locations(variableLocationSearch.name).find(row=>row.sceneId===value.sceneId && row.poseId===value.poseId);
      if(!target)return;
      try{
        await goToVariablePose(target);
      }catch(error){
        logger.warn('Variable scene jump failed',String(error));
        postHost({type:'variable.goto.result',itemId:host.resource.id,error:'无法跳转到该互动场景。'});
      }
      return;
    }
    if(command==='variable.toggle'){
      if(alw.variables && value?.itemId===host.resource.id && typeof value.name==='string' &&
          typeof value.enabled==='boolean' && alw.variables.toggle(value.name, value.enabled)){
        if(alw.renderer.pausedState){
          alw.model.internalModel.update(0,alw.model.elapsedTime);
          alw.renderer.app.renderer.render(alw.renderer.app.stage);
        }
        sendHostStatus(true);
      }
      return;
    }
    if(command==='motion.progress.observe'){if(!host.preview)motionProgress.observe(value);return;}
    if(command==='motion.seek'){
      if(!host.preview&&value?.itemId===host.resource?.id&&Number.isSafeInteger(value.reply)){
        if(alw.engine?.runner.seek(value)){
          alw.audio?.stop();
          alw.model.internalModel.update(0,alw.model.elapsedTime);
          alw.renderer.app.renderer.render(alw.renderer.app.stage);
        }
        motionProgress.update(value.reply);
      }
      return;
    }
    if(await alw.blackMasks?.command(command,value))return;
    if(command==='layer.pick'){alw.layerPicking.command(value);return;
    }else if(command==='settings.observe'){alw.settingsObserved=Boolean(value);if(value)sendHostStatus(true);else motionProgress.observe(false);return;
    }else if (command === "request.status") {
      sendHostStatus(true);
      return;
    }
    if(command==='set.fontFaces'){await loadCustomFonts(value);return;}
    if(command==='background.palette'){alw.background=applySceneBackground({...alw.background,...await capturePalette(alw.capture({resolution:'512'})),mode:'palette'});savePreferences();
    }else if(command==='set.background'){alw.background=applySceneBackground({...alw.background,...value});
    } else if(command==='toggle.paused'){alw.setPaused(!alw.renderer.pausedState);
    } else if(command==='set.autoPoses'){alw.autoPoses.configure(value);
    } else if(command==='record.start'){alw.recorded=[];alw.recording=true;
    } else if(command==='record.stop'){alw.recording=false;
    } else if(command==='request.inventory'){postHost({type:'live2d.status',inventory:alw.getInventory()});
    } else if(command==='layer.heatmap'){alw.core._model.alwHeatmap=Boolean(value);
    } else if(command==='layer.preview'){alw.layers.request(value);
    } else if(command==='layer.select'){alw.layers.select(value);
    } else if(command==='layer.batch'){
      if(!Array.isArray(value.members)||value.members.length>10000)throw Error('组成员数量无效');
      for(const member of value.members)alw.layers.edit(member.kind,member.id,value.opacity,false);
      alw.renderer.app.renderer.render(alw.renderer.app.stage);
      postHost({type:'live2d.status',inventory:alw.getInventory()});
    } else if(command==='layer.edit'){alw.layers.edit(value.kind,value.id,value.opacity);postHost({type:'live2d.status',inventory:alw.getInventory()});
    } else if(command==='layer.opacity'){
      if(alw.core.getPartIndex(String(value.id))<0)throw new Error('部件不存在');
      alw.rawParts[String(value.id)]=Math.max(0,Math.min(1,Number(value.opacity)));
    } else if(command==='layer.reset'){alw.layers.reset();postHost({type:'live2d.status',inventory:alw.getInventory()});
    } else if (command === "set.paused") {
      alw.setPaused?.(Boolean(value));
    } else if (command === "audio.play") {
      await alw.audio.preview(String(value));
    } else if (command === "audio.stop") {
      alw.audio.stop();
    } else if(command==='audio.reload'){
      await alw.audio.reload(value);host.resource.audioUrl=value.audioUrl;host.resource.dialogueUrl=value.dialogueUrl;
    } else if(command==='set.voiceVariant'){
      if(!alw.audio.manifest?.variants?.[value])throw Error('请先下载这套配音');alw.audio.selectVariant(value);
    } else if (command === "export.screenshot") {
      let dataUrl = alw.capture?.({ resolution: value?.resolution || 'native' });
      if (!dataUrl) throw new Error("Renderer did not produce an image");
      dataUrl=await alw.compositeBackground(dataUrl,value?.background);
      postHost({ type: "live2d.capture", dataUrl, resourceName: wallpaperId, exportOptions:value });
    } else if (command === "set.guide") {
      alw.guide?.setVisible(Boolean(value));
    } else if (command === 'set.optimizeGuide') {
      if (alw.guide) { alw.guide.optimize = Boolean(value); alw.guide.lastDraw = 0; alw.guide.draw(); }
    } else if (command === "set.inactive") {
      if (alw.guide) alw.guide.showInactive = Boolean(value);
      if (value && alw.guide && !alw.guide.visible) alw.guide.setVisible(true);
    } else if (command === "set.mouseFollow") {
      alw.mouseFollow = Boolean(value);
    } else if (command === "set.click") {
      alw.clickEnabled = Boolean(value);
    } else if (command === "set.voiceVolume") {
      alw.audio?.setVolume(Number(value)/100);
    } else if(command==='set.defaultMusic'){await alw.music.setDefault(value.file,value.reload);return;
    } else if(command==='set.music'){await alw.music.configure(value);
    } else if(command==='set.voiceEnabled'){alw.audio.enabled=Boolean(value);if(!value)alw.audio.stop();
    } else if(command==='set.playbackSpeed'){
      alw.renderer.playbackSpeed=Math.max(.1,Math.min(3,Number(value)||1));
    } else if(command==='set.idleInterval'){
      alw.chatter.setInterval(value);
    } else if(command==='set.subtitles'){
      alw.subtitles.configure(value);
    } else if (command === "set.idleChatter") {
      alw.chatter?.setEnabled(Boolean(value));
    } else if (command === "set.censored") {
      alw.engine.runner.censored = Boolean(value);
      await alw.engine.startIdle(alw.engine.state.idlePoseId, { reason: 'costume version' });
    } else if (command === "set.fit" && alw.renderer) {
      alw.renderer.wallpaper.fit = ['game', 'cover', 'contain','width','height'].includes(value) ? value : 'game';
      if (!host.webExport) alw.renderer.wallpaper.scale=1;
      alw.renderer.resize();
    } else if (command === "set.wheelZoom" || command === "set.dragPan") {
      alw.renderer.wallpaper[command.slice(4)]=Boolean(value);if(!value)alw.viewControls?.cancel();
    } else if(command==='set.magnificationInterpolation'&&alw.renderer){
      alw.renderer.wallpaper.magnificationInterpolation=Boolean(value);alw.renderer.setMagnificationInterpolation();alw.renderer.app.renderer.render(alw.renderer.app.stage);
    } else if (command === "set.zoomRange" && alw.renderer) {
      setViewScaleRange(value);alw.renderer.wallpaper.scale=clampViewScale(alw.renderer.wallpaper.scale);alw.renderer.resize();
    } else if (command === "set.scale" && alw.renderer) {
      alw.renderer.wallpaper.scale = clampViewScale(value);
      alw.renderer.resize();
    } else if(command==='set.renderEdge'){alw.renderer.wallpaper.renderEdge=[0,4096,2560,2048,1920,1024].includes(Number(value))?Number(value):0;alw.renderer.resize();
    } else if(command==='set.offsetPercent'){setViewOffsetPercents(alw.renderer.wallpaper,value);alw.renderer.resize();
    } else if (command === "set.offset" && alw.renderer && value && typeof value === "object") {
      delete alw.renderer.wallpaper.offsetPercentX;delete alw.renderer.wallpaper.offsetPercentY;
      alw.renderer.wallpaper.offsetX = Number(value.x) || 0;
      alw.renderer.wallpaper.offsetY = Number(value.y) || 0;
      alw.renderer.resize();
    } else if (command === "set.fps" && alw.renderer?.app) {
      alw.renderer.app.ticker.maxFPS = Math.max(10, Math.min(144, Number(value) || 0));
    } else if (command === "center.view" && alw.renderer?.model) {
      const {wallpaper,model,viewport}=alw.renderer;
      wallpaper.offsetX=wallpaper.offsetY=0;
      delete wallpaper.offsetPercentX;delete wallpaper.offsetPercentY;
      alw.renderer.layout();
      wallpaper.offsetX=viewport.width/2-model.x;wallpaper.offsetY=viewport.height/2-model.y;
      wallpaper.offsetPercentX=100*wallpaper.offsetX/viewport.width;wallpaper.offsetPercentY=100*wallpaper.offsetY/viewport.height;
      alw.renderer.layout();
      alw.renderer.app.renderer.render(alw.renderer.app.stage);
    } else if (command === "reset.view" && alw.renderer) {
      alw.renderer.wallpaper.scale = host.resource?.defaultPreferences?.scale ?? 1;
      alw.renderer.wallpaper.offsetX = 0;
      alw.renderer.wallpaper.offsetY = 0;
      alw.renderer.wallpaper.offsetPercentX=0;alw.renderer.wallpaper.offsetPercentY=0;
      alw.renderer.wallpaper.fit = host.resource?.defaultPreferences?.fit || (alw.renderer.skin ? 'game' : 'contain');
      alw.renderer.resize();
    } else if (command === "reset.pose" && alw.engine) {
      await alw.resetPose();
    } else if (command === "animation.pose") {
      await alw.engine.switchIdlePose(String(value));
    } else if (command === "animation.play") {
      const item = alw.animations?.find(item => item.id === value && item.category !== 'pose');
      if (item) await alw.engine.playTransient(item.id, { priority: 'force', bypassGate: true });
    } else if (command === "test.viewerMapping" && alw.testViewerMapping) {
      await alw.testViewerMapping(String(value));
    } else if (command === "set.interactionMode" && alw.engine) {
      alw.engine.setInteractionMode(String(value || "default"));
    } else {
      logger.warn("UNKNOWN SETTINGS COMMAND", { command, value });
    }
    if(!['layer.preview','layer.select','request.inventory'].includes(command))savePreferences();
    logger.info(`HOST COMMAND ${command}`, { value, settings });
    sendHostStatus(true);
  } catch (error) {
    if(command==='layer.preview')postHost({type:'layer.preview',wallpaperId:host.resource.id,requestId:value?.requestId,error:String(error)});
    logger.error("HOST COMMAND failed", { command, error: String(error) });
    sendHostStatus(true);
  }
}

function bindHostCommands() {
  if (!hostBridge) return;
  hostBridge.addEventListener("message", (event) => {
    handleHostCommand(event.data);
  });
}

function bindPointer({ mouseFollow }) {
  let pressed = null;
  let executing = 0;
  const releasedClicks = new Map();
  alw.isPointerBusy = () => Boolean(pressed) || releasedClicks.size > 0 || executing > 0;
  const cooldowns = new Map();
  alw.clearPointerCooldowns = () => { cooldowns.clear(); releasedClicks.clear(); };
  alw.clampPointerCooldowns = () => {
    const deadline = (alw.model?.elapsedTime || 0) + 200;
    for (const [id, until] of cooldowns) cooldowns.set(id, Math.min(until, deadline));
  };
  const execute = async (hit) => {
    const now = alw.model?.elapsedTime || 0;
    if (now < (cooldowns.get(hit.interaction.id) || 0)) return;
    cooldowns.set(hit.interaction.id, now + (hit.interaction.cooldown || 0) * 1000);
    executing++;
    try { await alw.engine.handleInteraction(hit.interaction, hit, alw.engine.state.sceneId); }
    catch (error) { logger.error("interaction failed", String(error)); }
    finally { executing--; }
  };
  alw.updatePointerClicks = () => {
    const now = alw.model?.elapsedTime || 0;
    for (const [id, queued] of releasedClicks) {
      if (now < queued.at) continue;
      releasedClicks.delete(id);
      if (alw.clickEnabled && queued.pose === alw.engine.state.idlePoseId && now-queued.at <= 100) execute(queued.hit);
    }
  };
  alw.mouseFollow = mouseFollow !== false;
  alw.clickEnabled = alw.config?.config?.settings?.click !== false;
  if (isTest) {
    logger.info("TEST MODE: OS pointer input is ignored; use __ALW__.performHitArea/performHitAt");
    return;
  }
  canvas.addEventListener("pointermove", (event) => {
    if (pressed && event.pointerId === pressed.pointerId) alw.drags?.move(event.clientX, event.clientY);
    alw.focus?.setPointer(event.clientX, event.clientY);
    if (!alw.hitTester || !alw.engine) return;
    const hit = alw.hitTester.hitTest(event.clientX, event.clientY, alw.engine.context());
    alw.guide?.setHover(hit);
    canvas.style.cursor = hit ? "pointer" : "default";
  });
  canvas.addEventListener("pointerleave", () => {
    alw.focus?.clearPointer();
    alw.guide?.setHover(null);
    canvas.style.cursor = "default";
  });
  canvas.addEventListener("pointerdown", async (event) => {
    if (event.button !== 0 || !alw.clickEnabled || !alw.hitTester || !alw.engine) return;
    const hit = alw.hitTester.hitTest(event.clientX, event.clientY, alw.engine.context());
    if (!hit) {
      logger.info("NO_ACTION (no configured HitArea)", {
        x: Math.round(event.clientX), y: Math.round(event.clientY), scene: alw.engine.state.sceneId
      });
      return;
    }
    pressed = { hit, pointerId: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now() };
    canvas.setPointerCapture(event.pointerId);
    if (alw.drags?.press(hit.interaction, event.clientX, event.clientY)) return;
    if (hit.interaction.pointerPhase !== "up") await execute(hit);
  });
  canvas.addEventListener("pointerup", (event) => {
    if (!pressed || event.pointerId !== pressed.pointerId) return;
    const p = pressed;
    pressed = null;
    alw.drags?.release();
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    const factor = 1080 / Math.max(1, window.innerHeight);
    const clickRules=p.hit.interaction.effect.clickRules;
    const clickHit=clickRules?.length?{...p.hit,interaction:{...p.hit.interaction,effect:{type:'resourceRule',rule:clickRules[0],rules:clickRules}}}:p.hit;
    if (alw.clickEnabled && (p.hit.interaction.effect.type !== "parameterDrag" || clickRules?.length)
      && p.hit.interaction.pointerPhase === "up" && performance.now() - p.time < 500
      && Math.abs(event.clientX - p.x) * factor < 30 && Math.abs(event.clientY - p.y) * factor < 30) {
      if (clickHit.interaction.effect.type === 'resourceRule') {
        releasedClicks.set(p.hit.interaction.id, { hit:clickHit, at:(alw.model?.elapsedTime || 0)+100, pose:alw.engine.state.idlePoseId });
      } else execute(clickHit);
    }
  });
  const cancel = () => { pressed = null; alw.drags?.release(); alw.focus?.clearPointer(); };
  canvas.addEventListener("pointercancel", cancel);
  canvas.addEventListener("lostpointercapture", cancel);
  window.addEventListener("blur", cancel);
}

function bindTestApi() {
  const partIds = Array.isArray(alw.core?._partIds) ? alw.core._partIds : [];
  alw.initialPartOpacities = new Map(alw.layers.initialParts);

  alw.getInventory = () => {
    const ids = Array.isArray(alw.core?._partIds) ? alw.core._partIds : [];
    const parents = Array.from(alw.core?._model?.drawables?.parentPartIndices || []);
    const parts = ids.map((id, index) => {
      let opacity = null;
      try { opacity = alw.core.getPartOpacityByIndex(index); } catch (_) {}
      return { id,index,name: window.__ALW_CDI3__?.[id] || id, opacity,override:alw.rawParts?.[id],parentPart:ids[alw.core._model.parts.parentIndices[index]]||null,meshCount:alw.layers?.indices('parts',id).length||0 };
    });
    const drawables = [];
    const count = alw.core?.getDrawableCount?.() ?? 0;
    for (let i = 0; i < count; i++) {
      const parentIndex = parents[i];
      const bounds=alw.hitTester?.screenBoundsFor({drawableIndex:i});
      drawables.push({area:bounds?bounds.width*bounds.height:0,onScreen:!!bounds&&bounds.x<innerWidth&&bounds.y<innerHeight&&bounds.x+bounds.width>0&&bounds.y+bounds.height>0,
        override:alw.rawMeshes?.[alw.core.getDrawableId(i)],textureIndex:alw.core.getDrawableTextureIndices(i),vertexCount:alw.core.getDrawableVertexCount(i),triangleCount:alw.core.getDrawableVertexIndices(i).length/3,
        index: i,
        id: (() => { try { return alw.core.getDrawableId(i); } catch (_) { return ""; } })(),
        parentPart: parentIndex >= 0 ? ids[parentIndex] || null : null,
        ancestorParts:(()=>{const result=[],parents=alw.core._model.parts.parentIndices;let at=parentIndex;for(let n=0;at>=0&&n<=parents.length;n++,at=parents[at])result.push(ids[at]);return result;})(),
        opacity: (() => { try { return alw.core.getDrawableOpacity(i); } catch (_) { return null; } })()
      });
    }
    return {
      parts,
      drawables,
      counts: { parts: parts.length, drawables: drawables.length }
    };
  };

  alw.getStatus = () => ({
    mode: host.mode,
    wallpaperId,
    disposed: alw.disposed,
    error: alw.error,
    loaded: Boolean(alw.model),
    paused: Boolean(alw.renderer?.pausedState),
    guide: Boolean(alw.guide?.visible),
    engine: alw.engine?.status(),
    model: alw.renderer?.metrics(),
    analysis: alw.analysis ? {
      motionGroups: alw.analysis.model.motionGroupCount,
      motions: alw.analysis.model.motionCount,
      hitAreas: alw.analysis.model.hitAreaCount,
      parameterCount: alw.analysis.inventory.parameterCount,
      partCount: alw.analysis.inventory.partCount,
      drawableCount: alw.analysis.inventory.drawableCount,
      idleGroups: alw.analysis.idleGroupNames,
      appearanceConflicts: alw.analysis.appearanceConflicts,
      warnings: alw.analysis.warnings
    } : null,
    config: alw.config ? {
      interactions: alw.config.globalInteractions.length,
      errors: alw.config.errors,
      warnings: alw.config.warnings,
      manual: alw.config.config?.pendingManualMapping?.length || 0,
      activeHitAreas: alw.resolver && alw.engine ? alw.resolver.listActive(alw.engine.context()).map((i) => i.hitArea) : [],
      inactiveHitAreas: alw.resolver && alw.engine ? alw.resolver.resolve(alw.engine.context()).inactive.map((i) => i.hitArea) : [],
      pendingHitAreas: alw.resolver ? alw.resolver.resolve(alw.engine.context()).pending.map((i) => i.hitArea) : []
    } : null,
    logs: logger.export()
  });

  alw.getAnalysis = () => alw.analysis;
  alw.getConfig = () => alw.config?.config || null;
  alw.getLogs = () => logger.export();
  alw.getInactiveHitAreas = () => alw.resolver?.inactiveBounds(alw.engine?.context()) || [];
  alw.getPendingHitAreas = () => alw.resolver?.pendingBounds() || [];
  alw.listViewerMappings = () => {
    if (!alw.config || !alw.engine) return [];
    return alw.config.listAll(alw.engine.state.sceneId)
      .filter((i) => i.evidence === "CONFIRMED_BY_VIEWER" && i.effect?.targetIdle !== undefined)
      .map((i) => ({
        hitArea: i.hitArea,
        action: i.effect.motion,
        targetIdle: i.effect.targetIdle,
        status: "CONFIRMED_BY_VIEWER",
        gameEquivalence: "NEEDS_VERIFICATION",
        implemented: true
      }));
  };
  alw.testViewerMapping = async (hitArea) => {
    if (!alw.config || !alw.engine) return { result: "NO_RUNTIME" };
    const interaction = alw.config.listAll(alw.engine.state.sceneId)
      .find((i) => i.hitArea === hitArea && i.evidence === "CONFIRMED_BY_VIEWER");
    if (!interaction) return { result: "NO_VIEWER_MAPPING", hitArea };
    logger.warn("DEBUG VIEWER MAPPING (bypasses active set; not a formal click)", {
      hitArea, action: interaction.effect.motion, targetIdle: interaction.effect.targetIdle
    });
    return alw.engine.handleInteraction(interaction, { hitArea, debugMapping: true }, alw.engine.state.sceneId);
  };
  alw.getResolverState = () => {
    if (!alw.resolver || !alw.engine) return null;
    const r = alw.resolver.resolve(alw.engine.context());
    return {
      active: r.active.map((i) => ({ hitArea: i.hitArea, id: i.id, effect: i.effect, evidence: i.evidence, gameEquivalence: i.gameEquivalence })),
      inactive: r.inactive.map((i) => ({ hitArea: i.hitArea, reason: i.reason })),
      pending: r.pending.map((i) => ({ hitArea: i.hitArea, reason: i.reason }))
    };
  };
  alw.getHitAreas = () => {
    if (!alw.hitTester || !alw.engine) return [];
    return alw.hitTester.activeInteractions(alw.engine.context()).map((interaction) => {
      const point = alw.hitTester.safePointFor(interaction, alw.engine.context());
      return {
        hitArea: interaction.hitArea,
        id: interaction.id,
        effect: interaction.effect?.type,
        motion: interaction.effect?.motion || interaction.effect?.target || interaction.effect?.scene || interaction.effect?.key || null,
        priority: interaction.priority || 0,
        manual: Boolean(interaction.manual),
        bounds: alw.hitTester.screenBoundsFor(interaction),
        point
      };
    });
  };
  alw.getSafePoint = (hitArea) => {
    const interaction = alw.config?.find(alw.engine?.context(), hitArea);
    if (!interaction || !alw.hitTester) return null;
    return alw.hitTester.safePointFor(interaction, alw.engine.context());
  };
  alw.hitTest = (clientX, clientY) => {
    const hit = alw.hitTester?.hitTest(clientX, clientY, alw.engine?.context());
    return hit ? { hitArea: hit.hitArea, id: hit.interaction.id, effect: hit.interaction.effect } : null;
  };
  alw.performHit = async (hitArea) => {
    const interaction = alw.config?.find(alw.engine?.context(), hitArea);
    if (!interaction) return { result: "NO_CONFIG" };
    return alw.engine.handleInteraction(interaction, { hitArea }, alw.engine.state.sceneId);
  };
  alw.performHitArea = async (hitArea) => {
    const interaction = alw.config?.find(alw.engine?.context(), hitArea);
    if (!interaction) return { result: "NO_CONFIG", hitArea };
    const point = alw.hitTester.safePointFor(interaction, alw.engine.context());
    if (!point) return { result: "NO_SAFE_POINT", hitArea };
    const hit = alw.hitTester.hitTest(point.clientX, point.clientY, alw.engine.context());
    if (!hit || hit.hitArea !== hitArea) {
      return { result: "HIT_MISMATCH", expected: hitArea, got: hit?.hitArea || null, point };
    }
    return alw.engine.handleInteraction(hit.interaction, hit, alw.engine.state.sceneId);
  };
  alw.performHitAt = async (clientX, clientY) => {
    const hit = alw.hitTester?.hitTest(clientX, clientY, alw.engine?.context());
    if (!hit) return { result: "NO_ACTION" };
    return alw.engine.handleInteraction(hit.interaction, hit, alw.engine.state.sceneId);
  };
  alw.capture = (options = {}) => alw.renderer?.captureDataUrl("image/png", options) || null;
  alw.renderOnce = () => {
    if (!alw.model || !alw.renderer?.app) return null;
    // pixi-live2d-display only calls internalModel.update when deltaTime is
    // non-zero during _render. Use one nominal frame so part-opacity/state
    // changes are committed even while the ticker is paused.
    alw.model.update(16);
    alw.renderer.app.renderer.render(alw.renderer.app.stage);
    return true;
  };
  alw.setGuide = (visible) => alw.guide?.setVisible(visible);
  alw.toggleGuide = () => alw.guide?.toggle();
  alw.setPaused = (paused) => { alw.renderer?.setPaused(paused); alw.audio?.setPaused(paused);alw.music?.setPaused(paused); };
  alw.exportPoses=()=>Object.keys(alw.config.config.idlePoses||{}).map(id=>({id,label:alw.animations?.find(a=>a.id===id)?.label||id}));
  alw.prepareExport=async(group,options={})=>{
    alw.renderer.app.ticker.stop();clearInterval(alw.uiTimer);alw.chatter.setEnabled(false);alw.autoPoses.enabled=false;alw.audio.stop();
    alw.renderer.playbackSpeed=1;
    if(/^idle\d*$/.test(group))await alw.engine.switchIdlePose(group,{transition:null});
    else {
      const rule=alw.config.config.skin?.drags.find(rule=>rule.trigger?.type===2&&(Array.isArray(rule.trigger.action)?rule.trigger.action.includes(group):rule.trigger.action===group));
      if(rule)await alw.engine.executeResourceRule(rule,{bypassGate:true});
      else await alw.engine.playTransient(group,{bypassGate:true,priority:'force'});
    }
    let skippedEntrance=false;
    if(options.keepEntrance===false){
      const poseTarget=/^idle\d*$/.test(group)||alw.config.config.skin?.drags.some(rule=>(Array.isArray(rule.idle)?rule.idle.some(n=>Number.isInteger(n)&&n>=0):Number.isInteger(rule.idle)&&rule.idle>=0)&&rule.trigger?.type===2&&(Array.isArray(rule.trigger.action)?rule.trigger.action.includes(group):rule.trigger.action===group));
      if(poseTarget){
        let elapsed=0;while(alw.engine.pending&&elapsed<120000){const dt=1000/30;alw.renderer.beforeTick?.(dt);alw.model.update(dt);alw.renderer.app.renderer.render(alw.renderer.app.stage);await alw.engine.update();elapsed+=dt;}
        if(alw.engine.pending)throw new Error('姿态入场超时，无法生成循环');
        await alw.engine.startIdle(alw.engine.state.idlePoseId,{fadeIn:0,reason:'export loop without entrance'});
        alw.model.update(1);alw.renderer.app.renderer.render(alw.renderer.app.stage);skippedEntrance=true;
      }
    }
    alw.applyExportCurrentState(options);
    let loopPlan=null,warmup=null;
    if(skippedEntrance&&alw.engine.runner.active?.loop){
      alw.exportFps=options.fps||30;loopPlan=synchronizeExportLoops(alw,options);
      if(options.forVideo&&!options.previewRequest&&loopPlan?.duration>600&&!(options.duration>0))throw Error(`完整共同循环为 ${loopPlan.duration} 秒，超过600秒；请设置1–600秒的导出时长。指定时长可能截断循环。`);
      if(options.forVideo&&loopPlan)warmup=await settleExportLoop(alw,loopPlan,options);
    }
    alw.audio.stop();const clip=alw.engine.runner.active?.clip||group;
    const voiceEvent=alw.engine.runner.animator?.events?.[clip]?.find(event=>event.name==='OnAnimEvent')?.time||0;
    return {duration:Math.max(.1,loopPlan?.duration||alw.engine.runner.active?.duration||3),clipDuration:alw.engine.runner.active?.duration,loopPlan,warmup,state:alw.exportStateReport(),voiceEvent,skippedEntrance,loop:Boolean(alw.engine.runner.active?.loop),clip};
  };
  installExportCurrentState(alw,host);
  installExportTimingInfo(alw);
  alw.exportFrame=async(dt,resolution)=>{
    alw.renderer.beforeTick?.(dt);alw.model.update(dt);await alw.engine.update();
    return alw.capture({resolution});
  };
  alw.exportSize=resolution=>alw.renderer.exportDimensions(resolution);installExportBackground(alw);
  installLive2DExportFraming(alw);
  let pixelCapture=null;
  alw.frameStream=createSharedFrameStream({bridge:hostBridge,size:alw.exportSize,
    start:options=>{alw.renderer.app.ticker.stop();pixelCapture=alw.renderer.createPixelCapture(options.resolution,{opaqueBlack:options.opaqueBlack});},
    frame:async(pixels,dt)=>{alw.renderer.beforeTick?.(dt);alw.model.update(dt);await alw.engine.update();pixelCapture.read(pixels);},
    end:()=>{pixelCapture?.dispose();pixelCapture=null;}});
  alw.streamExport=options=>alw.frameStream.run(options);
  alw.setIdlePose = (id) => alw.engine?.switchIdlePose(String(id), { transition: null });
  alw.resetPose = async () => {
    alw.engine.runner.stop();
    alw.audio?.stop();
    alw.engine.pending = null;
    alw.engine.ruleCursors?.clear();
    alw.engine.animationRules?.clear();
    alw.clearPointerCooldowns?.();
    alw.drags.reset();
    alw.behavior.reset();
    alw.focus?.reset();
    const defaults = alw.config.config.defaultState;
    return alw.engine.enterScene(defaults.scene, { idlePose: defaults.idlePose });
  };
  alw.setPartOpacity = (part, value) => {
    if (!alw.core) return false;
    try {
      alw.core.setPartOpacityById(String(part), Math.max(0, Math.min(1, Number(value))));
      logger.warn("RAW PART OPACITY modified", { part, opacity: value, note: "debug API; not a native appearance feature" });
      return true;
    } catch (error) {
      logger.error("RAW PART OPACITY failed", String(error));
      return false;
    }
  };
  alw.resetPartOpacities = () => {
    if (!alw.core) return false;
    const ids = Array.isArray(alw.core._partIds) ? alw.core._partIds : [];
    for (let i = 0; i < ids.length; i++) {
      try { alw.core.setPartOpacityById(ids[i], alw.initialPartOpacities?.get(ids[i]) ?? 1); } catch (_) {}
    }
    logger.warn("RAW PART OPACITY restored to initial snapshot");
    return true;
  };
  alw.checkParameters = () => {
    if (!alw.core) return null;
    const ids = Array.isArray(alw.core._parameterIds) ? alw.core._parameterIds : [];
    const bad = [];
    for (let i = 0; i < alw.core.getParameterCount(); i++) {
      const value = alw.core.getParameterValueByIndex(i);
      if (!Number.isFinite(value)) bad.push({ index: i, id: ids[i], value });
    }
    return {
      count: alw.core.getParameterCount(),
      badCount: bad.length,
      bad: bad.slice(0, 20),
      appearanceValues: Object.fromEntries(
        Object.entries(alw.config?.config?.appearance || {}).map(([key, definition]) => {
          const values = {};
          if (definition.type === "partOpacity") {
            for (const part of definition.parts || []) {
              try { values[part] = alw.core.getPartOpacityById(part); } catch (_) { values[part] = null; }
            }
          } else if (definition.type === "parameter") {
            try { values[definition.parameter] = alw.core.getParameterValueById(definition.parameter); } catch (_) { values[definition.parameter] = null; }
          }
          return [key, values];
        })
      )
    };
  };
  alw.dispose = () => {
    if (alw.disposed) return;
    alw.viewControls?.dispose();
    alw.disposed = true;
    try { if (alw.uiTimer) clearInterval(alw.uiTimer); } catch (_) {}
    clearTimeout(alw.thumbnailTimer);
    wallpaperDetails?.dispose();
    try { alw.engine?.runner?.dispose(); } catch (_) {}
    try { alw.behavior?.unbind(); } catch (_) {}
    try { alw.motionDefaults?.dispose(); } catch (_) {}
    try { alw.drags?.dispose(); } catch (_) {}
    try { alw.focus?.dispose(); } catch (_) {}
    try { alw.physicsInputs?.dispose(); } catch (_) {}
    alw.flow?.dispose();
    alw.blackMasks?.dispose();
    try { alw.layerPicking?.dispose(); } catch (_) {}
    try { alw.layers?.dispose(); } catch (_) {}
    try { alw.music?.dispose(); } catch (_) {}
    try { alw.subtitles?.dispose(); } catch (_) {}
    try { alw.audio?.dispose(); } catch (_) {}
    try { alw.frameStream?.dispose(); } catch (_) {}
    try { alw.renderer?.dispose(); } catch (_) {}
    alw.model = null;
    window.__ALW_DISPOSED__ = true;
  };
}

async function boot() {
  try {
    setLoadingText("读取 wallpaper.json");
    let wallpaper = {};
    try {
      wallpaper = await fetchJson(wallpaperUrl);
    } catch (error) {
      logger.warn("wallpaper.json unavailable; using defaults", String(error));
    }
    if(host.resource && !wallpaper.title)wallpaper={...wallpaper,title:host.resource.name,fit:'game'};
    alw.wallpaper = wallpaper;
    let preferences = {};
    try { preferences = host.resource?.preferences || JSON.parse(localStorage.getItem(preferencesKey) || "{}"); } catch (_) {}
    if(host.applyLayerEffects===false){preferences={...preferences,rawParts:{},rawMeshes:{}};}
    if (preferences && typeof preferences === "object") {
      if (preferences.cameraVersion === 2 && ["game", "contain", "cover","width","height"].includes(preferences.fit)) wallpaper.fit = preferences.fit;
      wallpaper.magnificationInterpolation=preferences.magnificationInterpolation!==false;
      for(const key of ['offsetPercentX','offsetPercentY','renderEdge'])if(Number.isFinite(preferences[key]))wallpaper[key]=preferences[key];
      for(const key of ["wheelZoom","dragPan"])wallpaper[key]=preferences[key]===true;
      for (const [key, min, max] of [["scale", viewScaleLimits().min, viewScaleLimits().max], ["offsetX", -10000, 10000], ["offsetY", -10000, 10000]]) {
        if (typeof preferences[key] === "number" && Number.isFinite(preferences[key])) wallpaper[key] = Math.max(min, Math.min(max, preferences[key]));
      }
    }
    document.title = (host.webExport && host.resource?.name) || wallpaper.title || `AzurLane Wallpaper · ${wallpaperId}`;

    setLoadingText("读取 model3.json / hits.json");
    const [model3, hits] = await Promise.all([
      fetchJson(model3Url),
      fetchJson(hitMapUrl).catch((error) => {
        logger.warn("hits.json unavailable", String(error));
        return {};
      })
    ]);
    let cdi3 = { Parts: [] };
    if (model3?.FileReferences?.DisplayInfo) {
      const displayInfoUrl = new URL(model3.FileReferences.DisplayInfo, new URL(model3Url, location.href)).href;
      cdi3 = await fetchJson(displayInfoUrl).catch((error) => {
        logger.warn("cdi3 display info unavailable", String(error));
        return { Parts: [] };
      });
      window.__ALW_CDI3__ = Object.fromEntries((cdi3.Parts || []).map((part) => [part.Id, part.Name || part.Id]));
    }

    const renderer = new Live2DRenderer({ canvas, wallpaper, logger });
    alw.renderer = renderer;
    alw.applySuperResolution=async descriptor=>{
      const result=await renderer.applySuperResolution(descriptor);
      alw.blackMasks?.invalidate();
      if(alw.blackMaskPrefs?.hideBlackMasks)await alw.blackMasks.detect();
      return result;
    };
    setLoadingText("加载 moc3 / 纹理与动作索引");
    const model = await renderer.load(model3Url);
    alw.model = model;
    alw.core = model.internalModel.coreModel;
    collectHitAreas(model3, alw.core, hits);
    installParameterRepeat(alw.core);

    const runner = new MotionRunner(model, logger);
    alw.rawParts={...preferences.rawParts};
    alw.rawMeshes={...preferences.rawMeshes};
    alw.layers=new LayerInspector({renderer,core:alw.core,host,post:postHost,parts:alw.rawParts,meshes:alw.rawMeshes});
    alw.blackMaskPrefs={hideBlackMasks:preferences.hideBlackMasks,blackMasks:preferences.blackMasks};
    alw.blackMasks=createBlackMasks({resource:host.resource,prefs:alw.blackMaskPrefs,getRows:()=>alw.layers.blackMaskRows(),
      refresh:()=>{renderer.app.renderer.render(renderer.app.stage);sendHostStatus(true);},post:postHost,save:savePreferences});
    alw.layers.options.blackMasks=alw.blackMasks;
    alw.analyzeBlackMasks=()=>alw.blackMasks.detect();
    installLayerAnalysis(alw,()=>Array.from({length:alw.core.getDrawableCount()},(_,index)=>{const id=alw.core.getDrawableId(index),t=alw.model.textures[alw.core.getDrawableTextureIndices(index)],uv=Array.from(alw.core.getDrawableVertexUvs(index));for(let n=1;n<uv.length;n+=2)uv[n]=1-uv[n];return {id,index,name:window.__ALW_CDI3__?.[id]||id,visible:alw.core.getDrawableOpacity(index)>.01&&(alw.rawMeshes[id]??1)>0,vertices:Array.from(alw.model.internalModel.getDrawableVertices(index)),indices:Array.from(alw.core.getDrawableVertexIndices(index)),uv,image:t.baseTexture.resource.source};}),postHost,()=>({x:0,y:0,width:alw.model.internalModel.originalWidth,height:alw.model.internalModel.originalHeight}));
    model.internalModel.on('beforeModelUpdate',()=>{for(const [id,opacity] of Object.entries(alw.rawParts))if(alw.core.getPartIndex(id)>=0)alw.core.setPartOpacityById(id,opacity);});
    runner.censored = preferences.censored === true;
    const animatorFile = String(model3.FileReferences.Moc).replace(/\.moc3$/, '.animator.json');
    runner.animator = await fetchJson(new URL(animatorFile, new URL(model3Url, location.href)).href).catch(() => null);
    await runner.startEffect();
    const audioUrl = new URL(host.resource?.audioUrl || 'audio.json', new URL(model3Url, location.href));
    const audioManifest = host.webExport && !host.resource.audioUrl ? null : await fetchJson(audioUrl.href).catch(() => null);
    await mergeDialogue(audioManifest,host.resource?.dialogueUrl,{embedded:host.webExport});
    alw.audio = new AudioController({ manifest: audioManifest, baseUrl: audioUrl.href, runner, logger,
      volume: Number.isFinite(preferences.voiceVolume) ? preferences.voiceVolume : .5,variant:preferences.voiceVariant });

    alw.audio.enabled=!host.preview&&preferences.voiceEnabled!==false;
    alw.music=new BackgroundAudio(host.preview?{}:preferences.music,host.preview?'':host.resource.defaultMusic);
    setLoadingText("分析 Motion Group / 参数 / Part / Drawable / HitArea");
    const analysis = await analyzeModel({ model3, model3Url, core: alw.core, hits, interactions: null });
    alw.analysis = analysis;
    alw.animations = animationCatalog(analysis.groups);
    if (host.webExport) alw.getAnimationLabel = animationLabel;
    alw.motionDefaults = new MotionDefaults({ model, runner, analysis,partDefaults:alw.layers.initialParts });
    alw.layers.onPartsRestored=ids=>{const restored=new Set(ids);for(const channel of alw.motionDefaults.channels)if(channel.type===2&&restored.has(channel.id))channel.release=null;};
    logger.ok("MODEL ANALYSIS complete", {
      motionGroups: analysis.model.motionGroupCount,
      motions: analysis.model.motionCount,
      idleGroups: analysis.idleGroupNames.length,
      parameters: analysis.inventory.parameterCount,
      parts: analysis.inventory.partCount,
      drawables: analysis.inventory.drawableCount,
      warnings: analysis.warnings.length
    });

    setLoadingText("读取 interactions.json 并校验状态映射");
    const config = await loadInteractionConfig(interactionsUrl, {
      model3, hits, core: alw.core, analysis
    });
    alw.config = config;
    renderer.skin = config.config.skin;
    renderer.resize();
    if (config.errors.length) logger.error("CONFIG ERRORS", config.errors);
    if (config.warnings.length) logger.warn("CONFIG WARNINGS", config.warnings);
    if (!config.ok) {
      logger.warn("CONFIG has errors; only valid entries will run", { errors: config.errors });
    }

    // Rebuild appearance controller with the validated config, then bind again.
    const appearance2 = new AppearanceController({
      core: alw.core,
      config: config.config,
      logger,
      storageKey: `azurlane-wallpaper:v0.2:${host.resource?.id || wallpaperId}:appearance`
    });
    appearance2.bind(model);
    alw.appearance = appearance2;
    alw.drags = new DragController({ model, core: alw.core });
    alw.drags.runner = runner;

    const engine = new InteractionEngine({
      model,
      core: alw.core,
      config: config.config,
      runner,
      appearance: appearance2,
      logger,
      onChange: (status) => updateStatus(status)
    });
    alw.engine = engine;
    engine.statusObserved=()=>!host.preview&&alw.settingsObserved;
    engine.isSpeechBusy = () => alw.audio.busy;
    alw.behavior = new BehaviorState({
      skin: config.config.skin, persistentSwitches: config.persistentSwitches, core: alw.core, model, runner
    });
    engine.behavior = alw.behavior;
    alw.behavior.drags=alw.drags;
    alw.chatter = new IdleChatter({ model, engine, audio: alw.audio, enabled: preferences.idleChatter !== false,interval:preferences.idleInterval||30 });
    renderer.playbackSpeed=Math.max(.1,Math.min(3,Number(preferences.playbackSpeed)||1));
    alw.background=applySceneBackground(preferences.background);
    alw.subtitles=new Subtitles(alw.audio,preferences.subtitles);
    alw.autoPoses=new AutoPoses({model,engine,audio:alw.audio,blocked:()=>alw.isPointerBusy?.()||Boolean(alw.drags.active),...preferences.autoPoses});
    alw.chatter.blocked = () => alw.isPointerBusy?.() || Boolean(alw.drags.active);
    alw.audio.onEnded = () => alw.chatter.arm();
    alw.audio.onStopped = () => alw.chatter.arm();
    engine.drags = alw.drags;
    alw.drags.engine = engine;
    const physicsSettings=model3.FileReferences.Physics?await fetchJson(new URL(model3.FileReferences.Physics,model3Url)).catch(()=>null):null;
    alw.physicsInputs=new PhysicsInputBridge({model,settings:physicsSettings,behavior:alw.behavior,drags:alw.drags});
    alw.drags.configureProgress(config.config.skin?.drags||[]);
    alw.behavior.onIdleTarget = index => {
      const target = index === 0 ? config.config.defaultState.idlePose : `idle${index}`;
      if (!engine.pose(target)) return;
      engine.state.idlePoseId = target;
      alw.drags?.idleChanged(index);
      alw.behavior.idleChanged(index);
      if (!engine.pending) engine.startIdle(target, { reason: "listener band" }).catch(error => logger.error("Listener idle failed", String(error)));
    };
    runner.onPlayed = group => {
      if(alw.recording)alw.recorded.push(group);
      alw.audio.onAction(group);
      if (host.webExport && !/^idle\d*$/.test(group)) {
        const {line,texts}=actionDialogue(alw.audio,group);
        alw.subtitles.showText(!alw.audio.enabled || !line?.file ? texts : null);
      }
      alw.chatter.onAction(group);
    };
    engine.onResourceAction = () => alw.clampPointerCooldowns?.();
    runner.beforeIdle = () => alw.behavior.adoptFinishedAction();
    alw.sessionController = new InteractionSessionController({
      config: config.config,
      logger
    });
    engine.attachSession(alw.sessionController);
    let updatingEngine = false;
    renderer.onTick = () => {
      wallpaperDetails?.frame();
      alw.updatePointerClicks?.();
      alw.guide?.draw();
      alw.audio?.update();
      alw.subtitles?.update();
      if(alw.layers?.highlight)alw.layers.drawHighlight();
      alw.autoPoses?.update().catch(error=>logger.warn('Auto pose failed',String(error)));
      alw.chatter?.update().catch(error => logger.warn('Idle chatter failed', String(error)));
      if (updatingEngine) return;
      updatingEngine = true;
      engine.update()
        .catch((error) => logger.error("engine update failed", error?.stack || String(error)))
        .finally(() => { updatingEngine = false; });
    };

    const hitTester = new HitTester({
      model, core: alw.core, hits, config, canvas, cdi3
    });
    alw.hitTester = hitTester;
    if (host.resource?.id && !host.preview && !host.webExport)
      alw.variables = variableSwitches({
        config, engine, parameterRanges:analysis.inventory.parameterRanges,
        poseLabel:id=>/^idle\d*$/.test(id) ? animationLabel(id, host.language) : engine.pose(id)?.label || id,
      });
    alw.focus = new FocusController({ model, skin: config.config.skin,
      eyeFrame: () => hitTester.eyeFrame(),
      headBounds: () => hitTester.screenBoundsFor({ hitArea: 'Head' }),
      enabled: () => alw.mouseFollow && !engine.pending && !alw.drags.active && !alw.behavior.ignoreReact });
    renderer.beforeTick = dt => alw.focus.update(dt);
    const resolver = new InteractionResolver({
      config,
      hitTester,
      logger,
      isEnabled: interaction => engine.hasMatchingCondition(interaction),
      viewportMargin: config.config.settings?.viewportMargin ?? 0.25
    });
    hitTester.setResolver(resolver);
    hitTester.canReceivePointer = interaction => engine.canReceivePointer(interaction);
    alw.resolver = resolver;
    installFlow(alw,host,postHost);

    const guide = new GuideOverlay({
      canvas: guideCanvas,
      hitTester,
      engine,
      config,
      logger,
      resolver
    });
    guide.optimize = preferences.optimizeGuide !== false;
    guide.clickEnabled = () => alw.clickEnabled;
    guide.describe=area=>{
      const effect=alw.config.find(alw.engine.context(),area)?.effect;
      const rule=effect?.type==='resourceRule'?alw.engine.selectResourceRule(effect.rules||[effect.rule])||effect.rule:effect?.rule,trigger=rule?.trigger;
      const action=effect?.motion||trigger?.action||trigger?.actionList?.[alw.engine.ruleCursors?.get(rule.id)||0]?.action;
      const name=Array.isArray(action)?action[0]:action;
      const ids=host.animationIds||{};
      if(effect?.type==='parameterDrag') {
        if([3,8].includes(trigger?.type))return `${area} · ${trigger.type===8?'按住调整':'长按'}${name?' / '+(ids[name]!==undefined?'#'+ids[name]+' ':'')+name:''}`;
        const parameters=rule?.param&&rule.param!=='empty'?[rule.param]:(rule?.relations||[]).map(r=>r.name);
        return `${area} · ${rule?.offsetCircle?'旋转拖动':'拖动'}${parameters.length?' / 参数 '+parameters.join(', '):''}`;
      }
      return name?`${area} · ${ids[name]!==undefined?'#'+ids[name]+' ':''}${name}`:area;
    };
    alw.guide = guide;
    runner.onStarting = () => guide.draw();

    alw.layerPicking=installLayerPicking({canvas,resource:host.resource,post:postHost,pick:(x,y)=>{
      const p=alw.hitTester.toModelPoint(x,y),orders=alw.core._model.drawables.renderOrders,rows=[];
      for(let i=0;i<alw.core.getDrawableCount();i++){const id=alw.core.getDrawableId(i);if(alw.blackMasks?.hidden(id)||alw.core.getDrawableOpacity(i)<=.01||(alw.rawMeshes[id]??1)<=0||!triangleContains(p.x,p.y,alw.model.internalModel.getDrawableVertices(i),alw.core.getDrawableVertexIndices(i)))continue;
        let parent=alw.core._model.drawables.parentPartIndices[i],hidden=false,parents=[];for(let n=0;parent>=0&&n<alw.core._partIds.length;n++){const name=alw.core._partIds[parent];parents.push(name);if(alw.core.getPartOpacityByIndex(parent)<=0)hidden=true;parent=alw.core._model.parts.parentIndices[parent];}if(hidden)continue;
        rows.push({kind:'drawables',id,name:id,parent:parents.join(' / '),order:orders[i]});}
      return rows.sort((a,b)=>b.order-a.order);
    }});
    bindShortcuts();
    bindPointer({ mouseFollow: config.config.settings?.mouseFollow !== false });
    alw.viewControls=installViewControls({canvas,enabled:()=>wallpaper,get:()=>({scale:wallpaper.scale||1,offsetX:wallpaper.offsetX||0,offsetY:wallpaper.offsetY||0,centerX:renderer.model.x,centerY:renderer.model.y}),
      canPan:e=>!alw.clickEnabled||!alw.hitTester?.hitTest(e.clientX,e.clientY,alw.engine.context()),
      set:next=>{Object.assign(wallpaper,next);wallpaper.offsetPercentX=100*wallpaper.offsetX/innerWidth;wallpaper.offsetPercentY=100*wallpaper.offsetY/innerHeight;renderer.layout();renderer.app.renderer.render(renderer.app.stage);alw.guide?.draw();},
      changed:commit=>{
       if(!host.preview&&alw.settingsObserved)postHost({type:'wallpaper.camera',itemId:host.resource?.id,camera:cameraState(wallpaper)});
       if(commit)savePreferences();
      }});
    if (typeof preferences.mouseFollow === "boolean") alw.mouseFollow = preferences.mouseFollow;
    if (typeof preferences.click === "boolean") alw.clickEnabled = preferences.click;
    if (Number.isFinite(preferences.fps)) renderer.app.ticker.maxFPS = Math.max(10, Math.min(144, preferences.fps));
    bindTestApi();
    bindHostCommands();

    if (host.webExport && host.resource.initialPose && engine.pose(host.resource.initialPose)) engine.state.idlePoseId = host.resource.initialPose;
    await engine.init();
    if (!isTest && runner.manager.definitions.login?.length) {
      await engine.playTransient('login', { reason: 'startup', bypassGate: true });
    }
    updateStatus(engine.status());

    // The guide is an explicit user choice. --debug only enables DevTools;
    // the URL flag --guide remains available for deliberate test launches.
    guide.setVisible(forceGuide||(!host.preview&&preferences.guide===true));
    if (isLively) {
      logger.info("LIVELY mode: character-only surface; renderer and interactions stay active");
    }

    // The guide canvas is the only 2D overlay. The Live2D clock remains app.ticker.
    // A low-frequency status push keeps the Settings window current (viewport
    // metrics, active set, FPS) without rendering any text on the character.
    let lastHostPush = 0;
    if(!host.preview)alw.uiTimer = setInterval(() => {
      if (renderer.pausedState) alw.guide?.draw();
      motionProgress.update();
      const now = performance.now();
      if (alw.settingsObserved && !alw.viewControls?.dragging && now - lastHostPush > 1000) {
        lastHostPush = now;
        sendHostStatus(true);
      }
    }, 120);

    loading.hidden = true;
    logger.ok("READY", { wallpaperId, mode: host.mode, model: model3Url });
    if(alw.blackMaskPrefs.hideBlackMasks&&!host.preview)void alw.blackMasks.detect();
    alw.thumbnailReady=true;
    wallpaperDetails?.ready();
    if(!host.preview)postHost({ type: "live2d.ready", itemId:host.resource?.id, useRequest:host.useRequest, animations:alw.animations.map(a=>a.id) });
    if(host.resource?.id && !host.resource.hasThumbnail && !host.preview)alw.thumbnailTimer=setTimeout(()=>{
      if(alw.disposed)return;
      try {
        renderer.app.renderer.render(renderer.app.stage);
        const thumb=document.createElement('canvas');thumb.width=480;thumb.height=Math.round(480*renderer.canvas.height/renderer.canvas.width);
        thumb.getContext('2d').drawImage(renderer.canvas,0,0,thumb.width,thumb.height);
        postHost({type:'library.thumbnail',itemId:host.resource.id,dataUrl:thumb.toDataURL('image/png')});
      } catch(error){logger.warn('Thumbnail failed',String(error));}
    },700);
    sendHostStatus(true);
    ready.resolve(alw);
  } catch (error) {
    if(host.useRequest)postHost({type:'live2d.loadError',useRequest:host.useRequest,error:String(error)});
    showError(error);
  }
}

window.addEventListener("beforeunload", () => {
  try { alw.dispose?.(); } catch (_) {}
});

boot();

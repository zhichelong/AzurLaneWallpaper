// Shared pure period calculation for renderer and settings readouts.
(()=>{
 if(globalThis.AlwLoopPeriods)return;
 const adjust=(layer,options={})=>{
  const override=Number(layer.name==='effect'?options.effectPeriod??0:options.posePeriod??0);
  if(!Number.isFinite(override)||override<0||override>600||override>0&&override<.001)throw Error('微调周期必须为0或0.001–600秒');
  const source=layer.duration,nearest=Math.round(source),tolerance=1/(layer.fps||30)+.0011;
  const rounded=options.loopRounding!==false&&source<nearest&&nearest-source<=tolerance?nearest:source;
  const duration=override>0?override:rounded;
  return duration===source?layer:{...layer,sourceDuration:source,duration,adjustment:override>0?'manual':'last-frame-rounding'};
 };
 globalThis.AlwLoopPeriods={adjust};
})();

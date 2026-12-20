// Split pieces of one authored rig must change poses together. Independent
// scenery retains its own startup clip, even when it has a common clip name.
export function spineAnimationBindings(layers,main){
 const signature=layer=>JSON.stringify({
  bones:layer.data.bones.map(b=>[b.name,b.parent?.name??null,b.transformMode]),
  animations:layer.data.animations.map(a=>[a.name,Math.round(a.duration*10000)]),
  startup:layer.desc.startingAnimation||'normal',speed:layer.desc.timeScale??1
 });
 const key=signature(main),coupled=new Set(layers.filter(l=>!l.isSceneImage&&signature(l)===key));
 return {animationFor(layer,name){
  // Zero-duration expression clips retain the existing handling. They are not
  // complete poses and must not reset independently animated scenery.
  const sync=layer===main||coupled.has(layer)&&main.data.findAnimation(name)?.duration>0;
  const requested=sync?name:layer.desc.startingAnimation||'normal';
  return layer.data.findAnimation(requested)?.name||layer.data.animations[0]?.name;
 },expressionFor(layer,name){
  return name&&(layer===main||coupled.has(layer))&&layer.data.findAnimation(name)?.name||null;
 }};
}

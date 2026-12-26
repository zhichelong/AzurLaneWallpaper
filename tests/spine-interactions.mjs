import assert from 'node:assert/strict';
import {createSpineInteractionRules,spineHitBounds,spineActionCueTime} from '../src/Frontend/js/spine-interactions.js';
import {spineAtlasAlpha,correctSpinePremultipliedAlpha} from '../src/Frontend/js/spine-alpha.js';

const hit={name:'door',position:[15,15],rootPosition:[20,30],size:[8,4],pivot:[.5,.5],scale:[1,1]};
assert.deepEqual(spineHitBounds(hit),{x:31,y:43,width:8,height:4});
const model={hitAreas:[hit]};
const asset={interaction:{
  drag_data:{type:1,config_client:[
    {hit:'door',idle:'normal',is_default:true,click:false,action:['a','b'],change_idle:['seatA','seatB'],event:'TouchBody'},
    {hit:'door',idle:'seatB',click:true,action:'back',change_idle:'normal'},
  ]},
  action_enable:[{name:'blocked',ignore:['door']}],
},expressions:{standard:{touch:'7'}},dialogue:{touch:'Example'}};
const clips=new Set(['normal','a','b','seatA','seatB','back']);
const rule=createSpineInteractionRules(model,asset,name=>clips.has(name),()=>.8);
const normal={idle:'normal',skin:'1',action:'normal',affinity:100};
assert.equal(rule.defaultIdle,'normal');
assert.equal(rule.active(hit,normal),true);
assert.equal(rule.resolve(hit,normal,false),null);
assert.deepEqual(rule.resolve(hit,normal,true),{clips:['b'],event:'touch',nextIdle:'seatB',skin:undefined});
assert.equal(rule.resolve(hit,{...normal,idle:'seatB'},false).nextIdle,'normal');
assert.equal(rule.active(hit,{...normal,action:'blocked'}),false);
assert.equal(rule.expressionFor('TouchBody','normal'),'7');
assert.equal(rule.dialogueFor('TouchBody'),'Example');
assert.deepEqual(rule.selectAnimation('b_hx',normal,'normal'),
  {clips:['b_hx'],event:'touch',nextIdle:'seatB',skin:undefined});
assert.deepEqual(rule.selectAnimation('normal_hx',normal,'normal'),{idle:'normal'});
assert.deepEqual(rule.selectAnimation('login',normal,'normal'),{clips:['login'],event:'login',nextIdle:'normal'});
assert.equal(spineActionCueTime({timelines:[{events:[{data:{name:'action'},time:0.55}]}]}),0.55);
assert.equal(spineActionCueTime({timelines:[{events:[{data:{name:'finish'},time:2}]}]}),0);
const numeric=createSpineInteractionRules({hitAreas:[{...hit,name:'1'}]},null,name=>name==='touch_special');
assert.deepEqual(numeric.resolve(numeric.areas[0],normal,false).clips,['touch_special']);
const imported=createSpineInteractionRules({hitAreas:[{...hit,name:'drag'},{...hit,name:'3'}]},{
 interaction:{hit_area:['drag'],drag_data:{type:1,config_client:[{click:false,idle:'normal',action:'drag',change_idle:'ex'}]}},
 expressions:{standard:{headtouch:'7'}}
},name=>['drag','ex','normal'].includes(name));
assert.deepEqual(imported.gestures(imported.areas[0],normal),{click:false,drag:true});
assert.deepEqual(imported.gestures(imported.areas[1],normal),{click:true,drag:false});
assert.equal(imported.resolve(imported.areas[0],normal,false),null);
assert.equal(imported.resolve(imported.areas[1],normal,true),null);
assert.equal(imported.resolve(imported.areas[0],normal,true).nextIdle,'ex');
const alpha=spineAtlasAlpha('\nfirst.png\nsize: 4,4\npma: true\npatch\n  xy: 0,0\n\nsecond.png\nsize: 4,4\npma: false\n');
assert.deepEqual([...alpha],[['first.png',true],['second.png',false]]);
assert.equal(spineAtlasAlpha('atlas.png\nsize:64,64\nface\nbounds:0,0,4,4').get('atlas.png'),false);
const original={getFragmentSource:()=> 'vec4 texColor = texture2D(u_texture, v_texCoords);',getVertexShaderSource:()=> 'original',dispose(){this.disposed=true;}};
const renderer={batcherShader:original};
correctSpinePremultipliedAlpha(renderer,class {constructor(context,vertex,fragment){Object.assign(this,{vertex,fragment});}});
assert.ok(original.disposed);
assert.equal(renderer.batcherShader.vertex,'original');
assert.match(renderer.batcherShader.fragment,/min\(texColor\.rgb, vec3\(texColor\.a\)\)/);
console.log('Spine authored click/drag, state transitions, text and atlas alpha checks passed.');

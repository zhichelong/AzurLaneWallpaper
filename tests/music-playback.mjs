import assert from 'node:assert/strict';
import {BackgroundAudio} from '../src/Frontend/js/background-audio.js';

class AudioFixture {
  src='';
  paused=true;
  loads=0;
  playCount=0;
  addEventListener(){}
  hasAttribute(name){return name==='src'&&Boolean(this.src);}
  removeAttribute(name){if(name==='src')this.src='';}
  load(){this.loads++;}
  pause(){this.paused=true;}
  async play(){this.playCount++;this.paused=false;}
}

globalThis.Audio=AudioFixture;
const track=hex=>`https://index.local/data/audio/${hex.repeat(64)}.ogg`;
const first=track('a'),next=track('b'),custom=track('c');

const follower=new BackgroundAudio({volume:.2});
await follower.setDefault(first);
assert.equal(follower.audio.src,first);
assert.equal(follower.audio.paused,false);
assert.equal(follower.audio.loop,true);
assert.equal(follower.audio.volume,.2);
await follower.setDefault(first,true);
assert.equal(follower.audio.loads,1);

// Builds before the global default existed saved file:"" for every wallpaper.
// That legacy value must now follow the global default, keeping its volume.
const legacy=new BackgroundAudio({file:'',volume:.4},first);
assert.equal(legacy.snapshot().file,null);
assert.equal(legacy.audio.src,first);
assert.equal(legacy.audio.paused,false);
assert.equal(legacy.audio.volume,.4);
await legacy.setDefault(next,true);
assert.equal(legacy.audio.src,next);
assert.equal(legacy.audio.paused,false);
assert.equal(legacy.snapshot().volume,.4);

const override=new BackgroundAudio({file:custom},first);
const off=new BackgroundAudio({file:'off'},first);
await override.setDefault(next,true);
await off.setDefault(next,true);
assert.equal(override.snapshot().file,custom);
assert.equal(override.audio.src,custom);
assert.equal(override.audio.playCount,1);
assert.equal(off.snapshot().file,'off');
assert.equal(off.audio.src,'');
assert.equal(off.audio.playCount,0);
assert.equal(off.snapshot().playing,false);
await off.configure({file:null});
assert.equal(off.audio.src,next);
assert.equal(off.audio.paused,false);
const oldOff=new BackgroundAudio({file:'off'},first);
await oldOff.configure({file:''});
assert.equal(oldOff.snapshot().file,null);
assert.equal(oldOff.audio.src,first);
assert.equal(oldOff.audio.paused,false);

await follower.setPaused(true);
await follower.setDefault(next);
assert.equal(follower.audio.src,next);
assert.equal(follower.audio.paused,true);
await follower.setDefault('');
assert.equal(follower.audio.src,'');
assert.equal(follower.snapshot().file,null);
console.log('Background music follows the global default, migrates legacy empty selections, respects pause and preserves custom and explicit off selections.');

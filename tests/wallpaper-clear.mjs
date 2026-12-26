import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';

const app = resolve(process.argv[2]);
const root = resolve(process.argv[3]);
assert(!existsSync(root));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const write = (path, data) => {
  mkdirSync(dirname(path), {recursive: true});
  writeFileSync(path, data);
};
const json = (path, data) => write(path, JSON.stringify(data));
const read = path => JSON.parse(readFileSync(path));
const id = 'w' + '0'.repeat(15) + '1';
const importedId = 'w' + '0'.repeat(15) + '2';
const secondId = 'w' + '0'.repeat(15) + '3';
const animatedId = 'w' + '0'.repeat(15) + '4';
const now = '2025-01-03T01:02:03Z';
const data = join(root, 'data');
const downloaded = join(data, 'downloads/International/picture/test-skin');
const second = join(data, 'downloads/International/picture/another-skin');
const imported = root + '-external';
const animated = join(imported, 'live2d');
const supplement = join(data, 'supplements/imported/JP');
const asset = 'base.png';
const voice = 'audio/JP/cue.wav';
const wav = Buffer.from('RIFF silent test fixture');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jXh0AAAAASUVORK5CYII=', 'base64');
const voiceLine = {file: voice, cue: 'cue', event: 'greet', texts: {EN: 'Hello'}};
const dialogue = {EN: {greet: {text: 'Hello', cue: 'cue'}}};
function fixture(folder, name, group, managed = true, hasBody = true) {
  if(hasBody){
    json(join(folder, 'data.json'), {kind: 'picture', base: asset});
    write(join(folder, asset), png);
  }
  write(join(folder, voice), wav);
  json(join(folder, 'audio.json'), {streams: [voiceLine], actions: {greet: voiceLine}, dialogue});
  json(join(folder, 'dialogue.json'), dialogue);
  json(join(folder, 'resource-metadata.json'), {groupId: group, skinId: group + '0', identityStatus: 'confirmed', resourceName: name});
  if(managed)json(join(folder, 'download-manifest.json'), {provider: 'nagami-exported', key: 'picture:' + name, server: 'JP',
    files: {[asset]: {sha256: hash(png), bytes: png.length}, [voice]: {sha256: hash(wav), bytes: wav.length}}});
}
fixture(downloaded, 'test-skin', '123');
fixture(second, 'another-skin', '123');
fixture(imported, 'imported', '456', false);
fixture(supplement, 'imported', '456', true, false);
const exploration = join(data, 'exploration', animatedId + '.json');
const flowPreview = join(root, 'cache/flow', animatedId, 'pose.png');
json(exploration, {visits: {idle: {at: now}}});
write(flowPreview, png);
json(join(animated, 'model3.json'), {FileReferences: {Moc: 'model.moc3', Textures: []}});
write(join(animated, 'model.moc3'), 'external test resource');
const catalog = join(root,'library.json');
const entry = (folder, id, name, extra) => ({id, name, kind: 'picture', valid: true, usageSeconds: 42,
  lastAccess: now, lastViewedAt: now, resourceDirectory: folder, entryFile: join(folder, 'data.json'), indexPath: 'catalog/' + id,
  ...extra});
json(catalog, {selectedId:null, items: [
  entry(downloaded, id, 'test-skin', {notes: {favorite:'true', memo:'Keep'}, favoriteFolderIds:['default']}),
  entry(imported, importedId, 'imported', {supplementDirectory:supplement}),
  entry(second, secondId, 'another-skin', {notes:{favorite:'true'}, favoriteFolderIds:['default'],favoriteAt:now}),
  entry(animated, animatedId, 'external-live2d', {kind:'live2d',entryFile:join(animated,'model3.json'),preferences:{scale:1.5}})
], sources: [downloaded, imported, second, animated].map(path=>({path}))});
for(const itemId of [id, importedId]){
  write(join(root, 'catalog', itemId, 'thumbnail.png'),png);
  write(join(root, 'catalog', itemId, 'network-thumbnail.png'),png);
  json(join(root, 'metadata/palettes',hash(itemId.toUpperCase()).slice(0,16)+'.json'),{colors:['#123456']});
}
const listener = createServer();
await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
const {port} = listener.address();
await new Promise(resolve => listener.close(resolve));
const proc = spawn(app, ['--data-root', root, '--settings', '--test', '--cdp', '--cdp-port', String(port)], {windowsHide: true});
let cdp;
try {
  const deadline = Date.now() + 60000;
  let page;
  while (Date.now() < deadline && !page) {
    try {
      const pages = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
      page = pages.find(target => target.url.endsWith('/settings.html'));
    } catch {}
    if (!page) await delay(200);
  }
  assert(page, 'settings CDP page missing');
  cdp = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    cdp.addEventListener('open', resolve, {once: true});
    cdp.addEventListener('error', reject, {once: true});
  });
  const waiting = new Map();
  let serial = 0;
  cdp.addEventListener('message', ({data}) => {
    const message = JSON.parse(data);
    waiting.get(message.id)?.(message);
    waiting.delete(message.id);
  });
  async function evaluate(expression) {
    const id = ++serial;
    const response = await new Promise(resolve => {
      waiting.set(id, resolve);
      cdp.send(JSON.stringify({id, method: 'Runtime.evaluate', params: {expression, returnByValue: true}}));
    });
    if (response.error || response.result.exceptionDetails)
      throw Error(JSON.stringify(response.error ?? response.result.exceptionDetails));
    return response.result.result.value;
  }
  async function until(expression) {
    const end = Date.now() + 30000;
    while (Date.now() < end) {
      const result = await evaluate(expression);
      if (result) return result;
      await delay(100);
    }
    throw Error('Timeout: ' + expression + ' | ' + await evaluate('document.querySelector("[role=alert]")?.textContent'));
  }

  await until('!!window.__SETTINGS__?.state.library?.catalog?.items?.length');
  const quote = JSON.stringify;
  await evaluate("window.clearMessages=[];chrome.webview.addEventListener('message',e=>{if(e.data.type.startsWith('library.clear.')||e.data.type==='library.favorite')clearMessages.push(e.data);});");
  const command = (command,value) => evaluate("chrome.webview.postMessage("+quote({type:'settings.command',command,value})+")");
  async function open(item) {
    await evaluate("clearMessages.length=0;document.querySelector('[data-library-menu=\""+item+"\"]').click()");
    await evaluate("Array.from(document.querySelectorAll('.resource-context-menu button')).find(button=>button.textContent==='清除...').click()");
    const review = await until("clearMessages.find(m=>m.type==='library.clear.review'||m.type==='library.clear.error')");
    assert.equal(review.type,'library.clear.review',JSON.stringify(review));
    return review.available;
  }
  async function apply(select) {
    await evaluate("clearMessages.length=0;for(const input of document.querySelectorAll('.wallpaper-clear-options input')){input.checked="+
      quote(select)+".includes(input.value);input.dispatchEvent(new Event('change',{bubbles:true}));}document.querySelector('.wallpaper-clear-dialog [data-apply]').click()");
    const completion = await until("clearMessages.find(m=>m.type==='library.clear.done'||m.type==='library.clear.error')");
    assert.equal(completion.type,'library.clear.done',JSON.stringify(completion));
  }
  const item = id => read(catalog).items.find(entry=>entry.id===id);
  await evaluate("Object.assign(__SETTINGS__.state,{menuId:'wallpaper',tabId:'owned'});__SETTINGS__.renderAll(true)");
  await until("!!document.querySelector('[data-library-menu=\""+id+"\"]')");
  let available = await open(id);
  assert(available.body && available.voice && available.subtitles && available.thumbnail && available.metadata && available.palette);
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.wallpaper-clear-options input:checked')).map(i=>i.value)"), ['body']);
  await apply(['body']);
  await until("!!document.querySelector('[data-library-redownload=\""+id+"\"]')");
  assert(!existsSync(join(downloaded,asset)));
  assert(existsSync(join(downloaded,voice)));
  assert(existsSync(join(downloaded,'dialogue.json')));
  assert(existsSync(join(root,'catalog',id,'thumbnail.png')));
  assert.equal(item(id).clearedDownloadKey,'picture:test-skin');
  assert.equal(item(id).notes.memo,'Keep');
  assert.equal(item(id).usageSeconds,42);
  assert(item(id).favoriteFolderIds.includes('default'));
  available = await open(id);
  assert(!available.body);
  await apply(['voice']);
  assert(!existsSync(join(downloaded,voice)));
  assert(!existsSync(join(second,voice)));
  assert.equal(read(join(downloaded,'audio.json')).streams[0].texts.EN,'Hello');
  assert(existsSync(join(downloaded,'dialogue.json')));
  assert(existsSync(join(supplement,voice)));
  assert(existsSync(join(imported,voice)));
  available = await open(importedId);
  assert(available.voice && available.subtitles && available.metadata && available.thumbnail && available.palette);
  assert(!available.body);
  assert(await evaluate("document.querySelector('.wallpaper-clear-options input[value=body]').disabled"));
  await apply(['subtitles','thumbnail','metadata','duration','palette']);
  assert(existsSync(join(imported,'data.json')));
  assert(existsSync(join(imported,'resource-metadata.json')));
  assert(existsSync(join(imported,'dialogue.json')));
  assert(existsSync(join(supplement,voice)));
  assert(!existsSync(join(supplement,'dialogue.json')));
  assert.equal(read(join(supplement,'audio.json')).streams[0].file,voice);
  assert.equal(read(join(supplement,'audio.json')).streams[0].texts,undefined);
  assert(!existsSync(join(root,'catalog',importedId,'thumbnail.png')));
  assert(existsSync(join(root,'catalog',importedId,'network-thumbnail.png')));
  assert.equal(item(importedId).usageSeconds,0);
  assert.equal(Date.parse(item(importedId).lastAccess),Date.parse(now));
  assert(!existsSync(join(root,'metadata/palettes',hash(importedId.toUpperCase()).slice(0,16)+'.json')));
  available = await open(importedId);
  assert(available.voice && !available.body);
  await apply(['voice']);
  assert(!existsSync(join(supplement,voice)));
  assert(existsSync(join(imported,voice)));
  assert.equal(read(join(imported,'audio.json')).streams[0].file,voice);
  available = await open(animatedId);
  assert(available.animation && available.duration && available.lastUsed && !available.body);
  await apply(['animation','lastUsed']);
  assert(!existsSync(exploration));
  assert(!existsSync(flowPreview));
  assert(existsSync(join(animated,'model.moc3')));
  assert.equal(item(animatedId).preferences.scale,1.5);
  assert.equal(item(animatedId).usageSeconds,42);
  assert.equal(item(animatedId).lastAccess,null);
  assert.equal(item(animatedId).lastViewedAt,null);
  await command('library.favorite.assign',{id:importedId,folders:['default']});
  await until("!!__SETTINGS__.state.library.catalog.items.find(i=>i.id==='"+importedId+"').favoriteAt");
  await evaluate("Object.assign(__SETTINGS__.state,{menuId:'wallpaper',tabId:'favorites',favoriteSort:'favorite',sortDirection:'desc'});__SETTINGS__.renderAll(true)");
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[data-library-id]')).map(card=>card.dataset.libraryId)"),[importedId,secondId,id]);
  assert(await evaluate("document.querySelector('[data-library-id=\""+id+"\"]').textContent.includes('收藏时间未知')"));
  console.log('Wallpaper clear, body-only preservation, character voice scope, import protection and favorite times passed.');
} finally {
  cdp?.close();
  if (proc.exitCode === null && proc.signalCode === null) {
    const exited = once(proc, 'exit');
    proc.kill();
    await exited;
  }
}

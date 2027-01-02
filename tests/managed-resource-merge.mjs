import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {existsSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync} from 'node:fs';
import {basename, dirname, join, resolve} from 'node:path';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';

const app = resolve(process.argv[2]);
const root = resolve(process.argv[3]);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const exists = existsSync(root);
assert(!exists);
const write = (path, bytes) => {
  mkdirSync(dirname(path), {recursive: true});
  writeFileSync(path, bytes);
};
const json = (path, value) => write(path, JSON.stringify(value));
const wav = Buffer.alloc(46);
Buffer.from('RIFF').copy(wav);
wav.writeUInt32LE(38, 4);
Buffer.from('WAVEfmt ').copy(wav, 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(8000, 24);
wav.writeUInt32LE(16000, 28);
wav.writeUInt16LE(2, 32);
wav.writeUInt16LE(16, 34);
Buffer.from('data').copy(wav, 36);
wav.writeUInt32LE(2, 40);
const downloads = join(root, 'data/downloads');
function packageFixture(folder, asset, server, group, paint, voice = 'voice.wav') {
  const path = join(folder, asset);
  const file = join(path, 'wallpaper.txt');
  const cue = 'audio/' + server + '/' + voice;
  write(file, paint);
  write(join(path, cue), wav);
  const entry = (url, data) => ({url, bytes: data.length, sha256: hash(data)});
  json(join(path, 'data.json'), {name: asset, kind: 'picture', base: 'wallpaper.txt'});
  json(join(path, 'download-manifest.json'), {provider: 'nagami-exported', key: 'picture:' + asset, server,
    files: {'wallpaper.txt': entry('https://example.test/' + server, paint), [cue]: entry('https://example.test/' + cue, wav)}});
  json(join(path, 'resource-metadata.json'), {identityStatus: 'confirmed', groupId: group, sourceClient: {client: server}});
  json(join(path, 'audio.json'), {actions: {touch_head: {file: cue, texts: {CN: asset}}}});
  return {path, file, cue: join(path, cue), audio: join(path, 'audio.json')};
}
const jp = packageFixture(join(downloads, 'International/picture'), 'same', 'JP', '11', 'retain International');
const cn = packageFixture(join(downloads, 'CN/picture'), 'same', 'CN', '11', 'different CN files');
const unique = packageFixture(join(downloads, 'CN/picture'), 'unique', 'CN', '15', 'CN only');
const diffJp = packageFixture(join(downloads, 'International/picture'), 'different', 'JP', '14', 'unrelated character');
const supplement = packageFixture(join(root, 'data/supplements/abc/JP'), 'alternate', 'JP', '11', 'unused', 'alternate.wav');
const imports = packageFixture(join(root, 'data/imports'), 'same', 'CN', '11', 'identical');
const external = packageFixture(join(dirname(root), basename(root) + '-external'), 'same', 'EN', '11', 'identical');
symlinkSync(external.path, join(downloads, 'International/picture', 'outside-junction'), 'junction');
const initial = [jp.cue, jp.audio, supplement.audio, imports.file, imports.cue, external.file, external.cue].map(path =>
  [path, hash(readFileSync(path))]);
const shared = join(root, 'data/shared-audio/11/JP/' + 'a'.repeat(64) + '.wav');
write(shared, wav);
const item = (fixture, id) => ({id, kind: 'picture', name: basename(fixture.path), resourceDirectory: fixture.path,
  entryFile: join(fixture.path, 'data.json'), indexPath: 'catalog/' + id, valid: true, notes: {test: id}});
json(join(root, 'library.json'), {
  selectedId: 'w1', items: [item(cn, 'w1'), item(jp, 'w2'), item(unique, 'w3'), item(imports, 'w4')],
  sources: [cn, jp, unique, imports].map(fixture => ({path: fixture.path}))
});
json(join(root, 'network/jobs.json'), {jobs: [{id: 'legacy-cn', status: 'completed', libraryId: 'w1',
  plan: {key: 'picture:same', server: 'CN', destination: cn.path}}]});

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
  await until('!!window.__SETTINGS__?.renderAll');
  await evaluate("window.mergeMessages=[];chrome.webview.addEventListener('message',e=>{if(e.data.type.startsWith('managed.merge.'))mergeMessages.push(e.data);});");
  async function open(tab) {
    await evaluate("Object.assign(__SETTINGS__.state,{menuId:'tools',tabId:" + JSON.stringify(tab) + "});__SETTINGS__.renderAll(true)");
    await until("!!document.querySelector('#managedMergeScan')");
  }
  async function action(button, type) {
    await evaluate("mergeMessages.length=0;document.querySelector('#" + button + "').click()");
    return until("mergeMessages.find(m=>m.type==='managed.merge." + type + "'||m.type==='managed.merge.error')");
  }
  await open('wallpaper');
  const visual = await action('managedMergeScan', 'preview');
  assert.equal(visual.moved, 1, JSON.stringify(visual));
  assert.equal(visual.removed, 1);
  assert(existsSync(cn.file), 'scan must be read-only');
  const receipt = join(cn.path, 'download-manifest.json');
  const previousReceipt = readFileSync(receipt);
  writeFileSync(receipt, Buffer.concat([previousReceipt, Buffer.from('\n')]));
  assert.equal((await action('managedMergeApply', 'done')).type, 'managed.merge.error');
  assert(existsSync(cn.file), 'a stale preview must leave the CN directory in place');
  writeFileSync(receipt, previousReceipt);
  await action('managedMergeScan', 'preview');
  const merged = await action('managedMergeApply', 'done');
  assert.equal(merged.moved, 1, JSON.stringify(merged));
  assert.equal(merged.removed, 1);
  assert.equal(merged.remaining, false);
  assert(!existsSync(join(downloads, 'CN')));
  assert.equal(readFileSync(jp.file, 'utf8'), 'retain International');
  const movedPath = join(downloads, 'International/picture/unique');
  assert.equal(readFileSync(join(movedPath, 'wallpaper.txt'), 'utf8'), 'CN only');
  const index = JSON.parse(readFileSync(join(root, 'library.json')));
  assert.equal(index.selectedId, 'w2');
  assert.deepEqual(index.items.map(item => item.id).sort(), ['w2', 'w3', 'w4']);
  assert.equal(index.items.find(item => item.id === 'w2').notes.test, 'w2');
  assert.equal(index.items.find(item => item.id === 'w3').resourceDirectory, './data/downloads/International/picture/unique');
  const jobs = JSON.parse(readFileSync(join(root, 'network/jobs.json'))).jobs;
  assert.equal(jobs[0].libraryId, 'w2');
  assert.equal(jobs[0].plan.destination, jp.path);
  assert.equal((await action('managedMergeScan', 'preview')).cnDirectory, false);

  await open('audio');
  const voice = await action('managedMergeScan', 'preview');
  assert.equal(voice.count, 2, JSON.stringify(voice));
  const mergedVoice = await action('managedMergeApply', 'done');
  assert.equal(mergedVoice.count, 2, JSON.stringify(mergedVoice));
  assert.equal(mergedVoice.bytes, wav.length * 2);
  for (const leg of [jp.cue, supplement.cue]) assert.equal(statSync(leg).ino, statSync(shared).ino);
  assert.equal(statSync(shared).nlink, 3);
  assert.equal(statSync(diffJp.cue).nlink, 1);
  for (const [path, digest] of initial) assert.equal(hash(readFileSync(path)), digest);
  for (const path of [imports.cue, imports.file, external.cue, external.file]) assert.equal(statSync(path).nlink, 1);
  assert.equal((await action('managedMergeScan', 'preview')).count, 0);
  console.log(JSON.stringify({wallpaper: merged, voice: mergedVoice, importedAndExternalUntouched: true, repeatScansEmpty: true}));
} finally {
  cdp?.close();
  if (proc.exitCode === null && proc.signalCode === null) {
    const exited = once(proc, 'exit');
    proc.kill();
    await exited;
  }
}

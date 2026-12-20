import assert from 'node:assert/strict';
import '../src/Frontend/js/library-index.js';
import '../src/Frontend/js/wallpaper-policy.js';

const catalog=ResourceCatalogIndex;
const character={releaseDate:'2017-11-16',retrofitDate:'2026-12-16',classifications:['常规','改造']};
function row(asset,record,date){
 return {key:asset,title:asset,search:asset,remote:{asset,wikiCharacter:record,wikiInfo:date?{status:'reported_by_wiki',date}:null},locals:[]};
}
const retrofit=row('shengluyisi_g',character,'2018-01-01'),outfit=row('shengluyisi_5',character,'2025-05-02');
const original=row('shengluyisi',character),unknown=row('unknown',null);
assert.deepEqual(catalog.mixedRelease(retrofit),{value:Date.parse('2026-12-16'),field:'retrofitRelease'});
assert.deepEqual(catalog.mixedRelease(outfit),{value:Date.parse('2025-05-02'),field:'release'});
assert.deepEqual(catalog.mixedRelease(original),{value:Date.parse('2017-11-16'),field:'characterRelease'});
assert.equal(catalog.mixedRelease(unknown),null);
assert.equal(catalog.mixedRelease(row('shengluyisi_g',{...character,retrofitDate:null},'2020-12-01')).field,'release');
assert.equal(catalog.date('2026-02-31'),null);
const day=86400000,at=Date.parse('2026-12-16');
const range=catalog.dateRange(at,'day',10),[first,last]=range.label.split('~').map(Date.parse);
assert.equal((last-first)/day,9);
assert(first<=at&&last>=at);
assert.equal(catalog.dateRange(last+day,'day',10).start,last+day);
assert.equal(catalog.dateRange(Date.parse('2024-02-29'),'month',2).label,'2024-01-01~2024-02-29');
assert.equal(catalog.dateRange(at,'year',2).label,'2026-01-01~2027-12-31');
assert.equal(catalog.group(unknown,'mixedRelease').label,'日期未确认');
for(const group of Object.keys(catalog.dateGroups))
 assert.equal(catalog.group({...retrofit,local:{resourceModifiedAt:'2026-12-16'},catalogFirstSeenAt:'2026-12-16',locals:[{lastViewedAt:'2026-12-16'}]},group,'all','year',2).label.endsWith('-12-31'),true);
const sorted=catalog.select([unknown,original,outfit,retrofit],{group:'mixedRelease',sort:'mixedRelease',direction:'desc',dateUnit:'year',dateCount:2});
assert.deepEqual(sorted.map(row=>row.key),['shengluyisi_g','shengluyisi_5','shengluyisi','unknown']);
const options={mixedReleaseDate:true,dateColors:{retrofitRelease:'#123456',release:'#246810',characterRelease:'#101010'},cardFields:[{key:'release',color:'#ffffff'}]};
assert.match(WallpaperPolicy.cardMeta(retrofit.remote,options,String,retrofit),/data-card-date="retrofitRelease" style="color:#123456".*2026-12-16/);
assert.match(WallpaperPolicy.cardMeta(outfit.remote,options,String,outfit),/data-card-date="release" style="color:#246810".*2025-05-02/);
assert.match(WallpaperPolicy.cardMeta(original.remote,options,String,original),/data-card-date="characterRelease" style="color:#101010".*2017-11-16/);
assert(!WallpaperPolicy.cardMeta(retrofit.remote,options,String,retrofit).includes('2018-01-01'));
console.log('Retrofit priority, date fallbacks, leap-year buckets, missing values and date colors passed');

import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {build} from './heatmaps.mjs';
test('heatmaps contain public counts only and omit dead plants',()=>{
 const raw=Buffer.from(JSON.stringify({schemaVersion:1,cityId:'9',complete:true,personalCooldowns:false,properties:[
  {lat:2,lng:-3,propertyId:'456',sources:[{sourceKind:'structure'},{sourceKind:'plant',sourceModel:'Live'},{sourceKind:'plant',sourceModel:'Plant_Dead/lod.glb'}]},
  {lat:3,lng:4,sources:[]}]}));
 const bytes=gzipSync(raw),hash=b=>createHash('sha256').update(b).digest('hex');
 const record={id:'9',parcels:2,dataset:{sha256:hash(raw),compressedSha256:hash(bytes)}};
 const result=build(record,bytes);
 assert.deepEqual(result.entry.bounds,[-3,2,-3,2]);
 assert.deepEqual(JSON.parse(gunzipSync(result.bytes)),{cityId:'9',schemaVersion:1,points:[[-3,2,1,1]]});
 assert.throws(()=>build(record,raw),/checksum/);
});

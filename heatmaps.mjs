/*! @preserve Wibenji — city heatmaps by Wibenji. */
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {writeFileSync,mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
const base='https://github.com/vibenji/upland-city-hotspots/releases/download/';
const hash=b=>createHash('sha256').update(b).digest('hex');
export function build(record,compressed){
 const {id,dataset}=record;
 if(hash(compressed)!==dataset.compressedSha256)throw Error('Compressed checksum');
 const raw=gunzipSync(compressed,{maxOutputLength:512*1024*1024});
 if(hash(raw)!==dataset.sha256)throw Error('Dataset checksum');
 const data=JSON.parse(raw);
 if(data.schemaVersion!==1||data.cityId!==id||data.complete!==true||data.personalCooldowns!==false||data.properties.length!==record.parcels)throw Error('Invalid dataset');
 const points=[],bounds=[180,90,-180,-90];
 for(const {lat,lng,sources} of data.properties){
  let structures=0,plants=0;
  for(const s of sources){
   if(s.sourceKind==='structure')structures++;
   else if(s.sourceKind==='plant'){
    if(!/_Dead(?=\/|\.gl(?:tf|b)$|$)/i.test(s.sourceModel.split(/[?#]/,1)[0]))plants++;
   }else throw Error('Unknown source');
  }
  if(!(structures+plants))continue;
  if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>85.051129||Math.abs(lng)>180)throw Error('Invalid location');
  points.push([lng,lat,structures,plants]);
  bounds[0]=Math.min(bounds[0],lng);bounds[1]=Math.min(bounds[1],lat);
  bounds[2]=Math.max(bounds[2],lng);bounds[3]=Math.max(bounds[3],lat);
 }
 const json=Buffer.from(JSON.stringify({schemaVersion:1,cityId:id,points})),bytes=gzipSync(json);
 return {bytes,entry:{id,bounds:points.length?bounds:null,count:points.length,source:dataset.sha256,
  asset:{encoding:'gzip',bytes:bytes.length,decodedBytes:json.length,compressedSha256:hash(bytes),sha256:hash(json)}}};
}
async function download(url){
 const r=await fetch(url,{signal:AbortSignal.timeout(90000)});
 if(!r.ok)throw Error('Download failed '+r.status);
 return Buffer.from(await r.arrayBuffer());
}
async function main(){
 const publish=process.argv.includes('--publish');
 const upload=(tag,name,bytes)=>{
  const file='reports/heatmaps/'+name;
  writeFileSync(file,bytes);
  if(publish)execFileSync('gh',['release','upload',tag,file,'--clobber','--repo','vibenji/upland-city-hotspots'],{stdio:'inherit'});
 };
 mkdirSync('reports/heatmaps',{recursive:true});
 const index=JSON.parse(await download(base+'current-data/index.json'));
 if(index.schemaVersion!==1||!index.cities?.length)throw Error('Missing city index');
 const cities=[];
 let failed=0;
 for(const record of index.cities.filter(c=>c.complete&&c.dataset?.allParcels)){
  const url=record.dataset.url;
  if(!/^\d+$/.test(record.id)||!url.startsWith(base)||!/^city-data-\d{4}-\d\d-\d\d\/city-\d+-\d+-\d+\.json\.gz$/.test(url.slice(base.length)))throw Error('Unexpected asset');
  const [tag,file]=url.slice(base.length).split('/'),name=file.replace('city-','heatmap-');
  try{
   const {bytes,entry}=build(record,await download(url));
   entry.asset.url=base+tag+'/'+name;
   upload(tag,name,bytes);
   cities.push(entry);
   console.log(record.name,entry.count,bytes.length);
  }catch(error){console.error(record.name,error.message);failed++;}
 }
 if(failed||!cities.length)throw Error('Incomplete build, retaining previous index');
 upload('current-data','heatmaps.json',JSON.stringify({schemaVersion:1,cities}));
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await main();

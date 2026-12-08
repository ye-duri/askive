import assert from 'node:assert/strict';
import {onRequest} from '../functions/christmas/good-news-instrumental.m4a.js';
const data=new Uint8Array([10,11,12,13,14,15]);
const serve=(range,method='GET',extra={})=>onRequest({
 request:new Request('https://example.test/christmas/good-news-instrumental.m4a',{method,headers:{...(range?{Range:range}:{}),...extra}}),
 next:()=>new Response(method==='HEAD'?null:data,{headers:{'Content-Type':'audio/mp4','Content-Length':'6','ETag':'"track"'}})
});
for(const [range,status,contentRange,body] of [
 [undefined,200,null,[10,11,12,13,14,15]],['bytes=0-1',206,'bytes 0-1/6',[10,11]],
 ['bytes=4-',206,'bytes 4-5/6',[14,15]],['bytes=-2',206,'bytes 4-5/6',[14,15]],
 ['bytes=5-99',206,'bytes 5-5/6',[15]],['bytes=6-',416,'bytes */6',[]],['bytes=-0',416,'bytes */6',[]]
]){
 const r=await serve(range);assert.equal(r.status,status);assert.equal(r.headers.get('Content-Range'),contentRange);
 assert.equal(r.headers.get('Accept-Ranges'),'bytes');assert.equal(r.headers.get('Content-Type'),'audio/mp4');
 assert.deepEqual(Array.from(new Uint8Array(await r.arrayBuffer())),body);
}
assert.equal((await serve('bytes=0-1','GET',{'If-Range':'"old"'})).status,200);
assert.equal((await serve(undefined,'HEAD')).headers.get('Content-Length'),'6');
console.log('PASS MP4 range probe, bounded/open/suffix requests and unsatisfiable ranges');

// WKWebView and Safari can probe MP4 playback with "Range: bytes=0-1".
// Pages' static response may be a 200 even when the client requested a range.
export async function onRequest({request,next}){
 const response=await next();
 if(response.status!==200||!['GET','HEAD'].includes(request.method))return response;
 const headers=new Headers(response.headers);
 headers.set('Accept-Ranges','bytes');
 const range=request.headers.get('Range')?.trim();
 const match=range?.match(/^bytes=(\d*)-(\d*)$/i);
 const ifRange=request.headers.get('If-Range');
 if(request.method==='HEAD'||!match||(!match[1]&&!match[2])||
    (ifRange&&ifRange!==headers.get('ETag')&&ifRange!==headers.get('Last-Modified'))){
  return new Response(response.body,{status:200,headers});
 }
 const bytes=await response.arrayBuffer(),length=bytes.byteLength;
 const from=match[1]?Number(match[1]):Math.max(0,length-Number(match[2]));
 const to=match[1]&&match[2]?Math.min(length-1,Number(match[2])):length-1;
 headers.delete('Content-Encoding');
 if(!Number.isSafeInteger(from)||from<0||from>=length||to<from){
  headers.set('Content-Range','bytes */'+length);headers.set('Content-Length','0');
  return new Response(null,{status:416,headers});
 }
 headers.set('Content-Range',`bytes ${from}-${to}/${length}`);
 headers.set('Content-Length',String(to-from+1));
 return new Response(bytes.slice(from,to+1),{status:206,headers});
}

import { request } from "node:http";
import { Readable } from "node:stream";
import { isAbsolute } from "node:path";
import type { Input } from "../../../../../../services/pocket-tts/service";

// The path is deployment configuration, never supplied by a caller.
export function connectPrivate(socketPath:string) {
  if(!isAbsolute(socketPath)) throw new Error("Expected a private socket");
  return (input:Input,signal:AbortSignal)=>new Promise<ReadableStream<Uint8Array>|null>((resolve,reject)=>{
    const req=request({socketPath,path:"/speak",method:"POST",signal,agent:false,
      headers:{"Content-Type":"application/json"}},res=>{
      if(res.statusCode===200 && res.headers["content-type"]==="audio/pcm")
        return resolve(Readable.toWeb(res) as unknown as ReadableStream<Uint8Array>);
      res.resume();
      if(res.statusCode===503) resolve(null);
      else reject(new Error("Speech rejected"));
    });
    req.on("error",(error:NodeJS.ErrnoException)=>{
      if(!signal.aborted && (error.code==="ENOENT" || error.code==="ECONNREFUSED")) resolve(null);
      else reject(error);
    });
    req.end(JSON.stringify(input));
  });
}

export class AnticodexError extends Error {
  constructor(code,status=0){ super(`ANTICODEX ${code}${status ? ` (HTTP ${status})` : ''}`);this.name='AnticodexError';this.code=code;this.status=status; }
}
export function createClient({baseUrl='http://127.0.0.1:8787',getToken,fetchImpl=globalThis.fetch,timeoutMs=15000}={}) {
  const u=new URL(String(baseUrl || '').trim().replace(/\/+$/, '') || 'http://127.0.0.1:8787'); const loop=['localhost','127.0.0.1','[::1]'].includes(u.hostname);
  if((u.protocol!=='https:' && !(loop && u.protocol==='http:')) || u.username || u.password || u.pathname!=='/' || u.search || u.hash)throw new TypeError('Use an HTTPS origin, or HTTP on loopback.');
  if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>300000)throw new TypeError('Invalid timeout');
  async function req(action,args,{signal}={}){
    const timeout=AbortSignal.timeout(timeoutMs), combined=signal?AbortSignal.any([signal,timeout]):timeout;
    const headers={'Content-Type':'application/json',Accept:'application/json'}; const token=await getToken?.();if(token)headers.Authorization=`Bearer ${token}`;
    let data,resp;
    try {
      resp=await fetchImpl(new URL('/api/bridge',u),{method:'POST',headers,redirect:'error',credentials:'omit',signal:combined,body:JSON.stringify({...args,action})});
      if(!resp.ok)throw new AnticodexError(resp.status===401?'unauthenticated':resp.status===429?'rate_limited':'http_error',resp.status);
      try{data=await resp.json();}catch{throw new AnticodexError('invalid_response',resp.status);}
    }catch(e){if(combined.aborted)throw new AnticodexError(signal?.aborted?'cancelled':'timeout');if(e instanceof AnticodexError)throw e;throw new AnticodexError('network_error');}
    if(!data || typeof data!=='object' || Array.isArray(data))throw new AnticodexError('invalid_response',resp.status);
    if(data.ok===false || data.error)throw new AnticodexError('application_error',resp.status);return data;
  }
  function check(data,ok){if(!ok)throw new AnticodexError('invalid_response');return data;}
  return Object.freeze({
    async health(opts){const d=await req('health',{},opts);return check(d,d.ok===true && typeof d.name==='string' && typeof d.version==='string');},
    async models(opts){const d=await req('models',{},opts);return check(d,Array.isArray(d.providers));},
    async me(opts){const d=await req('me',{},opts);return check(d,typeof d.user?.email==='string');},
    async chat({messages,model,provider},opts){if(!Array.isArray(messages)||!messages.length||messages.some(m=>!m || !['user','assistant','system'].includes(m.role)||typeof m.content!=='string'))throw new TypeError('Expected text chat messages');
      const d=await req('chat',{model,provider,messages:messages.map(({role,content})=>({role,content})),use_mcp:false},opts);const text=d.text??d.content;return {text:check(text,typeof text==='string'),model:d.model,provider:d.provider};}
  });
}

export class AnticodexError extends Error { constructor(code:string,status?:number); readonly code:string; readonly status:number }
export interface Options { baseUrl?:string; getToken?:()=>string|undefined|Promise<string|undefined>; fetchImpl?:typeof fetch; timeoutMs?:number }
export interface RequestOptions {signal?:AbortSignal}
export interface ChatInput {model?:string;provider?:string;messages:ReadonlyArray<{role:'user'|'system'|'assistant';content:string}>}
export interface Client {health(opts?:RequestOptions):Promise<{ok:true;version:string;name:string}>;models(opts?:RequestOptions):Promise<{providers:unknown[]}>;me(opts?:RequestOptions):Promise<{user:{email:string;id?:string|number}}>;chat(input:ChatInput,opts?:RequestOptions):Promise<{text:string;model?:string;provider?:string}>}
export function createClient(options?:Options):Client;

// Requires the lockfile dependencies in web/. Mount real React components, not a string snapshot.
import {createRequire} from 'node:module';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';
const web=fileURLToPath(new URL('../web/',import.meta.url));const req=createRequire(new URL('../web/package.json',import.meta.url));
const esbuild=req('esbuild');const {JSDOM}=req('jsdom');
const entry=`import React from 'react';import {createRoot} from 'react-dom/client';import {MemoryRouter} from 'react-router-dom';import {AppProvider} from './src/lib/state.jsx';import {LoginPage,SignupPage} from './src/pages/Auth.jsx';import CodexPage from './src/pages/Codex.jsx';const root=createRoot(document.getElementById('root'));window.show=(mode)=>{const Page=({login:LoginPage,signup:SignupPage,code:CodexPage})[mode];root.render(<MemoryRouter><AppProvider><Page key={mode}/></AppProvider></MemoryRouter>);};window.finish=()=>root.unmount();`;
const bundled=await esbuild.build({stdin:{contents:entry,resolveDir:web,loader:'jsx'},bundle:true,write:false,format:'iife',platform:'browser',define:{'process.env.NODE_ENV':'"production"'},loader:{'.css':'empty'}});
const dom=new JSDOM('<div id="root"></div>',{url:'https://fixture.test',runScripts:'outside-only',pretendToBeVisual:true});const w=dom.window;const calls=[];
w.HTMLElement.prototype.scrollIntoView=function(){};w.confirm=()=>false;w.fetch=async(_,o)=>{const b=JSON.parse(o.body);return Response.json(b.action==='workspace_fs'?{ok:true,local:false}:b.action==='mcp'?{connections:[]}:{ok:true});};const accountCalls=[];w.anticodexDesktop={websiteAccount:async intent=>{calls.push(intent);return {ok:true};},account:async(action,payload)=>{accountCalls.push({action,payload});return {ok:true,token:'fixture-token',user:{id:1,email:'person@custom.test'}};},api:async()=>({ok:true})};
const buttons=()=>[...w.document.querySelectorAll('button')];const wait=async fn=>{for(let n=0;n<100;n++){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,20));}throw Error('UI assertion timed out');};
try{
 w.eval(bundled.outputFiles[0].text);w.show('login');(await wait(()=>buttons().find(b=>b.textContent==='Sign in to your online account with email'))).click();await wait(()=>calls[0]==='login');w.show('signup');(await wait(()=>buttons().find(b=>b.textContent==='Create an online account with email'))).click();await wait(()=>calls[1]==='signup'); assert.equal(w.document.querySelector('#signup-name').required,false);console.log('PASS mounted account buttons, both intents and optional display name');
 // The native email form: online authority by default, device-only by explicit choice.
 const setVal=(el,v)=>{Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value').set.call(el,v);el.dispatchEvent(new w.Event('input',{bubbles:true}));};
 setVal(w.document.querySelector('input[type=email]'),'person@custom.test');
 setVal(w.document.querySelector('input[type=password]'),'fixture-password');
 buttons().find(b=>b.textContent==='Create account').click();
 await wait(()=>accountCalls.length===1);
 assert.equal(accountCalls[0].action,'register');
 assert.equal(accountCalls[0].payload.mode,'online');
 await wait(()=>{const b=buttons().find(x=>x.textContent==='Create account');return b && !b.disabled;});
 buttons().find(b=>b.textContent==='Use only on this device').click();
 buttons().find(b=>b.textContent==='Create account').click();
 await wait(()=>accountCalls.length===2);
 assert.equal(accountCalls[1].payload.mode,'device');
 console.log('PASS native email form: online default, device-only explicit, both through the account authority');
 w.show('code');const fileByName=n=>buttons().find(b=>b.classList.contains('file-item') && b.textContent.includes(n));(await wait(()=>fileByName('ANTICODEX.md'))).click();const editor=await wait(()=>w.document.querySelector('textarea[aria-label="Edit ANTICODEX.md"]'));
 Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype,'value').set.call(editor,'draft made in test');editor.dispatchEvent(new w.Event('input',{bubbles:true}));await wait(()=>buttons().some(b=>b.textContent==='ANTICODEX.md •'));
 fileByName('src/index.js').click();await wait(()=>w.document.querySelector('textarea[aria-label="Edit src/index.js"]'));buttons().find(b=>b.textContent==='ANTICODEX.md •').click();const edited=await wait(()=>w.document.querySelector('textarea[aria-label="Edit ANTICODEX.md"]'));assert.equal(edited.value,'draft made in test');edited.dispatchEvent(new w.KeyboardEvent('keydown',{bubbles:true,key:'s',ctrlKey:true}));await wait(()=>!buttons().some(b=>b.textContent==='ANTICODEX.md •'));assert.ok(Object.values(w.localStorage).some(s=>String(s).includes('draft made in test')));console.log('PASS mounted editor: edit, open second file, return to draft and Ctrl+S in demo storage');
}finally{w.finish?.();dom.window.close();await esbuild.stop();}

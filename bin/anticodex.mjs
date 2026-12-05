#!/usr/bin/env node
import readline from 'node:readline';
import { runCli } from '../lib/cli.js';
import { chat } from '../lib/providers.js';
import {readFileSync} from 'node:fs';
import {createClient} from '../sdk/index.js';
const args=process.argv.slice(2);
if(args.length===1 && ['--version','-V'].includes(args[0])){
  console.log(JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version);
}else if(args[0]==='doctor'){
  const json=args.includes('--json');
  if(args.slice(1).some(a=>a!=='--json')){console.error('Usage: anticodex doctor [--json]');process.exitCode=2;}
  else try {const d=await createClient({baseUrl:process.env.ANTICODEX_BASE_URL || 'http://127.0.0.1:8787',timeoutMs:5000}).health();console.log(json?JSON.stringify({ok:true,version:d.version}):`Bridge reachable: ${d.name} ${d.version}`);}
  catch(e){if(json)console.log(JSON.stringify({ok:false,code:e.code || 'configuration_error'}));else console.error('Bridge unavailable. Start the local server or check ANTICODEX_BASE_URL.');process.exitCode=1;}
}else if(args[0]==='grok'){
  const { runGrok, grokRepl } = await import('../lib/grok.js');
  const rest = args.slice(1);
  const callChat = async ({ model, messages }) => {
    const out = await chat({ model, messages, temperature: 0.4 });
    const msg = out && (out.message || out);
    return { content: (msg?.content ?? msg?.text) || '', provider: out?.provider, model: out?.model };
  };
  const valueFlags = new Set(['--model','--session','--resume']);
  const positional = rest.filter((a,i)=>!a.startsWith('--') && !valueFlags.has(rest[i-1]));
  const oneShot = positional.length>0 || rest.includes('--json') || rest.includes('--list') || !process.stdin.isTTY;
  if (oneShot) {
    const res = await runGrok({ argv: rest, callChat, out: (s)=>process.stdout.write(s+'\n'), err: (s)=>process.stderr.write(s+'\n') });
    process.exitCode = res.code || 0;
  } else {
    const flagVal = (f)=>{ const i=rest.indexOf(f); return i>=0?rest[i+1]:null; };
    process.exitCode = await grokRepl({ callChat, model: flagVal('--model'), sessionId: flagVal('--session')||flagVal('--resume'), save: !rest.includes('--no-save'), out: (s)=>process.stdout.write(s+'\n'), err: (s)=>process.stderr.write(s+'\n') });
  }
}else await main();
async function main(){
const callModel = async ({ messages, tools }) => { const out = await chat({ provider: process.env.ANTICODEX_PROVIDER || 'nvidia', model: process.env.ANTICODEX_MODEL || 'default', messages, tools, temperature: 0.2 }); const msg = out && (out.message || out); return { content: (msg?.content ?? msg?.text) || '', tool_calls: (msg && msg.tool_calls) || [] }; };
const ask = (req) => new Promise((resolve) => { const rl = readline.createInterface({ input: process.stdin, output: process.stderr }); rl.question('Allow ' + req.tool + '? [y/N/always] ', (a) => { rl.close(); a = a.trim().toLowerCase(); resolve(a === 'always' ? 'allow_always' : (a === 'y' || a === 'yes') ? 'allow' : 'deny'); }); });
const res = await runCli({ argv: process.argv.slice(2), callModel, ask: process.stdin.isTTY ? ask : null, out: (s) => process.stdout.write(s + '\n'), err: (s) => process.stderr.write(s + '\n') });
process.exitCode = res.code || 0;
}

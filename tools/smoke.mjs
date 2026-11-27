import {launch,BASE} from './common.mjs';
const b=await launch();const ctx=await b.newContext({viewport:{width:1440,height:900}});const p=await ctx.newPage();const errs=[];
p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});p.on('pageerror',e=>errs.push('PAGEERR '+e.message));
for(const r of ['','quick','address/treasury','token/qyt','token/ovt','report/qyt','report/ovt','tx/t3','intel','investigations','investigation/INV-2026-014','developers','learn','learn/mint','states','signin','more','shortcuts','address/drainer']){await p.goto(BASE+'#/'+r);await p.waitForTimeout(150);const n=await p.evaluate(()=>document.querySelector('#view').innerText.length);console.log(r||'home',n)}
console.log('errors',errs);await b.close();

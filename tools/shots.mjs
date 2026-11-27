import {launch,BASE} from './common.mjs';
const out='../design/screenshots';const routes=process.argv.slice(2);
const R=routes.length?routes:['','quick','address/treasury','address/drainer','token/qyt','report/qyt','report/ovt','tx/t3','intel','investigations','investigation/INV-2026-014','developers','learn/mint','states'];
const b=await launch();
for(const [vn,w,h,mob] of [['desktop',1440,900,false],['mobile',390,844,true]])for(const sc of ['light','dark']){
 const ctx=await b.newContext({viewport:{width:w,height:h},deviceScaleFactor:mob?2:1,colorScheme:sc,isMobile:mob,hasTouch:mob});const p=await ctx.newPage();
 for(const r of R){await p.goto(BASE+'#/'+r);await p.waitForTimeout(200);await p.screenshot({path:`${out}/${vn}-${sc}-${(r||'home').replace(/\//g,'_')}.png`})}
 await ctx.close()}
await b.close();

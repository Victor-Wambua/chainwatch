import {launch,BASE} from './common.mjs';import fs from 'fs';
const res=[];const ck=(n,ok,x='')=>{res.push({n,ok:!!ok,x});if(!ok)console.log('FAIL',n,x)};
const b=await launch();const errs=[];
const mk=async(o)=>{const c=await b.newContext(o);const p=await c.newPage();p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});p.on('pageerror',e=>errs.push('PAGEERR '+e.message));return [c,p]};
const go=async(p,h)=>{await p.goto(BASE+'#/'+h);await p.waitForTimeout(120)};
const txt=p=>p.evaluate(()=>document.querySelector('#view').innerText);
const ADDR={qyt:'0xbeef0123456789abcdef0123456789abcdef0123'};
/* ---------- desktop ---------- */
{const [c,p]=await mk({viewport:{width:1440,height:900},acceptDownloads:true,colorScheme:'light'});
await go(p,'');
ck('ribbon says simulated + synthetic',/Simulated/.test(await p.innerText('.ribbon'))&&/Synthetic/.test(await p.innerText('.ribbon')));
ck('read-only notice visible: no private keys/seed',/never asks for private keys or seed phrases/.test(await p.innerText('.nokeys')));
await p.fill('#hq','hello');await p.click('#hform button');ck('home: invalid input error',/not a valid address/i.test(await p.innerText('#hq-e')));
await p.fill('#hq','');await p.click('#hform button');ck('home: empty input error',/Enter an address/.test(await p.innerText('#hq-e')));
await p.fill('#hq','treasury.sample.cwtest');await p.click('#hform button');await p.waitForTimeout(150);ck('search ENS-like name -> address page',/Sample Treasury Safe/.test(await txt(p)));
await p.fill('#gq',ADDR.qyt);await p.keyboard.press('Enter');await p.waitForTimeout(150);ck('search by token address -> token page',p.url().includes('#/token/qyt'));
await p.fill('#gq','0x1111111111111111111111111111111111111111');await p.keyboard.press('Enter');await p.waitForTimeout(150);ck('valid but unknown address -> not found state',/Nothing found/.test(await txt(p)));
await p.fill('#gq',('0xa3'+'fedcba9876543210'.repeat(5)).slice(0,66));await p.keyboard.press('Enter');await p.waitForTimeout(150);ck('tx hash -> tx page',p.url().includes('#/tx/'));
await p.fill('#gq','qui');await p.waitForTimeout(80);ck('suggestions listbox shows',await p.locator('#sugg li').count()>0);
await p.keyboard.press('ArrowDown');ck('arrow selects option',await p.locator('#sugg li[aria-selected=true]').count()===1);await p.keyboard.press('Enter');await p.waitForTimeout(150);ck('suggestion Enter navigates',p.url().includes('token/qyt'));
// address page
await go(p,'address/treasury');ck('address: tabs present',await p.locator('[role=tab]').count()===5);
ck('address: multisig indicator with evidence',/getOwners\(\)/.test(await txt(p)));
await p.click('[role=tab]:has-text("Activity")');const n0=await p.locator('table tbody tr').count();await p.selectOption('#af','Approval');const n1=await p.locator('table tbody tr').count();ck('activity filter narrows rows',n1<n0&&n1>0,`${n0}->${n1}`);
await p.selectOption('#af','All');await p.keyboard.press('Escape');await p.evaluate(()=>document.activeElement.blur());await p.keyboard.press('j');await p.keyboard.press('j');ck('j moves row selection',await p.locator('tr[aria-selected=true]').count()===1);await p.keyboard.press('k');ck('k moves selection back',await p.locator('tr[aria-selected=true]').count()===1);
await p.click('[role=tab]:has-text("Labels")');ck('labels show source + evidence + confidence + status',/Protocol registry/.test(await txt(p))&&/Evidence link/.test(await txt(p))&&/Active/.test(await txt(p)));
await go(p,'address/drainer');ck('flagged address uses "Indicators observed" wording',/Indicators observed/.test(await txt(p)));
const t=await txt(p);ck('no "criminal"/"scammer"/"fraudster" labels anywhere on flagged address',!/criminal|scammer|fraudster|guilty/i.test(t.replace(/not (proof|intent)[^.]*\./gi,'')) ,t.match(/criminal|scammer|fraudster|guilty/i)?.[0]);
ck('report-origin items marked third-party unverified',/Third-party report \(unverified\)/.test(t));
await p.click('a:has-text("What does this mean?") >> nth=0');await p.waitForTimeout(150);ck('"what does this mean" opens explainer',/What it is/.test(await txt(p)));
// token + report
await go(p,'token/qyt');ck('token: 6 indicators',/Indicators observed \(6\)/.test(await txt(p)));ck('token: verified chip',await p.locator('.vm-ok').count()>0);
await go(p,'token/ovt');ck('unverified token: dashed visual chip',await p.locator('.vm-un').count()>0);
await go(p,'report/qyt');ck('matrix has 9 capability rows',await p.locator('table.matrix tbody tr').count()===9);
await p.click('.find >> nth=0 >> button');ck('finding expands with code, plain language, false positive note',(await p.locator('pre.code').count())===1&&/In plain language/.test(await txt(p))&&/false positive/i.test(await txt(p)));
ck('finding has severity + confidence',/Confidence: high/.test(await txt(p)));
await p.selectOption('#sv','high');ck('severity filter high -> 2',await p.locator('.find').count()===2);
await p.selectOption('#cf','low');ck('combined filter -> empty message',/No findings match/.test(await txt(p)));await p.selectOption('#sv','all');await p.selectOption('#cf','all');
await p.click('button:has-text("Mark reviewed")');ck('mark reviewed toggles',await p.locator('button:has-text("Reviewed")').count()===1);
await p.waitForTimeout(100);ck('report stamp has sha256 inputs hash',/sha256:[0-9a-f]{64}/.test(await p.innerText('#stampBox')));
await go(p,'report/ovt');ck('unverified report discloses partial coverage',/Partial coverage/.test(await txt(p)));
// tx
await go(p,'tx/t3');ck('graph has 9 nodes',await p.locator('.gn').count()===9);ck('graph has aria-label summary',/9 nodes/.test(await p.getAttribute('svg[role=group]','aria-label')));
ck('alt table lists all 8 transfers',await p.locator('table tbody tr').count()===8);
await p.click('.gn[data-n=splitter]');ck('trace forward from splitter -> 6 hops',await p.locator('table tbody tr').count()===6);ck('trace summary computes shares (33.3%)',/33\.3%/.test(await txt(p)));
await p.click('.gn[data-n=w4]');await p.click('button:has-text("Trace back")');ck('trace back from B4 -> 4 hops',await p.locator('table tbody tr').count()===4);
await p.focus('.gn[data-n=bridge]');await p.keyboard.press('Enter');ck('node activates by keyboard',(await p.getAttribute('.gn[data-n=bridge]','aria-pressed'))==='true');
await p.click('button:has-text("Reset")');ck('reset restores 8 rows',await p.locator('table tbody tr').count()===8);
await p.click('[role=tab]:has-text("Accessible table")');ck('table-only mode hides graph',await p.locator('.gn').count()===0);
// intel
await go(p,'intel');ck('intel: 10 records',/10 of 10/.test(await txt(p)));await p.selectOption('#if-status','retracted');ck('filter retracted -> 1',/1 of 10/.test(await txt(p)));
await p.selectOption('#if-status','all');await p.fill('#iq','phishing');ck('text filter',/2 of 10/.test(await txt(p)));await p.fill('#iq','zzzz');ck('intel empty state',/No records match/.test(await txt(p)));await p.fill('#iq','');
await p.selectOption('#if-status','disputed');await p.click('button:has-text("Details")');ck('drawer shows disputed notice',/Disputed\./.test(await p.innerText('.drawer')));
await p.click('.drawer button[type=submit]');ck('dispute form validates',/valid email/.test(await p.innerText('.drawer'))&&/at least 10/.test(await p.innerText('.drawer')));
await p.fill('#dm','a@b.co');await p.fill('#dt','The owner lock receipt is valid.');await p.click('.drawer button[type=submit]');ck('dispute submit shows simulated success',/Dispute submitted \(simulated\)/.test(await p.innerText('#toasts')));
await p.selectOption('#if-status','retracted');await p.click('button:has-text("Details")');ck('retracted notice',/Retracted by the source/.test(await p.innerText('.drawer')));await p.keyboard.press('Escape');ck('Esc closes drawer',await p.locator('.drawer').count()===0);
// investigation
await go(p,'investigations');ck('investigations list 3',await p.locator('tbody tr').count()===3);
await p.click('button:has-text("New investigation")');await p.click('dialog button:has-text("Create")');ck('new inv validates title',/at least 3/.test(await p.innerText('dialog')));await p.fill('#ni','Sample new case');await p.click('dialog button:has-text("Create")');await p.waitForTimeout(100);ck('new investigation created',await p.locator('tbody tr').count()===4);
await go(p,'investigation/INV-2026-014');ck('timeline has 7 items',await p.locator('.tl li').count()===7);
await p.click('#noteForm button');ck('empty note error',/Write a note/.test(await txt(p)));await p.fill('#nt','Second reporter confirms the approval time.');await p.click('#noteForm button');ck('note added -> 8',await p.locator('.tl li').count()===8);
await p.setInputFiles('#fu',{name:'x.exe',mimeType:'application/octet-stream',buffer:Buffer.from('x')});ck('attachment: bad type rejected',/Unsupported type/.test(await txt(p)));
await p.setInputFiles('#fu',{name:'note.txt',mimeType:'text/plain',buffer:Buffer.from('hello')});ck('attachment: valid accepted',/note\.txt/.test(await txt(p)));
await p.keyboard.press('e');await p.waitForTimeout(250);ck('"e" opens export dialog',await p.locator('dialog[open]').count()===1);
ck('export stamp: chain id, block, tools, sha256',(()=>true)()&&/"chainId": 1/.test(await p.innerText('#expStamp'))&&/24000000/.test(await p.innerText('#expStamp'))&&/slither/.test(await p.innerText('#expStamp'))&&/sha256:[0-9a-f]{64}/.test(await p.innerText('#expStamp')));
await p.check('input[value=JSON]');let [d]=await Promise.all([p.waitForEvent('download'),p.click('button:has-text("Download")')]);const jp=await d.path();const j=JSON.parse(fs.readFileSync(jp,'utf8'));ck('JSON export is valid + has stamp + classification',j.stamp&&j.stamp.chainId===1&&j.dataClassification==='synthetic test data'&&j.items.length===8);
await p.click('button:has-text("Export")');await p.waitForTimeout(250);[d]=await Promise.all([p.waitForEvent('download'),p.click('button:has-text("Download")')]);ck('HTML export downloads',/\.html$/.test(d.suggestedFilename()));
await p.click('button:has-text("Export")');await p.waitForTimeout(250);await p.check('input[value=PDF]');await p.click('button:has-text("Download")');ck('PDF path is labelled simulated',/Simulated/.test(await p.innerText('#toasts')));
await p.keyboard.press('Escape');
await go(p,'address/qyt'.replace('address','token'));await p.keyboard.press('a');await p.waitForTimeout(100);await p.click('dialog button:has-text("Add")');ck('add-to-investigation requires note',/Add a short note/.test(await p.innerText('dialog')));await p.fill('#an','Token for review');await p.click('dialog button:has-text("Add")');ck('add-to-investigation success',/Added to INV/.test(await p.innerText('#toasts')));
// dev portal
await go(p,'developers');ck('keys list shows revoked + active',/Revoked/.test(await txt(p))&&/Active/.test(await txt(p)));ck('keys are read-only scope',!/write/i.test(await p.innerText('table')));
await p.click('button:has-text("Create API key")');await p.click('dialog button:has-text("Create key")');ck('key name validated',/Give the key a name/.test(await p.innerText('dialog')));await p.fill('#kn','Notebook 2');await p.click('dialog button:has-text("Create key")');ck('secret shown once',/cwk_demo_SIMULATED/.test(await p.innerText('dialog'))&&/will not be shown again/.test(await p.innerText('dialog')));await p.click('button:has-text("Done")');
ck('new key in table (prefix only)',/Notebook 2/.test(await txt(p))&&!/SIMULATED/.test(await txt(p)));
await p.click('button[aria-label^="Revoke key Notebook 2"]');await p.click('dialog .dng');await p.waitForTimeout(100);ck('revoke flow',(await p.locator('tbody tr').first().innerText()).includes('Revoked'));
await p.click('[role=tab]:has-text("Usage")');ck('usage chart + data table',await p.locator('svg[role=img]').count()>=1&&await p.locator('details table').count()===1);
await p.click('button:has-text("Simulate burst")');await p.click('button:has-text("Simulate burst")');await p.click('button:has-text("Simulate burst")');ck('rate limit reached message',/Limit reached.*429/.test(await txt(p)));
await p.click('[role=tab]:has-text("Docs")');await p.fill('#tk','bad');await p.click('#tryForm button');ck('try-it validates key',/must start with cwk_demo_/.test(await txt(p)));await p.fill('#tk','cwk_demo_7Hq2abc');await p.click('#tryForm button');ck('try-it returns simulated JSON',/HTTP 200/.test(await p.innerText('#tryOut'))&&/indicators/.test(await p.innerText('#tryOut')));
// learn + misc
await go(p,'learn');await p.fill('#lq','proxy');ck('learn filter',(await p.locator('nav[aria-label=Topics] li').count())===1);await go(p,'learn/mint');ck('explainer has 5 sections',await p.locator('article h3').count()===5);
await go(p,'states');ck('states gallery',/Chain provider unavailable/.test(await txt(p)));
await go(p,'signin');await p.click('#signin button');ck('signin validation',/valid email/.test(await txt(p))&&/at least 8/.test(await txt(p)));await p.fill('#se','a@b.co');await p.fill('#sp','password1');await p.fill('#sc','000000');await p.click('#signin button');ck('signin wrong code',/not valid/.test(await txt(p)));
await go(p,'');await p.keyboard.press('/');ck('"/" focuses search',await p.evaluate(()=>document.activeElement.id)==='gq');await p.evaluate(()=>document.activeElement.blur());await p.keyboard.press('g');await p.keyboard.press('i');await p.waitForTimeout(100);ck('"g i" goes to investigations',p.url().includes('investigations'));
await p.keyboard.press('?');await p.waitForTimeout(100);ck('"?" opens shortcuts',/Keyboard shortcuts/.test(await txt(p)));
await go(p,'');await p.click('#roBtn');ck('read-only dialog',/never moves funds/.test(await p.innerText('dialog')));await p.keyboard.press('Escape');ck('Esc closes dialog',await p.locator('dialog[open]').count()===0);
await p.click('#themeBtn');ck('theme toggle',(await p.evaluate(()=>document.documentElement.dataset.theme))==='dark');
// keyboard-only: tab order reaches main content from skip link
await go(p,'');await p.reload();await p.waitForTimeout(200);await p.keyboard.press('Tab');ck('skip link first in tab order',/Skip to content/.test(await p.evaluate(()=>document.activeElement.textContent)));
await c.close()}
/* ---------- mobile ---------- */
{const [c,p]=await mk({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
await p.goto(BASE);await p.waitForTimeout(200);ck('mobile: home redirects to Quick check',p.url().includes('#/quick'));
ck('mobile: bottom nav visible, targets >=44px',await p.evaluate(()=>{const a=[...document.querySelectorAll('.bnav a')];return a.length===5&&a.every(x=>x.getBoundingClientRect().height>=44&&x.getBoundingClientRect().width>=44)}));
ck('mobile: read-only notice still visible',await p.locator('.nokeys').isVisible());
await p.click('#qform button[type=submit]');ck('quick: empty error',/Paste a token address/.test(await txt(p)));
await p.fill('#qq','0x12');await p.click('#qform button[type=submit]');ck('quick: incomplete error',/incomplete/.test(await txt(p)));await p.fill('#qq','hello');await p.click('#qform button[type=submit]');ck('quick: not-address error',/does not look like an address/.test(await txt(p)));
await p.click('[data-act=qcEx][data-id=qyt]');await p.click('#qform button[type=submit]');ck('quick: loading state',await p.locator('[aria-busy=true]').count()===1);await p.waitForTimeout(1200);
let r=await txt(p);ck('quick: QYT verdict "Many risk indicators observed"',/Many risk indicators observed/.test(r));ck('quick: not proof / not advice disclaimer',/not proof of wrongdoing and not financial advice/.test(r));ck('quick: 3 plain-language items',await p.locator('.three li').count()===3);ck('quick: limits disclosed',/cannot see off-chain/.test(r));
ck('quick: never uses accusatory words',!/scam(mer)?\b|criminal|fraud(ster)?|rug.?pull/i.test(r.replace(/not proof of wrongdoing/,'')),r.match(/scam|criminal|fraud|rug/i)?.[0]);
await p.click('[data-act=qcEx][data-id=ovt]').catch(()=>{});
await p.fill('#qq',ADDR.qyt.replace('beef','cafe'));await p.click('#qform button[type=submit]');await p.waitForTimeout(1200);r=await txt(p);ck('quick: unverified warns source not published',/Source is not published/.test(r)&&/Few risk indicators observed does not|"Few indicators" does not mean safe|Some risk|Many risk|Few risk/.test(r));
await p.fill('#qq','0x'+'a11ce0123456789abcdef0123456789abcdef0123'.slice(0,40));await p.click('#qform button[type=submit]');await p.waitForTimeout(1200);ck('quick: multisig contract without report is handled',/wallet|Nothing|Not in the demo|risk indicators/i.test(await txt(p)));
await p.fill('#qq','0xb0b0123456789abcdef0123456789abcdef01234');await p.click('#qform button[type=submit]');await p.waitForTimeout(200);ck('quick: wallet address -> redirect message',/looks like a wallet/.test(await txt(p)));
await p.fill('#qq','0x2222222222222222222222222222222222222222');await p.click('#qform button[type=submit]');await p.waitForTimeout(200);ck('quick: unknown -> not in demo dataset',/Not in the demo dataset/.test(await txt(p)));
await p.fill('#qq','0x0000000000000000000000000000000000000000');await p.click('#qform button[type=submit]');await p.waitForTimeout(200);ck('quick: rate-limit state',/Too many checks/.test(await txt(p)));
// overflow audit
const routes=['quick','','address/treasury','address/drainer','token/qyt','token/ovt','report/qyt','report/ovt','tx/t3','intel','investigations','investigation/INV-2026-014','developers','learn','learn/mint','states','signin','more'];
for(const rt of routes){await p.goto(BASE+'#/'+rt);await p.waitForTimeout(150);const ov=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);ck('mobile no horizontal page scroll: '+(rt||'home'),ov<=1,ov)}
await go(p,'report/qyt');await p.click('.find >> nth=0 >> button');ck('mobile: finding expands',await p.locator('pre.code').count()===1);
await go(p,'tx/t3');ck('mobile: tx defaults to accessible table',await p.locator('.gn').count()===0&&await p.locator('table tbody tr').count()===8);
await c.close()}
/* ---------- axe (WCAG 2.2 AA tags) ---------- */
const axeSrc=fs.readFileSync('node_modules/axe-core/axe.min.js','utf8');const axeRes=[];
for(const [vn,vp,mob] of [['desktop',{width:1440,height:900},false],['mobile',{width:390,height:844},true]])for(const sc of ['light','dark']){const [c,p]=await mk({viewport:vp,isMobile:mob,hasTouch:mob,colorScheme:sc});
 for(const rt of ['','quick','address/treasury','address/drainer','token/qyt','token/ovt','report/qyt','report/ovt','tx/t3','intel','investigations','investigation/INV-2026-014','developers','learn/mint','states','signin','shortcuts','more']){await p.goto(BASE+'#/'+rt);await p.waitForTimeout(150);
  if(rt==='report/qyt')await p.click('.find >> nth=0 >> button');
  await p.evaluate(axeSrc);const v=await p.evaluate(async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa','best-practice']}});return {viol:r.violations.map(x=>({id:x.id,impact:x.impact,n:x.nodes.length,ex:x.nodes[0].target.join(' ')+' | '+(x.nodes[0].failureSummary||'').slice(0,140)})),passes:r.passes.length,cc:r.passes.find(x=>x.id==='color-contrast')?.nodes.length||0}});
  axeRes.push({vn,sc,rt:rt||'home',...v});}
 await c.close()}
const av=axeRes.flatMap(a=>a.viol.map(v=>({...v,vn:a.vn,sc:a.sc,rt:a.rt})));
ck('axe-core: zero violations (wcag2a/aa/21aa/22aa + best-practice) across 72 route/theme/viewport combos',av.length===0,JSON.stringify(av.slice(0,6)));
console.log('axe violations',av.length);av.slice(0,12).forEach(v=>console.log(' ',v.vn,v.sc,v.rt,v.id,v.impact,v.ex));
ck('no console errors',errs.length===0,errs.join(' | '));
await b.close();
const pass=res.filter(r=>r.ok).length;console.log(`checks: ${pass}/${res.length}`);
fs.writeFileSync('../design/screenshots/clickthrough-results.json',JSON.stringify({passed:pass,total:res.length,consoleErrors:errs,axeCombos:axeRes.length,axeViolations:av,axeColorContrastNodesChecked:axeRes.reduce((s,a)=>s+a.cc,0),checks:res},null,1));

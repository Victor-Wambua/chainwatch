import {launch,BASE} from './common.mjs';
const b=await launch();const c=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,colorScheme:'light'});const p=await c.newPage();
await p.goto(BASE+'#/quick');await p.waitForTimeout(200);await p.click('[data-act=qcEx][data-id=qyt]');await p.click('#qform button[type=submit]');await p.waitForTimeout(1300);
await p.screenshot({path:'../design/screenshots/mobile-light-quick-result.png'});
await p.fill('#qq','0xcafe0123456789abcdef0123456789abcdef0123');await p.click('#qform button[type=submit]');await p.waitForTimeout(1300);await p.screenshot({path:'../design/screenshots/mobile-light-quick-result-unverified.png',fullPage:true});
await c.close();
const d=await b.newContext({viewport:{width:1440,height:900},colorScheme:'dark'});const q=await d.newPage();await q.goto(BASE+'#/report/qyt');await q.click('.find >> nth=0 >> button');await q.evaluate(()=>scrollTo(0,650));await q.waitForTimeout(150);await q.screenshot({path:'../design/screenshots/desktop-dark-report-expanded.png'});
await b.close();

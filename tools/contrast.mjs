import fs from 'fs';
const T=JSON.parse(fs.readFileSync('../design/design-tokens.json','utf8'));
const lin=c=>{c/=255;return c<=.03928?c/12.92:((c+.055)/1.055)**2.4};
const L=h=>{const [r,g,b]=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));return .2126*lin(r)+.7152*lin(g)+.0722*lin(b)};
const cr=(a,b)=>{const x=L(a),y=L(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
const P=[['ink','paper',4.5],['ink','surface',4.5],['ink-2','paper',4.5],['ink-2','surface',4.5],['ink-2','sunken',4.5],['on-brand','brand',4.5],['on-brand-soft','brand-soft',4.5],['brand','surface',4.5],['brand','paper',4.5],['ok','ok-soft',4.5],['warn','warn-soft',4.5],['bad','bad-soft',4.5],['info','info-soft',4.5],['ok','surface',4.5],['warn','surface',4.5],['bad','surface',4.5],['info','surface',4.5],['surface','bad',4.5],['line-strong','surface',3],['line-strong','paper',3],['focus','surface',3],['focus','paper',3],['brand','surface',3],['chart-a','surface',3],['chart-b','surface',3],['chart-c','surface',3],['ink','brand-soft',4.5],['bad','sunken',4.5],['warn','sunken',4.5]];
const out=[];let fail=0;for(const th of ['light','dark'])for(const [f,bg,min] of P){const t=T[th];if(!t[f]||!t[bg])continue;const r=cr(t[f],t[bg]);const pass=r>=min;if(!pass)fail++;out.push({theme:th,fg:f,bg,ratio:+r.toFixed(2),min,pass})}
console.log('token pairs',out.length,'fail',fail);out.filter(o=>!o.pass).forEach(o=>console.log(' FAIL',o));
fs.writeFileSync('../design/screenshots/contrast-results.json',JSON.stringify({pairs:out,failures:fail},null,1));

import fs from 'fs';
const T=JSON.parse(fs.readFileSync('../design/design-tokens.json','utf8'));
const blk=o=>Object.entries(o).map(([k,v])=>`  --${k}: ${v};`).join('\n');
const css=`/* ChainWatch design tokens (generated from design-tokens.json by tools/tok2css.mjs) */
:root{\n${blk(T.light)}
  --font-ui: "Inter","Segoe UI",system-ui,-apple-system,Roboto,sans-serif;
  --font-mono: ui-monospace,"SF Mono","JetBrains Mono",Menlo,Consolas,monospace;
  --r-1:3px;--r-2:6px;--r-3:10px;--s-1:4px;--s-2:8px;--s-3:12px;--s-4:16px;--s-5:24px;--s-6:32px;
}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){\n${blk(T.dark)}\n}}
:root[data-theme="dark"]{\n${blk(T.dark)}\n}
`;
fs.writeFileSync('../design/prototype/tokens.css',css);fs.writeFileSync('../design/design-tokens.css',css);console.log('ok');

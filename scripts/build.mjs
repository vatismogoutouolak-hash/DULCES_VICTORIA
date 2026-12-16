import {build} from 'esbuild';
import {mkdir,copyFile,cp,writeFile} from 'node:fs/promises';
await mkdir('public',{recursive:true});
for(const name of ['index.html','style.css','app.js','opening.js','backend.js','site-editor.js','cover.webp','cover-mobile.webp','logo-dulces-victoria.webp','icone-dulces-victoria.webp']) await copyFile(name,`public/${name}`);
await cp('creations','public/creations',{recursive:true});
await build({entryPoints:['react-bits/premium.jsx'],bundle:true,minify:true,format:'esm',outfile:'public/premium-motion.js',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}});
await writeFile('public/robots.txt','User-agent: *\nAllow: /\n');
console.log('Public site assets built.');

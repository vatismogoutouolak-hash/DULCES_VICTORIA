import {mkdir,copyFile,cp,writeFile} from 'node:fs/promises';
await mkdir('public',{recursive:true});
for(const name of ['index.html','style.css','app.js','opening.js','backend.js','site-editor.js','cover.webp','cover-mobile.webp','logo-dulces-victoria.webp','icone-dulces-victoria.webp']) await copyFile(name,`public/${name}`);
await cp('creations','public/creations',{recursive:true});
await cp('fiches','public/fiches',{recursive:true});
await cp('seo','public/seo',{recursive:true});
await writeFile('public/robots.txt','User-agent: *\nAllow: /\nSitemap: https://dulesvictoria.tech/sitemap.xml\n');
console.log('Public site assets built.');

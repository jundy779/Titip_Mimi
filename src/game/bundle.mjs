import {build} from 'vite';

import {transform} from 'esbuild';
import {writeFile} from 'node:fs/promises';

const result=await build({
  configFile:false,publicDir:false,
  build:{
    target:'es2022',outDir:'public',write:false,minify:false,emptyOutDir:false,reportCompressedSize:false,
    lib:{entry:'src/game/mimi-scene3d.js',formats:['es'],fileName:()=> 'mimi-scene.js'},
    rollupOptions:{output:{inlineDynamicImports:true,compact:true}}
  }
});

// Vite preserves whitespace for ES libraries. Ship one compact browser module.
const chunk=(Array.isArray(result)?result[0]:result).output.find(o=>o.isEntry);
const {code}=await transform(chunk.code,{target:'es2022',format:'esm',minify:true,legalComments:'eof'});
await writeFile(new URL('../../public/mimi-scene.js',import.meta.url),code);

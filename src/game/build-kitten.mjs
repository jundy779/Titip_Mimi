import {packGlb} from './pack-glb.mjs';
import {writeFile} from 'node:fs/promises';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {kitten} from './kitten.mjs';

// GLTFExporter memerlukan FileReader di Node untuk menggabungkan buffer GLB.
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
const base=process.argv.includes('--base');
const buffer = await new GLTFExporter().parseAsync(kitten(!base), {binary:true});
const path=base?'../../design/mimi/base.glb':'../../public/mimi-kitten.glb';
await writeFile(new URL(path,import.meta.url),base?new Uint8Array(buffer):await packGlb(buffer));

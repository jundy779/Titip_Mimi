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
const buffer = await new GLTFExporter().parseAsync(kitten(), {binary:true});
await writeFile(new URL('../../public/mimi-kitten.glb',import.meta.url),new Uint8Array(buffer));

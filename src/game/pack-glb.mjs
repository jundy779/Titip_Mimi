// GLTFExporter memberi satu accessor per bufferView. Pertahankan urutan
// indeks, karena bentuk mulut dan bobot kulit memakai nomor simpul yang sama.
import {MeshoptEncoder} from 'meshoptimizer';

function word(n) {
  const b=Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
}
function pad(b,value=0) {
  return Buffer.concat([b,Buffer.alloc((4-b.length%4)%4,value)]);
}
export async function packGlb(data) {
  await MeshoptEncoder.ready;
  const source=Buffer.from(data), end=20+source.readUInt32LE(12);
  const gltf=JSON.parse(source.toString('utf8',20,end)), bin=source.subarray(end+8);
  const ext='EXT_meshopt_compression';
  const chunks=[];
  let offset=0;
  for(const [i,view] of gltf.bufferViews.entries()) {
    const a=gltf.accessors[i];
    if(a.bufferView!==i || a.byteOffset)throw Error('Accessor GLB tidak sesuai');
    const start=view.byteOffset??0;
    const bytes=bin.subarray(start,start+view.byteLength);
    const mode=view.target===34963?'INDICES':'ATTRIBUTES';
    const stride=view.byteStride??(mode==='INDICES'?(a.componentType===5123?2:4):64);
    const coded=MeshoptEncoder.encodeGltfBuffer(bytes,a.count,stride,mode);
    view.buffer=1;
    view.extensions={[ext]:{buffer:0,byteOffset:offset,byteLength:coded.length,
      byteStride:stride,count:a.count,mode}};
    const chunk=pad(coded);
    chunks.push(chunk);
    offset+=chunk.length;
  }
  gltf.extensionsRequired=[...gltf.extensionsRequired??[],ext];
  gltf.extensionsUsed=[...gltf.extensionsUsed??[],ext];
  gltf.buffers=[{byteLength:offset},{...gltf.buffers[0],extensions:{[ext]:{fallback:true}}}];
  const json=pad(Buffer.from(JSON.stringify(gltf)),32);
  return Buffer.concat([source.subarray(0,8),word(28+json.length+offset),word(json.length),
    Buffer.from('JSON'),json,word(offset),Buffer.from('BIN\0'),...chunks]);
}

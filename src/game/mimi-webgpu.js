import {mat4} from 'gl-matrix';
import {Matrix4,PlaneGeometry,MeshBasicMaterial,Mesh,BackSide,DoubleSide,AdditiveBlending} from 'three';
import shader from './mimi.wgsl?raw';

// Scene objects supply transforms and geometry. All pipelines, textures,
// skeletal skinning, draw calls and presentation here use the native GPU API.
export async function nativeScene(canvas,fail) {
  if(!navigator.gpu || new URLSearchParams(location.search).get('renderer')==='webgl')return null;
  const adapter=await navigator.gpu.requestAdapter();
  if(!adapter)return null;
  const gpu=await adapter.requestDevice();
  const format=navigator.gpu.getPreferredCanvasFormat();
  const module=gpu.createShaderModule({code:shader});
  const errors=(await module.getCompilationInfo()).messages.filter(m=>m.type==='error');
  if(errors.length){gpu.destroy();throw Error(errors.map(m=>m.lineNum+' '+m.message).join('\n'));}
  const vertex=GPUShaderStage.VERTEX, fragment=GPUShaderStage.FRAGMENT;
  const frameLayout=gpu.createBindGroupLayout({entries:[
    {binding:0,visibility:vertex|fragment,buffer:{type:'uniform'}},
    {binding:1,visibility:vertex|fragment,buffer:{type:'read-only-storage'}},
    {binding:2,visibility:vertex,buffer:{type:'read-only-storage'}}
  ]});
  const materialLayout=gpu.createBindGroupLayout({entries:[
    {binding:0,visibility:fragment,texture:{}},
    {binding:1,visibility:fragment,sampler:{}}
  ]});
  const layout=gpu.createPipelineLayout({bindGroupLayouts:[frameLayout,materialLayout]});
  const pipelines=new Map();
  let samples=4;
  function pipeline(cullMode,transparent,add,lines,paint) {
    const key=(cullMode==='none'?0:cullMode==='front'?1:2) |
      (transparent?4:0) | (add?8:0) | (lines?16:0) | (paint<<5) | (samples===1?1<<24:0);
    if(pipelines.has(key))return pipelines.get(key);
    const blend=transparent?{
      color:{srcFactor:'src-alpha',dstFactor:add?'one':'one-minus-src-alpha'},
      alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}
    }:undefined;
    const value=gpu.createRenderPipeline({
      layout,vertex:{module,entryPoint:'vertex',buffers:[{arrayStride:76,
        attributes:[3,3,2,4,4,3].map((n,i)=>({shaderLocation:i,offset:[0,12,24,32,48,64][i],format:'float32x'+n}))}]},
      fragment:{module,entryPoint:['flatPaint','fragment','facePaint'][paint],targets:[{format,blend}]},
      primitive:{topology:lines?'line-list':'triangle-list',cullMode},
      multisample:{count:samples},
      depthStencil:{format:'depth24plus',depthCompare:'less-equal',depthWriteEnabled:!transparent}
    });
    pipelines.set(key,value);
    return value;
  }
  const buffer=(size,usage)=>gpu.createBuffer({size,usage:usage|GPUBufferUsage.COPY_DST});
  const frame=new Float32Array(28), stride=44, items=new Float32Array(512*stride), palette=new Float32Array(128*16);
  const globals=buffer(frame.byteLength,GPUBufferUsage.UNIFORM);
  const objects=buffer(items.byteLength,GPUBufferUsage.STORAGE);
  const bones=buffer(palette.byteLength,GPUBufferUsage.STORAGE);
  const sceneGroup=gpu.createBindGroup({layout:frameLayout,entries:[globals,objects,bones].map((buffer,binding)=>({binding,resource:{buffer}}))});
  const sampler=gpu.createSampler({magFilter:'linear',minFilter:'linear'});
  const coatSampler=gpu.createSampler({magFilter:'linear',minFilter:'linear',mipmapFilter:'linear'});
  const maps=new Map(),meshes=new WeakMap();
  function texture(map) {
    const image=map?.image;
    let data=maps.get(map);
    if(!data) {
      const size=[image?.width??1,image?.height??1];
      const levels=map?.userData?.coat ? 1+Math.floor(Math.log2(Math.max(...size))) : 1;
      const value=gpu.createTexture({size,mipLevelCount:levels,format:'rgba8unorm-srgb',
        usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});
      if(!image)gpu.queue.writeTexture({texture:value},new Uint8Array([255,255,255,255]),{},size);
      const group=gpu.createBindGroup({layout:materialLayout,entries:[
        {binding:0,resource:value.createView()},{binding:1,resource:levels>1?coatSampler:sampler}]});
      data={group,value,size,levels,version:-1};
      maps.set(map,data);
    }
    if(image&&data.version!==map.version) {
      gpu.queue.copyExternalImageToTexture({source:image,flipY:map.flipY},{texture:data.value},data.size);
      // Hanya atlas bulu statis. Wajah dan air tetap diperbarui pada satu tingkat.
      let source=image;
      for(let level=1;level<data.levels;level++){
        const small=document.createElement('canvas');
        const w=small.width=Math.max(1,data.size[0]>>level);
        const h=small.height=Math.max(1,data.size[1]>>level);
        small.getContext('2d').drawImage(source,0,0,w,h);
        gpu.queue.copyExternalImageToTexture({source:small,flipY:map.flipY},
          {texture:data.value,mipLevel:level},[w,h]);
        source=small;
      }
      data.version=map.version;
    }
    return data.group;
  }
  function geometry(g) {
    const a=g.attributes, pos=a.position;
    let data=meshes.get(g);
    if(!data){
      const indices=g.index?new Uint32Array(g.index.array):Uint32Array.from({length:pos.count},(_,i)=>i);
      const ib=buffer(indices.byteLength,GPUBufferUsage.INDEX);
      gpu.queue.writeBuffer(ib,0,indices);
      const packed=new Float32Array(pos.count*19);
      data={packed,ib,vb:buffer(packed.byteLength,GPUBufferUsage.VERTEX),count:indices.length,version:-1};
      meshes.set(g,data);
    }
    if(data.version!==pos.version) {
      const morph=g.morphAttributes.position?.[0];
      for(let i=0;i<pos.count;i++){
        let k=i*19;
        for(const [attr,width] of [[pos,3],[a.normal,3],[a.uv,2],[a.skinIndex,4],[a.skinWeight,4],[morph,3]]){
          if(attr)for(let j=0;j<attr.itemSize;j++)data.packed[k+j]=attr.getComponent(i,j);
          k+=width;
        }
        if(morph&&!g.morphTargetsRelative)for(let j=0;j<3;j++)data.packed[i*19+16+j]-=pos.getComponent(i,j);
      }
      gpu.queue.writeBuffer(data.vb,0,data.packed);
      data.version=pos.version;
    }
    return data;
  }
  const sky=new Mesh(new PlaneGeometry(2,2),new MeshBasicMaterial());
  const quad=new PlaneGeometry(1,1);
  const local=new Matrix4(), matrix=new Matrix4(), tmp=mat4.create();
  const draws=[],commands=new WeakMap(),rigs=new Map();
  let offset=0,joint=0,depth,color,ratio=1;
  function draw(node,camera) {
    const m=node.material;
    if(!m||!m.visible||m.isShadowMaterial||m.opacity<=0||node.count===0)return;
    const bg=node===sky;
    const sprite=node.isSprite||node.isPoints;
    const geo=geometry(sprite?quad:node.geometry);
    let base=-1;
    if(node.isSkinnedMesh){
      if(!rigs.has(node.skeleton)){
        node.skeleton.update();
        rigs.set(node.skeleton,joint);
        for(const bone of node.skeleton.bones.keys()){
          const data=node.skeleton.boneMatrices.subarray(bone*16,bone*16+16);
          mat4.multiply(tmp,node.bindMatrixInverse.elements,data);
          mat4.multiply(tmp,tmp,node.bindMatrix.elements);
          palette.set(tmp,joint++*16);
        }
      }
      base=rigs.get(node.skeleton);
    }
    let cull=m.side===DoubleSide?'none':m.side===BackSide?'front':'back';
    if(node.matrixWorld.determinant()<0&&cull!=='none')cull=cull==='front'?'back':'front';
    const count=node.isInstancedMesh?node.count:node.isPoints?node.geometry.attributes.position.count:1;
    const first=offset;
    for(let i=0;i<count;i++){
      const k=offset++*stride;
      matrix.copy(node.matrixWorld);
      if(node.isInstancedMesh) {node.getMatrixAt(i,local);matrix.multiply(local);}
      if(sprite) {
        const size=node.isPoints?m.size:node.scale.x;
        matrix.makeRotationFromQuaternion(camera.quaternion);
        local.makeRotationZ(m.rotation||0);
        matrix.multiply(local);
        local.makeScale(size,node.isPoints?size:node.scale.y,1);
        matrix.multiply(local);
        if(node.isPoints){
          const a=node.geometry.attributes.position.array;
          matrix.setPosition(a[i*3],a[i*3+1],a[i*3+2]);
        }
        else matrix.copyPosition(node.matrixWorld);
      }
      items.set(matrix.elements,k);
      mat4.invert(tmp,matrix.elements);
      mat4.transpose(tmp,tmp);
      items.set(tmp,k+16);
      m.color.toArray(items,k+32);
      items[k+35]=m.opacity*(node.isPoints ? .28 : 1);
      items[k+36]=base;
      items[k+37]=node.morphTargetInfluences?.[0]||0;
      items[k+38]=m.userData.outline||0;
      items[k+39]=bg?2:m.userData.face?4:m.userData.fur?3:m.isMeshToonMaterial?1:0;
      items[k+40]=bg?m.map.repeat.x:1;
      items[k+41]=bg?m.map.repeat.y:1;
      items[k+42]=bg?m.map.offset.x:0;
      items[k+43]=bg?m.map.offset.y:0;
    }
    // Daur ulang deskripsi gambar per objek agar tidak membuat ratusan
    // objek sementara setiap frame. Perbarui material dan urutan dinamis.
    let command=commands.get(node);
    if(!command){command={};commands.set(node,command);}
    command.geo=geo;
    command.first=first;
    command.count=count;
    command.order=bg?-1:m.transparent?1+(node.renderOrder||0):0;
    command.paint=texture(m.map);
    command.program=pipeline(cull,m.transparent,m.blending===AdditiveBlending,!!node.isLineSegments,
      m.userData.face?2:m.isMeshToonMaterial?1:0);
    draws.push(command);
  }
  function render(scene,camera,sun) {
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    rigs.clear();draws.length=0;offset=joint=0;
    if(scene.background?.isTexture){sky.material.map=scene.background;draw(sky,camera);}
    scene.traverseVisible(o=>draw(o,camera));
    mat4.multiply(tmp,camera.projectionMatrix.elements,camera.matrixWorldInverse.elements);
    frame.set(tmp);
    camera.position.toArray(frame,16);
    sun.color.toArray(frame,20);
    frame[23]=sun.intensity;
    frame[24]=sun.position.x-sun.target.position.x;
    frame[25]=sun.position.y-sun.target.position.y;
    frame[26]=sun.position.z-sun.target.position.z;
    gpu.queue.writeBuffer(globals,0,frame);
    gpu.queue.writeBuffer(objects,0,items,0,offset*stride);
    if(joint)gpu.queue.writeBuffer(bones,0,palette,0,joint*16);
    const encoder=gpu.createCommandEncoder();
    const pass=encoder.beginRenderPass({
      colorAttachments:[{view:color ? color.createView() : context.getCurrentTexture().createView(),
        resolveTarget:color ? context.getCurrentTexture().createView() : undefined,
        clearValue:[.94,.82,.74,1],loadOp:'clear',storeOp:color?'discard':'store'}],
      depthStencilAttachment:{view:depth.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'discard'}
    });
    pass.setBindGroup(0,sceneGroup);
    draws.sort((a,b)=>a.order-b.order);
    let boundProgram, boundPaint;
    for(const {geo,first,count,paint,program} of draws){
      if(program!==boundProgram){pass.setPipeline(program);boundProgram=program;}
      if(paint!==boundPaint){pass.setBindGroup(1,paint);boundPaint=paint;}
      pass.setVertexBuffer(0,geo.vb);
      pass.setIndexBuffer(geo.ib,'uint32');
      pass.drawIndexed(geo.count,count,0,0,first);
    }
    pass.end();
    gpu.queue.submit([encoder.finish()]);
  }
  const context=canvas.getContext('webgpu');
  if(!context){gpu.destroy();return null;}
  context.configure({device:gpu,format,alphaMode:'opaque'});
  let closed=false;
  function dispose(){
    if(closed)return;
    closed=true;
    context.unconfigure();
    gpu.destroy();
  }
  gpu.lost.then(reason=>{if(!closed)fail(reason);});
  gpu.onuncapturederror=e=>{if(!closed)fail(e.error);};
  return {
    render,dispose,
    setPixelRatio(r){ratio=r;},
    setSize(w,h,light=false){
      samples=light?1:4;
      canvas.dataset.samples=String(samples);
      const limit=gpu.limits.maxTextureDimension2D;
      canvas.width=Math.min(limit,Math.max(1,Math.round(w*ratio)));
      canvas.height=Math.min(limit,Math.max(1,Math.round(h*ratio)));
      const size=[canvas.width,canvas.height];
      const create=format=>gpu.createTexture({size,sampleCount:samples,format,usage:GPUTextureUsage.RENDER_ATTACHMENT});
      color?.destroy();depth?.destroy();
      color=light?null:create(format);depth=create('depth24plus');
    }
  };
}

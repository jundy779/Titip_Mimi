// Matrices stay in Three's right-handed world. Only clip depth changes.
struct Frame {
  vp: mat4x4f,
  eye: vec4f,
  sun: vec4f,
  sunDirection: vec4f,
}
struct ObjectData {
  model: mat4x4f,
  normal: mat4x4f,
  tint: vec4f,
  flags: vec4f, // palette index, jaw opening, outline width, shading mode
  uv: vec4f,
}
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage,read> objects: array<ObjectData>;
@group(0) @binding(2) var<storage,read> bones: array<mat4x4f>;
@group(1) @binding(0) var paint: texture_2d<f32>;
@group(1) @binding(1) var brush: sampler;
struct Input {
  @location(0) p: vec3f,
  @location(1) n: vec3f,
  @location(2) uv: vec2f,
  @location(3) joints: vec4f,
  @location(4) weights: vec4f,
  @location(5) jaw: vec3f,
}
struct Out {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
  @location(1) normal: vec3f,
  @location(2) view: vec3f,
  @location(3) @interpolate(flat) id: u32,
}
@vertex fn vertex(v: Input,@builtin(instance_index) id: u32) -> Out {
  let obj=objects[id];
  var p=vec4f(v.p+v.jaw*obj.flags.y+v.n*obj.flags.z,1.);
  var n=vec4f(v.n,0.);
  if(obj.flags.x>=0.){
    let j=vec4u(v.joints)+vec4u(u32(obj.flags.x));
    let skin=bones[j.x]*v.weights.x+bones[j.y]*v.weights.y+
             bones[j.z]*v.weights.z+bones[j.w]*v.weights.w;
    p=skin*p;
    n=skin*n;
  }
  let world=obj.model*p;
  var clip=frame.vp*world;
  clip.z=.5*(clip.z+clip.w);
  let uv=v.uv*obj.uv.xy+obj.uv.zw;
  if(obj.flags.w==2.) { clip=vec4f(v.p.xy, .99999, 1.); }
  return Out(clip,uv,(obj.normal*n).xyz,frame.eye.xyz-world.xyz,id);
}
fn srgb(c:vec3f)->vec3f{
  let v=max(c,vec3f(0.));
  return select(1.055*pow(v,vec3f(1./2.4))-.055,12.92*v,v<vec3f(.0031308));
}
@fragment fn fragment(v: Out) -> @location(0) vec4f {
  return shade(v,textureSample(paint,brush,v.uv));
}
@fragment fn flatPaint(v: Out) -> @location(0) vec4f {
  let color=textureSample(paint,brush,v.uv)*objects[v.id].tint;
  return vec4f(srgb(color.rgb),color.a);
}
@fragment fn facePaint(v: Out) -> @location(0) vec4f {
  // Empat sampel hanya untuk kelopak dan wajah di atas kepala.
  let dx=dpdx(v.uv)*.23;
  let dy=dpdy(v.uv)*.23;
  let a=textureSampleLevel(paint,brush,v.uv+dx+dy,0.);
  let b=textureSampleLevel(paint,brush,v.uv-dx+dy,0.);
  let c=textureSampleLevel(paint,brush,v.uv+dx-dy,0.);
  let d=textureSampleLevel(paint,brush,v.uv-dx-dy,0.);
  let coverage=a.a+b.a+c.a+d.a;
  let tex=vec4f((a.rgb*a.a+b.rgb*b.a+c.rgb*c.a+d.rgb*d.a)/max(.0001,coverage),coverage*.25);
  return shade(v,tex);
}
fn shade(v:Out,tex:vec4f)->vec4f{
  let obj=objects[v.id];
  var c=tex.rgb*obj.tint.rgb;
  let n=normalize(v.normal);
  let L=normalize(frame.sunDirection.xyz);
  let d=dot(n,L);
  let band=.32+.28*smoothstep(-.19,-.02,d)+.31*smoothstep(.11,.28,d)+.09*smoothstep(.62,.74,d);
  let rim=pow(1.-clamp(dot(normalize(v.view),n),0.,1.),3.);
  let ambient=mix(vec3f(.35,.18,.25),vec3f(.46,.41,.42),.5+.5*n.y);
  let direct=frame.sun.xyz*frame.sun.w*band*.31831;
  c=c*(ambient+direct)*mix(vec3f(.96,.84,.91),vec3f(1.),smoothstep(-.12,.08,d));
  let sky=mix(vec3f(.11,.105,.21),vec3f(.30,.19,.113),smoothstep(1.4,2.05,frame.sun.w));
  if(obj.flags.w!=4.){ c+=sky*rim*smoothstep(-.18,.7,d); }
  if(obj.flags.w==3.){
    // Pantulan hangat dari lantai dan garis cahaya lembut di tepi bulu.
    let back=smoothstep(-.15,.68,dot(n,normalize(vec3f(.65,.73,-.29))));
    let sheen=pow(max(0.,dot(n,normalize(L+normalize(v.view)))),12.);
    let highlight=mix(vec3f(.17,.21,.38),vec3f(.34,.205,.079),smoothstep(1.4,2.05,frame.sun.w));
    c+=highlight*rim*back+frame.sun.xyz*vec3f(.086,.064,.045)*sheen;
    c+=vec3f(.058,.027,.012)*tex.rgb*(1.-band);
  }
  c+=vec3f(.049,.022,.016)*max(-n.y,0.)*obj.tint.rgb;
  return vec4f(srgb(c),obj.tint.a*tex.a);
}

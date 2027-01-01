import * as THREE from 'three';
import { V } from './motion.js';

export function group(parent,x=0,y=0,z=0) {
  const node = new THREE.Group();
  node.position.set(x,y,z);
  parent.add(node);
  return node;
}

export function mesh(parent,geometry,material,x=0,y=0,z=0) {
  const m = new THREE.Mesh(geometry,material);
  m.position.set(x,y,z);
  parent.add(m);
  return m;
}

const sphere = new THREE.SphereGeometry(1,32,22);
// Subtle packed-snow lumps; keep shared vertices continuous at the seam.
const packed = new THREE.SphereGeometry(1,72,48);
const xyz = packed.attributes.position;
for(let i=0;i<xyz.count;i++) {
  const p = V().fromBufferAttribute(xyz,i);
  const lump = Math.sin(17*p.x+3*p.z)*Math.cos(14*p.y-5*p.x)+.48*Math.sin(51*p.z+29*p.y);
  const crest = Math.sin(7*p.x+4*p.y-2*p.z)*Math.cos(6*p.y+3*p.z);
  p.multiplyScalar(1+.013*lump+.018*crest+.006*Math.sin(82*p.x+53*p.z));
  xyz.setXYZ(i,p.x,p.y,p.z);
}
// Keep the snow rounded while letting small ridges catch light.
const radial = packed.attributes.normal.clone();
packed.computeVertexNormals();
for(let j=0;j<radial.count;j++){
  const n=V().fromBufferAttribute(packed.attributes.normal,j)
    .lerp(V().fromBufferAttribute(radial,j),.6).normalize();
  packed.attributes.normal.setXYZ(j,n.x,n.y,n.z);
}
const bead = new THREE.SphereGeometry(1,12,9);
export function oval(parent,mat,x,y,z,w,h=w,d=w) {
  const rough = mat===paint.snow || mat===paint.face || mat===paint.red || mat===paint.bank;
  const m = mesh(parent,w<.04 ? bead : rough ? packed : sphere,mat,x,y,z);
  m.scale.set(w,h,d);
  return m;
}

// A tile of overlapping, uneven pigment marks. The channels hold broad
// washes, smaller pools, broken edges and fine grain, respectively.
function grainMap() {
  const size=256;
  const data=new Uint8Array(size*size*4);
  let seed=814;
  function rand() {
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    return seed/4294967296;
  }
  for(let j=0;j<data.length;j+=4) {
    data[j]=data[j+1]=data[j+2]=128;
    data[j+3]=rand()*256;
  }
  [17,7,2.8].forEach((radius,c)=>{
    const count=Math.floor(size*size*2.2/(radius*radius));
    for(let i=0;i<count;i++) {
      const x=Math.floor(size*rand()), y=Math.floor(size*rand());
      const r=radius*(.55+rand()*.68), aspect=.76+.63*rand();
      const slant=rand()-.5, value=rand()*248;
      for(let u=-Math.ceil(r);u<=r;u++) {
        for(let v=-Math.ceil(2*r);v<=2*r;v++) {
          const d=(u*u+((v+slant*u)*aspect)**2)/(r*r);
          if (d>1.15) continue;
          const idx=4*(((x+u)&255)+size*((y+v)&255))+c;
          const alpha=Math.min(1,(1.15-d)*2.7)*(.45+.28*rand());
          data[idx]+=(value-data[idx])*alpha;
        }
      }
    }
  });
  const tex=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.magFilter=THREE.LinearFilter;
  tex.minFilter=THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;
  tex.needsUpdate=true;
  return tex;
}
const grain = grainMap();
const pigment = hex => new THREE.Color(hex).convertLinearToSRGB();
function wash(low,high,scale=1,contrast=.13,kind=0) {
  return new THREE.ShaderMaterial({
    uniforms:{
      kind:{value:kind},paper:{value:grain}, dark:{value:pigment(low)}, light:{value:pigment(high)},
      freq:{value:scale}, contrast:{value:contrast},
    },
    vertexShader:`
      varying vec3 n, p;
      void main() {
        p = position;
        n = normalMatrix * normal;
        vec4 v = vec4(position,1.);
        #ifdef USE_INSTANCING
          v = instanceMatrix*v;
          n = normalMatrix * mat3(instanceMatrix)*normal;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * v;
      }`,
    fragmentShader:`
      uniform vec3 dark, light;
      uniform float freq, contrast, kind;
      uniform sampler2D paper;
      varying vec3 n,p;
      void main() {
        vec3 N=normalize(n);
        // Attach texture coordinates to the surface, including the sides.
        vec2 uv=(p.xy + p.z*vec2(.45,-.37))*freq;
        vec4 dab=texture2D(paper,uv*.355);
        vec4 edge=texture2D(paper,uv*.61+dab.gb*.029);
        vec4 side=texture2D(paper,(p.zy-p.x*vec2(.41,.24))*freq*.32);
        vec4 strokes=mix(dab,side,.52*abs(normalize(p+vec3(.0001)).x));
        float bloom=(strokes.r-.5)+.72*(edge.g-.5);
        float fine=(strokes.b-.5)*.59+(edge.a-.5)*.22;
        float stain=.57*bloom+.64*(strokes.g-.5)+fine;
        float sun=dot(N,normalize(vec3(.46,.76,.58)));
        float tone=smoothstep(-.70,.69,sun+.39*stain);
        vec3 color=mix(dark,light,.11+.86*tone);
        if (kind==1. || kind==2. || kind==4. || kind==5.) {
          // Snow picks up warm light on the crown, lavender and a trace
          // of reflected rose in the half-tones, and indigo in deep folds.
          float y=p.y+.095*stain;
          float cool=smoothstep(-.38,.85,-sun-.23*stain);
          float rose=smoothstep(.08,.46,bloom+.25*strokes.b-.12);
          color+=vec3(.054,-.012,-.018)*rose;
          color=mix(color,vec3(.55,.60,.76),.23*cool);
          if(kind==1. || kind==2.) {
            float contact=smoothstep(kind==2.?.35:.46,.78,y);
            color=mix(color,vec3(.35,.40,.56),contact*(kind==2.?.68:.52));
            color-=vec3(.097,.083,.047)*smoothstep(.57,1.,-y);
          }
          if(kind==2. && p.z>0.) {
            vec2 cheek=(vec2(abs(p.x),p.y)-vec2(.588,-.084))/vec2(.225,.182);
            float blush=1.-smoothstep(.32,1.26,length(cheek)+.32*stain);
            color=mix(color,vec3(.981,.56,.54),.77*blush);
          }
          if(kind==5.) {
            float border=length(p.xz*vec2(.99,1.03));
            float loose=border+.12*bloom+.14*(edge.b-.5)+.063*(dab.a-.5);
            if(loose>.872 && edge.g<.64) discard;
            color=mix(color,vec3(.49,.54,.72),.4*smoothstep(.75,1.,loose));
          }
          color+=contrast*stain*(1.-.42*tone);
          color+=vec3(.135,.133,.135)*smoothstep(.65,.91,edge.b+.32*fine);
        } else {
          color+=contrast*(stain+.37*(edge.g-.5));
          if(kind==6.) {
            float bark = smoothstep(-.54,.85,dot(N,normalize(vec3(.46,.62,.34))));
            color = mix(dark,light,.16+.77*bark)+.12*stain;
          }
          if(kind==3.) {
            color+=vec3(.126,.083,.049)*smoothstep(.61,.79,strokes.g+.41*fine);
          }
        }
        color+=vec3(.091,.086,.101)*pow(1.-clamp(N.z,0.,1.),3.);
        gl_FragColor=vec4(color,1.);
      }`,
  });
}

export const paint = {
  snow:wash(0x919cb8,0xf8ece2,1.1,.212,1),
  face:wash(0x9eacc6,0xffefe1,1,.144,2),
  ice:wash(0x8a97b2,0xfff2e2,6,.21,4),
  powder:wash(0xa0a8c6,0xfff7f0,1.2,.19,4),
  bank:wash(0x7b87a6,0xf7ede7,2.6,.21,5),
  shadow:wash(0x64749f,0xc8d5e8),
  red:wash(0x68212a,0xc74c39,1.3,.31,3),
  ribbon:wash(0x762029,0xd9523b,8,.29,3),
  silk:wash(0x9d4e24,0xffd282,8),
  gold:wash(0xad582b,0xffdf81),
  hat:wash(0x131b37,0x43415b,7,.24,3),
  felt:wash(0x121632,0x445377),
  wood:wash(0x41242a,0xa3713e,2,.14,6),
  blush:wash(0x953d43,0xff8a71),
  coal:wash(0x211728,0x48323a,1,.055),
  orange:wash(0xcd4712,0xffae3a,6),
  white:wash(0xf8dda9,0xffffff,1,.03),

};

// A twig has a swollen end, a gentle bow and uneven bark.
const stick = new THREE.CylinderGeometry(.76,1,1,10,9);
const wood = stick.attributes.position;
for (let i=0;i<wood.count;i++) {
  const x=wood.getX(i), y=wood.getY(i), z=wood.getZ(i);
  const knot=1+.11*Math.sin(15*y+.5)+.08*Math.sin(9*y+4*x+2*z);
  wood.setX(i,x*knot+.29*(1-4*y*y));
  wood.setZ(i,z*knot+.13*Math.sin(6*y));
}
stick.computeVertexNormals();
const axis = V(0,1,0);
export function twig(parent,width,mat=paint.wood) {
  const part = mesh(parent,stick,mat);
  const delta = V();
  return (a,b) => {
    delta.subVectors(b,a);
    part.position.lerpVectors(a,b,.5);
    part.scale.set(width,delta.length()+.006,width);
    part.quaternion.setFromUnitVectors(axis,delta.normalize());
  };
}

// One instanced draw per patch instead of a mesh per crystal.
export function powderPatch(parent,count,locate) {
  const crystals = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),paint.powder,count);
  const seed = new THREE.Object3D();
  let hash = 32575;
  const rnd = () => ((hash=Math.imul(hash,16807)>>>0)/4294967296);
  for (let i=0;i<count;i++) {
    const [x,y,z,r,flat=1] = locate(rnd,i);
    seed.position.set(x,y,z);
    seed.rotation.set(.25*rnd(),rnd()*6,.25*rnd());
    seed.scale.set(r*1.34,r*flat,r);
    seed.updateMatrix();
    crystals.setMatrixAt(i,seed.matrix);
  }
  parent.add(crystals);
}

export function shade(parent,x,width,depth) {
  const material = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false,
    vertexShader:`
      varying vec2 coord;
      void main(){
        coord = uv*2.-1.;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 coord;
      void main() {
        float r = length(coord);
        gl_FragColor=vec4(.205,.244,.404,.74*(1.-smoothstep(.11,1.,r)));
      }`
  });
  const plane=mesh(parent,new THREE.PlaneGeometry(width,depth),material,x,.014,0);
  plane.rotation.x=-Math.PI/2;
  return plane;
}

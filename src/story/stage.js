import * as THREE from 'three';
import { Scroll, readingLayout } from './scroll.js';
import { ShedSnow } from './shedSnow.js';
import { Postman } from './postman.js';
import { Parcel } from './parcel.js';
import { group, oval, paint, powderPatch, shade } from './paint.js';
import { BOX, SNOWMAN_X, READY, RISE, PAT, COUNT, beatTime, BANK, ease, clamp } from './motion.js';

const angle = .222;
const cs = Math.cos(angle), sn = Math.sin(angle);

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.scroll = new Scroll();
    this.ctx = canvas.getContext('2d');
    this.renderer = new THREE.WebGLRenderer({alpha:true,antialias:true});
    this.renderer.domElement.style.pointerEvents = 'none';
    canvas.before(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1,1,1,-1,.1,12);
    this.camera.position.set(0,5*sn,5*cs);
    this.camera.lookAt(0,0,0);
    this.world = group(this.scene);
    this.character = new Postman(this.world);
    this.parcel = new Parcel(this.world);
    this.shed = new ShedSnow();
    this.ground = group(this.world);
    oval(this.ground,paint.bank,0,-.009,0,.607,.021,.389);
    this.shadow=shade(this.ground,0,.62,.55);
    this.contact=shade(this.ground,BOX,.55,.53);
    powderPatch(this.ground,360,(rnd,i)=>{
      const a=i*2.4;
      const r=.71+.21*rnd()+.07*Math.sin(9*a)+.058*Math.sin(17*a);
      return [.59*r*Math.cos(a),.006*rnd(),.38*r*Math.sin(a),.004+.022*rnd()**2,.51];
    });
    this.flakes = Array.from({length: 160}, () =>
      [Math.random(), Math.random(), .5+Math.random()*2.1]);
    const resize = () => {
      const ratio = Math.min(devicePixelRatio,2);
      canvas.width = innerWidth*ratio;
      canvas.height = innerHeight*ratio;
      this.ctx.setTransform(ratio,0,0,ratio,0,0);
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(innerWidth,innerHeight,false);
    };
    resize();
    window.addEventListener('resize',resize);
  }

  draw(now, mode, story, anchor) {
    const c = this.ctx, w = innerWidth, h = innerHeight;
    c.clearRect(0,0,w,h);
    const t = mode ? story.time : READY;
    if (this.story!==story) {
      this.shed.flakes.length=0;
      this.story=story;
    }
    const size = Math.min(w*.76,h*(!mode && h<=600 ? .31 : .42),400);
    let s = anchor ? Math.min(size,Math.max(105,anchor.size),Math.max(80,anchor.y-45)) : size;
    let x = anchor?.x ?? w/2, y = anchor?.y ?? h*(mode ? .64 : h<=600 ? .45 : .51);
    if(mode==='demo' && story.demoPalm) {
      x+=story.demoPalm.x*s/160;
      y+=story.demoPalm.y*s/160;
    }
    // Leave a separate reading area above the snowman on portrait screens,
    // or on its right on wide screens. No modal covers the AR scene.
    const layout=readingLayout(w,h);
    const arrange=ease((t-READY-1)/(RISE-READY+.36));
    x+=(layout.x-x)*arrange;
    y+=(layout.y-y)*arrange;
    s+=(layout.s-s)*arrange;
    this.scroll.draw(t,now,{x,y,s},layout);
    this.box = null;
    this.world.visible = !mode || (story.started && story.lost<.6);
    if (this.world.visible) {
      const cam = this.camera;
      cam.left=-x/s;
      cam.right=(w-x)/s;
      cam.top=y/s;
      cam.bottom=(y-h)/s;
      cam.updateProjectionMatrix();
      this.ground.scale.setScalar(ease(t/2));
      this.character.update(t,now,y/s,story.balance);
      this.shadow.visible = t>2.65;
      this.shadow.position.x = this.character.root.position.x;
      this.contact.visible = t>beatTime(0,.67);
      this.parcel.update(t,now);
      const root=this.parcel.root;
      const offset=root.position;
      const pivot=this.character.root;
      root.quaternion.copy(pivot.quaternion);
      if (pivot.rotation.z!==0 || pivot.position.y!==0) {
        offset.x-=SNOWMAN_X;
        offset.applyQuaternion(root.quaternion).add(pivot.position);
      }
      this.contact.visible &&= offset.y<.05;
      const center=new THREE.Vector3(BOX,.17,0).applyQuaternion(root.quaternion).add(offset);
      const bx=center.x, by=center.y*cs-center.z*sn;
      if(story.balance?.burst) {
        this.shed.emit(this.character,cam,story.balance.burst,s,now);
        story.balance.burst=0;
      }
      if(mode && t===READY) this.box={x:x+bx*s,y:y-by*s,r:Math.max(26,.225*s)};
      c.save();
      c.translate(x,y);
      c.scale(s,s);
      this.effects(t,now,bx,by,story.pickup?.near);
      if (t>RISE && t<RISE+3.4) {
        const rise=t-RISE;
        for(let j=0;j<32;j++) {
          const age=rise-j*.045;
          if(age<0 || age>1.7) continue;
          const width=.009*Math.sin(age*1.848);
          c.fillStyle=j%2 ? '#ffdd81' : '#fff9de';
          const px=BOX+.098*Math.sin(j*7+age*3), py=-.22-age*(.57+j%5*.056);
          c.fillRect(px-width,py,width*2,.004);
          c.fillRect(px,py-width,.004,width*2);
        }
      }
      c.restore();

    }
    this.renderer.render(this.scene,this.camera);
    this.shed.draw(c,now);
    c.fillStyle = '#fff';
    for (const [u,v,r] of this.flakes) {
      c.globalAlpha = .21*r;
      c.beginPath();
      c.arc((u*w+12*Math.sin(now+v*25)+w)%w, (v*h+now*r*23)%h,r,0,Math.PI*2);
      c.fill();
    }
    c.globalAlpha = 1;
  }

  hit(x,y) {
    return this.box && Math.hypot(x-this.box.x,y-this.box.y) < this.box.r;
  }

  effects(t,now,bx,by,near) {
    const c=this.ctx;
    const burst = (age,x,y,r)=>{
      if (age<0 || age>.45) return;
      c.fillStyle='#fff';
      for(let j=0;j<19;j++) {
        c.beginPath();
        c.arc(x+Math.sin(j*5)*(age*.42+r),-y-age*(.7+j%3*.19)+2*age**2,
          .009*(1-age/.45),0,Math.PI*2);
        c.fill();
      }
    };
    for(let i=0;i<3;i++) burst(t-2.72-i,0,[0,.33,.56][i],.1);
    for(let i=0;i<COUNT;i++) {
      burst(t-beatTime(i,.21),BANK.x,.02,.06);
      burst(t-beatTime(i,.89),BOX,.072*(i+1),.114);
    }
    for(const beat of [.4,.74,1.11]) burst(t-PAT-beat,BOX,.21,.145);
    if(t<READY) return;
    if (t===READY && near) {
      c.strokeStyle='#ffdb85'; c.lineWidth=.007;
      c.beginPath(); c.arc(bx,-by,.235,0,2*Math.PI); c.stroke();
    }
    const light=clamp((t-READY-1.3)*2)*(1-.68*ease((t-RISE)/2));
    if(light) {
      const glow=c.createRadialGradient(BOX,-.245,0,BOX,-.245,.23);
      glow.addColorStop(0,'#fffad8'); glow.addColorStop(1,'#ffbc3d00');
      c.globalAlpha=light*.85;
      c.fillStyle=glow;
      c.fillRect(BOX-.23,-.475,.46,.46);
      c.globalAlpha=1;
    }
    c.fillStyle='#ffe597';
    for(let j=0;j<5;j++) {
      const a = now*.6+j*2.4;
      const x = bx+.205*Math.cos(a), y = -by-.14+.136*Math.sin(a);
      const d = .019+.014*Math.sin(a*5);
      c.beginPath();
      for(let i=0;i<8;i++) {
        const r=i%2 ? d*.28 : d;
        c.lineTo(x+r*Math.cos(i*Math.PI/4),y+r*Math.sin(i*Math.PI/4));
      }
      c.closePath(); c.fill();
    }
  }
}

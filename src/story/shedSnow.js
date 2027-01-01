import { V, clamp } from './motion.js';

// Released flakes keep their screen-space momentum when the palm moves
// back underneath them. Sample the animated attachment transforms at release.
export class ShedSnow {
  flakes=[];

  emit(character, camera, strength, scale, now) {
    const amount=Math.abs(strength);
    const direction=Math.sign(strength);
    character.root.updateWorldMatrix(true,true);
    camera.updateMatrixWorld();
    const count=Math.round(6+amount*23);
    for(let i=0;i<count && this.flakes.length<144;i++) {
      const a=Math.random()*Math.PI*2;
      const brim=i%3===0;
      const radius=brim?.184:.124;
      const source=i%4===1
        ? character.scarf.localToWorld(V(.148*Math.cos(a),.042,.148*Math.sin(a)))
        : character.head.hat.localToWorld(V(radius*Math.cos(a),brim?.014:.179,radius*Math.sin(a)));
      source.project(camera);
      const drift=.58*Math.cos(a)-direction*(.22+.58*amount)*Math.random();
      this.flakes.push({
        x:(1+source.x)*innerWidth/2, y:(1-source.y)*innerHeight/2,
        vx:scale*drift, vy:-scale*(.11+Math.random()*.51), gravity:scale*(1.85+Math.random()),
        r:Math.max(1,scale*(.003+.012*Math.random())), angle:a,
        life:.45+Math.random()*.59, born:now, star:i%5===0
      });
    }
  }

  draw(ctx,now) {
    if (!this.flakes.length) return;
    ctx.save();
    ctx.fillStyle='#fffefa';
    ctx.strokeStyle='#e8f7ff';
    for(let i=this.flakes.length-1;i>=0;i--) {
      const f=this.flakes[i], age=now-f.born;
      if(age>f.life) {this.flakes.splice(i,1); continue;}
      const x=f.x+f.vx*(1-Math.exp(-age*1.9))/1.9;
      const y=f.y+age*f.vy+.5*f.gravity*age*age;
      ctx.globalAlpha=clamp((f.life-age)*4);
      ctx.beginPath();
      if(f.star) {
        ctx.lineWidth=Math.max(1,f.r*.45);
        for(let j=0;j<3;j++) {
          const a=f.angle+j*Math.PI/3+age*3;
          const dx=f.r*1.65*Math.cos(a),dy=f.r*1.65*Math.sin(a);
          ctx.moveTo(x-dx,y-dy); ctx.lineTo(x+dx,y+dy);
        }
        ctx.stroke();
      } else {
        ctx.ellipse(x,y,f.r,f.r*.72,f.angle+age*5,0,2*Math.PI);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

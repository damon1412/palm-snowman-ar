import { clamp, ease } from './motion.js';

// Measure the supporting palm in units of its apparent width. Only new
// video frames drive the spring; rendering can run at a different rate.
export class Balance {
  angle=0;
  velocity=0;
  bob=0;
  bounce=0;
  alarm=0;
  fear=0;
  blink=0;
  relief=0;
  burst=0;
  cooldown=0;
  previous=null;

  sample(hand,ms) {
    const last=this.previous;
    // Accumulate displacement on high-refresh displays before measuring it.
    if(hand && last && hand.id===last.id && ms-last.ms<32) return;
    this.previous=hand && {...hand,ms};
    if(!hand || !last || last.id!==hand.id) return;
    const dt=(ms-last.ms)/1000;
    if(dt>.22) return;
    const width=Math.max(64,(hand.size+last.size)/3.3);
    const dx=(hand.x-last.x)/width, dy=(hand.y-last.y)/width;
    const delta=(hand.roll??0)-(last.roll??0);
    const roll=Math.atan2(Math.sin(delta),Math.cos(delta));
    // Ignore single-frame jumps on re-acquisition and sub-pixel hand jitter.
    if(Math.hypot(dx,dy)>1.08 || Math.abs(roll)>1.18) return;
    const distance=Math.hypot(dx,dy,roll*.6);
    const speed=distance/dt;
    const strength=ease((speed-.61)/2.75)*ease((distance-.014)/.034);
    if(strength===0) return;
    const sign=Math.sign(Math.abs(dx)>.28*Math.abs(dy) ? dx : dy) || Math.sign(roll);
    const push=(dx+.47*roll+.28*dy)*strength;
    this.velocity+=Math.max(-5,Math.min(5,push*22));
    this.bounce+=Math.max(-1,Math.min(1,dy*strength*4));
    this.alarm=Math.max(this.alarm,Math.sqrt(strength));
    if(this.cooldown<=0 && strength>.085) {
      this.cooldown=.19;
      this.burst=sign*strength;
      this.bounce+=.26*strength;
      if(strength>.58 && !this.blink) this.blink=.43;
    }
  }

  advance(dt) {
    this.cooldown-=dt;
    this.blink=Math.max(0,this.blink-dt);
    this.alarm*=Math.exp(-2.85*dt);
    const rate=this.alarm>this.fear?24:3.2;
    this.fear+=(this.alarm-this.fear)*(1-Math.exp(-rate*dt));
    this.relief=Math.max(this.relief*Math.exp(-1.85*dt),this.fear);
    // Damped torsion and vertical compression. Substeps keep the return
    // swing stable on phones where hand tracking slows down rendering.
    while(dt>0) {
      const h=Math.min(dt,1/120);
      this.velocity-=h*(131*this.angle+7.6*this.velocity);
      this.angle+=h*this.velocity;
      this.bounce-=h*(252*this.bob+10*this.bounce);
      this.bob+=h*this.bounce;
      dt-=h;
    }
  }

  get tilt() { return .4*Math.tanh(this.angle/.4); }
  get lift() { return .052*Math.tanh(this.bob/.052); }
  get panic() { return ease((this.fear-.045)/.62); }
  get squeeze() { return this.panic*Math.sin(Math.PI*clamp((.28-this.blink)/.135))**2; }
  get sigh() { return (1-this.panic)*ease((this.relief-this.alarm)/.21); }
}

// A short, reproducible gesture for camera-free demos. This feeds the same
// detector as the live camera, including the direction reversals.
export function demoPalm(age) {
  const strength=ease(age/.23)*(1-ease((age-.93)/.38));
  return {id:'demo',size:165,x:strength*25*Math.sin(13*age),
    y:strength*9*Math.cos(13*age),roll:strength*.09*Math.sin(13*age)};
}

import { Balance } from './balance.js';
import { Pickup } from './pickup.js';
import { START, PAT, TIE, READY, READ } from './motion.js';
export { READY, READ };

export class Story {
  time = 0;
  started = false;
  opened = false;
  pickup = new Pickup();
  balance = new Balance();
  hold = 0;
  lost = 0;

  open() {
    if (this.time >= READY) this.opened = true;
  }

  tick(dt, hands, box, frameTime) {
    this.balance.advance(dt);
    if (!this.started) {
      this.hold = hands.some(h => h.posture === 'OPEN_PALM') ? this.hold + dt : 0;
      if (this.hold < 0.25) return;
      this.started = true;
      this.hold = 0;
    }
    if (!this.opened && !hands.length) {
      this.hold = 0;
      this.balance.previous=null;
      this.pickup.update([],null);
      this.lost += dt;
      return;
    }
    this.lost = 0;
    const speed=this.opened ? 1 : 1-.74*this.balance.panic;
    this.time = Math.min(this.time + dt*speed, this.opened ? READ : READY);
    if (this.time !== READY || this.opened) return;
    // Measure the hold on new camera samples only, never repeated render frames.
    if (frameTime!==undefined && this.pickup.update(hands,box,frameTime)) this.open();
  }

  get hint() {
    if (!this.started) return '请在画面中央张开手掌';
    if (this.lost > 0.45) return '把手掌放回画面，继续收信';
    if (this.balance.panic>.5) return '哎呀，差点滑倒了！';
    if (this.time < 2) return '雪落在了掌心';
    if (this.time < 5.8) return '三颗雪球，堆出一位小邮差';
    if (this.time < START) return '小雪人发现了一捧新雪';
    if (this.time < PAT) return '捧起雪，揉成球，再轻轻压实';
    if (this.time < TIE) return '拍拍四周，修好盒盖';
    if (this.time < READY-1) return '最后，系上一个蝴蝶结';
    if (this.time < READY) return '给你，一份雪做的礼物';
    if (!this.opened) return this.pickup.near ? '在这里捏合，接住礼物' : '拇指和食指靠近礼盒，再捏合';
    return this.time < READ ? '有一封信送给你' : '来信已送达';
  }
}

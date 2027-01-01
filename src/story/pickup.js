// Work entirely in mirrored, cover-cropped screen pixels. The thumb/index
// midpoint must approach the visible gift before the same fingers close.
export class Pickup {
  candidates = new Map();
  near = false;

  update(hands,box,now) {
    this.near = false;
    const previous = this.candidates;
    this.candidates = new Map();
    if (!box) return false;
    for (const hand of hands) {
      const {id,tips,pinchDist,posture} = hand;
      if (!tips || posture==='FIST') continue;
      const distance = Math.hypot(tips.x-box.x,tips.y-box.y)/box.r;
      if (distance>1.45) continue;
      const last = previous.get(id);
      const continuous = last && now-last.at<240;
      const state = {at:now};
      if (pinchDist>.42) state.armed = now;
      else if (continuous) state.armed = last.armed;
      if (state.armed===undefined || now-state.armed>1100) continue;
      if (distance<=1) {
        this.near = true;
        if (pinchDist<.3) {
          state.since = continuous && last.since!=null ? last.since : now;
          if (now-state.since>=120) return true;
        }
      }
      this.candidates.set(id,state);
    }
    return false;
  }
}

export function tipCenter(thumb,index,width,height) {
  return {x:(thumb.x+index.x)*width/2,y:(thumb.y+index.y)*height/2};
}

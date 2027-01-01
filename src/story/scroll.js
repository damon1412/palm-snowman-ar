import {BOX, RISE, UNROLL, READ, ease} from './motion.js';

export const DEFAULT_THEME = 2;
export const themes = [
  ['鎏金羊皮','✦', 'gilt'],
  ['星月秘卷','☽', 'stars'],
  ['冬青邮笺','❦', 'holly'],
  ['冰晶雪笺','❄', 'frost'],
  ['春梅花信','✿', 'plum'],
];

export function readingLayout(w,h) {
  const stacked = w<670 && h>w*1.12;
  const top = h<540 ? 68 : 88;
  const bottom = h<540 ? 65 : h<716 ? 96 : 132;
  const area = h-top-bottom;
  if (stacked) {
    const s = Math.min(w*.69,area*.399);
    const height = Math.min(375,area-1.17*s-36);
    return {stacked,x:w/2,y:top+area-.11*s,s,px:w/2,py:top+height/2+10,
      width:Math.min(376,w-54), height};
  }
  const s = Math.min(w*.371,area*.8,410);
  const width = Math.min(385,w-1.34*s-54);
  const start = (w-width-1.34*s-34)/2;
  return {stacked,x:start+.66*s,y:top+area/2+s*.46,s,
    px:start+1.34*s+34+width/2,py:top+area/2,width,height:Math.min(area-26,428)};
}

function ornament(id) {
  // Motifs are mirrored at the foot of the paper; all text stays selectable.
  const motifs = {
    gilt: '<path d="M8 63V9H66M14 42V15H44M9 53Q12 35 28 33T50 12M12 29Q32 9 31 27T13 34M39 22Q28 6 50 10"/><path fill="currentColor" d="M20 20l6 3-3 6-5-4zM8 48l3 5-3 5-3-5z"/>',
    stars: '<path d="M7 45L26 14 55 22 79 6M26 14L39 48"/><g fill="currentColor"><circle cx="7" cy="45" r="2"/><circle cx="55" cy="22" r="2"/><circle cx="79" cy="6" r="1.5"/><path d="M26 5l2 7 7 2-7 2-2 7-2-7-7-2 7-2zM39 39l2 7 7 2-7 2-2 7-2-7-7-2 7-2z"/></g>',
    holly: '<g stroke="#36694e"><path d="M10 50Q20 22 62 10"/><path fill="#407858" d="M18 29Q7 30 10 10Q22 16 18 29M23 25Q18 8 37 6Q38 17 23 25M29 25Q44 19 53 31Q35 36 29 25M15 38Q29 30 34 45Q24 48 15 38"/></g><g fill="#bd3938"><circle cx="21" cy="30" r="4"/><circle cx="29" cy="31" r="4"/><circle cx="26" cy="24" r="4"/></g>',
    frost: '<g transform="translate(25 25)">'+Array.from({length:6},(_,i)=>'<path transform="rotate('+i*60+')" d="M0 0V-22M-6-17L0-11 6-17M-5-8L0-4 5-8"/>').join('')+'</g><path d="M6 63L15 41M39 13L73 7M47 21l4-4 4 4-4 4z"/>',
    plum: '<path d="M3 60Q13 3 75 11M15 30L9 10M29 20L49 32" stroke="#855448"/>'+[[14,29],[40,14],[53,31],[11,44]].map(([x,y],k)=>'<g transform="translate('+x+' '+y+') scale('+(k%2?.72:1)+')" fill="#df8295">'+Array.from({length:5},(_,i)=>'<ellipse transform="rotate('+i*72+')" cy="-5" rx="3.7" ry="5"/>').join('')+'<circle r="2.5" fill="#ffd382"/></g>').join('')
  };
  return '<svg aria-hidden="true" viewBox="0 0 84 68" fill="none" stroke="currentColor" stroke-width="1.15">'+motifs[id]+'</svg>';
}

export class Scroll {
  constructor() {
    this.el = document.getElementById('letter');
    this.paper = this.el.querySelector('article');
    this.body = this.el.querySelector('.writing');
  }

  set(letter,number) {
    const [,icon,id] = themes[number-1];
    this.el.dataset.theme = id;
    this.el.querySelector('.crest').textContent = icon;
    for(const corner of this.el.querySelectorAll('.corner')) corner.innerHTML = ornament(id);
    document.getElementById('recipient').textContent = letter.to;
    document.getElementById('message').textContent = letter.body;
    document.getElementById('signature').textContent = letter.from;
    this.body.scrollTop=0;
  }

  draw(t,now,frame,layout) {
    const el=this.el;
    el.hidden=t<RISE;
    if (el.hidden) return;
    const {px,py,width,height} = layout;
    const lift=ease((t-RISE)/(UNROLL-RISE));
    const spread=ease((t-UNROLL)/(READ-UNROLL));
    const scale=.205*frame.s/width;
    const float=Math.sin(now*1.7)*3*lift;
    const reach=1-lift;
    // First clear the hat, then slide the rolled letter to the centre.
    const horizontal=layout.stacked ? ease((lift-.76)/.24) : lift;
    const x=(frame.x+BOX*frame.s)*(1-horizontal)+px*horizontal;
    const y=(frame.y-.212*frame.s)*reach+py*lift+float;
    const grow=layout.stacked ? ease((lift-.71)/.29) : ease((lift-.16)/.84);
    const size=scale+(1-scale)*grow;
    const h=height*spread;
    el.style.width=width+'px';
    el.style.height=height+'px';
    el.style.transform='translate('+x+'px,'+y+'px) translate(-50%,-50%) rotate('+(-13*reach)+'deg) scale('+size+')';
    el.style.setProperty('--roll',(h/2)+'px');
    el.style.opacity=ease((t-RISE)/.32);
    this.paper.style.clipPath='inset('+(50*(1-spread))+'% 0)';
    this.body.style.opacity=ease((t-UNROLL-.38)/1.38);
    if(t<READ) this.body.scrollTop=0;
    this.body.style.pointerEvents=t>=READ?'auto':'none';
  }
}

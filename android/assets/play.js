const skins=JSON.parse(Host.skins());
// Normalized square geometry for a user-selected still image.
skins[2]={sit:{w:1,h:1,cx:.5,top:0,foot:1,bodyW:1},headRatio:1,
 noodle:{foot:1,pit:.5,bodyW:1,headW:1},reach:{pit:.5,top:0},
 hang:{pit:.5,top:0},toy:{foot:1,ring:0,body:.5}};
// Mobile controller. All scene coordinates are desktop points, including the fish.
const limit=(v,a,b)=>Math.max(a,Math.min(v,b));
class Scene {
 constructor(width,height,skin=0,size=1,pos=.67){
  this.k=Math.min(width/640,height/Math.max(235,220*size),.61);
  this.w=width/this.k;this.h=height/this.k;
  this.skin=skin;this.size=size;
  const c=this.c=skins[skin],n=c.noodle;
  this.ss=150*size/(c.sit.foot-c.sit.top);this.sn=this.ss*c.headRatio;
  const s=this.sn;
  this.paw=(c.reach.pit-c.reach.top)*s;
  const b=this.b=new Body({nat:(n.foot-n.pit)*s,sitH:150*size,half:n.bodyW*s/2,
   doll:!!c.doll,head:(n.pit-(c.doll?n.top:0))*s,side:c.doll?c.side*this.ss+6:n.headW*s*.62,crown:c.doll?0:(c.hang.pit-c.hang.top)*s});
  b.setWorld(this.w,this.h); b.F.x=this.bound(this.w*pos);
  this.t=0;this.idle=0;this.happy=0;this.nap=false;this.restTimers();
  this.toy=new Toy(c.toy,118*size/(c.toy.foot-c.toy.ring));
  this.brain=Object.assign(Object.create(Brain.prototype),{near:0,rest:0,hug:0,hopT:0,
    ui:{say:(...a)=>this.sound("say",...a),bubble:()=>{this.catches++;this.toy.on=false;this.drag=null;this.b.sitDown();this.love=0;}}});
  this.catches=0;this.walking=true;this.fx=new Fx();this.fx.k=size;
  if(c.doll)this.doll=new Doll();
  this.brain.doll=!!c.doll;this.sound=()=>{};
  this.actions=skin===2?[]:[...(c.doll?[]:['roll','slinky']),...Object.keys(c.skits||{})];
 }
 bound(x){let r=this.b.dim.sitH*.55;return limit(x,r,this.w-r)}
 restTimers(){
  this.walk=7+Math.random()*8;this.fun=18+Math.random()*22;this.steps=0;
 }
 clear(){
  this.grew=false;this.skit=null;this.say="";this.fx.clear();this.brain.mood=null;
  this.toy.on=false;this.started=false;this.nap=false;this.manualSleep=false;this.idle=0;this.restTimers();
  if(this.doll)this.doll.faceT=0;
 }
 reset(){
  const b=this.b;
  this.clear();this.drag=null;b.pull=b.dangle=null;
  this.idle=0;this.happy=0;
  Object.assign(this.brain,{near:0,rest:0,hug:0,hopT:0});
  b.sitDown(0);b.q=1;b.jelly=b.tilt=0;b.F.x=this.bound(b.F.x);
 }
 command(cmd){
  const b=this.b;
  if(cmd==='stop'&&b.grow){b.stopGrow();return}
  this.reset();
  if(cmd==='home')b.F.x=this.bound(b.wall());
  if(cmd==='sleep'){this.nap=true;this.manualSleep=true}
  if(this.skin===2)return;
  if(cmd==="demo"&&this.doll)return;
  if(cmd==='fish'){
   this.tx=b.F.x>this.w/2?this.w*.23:this.w*.77;
   this.ty=Math.max(10,this.h*.26-this.toy.len);
   this.toy.show(this.tx,this.ty);this.toy.still=0;this.toy.vx=0;
  }
  if(cmd==='demo'){b.startGrow();b.grow.top=700;this.demo=0;this.solo=false}
  if(cmd==='random'){
   const choices=this.actions.filter(n=>n!==this.previous);
   cmd=choices[Math.floor(Math.random()*choices.length)];
  }
  if(this.actions.includes(cmd))this.previous=cmd;
  if(this.c.skits?.[cmd]){
   this.skit=new Skit(cmd,this.c.skits[cmd]);
   this.skit.need=this.skit.cfg.bodyW*this.ss/2+10;
  }
  if(cmd==='work'||cmd==='lazy'){this.brain.mood=cmd;this.until=this.t+9}
  if(cmd==='roll'||cmd==='slinky'){
   // Keep the swing inside narrow displays.
   const room=Math.min(this.w*.36,LONG_ACTS[cmd].room*b.dim.nat);
   b.F.x=limit(b.F.x,room,this.w-room);
   b.play(cmd,b.F.x<this.w/2?this.w:0);
  }
 }
 down(fish,x,y){
  if(fish && this.toy.on){
   this.started=true;this.drag={fish:true,x,y,ox:this.tx,oy:this.ty};return;
  }
  const b=this.b;
  if(this.fx.soapy&&this.fx.touch(x,y)){this.sound('pop');return;}
  this.drag={x,y,slept:this.nap,tall:!!b.grow,moved:false};
  this.clear();this.brain.hug=this.brain.rest=this.brain.near=0;
  if(b.mode==='sit')b.halt();
  if(!b.grow)b.grab(x,y);
  if(this.doll)this.doll.rub(x,this.t);
 }
 move(x,y){
  const d=this.drag,b=this.b;if(!d)return;
  const dx=x-d.x,dy=y-d.y;
  if(d.fish){
   this.tx=limit(d.ox+dx,45,this.w-45);
   this.ty=limit(d.oy+dy,0,this.h-this.toy.len-25);return;
  }
  if(Math.hypot(dx,dy)>5)d.moved=true;
  if(!d.moved)return;
  if(b.grow)b.grab(d.x,d.y);
  if(this.doll&&b.mode==='sit'&&Math.abs(dy)<b.dim.sitH*.4&&this.doll.rub(x,this.t)){
   this.fx.hearts(4);b.poke();
  }
  b.drag(limit(x,b.dim.side,this.w-b.dim.side),this.skin===2?d.y:limit(y,b.dim.head,this.h));
 }
 up(cancel=false){
  const d=this.drag,b=this.b;if(!d)return;
  this.drag=null;
  if(d.fish)return;
  if(b.grow){b.stopGrow();return}
  if(!d.moved&&!cancel&&b.mode==='sit'){
   this.happy=1.6;b.poke();
   if(d.slept)this.sound('say','wake_a',{force:true});else this.sound('poked');
   if(this.doll){
    if(d.slept){this.doll.feel('startle',1.6);b.qv=9;this.fx.mark('bang')}
    else if(this.doll.poke(this.t)){this.fx.mark('angry');this.message('哼！别戳啦')}
    else this.fx.hearts(2);
   }
  }
  b.release();
 }
 message(v){this.say=v;this.expire=this.t+2}
 stroll(b){
  if(!this.walking||this.menu||this.nap||this.idle<this.walk||!b.planted||b.sliding)return;
  if(!this.steps){this.steps=1+Math.floor(Math.random()*3);this.way=Math.random()<.5?-1:1}
  if(this.bound(b.F.x+46*this.way)!==b.F.x+46*this.way)this.way*=-1;
  b.hopTo(this.bound(b.F.x+46*this.way));
  this.walk=this.idle+(--this.steps ? .55:10+Math.random()*16);
 }
 step(dt){
  const b=this.b,z=this.brain,f=this.toy;
  this.t+=dt;this.happy-=dt;z.hug-=dt;z.rest-=dt;z.hopT-=dt;
  if(this.t>this.expire)this.say='';
  if(this.skit){
   if(this.skit.step(dt,b,{bubble:v=>this.message(v)},name=>effect(b,this.c,this.ss,this.fx,name)))this.skit=null;
  }
  if(z.mood&&this.t>this.until){
   if(z.mood==='lazy'){z.mood='hide';this.until=this.t+2.6}else z.mood=null;
  }
  // User idle time includes autonomous actions and walking. Only explicit
  // interaction, the open panel and toys suspend it.
  const unattended=!this.drag&&!this.menu&&!f.on&&z.hug<=0;
  if(unattended)this.idle+=dt;
  if(f.on){
   f.step(dt,this.tx,this.ty);
   if(f.still>180)this.reset();
   else if(this.started){
    const [x,y]=f.bob;
    if(b.mode==='sit' && (Math.abs(x-b.F.x)>=62||this.h-y>=b.dim.sitH*1.1))z.near=0;
    z.play(dt,b,f,this.paw);
    if(b.mode==='sit'&&f.on)b.shear=.09*Math.sign(x-b.F.x);
   }
  }else if(b.grow){
   this.demo+=dt;
   const secs=this.solo?45+6*this.demo:45+5355*Math.min(1,this.demo/14)**2.3;
   b.goal=this.solo&&this.auto===1?b.dim.nat*(.62+.23*Math.min(1,secs/600)):b.grow.track.goal(secs,b.dim.nat,true);
   if(!this.solo&&this.demo>16&&!b.grow.back){
    b.stopGrow();this.message('快进演示结束');this.sound('say','long_a',{force:true});
   }
   if(this.solo&&this.demo>35)b.stopGrow();
   if(b.grow.back&&!this.solo)this.idle=0;
  }else if(!this.drag&&!this.menu&&!this.skit&&!z.mood&&b.mode==='sit'&&z.hug<=0){
   if(this.idle>240)this.nap=true;
   if(this.nap&&!this.manualSleep&&this.idle>=330&&this.actions.length){this.command('random');return}
   if(!this.doll&&this.skin!==2&&this.auto&&!this.nap&&this.idle>=180&&this.idle<220&&!this.grew&&b.startGrow()){
    this.grew=true;this.solo=true;this.demo=0;b.grow.top=14;
   }else if(this.actions.length&&!this.nap&&this.idle>this.fun&&b.planted){
    const age=this.idle,grew=this.grew;this.command('random');this.idle=age;this.grew=grew;this.fun+=age;this.walk+=age;
   }else this.stroll(b);
  }
  b.step(dt);
  if(this.drag||this.t<this.noiseUntil){
   for(const e of b.events){
    if(e==='pop'){this.sound('pop');this.sound('lifted')}
    if(e==='sit')this.sound('boing');
    if(e==='bump')this.sound('hop');
   }
   if(b.mode==='held'&&!this.doll&&b.len>2.05*b.dim.nat)this.sound('pulled');
  }
  if(this.drag)this.noiseUntil=this.t+2;
  if(b.grow&&!b.grow.back&&b.grow.track.hanging(b.grow.L)&&!b.grow.spoke){
   b.grow.spoke=true;this.sound('say','hang_a');
  }
  b.events.length=0;
  if(b.mode==='sit')b.F.x=this.bound(b.F.x);
  if(this.doll){
   z.asleep=this.nap;
   if(this.doll.step(dt,b)==='dizzy'){this.fx.dizzy=3.6;this.message('转、转圈圈……')}
   if(z.hug>3.5&&(this.love-=dt)<0){this.love=.75;this.fx.hearts(1)}
   if(this.fx.on)this.fx.step(dt,b.mode==='sit'?b.F.x:b.H.x,b.mode==='sit'?b.F.y-b.dim.sitH*b.q:b.H.y-b.dim.head);
  }
 }
 frame(){
  const b=this.b,c=this.c,f=this.toy,h=b.dim.head;
  let key,parts,hit;
  const human=this.doll?.look(b,this.brain,{happy:this.happy,blink:4.63-this.t%4.8,time:this.t});
  if(b.mode==='sit'){
   key=this.skit?.on?this.skit.look:human?human:this.skin===2?'custom':this.brain.hug>0?'sit_hug':this.nap?'sit_sleep':
    this.happy>0?'sit_happy':this.skin===0&&this.t%4.8>4.63?'sit_blink':'sit';
   const cfg=c.poses?.[key]||(this.skit?.on?this.skit.cfg:key==='sit_sleep'?c.sleep:c.sit);
   parts=[sitRows(b,cfg,this.ss,this.t,this.doll?.rock||0)];
   const ht=(cfg.foot-cfg.top)*this.ss*b.q;
   hit=[b.F.x,b.F.y-ht*.5,cfg.bodyW*this.ss,ht];
  }else{
   key=human?human:b.act?b.act.look:b.grow?(b.grow.track.hanging(b.grow.L)?'hang':'noodle_work'):
    b.mode==='reach'?'noodle_reach':b.mode==='free'?'noodle_free':b.len>2*b.dim.nat?'noodle_panic':'noodle_held';
   parts=human?[dollMesh(b,key==="reach"?c.reach:c.noodle,this.sn)]:noodleMesh(b,key==='hang'?c.hang:key==='noodle_reach'?c.reach:c.noodle,this.sn,c.fur);
   const p=b.act?b.act.at(b.act.L):b.grow?b.grow.track.at(b.grow.L,b.grow.t):[0,0,0,1];
   hit=[b.H.x-p[2]*h*.5,b.H.y-p[3]*h*.5,h*1.1,h];
  }
  const meshes=parts.map(r=>[key,r]);
  if(this.skit?.on){
   for(const [r,a] of this.skit.bubbles(b,hit[2],hit[3]))meshes.push(['foam',r,a]);
   if(this.skit.snot){
    const [u,v]=c.spots.nose,p=c.poses[key];
    meshes.push(['fx',...Fx.snot(b.F.x+(u-p.cx)*this.ss,b.F.y-(p.foot-v)*this.ss*b.q,this.skit.snot*this.size)]);
   }
  }
  if(this.fx.on)for(const [r,a] of this.fx.rows())meshes.push(['fx',r,a]);
  if(f.on)meshes.push(['toy_fish',f.rows()]);
  if(this.nap&&this.skin!==2)for(const [r,a] of zRows(hit[0]+hit[2]*.32,hit[1]-hit[3]*.4,this.t))meshes.push(['z',r,a]);
  return {key,hit,meshes,fish:f.on?[...f.bob,110*this.size,106*this.size]:null};
 }
}


function effect(body,cfg,sS,fx,name){const sound={pop(){}};
const spot = (n, [u, v]) => { const c = cfg.poses[n]; return [body.F.x + (u - c.cx) * sS, body.F.y - (c.foot - v) * sS * body.q]; };       // 图上某个像素现在在屏幕哪儿
const CUES = {
  pop() { const [x, y] = spot('doze', cfg.spots.nose); fx.pow(x + 12, y + 8, 6, 'drop', 90); sound.pop(); }, bang() { fx.mark('bang', 48, -2, .85, 21); }, angry() { fx.mark('angry', 48, 22, 1.1, 16); }, note() { fx.note(); },
  tap() { fx.pow(...spot('magic_a', cfg.spots.hat), 5, 'spark', 80); }, puff() { const [x, y] = spot('magic_a', cfg.spots.hat); fx.dust(x, y, 6); fx.pow(x, y, 10); sound.pop(); },
  trail() { fx.pow(body.F.x, body.F.y - body.dim.sitH * .7, 5, 'spark', 150); }, pow() { fx.pow(body.F.x, body.F.y - body.dim.sitH * .8, 10, 'spark', 190); }, soap() { fx.soap(...spot('blow', cfg.spots.wand)); },
};
// 踩着拍子冒音符：左一个右一个，每四拍一个大的
CUES[name]();}

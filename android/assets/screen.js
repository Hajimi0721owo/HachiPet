// Offline rendering. WebGL uses the original mesh pipeline. Software fallback maps scan bands.
class Bands {
 constructor(c){this.c=c;this.g=c.getContext('2d')}
 texture(i){return i}
 begin(x,y,w,h,d){
  this.d=d;this.x=x;this.y=y;
  if(this.c.width!==Math.round(w*d)||this.c.height!==Math.round(h*d)){
   this.c.width=Math.round(w*d);this.c.height=Math.round(h*d);
   this.c.style.width=w+'px';this.c.style.height=h+'px';
  }
  this.c.style.transform='translate('+x+'px,'+y+'px)';
  this.g.setTransform(d,0,0,d,-x*d,-y*d);this.g.clearRect(x,y,w,h)
 }
 mesh(img,rows,a=1){
  const g=this.g;
  for(let i=1;i<rows.length;i++){
   const r=rows[i-1],p=r[0],q=r[r.length-1],v=rows[i][0],u=rows[i][r.length-1];
   const sx=p[2]*img.width,sy=p[3]*img.height,w=(q[2]-p[2])*img.width,h=(v[3]-p[3])*img.height;
   if(Math.abs(h)<.001)continue;
   g.save();g.globalAlpha=a;
   // Quantize adjacent horizontal pose bands to shared raster boundaries.
   // At high bottom gaps each band may cover only one pixel. Anti-aliasing
   // two separate slanted edges there used to make solid interiors translucent.
   if(p[1]===q[1]&&v[1]===u[1]&&v[1]>p[1]&&w>0&&h>0&&q[0]>p[0]){
    const y0=Math.round((p[1]-this.y)*this.d),y1=Math.round((v[1]-this.y)*this.d);
    const x0=((p[0]+v[0])*.5-this.x)*this.d,x1=((q[0]+u[0])*.5-this.x)*this.d;
    g.setTransform(1,0,0,1,0,0);
    if(y1>y0)g.drawImage(img,sx,sy,w,h,x0,y0,x1-x0,y1-y0);
    g.restore();continue;
   }
   g.transform((q[0]-p[0])/w,(q[1]-p[1])/w,(v[0]+u[0]-p[0]-q[0])/(2*h),(v[1]+u[1]-p[1]-q[1])/(2*h),p[0],p[1]);
   g.drawImage(img,sx,Math.min(sy,sy+h),w,Math.abs(h),0,Math.min(0,h),w,Math.abs(h)+1);g.restore();
  }
 }
}
let canvas=document.querySelector('canvas'),renderer;
try{renderer=new GL(canvas)}catch(e){const next=canvas.cloneNode();canvas.replaceWith(next);canvas=next;renderer=new Bands(next)}
// Virtual viewport stays stable. Bound the Android crop to populated texture
// rows instead of the rectangular transparent padding around each pose.
const overlay=Host.overlay?.()===true;
let ink={};
function coverage(c,g){
 const {width:w,height:h}=c,data=g.getImageData(0,0,w,h).data;
 const bands=Array.from({length:48},()=>[1,0]);
 for(let y=0;y<h;y++){
  let a=0,b=w-1;
  while(a<w&&!data[4*(y*w+a)+3])a++;
  if(a===w)continue;
  while(b>a&&!data[4*(y*w+b)+3])b--;
  const span=bands[Math.floor(y*48/h)];
  span[0]=Math.min(span[0],a/w);span[1]=Math.max(span[1],(b+1)/w);
 }
 return bands;
}
function bounds(s,f,label){
 let l=s.w,t=s.h,r=0,b=0;
 const include=(x,y)=>{l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y)};
 for(const [key,rows] of f.meshes){
  if(key==='toy_fish')continue;
  const spans=ink[key];
  for(let j=1;j<rows.length;j++){
   const A=rows[j-1],B=rows[j];
   let lo=0,hi=1;
   if(spans){
    lo=1;hi=0;
    const a=A[0][3]*48,v=B[0][3]*48;
    for(let i=Math.max(0,Math.floor(Math.min(a,v))-1);i<=Math.min(47,Math.ceil(Math.max(a,v)));i++){
     lo=Math.min(lo,spans[i][0]);hi=Math.max(hi,spans[i][1]);
    }
    if(lo>hi)continue;
   }
   for(const row of [A,B]){
    const first=row[0],last=row[row.length-1],du=last[2]-first[2];
    if(!spans||du<=0){for(const p of row)include(p[0],p[1]);continue}
    for(const u of [lo,hi]){
     const frac=limit((u-first[2])/du,0,1);
     include(first[0]+frac*(last[0]-first[0]),first[1]+frac*(last[1]-first[1]));
    }
   }
  }
 }
 if(label){include(label.left/s.k,label.top/s.k);include(label.right/s.k,label.bottom/s.k)}
 const margin=2/s.k;
 return [l-margin,t-margin,r+margin,b+margin];
}
let scene,tex={},last=null,timer,raf,stamp=0,report='',pending='',paused=false;
function option(key,v){
 if(key==='walk'&&scene)scene.walking=v;
}
function configure(skin,size,custom,auto,walk=true){
 const dir=skin===3?'human':skin===1?'tang':'anime';
 const info=skin===0;
 const token=++stamp;

 const pos=scene?scene.b.F.x/scene.w:.67;
 scene=new Scene(innerWidth||360,innerHeight||640,skin,size,pos);
 scene.auto=auto;scene.walking=walk;

 let names=skin===2?['custom']:['sit','sit_happy','noodle_held','noodle_panic','noodle_free','toy_fish','noodle_reach','sit_hug','noodle_work','hang','sit_sleep'];
 if(!skin)names.push('sit_blink');
 if(skin===3)names=['sit','sit_happy','held_a','held_b','stand','toy_fish',...scene.c.images];
 if(skin!==2)names=[...new Set(names.concat(...Object.values(scene.c.skits||{}).map(s=>s.images)))];
 if(renderer instanceof GL)for(const v of Object.values(tex))renderer.g.deleteTexture(v);
 ink={};tex={z:renderer.texture(zCanvas())};
 if(skin===3)tex.fx=renderer.texture(fxCanvas());
 if(!skin&&info)tex.foam=renderer.texture(foamCanvas());
 function loadNext(){
  if(!names.length||token!==stamp)return;
  const name=names.shift();
  let i=new Image();
  i.onload=()=>{
   if(token!==stamp)return;
   const c=document.createElement('canvas'),ratio=Math.min(1,640/Math.max(i.width,i.height));
   c.width=Math.round(i.width*ratio);c.height=Math.round(i.height*ratio);
   const g=c.getContext('2d');
   if(name==='custom'){
    const l=Math.max(c.width,c.height),w=c.width,h=c.height;c.width=c.height=l;
    g.drawImage(i,(l-w)/2,l-h,w,h);
   }else g.drawImage(i,0,0,c.width,c.height);
   if(overlay)ink[name]=coverage(c,g);
   tex[name]=renderer.texture(c);wake();setTimeout(loadNext,12);
  };
  i.onerror=loadNext;
  i.src=name==='custom'?custom:Host.picture(dir+'/'+name+'.png');
 }
 loadNext();
 report='';if(pending){scene.command(pending);pending=''}wake();
}
function input(type,fish,x,y){
 if(!scene)return;
 const s=scene;
 if(type===0)s.down(fish,x*s.w,y*s.h);
 else if(type===2)s.move(x*s.w,y*s.h);
 else s.up(type===3);
 wake();
}
function burst(x,y){if(scene&&scene.fx.touch(x*scene.w,y*scene.h)){scene.sound('pop');wake()}}
function command(name){if(scene){scene.command(name);wake()}else pending=name}
// rAF can be suspended for an unfocused overlay. Native heartbeat is a
// fallback when neither rAF nor WebView timers advance.
function wake(){
 if(paused||raf)return;
 clearTimeout(timer);
 raf=requestAnimationFrame(()=>draw(performance.now()));
 timer=setTimeout(()=>pulse(true),120);
}
function pulse(force=false){
 const now=performance.now();
 if(paused||!scene||(!force&&last!==null&&now-last<350))return;
 if(raf)cancelAnimationFrame(raf);
 clearTimeout(timer);draw(now);
}
function draw(now){
 clearTimeout(timer);raf=0;if(!scene||paused)return;
 const s=scene,b=s.b,k=s.k;
 let dt=last===null?0:limit((now-last)/1000,0,3);last=now;
 while(dt>0){let step=Math.min(dt,1/100);s.step(step);dt-=step}
 const f=s.frame(),[cx,cy,w,h]=f.hit;
 let box=f.hit.concat(f.fish||[0,0,0,0]).map((n,i)=>Math.round(n*10000/(i%2?s.h:s.w)));
 const soaps=s.fx.list.filter(p=>p.pops&&p.t>.1&&p.t<p.life-.1&&p.X>0&&p.Y>0).slice(-3);
 for(let i=0;i<3;i++){
  const p=soaps[i];
  box.push(...(p?[p.X,p.Y,p.r*2+8,p.r*2+8]:[0,0,0,0]).map((n,j)=>Math.round(n*10000/(j%2?s.h:s.w))));
 }

 const msg=document.getElementById('msg');
 msg.textContent=s.say?s.say:s.brain.hug>0?'抓到大肥鱼了！':s.toy.on&&!s.started?'拖动大肥鱼':(!s.doll&&b.mode==='held')||b.grow?(b.size/b.dim.nat*.62).toFixed(2)+' 米':s.nap?'':s.happy>0?'♥':'';
 const nearFish=!overlay&&s.toy.on&&!s.started;
 const mx=nearFish?f.fish[0]:cx,my=nearFish?f.fish[1]-80:cy-h*.55;
 const above=my*k>=30||s.toy.on;
 const labelX=above?mx*k:cx*k+(cx<s.w/2?1:-1)*(w*k/2+44);
 msg.style.left=limit(labelX,36,innerWidth-36)+'px';
 msg.style.top=limit(above?my*k-28:cy*k+22,2,innerHeight-28)+'px';
 const crop=overlay?bounds(s,f,msg.textContent?msg.getBoundingClientRect():null):[0,0,s.w,s.h];
 let toyCorners=Array(8).fill(0);
 if(overlay&&s.toy.on){
  const toy=s.toy,{cfg, a, s:scale}=toy,[x,y]=toy.bob;
  const map=(u,v)=>[x+(u-cfg.cx)*scale*Math.cos(a)+(v-cfg.body)*scale*Math.sin(a),
   y-(u-cfg.cx)*scale*Math.sin(a)+(v-cfg.body)*scale*Math.cos(a)];
  toyCorners=[...map(0,0),...map(cfg.w,0),...map(0,cfg.h),...map(cfg.w,cfg.h)];
 }
 box.push(...crop.concat(toyCorners).map((n,i)=>Math.round(n*10000/(i%2?s.h:s.w))));
 const hash=box.join(',');
 if(hash!==report){report=hash;Host.hits(hash)}
 const tight=b.mode==='sit'&&!s.toy.on&&!s.drag&&!s.skit&&!s.fx.on;
 const left=tight?Math.floor(cx-220):0,top=tight?Math.floor(s.h-410):0;
 renderer.begin(left,top,tight?440:s.w,tight?410:s.h,Math.min(2,devicePixelRatio)*k);
 canvas.style.transformOrigin='0 0';canvas.style.transform='translate('+left*k+'px,'+top*k+'px) scale('+k+')';
 for(const [name,rows,a] of f.meshes){
  if(overlay&&name==="toy_fish")continue;
  const t=tex[name]||(name.startsWith('sit')?tex.sit:name.startsWith('noodle')?tex.noodle_held:null);
  if(t)renderer.mesh(t,rows,a);
 }
 if(!tight||s.happy>0||!b.planted)wake();else timer=setTimeout(()=>pulse(true),s.nap?160:112);
}
addEventListener('resize',()=>{
 if(!scene||!innerWidth||!innerHeight)return;
 const s=scene;
 if(Math.abs(s.w*s.k-innerWidth)<1&&Math.abs(s.h*s.k-innerHeight)<1)return;
 scene=new Scene(innerWidth,innerHeight,s.skin,s.size,s.b.F.x/s.w);
 for(const key of ['auto','menu','walking','sound','idle','t','fun','walk','previous','nap','manualSleep','grew'])scene[key]=s[key];
 report='';wake()
});
function pause(v){if(v===paused)return;paused=v;clearTimeout(timer);cancelAnimationFrame(raf);raf=0;if(scene)scene.up(true);if(!v){last=performance.now();wake()}}
Host.ready();

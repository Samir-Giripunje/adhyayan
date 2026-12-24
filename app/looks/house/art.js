/* The House's drawings: rooms, the house of a course with 21 units in 6 stages, the colours of the four lights.
   Made from council-app/designs/final/rooms (kit, room-01 to room-21, house). These colours are part of the pictures
   of this look; no shared component takes its colours from here (tests/core/looks.test.js). */
/* ═══ rooms/kit.js: what every room is drawn with. A room is drawn ONCE, in its true colours (hex);
   four kinds of light are worked out from them: nd night without lamp, nl night by lamplight, ds morning with the blind closed, dl morning sun. ═══ */
const hex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)),toHex=a=>'#'+a.map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('');
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t),lum=a=>(a[0]*.3+a[1]*.59+a[2]*.11)/255;
const ramp=(st,t)=>{t=Math.max(0,Math.min(1,t))*(st.length-1);const i=Math.min(st.length-2,Math.floor(t));return mix(st[i],st[i+1],t-i)};
const MOON=['#060f16','#0f212d','#1b3645','#33596a'].map(hex),SHADE=['#6f8894','#9db2ba','#bccbcf','#d6dfe0'].map(hex),shadeOf={};
const LIGHT={nd:h=>{const a=hex(h);return toHex(mix(ramp(MOON,lum(a)*1.02),a,.07))},nl:h=>{const a=hex(h);return toHex([a[0]*1.03+6,a[1]*.93+2,a[2]*.76])},
 ds:h=>{const a=hex(h);return toHex(mix(ramp(SHADE,lum(a)*1.05),a,.16))},dl:h=>{const a=hex(h);return toHex(mix([a[0]*1.06+10,a[1]*1.04+8,a[2]*.98+4],[255,250,235],.16))}};
const pal=m=>h=>shadeOf[m+h]||(shadeOf[m+h]=LIGHT[m](h));
/* shapes */
let seed=1;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647,rr=(a,b)=>a+rnd()*(b-a),pick=a=>a[Math.floor(rnd()*a.length)],n1=v=>Math.round(v*10)/10;
const B=(x,y,w,h,f,r=0,o='')=>`<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}"${r?` rx="${r}"`:''} fill="${f}"${o}/>`;
const O=(x,y,r,f,o='')=>`<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}" fill="${f}"${o}/>`;
const E=(x,y,a,b,f,o='')=>`<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${n1(a)}" ry="${n1(b)}" fill="${f}"${o}/>`;
const D=(d,f,o='')=>`<path d="${d}" fill="${f}"${o}/>`;
const S_=(d,s,w=1,o='')=>`<path d="${d}" fill="none" stroke="${s}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${o}/>`;
const T=(x,y,s,t,f,o='')=>`<text x="${n1(x)}" y="${n1(y)}" font-size="${s}" fill="${f}" text-anchor="middle" font-family="'JetBrains Mono',monospace" font-weight="600"${o}>${t}</text>`;
const G=(x,y,s,r=0,a='')=>`<g transform="translate(${n1(x)} ${n1(y)}) scale(${s})${r?` rotate(${r})`:''}">${a}</g>`;
const N=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
/* things that stand in many rooms */
const BOOKS=['#c8553d','#e0a43a','#3f7d78','#7a4b6b','#d9c7a0','#4b6fa5','#8fae6b','#b8415a','#e8dcc0','#5b4a7a'];
function books(c,x,y,w,h,sd=7){seed=sd*7919;let s='',p=x;while(p<x+w-h*.12){const bw=Math.min(rr(.13,.26)*h,x+w-p),bh=rr(.68,.98)*h,f=pick(BOOKS);if(rnd()<.1&&p>x){p+=bw*.7;continue}
  s+=B(p,y-bh,bw*.92,bh,c(f),n1(h*.02));if(bh>h*.8)s+=B(p,y-bh*.82,bw*.92,h*.05,c('#f1e3c2'),0,' opacity=".7"');p+=bw}return s}
function plant(c,x,y,s=1,k=0){const g=c('#5f9a5c'),g2=c('#3f7a52');let o='';
  if(k===0)for(let i=0;i<7;i++){const a=-Math.PI/2+(i-3)*.36,l=(i%2?17:22)*s;o+=D(`M${n1(x)} ${n1(y-8*s)}Q${n1(x+Math.cos(a-.25)*l*.6)} ${n1(y-8*s+Math.sin(a-.25)*l*.6)} ${n1(x+Math.cos(a)*l)} ${n1(y-8*s+Math.sin(a)*l)}Q${n1(x+Math.cos(a+.3)*l*.6)} ${n1(y-8*s+Math.sin(a+.3)*l*.6)} ${n1(x)} ${n1(y-8*s)}`,i%2?g:g2)}
  else for(let i=0;i<5;i++){const a=(i-2)*7*s;o+=S_(`M${n1(x)} ${n1(y-8*s)}Q${n1(x+a*.3)} ${n1(y-20*s)} ${n1(x+a)} ${n1(y-(26-Math.abs(i-2)*3)*s)}`,g2,1.2*s)+E(x+a,y-(26-Math.abs(i-2)*3)*s,4*s,3*s,i%2?g:g2)}
  return o+D(`M${n1(x-6*s)} ${n1(y-9*s)}h${12*s}l${-1.8*s} ${9*s}h${-8.4*s}z`,c('#c8704a'))}
const table=(c,x,y,w,h,f='#a9683f')=>B(x,y,w,3.4,c(f),1)+B(x,y+3.2,w,1.2,c('#7d4a2c'))+B(x+4,y+4,2.8,h-4,c('#7d4a2c'))+B(x+w-6.8,y+4,2.8,h-4,c('#7d4a2c'));
const mug=(c,x,y,s,f,d='')=>D(`M${x-6*s} ${y-12*s}h${12*s}v${9*s}q0 ${3*s} ${-3*s} ${3*s}h${-6*s}q${-3*s} 0 ${-3*s} ${-3*s}z`,c(f))+S_(`M${x+6*s} ${y-9.5*s}q${4.6*s} 0 ${4.6*s} ${3*s}t${-4.6*s} ${3*s}`,c(f),1.5*s)+d;
/* the sky in a window keeps its own colour in every light */
const night=m=>m[0]==='n';
const pane=(c,m,x,y,w,h)=>{const nt=night(m);return B(x-2.4,y-2.4,w+4.8,h+4.8,c('#efe4cd'),1)+B(x,y,w,h,nt?'#16364a':'#cfe6ee')+(nt?O(x+w*.72,y+h*.28,Math.min(w,h)*.11,'#dfe9e4')+O(x+w*.2,y+h*.22,.5,'#cfe0e6')+O(x+w*.38,y+h*.5,.4,'#cfe0e6'):'')+D(`M${x} ${y+h}v${-h*.3}q${w*.3} ${-h*.2} ${w*.55} 0t${w*.45} ${-h*.05}v${h*.35}z`,nt?'#102a38':'#a9cbb8')+B(x+w/2-.7,y,1.4,h,c('#efe4cd'))+B(x,y+h/2-.7,w,1.4,c('#efe4cd'))+B(x-4,y+h+1.6,w+8,2.6,c('#f6ecd6'),.6)};
const frame=(c,x,y,w,h,a='#d9c7a0',b='#3f7d78')=>B(x,y,w,h,c('#6b4630'),1)+B(x+1.6,y+1.6,w-3.2,h-3.2,c(a))+D(`M${x+1.6} ${n1(y+h-1.6)}l${n1(w*.32)} ${n1(-h*.42)}l${n1(w*.2)} ${n1(h*.2)}l${n1(w*.16)} ${n1(-h*.14)}l${n1(w*.32-3.2)} ${n1(h*.36)}z`,c(b));
/* wall, skirting and floor of a small room (floor line at 94, the wall goes up as far as anyone looks) */
function shell(c,w,{wall,low,floor='#b57a4c',pat='s',tint}){const X=-300,W=w+600,t=tint||'#ffffff';let s=B(X,-900,W,994,c(wall));
 if(pat==='s')s+=N(Math.ceil(W/9),i=>B(X+i*9,-300,3.4,394,c(tint||wall),0,' opacity=".5"'));if(pat==='d')s+=N(13,j=>N(Math.ceil(W/12),i=>O(X+i*12+(j%2)*6,-14+j*9,1,c(t),' opacity=".42"')));
 if(pat==='t')s+=N(12,j=>S_(`M${X} ${-10+j*9}H${X+W}`,c(t),.5,' opacity=".5"'))+N(Math.ceil(W/12),i=>S_(`M${X+i*12} -300V94`,c(t),.5,' opacity=".5"'));
 if(pat==='b')s+=N(Math.ceil(W/15),i=>S_(`M${X+i*15} -300V94`,c('#3a2a20'),.5,' opacity=".35"'));
 if(pat==='g')s+=N(12,j=>S_(`M${X} ${-10+j*8.6}H${X+W}`,c(t),.7,' opacity=".32"')+N(Math.ceil(W/18),i=>S_(`M${X+i*18+(j%2)*9} ${-10+j*8.6}v8.600`,c(t),.7,' opacity=".32"')));
 if(low)s+=B(X,64,W,30,c(low))+B(X,62.6,W,2,c('#f0e2c4'),0,' opacity=".6"')+N(Math.ceil(W/22),i=>B(X+i*22+3,68,16,20,c('#000000'),.8,' opacity=".07"'));
 return s+B(X,91.6,W,2.6,c('#f0e2c4'),0,' opacity=".7"')+B(X,94,W,300,c(floor))+S_(`M${X} 97.4H${X+W}M${X} 101.600H${X+W}M${X} 108H${X+W}M${X} 118H${X+W}`,c('#6b4630'),.6,' opacity=".45"')}
/* lamps. pend(x,y,size,colour): a lamp on a wire. Any other lamp gives body(c) and flame() itself */
const pend=(x,y,s=1,f='#e0a43a',r=0)=>({x,y:y+2,r,body:c=>S_(`M${x} -900V${y-8*s}`,c('#2a2a2e'),.9*s)+D(`M${x-10*s} ${y}Q${x-9*s} ${y-9*s} ${x} ${y-9*s}Q${x+9*s} ${y-9*s} ${x+10*s} ${y}z`,c(f))+E(x,y,10*s,1.6*s,c('#7d5a2a')),flame:()=>E(x,y+.2,9*s,1.6*s,'#fff6da')});
/* a room in two lights: the dark drawing, and over it the lit one, seen only where its lamps burn. v = one number 0…1 for each lamp */
let ids=0;const ROOMS=[null],ROOM=(n,r)=>{ROOMS[n]=r};
function scene(n,th,v){const R=ROOMS[n],nt=th!=='day',L=R.lamps,W=R.w,big=W===1000,id='m'+(++ids),bodies=c=>L.map(l=>l.body?l.body(c):'').join('');v=Array.isArray(v)?v:L.map(()=>v);const any=v.some(x=>x>0);
 const half=big?.55:.75,full=v.every(x=>x===1);const box=big?'x="-1000" y="-1000" width="3000" height="2200"':`x="-300" y="-400" width="${W+600}" height="760"`;
 const dk=nt?'nd':'ds',lt=nt?'nl':'dl',a=R.draw(pal(dk),dk)+bodies(pal(dk));if(!any)return`<g class="dark">${a}</g>`;
 return`<g class="dark">${a}</g><mask id="${id}" maskUnits="userSpaceOnUse" ${box}><rect ${box} fill="#fff" opacity="${(big?v.filter(x=>x===1).length*.045:full?.12:0).toFixed(2)}"/>${L.map((l,i)=>v[i]?`<circle data-lamp="${i+1}" cx="${l.x}" cy="${l.y}" r="${n1((l.r||Math.max(W*.72,116))*(v[i]===1?1:half+(1-half)*v[i]))}" fill="url(#hole)" opacity="${v[i]}"/>`:'').join('')}</mask>
 <g class="lit" mask="url(#${id})">${R.draw(pal(lt),lt)+bodies(pal(lt))}</g><g class="flames">${L.map((l,i)=>v[i]?`<g data-lamp="${i+1}" opacity="${v[i]}">${nt?O(l.x,l.y+(big?0:1),big?l.r*.42:26,'url(#halo)'):''}${l.flame?l.flame():''}</g>`:'').join('')}</g>`}
const LIGHTDEFS=`<radialGradient id="hole"><stop offset="0" stop-color="#fff"/><stop offset=".36" stop-color="#fff" stop-opacity=".92"/><stop offset=".7" stop-color="#fff" stop-opacity=".45"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<radialGradient id="halo"><stop offset="0" stop-color="#ffe2a4" stop-opacity=".62"/><stop offset=".35" stop-color="#ffcf87" stop-opacity=".2"/><stop offset="1" stop-color="#ffcf87" stop-opacity="0"/></radialGradient>
<linearGradient id="winN" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0e2738"/><stop offset="1" stop-color="#2b5a6c"/></linearGradient><linearGradient id="winD" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bfe0ec"/><stop offset="1" stop-color="#f7edd2"/></linearGradient>`;

/* Unit 1, the study. Drawn large: 1000 wide, floor line at 600, what stands in front ends at 700.
   A lamp for each of the seven lessons (the seventh, a picture light over the board), 8 the stove (project), 9 the door (test). The laptop shows his own report.py: R.lines written lines are lit, the rest dim. */
ROOM(1,{w:1000,tall:'128 66 670 692',lines:[5,14],laptop:{x:606,y:404,w:100,h:70},
lamps:[{x:548,y:432,r:300,flame:()=>E(549,430,14,4.5,'#fff6da',' transform="rotate(8 549 430)"')},{x:950,y:398,r:320,flame:()=>D('M918 402l14 -44h40l14 44z','#ffe6a8')+E(952,402,34,5,'#fff6da')},{x:357,y:414,r:265,flame:()=>D('M338 398l9 -28h20l9 28z','#ffe3a0')},{x:452,y:340,r:330,flame:()=>E(452,341,38,5,'#fff6da')+O(452,345,8,'#fffbe9')},{x:148,y:404,r:280,flame:()=>D('M130 412l8 -28h20l8 28z','#ffe3a0')},{x:742,y:404,r:240,flame:()=>D('M742 398q8 11 0 20q-8 -9 0 -20z','#ffd57e')+D('M742 406q4 6 0 11q-4 -5 0 -11z','#fff6da')},
 {x:887,y:206,r:230,body:c=>S_('M887 176v12',c('#4a3a28'),2.4)+D('M859 188h56l-7 10h-42z',c('#c99a3f'))+E(887,198,21,2.2,c('#7d5a2a')),flame:()=>E(887,199,20,2.4,'#fff6da')},
 {x:213,y:592,r:290,flame:()=>D('M186 590q-6 -26 10 -34q2 12 8 14q-2 -22 14 -30q0 18 10 22q4 -8 2 -14q16 14 10 42z','#ff9d4d')+D('M198 590q-2 -16 8 -20q4 8 8 -8q14 10 12 28z','#ffd57e')},{x:70,y:470,r:260,flame:()=>B(24,276,96,34,'#ffe3a0',2)+B(24,596,96,5,'#ffe3a0')}],
plates:[[548,384],[906,372],[312,398],[508,322],[186,372],[786,392],[942,180]],
draw(c,m){const nt=night(m),lit=m[1]==='l';let s='';
 s+=B(-900,-900,2800,1500,c('#4d8a82'));for(let i=-20;i<44;i++)s+=B(i*40+18,-900,1.6,1350,c('#63a097'),0,' opacity=".35"');
 s+=B(-900,498,2800,102,c('#3a6d68'))+B(-900,494,2800,6,c('#e9d9b4'))+B(-900,588,2800,12,c('#e9d9b4'));for(let i=-11;i<24;i++)s+=B(12+i*78,512,62,64,c('#32615d'),3);
 s+=B(-900,600,2800,420,c('#a9693f'));for(let i=0;i<9;i++)s+=S_(`M-900 ${622+i*i*3+i*18}H1900`,c('#7d4a2c'),1.6,' opacity=".6"');for(let i=0;i<46;i++)s+=S_(`M${(i*173)%2600-800} ${600+(i%5)*26}v${20}`,c('#7d4a2c'),1.3,' opacity=".5"');
 
 s+=B(14,268,116,332,c('#e9d9b4'),3)+B(24,316,96,284,c('#b8523d'),2)+B(24,276,96,34,nt?'#1c4054':'#d8ebf0',2)+S_('M56 276v34M88 276v34',c('#e9d9b4'),3)+B(36,332,72,96,c('#9c4231'),3)+B(36,444,72,136,c('#9c4231'),3)+O(110,462,5,c('#e6b450'))+B(8,598,128,7,c('#6b4630'),2);
 
 s+=B(143,418,10,30,c('#c99a3f'),4)+S_('M148 420V410',c('#c99a3f'),4)+D('M130 412l8 -28h20l8 28z',c('#f1e2bd'));
 
 s+=B(206,-900,16,1400,c('#3b4349'))+B(201,440,26,8,c('#4b555b'),2)+B(166,498,96,118,c('#3b4349'),8)+B(158,492,112,12,c('#4b555b'),4)+B(178,536,72,56,c('#171c20'),6)+[0,1,2].map(i=>S_(`M${190+i*20} 592q10 -8 20 0`,c('#6b4630'),7)).join('')+B(172,614,12,16,c('#2b3237'),2)+B(244,614,12,16,c('#2b3237'),2)+O(214,520,4,c('#c99a3f'))+D('M178 492q2 -26 22 -26h16q18 0 20 26z',c('#c8553d'))+S_('M200 466q8 -12 16 0',c('#38424d'),3)+D('M236 480l14 -8l2 5l-13 11z',c('#c8553d'));
 
 s+=B(284,150,148,466,c('#8a5433'),4)+B(292,158,132,450,c('#5e3822'));[238,318,418,506,604].forEach((y,i)=>{s+=B(290,y,136,8,c('#a9693f'),1)});
 s+=books(c,296,238,122,62,3)+books(c,296,318,84,58,9)+O(402,300,17,c('#4b6fa5'))+S_('M386 300a17 17 0 0 0 32 0M402 317v-34',c('#c99a3f'),2)+books(c,384,418,38,60,14)+books(c,296,506,58,62,19)+B(362,470,54,36,c('#c08a55'),3)+B(380,482,18,8,c('#f1e2bd'),1)+books(c,296,604,124,70,23);
 s+=plant(c,322,150,2.2)+plant(c,398,151,1.6,1);
 
 s+=E(357,417,13,3,c('#38424d'))+D('M349 416q-4 -12 4 -18h8q8 6 4 18z',c('#c8553d'))+D('M338 398l9 -28h20l9 28z',c('#f1e2bd'));
 
 
 const wy=44,wh=372;s+=B(512,wy-14,268,wh+28,c('#e9d9b4'),4)+(nt?`<g><rect x="524" y="${wy}" width="244" height="${wh}" fill="url(#winN)"/>`:`<g><rect x="524" y="${wy}" width="244" height="${wh}" fill="url(#winD)"/>`)
  +(nt?O(702,118,25,'#e9efe2')+O(692,112,5,'#d3ddd2')+O(709,127,3.5,'#d3ddd2')+[[560,90],[600,150],[640,80],[575,220],[735,210],[660,200],[610,262],[748,80],[545,300],[690,280]].map(([x,y],i)=>O(x,y,i%3?1.4:2,'#d5e4ea')).join(''):O(600,130,30,'#fff6cf'))
  +D(`M524 ${wy+wh}V350q50 -44 110 -18t134 -26V${wy+wh}z`,nt?'#122c3a':'#a3c6b4')+D(`M524 ${wy+wh}v-34q80 -26 150 -6t94 -8v48z`,nt?'#0e2430':'#86b09b')+(nt?[[560,386],[574,390],[650,380],[700,384]].map(([x,y])=>B(x,y,4,5,'#e9bd6d',.6,' opacity=".75"')).join(''):'')+`</g>`
  +B(641,wy,10,wh,c('#e9d9b4'))+B(524,wy+118,244,8,c('#e9d9b4'))+B(502,wy+wh+8,288,13,c('#f1e2bd'),3);
 s+=D(`M500 ${wy-24}h40q-4 200 -26 ${wh+20}h-24q14 -200 10 -${wh+20}z`,c('#d98e4a'))+D(`M792 ${wy-24}h-40q4 200 26 ${wh+20}h24q-14 -200 -10 -${wh+20}z`,c('#d98e4a'))+S_(`M484 ${wy-26}H808`,c('#6b4630'),7);
 
 s+=B(730,424,24,5,c('#38424d'),2)+B(733,396,18,28,c('#dfe9df'),3,' opacity=".55"')+S_('M733 396v28M751 396v28M742 384v-6',c('#38424d'),2.6)+D('M730 396l5 -11h14l5 11z',c('#38424d'))+S_('M735 384q7 -14 14 0',c('#38424d'),2);
 
 s+=B(822,196,132,102,c('#8a5433'),4)+B(829,203,118,88,c('#d3a46a'))+B(840,214,44,60,c('#f6eed9'),1)+[['#c8553d',26],['#e0a43a',34],['#4b6fa5',22]].map(([f,h],i)=>B(846+i*12,268-h,8,h,c(f))).join('')+B(894,212,42,30,c('#f3d777'),1)+S_('M900 221h28M900 229h20',c('#8a6a2a'),2)+B(898,250,34,30,c('#bcd6d0'),1)+S_('M904 260h20M904 268h14',c('#4d7a74'),2)+O(862,213,3,c('#c8553d'))+O(915,212,3,c('#4b6fa5'))+O(915,250,3,c('#e0a43a'));
 
 s+=S_('M452 -900V306',c('#2a2f33'),3)+D('M412 340q4 -36 40 -36t40 36z',c('#e0a43a'))+E(452,340,40,6,c('#b57f25'))+O(452,344,8,c('#f6eed9'));
 
 s+=E(640,676,260,38,c('#b8415a'))+E(640,674,230,31,c('#d9a86c'))+E(640,672,196,24,c('#a63b52'))+E(640,671,110,12,c('#d9a86c'));
 
 s+=B(500,482,270,14,c('#c98d56'),3)+B(500,494,270,5,c('#8a5433'))+B(512,498,64,96,c('#a9693f'),3)+[0,1,2].map(i=>B(518,504+i*30,52,25,c('#c08a55'),2)+B(537,514+i*30,14,4,c('#6b4630'),2)).join('')+B(514,592,8,62,c('#8a5433'))+B(566,592,8,62,c('#8a5433'))+B(748,498,11,156,c('#8a5433'));
 
 s+=D('M596 480l6 -82q0 -4 4 -4h100q4 0 4 4l6 82z',c('#38424d'))+D('M603 475l4 -74h98l4 74z',lit?(nt?'#152a36':'#fbf8ee'):(nt?'#10222d':'#c4d2d6'))+N(this.lines[1],i=>S_(`M${614-i*.2} ${407.5+i*4.75}h${[46,34,24,24,24,30,42,38,60,44,52,52,52,58][i]}`,i<this.lines[0]?(lit?(nt?['#93a7af','#b1dba0','#ffc08d','#ffc08d','#ffc08d','#ffc08d','#f0e9db'][i%7]:['#5b6e76','#2c6a25','#9c4107','#9c4107','#9c4107'][i%5]):(nt?'#6f94a6':'#6a7f88')):(nt?'#294452':'#d5dcda'),2.4))+B(594,478,124,6,c('#5a666d'),3)+B(726,460,17,22,c('#c8553d'),3)+S_('M743 465q9 0 9 6t-9 6',c('#c8553d'),3)+D('M560 482l6 -6h32l-4 6z',c('#f6eed9'));
 
 s+=E(530,481,17,4,c('#2f6b66'))+S_('M530 479L516 446L540 414',c('#2f6b66'),4.5)+O(516,446,4,c('#c99a3f'))+D('M526 424q4 -22 24 -20l16 22q-18 12 -40 -2z',c('#3f8a83'))+E(549,430,15,5,c('#f6eed9'),' transform="rotate(8 549 430)"');
 
 s+=B(610,520,64,62,c('#e0a43a'),14)+B(618,528,48,46,c('#c98d30'),10)+B(604,584,76,14,c('#e0a43a'),6)+B(638,596,8,46,c('#38424d'))+S_('M612 654l30 -14l30 14',c('#38424d'),6)+O(612,658,5,c('#23292e'))+O(672,658,5,c('#23292e'));
 
 s+=E(872,664,92,10,c('#6b3f26'),' opacity=".5"')+B(806,488,124,120,c('#5b6fa8'),26)+B(820,502,96,90,c('#6d82bd'),18)+B(792,548,34,100,c('#4d5f94'),14)+B(910,548,34,100,c('#4d5f94'),14)+B(818,590,100,34,c('#7c91ca'),10)+B(818,620,100,30,c('#4d5f94'),4)+B(804,646,9,14,c('#5a3420'))+B(922,646,9,14,c('#5a3420'))+D('M838 566l30 -14l16 30l-31 15z',c('#e0a43a'));
 s+=S_('M954 662V400',c('#38424d'),4.5)+E(954,664,24,5,c('#38424d'))+D('M918 402l14 -44h40l14 44z',c('#f1e2bd'))+E(952,402,34,5,c('#d8c08c'));
 
 s+=D('M130 654l6 -40h34l-4 40z',c('#c08a55'))+[0,1,2].map(i=>O(142+i*9,612-(i%2)*7,7,c('#8a5433'))).join('');
 return s}});

/* Unit 2, working with text. The word hangs on a string, its letters are counted from 0, and the scissors stand where the slice ends. */
ROOM(2,{w:250,lamps:[pend(125,13,.75,'#e0a43a')],draw(c,m){const L='Python',x=i=>42+i*29,y=i=>27+[0,3,4.6,4.6,3,0][i];return shell(c,250,{wall:'#c98a6b',low:'#a8614b',tint:'#d59a7c'})
 +S_('M14 22Q125 36 236 22',c('#f0e2c4'),1.1)+O(14,22,1.8,c('#5a3420'))+O(236,22,1.8,c('#5a3420'))
 +N(6,i=>B(x(i)-10,y(i),20,22,c('#fbf3df'),1.2)+B(x(i)-1.3,y(i)-3.4,2.6,6,c('#a9683f'),.6)+T(x(i),y(i)+17,17,L[i],c(i<2?'#b8412c':'#2f4a57'))+T(x(i),y(i)+31.5,8,i,c('#f4e3c0')))
 +G(85.5,40,1,0,S_('M-3 -17L3.5 5M3 -17L-3.5 5',c('#c6d0d2'),2.2)+O(0,-2,1.2,c('#38424d'))+O(-5,9,4,'none',` stroke="${c('#c8553d')}" stroke-width="2.4"`)+O(5,9,4,'none',` stroke="${c('#c8553d')}" stroke-width="2.4"`))
 +table(c,136,81,84,15)+G(20,18,.86,0,B(150,60,34,13,c('#38424d'),3)+B(155,55,24,6,c('#4a5863'),1.5)+B(158,45,18,12,c('#fbf3df'),.6)+N(3,i=>S_(`M160.5 ${48+i*2.6}h${[13,9,11][i]}`,c('#8b8f8c'),.8))+N(5,i=>O(156+i*5.5,67,1.6,c('#e8dcc0'))))+B(188,75,18,6,c('#c8553d'),.8)+B(190,70,15,5,c('#e0a43a'),.8)
 +D('M34 78h30l-3.5 18h-23z',c('#c08a55'))+S_('M36 83h26M37 88h24',c('#8a5433'),1)+G(43,76,1,-14,B(-6,-8,12,13,c('#fbf3df'),1)+T(0,2.5,10,'a',c('#3f7d78')))+G(56,76,1,12,B(-6,-7,12,13,c('#fbf3df'),1)+T(0,3.5,10,'b',c('#7a4b6b')))+plant(c,234,95,1.15)+plant(c,104,95,.9,1)}});

/* Unit 3, decisions and loops. The train goes round and round; the signal decides, and the points can lead it out of the loop. */
ROOM(3,{w:250,lamps:[pend(125,16,1,'#c8553d')],draw(c,m){const eng=(x,y,f)=>B(x,y-7,15,7,c(f),1.5)+B(x+10,y-13,6,8,c('#38424d'),1)+B(x+1.5,y-12,3,6,c('#38424d'),.6)+B(x+11.3,y-11.5,3.3,3,c('#ffe3a0'),.4)+N(3,i=>O(x+3+i*5,y,2.2,c('#23292e'))),wag=(x,y,f)=>B(x,y-7,13,7,c(f),1)+N(2,i=>O(x+3+i*7,y,2.1,c('#23292e')))+S_(`M${x+13} ${y-2}h3`,c('#23292e'),1);
 return shell(c,250,{wall:'#6c93a6',low:'#47687e',tint:'#7ba2b4'})+pane(c,m,64,12,36,32)+B(178,12,56,34,c('#6b4630'),1.5)+B(180.5,14.5,51,29,c('#2e4a45'),.6)+N(4,i=>S_(`M${187+i*4} 20v9`,c('#f4ecd8'),1.3))+S_('M184.5 28L202 21',c('#f4ecd8'),1.3)+N(2,i=>S_(`M${209+i*4} 20v9`,c('#f4ecd8'),1.3))+T(206,39,6.5,'round 7',c('#e0c98a'))
 +D('M32 60H218L240 86H10z',c('#b97a4b'))+B(10,86,230,5,c('#8a5433'),1)+B(18,91,5,12,c('#6b4630'))+B(227,91,5,12,c('#6b4630'))
 +E(114,73,86,9.5,'none',` stroke="${c('#5a3420')}" stroke-width="4.6" stroke-dasharray="1.6 3.4"`)+E(114,73,87,10,'none',` stroke="${c('#c6d0d2')}" stroke-width=".9"`)+E(114,73,83,8.2,'none',` stroke="${c('#c6d0d2')}" stroke-width=".9"`)
 +S_('M168 81.5Q198 80 226 79',c('#5a3420'),3.8,' stroke-dasharray="1.6 3.4"')+S_('M168 81Q198 79 226 78.2',c('#c6d0d2'),1)+B(225,70,4,11,c('#c8553d'),.8)
 +D('M150 66q3 -17 20 -17t21 17z',c('#6f9a63'))+D('M161 67q0 -10 8 -10t8 10z',c('#23292e'))+plant(c,184,58,.42)
 +eng(74,82,'#c8553d')+wag(91.5,82.5,'#e0a43a')+wag(107.5,82.8,'#3f7d78')+O(76,64.5,2.4,c('#dfe6e6'),' opacity=".8"')+O(70.5,60,3.2,c('#dfe6e6'),' opacity=".55"')+O(63,57,4,c('#dfe6e6'),' opacity=".35"')
 +B(43.3,48,2.6,34,c('#38424d'))+B(39,38,11.2,20,c('#23292e'),2.5)+O(44.6,43.5,3.3,c('#5b2a24'))+O(44.6,52.5,3.3,m[1]==='l'?'#9be08a':c('#8fd07c'))}});

/* Unit 4, functions. Fruit goes in at the top, juice comes out below. The same machine, for every fruit. */
ROOM(4,{w:187,lamps:[pend(94,12,.8,'#3f7d78')],draw(c,m){const fr=(x,y,r,f)=>O(x,y,r,c(f))+O(x-r*.3,y-r*.35,r*.28,c('#ffffff'),' opacity=".45"')+S_(`M${x} ${y-r}q1 -2 2.5 -2.2`,c('#3f7a52'),1),gl=(x,y,f,h)=>B(x+.8,y-h,9.4,h-.6,c(f),1)+D(`M${x} ${y-15}h11l-1 15h-9z`,c('#e6f0ee'),' opacity=".35"')+S_(`M${x} ${y-15}l1 15h9l1 -15`,c('#e6f0ee'),.9);
 return shell(c,187,{wall:'#c9b184',floor:'#8f7a62',pat:'t',tint:'#dcc89e'})+B(6,68,175,4,c('#efe4cd'),1)+B(10,72,167,24,c('#7d9a86'),1)+N(4,i=>B(14+i*40.5,76,37,16,c('#8dab96'),1)+O(47+i*40.5,84,1.4,c('#e6b450')))
 +D('M66 22h56l-13 15H79z',c('#aebbbd'))+B(63,19,62,4,c('#cdd6d7'),1.5)+fr(80,17,6,'#e58a2f')+fr(93,14.5,6.5,'#e58a2f')+fr(106,17,6,'#e58a2f')+B(74,37,40,31,c('#c8553d'),4)+B(78,41,32,13,c('#f4ecd8'),1.5)+T(94,50.6,7.6,'juice()',c('#38424d'))+O(84,61,3.4,c('#f4ecd8'))+S_('M84 61l1.8 -2.2',c('#c8553d'),1)+B(93,59,12,4,c('#a03f2b'),1)
 +D('M114 50h13q5 0 5 5h-6h-12z',c('#aebbbd'))+B(127.8,55,2.2,6,c('#e58a2f'))+gl(123.5,68,'#e58a2f',7)+gl(142,68,'#e58a2f',12)+gl(157,68,'#b8415a',12)
 +D('M12 52h38l-3 16H15z',c('#c08a55'))+S_('M13 57h36M14 62.5h34',c('#8a5433'),1.2)+fr(20,48,5.5,'#c8553d')+fr(31,46.5,6,'#e58a2f')+fr(42,48,5.5,'#b8415a')+S_('M52 40Q58 24 70 18',c('#fff3d2'),1.2,' stroke-dasharray="1.5 3"')
 +B(14,20,30,2.4,c('#7d4a2c'))+N(3,i=>B(16+i*9.5,9,7,11,c(['#e0a43a','#7a4b6b','#8fae6b'][i]),1.5)+B(17.5+i*9.5,7,4,2.6,c('#6b4630'),.5))+B(146,16,32,22,c('#6b4630'),1)+B(148,18,28,18,c('#f4ecd8'))+fr(154,27,3.6,'#e58a2f')+S_('M160 27h7m-2.3 -2.3l2.3 2.3l-2.3 2.3',c('#38424d'),1.1)+B(169.5,24,3.6,6,c('#e58a2f'),.5)}});

/* Unit 5, lists and tuples: the cloakroom. Drawn large, as carefully as room 1.
   Hooks counted from 0, one of them free; one dog on two leads (two names, one list); a rack of pairs (a table);
   three things sealed under glass (a tuple); a zip that closes pair by pair; marks on the wall for the largest and the smallest. */
ROOM(5,{w:1000,view:'146 292 736 409',
lamps:[{x:272,y:262,r:330,body:c=>S_('M272 -900V214',c('#2a2f33'),3)+D('M230 250q4 -38 42 -38t42 38z',c('#c8553d'))+E(272,250,42,6,c('#8f3a29')),flame:()=>E(272,251,39,5,'#fff6da')+O(272,255,8,'#fffbe9')},
 {x:634,y:352,r:300,body:c=>B(629,366,10,34,c('#c99a3f'),4)+S_('M634 370V360',c('#c99a3f'),4)+D('M614 362l9 -32h22l9 32z',c('#f1e2bd')),flame:()=>D('M614 362l9 -32h22l9 32z','#ffe3a0')},
 {x:551,y:460,r:270,body:c=>E(551,517,15,4,c('#38424d'))+D('M545 516q-7 -15 2 -28h8q9 13 2 28z',c('#3f7d78'))+D('M531 490l10 -34h20l10 34z',c('#f1e2bd')),flame:()=>D('M531 490l10 -34h20l10 34z','#ffe3a0')+E(551,490,20,3.5,'#fff6da')},
 {x:790,y:380,r:240,body:c=>B(752,366,76,8,c('#c99a3f'),3),flame:()=>B(756,373,68,5,'#fff6da',2)},
 {x:916,y:268,r:320,body:c=>S_('M916 -900V220',c('#2a2f33'),3)+D('M874 256q4 -38 42 -38t42 38z',c('#e0a43a'))+E(916,256,42,6,c('#a9762a')),flame:()=>E(916,257,39,5,'#fff6da')+O(916,261,8,'#fffbe9')},
 {x:962,y:566,r:240,body:c=>B(944,534,36,56,c('#d9e6e0'),4,' opacity=".5"')+S_('M944 534v56M980 534v56M950 526q12 -22 24 0',c('#38424d'),3.4)+B(940,528,44,8,c('#38424d'),3)+B(940,588,44,9,c('#38424d'),3)+B(957,566,10,22,c('#f6eed9'),2),flame:()=>D('M962 540q10 13 0 25q-10 -11 0 -25z','#ffd57e')+D('M962 550q5 7 0 13q-5 -5 0 -13z','#fff6da')},
 {x:70,y:470,r:260,flame:()=>B(24,276,96,34,'#ffe3a0',2)+B(24,596,96,5,'#ffe3a0')}],
plates:[[330,238],[676,336],[564,424],[846,362],[974,244],[928,546]],
draw(c,m){const nt=night(m),coat=(x,f,w,h,o='')=>D(`M${x-9} 384q9 -8 18 0l${w/2-6} 16q5 26 7 ${h-30}q0 14 -8 14h${-w}q-8 0 -8 -14q2 ${-h+56} 7 ${-h+30}z`,c(f))+o,shoe=(x,y,f,d=1)=>D(`M${x} ${y}v-9q${4*d} -4 ${8*d} 0q${2*d} 4 ${9*d} 4.5q${5*d} 1 ${5*d} 4.5z`,c(f))+B(d>0?x-1:x-23,y-1,24,2.6,c('#23292e'),1);let s='';
 s+=B(-900,-900,2800,1500,c('#86a58c'));for(let i=-20;i<44;i++)s+=B(i*36+8,-900,12,1390,c('#92b098'),0,' opacity=".6"');
 s+=B(-900,508,2800,92,c('#5a7c68'))+B(-900,503,2800,6,c('#eadfc0'))+B(-900,588,2800,12,c('#eadfc0'));for(let i=-14;i<27;i++)s+=B(8+i*70,520,56,56,c('#517060'),3);
 s+=B(-900,600,2800,420,c('#9f6640'));for(let i=0;i<9;i++)s+=S_(`M-900 ${622+i*i*3+i*18}H1900`,c('#744628'),1.6,' opacity=".6"');for(let i=0;i<46;i++)s+=S_(`M${(i*173)%2600-800} ${600+(i%5)*26}v20`,c('#744628'),1.3,' opacity=".5"');
 /* the door to the test */
 s+=B(14,268,116,332,c('#eadfc0'),3)+B(24,316,96,284,c('#4b6fa5'),2)+B(24,276,96,34,nt?'#1c4054':'#d8ebf0',2)+S_('M56 276v34M88 276v34',c('#eadfc0'),3)+B(36,332,72,96,c('#3f5f90'),3)+B(36,444,72,136,c('#3f5f90'),3)+O(110,462,5,c('#e6b450'))+B(8,598,128,7,c('#6b4630'),2);
 /* shelf above, with what nobody needs this week */
 s+=B(164,176,392,12,c('#8a5433'),2)+S_('M196 188v18l-18 0M524 188v18l18 0',c('#6b4630'),4)+B(182,122,92,54,c('#a9683f'),5)+B(190,122,8,54,c('#6b4630'))+B(256,122,8,54,c('#6b4630'))+S_('M216 122v-8h24v8',c('#6b4630'),4)+B(192,84,74,38,c('#4b6fa5'),5)+S_('M218 84v-7h22v7',c('#38558a'),4)+E(334,170,36,6,c('#5a3420'))+D('M310 170q0 -34 24 -34t24 34z',c('#6b4630'))+B(310,160,48,7,c('#c8553d'))+B(392,130,60,46,c('#efe4cd'),2)+B(388,122,68,12,c('#c8553d'),2)+books(c,470,176,70,46,12);
 /* the rail: six hooks, counted from 0 */
 s+=B(166,306,372,46,c('#7d4a2c'),4)+B(166,306,372,5,c('#a9683f'),2)+[0,1,2,3,4,5].map(i=>{const x=200+i*61;return O(x,328,13,c('#f6eed9'))+O(x,328,13,'none',` stroke="${c('#c99a3f')}" stroke-width="2.6"`)+T(x,334.5,18,i,c('#38424d'))+S_(`M${x} 350v18q0 9 8 9t8 -7`,c('#e0b24a'),4.5)}).join('');
 s+=coat(202,'#c8553d',50,122,S_('M202 390v104',c('#8f3a29'),2)+[412,436,460].map(y=>O(208,y,2.8,c('#f1d9a8'))).join('')+D('M192 384l10 16l10 -16z',c('#8f3a29'))+B(182,452,14,3.5,c('#8f3a29'),1))
  +S_('M263 378v96',c('#5a3420'),4)+D('M263 384l-13 84h26z',c('#e0a43a'))+S_('M263 386v80M257 390l-3 76M269 390l3 76',c('#a9762a'),1.6)+S_('M263 474v10q0 8 -8 8',c('#5a3420'),4)
  +coat(324,'#4b6fa5',56,138,D('M313 384l11 60l11 -60z',c('#f1e2bd'))+S_('M324 442v68',c('#c6d0d2'),4)+S_('M324 442v68',c('#38424d'),4,' stroke-dasharray="1.5 5"')+S_('M313 386l11 56M335 386l-11 56',c('#c6d0d2'),2.4,' stroke-dasharray="1.5 3.5"')+B(320,440,8,12,c('#e0b24a'),2)+S_('M324 452v9',c('#e0b24a'),2.4))
  +S_('M385 372q-10 40 -7 96M385 372q11 34 8 82',c('#b8415a'),11)+S_('M379 412l10 1M377 432l10 1M388 408l10 -1M388 430l10 -1',c('#f6eed9'),3)+S_('M374 470v9M379 471v9M389 457v9M394 457v9',c('#b8415a'),2.4)
  +D('M505 392q-22 4 -26 22v52q0 8 8 8h36q8 0 8 -8v-52q-4 -18 -26 -22z',c('#7a4b6b'))+S_('M498 392q0 -14 7 -14t7 14',c('#5c3650'),4)+B(488,432,34,28,c('#6a405d'),4)+B(500,429,10,8,c('#e0b24a'),2);
 /* a coat's shadow keeps the free hook readable: hook 4 stays empty */
 s+=G(446,425,1,-7,B(-17,-15,34,25,c('#fbf3df'),2)+T(0,1,11,'free',c('#8f3a29'))+O(0,-12,2,c('#c8553d')));
 /* the rack: rows of pairs */
 s+=B(166,517,402,8,c('#a9683f'),2)+B(170,525,394,92,c('#6b4025'))+[0,1].map(r=>[0,1,2,3,4,5].map(i=>{const x=176+i*65,y=530+r*43,f=['#c8553d','#e0a43a','#3f7d78','#f1e2bd','#4b6fa5','#b8415a','#8fae6b','#38424d','#c8553d','#d9a86c','#7a4b6b','#3f7d78'][(i+r*7)%12];return B(x,y,57,37,c('#4a2b19'),2)+(r===1&&i===3?'':shoe(x+5,y+35,f)+shoe(x+30,y+35,f))}).join('')).join('')+B(170,617,10,16,c('#5a3420'))+B(554,617,10,16,c('#5a3420'));
 /* one dog, two leads */
 const F=c('#c98a4b'),F2=c('#a86c34');s+=B(588,404,24,18,c('#7d4a2c'),3)+B(660,404,24,18,c('#7d4a2c'),3)+S_('M600 416v10M672 416v10',c('#e0b24a'),4)+S_('M600 426Q592 520 628 566',c('#c8553d'),4)+S_('M672 426Q684 520 644 566',c('#3f7d78'),4)+G(600,440,1,0,B(-19,-10,38,20,c('#fbf3df'),3)+T(0,5,13,'mine',c('#8f3a29')))+G(672,440,1,0,B(-23,-10,46,20,c('#fbf3df'),3)+T(0,5,13,'yours',c('#2c5b57')));
 s+=E(636,668,62,8,c('#5a3420'),' opacity=".35"')+S_('M676 652q30 -2 26 -30',F,11)+D('M604 664q-8 -62 16 -98h32q26 36 18 98z',F)+D('M622 664q-4 -50 6 -80h16q10 30 6 80z',c('#f1e2bd'))+S_('M622 610v50M650 610v50',F2,2)+E(618,665,16,7,F)+E(654,665,16,7,F)+E(636,534,31,28,F)+D('M608 520q-20 4 -17 34q1 14 9 14q10 -12 14 -38zM664 520q20 4 17 34q-1 14 -9 14q-10 -12 -14 -38z',F2)+D('M629 508q7 -4 14 0l2 34h-18z',c('#f1e2bd'))+E(636,549,16,12,c('#f1e2bd'))+E(636,542,6.5,4.5,c('#23292e'))+O(623,531,3.6,c('#23292e'))+O(649,531,3.6,c('#23292e'))+O(624.2,529.8,1.2,c('#ffffff'))+O(650.2,529.8,1.2,c('#ffffff'))+S_('M636 547v5M636 552q-5 5 -10 2M636 552q5 5 10 2',c('#23292e'),1.8)+D('M632 556h8v7q-4 5 -8 0z',c('#d9808a'))+S_('M616 566q20 12 40 0',c('#38424d'),6)+O(636,573,4.5,c('#e0b24a'));
 /* three things under glass: a tuple */
 s+=B(722,500,136,114,c('#7d4a2c'),4)+B(730,512,58,92,c('#8f5836'),3)+B(792,512,58,92,c('#8f5836'),3)+O(782,558,3,c('#e0b24a'))+O(798,558,3,c('#e0b24a'))+B(716,494,148,9,c('#a9683f'),3)+B(736,374,108,120,c('#dcebe6'),2,' opacity=".22"')+S_('M736 494V374H844V494',c('#c99a3f'),4)+S_('M748 482V392q2 -8 10 -8',c('#ffffff'),3,' opacity=".55"');
 s+=D('M752 488q0 -5 6 -6l2 -12q-14 -4 -14 -26h32q0 22 -14 26l2 12q6 1 6 6z',c('#e0b24a'))+S_('M746 450q-8 2 -4 12M778 450q8 2 4 12',c('#e0b24a'),2.6)+O(800,446,16,c('#4b6fa5'))+S_('M790 440q8 -6 14 0t6 10',c('#8fae6b'),6)+S_('M800 464v18M786 446a16 16 0 0 0 28 10',c('#c99a3f'),2.4)+E(800,486,12,4,c('#6b4630'))+D('M832 488q-14 -2 -12 -20q3 -14 12 -16q6 12 6 36z',c('#e8a6a0'))+S_('M822 470l12 -8M821 477l15 -8M823 484l14 -7',c('#b8736f'),1.5)+B(758,506,64,17,c('#e0b24a'),3)+T(790,518.5,11,'( , , )',c('#38424d'));
 /* height marks: the largest, the smallest */
 s+=B(884,318,34,282,c('#efe0b8'),2)+Array.from({length:14},(_,i)=>S_(`M884 ${584-i*19}h${i%2?8:14}`,c('#8a5433'),1.8)).join('')+S_('M918 356h16M918 446h16M918 402h16M918 492h16',c('#8a5433'),2)+G(948,356,1,0,D('M-14 -10h36v20h-36l-8 -10z',c('#c8553d'))+T(5,5,12.5,'max',c('#f6eed9')))+G(948,492,1,0,D('M-14 -10h36v20h-36l-8 -10z',c('#3f7d78'))+T(5,5,12.5,'min',c('#f6eed9')));
 /* bench, basket, mat */
 s+=B(884,596,132,12,c('#a9683f'),3)+B(894,608,9,50,c('#6b4630'))+D('M906 654l5 -34h40l5 34z',c('#c08a55'))+S_('M909 632h44M907 643h48',c('#8a5433'),1.8)+O(922,618,9,c('#b8415a'))+O(938,617,9,c('#e0a43a'));
 s+=E(410,684,190,24,c('#3f7d78'))+E(410,682,164,18,c('#d9a86c'))+E(410,681,140,13,c('#356b66'));
 return s}});

/* Unit 6, dictionaries. The porter's board: look up the name, take the key. One key is out. */
ROOM(6,{w:187,lamps:[pend(94,11,.75,'#8fae6b')],draw(c,m){const nm=['Asha','Ravi','Meera','Kabir','Zoya','Arjun','Nila','Dev'];return shell(c,187,{wall:'#7d6a93',low:'#5f4f78',pat:'d',tint:'#a493b8'})
 +B(34,15,120,47,c('#6b4630'),2)+B(37,18,114,41,c('#8a5a3c'),1)+N(8,i=>{const x=51+(i%4)*28.5,y=22.5+Math.floor(i/4)*20.5;return B(x-11.5,y-3,23,6.6,c('#f6eed9'),.8)+T(x,y+2.2,5.6,nm[i],c('#38424d'))+(i===5?S_(`M${x} ${y+5.5}v1.6`,c('#c6d0d2'),1.2):O(x,y+7.6,2.5,'none',` stroke="${c('#f0c04c')}" stroke-width="1.5"`)+S_(`M${x} ${y+10}v4.6m0 -.8h2.3m-2.3 -2h1.7`,c('#f0c04c'),1.5))})
 +D('M10 70H177L181 76H6z',c('#c08a55'))+B(9,76,169,20,c('#8a5433'),1)+N(6,i=>B(14+i*27.5,79,23,14,c('#7a4829'),1))+B(90,81.5,8,9,c('#c08a55'),.8)
 +D('M28 70q0 -8.5 8.5 -8.5T45 70z',c('#f0c04c'))+O(36.5,60.6,1.5,c('#f0c04c'))+B(26,69,21,2,c('#38424d'),.8)+D('M112 71l3 -9h30l3 9z',c('#f6eed9'))+S_('M130 62v9M117.5 65.5h9M117 68h9.5M133.5 65.5h9M133.5 68h9.5',c('#9a8f7a'),.8)+S_('M145 64l8 -9',c('#c8553d'),1.4)
 +G(66,68.5,1,8,O(0,-4,3,'none',` stroke="${c('#f0c04c')}" stroke-width="1.8"`)+S_('M2.6 -3.5h9m-2 0v2.6m-2.6 -2.6v2',c('#f0c04c'),1.8))+plant(c,171,70,.72)+B(4,28,22,34,c('#a9683f'),1)+N(6,i=>B(6+(i%2)*10,30.5+Math.floor(i/2)*10.5,8.5,8.5,c('#5e3822'),.4)+(i%4?B(7+(i%2)*10,33+Math.floor(i/2)*10.5,6.5,6,c(['#f4ecd8','#e0a43a','#bcd6d0'][i%3]),.3):''))}});

/* Unit 7, comprehensions and sorting. Everything rolls in; only red apples get through the gate, and they line up by size. */
ROOM(7,{w:187,lamps:[pend(94,13,.8,'#f4ecd8')],draw(c,m){const ap=(x,y,r,f)=>O(x-r*.35,y-r,r*.78,c(f))+O(x+r*.35,y-r,r*.78,c(f))+E(x,y-r*.8,r,r*.8,c(f))+S_(`M${x} ${y-r*1.7}q0 -${n1(r*.5)} ${n1(r*.4)} -${n1(r*.6)}`,c('#5a3420'),1)+O(x-r*.45,y-r*1.2,r*.2,c('#ffffff'),' opacity=".5"');
 return shell(c,187,{wall:'#d6ab66',low:'#b3813f',tint:'#e1bb7c'})+pane(c,m,12,12,32,28)+B(142,14,34,24,c('#6b4630'),1)+B(144,16,30,20,c('#f6eed9'))+N(4,i=>B(147.5+i*6.3,33-i*4,4.6,i*4+1,c(['#4b6fa5','#3f7d78','#e0a43a','#c8553d'][i]),.4))
 +B(4,68,179,6,c('#4a5863'),3)+N(12,i=>O(10+i*15.2,71,2,c('#aebbbd')))+B(18,74,4,22,c('#38424d'))+B(92,74,4,22,c('#38424d'))+B(165,74,4,22,c('#38424d'))
 +ap(14,68,6,'#c8413a')+D('M30.5 68q-5.5 0 -5.5 -5.5q0 -3.5 2.8 -6q.7 -4 2.7 -4t2.7 4q2.8 2.5 2.8 6q0 5.5 -5.5 5.5z',c('#d8c04a'))+ap(45,68,5,'#7fae4c')+ap(58,68,7,'#c8413a')
 +B(70,30,5,38,c('#38424d'),1)+B(98,30,5,38,c('#38424d'),1)+B(66,22,41,20,c('#3f7d78'),3)+O(86.5,32,8,c('#f6eed9'))+ap(86.5,36.8,4.6,'#c8413a')+S_('M75 45v6M81 45v6M87 45v6M93 45v6M98 45v6',c('#e0a43a'),3)
 +ap(112,68,3.4,'#c8413a')+ap(124,68,4.6,'#c8413a')+ap(138.5,68,5.9,'#c8413a')+ap(155,68,7.2,'#c8413a')+ap(173.5,68,8.6,'#c8413a')
 +S_('M66 74q-10 4 -14 9',c('#4a5863'),3)+D('M28 82h34l-3 15H31z',c('#c08a55'))+S_('M29 87h32M30 92h30',c('#8a5433'),1.1)+ap(38,82.5,4.6,'#7fae4c')+ap(50,82.5,5,'#d8c04a')+B(112,80,40,16,c('#a9683f'),1)+T(132,90.5,7,'red',c('#f6eed9'))}});

/* Unit 8, errors and debugging. The leak is caught while the cause is looked for: a beetle, large under the glass. */
ROOM(8,{w:150,lamps:[pend(84,10,.75,'#e0a43a')],draw(c,m){return shell(c,150,{wall:'#6f9c9b',low:'#527c7e',floor:'#a59a88',pat:'t',tint:'#8db4b2'})
 +S_('M-10 18H24V40',c('#b9bfb8'),5.5)+S_('M-10 16.5H22.5',c('#e4e8e2'),1.2)+B(20,13,9,10,c('#c8553d'),1.5)+S_('M30 18h5M32.5 14.5v7',c('#c8553d'),1.8)+B(20,38,8,5,c('#8d9896'),1)+D('M24 49q3.4 5.5 0 7.6q-3.4 -2.1 0 -7.6',c('#a9d8ea'))+D('M24 63q2.6 4.2 0 6q-2.6 -1.8 0 -6',c('#a9d8ea'))
 +D('M11 76h26l-3.5 19h-19z',c('#8fa0a5'))+E(24,76,13,2.6,c('#a9d8ea'))+S_('M11 76q13 -15 26 0',c('#5e6d72'),1.2)
 +table(c,48,70,96,26,'#c08a55')+B(62,66.5,46,3.6,c('#f6eed9'),.8)+B(126,30,3,37,c('#4a5863'))+B(116,66,23,4,c('#38424d'),1.5)+S_('M127.5 32L108 40',c('#4a5863'),2.6)
 +O(87,45,20.5,c('#38424d'))+O(87,45,18,c('#dff0ee'))+G(87,46,1.15,-18,S_('M-6 -3l-6 -3M-6.5 1.5h-6.5M-6 6l-5 4M6 -3l6 -3M6.5 1.5h6.5M6 6l5 4M-2 -9q-2 -4 -5 -4M2 -9q2 -4 5 -4',c('#23292e'),1.2)+E(0,1.5,6.6,8.2,c('#c8413a'))+D('M-5 -5.5q5 -5.5 10 0q-5 2.6 -10 0z',c('#23292e'))+S_('M0 -4v13',c('#23292e'),1)+O(-3.2,0,1.3,c('#23292e'))+O(3.2,0,1.3,c('#23292e'))+O(-2.7,5,1.2,c('#23292e'))+O(2.7,5,1.2,c('#23292e')))+S_('M76 34q4 -6 11 -6.5',c('#ffffff'),1.7,' opacity=".8"')
 +E(70,65.5,2,1.3,c('#c8413a'))+O(71.8,65.5,.8,c('#23292e'))+B(54,55,7,12,c('#c8553d'),1)+S_('M56 55v-7M59 55l1.5 -8',c('#38424d'),1.3)+frame(c,112,8,26,17,'#f4ecd8','#c8553d')}});

/* Unit 9, modules. Bricks with studs: each made once, and everything is built by clicking them together. */
ROOM(9,{w:150,lamps:[pend(112,13,.75,'#c8553d')],draw(c,m){const bk=(x,y,n,f,h=11)=>N(n,i=>B(x+i*9+2,y-2.6,5,3,c(f),.8)+B(x+i*9+2,y-2.6,5,1,c('#ffffff'),.4,' opacity=".25"'))+B(x,y,n*9,h,c(f),.8)+B(x,y,n*9,1.6,c('#ffffff'),.6,' opacity=".22"')+B(x,y+h-1.4,n*9,1.4,c('#000000'),.6,' opacity=".16"');
 return shell(c,150,{wall:'#cdb78f',low:'#a98f66',pat:'d',tint:'#e2d1ac'})+B(8,14,62,3,c('#7d4a2c'))+B(10,3,17,11,c('#4b6fa5'),1)+T(18.5,10.8,5.6,'math',c('#f6eed9'))+B(29,3,18,11,c('#c8553d'),1)+T(38,10.8,5.6,'csv',c('#f6eed9'))+B(49,3,18,11,c('#3f7d78'),1)+T(58,10.8,5.6,'json',c('#f6eed9'))
 +bk(14,83,3,'#c8553d')+bk(41,83,3,'#4b6fa5')+bk(68,83,2,'#e0a43a')+bk(86,83,3,'#3f7d78')+bk(14,72,2,'#e0a43a')+bk(32,72,3,'#3f7d78')+bk(77,72,3,'#c8553d')+bk(104,72,1,'#e0a43a')+bk(14,61,3,'#4b6fa5')+bk(41,61,2,'#c8553d')+bk(86,61,3,'#4b6fa5')+bk(23,50,2,'#c8553d')+bk(95,50,2,'#e0a43a')
 +G(68,38,1,-9,bk(-13,0,3,'#e0a43a'))+S_('M59 53v5M77 51v7M68 53v8',c('#fff3d2'),1,' stroke-dasharray="1.5 2"')+S_('M130 94V30M141 94V30M130 40h11M130 52h11M130 64h11M130 76h11M130 87h11',c('#7d4a2c'),2)+bk(120,85.5,1,'#c8553d',8.5)}});

/* Unit 10, files. Everything the programs wrote down is kept here, and one drawer will not close any more. */
ROOM(10,{w:150,lamps:[pend(117,18,.8,'#8fae6b')],draw(c,m){const p=(x,y,r,s=1,l=3)=>G(x,y,s,r,B(-6,-8,12,15,c('#fbf3df'),.6)+N(l,i=>S_(`M-3.5 ${-4.5+i*3.4}h${[7,5,6][i]}`,c('#8b8f8c'),.8)));
 return shell(c,150,{wall:'#a7705f',low:'#875444',tint:'#b58070'})+B(10,20,32,75,c('#4f7f7a'),1.5)+B(46,20,32,75,c('#5d8f89'),1.5)+N(4,i=>B(12.5,23+i*18,27,15.5,c('#5f9690'),1)+B(20,26+i*18,12,4.6,c('#f6eed9'),.5)+B(22,34+i*18,8,1.8,c('#d9c7a0'),.6))+[0,2,3].map(i=>B(48.5,23+i*18,27,15.5,c('#6fa69f'),1)+B(56,26+i*18,12,4.6,c('#f6eed9'),.5)+B(58,34+i*18,8,1.8,c('#d9c7a0'),.6)).join('')
 +T(26,29.7,4,'2024',c('#5a6468'))+T(62,29.7,4,'2026',c('#5a6468'))+B(48.5,41,27,15.5,c('#23383a'))+p(56,41,-16)+p(64,38,7)+p(73,41,20)+p(79,46,38,.9)+D('M44 50h38l3 15H41z',c('#78b3ab'))+B(55,54,15,5,c('#f6eed9'),.6)+B(58,60.5,9,1.8,c('#d9c7a0'),.6)+p(95,30,-24,.95)+p(90,62,28,.9)+p(84,90,72,.95)+p(101,92,97,.9)
 +books(c,12,20,28,12,44)+plant(c,60,20,.75)+table(c,96,70,48,26)+B(107,62,22,8,c('#38424d'),1)+D('M109 62l2.5 -17h17l1 17z',c('#4a5863'))+D('M111.5 60l2 -13h13.5l.8 13z',m[0]==='n'?c('#bfe0dc'):c('#eaf4f2'))+T(120,55.5,5,'.csv',c('#2f4a57'))+S_('M134 70v-7M137 70v-9M140 70v-6',c('#e0a43a'),1.4)+B(132,64,10,6,c('#c8553d'),1)}});

/* Unit 11, environments. Each lives in a glass house of its own, with its own weather. What one needs would harm the other. */
ROOM(11,{w:150,lamps:[pend(75,9,.7,'#f4ecd8')],draw(c,m){const dome=(x,s)=>D(`M${x} 66V38q20 -28 40 0V66z`,c('#d9ebe4'),' opacity=".3"')+s+S_(`M${x} 66V38q20 -28 40 0V66`,c('#eef6ee'),1.4)+S_(`M${x+5} 54V41q4 -6 8 -9`,c('#ffffff'),1.5,' opacity=".75"')+O(x+20,22.3,2.2,c('#c99a3f'))+B(x-2,65,44,4,c('#7d4a2c'),1);
 return shell(c,150,{wall:'#6e8f7a',low:'#4f7060',floor:'#a9683f',tint:'#7d9f8a'})+B(3,69,144,3.5,c('#a9683f'),1)+B(10,72,3.5,24,c('#6b4630'))+B(136,72,3.5,24,c('#6b4630'))
 +dome(6,B(7,58,38,8,c('#e3c078'),1)+B(23,40,7,20,c('#4f8f5a'),3.5)+B(15,46,10,3.6,c('#4f8f5a'),1.8)+B(15,41,3.6,8,c('#4f8f5a'),1.8)+B(28,50,9,3.6,c('#4f8f5a'),1.8)+B(34,44,3.6,9,c('#4f8f5a'),1.8)+O(26.5,39,1.9,c('#d95d7a'))+O(36,33,3.2,c('#f0c04c')))
 +dome(55,B(56,59,38,7,c('#6b4630'),1)+plant(c,75,67,1.05)+N(5,i=>S_(`M${64+i*5.5} ${33+(i%2)*4}l-1 3`,c('#bfe3ef'),1.1)))
 +dome(104,B(105,60,38,6,c('#8fae6b'),1)+S_('M112 58q12 5 24 0q4 -5 -4 -7q-10 -1.5 -16 -1q-6 -2 -2 -6q8 -3 15 -1.5q4 1 2 -4.5q-1.5 -4 -6 -4',c('#4b6fa5'),5)+S_('M112 58q12 5 24 0q4 -5 -4 -7q-10 -1.5 -16 -1q-6 -2 -2 -6q8 -3 15 -1.5',c('#f0c04c'),1.4,' stroke-dasharray="1.5 4"')+E(122,33.5,4.6,3.3,c('#4b6fa5'))+O(120.5,32.6,.9,c('#ffffff'))+S_('M117.5 34.5l-3.5 .8m0 0l-1.3 -1m1.3 1l-1.1 1.2',c('#c8413a'),.7))
 +N(3,i=>B(18+i*49,73.5,16,5,c('#f6eed9'),.8)+S_(`M${21+i*49} 76h10`,c('#5a6468'),1))+D('M52 96l2 -13h15l2 13z',c('#c8704a'))+D('M84 96v-12h14l9 -6v4.5l-7 6.5v7z',c('#4b6fa5'))+S_('M86 84q0 -6 7 -6t6 6',c('#4b6fa5'),1.8)}});

/* Unit 12, data from outside the program. The post arrives by air: the program asks, and a letter comes in at the window. */
ROOM(12,{w:150,lamps:[pend(116,13,.75,'#e0a43a')],draw(c,m){const nt=night(m);return shell(c,150,{wall:'#4f6f93',low:'#3a5677',pat:'d',tint:'#7492b4'})
 +B(8,10,64,54,c('#efe4cd'),1)+B(11,13,58,48,nt?'#16364a':'#cfe6ee')+(nt?O(57,23,4.5,'#dfe9e4')+N(5,i=>O(18+i*9,18+(i*7)%12,.6,'#cfe0e6')):O(58,24,5,'#fff6cf'))+D('M11 61V48q14 -7 28 -2t30 -3V61z',nt?'#102a38':'#a9cbb8')+B(5,62,70,4,c('#f6ecd6'),1)+D('M8 10l-7 5v48l7 1z',c('#d9cbb0'))+D('M72 10l8 5v48l-8 1z',c('#d9cbb0'))
 +D('M30 60q-3 -13 9 -17q2 -8 9 -8q6 0 7 6l3.5 2l-4 1.5q1 11 -8 15.5z',c('#b9c6d2'))+D('M30 60l-10 2q1 -8 14 -15q6 -2 9 2q-2 9 -13 11z',c('#8fa3b5'))+D('M43.5 44q4 4 10.5 1l-.5 5q-5 3 -10 -1z',c('#5f9a83'))+O(49.5,39.5,1.3,c('#23292e'))+O(49.9,39.2,.4,c('#ffffff'))+S_('M40 60v3M45 60v3',c('#c8704a'),1.4)
 +G(65,48,1,10,B(-8,-5.5,16,11,c('#fbf3df'),.8)+S_('M-8 -5l8 6l8 -6',c('#a08c62'),.9)+O(0,1.2,2,c('#c8413a')))
 +table(c,84,70,60,26)+B(92,48,42,22,c('#a9683f'),4)+B(96,52,18,14,c('#e3cf9f'),1.5)+N(4,i=>S_(`M98 ${54.5+i*3}h14`,c('#7d4a2c'),.9))+O(124,56.5,5,c('#f6eed9'))+S_('M124 56.5l2.6 -2.8',c('#c8413a'),1)+O(120,65,1.5,c('#e0a43a'))+O(128,65,1.5,c('#c8553d'))+S_('M126 48L137 27',c('#c6d0d2'),1.2)+O(137,26.5,1.5,c('#c8413a'))
 +N(3,i=>S_(`M${141+i*4} ${21-i*2.5}q${3+i} 5 0 ${10+i*4}`,c('#f3e2b4'),1.1,' opacity=".8"'))+B(86,22,20,20,c('#fbf3df'),1)+B(86,22,20,6,c('#c8553d'),1)+T(96,38.5,9,'23',c('#38424d'))+D('M22 95V80h24v15h-3.5V84h-17v11z',c('#7d4a2c'))+B(24,75,18,5,c('#c08a55'),.6)+S_('M24 75.5l9 3l9 -3',c('#8a5433'),.8)}});

/* Unit 13, classes. One plan of a mug on the wall, and a shelf full of mugs made from it: same shape, each with its own colour. */
ROOM(13,{w:250,lamps:[pend(124,14,.9,'#f4ecd8')],draw(c,m){const ln=c('#eaf2f6'),F=['#e0a43a','#3f7d78','#f4ecd8','#c8553d','#7a4b6b','#8fae6b','#4b6fa5','#e8a6a0'],dec=(x,y,i)=>i%4===0?S_(`M${x-5} ${y-6}h10`,c('#f6eed9'),1.5):i%4===1?O(x-2.5,y-7,1.2,c('#f6eed9'))+O(x+2.5,y-4.5,1.2,c('#f6eed9')):i%4===2?S_(`M${x-4} ${y-4}q2 -4 4 0t4 0`,c('#c8553d'),1.2):'';
 return shell(c,250,{wall:'#b86f5c',low:'#97523f',tint:'#c57f6c'})+B(12,9,86,50,c('#6b4630'),1.5)+B(14.5,11.5,81,45,c('#3b639b'),.5)+N(7,i=>S_(`M${24.5+i*10} 11.5v45`,ln,.35,' opacity=".35"'))+N(4,i=>S_(`M14.5 ${20+i*9}h81`,ln,.35,' opacity=".35"'))
 +S_('M40 21h26v19q0 7 -7 7H47q-7 0 -7 -7zM66 26q10 0 10 7t-10 7M40 21q13 4.5 26 0',ln,1.7)+S_('M33 21v26M31.5 21h3M31.5 47h3M40 52h26M40 50.5v3M66 50.5v3',ln,.9)+T(28,36,5.6,'h',ln)+T(84,20,5.8,'Mug',ln)+S_('M80 40h9M80 43.5h9M80 47h6',ln,.9)
 +[33,60].map((y,j)=>B(148,y,92,3,c('#6b4630'),.6)+N(4,i=>mug(c,160+i*22,y,1.25,F[(i+j*4)%8],dec(160+i*22,y,i+j)))).join('')+B(152,36,2.5,4,c('#6b4630'))+B(234,36,2.5,4,c('#6b4630'))
 +D('M106 74q-4 -4 -1.5 -9h29q2.5 5 -1.5 9z',c('#b9784f'))+mug(c,118.5,66,1.15,'#c98f6a')+B(102,73,34,3.5,c('#8d9896'),1.5)+B(116,76,5,17,c('#4a5863'))+B(105,92.5,27,3,c('#38424d'),1)
 +table(c,14,76,76,20)+B(22,68,20,8,c('#c98f6a'),2)+S_('M50 76v-11M54 76v-13M58 76v-10',c('#e0a43a'),1.5)+B(47,68,14,8,c('#8fa0a5'),1)+mug(c,76,76,1,'#c98f6a')+B(160,78,66,18,c('#a9683f'),1)+D('M172 96V88q0 -6 7 -6h28q7 0 7 6v8z',c('#38302c'))+D('M180 96q-2 -8 5 -10q1 4 4 4q0 -5 5 -7q1 5 4 5q2 6 0 8z',c('#ff9d4d'))}});

/* Unit 14, inheritance. Every cat of the family is its own cat, and every one has grandmother's white ear. */
ROOM(14,{w:250,lamps:[pend(206,20,.95,'#d9a441')],draw(c,m){const cat=(x,y,s,f,o={})=>G(x,y,s,0,(o.tail===0?'':S_('M13 -4q12 0 10 -12q-1 -6 -6 -5',c(f),4.5))+D('M-13 0q-1 -20 8 -25h10q9 5 8 25z',c(f))+(o.st?S_('M-9 -11h5M-9.5 -7h5M9 -11h-5M9.5 -7h-5',c(o.st),1.5):'')+D('M-10.5 -31L-10 -44L-2 -37.5z',c(f))+D('M10.5 -31L10 -44L2 -37.5z',c(f))+D('M10.2 -37L10 -44L5 -40z',c('#ffffff'))+E(0,-29.5,11.5,9.5,c(f))+(o.st?S_('M0 -38v4M-3.5 -37v3M3.5 -37v3',c(o.st),1.2):'')+(o.sl?S_('M-7 -30q2 2 4 0M3 -30q2 2 4 0',c('#23292e'),1.2):O(-4.5,-30.5,1.7,c('#23292e'))+O(4.5,-30.5,1.7,c('#23292e')))+D('M-1.5 -27h3l-1.5 1.8z',c('#d9808a'))+S_('M0 -25.3q-1.5 1.8 -3.3 .8M0 -25.3q1.5 1.8 3.3 .8',c('#23292e'),.7)+E(-5,0,4,2.2,c(f))+E(5,0,4,2.2,c(f)));
 return shell(c,250,{wall:'#4f8078',low:'#3a655f',tint:'#5d9087'})+B(100,4,50,46,c('#d9a441'),3)+B(103.5,7.5,43,39,c('#efe0bd'),2)+G(125,53,.92,0,`<clipPath id="gm"><rect x="-23" y="-49" width="46" height="42"/></clipPath><g clip-path="url(#gm)">${cat(0,-2,1,'#5a5560',{tail:0})}</g>`)+B(114,47,22,5,c('#d9a441'),1)
 +B(22,14,26,22,c('#6b4630'),1)+B(24,16,22,18,c('#bcd6d0'))+N(3,i=>O(30+i*5,27-(i%2)*4,2.2,c('#c8553d'))+S_(`M${30+i*5} ${29-(i%2)*4}v5`,c('#3f7a52'),1))+S_('M125 52v5M125 57H56v5M125 57H185v5M125 57v4',c('#d9a441'),1.1,' stroke-dasharray="2 2.5"')
 +B(38,62,154,20,c('#9d3850'),6)+B(30,66,20,29,c('#b8415a'),6)+B(180,66,20,29,c('#b8415a'),6)+B(48,79,134,13,c('#c9536b'),4)+B(38,94,4.5,5,c('#5a3420'))+B(188,94,4.5,5,c('#5a3420'))
 +cat(74,81,.93,'#d98a45',{st:'#a85a24'})+cat(108,81,.7,'#e9e0cf',{sl:1})+cat(136,81,.7,'#6b7f93',{st:'#46586a'})+cat(163,81,.62,'#a8744f')+S_('M196 98q-9 2 -14 -2',c('#e0a43a'),1.2)+O(200,97,5,c('#e0a43a'))+S_('M196 95q4 2 8 0M197 99q3 -4 6 -4',c('#b57f25'),.9)
 +table(c,212,74,30,22)+B(218,66,18,8,c('#4b6fa5'),.6)+B(220,61,15,5,c('#e0a43a'),.6)+plant(c,14,95,1.35)}});

/* Unit 15, dataclasses. One stamp prints the empty form; each sheet is filled in differently, and none has to be drawn by hand. */
ROOM(15,{w:250,lamps:[pend(128,12,.8,'#c8553d')],draw(c,m){const F=['#e0a43a','#3f7d78','#c8553d','#4b6fa5','#7a4b6b','#8fae6b'],form=(x,y,i,s=1)=>G(x,y,s,0,B(0,0,26,30,c('#fbf3df'),1)+B(0,0,26,5.5,c('#4b6fa5'),1)+N(3,k=>S_(`M3 ${11+k*6.5}h5`,c('#8b8f8c'),1.3))+(i<0?N(3,k=>S_(`M10 ${12.2+k*6.5}h13`,c('#c9bfa6'),.7,' stroke-dasharray="1 1.5"')):N(3,k=>S_(`M11 ${11+k*6.5}h${[11,7,9,6,10,8][(i+k*2)%6]}`,c(F[(i+k)%6]),2.2))));
 return shell(c,250,{wall:'#93a9b5',low:'#6f8895',pat:'d',tint:'#b4c5ce'})+S_('M8 12Q70 19 118 11',c('#6b4630'),.9)+N(4,i=>form(14+i*26.5,17+[0,1.5,1.5,0][i],i,.86)+B(24+i*26.5,13.5+[0,1.5,1.5,0][i],2.6,6,c('#c8553d'),.6))+S_('M138 11Q190 19 242 12',c('#6b4630'),.9)+N(4,i=>form(142+i*25,17+[0,1.5,1.5,0][i],i+2,.86)+B(151+i*25,13.5+[0,1.5,1.5,0][i],2.6,6,c('#c8553d'),.6))
 +table(c,38,72,176,24,'#b97a4b')+B(56,68.5,34,3.6,c('#fbf3df'),.6)+B(58,65.5,34,3.4,c('#efe4cd'),.6)+B(57,62.5,34,3.2,c('#fbf3df'),.6)
 +G(101,40.5,1,0,form(8,1,-1,1))+B(105,71,34,1.8,c('#fbf3df'),.3)+G(150,51,1,14,B(-3.6,-14,7.2,14,c('#7d4a2c'),2)+O(0,-15.5,5.6,c('#a9683f'))+B(-14,0,28,8,c('#8a5433'),1.5)+B(-14,7.5,28,3,c('#4b6fa5'),.6))+S_('M160 40q5 2 6 7M137 35q-4 3 -4 8',c('#fff3d2'),1.2)
 +B(178,65,26,7,c('#38424d'),1.5)+B(180.5,62.5,21,4,c('#4b6fa5'),1)+D('M14 95V74h16v21zM222 95V74h18v21z',c('#6f8f86'))+B(16.5,77,11,6,c('#f6eed9'),.6)+B(225,77,12,6,c('#f6eed9'),.6)+B(16.5,86,11,6,c('#f6eed9'),.6)+B(225,86,12,6,c('#f6eed9'),.6)}});

/* Unit 16, iterators and generators. A turn of the knob gives one ball, never all of them; the rest wait inside until they are asked for. */
ROOM(16,{w:300,lamps:[pend(178,11,.8,'#f4ecd8')],draw(c,m){const F=['#c8413a','#e0a43a','#3f7d78','#4b6fa5','#f4ecd8','#7a4b6b'];seed=41;const balls=N(34,i=>{const a=rr(0,6.3),r=Math.sqrt(rnd())*17;return O(56+Math.cos(a)*r,41+Math.abs(Math.sin(a))*r*.92-(i>24?6:0),4,c(F[i%6]))}),ball=(x,y,i)=>O(x,y,4,c(F[i%6]))+O(x-1.2,y-1.4,1,c('#ffffff'),' opacity=".6"');
 return shell(c,300,{wall:'#c9925a',low:'#a87140',tint:'#d5a26c'})+B(48,8,16,6,c('#c8413a'),2)+O(56,35,23,c('#e8f3f0'),' opacity=".55"')+balls+O(56,35,23,'none',` stroke="${c('#eef6ee')}" stroke-width="1.6"`)+S_('M40 27q4 -8 12 -10',c('#ffffff'),2,' opacity=".7"')+D('M38 55h36l5 33H33z',c('#c8413a'))+B(30,88,52,7,c('#a03228'),1.5)+O(56,68,6.5,c('#e8dcc0'))+B(49.5,66.5,13,3,c('#8d9896'),1.2)+B(50,78,13,8,c('#38302c'),1)
 +S_('M66 83Q82 82 92 73',c('#8a5433'),3.4)+S_('M92 30H214q13 0 13 9.5T214 49H112q-13 0 -13 9.5T112 68H222',c('#8a5433'),3.6)+S_('M92 28.5H214',c('#c08a55'),1)+[[120,24.5,0],[214,44,1],[150,62.5,2]].map(a=>ball(...a)).join('')+S_('M104 24.5h8M200 44h-1M136 62.5h7',c('#fff3d2'),1.3)
 +S_('M100 30v65M170 49v46M206 68v27',c('#6b4630'),2)+D('M224 74h24l-3 21h-18z',c('#4b6fa5'))+E(236,74,12,2.6,c('#38558a'))+ball(232,72.5,3)+ball(240,72.5,4)+ball(236.5,70,1)+S_('M225 69q3 0 4 2',c('#fff3d2'),1.2)
 +B(252,16,38,30,c('#6b4630'),1.5)+B(254.5,18.5,33,25,c('#2e4a45'),.6)+T(271,34,9,'next',c('#f0dfae'))+plant(c,274,95,1.5)+pane(c,m,8,14,16,40)}});

/* Unit 17, closures and decorators. A box in a box in a box, and a coat over a coat: what is inside stays the same. */
ROOM(17,{w:300,lamps:[pend(150,12,.85,'#e0a43a')],draw(c,m){const doll=(x,y,s,f,g)=>G(x,y,s,0,D('M0 -46q10 0 10 10q0 5 -3 8q9 5 9 16q0 12 -8 12H-8q-8 0 -8 -12q0 -11 9 -16q-3 -3 -3 -8q0 -10 10 -10z',c(f))+O(0,-35.5,6.5,c('#f6dcc0'))+D('M-6.5 -37q6.5 -7 13 0q-2 -6 -6.5 -6t-6.5 6z',c('#5a3420'))+O(-2.3,-35,.9,c('#23292e'))+O(2.3,-35,.9,c('#23292e'))+S_('M-1.8 -32.3q1.8 1.3 3.6 0',c('#c8413a'),.9)+E(0,-13,7.5,8,c(g))+S_('M-3 -13h6M0 -16v6',c('#f6eed9'),1.4));
 return shell(c,300,{wall:'#8a5f78',low:'#6c455d',tint:'#987088'})+B(12,71,112,4,c('#a9683f'),1)+B(18,75,4,21,c('#7d4a2c'))+B(114,75,4,21,c('#7d4a2c'))+doll(32,71,1.08,'#c8413a','#e0a43a')+doll(63,71,.82,'#3f7d78','#c8553d')+doll(87,71,.6,'#e0a43a','#3f7d78')+doll(105,71,.42,'#4b6fa5','#c8553d')
 +frame(c,24,8,30,15,'#e3cf9f','#7a4b6b')
 +S_('M160 95V30M150 96h20',c('#5a3420'),2.8)+O(160,24,5.5,c('#f6dcc0'))+D('M137 40q8 -10 23 -10t23 10l5 44h-56z',c('#4b6fa5'))+D('M160 31l-13 4l7 47h12l7 -47z',c('#e0a43a'))+D('M160 32l-7 3l4 44h6l4 -44z',c('#c8553d'))+D('M160 33l-3 2l1.5 38h3l1.5 -38z',c('#f6eed9'))+D('M152 20h16l-2 -6h-12z',c('#38424d'))+B(148,19,24,2.4,c('#38424d'),1)+N(3,i=>O(179-i*.2,50+i*9,1.2,c('#f0c04c')))
 +B(214,48,72,48,c('#a9683f'),1.5)+B(218,52,64,44,c('#6b4025'))+B(224,58,52,38,c('#3f7d78'),1.5)+B(228,62,44,34,c('#29524f'))+B(233,68,34,28,c('#e0a43a'),1.5)+B(236.5,71.5,27,24.5,c('#a5741d'))+B(241,78,18,18,c('#c8413a'),1.5)+S_('M250 78v18M241 86h18',c('#f6eed9'),1.8)+S_('M250 78q-6 -7 -6 -2t6 2q6 -7 6 -2t-6 2',c('#f6eed9'),1.3)
 +D('M214 48l-9 -13h70l11 13z',c('#c08a55'))+B(200,12,3,24,c('#6b4630'))}});

/* Unit 18, types and style. The tailor marks every piece before sewing: what it is, and where it belongs. */
ROOM(18,{w:150,lamps:[pend(100,12,.75,'#e0a43a')],draw(c,m){const pc=(d,f,x,y,t)=>D(d,c(f))+S_(d,c('#ffffff'),.9,' stroke-dasharray="2.2 2" opacity=".85" transform="translate(0 0)"')+B(x-8.5,y-5,17,7,c('#fbf3df'),1)+T(x,y+.7,6,t,c('#38424d'));
 return shell(c,150,{wall:'#b7a5c0',low:'#8f7a9c',tint:'#c5b5cd'})+B(56,17,88,2.6,c('#6b4630'),1)+N(3,i=>S_(`M${68+i*30} 19v5M${78+i*30} 19v5`,c('#38424d'),1))
 +pc('M62 24h22l3 9l-5 3v17H64V36l-5 -3z','#c8553d',73,44,'str')+pc('M94 24h20v29h-7l-3 -17l-3 17h-7z','#3f7d78',104,34,'int')+pc('M124 24h16l3 29h-22z','#e0a43a',132,44,'list')
 +D('M16 44q1 -11 12 -11t12 11l3.5 8q-3 8 -3 18H15.5q0 -10 -3 -18z',c('#e8d3b8'))+B(25,25,6,9,c('#7d4a2c'),1)+O(28,24,3.4,c('#a9683f'))+B(26.6,70,3,23,c('#6b4630'))+S_('M17 95l11 -6l11 6',c('#6b4630'),2.4)+S_('M20 37q8 7 16 0M28 41v26M16 55q12 5 24 0',c('#b0906c'),.8,' stroke-dasharray="1.5 1.5"')+S_('M21 35q-10 10 -4 34M35 35q9 8 5 22',c('#f0c04c'),2.2)
 +table(c,56,70,88,26)+D('M100 69v-4.5h11v-8H95V51h29v18z',c('#38424d'))+O(126,59,4.5,c('#aebbbd'))+S_('M97.5 56.5v11',c('#c6d0d2'),1.2)+D('M60 70q10 -8 34 -2v2z',c('#4b6fa5'))+S_('M64 67.6q10 -4 28 .8',c('#f6eed9'),.8,' stroke-dasharray="1.8 1.5"')+G(76,82,.8,70,S_('M-3 -14L3 4M3 -14L-3 4',c('#c6d0d2'),2)+O(-4.5,7.5,3.3,'none',` stroke="${c('#c8553d')}" stroke-width="2.2"`)+O(4.5,7.5,3.3,'none',` stroke="${c('#c8553d')}" stroke-width="2.2"`))+S_('M76 74v3',c('#38424d'),1)}});

/* Unit 19, tests. Two bridges, one weight. A test is only worth something if it can fail: the second bridge did. */
ROOM(19,{w:150,lamps:[pend(64,11,.75,'#e0a43a')],draw(c,m){const wt=(x,y,s=1,r=0)=>G(x,y,s,r,D('M-9 0l2.5 -14h13l2.5 14z',c('#38424d'))+S_('M-3 -14.5q0 -4 3 -4t3 4',c('#38424d'),1.8)+T(0,-3.5,6.6,'9',c('#f6eed9')));
 return shell(c,150,{wall:'#7fa39a',low:'#5c8279',pat:'t',tint:'#9dbcb4'})+B(100,5,42,38,c('#6b4630'),1.5)+B(102.5,7.5,37,33,c('#2e4a45'),.6)+N(4,i=>(i===2?S_(`M107 ${12+i*7.6}l4.5 4.5m0 -4.5l-4.5 4.5`,c('#ff9b86'),1.5):S_(`M106.5 ${14.5+i*7.6}l2 2.2l3.8 -4.6`,c('#a8dd96'),1.6))+S_(`M117 ${14.5+i*7.6}h${[17,13,16,11][i]}`,c('#dfe8dc'),1.3))
 +B(4,69,142,4,c('#efe4cd'),1)+B(8,73,134,23,c('#d3c096'),1)+N(4,i=>B(12+i*32.5,77,28.5,16,c('#e3d3ae'),1)+B(22+i*32.5,84,9,2,c('#6b4630'),1))
 +B(10,50,9,19,c('#c8704a'),.8)+B(53,50,9,19,c('#c8704a'),.8)+S_('M10 48.5H62',c('#c08a55'),3)+S_('M19 60Q36 42 53 60',c('#c08a55'),2.2)+S_('M27 53V49M36 51V49M45 53V49',c('#8a5433'),1.3)+wt(36,47)
 +B(74,53,8,16,c('#c8704a'),.8)+B(116,53,8,16,c('#c8704a'),.8)+S_('M74 51.5H88L96 65',c('#c08a55'),2.8)+S_('M124 51.5H112L106 66',c('#c08a55'),2.8)+wt(101,69,.95,14)
 +D('M134 69l5 -11v-6h4v6l5 11z',c('#dfeeea'))+D('M136.5 64h9l2.5 5h-14z',c('#4b6fa5'))}});

/* Unit 20, patterns, logs and commands. In a wall full of signs every match is ringed, and the printer writes down all that happens. */
ROOM(20,{w:150,lamps:[pend(75,5,.6,'#c8553d')],draw(c,m){let g='';for(let i=0;i<27;i++){const r=Math.floor(i/9),x=19+(i%9)*14,y=26+r*12.5,ch='k7ax42mbq93fe51tdz8hw36pcn0'[i];g+=T(x,y,10,ch,c(/\d/.test(ch)?'#ffd98f':'#9db4c0'))}
 return shell(c,150,{wall:'#556d7c',low:'#3e5463',pat:'b'})+B(8,12,134,45,c('#22313b'),2.5)+g+[[4,0,2],[0,1,2],[4,1,2],[3,2,2]].map(([k,r,l])=>B(12.5+k*14,17+r*12.5,l*14-1,12,'none',6,` stroke="${c('#ff8e6e')}" stroke-width="1.7"`)).join('')
 +table(c,14,72,122,24)+B(24,60,44,12,c('#d5dcd8'),2)+B(30,56,32,5,c('#aeb9b8'),1)+O(62,66,1.5,c('#8fd07c'))+D('M33 61h26v13q0 6 5 9t14 5q12 1 12 6h-24q-20 -2 -27 -9q-6 -5 -6 -14z',c('#fbf3df'))+N(4,i=>S_(`M37 ${65+i*4}h${[17,12,18,14][i]}`,c(i===2?'#c8413a':'#8b8f8c'),1.1))+S_('M47 83q8 7 20 8M58 82q10 6 20 7',c('#a7a293'),1)
 +B(90,64,38,8,c('#38424d'),1.5)+D('M92 64l2 -7h30l2 7z',c('#4a5863'))+N(6,i=>B(96+i*4.7,59,3.2,2,c('#d9e2e2'),.4))+N(3,i=>B(104+i*7,65.7,5,3,c(['#8fd07c','#e0a43a','#c8553d'][i]),.8))}});

/* Unit 21, beyond your own program. The window is open, the telescope is out, and the suitcase is packed. */
ROOM(21,{w:150,lamps:[pend(26,20,.8,'#f4ecd8')],draw(c,m){const nt=night(m),st=[[74,38],[86,26],[99,33],[111,22],[123,34],[117,47]];return shell(c,150,{wall:'#3f5a78',low:'#2f4560',pat:'d',tint:'#5f7c9c'})
 +D('M56 70V34q39 -42 78 0V70z',c('#efe4cd'))+D('M59.5 68V35q35.5 -37 71 0V68z',nt?'#123247':'#cfe6ee')+(nt?S_('M'+st.map(p=>p.join(' ')).join('L'),'#9fc0cc',.7,' opacity=".8"')+st.map(([x,y],i)=>O(x,y,i%2?1.5:1.9,'#fdf3cf')).join('')+N(9,i=>O(64+i*7.5,45+(i*13)%17,.6,'#cfe0e6')):O(106,32,8,'#fff3c4')+S_('M72 40q6 -5 11 0q6 -5 11 0',c('#ffffff'),2))+D('M59.5 68V58q18 -8 35 0t36 -3V68z',nt?'#0e2636':'#a9cbb8')+B(51,68,88,4,c('#f6ecd6'),1)
 +S_('M94 96l12 -30l12 30M106 66v28',c('#a9683f'),2.6)+G(106,63,1,-28,B(-22,-5,28,10,c('#d9a441'),1.5)+B(5,-6.5,18,13,c('#c8553d'),1.5)+B(22,-7.5,4,15,c('#f0c04c'),1)+B(-29,-3,8,6,c('#38424d'),1)+B(-8,-5,3,10,c('#a9762a')))
 +B(12,74,38,21,c('#a9683f'),3)+S_('M25 74v-4q0 -2 2 -2h8q2 0 2 2v4',c('#6b4630'),2)+B(19,74,3.5,21,c('#7d4a2c'))+B(40,74,3.5,21,c('#7d4a2c'))+G(31,85,1,-8,B(-6,-4,12,8,c('#c8413a'),1)+S_('M-3 0h6',c('#f6eed9'),1.2))+G(26.5,90,1,6,B(-3.5,-2.5,7,5,c('#4b6fa5'),.6))
 +B(8,34,34,24,c('#6b4630'),1)+B(10,36,30,20,c('#a9cbd0'))+D('M13 42q5 -4 10 -1t5 5t-7 3t-8 -7zM30 41q5 -1 7 3t-4 7t-6 -4t3 -6z',c('#8fae6b'))+S_('M17 46Q25 38 34 47',c('#c8413a'),1.1,' stroke-dasharray="1.5 1.5"')}});

/* The house: 6 floors (one for each stage), 21 rooms, a stair for each exam. th = 'night' or 'day'; st.unit(n) = one number 0…1, or one for each lamp; st.exam(i).
   With only = i just floor i is drawn (its rooms and stair): the lit strips that are faded in over the dark house. */
const FLOORS=[[1,2,3],[4,5,6,7],[8,9,10,11,12],[13,14,15],[16,17],[18,19,20,21]],FH=104,SL=22,PLACE={};
FLOORS.forEach((f,i)=>{const x0=i>=4?150:0,wid=(750-x0)/f.length;f.forEach((n,j)=>{PLACE[n]={x:x0+j*wid,y:-(i+1)*(FH+SL)+SL,w:wid}})});
const floorTop=i=>-(i+1)*(FH+SL)+SL;
function roomIn(n,th,v,w){const R=ROOMS[n],id='rc'+(++ids);return`<clipPath id="${id}"><rect width="${n1(w)}" height="${FH}"/></clipPath><g clip-path="url(#${id})">${R.w===1000?`<svg width="${n1(w)}" height="104" viewBox="${R.view||'0 284 1000 416'}" preserveAspectRatio="xMidYMax slice">${scene(n,th,v)}</svg>`:`<g transform="translate(${n1((w-R.w)/2)} 0)">${scene(n,th,v)}</g>`}</g>`}
function house(th,st,only){const nt=th!=='day',c=pal(nt?'nd':'ds'),cream=nt?'#2c4a59':'#e9ebe3',cream2=nt?'#203a48':'#cfd8d6',wallC=nt?'#1a323f':'#dfe4de',edge=nt?'#3d6071':'#ffffff',top=floorTop,tx=759,tw=86;let s='';
 const stair=(i)=>{const y=top(i),v=st.exam(i),id='st'+(++ids),fl=C=>B(tx+8,y,tw-16,FH,C('#d8b98a'))+N(8,k=>B(tx+8+k*(tw-16)/8,y+FH-(k+1)*FH/8.6,(tw-16)/8+.4,(k+1)*FH/8.6,C(k%2?'#a9693f':'#b8764a')))+S_(`M${tx+12} ${y+FH-40}L${tx+tw-12} ${y+FH-40-78}`,C('#5a3420'),2)+B(tx+18,y+14,14,20,nt?'#1c4054':'#cfe6ee',7);
  return`<clipPath id="${id}"><rect x="${tx+8}" y="${y}" width="${tw-16}" height="${FH}"/></clipPath><g clip-path="url(#${id})">${fl(c)}${v?`<mask id="${id}m" maskUnits="userSpaceOnUse" x="${tx}" y="${y}" width="${tw}" height="${FH}"><circle cx="${tx+43}" cy="${y+26}" r="96" fill="url(#hole)"/></mask><g mask="url(#${id}m)">${fl(pal(nt?'nl':'dl'))}</g>${nt?O(tx+52,y+22,24,'url(#halo)'):''}${O(tx+52,y+22,3.5,'#fff6da')}`:''}</g>`};
 const room=n=>{const p=PLACE[n];return`<g class="room" data-u="${n}" transform="translate(${n1(p.x)} ${p.y})">${roomIn(n,th,st.unit(n),p.w)}${B(p.w-2.5,0,5,FH,wallC)}</g>`};
 if(only!=null)return FLOORS[only].map(room).join('')+stair(only);
 s+=B(-9,top(3)-SL,768,-top(3)+SL,wallC)+B(141,top(5)-SL,618,top(3)-top(5),wallC)+D(`M${tx} 0V${top(5)-62}q0 -30 43 -30t43 30V0z`,cream2)+B(tx+tw-5,top(5)-62,5,-top(5)+62,edge,0,' opacity=".3"');
 FLOORS.forEach((f,i)=>s+=stair(i));for(let n=1;n<=21;n++)s+=room(n);
 FLOORS.forEach((f,i)=>{const y=top(i),x=i>=4?133:-17,w=i>=4?634:784;s+=B(x,y-SL,w,SL,cream)+B(x,y-SL,w,2.4,edge,0,' opacity=".6"')+B(x,y-2,w,4,nt?'#0c1b25':'#a9b9bd',0,' opacity=".55"')+`<text class="stname" data-stage="${i}" x="${x+22}" y="${y-6.2}">${i+1}<tspan dx="8">${st.title?st.title(i):''}</tspan></text>`});
 s+=B(-9,top(3)-SL,9,-top(3)+SL,cream2)+B(141,top(5)-SL,9,2*(FH+SL),cream2)+B(750,top(5)-SL,9,-top(5)+SL,cream2);
 const ty=top(3)-SL,ry=top(5)-SL;
 s+=S_(`M-10 ${ty-26}H134`,edge,2.4)+N(13,k=>S_(`M${-8+k*12} ${ty-26}V${ty}`,cream,1.6))+plant(c,18,ty,1.7)+plant(c,46,ty,1.2,1)+D(`M78 ${ty}l4 -20h26l4 20M80 ${ty-20}l-6 -20`,'none',` stroke="${edge}" stroke-width="2.4" stroke-linecap="round"`)+B(116,ty-14,14,14,c('#c8704a'),1)+plant(c,123,ty-10,.9);
 s+=B(141,ry-12,618,12,cream)+B(141,ry-12,618,2.2,edge,0,' opacity=".6"')+B(196,ry-54,64,34,cream2,5)+B(196,ry-54,64,5,edge,2,' opacity=".5"')+[204,226,246].map(x=>B(x,ry-22,4,12,cream2)).join('')+S_(`M640 ${ry-12}v-52M628 ${ry-58}h24M631 ${ry-50}h18M634 ${ry-42}h12`,edge,1.8)+plant(c,330,ry-11,1.5)+plant(c,366,ry-11,1.1,1)+plant(c,560,ry-11,1.3);
 return s+B(-26,0,890,12,cream2)+B(-26,0,890,2.4,edge,0,' opacity=".5"')}

export { ROOMS, scene, house, roomIn, pal, LIGHTDEFS, PLACE, FLOORS, FH, SL, floorTop, rnd, rr, O, B, D, S_, N, n1 };
export const resetSeed = (n) => { seed = n; };

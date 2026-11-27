'use strict';
const $ = id => document.getElementById(id);
const icons = {
  wave:'M2 12h4l3-7 4 14 3-10 2 3h4',chart:'M3 3v18h18M6 15l5-5 4 2 5-6',
  rise:'M3 20 21 4',fall:'M3 4 21 20',curve:'M3 5Q12 32 21 5',sine:'M2 12c4-13 6-13 10 0s6 13 10 0',cross:'m4 4 16 16M4 20 20 4',
  settings:'M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-6 2v4',
  help:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM9 9a3 3 0 1 1 4 3c-1 1-1 1-1 2m0 3h.01',
  moon:'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z',
  sun:'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0-14v2m0 16v2m10-10h-2M4 12H2m17-7-2 2M7 17l-2 2M5 5l2 2m10 10 2 2',
  pointer:'m4 3 6 18 3-8 8-3L4 3Z',speaker:'M3 9h4l5-4v14l-5-4H3V9Zm13-1a6 6 0 0 1 0 8m2-10a9 9 0 0 1 0 12',
  play:'M8 4l12 8-12 8Z',pause:'M9 5v14m6-14v14',restart:'M4 10a8 8 0 1 1 1 7M4 4v6h6',
  voice:'M3 10v4m4-7v10m5-14v18m5-14v10m4-7v4',close:'m6 6 12 12M6 18 18 6'
};
function icon(name) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[name]+'"/></svg>';
}
document.querySelectorAll('[data-icon]').forEach(node => node.innerHTML = icon(node.dataset.icon));
const roots = [
  {x:0, kinds:['crossing','origin']},
];
const tau = Math.PI*2;
const graphs = [
  {name:'Rising Linear',eq:'y = x',category:'Linear function',icon:'rise',domain:3,range:[-3,3],fn:x=>x,features:roots,description:'A straight line rises from left to right. The pitch rises with it.'},
  {name:'Falling Linear',eq:'y = −x',category:'Linear function',icon:'fall',domain:3,range:[-3,3],fn:x=>-x,features:roots,description:'A straight line falls from left to right. The pitch falls with it.'},
  {name:'Parabola',eq:'y = x²',category:'Quadratic function',icon:'curve',domain:2,range:[0,4],fn:x=>x*x,features:[{x:0,kinds:['origin','minimum']}],description:'A U-shaped curve falls to its lowest point and rises again. Listen for high, low, then high pitch.'},
  {name:'Sine Wave',eq:'y = sin(x)',category:'Trigonometric function',icon:'sine',domain:tau,range:[-1,1],fn:Math.sin,features:[-4,-3,-2,-1,0,1,2,3,4].map(i=>({x:i*Math.PI/2,kinds:i===0?['crossing','origin']:i%2===0?['crossing']:Math.sin(i*Math.PI/2)>0?['maximum']:['minimum']})),description:'A repeating wave oscillates above and below the x-axis. The pitch rises and falls in cycles.'},
  {name:'Intersecting Lines',eq:'y = x, y = −x',category:'System of linear equations',icon:'cross',domain:3,range:[-3,3],fn:x=>x,second:x=>-x,features:[{x:0,kinds:['crossing','origin','intersection']}],description:'Two straight lines meet at the origin. Hear a pure rising tone and a warmer falling tone.'}
];
const defaults = {theme:'system',voice:false,announce:false,contrast:false,large:false,motion:matchMedia('(prefers-reduced-motion: reduce)').matches,haptic:false,volume:'24',speed:'1'};
function load(key) { try {return JSON.parse(localStorage.getItem(key));} catch {return null;} }
function save(key,value) { try {localStorage.setItem(key,JSON.stringify(value));} catch {} }
const prefs = {...defaults,...load('touchgraph-preferences')};
const systemDark = matchMedia('(prefers-color-scheme: dark)');
const canSpeak = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
const canVibrate = typeof navigator.vibrate === 'function';
const prefNodes = [...document.querySelectorAll('[data-pref]')];
const fmt = n => (Math.abs(n)<.005?0:n).toFixed(2);
const clamp = (n,min=0,max=1) => Math.max(min,Math.min(max,n));
let active = graphs[0], mode = 'both', position = 0, playing = false, pointer = null;
let frame = 0, previousTime = null, lastAnnouncement = -Infinity, timer = 0, demoTimer = 0, ticket = 0;
let plot, audio, spokenTimer = 0;
const canvas = $('waveform');
const pen = canvas.getContext('2d');
function setupAudio() {
  if (audio) return audio;
  const Constructor = window.AudioContext || window.webkitAudioContext;
  if (!Constructor) throw Error('Audio is unavailable in this browser.');
  const context = new Constructor();
  const master = context.createGain();
  const analyser = context.createAnalyser();
  analyser.fftSize = 2048;
  master.gain.value = Number(prefs.volume)/100*.32;
  master.connect(analyser).connect(context.destination);
  const voices = ['pure','warm'].map(type=>{
    const oscillator = context.createOscillator();
    if(type==='warm') oscillator.setPeriodicWave(context.createPeriodicWave(new Float32Array([0,0,0]),new Float32Array([0,1,.28])));
    const gain = context.createGain();
    gain.gain.value = 0;
    oscillator.connect(gain).connect(master);
    oscillator.start();
    return {oscillator,gain};
  });
  audio = {context,master,analyser,voices,cues:new Set(),samples:new Float32Array(analyser.fftSize)};
  return audio;
}
async function unlock() {
  try {
    const {context} = setupAudio();
    if(context.state!=='running') await context.resume();
    return true;
  } catch {
    status('Audio unavailable');
    return false;
  }
}
function smooth(param,value,time=.015) {
  const now = audio.context.currentTime;
  if(param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now);
  else param.cancelScheduledValues(now);
  param.setTargetAtTime(value,now,time);
}
function silence() {
  if(!audio) return;
  audio.voices.forEach(({gain})=>smooth(gain.gain,0,.012));
}
function cancelCues() {
  if(!audio) return;
  for(const cue of audio.cues) {
    smooth(cue.gain.gain,0,.006);
    try {cue.oscillator.stop(audio.context.currentTime+.032);} catch {}
  }
}
function tone(i,hz,level) {
  const voice = audio.voices[i];
  smooth(voice.oscillator.frequency,hz,.009);
  smooth(voice.gain.gain,level);
}
function cue(hz,offset=0,duration=.11,level=.27) {
  if(!audio || audio.context.state!=='running') return;
  const oscillator = audio.context.createOscillator(), gain = audio.context.createGain();
  const start = audio.context.currentTime+offset;
  oscillator.frequency.value = hz;
  gain.gain.setValueAtTime(0,start);
  gain.gain.linearRampToValueAtTime(level,start+.012);
  gain.gain.exponentialRampToValueAtTime(.001,start+duration);
  oscillator.connect(gain).connect(audio.master);
  const entry = {oscillator,gain};
  audio.cues.add(entry);
  oscillator.onended=()=>{oscillator.disconnect();gain.disconnect();audio.cues.delete(entry);};
  oscillator.start(start);
  oscillator.stop(start+duration+.01);
  wake();
}
const sounds = {
  crossing:[[385,0,.04,.30]],origin:[[620,0,.12]],
  intersection:[[580,0,.1],[835,.125,.13]],maximum:[[730,0,.15],[980,.06,.19]],minimum:[[620,0,.14],[430,.08,.17]]
};
function xAt(p) {return (2*p-1)*active.domain;}
function frequency(y) {return 200+clamp((y-active.range[0])/(active.range[1]-active.range[0]))*1000;}
function points(p=position) {
  const x=xAt(p), result=[];
  if(mode!=='fall' || !active.second) result.push({x,y:active.fn(x),i:0});
  if(active.second && mode!=='rise') result.push({x,y:active.second(x),i:1});
  return result.map(point=>({...point,hz:frequency(point.y)}));
}
function soundPoint() {
  if(!audio || audio.context.state!=='running') return;
  const selected = points();
  for(let i=0;i<2;i++){
    const point=selected.find(item=>item.i===i);
    if(point) tone(i,point.hz,selected.length===2?.32:.54);
    else smooth(audio.voices[i].gain.gain,0);
  }
  wake();
}
function describePoint() {
  const current = points();
  const [first,second] = current;
  if(second) return 'X '+fmt(first.x)+'. Rising Y '+fmt(first.y)+', '+Math.round(first.hz)+' hertz. Falling Y '+fmt(second.y)+', '+Math.round(second.hz)+' hertz.';
  return 'X '+fmt(first.x)+', Y '+fmt(first.y)+', '+Math.round(first.hz)+' hertz.';
}
function say(text) {
  if(!canSpeak) return;
  speechSynthesis.cancel();
  speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}
function announce(text,{force=false,read=false,voice=true}={}) {
  const speaking = canSpeak && (read || (prefs.voice && voice));
  if((force || prefs.announce) && !speaking) {
    const region = $('announcement');
    region.replaceChildren(document.createTextNode(text));
  }
  if(speaking) say(text);
}
function seekValue() {
  $('seek').setAttribute('aria-valuetext',describePoint());
}
function update(next,sounding=false,feedback=false) {
  const old = xAt(position);
  position=clamp(next);
  renderPoint();
  if(sounding) soundPoint();
  const x=xAt(position);
  if(feedback && old!==x) {
    for(const feature of active.features) {
      if((old<feature.x && x>=feature.x)||(old>feature.x && x<=feature.x)) {
        let delay=0;
        for(const kind of feature.kinds) {
          for(const [hz,offset,length,level] of sounds[kind]) cue(hz,delay+offset,length,level);
          delay+=kind==='crossing'?.055:kind==='origin'?.135:.23;
        }
        if(prefs.haptic && canVibrate && !document.hidden) navigator.vibrate(feature.kinds.includes('intersection')?[30,45,35]:18);
        announce(feature.kinds.map(kind=>kind==='crossing'?'X-axis crossing':kind).join(', ')+'. '+describePoint());
        lastAnnouncement=performance.now();
      }
    }
  }
}
function status(value) {if($('state').textContent!==value) $('state').textContent=value;}
function playButton() {
  $('play').firstElementChild.innerHTML=icon(playing?'pause':'play');
  $('play').lastElementChild.textContent=playing?'Pause':'Play';
}
function stop(label='Ready') {
  ticket++;
  playing=false;
  previousTime=null;
  pointer=null;
  clearTimeout(timer);
  clearTimeout(spokenTimer);
  clearTimeout(demoTimer);
  $('demo').lastElementChild.textContent='Play sound demo';
  $('demo').firstElementChild.innerHTML=icon('play');
  if(canSpeak) speechSynthesis.cancel();
  if(prefs.haptic && canVibrate) navigator.vibrate(0);
  silence();
  cancelCues();
  seekValue();
  playButton();
  status(label);
  wake();
}
function completed() {
  playing=false;
  previousTime=null;
  silence();
  seekValue();
  playButton();
  status('Finished');
  if(performance.now()-lastAnnouncement>350) announce('End of graph. '+describePoint());
}
async function play() {
  stop();
  const attempt=ticket;
  if(!await unlock() || ticket!==attempt) return;
  if(position>=1) update(0);
  playing=true;
  lastAnnouncement=performance.now();
  soundPoint();
  playButton();
  status('Playing');
  announce('Playing '+active.name+'. '+describePoint(),{voice:false});
  wake();
}
function togglePlay() {if(playing) stop('Paused');else play();}
function waveform() {
  const width=Math.round(canvas.clientWidth*devicePixelRatio),height=Math.round(canvas.clientHeight*devicePixelRatio);
  if(!width||!height) return;
  if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
  pen.clearRect(0,0,width,height);
  if(audio) audio.analyser.getFloatTimeDomainData(audio.samples);
  const motion=prefs.motion;
  const samples=audio?.samples;
  const range=Math.min(samples?.length??1,Math.round((audio?.context.sampleRate??48000)*.021));
  pen.beginPath();
  for(let i=0;i<=width;i++){
    const sample=!motion && samples?samples[samples.length-range+Math.min(range-1,Math.floor(i/width*range))]:0;
    const y=height/2-clamp(sample*3.2,-.47,.47)*height;
    if(i===0) pen.moveTo(i,y);else pen.lineTo(i,y);
  }
  pen.strokeStyle=getComputedStyle(document.documentElement).getPropertyValue('--accent');
  pen.lineWidth=1.5*devicePixelRatio;
  pen.stroke();
  if(motion&&samples){
    const peak=samples.reduce((max,n)=>Math.max(max,Math.abs(n)),0);
    pen.fillStyle=pen.strokeStyle;
    pen.fillRect(0,height/2-2,clamp(peak*4)*width,4);
  }
}
function wake() {if(!frame) frame=requestAnimationFrame(tick);}
function tick(now) {
  frame=0;
  if(playing) {
    const elapsed=previousTime===null?0:now-previousTime;
    previousTime=now;
    update(position+elapsed*Number(prefs.speed)/6400,true,true);
    if(position>=1) completed();
    else if(now-lastAnnouncement>2200) {
      lastAnnouncement=now;
      announce(describePoint());
    }
  }
  waveform();
  if(playing || pointer!==null || demoTimer || (audio && (audio.cues.size || audio.samples.some(n=>Math.abs(n)>.0003)))) wake();
}
function svg(tag,attrs,parent=$('graph')) {
  const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
  parent.append(node);
  return node;
}
function draw() {
  const {width,height}=$('plot').getBoundingClientRect();
  if(width<100 || height<100) return;
  const left=40,right=width-22,top=19,bottom=height-31;
  const px=x=>left+((x+active.domain)/(2*active.domain))*(right-left);
  const [low,high]=active.range;
  const py=y=>top+(high-y)/(high-low)*(bottom-top);
  $('graph').replaceChildren();
  $('graph').setAttribute('viewBox','0 0 '+width+' '+height);
  function line(x1,y1,x2,y2,kind){return svg('line',{x1,y1,x2,y2,class:kind});}
  function label(x,y,value,anchor='middle'){svg('text',{x,y,class:'tick','text-anchor':anchor}).textContent=value;}
  const isSine=active.icon==='sine';
  const count=isSine?4:active.domain;
  for(let i=-count;i<=count;i++){
    const x=px(i*active.domain/count);
    line(x,top,x,bottom,i===0?'axis':'grid');
    if(!isSine || width>450 || i%2===0) {
      const names=['−2π','−3π/2','−π','−π/2','0','π/2','π','3π/2','2π'];
      label(x,bottom+19,isSine?names[i+4]:String(i).replace('-','−'));
    }
  }
  const divisions=isSine?4:high-low;
  for(let i=0;i<=divisions;i++){
    const y=low+(high-low)*i/divisions;
    line(left,py(y),right,py(y),y===0?'axis':'grid');
    label(left-8,py(y)+4,String(y).replace('-','−'),'end');
  }
  label(px(0)+10,top-6,'y');
  label(right+13,py(0)+4,'x');
  const current=points();
  for(const {i} of current){
    const fn=i===0?active.fn:active.second;
    let d='';
    for(let n=0;n<=240;n++){
      const x=xAt(n/240);
      d+=(n===0?'M':'L')+px(x).toFixed(2)+' '+py(fn(x)).toFixed(2);
    }
    svg('path',{d,class:i===0?'curve':'curve alt'});
  }
  for(const {x} of active.features){
    const fn=mode==='fall'?active.second:active.fn;
    svg('circle',{cx:px(x),cy:py(fn(x)),r:4,class:'feature'});
  }
  const guide=line(left,top,left,bottom,'guide');
  const markers=current.map(({i})=>[
    svg('circle',{r:11,class:i===0?'halo':'halo alt'}),
    svg('circle',{r:5.6,class:i===0?'tracker':'tracker alt'})
  ]);
  plot={px,py,guide,markers,left,right};
  renderPoint();
  wake();
}
function renderPoint(){
  const current=points();
  $('seek').value=String(Math.round(position*1000));
  const [first,second]=current;
  $('coords').textContent=second?fmt(first.x)+' · '+fmt(first.y)+' / '+fmt(second.y):fmt(first.x)+', '+fmt(first.y);
  $('frequency').textContent=current.map(p=>Math.round(p.hz)).join(' / ')+' Hz';
  $('pitch-one').style.left=(first.hz-200)/10+'%';
  $('pitch-two').hidden=!second;
  if(second) $('pitch-two').style.left=(second.hz-200)/10+'%';
  if(!plot) return;
  const x=plot.px(first.x);
  plot.guide.setAttribute('x1',x);
  plot.guide.setAttribute('x2',x);
  plot.markers.forEach((pair,i)=>{
    if(!current[i]) return;
    pair.forEach(node=>{node.setAttribute('cx',x);node.setAttribute('cy',plot.py(current[i].y));});
  });
}
function selectGraph(index) {
  stop();
  active=graphs[index];
  mode='both';
  position=0;
  $('line-mode').value=mode;
  $('lines').hidden=!active.second;
  $('category').textContent=active.category;
  $('title').textContent=active.name;
  $('description').textContent=active.description;
  $('equation').textContent=active.eq;
  $('equation').setAttribute('aria-label',active.eq.replace('−','negative ').replace('x²','x squared'));
  [...$('graph-list').children].forEach((button,i)=>button.setAttribute('aria-current',i===index?'true':'false'));
  draw();
  seekValue();
}
graphs.forEach((graph,index)=>{
  const button=document.createElement('button');
  button.innerHTML='<span class="nav-icon" data-icon>'+icon(graph.icon)+'</span><span class="nav-copy">'+graph.name+'<small aria-hidden="true">'+graph.eq+'</small></span>';
  button.addEventListener('click',()=>{selectGraph(index);announce(active.name+'. '+active.description,{force:true,voice:false});});
  $('graph-list').append(button);
});
$('line-mode').addEventListener('change',event=>{
  stop();
  mode=event.target.value;
  draw();
  seekValue();
});
$('play').addEventListener('click',togglePlay);
$('restart').addEventListener('click',()=>{
  const resume=playing;
  stop();
  update(0);
  seekValue();
  if(resume) play();
});
function positionFromPointer(event) {
  if(!plot) return 0;
  return (event.clientX-$('plot').getBoundingClientRect().left-plot.left)/(plot.right-plot.left);
}
$('plot').addEventListener('pointerdown',async event=>{
  if(!event.isPrimary || event.button!==0) return;
  stop('Exploring');
  lastAnnouncement=performance.now();
  pointer=event.pointerId;
  $('plot').setPointerCapture(pointer);
  update(positionFromPointer(event));
  const attempt=ticket;
  if(await unlock() && ticket===attempt && pointer===event.pointerId) soundPoint();
});
$('plot').addEventListener('pointermove',event=>{
  if(pointer!==event.pointerId) return;
  update(positionFromPointer(event),true,true);
  const now=performance.now();
  if(now-lastAnnouncement>1600){lastAnnouncement=now;announce(describePoint());}
});
for(const type of ['pointerup','pointercancel','lostpointercapture']){
  $('plot').addEventListener(type,event=>{
    if(pointer!==event.pointerId) return;
    stop();
    if(type==='pointerup') announce(describePoint());
  });
}
async function previewPoint(next) {
  stop('Exploring');
  const attempt=ticket;
  const pending=unlock();
  update(next,audio?.context.state==='running',true);
  seekValue();
  if(await pending && attempt===ticket){
    soundPoint();
    timer=setTimeout(()=>{silence();status('Ready');},260);
  }
  if(attempt===ticket && performance.now()-lastAnnouncement>220 && (prefs.voice||prefs.announce)) {
    spokenTimer=setTimeout(()=>{lastAnnouncement=performance.now();announce(describePoint());},160);
  }
}
$('seek').addEventListener('input',event=>previewPoint(Number(event.target.value)/1000));
$('seek').addEventListener('focus',seekValue);
document.addEventListener('keydown',event=>{
  if(event.defaultPrevented || document.querySelector('dialog[open]') || event.ctrlKey || event.altKey || event.metaKey) return;
  const target=event.target;
  if(event.key==='Escape'){event.preventDefault();stop('Stopped');return;}
  const eligible=target===$('seek') || !target.closest('button, select, input, a, textarea, [contenteditable]');
  if(!eligible) return;
  const moves={ArrowLeft:position-.025,ArrowRight:position+.025,Home:0,End:1};
  if(Object.hasOwn(moves,event.key)){event.preventDefault();previewPoint(moves[event.key]);}
  if(event.code==='Space'){event.preventDefault();if(!event.repeat) togglePlay();}
});
$('read-point').addEventListener('click',()=>announce(describePoint(),{force:true,read:true}));
function appearance() {
  const dark=prefs.theme==='dark'||prefs.theme==='system'&&systemDark.matches;
  document.documentElement.dataset.theme=dark?'dark':'light';
  $('theme').setAttribute('aria-pressed',String(dark));
  $('theme').firstElementChild.innerHTML=icon(dark?'sun':'moon');
  document.querySelector('meta[name=theme-color]').content=dark?'#141522':'#eff1f8';
}
function applyPrefs() {
  appearance();
  const root=document.documentElement;
  for(const key of ['contrast','large','motion']) root.dataset[key]=String(prefs[key]);
  prefNodes.forEach(node=>{
    if(node.type==='checkbox') node.checked=Boolean(prefs[node.dataset.pref]);
    else node.value=prefs[node.dataset.pref];
  });
  $('narration').setAttribute('aria-pressed',String(prefs.voice));
  if(audio) smooth(audio.master.gain,Number(prefs.volume)/100*.32);
  wake();
}
function setPref(key,value) {
  prefs[key]=value;
  if(key==='voice' && !value && canSpeak) speechSynthesis.cancel();
  save('touchgraph-preferences',prefs);
  applyPrefs();
}
prefNodes.forEach(node=>node.addEventListener(node.type==='range'?'input':'change',()=>setPref(node.dataset.pref,node.type==='checkbox'?node.checked:node.value)));
$('theme').addEventListener('click',()=>setPref('theme',document.documentElement.dataset.theme==='dark'?'light':'dark'));
$('narration').addEventListener('click',()=>setPref('voice',!prefs.voice));
if(!canSpeak){
  prefs.voice=false;
  $('narration').disabled=true;
  $('narration').title='Voice narration unavailable';
  document.querySelector('[data-pref=voice]').disabled=true;
}
if(!canVibrate){
  prefs.haptic=false;
  document.querySelector('[data-pref=haptic]').disabled=true;
  $('haptic-note').textContent='Unavailable';
}
systemDark.addEventListener('change',()=>{appearance();wake();});
function openDialog(id) {stop();$(id).showModal();}
$('open-settings').addEventListener('click',()=>openDialog('settings'));
$('open-tutorial').addEventListener('click',()=>openDialog('tutorial'));
document.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>button.closest('dialog').close()));
$('tutorial').addEventListener('close',()=>{
  const first=!load('touchgraph-tutorial-seen');
  save('touchgraph-tutorial-seen',true);
  stop();
  if(first) $('seek').focus();
});
$('demo').addEventListener('click',async ()=>{
  if(demoTimer){stop();return;}
  stop();
  const attempt=ticket;
  if(!await unlock() || ticket!==attempt || !$('tutorial').open) return;
  $('demo').lastElementChild.textContent='Stop sound demo';
  $('demo').firstElementChild.innerHTML=icon('pause');
  cue(270,0,.4,.55);
  cue(420,.48,.4,.55);
  cue(700,.96,.4,.55);
  for(const [hz,interval,duration,level] of sounds.intersection) cue(hz,1.54+interval,duration,level);
  demoTimer=setTimeout(()=>stop(),1900);
});
document.addEventListener('visibilitychange',()=>{if(document.hidden) stop();});
window.addEventListener('pagehide',()=>stop());
new ResizeObserver(draw).observe($('plot'));
applyPrefs();
selectGraph(0);
if(!load('touchgraph-tutorial-seen')) openDialog('tutorial');

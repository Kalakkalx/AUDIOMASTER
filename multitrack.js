const $ = id => document.getElementById(id);
const media = $('media'), map = $('map'), rail = $('timeline');
const speakers=[['Left',0,.5],['Right',1,.5],['Front center',.5,0]];
const meters=speakers.slice(0,2).map(([name])=>{
  const row = document.createElement('div');
  row.textContent = name;
  const meter = document.createElement('meter');
  row.append(meter);
  $('levels').append(row);
  return meter;
});

const ctx=new AudioContext({sampleRate:48000});
const tracks=[], historyList=[];
let active, movie, time=0, start, offset, playing=false, sources=[], clipboard, selection, dragging, drawing;
const clamp=n=>Math.max(0,Math.min(1,n));
const duration=()=>Math.max(0,movie?media.duration||0:0,...tracks.map(t=>t.buffer.duration));
const stamp=t=>Math.floor(t/60)+':'+(t%60).toFixed(3).padStart(6,'0');
media.muted=true;
$('picker').multiple=true;
function at(keys,t,fallback){
  if(!keys.length)return fallback;
  let l=0,r=keys.length;
  while(l<r){
    const m=(l+r)>>1;
    if(keys[m].t<t)l=m+1;else r=m;
  }
  if(!l)return keys[0];
  if(l===keys.length)return keys[l-1];
  const a=keys[l-1],b=keys[l],f=(t-a.t)/(b.t-a.t);
  return {x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f};
}
function put(keys,p){
  const i=keys.findLastIndex(k=>k.t<=p.t);
  if(keys[i]?.t===p.t)keys[i]=p;
  else keys.splice(i+1,0,p);
}
function locationAt(track,t){
  const [,x,y]=speakers[track.channel];
  return at(track.path,t,{x,y});
}
function gains(track,t){
  const p=locationAt(track,t);
  const angle=Math.atan2(p.x-.5,.5-p.y);
  const pan=Math.sin(angle);
  const weights=[Math.sqrt((1-pan)/2),Math.sqrt((1+pan)/2)];
  const volume=spatialVolume(track,t,p);
  const norm=Math.hypot(...weights);
  return weights.map(w=>track.mute?0:w*volume/norm);
}
function spatialVolume(track,t,point){
  const radius=Math.hypot(point.x-.5,point.y-.5);
  const trackGain=at(track.keys,t,{x:track.volume}).x;
  return track.mute ? 0 : trackGain / (1+12*radius*radius);
}
function graph(context,n,from,rate,offline){
  const when=context.currentTime;
  for(const track of tracks){
    if(track.buffer.duration<=from)continue;
    const source=context.createBufferSource();
    source.buffer=track.buffer;
    source.playbackRate.value=rate;
    const panner=context.createPanner();
    panner.panningModel='HRTF';
    panner.rolloffFactor=0;
    const level=context.createGain();
    source.connect(panner).connect(level).connect(context.destination);
    function update(t,at,initial){
      const point=locationAt(track,t);
      const angle=Math.atan2(point.x-.5,.5-point.y);
      const volume=spatialVolume(track,t,point);
      for(const [param,value] of [[panner.positionX,Math.sin(angle)],[panner.positionZ,-Math.cos(angle)],[level.gain,volume]]){
        if(initial)param.setValueAtTime(value,at);
        else if(offline)param.linearRampToValueAtTime(value,at);
        else param.setTargetAtTime(value,at,.012);
      }
    }
    update(from,when,true);
    if(offline){
      for(let j=1;j<=Math.ceil(track.buffer.duration*60);j++)update(j/60,j/60,false);
    }else{
      sources.push(source);
      track.update=update;
    }
    source.start(when,from);
  }
  return when;
}
function stop(){
  playing=false;
  for(const s of sources)s.stop();
  sources=[];
  media.pause();
  $('play').textContent='▶ Play';
}
async function play(){
  if(!duration())return $('picker').click();
  await ctx.resume();
  stop();
  if(time>=duration())time=0;
  const rate=+$('speed').value;
  const n=Math.min(2,ctx.destination.maxChannelCount||2);
  ctx.destination.channelCount=n;
  $('monitor').textContent='Binaural stereo';
  offset=time;
  start=graph(ctx,n,time,rate,false);
  if(movie&&time<media.duration){
    media.currentTime=time;
    media.playbackRate=rate;
    media.play().catch(()=>{});
  }
  playing=true;
  $('play').textContent='Ⅱ Pause';
}
$('play').onclick=()=>playing?stop():play();
$('speed').onchange=()=>{if(playing)play()};
document.onkeydown=e=>{
  if(e.code==='Space'&&!e.repeat&&e.target.tagName!=='INPUT'){
    e.preventDefault(); $('play').click();
  }
};
function checkpoint(){
  if(!active)return;
  historyList.push({track:active,buffer:active.buffer,path:active.path.slice(),keys:active.keys.slice(),cuts:active.cuts.slice(),channel:active.channel,volume:active.volume});
  if(historyList.length>10)historyList.shift();
}
$('undo').onclick=()=>{
  if(!historyList.length)return;
  stop();
  const {track,...state}=historyList.pop();
  Object.assign(track,state);
  select(track);
};
function select(t){
  active=t;
  selection=null;
  $('tracks').replaceChildren();
  for(const item of tracks){
    const box=document.createElement('div');
    box.className='track'+(item===active?' active':'');
    box.innerHTML='<b draggable="true"></b><input type="range" min="0" max="150"><output></output> <button title="Mute">M</button><select></select>';
    const title=box.querySelector('b'),slider=box.querySelector('input'),menu=box.querySelector('select');
    title.textContent=item.name;
    title.onclick=()=>select(item);
    title.ondragstart=e=>e.dataTransfer.setData('text/plain',tracks.indexOf(item));
    item.slider=slider;
    item.readout=box.querySelector('output');
    slider.onpointerdown=()=>checkpointFor(item);
    slider.oninput=()=>{
      item.volume=+slider.value/100;
      if(item.keys.length)put(item.keys,{t:time,x:item.volume,y:0});
    };
    const mute=box.querySelector('button');
    mute.style.color=item.mute?'#fca':'white';
    mute.onclick=()=>{item.mute=!item.mute;select(item)};
    speakers.forEach(([name])=>menu.add(new Option(name)));
    menu.selectedIndex=item.channel;
    menu.onchange=()=>assign(item,menu.selectedIndex);
    $('tracks').append(box);
  }
  wave();
}
function checkpointFor(item){
  const old=active; active=item; checkpoint(); active=old;
}
function assign(item,i){
  checkpointFor(item);
  item.channel=i;
  item.path=[];
  select(item);
}
$('openFile').onclick=()=>$('picker').click();
$('picker').onchange=async e=>{
  const files=Array.from(e.target.files);
  e.target.value='';
  $('openFile').disabled=true;
  for(const file of files){
    const video=file.type.startsWith('video');
    if(video&&movie||!video&&tracks.filter(t=>!t.video).length>=5){
      alert('One video and five audio files maximum');continue;
    }
    stop();
    if(video){
      movie=file;
      media.src=URL.createObjectURL(file);
      media.onloadedmetadata=wave;
    }
    try{
      const decoded=await ctx.decodeAudioData(await file.arrayBuffer());
      const buffer=ctx.createBuffer(1,decoded.length,48000);
      const out=buffer.getChannelData(0);
      for(let c=0;c<decoded.numberOfChannels;c++){
        const samples=decoded.getChannelData(c);
        for(let i=0;i<out.length;i++)out[i]+=samples[i]/decoded.numberOfChannels;
      }
      const item={name:file.name,video,buffer,path:[],keys:[],cuts:[],channel:2,volume:1};
      tracks.push(item); select(item);
    }catch{alert('Could not decode audio from '+file.name)}
  }
  $('openFile').disabled=false;
};
function coords(e){
  const r=map.getBoundingClientRect();
  return {x:clamp((e.clientX-r.left)/r.width),y:clamp((e.clientY-r.top)/r.height)};
}
map.ondragover=e=>e.preventDefault();
map.ondrop=e=>{
  e.preventDefault();
  const item=tracks[+e.dataTransfer.getData('text/plain')];
  const p=coords(e);
  const distances=speakers.map(([,x,y])=>Math.hypot(p.x-x,p.y-y));
  if(item)assign(item,distances.indexOf(Math.min(...distances)));
};
map.onpointerdown=e=>{
  if(!active||e.button)return;
  checkpoint();
  map.setPointerCapture(e.pointerId);
  drawing=coords(e);
  put(active.path,{t:time,...drawing});
};
map.onpointermove=e=>{if(drawing)drawing={...drawing,...coords(e)}};
map.onlostpointercapture=()=>{
  if(drawing)put(active.path,{t:time,x:drawing.x,y:drawing.y});
  drawing=null;
};
$('clearPath').onclick=()=>{if(active){checkpoint();active.path=[]}};
$('key').onclick=()=>{if(active){checkpoint();put(active.keys,{t:time,x:+active.slider.value/100,y:0});wave()}};
$('reset').onclick=()=>{if(active){checkpoint();active.keys=[];wave()}};

const cursor=document.createElement('div');
cursor.style='position:absolute;top:0;bottom:0;width:2px;background:white;pointer-events:none';
$('rail').append(cursor);
function wave(){
  const width=$('scroll').clientWidth*+$('zoom').value;
  $('rail').style.width=width+'px';
  rail.width=Math.min(16000,width);
  const h=rail.height=110;
  $('rail').style.height=h+'px';
  const c=rail.getContext('2d'),d=duration();
  if(!active||!d)return;
  const data=active.buffer.getChannelData(0);
  const step=d*48000/width;
  c.scale(rail.width/width,1);
  c.fillStyle='#82a5c6';
  for(let x=0;x<width&&x*step<data.length;x++){
    let peak=0;
    for(let i=Math.floor(x*step);i<(x+1)*step&&i<data.length;i+=Math.max(1,Math.floor(step/128)))peak=Math.max(peak,Math.abs(data[i]));
    c.fillRect(x,63-peak*40,1,1+peak*80);
  }
  c.fillStyle='#d2dae4';
  for(let x=0;x<width;x+=110)c.fillText(stamp(d*x/width),x+3,14);
  for(const t of active.cuts)c.fillRect(t/d*width,20,2,90);
  c.fillStyle='#e6bc77';
  for(const k of active.keys)c.fillRect(k.t/d*width-3,102-k.x*50,7,7);
  if(selection){
    c.fillStyle='#97c7ff40';
    c.fillRect(selection[0]/d*width,0,(selection[1]-selection[0])/d*width,h);
  }
}
$('zoom').oninput=wave;
window.onresize=wave;
$('gesture').onchange=()=>rail.style.touchAction=$('gesture').value==='Scroll'?'auto':'none';
function seek(e){
  const r=rail.getBoundingClientRect();
  time=duration()*clamp((e.clientX-r.left)/r.width);
  if(movie)media.currentTime=Math.min(time,media.duration);
  if(dragging.left){
    selection=[dragging.start,time].sort((a,b)=>a-b);
    if(selection[1]-selection[0]<.001)selection=null;
    wave();
  }
}
rail.oncontextmenu=e=>e.preventDefault();
rail.onpointerdown=e=>{
  if($('gesture').value==='Scroll')return;
  dragging={resume:playing};
  stop();rail.setPointerCapture(e.pointerId);seek(e);
  dragging.start=time;dragging.left=!e.button && $('gesture').value==='Select';
  if(dragging.left){selection=null;wave()}
};
rail.onpointermove=e=>{if(dragging)seek(e)};
rail.onlostpointercapture=()=>{if(dragging?.resume)play();dragging=null};
function edit(action){
  if(!active)return;
  stop();
  const data=active.buffer.getChannelData(0);
  const sample=t=>Math.min(data.length,Math.round(t*48000));
  const pos=sample(time);
  if(action==='split'){
    if(pos&&pos<data.length&&!active.cuts.includes(time)){checkpoint();active.cuts.push(time);wave()}
    return;
  }
  const boundaries=[0,...active.cuts,active.buffer.duration].sort((a,b)=>a-b);
  const [a,b]=(selection||[boundaries.findLast(t=>t<=time),boundaries.find(t=>t>time)??active.buffer.duration]).map(sample);
  if(action==='copy'||action==='cut')clipboard=data.slice(a,b);
  if(action==='copy')return;
  if(action==='paste'&&!clipboard?.length)return alert('Copy a region first');
  checkpoint();
  const fade=Math.round(clamp(+$('fade').value/5000)*240000);
  function join(left,right){
    const n=Math.min(fade,Math.floor(left.length/2),Math.floor(right.length/2));
    const out=new Float32Array(left.length+right.length-n);
    out.set(left);out.set(right,left.length-n);
    for(let i=0;i<n;i++){
      const f=(i+1)/(n+1);
      out[left.length-n+i]=left[left.length-n+i]*(1-f)+right[i]*f;
    }
    return out;
  }
  let result;
  if(action==='trim')result=data.slice(a,b);
  if(action==='cut')result=join(data.subarray(0,a),data.subarray(b));
  if(action==='paste')result=join(join(data.subarray(0,pos),clipboard),data.subarray(pos));
  if(action==='merge'){
    const pieces=boundaries.slice(1).map((t,i)=>data.subarray(sample(boundaries[i]),sample(t)));
    result=pieces.reduce(join);
  }
  if(!result.length)return alert('Keep at least one sample');
  active.buffer=ctx.createBuffer(1,result.length,48000);
  active.buffer.copyToChannel(result,0);
  active.cuts=[];selection=null;
  time=Math.min(time,duration());wave();
}
for(const action of ['split','trim','cut','copy','paste','merge'])$(action).onclick=()=>edit(action);
function tick(){
  if(playing){
    time=Math.min(duration(),offset+(ctx.currentTime-start)*+$('speed').value);
    if(time>=duration())stop();
  }
  if(drawing&&active){
    if(drawing.last!==undefined)active.path=active.path.filter(k=>k.t<=drawing.last||k.t>time);
    put(active.path,{t:time,x:drawing.x,y:drawing.y});
    drawing.last=time;
  }
  for(const t of tracks){
    const value=Math.round(at(t.keys,time,{x:t.volume}).x*100);
    t.slider.value=value;t.readout.textContent=value+'%';
    const levels=gains(t,time);
    if(playing && t.update)t.update(time,ctx.currentTime,false);
    if(t===active)meters.forEach((m,i)=>m.value=levels[i]);
  }
  const w=map.width=map.clientWidth,h=map.height=map.clientHeight;
  const c=map.getContext('2d');
  if(active){
    let p=locationAt(active,time-1.35);
    c.lineCap='round';c.lineWidth=5;
    for(let i=1;i<=60;i++){
      const q=locationAt(active,time-1.35+i*1.35/60);
      c.beginPath();c.moveTo(p.x*w,p.y*h);c.lineTo(q.x*w,q.y*h);
      c.strokeStyle='rgba(0,100,235,'+i/60+')';c.stroke();p=q;
    }
    c.beginPath();c.arc(p.x*w,p.y*h,8,0,Math.PI*2);
    c.fillStyle='#1467db';c.fill();c.strokeStyle='white';c.lineWidth=2;c.stroke();
  }
  cursor.style.left=100*time/(duration()||1)+'%';
  $('clock').textContent=stamp(time)+' / '+stamp(duration());
  $('count').textContent=active?active.name+' · '+active.path.length+' points':'';
  requestAnimationFrame(tick);
}
tick();
function download(blob,name){
  const a=document.createElement('a');
  a.download=name;a.href=URL.createObjectURL(blob);a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
$('save').onclick=()=>{
  if(active)download(new Blob([JSON.stringify({name:active.name,path:active.path,channel:active.channel,keys:active.keys})]),active.name+'.json');
};
$('load').onclick=()=>active&&$('json').click();
$('json').onchange=async e=>{
  try{
    const d=JSON.parse(await e.target.files[0].text());
    if(d.name!==active.name||![d.path,d.keys||[]].every(arr=>Array.isArray(arr)&&arr.every((p,i)=>[p.t,p.x,p.y].every(Number.isFinite)&&(!i||p.t>arr[i-1].t))))throw Error();
    checkpoint();active.path=d.path;active.keys=d.keys||[];active.channel=speakers[d.channel]?d.channel:2;wave();
  }catch{alert('Invalid path or wrong track')}
  e.target.value='';
};

function wav(buffer){
  const size=buffer.length*4;
  const view=new DataView(new ArrayBuffer(size+68));
  function tag(i,s){for(const ch of s)view.setUint8(i++,ch.charCodeAt(0))}
  const word=(i,v)=>view.setUint16(i,v,true);
  const long=(i,v)=>view.setUint32(i,v,true);
  tag(0,'RIFF');long(4,size+60);tag(8,'WAVEfmt ');
  long(16,40);word(20,65534);word(22,2);long(24,48000);long(28,192000);
  word(32,4);word(34,16);word(36,22);word(38,16);long(40,3);
  long(44,1);word(50,16);
  new Uint8Array(view.buffer,52,8).set([128,0,0,170,0,56,155,113]);
  tag(60,'data');long(64,size);
  const channels=speakers.slice(0,2).map((_,i)=>buffer.getChannelData(i));
  let peak=1;
  for(const channel of channels)for(const v of channel)peak=Math.max(peak,Math.abs(v));
  let index=68;
  for(let i=0;i<buffer.length;i++)for(const ch of channels){
    view.setInt16(index,Math.round(ch[i]*32767/peak),true);index+=2;
  }
  return new Blob([view.buffer],{type:'audio/wav'});
}
async function renderMix(video,button){
  if(!tracks.length)return alert('Import audio first');
  if(video&&(!movie||location.protocol==='file:'))return alert('Open the hosted editor or start.py and import a video first.');
  stop();
  const label=button.textContent;
  button.textContent='Rendering…';button.disabled=true;
  try{
    const offline=new OfflineAudioContext(2,Math.ceil(duration()*48000),48000);
    graph(offline,2,0,1,true);
    const audio=wav(await offline.startRendering());
    if(!video)return download(audio,'Field-stereo.wav');
    if(location.hostname!=='127.0.0.1'||!location.search.includes('native=1')){
      button.textContent='Loading encoder…';
      const worker=new Worker('export-worker.js');
      try{
        const result=await new Promise((resolve,reject)=>{
          worker.onerror=()=>reject(Error('Encoder stopped. Try a shorter clip or use start.py locally.'));
          worker.onmessage=({data})=>{
            if(data.error)reject(Error(data.error));
            else if(data.bytes)resolve(data.bytes);
            else button.textContent='Encoding '+Math.round(clamp(data.progress)*100)+'%';
          };
          worker.postMessage({movie,audio});
        });
        return download(new Blob([result],{type:'video/mp4'}),'Field-stereo.mp4');
      }finally{worker.terminate()}
    }
    const response=await fetch('/mux',{method:'POST',headers:{'X-Video-Size':String(movie.size)},body:new Blob([movie,audio])});
    if(!response.ok)throw Error('MP4 export failed. Check video format and available disk space.');
    download(await response.blob(),'Field-stereo.mp4');
  }catch(error){alert(error.message)}
  finally{button.textContent=label;button.disabled=false}
}
for(const video of [false,true]){
  const button=document.createElement('button');
  button.textContent=video?'Export MP4':'Export WAV';
  button.onclick=()=>renderMix(video,button);
  document.querySelector('header').append(button);
}
$('fileName').textContent='Earbud mixer';
$('hint').textContent='Drag to map sound';
document.querySelector('footer span').textContent='Timeline supports Select, Scrub and Scroll · Right-drag to scrub · Space to play';
wave();
const avatar=$('avatar');
avatar.onerror=()=>{avatar.hidden=true};
avatar.onload=()=>{avatar.hidden=false};
avatar.hidden=true;
avatar.src="image.jpg";
$('imagePicker').onchange=e=>{
  const image=e.target.files[0];
  if(image)avatar.src=URL.createObjectURL(image);
};

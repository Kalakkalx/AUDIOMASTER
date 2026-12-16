// Single-threaded core works without cross-origin isolation on GitHub Pages.
async function asset(name,hash){
  const path='@ffmpeg/core@0.12.10/dist/umd/ffmpeg-core.'+name;
  for(const base of ['https://cdn.jsdelivr.net/npm/','https://unpkg.com/']){
    try{
      const response=await fetch(base+path,{integrity:'sha384-'+hash});
      if(response.ok)return response;
    }catch{}
  }
  throw Error('Cannot load MP4 encoder. Check your internet connection and retry.');
}
onmessage=async ({data:{movie,audio}})=>{
  try{
    const script=await asset('js','sKfkiFtvUk+vexk+0EUhEh366190/4WpgUAsUvaxEfyg7+E1Zt5Y5hrsU808g8Q9');
    importScripts(URL.createObjectURL(await script.blob()));
    const binary=await asset('wasm','U1VDhkPYrM3wTCT4/vjSpSsKqG/UjljYrYCI4hBSJ02svbCkxuCi6U6u/peg5vpW');
    const core=await createFFmpegCore({wasmBinary:await binary.arrayBuffer()});
    core.FS.writeFile('source',new Uint8Array(await movie.arrayBuffer()));
    core.FS.writeFile('mix.wav',new Uint8Array(await audio.arrayBuffer()));
    const codec=/avc[13]/.test(String.fromCharCode(...new Uint8Array(await movie.slice(0,4096).arrayBuffer()))) ? ['copy'] : ['libx264','-preset','veryfast','-crf','18'];
    core.setProgress(({progress})=>postMessage({progress}));
    const status=core.exec('-i','source','-i','mix.wav','-map','0:v:0','-map','1:a:0','-c:v',...codec,'-c:a','aac','-b:a','512k','-movflags','+faststart','mix.mp4');
    if(status)throw Error('MP4 encoding failed. Try a shorter clip or use start.py locally.');
    const bytes=core.FS.readFile('mix.mp4');
    postMessage({bytes},[bytes.buffer]);
  }catch(err){postMessage({error:err.message})}
};

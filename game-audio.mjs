// Plays optional, locally supplied audio files. No synthesized or remote audio.
export class GameAudio {
  constructor() {
    this.context=null;this.master=null;this.buffers=new Map();this.loops=new Map();
    this.muted=false;this.available=false;this.lastPlayed=new Map();
  }
  async load() {
    try {
      const manifestUrl=new URL('./audio/manifest.json',import.meta.url);
      const response=await fetch(manifestUrl);
      if(!response.ok) return;
      const manifest=await response.json();
      const files=Object.fromEntries(Object.entries(manifest).map(([name,url])=>[name,new URL(url,response.url).href]));
      this.files=files;this.available=Object.keys(files).length>0;
    } catch { /* Audio is optional. */ }
  }
  async unlock() {
    if(!this.available) return;
    try {
      if(!this.context) {
        const AudioContext=window.AudioContext||window.webkitAudioContext;
        if(!AudioContext) return;
        this.context=new AudioContext();this.master=this.context.createGain();
        this.master.gain.value=this.muted?0:.65;this.master.connect(this.context.destination);
        this.loading=Promise.all(Object.entries(this.files).map(async ([name,url])=>{
          try {
            const response=await fetch(url);
            if(response.ok) this.buffers.set(name,await this.context.decodeAudioData(await response.arrayBuffer()));
          } catch { /* A missing or unsupported file must not stop the game. */ }
        }));
      }
      if(this.context.state==='suspended') await this.context.resume();
    } catch { /* Browser may deny audio until a user gesture. */ }
  }
  setMuted(value) {
    this.muted=value;
    if(this.master) this.master.gain.setTargetAtTime(value?0:.65,this.context.currentTime,.03);
    if(value) this.stopLoops();
  }
  play(name,volume=1,minInterval=.04,offset=0,duration=null) {
    const buffer=this.buffers.get(name),ctx=this.context;
    if(!buffer || !ctx || ctx.state!=='running' || this.muted) return;
    const now=ctx.currentTime;
    if(now-(this.lastPlayed.get(name)??-Infinity)<minInterval) return;
    this.lastPlayed.set(name,now);
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    source.buffer=buffer;gain.gain.value=volume;source.connect(gain);gain.connect(this.master);
    source.onended=()=>{source.disconnect();gain.disconnect();};
    const start=Math.max(0,Math.min(offset,Math.max(0,buffer.duration-.001)));
    if(duration==null) source.start(0,start);
    else source.start(0,start,Math.min(Math.max(.01,duration),buffer.duration-start));
  }
  loop(name,active,volume=1) {
    const existing=this.loops.get(name);
    if(!active || this.muted) {
      if(existing) {existing.source.stop();existing.source.disconnect();existing.gain.disconnect();this.loops.delete(name);}
      return;
    }
    if(existing) {existing.gain.gain.setTargetAtTime(volume,this.context.currentTime,.08);return;}
    const buffer=this.buffers.get(name),ctx=this.context;
    if(!buffer || !ctx || ctx.state!=='running') return;
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    source.buffer=buffer;source.loop=true;gain.gain.value=volume;
    source.connect(gain);gain.connect(this.master);source.start();this.loops.set(name,{source,gain});
  }
  stopLoops() {for(const name of [...this.loops.keys()]) this.loop(name,false);}
}

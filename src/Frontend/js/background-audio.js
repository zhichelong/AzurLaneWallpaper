export class BackgroundAudio {
  constructor(options={},defaultFile='') {
    this.options={file:null,volume:.5,...options};
    // Older builds stored the default "no per-wallpaper track" as file:"".
    // Treat that legacy value as "follow the global default", never as mute.
    if(this.options.file==='')this.options.file=null;
    this.defaultFile=defaultFile;this.audio=new Audio();this.audio.loop=true;this.error=null;
    this.audio.addEventListener('error',()=>this.error=this.audio.error?.message||'背景音乐读取失败');
    this.configure(this.options);
  }
  async configure(value){
    Object.assign(this.options,value);if(this.options.file==='')this.options.file=null;
    this.audio.volume=Math.max(0,Math.min(1,Number(this.options.volume)||0));
    const file=this.options.file??this.defaultFile;
    if(!file||file==='off'){this.error=null;this.audio.pause();if(this.audio.hasAttribute('src')){this.audio.removeAttribute('src');this.audio.load();}return;}
    if(!/^https:\/\/index\.local\/data\/audio\/[a-f0-9]{64}\.(?:mp3|wav|ogg|m4a|flac)$/.test(file)){this.error='背景音乐路径无效';return;}
    if(this.audio.src!==file){this.audio.src=file;this.error=null;}
    if(!this.paused)try{await this.audio.play();}catch(error){this.error=String(error);}
  }
  setDefault(file,reload=false){
    this.defaultFile=file;
    if(this.options.file!=null)return;
    if(reload&&file&&this.audio.src===file)this.audio.load();
    return this.configure({});
  }
  setPaused(paused){this.paused=paused;if(paused)this.audio.pause();else return this.configure({});}
  snapshot(){return {...this.options,error:this.error,playing:!this.audio.paused};}
  dispose(){this.audio.pause();this.audio.removeAttribute('src');this.audio.load();}
}

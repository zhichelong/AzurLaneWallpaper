export class BackgroundAudio {
  constructor(options={}) {
    this.options={file:'',volume:.5,...options};this.audio=new Audio();this.audio.loop=true;this.error=null;
    this.audio.addEventListener('error',()=>this.error=this.audio.error?.message||'背景音乐读取失败');
    this.configure(this.options);
  }
  async configure(value){
    Object.assign(this.options,value);this.audio.volume=Math.max(0,Math.min(1,Number(this.options.volume)||0));
    const file=this.options.file;
    if(!file){this.audio.pause();this.audio.removeAttribute('src');this.audio.load();return;}
    if(!/^https:\/\/index\.local\/data\/audio\/[a-f0-9]{64}\.(?:mp3|wav|ogg|m4a|flac)$/.test(file)){this.error='背景音乐路径无效';return;}
    if(this.audio.src!==file){this.audio.src=file;this.error=null;}
    try{await this.audio.play();}catch(error){this.error=String(error);}
  }
  snapshot(){return {...this.options,error:this.error,playing:!this.audio.paused};}
  dispose(){this.audio.pause();this.audio.removeAttribute('src');this.audio.load();}
}

export class Subtitles {
  constructor(audio,preferences={}){
    this.audio=audio;
    this.options={enabled:false,language:'CN',size:22,x:50,y:90,color:'#ffffff',background:'#000000',opacity:1,backgroundOpacity:.65,font:'Microsoft YaHei UI',...preferences};
    this.element=document.createElement('div');this.element.id='voice-subtitle';
    Object.assign(this.element.style,{position:'fixed',zIndex:20,pointerEvents:'none',transform:'translate(-50%,-50%)',maxWidth:'90vw',whiteSpace:'pre-wrap',textAlign:'center',padding:'8px 16px',borderRadius:'8px'});
    document.body.append(this.element);this.update();
  }
  configure(value){Object.assign(this.options,value);this.update();}
  showText(texts,duration=3000){
    this.standalone=texts?{texts,until:performance.now()+duration}:null;
    this.update();
  }
  update(){
    const o=this.options,a=this.audio,line=a.currentLine;
    const playing=a.current&&!a.voice.paused;
    const text=playing?(line?.texts?.[o.language] || (line?.textLanguage===o.language?line.text:'')):
      this.standalone?.until>performance.now()?this.standalone.texts[o.language]:'';
    this.element.hidden=!o.enabled||!text;
    this.element.textContent=text||'';
    const hex=/^#[0-9a-f]{6}$/i.test(o.background)?o.background:'#000000';
    Object.assign(this.element.style,{left:Math.max(0,Math.min(100,o.x))+'%',top:Math.max(0,Math.min(100,o.y))+'%',fontSize:Math.max(10,Math.min(72,o.size))+'px',fontFamily:o.font,color:o.color,opacity:Math.max(0,Math.min(1,o.opacity)),background:hex+Math.round(Math.max(0,Math.min(1,o.backgroundOpacity))*255).toString(16).padStart(2,'0')});
  }
  dispose(){this.element.remove();}
}

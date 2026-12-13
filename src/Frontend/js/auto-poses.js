// User-enabled local playlist of the poses already offered by Animation.
export class AutoPoses {
  constructor({model,engine,audio,blocked,enabled=false,interval=60}){Object.assign(this,{model,engine,audio,blocked,enabled});this.interval=Math.max(10,Math.min(600,Number(interval)||60));this.last=model.elapsedTime;this.busy=false;}
  configure(value){Object.assign(this,value);this.interval=Math.max(10,Math.min(600,Number(this.interval)||60));this.last=this.model.elapsedTime;}
  async update(){
    if(!this.enabled||this.busy)return;
    if(this.engine.pending||this.audio.busy||this.blocked?.()){this.last=this.model.elapsedTime;return;}
    if(this.model.elapsedTime-this.last<this.interval*1000)return;
    const choices=Object.keys(this.engine.config.idlePoses||{}).filter(id=>id!==this.engine.state.idlePoseId);
    this.last=this.model.elapsedTime;if(!choices.length)return;
    this.busy=true;try{await this.engine.switchIdlePose(choices[Math.floor(Math.random()*choices.length)]);}finally{this.busy=false;}
  }
}

// SDK restores motion parameters after Core.update. Authored pointer/listener
// inputs must be present during physics.evaluate, not only before Core.update.
export class PhysicsInputBridge {
  constructor({model,settings,behavior,drags}){
    Object.assign(this,{model,behavior,drags});
    this.inputs=new Set((settings?.PhysicsSettings||[]).flatMap(r=>r.Input||[]).map(i=>i.Source?.Id).filter(Boolean));
    this.outputs=new Set((settings?.PhysicsSettings||[]).flatMap(r=>r.Output||[]).map(o=>o.Destination?.Id).filter(Boolean));
    this.physics=model.internalModel.physics;
    if(!this.physics)return;
    this.original=this.physics.evaluate;
    this.physics.evaluate=(core,dt)=>{
      const saved=new Map();
      const write=(id,value,mode=1)=>{
        if(!this.inputs.has(id)||!Number.isFinite(value))return;
        if(!saved.has(id))saved.set(id,core.getParameterValueById(id));
        if(mode===2)core.addParameterValueById(id,value);else if(mode===3)core.multiplyParameterValueById(id,value);else core.setParameterValueById(id,value);
      };
      try{
        for(const rule of behavior.rules)if(behavior.writesParameter?.(rule)!==false && (behavior.overridesMotion?.(rule.spec)||rule.spec.trigger?.type===7||!behavior.runner.ownedParameters.has(rule.spec.param)))write(rule.spec.param,rule.value,rule.spec.mode);
        for(const [id,state] of behavior.relation104Values||[])write(id,state.value,state.mode);
        behavior.forEachLinkedDefault?.(write);
        for(const rule of drags.rules.values()){
          const circleYields=rule.spec.offsetCircle && !behavior.linkedDrags?.has(rule.spec) && !drags.actives?.some(a=>a.rule===rule)
            && rule.direct?.value===rule.direct?.target && behavior.runner.ownedParameters.has(rule.spec.param);
          if(rule.direct&&rule.writeParameter!==false&&!rule.sharedBehavior&&!circleYields&&!behavior.motionControlsParameter?.(rule.spec))write(rule.spec.param,rule.direct.value,rule.spec.mode);
          (rule.spec.relations||[]).forEach((relation,index)=>write(relation.name,rule.values[index].value,relation.mode??rule.spec.mode));
        }
        return this.original.call(this.physics,core,dt);
      }finally{for(const [id,value] of saved)if(!this.outputs.has(id))core.setParameterValueById(id,value);}
    };
  }
  dispose(){if(this.physics&&this.original)this.physics.evaluate=this.original;}
}

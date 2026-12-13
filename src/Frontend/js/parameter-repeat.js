// Core's authored repeat flag is available in 5.1; this bundled Framework
// predates repeat-aware setters. Match CubismModel.getParameterRepeatValue.
export function repeatValue(value,min,max) {
  const span=max-min;
  if(!Number.isFinite(value)||!(span>0))return value;
  if(value>max)return min+(value-max)%span;
  if(value<min)return max-(min-value)%span;
  return value;
}

export function installParameterRepeat(core) {
  if(core.alwParameterRepeat||typeof core.isRepeat==='function')return;
  const parameters=core._model?.parameters;
  if(!parameters?.repeats)return;
  const original=core.setParameterValueByIndex;
  core.setParameterValueByIndex=function(index,value,weight=1){
    if(index>=0&&index<parameters.count&&parameters.repeats[index]){
      value=repeatValue(value,parameters.minimumValues[index],parameters.maximumValues[index]);
    }
    return original.call(this,index,value,weight);
  };
  core.alwParameterRepeat=true;
}

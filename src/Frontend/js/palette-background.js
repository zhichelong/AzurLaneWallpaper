// Broad overlapping colour fields avoid the visible diagonal bands of a
// multi-stop linear gradient. Shared by settings, cards and wallpaper screens.
(()=>{
 if(globalThis.AlwPaletteBackground)return;
 globalThis.AlwPaletteBackground=(input=[])=>{
  const colors=input.filter(c=>/^#[0-9a-f]{6}$/i.test(c)).slice(0,5);if(!colors.length)colors.push('#728da6','#9c7fba','#c1a877');
  const base=colors.slice();while(colors.length<5)colors.push(base[colors.length%base.length]);
  const rgba=(hex,a)=>{const n=parseInt(hex.slice(1),16);return `rgba(${n>>16},${n>>8&255},${n&255},${a})`;};
  return [
   `radial-gradient(ellipse at 12% 22%,${rgba(colors[0],.86)} 0%,${rgba(colors[0],.42)} 30%,${rgba(colors[0],0)} 72%)`,
   `radial-gradient(ellipse at 80% 14%,${rgba(colors[1],.82)} 0%,${rgba(colors[1],.3)} 34%,${rgba(colors[1],0)} 76%)`,
   `radial-gradient(ellipse at 88% 84%,${rgba(colors[2],.88)} 0%,${rgba(colors[2],.35)} 32%,${rgba(colors[2],0)} 78%)`,
   `radial-gradient(ellipse at 18% 92%,${rgba(colors[3],.8)} 0%,${rgba(colors[3],.3)} 35%,${rgba(colors[3],0)} 80%)`,
   `linear-gradient(155deg,${colors[4]},${colors[2]})`
  ].join(',');
 };
})();

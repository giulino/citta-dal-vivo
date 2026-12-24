// Only draw on existing map frames. Do not run a second animation loop.
export function atmosphere(ctx,w,h,weather,bearing,time,quiet) {
  if (!weather || !w || !h) return;
  const fog=weather.label==='fog', snow=weather.label==='snow';
  const rain=['rain','heavy-rain'].includes(weather.label);
  const shade=(weather.clouds||0)/100;
  ctx.save();
  if (fog || shade>.35 || rain || snow) {
    const sky=ctx.createLinearGradient(0,0,0,h);
    sky.addColorStop(0,fog?'rgba(214,226,229,.70)':'rgba(52,69,92,'+(rain ? .25 : shade*.17)+')');
    sky.addColorStop(1,fog?'rgba(214,226,229,.08)':'rgba(52,69,92,0)');
    ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
  }
  if (!quiet && (snow||rain)) {
    const drift=-Math.sin((weather.direction-bearing)*Math.PI/180)*Math.min(180,weather.wind*5);
    const seconds=time/1000;
    const count=Math.min(240,Math.round(w*h/8500*(1+Math.min(3,weather.rainMm))));
    ctx.beginPath();
    for (let i=1;i<=count;i++) {
      const depth=.5+(i*71%103)/103;
      const speed=(snow?44:590)*depth;
      const y=(i*197.11+seconds*speed)%(h+25)-10;
      const offset=seconds*drift*depth+(snow?Math.sin(seconds+i)*8:0);
      const x=((i*139.43+offset)%w+w)%w;
      ctx.moveTo(x,y);
      ctx.lineTo(x+drift*depth*(snow ? .003 : .016),y+(snow?1.5:speed*.016));
    }
    ctx.lineCap='round';ctx.lineWidth=snow?2:1;
    ctx.strokeStyle=snow?'#fffc':'#cfeaff65';ctx.stroke();
  }
  ctx.restore();
}

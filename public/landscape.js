export const pedestrianAreas=['all',['==',['geometry-type'],'Polygon'],['any',
  ['==',['get','class'],'pedestrian'],['==',['get','subclass'],'pedestrian']]];

function texture(stone){
  const tile=document.createElement('canvas');
  tile.width=tile.height=256;
  const ctx=tile.getContext('2d');
  if(stone){
    ctx.fillStyle='#796a55';
    for(let y=0;y<256;y+=16){
      ctx.fillRect(0,y,256,1);
      for(let x=y%32?16:0;x<256;x+=32)ctx.fillRect(x,y,1,16);
    }
  }else{
    let seed=73;
    const random=()=> (seed=seed*16807%2147483647)/2147483647;
    for(let i=0;i<96;i++){
      const x=random()*256,y=random()*256,w=5+random()*31;
      ctx.fillStyle=i%3?'#edfffc':'#236a70';
      for(const start of [x,x-256])ctx.fillRect(start,y,w,1.5);
    }
  }
  return ctx.getImageData(0,0,256,256);
}

export function landscape(map,dark){
  map.addImage('paving',texture(true),{pixelRatio:2});
  map.addImage('ripples',texture(false),{pixelRatio:2});
  const pattern=(name,opacity)=>({'fill-pattern':name,
    'fill-opacity':['interpolate',['linear'],['zoom'],15,0,18,opacity]});
  map.addLayer({id:'stones',type:'fill',source:'omt','source-layer':'transportation',
    minzoom:15,filter:pedestrianAreas,paint:pattern('paving',.32)},'waterway');
  const river={source:'omt','source-layer':'water',filter:['==',['get','class'],'river']};
  map.addLayer({...river,id:'river-light',type:'fill',minzoom:15,paint:pattern('ripples',.32)},'water-edge');
  map.addLayer({...river,id:'banks',type:'line',minzoom:14,
    paint:{'line-color':dark?'#435768':'#b6a68c','line-opacity':.8,
      'line-width':['interpolate',['exponential',1.7],['zoom'],14,1,18,10]}},'water-edge');
  map.addLayer({id:'bridge-light',type:'fill',source:'bridge-water',minzoom:15,
    paint:pattern('ripples',.32)},'buildings');
}

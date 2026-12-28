// Match the one-minute threshold used by the vehicle details.
export function busTiming({expected,delay},now) {
  const seconds = expected-now;
  const wait = seconds < 60 ? 'In arrivo' : 'Tra ' + Math.ceil(seconds/60) + ' min';
  if (!Number.isFinite(delay)) return {wait,status:'Solo previsione'};
  const minutes = Math.round(Math.abs(delay)/60);
  const status = Math.abs(delay)<60 ? 'In orario'
    : minutes + (delay>0 ? ' min di ritardo' : ' min in anticipo');
  return {wait,status};
}

// Project each candidate first. Vector tile order need not match tap proximity.
export function nearestStop(features,point,project,radius) {
  let best, distance=radius;
  for (const feature of features) {
    const p=project(feature.geometry.coordinates);
    const d=Math.hypot(p.x-point.x,p.y-point.y);
    if (d<=distance) { distance=d; best=feature.properties; }
  }
  return best;
}

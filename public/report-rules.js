// Fixed lifetime from the first submission, in minutes.
export const lifetimes = {
  pulse:120, checkpoint:30, roadwork:1440, tip:10080,
  theft:1440, bike_theft:1440, harassment:1440, unsafe_area:1440
};
export const radius = 500;
export function duration(category,lang) {
  const m=lifetimes[category];
  return m<60 ? m+' min' : m<1440 ? m/60+' h' : m===1440 ? '24 h' : lang==='it'?'7 gg':'7 d';
}

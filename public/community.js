// Citizen community, photo check-in, and urban safety UI helpers (EN + IT).

export const COMMUNITY_CATEGORIES = [
  { id: 'pulse', icon: '⚡', color: '#1b6fc2', safety: false },
  { id: 'roadwork', icon: '🚧', color: '#c85a17', safety: false },
  { id: 'checkpoint', icon: '👮', color: '#255279', safety: false },
  { id: 'tip', icon: '💬', color: '#245d63', safety: false },
  { id: 'theft', icon: '⚠️', color: '#b92b27', safety: true },
  { id: 'bike_theft', icon: '🚲', color: '#a83228', safety: true },
  { id: 'harassment', icon: '🚨', color: '#8f1422', safety: true },
  { id: 'unsafe_area', icon: '🌙', color: '#6b2c91', safety: true }
];

export const communityText = {
  en: {
    btn: 'Community · Live',
    safetyBtn: 'Safety Map',
    title: 'Report history',
    safetyTitle: 'Urban Safety Zones',
    postBtn: '+ Post photo / update',
    postHere: 'Post photo or note here',
    safetyDisclaimer: 'Aggregated citizen reports from the last 24 hours (not official police data). A single unconfirmed report never creates a red zone on its own.',
    emergency112: 'Immediate danger? Call 112 (Emergency) first — this map only informs citizens.',
    call112: 'Call 112 now',
    privacyNote: 'Do not include recognizable faces, license plates or personal names. Photo EXIF metadata is stripped automatically.',
    category: 'Category',
    categories: {
      pulse: 'Transit and traffic',
      checkpoint: 'Police checkpoint',
      roadwork: 'Roadwork / street photo',
      photo: 'Florence right now',
      tip: 'Place tip / note',
      theft: 'Theft / pickpocketing',
      bike_theft: 'Bike / scooter theft',
      harassment: 'Harassment / assault',
      unsafe_area: 'Poorly lit / unsafe area'
    },
    movePin: 'Pan the map so the circle sits on the exact spot, then publish.',
    textPh: 'Description (optional)',
    photoLabel: 'Add a photo (optional)',
    removePhoto: 'Remove photo',
    publish: 'Send report',
    publishing: 'Publishing…',
    published: 'Report confirmed.',
    empty: 'No active confirmed reports.',
    noSafety: 'No confirmed safety hotspots in the last 24 hours.',
    confirmed: n => `Confirmed (${n})`,
    pending: n => `Unconfirmed (${n})`,
    onSite: 'On-site GPS',
    trusted: 'Trusted',
    confirmBtn: 'Still true',
    clearBtn: 'Cleared',
    helpfulBtn: 'Helpful',
    flagBtn: 'Flag / Privacy',
    flaggedHidden: 'Post hidden pending review.',
    clearedMsg: 'Marked as cleared.',
    alreadyVoted: 'Already recorded.',
    comments: 'Comments',
    noComments: 'No comments yet.',
    commentPh: 'Add a comment…',
    sendComment: 'Send',
    zonesSummary: (z, c) => `${z} aggregated zones · ${c} confirmed citizen reports (90d)`,
    allFilter: 'All',
    photosFilter: 'Photos',
    safetyFilter: 'Safety',
    errGeneric: 'Could not complete request.'
  },
  it: {
    btn: 'Storico segnalazioni',
    safetyBtn: 'Mappa Sicurezza',
    title: 'Storico segnalazioni',
    safetyTitle: 'Zone di Attenzione & Sicurezza',
    postBtn: 'Nuova segnalazione',
    postHere: 'Segnala qui',
    safetyDisclaimer: 'Segnalazioni aggregate dei cittadini delle ultime 24 ore (non dati ufficiali di polizia). Una singola segnalazione non confermata non crea mai una zona rossa da sola.',
    emergency112: 'Pericolo immediato? Chiama subito il 112 — questa mappa informa solo i cittadini.',
    call112: 'Chiama il 112 ora',
    privacyNote: 'Non fotografare volti riconoscibili, targhe o nomi di persone. I metadati EXIF delle foto vengono rimossi automaticamente.',
    category: 'Categoria',
    categories: {
      pulse: 'Mezzi e traffico',
      checkpoint: 'Posto di blocco',
      roadwork: 'Cantiere o problema stradale',
      photo: 'Foto di Firenze',
      tip: 'Consiglio sul luogo',
      theft: 'Furto / borseggio',
      bike_theft: 'Furto bici / monopattino',
      harassment: 'Molestia / aggressione',
      unsafe_area: 'Zona buia / poco sicura'
    },
    movePin: 'Sposta la mappa finché il cerchio è sul punto esatto, poi pubblica.',
    textPh: 'Descrizione (facoltativa)',
    photoLabel: 'Aggiungi una foto (facoltativa)',
    removePhoto: 'Rimuovi foto',
    publish: 'Invia segnalazione',
    publishing: 'Invio…',
    published: 'Segnalazione confermata.',
    empty: 'Nessuna segnalazione confermata attiva.',
    noSafety: 'Nessuna zona di attenzione confermata nelle ultime 24 ore.',
    confirmed: n => `Confermata (${n})`,
    pending: n => `Da verificare (${n})`,
    onSite: 'Sul posto',
    trusted: 'Affidabile',
    confirmBtn: 'Conferma',
    clearBtn: 'Risolto',
    helpfulBtn: 'Utile',
    flagBtn: 'Segnala / Privacy',
    flaggedHidden: 'Contenuto oscurato per verifica.',
    clearedMsg: 'Segnato come risolto.',
    alreadyVoted: 'Già registrato.',
    comments: 'Commenti',
    noComments: 'Nessun commento ancora.',
    commentPh: 'Scrivi un commento…',
    sendComment: 'Invia',
    zonesSummary: (z, c) => `${z} zone aggregate · ${c} segnalazioni confermate (90 gg)`,
    allFilter: 'Tutte',
    photosFilter: 'Foto',
    safetyFilter: 'Sicurezza',
    errGeneric: 'Operazione non riuscita.'
  }
};

export function categoryMeta(id) {
  // Keep past photo posts readable after retiring the standalone category.
  if (id === 'photo') return {id,icon:'📸',color:'#444',safety:false};
  return COMMUNITY_CATEGORIES.find(c => c.id === id) || COMMUNITY_CATEGORIES[0];
}

// Downscale and compress a browser File into a clean WebP/JPEG data URL (strips EXIF via canvas).
export async function compressImageFile(file, maxDim = 1200) {
  if (!file || !file.type?.startsWith('image/')) throw new Error('invalid image');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    let dataUrl = canvas.toDataURL('image/webp', 0.78);
    if (!dataUrl.startsWith('data:image/webp')) dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    return dataUrl;
  } finally {
    URL.revokeObjectURL(url);
  }
}

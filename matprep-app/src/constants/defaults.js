export const PRODUCTS = ['2TR', '1TR', 'KAI', 'CRANK'];

// Palet kategorikal (urutan bersebelahan 2TR→1TR→KAI→CRANK, tanpa hue status merah/amber/hijau).
// color: teks/tanda di card lichen #BEC3B5, semua ≥4.5:1. bright: versi terang untuk adegan 3D gelap (story).
export const PRODUCT_TONES = {
  '2TR':   { color: '#194C92', soft: 'rgba(25, 76, 146, 0.14)',  bright: '#3987E5', label: 'Blue' },
  '1TR':   { color: '#8E2350', soft: 'rgba(142, 35, 80, 0.14)',  bright: '#D55181', label: 'Magenta' },
  'KAI':   { color: '#4A3F9E', soft: 'rgba(74, 63, 158, 0.14)',  bright: '#9085E9', label: 'Violet' },
  'CRANK': { color: '#115A40', soft: 'rgba(17, 90, 64, 0.14)',   bright: '#199E70', label: 'Aqua' },
};

export const DEFAULT_SETTINGS = {
  rasioKonversi: 3,
  materials: {
    '2TR':   { 'LMC': 100, 'Inocarb': 15, 'Antimon (Sb)': 5, 'Fe Sulfur': 10 },
    '1TR':   { 'LMC': 80,  'Inocarb': 12, 'Antimon (Sb)': 4, 'Fe Sulfur': 8  },
    'KAI':   { 'Mg Denodule': 8, 'Superseed': 3, 'Sn': 2, 'Cu': 4 },
    'CRANK': { 'Mg Lamet': 6,   'Ultraseed CE Inoculant': 3, 'Sn': 2, 'Cu': 4 },
  },
  stokMinimum: {},
  kapasitasTabung: {},
  pcsPerLotKecil: { '2TR': 15, '1TR': 15, 'KAI': 120, 'CRANK': 45 },
  ambangWaspada: 90,
  ukuranKarung: {
    'LMC': 25, 'Inocarb': 25, 'Antimon (Sb)': 25, 'Fe Sulfur': 25,
    'Mg Denodule': 25, 'Superseed': 20, 'Sn': 50, 'Cu': 20,
    'Mg Lamet': 25, 'Ultraseed CE Inoculant': 20,
  },
};

import type { GroupId } from './types';

export interface GroupInfo {
  id: GroupId;
  title: string;
  shortTitle: string;
  color: string;
  rangeLabel: string;
}

export const GROUPS: Record<GroupId, GroupInfo> = {
  A: {
    id: 'A',
    title: 'Grup A — Mahkota & Poni Depan',
    shortTitle: 'A · Mahkota/Poni',
    color: '#00f2ff',
    rangeLabel: '01–12',
  },
  B: {
    id: 'B',
    title: 'Grup B — Rambut Samping & Belakang',
    shortTitle: 'B · Rambut Samping/Blkg',
    color: '#3b82f6',
    rangeLabel: '13–22',
  },
  C: {
    id: 'C',
    title: 'Grup C — Kepala, Telinga & Kontur Wajah',
    shortTitle: 'C · Kepala/Wajah',
    color: '#f59e0b',
    rangeLabel: '23–28',
  },
  D: {
    id: 'D',
    title: 'Grup D — Mata, Alis, Hidung & Mulut',
    shortTitle: 'D · Mata/Mulut',
    color: '#ff0055',
    rangeLabel: '29–44',
  },
  E: {
    id: 'E',
    title: 'Grup E — Leher, Kerah & Pakaian Atas',
    shortTitle: 'E · Torso/Pakaian',
    color: '#10b981',
    rangeLabel: '45–54',
  },
  F: {
    id: 'F',
    title: 'Grup F — Lengan & Tangan Kiri/Kanan',
    shortTitle: 'F · Lengan/Tangan',
    color: '#a855f7',
    rangeLabel: '55–66',
  },
  G: {
    id: 'G',
    title: 'Grup G — Tubuh Bawah, Kaki & Sepatu',
    shortTitle: 'G · Kaki/Sepatu',
    color: '#f97316',
    rangeLabel: '67–80',
  },
};

export const GROUP_ORDER: GroupId[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];

export interface RigZoneDefinition {
  slot: number; // 1..80
  name: string;
  group: GroupId;
  zOrder: number; // 1..80 anatomical stack order (1 = bottom, 80 = top)
  // Normalized anchor within foreground bounding box [0..1]
  nx: number;
  ny: number;
  // Aspect weights (higher = tighter radius preference along that axis)
  wx: number;
  wy: number;
}

// Anatomical Z-order hierarchy:
// Back Hair (17-22): 1..6
// Legs & Shoes (67-80): 7..20
// Neck & Torso (45-54): 21..30
// Arms & Hands (55-66): 31..42
// Head/Face Contour & Ears (23-28): 43..48
// Facial Features & Eyes (29-44): 49..64
// Side Hair (13-16) & Front Bangs/Crown/Ahoge (01-12): 65..80

export const RIG_80_DEFINITIONS: RigZoneDefinition[] = [
  // Grup A — Mahkota & Poni Depan (01-12) -> Z-order 69..80 (top-most)
  { slot: 1, name: '01_Ahoge_Helai_Atas', group: 'A', zOrder: 80, nx: 0.50, ny: 0.03, wx: 2.2, wy: 2.4 },
  { slot: 2, name: '02_Mahkota_Kiri', group: 'A', zOrder: 70, nx: 0.38, ny: 0.08, wx: 1.6, wy: 2.0 },
  { slot: 3, name: '03_Mahkota_Tengah', group: 'A', zOrder: 71, nx: 0.50, ny: 0.08, wx: 1.8, wy: 2.0 },
  { slot: 4, name: '04_Mahkota_Kanan', group: 'A', zOrder: 72, nx: 0.62, ny: 0.08, wx: 1.6, wy: 2.0 },
  { slot: 5, name: '05_Poni_Kiri_Pangkal', group: 'A', zOrder: 73, nx: 0.39, ny: 0.13, wx: 2.4, wy: 2.4 },
  { slot: 6, name: '06_Poni_Kiri_Ujung', group: 'A', zOrder: 74, nx: 0.39, ny: 0.17, wx: 2.4, wy: 2.4 },
  { slot: 7, name: '07_Poni_Tengah_Kiri_Pangkal', group: 'A', zOrder: 75, nx: 0.46, ny: 0.13, wx: 2.6, wy: 2.4 },
  { slot: 8, name: '08_Poni_Tengah_Kiri_Ujung', group: 'A', zOrder: 76, nx: 0.46, ny: 0.17, wx: 2.6, wy: 2.4 },
  { slot: 9, name: '09_Poni_Tengah_Kanan_Pangkal', group: 'A', zOrder: 77, nx: 0.54, ny: 0.13, wx: 2.6, wy: 2.4 },
  { slot: 10, name: '10_Poni_Tengah_Kanan_Ujung', group: 'A', zOrder: 78, nx: 0.54, ny: 0.17, wx: 2.6, wy: 2.4 },
  { slot: 11, name: '11_Poni_Kanan_Pangkal', group: 'A', zOrder: 79, nx: 0.61, ny: 0.13, wx: 2.4, wy: 2.4 },
  { slot: 12, name: '12_Poni_Kanan_Ujung', group: 'A', zOrder: 69, nx: 0.61, ny: 0.17, wx: 2.4, wy: 2.4 },

  // Grup B — Rambut Samping & Belakang (13-22)
  // Samping (13-16) -> Z-order 65..68
  { slot: 13, name: '13_Samping_Kiri_Atas', group: 'B', zOrder: 65, nx: 0.32, ny: 0.17, wx: 1.8, wy: 1.8 },
  { slot: 14, name: '14_Samping_Kiri_Bawah', group: 'B', zOrder: 66, nx: 0.32, ny: 0.25, wx: 1.8, wy: 1.8 },
  { slot: 15, name: '15_Samping_Kanan_Atas', group: 'B', zOrder: 67, nx: 0.68, ny: 0.17, wx: 1.8, wy: 1.8 },
  { slot: 16, name: '16_Samping_Kanan_Bawah', group: 'B', zOrder: 68, nx: 0.68, ny: 0.25, wx: 1.8, wy: 1.8 },
  // Belakang (17-22) -> Z-order 1..6 (bottom-most)
  { slot: 17, name: '17_Belakang_Kiri_Atas', group: 'B', zOrder: 1, nx: 0.26, ny: 0.14, wx: 1.5, wy: 1.6 },
  { slot: 18, name: '18_Belakang_Kiri_Bawah', group: 'B', zOrder: 2, nx: 0.25, ny: 0.28, wx: 1.5, wy: 1.4 },
  { slot: 19, name: '19_Belakang_Tengah_Atas', group: 'B', zOrder: 3, nx: 0.50, ny: 0.05, wx: 1.4, wy: 1.8 },
  { slot: 20, name: '20_Belakang_Tengah_Bawah', group: 'B', zOrder: 4, nx: 0.50, ny: 0.31, wx: 1.5, wy: 1.6 },
  { slot: 21, name: '21_Belakang_Kanan_Atas', group: 'B', zOrder: 5, nx: 0.74, ny: 0.14, wx: 1.5, wy: 1.6 },
  { slot: 22, name: '22_Belakang_Kanan_Bawah', group: 'B', zOrder: 6, nx: 0.75, ny: 0.28, wx: 1.5, wy: 1.4 },

  // Grup C — Kepala, Telinga & Kontur Wajah (23-28) -> Z-order 43..48
  { slot: 23, name: '23_Dahi_Atas', group: 'C', zOrder: 45, nx: 0.50, ny: 0.15, wx: 2.2, wy: 2.2 },
  { slot: 24, name: '24_Pipi_Kiri', group: 'C', zOrder: 46, nx: 0.41, ny: 0.24, wx: 2.4, wy: 2.2 },
  { slot: 25, name: '25_Pipi_Kanan', group: 'C', zOrder: 47, nx: 0.59, ny: 0.24, wx: 2.4, wy: 2.2 },
  { slot: 26, name: '26_Dagu_Rahang', group: 'C', zOrder: 48, nx: 0.50, ny: 0.27, wx: 2.2, wy: 2.6 },
  { slot: 27, name: '27_Telinga_Kiri', group: 'C', zOrder: 43, nx: 0.36, ny: 0.22, wx: 2.8, wy: 2.6 },
  { slot: 28, name: '28_Telinga_Kanan', group: 'C', zOrder: 44, nx: 0.64, ny: 0.22, wx: 2.8, wy: 2.6 },

  // Grup D — Mata, Alis, Hidung & Mulut (29-44) -> Z-order 49..64
  { slot: 29, name: '29_Alis_Kiri', group: 'D', zOrder: 63, nx: 0.43, ny: 0.18, wx: 3.4, wy: 4.0 },
  { slot: 30, name: '30_Alis_Kanan', group: 'D', zOrder: 64, nx: 0.57, ny: 0.18, wx: 3.4, wy: 4.0 },
  { slot: 31, name: '31_Lipatan_Mata_Kiri', group: 'D', zOrder: 59, nx: 0.43, ny: 0.195, wx: 3.6, wy: 4.5 },
  { slot: 32, name: '32_Lipatan_Mata_Kanan', group: 'D', zOrder: 60, nx: 0.57, ny: 0.195, wx: 3.6, wy: 4.5 },
  { slot: 33, name: '33_Bulu_Mata_Atas_Kiri', group: 'D', zOrder: 61, nx: 0.43, ny: 0.203, wx: 3.6, wy: 4.8 },
  { slot: 34, name: '34_Bulu_Mata_Atas_Kanan', group: 'D', zOrder: 62, nx: 0.57, ny: 0.203, wx: 3.6, wy: 4.8 },
  { slot: 35, name: '35_Sklera_Putih_Kiri', group: 'D', zOrder: 51, nx: 0.425, ny: 0.212, wx: 3.8, wy: 4.5 },
  { slot: 36, name: '36_Sklera_Putih_Kanan', group: 'D', zOrder: 52, nx: 0.575, ny: 0.212, wx: 3.8, wy: 4.5 },
  { slot: 37, name: '37_Iris_Pupil_Kiri', group: 'D', zOrder: 53, nx: 0.435, ny: 0.215, wx: 4.0, wy: 4.5 },
  { slot: 38, name: '38_Iris_Pupil_Kanan', group: 'D', zOrder: 54, nx: 0.565, ny: 0.215, wx: 4.0, wy: 4.5 },
  { slot: 39, name: '39_Highlight_Mata_Kiri', group: 'D', zOrder: 55, nx: 0.442, ny: 0.209, wx: 4.5, wy: 5.0 },
  { slot: 40, name: '40_Highlight_Mata_Kanan', group: 'D', zOrder: 56, nx: 0.558, ny: 0.209, wx: 4.5, wy: 5.0 },
  { slot: 41, name: '41_Hidung', group: 'D', zOrder: 57, nx: 0.50, ny: 0.232, wx: 3.6, wy: 3.8 },
  { slot: 42, name: '42_Blush_Pipi', group: 'D', zOrder: 50, nx: 0.45, ny: 0.238, wx: 2.6, wy: 3.4 },
  { slot: 43, name: '43_Bibir_Atas_Mulut', group: 'D', zOrder: 58, nx: 0.50, ny: 0.252, wx: 3.4, wy: 4.2 },
  { slot: 44, name: '44_Bibir_Bawah_Gigi', group: 'D', zOrder: 49, nx: 0.50, ny: 0.261, wx: 3.4, wy: 4.2 },

  // Grup E — Leher, Kerah & Pakaian Atas (45-54) -> Z-order 21..30
  { slot: 45, name: '45_Leher_Atas', group: 'E', zOrder: 21, nx: 0.50, ny: 0.295, wx: 2.6, wy: 2.8 },
  { slot: 46, name: '46_Bayangan_Leher', group: 'E', zOrder: 22, nx: 0.50, ny: 0.312, wx: 2.6, wy: 2.8 },
  { slot: 47, name: '47_Kerah_Aksesori_Tengah', group: 'E', zOrder: 25, nx: 0.50, ny: 0.335, wx: 2.2, wy: 2.6 },
  { slot: 48, name: '48_Bahu_Kiri', group: 'E', zOrder: 23, nx: 0.37, ny: 0.34, wx: 2.0, wy: 2.2 },
  { slot: 49, name: '49_Bahu_Kanan', group: 'E', zOrder: 24, nx: 0.63, ny: 0.34, wx: 2.0, wy: 2.2 },
  { slot: 50, name: '50_Dada_Atas_Kiri', group: 'E', zOrder: 26, nx: 0.43, ny: 0.375, wx: 2.2, wy: 2.2 },
  { slot: 51, name: '51_Dada_Atas_Kanan', group: 'E', zOrder: 27, nx: 0.57, ny: 0.375, wx: 2.2, wy: 2.2 },
  { slot: 52, name: '52_Torso_Tengah', group: 'E', zOrder: 28, nx: 0.50, ny: 0.415, wx: 2.0, wy: 2.0 },
  { slot: 53, name: '53_Perut_Pinggang', group: 'E', zOrder: 29, nx: 0.50, ny: 0.465, wx: 2.0, wy: 2.0 },
  { slot: 54, name: '54_Hem_Bawah_Baju', group: 'E', zOrder: 30, nx: 0.50, ny: 0.51, wx: 1.8, wy: 2.2 },

  // Grup F — Lengan & Tangan Kiri/Kanan (55-66) -> Z-order 31..42
  { slot: 55, name: '55_Lengan_Atas_Kiri', group: 'F', zOrder: 31, nx: 0.31, ny: 0.38, wx: 2.0, wy: 2.0 },
  { slot: 56, name: '56_Siku_Kiri', group: 'F', zOrder: 32, nx: 0.27, ny: 0.43, wx: 2.2, wy: 2.2 },
  { slot: 57, name: '57_Lengan_Bawah_Kiri', group: 'F', zOrder: 33, nx: 0.23, ny: 0.48, wx: 2.0, wy: 2.0 },
  { slot: 58, name: '58_Pergelangan_Kiri', group: 'F', zOrder: 34, nx: 0.20, ny: 0.525, wx: 2.4, wy: 2.4 },
  { slot: 59, name: '59_Telapak_Tangan_Kiri', group: 'F', zOrder: 35, nx: 0.18, ny: 0.56, wx: 2.4, wy: 2.4 },
  { slot: 60, name: '60_Jari_Tangan_Kiri', group: 'F', zOrder: 36, nx: 0.16, ny: 0.59, wx: 2.4, wy: 2.4 },
  { slot: 61, name: '61_Lengan_Atas_Kanan', group: 'F', zOrder: 37, nx: 0.69, ny: 0.38, wx: 2.0, wy: 2.0 },
  { slot: 62, name: '62_Siku_Kanan', group: 'F', zOrder: 38, nx: 0.73, ny: 0.43, wx: 2.2, wy: 2.2 },
  { slot: 63, name: '63_Lengan_Bawah_Kanan', group: 'F', zOrder: 39, nx: 0.77, ny: 0.48, wx: 2.0, wy: 2.0 },
  { slot: 64, name: '64_Pergelangan_Kanan', group: 'F', zOrder: 40, nx: 0.80, ny: 0.525, wx: 2.4, wy: 2.4 },
  { slot: 65, name: '65_Telapak_Tangan_Kanan', group: 'F', zOrder: 41, nx: 0.82, ny: 0.56, wx: 2.4, wy: 2.4 },
  { slot: 66, name: '66_Jari_Tangan_Kanan', group: 'F', zOrder: 42, nx: 0.84, ny: 0.59, wx: 2.4, wy: 2.4 },

  // Grup G — Tubuh Bawah, Kaki & Sepatu (67-80) -> Z-order 7..20
  { slot: 67, name: '67_Panggul_Celana_Rok_Kiri', group: 'G', zOrder: 19, nx: 0.41, ny: 0.555, wx: 1.8, wy: 2.0 },
  { slot: 68, name: '68_Panggul_Celana_Rok_Kanan', group: 'G', zOrder: 20, nx: 0.59, ny: 0.555, wx: 1.8, wy: 2.0 },
  { slot: 69, name: '69_Paha_Atas_Kiri', group: 'G', zOrder: 17, nx: 0.41, ny: 0.62, wx: 2.0, wy: 2.0 },
  { slot: 70, name: '70_Paha_Bawah_Kiri', group: 'G', zOrder: 15, nx: 0.40, ny: 0.69, wx: 2.0, wy: 2.0 },
  { slot: 71, name: '71_Lutut_Kiri', group: 'G', zOrder: 13, nx: 0.40, ny: 0.745, wx: 2.2, wy: 2.4 },
  { slot: 72, name: '72_Betis_Kiri', group: 'G', zOrder: 11, nx: 0.39, ny: 0.82, wx: 2.0, wy: 1.8 },
  { slot: 73, name: '73_Pergelangan_Kaki_Kiri', group: 'G', zOrder: 9, nx: 0.38, ny: 0.895, wx: 2.2, wy: 2.4 },
  { slot: 74, name: '74_Sepatu_Kiri', group: 'G', zOrder: 7, nx: 0.37, ny: 0.955, wx: 1.8, wy: 2.0 },
  { slot: 75, name: '75_Paha_Atas_Kanan', group: 'G', zOrder: 18, nx: 0.59, ny: 0.62, wx: 2.0, wy: 2.0 },
  { slot: 76, name: '76_Paha_Bawah_Kanan', group: 'G', zOrder: 16, nx: 0.60, ny: 0.69, wx: 2.0, wy: 2.0 },
  { slot: 77, name: '77_Lutut_Kanan', group: 'G', zOrder: 14, nx: 0.60, ny: 0.745, wx: 2.2, wy: 2.4 },
  { slot: 78, name: '78_Betis_Kanan', group: 'G', zOrder: 12, nx: 0.61, ny: 0.82, wx: 2.0, wy: 1.8 },
  { slot: 79, name: '79_Pergelangan_Kaki_Kanan', group: 'G', zOrder: 10, nx: 0.62, ny: 0.895, wx: 2.2, wy: 2.4 },
  { slot: 80, name: '80_Sepatu_Kanan', group: 'G', zOrder: 8, nx: 0.63, ny: 0.955, wx: 1.8, wy: 2.0 },
];

// Deterministic high-contrast color palette per layer for visual separation on canvas
const LAYER_PALETTE = [
  '#00f2ff', '#ff0055', '#38bdf8', '#fb7185', '#34d399', '#a78bfa', '#fbbf24', '#f472b6',
  '#22d3ee', '#fb923c', '#4ade80', '#c084fc', '#60a5fa', '#facc15', '#2dd4bf', '#e879f9',
];

export function getContrastLayerColor(index: number, group?: GroupId): string {
  if (group) {
    const baseHex = GROUPS[group].color;
    // Slight deterministic hue-shift alternative by mixing from palette + group bias
    const palettePick = LAYER_PALETTE[index % LAYER_PALETTE.length];
    return index % 3 === 0 ? baseHex : palettePick;
  }
  return LAYER_PALETTE[index % LAYER_PALETTE.length];
}

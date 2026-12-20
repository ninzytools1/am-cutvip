/**
 * AM Cut — Complete 224-Feature Non-Duplicate 3D Registry
 * 24 existing core 3D studio features + 200 distinct real-time Three.js 3D features
 * (10 categories × 20 unique features each = 200 new + 24 core = 224 unique total).
 */

export type ViewportAspectMode = 'full' | '16:9' | '9:16' | '4:5' | '1:1' | '21:9';

export interface ViewportAspectOption {
  id: ViewportAspectMode;
  label: string;
  shortLabel: string;
  ratio: number | null; // null = adaptive full-width
  exportW: number;
  exportH: number;
  exportW_HQ: number;
  exportH_HQ: number;
}

export const VIEWPORT_ASPECT_OPTIONS: ViewportAspectOption[] = [
  { id: 'full', label: 'Penuh (Auto)', shortLabel: 'Penuh', ratio: null, exportW: 1280, exportH: 720, exportW_HQ: 1920, exportH_HQ: 1080 },
  { id: '16:9', label: '16:9 YouTube', shortLabel: '16:9', ratio: 16 / 9, exportW: 1280, exportH: 720, exportW_HQ: 1920, exportH_HQ: 1080 },
  { id: '9:16', label: '9:16 Reels/TikTok', shortLabel: '9:16', ratio: 9 / 16, exportW: 720, exportH: 1280, exportW_HQ: 1080, exportH_HQ: 1920 },
  { id: '4:5', label: '4:5 Instagram', shortLabel: '4:5', ratio: 4 / 5, exportW: 864, exportH: 1080, exportW_HQ: 1080, exportH_HQ: 1350 },
  { id: '1:1', label: '1:1 Persegi', shortLabel: '1:1', ratio: 1, exportW: 720, exportH: 720, exportW_HQ: 1080, exportH_HQ: 1080 },
  { id: '21:9', label: '21:9 Sinema', shortLabel: '21:9', ratio: 21 / 9, exportW: 1680, exportH: 720, exportW_HQ: 2520, exportH_HQ: 1080 },
];

export function getExportSizeForAspect(
  mode: ViewportAspectMode,
  highQuality: boolean
): { w: number; h: number } {
  const opt = VIEWPORT_ASPECT_OPTIONS.find((o) => o.id === mode) ?? VIEWPORT_ASPECT_OPTIONS[0];
  return highQuality
    ? { w: opt.exportW_HQ, h: opt.exportH_HQ }
    : { w: opt.exportW, h: opt.exportH };
}

export type CatalogCategoryId =
  | 'core'
  | 'geometry'
  | 'optics'
  | 'material'
  | 'lighting'
  | 'architecture'
  | 'particles'
  | 'kinematics'
  | 'color'
  | 'utility'
  | 'style';

export interface CatalogCategoryMeta {
  id: CatalogCategoryId;
  label: string;
  shortLabel: string;
  description: string;
}

export const CATALOG_CATEGORIES: CatalogCategoryMeta[] = [
  { id: 'core', label: 'Fitur Inti 3D (24)', shortLabel: 'Inti 24', description: 'Sistem utama studio 3D yang selalu tersedia di tab Stage/FX/Look/Kamera/Ekspor.' },
  { id: 'geometry', label: 'Geometri & Ekstrusi', shortLabel: 'Geometri', description: 'Deformasi Z-depth, spiral, cembung, lipatan, dan skala 3D per-layer.' },
  { id: 'optics', label: 'Optik & Lensa Kamera', shortLabel: 'Optik', description: 'Panjang fokus lensa (18mm–135mm), sudut kamera dramatis, dan roll sinematik.' },
  { id: 'material', label: 'Material & Permukaan PBR', shortLabel: 'Material', description: 'Kilap clearcoat, logam cair, beludru, relief normal, dan shader mineral.' },
  { id: 'lighting', label: 'Pencahayaan Sinematik', shortLabel: 'Lampu', description: 'Tata lampu Rembrandt, split, sorot atas, strobo konser, dan atmosfer cahaya.' },
  { id: 'architecture', label: 'Arsitektur & Properti 3D', shortLabel: 'Arsitektur', description: 'Objek 3D prosedural tambahan yang bisa ditumpuk bersamaan di panggung.' },
  { id: 'particles', label: 'Partikel & Atmosfer 3D', shortLabel: 'Partikel', description: 'Salju, percikan emas, nebula, kunang-kunang, warp bintang, dan kabut kubah.' },
  { id: 'kinematics', label: 'Gerak & Fisika Dinamis', shortLabel: 'Gerak', description: 'Animasi gravitasi nol, pendulum, anggukan beat, tiupan rambut, dan tempo.' },
  { id: 'color', label: 'Warna, Tone Mapping & BG', shortLabel: 'Warna', description: 'Pipeline ACES/AgX/Reinhard/Cineon, eksposur, warna latar, dan film grade.' },
  { id: 'utility', label: 'Framing & Utilitas 3D', shortLabel: 'Utilitas', description: 'Sumbu XYZ, polar grid, bounding box, rule-of-thirds, mode clay & siluet.' },
  { id: 'style', label: 'Gaya Render Kombo', shortLabel: 'Gaya', description: 'Kombinasi artistik instan sekali klik untuk berbagai nuansa AMV & diorama.' },
];

export interface Catalog3DFeature {
  code: string; // F001..F224
  id: string;
  label: string;
  category: CatalogCategoryId;
  summary: string;
  effectSignature: string;
  isCore?: boolean;
  /** Group exclusivity: activating a feature in the same exclusiveGroup replaces previous in that slot. */
  exclusiveGroup?:
    | 'geo_shape'
    | 'optics_lens'
    | 'material_pbr'
    | 'lighting_rig'
    | 'tone_map'
    | 'exposure'
    | 'bg_color'
    | 'film_grade'
    | 'fog_mode'
    | 'time_scale'
    | 'style_combo';
  /** For style combos: expands into a curated bundle of real 3D feature IDs. */
  bundleIds?: string[];
}

const CORE_FEATURES: Catalog3DFeature[] = [
  { code: 'F001', id: 'core_stage_presets', label: '7 Template Panggung 3D', category: 'core', summary: 'Kota Neon, Kaca Obsidian, Kristal, Cyber Grid, Torii, Sakura, dan Studio Cyc.', effectSignature: 'core:stage_presets', isCore: true },
  { code: 'F002', id: 'core_z_extrusion', label: 'Ekstrusi Kedalaman Z 80 Layer', category: 'core', summary: 'Susunan depth anatomis otomatis dari rambut belakang hingga poni depan.', effectSignature: 'core:z_extrusion', isCore: true },
  { code: 'F003', id: 'core_fan_spread', label: 'Bentang Kipas Z/X', category: 'core', summary: 'Membuka layer karakter menjadi kipas ruang 3D yang dinamis.', effectSignature: 'core:fan_spread', isCore: true },
  { code: 'F004', id: 'core_free_nav', label: 'Navigasi Orbit/Geser/WASD', category: 'core', summary: 'Kontrol kamera bebas dengan mouse, sentuhan, dan tombol WASD/Q-E.', effectSignature: 'core:free_nav', isCore: true },
  { code: 'F005', id: 'core_char_drag', label: 'Geser Karakter Bebas 3D', category: 'core', summary: 'Seret karakter langsung di ruang 3D tanpa mengunci tengah layar.', effectSignature: 'core:char_drag', isCore: true },
  { code: 'F006', id: 'core_floor_reflect', label: 'Refleksi Lantai PBR Real-Time', category: 'core', summary: 'Atur tingkat kilap lantai studio menggunakan RoomEnvironment PMREM.', effectSignature: 'core:floor_reflect', isCore: true },
  { code: 'F007', id: 'core_shatter_fx', label: 'Pecah / Origami / Kristal', category: 'core', summary: 'Animasi pecahan layer 3D lengkap dengan bezel tepi metalik menyala.', effectSignature: 'core:shatter_fx', isCore: true },
  { code: 'F008', id: 'core_idle_motion', label: 'Gerak Idle Nafas & Apung', category: 'core', summary: 'Animasi halus otomatis per kelompok layer saat karakter diam.', effectSignature: 'core:idle_motion', isCore: true },
  { code: 'F009', id: 'core_bpm_pulse', label: 'Reaktor Beat BPM', category: 'core', summary: 'Lampu, skala, dan kedalaman Z berdenyut sinkron BPM 60–200.', effectSignature: 'core:bpm_pulse', isCore: true },
  { code: 'F010', id: 'core_aura_particles', label: 'Aura Bara/Sakura/Matrix/Petir', category: 'core', summary: 'Sistem partikel aura dasar mengelilingi karakter.', effectSignature: 'core:aura_particles', isCore: true },
  { code: 'F011', id: 'core_speedlines', label: 'Terowongan Speed-Lines Anime', category: 'core', summary: 'Garis kecepatan radial 3D untuk adegan aksi.', effectSignature: 'core:speedlines', isCore: true },
  { code: 'F012', id: 'core_shockwave', label: 'Cincin Gelombang Kejut', category: 'core', summary: 'Ripple energi melebar dari pusat panggung mengikuti beat.', effectSignature: 'core:shockwave', isCore: true },
  { code: 'F013', id: 'core_shaders_8', label: '8 Shader Dasar Karakter', category: 'core', summary: 'Asli, Chrome, Hologram, Fresnel, Emas, Cel Toon, Thermal, dan X-Ray.', effectSignature: 'core:shaders_8', isCore: true },
  { code: 'F014', id: 'core_auto_normal', label: 'Auto Normal-Map Sobel', category: 'core', summary: 'Menghasilkan peta normal timbul otomatis dari garis lineart PNG.', effectSignature: 'core:auto_normal', isCore: true },
  { code: 'F015', id: 'core_wireframe', label: 'Overlay Wireframe Mesh', category: 'core', summary: 'Menampilkan garis jaring segitiga pada setiap layer karakter.', effectSignature: 'core:wireframe', isCore: true },
  { code: 'F016', id: 'core_dual_lights', label: 'Dual-Neon Key & Rim Light', category: 'core', summary: 'Dua lampu utama warna bebas dengan kontrol sudut dan auto-putar.', effectSignature: 'core:dual_lights', isCore: true },
  { code: 'F017', id: 'core_props_6', label: '6 Properti Karakter Utama', category: 'core', summary: 'Katana, Sayap, Cincin Rune, Cyber Throne, Pedang Melayang, Holo Arc.', effectSignature: 'core:props_6', isCore: true },
  { code: 'F018', id: 'core_chrome_title', label: 'Teks Judul 3D Krom', category: 'core', summary: 'Teks 3D metalik kustom di atas kepala atau dada dengan ekspor PNG.', effectSignature: 'core:chrome_title', isCore: true },
  { code: 'F019', id: 'core_camera_rigs', label: '7 Rig Kamera AMV + XML Sync', category: 'core', summary: 'Orbit 360, Crash Zoom, Whip Pan, Dutch Drift, Helix, Figure-8, Vertigo.', effectSignature: 'core:camera_rigs', isCore: true },
  { code: 'F020', id: 'core_multishot_timeline', label: 'Timeline Multi-Shot Kamera', category: 'core', summary: 'Simpan banyak shot kamera dengan easing dan ekspor XML Alight Motion.', effectSignature: 'core:multishot_timeline', isCore: true },
  { code: 'F021', id: 'core_audio_visualizer', label: 'Audio Visualizer MP3/WAV/OGG', category: 'core', summary: 'Analisis bass/mid/treble lagu asli menggerakkan lampu & panggung.', effectSignature: 'core:audio_visualizer', isCore: true },
  { code: 'F022', id: 'core_pose_rig', label: 'Pose & Rotasi Grup A–G', category: 'core', summary: 'Atur rotasi 3D dan Z-offset terpisah tiap kelompok anatomi karakter.', effectSignature: 'core:pose_rig', isCore: true },
  { code: 'F023', id: 'core_postfx_anime', label: 'Post-FX Bloom/Vignette/Glitch', category: 'core', summary: 'Efek Bloom glow, RGB Glitch split, CRT Scanline, dan Vignette sinematik.', effectSignature: 'core:postfx_anime', isCore: true },
  { code: 'F024', id: 'core_webm_alpha_export', label: 'Ekspor WebM Chroma & Transparan', category: 'core', summary: 'Rekam video Stage Asli, Green Screen, Blue Screen, atau Transparan Alpha.', effectSignature: 'core:webm_alpha_export', isCore: true },
  { code: 'F225', id: 'core_export_glb_obj', label: 'Ekspor Model 3D (.GLB / .OBJ)', category: 'core', summary: 'Unduh karakter 80 layer & properti 3D menjadi file glTF/OBJ untuk Blender & Unity.', effectSignature: 'core:export_glb_obj', isCore: true },
];

const GEOMETRY_FEATURES: Catalog3DFeature[] = [
  { code: 'F025', id: 'geo_z_ribbon', label: 'Pita Gelombang Z', category: 'geometry', summary: 'Susunan depth layer bergelombang halus menyerupai pita sinus 3D.', effectSignature: 'geo:z_ribbon', exclusiveGroup: 'geo_shape' },
  { code: 'F026', id: 'geo_spiral_depth', label: 'Tangga Spiral Z', category: 'geometry', summary: 'Menarik setiap layer membentuk tangga spiral ke belakang ruang.', effectSignature: 'geo:spiral_depth', exclusiveGroup: 'geo_shape' },
  { code: 'F027', id: 'geo_dome_bulge', label: 'Cembung Lensa 3D', category: 'geometry', summary: 'Mendorong bagian tengah karakter menonjol cembung ke arah kamera.', effectSignature: 'geo:dome_bulge', exclusiveGroup: 'geo_shape' },
  { code: 'F028', id: 'geo_concave_bowl', label: 'Cekung Panggung', category: 'geometry', summary: 'Melengkungkan tepi karakter ke depan seperti layar teater cekung.', effectSignature: 'geo:concave_bowl', exclusiveGroup: 'geo_shape' },
  { code: 'F029', id: 'geo_tilt_cascade', label: 'Kemiringan Kaskade X', category: 'geometry', summary: 'Setiap potongan miring bertahap pada sumbu X membentuk efek kaskade.', effectSignature: 'geo:tilt_cascade', exclusiveGroup: 'geo_shape' },
  { code: 'F030', id: 'geo_accordion_fold', label: 'Lipatan Akordeon Y', category: 'geometry', summary: 'Menekuk layer selang-seling kiri dan kanan seperti kertas lipat.', effectSignature: 'geo:accordion_fold', exclusiveGroup: 'geo_shape' },
  { code: 'F031', id: 'geo_twist_helix', label: 'Puntir Heliks Vertikal', category: 'geometry', summary: 'Memuntir urutan layer sepanjang tinggi karakter untuk efek dinamis.', effectSignature: 'geo:twist_helix', exclusiveGroup: 'geo_shape' },
  { code: 'F032', id: 'geo_fan_arc', label: 'Kipas Melengkung 3D', category: 'geometry', summary: 'Menyusun layer melingkar pada busur setengah lingkaran.', effectSignature: 'geo:fan_arc', exclusiveGroup: 'geo_shape' },
  { code: 'F033', id: 'geo_step_iso', label: 'Tangga Teras Isometrik', category: 'geometry', summary: 'Membagi kedalaman Z menjadi 5 tingkat teras tegas.', effectSignature: 'geo:step_iso', exclusiveGroup: 'geo_shape' },
  { code: 'F034', id: 'geo_vortex_pull', label: 'Tarikan Pusaran Tengah', category: 'geometry', summary: 'Menarik layer berputar masuk membentuk efek hisapan pusaran.', effectSignature: 'geo:vortex_pull', exclusiveGroup: 'geo_shape' },
  { code: 'F035', id: 'geo_slab_thick', label: 'Lempeng Bevel Tebal', category: 'geometry', summary: 'Memunculkan lapisan tepi metalik belakang sebagai ketebalan fisik.', effectSignature: 'geo:slab_thick' },
  { code: 'F036', id: 'geo_shear_slash', label: 'Irisan Geser Diagonal', category: 'geometry', summary: 'Menggeser layer atas dan bawah berlawanan arah secara diagonal.', effectSignature: 'geo:shear_slash' },
  { code: 'F037', id: 'geo_split_mirror', label: 'Belah Simetri Tengah', category: 'geometry', summary: 'Membuka celah dramatis antara sisi kiri dan kanan karakter.', effectSignature: 'geo:split_mirror' },
  { code: 'F038', id: 'geo_layer_scale_persp', label: 'Perspektif Hiper Z', category: 'geometry', summary: 'Memperbesar efek kedalaman perspektif depan vs belakang.', effectSignature: 'geo:layer_scale_persp' },
  { code: 'F039', id: 'geo_crown_halo_pop', label: 'Pop Mahkota & Poni', category: 'geometry', summary: 'Menonjolkan grup rambut atas/poni lebih maju ke depan kamera.', effectSignature: 'geo:crown_halo_pop' },
  { code: 'F040', id: 'geo_eye_parallax_boost', label: 'Paralaks Mata Ekstra', category: 'geometry', summary: 'Menarik fitur wajah & mata lebih dalam agar paralaks terasa hidup.', effectSignature: 'geo:eye_parallax_boost' },
  { code: 'F041', id: 'geo_weapon_float_back', label: 'Ekspansi Rambut Blkg', category: 'geometry', summary: 'Mendorong lapisan rambut belakang lebih jauh ke kedalaman ruang.', effectSignature: 'geo:weapon_float_back' },
  { code: 'F042', id: 'geo_low_stance_tilt', label: 'Kuda-Kuda Rendah', category: 'geometry', summary: 'Mencondongkan postur karakter sedikit ke depan bergaya siap aksi.', effectSignature: 'geo:low_stance_tilt' },
  { code: 'F043', id: 'geo_giant_scale', label: 'Skala Raksasa 1.28×', category: 'geometry', summary: 'Memperbesar karakter memenuhi frame secara heroik.', effectSignature: 'geo:giant_scale' },
  { code: 'F044', id: 'geo_mini_diorama', label: 'Skala Diorama 0.72×', category: 'geometry', summary: 'Mengecilkan karakter menjadi ukuran figur koleksi di meja panggung.', effectSignature: 'geo:mini_diorama' },
];

const OPTICS_FEATURES: Catalog3DFeature[] = [
  { code: 'F045', id: 'opt_fisheye_18mm', label: 'Lensa Fisheye 18mm', category: 'optics', summary: 'Sudut pandang sangat lebar (FOV 78°) untuk efek aksi dramatis.', effectSignature: 'opt:fisheye_18mm', exclusiveGroup: 'optics_lens' },
  { code: 'F046', id: 'opt_wide_24mm', label: 'Lensa Wide 24mm', category: 'optics', summary: 'Sudut lebar sinematik (FOV 64°) menampilkan ruang panggung luas.', effectSignature: 'opt:wide_24mm', exclusiveGroup: 'optics_lens' },
  { code: 'F047', id: 'opt_cinema_35mm', label: 'Lensa Sinema 35mm', category: 'optics', summary: 'Fokus film klasik (FOV 48°) seimbang antara karakter & latar.', effectSignature: 'opt:cinema_35mm', exclusiveGroup: 'optics_lens' },
  { code: 'F048', id: 'opt_portrait_85mm', label: 'Lensa Portrait 85mm', category: 'optics', summary: 'Kompresi latar elegan (FOV 28°) menonjolkan detail wajah.', effectSignature: 'opt:portrait_85mm', exclusiveGroup: 'optics_lens' },
  { code: 'F049', id: 'opt_tele_135mm', label: 'Telefoto 135mm', category: 'optics', summary: 'Kompresi perspektif tajam (FOV 18°) bergaya anime film.', effectSignature: 'opt:tele_135mm', exclusiveGroup: 'optics_lens' },
  { code: 'F050', id: 'opt_macro_closeup', label: 'Close-Up Makro Wajah', category: 'optics', summary: 'Mengarahkan kamera sangat dekat ke kepala dan mata karakter.', effectSignature: 'opt:macro_closeup', exclusiveGroup: 'optics_lens' },
  { code: 'F051', id: 'opt_low_hero', label: 'Sudut Bawah Heroik', category: 'optics', summary: 'Kamera menengadah dari bawah agar karakter tampak gagah.', effectSignature: 'opt:low_hero', exclusiveGroup: 'optics_lens' },
  { code: 'F052', id: 'opt_high_drone', label: 'Sudut Atas Drone', category: 'optics', summary: 'Tampilan 3/4 dari atas memperlihatkan lantai panggung dan orbit.', effectSignature: 'opt:high_drone', exclusiveGroup: 'optics_lens' },
  { code: 'F053', id: 'opt_birds_eye', label: 'Mata Burung Vertikal', category: 'optics', summary: 'Sudut tinggi curam dari puncak panggung melihat ke bawah.', effectSignature: 'opt:birds_eye', exclusiveGroup: 'optics_lens' },
  { code: 'F054', id: 'opt_worms_eye', label: 'Mata Cacing Ekstrem', category: 'optics', summary: 'Kamera menempel dekat lantai mengarah ke langit-langit panggung.', effectSignature: 'opt:worms_eye', exclusiveGroup: 'optics_lens' },
  { code: 'F055', id: 'opt_over_shoulder', label: 'Framing Over-Shoulder', category: 'optics', summary: 'Komposisi bahu miring samping untuk dialog atau intro musik.', effectSignature: 'opt:over_shoulder', exclusiveGroup: 'optics_lens' },
  { code: 'F056', id: 'opt_dutch_left', label: 'Roll Dutch Kiri -11°', category: 'optics', summary: 'Memiringkan horizon kamera ke kiri untuk ketegangan visual.', effectSignature: 'opt:dutch_left' },
  { code: 'F057', id: 'opt_dutch_right', label: 'Roll Dutch Kanan +11°', category: 'optics', summary: 'Memiringkan horizon kamera ke kanan bergaya edit AMV.', effectSignature: 'opt:dutch_right' },
  { code: 'F058', id: 'opt_dutch_extreme', label: 'Roll Aksi Ekstrem +22°', category: 'optics', summary: 'Kemiringan tajam untuk klimaks drop musik.', effectSignature: 'opt:dutch_extreme' },
  { code: 'F059', id: 'opt_iso_sim', label: 'Simulasi Isometrik', category: 'optics', summary: 'Telefoto jauh menyerupai proyeksi isometrik diorama 3D.', effectSignature: 'opt:iso_sim', exclusiveGroup: 'optics_lens' },
  { code: 'F060', id: 'opt_side_profile_l', label: 'Profil Samping Kiri', category: 'optics', summary: 'Menyorot ketebalan 3D layer langsung dari sisi kiri 72°.', effectSignature: 'opt:side_profile_l', exclusiveGroup: 'optics_lens' },
  { code: 'F061', id: 'opt_side_profile_r', label: 'Profil Samping Kanan', category: 'optics', summary: 'Menyorot ketebalan 3D layer langsung dari sisi kanan 72°.', effectSignature: 'opt:side_profile_r', exclusiveGroup: 'optics_lens' },
  { code: 'F062', id: 'opt_back_silhouette', label: 'Sudut Belakang Dramatis', category: 'optics', summary: 'Melihat karakter dari belakang menuju sorotan rim light.', effectSignature: 'opt:back_silhouette', exclusiveGroup: 'optics_lens' },
  { code: 'F063', id: 'opt_establishing_far', label: 'Establishing Shot Jauh', category: 'optics', summary: 'Mundur jauh untuk memamerkan keseluruhan arsitektur panggung.', effectSignature: 'opt:establishing_far', exclusiveGroup: 'optics_lens' },
  { code: 'F064', id: 'opt_full_body_center', label: 'Bingkai Full-Body Pas', category: 'optics', summary: 'Jarak seimbang menampakkan kepala hingga kaki tepat di tengah.', effectSignature: 'opt:full_body_center', exclusiveGroup: 'optics_lens' },
];

const MATERIAL_FEATURES: Catalog3DFeature[] = [
  { code: 'F065', id: 'mat_gloss_lacquer', label: 'Pernis Kilap Tinggi', category: 'material', summary: 'Lapisan clearcoat tebal memantulkan cahaya studio dengan tajam.', effectSignature: 'mat:gloss_lacquer', exclusiveGroup: 'material_pbr' },
  { code: 'F066', id: 'mat_matte_vinyl', label: 'Vinyl Doff Halus', category: 'material', summary: 'Permukaan lembut bebas kilap menyerupai figure vinyl.', effectSignature: 'mat:matte_vinyl', exclusiveGroup: 'material_pbr' },
  { code: 'F067', id: 'mat_brushed_steel', label: 'Baja Sikat Metalik', category: 'material', summary: 'Metalness tinggi dengan kekasaran sedang ala baja industri.', effectSignature: 'mat:brushed_steel', exclusiveGroup: 'material_pbr' },
  { code: 'F068', id: 'mat_liquid_mercury', label: 'Raksa Cair Cermin', category: 'material', summary: 'Refleksi cermin logam cair ekstrem pada seluruh permukaan.', effectSignature: 'mat:liquid_mercury', exclusiveGroup: 'material_pbr' },
  { code: 'F069', id: 'mat_frosted_acrylic', label: 'Akrilik Buram Es', category: 'material', summary: 'Tampilan lembut semi-kabut seperti standee akrilik.', effectSignature: 'mat:frosted_acrylic', exclusiveGroup: 'material_pbr' },
  { code: 'F070', id: 'mat_velvet_sheen', label: 'Kain Beludru Lembut', category: 'material', summary: 'Kilau tepi kain sheen hangat untuk gaya editorial lembut.', effectSignature: 'mat:velvet_sheen', exclusiveGroup: 'material_pbr' },
  { code: 'F071', id: 'mat_ceramic_glaze', label: 'Keramik Glasir', category: 'material', summary: 'Pantulan studio halus seperti patung porselen glasir.', effectSignature: 'mat:ceramic_glaze', exclusiveGroup: 'material_pbr' },
  { code: 'F072', id: 'mat_obsidian_stone', label: 'Batu Obsidian Gelap', category: 'material', summary: 'Nada gelap pekat dengan tepi refleksi tajam.', effectSignature: 'mat:obsidian_stone', exclusiveGroup: 'material_pbr' },
  { code: 'F073', id: 'mat_neon_emissive', label: 'Pendar Neon Diri', category: 'material', summary: 'Seluruh karakter memancarkan bias emissive cyan elektrik.', effectSignature: 'mat:neon_emissive', exclusiveGroup: 'material_pbr' },
  { code: 'F074', id: 'mat_solar_amber', label: 'Kilau Amber Emas', category: 'material', summary: 'Nuansa logam emas hangat dengan pantulan matahari.', effectSignature: 'mat:solar_amber', exclusiveGroup: 'material_pbr' },
  { code: 'F075', id: 'mat_deep_relief', label: 'Relief Normal Dalam', category: 'material', summary: 'Menaikkan kekuatan normal-map hingga 1.55 agar kontur menonjol.', effectSignature: 'mat:deep_relief' },
  { code: 'F076', id: 'mat_flat_smooth', label: 'Permukaan Rata Halus', category: 'material', summary: 'Melembutkan relief normal untuk tampilan anime bersih.', effectSignature: 'mat:flat_smooth' },
  { code: 'F077', id: 'mat_pearl_irid', label: 'Mutiara Iridescent', category: 'material', summary: 'Pantulan pelangi mutiara lembut di setiap sudut lampu.', effectSignature: 'mat:pearl_irid', exclusiveGroup: 'material_pbr' },
  { code: 'F078', id: 'mat_jade_mineral', label: 'Batu Giok Zamrud', category: 'material', summary: 'Kilap mineral hijau giok mewah dengan clearcoat bersih.', effectSignature: 'mat:jade_mineral', exclusiveGroup: 'material_pbr' },
  { code: 'F079', id: 'mat_rose_quartz', label: 'Kuarsa Merah Muda', category: 'material', summary: 'Tint pink kristal lembut dengan sorotan mengilap.', effectSignature: 'mat:rose_quartz', exclusiveGroup: 'material_pbr' },
  { code: 'F080', id: 'mat_copper_patina', label: 'Tembaga Patina', category: 'material', summary: 'Warna logam tembaga hangat klasik bergaya steampunk.', effectSignature: 'mat:copper_patina', exclusiveGroup: 'material_pbr' },
  { code: 'F081', id: 'mat_blueprint_solid', label: 'Biru Cetak Biru', category: 'material', summary: 'Gaya teknis blueprint biru elektrik seragam.', effectSignature: 'mat:blueprint_solid', exclusiveGroup: 'material_pbr' },
  { code: 'F082', id: 'mat_chalk_sketch', label: 'Kapur Sketsa Abu', category: 'material', summary: 'Tekstur kapur matte netral untuk pratinjau bentuk 3D.', effectSignature: 'mat:chalk_sketch', exclusiveGroup: 'material_pbr' },
  { code: 'F083', id: 'mat_ember_core', label: 'Inti Bara Merah', category: 'material', summary: 'Pendar merah-oranye panas menyinari seluruh potongan layer.', effectSignature: 'mat:ember_core', exclusiveGroup: 'material_pbr' },
  { code: 'F084', id: 'mat_mirror_rim_glow', label: 'Rim Bevel Menyala', category: 'material', summary: 'Menguatkan nyala tepi metalik belakang saat deformasi aktif.', effectSignature: 'mat:mirror_rim_glow' },
];

const LIGHTING_FEATURES: Catalog3DFeature[] = [
  { code: 'F085', id: 'lit_three_point', label: 'Studio 3-Titik Klasik', category: 'lighting', summary: 'Keseimbangan key, fill, dan rim light ala studio fotografi.', effectSignature: 'lit:three_point', exclusiveGroup: 'lighting_rig' },
  { code: 'F086', id: 'lit_rembrandt', label: 'Kontras Rembrandt', category: 'lighting', summary: 'Cahaya samping 60° dramatis dengan bayangan sisi yang kuat.', effectSignature: 'lit:rembrandt', exclusiveGroup: 'lighting_rig' },
  { code: 'F087', id: 'lit_split_drama', label: 'Split Light 90°', category: 'lighting', summary: 'Membagi dua sisi karakter dengan warna hangat dan dingin ekstrem.', effectSignature: 'lit:split_drama', exclusiveGroup: 'lighting_rig' },
  { code: 'F088', id: 'lit_back_rim_strong', label: 'Rim Belakang Kuat', category: 'lighting', summary: 'Siluet tepi bercahaya tajam memisahkan karakter dari latar.', effectSignature: 'lit:back_rim_strong', exclusiveGroup: 'lighting_rig' },
  { code: 'F089', id: 'lit_top_spotlight', label: 'Sorot Atas Panggung', category: 'lighting', summary: 'Lampu sorot fokus dari atas kepala bergaya konser solo.', effectSignature: 'lit:top_spotlight', exclusiveGroup: 'lighting_rig' },
  { code: 'F090', id: 'lit_under_horror', label: 'Sorot Bawah Horor', category: 'lighting', summary: 'Lampu naik dari lantai hijau-merah menciptakan kesan misterius.', effectSignature: 'lit:under_horror', exclusiveGroup: 'lighting_rig' },
  { code: 'F091', id: 'lit_golden_hour', label: 'Senja Emas Hangat', category: 'lighting', summary: 'Cahaya oranye rendah berpadu bayangan biru tua.', effectSignature: 'lit:golden_hour', exclusiveGroup: 'lighting_rig' },
  { code: 'F092', id: 'lit_moon_blue', label: 'Bulan Biru Malam', category: 'lighting', summary: 'Sinar perak-biru sejuk dengan suasana malam tenang.', effectSignature: 'lit:moon_blue', exclusiveGroup: 'lighting_rig' },
  { code: 'F093', id: 'lit_cyber_magenta', label: 'Neon Cyan-Magenta Kuat', category: 'lighting', summary: 'Intensitas neon ganda tinggi untuk efek cyberpunk maksimal.', effectSignature: 'lit:cyber_magenta', exclusiveGroup: 'lighting_rig' },
  { code: 'F094', id: 'lit_matrix_green', label: 'Sorot Hijau Digital', category: 'lighting', summary: 'Dominasi lampu hijau neon fosfor dan rim emerald gelap.', effectSignature: 'lit:matrix_green', exclusiveGroup: 'lighting_rig' },
  { code: 'F095', id: 'lit_volcanic_fire', label: 'Lahar Vulkanik', category: 'lighting', summary: 'Cahaya merah bara dan emas menyala dari samping bawah.', effectSignature: 'lit:volcanic_fire', exclusiveGroup: 'lighting_rig' },
  { code: 'F096', id: 'lit_arctic_aurora', label: 'Aurora Kutub Utara', category: 'lighting', summary: 'Perpaduan cahaya teal dan ungu berayun lembut.', effectSignature: 'lit:arctic_aurora', exclusiveGroup: 'lighting_rig' },
  { code: 'F097', id: 'lit_high_key_white', label: 'Studio Putih High-Key', category: 'lighting', summary: 'Pencahayaan bersih terang merata ala katalog produk.', effectSignature: 'lit:high_key_white', exclusiveGroup: 'lighting_rig' },
  { code: 'F098', id: 'lit_low_key_noir', label: 'Film Noir Low-Key', category: 'lighting', summary: 'Minim fill light dengan kontras hitam-putih tajam.', effectSignature: 'lit:low_key_noir', exclusiveGroup: 'lighting_rig' },
  { code: 'F099', id: 'lit_pastel_dream', label: 'Pastel Dream Anime', category: 'lighting', summary: 'Cahaya merah muda lembut dan biru langit menenangkan.', effectSignature: 'lit:pastel_dream', exclusiveGroup: 'lighting_rig' },
  { code: 'F100', id: 'lit_laser_cross', label: 'Silang Laser Panggung', category: 'lighting', summary: 'Lampu berputar cepat menyapu sisi kiri dan kanan panggung.', effectSignature: 'lit:laser_cross' },
  { code: 'F101', id: 'lit_pulse_strobe', label: 'Strobo Konser Lambat', category: 'lighting', summary: 'Denyut kilat cahaya ritmis memberi nuansa panggung live.', effectSignature: 'lit:pulse_strobe' },
  { code: 'F102', id: 'lit_warm_candle', label: 'Lentera Berkedip', category: 'lighting', summary: 'Cahaya hangat bergetar lembut seperti nyala lilin.', effectSignature: 'lit:warm_candle' },
  { code: 'F103', id: 'lit_eclipse_halo', label: 'Gerhana Halo Gelap', category: 'lighting', summary: 'Mematikan lampu depan dan menguatkan halo belakang ekstrem.', effectSignature: 'lit:eclipse_halo', exclusiveGroup: 'lighting_rig' },
  { code: 'F104', id: 'lit_biolum_deep', label: 'Bioluminesens Laut', category: 'lighting', summary: 'Cahaya biru kehijauan misterius dari bawah permukaan.', effectSignature: 'lit:biolum_deep', exclusiveGroup: 'lighting_rig' },
];

const ARCHITECTURE_FEATURES: Catalog3DFeature[] = [
  { code: 'F105', id: 'arch_hex_platform', label: 'Panggung Heksagon', category: 'architecture', summary: 'Alas podium segi enam metalik dengan cincin neon tepi.', effectSignature: 'arch:hex_platform' },
  { code: 'F106', id: 'arch_holo_rings_triple', label: '3 Cincin Giroskop', category: 'architecture', summary: 'Tiga cincin torus miring berputar mengelilingi karakter.', effectSignature: 'arch:holo_rings_triple' },
  { code: 'F107', id: 'arch_floating_monoliths', label: '6 Monolit Melayang', category: 'architecture', summary: 'Batu pilar obsidian geometris melayang di sekitar panggung.', effectSignature: 'arch:floating_monoliths' },
  { code: 'F108', id: 'arch_neon_arch_gate', label: 'Gerbang Lengkungan Neon', category: 'architecture', summary: 'Portal busur besar menyala di belakang karakter.', effectSignature: 'arch:neon_arch_gate' },
  { code: 'F109', id: 'arch_pillar_colonnade', label: 'Pilar Kolonade Klasik', category: 'architecture', summary: 'Barisan pilar simetris kiri dan kanan memberi kedalaman ruang.', effectSignature: 'arch:pillar_colonnade' },
  { code: 'F110', id: 'arch_floating_cubes', label: 'Kluster Kubus Energi', category: 'architecture', summary: 'Kubus-kubus neon kecil berputar membentuk orbit 3D.', effectSignature: 'arch:floating_cubes' },
  { code: 'F111', id: 'arch_octa_crystals', label: 'Kristal Oktahedron Kembar', category: 'architecture', summary: 'Dua kristal mengilap besar melayang mengapit bahu.', effectSignature: 'arch:octa_crystals' },
  { code: 'F112', id: 'arch_laser_beams_x', label: '4 Sinar Laser Silang', category: 'architecture', summary: 'Sinar kerucut neon diagonal melintasi belakang panggung.', effectSignature: 'arch:laser_beams_x' },
  { code: 'F113', id: 'arch_step_pedestal', label: 'Podium 3-Tingkat', category: 'architecture', summary: 'Undakan bundar bertingkat dengan list cahaya tipis.', effectSignature: 'arch:step_pedestal' },
  { code: 'F114', id: 'arch_star_icosa', label: 'Icosahedron Wireframe', category: 'architecture', summary: 'Bola geometris transparan raksasa berputar perlahan.', effectSignature: 'arch:star_icosa' },
  { code: 'F115', id: 'arch_cyber_gate_frames', label: 'Lorong Bingkai Cyber', category: 'architecture', summary: 'Empat bingkai persegi panjang perspektif mundur ke belakang.', effectSignature: 'arch:cyber_gate_frames' },
  { code: 'F116', id: 'arch_orbit_shards', label: 'Pecahan Kaca Orbit', category: 'architecture', summary: 'Serpihan prisma tipis berputar cepat mengelilingi karakter.', effectSignature: 'arch:orbit_shards' },
  { code: 'F117', id: 'arch_data_towers', label: 'Menara Data Latar', category: 'architecture', summary: 'Siluet gedung cyber rendah-tinggi dengan garis neon vertikal.', effectSignature: 'arch:data_towers' },
  { code: 'F118', id: 'arch_floating_discs', label: 'Cakram Reflektif Orbit', category: 'architecture', summary: 'Cakram metalik melayang di sisi kiri/kanan pada ketinggian berbeda.', effectSignature: 'arch:floating_discs' },
  { code: 'F119', id: 'arch_helix_dna', label: 'Spiral Energi Ganda', category: 'architecture', summary: 'Dua rangkaian node energi melilit ke atas seperti heliks DNA.', effectSignature: 'arch:helix_dna' },
  { code: 'F120', id: 'arch_prism_array', label: 'Deret Prisma Segitiga', category: 'architecture', summary: 'Deretan prisma piramida berdiri membingkai latar panggung.', effectSignature: 'arch:prism_array' },
  { code: 'F121', id: 'arch_horizon_sun', label: 'Matahari Retrowave', category: 'architecture', summary: 'Piringan matahari gradasi retro besar di cakrawala belakang.', effectSignature: 'arch:horizon_sun' },
  { code: 'F122', id: 'arch_cross_floor_bars', label: 'Bilah Lantai LED', category: 'architecture', summary: 'Bilah lampu memanjang di lantai mengarah ke tengah panggung.', effectSignature: 'arch:cross_floor_bars' },
  { code: 'F123', id: 'arch_halo_crown_3d', label: 'Mahkota Halo 3D', category: 'architecture', summary: 'Cincin halo berduri kristal mengambang di belakang kepala.', effectSignature: 'arch:halo_crown_3d' },
  { code: 'F124', id: 'arch_wire_sphere_cage', label: 'Sangkar Bola Geodesik', category: 'architecture', summary: 'Kubah kawat geometris menyelubungi seluruh panggung 3D.', effectSignature: 'arch:wire_sphere_cage' },
];

const PARTICLE_FEATURES: Catalog3DFeature[] = [
  { code: 'F125', id: 'pt_snow_drift', label: 'Salju Turun Halus', category: 'particles', summary: 'Butiran salju putih melayang pelan tertiup angin samping.', effectSignature: 'pt:snow_drift' },
  { code: 'F126', id: 'pt_golden_sparks', label: 'Percikan Emas Naik', category: 'particles', summary: 'Bara api emas berkilau terbang ke atas dari lantai.', effectSignature: 'pt:golden_sparks' },
  { code: 'F127', id: 'pt_cyan_rain_heavy', label: 'Hujan Cyan Deras', category: 'particles', summary: 'Garis hujan neon vertikal jatuh cepat di ruang 3D.', effectSignature: 'pt:cyan_rain_heavy' },
  { code: 'F128', id: 'pt_violet_nebula', label: 'Debu Nebula Ungu', category: 'particles', summary: 'Awan partikel ungu lembut berputar lambat di latar.', effectSignature: 'pt:violet_nebula' },
  { code: 'F129', id: 'pt_fireflies', label: 'Kunang-Kunang Melayang', category: 'particles', summary: 'Titik cahaya hijau-emas bergerak melengkung organik.', effectSignature: 'pt:fireflies' },
  { code: 'F130', id: 'pt_ash_fall', label: 'Abu Vulkanik Jatuh', category: 'particles', summary: 'Serpihan abu gelap melayang turun menambah atmosfer epik.', effectSignature: 'pt:ash_fall' },
  { code: 'F131', id: 'pt_bubble_rise', label: 'Gelembung Cahaya Naik', category: 'particles', summary: 'Bola kaca mini naik bergoyang lembut dari bawah panggung.', effectSignature: 'pt:bubble_rise' },
  { code: 'F132', id: 'pt_starfield_warp', label: 'Bintang Warp Melaju', category: 'particles', summary: 'Medan bintang 3D melesat cepat ke arah kamera.', effectSignature: 'pt:starfield_warp' },
  { code: 'F133', id: 'pt_confetti_neon', label: 'Konfeti Neon Berputar', category: 'particles', summary: 'Lembaran konfeti warna-warni turun berputar meriah.', effectSignature: 'pt:confetti_neon' },
  { code: 'F134', id: 'pt_binary_stream', label: 'Aliran Data Vertikal', category: 'particles', summary: 'Garis-garis pendek hijau matrix turun teratur di latar.', effectSignature: 'pt:binary_stream' },
  { code: 'F135', id: 'pt_crystal_dust', label: 'Serbuk Kristal Berkilau', category: 'particles', summary: 'Debu berlian biru-putih mengapung statis berkedip.', effectSignature: 'pt:crystal_dust' },
  { code: 'F136', id: 'pt_energy_orbs', label: 'Bola Energi Orbit', category: 'particles', summary: 'Orbs bercahaya besar mengitari pinggang karakter.', effectSignature: 'pt:energy_orbs' },
  { code: 'F137', id: 'pt_blood_petals', label: 'Kelopak Merah Gelap', category: 'particles', summary: 'Kelopak bunga crimson terbang miring dramatis.', effectSignature: 'pt:blood_petals' },
  { code: 'F138', id: 'pt_mist_layers', label: 'Kabut Rendah Lantai', category: 'particles', summary: 'Lapisan partikel lebar berkabut menyapu tepat di atas lantai.', effectSignature: 'pt:mist_layers' },
  { code: 'F139', id: 'pt_laser_motes', label: 'Partikel Laser Diagonal', category: 'particles', summary: 'Jejak partikel tajam melintas cepat dari sudut atas.', effectSignature: 'pt:laser_motes' },
  { code: 'F140', id: 'pt_fog_dense_vault', label: 'Kabut Kubah Pekat', category: 'particles', summary: 'Mempertebal kabut ruang untuk ilusi kedalaman misterius.', effectSignature: 'pt:fog_dense_vault', exclusiveGroup: 'fog_mode' },
  { code: 'F141', id: 'pt_fog_clear_crisp', label: 'Atmosfer Jernih 0%', category: 'particles', summary: 'Menghilangkan seluruh kabut agar latar terlihat sangat tajam.', effectSignature: 'pt:fog_clear_crisp', exclusiveGroup: 'fog_mode' },
  { code: 'F142', id: 'pt_horizon_haze_pink', label: 'Kabut Cakrawala Pink', category: 'particles', summary: 'Mewarnai kabut atmosfer dengan gradasi merah muda senja.', effectSignature: 'pt:horizon_haze_pink', exclusiveGroup: 'fog_mode' },
  { code: 'F143', id: 'pt_horizon_haze_gold', label: 'Kabut Cakrawala Emas', category: 'particles', summary: 'Mewarnai kabut atmosfer dengan nuansa debu emas.', effectSignature: 'pt:horizon_haze_gold', exclusiveGroup: 'fog_mode' },
  { code: 'F144', id: 'pt_horizon_haze_teal', label: 'Kabut Cakrawala Teal', category: 'particles', summary: 'Mewarnai kabut atmosfer dengan warna biru laut teal.', effectSignature: 'pt:horizon_haze_teal', exclusiveGroup: 'fog_mode' },
];

const KINEMATICS_FEATURES: Catalog3DFeature[] = [
  { code: 'F145', id: 'kin_zero_gravity', label: 'Gravitasi Nol', category: 'kinematics', summary: 'Karakter melayang naik-turun dan miring lembut tanpa bobot.', effectSignature: 'kin:zero_gravity' },
  { code: 'F146', id: 'kin_heartbeat_zoom', label: 'Denyut Jantung Skala', category: 'kinematics', summary: 'Skala karakter berdetak ritmis dua tahap seperti detak jantung.', effectSignature: 'kin:heartbeat_zoom' },
  { code: 'F147', id: 'kin_pendulum_sway', label: 'Ayunan Pendulum', category: 'kinematics', summary: 'Seluruh rig berayun ke kiri dan kanan seperti bandul halus.', effectSignature: 'kin:pendulum_sway' },
  { code: 'F148', id: 'kin_orbit_figure8', label: 'Gerak Angka-8', category: 'kinematics', summary: 'Karakter bergerak halus membentuk lintasan angka delapan.', effectSignature: 'kin:orbit_figure8' },
  { code: 'F149', id: 'kin_bounce_step', label: 'Pantulan Langkah Ritmis', category: 'kinematics', summary: 'Pergerakan naik-turun berenergi mengikuti tempo musik.', effectSignature: 'kin:bounce_step' },
  { code: 'F150', id: 'kin_head_nod_beat', label: 'Anggukan Kepala (A–C)', category: 'kinematics', summary: 'Kelompok kepala & rambut mengangguk halus ke irama.', effectSignature: 'kin:head_nod_beat' },
  { code: 'F151', id: 'kin_head_tilt_cute', label: 'Miring Kepala Ekspresif', category: 'kinematics', summary: 'Kepala miring lembut kiri-kanan menambah kesan hidup.', effectSignature: 'kin:head_tilt_cute' },
  { code: 'F152', id: 'kin_shoulder_breath', label: 'Bahu Nafas (E–F)', category: 'kinematics', summary: 'Dada dan lengan mengembang lembut mengikuti siklus nafas.', effectSignature: 'kin:shoulder_breath' },
  { code: 'F153', id: 'kin_hair_breeze', label: 'Tiupan Angin Rambut', category: 'kinematics', summary: 'Rambut grup A–B bergoyang terbawa hembusan angin samping.', effectSignature: 'kin:hair_breeze' },
  { code: 'F154', id: 'kin_float_spiral', label: 'Apung Spiral Halus', category: 'kinematics', summary: 'Posisi melayang berputar membentuk lingkaran vertikal kecil.', effectSignature: 'kin:float_spiral' },
  { code: 'F155', id: 'kin_micro_tremor', label: 'Getar Mikro Tegang', category: 'kinematics', summary: 'Getaran cepat sangat kecil ala adegan aura meledak.', effectSignature: 'kin:micro_tremor' },
  { code: 'F156', id: 'kin_slow_motion', label: 'Gerak Lambat 0.35×', category: 'kinematics', summary: 'Memperlambat seluruh simulasi 3D menjadi slow-motion sinematik.', effectSignature: 'kin:slow_motion', exclusiveGroup: 'time_scale' },
  { code: 'F157', id: 'kin_hyper_tempo', label: 'Tempo Cepat 2.0×', category: 'kinematics', summary: 'Mempercepat animasi panggung, partikel, dan rotasi 2 kali lipat.', effectSignature: 'kin:hyper_tempo', exclusiveGroup: 'time_scale' },
  { code: 'F158', id: 'kin_hover_tilt', label: 'Miring Melayang Dinamis', category: 'kinematics', summary: 'Kemiringan X-Z mengikuti kecepatan gerakan melayang.', effectSignature: 'kin:hover_tilt' },
  { code: 'F159', id: 'kin_rock_concert', label: 'Goyang Konser Enerjik', category: 'kinematics', summary: 'Ayunan depan-belakang bertenaga untuk musik rock/EDM.', effectSignature: 'kin:rock_concert' },
  { code: 'F160', id: 'kin_combat_ready', label: 'Sikap Siap Tempur', category: 'kinematics', summary: 'Gerakan kuda-kuda merendah dengan ayunan waspada.', effectSignature: 'kin:combat_ready' },
  { code: 'F161', id: 'kin_spin_slow_360', label: 'Putar Karakter 360°', category: 'kinematics', summary: 'Memutar karakter perlahan tanpa henti memamerkan sisi 3D.', effectSignature: 'kin:spin_slow_360' },
  { code: 'F162', id: 'kin_spin_reverse', label: 'Putar Balik Arah (-1×)', category: 'kinematics', summary: 'Membalik arah putaran karakter dan properti ke berlawanan.', effectSignature: 'kin:spin_reverse' },
  { code: 'F163', id: 'kin_dolly_breathe', label: 'Nafas Jarak Kamera', category: 'kinematics', summary: 'Mendorong dan menarik maju-mundur halus sepanjang sumbu Z.', effectSignature: 'kin:dolly_breathe' },
  { code: 'F164', id: 'kin_impact_recoil', label: 'Hentakan Mundur Ritmis', category: 'kinematics', summary: 'Efek hentakan mundur periodik menyerupai tendangan bass.', effectSignature: 'kin:impact_recoil' },
];

const COLOR_FEATURES: Catalog3DFeature[] = [
  { code: 'F165', id: 'col_aces_filmic', label: 'Tone ACES Filmic', category: 'color', summary: 'Standar kurva sinema dengan highlight terkendali halus.', effectSignature: 'col:aces_filmic', exclusiveGroup: 'tone_map' },
  { code: 'F166', id: 'col_agx_natural', label: 'Tone AgX Natural', category: 'color', summary: 'Gradasi warna modern lebih netral pada sorotan terang.', effectSignature: 'col:agx_natural', exclusiveGroup: 'tone_map' },
  { code: 'F167', id: 'col_reinhard_soft', label: 'Tone Reinhard Halus', category: 'color', summary: 'Keseimbangan cahaya klasik lebih lembut dan merata.', effectSignature: 'col:reinhard_soft', exclusiveGroup: 'tone_map' },
  { code: 'F168', id: 'col_cineon_retro', label: 'Tone Cineon Film', category: 'color', summary: 'Nuansa kontras hangat seperti pita seluloid retro.', effectSignature: 'col:cineon_retro', exclusiveGroup: 'tone_map' },
  { code: 'F169', id: 'col_linear_raw', label: 'Tone Linear Mentah', category: 'color', summary: 'Warna langsung tanpa kompresi tone-mapping untuk referensi.', effectSignature: 'col:linear_raw', exclusiveGroup: 'tone_map' },
  { code: 'F170', id: 'col_exp_bright', label: 'Eksposur Terang +45%', category: 'color', summary: 'Menaikkan brightness renderer agar warna tampil hidup.', effectSignature: 'col:exp_bright', exclusiveGroup: 'exposure' },
  { code: 'F171', id: 'col_exp_moody', label: 'Eksposur Moody -30%', category: 'color', summary: 'Merendahkan eksposur untuk bayangan gelap dramatis.', effectSignature: 'col:exp_moody', exclusiveGroup: 'exposure' },
  { code: 'F172', id: 'col_exp_dramatic', label: 'Eksposur Kontras Gelap', category: 'color', summary: 'Eksposur rendah fokus menyorot bagian neon menyala.', effectSignature: 'col:exp_dramatic', exclusiveGroup: 'exposure' },
  { code: 'F173', id: 'col_bg_midnight', label: 'Latar Biru Tengah Malam', category: 'color', summary: 'Mengganti langit panggung ke biru malam pekat (#050B1F).', effectSignature: 'col:bg_midnight', exclusiveGroup: 'bg_color' },
  { code: 'F174', id: 'col_bg_crimson', label: 'Latar Merah Krimson', category: 'color', summary: 'Mengganti langit panggung ke merah gelap dramatis (#1E050A).', effectSignature: 'col:bg_crimson', exclusiveGroup: 'bg_color' },
  { code: 'F175', id: 'col_bg_emerald', label: 'Latar Zamrud Mistis', category: 'color', summary: 'Mengganti langit panggung ke hijau tua (#041A14).', effectSignature: 'col:bg_emerald', exclusiveGroup: 'bg_color' },
  { code: 'F176', id: 'col_bg_royal_purple', label: 'Latar Ungu Kerajaan', category: 'color', summary: 'Mengganti langit panggung ke ungu gelap (#130726).', effectSignature: 'col:bg_royal_purple', exclusiveGroup: 'bg_color' },
  { code: 'F177', id: 'col_bg_slate_studio', label: 'Latar Abu Studio Netral', category: 'color', summary: 'Mengganti langit panggung ke abu netral (#1E2430).', effectSignature: 'col:bg_slate_studio', exclusiveGroup: 'bg_color' },
  { code: 'F178', id: 'col_bg_pure_void', label: 'Latar Hitam Void Pekat', category: 'color', summary: 'Mengganti latar menjadi hitam pekat murni (#010103).', effectSignature: 'col:bg_pure_void', exclusiveGroup: 'bg_color' },
  { code: 'F179', id: 'col_bg_ivory_day', label: 'Latar Gading Terang', category: 'color', summary: 'Mengganti latar studio menjadi putih hangat (#EAE6DF).', effectSignature: 'col:bg_ivory_day', exclusiveGroup: 'bg_color' },
  { code: 'F180', id: 'col_grade_vaporwave', label: 'Grade Vaporwave', category: 'color', summary: 'Filter warna pink-ungu nostalgia dengan saturasi naik.', effectSignature: 'col:grade_vaporwave', exclusiveGroup: 'film_grade' },
  { code: 'F181', id: 'col_grade_bleach', label: 'Grade Bleach Bypass', category: 'color', summary: 'Kontras tinggi dengan saturasi rendah ala film laga.', effectSignature: 'col:grade_bleach', exclusiveGroup: 'film_grade' },
  { code: 'F182', id: 'col_grade_sepia_old', label: 'Grade Sepia Klasik', category: 'color', summary: 'Sentuhan kecokelatan hangat menyerupai foto arsip.', effectSignature: 'col:grade_sepia_old', exclusiveGroup: 'film_grade' },
  { code: 'F183', id: 'col_grade_acid_pop', label: 'Grade Acid Pop', category: 'color', summary: 'Pergeseran hue tajam dengan kontras warna mencolok.', effectSignature: 'col:grade_acid_pop', exclusiveGroup: 'film_grade' },
  { code: 'F184', id: 'col_grade_frost_bite', label: 'Grade Frost Es Biru', category: 'color', summary: 'Nada dingin segar dengan kontras kristal tinggi.', effectSignature: 'col:grade_frost_bite', exclusiveGroup: 'film_grade' },
];

const UTILITY_FEATURES: Catalog3DFeature[] = [
  { code: 'F185', id: 'util_axes_helper', label: 'Sumbu Koordinat XYZ', category: 'utility', summary: 'Menampilkan garis arah sumbu merah/hijau/biru 3D.', effectSignature: 'util:axes_helper' },
  { code: 'F186', id: 'util_polar_grid', label: 'Grid Radar Polar', category: 'utility', summary: 'Menampilkan jaring radar melingkar di atas lantai panggung.', effectSignature: 'util:polar_grid' },
  { code: 'F187', id: 'util_bounding_box', label: 'Kotak Bounding 3D', category: 'utility', summary: 'Menampilkan rangka kotak batas ruang di sekitar karakter.', effectSignature: 'util:bounding_box' },
  { code: 'F188', id: 'util_rule_thirds', label: 'Garis Rule-of-Thirds', category: 'utility', summary: 'Panduan komposisi fotografi 3×3 transparan di viewport.', effectSignature: 'util:rule_thirds' },
  { code: 'F189', id: 'util_golden_ratio', label: 'Garis Golden Ratio', category: 'utility', summary: 'Panduan proporsi emas 0.618 untuk penempatan fokus mata.', effectSignature: 'util:golden_ratio' },
  { code: 'F190', id: 'util_safe_title_box', label: 'Bingkai Safe-Title', category: 'utility', summary: 'Batas aman teks agar tidak terpotong di Reels/YouTube.', effectSignature: 'util:safe_title_box' },
  { code: 'F191', id: 'util_center_cross', label: 'Crosshair Titik Tengah', category: 'utility', summary: 'Bidik presisi tengah frame saat menyusun posisi kamera.', effectSignature: 'util:center_cross' },
  { code: 'F192', id: 'util_letterbox_scope', label: 'Scope Anamorphic 2.39:1', category: 'utility', summary: 'Bar bioskop ekstra lebar di bagian atas & bawah frame.', effectSignature: 'util:letterbox_scope' },
  { code: 'F193', id: 'util_pillarbox_doc', label: 'Mask Dokumenter 4:3', category: 'utility', summary: 'Bingkai tepi samping gaya film dokumenter klasik.', effectSignature: 'util:pillarbox_doc' },
  { code: 'F194', id: 'util_mirror_floor_grid', label: 'Grid Lantai Neon Rapat', category: 'utility', summary: 'Menambahkan kisi neon tajam ekstra rapat di lantai.', effectSignature: 'util:mirror_floor_grid' },
  { code: 'F195', id: 'util_light_gizmos', label: 'Indikator Posisi Lampu', category: 'utility', summary: 'Bola bercahaya kecil penanda koordinat Key & Rim light.', effectSignature: 'util:light_gizmos' },
  { code: 'F196', id: 'util_pivot_markers', label: 'Titik Pivot Sendi A–G', category: 'utility', summary: 'Penanda titik poros rotasi anatomis tiap grup layer.', effectSignature: 'util:pivot_markers' },
  { code: 'F197', id: 'util_depth_rings', label: 'Cincin Jarak Kedalaman', category: 'utility', summary: 'Tiga cincin referensi jarak Z di depan & belakang karakter.', effectSignature: 'util:depth_rings' },
  { code: 'F198', id: 'util_shadow_catcher', label: 'Alas Bayangan Pekat', category: 'utility', summary: 'Menambah cakram bayangan dasar ekstra agar kaki menapak kuat.', effectSignature: 'util:shadow_catcher' },
  { code: 'F199', id: 'util_pedestal_turntable', label: 'Meja Putar Showroom', category: 'utility', summary: 'Podium bundar tebal bergaya etalase figur koleksi.', effectSignature: 'util:pedestal_turntable' },
  { code: 'F200', id: 'util_freeze_pose', label: 'Freeze Frame Animasi', category: 'utility', summary: 'Membekukan waktu animasi untuk mengambil tangkapan tajam.', effectSignature: 'util:freeze_pose' },
  { code: 'F201', id: 'util_flip_x_mirror', label: 'Cermin Horizontal Karakter', category: 'utility', summary: 'Membalik orientasi karakter kiri ↔ kanan secara instan.', effectSignature: 'util:flip_x_mirror' },
  { code: 'F202', id: 'util_silhouette_check', label: 'Uji Siluet Hitam', category: 'utility', summary: 'Menampilkan bentuk siluet pekat untuk memeriksa kejelasan pose.', effectSignature: 'util:silhouette_check', exclusiveGroup: 'material_pbr' },
  { code: 'F203', id: 'util_clay_render', label: 'Mode Uji Clay Abu', category: 'utility', summary: 'Mengganti seluruh material menjadi tanah liat abu studio.', effectSignature: 'util:clay_render', exclusiveGroup: 'material_pbr' },
  { code: 'F204', id: 'util_turntable_auto_reset', label: 'Kunci Fokus Tengah', category: 'utility', summary: 'Menjaga target orbit kamera selalu mengunci dada karakter.', effectSignature: 'util:turntable_auto_reset' },
];

const STYLE_COMBO_FEATURES: Catalog3DFeature[] = [
  { code: 'F205', id: 'sty_cyber_shogun', label: 'Gaya Cyber Shogun', category: 'style', summary: 'Kombo neon ganda, gerbang neon, hujan cyan & lensa 35mm.', effectSignature: 'sty:cyber_shogun', exclusiveGroup: 'style_combo', bundleIds: ['lit_cyber_magenta', 'arch_neon_arch_gate', 'pt_cyan_rain_heavy', 'opt_cinema_35mm', 'mat_gloss_lacquer'] },
  { code: 'F206', id: 'sty_celestial_idol', label: 'Gaya Celestial Idol', category: 'style', summary: 'Kombo high-key, mutiara iridescent, 3 cincin & percikan emas.', effectSignature: 'sty:celestial_idol', exclusiveGroup: 'style_combo', bundleIds: ['lit_high_key_white', 'mat_pearl_irid', 'arch_holo_rings_triple', 'pt_golden_sparks', 'col_bg_ivory_day'] },
  { code: 'F207', id: 'sty_dark_valkyrie', label: 'Gaya Dark Valkyrie', category: 'style', summary: 'Kombo obsidian, monolit melayang, abu jatuh & rim kuat.', effectSignature: 'sty:dark_valkyrie', exclusiveGroup: 'style_combo', bundleIds: ['mat_obsidian_stone', 'lit_back_rim_strong', 'arch_floating_monoliths', 'pt_ash_fall', 'col_bg_pure_void'] },
  { code: 'F208', id: 'sty_retrowave_84', label: 'Gaya Retrowave 84', category: 'style', summary: 'Kombo matahari retro, grid polar, grade vaporwave & lensa 24mm.', effectSignature: 'sty:retrowave_84', exclusiveGroup: 'style_combo', bundleIds: ['arch_horizon_sun', 'util_polar_grid', 'col_grade_vaporwave', 'opt_wide_24mm', 'pt_horizon_haze_pink'] },
  { code: 'F209', id: 'sty_mecha_hangar', label: 'Gaya Mecha Hangar', category: 'style', summary: 'Kombo baja sikat, sorot atas, bounding box & pilar kolonade.', effectSignature: 'sty:mecha_hangar', exclusiveGroup: 'style_combo', bundleIds: ['mat_brushed_steel', 'lit_top_spotlight', 'util_bounding_box', 'arch_pillar_colonnade', 'col_bg_slate_studio'] },
  { code: 'F210', id: 'sty_frozen_cathedral', label: 'Gaya Katedral Beku', category: 'style', summary: 'Kombo bulan biru, salju turun, kristal kembar & frost grade.', effectSignature: 'sty:frozen_cathedral', exclusiveGroup: 'style_combo', bundleIds: ['lit_moon_blue', 'pt_snow_drift', 'arch_octa_crystals', 'col_grade_frost_bite', 'col_bg_midnight'] },
  { code: 'F211', id: 'sty_volcanic_boss', label: 'Gaya Boss Vulkanik', category: 'style', summary: 'Kombo inti bara, lahar vulkanik, sinar laser silang & abu.', effectSignature: 'sty:volcanic_boss', exclusiveGroup: 'style_combo', bundleIds: ['mat_ember_core', 'lit_volcanic_fire', 'arch_laser_beams_x', 'pt_ash_fall', 'col_bg_crimson'] },
  { code: 'F212', id: 'sty_astral_wizard', label: 'Gaya Penyihir Astral', category: 'style', summary: 'Kombo nebula ungu, heliks DNA, kubus energi & gravitasi nol.', effectSignature: 'sty:astral_wizard', exclusiveGroup: 'style_combo', bundleIds: ['pt_violet_nebula', 'arch_helix_dna', 'arch_floating_cubes', 'kin_zero_gravity', 'col_bg_royal_purple'] },
  { code: 'F213', id: 'sty_noir_detective', label: 'Gaya Detektif Noir', category: 'style', summary: 'Kombo low-key noir, bleach bypass, hujan & lensa 85mm.', effectSignature: 'sty:noir_detective', exclusiveGroup: 'style_combo', bundleIds: ['lit_low_key_noir', 'col_grade_bleach', 'pt_cyan_rain_heavy', 'opt_portrait_85mm', 'util_letterbox_scope'] },
  { code: 'F214', id: 'sty_tokusatsu_hero', label: 'Gaya Hero Tokusatsu', category: 'style', summary: 'Kombo sudut bawah heroik, skala raksasa, rim kuat & laser.', effectSignature: 'sty:tokusatsu_hero', exclusiveGroup: 'style_combo', bundleIds: ['opt_low_hero', 'geo_giant_scale', 'lit_back_rim_strong', 'arch_laser_beams_x', 'kin_bounce_step'] },
  { code: 'F215', id: 'sty_pastel_vtuber', label: 'Gaya VTuber Pastel', category: 'style', summary: 'Kombo pastel dream, beludru lembut, gelembung & anggukan kepala.', effectSignature: 'sty:pastel_vtuber', exclusiveGroup: 'style_combo', bundleIds: ['lit_pastel_dream', 'mat_velvet_sheen', 'pt_bubble_rise', 'kin_head_tilt_cute', 'col_bg_ivory_day'] },
  { code: 'F216', id: 'sty_matrix_architect', label: 'Gaya Arsitek Matrix', category: 'style', summary: 'Kombo aliran data, lampu hijau digital, sangkar bola & grid.', effectSignature: 'sty:matrix_architect', exclusiveGroup: 'style_combo', bundleIds: ['pt_binary_stream', 'lit_matrix_green', 'arch_wire_sphere_cage', 'util_mirror_floor_grid', 'col_bg_pure_void'] },
  { code: 'F217', id: 'sty_paper_craft', label: 'Gaya Diorama Kertas', category: 'style', summary: 'Kombo skala mini, lipatan akordeon, vinyl doff & meja putar.', effectSignature: 'sty:paper_craft', exclusiveGroup: 'style_combo', bundleIds: ['geo_mini_diorama', 'geo_accordion_fold', 'mat_matte_vinyl', 'util_pedestal_turntable', 'opt_iso_sim'] },
  { code: 'F218', id: 'sty_obsidian_museum', label: 'Gaya Museum Obsidian', category: 'style', summary: 'Kombo keramik glasir, podium 3-tingkat, Rembrandt & senja.', effectSignature: 'sty:obsidian_museum', exclusiveGroup: 'style_combo', bundleIds: ['mat_ceramic_glaze', 'arch_step_pedestal', 'lit_rembrandt', 'col_exp_moody', 'util_shadow_catcher'] },
  { code: 'F219', id: 'sty_underwater_dream', label: 'Gaya Mimpi Bawah Laut', category: 'style', summary: 'Kombo bioluminesens, gelembung, pita gelombang Z & kabut teal.', effectSignature: 'sty:underwater_dream', exclusiveGroup: 'style_combo', bundleIds: ['lit_biolum_deep', 'pt_bubble_rise', 'geo_z_ribbon', 'pt_horizon_haze_teal', 'kin_zero_gravity'] },
  { code: 'F220', id: 'sty_eclipse_ritual', label: 'Gaya Ritual Gerhana', category: 'style', summary: 'Kombo gerhana halo, kelopak merah, deret prisma & latar krimson.', effectSignature: 'sty:eclipse_ritual', exclusiveGroup: 'style_combo', bundleIds: ['lit_eclipse_halo', 'pt_blood_petals', 'arch_prism_array', 'col_bg_crimson', 'arch_halo_crown_3d'] },
  { code: 'F221', id: 'sty_gilded_royalty', label: 'Gaya Bangsawan Emas', category: 'style', summary: 'Kombo amber emas, mahkota halo 3D, percikan emas & senja.', effectSignature: 'sty:gilded_royalty', exclusiveGroup: 'style_combo', bundleIds: ['mat_solar_amber', 'arch_halo_crown_3d', 'pt_golden_sparks', 'lit_golden_hour', 'pt_horizon_haze_gold'] },
  { code: 'F222', id: 'sty_holo_projection', label: 'Gaya Proyeksi Hologram', category: 'style', summary: 'Kombo biru cetak biru, menara data, polar grid & panggung heksa.', effectSignature: 'sty:holo_projection', exclusiveGroup: 'style_combo', bundleIds: ['mat_blueprint_solid', 'arch_data_towers', 'util_polar_grid', 'arch_hex_platform', 'col_bg_midnight'] },
  { code: 'F223', id: 'sty_speed_demon', label: 'Gaya Pembalap Cahaya', category: 'style', summary: 'Kombo fisheye 18mm, bintang warp, roll kanan & tempo 2×.', effectSignature: 'sty:speed_demon', exclusiveGroup: 'style_combo', bundleIds: ['opt_fisheye_18mm', 'pt_starfield_warp', 'opt_dutch_right', 'kin_hyper_tempo', 'pt_laser_motes'] },
  { code: 'F224', id: 'sty_minimal_gallery', label: 'Gaya Galeri Minimalis', category: 'style', summary: 'Kombo mode clay, abu studio, rule-of-thirds & fokus tengah.', effectSignature: 'sty:minimal_gallery', exclusiveGroup: 'style_combo', bundleIds: ['util_clay_render', 'col_bg_slate_studio', 'util_rule_thirds', 'lit_three_point', 'util_pedestal_turntable'] },
];

export const ALL_CATALOG_FEATURES: Catalog3DFeature[] = [
  ...CORE_FEATURES,
  ...GEOMETRY_FEATURES,
  ...OPTICS_FEATURES,
  ...MATERIAL_FEATURES,
  ...LIGHTING_FEATURES,
  ...ARCHITECTURE_FEATURES,
  ...PARTICLE_FEATURES,
  ...KINEMATICS_FEATURES,
  ...COLOR_FEATURES,
  ...UTILITY_FEATURES,
  ...STYLE_COMBO_FEATURES,
];

export const CATALOG_FEATURE_BY_ID = new Map<string, Catalog3DFeature>(
  ALL_CATALOG_FEATURES.map((f) => [f.id, f])
);

export const TOTAL_3D_FEATURE_COUNT = ALL_CATALOG_FEATURES.length;

/**
 * Toggle a feature while honoring exclusive slots and expanding style combo bundles.
 */
export function toggleCatalogFeatureId(currentIds: string[], targetId: string): string[] {
  const feat = CATALOG_FEATURE_BY_ID.get(targetId);
  if (!feat || feat.isCore) return currentIds;

  const isAlreadyOn = currentIds.includes(targetId);
  if (isAlreadyOn) {
    if (feat.bundleIds && feat.bundleIds.length > 0) {
      const removeSet = new Set([targetId, ...feat.bundleIds]);
      return currentIds.filter((id) => !removeSet.has(id));
    }
    return currentIds.filter((id) => id !== targetId);
  }

  let next = [...currentIds];
  if (feat.exclusiveGroup) {
    next = next.filter((id) => CATALOG_FEATURE_BY_ID.get(id)?.exclusiveGroup !== feat.exclusiveGroup);
  }
  if (feat.bundleIds && feat.bundleIds.length > 0) {
    for (const bid of feat.bundleIds) {
      const bf = CATALOG_FEATURE_BY_ID.get(bid);
      if (bf?.exclusiveGroup) {
        next = next.filter((id) => CATALOG_FEATURE_BY_ID.get(id)?.exclusiveGroup !== bf.exclusiveGroup);
      }
      if (!next.includes(bid)) next.push(bid);
    }
  }
  if (!next.includes(targetId)) next.push(targetId);
  return next;
}

export function filterCatalogFeatures(
  category: CatalogCategoryId | 'all' | 'active',
  query: string,
  activeSet: Set<string>
): Catalog3DFeature[] {
  const q = query.trim().toLowerCase();
  return ALL_CATALOG_FEATURES.filter((f) => {
    if (category === 'active' && !activeSet.has(f.id)) return false;
    if (category !== 'all' && category !== 'active' && f.category !== category) return false;
    if (!q) return true;
    return (
      f.label.toLowerCase().includes(q) ||
      f.summary.toLowerCase().includes(q) ||
      f.code.toLowerCase().includes(q) ||
      f.category.toLowerCase().includes(q)
    );
  });
}

export interface Catalog3DResolvedState {
  // Geometry
  geoShapeId: string | null;
  slabThick: boolean;
  shearSlash: boolean;
  splitMirror: boolean;
  hyperPersp: boolean;
  crownHaloPop: boolean;
  eyeParallaxBoost: boolean;
  hairBackPush: boolean;
  lowStanceTilt: boolean;
  charScale: number;
  // Optics
  fovOverride: number | null;
  cameraPoseOverride: {
    pos: [number, number, number];
    target: [number, number, number];
  } | null;
  cameraRollDeg: number;
  // Material
  materialOverride: {
    id: string;
    metalness: number;
    roughness: number;
    clearcoat: number;
    clearcoatRoughness: number;
    sheen: number;
    sheenColor?: string;
    colorTint?: string;
    emissiveHex?: string;
    emissiveIntensity?: number;
    envMapIntensity?: number;
    flatShading?: boolean;
  } | null;
  normalScaleOverride: number | null;
  rimGlowBoost: boolean;
  // Lighting
  lightingOverride: {
    id: string;
    keyHex: string;
    keyInt: number;
    keyPos: [number, number, number];
    rimHex: string;
    rimInt: number;
    rimPos: [number, number, number];
    hemiInt: number;
    fillInt: number;
  } | null;
  laserCrossLight: boolean;
  strobeLight: boolean;
  candleFlicker: boolean;
  // Architecture & Particles (multi-stackable!)
  archIds: string[];
  particleIds: string[];
  fogDensityOverride: number | null;
  fogColorOverride: string | null;
  // Kinematics (multi-stackable!)
  kinematics: {
    zeroGravity: boolean;
    heartbeatZoom: boolean;
    pendulumSway: boolean;
    orbitFigure8: boolean;
    bounceStep: boolean;
    headNodBeat: boolean;
    headTiltCute: boolean;
    shoulderBreath: boolean;
    hairBreeze: boolean;
    floatSpiral: boolean;
    microTremor: boolean;
    timeScale: number;
    hoverTilt: boolean;
    rockConcert: boolean;
    combatReady: boolean;
    spin360: boolean;
    spinReverse: boolean;
    dollyBreathe: boolean;
    impactRecoil: boolean;
  };
  // Color / Tone
  toneMappingId: string | null;
  exposureOverride: number | null;
  bgColorOverride: string | null;
  extraCssFilter: string;
  // Utility & Overlays
  utilAxesHelper: boolean;
  utilPolarGrid: boolean;
  utilBoundingBox: boolean;
  utilRuleThirds: boolean;
  utilGoldenRatio: boolean;
  utilSafeTitleBox: boolean;
  utilCenterCross: boolean;
  utilLetterboxScope: boolean;
  utilPillarboxDoc: boolean;
  utilMirrorFloorGrid: boolean;
  utilLightGizmos: boolean;
  utilPivotMarkers: boolean;
  utilDepthRings: boolean;
  utilShadowCatcher: boolean;
  utilPedestalTurntable: boolean;
  utilFreezePose: boolean;
  utilFlipXMirror: boolean;
  utilTurntableAutoReset: boolean;
}

export function resolveCatalog3DOverrides(activeIds: string[]): Catalog3DResolvedState {
  const s = new Set(activeIds);

  let geoShapeId: string | null = null;
  for (const id of [
    'geo_z_ribbon',
    'geo_spiral_depth',
    'geo_dome_bulge',
    'geo_concave_bowl',
    'geo_tilt_cascade',
    'geo_accordion_fold',
    'geo_twist_helix',
    'geo_fan_arc',
    'geo_step_iso',
    'geo_vortex_pull',
  ]) {
    if (s.has(id)) {
      geoShapeId = id;
      break;
    }
  }

  let charScale = 1.0;
  if (s.has('geo_giant_scale')) charScale = 1.28;
  else if (s.has('geo_mini_diorama')) charScale = 0.72;

  let fovOverride: number | null = null;
  let cameraPoseOverride: Catalog3DResolvedState['cameraPoseOverride'] = null;
  if (s.has('opt_fisheye_18mm')) fovOverride = 78;
  else if (s.has('opt_wide_24mm')) fovOverride = 64;
  else if (s.has('opt_cinema_35mm')) fovOverride = 48;
  else if (s.has('opt_portrait_85mm')) fovOverride = 28;
  else if (s.has('opt_tele_135mm')) fovOverride = 18;
  else if (s.has('opt_macro_closeup')) {
    fovOverride = 34;
    cameraPoseOverride = { pos: [0, 0.56, 2.05], target: [0, 0.48, 0.04] };
  } else if (s.has('opt_low_hero')) {
    fovOverride = 44;
    cameraPoseOverride = { pos: [0.35, -0.78, 4.1], target: [0, 0.35, 0] };
  } else if (s.has('opt_high_drone')) {
    fovOverride = 46;
    cameraPoseOverride = { pos: [2.2, 2.6, 3.8], target: [0, 0.05, 0] };
  } else if (s.has('opt_birds_eye')) {
    fovOverride = 48;
    cameraPoseOverride = { pos: [0.1, 5.2, 1.4], target: [0, -0.1, 0] };
  } else if (s.has('opt_worms_eye')) {
    fovOverride = 56;
    cameraPoseOverride = { pos: [0, -1.12, 2.55], target: [0, 0.65, 0] };
  } else if (s.has('opt_over_shoulder')) {
    fovOverride = 40;
    cameraPoseOverride = { pos: [-1.45, 0.48, 3.1], target: [0.18, 0.32, 0] };
  } else if (s.has('opt_iso_sim')) {
    fovOverride = 16;
    cameraPoseOverride = { pos: [6.2, 4.4, 8.8], target: [0, 0.05, 0] };
  } else if (s.has('opt_side_profile_l')) {
    fovOverride = 40;
    cameraPoseOverride = { pos: [-4.4, 0.25, 1.25], target: [0, 0.14, 0] };
  } else if (s.has('opt_side_profile_r')) {
    fovOverride = 40;
    cameraPoseOverride = { pos: [4.4, 0.25, 1.25], target: [0, 0.14, 0] };
  } else if (s.has('opt_back_silhouette')) {
    fovOverride = 42;
    cameraPoseOverride = { pos: [0.4, 0.32, -4.65], target: [0, 0.16, 0] };
  } else if (s.has('opt_establishing_far')) {
    fovOverride = 50;
    cameraPoseOverride = { pos: [0, 0.75, 8.2], target: [0, 0.15, 0] };
  } else if (s.has('opt_full_body_center')) {
    fovOverride = 42;
    cameraPoseOverride = { pos: [0, 0.18, 4.85], target: [0, 0.05, 0] };
  }

  let cameraRollDeg = 0;
  if (s.has('opt_dutch_left')) cameraRollDeg = -11;
  else if (s.has('opt_dutch_right')) cameraRollDeg = 11;
  else if (s.has('opt_dutch_extreme')) cameraRollDeg = 22;

  let materialOverride: Catalog3DResolvedState['materialOverride'] = null;
  if (s.has('util_silhouette_check')) {
    materialOverride = { id: 'util_silhouette_check', metalness: 0, roughness: 1, clearcoat: 0, clearcoatRoughness: 1, sheen: 0, colorTint: '#030305', emissiveHex: '#000000', emissiveIntensity: 0, envMapIntensity: 0 };
  } else if (s.has('util_clay_render')) {
    materialOverride = { id: 'util_clay_render', metalness: 0.05, roughness: 0.88, clearcoat: 0, clearcoatRoughness: 0.9, sheen: 0.1, colorTint: '#9ca3af', emissiveHex: '#000000', emissiveIntensity: 0, envMapIntensity: 0.45, flatShading: true };
  } else if (s.has('mat_gloss_lacquer')) {
    materialOverride = { id: 'mat_gloss_lacquer', metalness: 0.12, roughness: 0.16, clearcoat: 1.0, clearcoatRoughness: 0.06, sheen: 0, envMapIntensity: 1.65 };
  } else if (s.has('mat_matte_vinyl')) {
    materialOverride = { id: 'mat_matte_vinyl', metalness: 0.0, roughness: 0.94, clearcoat: 0, clearcoatRoughness: 1, sheen: 0.08, envMapIntensity: 0.25 };
  } else if (s.has('mat_brushed_steel')) {
    materialOverride = { id: 'mat_brushed_steel', metalness: 0.9, roughness: 0.34, clearcoat: 0.2, clearcoatRoughness: 0.3, sheen: 0, colorTint: '#cbd5e1', envMapIntensity: 1.5 };
  } else if (s.has('mat_liquid_mercury')) {
    materialOverride = { id: 'mat_liquid_mercury', metalness: 1.0, roughness: 0.05, clearcoat: 1.0, clearcoatRoughness: 0.02, sheen: 0, colorTint: '#e2e8f0', envMapIntensity: 2.0 };
  } else if (s.has('mat_frosted_acrylic')) {
    materialOverride = { id: 'mat_frosted_acrylic', metalness: 0.05, roughness: 0.56, clearcoat: 0.55, clearcoatRoughness: 0.45, sheen: 0.45, sheenColor: '#dbeafe', envMapIntensity: 0.95 };
  } else if (s.has('mat_velvet_sheen')) {
    materialOverride = { id: 'mat_velvet_sheen', metalness: 0.0, roughness: 0.86, clearcoat: 0, clearcoatRoughness: 1, sheen: 1.0, sheenColor: '#f5d0fe', envMapIntensity: 0.65 };
  } else if (s.has('mat_ceramic_glaze')) {
    materialOverride = { id: 'mat_ceramic_glaze', metalness: 0.08, roughness: 0.14, clearcoat: 1.0, clearcoatRoughness: 0.08, sheen: 0.15, envMapIntensity: 1.75 };
  } else if (s.has('mat_obsidian_stone')) {
    materialOverride = { id: 'mat_obsidian_stone', metalness: 0.62, roughness: 0.18, clearcoat: 0.85, clearcoatRoughness: 0.1, sheen: 0, colorTint: '#475569', envMapIntensity: 1.6 };
  } else if (s.has('mat_neon_emissive')) {
    materialOverride = { id: 'mat_neon_emissive', metalness: 0.2, roughness: 0.25, clearcoat: 0.4, clearcoatRoughness: 0.2, sheen: 0.4, emissiveHex: '#00f2ff', emissiveIntensity: 0.72, envMapIntensity: 1.3 };
  } else if (s.has('mat_solar_amber')) {
    materialOverride = { id: 'mat_solar_amber', metalness: 0.92, roughness: 0.2, clearcoat: 0.65, clearcoatRoughness: 0.12, sheen: 0.2, colorTint: '#fbbf24', emissiveHex: '#b45309', emissiveIntensity: 0.32, envMapIntensity: 1.85 };
  } else if (s.has('mat_pearl_irid')) {
    materialOverride = { id: 'mat_pearl_irid', metalness: 0.35, roughness: 0.24, clearcoat: 0.9, clearcoatRoughness: 0.14, sheen: 0.85, sheenColor: '#c4b5fd', envMapIntensity: 1.6 };
  } else if (s.has('mat_jade_mineral')) {
    materialOverride = { id: 'mat_jade_mineral', metalness: 0.18, roughness: 0.22, clearcoat: 0.9, clearcoatRoughness: 0.15, sheen: 0.25, colorTint: '#34d399', emissiveHex: '#065f46', emissiveIntensity: 0.22, envMapIntensity: 1.35 };
  } else if (s.has('mat_rose_quartz')) {
    materialOverride = { id: 'mat_rose_quartz', metalness: 0.14, roughness: 0.24, clearcoat: 0.85, clearcoatRoughness: 0.12, sheen: 0.4, colorTint: '#f9a8d4', emissiveHex: '#9d174d', emissiveIntensity: 0.18, envMapIntensity: 1.35 };
  } else if (s.has('mat_copper_patina')) {
    materialOverride = { id: 'mat_copper_patina', metalness: 0.86, roughness: 0.32, clearcoat: 0.2, clearcoatRoughness: 0.4, sheen: 0.2, colorTint: '#ea8c55', envMapIntensity: 1.4 };
  } else if (s.has('mat_blueprint_solid')) {
    materialOverride = { id: 'mat_blueprint_solid', metalness: 0.1, roughness: 0.55, clearcoat: 0, clearcoatRoughness: 0.5, sheen: 0.3, colorTint: '#38bdf8', emissiveHex: '#0369a1', emissiveIntensity: 0.42, envMapIntensity: 0.9 };
  } else if (s.has('mat_chalk_sketch')) {
    materialOverride = { id: 'mat_chalk_sketch', metalness: 0, roughness: 0.98, clearcoat: 0, clearcoatRoughness: 1, sheen: 0.2, colorTint: '#cbd5e1', envMapIntensity: 0.25 };
  } else if (s.has('mat_ember_core')) {
    materialOverride = { id: 'mat_ember_core', metalness: 0.45, roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.2, sheen: 0.2, colorTint: '#fca5a5', emissiveHex: '#ef4444', emissiveIntensity: 0.58, envMapIntensity: 1.25 };
  }

  let normalScaleOverride: number | null = null;
  if (s.has('mat_deep_relief')) normalScaleOverride = 1.55;
  else if (s.has('mat_flat_smooth')) normalScaleOverride = 0.04;

  let lightingOverride: Catalog3DResolvedState['lightingOverride'] = null;
  if (s.has('lit_three_point')) lightingOverride = { id: 'lit_three_point', keyHex: '#fff4e6', keyInt: 26, keyPos: [2.5, 1.8, 2.8], rimHex: '#dbeafe', rimInt: 22, rimPos: [-2.4, 2.0, -2.1], hemiInt: 0.65, fillInt: 0.72 };
  else if (s.has('lit_rembrandt')) lightingOverride = { id: 'lit_rembrandt', keyHex: '#ffd7a8', keyInt: 34, keyPos: [3.2, 1.5, 1.6], rimHex: '#1e3a8a', rimInt: 14, rimPos: [-2.8, 1.2, -1.8], hemiInt: 0.22, fillInt: 0.24 };
  else if (s.has('lit_split_drama')) lightingOverride = { id: 'lit_split_drama', keyHex: '#ff6b35', keyInt: 38, keyPos: [3.6, 0.4, 0.3], rimHex: '#00d4ff', rimInt: 38, rimPos: [-3.6, 0.4, 0.3], hemiInt: 0.14, fillInt: 0.1 };
  else if (s.has('lit_back_rim_strong')) lightingOverride = { id: 'lit_back_rim_strong', keyHex: '#38bdf8', keyInt: 14, keyPos: [1.8, 1.2, 2.6], rimHex: '#ffffff', rimInt: 52, rimPos: [0, 2.1, -2.6], hemiInt: 0.26, fillInt: 0.2 };
  else if (s.has('lit_top_spotlight')) lightingOverride = { id: 'lit_top_spotlight', keyHex: '#f8fafc', keyInt: 46, keyPos: [0.1, 4.4, 0.6], rimHex: '#818cf8', rimInt: 18, rimPos: [-2.2, 0.4, -2.2], hemiInt: 0.18, fillInt: 0.16 };
  else if (s.has('lit_under_horror')) lightingOverride = { id: 'lit_under_horror', keyHex: '#22c55e', keyInt: 32, keyPos: [0, -1.45, 2.1], rimHex: '#dc2626', rimInt: 28, rimPos: [-1.8, 1.6, -2.2], hemiInt: 0.12, fillInt: 0.1 };
  else if (s.has('lit_golden_hour')) lightingOverride = { id: 'lit_golden_hour', keyHex: '#fb923c', keyInt: 34, keyPos: [3.4, 0.85, 2.2], rimHex: '#6366f1', rimInt: 22, rimPos: [-2.8, 1.8, -2.0], hemiInt: 0.42, fillInt: 0.38 };
  else if (s.has('lit_moon_blue')) lightingOverride = { id: 'lit_moon_blue', keyHex: '#93c5fd', keyInt: 24, keyPos: [-2.6, 2.6, 2.0], rimHex: '#e2e8f0', rimInt: 28, rimPos: [2.2, 2.2, -2.5], hemiInt: 0.3, fillInt: 0.26 };
  else if (s.has('lit_cyber_magenta')) lightingOverride = { id: 'lit_cyber_magenta', keyHex: '#00f2ff', keyInt: 40, keyPos: [2.9, 1.1, 2.1], rimHex: '#ff007a', rimInt: 42, rimPos: [-2.9, 1.4, -1.7], hemiInt: 0.35, fillInt: 0.32 };
  else if (s.has('lit_matrix_green')) lightingOverride = { id: 'lit_matrix_green', keyHex: '#00ff88', keyInt: 34, keyPos: [2.5, 1.4, 2.0], rimHex: '#10b981', rimInt: 36, rimPos: [-2.5, 0.8, -2.1], hemiInt: 0.24, fillInt: 0.18 };
  else if (s.has('lit_volcanic_fire')) lightingOverride = { id: 'lit_volcanic_fire', keyHex: '#ff4500', keyInt: 38, keyPos: [2.2, -0.6, 2.2], rimHex: '#facc15', rimInt: 32, rimPos: [-2.4, 1.8, -2.0], hemiInt: 0.22, fillInt: 0.2 };
  else if (s.has('lit_arctic_aurora')) lightingOverride = { id: 'lit_arctic_aurora', keyHex: '#2dd4bf', keyInt: 28, keyPos: [2.6, 2.2, 1.8], rimHex: '#a855f7', rimInt: 34, rimPos: [-2.6, 2.4, -2.0], hemiInt: 0.42, fillInt: 0.35 };
  else if (s.has('lit_high_key_white')) lightingOverride = { id: 'lit_high_key_white', keyHex: '#ffffff', keyInt: 34, keyPos: [2.2, 2.4, 3.2], rimHex: '#e0f2fe', rimInt: 28, rimPos: [-2.2, 2.0, -2.4], hemiInt: 1.15, fillInt: 1.1 };
  else if (s.has('lit_low_key_noir')) lightingOverride = { id: 'lit_low_key_noir', keyHex: '#e2e8f0', keyInt: 28, keyPos: [3.2, 1.8, 0.9], rimHex: '#64748b', rimInt: 16, rimPos: [-2.8, 1.5, -2.0], hemiInt: 0.08, fillInt: 0.08 };
  else if (s.has('lit_pastel_dream')) lightingOverride = { id: 'lit_pastel_dream', keyHex: '#fbcfe8', keyInt: 28, keyPos: [2.2, 1.8, 2.6], rimHex: '#bae6fd', rimInt: 26, rimPos: [-2.2, 1.6, -1.8], hemiInt: 0.85, fillInt: 0.8 };
  else if (s.has('lit_eclipse_halo')) lightingOverride = { id: 'lit_eclipse_halo', keyHex: '#fbbf24', keyInt: 6, keyPos: [0, 0.8, 2.5], rimHex: '#fff7ed', rimInt: 62, rimPos: [0, 1.4, -2.2], hemiInt: 0.06, fillInt: 0.05 };
  else if (s.has('lit_biolum_deep')) lightingOverride = { id: 'lit_biolum_deep', keyHex: '#06b6d4', keyInt: 30, keyPos: [1.8, -0.8, 2.2], rimHex: '#3b82f6', rimInt: 34, rimPos: [-2.2, 1.9, -2.1], hemiInt: 0.25, fillInt: 0.2 };

  const archIds = ARCHITECTURE_FEATURES.filter((f) => s.has(f.id)).map((f) => f.id);
  const particleIds = PARTICLE_FEATURES.filter((f) => s.has(f.id) && !f.exclusiveGroup).map((f) => f.id);

  let fogDensityOverride: number | null = null;
  let fogColorOverride: string | null = null;
  if (s.has('pt_fog_dense_vault')) fogDensityOverride = 0.22;
  else if (s.has('pt_fog_clear_crisp')) fogDensityOverride = 0;
  else if (s.has('pt_horizon_haze_pink')) {
    fogDensityOverride = 0.12;
    fogColorOverride = '#3b1530';
  } else if (s.has('pt_horizon_haze_gold')) {
    fogDensityOverride = 0.11;
    fogColorOverride = '#33220a';
  } else if (s.has('pt_horizon_haze_teal')) {
    fogDensityOverride = 0.12;
    fogColorOverride = '#0a2f36';
  }

  let timeScale = 1.0;
  if (s.has('kin_slow_motion')) timeScale = 0.35;
  else if (s.has('kin_hyper_tempo')) timeScale = 2.0;

  let toneMappingId: string | null = null;
  for (const id of ['col_aces_filmic', 'col_agx_natural', 'col_reinhard_soft', 'col_cineon_retro', 'col_linear_raw']) {
    if (s.has(id)) {
      toneMappingId = id;
      break;
    }
  }

  let exposureOverride: number | null = null;
  if (s.has('col_exp_bright')) exposureOverride = 1.68;
  else if (s.has('col_exp_moody')) exposureOverride = 0.8;
  else if (s.has('col_exp_dramatic')) exposureOverride = 0.62;

  let bgColorOverride: string | null = null;
  if (s.has('col_bg_midnight')) bgColorOverride = '#050b1f';
  else if (s.has('col_bg_crimson')) bgColorOverride = '#1e050a';
  else if (s.has('col_bg_emerald')) bgColorOverride = '#041a14';
  else if (s.has('col_bg_royal_purple')) bgColorOverride = '#130726';
  else if (s.has('col_bg_slate_studio')) bgColorOverride = '#1e2430';
  else if (s.has('col_bg_pure_void')) bgColorOverride = '#010103';
  else if (s.has('col_bg_ivory_day')) bgColorOverride = '#eae6df';

  let extraCssFilter = '';
  if (s.has('col_grade_vaporwave')) extraCssFilter = 'hue-rotate(-22deg) saturate(1.55) contrast(1.12)';
  else if (s.has('col_grade_bleach')) extraCssFilter = 'saturate(0.32) contrast(1.42) brightness(1.04)';
  else if (s.has('col_grade_sepia_old')) extraCssFilter = 'sepia(0.78) contrast(1.08) brightness(0.96)';
  else if (s.has('col_grade_acid_pop')) extraCssFilter = 'hue-rotate(48deg) saturate(1.9) contrast(1.25)';
  else if (s.has('col_grade_frost_bite')) extraCssFilter = 'hue-rotate(175deg) saturate(0.82) brightness(1.08) contrast(1.16)';

  return {
    geoShapeId,
    slabThick: s.has('geo_slab_thick'),
    shearSlash: s.has('geo_shear_slash'),
    splitMirror: s.has('geo_split_mirror'),
    hyperPersp: s.has('geo_layer_scale_persp'),
    crownHaloPop: s.has('geo_crown_halo_pop'),
    eyeParallaxBoost: s.has('geo_eye_parallax_boost'),
    hairBackPush: s.has('geo_weapon_float_back'),
    lowStanceTilt: s.has('geo_low_stance_tilt'),
    charScale,
    fovOverride,
    cameraPoseOverride,
    cameraRollDeg,
    materialOverride,
    normalScaleOverride,
    rimGlowBoost: s.has('mat_mirror_rim_glow'),
    lightingOverride,
    laserCrossLight: s.has('lit_laser_cross'),
    strobeLight: s.has('lit_pulse_strobe'),
    candleFlicker: s.has('lit_warm_candle'),
    archIds,
    particleIds,
    fogDensityOverride,
    fogColorOverride,
    kinematics: {
      zeroGravity: s.has('kin_zero_gravity'),
      heartbeatZoom: s.has('kin_heartbeat_zoom'),
      pendulumSway: s.has('kin_pendulum_sway'),
      orbitFigure8: s.has('kin_orbit_figure8'),
      bounceStep: s.has('kin_bounce_step'),
      headNodBeat: s.has('kin_head_nod_beat'),
      headTiltCute: s.has('kin_head_tilt_cute'),
      shoulderBreath: s.has('kin_shoulder_breath'),
      hairBreeze: s.has('kin_hair_breeze'),
      floatSpiral: s.has('kin_float_spiral'),
      microTremor: s.has('kin_micro_tremor'),
      timeScale,
      hoverTilt: s.has('kin_hover_tilt'),
      rockConcert: s.has('kin_rock_concert'),
      combatReady: s.has('kin_combat_ready'),
      spin360: s.has('kin_spin_slow_360'),
      spinReverse: s.has('kin_spin_reverse'),
      dollyBreathe: s.has('kin_dolly_breathe'),
      impactRecoil: s.has('kin_impact_recoil'),
    },
    toneMappingId,
    exposureOverride,
    bgColorOverride,
    extraCssFilter,
    utilAxesHelper: s.has('util_axes_helper'),
    utilPolarGrid: s.has('util_polar_grid'),
    utilBoundingBox: s.has('util_bounding_box'),
    utilRuleThirds: s.has('util_rule_thirds'),
    utilGoldenRatio: s.has('util_golden_ratio'),
    utilSafeTitleBox: s.has('util_safe_title_box'),
    utilCenterCross: s.has('util_center_cross'),
    utilLetterboxScope: s.has('util_letterbox_scope'),
    utilPillarboxDoc: s.has('util_pillarbox_doc'),
    utilMirrorFloorGrid: s.has('util_mirror_floor_grid'),
    utilLightGizmos: s.has('util_light_gizmos'),
    utilPivotMarkers: s.has('util_pivot_markers'),
    utilDepthRings: s.has('util_depth_rings'),
    utilShadowCatcher: s.has('util_shadow_catcher'),
    utilPedestalTurntable: s.has('util_pedestal_turntable'),
    utilFreezePose: s.has('util_freeze_pose'),
    utilFlipXMirror: s.has('util_flip_x_mirror'),
    utilTurntableAutoReset: s.has('util_turntable_auto_reset'),
  };
}

/**
 * Picks a tasteful random combo across complementary 3D categories (zero conflicting slots).
 */
export function pickRandomCatalogCombo(): string[] {
  const stylePick = STYLE_COMBO_FEATURES[Math.floor(Math.random() * STYLE_COMBO_FEATURES.length)];
  const geoPick = GEOMETRY_FEATURES[Math.floor(Math.random() * GEOMETRY_FEATURES.length)];
  const kinPick = KINEMATICS_FEATURES[Math.floor(Math.random() * 11)]; // non-exclusive motion
  let ids: string[] = [];
  ids = toggleCatalogFeatureId(ids, stylePick.id);
  if (Math.random() > 0.35) ids = toggleCatalogFeatureId(ids, geoPick.id);
  ids = toggleCatalogFeatureId(ids, kinPick.id);
  return ids;
}

import type { ChecklistDevelopmentLevel } from '../types/paud';

export type ReportChecklistSlot = 'agama' | 'jatiDiri' | 'steam' | 'p5';

export interface Cp2025Indicator {
  id: string;
  slot: ReportChecklistSlot;
  subElement: string;
  label: string;
  narrativeFragment: string;
}

export interface Cp2025SlotMeta {
  slot: ReportChecklistSlot;
  title: string;
  referenceLabel: string;
  referenceNote: string;
}

export interface ChecklistLevelMeta {
  value: ChecklistDevelopmentLevel;
  shortLabel: ChecklistDevelopmentLevel;
  title: string;
  description: string;
}

export const CHECKLIST_LEVEL_OPTIONS: readonly ChecklistLevelMeta[] = [
  {
    value: 'BB',
    shortLabel: 'BB',
    title: 'Belum Berkembang',
    description: 'Masih membutuhkan bimbingan dan contoh langsung dari pendidik.',
  },
  {
    value: 'MB',
    shortLabel: 'MB',
    title: 'Mulai Berkembang',
    description: 'Mulai tampak dan berlatih melakukan dengan sesekali diingatkan.',
  },
  {
    value: 'BSH',
    shortLabel: 'BSH',
    title: 'Berkembang Sesuai Harapan',
    description: 'Sudah konsisten dilakukan secara mandiri sesuai tahap usianya.',
  },
  {
    value: 'BSB',
    shortLabel: 'BSB',
    title: 'Berkembang Sangat Baik',
    description: 'Melampaui harapan, mantap, dan mampu memberi contoh bagi teman.',
  },
] as const;

export const VALID_CHECKLIST_LEVELS = new Set<ChecklistDevelopmentLevel>([
  'BB',
  'MB',
  'BSH',
  'BSB',
]);

export const CP_2025_SLOT_META: Record<ReportChecklistSlot, Cp2025SlotMeta> = {
  agama: {
    slot: 'agama',
    title: 'Nilai Agama dan Budi Pekerti',
    referenceLabel: 'CP PAUD 2025 · BSKAP No. 046/H/KR/2025',
    referenceNote:
      'Sub-elemen keimanan, ibadah, akhlak mulia, dan peduli alam terintegrasi Pembelajaran Mendalam.',
  },
  jatiDiri: {
    slot: 'jatiDiri',
    title: 'Jati Diri',
    referenceLabel: 'CP PAUD 2025 · BSKAP No. 046/H/KR/2025',
    referenceNote:
      'Sub-elemen identitas, regulasi emosi berkesadaran, sosial & aturan, serta fisik motorik.',
  },
  steam: {
    slot: 'steam',
    title: 'Literasi, Matematika, Sains, Teknologi, Rekayasa & Seni',
    referenceLabel: 'CP PAUD 2025 · BSKAP No. 046/H/KR/2025',
    referenceNote:
      'Sub-elemen literasi bermakna, numerasi, inkuiri sains, rekayasa & teknologi, dan seni ekspresif.',
  },
  p5: {
    slot: 'p5',
    title: 'Kokurikuler & Pembelajaran Mendalam',
    referenceLabel: 'Panduan Kokurikuler PAUD 2025 · 8 Dimensi Profil Lulusan',
    referenceNote:
      '8 Dimensi Profil Lulusan dan praktik Pembelajaran Mendalam (Berkesadaran, Bermakna, Menggembirakan).',
  },
};

export const CP_2025_INDICATORS: readonly Cp2025Indicator[] = [
  // 1. Nilai Agama dan Budi Pekerti
  {
    id: 'nabp-tuhan-1',
    slot: 'agama',
    subElement: 'Keimanan & Praktik Ibadah',
    label: 'Menyebutkan Tuhan Yang Maha Esa sebagai pencipta dirinya sendiri.',
    narrativeFragment: 'menyebutkan Tuhan Yang Maha Esa sebagai pencipta dirinya sendiri',
  },
  {
    id: 'nabp-tuhan-2',
    slot: 'agama',
    subElement: 'Keimanan & Praktik Ibadah',
    label: 'Menyebutkan Tuhan sebagai pencipta makhluk hidup (hewan dan tumbuhan) dan alam semesta.',
    narrativeFragment: 'menyebutkan Tuhan sebagai pencipta makhluk hidup dan alam semesta',
  },
  {
    id: 'nabp-tuhan-3',
    slot: 'agama',
    subElement: 'Keimanan & Praktik Ibadah',
    label: 'Melafalkan doa harian sebelum dan sesudah melakukan kegiatan.',
    narrativeFragment: 'melafalkan doa harian sebelum dan sesudah melakukan kegiatan',
  },
  {
    id: 'nabp-tuhan-4',
    slot: 'agama',
    subElement: 'Keimanan & Praktik Ibadah',
    label: 'Melafalkan doa harian saat masuk/keluar ruangan atau sebelum/sesudah tidur.',
    narrativeFragment: 'melafalkan doa harian saat masuk/keluar ruangan atau istirahat',
  },
  {
    id: 'nabp-tuhan-5',
    slot: 'agama',
    subElement: 'Keimanan & Praktik Ibadah',
    label: 'Mempraktikkan gerakan dan tata cara ibadah sederhana sesuai agama/kepercayaannya.',
    narrativeFragment: 'mempraktikkan gerakan dan tata cara ibadah sederhana sesuai keyakinannya',
  },
  {
    id: 'nabp-tuhan-6',
    slot: 'agama',
    subElement: 'Keimanan & Praktik Ibadah',
    label: 'Mengucapkan kalimat syukur atau pujian secara spontan saat melihat pemandangan/ciptaan Tuhan yang indah.',
    narrativeFragment: 'mengucapkan kalimat syukur secara spontan saat melihat keindahan ciptaan Tuhan',
  },
  {
    id: 'nabp-tuhan-7',
    slot: 'agama',
    subElement: 'Keimanan & Praktik Ibadah',
    label: 'Menunjukkan ekspresi kagum (tersenyum, berseru positif, atau mengamati lama) terhadap ciptaan Tuhan.',
    narrativeFragment: 'menunjukkan ekspresi kagum dan antusias terhadap keindahan ciptaan Tuhan',
  },
  {
    id: 'nabp-diri-1',
    slot: 'agama',
    subElement: 'Menghargai Diri & Rasa Syukur',
    label: 'Mencuci tangan pakai sabun dengan air mengalir pada waktu yang tepat.',
    narrativeFragment: 'mencuci tangan pakai sabun dengan air mengalir secara mandiri',
  },
  {
    id: 'nabp-diri-2',
    slot: 'agama',
    subElement: 'Menghargai Diri & Rasa Syukur',
    label: 'Menjaga kebersihan dan kerapian pakaian serta penampilan diri secara sadar.',
    narrativeFragment: 'menjaga kebersihan dan kerapian penampilan diri secara sadar',
  },
  {
    id: 'nabp-diri-3',
    slot: 'agama',
    subElement: 'Menghargai Diri & Rasa Syukur',
    label: 'Membedakan benda atau aktivitas yang aman dan berbahaya bagi diri sendiri.',
    narrativeFragment: 'membedakan benda atau aktivitas yang aman dan berbahaya bagi diri sendiri',
  },
  {
    id: 'nabp-diri-4',
    slot: 'agama',
    subElement: 'Menghargai Diri & Rasa Syukur',
    label: 'Menghindari situasi atau benda berbahaya di sekitar tanpa harus diperingatkan berulang.',
    narrativeFragment: 'menghindari situasi atau benda berbahaya di sekitar tanpa harus diperingatkan berulang',
  },
  {
    id: 'nabp-diri-5',
    slot: 'agama',
    subElement: 'Menghargai Diri & Rasa Syukur',
    label: 'Membiasakan makan dan minum makanan bergizi yang tersedia.',
    narrativeFragment: 'membiasakan diri mengonsumsi makanan dan minuman bergizi yang tersedia',
  },
  {
    id: 'nabp-diri-6',
    slot: 'agama',
    subElement: 'Menghargai Diri & Rasa Syukur',
    label: 'Berdoa dengan tertib sebelum dan sesudah makan.',
    narrativeFragment: 'berdoa dengan tertib sebelum dan sesudah makan',
  },
  {
    id: 'nabp-sesama-1',
    slot: 'agama',
    subElement: 'Budi Pekerti & Menghargai Sesama',
    label: 'Berkata jujur saat ditanya atau mengakui perbuatan sendiri.',
    narrativeFragment: 'berkata jujur dan berani mengakui perbuatan sendiri dengan santun',
  },
  {
    id: 'nabp-sesama-2',
    slot: 'agama',
    subElement: 'Budi Pekerti & Menghargai Sesama',
    label: 'Mengembalikan barang yang ditemukan atau dipinjam kepada pemiliknya.',
    narrativeFragment: 'mengembalikan barang yang ditemukan atau dipinjam kepada pemiliknya',
  },
  {
    id: 'nabp-sesama-3',
    slot: 'agama',
    subElement: 'Budi Pekerti & Menghargai Sesama',
    label: 'Mengucapkan salam saat bertemu guru, teman, atau tamu.',
    narrativeFragment: 'mengucapkan salam dengan santun saat bertemu guru, teman, atau tamu',
  },
  {
    id: 'nabp-sesama-4',
    slot: 'agama',
    subElement: 'Budi Pekerti & Menghargai Sesama',
    label: 'Meminta izin sebelum meminjam mainan atau menggunakan barang orang lain.',
    narrativeFragment: 'meminta izin dengan sopan sebelum meminjam mainan atau barang orang lain',
  },
  {
    id: 'nabp-sesama-5',
    slot: 'agama',
    subElement: 'Budi Pekerti & Menghargai Sesama',
    label: 'Mengucapkan terima kasih setelah menerima bantuan atau pemberian.',
    narrativeFragment: 'mengucapkan terima kasih setelah menerima bantuan atau pemberian',
  },
  {
    id: 'nabp-sesama-6',
    slot: 'agama',
    subElement: 'Budi Pekerti & Menghargai Sesama',
    label: 'Mengucapkan maaf secara tulus saat melakukan kesalahan.',
    narrativeFragment: 'mengucapkan maaf secara tulus ketika melakukan kesalahan',
  },
  {
    id: 'nabp-sesama-7',
    slot: 'agama',
    subElement: 'Budi Pekerti & Menghargai Sesama',
    label: 'Menunjukkan sikap ramah dan menghargai teman yang memiliki perbedaan (bahasa, kebiasaan, atau latar belakang).',
    narrativeFragment: 'menunjukkan sikap ramah dan menghargai teman yang memiliki perbedaan',
  },
  {
    id: 'nabp-sesama-8',
    slot: 'agama',
    subElement: 'Budi Pekerti & Menghargai Sesama',
    label: 'Menunjukkan empati saat melihat teman sedih, sakit, atau kesulitan.',
    narrativeFragment: 'menunjukkan empati saat melihat teman sedih, sakit, atau mengalami kesulitan',
  },
  {
    id: 'nabp-sesama-9',
    slot: 'agama',
    subElement: 'Budi Pekerti & Menghargai Sesama',
    label: 'Menawarkan bantuan sederhana saat teman membutuhkan.',
    narrativeFragment: 'menawarkan bantuan sederhana dengan tulus saat teman membutuhkan',
  },
  {
    id: 'nabp-alam-1',
    slot: 'agama',
    subElement: 'Menghargai Alam & Makhluk Hidup',
    label: 'Menyiram atau merawat tanaman di sekitar sekolah/rumah dengan hati-hati.',
    narrativeFragment: 'menyiram dan merawat tanaman di sekitar dengan penuh perhatian',
  },
  {
    id: 'nabp-alam-2',
    slot: 'agama',
    subElement: 'Menghargai Alam & Makhluk Hidup',
    label: 'Memperlakukan hewan atau serangga kecil dengan lembut dan tidak menyakiti.',
    narrativeFragment: 'memperlakukan hewan atau serangga kecil dengan lembut dan penuh kasih',
  },
  {
    id: 'nabp-alam-3',
    slot: 'agama',
    subElement: 'Menghargai Alam & Makhluk Hidup',
    label: 'Membuang sampah pada tempatnya secara sadar tanpa disuruh.',
    narrativeFragment: 'membuang sampah pada tempatnya secara sadar dan mandiri',
  },
  {
    id: 'nabp-alam-4',
    slot: 'agama',
    subElement: 'Menghargai Alam & Makhluk Hidup',
    label: 'Menutup keran air setelah digunakan untuk menghemat air.',
    narrativeFragment: 'menutup keran air setelah digunakan untuk membiasakan hemat air',
  },
  {
    id: 'nabp-alam-5',
    slot: 'agama',
    subElement: 'Menghargai Alam & Makhluk Hidup',
    label: 'Mematikan lampu atau kipas/alat listrik saat tidak dipakai.',
    narrativeFragment: 'mematikan alat listrik atau lampu saat tidak dipakai sebagai wujud hemat energi',
  },

  // 2. Jati Diri
  {
    id: 'jd-identitas-1',
    slot: 'jatiDiri',
    subElement: 'Identitas Diri & Budaya',
    label: 'Menyebutkan ciri fisik, minat, atau kebutuhan dasar dirinya.',
    narrativeFragment: 'menyebutkan ciri fisik, minat, serta kebutuhan dasar dirinya dengan percaya diri',
  },
  {
    id: 'jd-identitas-2',
    slot: 'jatiDiri',
    subElement: 'Identitas Diri & Budaya',
    label: 'Menjelaskan perannya sebagai anak/anggota keluarga di rumah dan anggota kelas/sekolah.',
    narrativeFragment: 'menjelaskan perannya sebagai anggota keluarga di rumah dan warga sekolah',
  },
  {
    id: 'jd-identitas-3',
    slot: 'jatiDiri',
    subElement: 'Identitas Diri & Budaya',
    label: 'Mengenali unsur budaya lokal (lagu daerah, permainan tradisional, pakaian, atau makanan khas daerah).',
    narrativeFragment: 'mengenali unsur budaya lokal seperti lagu daerah atau permainan tradisional',
  },
  {
    id: 'jd-identitas-4',
    slot: 'jatiDiri',
    subElement: 'Identitas Diri & Budaya',
    label: 'Menunjukkan rasa bangga atau senang saat terlibat dalam kegiatan budaya lokal.',
    narrativeFragment: 'menunjukkan rasa bangga dan antusias saat terlibat dalam kegiatan budaya lokal',
  },
  {
    id: 'jd-identitas-5',
    slot: 'jatiDiri',
    subElement: 'Identitas Diri & Budaya',
    label: 'Menyampaikan pilihan kegiatan main atau pendapatnya dengan suara jelas dan percaya diri.',
    narrativeFragment: 'menyampaikan pilihan kegiatan main dan pendapatnya dengan suara jelas',
  },
  {
    id: 'jd-emosi-1',
    slot: 'jatiDiri',
    subElement: 'Kematangan Emosi & Regulasi Diri',
    label: 'Mengenali dan menamai emosi yang sedang dirasakan (senang, sedih, marah, kecewa, takut).',
    narrativeFragment: 'mengenali dan menamai emosi yang sedang dirasakan secara tepat',
  },
  {
    id: 'jd-emosi-2',
    slot: 'jatiDiri',
    subElement: 'Kematangan Emosi & Regulasi Diri',
    label: 'Mengekspresikan emosi secara wajar tanpa memukul, melempar barang, atau menyakiti diri/orang lain.',
    narrativeFragment: 'mengekspresikan emosi secara wajar tanpa perilaku agresif atau menyakiti orang lain',
  },
  {
    id: 'jd-emosi-3',
    slot: 'jatiDiri',
    subElement: 'Kematangan Emosi & Regulasi Diri',
    label: 'Tetap mau mencoba kembali saat mengalami kesulitan atau kegagalan dalam permainan.',
    narrativeFragment: 'menunjukkan semangat mencoba kembali saat menghadapi kesulitan dalam permainan',
  },
  {
    id: 'jd-emosi-4',
    slot: 'jatiDiri',
    subElement: 'Kematangan Emosi & Regulasi Diri',
    label: 'Melakukan teknik menenangkan diri (tarik napas dalam, diam sejenak, atau duduk tenang) saat marah atau kecewa.',
    narrativeFragment: 'mulai berlatih menenangkan diri dengan teknik pernapasan saat merasa kecewa atau marah',
  },
  {
    id: 'jd-sosial-1',
    slot: 'jatiDiri',
    subElement: 'Keterampilan Sosial & Aturan',
    label: ' Menyebutkan dan mengikuti aturan main serta kesepakatan kelas.',
    narrativeFragment: 'menyebutkan dan mengikuti aturan main serta kesepakatan kelas bersama',
  },
  {
    id: 'jd-sosial-2',
    slot: 'jatiDiri',
    subElement: 'Keterampilan Sosial & Aturan',
    label: 'Mau berbagi alat main dengan teman.',
    narrativeFragment: 'menunjukkan sikap dermawan dengan mau berbagi alat main bersama teman',
  },
  {
    id: 'jd-sosial-3',
    slot: 'jatiDiri',
    subElement: 'Keterampilan Sosial & Aturan',
    label: 'Menunggu giliran bermain dengan sabar.',
    narrativeFragment: 'menunggu giliran dengan sabar saat menggunakan fasilitas atau mainan bersama',
  },
  {
    id: 'jd-sosial-4',
    slot: 'jatiDiri',
    subElement: 'Keterampilan Sosial & Aturan',
    label: 'Bekerja sama menyelesaikan tugas atau permainan bersama teman.',
    narrativeFragment: 'bekerja sama dengan baik untuk menyelesaikan tugas atau permainan kelompok',
  },
  {
    id: 'jd-sosial-5',
    slot: 'jatiDiri',
    subElement: 'Keterampilan Sosial & Aturan',
    label: 'Berdiskusi atau mencari solusi damai saat terjadi perbedaan pendapat ketika bermain.',
    narrativeFragment: 'berdiskusi secara damai untuk mencari solusi saat ada perbedaan pendapat',
  },
  {
    id: 'jd-motorik-1',
    slot: 'jatiDiri',
    subElement: 'Fisik Motorik & Kemandirian',
    label: 'Melakukan gerakan motorik kasar (berjalan di garis/papan titian, melompat, berlari, melempar, menangkap) dengan seimbang dan terarah.',
    narrativeFragment: 'melakukan gerakan motorik kasar secara seimbang, terarah, dan lincah',
  },
  {
    id: 'jd-motorik-2',
    slot: 'jatiDiri',
    subElement: 'Fisik Motorik & Kemandirian',
    label: 'Memakai dan melepas sepatu, tas, atau perlengkapan pribadi secara mandiri.',
    narrativeFragment: 'memakai dan melepas perlengkapan pribadinya secara mandiri',
  },
  {
    id: 'jd-motorik-3',
    slot: 'jatiDiri',
    subElement: 'Fisik Motorik & Kemandirian',
    label: 'Membereskan dan merapikan kembali mainan atau alat belajar setelah digunakan.',
    narrativeFragment: 'bertanggung jawab membereskan kembali mainan dan alat belajar pada tempatnya',
  },
  {
    id: 'jd-motorik-4',
    slot: 'jatiDiri',
    subElement: 'Fisik Motorik & Kemandirian',
    label: 'Menggunakan alat motorik halus (gunting, penjepit, kuas, krayon, pensil warna) dengan kontrol jari yang baik.',
    narrativeFragment: 'menggunakan alat motorik halus dengan kontrol jari yang lentur dan teliti',
  },

  // 3. Dasar-dasar Literasi, Matematika, Sains, Teknologi, Rekayasa, dan Seni
  {
    id: 'steam-lit-1',
    slot: 'steam',
    subElement: 'Literasi & Komunikasi',
    label: 'Menyimak cerita atau instruksi lisan hingga selesai.',
    narrativeFragment: 'menyimak cerita dan instruksi lisan dengan penuh perhatian hingga selesai',
  },
  {
    id: 'steam-lit-2',
    slot: 'steam',
    subElement: 'Literasi & Komunikasi',
    label: 'Menjawab pertanyaan sederhana terkait cerita atau pesan yang didengar.',
    narrativeFragment: 'menjawab pertanyaan sederhana terkait cerita atau pesan yang didengar',
  },
  {
    id: 'steam-lit-3',
    slot: 'steam',
    subElement: 'Literasi & Komunikasi',
    label: 'Mengungkapkan ide atau cerita pengalaman secara lisan dengan kalimat yang mudah dipahami.',
    narrativeFragment: 'mengungkapkan ide dan pengalaman secara lisan dengan kalimat yang runtut',
  },
  {
    id: 'steam-lit-4',
    slot: 'steam',
    subElement: 'Literasi & Komunikasi',
    label: 'Memilih dan membuka buku bacaan atas kemauan sendiri.',
    narrativeFragment: 'menunjukkan minat membaca dengan memilih dan membuka buku atas inisiatif sendiri',
  },
  {
    id: 'steam-lit-5',
    slot: 'steam',
    subElement: 'Literasi & Komunikasi',
    label: 'Mengenal simbol huruf, bunyi huruf awal, atau membuat coretan/tulisan yang memiliki makna bagi dirinya.',
    narrativeFragment: 'mengenal simbol huruf dan membuat coretan bermakna yang menceritakan suatu pesan',
  },
  {
    id: 'steam-lit-6',
    slot: 'steam',
    subElement: 'Literasi & Komunikasi',
    label: 'Menceritakan kembali urutan peristiwa sederhana dari cerita atau kegiatan main.',
    narrativeFragment: 'menceritakan kembali urutan peristiwa sederhana dari sebuah cerita atau kegiatan',
  },
  {
    id: 'steam-mat-1',
    slot: 'steam',
    subElement: 'Matematika & Numerasi',
    label: 'Membilang benda nyata secara berurutan dengan menunjuk satu per satu.',
    narrativeFragment: 'membilang benda nyata secara berurutan dengan ketelitian menunjuk satu persatu',
  },
  {
    id: 'steam-mat-2',
    slot: 'steam',
    subElement: 'Matematika & Numerasi',
    label: 'Mengenal lambang bilangan dan menghubungkannya dengan jumlah benda.',
    narrativeFragment: 'mengenal lambang bilangan serta menghubungkannya dengan jumlah benda riil',
  },
  {
    id: 'steam-mat-3',
    slot: 'steam',
    subElement: 'Matematika & Numerasi',
    label: 'Membandingkan dua kelompok benda (lebih banyak, lebih sedikit, atau sama banyak).',
    narrativeFragment: 'membandingkan jumlah dua kelompok benda dengan konsep lebih banyak atau sedikit',
  },
  {
    id: 'steam-mat-4',
    slot: 'steam',
    subElement: 'Matematika & Numerasi',
    label: 'Mengenali dan melanjutkan pola sederhana (seperti merah-biru-merah-biru).',
    narrativeFragment: 'mengenali serta melanjutkan urutan pola sederhana dengan tepat',
  },
  {
    id: 'steam-mat-5',
    slot: 'steam',
    subElement: 'Matematika & Numerasi',
    label: 'Mengenali bentuk geometri dasar (lingkaran, segitiga, persegi, persegi panjang) di sekitar.',
    narrativeFragment: 'mengenal dan menyebutkan bentuk geometri dasar yang ditemukan di sekitar',
  },
  {
    id: 'steam-mat-6',
    slot: 'steam',
    subElement: 'Matematika & Numerasi',
    label: 'Membandingkan ukuran benda (panjang-pendek, tinggi-rendah, berat-ringan).',
    narrativeFragment: 'membandingkan ukuran benda melalui pengamatan langsung secara cermat',
  },
  {
    id: 'steam-mat-7',
    slot: 'steam',
    subElement: 'Matematika & Numerasi',
    label: 'Menggunakan kata posisi/ruang (atas-bawah, depan-belakang, dalam-luar) saat bermain.',
    narrativeFragment: 'menggunakan kosakata posisi dan ruang secara tepat saat bermain',
  },
  {
    id: 'steam-sains-1',
    slot: 'steam',
    subElement: 'Sains & Proses Inkuiri',
    label: 'Mengamati objek atau fenomena di sekitar dengan penuh rasa ingin tahu.',
    narrativeFragment: 'mengamati objek dan fenomena di sekitar dengan rasa ingin tahu yang tinggi',
  },
  {
    id: 'steam-sains-2',
    slot: 'steam',
    subElement: 'Sains & Proses Inkuiri',
    label: 'Mengajukan pertanyaan "mengapa" atau "bagaimana" tentang hal yang diamati.',
    narrativeFragment: 'aktif mengajukan pertanyaan kritis mengenai hal-hal baru yang diamatinya',
  },
  {
    id: 'steam-sains-3',
    slot: 'steam',
    subElement: 'Sains & Proses Inkuiri',
    label: 'Mengelompokkan benda berdasarkan satu ciri tertentu (warna, bentuk, ukuran, atau tekstur).',
    narrativeFragment: 'mengelompokkan aneka benda berdasarkan ciri fisik tertentu',
  },
  {
    id: 'steam-sains-4',
    slot: 'steam',
    subElement: 'Sains & Proses Inkuiri',
    label: 'Menyebutkan hubungan sebab-akibat sederhana dari peristiwa yang diamati.',
    narrativeFragment: 'memahami dan menjelaskan hubungan sebab-akibat sederhana dari suatu peristiwa',
  },
  {
    id: 'steam-sains-5',
    slot: 'steam',
    subElement: 'Sains & Proses Inkuiri',
    label: 'Membuat tebakan/dugaan awal sebelum mencoba suatu kegiatan atau percobaan sederhana.',
    narrativeFragment: 'berani mengemukakan dugaan awal sebelum melakukan percobaan sains',
  },
  {
    id: 'steam-sains-6',
    slot: 'steam',
    subElement: 'Sains & Proses Inkuiri',
    label: 'Menceritakan hasil pengamatan setelah melakukan percobaan atau eksplorasi.',
    narrativeFragment: 'menceritakan hasil temuan dan pengamatan setelah melakukan eksplorasi',
  },
  {
    id: 'steam-tek-1',
    slot: 'steam',
    subElement: 'Teknologi & Rekayasa',
    label: 'Menggunakan alat bantu sederhana (sendok penjepit, kaca pembesar, sekop kecil, tuas mainan) dengan cara yang aman.',
    narrativeFragment: 'menggunakan alat bantu sederhana secara terampil dan aman',
  },
  {
    id: 'steam-tek-2',
    slot: 'steam',
    subElement: 'Teknologi & Rekayasa',
    label: 'Menggunakan media digital/alat teknologi sederhana sesuai aturan dan pendampingan.',
    narrativeFragment: 'memanfaatkan gawai atau teknologi edukasi sederhana sesuai aturan bersama',
  },
  {
    id: 'steam-tek-3',
    slot: 'steam',
    subElement: 'Teknologi & Rekayasa',
    label: 'Merencanakan bentuk bangunan atau alat sebelum mulai menyusun.',
    narrativeFragment: 'merencanakan rancangan bangunan atau karya rekayasa sebelum menyusunnya',
  },
  {
    id: 'steam-tek-4',
    slot: 'steam',
    subElement: 'Teknologi & Rekayasa',
    label: 'Membangun konstruksi (balok, loose parts, kardus, bahan alam) agar kokoh atau sesuai tujuan main.',
    narrativeFragment: 'membangun konstruksi balok atau bahan lepas yang kokoh dan fungsional',
  },
  {
    id: 'steam-seni-1',
    slot: 'steam',
    subElement: 'Seni & Kreativitas',
    label: 'Mengekspresikan gagasan melalui karya seni rupa (menggambar, melukis, kolase, membentuk).',
    narrativeFragment: 'mengekspresikan gagasan kreatif melalui berbagai teknik seni rupa',
  },
  {
    id: 'steam-seni-2',
    slot: 'steam',
    subElement: 'Seni & Kreativitas',
    label: 'Mengekspresikan diri melalui irama/musik, lagu, gerak tubuh, atau bermain peran.',
    narrativeFragment: 'mengekspresikan diri secara riang melalui musik, lagu, dan gerak tubuh',
  },
  {
    id: 'steam-seni-3',
    slot: 'steam',
    subElement: 'Seni & Kreativitas',
    label: 'Menunjukkan rasa senang terhadap hasil karyanya sendiri.',
    narrativeFragment: 'menunjukkan rasa bangga dan gembira terhadap karya seni ciptaannya',
  },
  {
    id: 'steam-seni-4',
    slot: 'steam',
    subElement: 'Seni & Kreativitas',
    label: 'Memberikan apresiasi atau pujian positif terhadap karya teman.',
    narrativeFragment: 'memberikan apresiasi dan pujian yang positif terhadap hasil karya teman',
  },

  // 4. Kokurikuler (Pembelajaran Mendalam & 8 Dimensi Profil Lulusan)
  {
    id: 'kok-1',
    slot: 'p5',
    subElement: '8 Dimensi Profil Lulusan',
    label: 'Keimanan & Ketakwaan: Menunjukkan sikap jujur dan syukur saat menjalankan tugas atau proyek pembiasaan.',
    narrativeFragment: 'menunjukkan sikap jujur dan penuh syukur dalam setiap kegiatan proyek',
  },
  {
    id: 'kok-2',
    slot: 'p5',
    subElement: '8 Dimensi Profil Lulusan',
    label: 'Kewargaan: Menunjukkan kepedulian terhadap kebersihan dan ketertiban lingkungan bersama dalam kegiatan proyek.',
    narrativeFragment: 'peduli terhadap kebersihan lingkungan dan ketertiban bersama saat projek',
  },
  {
    id: 'kok-3',
    slot: 'p5',
    subElement: '8 Dimensi Profil Lulusan',
    label: 'Penalaran Kritis: Mengidentifikasi masalah sederhana saat kegiatan proyek berlangsung.',
    narrativeFragment: 'mampu mengidentifikasi persoalan sederhana yang muncul selama kegiatan projek',
  },
  {
    id: 'kok-4',
    slot: 'p5',
    subElement: '8 Dimensi Profil Lulusan',
    label: 'Penalaran Kritis (Solusi): Mengusulkan ide perbaikan atau cara mengatasi masalah sederhana tersebut.',
    narrativeFragment: 'mengusulkan gagasan solutif untuk mengatasi kendala dalam kegiatan projek',
  },
  {
    id: 'kok-5',
    slot: 'p5',
    subElement: '8 Dimensi Profil Lulusan',
    label: 'Kreativitas: Mengolah bahan main atau barang bekas/loose parts menjadi bentuk atau karya baru.',
    narrativeFragment: 'mengolah barang bekas dan loose parts menjadi karya projek yang kreatif',
  },
  {
    id: 'kok-6',
    slot: 'p5',
    subElement: '8 Dimensi Profil Lulusan',
    label: 'Kolaborasi: Membagi peran dan bekerja sama dengan anggota kelompok saat mengerjakan proyek.',
    narrativeFragment: 'berbagi peran dan bekerja sama secara harmonis dalam kelompok projek',
  },
  {
    id: 'kok-7',
    slot: 'p5',
    subElement: '8 Dimensi Profil Lulusan',
    label: 'Kemandirian: Memilih kegiatan proyek dan menyelesaikannya hingga tuntas dengan inisiatif sendiri.',
    narrativeFragment: 'berinisiatif memilih kegiatan projek dan menyelesaikannya secara mandiri',
  },
  {
    id: 'kok-8',
    slot: 'p5',
    subElement: '8 Dimensi Profil Lulusan',
    label: 'Kesehatan: Menerapkan kebiasaan hidup bersih dan bugar selama kegiatan proyek.',
    narrativeFragment: 'menerapkan perilaku hidup bersih dan bugar selama berkegiatan projek',
  },
  {
    id: 'kok-9',
    slot: 'p5',
    subElement: '8 Dimensi Profil Lulusan',
    label: 'Komunikasi: Menceritakan cara membuat dan hasil proyek kepada orang lain secara runtut.',
    narrativeFragment: 'menceritakan proses pembuatan dan hasil projek secara runtut dan percaya diri',
  },
  {
    id: 'kok-pm-1',
    slot: 'p5',
    subElement: 'Praktik Pembelajaran Mendalam',
    label: 'Berkesadaran (Mindful): Memusatkan perhatian dan menyadari langkah yang sedang dikerjakan tanpa terburu-buru.',
    narrativeFragment: 'memusatkan perhatian dan menyadari setiap langkah kegiatan secara saksama',
  },
  {
    id: 'kok-pm-2',
    slot: 'p5',
    subElement: 'Praktik Pembelajaran Mendalam',
    label: 'Bermakna (Meaningful): Mengaitkan kegiatan main/proyek dengan pengalaman nyata di rumah atau lingkungan sekitar.',
    narrativeFragment: 'mengaitkan pengalaman projek dengan kehidupan nyata di rumah dan sekitarnya',
  },
  {
    id: 'kok-pm-3',
    slot: 'p5',
    subElement: 'Praktik Pembelajaran Mendalam',
    label: 'Menggembirakan & Reflektif: Menunjukkan antusiasme saat bereksplorasi dan menyebutkan hal baru yang dipelajari setelah kegiatan.',
    narrativeFragment: 'tampak antusias bereksplorasi serta mampu merefleksikan hal baru yang dipelajari',
  },
] as const;

const INDICATOR_BY_ID = new Map(CP_2025_INDICATORS.map((item) => [item.id, item]));
const VALID_INDICATOR_IDS = new Set(CP_2025_INDICATORS.map((item) => item.id));

export function normalizeChecklistIds(raw?: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const val of raw) {
    if (typeof val !== 'string') continue;
    const clean = val.trim();
    if (!clean || seen.has(clean) || !VALID_INDICATOR_IDS.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

export function normalizeChecklistLevels(
  rawLevels?: unknown,
  legacyIds?: unknown
): Record<string, ChecklistDevelopmentLevel> {
  const out: Record<string, ChecklistDevelopmentLevel> = {};
  if (rawLevels && typeof rawLevels === 'object' && !Array.isArray(rawLevels)) {
    for (const [key, val] of Object.entries(rawLevels as Record<string, unknown>)) {
      const cleanKey = key.trim();
      if (!VALID_INDICATOR_IDS.has(cleanKey)) continue;
      if (typeof val === 'string' && VALID_CHECKLIST_LEVELS.has(val as ChecklistDevelopmentLevel)) {
        out[cleanKey] = val as ChecklistDevelopmentLevel;
      }
    }
  }
  const hasExplicitLevels = Object.keys(out).length > 0;
  if (!hasExplicitLevels) {
    for (const id of normalizeChecklistIds(legacyIds)) {
      if (!(id in out)) {
        out[id] = 'BSH';
      }
    }
  }
  return out;
}

export function deriveChecklistIdsFromLevels(
  levels: Record<string, ChecklistDevelopmentLevel>
): string[] {
  const out: string[] = [];
  for (const item of CP_2025_INDICATORS) {
    if (item.id in levels && VALID_CHECKLIST_LEVELS.has(levels[item.id])) {
      out.push(item.id);
    }
  }
  return out;
}

export function getIndicatorsBySlot(slot: ReportChecklistSlot): Cp2025Indicator[] {
  return CP_2025_INDICATORS.filter((item) => item.slot === slot);
}

function joinNaturalFragments(fragments: string[]): string {
  if (fragments.length === 0) return '';
  if (fragments.length === 1) return fragments[0];
  if (fragments.length === 2) return `${fragments[0]} serta ${fragments[1]}`;
  return `${fragments.slice(0, -1).join(', ')}, serta ${fragments[fragments.length - 1]}`;
}

export function composeChecklistNarrative(
  slot: ReportChecklistSlot,
  levelsOrIds: Record<string, ChecklistDevelopmentLevel> | string[],
  nickname: string
): string {
  const name = nickname.trim() || 'anak';
  const levels: Record<string, ChecklistDevelopmentLevel> = Array.isArray(levelsOrIds)
    ? normalizeChecklistLevels(undefined, levelsOrIds)
    : normalizeChecklistLevels(levelsOrIds);

  const selected = CP_2025_INDICATORS.filter(
    (item) => item.slot === slot && item.id in levels
  );
  if (selected.length === 0) return '';

  const bsb = selected.filter((i) => levels[i.id] === 'BSB').map((i) => i.narrativeFragment);
  const bsh = selected.filter((i) => levels[i.id] === 'BSH').map((i) => i.narrativeFragment);
  const mb = selected.filter((i) => levels[i.id] === 'MB').map((i) => i.narrativeFragment);
  const bb = selected.filter((i) => levels[i.id] === 'BB').map((i) => i.narrativeFragment);

  const sentences: string[] = [];
  if (bsb.length > 0) {
    sentences.push(
      `Pada semester ini, Ananda ${name} berkembang sangat baik dan mantap dalam ${joinNaturalFragments(bsb)}.`
    );
  }
  if (bsh.length > 0) {
    const opener = sentences.length === 0 ? `Pada semester ini, Ananda ${name}` : `Selain itu, Ananda`;
    sentences.push(
      `${opener} sudah berkembang sesuai harapan dengan mampu ${joinNaturalFragments(bsh)}.`
    );
  }
  if (mb.length > 0) {
    const opener = sentences.length === 0 ? `Selama kegiatan bermain, Ananda ${name}` : `Di sisi lain, Ananda`;
    sentences.push(
      `${opener} mulai berkembang dan terus berlatih untuk ${joinNaturalFragments(mb)}.`
    );
  }
  if (bb.length > 0) {
    const opener = sentences.length === 0 ? `Pada semester ini, Ananda ${name}` : `Untuk penguatan berikutnya, Ananda`;
    sentences.push(
      `${opener} masih memerlukan pendampingan hangat dari pendidik serta orang tua saat ${joinNaturalFragments(bb)}.`
    );
  }

  return sentences.join(' ');
}

const LEVEL_FULL_LABEL: Record<ChecklistDevelopmentLevel, string> = {
  BB: 'BB - Belum Berkembang (butuh bimbingan)',
  MB: 'MB - Mulai Berkembang (berlatih mandiri)',
  BSH: 'BSH - Berkembang Sesuai Harapan (konsisten mandiri)',
  BSB: 'BSB - Berkembang Sangat Baik (mantap & mampu mencontohkan)',
};

export function formatCheckedIndicatorsForAi(
  rawIdsOrLevels?: unknown,
  rawLevelsOpt?: unknown
): string {
  const levels =
    rawLevelsOpt !== undefined
      ? normalizeChecklistLevels(rawLevelsOpt, rawIdsOrLevels)
      : Array.isArray(rawIdsOrLevels)
        ? normalizeChecklistLevels(undefined, rawIdsOrLevels)
        : normalizeChecklistLevels(rawIdsOrLevels);

  const selectedIds = deriveChecklistIdsFromLevels(levels);
  if (selectedIds.length === 0) return '';

  const slots: ReportChecklistSlot[] = ['agama', 'jatiDiri', 'steam', 'p5'];
  const sections: string[] = [];

  for (const slot of slots) {
    const items = selectedIds
      .map((id) => INDICATOR_BY_ID.get(id))
      .filter((item): item is Cp2025Indicator => Boolean(item && item.slot === slot));
    if (items.length === 0) continue;
    const meta = CP_2025_SLOT_META[slot];
    sections.push(
      `[${meta.title} — ${meta.referenceLabel}]\n${items
        .map((it) => `- [${LEVEL_FULL_LABEL[levels[it.id]]}] (${it.subElement}) ${it.label}`)
        .join('\n')}`
    );
  }

  return sections.join('\n\n');
}

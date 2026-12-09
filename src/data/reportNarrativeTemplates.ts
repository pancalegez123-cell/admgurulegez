export type ReportNarrativeSlot =
  | 'agama'
  | 'jatiDiri'
  | 'steam'
  | 'p5'
  | 'reflection';

export type NarrativeTemplateTone =
  | 'Apresiasi & Semangat'
  | 'Penguatan Kemandirian'
  | 'Saran Pendampingan di Rumah'
  | 'Kolaborasi Orang Tua';

export interface ReportNarrativeTemplateItem {
  id: string;
  slot: ReportNarrativeSlot;
  tone: NarrativeTemplateTone;
  title: string;
  text: string;
}

export const REPORT_NARRATIVE_SLOT_LABELS: Record<ReportNarrativeSlot, string> = {
  agama: '1. Nilai Agama & Budi Pekerti',
  jatiDiri: '2. Jati Diri',
  steam: '3. Literasi & STEAM',
  p5: '4. Kokurikuler / Pembelajaran Mendalam',
  reflection: 'Refleksi & Saran Orang Tua',
};

export const NARRATIVE_TEMPLATE_TONES: NarrativeTemplateTone[] = [
  'Apresiasi & Semangat',
  'Penguatan Kemandirian',
  'Saran Pendampingan di Rumah',
  'Kolaborasi Orang Tua',
];

export const REPORT_NARRATIVE_TEMPLATES: ReportNarrativeTemplateItem[] = [
  // 1. Nilai Agama dan Budi Pekerti
  {
    id: 'agama_apresiasi_ibadah',
    slot: 'agama',
    tone: 'Apresiasi & Semangat',
    title: 'Kebiasaan Doa & Rasa Syukur yang Tumbuh Indah',
    text: 'Selama semester ini, {ananda} menunjukkan kecintaan yang tulus dalam berdoa sebelum dan sesudah berkegiatan. Sikap hormat kepada guru, menyapa teman dengan ramah, serta ucapan terima kasih yang mengalir alami menjadi cerminan budi pekerti yang sangat membanggakan. Semangat terus menjadi anak yang penuh kasih sayang dan membawa keteduhan bagi teman-temannya.',
  },
  {
    id: 'agama_penguatan_empati',
    slot: 'agama',
    tone: 'Penguatan Kemandirian',
    title: 'Menumbuhkan Empati & Kejujuran Sehari-hari',
    text: '{ananda} mulai terbiasa berkata jujur, meminta izin sebelum meminjam mainan, serta sigap menghibur atau membantu teman yang membutuhkan. Kebiasaan menjaga kebersihan diri dan membuang sampah pada tempatnya juga semakin konsisten sebagai wujud rasa syukur atas nikmat kesehatan dari Tuhan Yang Maha Esa.',
  },
  {
    id: 'agama_saran_rumah',
    slot: 'agama',
    tone: 'Saran Pendampingan di Rumah',
    title: 'Pembiasaan Doa Harian & Peduli Alam Bersama Keluarga',
    text: 'Di rumah, Ayah dan Bunda dapat terus memelihara kebiasaan baik {ananda} dengan mengajak berdoa bersama sebelum tidur dan sebelum makan dalam suasana hangat. Melibatkan {ananda} menyiram tanaman atau memberi makan hewan peliharaan juga akan semakin memperkaya rasa kagum dan syukurnya terhadap ciptaan Tuhan.',
  },

  // 2. Jati Diri
  {
    id: 'jati_diri_apresiasi_emosi',
    slot: 'jatiDiri',
    tone: 'Apresiasi & Semangat',
    title: 'Percaya Diri & Mampu Mengenali Perasaan',
    text: 'Perkembangan sosial-emosional {ananda} pada semester ini terasa sangat menggembirakan. {ananda} berani menyampaikan gagasan saat bermain bersama teman, mampu mengenali perasaannya dengan baik, serta mau mencoba kembali dengan senyum ketika menghadapi tantangan permainan baru. Teruslah berani mencoba dan percaya pada kemampuan dirimu, Nak!',
  },
  {
    id: 'jati_diri_kemandirian',
    slot: 'jatiDiri',
    tone: 'Penguatan Kemandirian',
    title: 'Kemandirian Fisik Motorik & Kesepakatan Kelas',
    text: '{ananda} menunjukkan kemajuan kemandirian yang nyata, seperti memakai dan melepas perlengkapan pribadi sendiri serta merapikan mainan setelah digunakan. Dalam kegiatan kelompok, {ananda} belajar bersabar menunggu giliran, berbagi alat main, dan bergerak lincah serta seimbang dalam permainan motorik.',
  },
  {
    id: 'jati_diri_saran_rumah',
    slot: 'jatiDiri',
    tone: 'Saran Pendampingan di Rumah',
    title: 'Melatih Regulasi Emosi & Tanggung Jawab Ringan di Rumah',
    text: 'Ayah dan Bunda dapat mendukung kemandirian {ananda} di rumah dengan memberi kesempatan memilih pakaian sendiri atau membereskan mainan setelah bermain. Saat {ananda} merasa kecewa atau lelah, ajak menarik napas pelan dan mengungkapkan perasaannya dengan kata-kata lembut.',
  },

  // 3. Dasar-dasar Literasi, Matematika, Sains, Teknologi, Rekayasa, dan Seni
  {
    id: 'steam_apresiasi_eksplorasi',
    slot: 'steam',
    tone: 'Apresiasi & Semangat',
    title: 'Rasa Ingin Tahu Tinggi & Daya Imajinasi Aktif',
    text: '{ananda} memiliki rasa ingin tahu yang luar biasa dan senang menyimak cerita hingga tuntas serta menceritakan kembali pengalamannya dengan ekspresif. Melalui kegiatan bermain sains, menyusun balok, mengelompokkan benda, hingga berkarya seni, {ananda} menunjukkan ketekunan dan kreativitas yang sangat membanggakan. Teruslah bertanya dan bereksplorasi, ilmuwan kecil!',
  },
  {
    id: 'steam_kemandirian_numerasi',
    slot: 'steam',
    tone: 'Penguatan Kemandirian',
    title: 'Bermain Pola, Bilangan & Keaksaraan Bermakna',
    text: 'Dalam aktivitas bermain bermakna, {ananda} semakin terampil membilang benda nyata, mengenali pola sederhana, serta mengaitkan bunyi huruf awal dengan nama benda di sekitarnya. Ia juga mulai terampil merancang bangunan dari bahan lepas (loose parts) dan menuangkan ide kreatifnya melalui gambar maupun karya kolase.',
  },
  {
    id: 'steam_saran_rumah',
    slot: 'steam',
    tone: 'Saran Pendampingan di Rumah',
    title: 'Obrolan Sains Dapur & Membaca Buku Bersama Sebelum Tidur',
    text: 'Untuk menumbuhkan kecintaan literasi dan logika di rumah, luangkan 10–15 menit membacakan buku cerita bergambar lalu tanyakan bagian mana yang paling disukai {ananda}. Kegiatan sederhana seperti menghitung jumlah sendok saat menyiapkan makan atau mengamati perubahan bahan saat memasak bersama akan menjadi pengalaman STEAM yang sangat bermakna.',
  },

  // 4. Kokurikuler / Pembelajaran Mendalam
  {
    id: 'p5_apresiasi_kolaborasi',
    slot: 'p5',
    tone: 'Apresiasi & Semangat',
    title: 'Kolaborasi Hangat & Antusiasme Projek Kelas',
    text: 'Selama mengikuti kegiatan projek kokurikuler bersama teman-teman, {ananda} tampil antusias, terbuka bekerja sama, dan bangga memamerkan hasil karyanya. Ketekunan {ananda} dalam menyimak, mencoba ide baru, dan saling menyemangati teman menunjukkan tumbuhnya karakter pelajar yang mandiri, kreatif, dan peduli lingkungan.',
  },
  {
    id: 'p5_kemandirian_refleksi',
    slot: 'p5',
    tone: 'Penguatan Kemandirian',
    title: 'Keberanian Berbagi Ide & Kepedulian Lingkungan',
    text: 'Melalui projek pembelajaran mendalam, {ananda} belajar merencanakan langkah karya sederhana bersama kelompoknya, menjaga kebersihan area main, serta berani menceritakan proses karyanya di hadapan teman. Pengalaman ini menumbuhkan rasa tanggung jawab dan kepercayaan diri yang sangat baik untuk bekal jenjang berikutnya.',
  },
  {
    id: 'p5_kolaborasi_ortu',
    slot: 'p5',
    tone: 'Kolaborasi Orang Tua',
    title: 'Mengapresiasi Proses Belajar & Karya Anak di Rumah',
    text: 'Kami sangat mengapresiasi dukungan Ayah dan Bunda selama kegiatan projek berlangsung. Ketika {ananda} membawa pulang hasil karya sederhana, pujian atas usaha dan ceritanya di balik karya tersebut akan membuat {ananda} merasa sangat dihargai dan semakin bersemangat berkreasi.',
  },

  // 5. Refleksi & Saran Orang Tua
  {
    id: 'refleksi_hangat_apresiasi',
    slot: 'reflection',
    tone: 'Apresiasi & Semangat',
    title: 'Apresiasi Hangat & Semangat Melangkah ke Semester Baru',
    text: 'Terima kasih atas kerja sama dan kepercayaan Ayah dan Bunda mendampingi tumbuh kembang {ananda} sepanjang semester ini. Setiap langkah kecil, tawa, dan rasa ingin tahu {ananda} di kelas adalah anugerah indah yang patut kita rayakan bersama. Teruslah melangkah penuh keceriaan, {ananda} hebat — kami bangga melihat proses belajarmu!',
  },
  {
    id: 'refleksi_saran_rutinitas',
    slot: 'reflection',
    tone: 'Saran Pendampingan di Rumah',
    title: 'Tiga Kebiasaan Emas Pendampingan di Rumah',
    text: 'Sebagai langkah pendampingan di rumah yang menyenangkan, Ayah dan Bunda dapat mempertahankan tiga rutinitas ringan: (1) mengobrol 10 menit tentang hal menyenangkan yang dialami {ananda} hari ini, (2) membaca buku bergambar atau bercerita sebelum tidur, serta (3) memberi kepercayaan melakukan tugas kemandirian kecil seperti merapikan sepatu dan alat main.',
  },
  {
    id: 'refleksi_sinergi_orangtua',
    slot: 'reflection',
    tone: 'Kolaborasi Orang Tua',
    title: 'Sinergi Sekolah dan Keluarga yang Menyejukkan',
    text: 'Setiap anak bertumbuh dengan irama uniknya sendiri. Dukungan penuh kasih sayang, kesabaran mendengarkan cerita {ananda}, serta komunikasi terbuka antara Ayah/Bunda dan guru di sekolah merupakan kunci utama kebahagiaan belajar anak. Mari terus bersinergi menumbuhkan pribadi yang sehat, berakhlak mulia, dan cinta belajar sepanjang hayat.',
  },
  {
    id: 'refleksi_penguatan_kemandirian',
    slot: 'reflection',
    tone: 'Penguatan Kemandirian',
    title: 'Membangun Rasa Mampu & Ketekunan Tanpa Tekanan',
    text: 'Di rumah, berikan apresiasi tulus saat {ananda} mau mencoba hal baru meski hasilnya belum sempurna, misalnya dengan kalimat "Ibu lihat kamu berusaha tekun sekali hari ini!". Kebiasaan menghargai proses akan menumbuhkan keberanian, ketangguhan emosi, dan kemandirian alami pada diri {ananda}.',
  },
];

export function fillNarrativeTemplate(templateText: string, nickname?: string): string {
  const cleanName = (nickname || '').trim() || 'Ananda';
  return templateText
    .replace(/\{ananda\}/g, `Ananda ${cleanName}`)
    .replace(/\{nama\}/g, cleanName);
}

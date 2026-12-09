import fs from 'node:fs/promises';
import path from 'node:path';
import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
import JSZip from 'jszip';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import {
  getModuleDailyFocusLabel,
  MODULE_DAYS,
  normalizeDailyPlans,
  type AssessmentEntry,
  type AttendanceRecord,
  type DocxTemplateInfo,
  type DocxTemplateListResponse,
  type DocxTemplateType,
  type LessonModule,
  type PlaceholderGuideItem,
  type SemesterReport,
  type Student,
  type TeacherProfile,
  type WorshipAchievement,
  type WorshipItem,
  type WorshipRecord,
} from '../src/types/paud.ts';
import { createSeedWorkspace } from './seedData.ts';

const TEMPLATES_DIR = path.resolve(process.cwd(), '.data', 'templates');
const INDEX_PATH = path.resolve(TEMPLATES_DIR, 'index.json');

const CURRENT_TEMPLATE_LAYOUT_VERSION = 6;

export const ALLOWED_TEMPLATE_TYPES: DocxTemplateType[] = ['rapor', 'rapor_pm', 'modul', 'biodata'];

interface CustomTemplateMeta {
  fileName: string;
  updatedAt: string;
  fileSize: number;
  detectedPlaceholders: string[];
  layoutVersion?: number;
}

type TemplateIndexStore = Partial<Record<DocxTemplateType, CustomTemplateMeta>>;

const TEMPLATE_META: Record<
  DocxTemplateType,
  { label: string; description: string; defaultFileName: string }
> = {
  rapor: {
    label: 'Rapor Kurikulum Merdeka',
    description:
      'Format Rapor Kurikulum Merdeka (Nilai Agama, Jati Diri, Literasi STEAM & Projek P5) serta lampiran ibadah.',
    defaultFileName: 'template_rapor_merdeka_paud.docx',
  },
  rapor_pm: {
    label: 'Rapor Pembelajaran Mendalam',
    description:
      'Varian Rapor Pembelajaran Mendalam berdesain bingkai selaras (Fase Fondasi PM & Kokurikuler Pembelajaran Mendalam).',
    defaultFileName: 'template_rapor_pembelajaran_mendalam_paud.docx',
  },
  modul: {
    label: 'Modul Ajar / RPPH',
    description:
      'Digunakan untuk ekspor dan pencetakan Modul Ajar Pembelajaran Mendalam PAUD (jadwal 5 hari Senin–Kamis & Sabtu).',
    defaultFileName: 'template_modul_ajar_paud.docx',
  },
  biodata: {
    label: 'Biodata & Rekap Anak',
    description:
      'Digunakan untuk ekspor lembar biodata siswa per individu maupun satu kelas (ZIP).',
    defaultFileName: 'template_biodata_anak_paud.docx',
  },
};

const RAPOR_BASE_PLACEHOLDER_GUIDE: PlaceholderGuideItem[] = [
  { key: 'nama_sekolah', token: '{{nama_sekolah}}', label: 'Nama Satuan PAUD', sample: 'TK Harapan Nusantara' },
  { key: 'npsn', token: '{{npsn}}', label: 'NPSN Sekolah', sample: '20254891' },
  { key: 'alamat_sekolah', token: '{{alamat_sekolah}}', label: 'Alamat Sekolah (Baris 1)', sample: 'Jl. Pendidikan No. 14, Banyumanik' },
  { key: 'alamat_sekolah_2', token: '{{alamat_sekolah_2}}', label: 'Alamat Sekolah (Baris 2 / Kota & Kode Pos)', sample: 'Kota Semarang, Jawa Tengah 50268' },
  { key: 'tempat_terbit', token: '{{tempat_terbit}}', label: 'Kota / Tempat Terbit Rapor', sample: 'Semarang' },
  { key: 'logo_sekolah', token: '{{logo_sekolah}}', label: 'Logo Satuan PAUD (Gambar)', sample: '[Logo Sekolah]' },
  { key: 'kop_surat', token: '{{kop_surat}}', label: 'Kop Surat / Banner Sekolah (Gambar)', sample: '[Kop Surat]' },
  { key: 'semester', token: '{{semester}}', label: 'Semester Aktif', sample: 'Semester 1 (Ganjil)' },
  { key: 'tahun_ajaran', token: '{{tahun_ajaran}}', label: 'Tahun Ajaran', sample: '2026/2027' },
  { key: 'kelompok_kelas', token: '{{kelompok_kelas}}', label: 'Kelompok / Kelas', sample: 'Kelompok B (5-6 Tahun)' },
  { key: 'nama_guru', token: '{{nama_guru}}', label: 'Nama Guru / Wali Kelas', sample: 'Ratna Sari, S.Pd.AUD' },
  { key: 'nip_guru', token: '{{nip_guru}}', label: 'NIP Guru / Wali Kelas', sample: '19880412 201503 2 004' },
  { key: 'nama_kepala_sekolah', token: '{{nama_kepala_sekolah}}', label: 'Nama Kepala PAUD', sample: 'Hj. Nurhayati, M.Pd' },
  { key: 'nip_kepala_sekolah', token: '{{nip_kepala_sekolah}}', label: 'NIP Kepala PAUD', sample: '19750618 200604 2 011' },
  { key: 'nip2_kepala_sekolah', token: '{{nip2_kepala_sekolah}}', label: 'NIP 2 / NUPTK Kepala PAUD', sample: 'NUPTK. 8950753655300012' },
  { key: 'tanggal_cetak', token: '{{tanggal_cetak}}', label: 'Tanggal Cetak / Terbit Rapor', sample: '03 Desember 2026' },
  { key: 'nama_anak', token: '{{nama_anak}}', label: 'Nama Lengkap Anak', sample: 'Arka Pratama Wijaya' },
  { key: 'nama_panggilan', token: '{{nama_panggilan}}', label: 'Nama Panggilan', sample: 'Arka' },
  { key: 'nik', token: '{{nik}}', label: 'NIK Anak', sample: '3374111403210002' },
  { key: 'nipd', token: '{{nipd}}', label: 'NISN / NIPD Anak', sample: '252601001' },
  { key: 'jenis_kelamin', token: '{{jenis_kelamin}}', label: 'Jenis Kelamin', sample: 'Laki-laki' },
  { key: 'tempat_lahir', token: '{{tempat_lahir}}', label: 'Tempat Lahir', sample: 'Semarang' },
  { key: 'tanggal_lahir', token: '{{tanggal_lahir}}', label: 'Tanggal Lahir', sample: '14 Maret 2021' },
  { key: 'agama', token: '{{agama}}', label: 'Agama', sample: 'Islam' },
  { key: 'anak_ke', token: '{{anak_ke}}', label: 'Anak Ke-', sample: '1' },
  { key: 'jumlah_saudara', token: '{{jumlah_saudara}}', label: 'Dari Total Anak / Saudara', sample: '2' },
  { key: 'kelompok_usia', token: '{{kelompok_usia}}', label: 'Kelompok Usia', sample: '5-6 Tahun' },
  { key: 'usia_anak', token: '{{usia_anak}}', label: 'Usia Anak Terhitung', sample: '5 Tahun 8 Bulan' },
  { key: 'nama_orang_tua', token: '{{nama_orang_tua}}', label: 'Nama Orang Tua / Wali (Utama)', sample: 'Bpk. Hendra Wijaya' },
  { key: 'nama_ayah', token: '{{nama_ayah}}', label: 'Nama Ayah', sample: 'Hendra Wijaya' },
  { key: 'nama_ibu', token: '{{nama_ibu}}', label: 'Nama Ibu', sample: 'Siti Rahmawati' },
  { key: 'hp_orang_tua', token: '{{hp_orang_tua}}', label: 'Nomor HP Orang Tua', sample: '0812-2845-1901' },
  { key: 'pekerjaan_ayah', token: '{{pekerjaan_ayah}}', label: 'Pekerjaan Ayah', sample: 'Karyawan Swasta' },
  { key: 'pekerjaan_ibu', token: '{{pekerjaan_ibu}}', label: 'Pekerjaan Ibu', sample: 'Ibu Rumah Tangga' },
  { key: 'alamat_ortu', token: '{{alamat_ortu}}', label: 'Alamat Jalan/Desa Orang Tua', sample: 'Jl. Durian Raya No. 22, Pedalangan' },
  { key: 'kecamatan_ortu', token: '{{kecamatan_ortu}}', label: 'Kecamatan Orang Tua', sample: 'Banyumanik' },
  { key: 'kabupaten_ortu', token: '{{kabupaten_ortu}}', label: 'Kabupaten / Kota Orang Tua', sample: 'Kota Semarang' },
  { key: 'provinsi_ortu', token: '{{provinsi_ortu}}', label: 'Provinsi Orang Tua', sample: 'Jawa Tengah' },
  { key: 'kode_pos_ortu', token: '{{kode_pos_ortu}}', label: 'Kode Pos Orang Tua', sample: '50268' },
  { key: 'foto_anak', token: '{{foto_anak}}', label: 'Foto Anak Didik (Gambar)', sample: '[Foto Anak]' },
  { key: 'catatan_khusus', token: '{{catatan_khusus}}', label: 'Catatan Minat / Khusus', sample: 'Senang bermain balok' },
  { key: 'tinggi_badan', token: '{{tinggi_badan}}', label: 'Tinggi Badan (cm)', sample: '112' },
  { key: 'keterangan_tb', token: '{{keterangan_tb}}', label: 'Keterangan Tinggi Badan', sample: 'Normal sesuai usia' },
  { key: 'berat_badan', token: '{{berat_badan}}', label: 'Berat Badan (kg)', sample: '19.5' },
  { key: 'keterangan_bb', token: '{{keterangan_bb}}', label: 'Keterangan Berat Badan', sample: 'Ideal / Gizi baik' },
  { key: 'hadir', token: '{{hadir}}', label: 'Jumlah Hadir', sample: '45' },
  { key: 'izin', token: '{{izin}}', label: 'Jumlah Izin', sample: '2' },
  { key: 'sakit', token: '{{sakit}}', label: 'Jumlah Sakit', sample: '1' },
  { key: 'alpha', token: '{{alpha}}', label: 'Jumlah Alpha', sample: '0' },
  { key: 'narasi_agama', token: '{{narasi_agama}}', label: 'Narasi Nilai Agama & Budi Pekerti', sample: 'Ananda terbiasa berdoa...' },
  { key: 'foto_agama', token: '{{foto_agama}}', label: 'Foto Nilai Agama & Budi Pekerti (1–3 Foto Sejajar)', sample: '[1–3 Foto NAPB]' },
  { key: 'narasi_jati_diri', token: '{{narasi_jati_diri}}', label: 'Narasi Jati Diri', sample: 'Ananda mandiri merapikan mainan...' },
  { key: 'foto_jati_diri', token: '{{foto_jati_diri}}', label: 'Foto Jati Diri (1–3 Foto Sejajar)', sample: '[1–3 Foto Jati Diri]' },
  { key: 'narasi_literasi_steam', token: '{{narasi_literasi_steam}}', label: 'Narasi Literasi & STEAM', sample: 'Ananda antusias menghitung balok...' },
  { key: 'foto_literasi_steam', token: '{{foto_literasi_steam}}', label: 'Foto Literasi & STEAM (1–3 Foto Sejajar)', sample: '[1–3 Foto STEAM]' },
  { key: 'narasi_p5', token: '{{narasi_p5}}', label: 'Narasi Projek / Kokurikuler (P5)', sample: 'Ananda aktif memilah daun kering...' },
  { key: 'foto_p5', token: '{{foto_p5}}', label: 'Foto Projek / Kokurikuler (1–3 Foto Sejajar)', sample: '[1–3 Foto Kokurikuler]' },
  { key: 'refleksi_orang_tua', token: '{{refleksi_orang_tua}}', label: 'Refleksi & Saran Perkembangan Anak', sample: 'Ajak ananda membaca cerita...' },
  { key: 'status_rapor', token: '{{status_rapor}}', label: 'Status Rapor (Final/Draf)', sample: 'Final' },
  { key: 'ringkasan_asesmen', token: '{{ringkasan_asesmen}}', label: 'Ringkasan Bukti Asesmen', sample: '• 2026-11-10: Observasi...' },
  { key: 'rekap_doa', token: '{{rekap_doa}}', label: 'Rekap Doa Harian (Halaman Lampiran)', sample: '• Doa Sebelum Makan: Sesuai Harapan (BSH)...' },
  { key: 'rekap_hafalan', token: '{{rekap_hafalan}}', label: 'Rekap Hafalan Anak (Halaman Lampiran)', sample: '• Hafalan Surat Al-Fatihah: Lancar Mandiri (BSB)...' },
  { key: 'tabel_hafalan', token: '{{tabel_hafalan}}', label: 'Tabel Hasil Perkembangan Hafalan (Sebelum Agama)', sample: '[Tabel Perkembangan Hafalan Anak]' },
  { key: 'rekap_sholat', token: '{{rekap_sholat}}', label: 'Rekap Pembiasaan Sholat (Halaman Lampiran)', sample: '• Praktik Sholat Dhuha: Sesuai Harapan (BSH)...' },
  { key: 'total_jurnal_ibadah', token: '{{total_jurnal_ibadah}}', label: 'Total Catatan Jurnal Doa, Hafalan & Sholat', sample: '12 catatan' },
];

export const PLACEHOLDER_GUIDES: Record<DocxTemplateType, PlaceholderGuideItem[]> = {
  rapor: RAPOR_BASE_PLACEHOLDER_GUIDE,
  rapor_pm: RAPOR_BASE_PLACEHOLDER_GUIDE.map((item) => {
    if (item.key === 'narasi_p5') {
      return { ...item, label: 'Narasi Kokurikuler (Pembelajaran Mendalam)' };
    }
    if (item.key === 'foto_p5') {
      return { ...item, label: 'Foto Kokurikuler PM (1–3 Foto Sejajar)' };
    }
    return item;
  }),
  modul: [
    { key: 'nama_sekolah', token: '{{nama_sekolah}}', label: 'Nama Satuan PAUD', sample: 'TK Harapan Nusantara' },
    { key: 'npsn', token: '{{npsn}}', label: 'NPSN Sekolah', sample: '20254891' },
    { key: 'semester', token: '{{semester}}', label: 'Semester Aktif', sample: 'Semester 1 (Ganjil)' },
    { key: 'tahun_ajaran', token: '{{tahun_ajaran}}', label: 'Tahun Ajaran', sample: '2026/2027' },
    { key: 'kelompok_kelas', token: '{{kelompok_kelas}}', label: 'Kelompok / Kelas', sample: 'Kelompok B (5-6 Tahun)' },
    { key: 'nama_guru', token: '{{nama_guru}}', label: 'Nama Guru Kelas', sample: 'Ratna Sari, S.Pd.AUD' },
    { key: 'nama_kepala_sekolah', token: '{{nama_kepala_sekolah}}', label: 'Nama Kepala PAUD', sample: 'Hj. Nurhayati, M.Pd' },
    { key: 'tanggal_cetak', token: '{{tanggal_cetak}}', label: 'Tanggal Cetak', sample: '03 Desember 2026' },
    { key: 'judul_modul', token: '{{judul_modul}}', label: 'Judul Topik Modul', sample: 'Air, Udara, dan Hujan' },
    { key: 'subtopik', token: '{{subtopik}}', label: 'Subtopik', sample: 'Terjadinya Hujan' },
    { key: 'kelompok_usia', token: '{{kelompok_usia}}', label: 'Kelompok Usia', sample: '5-6 Tahun' },
    { key: 'pekan', token: '{{pekan}}', label: 'Label Pekan', sample: 'Pekan 8' },
    { key: 'rentang_tanggal', token: '{{rentang_tanggal}}', label: 'Rentang Tanggal', sample: '10 - 15 Nov 2026' },
    { key: 'model_pedagogis', token: '{{model_pedagogis}}', label: 'Praktik Pedagogis', sample: 'Proyek & Loose Parts' },
    { key: 'dimensi_dpl', token: '{{dimensi_dpl}}', label: 'Dimensi Profil Lulusan', sample: 'Kreativitas, Kolaborasi' },
    { key: 'elemen_cp', token: '{{elemen_cp}}', label: 'Elemen Capaian Pembelajaran', sample: 'Jati Diri; Literasi & STEAM' },
    { key: 'tujuan_pembelajaran', token: '{{tujuan_pembelajaran}}', label: 'Daftar Tujuan Pembelajaran', sample: '1. Anak mampu...\n2. Anak...' },
    { key: 'alat_bahan', token: '{{alat_bahan}}', label: 'Alat & Bahan Main', sample: 'Gelas ukur, corong, batu...' },
    { key: 'pertanyaan_pemantik', token: '{{pertanyaan_pemantik}}', label: 'Pertanyaan Pemantik', sample: 'Dari mana datangnya hujan?' },
    { key: 'kegiatan_awal', token: '{{kegiatan_awal}}', label: 'Kegiatan Awal (Berkesadaran)', sample: 'Berdoa, apersepsi...' },
    { key: 'inti_memahami', token: '{{inti_memahami}}', label: 'Inti 1 — Memahami', sample: 'Mengamati video siklus air...' },
    { key: 'inti_mengaplikasi', token: '{{inti_mengaplikasi}}', label: 'Inti 2 — Mengaplikasi', sample: 'Eksperimen hujan buatan...' },
    { key: 'inti_merefleksi', token: '{{inti_merefleksi}}', label: 'Inti 3 — Merefleksi', sample: 'Menceritakan kembali temuan...' },
    { key: 'kegiatan_penutup', token: '{{kegiatan_penutup}}', label: 'Kegiatan Penutup', sample: 'Beres-beres, doa pulang...' },
    { key: 'rencana_asesmen', token: '{{rencana_asesmen}}', label: 'Rencana Asesmen Autentik', sample: 'Ceklis & Foto Berseri' },
    { key: 'jadwal_5_hari', token: '{{jadwal_5_hari}}', label: 'Ringkasan Jadwal 5 Hari (Senin–Kamis & Sabtu)', sample: 'Senin [Topik Utama]: ...\nSelasa [Sains]: ...' },
    { key: 'senin_judul', token: '{{senin_judul}}', label: 'Judul Kegiatan Hari Senin (tersedia juga selasa/rabu/kamis/sabtu)', sample: 'Jelajah Halaman & Mengamati Daun' },
    { key: 'senin_fokus', token: '{{senin_fokus}}', label: 'Label Fokus Hari Senin (tersedia juga selasa/rabu/kamis/sabtu)', sample: 'Topik Utama & Proyek' },
    { key: 'senin_rincian', token: '{{senin_rincian}}', label: 'Rincian Lengkap Hari Senin (tersedia juga selasa/rabu/kamis/sabtu)', sample: 'Alat & Bahan: ...\nKegiatan Awal: ...' },
  ],
  biodata: [
    { key: 'nama_sekolah', token: '{{nama_sekolah}}', label: 'Nama Satuan PAUD', sample: 'TK Harapan Nusantara' },
    { key: 'npsn', token: '{{npsn}}', label: 'NPSN Sekolah', sample: '20254891' },
    { key: 'alamat_sekolah', token: '{{alamat_sekolah}}', label: 'Alamat Sekolah', sample: 'Jl. Pendidikan No. 14, Banyumanik' },
    { key: 'semester', token: '{{semester}}', label: 'Semester Aktif', sample: 'Semester 1 (Ganjil)' },
    { key: 'tahun_ajaran', token: '{{tahun_ajaran}}', label: 'Tahun Ajaran', sample: '2026/2027' },
    { key: 'kelompok_kelas', token: '{{kelompok_kelas}}', label: 'Kelompok / Kelas', sample: 'Kelompok B (5-6 Tahun)' },
    { key: 'nama_guru', token: '{{nama_guru}}', label: 'Nama Guru Kelas', sample: 'Ratna Sari, S.Pd.AUD' },
    { key: 'nip_guru', token: '{{nip_guru}}', label: 'NIP Guru Kelas', sample: '19880412 201503 2 004' },
    { key: 'nama_kepala_sekolah', token: '{{nama_kepala_sekolah}}', label: 'Nama Kepala PAUD', sample: 'Hj. Nurhayati, M.Pd' },
    { key: 'nip_kepala_sekolah', token: '{{nip_kepala_sekolah}}', label: 'NIP Kepala PAUD', sample: '19750618 200604 2 011' },
    { key: 'tanggal_cetak', token: '{{tanggal_cetak}}', label: 'Tanggal Cetak', sample: '03 Desember 2026' },
    { key: 'no_urut', token: '{{no_urut}}', label: 'Nomor Urut Kelas', sample: '01' },
    { key: 'nama_anak', token: '{{nama_anak}}', label: 'Nama Lengkap Anak', sample: 'Arka Pratama Wijaya' },
    { key: 'nama_panggilan', token: '{{nama_panggilan}}', label: 'Nama Panggilan', sample: 'Arka' },
    { key: 'nik', token: '{{nik}}', label: 'NIK Anak', sample: '3374111403210002' },
    { key: 'nipd', token: '{{nipd}}', label: 'NISN / NIPD Anak', sample: '252601001' },
    { key: 'jenis_kelamin', token: '{{jenis_kelamin}}', label: 'Jenis Kelamin', sample: 'Laki-laki' },
    { key: 'tempat_lahir', token: '{{tempat_lahir}}', label: 'Tempat Lahir', sample: 'Semarang' },
    { key: 'tanggal_lahir', token: '{{tanggal_lahir}}', label: 'Tanggal Lahir', sample: '14 Maret 2021' },
    { key: 'agama', token: '{{agama}}', label: 'Agama', sample: 'Islam' },
    { key: 'kewarganegaraan', token: '{{kewarganegaraan}}', label: 'Kewarganegaraan', sample: 'WNI' },
    { key: 'anak_ke', token: '{{anak_ke}}', label: 'Anak Ke-', sample: '1' },
    { key: 'jumlah_saudara', token: '{{jumlah_saudara}}', label: 'Dari Total Anak', sample: '2' },
    { key: 'saudara_kandung', token: '{{saudara_kandung}}', label: 'Jumlah Saudara Kandung', sample: '1' },
    { key: 'saudara_tiri', token: '{{saudara_tiri}}', label: 'Jumlah Saudara Tiri', sample: '0' },
    { key: 'saudara_angkat', token: '{{saudara_angkat}}', label: 'Jumlah Saudara Angkat', sample: '0' },
    { key: 'bahasa_sehari_hari', token: '{{bahasa_sehari_hari}}', label: 'Bahasa Sehari-hari', sample: 'Bahasa Indonesia & Jawa' },
    { key: 'berat_badan', token: '{{berat_badan}}', label: 'Berat Badan Awal (kg)', sample: '18.5' },
    { key: 'tinggi_badan', token: '{{tinggi_badan}}', label: 'Tinggi Badan Awal (cm)', sample: '110' },
    { key: 'golongan_darah', token: '{{golongan_darah}}', label: 'Golongan Darah', sample: 'O' },
    { key: 'riwayat_penyakit', token: '{{riwayat_penyakit}}', label: 'Penyakit Pernah Diderita', sample: 'Tidak ada' },
    { key: 'kelompok_usia', token: '{{kelompok_usia}}', label: 'Kelompok Usia', sample: '5-6 Tahun' },
    { key: 'usia_anak', token: '{{usia_anak}}', label: 'Usia Anak Terhitung', sample: '5 Tahun 8 Bulan' },
    { key: 'tempat_tinggal', token: '{{tempat_tinggal}}', label: 'Bertempat Tinggal Pada', sample: 'Orang tua' },
    { key: 'jarak_sekolah', token: '{{jarak_sekolah}}', label: 'Jarak ke Sekolah', sample: '1,2 km' },
    { key: 'nama_orang_tua', token: '{{nama_orang_tua}}', label: 'Nama Orang Tua / Wali', sample: 'Bpk. Hendra Wijaya' },
    { key: 'nama_ayah', token: '{{nama_ayah}}', label: 'Nama Ayah', sample: 'Hendra Wijaya' },
    { key: 'pendidikan_ayah', token: '{{pendidikan_ayah}}', label: 'Pendidikan Ayah', sample: 'S1' },
    { key: 'pekerjaan_ayah', token: '{{pekerjaan_ayah}}', label: 'Pekerjaan Ayah', sample: 'Karyawan Swasta' },
    { key: 'nama_ibu', token: '{{nama_ibu}}', label: 'Nama Ibu', sample: 'Siti Rahmawati' },
    { key: 'pendidikan_ibu', token: '{{pendidikan_ibu}}', label: 'Pendidikan Ibu', sample: 'D3' },
    { key: 'pekerjaan_ibu', token: '{{pekerjaan_ibu}}', label: 'Pekerjaan Ibu', sample: 'Ibu Rumah Tangga' },
    { key: 'hp_orang_tua', token: '{{hp_orang_tua}}', label: 'Nomor HP Orang Tua', sample: '0812-2845-1901' },
    { key: 'nama_wali', token: '{{nama_wali}}', label: 'Nama Wali (Jika Ada)', sample: '-' },
    { key: 'hubungan_wali', token: '{{hubungan_wali}}', label: 'Hubungan Keluarga Wali', sample: '-' },
    { key: 'pendidikan_wali', token: '{{pendidikan_wali}}', label: 'Pendidikan Tertinggi Wali', sample: '-' },
    { key: 'pekerjaan_wali', token: '{{pekerjaan_wali}}', label: 'Pekerjaan Wali', sample: '-' },
    { key: 'alamat_ortu', token: '{{alamat_ortu}}', label: 'Alamat Jalan/Desa Orang Tua', sample: 'Jl. Durian Raya No. 22, Pedalangan' },
    { key: 'kecamatan_ortu', token: '{{kecamatan_ortu}}', label: 'Kecamatan Orang Tua', sample: 'Banyumanik' },
    { key: 'kabupaten_ortu', token: '{{kabupaten_ortu}}', label: 'Kabupaten / Kota Orang Tua', sample: 'Kota Semarang' },
    { key: 'provinsi_ortu', token: '{{provinsi_ortu}}', label: 'Provinsi Orang Tua', sample: 'Jawa Tengah' },
    { key: 'kode_pos_ortu', token: '{{kode_pos_ortu}}', label: 'Kode Pos Orang Tua', sample: '50268' },
    { key: 'foto_anak', token: '{{foto_anak}}', label: 'Foto Anak Didik (Gambar)', sample: '[Foto Anak]' },
    { key: 'catatan_khusus', token: '{{catatan_khusus}}', label: 'Catatan Minat / Khusus', sample: 'Senang bermain balok' },
  ],
};

// Pemetaan otomatis tag template Rapor PAUD Jateng ({{book...}}) -> kamus standar aplikasi
const BOOK_PLACEHOLDER_ALIAS_MAP: Record<string, string> = {
  booklogosekolah: 'logo_sekolah',
  bookkopsurat: 'kop_surat',
  booknamasekolah: 'nama_sekolah',
  booknamasekolahid: 'nama_sekolah',
  booknamasekolahrapor: 'nama_sekolah',
  bookalamatsekolah: 'alamat_sekolah',
  bookalamat2: 'alamat_sekolah_2',
  booksurnamecover: 'nama_panggilan',
  booknamaanak: 'nama_anak',
  booknamaanakrapor: 'nama_anak',
  booksurname: 'nama_panggilan',
  booknik: 'nik',
  booknikrapor: 'nik',
  booknipd: 'nipd',
  bookjeniskelamin: 'jenis_kelamin',
  booktempatlahir: 'tempat_lahir',
  booktanggallahirhuman: 'tanggal_lahir',
  bookagama: 'agama',
  bookanakke: 'anak_ke',
  booktotalanak: 'jumlah_saudara',
  bookusia: 'kelompok_usia',
  bookusiabulan: 'usia_anak',
  bookusiarapor: 'usia_anak',
  bookkelas: 'kelompok_kelas',
  booktahunajaran: 'tahun_ajaran',
  booksemester: 'semester',
  booknamaayah: 'nama_ayah',
  booknamaibu: 'nama_ibu',
  bookhportu: 'hp_orang_tua',
  bookpekerjaanayah: 'pekerjaan_ayah',
  bookpekerjaanibu: 'pekerjaan_ibu',
  bookalamatortu: 'alamat_ortu',
  bookkecortu: 'kecamatan_ortu',
  bookkabkota: 'kabupaten_ortu',
  bookkabkotaortu: 'kabupaten_ortu',
  bookprovinsiortu: 'provinsi_ortu',
  bookkodeposortu: 'kode_pos_ortu',
  bookterbitsurat: 'tempat_terbit',
  bookterbitsuratrapor: 'tempat_terbit',
  booktanggalraporid: 'tanggal_cetak',
  booktanggalraporhuman: 'tanggal_cetak',
  bookfotoanak: 'foto_anak',
  bookwalikelas: 'nama_guru',
  booknipwalikelas: 'nip_guru',
  booknip2walikelas: 'nip_guru',
  bookkepalasekolah: 'nama_kepala_sekolah',
  bookkepalasekolahidanak: 'nama_kepala_sekolah',
  booknipkepala: 'nip_kepala_sekolah',
  booknipkepalaidanak: 'nip_kepala_sekolah',
  booknip2kepala: 'nip2_kepala_sekolah',
  booknip2kepalaidanak: 'nip2_kepala_sekolah',
  booktbcm: 'tinggi_badan',
  bookkettb: 'keterangan_tb',
  bookbbkg: 'berat_badan',
  bookketbb: 'keterangan_bb',
  booknarasinapb: 'narasi_agama',
  bookfotonapb: 'foto_agama',
  booknarasijatidiri: 'narasi_jati_diri',
  bookfotojatidiri: 'foto_jati_diri',
  booknarasisteam: 'narasi_literasi_steam',
  bookfotosteam: 'foto_literasi_steam',
  booknarasip5: 'narasi_p5',
  bookfotop5: 'foto_p5',
  narasikokurikuler: 'narasi_p5',
  fotokokurikuler: 'foto_p5',
  booknarasirefleksi: 'refleksi_orang_tua',
  bookharisakit: 'sakit',
  bookhariizin: 'izin',
  bookharialpha: 'alpha',
  bookkewarganegaraan: 'kewarganegaraan',
  booksaudarakandung: 'saudara_kandung',
  jumlahsaudarakandung: 'saudara_kandung',
  booksaudaratiri: 'saudara_tiri',
  jumlahsaudaratiri: 'saudara_tiri',
  booksaudaraangkat: 'saudara_angkat',
  jumlahsaudaraangkat: 'saudara_angkat',
  bookbahasa: 'bahasa_sehari_hari',
  bahasaseharihari: 'bahasa_sehari_hari',
  bookgoldarah: 'golongan_darah',
  goldarah: 'golongan_darah',
  bookriwayatpenyakit: 'riwayat_penyakit',
  penyakitpernahdiderita: 'riwayat_penyakit',
  booktempattinggal: 'tempat_tinggal',
  bertempattinggalpada: 'tempat_tinggal',
  bookjaraksekolah: 'jarak_sekolah',
  jarakkesekolah: 'jarak_sekolah',
  bookpendidikanayah: 'pendidikan_ayah',
  bookpendidikanibu: 'pendidikan_ibu',
  booknamawali: 'nama_wali',
  bookhubunganwali: 'hubungan_wali',
  hubungankeluargawali: 'hubungan_wali',
  bookpendidikanwali: 'pendidikan_wali',
  bookpekerjaanwali: 'pekerjaan_wali',
};

function normalizeTagKey(raw: string): string {
  return raw.replace(/[_\s-]+/g, '').toLowerCase();
}

const IMAGE_CANONICAL_KEYS = [
  'logo_sekolah',
  'kop_surat',
  'foto_anak',
  'foto_agama',
  'foto_jati_diri',
  'foto_literasi_steam',
  'foto_p5',
] as const;

const IMAGE_PLACEHOLDER_KEYS = new Set([
  ...IMAGE_CANONICAL_KEYS,
  'foto_kokurikuler',
  'bookLogoSekolah',
  'bookKopSurat',
  'bookFotoAnak',
  'bookFotoNAPB',
  'bookFotoJatidiri',
  'bookFotoSTEAM',
  'bookFotoP5',
  'book_Logo_Sekolah',
  'book_Kop_Surat',
  'book_Foto_Anak',
  'book_Foto_NAPB',
  'book_Foto_Jatidiri',
  'book_Foto_STEAM',
  'book_Foto_P5',
]);

export interface DocxImageAsset {
  buffer: Buffer;
  mimeType: string;
  maxWidthPx?: number;
  maxHeightPx?: number;
}

function resolveSafeTemplatePath(fileName: string): string {
  const safeBase = path.basename(fileName);
  const resolved = path.resolve(TEMPLATES_DIR, safeBase);
  if (!resolved.startsWith(TEMPLATES_DIR + path.sep)) {
    throw new Error('Jalur file template tidak valid.');
  }
  return resolved;
}

export function isValidTemplateType(value: string): value is DocxTemplateType {
  return (ALLOWED_TEMPLATE_TYPES as string[]).includes(value);
}

export function cleanVal(value: unknown): string {
  if (value === null || value === undefined) return '-';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '-';
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : '-';
  }
  return '-';
}

export function formatIndonesianDate(isoOrYmd?: string | null): string {
  if (!isoOrYmd || !isoOrYmd.trim()) return '-';
  const raw = isoOrYmd.trim();
  const parsed = new Date(raw.length === 10 ? `${raw}T00:00:00` : raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(parsed);
}

function sanitizeFileSlug(input: string, fallback = 'dokumen'): string {
  const cleaned = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return cleaned || fallback;
}

const TABLE_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 4, color: 'C8C2B6' },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: 'C8C2B6' },
  left: { style: BorderStyle.SINGLE, size: 4, color: 'C8C2B6' },
  right: { style: BorderStyle.SINGLE, size: 4, color: 'C8C2B6' },
  insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: 'E4DFD5' },
  insideVertical: { style: BorderStyle.SINGLE, size: 4, color: 'E4DFD5' },
};

const NO_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
};

function makeCell(
  text: string,
  options?: {
    bold?: boolean;
    widthPct?: number;
    shading?: string;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    vAlign?: 'top' | 'center' | 'bottom';
    font?: string;
    size?: number;
    color?: string;
  }
): TableCell {
  const lines = text.split('\n');
  return new TableCell({
    width: options?.widthPct ? { size: options.widthPct, type: WidthType.PERCENTAGE } : undefined,
    shading: options?.shading ? { fill: options.shading } : undefined,
    verticalAlign: options?.vAlign ?? VerticalAlign.CENTER,
    margins: { top: 90, bottom: 90, left: 130, right: 130 },
    children: lines.map(
      (line) =>
        new Paragraph({
          alignment: options?.align ?? AlignmentType.LEFT,
          spacing: { before: 0, after: 20, line: 252 },
          children: [
            new TextRun({
              text: line,
              bold: options?.bold,
              size: options?.size ?? 20,
              font: options?.font ?? 'Calibri',
              color: options?.color ?? '1F2421',
            }),
          ],
        })
    ),
  });
}

function makeSectionHeading(text: string, font = 'Calibri'): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.LEFT,
    spacing: { before: 220, after: 80 },
    children: [
      new TextRun({
        text,
        bold: true,
        size: 23,
        font,
        color: '2F6F5E',
      }),
    ],
  });
}

function makeBodyParagraph(
  text: string,
  spacingAfter = 100,
  alignment: (typeof AlignmentType)[keyof typeof AlignmentType] = AlignmentType.LEFT,
  font = 'Calibri'
): Paragraph {
  return new Paragraph({
    alignment,
    spacing: { after: spacingAfter, line: 276 },
    children: [
      new TextRun({
        text,
        size: 21,
        font,
        color: '1F2421',
      }),
    ],
  });
}

function createSharedHeaderFooter(font = 'Calibri'): {
  headers: { default: Header };
  footers: { default: Footer };
} {
  return {
    headers: {
      default: new Header({
        children: [
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            children: [
              new TextRun({
                text: '{{nama_sekolah}} · NPSN {{npsn}} · {{tahun_ajaran}}',
                size: 17,
                color: '5C645E',
                font,
              }),
            ],
          }),
        ],
      }),
    },
    footers: {
      default: new Footer({
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: 'Dicetak {{tanggal_cetak}} · {{kelompok_kelas}} · {{semester}}',
                size: 17,
                color: '5C645E',
                font,
              }),
            ],
          }),
        ],
      }),
    },
  };
}

export async function buildStarterTemplateBuffer(type: DocxTemplateType): Promise<Buffer> {
  const { headers, footers } = createSharedHeaderFooter();

  if (type === 'rapor' || type === 'rapor_pm') {
    const isPm = type === 'rapor_pm';
    const doc = new Document({
      sections: [
        {
          properties: {
            page: {
              size: { width: 11906, height: 16838 },
              margin: { top: 1134, right: 1134, bottom: 1134, left: 1134 },
            },
          },
          headers,
          footers,
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: 40 },
              children: [
                new TextRun({ text: '{{nama_sekolah}}', bold: true, size: 28, font: 'Calibri', color: '1F2421' }),
              ],
            }),
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: 40 },
              children: [
                new TextRun({
                  text: isPm
                    ? 'LAPORAN HASIL BELAJAR PESERTA DIDIK FASE FONDASI (PEMBELAJARAN MENDALAM)'
                    : 'LAPORAN CAPAIAN PEMBELAJARAN ANAK DIDIK (RAPOR PAUD)',
                  bold: true,
                  size: 23,
                  font: 'Calibri',
                  color: '2F6F5E',
                }),
              ],
            }),
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: 180 },
              children: [
                new TextRun({
                  text: 'NPSN {{npsn}} · {{semester}} · Tahun Ajaran {{tahun_ajaran}}',
                  size: 19,
                  font: 'Calibri',
                  color: '5C645E',
                }),
              ],
            }),
            new Table({
              alignment: AlignmentType.CENTER,
              width: { size: 100, type: WidthType.PERCENTAGE },
              borders: TABLE_BORDERS,
              rows: [
                new TableRow({
                  children: [
                    makeCell('Nama Anak Didik', { bold: true, widthPct: 24, shading: 'F2EFE9' }),
                    makeCell('{{nama_anak}} ({{nama_panggilan}})', { widthPct: 26 }),
                    makeCell('Kelompok / Usia', { bold: true, widthPct: 22, shading: 'F2EFE9' }),
                    makeCell('{{kelompok_kelas}} / {{kelompok_usia}}', { widthPct: 28 }),
                  ],
                }),
                new TableRow({
                  children: [
                    makeCell('NIK / NIPD', { bold: true, shading: 'F2EFE9' }),
                    makeCell('{{nik}} / {{nipd}}'),
                    makeCell('Tinggi / Berat Badan', { bold: true, shading: 'F2EFE9' }),
                    makeCell('{{tinggi_badan}} cm / {{berat_badan}} kg'),
                  ],
                }),
                new TableRow({
                  children: [
                    makeCell('Orang Tua / Wali', { bold: true, shading: 'F2EFE9' }),
                    makeCell('{{nama_orang_tua}}'),
                    makeCell('Status Rapor', { bold: true, shading: 'F2EFE9' }),
                    makeCell('{{status_rapor}}'),
                  ],
                }),
                new TableRow({
                  children: [
                    makeCell('Rekap Kehadiran', { bold: true, shading: 'F2EFE9' }),
                    makeCell('Hadir: {{hadir}} hari'),
                    makeCell('Izin / Sakit / Alpha', { bold: true, shading: 'F2EFE9' }),
                    makeCell('Izin: {{izin}} · Sakit: {{sakit}} · Alpha: {{alpha}}'),
                  ],
                }),
              ],
            }),
            makeSectionHeading('Perkembangan Hafalan Anak'),
            makeBodyParagraph('{{tabel_hafalan}}', 140, AlignmentType.LEFT),
            makeSectionHeading('1. Nilai Agama dan Budi Pekerti'),
            makeBodyParagraph('{{narasi_agama}}', 80, AlignmentType.JUSTIFIED),
            makeBodyParagraph('{{foto_agama}}', 110, AlignmentType.CENTER),
            makeSectionHeading('2. Jati Diri'),
            makeBodyParagraph('{{narasi_jati_diri}}', 80, AlignmentType.JUSTIFIED),
            makeBodyParagraph('{{foto_jati_diri}}', 110, AlignmentType.CENTER),
            makeSectionHeading('3. Dasar-dasar Literasi, Matematika, Sains, Rekayasa, Teknologi, dan Seni'),
            makeBodyParagraph('{{narasi_literasi_steam}}', 80, AlignmentType.JUSTIFIED),
            makeBodyParagraph('{{foto_literasi_steam}}', 110, AlignmentType.CENTER),
            makeSectionHeading(isPm ? '4. Kokurikuler (Pembelajaran Mendalam)' : '4. Projek / Kokurikuler (P5)'),
            makeBodyParagraph('{{narasi_p5}}', 80, AlignmentType.JUSTIFIED),
            makeBodyParagraph('{{foto_p5}}', 110, AlignmentType.CENTER),
            makeSectionHeading(isPm ? '5. Refleksi Orang Tua/Wali & Penguatan Bermakna' : '5. Refleksi & Saran Penguatan di Rumah'),
            makeBodyParagraph('1. Apa yang sudah berkembang pada diri anak saya?', 30, AlignmentType.LEFT),
            makeBodyParagraph('2. Apa saja yang masih perlu dikembangkan pada diri anak saya?', 30, AlignmentType.LEFT),
            makeBodyParagraph('3. Langkah-langkah apa yang dapat saya lakukan untuk membantu anak saya mengembangkan hal tersebut?', 80, AlignmentType.LEFT),
            makeBodyParagraph('{{refleksi_orang_tua}}', 220, AlignmentType.JUSTIFIED),
            new Table({
              alignment: AlignmentType.CENTER,
              width: { size: 100, type: WidthType.PERCENTAGE },
              borders: NO_BORDERS,
              rows: [
                new TableRow({
                  children: [
                    makeCell('Orang Tua / Wali\n\n\n\n{{nama_orang_tua}}', {
                      widthPct: 33,
                      align: AlignmentType.CENTER,
                      vAlign: VerticalAlign.TOP,
                    }),
                    makeCell('{{tempat_terbit}}, {{tanggal_cetak}}\nGuru Kelas\n\n\n{{nama_guru}}', {
                      widthPct: 34,
                      align: AlignmentType.CENTER,
                      vAlign: VerticalAlign.TOP,
                    }),
                    makeCell('Mengetahui,\nKepala PAUD\n\n\n{{nama_kepala_sekolah}}', {
                      widthPct: 33,
                      align: AlignmentType.CENTER,
                      vAlign: VerticalAlign.TOP,
                    }),
                  ],
                }),
              ],
            }),
            // Dedicated Separate Page: Lampiran Jurnal Doa, Hafalan & Sholat
            new Paragraph({
              pageBreakBefore: true,
              alignment: AlignmentType.CENTER,
              spacing: { after: 40 },
              children: [
                new TextRun({
                  text: 'LAMPIRAN REKAPITULASI DOA, HAFALAN & SHOLAT',
                  bold: true,
                  size: 26,
                  font: 'Calibri',
                  color: '2F6F5E',
                }),
              ],
            }),
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: 180 },
              children: [
                new TextRun({
                  text: '{{nama_anak}} ({{nama_panggilan}}) · {{kelompok_kelas}} · {{semester}} ({{tahun_ajaran}})',
                  size: 19,
                  font: 'Calibri',
                  color: '5C645E',
                }),
              ],
            }),
            new Table({
              alignment: AlignmentType.CENTER,
              width: { size: 100, type: WidthType.PERCENTAGE },
              borders: TABLE_BORDERS,
              rows: [
                new TableRow({
                  children: [
                    makeCell('Satuan PAUD', { bold: true, widthPct: 24, shading: 'F2EFE9' }),
                    makeCell('{{nama_sekolah}}', { widthPct: 26 }),
                    makeCell('Total Catatan Jurnal', { bold: true, widthPct: 24, shading: 'F2EFE9' }),
                    makeCell('{{total_jurnal_ibadah}}', { widthPct: 26 }),
                  ],
                }),
              ],
            }),
            makeSectionHeading('A. Rekap Pembiasaan Doa-Doa Harian'),
            makeBodyParagraph('{{rekap_doa}}', 120, AlignmentType.LEFT),
            makeSectionHeading('B. Rekap Hafalan (Surat Pendek, Hadits & Materi Pilihan)'),
            makeBodyParagraph('{{rekap_hafalan}}', 120, AlignmentType.LEFT),
            makeSectionHeading('C. Rekap Pembiasaan & Praktik Sholat'),
            makeBodyParagraph('{{rekap_sholat}}', 140, AlignmentType.LEFT),
            new Paragraph({
              alignment: AlignmentType.LEFT,
              spacing: { before: 80, after: 220 },
              children: [
                new TextRun({
                  text: 'Skala Capaian: BB = Perlu Bimbingan · MB = Mulai Mengikuti · BSH = Sesuai Harapan · BSB = Lancar Mandiri',
                  italics: true,
                  size: 18,
                  font: 'Calibri',
                  color: '5C645E',
                }),
              ],
            }),
            new Table({
              alignment: AlignmentType.CENTER,
              width: { size: 100, type: WidthType.PERCENTAGE },
              borders: NO_BORDERS,
              rows: [
                new TableRow({
                  children: [
                    makeCell('Orang Tua / Wali\n\n\n\n{{nama_orang_tua}}', {
                      widthPct: 50,
                      align: AlignmentType.CENTER,
                      vAlign: VerticalAlign.TOP,
                    }),
                    makeCell('Guru Kelas\n\n\n\n{{nama_guru}}', {
                      widthPct: 50,
                      align: AlignmentType.CENTER,
                      vAlign: VerticalAlign.TOP,
                    }),
                  ],
                }),
              ],
            }),
          ],
        },
      ],
    });
    return Buffer.from(await Packer.toBuffer(doc));
  }

  if (type === 'modul') {
    const doc = new Document({
      sections: [
        {
          properties: {
            page: {
              size: { width: 11906, height: 16838 },
              margin: { top: 1134, right: 1134, bottom: 1134, left: 1134 },
            },
          },
          headers,
          footers,
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: 40 },
              children: [
                new TextRun({ text: '{{nama_sekolah}}', bold: true, size: 28, font: 'Calibri', color: '1F2421' }),
              ],
            }),
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: 40 },
              children: [
                new TextRun({
                  text: 'MODUL AJAR PAUD — PEMBELAJARAN MENDALAM',
                  bold: true,
                  size: 24,
                  font: 'Calibri',
                  color: '2F6F5E',
                }),
              ],
            }),
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: 200 },
              children: [
                new TextRun({
                  text: '{{pekan}} · {{rentang_tanggal}} · {{semester}} ({{tahun_ajaran}})',
                  size: 19,
                  font: 'Calibri',
                  color: '5C645E',
                }),
              ],
            }),
            new Table({
              alignment: AlignmentType.CENTER,
              width: { size: 100, type: WidthType.PERCENTAGE },
              borders: TABLE_BORDERS,
              rows: [
                new TableRow({
                  children: [
                    makeCell('Topik Pembelajaran', { bold: true, widthPct: 28, shading: 'F2EFE9' }),
                    makeCell('{{judul_modul}}', { bold: true, widthPct: 72 }),
                  ],
                }),
                new TableRow({
                  children: [
                    makeCell('Subtopik', { bold: true, shading: 'F2EFE9' }),
                    makeCell('{{subtopik}}'),
                  ],
                }),
                new TableRow({
                  children: [
                    makeCell('Kelompok / Usia', { bold: true, shading: 'F2EFE9' }),
                    makeCell('{{kelompok_kelas}} ({{kelompok_usia}})'),
                  ],
                }),
                new TableRow({
                  children: [
                    makeCell('Praktik Pedagogis', { bold: true, shading: 'F2EFE9' }),
                    makeCell('{{model_pedagogis}}'),
                  ],
                }),
                new TableRow({
                  children: [
                    makeCell('Dimensi Profil Lulusan', { bold: true, shading: 'F2EFE9' }),
                    makeCell('{{dimensi_dpl}}'),
                  ],
                }),
                new TableRow({
                  children: [
                    makeCell('Elemen Capaian Pembelajaran', { bold: true, shading: 'F2EFE9' }),
                    makeCell('{{elemen_cp}}'),
                  ],
                }),
              ],
            }),
            makeSectionHeading('A. Tujuan Pembelajaran & Rencana Asesmen Mingguan'),
            makeBodyParagraph('Tujuan Pembelajaran:', 40, AlignmentType.LEFT),
            makeBodyParagraph('{{tujuan_pembelajaran}}', 100, AlignmentType.LEFT),
            makeBodyParagraph('Rencana Asesmen Autentik:', 40, AlignmentType.LEFT),
            makeBodyParagraph('{{rencana_asesmen}}', 120, AlignmentType.JUSTIFIED),
            makeSectionHeading('B. Ringkasan Jadwal 5 Hari (Senin, Selasa, Rabu, Kamis & Sabtu)'),
            new Table({
              alignment: AlignmentType.CENTER,
              width: { size: 100, type: WidthType.PERCENTAGE },
              borders: TABLE_BORDERS,
              rows: [
                new TableRow({
                  children: [
                    makeCell('Hari', { bold: true, widthPct: 14, shading: 'F2EFE9', align: AlignmentType.CENTER }),
                    makeCell('Fokus Selingan / Kegiatan', { bold: true, widthPct: 28, shading: 'F2EFE9', align: AlignmentType.CENTER }),
                    makeCell('Judul Aktivitas Bermain Bermakna', { bold: true, widthPct: 58, shading: 'F2EFE9', align: AlignmentType.CENTER }),
                  ],
                }),
                ...MODULE_DAYS.map(
                  (d) =>
                    new TableRow({
                      children: [
                        makeCell(d.label, { bold: true, align: AlignmentType.CENTER }),
                        makeCell(`{{${d.key}_fokus}}`, { align: AlignmentType.LEFT }),
                        makeCell(`{{${d.key}_judul}}`, { align: AlignmentType.LEFT }),
                      ],
                    })
                ),
              ],
            }),
            makeSectionHeading('C. Rincian Pembelajaran Harian (Senin–Kamis & Sabtu)'),
            ...MODULE_DAYS.flatMap((d, idx) => [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                spacing: { before: idx === 0 ? 80 : 180, after: 60 },
                children: [
                  new TextRun({
                    text: `${idx + 1}. Hari ${d.label} — {{${d.key}_fokus}}: {{${d.key}_judul}}`,
                    bold: true,
                    size: 21,
                    font: 'Calibri',
                    color: '2F6F5E',
                  }),
                ],
              }),
              makeBodyParagraph(`{{${d.key}_rincian}}`, idx === MODULE_DAYS.length - 1 ? 220 : 100, AlignmentType.LEFT),
            ]),
            new Table({
              alignment: AlignmentType.CENTER,
              width: { size: 100, type: WidthType.PERCENTAGE },
              borders: NO_BORDERS,
              rows: [
                new TableRow({
                  children: [
                    makeCell('Mengetahui,\nKepala Satuan PAUD\n\n\n\n{{nama_kepala_sekolah}}', {
                      widthPct: 50,
                      align: AlignmentType.CENTER,
                      vAlign: VerticalAlign.TOP,
                    }),
                    makeCell('{{tempat_terbit}}, {{tanggal_cetak}}\nGuru Kelas {{kelompok_kelas}}\n\n\n{{nama_guru}}', {
                      widthPct: 50,
                      align: AlignmentType.CENTER,
                      vAlign: VerticalAlign.TOP,
                    }),
                  ],
                }),
              ],
            }),
          ],
        },
      ],
    });
    return Buffer.from(await Packer.toBuffer(doc));
  }

  // biodata (Buku Induk Peserta Didik — Plus Jakarta Sans headings & labels, Nunito values & body)
  const bioHeaderFooter = createSharedHeaderFooter('Nunito');
  const bioHeadingFont = 'Plus Jakarta Sans';
  const bioBodyFont = 'Nunito';
  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 1134, right: 1134, bottom: 1134, left: 1134 },
          },
        },
        headers: bioHeaderFooter.headers,
        footers: bioHeaderFooter.footers,
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 40 },
            children: [
              new TextRun({
                text: '{{nama_sekolah}}',
                bold: true,
                size: 28,
                font: bioHeadingFont,
                color: '1F2421',
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 40 },
            children: [
              new TextRun({
                text: 'BIODATA PESERTA DIDIK (BUKU INDUK)',
                bold: true,
                size: 24,
                font: bioHeadingFont,
                color: '2F6F5E',
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 200 },
            children: [
              new TextRun({
                text: 'NPSN {{npsn}} · {{kelompok_kelas}} · {{semester}} · {{tahun_ajaran}}',
                size: 19,
                font: bioBodyFont,
                color: '5C645E',
              }),
            ],
          }),
          makeSectionHeading(
            'A. Identitas Peserta Didik & Orang Tua / Wali (Buku Induk)',
            bioHeadingFont
          ),
          new Table({
            alignment: AlignmentType.CENTER,
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: TABLE_BORDERS,
            rows: [
              new TableRow({
                children: [
                  makeCell('01', { bold: true, widthPct: 7, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('Nomor Induk (NIPD) / No. Urut', { bold: true, widthPct: 30, shading: 'F2EFE9', align: AlignmentType.LEFT, font: bioHeadingFont }),
                  makeCell(':', { bold: true, widthPct: 4, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('{{nipd}} · No. Urut: {{no_urut}}', { widthPct: 59, align: AlignmentType.LEFT, font: bioBodyFont }),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('02', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('Nama Lengkap & Panggilan', { bold: true, shading: 'F2EFE9', align: AlignmentType.LEFT, font: bioHeadingFont }),
                  makeCell(':', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('{{nama_anak}} (Panggilan: {{nama_panggilan}})', { bold: true, align: AlignmentType.LEFT, font: bioBodyFont }),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('03', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('NIK Anak', { bold: true, shading: 'F2EFE9', align: AlignmentType.LEFT, font: bioHeadingFont }),
                  makeCell(':', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('{{nik}}', { align: AlignmentType.LEFT, font: bioBodyFont }),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('04', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('Jenis Kelamin', { bold: true, shading: 'F2EFE9', align: AlignmentType.LEFT, font: bioHeadingFont }),
                  makeCell(':', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('{{jenis_kelamin}}', { align: AlignmentType.LEFT, font: bioBodyFont }),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('05', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('Tempat, Tanggal Lahir', { bold: true, shading: 'F2EFE9', align: AlignmentType.LEFT, font: bioHeadingFont }),
                  makeCell(':', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('{{tempat_lahir}}, {{tanggal_lahir}}', { align: AlignmentType.LEFT, font: bioBodyFont }),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('06', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('Agama & Kewarganegaraan', { bold: true, shading: 'F2EFE9', align: AlignmentType.LEFT, font: bioHeadingFont }),
                  makeCell(':', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('{{agama}} · Kewarganegaraan: {{kewarganegaraan}}', { align: AlignmentType.LEFT, font: bioBodyFont }),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('07', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('Anak Ke / Jumlah Saudara', { bold: true, shading: 'F2EFE9', align: AlignmentType.LEFT, font: bioHeadingFont }),
                  makeCell(':', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('Anak ke-{{anak_ke}} (Kandung: {{saudara_kandung}} · Tiri: {{saudara_tiri}} · Angkat: {{saudara_angkat}})', { align: AlignmentType.LEFT, font: bioBodyFont }),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('08', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('Bahasa Sehari-hari', { bold: true, shading: 'F2EFE9', align: AlignmentType.LEFT, font: bioHeadingFont }),
                  makeCell(':', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('{{bahasa_sehari_hari}}', { align: AlignmentType.LEFT, font: bioBodyFont }),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('09', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('Keadaan Jasmani (BB/TB/Gol)', { bold: true, shading: 'F2EFE9', align: AlignmentType.LEFT, font: bioHeadingFont }),
                  makeCell(':', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('Berat: {{berat_badan}} kg · Tinggi: {{tinggi_badan}} cm · Gol. Darah: {{golongan_darah}}', { align: AlignmentType.LEFT, font: bioBodyFont }),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('10', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('Penyakit Pernah Diderita', { bold: true, shading: 'F2EFE9', align: AlignmentType.LEFT, font: bioHeadingFont }),
                  makeCell(':', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('{{riwayat_penyakit}}', { align: AlignmentType.LEFT, font: bioBodyFont }),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('11', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('Kelompok / Usia Terhitung', { bold: true, shading: 'F2EFE9', align: AlignmentType.LEFT, font: bioHeadingFont }),
                  makeCell(':', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('{{kelompok_usia}} ({{usia_anak}})', { align: AlignmentType.LEFT, font: bioBodyFont }),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('12', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('Alamat Rumah Lengkap', { bold: true, shading: 'F2EFE9', align: AlignmentType.LEFT, font: bioHeadingFont }),
                  makeCell(':', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('{{alamat_ortu}}, Kec. {{kecamatan_ortu}}, {{kabupaten_ortu}}, {{provinsi_ortu}} {{kode_pos_ortu}}', { align: AlignmentType.LEFT, font: bioBodyFont }),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('13', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('Tempat Tinggal & Jarak', { bold: true, shading: 'F2EFE9', align: AlignmentType.LEFT, font: bioHeadingFont }),
                  makeCell(':', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('Bertempat tinggal pada: {{tempat_tinggal}} · Jarak ke sekolah: {{jarak_sekolah}}', { align: AlignmentType.LEFT, font: bioBodyFont }),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('14', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('Nama & Pendidikan Ayah', { bold: true, shading: 'F2EFE9', align: AlignmentType.LEFT, font: bioHeadingFont }),
                  makeCell(':', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('{{nama_ayah}} (Pendidikan: {{pendidikan_ayah}})', { align: AlignmentType.LEFT, font: bioBodyFont }),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('15', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('Pekerjaan Ayah', { bold: true, shading: 'F2EFE9', align: AlignmentType.LEFT, font: bioHeadingFont }),
                  makeCell(':', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('{{pekerjaan_ayah}}', { align: AlignmentType.LEFT, font: bioBodyFont }),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('16', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('Nama & Pendidikan Ibu', { bold: true, shading: 'F2EFE9', align: AlignmentType.LEFT, font: bioHeadingFont }),
                  makeCell(':', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('{{nama_ibu}} (Pendidikan: {{pendidikan_ibu}})', { align: AlignmentType.LEFT, font: bioBodyFont }),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('17', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('Pekerjaan Ibu & Kontak Ortu', { bold: true, shading: 'F2EFE9', align: AlignmentType.LEFT, font: bioHeadingFont }),
                  makeCell(':', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('{{pekerjaan_ibu}} · HP: {{hp_orang_tua}}', { align: AlignmentType.LEFT, font: bioBodyFont }),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('18', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('Wali Peserta Didik (Jika Ada)', { bold: true, shading: 'F2EFE9', align: AlignmentType.LEFT, font: bioHeadingFont }),
                  makeCell(':', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('Nama: {{nama_wali}} · Hubungan: {{hubungan_wali}} · Pend: {{pendidikan_wali}} · Pekerjaan: {{pekerjaan_wali}}', { align: AlignmentType.LEFT, font: bioBodyFont }),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('19', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('Catatan Minat / Khusus', { bold: true, shading: 'F2EFE9', align: AlignmentType.LEFT, font: bioHeadingFont }),
                  makeCell(':', { bold: true, shading: 'F2EFE9', align: AlignmentType.CENTER, font: bioHeadingFont }),
                  makeCell('{{catatan_khusus}}', { align: AlignmentType.LEFT, font: bioBodyFont }),
                ],
              }),
            ],
          }),
          new Paragraph({ spacing: { after: 220 }, children: [] }),
          new Table({
            alignment: AlignmentType.CENTER,
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: NO_BORDERS,
            rows: [
              new TableRow({
                children: [
                  makeCell('{{foto_anak}}', {
                    widthPct: 30,
                    align: AlignmentType.CENTER,
                    vAlign: VerticalAlign.CENTER,
                    font: bioBodyFont,
                  }),
                  makeCell('Mengetahui,\nKepala Satuan PAUD\n\n\n{{nama_kepala_sekolah}}\nNIP. {{nip_kepala_sekolah}}', {
                    widthPct: 35,
                    align: AlignmentType.CENTER,
                    vAlign: VerticalAlign.TOP,
                    font: bioBodyFont,
                  }),
                  makeCell('{{tempat_terbit}}, {{tanggal_cetak}}\nGuru Kelas\n\n\n{{nama_guru}}\nNIP. {{nip_guru}}', {
                    widthPct: 35,
                    align: AlignmentType.CENTER,
                    vAlign: VerticalAlign.TOP,
                    font: bioBodyFont,
                  }),
                ],
              }),
            ],
          }),
        ],
      },
    ],
  });
  return Buffer.from(await Packer.toBuffer(doc));
}

async function readIndexStore(): Promise<TemplateIndexStore> {
  try {
    const raw = await fs.readFile(INDEX_PATH, 'utf-8');
    return JSON.parse(raw) as TemplateIndexStore;
  } catch {
    return {};
  }
}

async function writeIndexStore(store: TemplateIndexStore): Promise<void> {
  await fs.mkdir(TEMPLATES_DIR, { recursive: true });
  await fs.writeFile(INDEX_PATH, JSON.stringify(store, null, 2), 'utf-8');
}

export function extractDocxPlaceholders(buffer: Buffer): string[] {
  const zip = new PizZip(buffer);
  const found = new Set<string>();
  const xmlFiles = Object.keys(zip.files).filter((name) =>
    /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/i.test(name)
  );

  for (const xmlPath of xmlFiles) {
    const file = zip.files[xmlPath];
    if (!file) continue;
    const xml = file.asText();
    // Concatenate <w:t> runs inside each <w:p> paragraph so split XML runs are reconstructed accurately
    const paragraphs = xml.match(/<w:p[\s\S]*?<\/w:p>/g) || [xml];
    for (const para of paragraphs) {
      const textParts: string[] = [];
      const textMatches = para.matchAll(/<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>/g);
      for (const match of textMatches) {
        textParts.push(match[1]);
      }
      const joined = textParts
        .join('')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>');
      const tagMatches = joined.matchAll(/\{\{([^{}]+)\}\}/g);
      for (const tagMatch of tagMatches) {
        const cleaned = tagMatch[1].trim();
        if (cleaned) {
          found.add(`{{${cleaned}}}`);
        }
      }
    }
  }

  return Array.from(found);
}

export function validateAndInspectDocxTemplate(buffer: Buffer): string[] {
  if (!buffer || buffer.length < 100) {
    throw new Error('Berkas template DOCX terlalu kecil atau kosong.');
  }
  if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new Error('Berkas bukan dokumen .docx yang valid (format arsip Word tidak cocok).');
  }

  let zip: PizZip;
  try {
    zip = new PizZip(buffer);
  } catch {
    throw new Error('Berkas .docx rusak atau gagal dibuka sebagai arsip Word.');
  }

  if (!zip.files['[Content_Types].xml'] || !zip.files['word/document.xml']) {
    throw new Error('Struktur internal .docx tidak lengkap (word/document.xml tidak ditemukan).');
  }

  try {
    const doc = new Docxtemplater(zip, {
      delimiters: { start: '{{', end: '}}' },
      paragraphLoop: true,
      linebreaks: true,
      nullGetter: () => '-',
    });
    doc.render({});
  } catch (error) {
    const msg =
      (error as { properties?: { explanation?: string }; message?: string })?.properties
        ?.explanation ||
      (error instanceof Error ? error.message : 'Format tag placeholder tidak valid.');
    throw new Error(
      `Format placeholder di dalam template DOCX bermasalah: ${msg}. Pastikan kurung {{...}} tertulis lengkap.`
    );
  }

  return extractDocxPlaceholders(buffer);
}

const STARTER_VERSION_PATH = path.resolve(TEMPLATES_DIR, '.starter_layout_version');

async function getStarterTemplateBuffer(type: DocxTemplateType): Promise<Buffer> {
  const starterFile = resolveSafeTemplatePath(`${type}_starter.docx`);
  try {
    const versionRaw = await fs.readFile(STARTER_VERSION_PATH, 'utf-8').catch(() => '0');
    if (Number(versionRaw.trim()) !== CURRENT_TEMPLATE_LAYOUT_VERSION) {
      throw new Error('Upgrade starter template layout and alignment version');
    }
    const existing = await fs.readFile(starterFile);
    if (type === 'rapor' || type === 'rapor_pm') {
      const tags = extractDocxPlaceholders(existing);
      if (
        !tags.includes('{{rekap_hafalan}}') ||
        !tags.includes('{{tabel_hafalan}}') ||
        !tags.includes('{{rekap_sholat}}') ||
        !tags.includes('{{foto_jati_diri}}')
      ) {
        throw new Error('Upgrade starter template rapor with Tabel Hafalan before Agama + multi-foto CP');
      }
    }
    if (type === 'modul') {
      const tags = extractDocxPlaceholders(existing);
      if (!tags.includes('{{senin_judul}}') || !tags.includes('{{sabtu_judul}}')) {
        throw new Error('Upgrade starter template modul with 5-day Senin-Kamis & Sabtu schedule');
      }
    }
    if (type === 'biodata') {
      const tags = extractDocxPlaceholders(existing);
      if (
        tags.includes('{{ringkasan_asesmen}}') ||
        tags.includes('{{hadir}}') ||
        !tags.includes('{{foto_anak}}') ||
        !tags.includes('{{alamat_ortu}}') ||
        !tags.includes('{{kewarganegaraan}}') ||
        !tags.includes('{{golongan_darah}}') ||
        !tags.includes('{{nama_wali}}')
      ) {
        throw new Error(
          'Upgrade starter template biodata: Buku Induk only + Plus Jakarta Sans & Nunito typography'
        );
      }
    }
    return existing;
  } catch {
    const buf = await buildStarterTemplateBuffer(type);
    await fs.mkdir(TEMPLATES_DIR, { recursive: true });
    await fs.writeFile(starterFile, buf);
    await fs.writeFile(STARTER_VERSION_PATH, String(CURRENT_TEMPLATE_LAYOUT_VERSION), 'utf-8');
    return buf;
  }
}

async function ensureCustomTemplateLayoutMigrated(
  type: DocxTemplateType,
  store: TemplateIndexStore
): Promise<{ buffer: Buffer; meta: CustomTemplateMeta } | null> {
  const custom = store[type];
  if (!custom) return null;
  const customPath = resolveSafeTemplatePath(`${type}_custom.docx`);
  let buffer: Buffer;
  try {
    buffer = await fs.readFile(customPath);
  } catch {
    return null;
  }

  if ((custom.layoutVersion ?? 1) >= CURRENT_TEMPLATE_LAYOUT_VERSION) {
    return { buffer, meta: custom };
  }

  const transformed = transformUploadedDocxTemplate(buffer, {
    convertPlaceholders: true,
    applyFonts: true,
    normalizeAlignment: true,
  });
  const finalBuffer =
    type === 'rapor_pm'
      ? adaptRaporBufferToPembelajaranMendalam(transformed.buffer)
      : transformed.buffer;
  const detectedPlaceholders = extractDocxPlaceholders(finalBuffer);

  await fs.writeFile(customPath, finalBuffer);
  const nextMeta: CustomTemplateMeta = {
    ...custom,
    fileSize: finalBuffer.length,
    detectedPlaceholders,
    layoutVersion: CURRENT_TEMPLATE_LAYOUT_VERSION,
  };
  store[type] = nextMeta;
  await writeIndexStore(store);
  return { buffer: finalBuffer, meta: nextMeta };
}

export async function getActiveTemplateBuffer(
  type: DocxTemplateType
): Promise<{ buffer: Buffer; fileName: string; source: 'default' | 'custom' }> {
  const store = await readIndexStore();
  const migrated = await ensureCustomTemplateLayoutMigrated(type, store);
  if (migrated) {
    return {
      buffer: migrated.buffer,
      fileName: migrated.meta.fileName || TEMPLATE_META[type].defaultFileName,
      source: 'custom',
    };
  }

  const starterBuffer = await getStarterTemplateBuffer(type);
  return {
    buffer: starterBuffer,
    fileName: TEMPLATE_META[type].defaultFileName,
    source: 'default',
  };
}

export async function listDocxTemplates(): Promise<DocxTemplateListResponse> {
  const store = await readIndexStore();
  const templates: DocxTemplateInfo[] = [];

  for (const type of ALLOWED_TEMPLATE_TYPES) {
    const meta = TEMPLATE_META[type];
    let usedCustom = false;
    let fileSize = 0;
    let updatedAt = new Date().toISOString();
    let detectedPlaceholders: string[] = [];
    let fileName = meta.defaultFileName;

    const migrated = await ensureCustomTemplateLayoutMigrated(type, store);
    if (migrated) {
      usedCustom = true;
      fileSize = migrated.meta.fileSize;
      updatedAt = migrated.meta.updatedAt;
      fileName = migrated.meta.fileName;
      detectedPlaceholders = migrated.meta.detectedPlaceholders;
    }

    if (!usedCustom) {
      const starterBuffer = await getStarterTemplateBuffer(type);
      fileSize = starterBuffer.length;
      detectedPlaceholders = extractDocxPlaceholders(starterBuffer);
    }

    templates.push({
      type,
      label: meta.label,
      description: meta.description,
      source: usedCustom ? 'custom' : 'default',
      fileName,
      fileSize,
      updatedAt,
      detectedPlaceholders,
    });
  }

  return {
    templates,
    guides: PLACEHOLDER_GUIDES,
  };
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function encodeXmlEntities(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function stripOldMergeFieldInstructions(paragraphXml: string): string {
  // Remove only individual <w:r> field-control runs (<w:fldChar> / <w:instrText>) when a {{...}} tag is present,
  // preserving every <w:r><w:t>...</w:t></w:r> display run intact.
  if (!paragraphXml.includes('{{') && !/<w:(?:fldChar|instrText)\b/i.test(paragraphXml)) {
    return paragraphXml;
  }
  if (!/<w:instrText[^>]*>[^<]*MERGEFIELD/i.test(paragraphXml) && !/<w:fldChar\b/i.test(paragraphXml)) {
    return paragraphXml;
  }
  return paragraphXml.replace(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g, (runXml) => {
    const hasControl = /<w:(?:fldChar|instrText)\b/i.test(runXml);
    const hasContent = /<w:(?:t|drawing|pict)\b/i.test(runXml);
    if (hasControl && !hasContent) {
      return '';
    }
    return runXml;
  });
}

function coalesceAndConvertParagraphTags(
  paragraphXml: string,
  convertPlaceholders: boolean,
  convertedTagsSet: Set<string>
): string {
  const cleanedParagraph = stripOldMergeFieldInstructions(paragraphXml);

  interface WtNode {
    fullStart: number;
    fullEnd: number;
    openTag: string;
    closeTag: string;
    decoded: string;
    startOffset: number;
    endOffset: number;
  }

  const wtRegex = /(<w:t(?:\s+[^>]*)?>)([\s\S]*?)(<\/w:t>)/g;
  const nodes: WtNode[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = wtRegex.exec(cleanedParagraph)) !== null) {
    const decoded = decodeXmlEntities(match[2]);
    nodes.push({
      fullStart: match.index,
      fullEnd: match.index + match[0].length,
      openTag: match[1],
      closeTag: match[3],
      decoded,
      startOffset: cursor,
      endOffset: cursor + decoded.length,
    });
    cursor += decoded.length;
  }

  if (nodes.length === 0) return cleanedParagraph;
  const fullText = nodes.map((n) => n.decoded).join('');
  if (!fullText.includes('{{')) return cleanedParagraph;

  const tagMatches = Array.from(fullText.matchAll(/\{\{([^{}]+)\}\}/g));
  if (tagMatches.length === 0) return cleanedParagraph;

  let changed = false;
  // Process right-to-left so offsets stay valid inside nodes
  for (let mIdx = tagMatches.length - 1; mIdx >= 0; mIdx -= 1) {
    const tm = tagMatches[mIdx];
    const start = tm.index ?? 0;
    const end = start + tm[0].length;
    const rawKey = tm[1].trim();
    let finalToken = `{{${rawKey}}}`;

    if (convertPlaceholders) {
      const normalized = normalizeTagKey(rawKey);
      const mapped = BOOK_PLACEHOLDER_ALIAS_MAP[normalized];
      if (mapped) {
        finalToken = `{{${mapped}}}`;
        convertedTagsSet.add(`${tm[0]} → ${finalToken}`);
      }
    }

    const intersecting = nodes
      .map((n, idx) => ({ n, idx }))
      .filter(({ n }) => n.endOffset > start && n.startOffset < end);

    if (intersecting.length === 0) continue;
    const spansMultiple = intersecting.length > 1;
    const textChanged = finalToken !== tm[0];
    if (!spansMultiple && !textChanged) continue;

    changed = true;
    for (let k = 0; k < intersecting.length; k += 1) {
      const { n } = intersecting[k];
      const localStart = Math.max(0, start - n.startOffset);
      const localEnd = Math.min(n.decoded.length, end - n.startOffset);
      if (k === 0) {
        n.decoded =
          n.decoded.slice(0, localStart) + finalToken + n.decoded.slice(localEnd);
      } else {
        n.decoded = n.decoded.slice(0, localStart) + n.decoded.slice(localEnd);
      }
    }
  }

  if (!changed) return cleanedParagraph;

  let result = '';
  let lastPos = 0;
  for (const n of nodes) {
    result += cleanedParagraph.slice(lastPos, n.fullStart);
    let openTag = n.openTag;
    if ((n.decoded.startsWith(' ') || n.decoded.endsWith(' ')) && !openTag.includes('xml:space')) {
      openTag = openTag.replace('<w:t', '<w:t xml:space="preserve"');
    }
    result += `${openTag}${encodeXmlEntities(n.decoded)}${n.closeTag}`;
    lastPos = n.fullEnd;
  }
  result += cleanedParagraph.slice(lastPos);
  return result;
}

function getParagraphPlainText(paragraphXml: string): string {
  const parts: string[] = [];
  const matches = paragraphXml.matchAll(/<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>/g);
  for (const m of matches) {
    parts.push(decodeXmlEntities(m[1]));
  }
  return parts.join('').replace(/\s+/g, ' ').trim();
}

function classifyParagraphTypography(
  paragraphXml: string,
  cellContext?: { inTable: boolean; hasColoredShading: boolean }
): { font: 'Gosmick Sans' | 'Oregano'; halfPt: number; forceBold?: boolean; isSpacer?: boolean } {
  const plain = getParagraphPlainText(paragraphXml);
  const lower = plain.toLowerCase();
  const normalizedToken = lower.replace(/[_\s-]+/g, '');
  const inTable = Boolean(cellContext?.inTable);
  const hasColoredShading = Boolean(cellContext?.hasColoredShading);
  const hasVisualMedia = /<w:(?:drawing|pict)\b/i.test(paragraphXml);
  const isListParagraph = /<w:numPr[\s>]/i.test(paragraphXml);

  if (!plain) {
    // Keep blank spacer lines compact so page frames & signatures stay inside each sheet
    return {
      font: 'Oregano',
      halfPt: inTable ? 14 : 16,
      isSpacer: !hasVisualMedia,
    };
  }

  // Cover & major page titles -> Gosmick Sans
  if (
    /^(laporan|hasil belajar peserta didik|pendidikan anak usia dini|data diri anak|laporan hasil belajar peserta didik|modul ajar|biodata)/i.test(
      plain
    )
  ) {
    if (plain.length <= 42 && !/fase fondasi/i.test(plain)) {
      return { font: 'Gosmick Sans', halfPt: 28, forceBold: true }; // 14 pt cover titles
    }
    return { font: 'Gosmick Sans', halfPt: 23, forceBold: true }; // 11.5 pt page banner (fits 1 line cleanly)
  }

  // School name on cover or Ministry/Directorate footer on cover -> Gosmick Sans
  if (
    normalizedToken === '{{namasekolah}}' ||
    normalizedToken === '{{booknamasekolah}}' ||
    /^kementerian pendidikan|^direktorat jenderal/i.test(plain)
  ) {
    const isCoverSchool =
      normalizedToken === '{{namasekolah}}' || normalizedToken === '{{booknamasekolah}}';
    return {
      font: 'Gosmick Sans',
      halfPt: isCoverSchool ? 25 : 19,
      forceBold: true,
    };
  }

  // Never treat list paragraphs (<w:numPr>), parent reflection prompts (?), form colon rows, or placeholder rows as Gosmick Sans headings!
  const hasColonFormLabel = plain.includes(':');
  const looksLikePromptOrSentence = /[?.]$/.test(plain) || plain.length > 76;
  const isFormPlaceholderLine =
    plain.includes('{{') &&
    !/^(laporan|modul|biodata)$/i.test(plain);

  // Colored table header bars (e.g. Nilai Agama..., Jati Diri, STEAM, Kokurikuler, Refleksi Orang Tua/Wali, Informasi..., Sakit/Izin/Tanpa Keterangan)
  if (
    hasColoredShading &&
    !isListParagraph &&
    !looksLikePromptOrSentence &&
    !isFormPlaceholderLine &&
    !hasColonFormLabel
  ) {
    const isSmallColumnHead = /^(sakit|izin|tanpa keterangan|hari|fokus|judul)/i.test(plain);
    return {
      font: 'Gosmick Sans',
      halfPt: isSmallColumnHead ? 19 : 21,
      forceBold: true,
    };
  }

  // Explicit Word Heading / Title styles (excluding lists and form rows)
  if (
    /<w:pStyle\s+w:val="(?:Heading|Title|Subtitle)/i.test(paragraphXml) &&
    !isListParagraph &&
    !looksLikePromptOrSentence &&
    !isFormPlaceholderLine
  ) {
    return { font: 'Gosmick Sans', halfPt: 22, forceBold: true };
  }

  // Standalone bold section heading outside tables & lists
  const hasBoldRun = /<w:b(?:\s+w:val="(?!0|false)[^"]*")?\s*\/?>/i.test(paragraphXml);
  const looksLikeSignatureRole =
    /^(orang tua\/wali|guru kelas|kepala sekolah|mengetahui|kepala satuan|kepala\s)/i.test(plain);

  if (
    hasBoldRun &&
    !inTable &&
    !isListParagraph &&
    !hasColonFormLabel &&
    !looksLikePromptOrSentence &&
    !isFormPlaceholderLine &&
    !looksLikeSignatureRole &&
    plain.length <= 76
  ) {
    return { font: 'Gosmick Sans', halfPt: 22, forceBold: true };
  }

  // Parent reflection questions (<w:numPr> / numbered questions) and narrative fields -> Oregano
  if (
    isListParagraph ||
    lower.includes('narasi_') ||
    lower.includes('refleksi_') ||
    /^\d+\.\s+(apa|siapa|bagaimana|langkah)/i.test(plain)
  ) {
    return { font: 'Oregano', halfPt: 19, forceBold: false };
  }

  if (lower.includes('alamat_sekolah') || lower.includes('nip')) {
    return { font: 'Oregano', halfPt: 17, forceBold: false };
  }

  return {
    font: 'Oregano',
    halfPt: inTable ? 18 : 19,
  };
}

function rebuildParagraphRPr(
  rPrInner: string,
  font: 'Gosmick Sans' | 'Oregano',
  halfPt: number,
  forceBold?: boolean
): string {
  const fontAttr = `w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"`;
  let next = rPrInner
    .replace(/<w:rFonts(?:\s+[^>]*)?\/>/g, '')
    .replace(/<w:rFonts(?:\s+[^>]*)?>[\s\S]*?<\/w:rFonts>/g, '')
    .replace(/<w:sz(?:\s+[^>]*)?\/>/g, '')
    .replace(/<w:szCs(?:\s+[^>]*)?\/>/g, '');

  if (forceBold === false) {
    next = next.replace(/<w:b(?:\s+[^>]*)?\/>/g, '').replace(/<w:bCs(?:\s+[^>]*)?\/>/g, '');
  }

  const rFontsTag = `<w:rFonts ${fontAttr}/>`;
  if (/<w:rStyle[^>]*\/>/.test(next)) {
    next = next.replace(/(<w:rStyle[^>]*\/>)/, `$1${rFontsTag}`);
  } else {
    next = `${rFontsTag}${next}`;
  }

  if (forceBold === true && !/<w:b[\s/>]/i.test(next)) {
    next = next.replace(rFontsTag, `${rFontsTag}<w:b/>`);
  }

  return `${next}<w:sz w:val="${halfPt}"/><w:szCs w:val="${halfPt}"/>`;
}

function applyFontToParagraphRuns(
  paragraphXml: string,
  typo: { font: 'Gosmick Sans' | 'Oregano'; halfPt: number; forceBold?: boolean; isSpacer?: boolean }
): string {
  const { font, halfPt, forceBold, isSpacer } = typo;
  const fontAttr = `w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"`;

  // 1. Update paragraph-level <w:pPr><w:rPr>...</w:rPr></w:pPr> so list markers (1., 2., 3.) and empty spacers use exact font/size!
  let updatedPara = paragraphXml.replace(
    /(<w:pPr(?:\s[^>]*)?>)([\s\S]*?)(<\/w:pPr>)/,
    (_m: string, open: string, pPrInner: string, close: string) => {
      let nextPPr = pPrInner;
      if (isSpacer) {
        // Keep blank spacer lines compact inside frames
        nextPPr = nextPPr
          .replace(/<w:spacing(?:\s+[^>]*)?\/>/g, '<w:spacing w:before="0" w:after="0" w:line="200" w:lineRule="auto"/>');
        if (!/<w:spacing[\s/>]/.test(nextPPr)) {
          nextPPr = `<w:spacing w:before="0" w:after="0" w:line="200" w:lineRule="auto"/>${nextPPr}`;
        }
      }
      if (/<w:rPr>[\s\S]*?<\/w:rPr>/.test(nextPPr)) {
        nextPPr = nextPPr.replace(
          /<w:rPr>([\s\S]*?)<\/w:rPr>/,
          (_rm: string, rPrInner: string) =>
            `<w:rPr>${rebuildParagraphRPr(rPrInner, font, halfPt, forceBold)}</w:rPr>`
        );
      } else {
        const boldXml = forceBold === true ? '<w:b/>' : '';
        const newRPr = `<w:rPr><w:rFonts ${fontAttr}/>${boldXml}<w:sz w:val="${halfPt}"/><w:szCs w:val="${halfPt}"/></w:rPr>`;
        nextPPr = `${nextPPr}${newRPr}`;
      }
      return `${open}${nextPPr}${close}`;
    }
  );

  // 2. Update every text run <w:r> inside the paragraph
  updatedPara = updatedPara.replace(/<w:r(\s[^>]*)?>([\s\S]*?)<\/w:r>/g, (fullRun, attrs = '', inner = '') => {
    if (!/<w:t[\s>]/i.test(inner)) {
      return fullRun;
    }

    const rPrMatch = inner.match(/<w:rPr>([\s\S]*?)<\/w:rPr>/);
    if (rPrMatch) {
      const nextRPr = rebuildParagraphRPr(rPrMatch[1], font, halfPt, forceBold);
      const updatedInner = inner.replace(/<w:rPr>[\s\S]*?<\/w:rPr>/, `<w:rPr>${nextRPr}</w:rPr>`);
      return `<w:r${attrs}>${updatedInner}</w:r>`;
    }

    const boldXml = forceBold === true ? '<w:b/>' : '';
    const newRPr = `<w:rPr><w:rFonts ${fontAttr}/>${boldXml}<w:sz w:val="${halfPt}"/><w:szCs w:val="${halfPt}"/></w:rPr>`;
    return `<w:r${attrs}>${newRPr}${inner}</w:r>`;
  });

  return updatedPara;
}

function addPageBreakBeforeIfNeeded(paragraphXml: string): string {
  if (/<w:pageBreakBefore(?:\s+w:val="(?:1|true)"|\s*\/)?>/i.test(paragraphXml)) {
    return paragraphXml;
  }
  if (/<w:pPr(?:\s[^>]*)?>/.test(paragraphXml)) {
    return paragraphXml.replace(/(<w:pPr(?:\s[^>]*)?>)/, '$1<w:pageBreakBefore/>');
  }
  return paragraphXml.replace(/(<w:p(?:\s[^>]*)?>)/, '$1<w:pPr><w:pageBreakBefore/></w:pPr>');
}

function stabilizeRaporPageLayout(xml: string): string {
  // Ensure clean page boundaries so Kop Rapor never drifts into Biodata and trailing blank spacers don't create extra pages
  let sawKopSuratBreak = false;
  let result = xml.replace(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g, (pXml, offset: number) => {
    const plain = getParagraphPlainText(pXml);
    const norm = plain.replace(/[_\s-]+/g, '').toLowerCase();

    // Anchor {{kop_surat}} (or LAPORAN HASIL BELAJAR... FASE FONDASI if template has no kop_surat) on a fresh page after Biodata
    const isKopParagraph = norm === '{{kopsurat}}' || norm === '{{bookkopsurat}}';
    const isRaporMainBanner = /^laporan hasil belajar peserta didik.*fase fondasi/i.test(plain);

    if (isKopParagraph && offset > 2000) {
      sawKopSuratBreak = true;
      const precedingSlice = xml.slice(Math.max(0, offset - 600), offset);
      const alreadyHasBreak =
        /<w:sectPr\b/i.test(precedingSlice) ||
        /<w:br[^>]*w:type="page"/i.test(precedingSlice) ||
        /<w:pageBreakBefore/i.test(pXml);
      return alreadyHasBreak ? pXml : addPageBreakBeforeIfNeeded(pXml);
    }

    if (isRaporMainBanner && offset > 2000) {
      if (sawKopSuratBreak) {
        // {{kop_surat}} already forced the page break for Page 3, so remove any stale pageBreakBefore on the banner
        return pXml.replace(/<w:pageBreakBefore(?:\s+[^>]*)?\/>/gi, '');
      }
      sawKopSuratBreak = true;
      const precedingSlice = xml.slice(Math.max(0, offset - 600), offset);
      const alreadyHasBreak =
        /<w:sectPr\b/i.test(precedingSlice) ||
        /<w:br[^>]*w:type="page"/i.test(precedingSlice) ||
        /<w:pageBreakBefore/i.test(pXml);
      return alreadyHasBreak ? pXml : addPageBreakBeforeIfNeeded(pXml);
    }
    return pXml;
  });

  // Remove empty trailing spacer paragraphs right before </w:body> (preserving any paragraph that contains <w:sectPr>)
  result = result.replace(
    /((?:<w:p(?:\s[^>]*)?>(?:(?!<\/w:p>)[\s\S])*?<\/w:p>\s*)+)(<w:sectPr\b[\s\S]*?<\/w:sectPr>\s*<\/w:body>)/,
    (_full: string, trailingParas: string, bodyTail: string) => {
      const paras = trailingParas.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) || [];
      while (paras.length > 0) {
        const last = paras[paras.length - 1];
        const plain = getParagraphPlainText(last);
        const hasEssential = /<w:(?:drawing|pict|sectPr|br[^>]*w:type="page")/i.test(last);
        if (!plain && !hasEssential) {
          paras.pop();
        } else {
          break;
        }
      }
      return `${paras.join('')}${bodyTail}`;
    }
  );

  return result;
}

function stripNegativeHorizontalIndentAttr(indTag: string): string {
  const withoutNegLeft = indTag.replace(/\s+w:left="-\d+"/gi, '');
  const withoutNegRight = withoutNegLeft.replace(/\s+w:right="-\d+"/gi, '');
  if (/^<w:ind\s*\/?>$/i.test(withoutNegRight.trim())) {
    return '';
  }
  return withoutNegRight;
}

function setParagraphAlignment(
  paragraphXml: string,
  align: 'left' | 'center' | 'right' | 'both' | null,
  options?: { clearNegativeIndent?: boolean; clearAllHorizontalIndent?: boolean }
): string {
  const clearNeg = options?.clearNegativeIndent !== false;
  const clearAllIndent = Boolean(options?.clearAllHorizontalIndent);
  const isListPara = /<w:numPr[\s>]/i.test(paragraphXml);

  const normalizePPrInner = (pPrInner: string): string => {
    let next = pPrInner;
    if (clearAllIndent && !isListPara) {
      next = next.replace(/<w:ind(?:\s+[^>]*)?\/>/g, '');
    } else if (clearNeg) {
      next = next.replace(/<w:ind(?:\s+[^>]*)?\/>/g, (indTag) =>
        stripNegativeHorizontalIndentAttr(indTag)
      );
    }

    if (!align) return next;

    // Remove existing <w:jc> and re-insert in OOXML schema position (before <w:rPr> or <w:sectPr>)
    next = next.replace(/<w:jc(?:\s+[^>]*)?\/>/g, '');
    const jcTag = `<w:jc w:val="${align}"/>`;
    if (/<w:rPr[\s>]/.test(next)) {
      next = next.replace(/(<w:rPr[\s>])/, `${jcTag}$1`);
    } else if (/<w:sectPr[\s>]/.test(next)) {
      next = next.replace(/(<w:sectPr[\s>])/, `${jcTag}$1`);
    } else {
      next = `${next}${jcTag}`;
    }
    return next;
  };

  if (/<w:pPr(?:\s[^>]*)?>[\s\S]*?<\/w:pPr>/.test(paragraphXml)) {
    return paragraphXml.replace(
      /(<w:pPr(?:\s[^>]*)?>)([\s\S]*?)(<\/w:pPr>)/,
      (_m: string, open: string, inner: string, close: string) =>
        `${open}${normalizePPrInner(inner)}${close}`
    );
  }

  if (!align) return paragraphXml;
  return paragraphXml.replace(/(<w:p(?:\s[^>]*)?>)/, `$1<w:pPr><w:jc w:val="${align}"/></w:pPr>`);
}

function getTablePlainText(tableXml: string): string {
  const parts: string[] = [];
  const matches = tableXml.matchAll(/<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>/g);
  for (const m of matches) {
    parts.push(decodeXmlEntities(m[1]));
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function isSignatureTableText(tablePlain: string): boolean {
  const lower = tablePlain.toLowerCase();
  const hasNarasiOrRefleksi =
    lower.includes('narasi_') ||
    lower.includes('nilai agama') ||
    lower.includes('refleksi orang tua') ||
    lower.includes('nama anak') ||
    lower.includes('nisn/nipd');
  if (hasNarasiOrRefleksi) return false;

  return (
    lower.includes('guru kelas') ||
    lower.includes('kepala sekolah') ||
    lower.includes('kepala satuan') ||
    lower.includes('kepala {{') ||
    lower.includes('mengetahui,') ||
    lower.includes('orang tua/wali') ||
    lower.includes('orang tua / wali')
  );
}

function isBiodataOrIdentityTableText(tablePlain: string): boolean {
  const lower = tablePlain.toLowerCase();
  return (
    (lower.includes('nama anak') && lower.includes('nik')) ||
    (lower.includes('{{nama_anak}}') && (lower.includes('{{tahun_ajaran}}') || lower.includes('{{nipd}}'))) ||
    (lower.includes('nomor urut') && lower.includes('{{nama_anak}}'))
  );
}

function normalizeTablesLayoutXml(xml: string): string {
  return xml.replace(/<w:tbl(?:\s[^>]*)?>[\s\S]*?<\/w:tbl>/g, (tblXml) => {
    const plain = getTablePlainText(tblXml);
    const isSigTable = isSignatureTableText(plain);

    return tblXml.replace(
      /(<w:tblPr(?:\s[^>]*)?>)([\s\S]*?)(<\/w:tblPr>)/,
      (_m: string, open: string, tblPrInner: string, close: string) => {
        // Strip negative <w:tblInd w:w="-..."/> that pulls boxes/tables off-center
        let next = tblPrInner.replace(/<w:tblInd\s+[^>]*w:w="-\d+"[^>]*\/>/gi, '');

        // Preserve intentional positive table indentation (e.g., Biodata photo+signature offset),
        // otherwise center the table cleanly within the page frame
        const posIndMatch = next.match(/<w:tblInd\s+[^>]*w:w="(\d+)"/i);
        const hasPositiveInd = Boolean(posIndMatch && Number(posIndMatch[1]) > 0);
        if (!hasPositiveInd || isSigTable) {
          if (!hasPositiveInd) {
            next = next.replace(/<w:jc(?:\s+[^>]*)?\/>/g, '');
            if (/<w:tblW(?:\s+[^>]*)?\/>/.test(next)) {
              next = next.replace(/(<w:tblW(?:\s+[^>]*)?\/>)/, '$1<w:jc w:val="center"/>');
            } else {
              next = `<w:jc w:val="center"/>${next}`;
            }
          }
        }
        return `${open}${next}${close}`;
      }
    );
  });
}

function classifyParagraphAlignment(
  paragraphXml: string,
  context: {
    inTable: boolean;
    hasColoredShading: boolean;
    inSignatureTable: boolean;
    inBiodataTable: boolean;
  }
): {
  align: 'left' | 'center' | 'both' | null;
  clearNegativeIndent?: boolean;
  clearAllHorizontalIndent?: boolean;
} {
  const plain = getParagraphPlainText(paragraphXml);
  const lower = plain.toLowerCase();
  const normalizedToken = lower.replace(/[_\s-]+/g, '');
  const isListParagraph = /<w:numPr[\s>]/i.test(paragraphXml) || /ListParagraph/i.test(paragraphXml);

  if (context.inSignatureTable) {
    if (!plain) {
      return { align: 'center', clearAllHorizontalIndent: true };
    }
    return { align: 'center', clearAllHorizontalIndent: true };
  }

  if (!plain) {
    return { align: null, clearNegativeIndent: true };
  }

  // Photo, logo & kop surat placeholders -> center
  if (
    /\{\{(?:fotoanak|fotoagama|fotojatidiri|fotoliterasisteam|fotop5|fotokokurikuler|logosekolah|kopsurat|bookfotoanak|bookfotonapb|bookfotojatidiri|bookfotosteam|bookfotop5|booklogosekolah|bookkopsurat)\}\}/i.test(
      normalizedToken
    )
  ) {
    return { align: 'center', clearAllHorizontalIndent: true };
  }

  // Explicit narrative & reflection placeholders -> justify (rata kanan-kiri)
  if (
    /\{\{(?:narasiagama|narasijatidiri|narasiliterasisteam|narasip5|refleksiorangtua|rencanaasesmen|booknarasi[a-z0-9]+)\}\}/i.test(
      normalizedToken
    )
  ) {
    return { align: 'both', clearNegativeIndent: true };
  }

  // Cover & major page titles / school cover identity -> center with zero negative indent
  if (
    /^(laporan|hasil belajar peserta didik|pendidikan anak usia dini|data diri anak|modul ajar|biodata|lampiran|kementerian pendidikan|direktorat jenderal)/i.test(
      plain
    ) ||
    (!context.inBiodataTable &&
      (/^\{\{(?:nama_sekolah|booknamasekolah|alamat_sekolah_2|bookalamat2)\}\}$/i.test(plain) ||
        /^alamat:\s*\{\{(?:alamat_sekolah|bookalamatsekolah)\}\}$/i.test(plain) ||
        /^npsn\s+\{\{npsn\}\}/i.test(plain) ||
        (!context.inTable && /^\{\{(?:nama_panggilan|booksurnamecover)\}\}$/i.test(plain))))
  ) {
    return { align: 'center', clearAllHorizontalIndent: true };
  }

  // Cover name pill box inside a standalone table
  if (context.inTable && !context.inBiodataTable && /^\{\{(?:nama_panggilan|booksurnamecover)\}\}$/i.test(plain)) {
    return { align: 'center', clearAllHorizontalIndent: true };
  }

  // Standalone signature lines outside tables
  if (
    !context.inBiodataTable &&
    (/^(?:orang tua\s*\/\s*wali|guru kelas|kepala sekolah|kepala satuan|kepala\s+\{\{|mengetahui,|_+|\.{5,})/i.test(
      plain
    ) ||
      /\{\{(?:nama_guru|nip_guru|nama_kepala_sekolah|nip_kepala_sekolah)\}\}/i.test(plain) ||
      (/\{\{tempat_terbit\}\}/i.test(plain) && /\{\{tanggal_cetak\}\}/i.test(plain)))
  ) {
    return { align: 'center', clearAllHorizontalIndent: true };
  }

  // Colored table header bars & attendance table grid -> center
  const hasColonFormLabel = plain.includes(':');
  const looksLikePromptOrSentence = /[?.]$/.test(plain) || plain.length > 76;
  const isPlaceholderField = plain.includes('{{');
  if (
    (context.hasColoredShading &&
      !isListParagraph &&
      !looksLikePromptOrSentence &&
      !hasColonFormLabel &&
      !isPlaceholderField) ||
    /^(?:sakit|izin|tanpa keterangan|hadir|alpha|hari|fokus.*|judul.*)$/i.test(plain) ||
    /^\{\{(?:sakit|izin|alpha|hadir)\}\}(?:\s*hari)?$/i.test(plain)
  ) {
    return { align: 'center', clearNegativeIndent: true };
  }

  // Parent reflection questions & list / bullet items -> left (natural word spacing)
  if (
    isListParagraph ||
    /^(?:apa yang sudah berkembang|apa saja yang masih|langkah-langkah apa)/i.test(plain) ||
    /^[•\-]\s+/.test(plain) ||
    /\{\{(?:rekap_doa|rekap_hafalan|rekap_sholat|tujuan_pembelajaran|ringkasan_asesmen|jadwal_5_hari|(?:senin|selasa|rabu|kamis|sabtu)_rincian)\}\}/i.test(
      plain
    )
  ) {
    return { align: 'left', clearNegativeIndent: true };
  }

  // Long standalone prose paragraphs -> justify (rata kanan-kiri)
  if (!context.inBiodataTable && !hasColonFormLabel && !isPlaceholderField && plain.length > 80) {
    return { align: 'both', clearNegativeIndent: true };
  }

  // Biodata & identity form rows -> left
  if (context.inBiodataTable || context.inTable || hasColonFormLabel) {
    return { align: 'left', clearNegativeIndent: true };
  }

  return { align: 'left', clearNegativeIndent: true };
}

function transformParagraphsInXml(
  xml: string,
  options: {
    convertPlaceholders: boolean;
    applyFonts: boolean;
    normalizeAlignment: boolean;
    convertedTagsSet: Set<string>;
    isDocumentXml?: boolean;
  }
): string {
  const workingXml = options.normalizeAlignment ? normalizeTablesLayoutXml(xml) : xml;

  // Compute character intervals of <w:tbl> blocks and colored <w:tc> cells (supports <w:bookmarkStart> etc. before <w:tcPr>)
  const tblIntervals: Array<{
    start: number;
    end: number;
    isSigTable: boolean;
    isBioTable: boolean;
  }> = [];
  const tblRegex = /<w:tbl[\s>][\s\S]*?<\/w:tbl>/g;
  let tblMatch: RegExpExecArray | null;
  while ((tblMatch = tblRegex.exec(workingXml)) !== null) {
    const tblPlain = getTablePlainText(tblMatch[0]);
    tblIntervals.push({
      start: tblMatch.index,
      end: tblMatch.index + tblMatch[0].length,
      isSigTable: isSignatureTableText(tblPlain),
      isBioTable: isBiodataOrIdentityTableText(tblPlain),
    });
  }

  const shadedRanges: Array<{ start: number; end: number }> = [];
  const tcRegex = /<w:tc(?:\s+[^>]*)?>([\s\S]*?)<\/w:tc>/g;
  let tcMatch: RegExpExecArray | null;
  while ((tcMatch = tcRegex.exec(workingXml)) !== null) {
    const tcPrMatch = tcMatch[1].match(/^[\s\S]{0,300}?<w:tcPr>([\s\S]*?)<\/w:tcPr>/);
    if (!tcPrMatch) continue;
    const shdMatch = tcPrMatch[1].match(/<w:shd\s+[^>]*w:fill="([^"]+)"/i);
    const fill = (shdMatch?.[1] || '').toUpperCase();
    if (fill && fill !== 'AUTO' && fill !== 'FFFFFF' && fill !== 'NONE' && fill !== 'TRANSPARENT') {
      shadedRanges.push({ start: tcMatch.index, end: tcMatch.index + tcMatch[0].length });
    }
  }

  const transformed = workingXml.replace(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g, (pXml, offset: number) => {
    const tblCtx = tblIntervals.find((r) => offset >= r.start && offset <= r.end);
    const inTable = Boolean(tblCtx);
    const inSignatureTable = Boolean(tblCtx?.isSigTable);
    const inBiodataTable = Boolean(tblCtx?.isBioTable);
    const hasColoredShading = shadedRanges.some((r) => offset >= r.start && offset <= r.end);

    let updated = coalesceAndConvertParagraphTags(
      pXml,
      options.convertPlaceholders,
      options.convertedTagsSet
    );
    if (options.applyFonts) {
      const typo = classifyParagraphTypography(updated, { inTable, hasColoredShading });
      updated = applyFontToParagraphRuns(updated, typo);
    }
    if (options.normalizeAlignment) {
      const alignSpec = classifyParagraphAlignment(updated, {
        inTable,
        hasColoredShading,
        inSignatureTable,
        inBiodataTable,
      });
      updated = setParagraphAlignment(updated, alignSpec.align, {
        clearNegativeIndent: alignSpec.clearNegativeIndent,
        clearAllHorizontalIndent: alignSpec.clearAllHorizontalIndent,
      });
    }
    return updated;
  });

  return options.isDocumentXml ? stabilizeRaporPageLayout(transformed) : transformed;
}

function updateStylesXmlFonts(stylesXml: string): string {
  // Update default rFonts in docDefaults / Normal to Oregano, and Heading/Title styles to Gosmick Sans
  let updated = stylesXml.replace(
    /(<w:rPrDefault>[\s\S]*?<w:rPr>)([\s\S]*?)(<\/w:rPr>[\s\S]*?<\/w:rPrDefault>)/g,
    (_m: string, open: string, inner: string, close: string) => {
      const cleaned = inner
        .replace(/<w:rFonts(?:\s+[^>]*)?\/>/g, '')
        .replace(/<w:sz(?:\s+[^>]*)?\/>/g, '')
        .replace(/<w:szCs(?:\s+[^>]*)?\/>/g, '');
      return `${open}<w:rFonts w:ascii="Oregano" w:hAnsi="Oregano" w:cs="Oregano"/>${cleaned}<w:sz w:val="20"/><w:szCs w:val="20"/>${close}`;
    }
  );

  updated = updated.replace(
    /<w:style\b([^>]*)>([\s\S]*?)<\/w:style>/g,
    (_full: string, attrs: string, inner: string) => {
      const isHeading =
        /w:styleId="(?:Heading|Title|Subtitle)/i.test(attrs) ||
        /<w:name\s+w:val="(?:heading|Title|Subtitle)/i.test(inner);
      const targetFont = isHeading ? 'Gosmick Sans' : 'Oregano';
      const replaced = inner.replace(/<w:rPr>([\s\S]*?)<\/w:rPr>/g, (_r: string, rPrInner: string) => {
        const cleaned = rPrInner.replace(/<w:rFonts(?:\s+[^>]*)?\/>/g, '');
        return `<w:rPr><w:rFonts w:ascii="${targetFont}" w:hAnsi="${targetFont}" w:cs="${targetFont}"/>${cleaned}</w:rPr>`;
      });
      return `<w:style${attrs}>${replaced}</w:style>`;
    }
  );
  return updated;
}

export function transformUploadedDocxTemplate(
  buffer: Buffer,
  options?: { convertPlaceholders?: boolean; applyFonts?: boolean; normalizeAlignment?: boolean }
): {
  buffer: Buffer;
  convertedCount: number;
  convertedTags: string[];
  fontApplied: boolean;
} {
  const convertPlaceholders = options?.convertPlaceholders !== false;
  const applyFonts = options?.applyFonts !== false;
  const normalizeAlignment = options?.normalizeAlignment !== false;

  if (!convertPlaceholders && !applyFonts && !normalizeAlignment) {
    return { buffer, convertedCount: 0, convertedTags: [], fontApplied: false };
  }

  const zip = new PizZip(buffer);
  const convertedTagsSet = new Set<string>();
  const targetXmlFiles = Object.keys(zip.files).filter((name) =>
    /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/i.test(name)
  );

  for (const xmlPath of targetXmlFiles) {
    const entry = zip.files[xmlPath];
    if (!entry) continue;
    const rawXml = entry.asText();
    const transformed = transformParagraphsInXml(rawXml, {
      convertPlaceholders,
      applyFonts,
      normalizeAlignment,
      convertedTagsSet,
      isDocumentXml: xmlPath.toLowerCase() === 'word/document.xml',
    });
    zip.file(xmlPath, transformed);
  }

  if (applyFonts && zip.files['word/styles.xml']) {
    const stylesRaw = zip.files['word/styles.xml'].asText();
    zip.file('word/styles.xml', updateStylesXmlFonts(stylesRaw));
  }

  const outBuffer = zip.generate({
    type: 'nodebuffer',
    compression: 'DEFLATE',
  }) as Buffer;

  const convertedTags = Array.from(convertedTagsSet);
  return {
    buffer: outBuffer,
    convertedCount: convertedTags.length,
    convertedTags,
    fontApplied: applyFonts,
  };
}

function replaceFirstTextRunInParagraph(paragraphXml: string, nextText: string): string {
  let replacedFirst = false;
  return paragraphXml.replace(
    /(<w:t(?:\s+[^>]*)?>)([\s\S]*?)(<\/w:t>)/g,
    (_m: string, open: string, _old: string, close: string) => {
      if (!replacedFirst) {
        replacedFirst = true;
        return `${open}${encodeXmlEntities(nextText)}${close}`;
      }
      return `${open}${close}`;
    }
  );
}

export function adaptRaporBufferToPembelajaranMendalam(raporBuffer: Buffer): Buffer {
  // First ensure placeholders and fonts/breaks are normalized on the source buffer
  const normalized = transformUploadedDocxTemplate(raporBuffer, {
    convertPlaceholders: true,
    applyFonts: true,
  });
  const zip = new PizZip(normalized.buffer);
  const docEntry = zip.files['word/document.xml'];
  if (!docEntry) {
    throw new Error('Struktur word/document.xml tidak ditemukan pada template rapor.');
  }

  let docXml = docEntry.asText();
  docXml = docXml.replace(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g, (pXml) => {
    const plain = getParagraphPlainText(pXml);
    if (!plain) return pXml;

    if (/^laporan hasil belajar peserta didik.*fase fondasi/i.test(plain)) {
      const updatedText = 'LAPORAN HASIL BELAJAR PESERTA DIDIK FASE FONDASI (PEMBELAJARAN MENDALAM)';
      let nextP = replaceFirstTextRunInParagraph(pXml, updatedText);
      // Scale slightly to 21 half-pt (10.5pt) so the longer Pembelajaran Mendalam title fits on 1–2 lines cleanly
      nextP = applyFontToParagraphRuns(nextP, {
        font: 'Gosmick Sans',
        halfPt: 21,
        forceBold: true,
      });
      return nextP;
    }

    if (
      /^(?:4\.\s*)?projek\s*\/\s*kokurikuler(?:\s*\(p5\))?$/i.test(plain) ||
      /^projek penguatan profil pelajar pancasila/i.test(plain) ||
      /^projek\s+p5$/i.test(plain)
    ) {
      const nextLabel = plain.startsWith('4.')
        ? '4. Kokurikuler (Pembelajaran Mendalam)'
        : 'Kokurikuler (Pembelajaran Mendalam)';
      return replaceFirstTextRunInParagraph(pXml, nextLabel);
    }

    return pXml;
  });

  zip.file('word/document.xml', docXml);
  return zip.generate({
    type: 'nodebuffer',
    compression: 'DEFLATE',
  }) as Buffer;
}

export async function saveCustomDocxTemplate(
  type: DocxTemplateType,
  buffer: Buffer,
  originalFileName: string,
  options?: { convertPlaceholders?: boolean; applyFonts?: boolean }
): Promise<DocxTemplateInfo> {
  // Validate structure first on raw uploaded buffer
  validateAndInspectDocxTemplate(buffer);

  const transformResult = transformUploadedDocxTemplate(buffer, {
    convertPlaceholders: options?.convertPlaceholders ?? true,
    applyFonts: options?.applyFonts ?? true,
    normalizeAlignment: true,
  });

  const finalBuffer =
    type === 'rapor_pm'
      ? adaptRaporBufferToPembelajaranMendalam(transformResult.buffer)
      : transformResult.buffer;
  const detectedPlaceholders = validateAndInspectDocxTemplate(finalBuffer);

  await fs.mkdir(TEMPLATES_DIR, { recursive: true });
  const customPath = resolveSafeTemplatePath(`${type}_custom.docx`);
  await fs.writeFile(customPath, finalBuffer);

  const safeName =
    path.basename(originalFileName || TEMPLATE_META[type].defaultFileName).replace(/[^a-zA-Z0-9._-]/g, '_') ||
    TEMPLATE_META[type].defaultFileName;
  const finalName = safeName.toLowerCase().endsWith('.docx') ? safeName : `${safeName}.docx`;

  const updatedAt = new Date().toISOString();
  const store = await readIndexStore();
  store[type] = {
    fileName: finalName,
    updatedAt,
    fileSize: finalBuffer.length,
    detectedPlaceholders,
    layoutVersion: CURRENT_TEMPLATE_LAYOUT_VERSION,
  };
  await writeIndexStore(store);

  return {
    type,
    label: TEMPLATE_META[type].label,
    description: TEMPLATE_META[type].description,
    source: 'custom',
    fileName: finalName,
    fileSize: finalBuffer.length,
    updatedAt,
    detectedPlaceholders,
    conversionSummary: {
      convertedCount: transformResult.convertedCount,
      convertedTags: transformResult.convertedTags,
      fontApplied: transformResult.fontApplied,
    },
  };
}

export async function syncPembelajaranMendalamFromActiveRapor(): Promise<DocxTemplateInfo> {
  const activeRapor = await getActiveTemplateBuffer('rapor');
  if (activeRapor.source !== 'custom') {
    throw new Error(
      'Rapor Kurikulum Merdeka masih memakai template bawaan. Unggah desain rapor kustom terlebih dahulu atau gunakan template bawaan Pembelajaran Mendalam.'
    );
  }
  const adapted = adaptRaporBufferToPembelajaranMendalam(activeRapor.buffer);
  const baseName = activeRapor.fileName.replace(/\.docx$/i, '') + '_pembelajaran_mendalam.docx';
  return saveCustomDocxTemplate('rapor_pm', adapted, baseName, {
    convertPlaceholders: true,
    applyFonts: true,
  });
}

export async function reformatCustomDocxTemplate(
  type: DocxTemplateType,
  options?: { convertPlaceholders?: boolean; applyFonts?: boolean }
): Promise<DocxTemplateInfo> {
  const active = await getActiveTemplateBuffer(type);
  if (active.source !== 'custom') {
    throw new Error('Hanya template kustom yang diunggah yang dapat dikonversi ulang.');
  }
  return saveCustomDocxTemplate(type, active.buffer, active.fileName, options);
}

export async function resetCustomDocxTemplate(type: DocxTemplateType): Promise<DocxTemplateInfo> {
  const customPath = resolveSafeTemplatePath(`${type}_custom.docx`);
  await fs.unlink(customPath).catch(() => {});

  const store = await readIndexStore();
  delete store[type];
  await writeIndexStore(store);

  const starterBuffer = await getStarterTemplateBuffer(type);
  return {
    type,
    label: TEMPLATE_META[type].label,
    description: TEMPLATE_META[type].description,
    source: 'default',
    fileName: TEMPLATE_META[type].defaultFileName,
    fileSize: starterBuffer.length,
    updatedAt: new Date().toISOString(),
    detectedPlaceholders: extractDocxPlaceholders(starterBuffer),
  };
}

function getImagePixelDimensions(
  buffer: Buffer,
  mimeType: string
): { width: number; height: number } {
  const fallback = { width: 320, height: 240 };
  try {
    // PNG: signature 89 50 4E 47, IHDR width at 16..20, height at 20..24
    if (
      buffer.length >= 24 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    ) {
      const w = buffer.readUInt32BE(16);
      const h = buffer.readUInt32BE(20);
      if (w > 0 && h > 0) return { width: w, height: h };
    }
    // JPEG: scan SOF0 (C0), SOF1 (C1), SOF2 (C2)
    if (
      (mimeType.includes('jpeg') || mimeType.includes('jpg') || (buffer[0] === 0xff && buffer[1] === 0xd8)) &&
      buffer.length > 10
    ) {
      let pos = 2;
      while (pos + 9 < buffer.length) {
        if (buffer[pos] !== 0xff) {
          pos += 1;
          continue;
        }
        const marker = buffer[pos + 1];
        if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
          const h = buffer.readUInt16BE(pos + 5);
          const w = buffer.readUInt16BE(pos + 7);
          if (w > 0 && h > 0) return { width: w, height: h };
          break;
        }
        if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
          pos += 2;
          continue;
        }
        const segLen = buffer.readUInt16BE(pos + 2);
        if (segLen < 2) break;
        pos += 2 + segLen;
      }
    }
  } catch {
    return fallback;
  }
  return fallback;
}

function buildDrawingXml(params: {
  relId: string;
  docPrId: number;
  name: string;
  cx: number;
  cy: number;
}): string {
  const { relId, docPrId, name, cx, cy } = params;
  return `<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${docPrId}" name="${name}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${docPrId}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>`;
}

function injectImagesIntoDocxZip(
  zip: PizZip,
  tokenAssets: Array<{ marker: string; assets: DocxImageAsset[]; key: string }>
): void {
  if (tokenAssets.length === 0) return;

  const ctEntry = zip.files['[Content_Types].xml'];
  if (!ctEntry) return;

  let ctXml = ctEntry.asText();
  let ctChanged = false;
  let docPrCounter = 9000;
  let mediaCounter = 1;

  const xmlTargets = Object.keys(zip.files).filter((name) =>
    /^word\/(document|header\d*|footer\d*)\.xml$/i.test(name)
  );

  for (const xmlPath of xmlTargets) {
    const xmlEntry = zip.files[xmlPath];
    if (!xmlEntry) continue;
    let partXml = xmlEntry.asText();

    const matchingItems = tokenAssets.filter((item) => partXml.includes(item.marker));
    if (matchingItems.length === 0) continue;

    const baseName = xmlPath.slice('word/'.length);
    const relsPath = `word/_rels/${baseName}.rels`;
    const existingRelsEntry = zip.files[relsPath];
    let relsXml = existingRelsEntry
      ? existingRelsEntry.asText()
      : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';

    const existingIds = new Set<string>();
    for (const m of relsXml.matchAll(/Id="(rId\d+)"/g)) {
      existingIds.add(m[1]);
    }
    let nextRelNum = 100;
    const nextRelId = () => {
      while (existingIds.has(`rId${nextRelNum}`)) nextRelNum += 1;
      const id = `rId${nextRelNum}`;
      existingIds.add(id);
      nextRelNum += 1;
      return id;
    };

    let relsChanged = false;
    let partChanged = false;

    for (const item of matchingItems) {
      const assets = item.assets.slice(0, 3);
      if (assets.length === 0) continue;

      const drawingPieces: string[] = [];
      for (let idx = 0; idx < assets.length; idx += 1) {
        const asset = assets[idx];
        const ext = asset.mimeType.toLowerCase().includes('png') ? 'png' : 'jpg';
        const contentType = ext === 'png' ? 'image/png' : 'image/jpeg';
        const mediaRelPath = `media/paud_${item.key}_${mediaCounter++}.${ext}`;
        zip.file(`word/${mediaRelPath}`, asset.buffer);

        if (!new RegExp(`Extension="${ext}"`, 'i').test(ctXml)) {
          ctXml = ctXml.replace(
            '</Types>',
            `<Default Extension="${ext}" ContentType="${contentType}"/></Types>`
          );
          ctChanged = true;
        }

        const rId = nextRelId();
        relsXml = relsXml.replace(
          '</Relationships>',
          `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${mediaRelPath}"/></Relationships>`
        );
        relsChanged = true;

        const dims = getImagePixelDimensions(asset.buffer, asset.mimeType);
        // Scale horizontally so 1, 2, or 3 photos stay side-by-side on 1 clean row within page bounds
        const baseMaxW = asset.maxWidthPx ?? 210;
        const baseMaxH = asset.maxHeightPx ?? 125;
        const maxW =
          assets.length >= 3
            ? Math.min(baseMaxW, 132)
            : assets.length === 2
              ? Math.min(baseMaxW, 180)
              : baseMaxW;
        const maxH =
          assets.length >= 3
            ? Math.min(baseMaxH, 92)
            : assets.length === 2
              ? Math.min(baseMaxH, 108)
              : baseMaxH;

        const scale = Math.min(maxW / Math.max(dims.width, 1), maxH / Math.max(dims.height, 1), 1);
        const cx = Math.max(Math.round(dims.width * scale * 9525), 9525 * 40);
        const cy = Math.max(Math.round(dims.height * scale * 9525), 9525 * 40);

        drawingPieces.push(
          buildDrawingXml({
            relId: rId,
            docPrId: ++docPrCounter,
            name: `${item.key}_${docPrCounter}.${ext}`,
            cx,
            cy,
          })
        );
      }

      const combinedInlineXml = drawingPieces.join('<w:t xml:space="preserve">  </w:t>');
      const escapedMarker = item.marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const markerRunRegex = new RegExp(
        `<w:t(?:\\s+[^>]*)?>[^<]*${escapedMarker}[^<]*</w:t>`,
        'g'
      );
      partXml = partXml.replace(markerRunRegex, combinedInlineXml);
      partChanged = true;
    }

    if (partChanged) zip.file(xmlPath, partXml);
    if (relsChanged) zip.file(relsPath, relsXml);
  }

  if (ctChanged) zip.file('[Content_Types].xml', ctXml);
}

const HAFALAN_TABLE_MARKER = '__PAUD_TBL_HAFALAN__';

interface HafalanTableRowData {
  no: string;
  kegiatan: string;
  frekuensi: string;
  capaian: string;
  kode_capaian?: string;
  tanggal_terakhir: string;
  catatan: string;
}

function buildHafalanHeadingParagraphXml(fontName: string): string {
  const safeFont = encodeXmlEntities(fontName);
  return (
    `<w:p><w:pPr><w:spacing w:before="200" w:after="80"/><w:jc w:val="left"/>` +
    `<w:rPr><w:rFonts w:ascii="${safeFont}" w:hAnsi="${safeFont}" w:cs="${safeFont}"/><w:b/><w:color w:val="2F6F5E"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="${safeFont}" w:hAnsi="${safeFont}" w:cs="${safeFont}"/><w:b/><w:color w:val="2F6F5E"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr>` +
    `<w:t>Perkembangan Hafalan Anak</w:t></w:r></w:p>`
  );
}

function buildHafalanCellXml(params: {
  text: string;
  widthPct: number;
  font: string;
  sizeHalfPt: number;
  bold?: boolean;
  italic?: boolean;
  align?: 'left' | 'center' | 'right';
  shading?: string;
  color?: string;
  gridSpan?: number;
}): string {
  const safeFont = encodeXmlEntities(params.font);
  const rawText = params.text === undefined || params.text === null ? '' : String(params.text);
  const safeText = encodeXmlEntities(rawText.trim() ? rawText : '-');
  const boldXml = params.bold ? '<w:b/>' : '';
  const italicXml = params.italic ? '<w:i/>' : '';
  const shdXml = params.shading ? `<w:shd w:val="clear" w:color="auto" w:fill="${params.shading}"/>` : '';
  const gridSpanXml = params.gridSpan && params.gridSpan > 1 ? `<w:gridSpan w:val="${params.gridSpan}"/>` : '';
  const color = params.color || '1F2421';
  const align = params.align || 'left';

  return (
    `<w:tc><w:tcPr>${gridSpanXml}<w:tcW w:w="${params.widthPct}" w:type="pct"/>${shdXml}` +
    `<w:vAlign w:val="center"/></w:tcPr>` +
    `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="${align}"/>` +
    `<w:rPr><w:rFonts w:ascii="${safeFont}" w:hAnsi="${safeFont}" w:cs="${safeFont}"/>${boldXml}${italicXml}<w:color w:val="${color}"/><w:sz w:val="${params.sizeHalfPt}"/><w:szCs w:val="${params.sizeHalfPt}"/></w:rPr></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="${safeFont}" w:hAnsi="${safeFont}" w:cs="${safeFont}"/>${boldXml}${italicXml}<w:color w:val="${color}"/><w:sz w:val="${params.sizeHalfPt}"/><w:szCs w:val="${params.sizeHalfPt}"/></w:rPr>` +
    `<w:t xml:space="preserve">${safeText}</w:t></w:r></w:p></w:tc>`
  );
}

function buildHafalanTableOoxml(
  rows: HafalanTableRowData[],
  options: { headingFont: string; bodyFont: string }
): string {
  const { headingFont, bodyFont } = options;
  const colWidths = [360, 2600, 900, 1940, 1400, 2400]; // sums to 9600 dxa (~full printable A4 width)
  const gridColsXml = colWidths.map((w) => `<w:gridCol w:w="${w}"/>`).join('');

  const headerRowXml =
    `<w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>` +
    buildHafalanCellXml({ text: 'No', widthPct: 300, font: headingFont, sizeHalfPt: 18, bold: true, align: 'center', shading: 'EAF2EF', color: '1F2421' }) +
    buildHafalanCellXml({ text: 'Materi Hafalan', widthPct: 1400, font: headingFont, sizeHalfPt: 18, bold: true, align: 'left', shading: 'EAF2EF', color: '1F2421' }) +
    buildHafalanCellXml({ text: 'Setoran', widthPct: 500, font: headingFont, sizeHalfPt: 18, bold: true, align: 'center', shading: 'EAF2EF', color: '1F2421' }) +
    buildHafalanCellXml({ text: 'Capaian Terakhir', widthPct: 1000, font: headingFont, sizeHalfPt: 18, bold: true, align: 'center', shading: 'EAF2EF', color: '1F2421' }) +
    buildHafalanCellXml({ text: 'Tanggal', widthPct: 700, font: headingFont, sizeHalfPt: 18, bold: true, align: 'center', shading: 'EAF2EF', color: '1F2421' }) +
    buildHafalanCellXml({ text: 'Catatan Perkembangan', widthPct: 1100, font: headingFont, sizeHalfPt: 18, bold: true, align: 'left', shading: 'EAF2EF', color: '1F2421' }) +
    `</w:tr>`;

  const bodyRowsXml =
    rows.length > 0
      ? rows
          .map((row, idx) => {
            const zebra = idx % 2 === 1 ? 'FAF8F4' : undefined;
            return (
              `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
              buildHafalanCellXml({ text: row.no || String(idx + 1).padStart(2, '0'), widthPct: 300, font: bodyFont, sizeHalfPt: 18, align: 'center', shading: zebra }) +
              buildHafalanCellXml({ text: row.kegiatan, widthPct: 1400, font: bodyFont, sizeHalfPt: 18, bold: true, align: 'left', shading: zebra }) +
              buildHafalanCellXml({ text: row.frekuensi, widthPct: 500, font: bodyFont, sizeHalfPt: 18, align: 'center', shading: zebra }) +
              buildHafalanCellXml({ text: row.capaian, widthPct: 1000, font: bodyFont, sizeHalfPt: 18, align: 'center', shading: zebra, color: '2F6F5E' }) +
              buildHafalanCellXml({ text: row.tanggal_terakhir, widthPct: 700, font: bodyFont, sizeHalfPt: 18, align: 'center', shading: zebra }) +
              buildHafalanCellXml({ text: row.catatan, widthPct: 1100, font: bodyFont, sizeHalfPt: 18, align: 'left', shading: zebra }) +
              `</w:tr>`
            );
          })
          .join('')
      : `<w:tr><w:trPr><w:cantSplit/></w:trPr>` +
        buildHafalanCellXml({
          text: 'Belum ada catatan hasil perkembangan hafalan pada semester ini.',
          widthPct: 5000,
          font: bodyFont,
          sizeHalfPt: 18,
          italic: true,
          align: 'center',
          color: '5C645E',
          gridSpan: 6,
        }) +
        `</w:tr>`;

  return (
    `<w:tbl><w:tblPr>` +
    `<w:tblW w:w="5000" w:type="pct"/>` +
    `<w:jc w:val="center"/>` +
    `<w:tblBorders>` +
    `<w:top w:val="single" w:sz="4" w:space="0" w:color="C8C2B6"/>` +
    `<w:left w:val="single" w:sz="4" w:space="0" w:color="C8C2B6"/>` +
    `<w:bottom w:val="single" w:sz="4" w:space="0" w:color="C8C2B6"/>` +
    `<w:right w:val="single" w:sz="4" w:space="0" w:color="C8C2B6"/>` +
    `<w:insideH w:val="single" w:sz="4" w:space="0" w:color="E4DFD5"/>` +
    `<w:insideV w:val="single" w:sz="4" w:space="0" w:color="E4DFD5"/>` +
    `</w:tblBorders>` +
    `<w:tblCellMar><w:top w:w="75" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="75" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar>` +
    `<w:tblLayout w:type="autofit"/></w:tblPr>` +
    `<w:tblGrid>${gridColsXml}</w:tblGrid>` +
    `${headerRowXml}${bodyRowsXml}</w:tbl>`
  );
}

function findTopLevelTables(xml: string): Array<{ start: number; end: number; xml: string }> {
  const results: Array<{ start: number; end: number; xml: string }> = [];
  const tokenRegex = /<w:tbl(?:\s[^>]*)?>|<\/w:tbl>/g;
  let depth = 0;
  let startIdx = -1;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(xml)) !== null) {
    if (match[0].startsWith('</w:tbl')) {
      if (depth > 0) {
        depth -= 1;
        if (depth === 0 && startIdx >= 0) {
          const endIdx = match.index + match[0].length;
          results.push({ start: startIdx, end: endIdx, xml: xml.slice(startIdx, endIdx) });
          startIdx = -1;
        }
      }
    } else {
      if (depth === 0) {
        startIdx = match.index;
      }
      depth += 1;
    }
  }
  return results;
}

function injectHafalanTableIntoDocxZip(
  zip: PizZip,
  rows: HafalanTableRowData[],
  hadLoopTagInTemplate: boolean
): void {
  const docEntry = zip.files['word/document.xml'];
  if (!docEntry) return;

  let docXml = docEntry.asText();
  const usesCustomPlayfulFonts =
    /Gosmick Sans|Oregano/i.test(docXml) ||
    /Gosmick Sans|Oregano/i.test(zip.files['word/styles.xml']?.asText() || '');

  const headingFont = usesCustomPlayfulFonts ? 'Gosmick Sans' : 'Calibri';
  const bodyFont = usesCustomPlayfulFonts ? 'Oregano' : 'Calibri';
  const tableXml = buildHafalanTableOoxml(rows, { headingFont, bodyFont });
  const headingXml = buildHafalanHeadingParagraphXml(headingFont);
  const spacerXml = '<w:p><w:pPr><w:spacing w:before="0" w:after="120"/></w:pPr></w:p>';

  // 1. Replace explicit {{tabel_hafalan}} marker if present in template
  if (docXml.includes(HAFALAN_TABLE_MARKER)) {
    const paraRegex = /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g;
    let match: RegExpExecArray | null;
    while ((match = paraRegex.exec(docXml)) !== null) {
      if (!match[0].includes(HAFALAN_TABLE_MARKER)) continue;
      const beforeSlice = docXml.slice(Math.max(0, match.index - 1200), match.index);
      const prevHasHeading = /perkembangan hafalan/i.test(getTablePlainText(beforeSlice));
      const replacement = prevHasHeading ? `${tableXml}${spacerXml}` : `${headingXml}${tableXml}${spacerXml}`;
      docXml = `${docXml.slice(0, match.index)}${replacement}${docXml.slice(match.index + match[0].length)}`;
      zip.file('word/document.xml', docXml);
      return;
    }
  }

  // 2. If custom template already uses Docxtemplater loop {#daftar_hafalan}, don't duplicate
  if (hadLoopTagInTemplate) {
    return;
  }

  // 3. Auto-insert before Nilai Agama dan Budi Pekerti section on custom uploaded templates
  const tables = findTopLevelTables(docXml);
  const agamaHeadingRegex = /(?:^|[^a-zA-Z])(?:1\.\s*)?nilai\s+agama(?:\s+(?:dan|&|&amp;)\s+budi\s+pekerti)?/i;

  const pMatches = Array.from(docXml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g));
  for (const pm of pMatches) {
    const pStart = pm.index ?? -1;
    if (pStart < 0) continue;
    const plain = getParagraphPlainText(pm[0]);
    if (!plain || plain.length > 90) continue;
    if (!agamaHeadingRegex.test(plain)) continue;

    // Skip cover/title if any false positive, ensure it's actually a section heading
    if (!/nilai\s+agama/i.test(plain)) continue;

    const enclosingTable = tables.find((t) => pStart >= t.start && pStart <= t.end);
    if (enclosingTable) {
      const tblPlain = getTablePlainText(enclosingTable.xml).toLowerCase();
      const isMultiSectionTable =
        tblPlain.includes('jati diri') ||
        (tblPlain.includes('nama anak') && tblPlain.includes('nik'));

      if (!isMultiSectionTable) {
        // Insert cleanly right BEFORE the Nilai Agama section box table
        const block = `${headingXml}${tableXml}${spacerXml}`;
        docXml = `${docXml.slice(0, enclosingTable.start)}${block}${docXml.slice(enclosingTable.start)}`;
        zip.file('word/document.xml', docXml);
        return;
      }

      // Multi-section table: find the <w:tr> row containing Nilai Agama and insert a spanning row before it
      const trMatches = Array.from(enclosingTable.xml.matchAll(/<w:tr(?:\s[^>]*)?>[\s\S]*?<\/w:tr>/g));
      const relPos = pStart - enclosingTable.start;
      for (const tr of trMatches) {
        const trStart = tr.index ?? -1;
        const trEnd = trStart + tr[0].length;
        if (relPos >= trStart && relPos <= trEnd) {
          const firstRow = trMatches[0]?.[0] || tr[0];
          const colCount = Math.max(1, (firstRow.match(/<w:tc[\s>]/g) || []).length);
          const spanAttr = colCount > 1 ? `<w:gridSpan w:val="${colCount}"/>` : '';
          const insertedRow = `<w:tr><w:tc><w:tcPr>${spanAttr}<w:tcW w:w="5000" w:type="pct"/></w:tcPr>${headingXml}${tableXml}${spacerXml}</w:tc></w:tr>`;
          const absInsertIdx = enclosingTable.start + trStart;
          docXml = `${docXml.slice(0, absInsertIdx)}${insertedRow}${docXml.slice(absInsertIdx)}`;
          zip.file('word/document.xml', docXml);
          return;
        }
      }
    }

    // Standalone heading paragraph outside tables: insert right BEFORE the heading paragraph
    const block = `${headingXml}${tableXml}${spacerXml}`;
    docXml = `${docXml.slice(0, pStart)}${block}${docXml.slice(pStart)}`;
    zip.file('word/document.xml', docXml);
    return;
  }
}

export function renderDocxBuffer(
  templateBuffer: Buffer,
  data: Record<string, unknown>,
  imageBuffers?: Record<string, DocxImageAsset | DocxImageAsset[]>
): Buffer {
  const preparedData: Record<string, unknown> = { ...data };
  const tokenAssets: Array<{ marker: string; assets: DocxImageAsset[]; key: string }> = [];
  const hasHafalanPayload = Array.isArray(preparedData.daftar_hafalan);

  if (hasHafalanPayload) {
    preparedData.tabel_hafalan = HAFALAN_TABLE_MARKER;
  }

  // Normalize image map lookup so both canonical keys and normalized keys resolve
  const normalizedImages = new Map<string, DocxImageAsset[]>();
  if (imageBuffers) {
    for (const [k, val] of Object.entries(imageBuffers)) {
      const list = (Array.isArray(val) ? val : [val]).filter(Boolean);
      if (list.length === 0) continue;
      normalizedImages.set(k, list);
      normalizedImages.set(normalizeTagKey(k), list);
    }
  }

  for (const imgKey of IMAGE_PLACEHOLDER_KEYS) {
    const norm = normalizeTagKey(imgKey);
    const canonical = BOOK_PLACEHOLDER_ALIAS_MAP[norm] ?? imgKey;
    const assets =
      normalizedImages.get(canonical) ??
      normalizedImages.get(imgKey) ??
      normalizedImages.get(norm);
    if (assets && assets.length > 0) {
      const marker = `__PAUD_IMG_${canonical.toUpperCase()}__`;
      preparedData[imgKey] = marker;
      preparedData[canonical] = marker;
      if (!tokenAssets.some((t) => t.marker === marker)) {
        tokenAssets.push({ marker, assets, key: canonical });
      }
    } else {
      if (preparedData[imgKey] === undefined) preparedData[imgKey] = '';
      if (preparedData[canonical] === undefined) preparedData[canonical] = '';
    }
  }

  // Fallback mapping for any raw underscored/camel {{book_*}} tags still inside a template
  const templateTags = extractDocxPlaceholders(templateBuffer);
  const hadHafalanLoopTag = templateTags.some((tag) => /daftar_hafalan/i.test(tag));
  for (const tagToken of templateTags) {
    const rawKey = tagToken.slice(2, -2).trim();
    if (!rawKey || preparedData[rawKey] !== undefined) continue;
    const norm = normalizeTagKey(rawKey);
    const canonical = BOOK_PLACEHOLDER_ALIAS_MAP[norm];
    if (canonical && preparedData[canonical] !== undefined) {
      preparedData[rawKey] = preparedData[canonical];
    }
  }

  const zip = new PizZip(templateBuffer);
  const doc = new Docxtemplater(zip, {
    delimiters: { start: '{{', end: '}}' },
    paragraphLoop: true,
    linebreaks: true,
    nullGetter: () => '-',
  });

  doc.render(preparedData);
  const renderedZip = doc.getZip();

  if (hasHafalanPayload) {
    injectHafalanTableIntoDocxZip(
      renderedZip,
      preparedData.daftar_hafalan as HafalanTableRowData[],
      hadHafalanLoopTag
    );
  }

  if (tokenAssets.length > 0) {
    injectImagesIntoDocxZip(renderedZip, tokenAssets);
  }

  return renderedZip.generate({
    type: 'nodebuffer',
    compression: 'DEFLATE',
  }) as Buffer;
}

export async function renderTemplateWithData(
  type: DocxTemplateType,
  data: Record<string, unknown>,
  imageBuffers?: Record<string, DocxImageAsset | DocxImageAsset[]>
): Promise<Buffer> {
  const { buffer } = await getActiveTemplateBuffer(type);
  return renderDocxBuffer(buffer, data, imageBuffers);
}

function summarizeAttendance(studentId: string, attendance: AttendanceRecord[]) {
  return attendance
    .filter((a) => a.studentId === studentId)
    .reduce(
      (acc, rec) => {
        acc[rec.status] += 1;
        return acc;
      },
      { hadir: 0, izin: 0, sakit: 0, alpha: 0 }
    );
}

function buildAssessmentsSummaryText(entries: AssessmentEntry[]): string {
  if (entries.length === 0) return '-';
  return entries
    .slice(0, 12)
    .map((a) => {
      const note = a.observationNotes?.trim() ? ` — ${a.observationNotes.trim()}` : '';
      return `• ${a.observedDate} (${a.instrumentType.replace('_', ' ')} · ${a.cpElement}): ${a.title}${note}`;
    })
    .join('\n');
}

function buildAssessmentsLoopRows(entries: AssessmentEntry[]) {
  return entries.map((a, idx) => ({
    no: String(idx + 1).padStart(2, '0'),
    tanggal: cleanVal(a.observedDate),
    instrumen: cleanVal(a.instrumentType.replace('_', ' ')),
    elemen_cp: cleanVal(a.cpElement),
    judul: cleanVal(a.title),
    catatan: cleanVal(a.observationNotes),
    kutipan_anak: cleanVal(a.childQuote),
  }));
}

export function calculateReadableAge(birthDate?: string | null, fallbackAgeGroup?: string): string {
  if (!birthDate || !birthDate.trim()) return cleanVal(fallbackAgeGroup);
  const raw = birthDate.trim();
  const dob = new Date(raw.length === 10 ? `${raw}T00:00:00` : raw);
  if (Number.isNaN(dob.getTime())) return cleanVal(fallbackAgeGroup);

  const now = new Date();
  let years = now.getFullYear() - dob.getFullYear();
  let months = now.getMonth() - dob.getMonth();
  if (now.getDate() < dob.getDate()) {
    months -= 1;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  if (years < 0) return cleanVal(fallbackAgeGroup);
  return `${years} Tahun ${months} Bulan`;
}

export function buildCommonSchoolData(profile: TeacherProfile): Record<string, string> {
  const tanggalCetak = formatIndonesianDate(new Date().toISOString());
  const namaSekolah = cleanVal(profile.schoolName);
  const alamatSekolah = cleanVal(profile.schoolAddress);
  const alamatSekolah2 = cleanVal(profile.schoolAddressLine2);
  const tempatTerbit = cleanVal(profile.reportPlace);
  const namaGuru = cleanVal(profile.teacherName);
  const nipGuru = cleanVal(profile.teacherNip);
  const namaKepala = cleanVal(profile.headmasterName);
  const nipKepala = cleanVal(profile.headmasterNip);
  const nip2Kepala = cleanVal(profile.headmasterNip2);
  const kelompokKelas = cleanVal(profile.classGroup);
  const semester = cleanVal(profile.activeSemester);
  const tahunAjaran = cleanVal(profile.academicYear);

  return {
    nama_sekolah: namaSekolah,
    npsn: cleanVal(profile.npsn),
    alamat_sekolah: alamatSekolah,
    alamat_sekolah_2: alamatSekolah2,
    tempat_terbit: tempatTerbit,
    nama_guru: namaGuru,
    nip_guru: nipGuru,
    nama_kepala_sekolah: namaKepala,
    nip_kepala_sekolah: nipKepala,
    nip2_kepala_sekolah: nip2Kepala,
    kelompok_kelas: kelompokKelas,
    kelas: kelompokKelas,
    semester,
    tahun_ajaran: tahunAjaran,
    tanggal_cetak: tanggalCetak,
    // Alias book* untuk kompatibilitas template Rapor PAUD Jateng tanpa konversi
    bookNamaSekolah: namaSekolah,
    bookNamaSekolahID: namaSekolah,
    bookNamaSekolahRapor: namaSekolah,
    bookAlamatSekolah: alamatSekolah,
    bookAlamat2: alamatSekolah2,
    bookTerbitSurat: tempatTerbit,
    bookTerbitSuratRapor: tempatTerbit,
    bookTanggalRaporID: tanggalCetak,
    bookTanggalRaporHuman: tanggalCetak,
    bookWalikelas: namaGuru,
    bookNIPWalikelas: nipGuru,
    bookKepalaSekolah: namaKepala,
    bookKepalaSekolahIDAnak: namaKepala,
    bookNIPKepala: nipKepala,
    bookNIPKepalaIDAnak: nipKepala,
    bookNIP2Kepala: nip2Kepala,
    bookNIP2KepalaIDAnak: nip2Kepala,
    bookKelas: kelompokKelas,
    bookSemester: semester,
    bookTahunAjaran: tahunAjaran,
  };
}

function buildStudentBiodataFields(student: Student): Record<string, string> {
  const namaAnak = cleanVal(student.fullName);
  const panggilan = cleanVal(student.nickname);
  const nik = cleanVal(student.nik);
  const nipd = cleanVal(student.nipd);
  const jenisKelamin = student.gender === 'P' ? 'Perempuan' : 'Laki-laki';
  const tempatLahir = cleanVal(student.birthPlace);
  const tanggalLahir = formatIndonesianDate(student.birthDate);
  const agama = cleanVal(student.religion);
  const kewarganegaraan = cleanVal(student.citizenship || 'WNI');
  const anakKe = cleanVal(student.childOrder);
  const saudaraKandung = cleanVal(student.siblingsBiological || student.totalSiblings);
  const saudaraTiri = cleanVal(student.siblingsStep || '0');
  const saudaraAngkat = cleanVal(student.siblingsAdopted || '0');
  const jumlahSaudara = cleanVal(student.totalSiblings || student.siblingsBiological);
  const bahasaSehariHari = cleanVal(student.homeLanguage);
  const beratBadan = cleanVal(student.weightKg);
  const tinggiBadan = cleanVal(student.heightCm);
  const golonganDarah = cleanVal(student.bloodType);
  const riwayatPenyakit = cleanVal(student.pastIllnesses);
  const tempatTinggal = cleanVal(student.livingArrangement);
  const jarakSekolah = cleanVal(student.distanceToSchool);
  const kelompokUsia = cleanVal(student.ageGroup);
  const usiaAnak = calculateReadableAge(student.birthDate, student.ageGroup);
  const namaOrangTua = cleanVal(student.parentName || student.fatherName || student.motherName);
  const namaAyah = cleanVal(student.fatherName);
  const pendidikanAyah = cleanVal(student.fatherEducation);
  const pekerjaanAyah = cleanVal(student.fatherJob);
  const namaIbu = cleanVal(student.motherName);
  const pendidikanIbu = cleanVal(student.motherEducation);
  const pekerjaanIbu = cleanVal(student.motherJob);
  const hpOrtu = cleanVal(student.parentPhone);
  const namaWali = cleanVal(student.guardianName);
  const hubunganWali = cleanVal(student.guardianRelation);
  const pendidikanWali = cleanVal(student.guardianEducation);
  const pekerjaanWali = cleanVal(student.guardianJob);
  const alamatOrtu = cleanVal(student.parentAddress);
  const kecamatanOrtu = cleanVal(student.parentDistrict);
  const kabupatenOrtu = cleanVal(student.parentCity);
  const provinsiOrtu = cleanVal(student.parentProvince);
  const kodePosOrtu = cleanVal(student.parentPostalCode);

  return {
    nama_anak: namaAnak,
    nama_panggilan: panggilan,
    nik,
    nipd,
    jenis_kelamin: jenisKelamin,
    tempat_lahir: tempatLahir,
    tanggal_lahir: tanggalLahir,
    agama,
    kewarganegaraan: kewarganegaraan,
    anak_ke: anakKe,
    jumlah_saudara: jumlahSaudara,
    saudara_kandung: saudaraKandung,
    saudara_tiri: saudaraTiri,
    saudara_angkat: saudaraAngkat,
    bahasa_sehari_hari: bahasaSehariHari,
    berat_badan: beratBadan,
    tinggi_badan: tinggiBadan,
    berat_badan_awal: beratBadan,
    tinggi_badan_awal: tinggiBadan,
    golongan_darah: golonganDarah,
    riwayat_penyakit: riwayatPenyakit,
    tempat_tinggal: tempatTinggal,
    jarak_sekolah: jarakSekolah,
    kelompok_usia: kelompokUsia,
    usia: usiaAnak,
    usia_anak: usiaAnak,
    nama_orang_tua: namaOrangTua,
    orang_tua: namaOrangTua,
    wali: namaOrangTua,
    nama_ayah: namaAyah,
    pendidikan_ayah: pendidikanAyah,
    pekerjaan_ayah: pekerjaanAyah,
    nama_ibu: namaIbu,
    pendidikan_ibu: pendidikanIbu,
    pekerjaan_ibu: pekerjaanIbu,
    hp_orang_tua: hpOrtu,
    nama_wali: namaWali,
    hubungan_wali: hubunganWali,
    pendidikan_wali: pendidikanWali,
    pekerjaan_wali: pekerjaanWali,
    alamat_ortu: alamatOrtu,
    kecamatan_ortu: kecamatanOrtu,
    kabupaten_ortu: kabupatenOrtu,
    provinsi_ortu: provinsiOrtu,
    kode_pos_ortu: kodePosOrtu,
    catatan_khusus: cleanVal(student.specialNotes),
    // Alias book* untuk kompatibilitas langsung
    bookNamaAnak: namaAnak,
    bookNamaAnakRapor: namaAnak,
    bookSurname: panggilan,
    bookSurnameCover: panggilan,
    bookNIK: nik,
    bookNIKRapor: nik,
    bookNIPD: nipd,
    bookJenisKelamin: jenisKelamin,
    bookTempatLahir: tempatLahir,
    bookTanggalLahirHuman: tanggalLahir,
    bookAgama: agama,
    bookKewarganegaraan: kewarganegaraan,
    bookAnakKe: anakKe,
    bookTotalAnak: jumlahSaudara,
    bookSaudaraKandung: saudaraKandung,
    bookSaudaraTiri: saudaraTiri,
    bookSaudaraAngkat: saudaraAngkat,
    bookBahasa: bahasaSehariHari,
    bookBBKg: beratBadan,
    bookTBCm: tinggiBadan,
    bookGolDarah: golonganDarah,
    bookRiwayatPenyakit: riwayatPenyakit,
    bookTempatTinggal: tempatTinggal,
    bookJarakSekolah: jarakSekolah,
    bookUsia: kelompokUsia,
    bookUsiaRapor: usiaAnak,
    bookNamaAyah: namaAyah,
    bookPendidikanAyah: pendidikanAyah,
    bookPekerjaanAyah: pekerjaanAyah,
    bookNamaIbu: namaIbu,
    bookPendidikanIbu: pendidikanIbu,
    bookPekerjaanIbu: pekerjaanIbu,
    bookHPOrtu: hpOrtu,
    bookNamaWali: namaWali,
    bookHubunganWali: hubunganWali,
    bookPendidikanWali: pendidikanWali,
    bookPekerjaanWali: pekerjaanWali,
    bookAlamatOrtu: alamatOrtu,
    bookKecOrtu: kecamatanOrtu,
    bookKabKota: kabupatenOrtu,
    bookKabKotaOrtu: kabupatenOrtu,
    bookProvinsiOrtu: provinsiOrtu,
    bookKodePosOrtu: kodePosOrtu,
  };
}

export function buildBiodataMergeData(params: {
  profile: TeacherProfile;
  student: Student;
  attendance: AttendanceRecord[];
  assessments: AssessmentEntry[];
  reports: SemesterReport[];
  indexNumber?: number;
}): Record<string, unknown> {
  const { profile, student, attendance, assessments, reports, indexNumber } = params;
  const att = summarizeAttendance(student.id, attendance);
  const studentAssessments = assessments.filter((a) => a.studentId === student.id);
  const report = reports.find(
    (r) =>
      r.studentId === student.id &&
      r.semester === profile.activeSemester &&
      r.academicYear === profile.academicYear
  );

  return {
    ...buildCommonSchoolData(profile),
    no_urut: indexNumber !== undefined ? String(indexNumber + 1).padStart(2, '0') : '01',
    ...buildStudentBiodataFields(student),
    hadir: String(att.hadir),
    izin: String(att.izin),
    sakit: String(att.sakit),
    alpha: String(att.alpha),
    bookHariSakit: String(att.sakit),
    bookHariIzin: String(att.izin),
    bookHariAlpha: String(att.alpha),
    total_kehadiran: String(att.hadir + att.izin + att.sakit + att.alpha),
    jumlah_asesmen: String(studentAssessments.length),
    status_rapor: report?.status === 'final' ? 'Final' : 'Draf',
    ringkasan_asesmen: buildAssessmentsSummaryText(studentAssessments),
    daftar_asesmen: buildAssessmentsLoopRows(studentAssessments),
  };
}

const ACHIEVEMENT_LABEL: Record<WorshipAchievement, string> = {
  BB: 'Perlu Bimbingan (BB)',
  MB: 'Mulai Mengikuti (MB)',
  BSH: 'Sesuai Harapan (BSH)',
  BSB: 'Lancar Mandiri (BSB)',
};

function buildWorshipMergeFields(params: {
  studentId: string;
  semester: string;
  worshipItems?: WorshipItem[];
  worshipRecords?: WorshipRecord[];
}) {
  const { studentId, semester, worshipItems = [], worshipRecords = [] } = params;
  const studentRecords = worshipRecords.filter(
    (r) => r.studentId === studentId && (!semester || !r.semester || r.semester === semester)
  );

  const itemMap = new Map(worshipItems.map((i) => [i.id, i]));
  const grouped = new Map<string, WorshipRecord[]>();
  for (const rec of studentRecords) {
    const list = grouped.get(rec.worshipItemId) ?? [];
    list.push(rec);
    grouped.set(rec.worshipItemId, list);
  }

  const orderedItems = [
    ...worshipItems,
    ...Array.from(grouped.keys())
      .filter((id) => !itemMap.has(id))
      .map(
        (id) =>
          ({
            id,
            ownerId: '',
            category: 'sholat',
            title: 'Kegiatan Ibadah',
            targetNote: '',
            sortOrder: 999,
            isActive: true,
            createdAt: '',
          }) satisfies WorshipItem
      ),
  ];

  const sholatLines: string[] = [];
  const doaLines: string[] = [];
  const hafalanLines: string[] = [];
  const sholatRows: Array<Record<string, string>> = [];
  const doaRows: Array<Record<string, string>> = [];
  const hafalanRows: Array<Record<string, string>> = [];
  const allRows: Array<Record<string, string>> = [];

  for (const item of orderedItems) {
    const recs = (grouped.get(item.id) ?? []).slice().sort((a, b) =>
      b.recordedDate.localeCompare(a.recordedDate)
    );
    if (recs.length === 0) continue;

    const latest = recs[0];
    const label = ACHIEVEMENT_LABEL[latest.achievement] || latest.achievement;
    const dateStr = formatIndonesianDate(latest.recordedDate);
    const notePart = latest.teacherNote?.trim() ? ` — Catatan: ${latest.teacherNote.trim()}` : '';
    const unitVerb = item.category === 'hafalan' ? 'setoran' : 'praktik';
    const line = `• ${item.title}: ${label} (${recs.length}x ${unitVerb}, terakhir ${dateStr})${notePart}`;

    const kategoriLabel =
      item.category === 'doa'
        ? 'Doa Harian'
        : item.category === 'hafalan'
          ? 'Hafalan'
          : 'Sholat';

    const rowObj = {
      no: String(allRows.length + 1).padStart(2, '0'),
      kategori: kategoriLabel,
      kegiatan: cleanVal(item.title),
      capaian: label,
      kode_capaian: latest.achievement,
      frekuensi: `${recs.length}x`,
      tanggal_terakhir: dateStr,
      catatan: cleanVal(latest.teacherNote),
    };
    allRows.push(rowObj);

    if (item.category === 'doa') {
      doaLines.push(line);
      doaRows.push({ ...rowObj, no: String(doaRows.length + 1).padStart(2, '0') });
    } else if (item.category === 'hafalan') {
      hafalanLines.push(line);
      hafalanRows.push({ ...rowObj, no: String(hafalanRows.length + 1).padStart(2, '0') });
    } else {
      sholatLines.push(line);
      sholatRows.push({ ...rowObj, no: String(sholatRows.length + 1).padStart(2, '0') });
    }
  }

  return {
    rekap_doa: doaLines.length > 0 ? doaLines.join('\n') : '-',
    rekap_hafalan: hafalanLines.length > 0 ? hafalanLines.join('\n') : '-',
    rekap_sholat: sholatLines.length > 0 ? sholatLines.join('\n') : '-',
    total_jurnal_ibadah:
      studentRecords.length > 0 ? `${studentRecords.length} catatan` : '-',
    daftar_doa: doaRows,
    daftar_hafalan: hafalanRows,
    daftar_sholat: sholatRows,
    daftar_ibadah: allRows,
  };
}

export function buildRaporMergeData(params: {
  profile: TeacherProfile;
  student: Student;
  attendance: AttendanceRecord[];
  assessments: AssessmentEntry[];
  report?: Partial<SemesterReport> | null;
  worshipItems?: WorshipItem[];
  worshipRecords?: WorshipRecord[];
}): Record<string, unknown> {
  const {
    profile,
    student,
    attendance,
    assessments,
    report,
    worshipItems = [],
    worshipRecords = [],
  } = params;
  const att = summarizeAttendance(student.id, attendance);
  const studentAssessments = assessments.filter((a) => a.studentId === student.id);
  const activeSemester = report?.semester || profile.activeSemester;
  const worshipFields = buildWorshipMergeFields({
    studentId: student.id,
    semester: activeSemester,
    worshipItems,
    worshipRecords,
  });

  const tinggiBadan = cleanVal(report?.heightCm?.trim() || student.heightCm);
  const ketTb = cleanVal(report?.heightNote);
  const beratBadan = cleanVal(report?.weightKg?.trim() || student.weightKg);
  const ketBb = cleanVal(report?.weightNote);
  const narasiAgama = cleanVal(report?.narrativeAgama);
  const narasiJatiDiri = cleanVal(report?.narrativeJatiDiri);
  const narasiSteam = cleanVal(report?.narrativeLiterasiSteam);
  const narasiP5 = cleanVal(report?.narrativeP5);
  const refleksiOrangTua = cleanVal(report?.reflectionParents);

  return {
    ...buildCommonSchoolData(profile),
    semester: cleanVal(activeSemester),
    bookSemester: cleanVal(activeSemester),
    tahun_ajaran: cleanVal(report?.academicYear || profile.academicYear),
    bookTahunAjaran: cleanVal(report?.academicYear || profile.academicYear),
    ...buildStudentBiodataFields(student),
    hadir: String(att.hadir),
    izin: String(att.izin),
    sakit: String(att.sakit),
    alpha: String(att.alpha),
    bookHariSakit: String(att.sakit),
    bookHariIzin: String(att.izin),
    bookHariAlpha: String(att.alpha),
    total_kehadiran: String(att.hadir + att.izin + att.sakit + att.alpha),
    tinggi_badan: tinggiBadan,
    keterangan_tb: ketTb,
    berat_badan: beratBadan,
    keterangan_bb: ketBb,
    bookTBCm: tinggiBadan,
    bookKetTB: ketTb,
    bookBBKg: beratBadan,
    bookKetBB: ketBb,
    narasi_agama: narasiAgama,
    narasi_jati_diri: narasiJatiDiri,
    narasi_literasi_steam: narasiSteam,
    narasi_p5: narasiP5,
    refleksi_orang_tua: refleksiOrangTua,
    bookNarasiNAPB: narasiAgama,
    bookNarasiJatidiri: narasiJatiDiri,
    bookNarasiSTEAM: narasiSteam,
    bookNarasiP5: narasiP5,
    bookNarasiRefleksi: refleksiOrangTua,
    status_rapor: report?.status === 'final' ? 'Final' : 'Draf',
    jumlah_asesmen: String(studentAssessments.length),
    ringkasan_asesmen: buildAssessmentsSummaryText(studentAssessments),
    daftar_asesmen: buildAssessmentsLoopRows(studentAssessments),
    ...worshipFields,
  };
}

export function buildModulMergeData(params: {
  profile: TeacherProfile;
  mod: Partial<LessonModule>;
}): Record<string, unknown> {
  const { profile, mod } = params;
  const objectives = Array.isArray(mod.learningObjectives)
    ? mod.learningObjectives.map((s) => s.trim()).filter(Boolean)
    : [];

  const dailyPlans = normalizeDailyPlans(mod.dailyPlans, {
    title: mod.title,
    subtopic: mod.subtopic,
    materials: mod.materials,
    sparkQuestions: mod.sparkQuestions,
    openingSteps: mod.openingSteps,
    coreUnderstand: mod.coreUnderstand,
    coreApply: mod.coreApply,
    coreReflect: mod.coreReflect,
    closingSteps: mod.closingSteps,
  });

  const perDayFields: Record<string, string> = {};
  const daftarHarian: Array<Record<string, string>> = [];
  const summaryLines: string[] = [];

  dailyPlans.forEach((plan, index) => {
    const focusLabel = getModuleDailyFocusLabel(plan.focusType);
    const titleText = cleanVal(plan.activityTitle);
    const detailLines = [
      plan.materials.trim() ? `• Alat & Bahan: ${plan.materials.trim()}` : '',
      plan.sparkQuestions.trim() ? `• Pertanyaan Pemantik: ${plan.sparkQuestions.trim()}` : '',
      plan.openingSteps.trim() ? `• Kegiatan Awal: ${plan.openingSteps.trim()}` : '',
      plan.coreUnderstand.trim() ? `• Inti — Memahami: ${plan.coreUnderstand.trim()}` : '',
      plan.coreApply.trim() ? `• Inti — Mengaplikasi: ${plan.coreApply.trim()}` : '',
      plan.coreReflect.trim() ? `• Inti — Merefleksi: ${plan.coreReflect.trim()}` : '',
      plan.closingSteps.trim() ? `• Kegiatan Penutup: ${plan.closingSteps.trim()}` : '',
      plan.homeHabitNote.trim() ? `• Pembiasaan Sekolah/Rumah: ${plan.homeHabitNote.trim()}` : '',
    ].filter(Boolean);

    const rincianText = detailLines.length > 0 ? detailLines.join('\n') : '-';
    const prefix = plan.dayKey;
    perDayFields[`${prefix}_fokus`] = focusLabel;
    perDayFields[`${prefix}_judul`] = titleText;
    perDayFields[`${prefix}_bahan`] = cleanVal(plan.materials);
    perDayFields[`${prefix}_pemantik`] = cleanVal(plan.sparkQuestions);
    perDayFields[`${prefix}_awal`] = cleanVal(plan.openingSteps);
    perDayFields[`${prefix}_memahami`] = cleanVal(plan.coreUnderstand);
    perDayFields[`${prefix}_mengaplikasi`] = cleanVal(plan.coreApply);
    perDayFields[`${prefix}_merefleksi`] = cleanVal(plan.coreReflect);
    perDayFields[`${prefix}_penutup`] = cleanVal(plan.closingSteps);
    perDayFields[`${prefix}_pembiasaan`] = cleanVal(plan.homeHabitNote);
    perDayFields[`${prefix}_rincian`] = rincianText;

    summaryLines.push(`${index + 1}. ${plan.dayLabel} [${focusLabel}]: ${titleText}`);
    daftarHarian.push({
      no: String(index + 1),
      hari: plan.dayLabel,
      fokus: focusLabel,
      judul_kegiatan: titleText,
      alat_bahan_harian: cleanVal(plan.materials),
      pemantik_harian: cleanVal(plan.sparkQuestions),
      kegiatan_awal_harian: cleanVal(plan.openingSteps),
      inti_memahami_harian: cleanVal(plan.coreUnderstand),
      inti_mengaplikasi_harian: cleanVal(plan.coreApply),
      inti_merefleksi_harian: cleanVal(plan.coreReflect),
      kegiatan_penutup_harian: cleanVal(plan.closingSteps),
      catatan_pembiasaan: cleanVal(plan.homeHabitNote),
      rincian: rincianText,
    });
  });

  const firstFilledDay =
    dailyPlans.find((d) => d.openingSteps.trim() || d.coreApply.trim() || d.activityTitle.trim()) ??
    dailyPlans[0];

  return {
    ...buildCommonSchoolData(profile),
    judul_modul: cleanVal(mod.title),
    subtopik: cleanVal(mod.subtopic),
    kelompok_usia: cleanVal(mod.ageGroup),
    pekan: cleanVal(mod.weekLabel),
    rentang_tanggal: cleanVal(mod.dateRange),
    model_pedagogis: cleanVal(mod.pedagogyModel),
    dimensi_dpl:
      Array.isArray(mod.dplDimensions) && mod.dplDimensions.length > 0
        ? mod.dplDimensions.join(', ')
        : '-',
    elemen_cp:
      Array.isArray(mod.cpElements) && mod.cpElements.length > 0
        ? mod.cpElements.join('; ')
        : '-',
    tujuan_pembelajaran:
      objectives.length > 0 ? objectives.map((o, i) => `${i + 1}. ${o}`).join('\n') : '-',
    daftar_tujuan: objectives.map((o, i) => ({ no: String(i + 1), tujuan: o })),
    alat_bahan: cleanVal(mod.materials || firstFilledDay?.materials),
    pertanyaan_pemantik: cleanVal(mod.sparkQuestions || firstFilledDay?.sparkQuestions),
    kegiatan_awal: cleanVal(mod.openingSteps || firstFilledDay?.openingSteps),
    inti_memahami: cleanVal(mod.coreUnderstand || firstFilledDay?.coreUnderstand),
    inti_mengaplikasi: cleanVal(mod.coreApply || firstFilledDay?.coreApply),
    inti_merefleksi: cleanVal(mod.coreReflect || firstFilledDay?.coreReflect),
    kegiatan_penutup: cleanVal(mod.closingSteps || firstFilledDay?.closingSteps),
    rencana_asesmen: cleanVal(mod.assessmentPlan),
    jadwal_5_hari: summaryLines.join('\n'),
    daftar_harian: daftarHarian,
    ...perDayFields,
  };
}

export async function createZipArchive(
  entries: Array<{ fileName: string; buffer: Buffer }>
): Promise<Buffer> {
  const zip = new JSZip();
  for (const item of entries) {
    zip.file(item.fileName, item.buffer);
  }
  return zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

export function buildExportFileName(prefix: string, name: string, ext = 'docx'): string {
  return `${prefix}_${sanitizeFileSlug(name)}.${ext}`;
}

export async function buildTemplatePreviewBuffer(
  type: DocxTemplateType,
  mode: 'sample' | 'raw',
  profileOverride?: Partial<TeacherProfile> | null,
  imageBuffers?: Record<string, DocxImageAsset | DocxImageAsset[]>
): Promise<{ buffer: Buffer; fileName: string; source: 'default' | 'custom' }> {
  const active = await getActiveTemplateBuffer(type);

  if (mode === 'raw') {
    return active;
  }

  const seed = createSeedWorkspace('preview-sample', 'guru@paud.sch.id');
  const sampleProfile: TeacherProfile = {
    ...seed.profile,
    ...(profileOverride?.schoolName ? { schoolName: profileOverride.schoolName } : {}),
    ...(profileOverride?.npsn ? { npsn: profileOverride.npsn } : {}),
    ...(profileOverride?.teacherName ? { teacherName: profileOverride.teacherName } : {}),
    ...(profileOverride?.headmasterName ? { headmasterName: profileOverride.headmasterName } : {}),
    ...(profileOverride?.classGroup ? { classGroup: profileOverride.classGroup } : {}),
    ...(profileOverride?.activeSemester ? { activeSemester: profileOverride.activeSemester } : {}),
    ...(profileOverride?.academicYear ? { academicYear: profileOverride.academicYear } : {}),
    ...(profileOverride?.schoolAddress ? { schoolAddress: profileOverride.schoolAddress } : {}),
    ...(profileOverride?.schoolAddressLine2 ? { schoolAddressLine2: profileOverride.schoolAddressLine2 } : {}),
    ...(profileOverride?.reportPlace ? { reportPlace: profileOverride.reportPlace } : {}),
    ...(profileOverride?.teacherNip ? { teacherNip: profileOverride.teacherNip } : {}),
    ...(profileOverride?.headmasterNip ? { headmasterNip: profileOverride.headmasterNip } : {}),
    ...(profileOverride?.headmasterNip2 ? { headmasterNip2: profileOverride.headmasterNip2 } : {}),
  };

  let mergeData: Record<string, unknown>;
  if (type === 'rapor' || type === 'rapor_pm') {
    mergeData = buildRaporMergeData({
      profile: sampleProfile,
      student: seed.students[0],
      attendance: seed.attendance,
      assessments: seed.assessments,
      report: seed.reports[0],
      worshipItems: seed.worshipItems,
      worshipRecords: seed.worshipRecords,
    });
  } else if (type === 'modul') {
    mergeData = buildModulMergeData({
      profile: sampleProfile,
      mod: seed.modules[0],
    });
  } else {
    mergeData = buildBiodataMergeData({
      profile: sampleProfile,
      student: seed.students[0],
      attendance: seed.attendance,
      assessments: seed.assessments,
      reports: seed.reports,
      indexNumber: 0,
    });
  }

  try {
    const rendered = renderDocxBuffer(active.buffer, mergeData, imageBuffers);
    return {
      buffer: rendered,
      fileName: buildExportFileName(`contoh_${type}`, sampleProfile.schoolName || type, 'docx'),
      source: active.source,
    };
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Kesalahan format placeholder DOCX';
    throw new Error(
      `Template ${TEMPLATE_META[type].label} memiliki tag placeholder yang belum valid untuk Mail Merge: ${detail}`
    );
  }
}

export async function buildRosterDocxBuffer(params: {
  profile: TeacherProfile;
  students: Student[];
  rombelLabel: string;
}): Promise<Buffer> {
  const { profile, students, rombelLabel } = params;
  const boys = students.filter((s) => s.gender === 'L').length;
  const girls = students.filter((s) => s.gender === 'P').length;
  const printedDate = formatIndonesianDate(new Date().toISOString());

  const makeHeaderCell = (text: string, widthPct: number, align: (typeof AlignmentType)[keyof typeof AlignmentType] = AlignmentType.LEFT) =>
    new TableCell({
      width: { size: widthPct, type: WidthType.PERCENTAGE },
      shading: { fill: 'EAF2EF' },
      verticalAlign: VerticalAlign.CENTER,
      margins: { top: 80, bottom: 80, left: 90, right: 90 },
      children: [
        new Paragraph({
          alignment: align,
          children: [
            new TextRun({ text, bold: true, size: 18, font: 'Calibri', color: '1F2421' }),
          ],
        }),
      ],
    });

  const makeBodyCell = (
    text: string,
    widthPct: number,
    options?: {
      align?: (typeof AlignmentType)[keyof typeof AlignmentType];
      bold?: boolean;
      shading?: string;
    }
  ) =>
    new TableCell({
      width: { size: widthPct, type: WidthType.PERCENTAGE },
      shading: options?.shading ? { fill: options.shading } : undefined,
      verticalAlign: VerticalAlign.CENTER,
      margins: { top: 65, bottom: 65, left: 90, right: 90 },
      children: [
        new Paragraph({
          alignment: options?.align ?? AlignmentType.LEFT,
          spacing: { before: 0, after: 0, line: 230 },
          children: [
            new TextRun({
              text: text || '-',
              bold: options?.bold,
              size: 18,
              font: 'Calibri',
              color: '1F2421',
            }),
          ],
        }),
      ],
    });

  const tableRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: [
        makeHeaderCell('No', 5, AlignmentType.CENTER),
        makeHeaderCell('Nama Lengkap & Panggilan', 21),
        makeHeaderCell('L/P', 5, AlignmentType.CENTER),
        makeHeaderCell('NIPD / NIK', 15),
        makeHeaderCell('Rombel / Usia', 12, AlignmentType.CENTER),
        makeHeaderCell('Tempat, Tanggal Lahir', 16),
        makeHeaderCell('Orang Tua / No. HP', 15),
        makeHeaderCell('Alamat', 11),
      ],
    }),
    ...(students.length > 0
      ? students.map((s, idx) => {
          const zebra = idx % 2 === 1 ? 'FAF8F4' : undefined;
          const ttl = [cleanVal(s.birthPlace), formatIndonesianDate(s.birthDate)]
            .filter((v) => v && v !== '-')
            .join(', ');
          const parentInfo = [
            cleanVal(s.parentName || s.fatherName || s.motherName),
            s.parentPhone?.trim() ? s.parentPhone.trim() : '',
          ]
            .filter((v) => v && v !== '-')
            .join(' · ');
          const idsInfo = [
            s.nipd?.trim() ? `NIPD: ${s.nipd.trim()}` : '',
            s.nik?.trim() ? `NIK: ${s.nik.trim()}` : '',
          ]
            .filter(Boolean)
            .join('\n');

          return new TableRow({
            cantSplit: true,
            children: [
              makeBodyCell(String(idx + 1).padStart(2, '0'), 5, {
                align: AlignmentType.CENTER,
                shading: zebra,
              }),
              makeBodyCell(
                s.nickname?.trim() ? `${s.fullName} (${s.nickname})` : s.fullName,
                21,
                { bold: true, shading: zebra }
              ),
              makeBodyCell(s.gender, 5, { align: AlignmentType.CENTER, shading: zebra }),
              makeBodyCell(idsInfo || '-', 15, { shading: zebra }),
              makeBodyCell(cleanVal(s.ageGroup), 12, {
                align: AlignmentType.CENTER,
                shading: zebra,
              }),
              makeBodyCell(ttl || '-', 16, { shading: zebra }),
              makeBodyCell(parentInfo || '-', 15, { shading: zebra }),
              makeBodyCell(cleanVal(s.parentAddress), 11, { shading: zebra }),
            ],
          });
        })
      : [
          new TableRow({
            children: [
              new TableCell({
                columnSpan: 8,
                margins: { top: 120, bottom: 120, left: 100, right: 100 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                      new TextRun({
                        text: 'Belum ada data anak didik pada filter rombel yang dipilih.',
                        italics: true,
                        size: 19,
                        font: 'Calibri',
                        color: '5C645E',
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ]),
  ];

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: 16838, height: 11906 }, // A4 Landscape
            margin: { top: 900, right: 900, bottom: 900, left: 900 },
          },
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 30 },
            children: [
              new TextRun({
                text: cleanVal(profile.schoolName).toUpperCase(),
                bold: true,
                size: 26,
                font: 'Calibri',
                color: '1F2421',
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 30 },
            children: [
              new TextRun({
                text: 'DAFTAR NAMA ANAK DIDIK',
                bold: true,
                size: 23,
                font: 'Calibri',
                color: '2F6F5E',
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 180 },
            children: [
              new TextRun({
                text: `NPSN ${cleanVal(profile.npsn)} · Rombel: ${rombelLabel} · ${cleanVal(profile.academicYear)} · Total: ${students.length} Anak (L: ${boys}, P: ${girls})`,
                size: 19,
                font: 'Calibri',
                color: '5C645E',
              }),
            ],
          }),
          new Table({
            alignment: AlignmentType.CENTER,
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: TABLE_BORDERS,
            rows: tableRows,
          }),
          new Paragraph({ spacing: { after: 200 }, children: [] }),
          new Table({
            alignment: AlignmentType.CENTER,
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: NO_BORDERS,
            rows: [
              new TableRow({
                children: [
                  makeCell(
                    `Mengetahui,\nKepala Satuan PAUD\n\n\n\n${cleanVal(profile.headmasterName)}`,
                    { widthPct: 50, align: AlignmentType.CENTER, vAlign: VerticalAlign.TOP }
                  ),
                  makeCell(
                    `${cleanVal(profile.reportPlace)}, ${printedDate}\nGuru Kelas ${cleanVal(profile.classGroup)}\n\n\n\n${cleanVal(profile.teacherName)}`,
                    { widthPct: 50, align: AlignmentType.CENTER, vAlign: VerticalAlign.TOP }
                  ),
                ],
              }),
            ],
          }),
        ],
      },
    ],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}

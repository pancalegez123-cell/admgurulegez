import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Building2,
  CheckCircle2,
  Database,
  FileText,
  Info,
  Upload,
} from 'lucide-react';
import type { IntegrationStatus, MediaFileRecord, TeacherProfile } from '../types/paud';
import { api } from '../lib/api';
import { ConnectionSettingsPanel } from './ConnectionSettingsPanel';
import { DocxTemplatesPanel } from './DocxTemplatesPanel';
import { MediaThumbnail } from './MediaThumbnail';

interface ProfileViewProps {
  profile: TeacherProfile;
  status: IntegrationStatus;
  files?: MediaFileRecord[];
  onProfileSaved: (profile: TeacherProfile) => void;
  onFileUploaded?: (file: MediaFileRecord) => void;
  onStatusRefresh: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

type SettingsSectionId = 'identity' | 'templates' | 'connections';

const SETTINGS_NAV: Array<{
  id: SettingsSectionId;
  label: string;
  subtitle: string;
  icon: typeof Building2;
}> = [
  {
    id: 'identity',
    label: 'Identitas Satuan PAUD',
    subtitle: 'Profil sekolah, guru, kepala, logo & kop surat',
    icon: Building2,
  },
  {
    id: 'templates',
    label: 'Template & Pratinjau DOCX',
    subtitle: 'Rapor Merdeka, Pembelajaran Mendalam, Modul & Biodata',
    icon: FileText,
  },
  {
    id: 'connections',
    label: 'Koneksi Server & Telegram',
    subtitle: 'Database Supabase, API ID/Hash & channel privat',
    icon: Database,
  },
];

export function ProfileView({
  profile,
  status,
  files = [],
  onProfileSaved,
  onFileUploaded,
  onStatusRefresh,
  onNotify,
}: ProfileViewProps) {
  const [activeTab, setActiveTab] = useState<SettingsSectionId>('identity');

  const [teacherName, setTeacherName] = useState(profile.teacherName);
  const [schoolName, setSchoolName] = useState(profile.schoolName);
  const [npsn, setNpsn] = useState(profile.npsn);
  const [headmasterName, setHeadmasterName] = useState(profile.headmasterName);
  const [classGroup, setClassGroup] = useState(profile.classGroup);
  const [activeSemester, setActiveSemester] = useState(profile.activeSemester);
  const [academicYear, setAcademicYear] = useState(profile.academicYear);
  const [schoolAddress, setSchoolAddress] = useState(profile.schoolAddress || '');
  const [schoolAddressLine2, setSchoolAddressLine2] = useState(profile.schoolAddressLine2 || '');
  const [reportPlace, setReportPlace] = useState(profile.reportPlace || '');
  const [teacherNip, setTeacherNip] = useState(profile.teacherNip || '');
  const [headmasterNip, setHeadmasterNip] = useState(profile.headmasterNip || '');
  const [headmasterNip2, setHeadmasterNip2] = useState(profile.headmasterNip2 || '');
  const [logoFileId, setLogoFileId] = useState(profile.logoFileId || '');
  const [letterheadFileId, setLetterheadFileId] = useState(profile.letterheadFileId || '');
  const [uploadingAsset, setUploadingAsset] = useState<'logo' | 'kop' | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTeacherName(profile.teacherName);
    setSchoolName(profile.schoolName);
    setNpsn(profile.npsn);
    setHeadmasterName(profile.headmasterName);
    setClassGroup(profile.classGroup);
    setActiveSemester(profile.activeSemester);
    setAcademicYear(profile.academicYear);
    setSchoolAddress(profile.schoolAddress || '');
    setSchoolAddressLine2(profile.schoolAddressLine2 || '');
    setReportPlace(profile.reportPlace || '');
    setTeacherNip(profile.teacherNip || '');
    setHeadmasterNip(profile.headmasterNip || '');
    setHeadmasterNip2(profile.headmasterNip2 || '');
    setLogoFileId(profile.logoFileId || '');
    setLetterheadFileId(profile.letterheadFileId || '');
  }, [profile]);

  const imageFiles = useMemo(
    () =>
      files.filter((f) => {
        const m = (f.mimeType || '').toLowerCase();
        const n = (f.fileName || '').toLowerCase();
        return (
          m.includes('png') ||
          m.includes('jpeg') ||
          m.includes('jpg') ||
          n.endsWith('.png') ||
          n.endsWith('.jpg') ||
          n.endsWith('.jpeg')
        );
      }),
    [files]
  );

  const selectedLogoFile = useMemo(
    () => imageFiles.find((f) => f.id === logoFileId) ?? null,
    [imageFiles, logoFileId]
  );
  const selectedKopFile = useMemo(
    () => imageFiles.find((f) => f.id === letterheadFileId) ?? null,
    [imageFiles, letterheadFileId]
  );

  const handleUploadSchoolImage = async (target: 'logo' | 'kop', file: File | undefined) => {
    if (!file) return;
    setUploadingAsset(target);
    try {
      const uploaded = await api.uploadMultipartFile({
        file,
        category: 'dokumen_pembelajaran',
        caption:
          target === 'logo'
            ? `Logo ${schoolName || 'Satuan PAUD'}`
            : `Kop Surat ${schoolName || 'Satuan PAUD'}`,
      });
      onFileUploaded?.(uploaded);
      if (target === 'logo') {
        setLogoFileId(uploaded.id);
      } else {
        setLetterheadFileId(uploaded.id);
      }
      onNotify(
        uploaded.storageProvider === 'telegram'
          ? `${target === 'logo' ? 'Logo sekolah' : 'Gambar kop surat'} langsung terkirim ke channel Telegram "${uploaded.telegramChannelLabel || 'Arsip'}". Klik Simpan Profil Satuan untuk mengaktifkan.`
          : `${target === 'logo' ? 'Logo sekolah' : 'Gambar kop surat'} disimpan di antrean lokal (otomatis dikirim saat Telegram terhubung). Klik Simpan Profil Satuan untuk mengaktifkan.`
      );
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal mengunggah gambar.', true);
    } finally {
      setUploadingAsset(null);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await api.updateProfile({
        teacherName: teacherName.trim(),
        schoolName: schoolName.trim(),
        npsn: npsn.trim(),
        headmasterName: headmasterName.trim(),
        classGroup: classGroup.trim(),
        activeSemester,
        academicYear: academicYear.trim(),
        schoolAddress: schoolAddress.trim(),
        schoolAddressLine2: schoolAddressLine2.trim(),
        reportPlace: reportPlace.trim(),
        teacherNip: teacherNip.trim(),
        headmasterNip: headmasterNip.trim(),
        headmasterNip2: headmasterNip2.trim(),
        logoFileId: logoFileId || null,
        letterheadFileId: letterheadFileId || null,
      });
      onProfileSaved(updated);
      onNotify('Profil satuan PAUD & semester aktif diperbarui.');
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal memperbarui profil.', true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      {/* Left Navigation Rail (Desktop) / Compact Tabs (Mobile) */}
      <aside className="w-full shrink-0 lg:sticky lg:top-4 lg:w-64">
        <nav
          aria-label="Navigasi Pengaturan"
          className="grid grid-cols-1 gap-1.5 rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-2 sm:grid-cols-3 lg:grid-cols-1 dark:border-[#2C342F] dark:bg-[#181D1A]"
        >
          {SETTINGS_NAV.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors ${
                  active
                    ? 'bg-[#2F6F5E]/10 text-[#1F2421] dark:bg-[#57B89E]/15 dark:text-[#EDF1EE]'
                    : 'text-[#5C645E] hover:bg-[#FAF8F4] hover:text-[#1F2421] dark:text-[#A3AFA8] dark:hover:bg-[#202622] dark:hover:text-[#EDF1EE]'
                }`}
              >
                <Icon
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    active ? 'text-[#2F6F5E] dark:text-[#57B89E]' : 'text-[#5C645E] dark:text-[#A3AFA8]'
                  }`}
                />
                <div className="min-w-0">
                  <p className={`text-xs font-semibold ${active ? 'text-[#2F6F5E] dark:text-[#57B89E]' : ''}`}>
                    {item.label}
                  </p>
                  <p className="mt-0.5 hidden text-[11px] leading-snug text-[#5C645E] lg:block dark:text-[#A3AFA8]">
                    {item.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </nav>

        <div className="mt-4 hidden rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-4 text-xs lg:block dark:border-[#2C342F] dark:bg-[#181D1A]">
          <p className="font-semibold text-[#1F2421] dark:text-[#EDF1EE]">Ringkasan Kesiapan</p>
          <dl className="mt-2.5 space-y-2 border-t border-[#E4DFD5] pt-2.5 dark:border-[#2C342F]">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#5C645E] dark:text-[#A3AFA8]">Database</dt>
              <dd
                className={`font-medium ${
                  status.supabaseConfigured
                    ? 'text-[#2F6F5E] dark:text-[#57B89E]'
                    : 'text-[#C97A2B] dark:text-[#E89D4F]'
                }`}
              >
                {status.supabaseConfigured ? 'Supabase' : 'Preview Lokal'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#5C645E] dark:text-[#A3AFA8]">Telegram</dt>
              <dd
                className={`font-medium tabular-nums ${
                  status.telegramConfigured
                    ? 'text-[#2F6F5E] dark:text-[#57B89E]'
                    : 'text-[#C97A2B] dark:text-[#E89D4F]'
                }`}
              >
                {status.telegramConfigured
                  ? `${status.telegramChannels?.length || 0} channel`
                  : 'Belum aktif'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#5C645E] dark:text-[#A3AFA8]">Asisten AI</dt>
              <dd
                className={`font-medium ${
                  status.geminiConfigured
                    ? 'text-[#2F6F5E] dark:text-[#57B89E]'
                    : 'text-[#C97A2B] dark:text-[#E89D4F]'
                }`}
              >
                {status.geminiConfigured ? 'Siap' : 'Perlu Kunci'}
              </dd>
            </div>
          </dl>
        </div>
      </aside>

      {/* Main Settings Content */}
      <div className="min-w-0 flex-1">
        {activeTab === 'connections' ? (
          <ConnectionSettingsPanel onStatusRefresh={onStatusRefresh} onNotify={onNotify} />
        ) : activeTab === 'templates' ? (
          <DocxTemplatesPanel onNotify={onNotify} />
        ) : (
          <div className="grid gap-6 xl:grid-cols-12">
            <section className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-6 xl:col-span-8 dark:border-[#2C342F] dark:bg-[#181D1A]">
              <h2 className="font-display text-xl font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                Identitas Guru &amp; Satuan PAUD
              </h2>
              <p className="mt-1 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                Informasi ini otomatis dicetak pada sampul, kop surat, biodata, modul ajar, dan
                kolom tanda tangan Rapor DOCX.
              </p>

              <form onSubmit={handleSubmit} className="mt-5 space-y-5">
                <div className="space-y-4">
                  <p className="text-xs font-semibold text-[#2F6F5E] dark:text-[#57B89E]">
                    Profil Satuan &amp; Alamat
                  </p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        Nama Satuan PAUD
                      </label>
                      <input
                        type="text"
                        value={schoolName}
                        onChange={(e) => setSchoolName(e.target.value)}
                        required
                        className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">NPSN</label>
                      <input
                        type="text"
                        value={npsn}
                        onChange={(e) => setNpsn(e.target.value)}
                        className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-sm tabular-nums text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        Alamat Sekolah (Baris 1)
                      </label>
                      <input
                        type="text"
                        value={schoolAddress}
                        onChange={(e) => setSchoolAddress(e.target.value)}
                        placeholder="Jl. Melati No. 12, Desa/Kelurahan..."
                        className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        Alamat Sekolah (Baris 2 / Kab &amp; Kode Pos)
                      </label>
                      <input
                        type="text"
                        value={schoolAddressLine2}
                        onChange={(e) => setSchoolAddressLine2(e.target.value)}
                        placeholder="Kec. Banjarsari, Kota Surakarta 57131"
                        className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-4 border-t border-[#E4DFD5] pt-5 dark:border-[#2C342F]">
                  <p className="text-xs font-semibold text-[#2F6F5E] dark:text-[#57B89E]">
                    Pendidik &amp; Kepala Satuan
                  </p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        Nama Guru Kelas / Wali Kelas
                      </label>
                      <input
                        type="text"
                        value={teacherName}
                        onChange={(e) => setTeacherName(e.target.value)}
                        required
                        className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        NIP / NUPTK Guru Kelas
                      </label>
                      <input
                        type="text"
                        value={teacherNip}
                        onChange={(e) => setTeacherNip(e.target.value)}
                        placeholder="NIP. 1988..."
                        className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-sm tabular-nums text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        Nama Kepala Satuan PAUD
                      </label>
                      <input
                        type="text"
                        value={headmasterName}
                        onChange={(e) => setHeadmasterName(e.target.value)}
                        className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        NIP Kepala PAUD
                      </label>
                      <input
                        type="text"
                        value={headmasterNip}
                        onChange={(e) => setHeadmasterNip(e.target.value)}
                        placeholder="NIP. 1979..."
                        className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-sm tabular-nums text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        NIP 2 / NUPTK Kepala
                      </label>
                      <input
                        type="text"
                        value={headmasterNip2}
                        onChange={(e) => setHeadmasterNip2(e.target.value)}
                        placeholder="NUPTK / NIY..."
                        className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-sm tabular-nums text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-4 border-t border-[#E4DFD5] pt-5 dark:border-[#2C342F]">
                  <p className="text-xs font-semibold text-[#2F6F5E] dark:text-[#57B89E]">
                    Periode Akademik &amp; Penerbitan Rapor
                  </p>
                  <div className="grid gap-4 sm:grid-cols-4">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        Kelompok / Kelas
                      </label>
                      <input
                        type="text"
                        value={classGroup}
                        onChange={(e) => setClassGroup(e.target.value)}
                        className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        Semester Aktif
                      </label>
                      <select
                        value={activeSemester}
                        onChange={(e) => setActiveSemester(e.target.value)}
                        className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                      >
                        <option value="Semester 1 (Ganjil)">Semester 1 (Ganjil)</option>
                        <option value="Semester 2 (Genap)">Semester 2 (Genap)</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        Tahun Ajaran
                      </label>
                      <input
                        type="text"
                        value={academicYear}
                        onChange={(e) => setAcademicYear(e.target.value)}
                        className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-sm tabular-nums text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        Kota Terbit Rapor
                      </label>
                      <input
                        type="text"
                        value={reportPlace}
                        onChange={(e) => setReportPlace(e.target.value)}
                        placeholder="Surakarta"
                        className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-4 border-t border-[#E4DFD5] pt-5 dark:border-[#2C342F]">
                  <p className="text-xs font-semibold text-[#2F6F5E] dark:text-[#57B89E]">
                    Logo Sekolah &amp; Gambar Kop Surat untuk Dokumen DOCX (PNG/JPG)
                  </p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <label className="block text-xs font-medium text-[#5C645E] dark:text-[#A3AFA8]">
                        Logo Satuan PAUD (<code className="font-mono">{'{{logo_sekolah}}'}</code>)
                      </label>
                      <div className="flex items-center gap-2">
                        <select
                          value={logoFileId}
                          onChange={(e) => setLogoFileId(e.target.value)}
                          className="min-w-0 flex-1 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                        >
                          <option value="">-- Belum dipilih --</option>
                          {imageFiles.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.fileName}
                            </option>
                          ))}
                        </select>
                        <label className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-2.5 py-2 text-xs font-medium text-[#1F2421] whitespace-nowrap hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]">
                          <Upload className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
                          <span>{uploadingAsset === 'logo' ? 'Unggah...' : 'Unggah'}</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg"
                            className="hidden"
                            disabled={uploadingAsset !== null}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.currentTarget.value = '';
                              handleUploadSchoolImage('logo', f);
                            }}
                          />
                        </label>
                      </div>
                      {selectedLogoFile && (
                        <div className="flex items-center gap-3 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] p-2 dark:border-[#2C342F] dark:bg-[#202622]">
                          <MediaThumbnail file={selectedLogoFile} className="h-12 w-12 shrink-0" />
                          <div className="min-w-0 text-[11px]">
                            <p className="truncate font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                              {selectedLogoFile.fileName}
                            </p>
                            <p className="text-[#5C645E] dark:text-[#A3AFA8]">Aktif pada sampul dokumen</p>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-medium text-[#5C645E] dark:text-[#A3AFA8]">
                        Gambar Kop Surat (<code className="font-mono">{'{{kop_surat}}'}</code>)
                      </label>
                      <div className="flex items-center gap-2">
                        <select
                          value={letterheadFileId}
                          onChange={(e) => setLetterheadFileId(e.target.value)}
                          className="min-w-0 flex-1 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                        >
                          <option value="">-- Belum dipilih --</option>
                          {imageFiles.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.fileName}
                            </option>
                          ))}
                        </select>
                        <label className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-2.5 py-2 text-xs font-medium text-[#1F2421] whitespace-nowrap hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]">
                          <Upload className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
                          <span>{uploadingAsset === 'kop' ? 'Unggah...' : 'Unggah'}</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg"
                            className="hidden"
                            disabled={uploadingAsset !== null}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.currentTarget.value = '';
                              handleUploadSchoolImage('kop', f);
                            }}
                          />
                        </label>
                      </div>
                      {selectedKopFile && (
                        <div className="space-y-1.5 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] p-2 dark:border-[#2C342F] dark:bg-[#202622]">
                          <MediaThumbnail file={selectedKopFile} className="h-12 w-full" />
                          <p className="truncate text-[11px] text-[#5C645E] dark:text-[#A3AFA8]">
                            {selectedKopFile.fileName}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex justify-end border-t border-[#E4DFD5] pt-4 dark:border-[#2C342F]">
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-lg bg-[#2F6F5E] px-5 py-2 text-sm font-medium text-white whitespace-nowrap hover:bg-[#25594B] disabled:opacity-60"
                  >
                    {saving ? 'Menyimpan...' : 'Simpan Profil Satuan'}
                  </button>
                </div>
              </form>
            </section>

            <section className="space-y-4 rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-6 xl:col-span-4 dark:border-[#2C342F] dark:bg-[#181D1A]">
              <h3 className="font-display text-lg font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                Status Integrasi Sistem
              </h3>
              <p className="text-xs leading-relaxed text-[#5C645E] dark:text-[#A3AFA8]">
                Kelola koneksi database, penyimpanan Telegram, dan template cetak Word dari panel
                navigasi di sebelah kiri.
              </p>

              <div className="divide-y divide-[#E4DFD5] border-t border-[#E4DFD5] text-xs dark:divide-[#2C342F] dark:border-[#2C342F]">
                <div className="flex items-start justify-between gap-3 py-3">
                  <div className="space-y-1">
                    <p className="font-semibold text-[#1F2421] dark:text-[#EDF1EE]">Database &amp; Auth Supabase</p>
                    <p className="text-[#5C645E] dark:text-[#A3AFA8]">
                      Penyimpanan data anak, modul, asesmen, dan rapor per akun guru.
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 font-medium whitespace-nowrap">
                    {status.supabaseConfigured ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
                        <span className="text-[#2F6F5E] dark:text-[#57B89E]">Terhubung</span>
                      </>
                    ) : (
                      <>
                        <Info className="h-3.5 w-3.5 text-[#C97A2B] dark:text-[#E89D4F]" />
                        <span className="text-[#C97A2B] dark:text-[#E89D4F]">Lokal</span>
                      </>
                    )}
                  </span>
                </div>

                <div className="flex items-start justify-between gap-3 py-3">
                  <div className="space-y-1">
                    <p className="font-semibold text-[#1F2421] dark:text-[#EDF1EE]">Channel Privat Telegram</p>
                    <p className="text-[#5C645E] tabular-nums dark:text-[#A3AFA8]">
                      {status.telegramChannels && status.telegramChannels.length > 0
                        ? `${status.telegramChannels.length} channel privat terdaftar`
                        : 'Belum ada channel privat yang dihubungkan'}
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 font-medium whitespace-nowrap">
                    {status.telegramConfigured ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
                        <span className="text-[#2F6F5E] dark:text-[#57B89E]">Terhubung</span>
                      </>
                    ) : (
                      <>
                        <Info className="h-3.5 w-3.5 text-[#C97A2B] dark:text-[#E89D4F]" />
                        <span className="text-[#C97A2B] dark:text-[#E89D4F]">Lokal</span>
                      </>
                    )}
                  </span>
                </div>

                <div className="flex items-start justify-between gap-3 py-3">
                  <div>
                    <p className="font-semibold text-[#1F2421] dark:text-[#EDF1EE]">Asisten AI Modul &amp; Rapor</p>
                    <p className="mt-0.5 text-[#5C645E] dark:text-[#A3AFA8]">
                      Dikelola oleh kunci server <code className="font-mono">GEMINI_API_KEY</code>.
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 font-medium whitespace-nowrap">
                    {status.geminiConfigured ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
                        <span className="text-[#2F6F5E] dark:text-[#57B89E]">Siap</span>
                      </>
                    ) : (
                      <>
                        <Info className="h-3.5 w-3.5 text-[#C97A2B] dark:text-[#E89D4F]" />
                        <span className="text-[#C97A2B] dark:text-[#E89D4F]">Perlu Kunci</span>
                      </>
                    )}
                  </span>
                </div>
              </div>

              <div className="space-y-2 border-t border-[#E4DFD5] pt-4 dark:border-[#2C342F]">
                <button
                  type="button"
                  onClick={() => setActiveTab('templates')}
                  className="w-full rounded-lg bg-[#2F6F5E] px-4 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-[#25594B]"
                >
                  Kelola Template &amp; Pratinjau Rapor DOCX
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('connections')}
                  className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-4 py-2 text-xs font-medium text-[#1F2421] whitespace-nowrap hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
                >
                  Buka Pengaturan Supabase &amp; Telegram
                </button>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

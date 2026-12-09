import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import * as XLSX from 'xlsx';
import {
  Archive,
  CheckCircle2,
  Download,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Filter,
  Loader2,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  Upload,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import type { MediaFileRecord, Student, TeacherProfile } from '../types/paud';
import { api, triggerBlobDownload } from '../lib/api';
import { DocxPreviewSheet } from './DocxPreviewSheet';

interface StudentRosterViewProps {
  profile: TeacherProfile;
  students: Student[];
  files?: MediaFileRecord[];
  onStudentSaved: (student: Student) => void;
  onStudentDeleted: (id: string) => void;
  onStudentsImported: (students: Student[]) => void;
  onStudentsBatchStatus?: (studentIds: string[], isActive: boolean) => void;
  onStudentsBatchDeleted?: (studentIds: string[]) => void;
  onFileArchived?: (file: MediaFileRecord) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

type ImportAction = 'create' | 'update' | 'skip';

interface ParsedImportRow {
  rowKey: string;
  sourceLine: number;
  fullName: string;
  nickname: string;
  gender: 'L' | 'P';
  nipd: string;
  nik: string;
  birthPlace: string;
  birthDate: string;
  ageGroup: string;
  hasExplicitAgeGroup: boolean;
  religion: string;
  citizenship: string;
  childOrder: string;
  totalSiblings: string;
  siblingsBiological: string;
  siblingsStep: string;
  siblingsAdopted: string;
  homeLanguage: string;
  weightKg: string;
  heightCm: string;
  bloodType: string;
  pastIllnesses: string;
  livingArrangement: string;
  distanceToSchool: string;
  parentName: string;
  fatherName: string;
  fatherEducation: string;
  fatherJob: string;
  motherName: string;
  motherEducation: string;
  motherJob: string;
  parentPhone: string;
  guardianName: string;
  guardianRelation: string;
  guardianEducation: string;
  guardianJob: string;
  parentAddress: string;
  parentDistrict: string;
  parentCity: string;
  parentProvince: string;
  parentPostalCode: string;
  specialNotes: string;
  matchedStudent: Student | null;
  matchReason: string;
  action: ImportAction;
}

const INDONESIAN_MONTHS: Record<string, string> = {
  januari: '01',
  jan: '01',
  februari: '02',
  feb: '02',
  pebruari: '02',
  maret: '03',
  mar: '03',
  april: '04',
  apr: '04',
  mei: '05',
  juni: '06',
  jun: '06',
  juli: '07',
  jul: '07',
  agustus: '08',
  agu: '08',
  agt: '08',
  september: '09',
  sep: '09',
  sept: '09',
  oktober: '10',
  okt: '10',
  november: '11',
  nov: '11',
  nopember: '11',
  desember: '12',
  des: '12',
};

const STANDARD_AGE_GROUPS = ['2-3 Tahun', '3-4 Tahun', '4-5 Tahun', '5-6 Tahun'];

function cleanCell(val: unknown): string {
  if (val == null) return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(val).replace(/\s+/g, ' ').trim();
}

function normalizeDateInput(val: unknown): string {
  if (typeof val === 'number' && Number.isFinite(val) && val > 10000 && val < 90000) {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(
        parsed.d
      ).padStart(2, '0')}`;
    }
  }
  const str = cleanCell(val);
  if (!str) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;

  const dmyMatch = str.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0');
    const month = dmyMatch[2].padStart(2, '0');
    const yearRaw = dmyMatch[3];
    const year = yearRaw.length === 2 ? `20${yearRaw}` : yearRaw;
    if (Number(month) >= 1 && Number(month) <= 12 && Number(day) >= 1 && Number(day) <= 31) {
      return `${year}-${month}-${day}`;
    }
  }

  const indoMatch = str.toLowerCase().match(/^(\d{1,2})\s+([a-z]+)\s+(\d{4})$/);
  if (indoMatch) {
    const month = INDONESIAN_MONTHS[indoMatch[2]];
    if (month) {
      return `${indoMatch[3]}-${month}-${indoMatch[1].padStart(2, '0')}`;
    }
  }

  return str;
}

function normalizeGender(val: string): 'L' | 'P' {
  const lower = val.trim().toLowerCase();
  if (
    lower === 'p' ||
    lower === 'pr' ||
    lower === 'w' ||
    lower.startsWith('perempuan') ||
    lower.startsWith('wanita') ||
    lower.startsWith('female')
  ) {
    return 'P';
  }
  return 'L';
}

function normalizeHeaderKey(header: string): string {
  return header
    .toLowerCase()
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function mapColumnField(normalizedHeader: string): string | null {
  if (!normalizedHeader) return null;
  if (
    normalizedHeader === 'no' ||
    normalizedHeader === 'nomor' ||
    normalizedHeader === 'urut' ||
    normalizedHeader === 'status'
  ) {
    return 'ignore';
  }
  if (
    normalizedHeader.includes('nama lengkap') ||
    normalizedHeader === 'nama anak' ||
    normalizedHeader === 'nama siswa' ||
    normalizedHeader === 'nama peserta didik' ||
    normalizedHeader === 'nama' ||
    normalizedHeader === 'full name' ||
    normalizedHeader === 'fullname'
  ) {
    return 'fullName';
  }
  if (
    normalizedHeader.includes('panggilan') ||
    normalizedHeader === 'nickname' ||
    normalizedHeader === 'nama kecil'
  ) {
    return 'nickname';
  }
  if (
    normalizedHeader === 'l p' ||
    normalizedHeader === 'jk' ||
    normalizedHeader.includes('jenis kelamin') ||
    normalizedHeader === 'kelamin' ||
    normalizedHeader === 'gender'
  ) {
    return 'gender';
  }
  if (
    normalizedHeader === 'nipd' ||
    normalizedHeader === 'nisn' ||
    normalizedHeader === 'nis' ||
    normalizedHeader.includes('nipd') ||
    normalizedHeader.includes('nomor induk')
  ) {
    return 'nipd';
  }
  if (normalizedHeader === 'nik' || normalizedHeader.includes('no nik')) {
    return 'nik';
  }
  if (normalizedHeader.includes('tempat lahir') || normalizedHeader === 'birth place') {
    return 'birthPlace';
  }
  if (
    normalizedHeader.includes('tanggal lahir') ||
    normalizedHeader.includes('tgl lahir') ||
    normalizedHeader === 'birth date' ||
    normalizedHeader === 'ttl'
  ) {
    return 'birthDate';
  }
  if (
    normalizedHeader.includes('rombel') ||
    normalizedHeader.includes('kelompok') ||
    normalizedHeader.includes('usia') ||
    normalizedHeader === 'kelas' ||
    normalizedHeader === 'age group'
  ) {
    return 'ageGroup';
  }
  if (normalizedHeader === 'agama' || normalizedHeader === 'religion') return 'religion';
  if (
    normalizedHeader.includes('kewarganegaraan') ||
    normalizedHeader.includes('warga negara') ||
    normalizedHeader === 'citizenship'
  ) {
    return 'citizenship';
  }
  if (normalizedHeader.includes('anak ke')) return 'childOrder';
  // Pemetaan spesifik saudara sebelum pencocokan generik 'saudara'
  if (normalizedHeader.includes('saudara kandung')) return 'siblingsBiological';
  if (normalizedHeader.includes('saudara tiri')) return 'siblingsStep';
  if (normalizedHeader.includes('saudara angkat')) return 'siblingsAdopted';
  if (normalizedHeader.includes('saudara')) return 'totalSiblings';
  // Pemetaan kesehatan & tempat tinggal sebelum pencocokan alamat/wali
  if (normalizedHeader.includes('bahasa')) return 'homeLanguage';
  if (normalizedHeader.includes('berat badan') || normalizedHeader === 'bb') return 'weightKg';
  if (normalizedHeader.includes('tinggi badan') || normalizedHeader === 'tb') return 'heightCm';
  if (
    normalizedHeader.includes('golongan darah') ||
    normalizedHeader.includes('gol darah') ||
    normalizedHeader === 'darah'
  ) {
    return 'bloodType';
  }
  if (normalizedHeader.includes('penyakit')) return 'pastIllnesses';
  if (
    normalizedHeader.includes('bertempat tinggal') ||
    normalizedHeader.includes('tinggal pada') ||
    normalizedHeader.includes('tempat tinggal')
  ) {
    return 'livingArrangement';
  }
  if (normalizedHeader.includes('jarak')) return 'distanceToSchool';
  // Pemetaan spesifik ayah, ibu, dan wali sebelum pencocokan generik 'orang tua' / 'wali'
  if (normalizedHeader.includes('pendidikan ayah')) return 'fatherEducation';
  if (normalizedHeader.includes('pendidikan ibu')) return 'motherEducation';
  if (normalizedHeader.includes('pekerjaan ayah')) return 'fatherJob';
  if (normalizedHeader.includes('pekerjaan ibu')) return 'motherJob';
  if (normalizedHeader.includes('nama wali')) return 'guardianName';
  if (
    normalizedHeader.includes('hubungan wali') ||
    normalizedHeader.includes('hubungan keluarga')
  ) {
    return 'guardianRelation';
  }
  if (normalizedHeader.includes('pendidikan') && normalizedHeader.includes('wali')) {
    return 'guardianEducation';
  }
  if (normalizedHeader.includes('pekerjaan wali')) return 'guardianJob';
  if (
    normalizedHeader.includes('nama ayah') ||
    normalizedHeader === 'ayah' ||
    normalizedHeader === 'father'
  ) {
    return 'fatherName';
  }
  if (
    normalizedHeader.includes('nama ibu') ||
    normalizedHeader === 'ibu' ||
    normalizedHeader === 'mother'
  ) {
    return 'motherName';
  }
  if (
    normalizedHeader.includes('orang tua') ||
    normalizedHeader.includes('ortu') ||
    normalizedHeader.includes('wali') ||
    normalizedHeader === 'parent'
  ) {
    return 'parentName';
  }
  if (
    normalizedHeader.includes('hp') ||
    normalizedHeader.includes('telepon') ||
    normalizedHeader.includes('telp') ||
    normalizedHeader.includes('wa') ||
    normalizedHeader === 'phone'
  ) {
    return 'parentPhone';
  }
  if (normalizedHeader.includes('kecamatan')) return 'parentDistrict';
  if (normalizedHeader.includes('kabupaten') || normalizedHeader === 'kota') return 'parentCity';
  if (normalizedHeader.includes('provinsi')) return 'parentProvince';
  if (normalizedHeader.includes('kode pos') || normalizedHeader === 'kodepos') {
    return 'parentPostalCode';
  }
  if (normalizedHeader.includes('alamat')) return 'parentAddress';
  if (normalizedHeader.includes('catatan') || normalizedHeader.includes('keterangan')) {
    return 'specialNotes';
  }
  return null;
}

function splitTtlCombo(raw: string): { birthPlace: string; birthDate: string } {
  const trimmed = cleanCell(raw);
  if (!trimmed) return { birthPlace: '', birthDate: '' };
  const parts = trimmed.split(',');
  if (parts.length >= 2) {
    const place = cleanCell(parts.slice(0, parts.length - 1).join(','));
    const date = normalizeDateInput(parts[parts.length - 1]);
    return { birthPlace: place, birthDate: date };
  }
  const parsedDate = normalizeDateInput(trimmed);
  if (/^\d{4}-\d{2}-\d{2}$/.test(parsedDate)) {
    return { birthPlace: '', birthDate: parsedDate };
  }
  return { birthPlace: trimmed, birthDate: '' };
}

function formatDisplayDate(iso: string): string {
  if (!iso) return '-';
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return iso;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function StudentRosterView({
  profile,
  students,
  files = [],
  onStudentSaved,
  onStudentDeleted,
  onStudentsImported,
  onStudentsBatchStatus,
  onStudentsBatchDeleted,
  onFileArchived,
  onNotify,
}: StudentRosterViewProps) {
  const defaultRombel = profile.classGroup?.trim() || '5-6 Tahun';

  const [selectedRombel, setSelectedRombel] = useState<string>('ALL');
  const [selectedGender, setSelectedGender] = useState<'all' | 'L' | 'P'>('all');
  const [activeOnly, setActiveOnly] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [exportingDocx, setExportingDocx] = useState(false);
  const [exportingBulkBiodata, setExportingBulkBiodata] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [batchUpdatingStatus, setBatchUpdatingStatus] = useState(false);
  const [batchDeleteConfirmOpen, setBatchDeleteConfirmOpen] = useState(false);
  const [batchDeleting, setBatchDeleting] = useState(false);

  useEffect(() => {
    const validIds = new Set(students.map((s) => s.id));
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set<string>();
      for (const id of prev) {
        if (validIds.has(id)) next.add(id);
      }
      return next.size === prev.size ? prev : next;
    });
  }, [students]);

  // Student add/edit form modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [fullName, setFullName] = useState('');
  const [nickname, setNickname] = useState('');
  const [nik, setNik] = useState('');
  const [nipd, setNipd] = useState('');
  const [gender, setGender] = useState<'L' | 'P'>('L');
  const [birthPlace, setBirthPlace] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [ageGroup, setAgeGroup] = useState(defaultRombel);
  const [religion, setReligion] = useState('Islam');
  const [citizenship, setCitizenship] = useState('WNI');
  const [childOrder, setChildOrder] = useState('');
  const [totalSiblings, setTotalSiblings] = useState('');
  const [siblingsBiological, setSiblingsBiological] = useState('');
  const [siblingsStep, setSiblingsStep] = useState('');
  const [siblingsAdopted, setSiblingsAdopted] = useState('');
  const [homeLanguage, setHomeLanguage] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [bloodType, setBloodType] = useState('');
  const [pastIllnesses, setPastIllnesses] = useState('');
  const [livingArrangement, setLivingArrangement] = useState('Orang tua');
  const [distanceToSchool, setDistanceToSchool] = useState('');
  const [parentName, setParentName] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [fatherEducation, setFatherEducation] = useState('');
  const [motherName, setMotherName] = useState('');
  const [motherEducation, setMotherEducation] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [fatherJob, setFatherJob] = useState('');
  const [motherJob, setMotherJob] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianRelation, setGuardianRelation] = useState('');
  const [guardianEducation, setGuardianEducation] = useState('');
  const [guardianJob, setGuardianJob] = useState('');
  const [parentAddress, setParentAddress] = useState('');
  const [parentDistrict, setParentDistrict] = useState('');
  const [parentCity, setParentCity] = useState('');
  const [parentProvince, setParentProvince] = useState('');
  const [parentPostalCode, setParentPostalCode] = useState('');
  const [photoFileId, setPhotoFileId] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [specialNotes, setSpecialNotes] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [savingStudent, setSavingStudent] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);
  const [deletingStudent, setDeletingStudent] = useState(false);

  // Biodata DOCX export & preview modal state
  const [biodataStudent, setBiodataStudent] = useState<Student | null>(null);
  const [biodataBlob, setBiodataBlob] = useState<Blob | null>(null);
  const [biodataFileName, setBiodataFileName] = useState('biodata_anak.docx');
  const [biodataLoading, setBiodataLoading] = useState(false);
  const [biodataError, setBiodataError] = useState<string | null>(null);
  const [archivingBiodata, setArchivingBiodata] = useState(false);

  // Import preview state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importFileName, setImportFileName] = useState('');
  const [importPreviewRows, setImportPreviewRows] = useState<ParsedImportRow[] | null>(null);
  const [importDefaultRombel, setImportDefaultRombel] = useState(defaultRombel);
  const [committingImport, setCommittingImport] = useState(false);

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

  const rombelOptions = useMemo(() => {
    const set = new Set<string>();
    if (profile.classGroup?.trim()) set.add(profile.classGroup.trim());
    for (const s of students) {
      if (s.ageGroup?.trim()) set.add(s.ageGroup.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [profile.classGroup, students]);

  const formRombelChoices = useMemo(() => {
    const set = new Set<string>([...STANDARD_AGE_GROUPS, ...rombelOptions]);
    return Array.from(set);
  }, [rombelOptions]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...students]
      .filter((s) => {
        if (selectedRombel !== 'ALL' && (s.ageGroup || '').trim() !== selectedRombel) {
          return false;
        }
        if (selectedGender !== 'all' && s.gender !== selectedGender) {
          return false;
        }
        if (activeOnly && s.isActive === false) {
          return false;
        }
        if (q) {
          const hay = [
            s.fullName,
            s.nickname,
            s.nipd || '',
            s.nik || '',
            s.parentName || '',
            s.fatherName || '',
            s.motherName || '',
            s.parentAddress || '',
            s.ageGroup || '',
            s.specialNotes || '',
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'id'));
  }, [students, selectedRombel, selectedGender, activeOnly, searchQuery]);

  const stats = useMemo(() => {
    const boys = filteredStudents.filter((s) => s.gender === 'L').length;
    const girls = filteredStudents.filter((s) => s.gender === 'P').length;
    return {
      total: filteredStudents.length,
      boys,
      girls,
    };
  }, [filteredStudents]);

  const activeRombelLabel = selectedRombel === 'ALL' ? 'Semua Rombel' : selectedRombel;

  const sanitizeFileSegment = (val: string) =>
    val
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'semua';

  const openNewStudent = () => {
    setEditingStudent(null);
    setFullName('');
    setNickname('');
    setNik('');
    setNipd('');
    setGender('L');
    setBirthPlace('');
    setBirthDate('');
    setAgeGroup(selectedRombel !== 'ALL' ? selectedRombel : defaultRombel);
    setReligion('Islam');
    setCitizenship('WNI');
    setChildOrder('');
    setTotalSiblings('');
    setSiblingsBiological('');
    setSiblingsStep('0');
    setSiblingsAdopted('0');
    setHomeLanguage('Bahasa Indonesia');
    setWeightKg('');
    setHeightCm('');
    setBloodType('');
    setPastIllnesses('');
    setLivingArrangement('Orang tua');
    setDistanceToSchool('');
    setParentName('');
    setFatherName('');
    setFatherEducation('');
    setMotherName('');
    setMotherEducation('');
    setParentPhone('');
    setFatherJob('');
    setMotherJob('');
    setGuardianName('');
    setGuardianRelation('');
    setGuardianEducation('');
    setGuardianJob('');
    setParentAddress('');
    setParentDistrict('');
    setParentCity('');
    setParentProvince('');
    setParentPostalCode('');
    setPhotoFileId('');
    setSpecialNotes('');
    setIsActive(true);
    setModalOpen(true);
  };

  const openEditStudent = (s: Student) => {
    setEditingStudent(s);
    setFullName(s.fullName);
    setNickname(s.nickname);
    setNik(s.nik || '');
    setNipd(s.nipd || '');
    setGender(s.gender);
    setBirthPlace(s.birthPlace || '');
    setBirthDate(s.birthDate);
    setAgeGroup(s.ageGroup || defaultRombel);
    setReligion(s.religion || 'Islam');
    setCitizenship(s.citizenship || 'WNI');
    setChildOrder(s.childOrder || '');
    setTotalSiblings(s.totalSiblings || '');
    setSiblingsBiological(s.siblingsBiological || '');
    setSiblingsStep(s.siblingsStep || '');
    setSiblingsAdopted(s.siblingsAdopted || '');
    setHomeLanguage(s.homeLanguage || '');
    setWeightKg(s.weightKg || '');
    setHeightCm(s.heightCm || '');
    setBloodType(s.bloodType || '');
    setPastIllnesses(s.pastIllnesses || '');
    setLivingArrangement(s.livingArrangement || 'Orang tua');
    setDistanceToSchool(s.distanceToSchool || '');
    setParentName(s.parentName || '');
    setFatherName(s.fatherName || '');
    setFatherEducation(s.fatherEducation || '');
    setMotherName(s.motherName || '');
    setMotherEducation(s.motherEducation || '');
    setParentPhone(s.parentPhone || '');
    setFatherJob(s.fatherJob || '');
    setMotherJob(s.motherJob || '');
    setGuardianName(s.guardianName || '');
    setGuardianRelation(s.guardianRelation || '');
    setGuardianEducation(s.guardianEducation || '');
    setGuardianJob(s.guardianJob || '');
    setParentAddress(s.parentAddress || '');
    setParentDistrict(s.parentDistrict || '');
    setParentCity(s.parentCity || '');
    setParentProvince(s.parentProvince || '');
    setParentPostalCode(s.parentPostalCode || '');
    setPhotoFileId(s.photoFileId || '');
    setSpecialNotes(s.specialNotes || '');
    setIsActive(s.isActive !== false);
    setModalOpen(true);
  };

  const handleUploadStudentPhoto = async (file: File | undefined) => {
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const uploaded = await api.uploadMultipartFile({
        file,
        category: 'foto_anak',
        studentId: editingStudent?.id ?? null,
        caption: `Pas Foto ${fullName || nickname || 'Siswa'}`,
      });
      onFileArchived?.(uploaded);
      setPhotoFileId(uploaded.id);
      onNotify(
        uploaded.storageProvider === 'telegram'
          ? `Pas foto anak langsung terkirim ke channel Telegram "${uploaded.telegramChannelLabel || 'Arsip'}" dan dipilih.`
          : 'Pas foto anak disimpan di antrean lokal (otomatis dikirim saat Telegram terhubung) dan dipilih.'
      );
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal mengunggah pas foto.', true);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveStudent = async (e: FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !nickname.trim()) {
      onNotify('Nama lengkap dan nama panggilan siswa wajib diisi.', true);
      return;
    }
    const primaryParent =
      parentName.trim() ||
      [fatherName.trim(), motherName.trim()].filter(Boolean).join(' / ');
    const siblingSum =
      (Number(siblingsBiological) || 0) +
      (Number(siblingsStep) || 0) +
      (Number(siblingsAdopted) || 0);
    const resolvedTotalSiblings =
      totalSiblings.trim() || (siblingSum > 0 ? String(siblingSum) : '');
    setSavingStudent(true);
    try {
      const saved = await api.saveStudent({
        id: editingStudent?.id,
        fullName: fullName.trim(),
        nickname: nickname.trim(),
        nik: nik.trim(),
        nipd: nipd.trim(),
        gender,
        birthPlace: birthPlace.trim(),
        birthDate,
        ageGroup: ageGroup.trim() || defaultRombel,
        religion: religion.trim(),
        citizenship: citizenship.trim() || 'WNI',
        childOrder: childOrder.trim(),
        totalSiblings: resolvedTotalSiblings,
        siblingsBiological: siblingsBiological.trim(),
        siblingsStep: siblingsStep.trim(),
        siblingsAdopted: siblingsAdopted.trim(),
        homeLanguage: homeLanguage.trim(),
        weightKg: weightKg.trim(),
        heightCm: heightCm.trim(),
        bloodType: bloodType.trim(),
        pastIllnesses: pastIllnesses.trim(),
        livingArrangement: livingArrangement.trim(),
        distanceToSchool: distanceToSchool.trim(),
        parentName: primaryParent,
        fatherName: fatherName.trim(),
        fatherEducation: fatherEducation.trim(),
        motherName: motherName.trim(),
        motherEducation: motherEducation.trim(),
        parentPhone: parentPhone.trim(),
        fatherJob: fatherJob.trim(),
        motherJob: motherJob.trim(),
        guardianName: guardianName.trim(),
        guardianRelation: guardianRelation.trim(),
        guardianEducation: guardianEducation.trim(),
        guardianJob: guardianJob.trim(),
        parentAddress: parentAddress.trim(),
        parentDistrict: parentDistrict.trim(),
        parentCity: parentCity.trim(),
        parentProvince: parentProvince.trim(),
        parentPostalCode: parentPostalCode.trim(),
        specialNotes: specialNotes.trim(),
        photoFileId: photoFileId || null,
        isActive,
      });
      onStudentSaved(saved);
      onNotify(editingStudent ? 'Data siswa berhasil diperbarui.' : 'Siswa baru berhasil ditambahkan.');
      setModalOpen(false);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal menyimpan data siswa.', true);
    } finally {
      setSavingStudent(false);
    }
  };

  const handleConfirmDeleteStudent = async () => {
    if (!deleteTarget) return;
    setDeletingStudent(true);
    try {
      await api.deleteStudent(deleteTarget.id);
      onStudentDeleted(deleteTarget.id);
      onNotify(`Data siswa ${deleteTarget.fullName} dihapus.`);
      setDeleteTarget(null);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal menghapus data siswa.', true);
    } finally {
      setDeletingStudent(false);
    }
  };

  const openBiodataPreview = async (student: Student) => {
    setBiodataStudent(student);
    setBiodataBlob(null);
    setBiodataError(null);
    setBiodataLoading(true);
    try {
      const { blob, fileName } = await api.exportBiodataDocx({ studentId: student.id });
      setBiodataBlob(blob);
      setBiodataFileName(fileName);
    } catch (error) {
      setBiodataError(
        error instanceof Error ? error.message : 'Gagal menyiapkan biodata DOCX siswa.'
      );
    } finally {
      setBiodataLoading(false);
    }
  };

  const handleArchiveBiodata = async () => {
    if (!biodataStudent) return;
    setArchivingBiodata(true);
    try {
      const { file } = await api.archiveBiodataDocx({ studentId: biodataStudent.id });
      onFileArchived?.(file);
      onNotify(
        file.storageProvider === 'telegram'
          ? `Biodata DOCX ${biodataStudent.nickname} langsung dikirim ke channel Telegram "${file.telegramChannelLabel || 'Arsip'}".`
          : `Biodata DOCX ${biodataStudent.nickname} disimpan di antrean lokal (otomatis dikirim saat Telegram terhubung).`
      );
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal mengarsipkan biodata.', true);
    } finally {
      setArchivingBiodata(false);
    }
  };

  const selectedCount = selectedIds.size;
  const allFilteredSelected =
    filteredStudents.length > 0 && filteredStudents.every((s) => selectedIds.has(s.id));

  const toggleSelectOne = (studentId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        for (const s of filteredStudents) next.delete(s.id);
      } else {
        for (const s of filteredStudents) next.add(s.id);
      }
      return next;
    });
  };

  const handleBatchStatus = async (nextActive: boolean) => {
    const targetIds = Array.from(selectedIds);
    if (targetIds.length === 0) return;
    setBatchUpdatingStatus(true);
    try {
      const res = await api.batchUpdateStudentsStatus(targetIds, nextActive);
      onStudentsBatchStatus?.(targetIds, nextActive);
      onNotify(
        `${res.updatedCount || targetIds.length} peserta didik berhasil diubah menjadi ${nextActive ? 'Aktif' : 'Nonaktif'}.`
      );
      setSelectedIds(new Set());
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Gagal mengubah status peserta didik terpilih.',
        true
      );
    } finally {
      setBatchUpdatingStatus(false);
    }
  };

  const handleConfirmBatchDelete = async () => {
    const targetIds = Array.from(selectedIds);
    if (targetIds.length === 0) return;
    setBatchDeleting(true);
    try {
      const res = await api.batchDeleteStudents(targetIds);
      onStudentsBatchDeleted?.(targetIds);
      onNotify(`${res.deletedCount || targetIds.length} peserta didik terpilih telah dihapus.`);
      setSelectedIds(new Set());
      setBatchDeleteConfirmOpen(false);
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Gagal menghapus peserta didik terpilih.',
        true
      );
    } finally {
      setBatchDeleting(false);
    }
  };

  const handleBulkExportBiodataZip = async (onlySelected = false) => {
    const targetIds = onlySelected ? Array.from(selectedIds) : undefined;
    if (onlySelected && (!targetIds || targetIds.length === 0)) {
      onNotify('Pilih minimal satu peserta didik terlebih dahulu.', true);
      return;
    }
    setExportingBulkBiodata(true);
    try {
      const { blob, fileName } = await api.exportBiodataBulkZip(targetIds);
      triggerBlobDownload(blob, fileName);
      onNotify(
        targetIds && targetIds.length > 0
          ? `Arsip ZIP biodata ${targetIds.length} siswa terpilih berhasil diunduh.`
          : `Arsip ZIP biodata seluruh kelas (${students.length} siswa) berhasil diunduh.`
      );
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Gagal mengekspor massal biodata kelas.',
        true
      );
    } finally {
      setExportingBulkBiodata(false);
    }
  };

  const handleExportExcel = () => {
    if (filteredStudents.length === 0) {
      onNotify('Tidak ada data siswa pada filter aktif untuk diunduh.', true);
      return;
    }

    const rows = filteredStudents.map((s, idx) => ({
      No: idx + 1,
      'Nomor Induk (NIPD)': s.nipd || '',
      NIK: s.nik || '',
      'Nama Lengkap': s.fullName,
      'Nama Panggilan': s.nickname,
      'L/P': s.gender,
      Rombel: s.ageGroup || '',
      'Tempat Lahir': s.birthPlace || '',
      'Tanggal Lahir': s.birthDate || '',
      Agama: s.religion || '',
      Kewarganegaraan: s.citizenship || 'WNI',
      'Anak Ke': s.childOrder || '',
      'Jumlah Saudara Kandung': s.siblingsBiological || s.totalSiblings || '',
      'Jumlah Saudara Tiri': s.siblingsStep || '',
      'Jumlah Saudara Angkat': s.siblingsAdopted || '',
      'Bahasa Sehari-hari': s.homeLanguage || '',
      'Berat Badan (kg)': s.weightKg || '',
      'Tinggi Badan (cm)': s.heightCm || '',
      'Golongan Darah': s.bloodType || '',
      'Penyakit Pernah Diderita': s.pastIllnesses || '',
      'Alamat Rumah': s.parentAddress || '',
      Kecamatan: s.parentDistrict || '',
      'Kabupaten/Kota': s.parentCity || '',
      Provinsi: s.parentProvince || '',
      'Kode Pos': s.parentPostalCode || '',
      'No. Telepon / HP': s.parentPhone || '',
      'Bertempat Tinggal Pada': s.livingArrangement || '',
      'Jarak ke Sekolah': s.distanceToSchool || '',
      'Nama Ayah': s.fatherName || '',
      'Pendidikan Ayah': s.fatherEducation || '',
      'Pekerjaan Ayah': s.fatherJob || '',
      'Nama Ibu': s.motherName || '',
      'Pendidikan Ibu': s.motherEducation || '',
      'Pekerjaan Ibu': s.motherJob || '',
      'Nama Wali': s.guardianName || '',
      'Hubungan Wali': s.guardianRelation || '',
      'Pendidikan Wali': s.guardianEducation || '',
      'Pekerjaan Wali': s.guardianJob || '',
      'Catatan Khusus': s.specialNotes || '',
      Status: s.isActive === false ? 'Nonaktif' : 'Aktif',
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 5 },
      { wch: 16 },
      { wch: 18 },
      { wch: 28 },
      { wch: 16 },
      { wch: 6 },
      { wch: 16 },
      { wch: 16 },
      { wch: 14 },
      { wch: 12 },
      { wch: 15 },
      { wch: 9 },
      { wch: 16 },
      { wch: 14 },
      { wch: 16 },
      { wch: 22 },
      { wch: 14 },
      { wch: 14 },
      { wch: 14 },
      { wch: 22 },
      { wch: 30 },
      { wch: 16 },
      { wch: 18 },
      { wch: 16 },
      { wch: 10 },
      { wch: 16 },
      { wch: 20 },
      { wch: 15 },
      { wch: 20 },
      { wch: 15 },
      { wch: 18 },
      { wch: 20 },
      { wch: 15 },
      { wch: 18 },
      { wch: 18 },
      { wch: 16 },
      { wch: 16 },
      { wch: 18 },
      { wch: 24 },
      { wch: 10 },
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Buku Induk Siswa');
    const fileName = `buku_induk_siswa_${sanitizeFileSegment(activeRombelLabel)}.xlsx`;
    XLSX.writeFile(wb, fileName);
    onNotify(`Berhasil mengunduh ${filteredStudents.length} data Buku Induk siswa ke Excel (.xlsx).`);
  };

  const handleExportTxt = () => {
    if (filteredStudents.length === 0) {
      onNotify('Tidak ada data siswa pada filter aktif untuk diunduh.', true);
      return;
    }

    const lines: string[] = [
      `# BUKU INDUK PESERTA DIDIK - ${profile.schoolName || 'SATUAN PAUD'}`,
      `# NPSN: ${profile.npsn || '-'} | Rombel: ${activeRombelLabel} | Tahun Ajaran: ${profile.academicYear || '-'}`,
      `# Total: ${filteredStudents.length} Siswa (L: ${stats.boys}, P: ${stats.girls})`,
      '# Format kolom dipisahkan Tab (dapat diimpor kembali ke aplikasi):',
      [
        'No',
        'Nomor Induk (NIPD)',
        'NIK',
        'Nama Lengkap',
        'Nama Panggilan',
        'L/P',
        'Rombel',
        'Tempat Lahir',
        'Tanggal Lahir',
        'Agama',
        'Kewarganegaraan',
        'Anak Ke',
        'Jumlah Saudara Kandung',
        'Jumlah Saudara Tiri',
        'Jumlah Saudara Angkat',
        'Bahasa Sehari-hari',
        'Berat Badan (kg)',
        'Tinggi Badan (cm)',
        'Golongan Darah',
        'Penyakit Pernah Diderita',
        'Alamat Rumah',
        'Kecamatan',
        'Kabupaten/Kota',
        'Provinsi',
        'Kode Pos',
        'No. Telepon / HP',
        'Bertempat Tinggal Pada',
        'Jarak ke Sekolah',
        'Nama Ayah',
        'Pendidikan Ayah',
        'Pekerjaan Ayah',
        'Nama Ibu',
        'Pendidikan Ibu',
        'Pekerjaan Ibu',
        'Nama Wali',
        'Hubungan Wali',
        'Pendidikan Wali',
        'Pekerjaan Wali',
        'Catatan Khusus',
      ].join('\t'),
    ];

    filteredStudents.forEach((s, idx) => {
      const cleanTab = (v: string | undefined) => (v || '').replace(/[\t\r\n]+/g, ' ').trim();
      lines.push(
        [
          String(idx + 1),
          cleanTab(s.nipd),
          cleanTab(s.nik),
          cleanTab(s.fullName),
          cleanTab(s.nickname),
          s.gender,
          cleanTab(s.ageGroup),
          cleanTab(s.birthPlace),
          cleanTab(s.birthDate),
          cleanTab(s.religion),
          cleanTab(s.citizenship || 'WNI'),
          cleanTab(s.childOrder),
          cleanTab(s.siblingsBiological || s.totalSiblings),
          cleanTab(s.siblingsStep),
          cleanTab(s.siblingsAdopted),
          cleanTab(s.homeLanguage),
          cleanTab(s.weightKg),
          cleanTab(s.heightCm),
          cleanTab(s.bloodType),
          cleanTab(s.pastIllnesses),
          cleanTab(s.parentAddress),
          cleanTab(s.parentDistrict),
          cleanTab(s.parentCity),
          cleanTab(s.parentProvince),
          cleanTab(s.parentPostalCode),
          cleanTab(s.parentPhone),
          cleanTab(s.livingArrangement),
          cleanTab(s.distanceToSchool),
          cleanTab(s.fatherName),
          cleanTab(s.fatherEducation),
          cleanTab(s.fatherJob),
          cleanTab(s.motherName),
          cleanTab(s.motherEducation),
          cleanTab(s.motherJob),
          cleanTab(s.guardianName),
          cleanTab(s.guardianRelation),
          cleanTab(s.guardianEducation),
          cleanTab(s.guardianJob),
          cleanTab(s.specialNotes),
        ].join('\t')
      );
    });

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const fileName = `buku_induk_siswa_${sanitizeFileSegment(activeRombelLabel)}.txt`;
    triggerBlobDownload(blob, fileName);
    onNotify(`Berhasil mengunduh ${filteredStudents.length} data siswa ke berkas TXT.`);
  };

  const handleExportDocx = async () => {
    setExportingDocx(true);
    try {
      const { blob, fileName } = await api.exportRosterDocx({
        ageGroup: selectedRombel,
        gender: selectedGender,
        activeOnly,
        search: searchQuery,
      });
      triggerBlobDownload(blob, fileName);
      onNotify('Daftar siswa resmi DOCX berhasil diunduh.');
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Gagal mengekspor daftar siswa DOCX.',
        true
      );
    } finally {
      setExportingDocx(false);
    }
  };

  const handleDownloadSampleExcel = () => {
    const sampleRows = [
      {
        'Nomor Induk (NIPD)': '2026001',
        NIK: '3374111205200001',
        'Nama Lengkap': 'Arka Pratama Putra',
        'Nama Panggilan': 'Arka',
        'L/P': 'L',
        Rombel: defaultRombel,
        'Tempat Lahir': 'Semarang',
        'Tanggal Lahir': '2020-05-12',
        Agama: 'Islam',
        Kewarganegaraan: 'WNI',
        'Anak Ke': '1',
        'Jumlah Saudara Kandung': '1',
        'Jumlah Saudara Tiri': '0',
        'Jumlah Saudara Angkat': '0',
        'Bahasa Sehari-hari': 'Bahasa Indonesia & Jawa',
        'Berat Badan (kg)': '18.5',
        'Tinggi Badan (cm)': '110',
        'Golongan Darah': 'O',
        'Penyakit Pernah Diderita': 'Tidak ada',
        'Alamat Rumah': 'Jl. Melati No. 14, RT 02/RW 04',
        Kecamatan: 'Banyumanik',
        'Kabupaten/Kota': 'Kota Semarang',
        Provinsi: 'Jawa Tengah',
        'Kode Pos': '50268',
        'No. Telepon / HP': '081234567890',
        'Bertempat Tinggal Pada': 'Orang tua',
        'Jarak ke Sekolah': '1,2 km',
        'Nama Ayah': 'Hendra Wijaya',
        'Pendidikan Ayah': 'S1',
        'Pekerjaan Ayah': 'Karyawan Swasta',
        'Nama Ibu': 'Siti Rahmawati',
        'Pendidikan Ibu': 'D3',
        'Pekerjaan Ibu': 'Ibu Rumah Tangga',
        'Nama Wali': '',
        'Hubungan Wali': '',
        'Pendidikan Wali': '',
        'Pekerjaan Wali': '',
        'Catatan Khusus': 'Senang bermain balok dan bercerita',
      },
      {
        'Nomor Induk (NIPD)': '2026002',
        NIK: '3374115408200002',
        'Nama Lengkap': 'Siti Humaira Putri',
        'Nama Panggilan': 'Humaira',
        'L/P': 'P',
        Rombel: defaultRombel,
        'Tempat Lahir': 'Semarang',
        'Tanggal Lahir': '2020-08-14',
        Agama: 'Islam',
        Kewarganegaraan: 'WNI',
        'Anak Ke': '2',
        'Jumlah Saudara Kandung': '1',
        'Jumlah Saudara Tiri': '0',
        'Jumlah Saudara Angkat': '0',
        'Bahasa Sehari-hari': 'Bahasa Indonesia',
        'Berat Badan (kg)': '17.2',
        'Tinggi Badan (cm)': '108',
        'Golongan Darah': 'A',
        'Penyakit Pernah Diderita': 'Alergi dingin ringan',
        'Alamat Rumah': 'Jl. Kenanga No. 5, RT 01/RW 03',
        Kecamatan: 'Tembalang',
        'Kabupaten/Kota': 'Kota Semarang',
        Provinsi: 'Jawa Tengah',
        'Kode Pos': '50275',
        'No. Telepon / HP': '081398765432',
        'Bertempat Tinggal Pada': 'Wali',
        'Jarak ke Sekolah': '2,5 km',
        'Nama Ayah': 'Ahmad Fauzi',
        'Pendidikan Ayah': 'SMA',
        'Pekerjaan Ayah': 'Wiraswasta',
        'Nama Ibu': 'Nurul Hidayah',
        'Pendidikan Ibu': 'S1',
        'Pekerjaan Ibu': 'Guru',
        'Nama Wali': 'Hj. Aminah',
        'Hubungan Wali': 'Nenek',
        'Pendidikan Wali': 'SMA',
        'Pekerjaan Wali': 'Pensiunan',
        'Catatan Khusus': 'Aktif dalam kegiatan menggambar',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleRows);
    ws['!cols'] = [
      { wch: 16 },
      { wch: 18 },
      { wch: 24 },
      { wch: 16 },
      { wch: 6 },
      { wch: 14 },
      { wch: 14 },
      { wch: 14 },
      { wch: 10 },
      { wch: 15 },
      { wch: 9 },
      { wch: 16 },
      { wch: 14 },
      { wch: 16 },
      { wch: 22 },
      { wch: 14 },
      { wch: 14 },
      { wch: 14 },
      { wch: 22 },
      { wch: 28 },
      { wch: 15 },
      { wch: 16 },
      { wch: 15 },
      { wch: 10 },
      { wch: 16 },
      { wch: 20 },
      { wch: 14 },
      { wch: 18 },
      { wch: 15 },
      { wch: 18 },
      { wch: 18 },
      { wch: 15 },
      { wch: 18 },
      { wch: 18 },
      { wch: 15 },
      { wch: 15 },
      { wch: 16 },
      { wch: 24 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template Buku Induk');
    XLSX.writeFile(wb, 'contoh_impor_buku_induk_siswa.xlsx');
    onNotify('Contoh template impor Excel Buku Induk lengkap berhasil diunduh.');
  };

  const handleDownloadSampleTxt = () => {
    const content = [
      '# Contoh Impor Buku Induk Siswa dari TXT',
      '# Anda dapat memakai pemisah Tab, koma (,), titik koma (;), pipa (|), atau langsung tulis daftar nama bernomor.',
      'Nomor Induk (NIPD)\tNIK\tNama Lengkap\tNama Panggilan\tL/P\tRombel\tTempat Lahir\tTanggal Lahir\tAgama\tKewarganegaraan\tAnak Ke\tJumlah Saudara Kandung\tJumlah Saudara Tiri\tJumlah Saudara Angkat\tBahasa Sehari-hari\tBerat Badan (kg)\tTinggi Badan (cm)\tGolongan Darah\tPenyakit Pernah Diderita\tAlamat Rumah\tKecamatan\tKabupaten/Kota\tProvinsi\tKode Pos\tNo. Telepon / HP\tBertempat Tinggal Pada\tJarak ke Sekolah\tNama Ayah\tPendidikan Ayah\tPekerjaan Ayah\tNama Ibu\tPendidikan Ibu\tPekerjaan Ibu\tNama Wali\tHubungan Wali\tPendidikan Wali\tPekerjaan Wali\tCatatan Khusus',
      `2026001\t3374111205200001\tArka Pratama Putra\tArka\tL\t${defaultRombel}\tSemarang\t2020-05-12\tIslam\tWNI\t1\t1\t0\t0\tBahasa Indonesia & Jawa\t18.5\t110\tO\tTidak ada\tJl. Melati No. 14\tBanyumanik\tKota Semarang\tJawa Tengah\t50268\t081234567890\tOrang tua\t1,2 km\tHendra Wijaya\tS1\tKaryawan Swasta\tSiti Rahmawati\tD3\tIbu Rumah Tangga\t\t\t\t\tSenang bermain balok`,
      `2026002\t3374115408200002\tSiti Humaira Putri\tHumaira\tP\t${defaultRombel}\tSemarang\t2020-08-14\tIslam\tWNI\t2\t1\t0\t0\tBahasa Indonesia\t17.2\t108\tA\tAlergi dingin ringan\tJl. Kenanga No. 5\tTembalang\tKota Semarang\tJawa Tengah\t50275\t081398765432\tWali\t2,5 km\tAhmad Fauzi\tSMA\tWiraswasta\tNurul Hidayah\tS1\tGuru\tHj. Aminah\tNenek\tSMA\tPensiunan\tAktif menggambar`,
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    triggerBlobDownload(blob, 'contoh_impor_buku_induk_siswa.txt');
    onNotify('Contoh template impor TXT Buku Induk berhasil diunduh.');
  };

  const buildPreviewRowFromObject = (
    fields: Record<string, unknown>,
    sourceLine: number,
    fallbackRombel: string
  ): ParsedImportRow | null => {
    const fullName = cleanCell(fields.fullName);
    if (!fullName) return null;

    const rawNick = cleanCell(fields.nickname);
    const nickname = rawNick || fullName.split(/\s+/)[0] || fullName;
    const genderVal = normalizeGender(cleanCell(fields.gender));
    const nipdVal = cleanCell(fields.nipd);
    const nikVal = cleanCell(fields.nik);

    let birthPlaceVal = cleanCell(fields.birthPlace);
    let birthDateVal = normalizeDateInput(fields.birthDate);
    if (!birthPlaceVal && birthDateVal && !/^\d{4}-\d{2}-\d{2}$/.test(birthDateVal)) {
      const split = splitTtlCombo(cleanCell(fields.birthDate));
      birthPlaceVal = split.birthPlace;
      birthDateVal = split.birthDate;
    }

    const rawAgeGroup = cleanCell(fields.ageGroup);
    const hasExplicitAgeGroup = Boolean(rawAgeGroup);
    const resolvedAgeGroup = rawAgeGroup || fallbackRombel;

    const fatherVal = cleanCell(fields.fatherName);
    const motherVal = cleanCell(fields.motherName);
    const guardianVal = cleanCell(fields.guardianName);
    const resolvedParentName =
      cleanCell(fields.parentName) || fatherVal || motherVal || guardianVal;
    const sibBio = cleanCell(fields.siblingsBiological);
    const sibStep = cleanCell(fields.siblingsStep);
    const sibAdopt = cleanCell(fields.siblingsAdopted);
    const sibSum = (Number(sibBio) || 0) + (Number(sibStep) || 0) + (Number(sibAdopt) || 0);
    const resolvedTotalSiblings = cleanCell(fields.totalSiblings) || (sibSum > 0 ? String(sibSum) : '');

    let matchedStudent: Student | null = null;
    let matchReason = '';

    if (nipdVal) {
      const hit = students.find(
        (s) => s.nipd && s.nipd.trim().toLowerCase() === nipdVal.toLowerCase()
      );
      if (hit) {
        matchedStudent = hit;
        matchReason = `NIPD sama (${hit.nipd})`;
      }
    }
    if (!matchedStudent && nikVal) {
      const hit = students.find(
        (s) => s.nik && s.nik.trim().toLowerCase() === nikVal.toLowerCase()
      );
      if (hit) {
        matchedStudent = hit;
        matchReason = `NIK sama (${hit.nik})`;
      }
    }
    if (!matchedStudent) {
      const hit = students.find(
        (s) => s.fullName.trim().toLowerCase() === fullName.toLowerCase()
      );
      if (hit) {
        matchedStudent = hit;
        matchReason = 'Nama lengkap sama';
      }
    }

    return {
      rowKey: `${sourceLine}_${Math.random().toString(36).slice(2, 8)}`,
      sourceLine,
      fullName,
      nickname,
      gender: genderVal,
      nipd: nipdVal,
      nik: nikVal,
      birthPlace: birthPlaceVal,
      birthDate: birthDateVal,
      ageGroup: resolvedAgeGroup,
      hasExplicitAgeGroup,
      religion: cleanCell(fields.religion) || 'Islam',
      citizenship: cleanCell(fields.citizenship) || 'WNI',
      childOrder: cleanCell(fields.childOrder),
      totalSiblings: resolvedTotalSiblings,
      siblingsBiological: sibBio,
      siblingsStep: sibStep,
      siblingsAdopted: sibAdopt,
      homeLanguage: cleanCell(fields.homeLanguage),
      weightKg: cleanCell(fields.weightKg),
      heightCm: cleanCell(fields.heightCm),
      bloodType: cleanCell(fields.bloodType).toUpperCase(),
      pastIllnesses: cleanCell(fields.pastIllnesses),
      livingArrangement: cleanCell(fields.livingArrangement),
      distanceToSchool: cleanCell(fields.distanceToSchool),
      parentName: resolvedParentName,
      fatherName: fatherVal,
      fatherEducation: cleanCell(fields.fatherEducation),
      fatherJob: cleanCell(fields.fatherJob),
      motherName: motherVal,
      motherEducation: cleanCell(fields.motherEducation),
      motherJob: cleanCell(fields.motherJob),
      parentPhone: cleanCell(fields.parentPhone),
      guardianName: guardianVal,
      guardianRelation: cleanCell(fields.guardianRelation),
      guardianEducation: cleanCell(fields.guardianEducation),
      guardianJob: cleanCell(fields.guardianJob),
      parentAddress: cleanCell(fields.parentAddress),
      parentDistrict: cleanCell(fields.parentDistrict),
      parentCity: cleanCell(fields.parentCity),
      parentProvince: cleanCell(fields.parentProvince),
      parentPostalCode: cleanCell(fields.parentPostalCode),
      specialNotes: cleanCell(fields.specialNotes),
      matchedStudent,
      matchReason,
      action: matchedStudent ? 'update' : 'create',
    };
  };

  const parseMatrixRows = (matrix: unknown[][], fallbackRombel: string): ParsedImportRow[] => {
    const nonEmptyRows = matrix
      .map((row, idx) => ({ row, line: idx + 1 }))
      .filter(({ row }) => row.some((cell) => cleanCell(cell) !== ''));

    if (nonEmptyRows.length === 0) return [];

    let headerIdx = -1;
    let columnMap: Array<string | null> = [];
    for (let i = 0; i < Math.min(8, nonEmptyRows.length); i += 1) {
      const candidate = nonEmptyRows[i].row.map((cell) =>
        mapColumnField(normalizeHeaderKey(cleanCell(cell)))
      );
      const matchedCols = candidate.filter((c) => c && c !== 'ignore').length;
      if (matchedCols >= 2 || candidate.includes('fullName')) {
        headerIdx = i;
        columnMap = candidate;
        break;
      }
    }

    const parsed: ParsedImportRow[] = [];

    if (headerIdx >= 0) {
      for (let r = headerIdx + 1; r < nonEmptyRows.length; r += 1) {
        const { row, line } = nonEmptyRows[r];
        const obj: Record<string, unknown> = {};
        let hasAnyName = false;
        columnMap.forEach((field, colIdx) => {
          if (!field || field === 'ignore') return;
          const cellVal = row[colIdx];
          if (cleanCell(cellVal) !== '') {
            obj[field] = cellVal;
            if (field === 'fullName') hasAnyName = true;
          }
        });
        if (!hasAnyName) continue;
        const preview = buildPreviewRowFromObject(obj, line, fallbackRombel);
        if (preview) parsed.push(preview);
      }
      return parsed;
    }

    for (const { row, line } of nonEmptyRows) {
      const rawFirst = cleanCell(row[0]);
      if (!rawFirst || rawFirst.startsWith('#')) continue;
      const cleanedName = rawFirst.replace(/^\d+[\.\)]\s*/, '').replace(/^[-•*]\s*/, '').trim();
      if (!cleanedName || /^(nama|daftar|no)$/i.test(cleanedName)) continue;
      const rawSecond = cleanCell(row[1]);
      const obj: Record<string, unknown> = {
        fullName: cleanedName,
      };
      if (rawSecond && /^(l|p|laki|perempuan)/i.test(rawSecond)) {
        obj.gender = rawSecond;
      }
      const preview = buildPreviewRowFromObject(obj, line, fallbackRombel);
      if (preview) parsed.push(preview);
    }

    return parsed;
  };

  const parseTxtContent = (text: string, fallbackRombel: string): ParsedImportRow[] => {
    const rawLines = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => {
        if (!line) return false;
        if (line.startsWith('#') || line.startsWith('===') || line.startsWith('---')) return false;
        return true;
      });

    if (rawLines.length === 0) return [];

    const sampleText = rawLines.slice(0, 10).join('\n');
    let delimiter: string | null = null;
    if (sampleText.includes('\t')) delimiter = '\t';
    else if (sampleText.includes('|')) delimiter = '|';
    else if (sampleText.includes(';')) delimiter = ';';
    else if (rawLines.some((l) => (l.match(/,/g) || []).length >= 2)) delimiter = ',';

    if (delimiter) {
      const matrix = rawLines.map((line) =>
        line.split(delimiter!).map((cell) => cell.replace(/^"|"$/g, '').trim())
      );
      return parseMatrixRows(matrix, fallbackRombel);
    }

    const parsed: ParsedImportRow[] = [];
    rawLines.forEach((line, idx) => {
      const stripped = line
        .replace(/^\d+[\.\)]\s*/, '')
        .replace(/^[-•*]\s*/, '')
        .trim();
      if (!stripped) return;
      if (/^(daftar nama|daftar siswa|sekolah|rombel|tahun ajaran|total|npsn)\b/i.test(stripped)) {
        return;
      }
      const row = buildPreviewRowFromObject({ fullName: stripped }, idx + 1, fallbackRombel);
      if (row) parsed.push(row);
    });
    return parsed;
  };

  const handleSelectImportFile = async (file: File) => {
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      const activeFallbackRombel =
        selectedRombel !== 'ALL' ? selectedRombel : importDefaultRombel || defaultRombel;
      setImportDefaultRombel(activeFallbackRombel);

      let rows: ParsedImportRow[] = [];
      if (ext === 'txt') {
        const text = await file.text();
        rows = parseTxtContent(text, activeFallbackRombel);
      } else {
        const buffer = await file.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
        const firstSheetName = workbook.SheetNames[0];
        if (!firstSheetName) {
          throw new Error('Berkas Excel tidak memiliki lembar kerja (sheet).');
        }
        const sheet = workbook.Sheets[firstSheetName];
        const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
          header: 1,
          defval: '',
          blankrows: false,
        });
        rows = parseMatrixRows(matrix, activeFallbackRombel);
      }

      if (rows.length === 0) {
        onNotify(
          'Tidak ditemukan data siswa yang dapat dibaca dari berkas tersebut. Periksa contoh template.',
          true
        );
        return;
      }

      setImportFileName(file.name);
      setImportPreviewRows(rows);
    } catch (error) {
      onNotify(
        error instanceof Error
          ? error.message
          : 'Gagal membaca berkas impor. Pastikan format Excel (.xlsx/.xls/.csv) atau TXT valid.',
        true
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleApplyDefaultRombelToPreview = (nextRombel: string) => {
    setImportDefaultRombel(nextRombel);
    setImportPreviewRows((prev) =>
      prev
        ? prev.map((row) =>
            row.hasExplicitAgeGroup ? row : { ...row, ageGroup: nextRombel }
          )
        : prev
    );
  };

  const updatePreviewRow = (rowKey: string, patch: Partial<ParsedImportRow>) => {
    setImportPreviewRows((prev) =>
      prev ? prev.map((r) => (r.rowKey === rowKey ? { ...r, ...patch } : r)) : prev
    );
  };

  const setAllPreviewAction = (mode: 'activate_matched' | 'all_create' | 'all_skip') => {
    setImportPreviewRows((prev) =>
      prev
        ? prev.map((r) => {
            if (mode === 'all_skip') return { ...r, action: 'skip' };
            if (mode === 'all_create') return { ...r, action: 'create' };
            return { ...r, action: r.matchedStudent ? 'update' : 'create' };
          })
        : prev
    );
  };

  const previewSummary = useMemo(() => {
    if (!importPreviewRows) return { create: 0, update: 0, skip: 0, totalActive: 0 };
    const create = importPreviewRows.filter((r) => r.action === 'create').length;
    const update = importPreviewRows.filter((r) => r.action === 'update').length;
    const skip = importPreviewRows.filter((r) => r.action === 'skip').length;
    return { create, update, skip, totalActive: create + update };
  }, [importPreviewRows]);

  const handleCommitImport = async () => {
    if (!importPreviewRows) return;
    const activeRows = importPreviewRows.filter((r) => r.action !== 'skip');
    if (activeRows.length === 0) {
      onNotify('Pilih minimal 1 siswa (Tambah atau Perbarui) sebelum menyimpan.', true);
      return;
    }

    setCommittingImport(true);
    try {
      const payload = activeRows.map((r) => ({
        id: r.action === 'update' && r.matchedStudent ? r.matchedStudent.id : undefined,
        action: r.action,
        fullName: r.fullName,
        nickname: r.nickname,
        gender: r.gender,
        nipd: r.nipd,
        nik: r.nik,
        birthPlace: r.birthPlace,
        birthDate: r.birthDate,
        ageGroup: r.ageGroup || importDefaultRombel,
        religion: r.religion,
        citizenship: r.citizenship,
        childOrder: r.childOrder,
        totalSiblings: r.totalSiblings,
        siblingsBiological: r.siblingsBiological,
        siblingsStep: r.siblingsStep,
        siblingsAdopted: r.siblingsAdopted,
        homeLanguage: r.homeLanguage,
        weightKg: r.weightKg,
        heightCm: r.heightCm,
        bloodType: r.bloodType,
        pastIllnesses: r.pastIllnesses,
        livingArrangement: r.livingArrangement,
        distanceToSchool: r.distanceToSchool,
        parentName: r.parentName,
        fatherName: r.fatherName,
        fatherEducation: r.fatherEducation,
        motherName: r.motherName,
        motherEducation: r.motherEducation,
        parentPhone: r.parentPhone,
        fatherJob: r.fatherJob,
        motherJob: r.motherJob,
        guardianName: r.guardianName,
        guardianRelation: r.guardianRelation,
        guardianEducation: r.guardianEducation,
        guardianJob: r.guardianJob,
        parentAddress: r.parentAddress,
        parentDistrict: r.parentDistrict,
        parentCity: r.parentCity,
        parentProvince: r.parentProvince,
        parentPostalCode: r.parentPostalCode,
        specialNotes: r.specialNotes,
        isActive: true,
      }));

      const res = await api.importStudentsBatch(payload);
      onStudentsImported(res.students);
      setImportPreviewRows(null);
      setImportFileName('');
      onNotify(
        `Impor selesai: ${res.createdCount} siswa ditambahkan, ${res.updatedCount} siswa diperbarui.`
      );
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Gagal menyimpan data hasil impor.',
        true
      );
    } finally {
      setCommittingImport(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Unified Student Actions */}
      <section className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-6 dark:border-[#2C342F] dark:bg-[#181D1A]">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
              Daftar Siswa &amp; Manajemen Biodata
            </h2>
            <p className="mt-1 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
              Kelola biodata siswa, pas foto, ekspor biodata DOCX/ZIP, unduh daftar Excel/TXT/DOCX, serta impor siswa massal.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openNewStudent}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2F6F5E] px-4 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#25594B]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah Siswa</span>
            </button>
            {students.length > 0 && (
              <button
                type="button"
                onClick={() => void handleBulkExportBiodataZip(selectedCount > 0)}
                disabled={exportingBulkBiodata}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3.5 py-2 text-xs font-medium text-[#1F2421] whitespace-nowrap shrink-0 hover:bg-[#F2EFE9] disabled:opacity-50 dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
              >
                <FileArchive className="h-3.5 w-3.5 text-[#C97A2B] dark:text-[#E89D4F]" />
                <span>
                  {exportingBulkBiodata
                    ? 'Mengemas ZIP...'
                    : selectedCount > 0
                      ? `Biodata Terpilih ZIP (${selectedCount})`
                      : 'Biodata Kelas (ZIP)'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={filteredStudents.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3.5 py-2 text-xs font-medium text-[#1F2421] whitespace-nowrap shrink-0 hover:bg-[#F2EFE9] disabled:opacity-50 dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
              <span>Unduh Excel</span>
            </button>
            <button
              type="button"
              onClick={handleExportTxt}
              disabled={filteredStudents.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3.5 py-2 text-xs font-medium text-[#1F2421] whitespace-nowrap shrink-0 hover:bg-[#F2EFE9] disabled:opacity-50 dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Unduh TXT</span>
            </button>
            <button
              type="button"
              onClick={handleExportDocx}
              disabled={exportingDocx}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3.5 py-2 text-xs font-medium text-[#1F2421] whitespace-nowrap shrink-0 hover:bg-[#F2EFE9] disabled:opacity-50 dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
            >
              {exportingDocx ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>{exportingDocx ? 'Menyiapkan DOCX...' : 'Unduh DOCX'}</span>
            </button>
          </div>
        </div>

        {/* Clean 4-column Hairline Summary Strip (no nested cards) */}
        <div className="mt-5 grid grid-cols-2 divide-y divide-[#E4DFD5] border-t border-[#E4DFD5] pt-4 sm:grid-cols-4 sm:divide-x sm:divide-y-0 dark:divide-[#2C342F] dark:border-[#2C342F]">
          <div className="pb-3 sm:pr-5 sm:pb-0">
            <p className="text-xs text-[#5C645E] dark:text-[#A3AFA8]">Siswa Terfilter</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#1F2421] dark:text-[#EDF1EE]">
              {stats.total} Siswa
            </p>
          </div>
          <div className="py-3 sm:px-5 sm:py-0">
            <p className="text-xs text-[#5C645E] dark:text-[#A3AFA8]">Laki-laki (L)</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#2F6F5E] dark:text-[#57B89E]">
              {stats.boys}
            </p>
          </div>
          <div className="pt-3 sm:px-5 sm:pt-0">
            <p className="text-xs text-[#5C645E] dark:text-[#A3AFA8]">Perempuan (P)</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#C97A2B] dark:text-[#E89D4F]">
              {stats.girls}
            </p>
          </div>
          <div className="pt-3 sm:pl-5 sm:pt-0">
            <p className="text-xs text-[#5C645E] dark:text-[#A3AFA8]">Rombel Aktif</p>
            <p className="mt-1 truncate text-base font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
              {activeRombelLabel}
            </p>
          </div>
        </div>
      </section>

      {/* Bulk Import Strip */}
      <section className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-5 dark:border-[#2C342F] dark:bg-[#181D1A]">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
              Impor Data Siswa dari Excel (.xlsx/.xls/.csv) atau TXT
            </h3>
            <p className="text-xs text-[#5C645E] dark:text-[#A3AFA8]">
              Unggah file Excel atau teks (dipisah Tab, Koma, Pipa, atau daftar nama per baris) untuk ditinjau sebelum disimpan.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadSampleExcel}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-xs font-medium text-[#5C645E] whitespace-nowrap hover:text-[#1F2421] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Contoh Excel</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadSampleTxt}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-xs font-medium text-[#5C645E] whitespace-nowrap hover:text-[#1F2421] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Contoh TXT</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv,.txt"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleSelectImportFile(file);
                }
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2F6F5E] bg-[#EAF2EF] px-3.5 py-2 text-xs font-semibold text-[#2F6F5E] whitespace-nowrap hover:bg-[#DCEBE5] dark:border-[#57B89E]/50 dark:bg-[#1D2D27] dark:text-[#57B89E] dark:hover:bg-[#253B33]"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Pilih File Excel / TXT</span>
            </button>
          </div>
        </div>
      </section>

      {/* Filter Toolbar & Student Table */}
      <section className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] dark:border-[#2C342F] dark:bg-[#181D1A]">
        <div className="flex flex-col gap-3 border-b border-[#E4DFD5] p-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between dark:border-[#2C342F]">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#5C645E] dark:text-[#A3AFA8]">
              <Filter className="h-3.5 w-3.5" />
              <span>Filter:</span>
            </div>
            <select
              value={selectedRombel}
              onChange={(e) => setSelectedRombel(e.target.value)}
              className="rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-1.5 text-xs font-medium text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE]"
            >
              <option value="ALL">Semua Rombel ({students.length})</option>
              {rombelOptions.map((rombel) => (
                <option key={rombel} value={rombel}>
                  Rombel: {rombel}
                </option>
              ))}
            </select>

            <select
              value={selectedGender}
              onChange={(e) => setSelectedGender(e.target.value as 'all' | 'L' | 'P')}
              className="rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-1.5 text-xs font-medium text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE]"
            >
              <option value="all">Semua Gender</option>
              <option value="L">Laki-laki (L)</option>
              <option value="P">Perempuan (P)</option>
            </select>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-1.5 text-xs font-medium text-[#1F2421] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE]">
              <input
                type="checkbox"
                checked={activeOnly}
                onChange={(e) => setActiveOnly(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-[#2F6F5E]"
              />
              <span>Hanya Siswa Aktif</span>
            </label>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#5C645E] dark:text-[#A3AFA8]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama, NIPD, NIK, wali..."
              className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] py-1.5 pr-3 pl-8 text-xs text-[#1F2421] placeholder:text-[#8E9690] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE]"
            />
          </div>
        </div>

        {selectedCount > 0 && (
          <div className="flex flex-col justify-between gap-3 border-b border-[#E4DFD5] bg-[#EAF2EF]/75 px-4 py-3 sm:flex-row sm:items-center dark:border-[#2C342F] dark:bg-[#1D2D27]/75">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
              <CheckCircle2 className="h-4 w-4 text-[#2F6F5E] dark:text-[#57B89E]" />
              <span className="tabular-nums">{selectedCount} siswa terpilih</span>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="ml-1 text-[11px] font-medium text-[#5C645E] underline-offset-2 hover:text-[#1F2421] hover:underline dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]"
              >
                Batal pilih
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={batchUpdatingStatus}
                onClick={() => void handleBatchStatus(true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#2F6F5E]/40 bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#2F6F5E] whitespace-nowrap shrink-0 hover:bg-[#F2EFE9] disabled:opacity-50 dark:border-[#57B89E]/40 dark:bg-[#181D1A] dark:text-[#57B89E] dark:hover:bg-[#202622]"
              >
                <UserCheck className="h-3.5 w-3.5" />
                <span>Aktifkan</span>
              </button>
              <button
                type="button"
                disabled={batchUpdatingStatus}
                onClick={() => void handleBatchStatus(false)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#5C645E] whitespace-nowrap shrink-0 hover:bg-[#F2EFE9] hover:text-[#1F2421] disabled:opacity-50 dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#A3AFA8] dark:hover:bg-[#202622] dark:hover:text-[#EDF1EE]"
              >
                <UserX className="h-3.5 w-3.5" />
                <span>Nonaktifkan</span>
              </button>
              <button
                type="button"
                disabled={exportingBulkBiodata}
                onClick={() => void handleBulkExportBiodataZip(true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#1F2421] whitespace-nowrap shrink-0 hover:bg-[#F2EFE9] disabled:opacity-50 dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:hover:bg-[#202622]"
              >
                <FileArchive className="h-3.5 w-3.5 text-[#C97A2B] dark:text-[#E89D4F]" />
                <span>{exportingBulkBiodata ? 'Mengemas ZIP...' : `Ekspor ZIP (${selectedCount})`}</span>
              </button>
              <button
                type="button"
                disabled={batchDeleting}
                onClick={() => setBatchDeleteConfirmOpen(true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#B91C1C] px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap shrink-0 hover:bg-[#991B1B] disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Hapus Terpilih ({selectedCount})</span>
              </button>
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E4DFD5] bg-[#FAF8F4] text-xs font-semibold text-[#5C645E] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#A3AFA8]">
                <th className="w-10 px-3 py-3 text-center">
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    onChange={toggleSelectAllFiltered}
                    disabled={filteredStudents.length === 0}
                    aria-label="Pilih semua siswa terfilter"
                    className="h-4 w-4 cursor-pointer rounded accent-[#2F6F5E]"
                  />
                </th>
                <th className="w-12 px-3 py-3 text-center">No</th>
                <th className="px-4 py-3">Nama Siswa &amp; Panggilan</th>
                <th className="w-28 px-3 py-3">L/P &amp; Rombel</th>
                <th className="px-4 py-3">NIPD / NIK</th>
                <th className="px-4 py-3">Tempat, Tgl Lahir</th>
                <th className="px-4 py-3">Orang Tua / Wali</th>
                <th className="px-4 py-3">Alamat / Catatan</th>
                <th className="w-32 px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4DFD5] dark:divide-[#2C342F]">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-12 text-center">
                    <div className="mx-auto flex max-w-sm flex-col items-center gap-2 text-[#5C645E] dark:text-[#A3AFA8]">
                      <Users className="h-8 w-8 opacity-45" />
                      <p className="text-sm font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        {students.length === 0
                          ? 'Belum ada data siswa terdaftar'
                          : 'Tidak ada data siswa yang sesuai filter'}
                      </p>
                      <p className="text-xs">
                        {students.length === 0
                          ? 'Mulai dengan menambah siswa baru atau mengimpor daftar siswa dari berkas Excel maupun TXT.'
                          : 'Ubah filter rombel/pencarian di atas untuk menampilkan siswa lainnya.'}
                      </p>
                      {students.length === 0 && (
                        <button
                          type="button"
                          onClick={openNewStudent}
                          className="mt-2 rounded-lg bg-[#2F6F5E] px-4 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-[#25594B]"
                        >
                          Tambah Siswa Pertama
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredStudents.map((s, idx) => {
                  const isRowSelected = selectedIds.has(s.id);
                  return (
                  <tr
                    key={s.id}
                    className={`transition-colors ${
                      isRowSelected
                        ? 'bg-[#EAF2EF]/50 dark:bg-[#1D2D27]/45'
                        : 'hover:bg-[#FAF8F4]/70 dark:hover:bg-[#202622]/70'
                    }`}
                  >
                    <td className="px-3 py-3 align-top text-center">
                      <input
                        type="checkbox"
                        checked={isRowSelected}
                        onChange={() => toggleSelectOne(s.id)}
                        aria-label={`Pilih ${s.fullName}`}
                        className="mt-0.5 h-4 w-4 cursor-pointer rounded accent-[#2F6F5E]"
                      />
                    </td>
                    <td className="px-3 py-3 align-top text-center font-mono tabular-nums text-[#5C645E] dark:text-[#A3AFA8]">
                      {String(idx + 1).padStart(2, '0')}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <p className="font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                        {s.fullName}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#5C645E] dark:text-[#A3AFA8]">
                        Panggilan: {s.nickname}
                        {s.isActive === false ? ' · Nonaktif' : ''}
                      </p>
                    </td>
                    <td className="px-3 py-3 align-top text-[#1F2421] dark:text-[#EDF1EE]">
                      <p className="font-medium">
                        {s.gender === 'L' ? 'Laki-laki (L)' : 'Perempuan (P)'}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#5C645E] dark:text-[#A3AFA8]">
                        {s.ageGroup || '-'}
                      </p>
                    </td>
                    <td className="px-4 py-3 align-top font-mono text-[11px] tabular-nums text-[#1F2421] dark:text-[#EDF1EE]">
                      <div>{s.nipd ? `NIPD: ${s.nipd}` : 'NIPD: -'}</div>
                      <div className="mt-0.5 text-[#5C645E] dark:text-[#A3AFA8]">
                        {s.nik ? `NIK: ${s.nik}` : 'NIK: -'}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top text-[#1F2421] dark:text-[#EDF1EE]">
                      {[s.birthPlace, formatDisplayDate(s.birthDate)]
                        .filter((v) => v && v !== '-')
                        .join(', ') || '-'}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <p className="font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        {s.parentName || s.fatherName || s.motherName || '-'}
                      </p>
                      {s.parentPhone && (
                        <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[#5C645E] dark:text-[#A3AFA8]">
                          {s.parentPhone}
                        </p>
                      )}
                    </td>
                    <td className="max-w-[200px] px-4 py-3 align-top text-[11px] text-[#5C645E] dark:text-[#A3AFA8]">
                      <p className="truncate">{s.parentAddress || '-'}</p>
                      {s.specialNotes && (
                        <p className="mt-0.5 truncate italic">{s.specialNotes}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right align-top whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openBiodataPreview(s)}
                        className="mr-1 rounded-md p-1.5 text-[#2F6F5E] hover:bg-[#F2EFE9] dark:text-[#57B89E] dark:hover:bg-[#29312C]"
                        title={`Ekspor Biodata DOCX / PDF ${s.nickname}`}
                        aria-label={`Ekspor Biodata ${s.nickname}`}
                      >
                        <FileText className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditStudent(s)}
                        className="mr-1 rounded-md p-1.5 text-[#5C645E] hover:bg-[#F2EFE9] hover:text-[#1F2421] dark:text-[#A3AFA8] dark:hover:bg-[#29312C] dark:hover:text-[#EDF1EE]"
                        title={`Sunting ${s.nickname}`}
                        aria-label={`Sunting ${s.nickname}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(s)}
                        className="rounded-md p-1.5 text-[#5C645E] hover:bg-[#FEE2E2] hover:text-[#B91C1C] dark:text-[#A3AFA8] dark:hover:bg-red-950/60 dark:hover:text-[#F87171]"
                        title={`Hapus ${s.nickname}`}
                        aria-label={`Hapus ${s.nickname}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal Tambah / Sunting Siswa (Buku Induk Lengkap) */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2421]/45 p-4 dark:bg-black/70">
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] dark:border-[#2C342F] dark:bg-[#181D1A]">
            <div className="flex items-center justify-between border-b border-[#E4DFD5] px-6 py-4 dark:border-[#2C342F]">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                  {editingStudent ? 'Sunting Buku Induk Siswa' : 'Tambah Siswa Baru (Buku Induk)'}
                </h3>
                <p className="text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                  Isian lengkap sesuai standar lembar Buku Induk PAUD.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-[#5C645E] hover:bg-[#F2EFE9] dark:text-[#A3AFA8] dark:hover:bg-[#29312C] dark:hover:text-[#EDF1EE]"
                aria-label="Tutup form siswa"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveStudent} className="space-y-5 overflow-y-auto p-6">
              {/* A. Keterangan Peserta Didik */}
              <div className="space-y-3">
                <p className="text-xs font-semibold text-[#2F6F5E] dark:text-[#57B89E]">
                  A. Keterangan Peserta Didik
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Nama Lengkap
                    </label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Nama Panggilan
                    </label>
                    <input
                      type="text"
                      value={nickname}
                      onChange={(e) => setNickname(e.target.value)}
                      required
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Nomor Induk (NIPD / NISN)
                    </label>
                    <input
                      type="text"
                      value={nipd}
                      onChange={(e) => setNipd(e.target.value)}
                      placeholder="2026001"
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-sm tabular-nums text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      NIK Anak
                    </label>
                    <input
                      type="text"
                      value={nik}
                      onChange={(e) => setNik(e.target.value)}
                      placeholder="3374..."
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-sm tabular-nums text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Jenis Kelamin
                    </label>
                    <select
                      value={gender}
                      onChange={(e) => setGender(e.target.value as 'L' | 'P')}
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                    >
                      <option value="L">Laki-laki</option>
                      <option value="P">Perempuan</option>
                    </select>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Tempat Lahir
                    </label>
                    <input
                      type="text"
                      value={birthPlace}
                      onChange={(e) => setBirthPlace(e.target.value)}
                      placeholder="Semarang"
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Tanggal Lahir
                    </label>
                    <input
                      type="date"
                      value={birthDate}
                      onChange={(e) => setBirthDate(e.target.value)}
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-sm tabular-nums text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Rombel / Kelompok Usia
                    </label>
                    <input
                      type="text"
                      list="student-rombel-choices"
                      value={ageGroup}
                      onChange={(e) => setAgeGroup(e.target.value)}
                      placeholder="cth: 5-6 Tahun / Kelompok B"
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                    />
                    <datalist id="student-rombel-choices">
                      {formRombelChoices.map((choice) => (
                        <option key={choice} value={choice} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Agama
                    </label>
                    <input
                      type="text"
                      value={religion}
                      onChange={(e) => setReligion(e.target.value)}
                      placeholder="Islam"
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Kewarganegaraan
                    </label>
                    <select
                      value={citizenship}
                      onChange={(e) => setCitizenship(e.target.value)}
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                    >
                      <option value="WNI">WNI</option>
                      <option value="WNA">WNA</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Bahasa Sehari-hari di Keluarga
                    </label>
                    <input
                      type="text"
                      value={homeLanguage}
                      onChange={(e) => setHomeLanguage(e.target.value)}
                      placeholder="Bahasa Indonesia & Jawa"
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Anak Ke
                    </label>
                    <input
                      type="text"
                      value={childOrder}
                      onChange={(e) => setChildOrder(e.target.value)}
                      placeholder="1"
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-sm tabular-nums text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Saudara Kandung
                    </label>
                    <input
                      type="text"
                      value={siblingsBiological}
                      onChange={(e) => setSiblingsBiological(e.target.value)}
                      placeholder="1"
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-sm tabular-nums text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Saudara Tiri
                    </label>
                    <input
                      type="text"
                      value={siblingsStep}
                      onChange={(e) => setSiblingsStep(e.target.value)}
                      placeholder="0"
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-sm tabular-nums text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Saudara Angkat
                    </label>
                    <input
                      type="text"
                      value={siblingsAdopted}
                      onChange={(e) => setSiblingsAdopted(e.target.value)}
                      placeholder="0"
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-sm tabular-nums text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                    />
                  </div>
                </div>

                {/* Keadaan Jasmani & Tempat Tinggal */}
                <div className="grid gap-3 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Berat Badan Awal (kg)
                    </label>
                    <input
                      type="text"
                      value={weightKg}
                      onChange={(e) => setWeightKg(e.target.value)}
                      placeholder="18.5"
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-sm tabular-nums text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Tinggi Badan Awal (cm)
                    </label>
                    <input
                      type="text"
                      value={heightCm}
                      onChange={(e) => setHeightCm(e.target.value)}
                      placeholder="110"
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-sm tabular-nums text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Golongan Darah
                    </label>
                    <select
                      value={bloodType}
                      onChange={(e) => setBloodType(e.target.value)}
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                    >
                      <option value="">-- Belum diisi --</option>
                      <option value="A">A</option>
                      <option value="B">B</option>
                      <option value="O">O</option>
                      <option value="AB">AB</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Jarak ke Sekolah
                    </label>
                    <input
                      type="text"
                      value={distanceToSchool}
                      onChange={(e) => setDistanceToSchool(e.target.value)}
                      placeholder="1,2 km"
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Penyakit yang Pernah Diderita
                    </label>
                    <input
                      type="text"
                      value={pastIllnesses}
                      onChange={(e) => setPastIllnesses(e.target.value)}
                      placeholder="Tidak ada / Alergi debu ringan"
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Bertempat Tinggal Pada
                    </label>
                    <select
                      value={livingArrangement}
                      onChange={(e) => setLivingArrangement(e.target.value)}
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                    >
                      <option value="Orang tua">Orang tua</option>
                      <option value="Wali">Wali</option>
                      <option value="Asrama">Asrama</option>
                      <option value="Menumpang">Menumpang</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                    Pas Foto Anak ({'{{foto_anak}}'}) — Opsional untuk Rapor/Biodata DOCX
                  </label>
                  <div className="flex items-center gap-2">
                    <select
                      value={photoFileId}
                      onChange={(e) => setPhotoFileId(e.target.value)}
                      className="min-w-0 flex-1 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                    >
                      <option value="">-- Belum dipilih --</option>
                      {imageFiles.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.fileName}
                        </option>
                      ))}
                    </select>
                    <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-xs font-medium text-[#1F2421] whitespace-nowrap hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]">
                      <Upload className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
                      <span>{uploadingPhoto ? 'Mengunggah...' : 'Unggah Foto'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg"
                        className="hidden"
                        disabled={uploadingPhoto}
                        onChange={(e) => {
                          const chosen = e.target.files?.[0];
                          e.currentTarget.value = '';
                          handleUploadStudentPhoto(chosen);
                        }}
                      />
                    </label>
                  </div>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 pt-1 text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#2F6F5E]"
                  />
                  <span>Siswa berstatus aktif (ditampilkan di absensi harian)</span>
                </label>
              </div>

              {/* B. Keterangan Orang Tua / Wali */}
              <div className="space-y-3 border-t border-[#E4DFD5] pt-4 dark:border-[#2C342F]">
                <p className="text-xs font-semibold text-[#2F6F5E] dark:text-[#57B89E]">
                  B. Keterangan Orang Tua / Wali Peserta Didik
                </p>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Nama Ayah Kandung
                    </label>
                    <input
                      type="text"
                      value={fatherName}
                      onChange={(e) => setFatherName(e.target.value)}
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Pendidikan Ayah
                    </label>
                    <input
                      type="text"
                      value={fatherEducation}
                      onChange={(e) => setFatherEducation(e.target.value)}
                      placeholder="SMA / D3 / S1"
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Pekerjaan Ayah
                    </label>
                    <input
                      type="text"
                      value={fatherJob}
                      onChange={(e) => setFatherJob(e.target.value)}
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Nama Ibu Kandung
                    </label>
                    <input
                      type="text"
                      value={motherName}
                      onChange={(e) => setMotherName(e.target.value)}
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Pendidikan Ibu
                    </label>
                    <input
                      type="text"
                      value={motherEducation}
                      onChange={(e) => setMotherEducation(e.target.value)}
                      placeholder="SMA / D3 / S1"
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Pekerjaan Ibu
                    </label>
                    <input
                      type="text"
                      value={motherJob}
                      onChange={(e) => setMotherJob(e.target.value)}
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Nama Orang Tua / Wali Utama (Ringkas)
                    </label>
                    <input
                      type="text"
                      value={parentName}
                      onChange={(e) => setParentName(e.target.value)}
                      placeholder="Bpk. Hendra / Ibu Siti"
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Nomor Telepon / HP Orang Tua
                    </label>
                    <input
                      type="text"
                      value={parentPhone}
                      onChange={(e) => setParentPhone(e.target.value)}
                      placeholder="0812-3456-7890"
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-sm tabular-nums text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                    />
                  </div>
                </div>

                {/* Wali Peserta Didik (Jika ada) */}
                <div className="border-t border-dashed border-[#E4DFD5] pt-3 dark:border-[#2C342F]">
                  <p className="mb-2 text-xs font-medium text-[#5C645E] dark:text-[#A3AFA8]">
                    Wali Peserta Didik (Isi jika anak tinggal bersama wali)
                  </p>
                  <div className="grid gap-3 sm:grid-cols-4">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        Nama Wali
                      </label>
                      <input
                        type="text"
                        value={guardianName}
                        onChange={(e) => setGuardianName(e.target.value)}
                        placeholder="Nama wali"
                        className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        Hubungan Keluarga
                      </label>
                      <input
                        type="text"
                        value={guardianRelation}
                        onChange={(e) => setGuardianRelation(e.target.value)}
                        placeholder="Nenek / Paman"
                        className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        Pendidikan Tertinggi
                      </label>
                      <input
                        type="text"
                        value={guardianEducation}
                        onChange={(e) => setGuardianEducation(e.target.value)}
                        placeholder="SMA / S1"
                        className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        Pekerjaan Wali
                      </label>
                      <input
                        type="text"
                        value={guardianJob}
                        onChange={(e) => setGuardianJob(e.target.value)}
                        placeholder="Wiraswasta"
                        className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* C. Alamat Rumah & Catatan Khusus */}
              <div className="space-y-3 border-t border-[#E4DFD5] pt-4 dark:border-[#2C342F]">
                <p className="text-xs font-semibold text-[#2F6F5E] dark:text-[#57B89E]">
                  C. Alamat Rumah &amp; Catatan Khusus
                </p>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                    Nama Jalan / Desa / RT-RW
                  </label>
                  <input
                    type="text"
                    value={parentAddress}
                    onChange={(e) => setParentAddress(e.target.value)}
                    placeholder="Jl. Kenanga No. 5, RT 02/RW 04"
                    className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Kecamatan
                    </label>
                    <input
                      type="text"
                      value={parentDistrict}
                      onChange={(e) => setParentDistrict(e.target.value)}
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Kabupaten / Kota
                    </label>
                    <input
                      type="text"
                      value={parentCity}
                      onChange={(e) => setParentCity(e.target.value)}
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Provinsi
                    </label>
                    <input
                      type="text"
                      value={parentProvince}
                      onChange={(e) => setParentProvince(e.target.value)}
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      Kode Pos
                    </label>
                    <input
                      type="text"
                      value={parentPostalCode}
                      onChange={(e) => setParentPostalCode(e.target.value)}
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-sm tabular-nums text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                    />
                  </div>
                </div>
              </div>

              <div className="border-t border-[#E4DFD5] pt-4 dark:border-[#2C342F]">
                <label className="mb-1 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                  Catatan Minat, Kesehatan, atau Kebutuhan Khusus
                </label>
                <textarea
                  rows={2}
                  value={specialNotes}
                  onChange={(e) => setSpecialNotes(e.target.value)}
                  className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                />
              </div>

              <div className="flex justify-end gap-3 border-t border-[#E4DFD5] pt-4 dark:border-[#2C342F]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-[#E4DFD5] px-4 py-2 text-sm font-medium text-[#1F2421] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingStudent}
                  className="rounded-lg bg-[#2F6F5E] px-4 py-2 text-sm font-medium text-white hover:bg-[#25594B] disabled:opacity-60"
                >
                  {savingStudent ? 'Menyimpan...' : 'Simpan Data'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Siswa */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2421]/45 p-4 dark:bg-black/70">
          <div className="w-full max-w-md rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-6 dark:border-[#2C342F] dark:bg-[#181D1A]">
            <h3 className="font-display text-base font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
              Hapus Data Siswa?
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-[#5C645E] dark:text-[#A3AFA8]">
              Anda akan menghapus data <strong className="text-[#1F2421] dark:text-[#EDF1EE]">{deleteTarget.fullName}</strong> beserta catatan absensi, asesmen, dan rapornya. Tindakan ini tidak dapat dibatalkan.
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deletingStudent}
                className="rounded-lg border border-[#E4DFD5] px-4 py-2 text-xs font-medium text-[#1F2421] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteStudent}
                disabled={deletingStudent}
                className="rounded-lg bg-[#B91C1C] px-4 py-2 text-xs font-medium text-white hover:bg-[#991B1B] disabled:opacity-60"
              >
                {deletingStudent ? 'Menghapus...' : 'Ya, Hapus Siswa'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Massal Terpilih */}
      {batchDeleteConfirmOpen && selectedCount > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2421]/45 p-4 dark:bg-black/70">
          <div className="w-full max-w-md rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-6 dark:border-[#2C342F] dark:bg-[#181D1A]">
            <h3 className="font-display text-base font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
              Hapus {selectedCount} Siswa Terpilih?
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-[#5C645E] dark:text-[#A3AFA8]">
              Anda akan menghapus <strong className="text-[#1F2421] dark:text-[#EDF1EE]">{selectedCount} data peserta didik</strong> beserta catatan absensi, asesmen, jurnal ibadah, dan rapornya. Tindakan ini tidak dapat dibatalkan.
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setBatchDeleteConfirmOpen(false)}
                disabled={batchDeleting}
                className="rounded-lg border border-[#E4DFD5] px-4 py-2 text-xs font-medium text-[#1F2421] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmBatchDelete()}
                disabled={batchDeleting}
                className="rounded-lg bg-[#B91C1C] px-4 py-2 text-xs font-medium text-white hover:bg-[#991B1B] disabled:opacity-60"
              >
                {batchDeleting ? 'Menghapus...' : `Ya, Hapus (${selectedCount})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Pratinjau & Ekspor Biodata DOCX */}
      {biodataStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2421]/50 p-4 dark:bg-black/75 print:static print:block print:bg-transparent print:p-0">
          <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-[#E4DFD5] bg-[#FAF8F4] dark:border-[#2C342F] dark:bg-[#111513] print:max-h-none print:border-none print:bg-white">
            <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-[#E4DFD5] bg-[#FFFFFF] px-5 py-3.5 dark:border-[#2C342F] dark:bg-[#181D1A]">
              <div>
                <h3 className="font-display text-base font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                  Biodata &amp; Rekap — {biodataStudent.fullName}
                </h3>
                <p className="text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                  Dihasilkan langsung dari Template Biodata DOCX aktif.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!biodataBlob || biodataLoading}
                  onClick={() => {
                    if (biodataBlob) {
                      triggerBlobDownload(biodataBlob, biodataFileName);
                      onNotify(`Biodata DOCX ${biodataStudent.nickname} diunduh.`);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#1F2421] whitespace-nowrap hover:bg-[#F2EFE9] disabled:opacity-60 dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
                >
                  <Download className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
                  <span>Unduh DOCX</span>
                </button>
                <button
                  type="button"
                  disabled={archivingBiodata || biodataLoading}
                  onClick={handleArchiveBiodata}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#1F2421] whitespace-nowrap hover:bg-[#F2EFE9] disabled:opacity-60 dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
                >
                  <Archive className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
                  <span>{archivingBiodata ? 'Mengarsipkan...' : 'Arsipkan ke Telegram'}</span>
                </button>
                <button
                  type="button"
                  disabled={biodataLoading || Boolean(biodataError)}
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2F6F5E] px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap hover:bg-[#25594B] disabled:opacity-60"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Cetak / Simpan PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBiodataStudent(null)}
                  className="rounded-lg border border-[#E4DFD5] p-1.5 text-[#5C645E] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:text-[#A3AFA8] dark:hover:bg-[#29312C] dark:hover:text-[#EDF1EE]"
                  aria-label="Tutup pratinjau biodata"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 print:overflow-visible print:p-0">
              <DocxPreviewSheet
                docxBlob={biodataBlob}
                loading={biodataLoading}
                error={biodataError}
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal Pratinjau Impor */}
      {importPreviewRows && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs sm:p-6">
          <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] shadow-xl dark:border-[#2C342F] dark:bg-[#181D1A]">
            <div className="flex items-start justify-between gap-4 border-b border-[#E4DFD5] px-5 py-4 dark:border-[#2C342F]">
              <div>
                <h3 className="text-base font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                  Pratinjau Impor Data Siswa
                </h3>
                <p className="mt-0.5 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                  Berkas:{' '}
                  <span className="font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                    {importFileName}
                  </span>{' '}
                  · {importPreviewRows.length} baris terdeteksi ({previewSummary.create} baru,{' '}
                  {previewSummary.update} perbarui, {previewSummary.skip} dilewati).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportPreviewRows(null)}
                disabled={committingImport}
                className="rounded-lg p-1.5 text-[#5C645E] hover:bg-[#FAF8F4] dark:text-[#A3AFA8] dark:hover:bg-[#202622]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-col gap-3 border-b border-[#E4DFD5] bg-[#FAF8F4] px-5 py-3 sm:flex-row sm:items-center sm:justify-between dark:border-[#2C342F] dark:bg-[#202622]">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="font-medium text-[#5C645E] dark:text-[#A3AFA8]">
                  Rombel bawaan (jika kosong di file):
                </label>
                <input
                  type="text"
                  value={importDefaultRombel}
                  onChange={(e) => handleApplyDefaultRombelToPreview(e.target.value)}
                  className="w-40 rounded-md border border-[#E4DFD5] bg-[#FFFFFF] px-2.5 py-1 text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE]"
                  placeholder="cth: 5-6 Tahun / Kelompok B"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAllPreviewAction('activate_matched')}
                  className="rounded-md border border-[#E4DFD5] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#1F2421] whitespace-nowrap hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE]"
                >
                  Otomatis (Cocok = Perbarui)
                </button>
                <button
                  type="button"
                  onClick={() => setAllPreviewAction('all_create')}
                  className="rounded-md border border-[#E4DFD5] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#1F2421] whitespace-nowrap hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE]"
                >
                  Semua Tambah Baru
                </button>
                <button
                  type="button"
                  onClick={() => setAllPreviewAction('all_skip')}
                  className="rounded-md border border-[#E4DFD5] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#5C645E] whitespace-nowrap hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#A3AFA8]"
                >
                  Lewati Semua
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto">
              <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-[#E4DFD5] bg-[#FFFFFF] text-[11px] font-semibold text-[#5C645E] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#A3AFA8]">
                  <tr>
                    <th className="w-12 px-4 py-2.5 text-center">No</th>
                    <th className="px-3 py-2.5">Nama Siswa</th>
                    <th className="w-20 px-3 py-2.5 text-center">L/P</th>
                    <th className="w-36 px-3 py-2.5">Rombel</th>
                    <th className="px-3 py-2.5">NIPD / NIK</th>
                    <th className="px-3 py-2.5">Orang Tua / HP</th>
                    <th className="w-44 px-4 py-2.5">Aksi Impor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4DFD5] dark:divide-[#2C342F]">
                  {importPreviewRows.map((row, idx) => (
                    <tr
                      key={row.rowKey}
                      className={
                        row.action === 'skip'
                          ? 'bg-[#FAF8F4]/60 opacity-55 dark:bg-[#202622]/40'
                          : 'hover:bg-[#FAF8F4] dark:hover:bg-[#202622]'
                      }
                    >
                      <td className="px-4 py-2.5 text-center font-mono tabular-nums text-[#5C645E] dark:text-[#A3AFA8]">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          type="text"
                          value={row.fullName}
                          onChange={(e) =>
                            updatePreviewRow(row.rowKey, { fullName: e.target.value })
                          }
                          className="w-full rounded border border-transparent bg-transparent px-1.5 py-0.5 font-semibold text-[#1F2421] focus:border-[#2F6F5E] focus:bg-[#FFFFFF] focus:outline-none dark:text-[#EDF1EE] dark:focus:bg-[#181D1A]"
                        />
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 px-1.5 text-[11px] text-[#5C645E] dark:text-[#A3AFA8]">
                          <span>
                            Panggilan: {row.nickname} · {row.citizenship || 'WNI'}
                            {row.weightKg || row.heightCm
                              ? ` · BB ${row.weightKg || '-'} kg / TB ${row.heightCm || '-'} cm`
                              : ''}
                            {row.bloodType ? ` · Gol. ${row.bloodType}` : ''}
                          </span>
                          {row.matchedStudent && (
                            <span className="font-medium text-[#C97A2B] dark:text-[#E89D4F]">
                              · Cocok: {row.matchReason}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <select
                          value={row.gender}
                          onChange={(e) =>
                            updatePreviewRow(row.rowKey, {
                              gender: e.target.value as 'L' | 'P',
                            })
                          }
                          className="rounded border border-[#E4DFD5] bg-[#FAF8F4] px-2 py-1 text-xs font-medium text-[#1F2421] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE]"
                        >
                          <option value="L">L</option>
                          <option value="P">P</option>
                        </select>
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          type="text"
                          value={row.ageGroup}
                          onChange={(e) =>
                            updatePreviewRow(row.rowKey, {
                              ageGroup: e.target.value,
                              hasExplicitAgeGroup: true,
                            })
                          }
                          className="w-full rounded border border-[#E4DFD5] bg-[#FAF8F4] px-2 py-1 text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE]"
                        />
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] tabular-nums text-[#5C645E] dark:text-[#A3AFA8]">
                        <div>{row.nipd || '-'}</div>
                        <div>{row.nik || ''}</div>
                      </td>
                      <td className="px-3 py-2.5 text-[11px] text-[#5C645E] dark:text-[#A3AFA8]">
                        <div className="font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                          {row.parentName || '-'}
                        </div>
                        {row.parentPhone && <div>{row.parentPhone}</div>}
                        {(row.livingArrangement || row.guardianName) && (
                          <div className="truncate text-[10px]">
                            {[row.livingArrangement, row.guardianName ? `Wali: ${row.guardianName}` : '']
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <select
                          value={row.action}
                          onChange={(e) =>
                            updatePreviewRow(row.rowKey, {
                              action: e.target.value as ImportAction,
                            })
                          }
                          className={`w-full rounded-md border px-2.5 py-1 text-xs font-medium focus:outline-none ${
                            row.action === 'create'
                              ? 'border-[#2F6F5E]/40 bg-[#EAF2EF] text-[#2F6F5E] dark:border-[#57B89E]/40 dark:bg-[#1D2D27] dark:text-[#57B89E]'
                              : row.action === 'update'
                              ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-300'
                              : 'border-[#E4DFD5] bg-[#FAF8F4] text-[#5C645E] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#A3AFA8]'
                          }`}
                        >
                          <option value="create">Tambah Baru</option>
                          {row.matchedStudent && (
                            <option value="update">Perbarui Data</option>
                          )}
                          <option value="skip">Lewati</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col justify-between gap-3 border-t border-[#E4DFD5] bg-[#FAF8F4] px-5 py-3.5 sm:flex-row sm:items-center dark:border-[#2C342F] dark:bg-[#202622]">
              <p className="text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                Akan diproses:{' '}
                <span className="font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                  {previewSummary.totalActive} siswa
                </span>{' '}
                ({previewSummary.create} tambah baru, {previewSummary.update} perbarui).
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setImportPreviewRows(null)}
                  disabled={committingImport}
                  className="rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#5C645E] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#A3AFA8]"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleCommitImport}
                  disabled={committingImport || previewSummary.totalActive === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2F6F5E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#25594B] disabled:opacity-50 dark:bg-[#2A6254] dark:hover:bg-[#327363]"
                >
                  {committingImport ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {committingImport
                      ? 'Menyimpan...'
                      : `Simpan ${previewSummary.totalActive} Data Siswa`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

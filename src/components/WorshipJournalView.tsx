import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  BookOpenCheck,
  Check,
  Copy,
  Database,
  Edit3,
  Plus,
  Save,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  Student,
  WorshipAchievement,
  WorshipCategory,
  WorshipItem,
  WorshipRecord,
} from '../types/paud';
import { api } from '../lib/api';

interface WorshipJournalViewProps {
  students: Student[];
  worshipItems: WorshipItem[];
  worshipRecords: WorshipRecord[];
  activeSemester: string;
  supabaseConfigured: boolean;
  worshipStorageMode?: 'supabase' | 'server_fallback';
  onItemSaved: (item: WorshipItem, mode?: 'supabase' | 'server_fallback') => void;
  onItemDeleted: (id: string) => void;
  onRecordsSaved: (payload: {
    worshipItemId: string;
    recordedDate: string;
    savedRecords: WorshipRecord[];
    removedStudentIds: string[];
    worshipStorageMode?: 'supabase' | 'server_fallback';
  }) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const ACHIEVEMENT_OPTIONS: Array<{
  code: WorshipAchievement;
  label: string;
  shortLabel: string;
  activeClass: string;
}> = [
  {
    code: 'BB',
    label: 'BB · Perlu Bimbingan',
    shortLabel: 'Perlu Bimbingan',
    activeClass:
      'border-[#B91C1C] bg-[#FEF2F2] text-[#991B1B] dark:border-red-700 dark:bg-red-950/60 dark:text-red-200',
  },
  {
    code: 'MB',
    label: 'MB · Mulai Mengikuti',
    shortLabel: 'Mulai Mengikuti',
    activeClass:
      'border-[#C97A2B] bg-[#FFFBEB] text-[#92400E] dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200',
  },
  {
    code: 'BSH',
    label: 'BSH · Sesuai Harapan',
    shortLabel: 'Sesuai Harapan',
    activeClass:
      'border-[#2F6F5E] bg-[#ECFDF5] text-[#1E5647] dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200',
  },
  {
    code: 'BSB',
    label: 'BSB · Lancar Mandiri',
    shortLabel: 'Lancar Mandiri',
    activeClass:
      'border-[#1D4ED8] bg-[#EFF6FF] text-[#1E40AF] dark:border-sky-700 dark:bg-sky-950/60 dark:text-sky-200',
  },
];

const CATEGORY_LABELS: Record<WorshipCategory, string> = {
  doa: 'Doa Harian',
  hafalan: 'Hafalan',
  sholat: 'Sholat',
};

const CATEGORY_ORDER: WorshipCategory[] = ['doa', 'hafalan', 'sholat'];

const SUPABASE_WORSHIP_SQL = `create table if not exists public.worship_items (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  category text not null check (category in ('sholat', 'doa', 'hafalan')),
  title text not null,
  target_note text not null default '',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.worship_items drop constraint if exists worship_items_category_check;
alter table public.worship_items
  add constraint worship_items_category_check check (category in ('sholat', 'doa', 'hafalan'));

create index if not exists idx_worship_items_owner on public.worship_items(owner_id, sort_order);

create table if not exists public.worship_records (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  student_id uuid not null references public.students(id) on delete cascade,
  worship_item_id uuid not null references public.worship_items(id) on delete cascade,
  recorded_date text not null,
  semester text not null default 'Semester 1 (Ganjil)',
  achievement text not null check (achievement in ('BB', 'MB', 'BSH', 'BSB')),
  teacher_note text not null default '',
  updated_at timestamptz not null default now(),
  unique(student_id, worship_item_id, recorded_date)
);

create index if not exists idx_worship_records_owner_date on public.worship_records(owner_id, recorded_date);
create index if not exists idx_worship_records_student on public.worship_records(owner_id, student_id);

alter table public.worship_items enable row level security;
alter table public.worship_records enable row level security;

drop policy if exists "Owner access worship_items" on public.worship_items;
create policy "Owner access worship_items" on public.worship_items
  for all using (auth.uid()::text = owner_id) with check (auth.uid()::text = owner_id);

drop policy if exists "Owner access worship_records" on public.worship_records;
create policy "Owner access worship_records" on public.worship_records
  for all using (auth.uid()::text = owner_id) with check (auth.uid()::text = owner_id);`;

function getTodayYmd(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function WorshipJournalView({
  students,
  worshipItems,
  worshipRecords,
  activeSemester,
  supabaseConfigured,
  worshipStorageMode,
  onItemSaved,
  onItemDeleted,
  onRecordsSaved,
  onNotify,
}: WorshipJournalViewProps) {
  const [subTab, setSubTab] = useState<'daily' | 'recap' | 'items'>('daily');
  const [showSqlBox, setShowSqlBox] = useState(false);
  const [sqlCopied, setSqlCopied] = useState(false);

  // Tab 1: Batch Daily Input State
  const [recordedDate, setRecordedDate] = useState(getTodayYmd);
  const [categoryFilter, setCategoryFilter] = useState<'all' | WorshipCategory>('all');
  const [selectedItemId, setSelectedItemId] = useState('');
  const [draftMap, setDraftMap] = useState<
    Record<string, { achievement: WorshipAchievement | null; teacherNote: string }>
  >({});
  const [savingBatch, setSavingBatch] = useState(false);

  // Tab 2: Student Recap State
  const [recapStudentId, setRecapStudentId] = useState(students[0]?.id || '');

  // Tab 3: Manage Items State
  const [editingItem, setEditingItem] = useState<WorshipItem | null>(null);
  const [itemFormOpen, setItemFormOpen] = useState(false);
  const [itemCategory, setItemCategory] = useState<WorshipCategory>('doa');
  const [itemTitle, setItemTitle] = useState('');
  const [itemTargetNote, setItemTargetNote] = useState('');
  const [itemIsActive, setItemIsActive] = useState(true);
  const [savingItem, setSavingItem] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingItemId, setDeletingItemId] = useState<string | null>(null);

  const activeItems = useMemo(
    () =>
      worshipItems
        .filter((item) => item.isActive)
        .filter((item) => categoryFilter === 'all' || item.category === categoryFilter)
        .slice()
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [worshipItems, categoryFilter]
  );

  useEffect(() => {
    if (activeItems.length === 0) {
      setSelectedItemId('');
      return;
    }
    if (!selectedItemId || !activeItems.some((item) => item.id === selectedItemId)) {
      setSelectedItemId(activeItems[0].id);
    }
  }, [activeItems, selectedItemId]);

  useEffect(() => {
    if (!recapStudentId && students.length > 0) {
      setRecapStudentId(students[0].id);
    }
  }, [students, recapStudentId]);

  useEffect(() => {
    const next: Record<string, { achievement: WorshipAchievement | null; teacherNote: string }> =
      {};
    for (const st of students) {
      const existing = worshipRecords.find(
        (r) =>
          r.studentId === st.id &&
          r.worshipItemId === selectedItemId &&
          r.recordedDate === recordedDate
      );
      next[st.id] = {
        achievement: existing?.achievement ?? null,
        teacherNote: existing?.teacherNote ?? '',
      };
    }
    setDraftMap(next);
  }, [students, worshipRecords, selectedItemId, recordedDate]);

  const selectedActivity = worshipItems.find((i) => i.id === selectedItemId) || null;

  const filledCount = useMemo(() => {
    return students.filter((st) => Boolean(draftMap[st.id]?.achievement)).length;
  }, [students, draftMap]);

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_WORSHIP_SQL);
      setSqlCopied(true);
      onNotify('Skrip SQL Doa, Hafalan & Sholat berhasil disalin.');
      window.setTimeout(() => setSqlCopied(false), 2500);
    } catch {
      setShowSqlBox(true);
      onNotify('Silakan salin skrip SQL dari kotak di bawah.', true);
    }
  };

  const handleSetAllAchievement = (ach: WorshipAchievement | null) => {
    setDraftMap((prev) => {
      const next = { ...prev };
      for (const st of students) {
        next[st.id] = {
          achievement: ach,
          teacherNote: prev[st.id]?.teacherNote || '',
        };
      }
      return next;
    });
  };

  const handleSaveBatch = async () => {
    if (!selectedItemId) {
      onNotify('Pilih kegiatan doa, hafalan, atau sholat terlebih dahulu.', true);
      return;
    }
    setSavingBatch(true);
    try {
      const entries = students.map((st) => ({
        studentId: st.id,
        achievement: draftMap[st.id]?.achievement ?? null,
        teacherNote: draftMap[st.id]?.teacherNote ?? '',
      }));
      const res = await api.saveWorshipBatch({
        recordedDate,
        worshipItemId: selectedItemId,
        semester: activeSemester,
        entries,
      });
      onRecordsSaved({
        worshipItemId: selectedItemId,
        recordedDate,
        savedRecords: res.savedRecords,
        removedStudentIds: res.removedStudentIds,
        worshipStorageMode: res.worshipStorageMode,
      });
      onNotify(
        `Jurnal "${selectedActivity?.title || 'Doa & Hafalan'}" tanggal ${recordedDate} berhasil disimpan (${res.savedRecords.length} anak dinilai).`
      );
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Gagal menyimpan jurnal penilaian.',
        true
      );
    } finally {
      setSavingBatch(false);
    }
  };

  const openCreateItem = (defaultCat: WorshipCategory = 'doa') => {
    setEditingItem(null);
    setItemCategory(defaultCat);
    setItemTitle('');
    setItemTargetNote('');
    setItemIsActive(true);
    setItemFormOpen(true);
  };

  const openEditItem = (item: WorshipItem) => {
    setEditingItem(item);
    setItemCategory(item.category);
    setItemTitle(item.title);
    setItemTargetNote(item.targetNote);
    setItemIsActive(item.isActive);
    setItemFormOpen(true);
  };

  const handleSaveItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!itemTitle.trim()) {
      onNotify('Nama kegiatan doa, hafalan, atau sholat wajib diisi.', true);
      return;
    }
    setSavingItem(true);
    try {
      const res = await api.saveWorshipItem({
        id: editingItem?.id,
        category: itemCategory,
        title: itemTitle.trim(),
        targetNote: itemTargetNote.trim(),
        sortOrder: editingItem?.sortOrder,
        isActive: itemIsActive,
      });
      onItemSaved(res.item, res.worshipStorageMode);
      if (!editingItem && res.item.isActive) {
        if (categoryFilter !== 'all' && categoryFilter !== res.item.category) {
          setCategoryFilter('all');
        }
        setSelectedItemId(res.item.id);
      }
      setItemFormOpen(false);
      setEditingItem(null);
      onNotify(
        editingItem
          ? `Materi "${res.item.title}" diperbarui.`
          : `Materi "${res.item.title}" ditambahkan dan siap dinilai.`
      );
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Gagal menyimpan materi doa & hafalan.';
      if (msg.includes('ALTER TABLE') || msg.includes('worship_items_category_check')) {
        setShowSqlBox(true);
      }
      onNotify(msg, true);
    } finally {
      setSavingItem(false);
    }
  };

  const handleDeleteItem = async (item: WorshipItem) => {
    setDeletingItemId(item.id);
    try {
      await api.deleteWorshipItem(item.id);
      onItemDeleted(item.id);
      setConfirmDeleteId(null);
      onNotify(`Materi "${item.title}" dihapus dari daftar.`);
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Gagal menghapus materi.',
        true
      );
    } finally {
      setDeletingItemId(null);
    }
  };

  const recapStudent = students.find((s) => s.id === recapStudentId) || null;
  const studentRecords = useMemo(
    () =>
      worshipRecords
        .filter(
          (r) =>
            r.studentId === recapStudentId &&
            (!r.semester || r.semester === activeSemester)
        )
        .slice()
        .sort((a, b) => b.recordedDate.localeCompare(a.recordedDate)),
    [worshipRecords, recapStudentId, activeSemester]
  );

  const achievementCounts = useMemo(() => {
    return studentRecords.reduce(
      (acc, rec) => {
        acc[rec.achievement] += 1;
        return acc;
      },
      { BB: 0, MB: 0, BSH: 0, BSB: 0 }
    );
  }, [studentRecords]);

  const sortedAllItems = useMemo(
    () => worshipItems.slice().sort((a, b) => a.sortOrder - b.sortOrder),
    [worshipItems]
  );

  return (
    <div className="space-y-6">
      {/* Supabase SQL Migration Banner when running on fallback or toggled manually */}
      {supabaseConfigured && (worshipStorageMode === 'server_fallback' || showSqlBox) && (
        <div className="rounded-xl border border-[#F59E0B]/40 bg-[#FFFBEB] p-4 dark:border-amber-700/60 dark:bg-amber-950/40">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <Database className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309] dark:text-amber-400" />
              <div className="text-xs leading-relaxed text-[#78350F] dark:text-amber-200">
                <p className="font-semibold text-[#92400E] dark:text-amber-300">
                  {worshipStorageMode === 'server_fallback'
                    ? 'Tabel Supabase `worship_items` & `worship_records` belum dibuat'
                    : 'Skrip SQL Pembaruan Kategori Doa, Hafalan & Sholat'}
                </p>
                <p className="mt-0.5">
                  {worshipStorageMode === 'server_fallback'
                    ? 'Sementara ini jurnal tersimpan aman di server lokal. Jalankan skrip SQL berikut di SQL Editor Supabase agar tersinkron ke database Anda.'
                    : 'Jika Anda pernah membuat tabel sebelumnya, jalankan skrip SQL ini di SQL Editor Supabase agar kategori Hafalan diizinkan.'}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={handleCopySql}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D97706]/40 bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#92400E] whitespace-nowrap hover:bg-[#FEF3C7] dark:border-amber-700/60 dark:bg-[#181D1A] dark:text-amber-200 dark:hover:bg-amber-950/60"
              >
                {sqlCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{sqlCopied ? 'Skrip Disalin' : 'Salin Skrip SQL'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowSqlBox((v) => !v)}
                className="rounded-lg border border-[#D97706]/30 bg-transparent px-3 py-1.5 text-xs font-medium text-[#92400E] whitespace-nowrap hover:bg-[#FEF3C7]/60 dark:border-amber-700/50 dark:text-amber-200 dark:hover:bg-amber-950/60"
              >
                {showSqlBox ? 'Tutup SQL' : 'Lihat SQL'}
              </button>
            </div>
          </div>

          {showSqlBox && (
            <pre className="mt-3 max-h-60 overflow-auto rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] p-3 font-mono text-[11px] leading-relaxed text-[#1F2421] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE]">
              {SUPABASE_WORSHIP_SQL}
            </pre>
          )}
        </div>
      )}

      {/* Header & Sub-Tabs */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-5 lg:flex-row lg:items-center dark:border-[#2C342F] dark:bg-[#181D1A]">
        <div>
          <h1 className="font-display text-xl font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
            Jurnal Penilaian Doa, Hafalan &amp; Sholat
          </h1>
          <p className="mt-1 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
            Nilai doa-doa harian, setoran hafalan anak, serta pembiasaan sholat satu kelas sekaligus untuk lampiran Rapor DOCX.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] p-1 dark:border-[#2C342F] dark:bg-[#202622]">
            <button
              type="button"
              onClick={() => setSubTab('daily')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                subTab === 'daily'
                  ? 'bg-[#2F6F5E] text-white'
                  : 'text-[#5C645E] hover:text-[#1F2421] dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]'
              }`}
            >
              Input Harian Kelas
            </button>
            <button
              type="button"
              onClick={() => setSubTab('recap')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                subTab === 'recap'
                  ? 'bg-[#2F6F5E] text-white'
                  : 'text-[#5C645E] hover:text-[#1F2421] dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]'
              }`}
            >
              Rekap Per Anak
            </button>
            <button
              type="button"
              onClick={() => setSubTab('items')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                subTab === 'items'
                  ? 'bg-[#2F6F5E] text-white'
                  : 'text-[#5C645E] hover:text-[#1F2421] dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]'
              }`}
            >
              Kelola Daftar ({worshipItems.length})
            </button>
          </div>

          {supabaseConfigured && worshipStorageMode === 'supabase' && (
            <button
              type="button"
              onClick={() => setShowSqlBox((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-xs font-medium text-[#5C645E] whitespace-nowrap hover:bg-[#F2EFE9] hover:text-[#1F2421] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#A3AFA8] dark:hover:bg-[#29312C] dark:hover:text-[#EDF1EE]"
            >
              <Database className="h-3.5 w-3.5" />
              <span>Panduan SQL Supabase</span>
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: INPUT HARIAN KELAS */}
      {subTab === 'daily' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-5 dark:border-[#2C342F] dark:bg-[#181D1A]">
            <div className="grid gap-4 md:grid-cols-12 md:items-end">
              <div className="md:col-span-3">
                <label className="mb-1.5 block text-xs font-medium text-[#5C645E] dark:text-[#A3AFA8]">
                  Tanggal Jurnal
                </label>
                <input
                  type="date"
                  value={recordedDate}
                  onChange={(e) => setRecordedDate(e.target.value)}
                  className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                />
              </div>

              <div className="md:col-span-4">
                <label className="mb-1.5 block text-xs font-medium text-[#5C645E] dark:text-[#A3AFA8]">
                  Filter Kategori
                </label>
                <div className="grid grid-cols-4 gap-1 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] p-1 dark:border-[#2C342F] dark:bg-[#202622]">
                  {(['all', 'doa', 'hafalan', 'sholat'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`rounded-md py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                        categoryFilter === cat
                          ? 'bg-[#2F6F5E] text-white'
                          : 'text-[#5C645E] hover:text-[#1F2421] dark:text-[#A3AFA8] dark:hover:text-[#EDF1EE]'
                      }`}
                    >
                      {cat === 'all'
                        ? 'Semua'
                        : cat === 'doa'
                          ? 'Doa'
                          : cat === 'hafalan'
                            ? 'Hafalan'
                            : 'Sholat'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="md:col-span-5">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-[#5C645E] dark:text-[#A3AFA8]">
                    Pilih Materi Doa, Hafalan / Sholat
                  </label>
                  <button
                    type="button"
                    onClick={() => openCreateItem(categoryFilter === 'all' ? 'doa' : categoryFilter)}
                    className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-[#2F6F5E] bg-[#EAF2EF] px-2.5 py-1 text-[11px] font-semibold text-[#2F6F5E] whitespace-nowrap shrink-0 transition-colors hover:bg-[#DCEBE5] dark:border-[#57B89E]/50 dark:bg-[#1D2D27] dark:text-[#57B89E] dark:hover:bg-[#253B33]"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Tambah Doa Mandiri</span>
                  </button>
                </div>
                <select
                  value={selectedItemId}
                  onChange={(e) => setSelectedItemId(e.target.value)}
                  className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm font-medium text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                >
                  {activeItems.length === 0 ? (
                    <option value="">Belum ada materi aktif pada kategori ini</option>
                  ) : (
                    activeItems.map((item) => {
                      const countOnDate = worshipRecords.filter(
                        (r) => r.worshipItemId === item.id && r.recordedDate === recordedDate
                      ).length;
                      return (
                        <option key={item.id} value={item.id}>
                          [{CATEGORY_LABELS[item.category]}] {item.title}
                          {countOnDate > 0 ? ` (${countOnDate} anak tercatat)` : ''}
                        </option>
                      );
                    })
                  )}
                </select>
              </div>
            </div>

            {selectedActivity && (
              <div className="mt-4 flex flex-col justify-between gap-3 border-t border-[#E4DFD5] pt-4 sm:flex-row sm:items-center dark:border-[#2C342F]">
                <div className="text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                  <span className="font-medium text-[#1F2421] dark:text-[#EDF1EE]">Target Capaian:</span>{' '}
                  {selectedActivity.targetNote || 'Mengikuti bacaan dan pembiasaan dengan tertib.'}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSetAllAchievement('BSH')}
                    disabled={students.length === 0}
                    className="rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-1.5 text-xs font-medium text-[#1F2421] whitespace-nowrap hover:bg-[#F2EFE9] disabled:opacity-50 dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
                  >
                    Setel BSH Semua
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetAllAchievement(null)}
                    disabled={students.length === 0}
                    className="rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#5C645E] whitespace-nowrap hover:bg-[#F2EFE9] disabled:opacity-50 dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#A3AFA8] dark:hover:bg-[#29312C]"
                  >
                    Kosongkan
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveBatch}
                    disabled={savingBatch || !selectedItemId || students.length === 0}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#2F6F5E] px-4 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-[#25594B] disabled:opacity-60"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{savingBatch ? 'Menyimpan...' : 'Simpan Jurnal Tanggal Ini'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] px-5 py-3 text-xs text-[#5C645E] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#A3AFA8]">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>
                <strong className="font-semibold text-[#991B1B] dark:text-red-300">BB</strong> = Perlu Bimbingan
              </span>
              <span>
                <strong className="font-semibold text-[#92400E] dark:text-amber-300">MB</strong> = Mulai Mengikuti
              </span>
              <span>
                <strong className="font-semibold text-[#1E5647] dark:text-emerald-300">BSH</strong> = Sesuai Harapan
              </span>
              <span>
                <strong className="font-semibold text-[#1E40AF] dark:text-sky-300">BSB</strong> = Lancar Mandiri
              </span>
            </div>
            <span className="font-mono tabular-nums text-[#1F2421] dark:text-[#EDF1EE]">
              {filledCount} / {students.length} anak dinilai
            </span>
          </div>

          {students.length === 0 ? (
            <div className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-10 text-center text-sm text-[#5C645E] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#A3AFA8]">
              Belum ada data anak didik. Tambahkan siswa di menu Anak &amp; Absensi terlebih dahulu.
            </div>
          ) : !selectedActivity ? (
            <div className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-10 text-center text-sm text-[#5C645E] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#A3AFA8]">
              Belum ada materi aktif pada kategori ini. Tambahkan di tab Kelola Daftar.
            </div>
          ) : (
            <div className="divide-y divide-[#E4DFD5] rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] dark:divide-[#2C342F] dark:border-[#2C342F] dark:bg-[#181D1A]">
              {students.map((student, index) => {
                const entry = draftMap[student.id] || { achievement: null, teacherNote: '' };
                return (
                  <div
                    key={student.id}
                    className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="min-w-0 lg:w-56">
                      <p className="truncate text-sm font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        <span className="mr-2 font-mono text-xs tabular-nums text-[#5C645E] dark:text-[#A3AFA8]">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        {student.fullName}
                      </p>
                      <p className="mt-0.5 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                        Panggilan: {student.nickname} · {student.ageGroup}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {ACHIEVEMENT_OPTIONS.map((opt) => {
                        const isSelected = entry.achievement === opt.code;
                        return (
                          <button
                            key={opt.code}
                            type="button"
                            title={opt.label}
                            onClick={() =>
                              setDraftMap((prev) => ({
                                ...prev,
                                [student.id]: {
                                  achievement: isSelected ? null : opt.code,
                                  teacherNote: prev[student.id]?.teacherNote || '',
                                },
                              }))
                            }
                            className={`rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                              isSelected
                                ? opt.activeClass
                                : 'border-[#E4DFD5] bg-[#FAF8F4] text-[#5C645E] hover:bg-[#F2EFE9] hover:text-[#1F2421] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#A3AFA8] dark:hover:bg-[#29312C] dark:hover:text-[#EDF1EE]'
                            }`}
                          >
                            {opt.code}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex-1 lg:max-w-sm">
                      <input
                        type="text"
                        value={entry.teacherNote}
                        onChange={(e) =>
                          setDraftMap((prev) => ({
                            ...prev,
                            [student.id]: {
                              achievement: prev[student.id]?.achievement ?? null,
                              teacherNote: e.target.value,
                            },
                          }))
                        }
                        placeholder="Catatan guru singkat (opsional)..."
                        className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-1.5 text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: REKAP PER ANAK */}
      {subTab === 'recap' && (
        <div className="space-y-6">
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-5 sm:flex-row sm:items-center dark:border-[#2C342F] dark:bg-[#181D1A]">
            <div className="flex flex-wrap items-center gap-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#5C645E] dark:text-[#A3AFA8]">
                  Pilih Anak Didik
                </label>
                <select
                  value={recapStudentId}
                  onChange={(e) => setRecapStudentId(e.target.value)}
                  className="rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm font-medium text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                >
                  {students.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.fullName} ({st.nickname})
                    </option>
                  ))}
                </select>
              </div>
              <div className="text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                <p className="font-medium text-[#1F2421] dark:text-[#EDF1EE]">{activeSemester}</p>
                <p className="mt-0.5 font-mono tabular-nums">
                  Total {studentRecords.length} catatan doa, hafalan &amp; sholat
                </p>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2 text-center">
              {(['BB', 'MB', 'BSH', 'BSB'] as const).map((code) => (
                <div
                  key={code}
                  className="rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 dark:border-[#2C342F] dark:bg-[#202622]"
                >
                  <p className="text-[11px] font-medium text-[#5C645E] dark:text-[#A3AFA8]">{code}</p>
                  <p className="font-mono text-base font-semibold tabular-nums text-[#1F2421] dark:text-[#EDF1EE]">
                    {achievementCounts[code]}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {!recapStudent ? (
            <div className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-10 text-center text-sm text-[#5C645E] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#A3AFA8]">
              Belum ada data anak didik.
            </div>
          ) : (
            <>
              {CATEGORY_ORDER.map((cat, idx) => {
                const catItems = sortedAllItems.filter((i) => i.category === cat);
                const sectionLetter = idx === 0 ? 'A' : idx === 1 ? 'B' : 'C';
                const sectionTitle =
                  cat === 'doa'
                    ? `${sectionLetter}. Rekap Pembiasaan Doa-Doa Harian`
                    : cat === 'hafalan'
                      ? `${sectionLetter}. Rekap Hafalan (Surat Pendek, Hadits & Materi)`
                      : `${sectionLetter}. Rekap Pembiasaan & Praktik Sholat`;
                return (
                  <section
                    key={cat}
                    className="overflow-hidden rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] dark:border-[#2C342F] dark:bg-[#181D1A]"
                  >
                    <div className="border-b border-[#E4DFD5] bg-[#FAF8F4] px-5 py-3.5 dark:border-[#2C342F] dark:bg-[#202622]">
                      <h2 className="font-display text-base font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                        {sectionTitle}
                      </h2>
                    </div>

                    {catItems.length === 0 ? (
                      <p className="p-6 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                        Belum ada daftar materi pada kategori ini. Tambahkan melalui tab Kelola Daftar.
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#E4DFD5] text-[#5C645E] dark:border-[#2C342F] dark:text-[#A3AFA8]">
                              <th className="px-5 py-3 font-medium">Materi / Kegiatan</th>
                              <th className="px-4 py-3 font-medium">Frekuensi</th>
                              <th className="px-4 py-3 font-medium">Capaian Terakhir</th>
                              <th className="px-4 py-3 font-medium">Tanggal Terakhir</th>
                              <th className="px-5 py-3 font-medium">Catatan Guru</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E4DFD5] dark:divide-[#2C342F]">
                            {catItems.map((item) => {
                              const recs = studentRecords.filter(
                                (r) => r.worshipItemId === item.id
                              );
                              const latest = recs[0];
                              const opt = latest
                                ? ACHIEVEMENT_OPTIONS.find((o) => o.code === latest.achievement)
                                : null;
                              return (
                                <tr key={item.id} className="hover:bg-[#FAF8F4]/60 dark:hover:bg-[#202622]/70">
                                  <td className="px-5 py-3">
                                    <p className="font-medium text-[#1F2421] dark:text-[#EDF1EE]">{item.title}</p>
                                    {item.targetNote && (
                                      <p className="mt-0.5 text-[11px] text-[#5C645E] dark:text-[#A3AFA8]">
                                        {item.targetNote}
                                      </p>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 font-mono tabular-nums text-[#1F2421] dark:text-[#EDF1EE]">
                                    {recs.length > 0 ? `${recs.length}x` : '-'}
                                  </td>
                                  <td className="px-4 py-3">
                                    {opt ? (
                                      <span
                                        className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${opt.activeClass}`}
                                      >
                                        {opt.label}
                                      </span>
                                    ) : (
                                      <span className="text-[#5C645E] dark:text-[#A3AFA8]">Belum dinilai</span>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 font-mono tabular-nums text-[#5C645E] dark:text-[#A3AFA8]">
                                    {latest ? latest.recordedDate : '-'}
                                  </td>
                                  <td className="px-5 py-3 text-[#5C645E] dark:text-[#A3AFA8]">
                                    {latest?.teacherNote || '-'}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                );
              })}

              <section className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-5 dark:border-[#2C342F] dark:bg-[#181D1A]">
                <h3 className="font-display text-base font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                  Riwayat Catatan Tanggal ({recapStudent.nickname})
                </h3>
                {studentRecords.length === 0 ? (
                  <p className="mt-3 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                    Belum ada catatan doa, hafalan, atau sholat untuk {recapStudent.nickname} pada{' '}
                    {activeSemester}.
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-[#E4DFD5] border-t border-[#E4DFD5] dark:divide-[#2C342F] dark:border-[#2C342F]">
                    {studentRecords.slice(0, 25).map((rec) => {
                      const item = worshipItems.find((i) => i.id === rec.worshipItemId);
                      const opt = ACHIEVEMENT_OPTIONS.find((o) => o.code === rec.achievement);
                      return (
                        <div
                          key={rec.id}
                          className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
                        >
                          <div>
                            <p className="text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                              {item?.title || 'Materi Ibadah'}{' '}
                              {item && (
                                <span className="font-normal text-[#5C645E] dark:text-[#A3AFA8]">
                                  · {CATEGORY_LABELS[item.category]}
                                </span>
                              )}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#5C645E] dark:text-[#A3AFA8]">
                              <span className="font-mono tabular-nums">{rec.recordedDate}</span>
                              {rec.teacherNote ? ` · ${rec.teacherNote}` : ''}
                            </p>
                          </div>
                          {opt && (
                            <span
                              className={`inline-block self-start rounded-md border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap ${opt.activeClass}`}
                            >
                              {opt.label}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}

      {/* TAB 3: KELOLA DAFTAR DOA, HAFALAN & SHOLAT */}
      {subTab === 'items' && (
        <div className="space-y-6">
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-5 sm:flex-row sm:items-center dark:border-[#2C342F] dark:bg-[#181D1A]">
            <div className="flex items-center gap-2.5 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
              <BookOpenCheck className="h-4 w-4 text-[#2F6F5E] dark:text-[#57B89E]" />
              <span>
                Tambah, ubah, atau susun daftar Doa Harian, Hafalan (surat pendek/hadits/materi pilihan), dan Sholat sesuai program sekolah.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openCreateItem('doa')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2F6F5E] px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-[#25594B]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah Materi Baru</span>
              </button>
            </div>
          </div>

          {CATEGORY_ORDER.map((cat) => {
            const list = sortedAllItems.filter((i) => i.category === cat);
            const title =
              cat === 'doa'
                ? 'Daftar Doa-Doa Harian'
                : cat === 'hafalan'
                  ? 'Daftar Hafalan Anak (Surat Pendek, Hadits & Materi Guru)'
                  : 'Daftar Pembiasaan Sholat';
            return (
              <section
                key={cat}
                className="overflow-hidden rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] dark:border-[#2C342F] dark:bg-[#181D1A]"
              >
                <div className="flex items-center justify-between border-b border-[#E4DFD5] bg-[#FAF8F4] px-5 py-3.5 dark:border-[#2C342F] dark:bg-[#202622]">
                  <h2 className="font-display text-base font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                    {title}
                  </h2>
                  <button
                    type="button"
                    onClick={() => openCreateItem(cat)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#2F6F5E] whitespace-nowrap hover:underline dark:text-[#57B89E]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Tambah {CATEGORY_LABELS[cat]}</span>
                  </button>
                </div>

                {list.length === 0 ? (
                  <p className="p-6 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                    Belum ada materi di kategori ini. Klik tombol Tambah di kanan atas untuk membuat daftar.
                  </p>
                ) : (
                  <div className="divide-y divide-[#E4DFD5] dark:divide-[#2C342F]">
                    {list.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-col justify-between gap-3 px-5 py-3.5 sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-medium text-[#1F2421] dark:text-[#EDF1EE]">{item.title}</p>
                            {!item.isActive && (
                              <span className="rounded border border-[#E4DFD5] bg-[#FAF8F4] px-1.5 py-0.5 text-[10px] font-medium text-[#5C645E] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#A3AFA8]">
                                Nonaktif
                              </span>
                            )}
                          </div>
                          {item.targetNote && (
                            <p className="mt-0.5 text-xs text-[#5C645E] dark:text-[#A3AFA8]">{item.targetNote}</p>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditItem(item)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-2.5 py-1.5 text-xs font-medium text-[#1F2421] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>Ubah</span>
                          </button>

                          {confirmDeleteId === item.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleDeleteItem(item)}
                                disabled={deletingItemId === item.id}
                                className="rounded-lg bg-[#B91C1C] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#991B1B] disabled:opacity-60"
                              >
                                {deletingItemId === item.id ? 'Menghapus...' : 'Ya, Hapus'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-medium text-[#5C645E] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#A3AFA8]"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#F87171] dark:hover:bg-red-950/60"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Hapus</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Modal Add/Edit Item */}
      {itemFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2421]/50 p-4 dark:bg-black/70">
          <div className="w-full max-w-md rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-6 dark:border-[#2C342F] dark:bg-[#181D1A]">
            <div className="flex items-center justify-between border-b border-[#E4DFD5] pb-3 dark:border-[#2C342F]">
              <h3 className="font-display text-lg font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                {editingItem ? 'Ubah Materi Doa / Hafalan / Sholat' : 'Tambah Materi Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setItemFormOpen(false)}
                className="rounded-lg border border-[#E4DFD5] p-1 text-[#5C645E] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:text-[#A3AFA8] dark:hover:bg-[#29312C]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveItem} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#5C645E] dark:text-[#A3AFA8]">Kategori</label>
                <div className="grid grid-cols-3 gap-2">
                  {CATEGORY_ORDER.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setItemCategory(cat)}
                      className={`rounded-lg border py-2 text-xs font-medium whitespace-nowrap ${
                        itemCategory === cat
                          ? 'border-[#2F6F5E] bg-[#2F6F5E] text-white'
                          : 'border-[#E4DFD5] bg-[#FAF8F4] text-[#5C645E] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#A3AFA8]'
                      }`}
                    >
                      {CATEGORY_LABELS[cat]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#5C645E] dark:text-[#A3AFA8]">
                  Nama Doa / Hafalan / Sholat
                </label>
                <input
                  type="text"
                  required
                  value={itemTitle}
                  onChange={(e) => setItemTitle(e.target.value)}
                  placeholder="Contoh: Surat Al-Ikhlas, Hadits Senyum, atau Doa Belajar"
                  className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#5C645E] dark:text-[#A3AFA8]">
                  Indikator / Target Pembiasaan (Opsional)
                </label>
                <textarea
                  rows={3}
                  value={itemTargetNote}
                  onChange={(e) => setItemTargetNote(e.target.value)}
                  placeholder="Contoh: Melafalkan ayat pendek atau doa harian dengan lancar."
                  className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                <input
                  type="checkbox"
                  checked={itemIsActive}
                  onChange={(e) => setItemIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-[#E4DFD5] text-[#2F6F5E] accent-[#2F6F5E] dark:border-[#2C342F]"
                />
                <span>Tampilkan pada daftar input harian kelas</span>
              </label>

              <div className="flex items-center justify-end gap-2 border-t border-[#E4DFD5] pt-4 dark:border-[#2C342F]">
                <button
                  type="button"
                  onClick={() => setItemFormOpen(false)}
                  className="rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#5C645E] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#A3AFA8] dark:hover:bg-[#29312C]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingItem}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2F6F5E] px-4 py-2 text-xs font-medium text-white hover:bg-[#25594B] disabled:opacity-60"
                >
                  <Users className="h-3.5 w-3.5" />
                  <span>{savingItem ? 'Menyimpan...' : 'Simpan Materi'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

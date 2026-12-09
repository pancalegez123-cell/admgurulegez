import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Filter,
  HeartPulse,
  Search,
  UserX,
  Users,
} from 'lucide-react';
import type { AttendanceRecord, AttendanceStatus, Student } from '../types/paud';
import { api } from '../lib/api';

interface AttendanceViewProps {
  students: Student[];
  attendance: AttendanceRecord[];
  onAttendanceSaved: (records: AttendanceRecord[]) => void;
  onGoToDaftarSiswa: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function AttendanceView({
  students,
  attendance,
  onAttendanceSaved,
  onGoToDaftarSiswa,
  onNotify,
}: AttendanceViewProps) {
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [selectedRombel, setSelectedRombel] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Attendance draft map for selectedDate
  const [draftStatus, setDraftStatus] = useState<
    Record<string, { status: AttendanceStatus; arrivalNote: string }>
  >({});
  const [savingAttendance, setSavingAttendance] = useState(false);

  const activeStudents = useMemo(
    () =>
      students
        .filter((s) => s.isActive !== false)
        .sort((a, b) => a.fullName.localeCompare(b.fullName, 'id')),
    [students]
  );

  const rombelOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of activeStudents) {
      if (s.ageGroup?.trim()) set.add(s.ageGroup.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [activeStudents]);

  useEffect(() => {
    const next: Record<string, { status: AttendanceStatus; arrivalNote: string }> = {};
    for (const s of activeStudents) {
      const existing = attendance.find(
        (a) => a.studentId === s.id && a.date === selectedDate
      );
      next[s.id] = {
        status: existing?.status || 'hadir',
        arrivalNote: existing?.arrivalNote || '',
      };
    }
    setDraftStatus(next);
  }, [selectedDate, activeStudents, attendance]);

  const visibleStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeStudents.filter((s) => {
      if (selectedRombel !== 'ALL' && (s.ageGroup || '').trim() !== selectedRombel) {
        return false;
      }
      if (q) {
        const match =
          s.fullName.toLowerCase().includes(q) ||
          s.nickname.toLowerCase().includes(q) ||
          (s.ageGroup || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [activeStudents, selectedRombel, searchQuery]);

  const markAllVisiblePresent = () => {
    setDraftStatus((prev) => {
      const updated = { ...prev };
      for (const s of visibleStudents) {
        updated[s.id] = {
          status: 'hadir',
          arrivalNote: prev[s.id]?.arrivalNote || '',
        };
      }
      return updated;
    });
  };

  const handleSaveAttendance = async () => {
    if (visibleStudents.length === 0) return;
    setSavingAttendance(true);
    try {
      const entries = visibleStudents.map((s) => ({
        studentId: s.id,
        status: draftStatus[s.id]?.status || 'hadir',
        arrivalNote: draftStatus[s.id]?.arrivalNote || '',
      }));
      const saved = await api.saveAttendanceBatch(selectedDate, entries);
      onAttendanceSaved(saved);
      onNotify(
        `Absensi ${visibleStudents.length} anak pada ${selectedDate} berhasil disimpan.`
      );
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal menyimpan absensi.', true);
    } finally {
      setSavingAttendance(false);
    }
  };

  const statusMeta: Array<{
    id: AttendanceStatus;
    label: string;
    icon: typeof CheckCircle2;
    activeClass: string;
  }> = [
    {
      id: 'hadir',
      label: 'Hadir',
      icon: CheckCircle2,
      activeClass: 'border-[#2F6F5E] bg-[#2F6F5E] text-white',
    },
    {
      id: 'izin',
      label: 'Izin',
      icon: Clock,
      activeClass: 'border-[#C97A2B] bg-[#C97A2B] text-white',
    },
    {
      id: 'sakit',
      label: 'Sakit',
      icon: HeartPulse,
      activeClass: 'border-[#B45309] bg-[#B45309] text-white',
    },
    {
      id: 'alpha',
      label: 'Alpha',
      icon: UserX,
      activeClass: 'border-[#B91C1C] bg-[#B91C1C] text-white',
    },
  ];

  const counts = visibleStudents.reduce(
    (acc, s) => {
      const st = draftStatus[s.id]?.status || 'hadir';
      acc[st] += 1;
      return acc;
    },
    { hadir: 0, izin: 0, sakit: 0, alpha: 0 }
  );

  const recordedCountForDate = visibleStudents.filter((s) =>
    attendance.some((a) => a.studentId === s.id && a.date === selectedDate)
  ).length;

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] dark:border-[#2C342F] dark:bg-[#181D1A]">
        {/* Header & Primary Controls */}
        <div className="flex flex-col justify-between gap-4 border-b border-[#E4DFD5] px-6 py-5 dark:border-[#2C342F] lg:flex-row lg:items-end">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#5C645E] dark:text-[#A3AFA8]">
                Tanggal Absensi
              </label>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-sm tabular-nums text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
              />
            </div>

            <div>
              <label className="mb-1 flex items-center gap-1 text-xs font-medium text-[#5C645E] dark:text-[#A3AFA8]">
                <Filter className="h-3 w-3" />
                <span>Filter Rombel</span>
              </label>
              <select
                value={selectedRombel}
                onChange={(e) => setSelectedRombel(e.target.value)}
                className="rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
              >
                <option value="ALL">Semua Rombel ({activeStudents.length})</option>
                {rombelOptions.map((rombel) => (
                  <option key={rombel} value={rombel}>
                    {rombel}
                  </option>
                ))}
              </select>
            </div>

            <div className="w-full sm:w-60">
              <label className="mb-1 block text-xs font-medium text-[#5C645E] dark:text-[#A3AFA8]">
                Cari Siswa
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#5C645E] dark:text-[#A3AFA8]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama anak..."
                  className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] py-2 pr-3 pl-9 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={markAllVisiblePresent}
              disabled={visibleStudents.length === 0}
              className="rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-4 py-2 text-xs font-medium text-[#1F2421] whitespace-nowrap transition-colors hover:bg-[#F2EFE9] disabled:opacity-50 dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
            >
              Tandai Hadir Semua
            </button>
            <button
              type="button"
              onClick={handleSaveAttendance}
              disabled={savingAttendance || visibleStudents.length === 0}
              className="rounded-lg bg-[#2F6F5E] px-4 py-2 text-xs font-medium text-white whitespace-nowrap transition-colors hover:bg-[#25594B] disabled:opacity-50"
            >
              {savingAttendance ? 'Menyimpan...' : 'Simpan Absensi'}
            </button>
          </div>
        </div>

        {/* Unboxed Status Summary Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4DFD5] bg-[#FAF8F4]/70 px-6 py-3 text-xs tabular-nums text-[#5C645E] dark:border-[#2C342F] dark:bg-[#202622]/70 dark:text-[#A3AFA8]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[#2F6F5E] dark:text-[#57B89E]">
              Hadir {counts.hadir}
            </span>
            <span aria-hidden="true">·</span>
            <span>Izin {counts.izin}</span>
            <span aria-hidden="true">·</span>
            <span>Sakit {counts.sakit}</span>
            <span aria-hidden="true">·</span>
            <span>Alpha {counts.alpha}</span>
          </div>
          <div>
            {visibleStudents.length > 0
              ? `Tersimpan: ${recordedCountForDate}/${visibleStudents.length} siswa pada ${selectedDate}`
              : 'Belum ada siswa pada filter ini'}
          </div>
        </div>

        {/* Attendance List */}
        {activeStudents.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <Users className="mx-auto h-8 w-8 text-[#5C645E]/50 dark:text-[#A3AFA8]/50" />
            <p className="mt-3 text-sm font-medium text-[#1F2421] dark:text-[#EDF1EE]">
              Belum ada siswa aktif terdaftar
            </p>
            <p className="mt-1 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
              Tambahkan atau impor data siswa terlebih dahulu melalui menu Daftar Siswa.
            </p>
            <button
              type="button"
              onClick={onGoToDaftarSiswa}
              className="mt-4 rounded-lg bg-[#2F6F5E] px-4 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-[#25594B]"
            >
              Buka Daftar Siswa
            </button>
          </div>
        ) : visibleStudents.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm text-[#5C645E] dark:text-[#A3AFA8]">
              Tidak ada siswa yang sesuai dengan filter rombel atau pencarian.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E4DFD5] dark:divide-[#2C342F]">
            {visibleStudents.map((student, idx) => {
              const row = draftStatus[student.id] || { status: 'hadir', arrivalNote: '' };
              return (
                <div
                  key={student.id}
                  className="grid items-center gap-4 px-6 py-4 transition-colors hover:bg-[#FAF8F4]/50 lg:grid-cols-12 dark:hover:bg-[#202622]/50"
                >
                  <div className="lg:col-span-4">
                    <p className="text-sm font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      <span className="mr-2 font-mono text-xs tabular-nums text-[#5C645E] dark:text-[#A3AFA8]">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      {student.fullName}
                    </p>
                    <p className="mt-0.5 pl-6 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                      Panggilan {student.nickname} · {student.ageGroup || '-'}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5 lg:col-span-4">
                    {statusMeta.map((opt) => {
                      const Icon = opt.icon;
                      const isActive = row.status === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setDraftStatus((prev) => ({
                              ...prev,
                              [student.id]: { ...row, status: opt.id },
                            }))
                          }
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                            isActive
                              ? opt.activeClass
                              : 'border-[#E4DFD5] bg-[#FAF8F4] text-[#5C645E] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#A3AFA8] dark:hover:bg-[#29312C]'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="lg:col-span-4">
                    <input
                      type="text"
                      value={row.arrivalNote}
                      onChange={(e) =>
                        setDraftStatus((prev) => ({
                          ...prev,
                          [student.id]: { ...row, arrivalNote: e.target.value },
                        }))
                      }
                      placeholder="Catatan kedatangan / kondisi pagi anak..."
                      className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-1.5 text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:placeholder:text-[#7E8A83] dark:focus:border-[#57B89E]"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

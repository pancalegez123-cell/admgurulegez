import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  FileText,
  Plus,
  Users,
} from 'lucide-react';
import type {
  AssessmentEntry,
  AttendanceRecord,
  LessonModule,
  MediaFileRecord,
  SemesterReport,
  Student,
  TeacherProfile,
} from '../types/paud';

export type NavSection =
  | 'overview'
  | 'attendance'
  | 'students'
  | 'modules'
  | 'assessments'
  | 'worship'
  | 'reports'
  | 'vault'
  | 'profile';

interface OverviewViewProps {
  profile: TeacherProfile;
  students: Student[];
  attendance: AttendanceRecord[];
  modules: LessonModule[];
  assessments: AssessmentEntry[];
  reports: SemesterReport[];
  files: MediaFileRecord[];
  onNavigate: (section: NavSection) => void;
  onQuickObserve: () => void;
}

export function OverviewView({
  profile,
  students,
  attendance,
  modules,
  assessments,
  reports,
  files,
  onNavigate,
  onQuickObserve,
}: OverviewViewProps) {
  const today = new Date().toISOString().slice(0, 10);
  const todayRecords = attendance.filter((a) => a.date === today);
  const presentToday = todayRecords.filter((a) => a.status === 'hadir').length;
  const activeStudents = students.filter((s) => s.isActive);
  const latestModule = modules[0];
  const recentAssessments = assessments.slice(0, 4);
  const finalReports = reports.filter((r) => r.status === 'final').length;

  const studentNameMap = new Map(students.map((s) => [s.id, s]));

  const formattedToday = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  return (
    <div className="space-y-6">
      {/* Intro Band */}
      <section className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-6 dark:border-[#2C342F] dark:bg-[#181D1A]">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-[#5C645E] dark:text-[#A3AFA8]">
              {formattedToday} · {profile.schoolName} · {profile.classGroup}
            </p>
            <h1 className="mt-1.5 font-display text-2xl font-semibold text-[#1F2421] sm:text-3xl dark:text-[#EDF1EE]">
              Selamat mendampingi anak hari ini, {profile.teacherName.split(',')[0]}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#5C645E] dark:text-[#A3AFA8]">
              Seluruh catatan harian Kurikulum Merdeka &amp; Pembelajaran Mendalam—dari absensi pagi,
              modul ajar, asesmen autentik, hingga draf rapor semester—terhimpun dalam satu buku kerja.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-4 py-2 text-sm font-medium text-[#1F2421] whitespace-nowrap transition-colors hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
            >
              Isi Absensi Pagi
            </button>
            <button
              type="button"
              onClick={onQuickObserve}
              className="inline-flex items-center gap-2 rounded-lg bg-[#2F6F5E] px-4 py-2 text-sm font-medium text-white whitespace-nowrap transition-colors hover:bg-[#25594B]"
            >
              <Plus className="h-4 w-4" />
              <span>Catat Observasi Anak</span>
            </button>
          </div>
        </div>

        {/* 4 Summary Metrics Row */}
        <div className="mt-6 grid grid-cols-2 divide-y divide-[#E4DFD5] border-t border-[#E4DFD5] pt-5 sm:grid-cols-4 sm:divide-x sm:divide-y-0 dark:divide-[#2C342F] dark:border-[#2C342F]">
          <div className="pb-3 sm:pr-5 sm:pb-0">
            <div className="flex items-center gap-2 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
              <Users className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
              <span>Kehadiran Hari Ini</span>
            </div>
            <p className="mt-1.5 font-mono text-2xl font-medium tabular-nums text-[#1F2421] dark:text-[#EDF1EE]">
              {presentToday}/{activeStudents.length}
            </p>
            <p className="mt-0.5 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
              {todayRecords.length === 0 ? 'Belum dicatat hari ini' : 'Anak hadir di kelas'}
            </p>
          </div>

          <div className="py-3 sm:px-5 sm:py-0">
            <div className="flex items-center gap-2 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
              <BookOpen className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
              <span>Modul Ajar Tersimpan</span>
            </div>
            <p className="mt-1.5 font-mono text-2xl font-medium tabular-nums text-[#1F2421] dark:text-[#EDF1EE]">
              {modules.length}
            </p>
            <p className="mt-0.5 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
              Pembelajaran Mendalam
            </p>
          </div>

          <div className="pt-3 sm:px-5 sm:pt-0">
            <div className="flex items-center gap-2 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
              <ClipboardList className="h-3.5 w-3.5 text-[#C97A2B] dark:text-[#E89D4F]" />
              <span>Catatan Asesmen</span>
            </div>
            <p className="mt-1.5 font-mono text-2xl font-medium tabular-nums text-[#1F2421] dark:text-[#EDF1EE]">
              {assessments.length}
            </p>
            <p className="mt-0.5 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
              Anekdot, ceklis &amp; karya
            </p>
          </div>

          <div className="pt-3 sm:pl-5 sm:pt-0">
            <div className="flex items-center gap-2 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
              <FileText className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
              <span>Rapor &amp; Arsip Berkas</span>
            </div>
            <p className="mt-1.5 font-mono text-2xl font-medium tabular-nums text-[#1F2421] dark:text-[#EDF1EE]">
              {finalReports}/{activeStudents.length}
            </p>
            <p className="mt-0.5 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
              Rapor final · {files.length} berkas arsip
            </p>
          </div>
        </div>
      </section>

      {/* Main Two-Column Reading Layout */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Active Modul Ajar */}
        <section className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-6 lg:col-span-7 dark:border-[#2C342F] dark:bg-[#181D1A]">
          <div className="flex items-center justify-between gap-4 border-b border-[#E4DFD5] pb-4 dark:border-[#2C342F]">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                Panduan Kegiatan Main Aktif
              </h2>
              <p className="mt-0.5 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                Modul Ajar Pembelajaran Mendalam terbaru
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('modules')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2F6F5E] whitespace-nowrap hover:underline dark:text-[#57B89E]"
            >
              <span>Kelola Modul</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {latestModule ? (
            <div className="mt-4 space-y-4">
              <div>
                <p className="text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                  {latestModule.weekLabel} · {latestModule.dateRange || 'Jadwal fleksibel'} · Usia{' '}
                  {latestModule.ageGroup}
                </p>
                <h3 className="mt-1 text-base font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                  {latestModule.title}
                </h3>
                <p className="mt-0.5 text-sm text-[#5C645E] dark:text-[#A3AFA8]">
                  {latestModule.subtopic}
                </p>
              </div>

              <div className="grid gap-3 border-t border-[#E4DFD5] pt-4 sm:grid-cols-3 dark:border-[#2C342F]">
                <div>
                  <p className="text-xs font-semibold text-[#2F6F5E] dark:text-[#57B89E]">
                    01. Memahami
                  </p>
                  <p className="mt-1 line-clamp-4 text-xs leading-relaxed text-[#5C645E] dark:text-[#A3AFA8]">
                    {latestModule.coreUnderstand}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#2F6F5E] dark:text-[#57B89E]">
                    02. Mengaplikasi
                  </p>
                  <p className="mt-1 line-clamp-4 text-xs leading-relaxed text-[#5C645E] dark:text-[#A3AFA8]">
                    {latestModule.coreApply}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#2F6F5E] dark:text-[#57B89E]">
                    03. Merefleksi
                  </p>
                  <p className="mt-1 line-clamp-4 text-xs leading-relaxed text-[#5C645E] dark:text-[#A3AFA8]">
                    {latestModule.coreReflect}
                  </p>
                </div>
              </div>

              <div className="border-t border-[#E4DFD5] pt-3 text-xs text-[#5C645E] dark:border-[#2C342F] dark:text-[#A3AFA8]">
                <span className="font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                  Dimensi Profil Lulusan:
                </span>{' '}
                {latestModule.dplDimensions.join(' · ') || 'Belum dipilih'}
              </div>
            </div>
          ) : (
            <div className="py-10 text-center">
              <p className="text-sm text-[#5C645E] dark:text-[#A3AFA8]">
                Belum ada Modul Ajar yang tersimpan.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('modules')}
                className="mt-3 rounded-lg bg-[#2F6F5E] px-4 py-2 text-xs font-medium text-white hover:bg-[#25594B]"
              >
                Buat Modul Ajar Pertama
              </button>
            </div>
          )}
        </section>

        {/* Right: Recent Assessments & Attendance Prompt */}
        <section className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-6 lg:col-span-5 dark:border-[#2C342F] dark:bg-[#181D1A]">
          <div className="flex items-center justify-between gap-4 border-b border-[#E4DFD5] pb-4 dark:border-[#2C342F]">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                Observasi Terbaru
              </h2>
              <p className="mt-0.5 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                Catatan autentik siap dirangkum ke rapor
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('assessments')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2F6F5E] whitespace-nowrap hover:underline dark:text-[#57B89E]"
            >
              <span>Lihat Semua</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {recentAssessments.length > 0 ? (
            <div className="divide-y divide-[#E4DFD5] dark:divide-[#2C342F]">
              {recentAssessments.map((entry) => {
                const student = studentNameMap.get(entry.studentId);
                return (
                  <div key={entry.id} className="py-3.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                      <span className="font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                        {student?.nickname || 'Anak Didik'}
                      </span>
                      <span className="font-mono tabular-nums">
                        {entry.observedDate} · {entry.instrumentType.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                      {entry.title}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-[#5C645E] dark:text-[#A3AFA8]">
                      {entry.observationNotes || entry.teacherAnalysis}
                    </p>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-10 text-center">
              <p className="text-sm text-[#5C645E] dark:text-[#A3AFA8]">
                Belum ada catatan observasi anak.
              </p>
              <button
                type="button"
                onClick={onQuickObserve}
                className="mt-3 rounded-lg bg-[#2F6F5E] px-4 py-2 text-xs font-medium text-white hover:bg-[#25594B]"
              >
                Catat Observasi Pertama
              </button>
            </div>
          )}

          <div className="mt-4 flex items-center justify-between rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-4 py-3 text-xs dark:border-[#2C342F] dark:bg-[#202622]">
            <div className="flex items-center gap-2 text-[#1F2421] dark:text-[#EDF1EE]">
              {todayRecords.length >= activeStudents.length && activeStudents.length > 0 ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-[#2F6F5E] dark:text-[#57B89E]" />
                  <span>Absensi hari ini sudah lengkap tercatat</span>
                </>
              ) : (
                <>
                  <CalendarCheck className="h-4 w-4 text-[#C97A2B] dark:text-[#E89D4F]" />
                  <span>
                    {activeStudents.length - todayRecords.length} anak belum dicatat kehadirannya
                  </span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="font-medium text-[#2F6F5E] whitespace-nowrap hover:underline dark:text-[#57B89E]"
            >
              Buka Absensi
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

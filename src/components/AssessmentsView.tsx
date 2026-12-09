import { useState } from 'react';
import {
  Camera,
  CheckSquare,
  FileText,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  CP_ELEMENTS,
  type AssessmentEntry,
  type InstrumentType,
  type LessonModule,
  type MediaFileRecord,
  type Student,
} from '../types/paud';
import { api } from '../lib/api';
import { MediaThumbnail } from './MediaThumbnail';
import { QuickObservationModal } from './QuickObservationModal';

interface AssessmentsViewProps {
  students: Student[];
  modules: LessonModule[];
  assessments: AssessmentEntry[];
  files: MediaFileRecord[];
  activeSemester: string;
  onAssessmentSaved: (entry: AssessmentEntry, uploadedFiles: MediaFileRecord[]) => void;
  onAssessmentDeleted: (id: string) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const INSTRUMENT_LABEL: Record<InstrumentType, string> = {
  anekdot: 'Catatan Anekdot',
  ceklis: 'Ceklis TP',
  hasil_karya: 'Hasil Karya',
  foto_berseri: 'Foto Berseri',
};

export function AssessmentsView({
  students,
  modules,
  assessments,
  files,
  activeSemester,
  onAssessmentSaved,
  onAssessmentDeleted,
  onNotify,
}: AssessmentsViewProps) {
  const [filterStudent, setFilterStudent] = useState<string>('all');
  const [filterInstrument, setFilterInstrument] = useState<string>('all');
  const [filterCp, setFilterCp] = useState<string>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<AssessmentEntry | null>(null);

  const studentMap = new Map(students.map((s) => [s.id, s]));
  const fileMap = new Map(files.map((f) => [f.id, f]));

  const filtered = assessments.filter((entry) => {
    if (filterStudent !== 'all' && entry.studentId !== filterStudent) return false;
    if (filterInstrument !== 'all' && entry.instrumentType !== filterInstrument) return false;
    if (filterCp !== 'all' && entry.cpElement !== filterCp) return false;
    return true;
  });

  const handleDelete = async (entry: AssessmentEntry) => {
    try {
      await api.deleteAssessment(entry.id);
      onAssessmentDeleted(entry.id);
      onNotify('Catatan asesmen dihapus.');
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal menghapus asesmen.', true);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
            Asesmen Autentik Anak Didik
          </h2>
          <p className="mt-0.5 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
            Catatan anekdot, ceklis tujuan pembelajaran, hasil karya, dan foto berseri
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingEntry(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-lg bg-[#2F6F5E] px-4 py-2 text-sm font-medium text-white whitespace-nowrap hover:bg-[#25594B]"
        >
          <Plus className="h-4 w-4" />
          <span>Catat Observasi Baru</span>
        </button>
      </div>

      {/* Filters */}
      <section className="flex flex-col gap-3 rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-4 lg:flex-row lg:items-center lg:justify-between dark:border-[#2C342F] dark:bg-[#181D1A]">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: 'Semua Instrumen' },
              { id: 'anekdot', label: 'Anekdot' },
              { id: 'ceklis', label: 'Ceklis' },
              { id: 'hasil_karya', label: 'Hasil Karya' },
              { id: 'foto_berseri', label: 'Foto Berseri' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterInstrument(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                filterInstrument === tab.id
                  ? 'bg-[#2F6F5E] text-white'
                  : 'bg-[#FAF8F4] text-[#5C645E] hover:bg-[#F2EFE9] hover:text-[#1F2421] dark:bg-[#202622] dark:text-[#A3AFA8] dark:hover:bg-[#29312C] dark:hover:text-[#EDF1EE]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-3">
          <select
            value={filterStudent}
            onChange={(e) => setFilterStudent(e.target.value)}
            className="rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-1.5 text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
          >
            <option value="all">Semua Anak Didik</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.fullName}
              </option>
            ))}
          </select>

          <select
            value={filterCp}
            onChange={(e) => setFilterCp(e.target.value)}
            className="rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-1.5 text-xs text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
          >
            <option value="all">Semua Elemen CP</option>
            {CP_ELEMENTS.map((cp) => (
              <option key={cp} value={cp}>
                {cp}
              </option>
            ))}
          </select>
        </div>
      </section>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] p-12 text-center dark:border-[#2C342F] dark:bg-[#181D1A]">
          <Sparkles className="mx-auto h-8 w-8 text-[#2F6F5E] dark:text-[#57B89E]" />
          <p className="mt-3 text-sm font-medium text-[#1F2421] dark:text-[#EDF1EE]">
            Belum ada catatan asesmen yang sesuai filter
          </p>
          <p className="mt-1 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
            Tambahkan catatan observasi saat anak bermain agar terhubung otomatis ke rapor semester.
          </p>
          <button
            type="button"
            onClick={() => {
              setEditingEntry(null);
              setModalOpen(true);
            }}
            className="mt-4 rounded-lg bg-[#2F6F5E] px-4 py-2 text-sm font-medium text-white hover:bg-[#25594B]"
          >
            Catat Observasi Pertama
          </button>
        </div>
      ) : (
        <div className="divide-y divide-[#E4DFD5] rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] dark:divide-[#2C342F] dark:border-[#2C342F] dark:bg-[#181D1A]">
          {filtered.map((entry) => {
            const student = studentMap.get(entry.studentId);
            const attached = entry.attachmentFileIds
              .map((fid) => fileMap.get(fid))
              .filter((f): f is MediaFileRecord => Boolean(f));

            const Icon =
              entry.instrumentType === 'ceklis'
                ? CheckSquare
                : entry.instrumentType === 'hasil_karya' || entry.instrumentType === 'foto_berseri'
                  ? Camera
                  : FileText;

            return (
              <article key={entry.id} className="p-6">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                      <Icon className="h-3.5 w-3.5 text-[#2F6F5E] dark:text-[#57B89E]" />
                      <span className="font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                        {student?.fullName || 'Anak Didik'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{INSTRUMENT_LABEL[entry.instrumentType]}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{entry.observedDate}</span>
                      {entry.checklistStatus && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-[#2F6F5E] dark:text-[#57B89E]">
                            Status: {entry.checklistStatus}
                          </span>
                        </>
                      )}
                    </div>

                    <h3 className="font-display text-lg font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                      {entry.title}
                    </h3>
                    <p className="text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                      {entry.cpElement}
                      {entry.dplDimensions.length > 0
                        ? ` · ${entry.dplDimensions.join(', ')}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingEntry(entry);
                        setModalOpen(true);
                      }}
                      className="rounded-md p-1.5 text-[#5C645E] hover:bg-[#F2EFE9] hover:text-[#1F2421] dark:text-[#A3AFA8] dark:hover:bg-[#202622] dark:hover:text-[#EDF1EE]"
                      aria-label="Sunting observasi"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(entry)}
                      className="rounded-md p-1.5 text-[#5C645E] hover:bg-[#FEE2E2] hover:text-[#B91C1C] dark:text-[#A3AFA8] dark:hover:bg-red-950/60 dark:hover:text-red-300"
                      aria-label="Hapus observasi"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {entry.observationNotes && (
                  <p className="mt-3 text-sm leading-relaxed text-[#1F2421] dark:text-[#EDF1EE]">
                    {entry.observationNotes}
                  </p>
                )}

                {entry.childQuote && (
                  <p className="mt-2 rounded-lg bg-[#FAF8F4] px-3.5 py-2 text-xs italic text-[#5C645E] dark:bg-[#202622] dark:text-[#A3AFA8]">
                    Celoteh anak: {entry.childQuote}
                  </p>
                )}

                {entry.teacherAnalysis && (
                  <p className="mt-2 text-xs leading-relaxed text-[#5C645E] dark:text-[#A3AFA8]">
                    <span className="font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
                      Analisis guru:
                    </span>{' '}
                    {entry.teacherAnalysis}
                  </p>
                )}

                {attached.length > 0 && (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {attached.map((file) => (
                      <div key={file.id} className="space-y-1">
                        <MediaThumbnail file={file} className="h-44 w-full" />
                        <p className="truncate text-xs text-[#5C645E] dark:text-[#A3AFA8]">
                          {file.caption || file.fileName}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <QuickObservationModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          students={students}
          modules={modules}
          activeSemester={activeSemester}
          editingEntry={editingEntry}
          onSaved={onAssessmentSaved}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}

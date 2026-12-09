import { useState, type FormEvent } from 'react';
import { Upload, X } from 'lucide-react';
import {
  CP_ELEMENTS,
  DPL_DIMENSIONS,
  type AssessmentEntry,
  type InstrumentType,
  type LessonModule,
  type MediaFileRecord,
  type Student,
} from '../types/paud';
import { api } from '../lib/api';

interface QuickObservationModalProps {
  open: boolean;
  onClose: () => void;
  students: Student[];
  modules: LessonModule[];
  activeSemester: string;
  initialStudentId?: string;
  initialInstrument?: InstrumentType;
  editingEntry?: AssessmentEntry | null;
  onSaved: (entry: AssessmentEntry, uploadedFiles: MediaFileRecord[]) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function QuickObservationModal({
  open,
  onClose,
  students,
  modules,
  activeSemester,
  initialStudentId,
  initialInstrument,
  editingEntry,
  onSaved,
  onNotify,
}: QuickObservationModalProps) {
  const today = new Date().toISOString().slice(0, 10);

  const [studentId, setStudentId] = useState(
    editingEntry?.studentId || initialStudentId || students[0]?.id || ''
  );
  const [moduleId, setModuleId] = useState(editingEntry?.moduleId || modules[0]?.id || '');
  const [observedDate, setObservedDate] = useState(editingEntry?.observedDate || today);
  const [instrumentType, setInstrumentType] = useState<InstrumentType>(
    editingEntry?.instrumentType || initialInstrument || 'anekdot'
  );
  const [cpElement, setCpElement] = useState(editingEntry?.cpElement || CP_ELEMENTS[0]);
  const [dplDimensions, setDplDimensions] = useState<string[]>(
    editingEntry?.dplDimensions || ['Kreativitas']
  );
  const [title, setTitle] = useState(editingEntry?.title || '');
  const [observationNotes, setObservationNotes] = useState(editingEntry?.observationNotes || '');
  const [childQuote, setChildQuote] = useState(editingEntry?.childQuote || '');
  const [checklistStatus, setChecklistStatus] = useState<'' | 'Muncul' | 'Belum Muncul'>(
    editingEntry?.checklistStatus || (instrumentType === 'ceklis' ? 'Muncul' : '')
  );
  const [teacherAnalysis, setTeacherAnalysis] = useState(editingEntry?.teacherAnalysis || '');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const toggleDpl = (dim: string) => {
    setDplDimensions((prev) =>
      prev.includes(dim) ? prev.filter((item) => item !== dim) : [...prev, dim]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!studentId) {
      onNotify('Pilih nama anak didik terlebih dahulu.', true);
      return;
    }
    if (!title.trim()) {
      onNotify('Judul pengamatan atau indikator wajib diisi.', true);
      return;
    }

    setSaving(true);
    try {
      const uploadedRecords: MediaFileRecord[] = [];
      const attachmentIds = [...(editingEntry?.attachmentFileIds ?? [])];
      const studentName = students.find((s) => s.id === studentId)?.fullName || 'Anak';

      for (const file of selectedFiles) {
        const uploaded = await api.uploadMultipartFile({
          file,
          category:
            instrumentType === 'foto_berseri' ? 'foto_berseri' : 'hasil_karya',
          caption: `${title.trim()} — ${studentName}`,
          studentId,
          moduleId: moduleId || null,
        });
        uploadedRecords.push(uploaded);
        attachmentIds.push(uploaded.id);
      }

      const saved = await api.saveAssessment({
        id: editingEntry?.id,
        studentId,
        moduleId: moduleId || null,
        semester: activeSemester,
        observedDate,
        instrumentType,
        cpElement,
        dplDimensions,
        title: title.trim(),
        observationNotes: observationNotes.trim(),
        childQuote: childQuote.trim(),
        checklistStatus: instrumentType === 'ceklis' ? checklistStatus || 'Muncul' : '',
        teacherAnalysis: teacherAnalysis.trim(),
        attachmentFileIds: attachmentIds,
      });

      onSaved(saved, uploadedRecords);
      if (uploadedRecords.length > 0) {
        const tgCount = uploadedRecords.filter((u) => u.storageProvider === 'telegram').length;
        if (tgCount === uploadedRecords.length) {
          const chLabel = uploadedRecords[0].telegramChannelLabel || 'Telegram';
          onNotify(
            `Catatan asesmen disimpan & ${tgCount} foto langsung terkirim ke channel "${chLabel}".`
          );
        } else {
          onNotify(
            `Catatan asesmen disimpan (${uploadedRecords.length} foto di antrean lokal, otomatis dikirim saat Telegram terhubung).`
          );
        }
      } else {
        onNotify('Catatan asesmen berhasil disimpan.');
      }
      onClose();
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Gagal menyimpan asesmen.', true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2421]/40 p-4 dark:bg-black/70">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[#E4DFD5] bg-[#FFFFFF] dark:border-[#2C342F] dark:bg-[#181D1A]">
        <div className="flex items-center justify-between border-b border-[#E4DFD5] px-6 py-4 dark:border-[#2C342F]">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#1F2421] dark:text-[#EDF1EE]">
              {editingEntry ? 'Sunting Catatan Asesmen' : 'Catat Observasi Anak'}
            </h2>
            <p className="mt-0.5 text-xs text-[#5C645E] dark:text-[#A3AFA8]">
              {activeSemester} · Dokumentasi foto otomatis terarsip ke brankas
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-[#5C645E] transition-colors hover:bg-[#F2EFE9] hover:text-[#1F2421] dark:text-[#A3AFA8] dark:hover:bg-[#29312C] dark:hover:text-[#EDF1EE]"
            aria-label="Tutup jendela"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                Anak Didik
              </label>
              <select
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                required
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.nickname})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                Tanggal Observasi
              </label>
              <input
                type="date"
                value={observedDate}
                onChange={(e) => setObservedDate(e.target.value)}
                className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 font-mono text-sm tabular-nums text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
                required
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
              Instrumen Asesmen Autentik
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  { id: 'anekdot', label: 'Catatan Anekdot' },
                  { id: 'ceklis', label: 'Ceklis TP' },
                  { id: 'hasil_karya', label: 'Hasil Karya' },
                  { id: 'foto_berseri', label: 'Foto Berseri' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setInstrumentType(item.id);
                    if (item.id === 'ceklis' && !checklistStatus) {
                      setChecklistStatus('Muncul');
                    }
                  }}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                    instrumentType === item.id
                      ? 'border-[#2F6F5E] bg-[#2F6F5E] text-white'
                      : 'border-[#E4DFD5] bg-[#FAF8F4] text-[#1F2421] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                Elemen Capaian Pembelajaran
              </label>
              <select
                value={cpElement}
                onChange={(e) => setCpElement(e.target.value)}
                className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
              >
                {CP_ELEMENTS.map((cp) => (
                  <option key={cp} value={cp}>
                    {cp}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                Tautkan ke Modul Ajar (Opsional)
              </label>
              <select
                value={moduleId}
                onChange={(e) => setModuleId(e.target.value)}
                className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
              >
                <option value="">Tidak ditautkan</option>
                {modules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.weekLabel} · {m.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
              {instrumentType === 'ceklis'
                ? 'Indikator Tujuan Pembelajaran'
                : 'Judul Peristiwa / Karya'}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                instrumentType === 'ceklis'
                  ? 'Contoh: Anak mampu mengelompokkan benda berdasarkan dua atribut'
                  : 'Contoh: Menyusun jembatan balok dengan teman'
              }
              className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
              required
            />
          </div>

          {instrumentType === 'ceklis' && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                Status Ketercapaian
              </label>
              <div className="flex gap-2">
                {(['Muncul', 'Belum Muncul'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setChecklistStatus(st)}
                    className={`rounded-lg border px-4 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                      checklistStatus === st
                        ? 'border-[#2F6F5E] bg-[#2F6F5E] text-white'
                        : 'border-[#E4DFD5] bg-[#FAF8F4] text-[#1F2421] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
              Uraian Pengamatan Objektif (Apa yang Dilakukan Anak)
            </label>
            <textarea
              rows={3}
              value={observationNotes}
              onChange={(e) => setObservationNotes(e.target.value)}
              placeholder="Catat peristiwa nyata yang terlihat dan terdengar tanpa penilaian subyektif..."
              className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                Celoteh / Kutipan Anak (Opsional)
              </label>
              <input
                type="text"
                value={childQuote}
                onChange={(e) => setChildQuote(e.target.value)}
                placeholder='"Bu Guru, lihat sayapnya sama besar!"'
                className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
                Analisis Capaian Guru
              </label>
              <input
                type="text"
                value={teacherAnalysis}
                onChange={(e) => setTeacherAnalysis(e.target.value)}
                placeholder="Makna perkembangan yang terlihat..."
                className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-sm text-[#1F2421] focus:border-[#2F6F5E] focus:outline-none dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#EDF1EE] dark:focus:border-[#57B89E]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
              Dimensi Profil Lulusan yang Tampak
            </label>
            <div className="flex flex-wrap gap-1.5">
              {DPL_DIMENSIONS.map((dim) => {
                const active = dplDimensions.includes(dim);
                return (
                  <button
                    key={dim}
                    type="button"
                    onClick={() => toggleDpl(dim)}
                    className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'border-[#2F6F5E] bg-[#2F6F5E]/10 text-[#2F6F5E] dark:border-[#57B89E] dark:bg-[#57B89E]/15 dark:text-[#57B89E]'
                        : 'border-[#E4DFD5] bg-[#FAF8F4] text-[#5C645E] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#202622] dark:text-[#A3AFA8] dark:hover:bg-[#29312C]'
                    }`}
                  >
                    {dim}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#1F2421] dark:text-[#EDF1EE]">
              Lampiran Foto Karya / Dokumentasi (Opsional)
            </label>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#C7BFA9] bg-[#FAF8F4] px-4 py-3 text-xs font-medium text-[#5C645E] transition-colors hover:border-[#2F6F5E] hover:text-[#1F2421] dark:border-[#3D4741] dark:bg-[#202622] dark:text-[#A3AFA8] dark:hover:border-[#57B89E] dark:hover:text-[#EDF1EE]">
              <Upload className="h-4 w-4 text-[#2F6F5E] dark:text-[#57B89E]" />
              <span>
                {selectedFiles.length > 0
                  ? `${selectedFiles.length} berkas dipilih (${selectedFiles.map((f) => f.name).join(', ')})`
                  : 'Pilih foto karya atau dokumentasi anak untuk diarsipkan'}
              </span>
              <input
                type="file"
                accept="image/*,.pdf"
                multiple
                onChange={(e) => setSelectedFiles(Array.from(e.target.files ?? []))}
                className="hidden"
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-[#E4DFD5] pt-4 dark:border-[#2C342F]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#E4DFD5] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#1F2421] hover:bg-[#F2EFE9] dark:border-[#2C342F] dark:bg-[#181D1A] dark:text-[#EDF1EE] dark:hover:bg-[#29312C]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#2F6F5E] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#25594B] disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : 'Simpan Catatan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

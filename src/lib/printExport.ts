import type {
  LessonModule,
  SemesterReport,
  Student,
  TeacherProfile,
  WorshipItem,
  WorshipRecord,
} from '../types/paud';

function esc(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function buildModuleHtmlDocument(mod: LessonModule, profile: TeacherProfile): string {
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>Modul Ajar PAUD - ${esc(mod.title)}</title>
<style>
  body { font-family: Georgia, serif; color: #1f2421; max-width: 780px; margin: 32px auto; line-height: 1.6; padding: 0 20px; }
  h1 { font-size: 22px; margin: 0 0 4px; text-align: center; }
  h2 { font-size: 15px; margin: 20px 0 8px; border-bottom: 1px solid #d4cfc4; padding-bottom: 4px; }
  .meta { font-family: sans-serif; font-size: 13px; color: #5c645e; margin-bottom: 14px; text-align: center; }
  table { width: 100%; border-collapse: collapse; margin: 12px 0; font-family: sans-serif; font-size: 13px; }
  td { border: 1px solid #d4cfc4; padding: 8px 10px; vertical-align: top; text-align: left; }
  td ul { margin: 0; padding-left: 18px; }
  .label { width: 220px; font-weight: 600; background: #faf8f4; }
  .sign { display: flex; justify-content: space-between; gap: 24px; margin-top: 40px; font-family: sans-serif; font-size: 13px; }
  .sign > div { flex: 1; text-align: center; }
</style>
</head>
<body>
  <div class="meta">${esc(profile.schoolName)} · NPSN ${esc(profile.npsn || '-')} · ${esc(profile.academicYear)}</div>
  <h1>Modul Ajar PAUD (Pembelajaran Mendalam)</h1>
  <div class="meta">${esc(mod.weekLabel)} · ${esc(mod.dateRange)} · Usia ${esc(mod.ageGroup)}</div>
  <table>
    <tr><td class="label">Topik / Subtopik</td><td><strong>${esc(mod.title)}</strong><br/>${esc(mod.subtopic)}</td></tr>
    <tr><td class="label">Dimensi Profil Lulusan</td><td>${esc(mod.dplDimensions.join(', '))}</td></tr>
    <tr><td class="label">Elemen Capaian Pembelajaran</td><td>${esc(mod.cpElements.join(', '))}</td></tr>
    <tr><td class="label">Tujuan Pembelajaran</td><td><ul>${mod.learningObjectives.map((o) => `<li>${esc(o)}</li>`).join('')}</ul></td></tr>
    <tr><td class="label">Praktik Pedagogis</td><td>${esc(mod.pedagogyModel)}</td></tr>
    <tr><td class="label">Alat &amp; Bahan Main</td><td>${esc(mod.materials)}</td></tr>
  </table>
  <h2>Pengalaman Belajar (Berkesadaran · Bermakna · Menggembirakan)</h2>
  <table>
    <tr><td class="label">Pertanyaan Pemantik</td><td>${esc(mod.sparkQuestions)}</td></tr>
    <tr><td class="label">Kegiatan Awal (Berkesadaran)</td><td>${esc(mod.openingSteps)}</td></tr>
    <tr><td class="label">Inti — Memahami</td><td>${esc(mod.coreUnderstand)}</td></tr>
    <tr><td class="label">Inti — Mengaplikasi</td><td>${esc(mod.coreApply)}</td></tr>
    <tr><td class="label">Inti — Merefleksi</td><td>${esc(mod.coreReflect)}</td></tr>
    <tr><td class="label">Kegiatan Penutup</td><td>${esc(mod.closingSteps)}</td></tr>
    <tr><td class="label">Rencana Asesmen</td><td>${esc(mod.assessmentPlan)}</td></tr>
  </table>
  <div class="sign">
    <div>Mengetahui,<br/>Kepala Satuan PAUD<br/><br/><br/><strong>${esc(profile.headmasterName || '.........................')}</strong></div>
    <div>Guru Kelas<br/><br/><br/><br/><strong>${esc(profile.teacherName)}</strong></div>
  </div>
</body>
</html>`;
}

export function buildReportHtmlDocument(params: {
  student: Student;
  report: SemesterReport;
  profile: TeacherProfile;
  attendance: { hadir: number; izin: number; sakit: number; alpha: number };
  worshipItems?: WorshipItem[];
  worshipRecords?: WorshipRecord[];
}): string {
  const {
    student,
    report,
    profile,
    attendance,
    worshipItems = [],
    worshipRecords = [],
  } = params;

  const hafalanRows = worshipItems
    .filter((item) => item.category === 'hafalan')
    .map((item) => {
      const recs = worshipRecords
        .filter(
          (r) =>
            r.studentId === student.id &&
            r.worshipItemId === item.id &&
            (!r.semester || r.semester === report.semester)
        )
        .slice()
        .sort((a, b) => b.recordedDate.localeCompare(a.recordedDate));
      if (recs.length === 0) return null;
      return { item, count: recs.length, latest: recs[0] };
    })
    .filter((x): x is { item: WorshipItem; count: number; latest: WorshipRecord } => Boolean(x));

  const hafalanTableRowsHtml =
    hafalanRows.length > 0
      ? hafalanRows
          .map(
            (row, idx) =>
              `<tr>
                <td style="text-align:center;">${String(idx + 1).padStart(2, '0')}</td>
                <td><strong>${esc(row.item.title)}</strong></td>
                <td style="text-align:center;">${row.count}x</td>
                <td style="text-align:center;color:#2f6f5e;font-weight:600;">${esc(row.latest.achievement)}</td>
                <td style="text-align:center;">${esc(row.latest.recordedDate)}</td>
                <td>${esc(row.latest.teacherNote || '-')}</td>
              </tr>`
          )
          .join('')
      : `<tr><td colspan="6" style="text-align:center;color:#5c645e;font-style:italic;">Belum ada catatan hasil perkembangan hafalan pada semester ini.</td></tr>`;

  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>Rapor Perkembangan Anak - ${esc(student.fullName)}</title>
<style>
  body { font-family: Georgia, serif; color: #1f2421; max-width: 780px; margin: 32px auto; line-height: 1.65; padding: 0 20px; }
  h1 { font-size: 22px; margin: 0 0 4px; text-align: center; }
  .sub { text-align: center; font-family: sans-serif; font-size: 13px; color: #5c645e; margin-bottom: 20px; }
  .info { width: 100%; border-collapse: collapse; font-family: sans-serif; font-size: 13px; margin-bottom: 18px; }
  .info td { padding: 4px 8px; text-align: left; }
  .hafalan-box { margin-bottom: 16px; }
  .hafalan-box h3 { margin: 0 0 8px; font-size: 15px; color: #2f6f5e; }
  .hafalan-tbl { width: 100%; border-collapse: collapse; font-family: sans-serif; font-size: 12.5px; }
  .hafalan-tbl th { background: #eaf2ef; color: #1f2421; border: 1px solid #d4cfc4; padding: 6px 8px; font-weight: 600; }
  .hafalan-tbl td { border: 1px solid #d4cfc4; padding: 6px 8px; vertical-align: middle; }
  .section { border: 1px solid #d4cfc4; padding: 14px 16px; margin-bottom: 14px; }
  .section h3 { margin: 0 0 6px; font-size: 15px; color: #2f6f5e; }
  .section p { margin: 0; font-family: sans-serif; font-size: 14px; text-align: justify; }
  .att { width: 100%; border-collapse: collapse; font-family: sans-serif; font-size: 13px; margin-top: 12px; }
  .att th, .att td { border: 1px solid #d4cfc4; padding: 6px 10px; text-align: center; }
  .sign { display: flex; justify-content: space-between; gap: 20px; margin-top: 40px; font-family: sans-serif; font-size: 13px; }
  .sign > div { flex: 1; text-align: center; }
</style>
</head>
<body>
  <h1>Laporan Capaian Pembelajaran Anak Didik</h1>
  <div class="sub">${esc(profile.schoolName)} · ${esc(report.semester)} · Tahun Ajaran ${esc(report.academicYear)}</div>
  <table class="info">
    <tr><td><strong>Nama Anak</strong>: ${esc(student.fullName)} (${esc(student.nickname)})</td><td><strong>Kelompok</strong>: ${esc(profile.classGroup)}</td></tr>
    <tr><td><strong>Kelompok Usia</strong>: ${esc(student.ageGroup)}</td><td><strong>Orang Tua / Wali</strong>: ${esc(student.parentName || '-')}</td></tr>
  </table>
  <div class="hafalan-box">
    <h3>Perkembangan Hafalan Anak</h3>
    <table class="hafalan-tbl">
      <thead>
        <tr>
          <th style="width:42px;text-align:center;">No</th>
          <th>Materi Hafalan</th>
          <th style="width:68px;text-align:center;">Setoran</th>
          <th style="width:86px;text-align:center;">Capaian</th>
          <th style="width:94px;text-align:center;">Tanggal</th>
          <th>Catatan</th>
        </tr>
      </thead>
      <tbody>${hafalanTableRowsHtml}</tbody>
    </table>
  </div>
  <div class="section"><h3>1. Nilai Agama dan Budi Pekerti</h3><p>${esc(report.narrativeAgama)}</p></div>
  <div class="section"><h3>2. Jati Diri</h3><p>${esc(report.narrativeJatiDiri)}</p></div>
  <div class="section"><h3>3. Dasar-dasar Literasi, Matematika, Sains, Teknologi, Rekayasa, dan Seni</h3><p>${esc(report.narrativeLiterasiSteam)}</p></div>
  <div class="section"><h3>4. Refleksi &amp; Saran Penguatan di Rumah</h3><p>${esc(report.reflectionParents)}</p></div>
  <table class="att">
    <thead><tr><th>Hadir</th><th>Izin</th><th>Sakit</th><th>Tanpa Keterangan</th></tr></thead>
    <tbody><tr><td>${attendance.hadir} hari</td><td>${attendance.izin} hari</td><td>${attendance.sakit} hari</td><td>${attendance.alpha} hari</td></tr></tbody>
  </table>
  <div class="sign">
    <div>Orang Tua / Wali<br/><br/><br/><br/><strong>${esc(student.parentName || '.........................')}</strong></div>
    <div>Guru Kelas<br/><br/><br/><br/><strong>${esc(profile.teacherName)}</strong></div>
    <div>Kepala Satuan PAUD<br/><br/><br/><br/><strong>${esc(profile.headmasterName || '.........................')}</strong></div>
  </div>
</body>
</html>`;
}

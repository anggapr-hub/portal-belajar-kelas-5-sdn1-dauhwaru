import { PengaturanData } from '../../types';

export function downloadBlob(content: BlobPart, fileName: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportToCsv(headers: string[], rows: Array<Array<string | number>>, fileName: string) {
  const escapeCell = (cell: string | number) => {
    const str = String(cell ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvLines = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))];
  downloadBlob('\uFEFF' + csvLines.join('\r\n'), fileName, 'text/csv;charset=utf-8;');
}

export function exportToJson(data: unknown, fileName: string) {
  downloadBlob(JSON.stringify(data, null, 2), fileName, 'application/json;charset=utf-8;');
}

export async function fetchKopImageDataUri(): Promise<string | null> {
  try {
    const res = await fetch('/assets/aistudio/KOP_Surat_16b28f26.png');
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to encode KOP image'));
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export function buildDocHtmlDocument(options: {
  title: string;
  subtitle: string;
  pengaturan: PengaturanData;
  tableHeaders: string[];
  tableRows: Array<Array<string | number>>;
  kopImageDataUri?: string | null;
}): string {
  const { title, subtitle, pengaturan, tableHeaders, tableRows, kopImageDataUri } = options;
  const kepsekNama = pengaturan.NAMA_KEPSEK || '........................................';
  const kepsekNip = pengaturan.NIP_KEPSEK ? `NIP. ${pengaturan.NIP_KEPSEK}` : 'NIP. -';
  const guruNama = pengaturan.NAMA_GURU || '........................................';
  const guruNip = pengaturan.NIP_GURU ? `NIP. ${pengaturan.NIP_GURU}` : 'NIP. -';
  const tanggalCetak = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const thead = tableHeaders.map((h) => `<th>${escapeHtml(h)}</th>`).join('');
  const tbody = tableRows
    .map(
      (row) =>
        `<tr>${row.map((cell) => `<td>${escapeHtml(String(cell ?? '-'))}</td>`).join('')}</tr>`
    )
    .join('');

  const kopBlock = kopImageDataUri
    ? `<table width="100%" cellspacing="0" cellpadding="0" style="width:100%;table-layout:fixed;border-collapse:collapse;border:none;mso-width-source:userset;margin-bottom:14px;">
        <tr>
          <td align="center" style="border:none;border-bottom:3px double #111827;padding:0 0 8px 0;text-align:center;">
            <img src="${kopImageDataUri}" alt="KOP Surat SD Negeri 1 Dauh Waru" width="640" height="186" style="width:17cm;max-width:17cm;height:auto;display:block;margin:0 auto;border:0;" />
          </td>
        </tr>
      </table>`
    : `<div class="kop">
        <h2>Pemerintah Kabupaten Jembrana · Dinas Pendidikan, Kepemudaan dan Olahraga</h2>
        <h1>SD NEGERI 1 DAUH WARU</h1>
        <p>Jl. Pulau Nusa Ceningan No.11 Kelurahan Dauhwaru · E-mail: sdnegeri1dauhwaru@gmail.com</p>
      </div>`;

  return `
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <!--[if gte mso 9]>
  <xml>
    <w:WordDocument>
      <w:View>Print</w:View>
      <w:Zoom>100</w:Zoom>
      <w:DoNotOptimizeForBrowser/>
    </w:WordDocument>
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="850" w:header="425" w:footer="425" w:gutter="0"/>
    </w:sectPr>
  </xml>
  <![endif]-->
  <style>
    @page WordSection1 { size: 21cm 29.7cm; mso-page-orientation: portrait; margin: 1.5cm 1.5cm 1.5cm 1.5cm; }
    @page { size: A4 portrait; margin: 1.5cm 1.5cm 1.5cm 1.5cm; }
    div.WordSection1 { page: WordSection1; }
    body { font-family: 'Century Gothic', 'Tw Cen MT', 'Futura', 'Poppins', sans-serif; font-size: 10.5pt; color: #111827; margin: 0; padding: 0; }
    .kop-img-wrap { text-align: center; border-bottom: 3px double #111827; padding-bottom: 8px; margin-bottom: 14px; }
    .kop { font-family: "Times New Roman", serif; text-align: center; border-bottom: 3px double #111827; padding-bottom: 10px; margin-bottom: 14px; }
    .kop h2 { margin: 0; font-size: 13pt; text-transform: uppercase; letter-spacing: 0.5px; }
    .kop h1 { margin: 2px 0; font-size: 15pt; text-transform: uppercase; }
    .kop p { margin: 2px 0 0; font-size: 10pt; color: #374151; }
    .doc-body { font-family: 'Century Gothic', 'Tw Cen MT', 'Futura', 'Poppins', sans-serif; }
    .doc-title { text-align: center; margin: 12px 0 16px; font-family: 'Century Gothic', 'Tw Cen MT', 'Futura', 'Poppins', sans-serif; }
    .doc-title h3 { margin: 0; font-size: 12.5pt; text-transform: uppercase; text-decoration: underline; }
    .doc-title p { margin: 4px 0 0; font-size: 9.5pt; color: #334155; }
    table.data { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-family: 'Century Gothic', 'Tw Cen MT', 'Futura', 'Poppins', sans-serif; }
    table.data th, table.data td { border: 1px solid #374151; padding: 5px 7px; font-size: 9.5pt; font-family: 'Century Gothic', 'Tw Cen MT', 'Futura', 'Poppins', sans-serif; }
    table.data th { background: #F1F5F9; font-weight: bold; text-align: left; }
    table.ttd { width: 100%; margin-top: 24px; border: none; border-collapse: collapse; page-break-inside: avoid; break-inside: avoid; font-family: 'Century Gothic', 'Tw Cen MT', 'Futura', 'Poppins', sans-serif; }
    table.ttd td { width: 50%; text-align: center; vertical-align: top; border: none; padding: 6px 8px; font-size: 10.5pt; font-family: 'Century Gothic', 'Tw Cen MT', 'Futura', 'Poppins', sans-serif; }
    .ttd-space { height: 60px; }
  </style>
</head>
<body>
  <div class="WordSection1">
    ${kopBlock}
    <div class="doc-body">
      <div class="doc-title">
        <h3>${escapeHtml(title)}</h3>
        <p>${escapeHtml(subtitle)}</p>
      </div>
      <table class="data">
        <thead><tr>${thead}</tr></thead>
        <tbody>${tbody}</tbody>
      </table>
      <table class="ttd" style="width:100%;border-collapse:collapse;border:none;margin-top:24px;page-break-inside:avoid;break-inside:avoid;">
        <tr style="page-break-inside:avoid;break-inside:avoid;">
          <td style="width:50%;text-align:center;vertical-align:top;border:none;padding:6px 8px;">
            Mengetahui,<br/>
            Kepala SD NEGERI 1 DAUH WARU
            <div class="ttd-space" style="height:60px;line-height:60px;font-size:1px;">&nbsp;</div>
            <strong><u>${escapeHtml(kepsekNama)}</u></strong><br/>
            <span style="font-size:9.5pt;">${escapeHtml(kepsekNip)}</span>
          </td>
          <td style="width:50%;text-align:center;vertical-align:top;border:none;padding:6px 8px;">
            Dauh Waru, ${escapeHtml(tanggalCetak)}<br/>
            Wali Kelas 5
            <div class="ttd-space" style="height:60px;line-height:60px;font-size:1px;">&nbsp;</div>
            <strong><u>${escapeHtml(guruNama)}</u></strong><br/>
            <span style="font-size:9.5pt;">${escapeHtml(guruNip)}</span>
          </td>
        </tr>
      </table>
    </div>
  </div>
</body>
</html>`;
}

export interface RaportDetailDocStudent {
  noAbsen: string | number;
  namaSiswa: string;
  nisn?: string;
  subjects: Array<{
    mapelLabel: string;
    nilai: number | null;
    kktp?: number;
  }>;
  rataRata: number | null;
  rataRataKktp?: number;
}

export function buildRaportDetailDocHtml(options: {
  title: string;
  subtitle: string;
  semesterLabel: string;
  kktp: number;
  kktpLabel?: string;
  pengaturan: PengaturanData;
  students: RaportDetailDocStudent[];
  kopImageDataUri?: string | null;
  isGuruMapel?: boolean;
}): string {
  const {
    title,
    subtitle,
    semesterLabel,
    kktp,
    kktpLabel,
    pengaturan,
    students,
    kopImageDataUri,
    isGuruMapel = false,
  } = options;

  const fontStack = "'Century Gothic', 'Tw Cen MT', 'Futura', 'Poppins', sans-serif";
  const kepsekNama = pengaturan.NAMA_KEPSEK || '........................................';
  const kepsekNip = pengaturan.NIP_KEPSEK ? `NIP. ${pengaturan.NIP_KEPSEK}` : 'NIP. -';
  const guruNama = pengaturan.NAMA_GURU || '........................................';
  const guruNip = pengaturan.NIP_GURU ? `NIP. ${pengaturan.NIP_GURU}` : 'NIP. -';
  const tanggalCetak = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const kopBlock = kopImageDataUri
    ? `<table width="100%" cellspacing="0" cellpadding="0" style="width:100%;table-layout:fixed;border-collapse:collapse;border:none;mso-width-source:userset;margin-bottom:14px;">
        <tr>
          <td align="center" style="border:none;border-bottom:3px double #111827;padding:0 0 8px 0;text-align:center;">
            <img src="${kopImageDataUri}" alt="KOP Surat SD Negeri 1 Dauh Waru" width="640" height="186" style="width:17cm;max-width:17cm;height:auto;display:block;margin:0 auto;border:0;" />
          </td>
        </tr>
      </table>`
    : `<div class="kop" style="font-family:'Times New Roman',serif;text-align:center;border-bottom:3px double #111827;padding-bottom:10px;margin-bottom:14px;">
        <h2 style="margin:0;font-size:13pt;text-transform:uppercase;letter-spacing:0.5px;">Pemerintah Kabupaten Jembrana · Dinas Pendidikan, Kepemudaan dan Olahraga</h2>
        <h1 style="margin:2px 0;font-size:15pt;text-transform:uppercase;">SD NEGERI 1 DAUH WARU</h1>
        <p style="margin:2px 0 0;font-size:10pt;color:#374151;">Jl. Pulau Nusa Ceningan No.11 Kelurahan Dauhwaru · E-mail: sdnegeri1dauhwaru@gmail.com</p>
      </div>`;

  const signatureBlock = `
    <table style="width:100%;border-collapse:collapse;border:none;margin-top:24px;page-break-inside:avoid;break-inside:avoid;font-family:${fontStack};">
      <tr style="page-break-inside:avoid;break-inside:avoid;">
        <td style="width:50%;text-align:center;vertical-align:top;border:none;padding:6px 8px;font-size:10.5pt;font-family:${fontStack};color:#111827;">
          Mengetahui,<br/>
          Kepala SD NEGERI 1 DAUH WARU
          <div style="height:60px;line-height:60px;font-size:1px;">&nbsp;</div>
          <strong><u>${escapeHtml(kepsekNama)}</u></strong><br/>
          <span style="font-size:9.5pt;">${escapeHtml(kepsekNip)}</span>
        </td>
        <td style="width:50%;text-align:center;vertical-align:top;border:none;padding:6px 8px;font-size:10.5pt;font-family:${fontStack};color:#111827;">
          Dauh Waru, ${escapeHtml(tanggalCetak)}<br/>
          Wali Kelas 5
          <div style="height:60px;line-height:60px;font-size:1px;">&nbsp;</div>
          <strong><u>${escapeHtml(guruNama)}</u></strong><br/>
          <span style="font-size:9.5pt;">${escapeHtml(guruNip)}</span>
        </td>
      </tr>
    </table>`;

  const renderKet = (nilai: number | null, threshold: number = kktp): { label: string; color: string } => {
    if (nilai === null || Number.isNaN(nilai)) {
      return { label: '-', color: '#475569' };
    }
    return nilai >= threshold
      ? { label: 'Tuntas', color: '#047857' }
      : { label: 'Belum Tuntas / Perlu Bimbingan', color: '#B45309' };
  };

  const renderStudentPage = (student: RaportDetailDocStudent): string => {
    const subjectRowsHtml = student.subjects
      .map((subj, sIdx) => {
        const hasScore = subj.nilai !== null && !Number.isNaN(subj.nilai);
        const subjKktp = subj.kktp !== undefined && !Number.isNaN(subj.kktp) ? subj.kktp : kktp;
        const ket = renderKet(subj.nilai, subjKktp);
        const rowBg = sIdx % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
        return `
          <tr style="background:${rowBg};">
            <td style="border:1px solid #374151;padding:6px 8px;text-align:center;font-size:10pt;font-family:${fontStack};">${sIdx + 1}</td>
            <td style="border:1px solid #374151;padding:6px 10px;text-align:left;font-size:10pt;font-family:${fontStack};">${escapeHtml(subj.mapelLabel)}</td>
            <td style="border:1px solid #374151;padding:6px 8px;text-align:center;font-size:10pt;font-family:${fontStack};">${subjKktp}</td>
            <td style="border:1px solid #374151;padding:6px 8px;text-align:center;font-size:10pt;font-weight:bold;font-family:${fontStack};">${hasScore ? subj.nilai : '-'}</td>
            <td style="border:1px solid #374151;padding:6px 10px;text-align:left;font-size:9.5pt;font-weight:bold;color:${ket.color};font-family:${fontStack};">${escapeHtml(ket.label)}</td>
          </tr>`;
      })
      .join('');

    const hasAvg = student.rataRata !== null && !Number.isNaN(student.rataRata);
    const avgKktp =
      student.rataRataKktp !== undefined && !Number.isNaN(student.rataRataKktp)
        ? student.rataRataKktp
        : kktp;
    const avgKet = renderKet(student.rataRata, avgKktp);
    const avgDisplay = hasAvg ? student.rataRata!.toFixed(1) : '-';

    return `
      <div class="student-page">
        ${kopBlock}
        <div style="font-family:${fontStack};">
          <div style="text-align:center;margin:10px 0 16px;">
            <h3 style="margin:0;font-size:12.5pt;text-transform:uppercase;text-decoration:underline;font-family:${fontStack};">${escapeHtml(title)}</h3>
            <p style="margin:4px 0 0;font-size:9.5pt;color:#334155;font-family:${fontStack};">${escapeHtml(subtitle)}</p>
          </div>

          <table style="width:100%;border-collapse:collapse;border:none;margin-bottom:14px;font-size:10pt;font-family:${fontStack};">
            <tr>
              <td style="width:18%;padding:2px 4px;border:none;font-weight:bold;">Nama Siswa</td>
              <td style="width:2%;padding:2px 2px;border:none;">:</td>
              <td style="width:42%;padding:2px 4px;border:none;font-weight:bold;">${escapeHtml(student.namaSiswa || '-')}</td>
              <td style="width:16%;padding:2px 4px;border:none;font-weight:bold;">Kelas</td>
              <td style="width:2%;padding:2px 2px;border:none;">:</td>
              <td style="width:20%;padding:2px 4px;border:none;">5 (Lima)</td>
            </tr>
            <tr>
              <td style="padding:2px 4px;border:none;font-weight:bold;">No. Absen</td>
              <td style="padding:2px 2px;border:none;">:</td>
              <td style="padding:2px 4px;border:none;">${escapeHtml(String(student.noAbsen ?? '-'))}${student.nisn ? ` &nbsp;|&nbsp; NISN: ${escapeHtml(student.nisn)}` : ''}</td>
              <td style="padding:2px 4px;border:none;font-weight:bold;">Semester</td>
              <td style="padding:2px 2px;border:none;">:</td>
              <td style="padding:2px 4px;border:none;">${escapeHtml(semesterLabel)}</td>
            </tr>
            <tr>
              <td style="padding:2px 4px;border:none;font-weight:bold;">Cakupan</td>
              <td style="padding:2px 2px;border:none;">:</td>
              <td style="padding:2px 4px;border:none;">${isGuruMapel ? 'Agama &amp; Bahasa Bali' : 'Seluruh Mata Pelajaran Raport'}</td>
              <td style="padding:2px 4px;border:none;font-weight:bold;">KKTP</td>
              <td style="padding:2px 2px;border:none;">:</td>
              <td style="padding:2px 4px;border:none;">${escapeHtml(kktpLabel || String(kktp))}</td>
            </tr>
          </table>

          <table style="width:100%;border-collapse:collapse;margin-bottom:18px;font-family:${fontStack};">
            <thead>
              <tr style="background:#F1F5F9;">
                <th style="width:7%;border:1px solid #374151;padding:7px 6px;text-align:center;font-size:10pt;font-weight:bold;font-family:${fontStack};">No</th>
                <th style="width:39%;border:1px solid #374151;padding:7px 10px;text-align:left;font-size:10pt;font-weight:bold;font-family:${fontStack};">Mata Pelajaran</th>
                <th style="width:10%;border:1px solid #374151;padding:7px 6px;text-align:center;font-size:10pt;font-weight:bold;font-family:${fontStack};">KKTP</th>
                <th style="width:12%;border:1px solid #374151;padding:7px 6px;text-align:center;font-size:10pt;font-weight:bold;font-family:${fontStack};">Nilai</th>
                <th style="width:32%;border:1px solid #374151;padding:7px 10px;text-align:left;font-size:10pt;font-weight:bold;font-family:${fontStack};">Keterangan / Tuntas</th>
              </tr>
            </thead>
            <tbody>
              ${subjectRowsHtml}
              <tr style="background:#EFF6FF;">
                <td colspan="2" style="border:1px solid #374151;padding:7px 10px;text-align:left;font-size:10pt;font-weight:bold;font-family:${fontStack};">Rata-rata Semester</td>
                <td style="border:1px solid #374151;padding:7px 6px;text-align:center;font-size:10pt;font-weight:bold;font-family:${fontStack};">${avgKktp}</td>
                <td style="border:1px solid #374151;padding:7px 6px;text-align:center;font-size:10.5pt;font-weight:bold;font-family:${fontStack};">${escapeHtml(avgDisplay)}</td>
                <td style="border:1px solid #374151;padding:7px 10px;text-align:left;font-size:9.5pt;font-weight:bold;color:${avgKet.color};font-family:${fontStack};">${escapeHtml(avgKet.label)}</td>
              </tr>
            </tbody>
          </table>

          ${signatureBlock}
        </div>
      </div>`;
  };

  const bodyContent =
    students.length > 0
      ? students
          .map((student, idx) =>
            idx > 0
              ? `<br clear="all" style="mso-special-character:line-break;page-break-before:always;" />${renderStudentPage(student)}`
              : renderStudentPage(student)
          )
          .join('')
      : `<div class="student-page">
          ${kopBlock}
          <div style="font-family:${fontStack};">
            <div style="text-align:center;margin:10px 0 18px;">
              <h3 style="margin:0;font-size:12.5pt;text-transform:uppercase;text-decoration:underline;">${escapeHtml(title)}</h3>
              <p style="margin:4px 0 0;font-size:9.5pt;color:#334155;">${escapeHtml(subtitle)}</p>
            </div>
            <table style="width:100%;border-collapse:collapse;margin-bottom:18px;font-family:${fontStack};">
              <thead>
                <tr style="background:#F1F5F9;">
                  <th style="width:7%;border:1px solid #374151;padding:7px 6px;text-align:center;font-size:10pt;font-weight:bold;">No</th>
                  <th style="width:39%;border:1px solid #374151;padding:7px 10px;text-align:left;font-size:10pt;font-weight:bold;">Mata Pelajaran</th>
                  <th style="width:10%;border:1px solid #374151;padding:7px 6px;text-align:center;font-size:10pt;font-weight:bold;">KKTP</th>
                  <th style="width:12%;border:1px solid #374151;padding:7px 6px;text-align:center;font-size:10pt;font-weight:bold;">Nilai</th>
                  <th style="width:32%;border:1px solid #374151;padding:7px 10px;text-align:left;font-size:10pt;font-weight:bold;">Keterangan / Tuntas</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td colspan="5" style="border:1px solid #374151;padding:18px 10px;text-align:center;font-size:10pt;color:#475569;">
                    Belum ada data siswa raport pada filter yang dipilih.
                  </td>
                </tr>
              </tbody>
            </table>
            ${signatureBlock}
          </div>
        </div>`;

  return `
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <!--[if gte mso 9]>
  <xml>
    <w:WordDocument>
      <w:View>Print</w:View>
      <w:Zoom>100</w:Zoom>
      <w:DoNotOptimizeForBrowser/>
    </w:WordDocument>
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="850" w:header="425" w:footer="425" w:gutter="0"/>
    </w:sectPr>
  </xml>
  <![endif]-->
  <style>
    @page WordSection1 { size: 21cm 29.7cm; mso-page-orientation: portrait; margin: 1.5cm 1.5cm 1.5cm 1.5cm; }
    @page { size: A4 portrait; margin: 1.5cm 1.5cm 1.5cm 1.5cm; }
    div.WordSection1 { page: WordSection1; }
    body { font-family: ${fontStack}; font-size: 10.5pt; color: #111827; margin: 0; padding: 0; }
    .student-page { width: 100%; }
  </style>
</head>
<body>
  <div class="WordSection1">
    ${bodyContent}
  </div>
</body>
</html>`;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

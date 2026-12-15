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
    ? `<div class="kop-img-wrap"><img src="${kopImageDataUri}" alt="KOP Surat SD Negeri 1 Dauh Waru" style="width:100%;max-width:680px;height:auto;" /></div>`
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
  <style>
    body { font-family: 'Century Gothic', 'Tw Cen MT', 'Futura', 'Poppins', sans-serif; font-size: 11pt; color: #111827; margin: 24px; }
    .kop-img-wrap { text-align: center; border-bottom: 3px double #111827; padding-bottom: 8px; margin-bottom: 16px; }
    .kop { font-family: "Times New Roman", serif; text-align: center; border-bottom: 3px double #111827; padding-bottom: 10px; margin-bottom: 16px; }
    .kop h2 { margin: 0; font-size: 13pt; text-transform: uppercase; letter-spacing: 0.5px; }
    .kop h1 { margin: 2px 0; font-size: 15pt; text-transform: uppercase; }
    .kop p { margin: 2px 0 0; font-size: 10pt; color: #374151; }
    .doc-body { font-family: 'Century Gothic', 'Tw Cen MT', 'Futura', 'Poppins', sans-serif; }
    .doc-title { text-align: center; margin: 14px 0 18px; font-family: 'Century Gothic', 'Tw Cen MT', 'Futura', 'Poppins', sans-serif; }
    .doc-title h3 { margin: 0; font-size: 13pt; text-transform: uppercase; text-decoration: underline; }
    .doc-title p { margin: 4px 0 0; font-size: 10.5pt; }
    table.data { width: 100%; border-collapse: collapse; margin-bottom: 24px; font-family: 'Century Gothic', 'Tw Cen MT', 'Futura', 'Poppins', sans-serif; }
    table.data th, table.data td { border: 1px solid #374151; padding: 6px 8px; font-size: 10pt; font-family: 'Century Gothic', 'Tw Cen MT', 'Futura', 'Poppins', sans-serif; }
    table.data th { background: #f1f5f9; font-weight: bold; text-align: left; }
    table.ttd { width: 100%; margin-top: 28px; border: none; font-family: 'Century Gothic', 'Tw Cen MT', 'Futura', 'Poppins', sans-serif; }
    table.ttd td { width: 50%; text-align: center; vertical-align: top; border: none; padding: 8px; font-size: 11pt; font-family: 'Century Gothic', 'Tw Cen MT', 'Futura', 'Poppins', sans-serif; }
    .ttd-space { height: 64px; }
  </style>
</head>
<body>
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
    <table class="ttd">
      <tr>
        <td>
          Mengetahui,<br/>
          Kepala SD NEGERI 1 DAUH WARU
          <div class="ttd-space"></div>
          <strong><u>${escapeHtml(kepsekNama)}</u></strong><br/>
          ${escapeHtml(kepsekNip)}
        </td>
        <td>
          Dauh Waru, ${escapeHtml(tanggalCetak)}<br/>
          Wali Kelas 5
          <div class="ttd-space"></div>
          <strong><u>${escapeHtml(guruNama)}</u></strong><br/>
          ${escapeHtml(guruNip)}
        </td>
      </tr>
    </table>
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

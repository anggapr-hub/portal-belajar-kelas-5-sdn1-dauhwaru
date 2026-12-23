export const KODE_GS_SOURCE = `/**
 * ============================================================================
 * PORTAL BELAJAR & EVALUASI KELAS 5 SD NEGERI 1 DAUH WARU
 * Backend Google Apps Script (Kode.gs) - V8 Runtime
 * ============================================================================
 * Struktur Folder Google Drive (Otomatis dibuat jika belum ada):
 *   WEB SDN1 DAUHWARU/
 *     ├── 01_Master_Data_&_Raport/
 *     │     └── [Spreadsheet] 01_Master_Data_&_Raport
 *     │           (Pengaturan, Siswa, Log_Evaluasi, Raport_Sem1, Raport_Sem2)
 *     ├── 02_Administrasi_Guru/
 *     │     └── [Spreadsheet] 02_Administrasi_Guru (Administrasi_Guru)
 *     ├── 03_Materi_Pembelajaran/
 *     │     └── [Spreadsheet] 03_Materi_Pembelajaran (Tab per Mapel)
 *     └── 04_Aset_Soal_&_GASING/
 *           ├── [Spreadsheet] 02_Bank_Soal_Mapel (Tab per Mapel, Soal_GASING, Hasil_GASING)
 *           ├── Aset_Soal/
 *           ├── GASING_01_Hasil_Siswa/
 *           └── GASING_02_Sudah_Dinilai_Guru/
 *
 * Cara Deploy:
 * 1. Tempel seluruh kode ini ke file Kode.gs di script.google.com
 * 2. Jalankan fungsi setupAwal() sekali untuk inisialisasi Drive & Spreadsheet
 * 3. Deploy > New deployment > Web app > Execute as: Me > Who has access: Anyone
 * ============================================================================
 */

var ROOT_FOLDER_NAME = 'WEB SDN1 DAUHWARU';

var FOLDER_NAMES = {
  MASTER: '01_Master_Data_&_Raport',
  ADMIN: '02_Administrasi_Guru',
  MATERI: '03_Materi_Pembelajaran',
  ASET_GASING: '04_Aset_Soal_&_GASING',
  ASET_SOAL: 'Aset_Soal',
  GASING_SISWA: 'GASING_01_Hasil_Siswa',
  GASING_GURU: 'GASING_02_Sudah_Dinilai_Guru',
};

var SS_NAMES = {
  MASTER: '01_Master_Data_&_Raport',
  ADMIN: '02_Administrasi_Guru',
  MATERI: '03_Materi_Pembelajaran',
  BANK_SOAL: '02_Bank_Soal_Mapel',
};

var MAPEL_LIST = [
  'Bhs_Indonesia',
  'Matematika',
  'IPAS',
  'PKN',
  'KKA_Kls_5',
  'KKA_Kls_6',
  'Seni_Rupa',
  'Bahasa_Bali',
];

var HEADERS = {
  PENGATURAN: ['Key', 'Value'],
  SISWA: ['No_Absen', 'Nama_Siswa', 'NISN', 'Tanggal_Lahir'],
  LOG_EVALUASI: [
    'ID_Hasil',
    'Waktu',
    'Semester',
    'Jenis_Tes',
    'Mapel',
    'Paket_Soal',
    'Nama_Siswa',
    'No_Absen',
    'NISN',
    'Tanggal_Lahir',
    'Skor',
    'Pelanggaran_Tab',
    'Detail_Jawaban',
    'Status_Koreksi',
    'Catatan_Guru',
  ],
  RAPORT: ['No_Absen', 'Nama_Siswa'].concat(MAPEL_LIST).concat(['Rata_Rata']),
  ADMINISTRASI: [
    'ID_Admin',
    'Waktu',
    'Tahun_Pelajaran',
    'Semester',
    'Kategori',
    'Judul_Dokumen',
    'Link_Drive',
    'Catatan',
  ],
  MATERI: [
    'ID_Materi',
    'Semester',
    'Mapel',
    'Bab_Topik',
    'Judul_Materi',
    'Ringkasan_Materi',
    'Isi_Materi',
    'Link_Video_Youtube',
    'Link_Dokumen_Drive',
    'Status',
    'Tanggal',
  ],
  SOAL: [
    'ID_Soal',
    'Semester',
    'Jenis_Tes',
    'Mapel',
    'Paket_Soal',
    'Bab_Topik',
    'Status',
    'Tipe_Soal',
    'Teks_Bacaan',
    'Pertanyaan',
    'Gambar_URL',
    'Opsi_A',
    'Opsi_B',
    'Opsi_C',
    'Opsi_D',
    'Kunci_Jawaban',
    'Kisi_Kisi',
    'Bobot',
  ],
  SOAL_GASING: [
    'ID_Soal',
    'Semester',
    'Judul',
    'Tahap',
    'Status',
    'Instruksi_Soal',
    'Daftar_Soal_10_Plus_1',
  ],
  HASIL_GASING: [
    'ID_Gasing',
    'Waktu',
    'Semester',
    'ID_Paket',
    'No_Absen',
    'Nama_Siswa',
    'Link_Foto_Drive',
    'Nilai_Guru',
    'Catatan_Guru',
    'Link_Foto_Koreksi',
    'Status',
  ],
};

function setupAwal() {
  var env = ensureWorkspace_(true);
  return jsonResponse_({
    success: true,
    message: 'Struktur Drive & Spreadsheet Portal Kelas 5 siap digunakan.',
    data: {
      rootFolderUrl: env.rootFolder.getUrl(),
      masterUrl: env.ssMaster.getUrl(),
      adminUrl: env.ssAdmin.getUrl(),
      materiUrl: env.ssMateri.getUrl(),
      bankSoalUrl: env.ssBankSoal.getUrl(),
    },
  });
}

function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    var action = String(params.action || 'getAllData').trim();

    if (action === 'ping' || action === 'setup') {
      return setupAwal();
    }

    var env = ensureWorkspace_(false);

    if (action === 'getMateri') {
      var mapelParam = String(params.mapel || params.Mapel || '').trim();
      var materiList = readAllMateri_(env.ssMateri, mapelParam);
      return jsonResponse_({ success: true, data: materiList });
    }

    return jsonResponse_({
      success: true,
      data: buildAllPortalData_(env),
    });
  } catch (err) {
    return jsonResponse_({
      success: false,
      error: err && err.message ? err.message : String(err),
    });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var payload = JSON.parse(rawBody);
    var action = String(payload.action || '').trim();
    if (!action) {
      throw new Error('Parameter action tidak ditemukan.');
    }

    var needsDriveFolders =
      (action === 'upsertMateri' && Boolean(payload.fileBase64)) ||
      (action === 'upsertSoal' && Boolean(payload.fileBase64) && payload.skipDriveUpload !== true) ||
      action === 'submitGasingSiswa' ||
      action === 'gradeGasingGuru' ||
      action === 'uploadAdminDoc';

    var env = ensureWorkspace_(needsDriveFolders);
    var result = {};

    switch (action) {
      case 'savePengaturan':
        result = handleSavePengaturan_(env.ssMaster, payload);
        break;
      case 'upsertMateri':
        result = handleUpsertMateri_(env, payload);
        break;
      case 'deleteMateri':
        result = handleDeleteMateri_(env, payload);
        break;
      case 'upsertSoal':
        result = handleUpsertSoal_(env, payload);
        break;
      case 'bulkUpsertSoal':
        result = handleBulkUpsertSoal_(env, payload);
        break;
      case 'batchUpdateSoalStatus':
        result = handleBatchUpdateSoalStatus_(env, payload);
        break;
      case 'deleteSoal':
        result = handleDeleteSoal_(env, payload);
        break;
      case 'deletePaketSoal':
        result = handleDeletePaketSoal_(env, payload);
        break;
      case 'submitEvaluasi':
        result = handleSubmitEvaluasi_(env.ssMaster, payload);
        break;
      case 'gradeEvaluasi':
      case 'koreksiEvaluasi':
      case 'updateEvaluasi':
        result = handleGradeEvaluasi_(env.ssMaster, payload);
        break;
      case 'deleteEvaluasi':
      case 'hapusEvaluasi':
        result = handleDeleteEvaluasi_(env.ssMaster, payload);
        break;
      case 'rekapRaport':
        result = handleRekapRaport_(env.ssMaster);
        break;
      case 'deleteRaport':
        result = handleDeleteRaport_(env.ssMaster, payload);
        break;
      case 'upsertGasingSoal':
        result = handleUpsertGasingSoal_(env.ssBankSoal, payload);
        break;
      case 'deleteGasingSoal':
        result = handleDeleteGasingSoal_(env.ssBankSoal, payload);
        break;
      case 'submitGasingSiswa':
        result = handleSubmitGasingSiswa_(env, payload);
        break;
      case 'gradeGasingGuru':
        result = handleGradeGasingGuru_(env, payload);
        break;
      case 'deleteGasingHasil':
        result = handleDeleteGasingHasil_(env.ssBankSoal, payload);
        break;
      case 'uploadAdminDoc':
        result = handleUploadAdminDoc_(env, payload);
        break;
      case 'deleteAdminDoc':
        result = handleDeleteAdminDoc_(env.ssAdmin, payload);
        break;
      default:
        throw new Error('Action tidak dikenali: ' + action);
    }

    return jsonResponse_({
      success: true,
      message: 'Berhasil memproses ' + action,
      data: result,
    });
  } catch (err) {
    return jsonResponse_({
      success: false,
      error: err && err.message ? err.message : String(err),
    });
  } finally {
    lock.releaseLock();
  }
}

/* ============================================================================
 * INISIALISASI WORKSPACE DRIVE & SPREADSHEET
 * ========================================================================== */

var WORKSPACE_IDS_PROP_KEY = 'PORTAL_WORKSPACE_IDS_V1';

function openCachedWorkspace_(needFolders) {
  try {
    var props = PropertiesService.getScriptProperties();
    var raw = props.getProperty(WORKSPACE_IDS_PROP_KEY);
    if (!raw) return null;
    var ids = JSON.parse(raw);
    if (!ids || !ids.ssMaster || !ids.ssAdmin || !ids.ssMateri || !ids.ssBankSoal) return null;

    var ssMaster = SpreadsheetApp.openById(ids.ssMaster);
    var ssAdmin = SpreadsheetApp.openById(ids.ssAdmin);
    var ssMateri = SpreadsheetApp.openById(ids.ssMateri);
    var ssBankSoal = SpreadsheetApp.openById(ids.ssBankSoal);

    var folders = null;
    var rootFolder = null;
    if (needFolders) {
      if (!ids.rootFolder || !ids.fMaster || !ids.fAdmin || !ids.fMateri || !ids.fAsetGasing || !ids.fAsetSoal || !ids.fGasingSiswa || !ids.fGasingGuru) {
        return null;
      }
      rootFolder = DriveApp.getFolderById(ids.rootFolder);
      folders = {
        master: DriveApp.getFolderById(ids.fMaster),
        admin: DriveApp.getFolderById(ids.fAdmin),
        materi: DriveApp.getFolderById(ids.fMateri),
        asetGasing: DriveApp.getFolderById(ids.fAsetGasing),
        asetSoal: DriveApp.getFolderById(ids.fAsetSoal),
        gasingSiswa: DriveApp.getFolderById(ids.fGasingSiswa),
        gasingGuru: DriveApp.getFolderById(ids.fGasingGuru),
      };
    }

    return {
      rootFolder: rootFolder,
      folders: folders || {},
      ssMaster: ssMaster,
      ssAdmin: ssAdmin,
      ssMateri: ssMateri,
      ssBankSoal: ssBankSoal,
    };
  } catch (cacheErr) {
    return null;
  }
}

function saveWorkspaceIdsCache_(env) {
  try {
    var props = PropertiesService.getScriptProperties();
    props.setProperty(
      WORKSPACE_IDS_PROP_KEY,
      JSON.stringify({
        rootFolder: env.rootFolder.getId(),
        fMaster: env.folders.master.getId(),
        fAdmin: env.folders.admin.getId(),
        fMateri: env.folders.materi.getId(),
        fAsetGasing: env.folders.asetGasing.getId(),
        fAsetSoal: env.folders.asetSoal.getId(),
        fGasingSiswa: env.folders.gasingSiswa.getId(),
        fGasingGuru: env.folders.gasingGuru.getId(),
        ssMaster: env.ssMaster.getId(),
        ssAdmin: env.ssAdmin.getId(),
        ssMateri: env.ssMateri.getId(),
        ssBankSoal: env.ssBankSoal.getId(),
      })
    );
  } catch (ignoreErr) {
    // Abaikan jika ScriptProperties penuh/gagal
  }
}

function ensureWorkspace_(needFolders) {
  var shouldLoadFolders = needFolders === true;
  var cached = openCachedWorkspace_(shouldLoadFolders);
  if (cached) {
    return cached;
  }

  var rootFolder = getOrCreateFolder_(DriveApp.getRootFolder(), ROOT_FOLDER_NAME);
  var fMaster = getOrCreateFolder_(rootFolder, FOLDER_NAMES.MASTER);
  var fAdmin = getOrCreateFolder_(rootFolder, FOLDER_NAMES.ADMIN);
  var fMateri = getOrCreateFolder_(rootFolder, FOLDER_NAMES.MATERI);
  var fAsetGasing = getOrCreateFolder_(rootFolder, FOLDER_NAMES.ASET_GASING);
  var fAsetSoal = getOrCreateFolder_(fAsetGasing, FOLDER_NAMES.ASET_SOAL);
  var fGasingSiswa = getOrCreateFolder_(fAsetGasing, FOLDER_NAMES.GASING_SISWA);
  var fGasingGuru = getOrCreateFolder_(fAsetGasing, FOLDER_NAMES.GASING_GURU);

  var ssMaster = getOrCreateSpreadsheet_(fMaster, SS_NAMES.MASTER);
  var ssAdmin = getOrCreateSpreadsheet_(fAdmin, SS_NAMES.ADMIN);
  var ssMateri = getOrCreateSpreadsheet_(fMateri, SS_NAMES.MATERI);
  var ssBankSoal = getOrCreateSpreadsheet_(fAsetGasing, SS_NAMES.BANK_SOAL);

  // Pastikan tab Master
  var shPengaturan = ensureSheetWithHeaders_(ssMaster, 'Pengaturan', HEADERS.PENGATURAN);
  seedDefaultPengaturan_(shPengaturan);
  ensureSheetWithHeaders_(ssMaster, 'Siswa', HEADERS.SISWA);
  ensureSheetWithHeaders_(ssMaster, 'Log_Evaluasi', HEADERS.LOG_EVALUASI);
  ensureSheetWithHeaders_(ssMaster, 'Raport_Sem1', HEADERS.RAPORT);
  ensureSheetWithHeaders_(ssMaster, 'Raport_Sem2', HEADERS.RAPORT);

  // Pastikan tab Administrasi
  ensureSheetWithHeaders_(ssAdmin, 'Administrasi_Guru', HEADERS.ADMINISTRASI);

  // Pastikan tab Materi per Mapel
  MAPEL_LIST.forEach(function (mapel) {
    ensureSheetWithHeaders_(ssMateri, mapel, HEADERS.MATERI);
  });

  // Pastikan tab Bank Soal per Mapel + GASING
  MAPEL_LIST.forEach(function (mapel) {
    ensureSheetWithHeaders_(ssBankSoal, mapel, HEADERS.SOAL);
  });
  ensureSheetWithHeaders_(ssBankSoal, 'Soal_GASING', HEADERS.SOAL_GASING);
  ensureSheetWithHeaders_(ssBankSoal, 'Hasil_GASING', HEADERS.HASIL_GASING);

  var env = {
    rootFolder: rootFolder,
    folders: {
      master: fMaster,
      admin: fAdmin,
      materi: fMateri,
      asetGasing: fAsetGasing,
      asetSoal: fAsetSoal,
      gasingSiswa: fGasingSiswa,
      gasingGuru: fGasingGuru,
    },
    ssMaster: ssMaster,
    ssAdmin: ssAdmin,
    ssMateri: ssMateri,
    ssBankSoal: ssBankSoal,
  };
  saveWorkspaceIdsCache_(env);
  return env;
}

function getOrCreateFolder_(parent, name) {
  var it = parent.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return parent.createFolder(name);
}

function getOrCreateSpreadsheet_(folder, name) {
  var it = folder.getFilesByName(name);
  while (it.hasNext()) {
    var file = it.next();
    if (file.getMimeType() === MimeType.GOOGLE_SHEETS) {
      return SpreadsheetApp.openById(file.getId());
    }
  }
  var ss = SpreadsheetApp.create(name);
  var ssFile = DriveApp.getFileById(ss.getId());
  ssFile.moveTo(folder);
  return ss;
}

function ensureSheetWithHeaders_(ss, sheetName, headers) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  } else {
    var lastCol = Math.max(sheet.getLastColumn(), 1);
    var currentHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
    headers.forEach(function (h) {
      if (currentHeaders.indexOf(h) === -1) {
        currentHeaders.push(h);
        sheet.getRange(1, currentHeaders.length).setValue(h);
      }
    });
  }
  return sheet;
}

function seedDefaultPengaturan_(sheet) {
  if (sheet.getLastRow() > 1) return;
  var defaults = [
    ['PIN_GURU', '123456'],
    ['KKTP', '75'],
    ['TOKEN_GLOBAL', ''],
    ['TOKEN_UH', ''],
    ['TOKEN_STS', ''],
    ['TOKEN_SAS', ''],
    ['TOKEN_SAT', ''],
    ['NAMA_KEPSEK', ''],
    ['NIP_KEPSEK', ''],
    ['NAMA_GURU', ''],
    ['NIP_GURU', ''],
    ['KEAMANAN_KETAT', 'true'],
    ['TAMPILKAN_KUNCI', 'false'],
  ];
  sheet.getRange(2, 1, defaults.length, 2).setValues(defaults);
}

/* ============================================================================
 * PEMBACAAN DATA (GET)
 * ========================================================================== */

function buildAllPortalData_(env) {
  return {
    pengaturan: readPengaturanObj_(env.ssMaster),
    siswa: sheetToObjects_(env.ssMaster.getSheetByName('Siswa')),
    logEvaluasi: sheetToObjects_(env.ssMaster.getSheetByName('Log_Evaluasi')),
    raportSem1: sheetToObjects_(env.ssMaster.getSheetByName('Raport_Sem1')),
    raportSem2: sheetToObjects_(env.ssMaster.getSheetByName('Raport_Sem2')),
    administrasi: sheetToObjects_(env.ssAdmin.getSheetByName('Administrasi_Guru')),
    materi: readAllMateri_(env.ssMateri, ''),
    soal: readAllSoal_(env.ssBankSoal),
    gasingSoal: sheetToObjects_(env.ssBankSoal.getSheetByName('Soal_GASING')),
    hasilGasing: sheetToObjects_(env.ssBankSoal.getSheetByName('Hasil_GASING')),
    daftarMapel: MAPEL_LIST,
  };
}

function readPengaturanObj_(ssMaster) {
  var rows = sheetToObjects_(ssMaster.getSheetByName('Pengaturan'));
  var obj = {};
  rows.forEach(function (r) {
    var k = String(r.Key || r.key || r.Parameter || '').trim();
    if (k) {
      obj[k] = r.Value !== undefined ? r.Value : r.value;
    }
  });
  return obj;
}

function readAllMateri_(ssMateri, filterMapel) {
  var out = [];
  var target = normalizeMapel_(filterMapel);
  MAPEL_LIST.forEach(function (mapel) {
    if (filterMapel && mapel !== target) return;
    var rows = sheetToObjects_(ssMateri.getSheetByName(mapel));
    rows.forEach(function (r) {
      if (!r.Mapel) r.Mapel = mapel;
      out.push(r);
    });
  });
  return out;
}

function readAllSoal_(ssBankSoal) {
  var out = [];
  var seenSheets = {};
  MAPEL_LIST.forEach(function (mapel) {
    seenSheets[mapel] = true;
    var rows = sheetToObjects_(ssBankSoal.getSheetByName(mapel));
    rows.forEach(function (r) {
      if (!r.Mapel) r.Mapel = mapel;
      out.push(r);
    });
  });
  ssBankSoal.getSheets().forEach(function (sh) {
    var name = sh.getName();
    if (seenSheets[name] || name === 'Soal_GASING' || name === 'Hasil_GASING' || name === 'Sheet1') {
      return;
    }
    var mapelCode = normalizeMapel_(name) || name;
    var rows = sheetToObjects_(sh);
    rows.forEach(function (r) {
      if (!r.Mapel) r.Mapel = mapelCode;
      out.push(r);
    });
  });
  return out;
}

/* ============================================================================
 * HANDLER AKSI POST
 * ========================================================================== */

function handleSavePengaturan_(ssMaster, payload) {
  var sheet = ensureSheetWithHeaders_(ssMaster, 'Pengaturan', HEADERS.PENGATURAN);
  var src = payload.pengaturan && typeof payload.pengaturan === 'object'
    ? payload.pengaturan
    : {};
  var merged = {};

  Object.keys(payload).forEach(function (k) {
    if (k !== 'action' && k !== 'pengaturan' && payload[k] !== undefined) {
      merged[k] = payload[k];
    }
  });
  Object.keys(src).forEach(function (k) {
    if (src[k] !== undefined) {
      merged[k] = src[k];
    }
  });

  var lastRow = sheet.getLastRow();
  var keyToRow = {};
  if (lastRow > 1) {
    var existing = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
    for (var i = 0; i < existing.length; i++) {
      var k = String(existing[i][0] || '').trim();
      if (k) keyToRow[k] = i + 2;
    }
  }

  Object.keys(merged).forEach(function (key) {
    var val = merged[key];
    var storedVal = typeof val === 'boolean' ? (val ? 'true' : 'false') : String(val === null ? '' : val);
    if (keyToRow[key]) {
      sheet.getRange(keyToRow[key], 2).setValue(storedVal);
    } else {
      sheet.appendRow([key, storedVal]);
      keyToRow[key] = sheet.getLastRow();
    }
  });

  return readPengaturanObj_(ssMaster);
}

function handleUpsertMateri_(env, payload) {
  var mapel = normalizeMapel_(payload.Mapel || payload.mapel || payload.sheetName || payload.tab || 'Bhs_Indonesia');
  var sheet = ensureSheetWithHeaders_(env.ssMateri, mapel, HEADERS.MATERI);
  var id = String(
    payload.ID_Materi || payload.Original_ID_Materi || payload.id || payload.kode || ('MTR-' + Date.now())
  ).trim();

  var docUrl = String(payload.Link_Dokumen_Drive || payload.Dokumen_URL || '').trim();
  if (payload.fileBase64) {
    docUrl = saveBase64ToDrive_(
      resolveTargetFolder_(env, payload.targetFolder, env.folders.materi),
      payload.fileBase64,
      payload.fileName || ('Materi_' + id),
      payload.mimeType
    );
  }

  var rowObj = {
    ID_Materi: id,
    Semester: String(payload.Semester || payload.semester || 'Semester 1'),
    Mapel: mapel,
    Bab_Topik: String(payload.Bab_Topik || payload.Topik || ''),
    Judul_Materi: String(payload.Judul_Materi || payload.Judul || ''),
    Ringkasan_Materi: String(payload.Ringkasan_Materi || payload.Ringkasan || ''),
    Isi_Materi: String(payload.Isi_Materi || payload.Isi || ''),
    Link_Video_Youtube: String(payload.Link_Video_Youtube || payload.Video_URL || ''),
    Link_Dokumen_Drive: docUrl,
    Status: String(payload.Status || 'Aktif'),
    Tanggal: new Date().toISOString(),
  };

  var lookupIds = [id];
  if (payload.Original_ID_Materi) {
    lookupIds.push(String(payload.Original_ID_Materi).trim());
  }

  var updatedById = false;
  for (var idx = 0; idx < lookupIds.length; idx++) {
    if (lookupIds[idx] && patchRowByKey_(sheet, ['ID_Materi', 'id', 'kode'], lookupIds[idx], rowObj)) {
      updatedById = true;
      break;
    }
  }

  // Fallback jika baris materi lama di spreadsheet belum memiliki ID_Materi dan sedang mode Edit
  if (!updatedById && payload.isEdit === true && sheet.getLastRow() > 1) {
    var origJudul = String(payload.Original_Judul_Materi || payload.Judul_Materi || '').trim().toLowerCase();
    var targetSem = String(rowObj.Semester || '').trim().toLowerCase();
    if (origJudul) {
      var lastCol = Math.max(sheet.getLastColumn(), 1);
      var hdrs = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
        return String(h || '').trim();
      });
      var lowerHdrs = hdrs.map(function (h) { return h.toLowerCase(); });
      var judulCol = lowerHdrs.indexOf('judul_materi');
      var semCol = lowerHdrs.indexOf('semester');
      if (judulCol !== -1) {
        var rowsData = sheet.getRange(2, 1, sheet.getLastRow() - 1, lastCol).getValues();
        for (var r = 0; r < rowsData.length; r++) {
          var rowJudul = String(rowsData[r][judulCol] || '').trim().toLowerCase();
          var rowSem = semCol !== -1 ? String(rowsData[r][semCol] || '').trim().toLowerCase() : targetSem;
          if (rowJudul === origJudul && (!targetSem || !rowSem || rowSem === targetSem)) {
            var rowValues = hdrs.map(function (h) {
              return rowObj[h] !== undefined ? rowObj[h] : '';
            });
            sheet.getRange(r + 2, 1, 1, hdrs.length).setValues([rowValues]);
            updatedById = true;
            break;
          }
        }
      }
    }
  }

  if (!updatedById) {
    upsertRowByKey_(sheet, ['ID_Materi', 'id', 'kode'], id, rowObj);
  }
  return rowObj;
}

function handleDeleteMateri_(env, payload) {
  var mapel = normalizeMapel_(payload.Mapel || payload.mapel || payload.sheetName || payload.tab || '');
  var targetId = String(payload.ID_Materi || payload.id || payload.kode || '').trim();
  if (!targetId) throw new Error('ID Materi tidak ditemukan.');

  var sheets = mapel ? [env.ssMateri.getSheetByName(mapel)] : env.ssMateri.getSheets();
  var deleted = 0;
  sheets.forEach(function (sh) {
    if (sh) deleted += deleteRowByKeys_(sh, ['ID_Materi', 'id', 'kode'], targetId);
  });

  if (payload.trashDriveFile) {
    trashDriveFilesFromPayload_(payload);
  }
  return { deleted: deleted, id: targetId };
}

function handleUpsertSoal_(env, payload) {
  var mapel = normalizeMapel_(payload.Mapel || payload.mapel || payload.sheetName || payload.tab || 'Bhs_Indonesia');
  var sheet = ensureSheetWithHeaders_(env.ssBankSoal, mapel, HEADERS.SOAL);
  var id = String(
    payload.ID_Soal ||
      payload.id ||
      payload.kode ||
      ('SOAL-' + Date.now() + '-' + Math.floor(Math.random() * 10000))
  ).trim();

  // Jika mode buat soal baru (isNew: true), pastikan ID tidak pernah menimpa baris lama
  if (payload.isNew === true && sheet.getLastRow() > 1) {
    var lastCol = Math.max(sheet.getLastColumn(), 1);
    var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
      return String(h || '').trim();
    });
    var idColIdx = headers.indexOf('ID_Soal');
    if (idColIdx !== -1) {
      var existingVals = sheet.getRange(2, idColIdx + 1, sheet.getLastRow() - 1, 1).getValues();
      var existingSet = {};
      for (var i = 0; i < existingVals.length; i++) {
        var val = String(existingVals[i][0] || '').trim().toLowerCase();
        if (val) existingSet[val] = true;
      }
      if (existingSet[id.toLowerCase()] && payload.manualId === true) {
        throw new Error('ID Soal "' + id + '" sudah digunakan pada mapel ' + mapel + '. Gunakan ID lain atau edit soal yang sudah ada.');
      }
      while (existingSet[id.toLowerCase()]) {
        id = 'SOAL-' + Date.now() + '-' + Math.floor(Math.random() * 10000);
      }
    }
  }

  var imgUrl = String(payload.Gambar_URL || '').trim();
  if (/^data:image\\//i.test(imgUrl) || /^\\[(?:UNGGAH_GAMBAR|GAMBAR)/i.test(imgUrl)) {
    imgUrl = '';
  }
  if (payload.fileBase64 && payload.skipDriveUpload !== true) {
    imgUrl = saveBase64ToDrive_(
      resolveTargetFolder_(env, payload.targetFolder, env.folders.asetSoal),
      payload.fileBase64,
      payload.fileName || ('Soal_' + id),
      payload.mimeType
    );
  }

  var rowObj = {
    ID_Soal: id,
    Semester: String(payload.Semester || payload.semester || 'Semester 1'),
    Jenis_Tes: String(payload.Jenis_Tes || payload.jenis_tes || 'UH'),
    Mapel: mapel,
    Paket_Soal: String(payload.Paket_Soal || payload.Paket || 'Paket 1'),
    Bab_Topik: String(payload.Bab_Topik || ''),
    Status: String(payload.Status || 'Aktif'),
    Tipe_Soal: String(payload.Tipe_Soal || 'PG'),
    Teks_Bacaan: String(
      payload.Teks_Bacaan ||
        payload.teks_bacaan ||
        payload.teksBacaan ||
        payload.TeksBacaan ||
        payload.Wacana ||
        payload.wacana ||
        payload.Bacaan ||
        payload.bacaan ||
        payload.Teks_Wacana ||
        payload.Stimulus ||
        ''
    ),
    Pertanyaan: String(payload.Pertanyaan || ''),
    Gambar_URL: imgUrl,
    Opsi_A: String(payload.Opsi_A || ''),
    Opsi_B: String(payload.Opsi_B || ''),
    Opsi_C: String(payload.Opsi_C || ''),
    Opsi_D: String(payload.Opsi_D || ''),
    Kunci_Jawaban: String(payload.Kunci_Jawaban || ''),
    Kisi_Kisi: String(payload.Kisi_Kisi || ''),
    Bobot: Number(payload.Bobot || 1),
  };

  if (payload.isNew === true) {
    var hdrs = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 1)).getValues()[0].map(function (h) {
      return String(h || '').trim();
    });
    sheet.appendRow(hdrs.map(function (h) {
      return rowObj[h] !== undefined ? rowObj[h] : '';
    }));
  } else {
    upsertRowByKey_(sheet, ['ID_Soal', 'id', 'kode'], id, rowObj);
  }
  return rowObj;
}

function handleBulkUpsertSoal_(env, payload) {
  var rawItems = Array.isArray(payload.items) ? payload.items : Array.isArray(payload.soal) ? payload.soal : [];
  if (rawItems.length === 0) {
    throw new Error('Tidak ada data soal untuk diimpor.');
  }

  var duplicateMode = String(payload.duplicateMode || 'upsert').toLowerCase() === 'skip' ? 'skip' : 'upsert';

  function extractSlotNo_(idStr) {
    var clean = String(idStr || '').trim();
    if (!clean) return null;
    var structured = clean.match(/^[A-Za-z0-9_]+-S[12]-(?:UH|STS|SAS|SAT)-P\\d+-0*(\\d{1,3})$/i);
    if (structured && structured[1]) {
      var n = Number(structured[1]);
      return n >= 1 && n <= 200 ? n : null;
    }
    var generic = clean.match(/[-_](?:NO)?0*(\\d{1,3})$/i);
    if (generic && generic[1] && !/-\\d{4,}-\\d{1,3}$/.test(clean)) {
      var m = Number(generic[1]);
      return m >= 1 && m <= 200 ? m : null;
    }
    return null;
  }

  function makeSlotKey_(mapel, semester, jenis, paket, nomor) {
    return [
      String(mapel || '').trim().toLowerCase(),
      String(semester || '').trim().toLowerCase(),
      String(jenis || '').trim().toLowerCase(),
      String(paket || 'Paket 1').trim().toLowerCase(),
      'NO:' + String(nomor),
    ].join('|');
  }

  function makePertanyaanKey_(mapel, semester, jenis, paket, q) {
    return [
      String(mapel || '').trim().toLowerCase(),
      String(semester || '').trim().toLowerCase(),
      String(jenis || '').trim().toLowerCase(),
      String(paket || 'Paket 1').trim().toLowerCase(),
      'Q:' + String(q || '').toLowerCase().replace(/\\s+/g, ' ').trim(),
    ].join('|');
  }

  var byMapel = {};
  rawItems.forEach(function (itemPayload) {
    var mapel = normalizeMapel_(itemPayload.Mapel || itemPayload.mapel || itemPayload.sheetName || itemPayload.tab || 'Bhs_Indonesia') || 'Bhs_Indonesia';
    if (!byMapel[mapel]) byMapel[mapel] = [];
    byMapel[mapel].push(itemPayload);
  });

  var savedItems = [];
  var skippedImageIds = [];
  var insertedCount = 0;
  var updatedCount = 0;
  var skippedCount = 0;

  Object.keys(byMapel).forEach(function (mapel) {
    var sheet = ensureSheetWithHeaders_(env.ssBankSoal, mapel, HEADERS.SOAL);
    var lastCol = Math.max(sheet.getLastColumn(), 1);
    var hdrs = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
      return String(h || '').trim();
    });
    var idCol = hdrs.indexOf('ID_Soal');
    var semCol = hdrs.indexOf('Semester');
    var jenisCol = hdrs.indexOf('Jenis_Tes');
    var paketCol = hdrs.indexOf('Paket_Soal');
    var qCol = hdrs.indexOf('Pertanyaan');

    var rowById = {};
    var rowBySlot = {};
    var rowByPertanyaan = {};
    var lastRow = sheet.getLastRow();
    var sheetValues = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, hdrs.length).getValues() : [];

    for (var r = 0; r < sheetValues.length; r++) {
      var row = sheetValues[r];
      var existingId = idCol !== -1 ? String(row[idCol] || '').trim() : '';
      var existingSem = semCol !== -1 ? String(row[semCol] || '').trim() : 'Semester 1';
      var existingJenis = jenisCol !== -1 ? String(row[jenisCol] || '').trim() : 'UH';
      var existingPaket = paketCol !== -1 ? String(row[paketCol] || '').trim() : 'Paket 1';
      var existingQ = qCol !== -1 ? String(row[qCol] || '').trim() : '';
      var entry = { rowNum: r + 2, id: existingId };

      if (existingId) {
        rowById[existingId.toLowerCase()] = entry;
        var slotN = extractSlotNo_(existingId);
        if (slotN !== null) {
          var sk = makeSlotKey_(mapel, existingSem, existingJenis, existingPaket, slotN);
          if (!rowBySlot[sk]) rowBySlot[sk] = entry;
        }
      }
      if (existingQ) {
        var qk = makePertanyaanKey_(mapel, existingSem, existingJenis, existingPaket, existingQ);
        if (!rowByPertanyaan[qk]) rowByPertanyaan[qk] = entry;
      }
    }

    var toAppendMatrix = [];
    var seenNewKeys = {};

    byMapel[mapel].forEach(function (itemPayload, idx) {
      var incomingId = String(itemPayload.ID_Soal || itemPayload.id || itemPayload.kode || '').trim();
      var sem = String(itemPayload.Semester || itemPayload.semester || 'Semester 1');
      var jenis = String(itemPayload.Jenis_Tes || itemPayload.jenis_tes || 'UH');
      var paket = String(itemPayload.Paket_Soal || itemPayload.Paket || 'Paket 1');
      var pertanyaan = String(itemPayload.Pertanyaan || '').trim();
      var slotNo = extractSlotNo_(incomingId);

      var match = null;
      if (incomingId && rowById[incomingId.toLowerCase()]) {
        match = rowById[incomingId.toLowerCase()];
      } else if (slotNo !== null) {
        var skIn = makeSlotKey_(mapel, sem, jenis, paket, slotNo);
        if (rowBySlot[skIn]) match = rowBySlot[skIn];
      }
      if (!match && pertanyaan) {
        var qkIn = makePertanyaanKey_(mapel, sem, jenis, paket, pertanyaan);
        if (rowByPertanyaan[qkIn]) match = rowByPertanyaan[qkIn];
      }

      if (match && duplicateMode === 'skip') {
        skippedCount += 1;
        return;
      }

      var finalId = match && match.id ? match.id : (incomingId || ('SOAL-' + Date.now() + '-' + (idx + 1) + '-' + Math.floor(Math.random() * 10000)));

      // Hindari baris ganda di dalam batch yang sama
      if (!match && seenNewKeys[finalId.toLowerCase()]) {
        skippedCount += 1;
        return;
      }

      // Hindari panggilan Google Drive & string base64 besar saat impor massal
      var rawImg = String(itemPayload.Gambar_URL || '').trim();
      var isDeferredImg =
        /^data:image\\//i.test(rawImg) ||
        /^\\[(?:UNGGAH_GAMBAR|GAMBAR)/i.test(rawImg) ||
        Boolean(itemPayload.fileBase64);
      if (isDeferredImg) {
        skippedImageIds.push(finalId);
      }

      var rowObj = {
        ID_Soal: finalId,
        Semester: sem,
        Jenis_Tes: jenis,
        Mapel: mapel,
        Paket_Soal: paket,
        Bab_Topik: String(itemPayload.Bab_Topik || ''),
        Status: String(itemPayload.Status || 'Aktif'),
        Tipe_Soal: String(itemPayload.Tipe_Soal || 'PG'),
        Teks_Bacaan: String(
          itemPayload.Teks_Bacaan ||
            itemPayload.teks_bacaan ||
            itemPayload.teksBacaan ||
            itemPayload.Wacana ||
            itemPayload.wacana ||
            ''
        ),
        Pertanyaan: String(itemPayload.Pertanyaan || ''),
        Gambar_URL: isDeferredImg ? '' : rawImg,
        Opsi_A: String(itemPayload.Opsi_A || ''),
        Opsi_B: String(itemPayload.Opsi_B || ''),
        Opsi_C: String(itemPayload.Opsi_C || ''),
        Opsi_D: String(itemPayload.Opsi_D || ''),
        Kunci_Jawaban: String(itemPayload.Kunci_Jawaban || ''),
        Kisi_Kisi: String(itemPayload.Kisi_Kisi || ''),
        Bobot: Number(itemPayload.Bobot || 1),
      };

      var rowArr = hdrs.map(function (h) {
        return rowObj[h] !== undefined ? rowObj[h] : '';
      });

      if (match) {
        sheet.getRange(match.rowNum, 1, 1, hdrs.length).setValues([rowArr]);
        updatedCount += 1;
      } else {
        seenNewKeys[finalId.toLowerCase()] = true;
        toAppendMatrix.push(rowArr);
        insertedCount += 1;
      }
      savedItems.push(rowObj);
    });

    if (toAppendMatrix.length > 0) {
      var startRow = sheet.getLastRow() + 1;
      sheet.getRange(startRow, 1, toAppendMatrix.length, hdrs.length).setValues(toAppendMatrix);
    }
  });

  return {
    count: insertedCount + updatedCount,
    insertedCount: insertedCount,
    updatedCount: updatedCount,
    skippedCount: skippedCount,
    items: savedItems,
    skippedImageIds: skippedImageIds,
  };
}

function handleBatchUpdateSoalStatus_(env, payload) {
  var mapel = normalizeMapel_(payload.Mapel || payload.mapel || payload.sheetName || payload.tab || 'Bhs_Indonesia');
  var sheet = ensureSheetWithHeaders_(env.ssBankSoal, mapel, HEADERS.SOAL);
  var rawIds = Array.isArray(payload.IDs) ? payload.IDs : Array.isArray(payload.ids) ? payload.ids : [];
  var idSet = {};
  rawIds.forEach(function (itemId) {
    var clean = String(itemId || '').trim();
    if (clean) idSet[clean] = true;
  });
  var nextStatus = String(payload.Status || payload.status || 'Aktif');
  var updated = 0;

  if (sheet.getLastRow() > 1) {
    var lastCol = Math.max(sheet.getLastColumn(), 1);
    var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
      return String(h || '').trim();
    });
    var idCol = headers.indexOf('ID_Soal');
    var statusCol = headers.indexOf('Status');
    if (idCol !== -1 && statusCol !== -1) {
      var numRows = sheet.getLastRow() - 1;
      var idValues = sheet.getRange(2, idCol + 1, numRows, 1).getValues();
      var statusRange = sheet.getRange(2, statusCol + 1, numRows, 1);
      var statusValues = statusRange.getValues();
      for (var i = 0; i < numRows; i++) {
        var rowId = String(idValues[i][0] || '').trim();
        if (rowId && idSet[rowId]) {
          statusValues[i][0] = nextStatus;
          updated += 1;
        }
      }
      if (updated > 0) {
        statusRange.setValues(statusValues);
      }
    }
  }
  return { updated: updated, status: nextStatus };
}

function handleDeleteSoal_(env, payload) {
  var mapel = normalizeMapel_(payload.Mapel || payload.mapel || payload.sheetName || payload.tab || '');
  var targetId = String(payload.ID_Soal || payload.id || payload.kode || '').trim();
  if (!targetId) throw new Error('ID Soal tidak ditemukan.');

  var sheets = mapel ? [env.ssBankSoal.getSheetByName(mapel)] : env.ssBankSoal.getSheets();
  var deleted = 0;
  sheets.forEach(function (sh) {
    if (sh && sh.getName() !== 'Soal_GASING' && sh.getName() !== 'Hasil_GASING') {
      deleted += deleteRowByKeys_(sh, ['ID_Soal', 'id', 'kode'], targetId);
    }
  });

  if (payload.trashDriveFile) {
    trashDriveFilesFromPayload_(payload);
  }
  return { deleted: deleted, id: targetId };
}

function handleDeletePaketSoal_(env, payload) {
  var mapel = normalizeMapel_(payload.Mapel || payload.mapel || payload.sheetName || payload.tab || '');
  if (!mapel) throw new Error('Mapel paket soal tidak ditemukan.');
  var sheet = env.ssBankSoal.getSheetByName(mapel);
  if (!sheet || sheet.getLastRow() <= 1) {
    return { deleted: 0, mapel: mapel, ids: [] };
  }

  var targetSem = String(payload.Semester || payload.semester || '').trim().toLowerCase();
  var targetJenis = normalizeEvalJenis_(payload.Jenis_Tes || payload.jenis_tes || '');
  var targetPaket = String(payload.Paket_Soal || payload.paket_soal || payload.Paket || '')
    .trim()
    .toLowerCase()
    .replace(/\\s+/g, ' ');
  var rawTipe = String(payload.Tipe_Soal || payload.tipe_soal || '').trim().toLowerCase();
  var filterByTipe =
    rawTipe !== '' &&
    rawTipe !== 'all' &&
    rawTipe !== 'semua' &&
    rawTipe.indexOf('gabungan') === -1 &&
    rawTipe.indexOf('gab.') === -1;

  if (!targetPaket) throw new Error('Nama Paket Soal tidak ditemukan.');

  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var numRows = sheet.getLastRow() - 1;
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h || '').trim();
  });
  var semCol = headers.indexOf('Semester');
  var jenisCol = headers.indexOf('Jenis_Tes');
  var paketCol = headers.indexOf('Paket_Soal');
  var tipeCol = headers.indexOf('Tipe_Soal');
  var idCol = headers.indexOf('ID_Soal');
  var imgCol = headers.indexOf('Gambar_URL');

  if (paketCol === -1) throw new Error('Kolom Paket_Soal tidak ditemukan pada sheet ' + mapel + '.');

  var values = sheet.getRange(2, 1, numRows, lastCol).getValues();
  var rowsToDelete = [];
  var deletedIds = [];
  var driveUrls = [];

  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var rowSem = semCol !== -1 ? String(row[semCol] || '').trim().toLowerCase() : '';
    var rowJenis = jenisCol !== -1 ? normalizeEvalJenis_(row[jenisCol]) : '';
    var rowPaket = String(row[paketCol] || '').trim().toLowerCase().replace(/\\s+/g, ' ');
    var rowTipe = tipeCol !== -1 ? String(row[tipeCol] || '').trim().toLowerCase() : '';

    if (rowPaket !== targetPaket) continue;
    if (targetSem && rowSem !== targetSem) continue;
    if (targetJenis && rowJenis !== targetJenis) continue;
    if (filterByTipe && rowTipe !== rawTipe) continue;

    rowsToDelete.push(i + 2);
    if (idCol !== -1 && row[idCol]) deletedIds.push(String(row[idCol]).trim());
    if (imgCol !== -1 && row[imgCol]) driveUrls.push(String(row[imgCol]).trim());
  }

  for (var d = rowsToDelete.length - 1; d >= 0; d--) {
    sheet.deleteRow(rowsToDelete[d]);
  }

  if (payload.trashDriveFile && driveUrls.length > 0) {
    for (var u = 0; u < driveUrls.length; u++) {
      trashDriveFilesFromPayload_({ Gambar_URL: driveUrls[u], linkDrive: driveUrls[u], Link_Drive: driveUrls[u] });
    }
  }

  return {
    deleted: rowsToDelete.length,
    mapel: mapel,
    semester: String(payload.Semester || payload.semester || ''),
    jenisTes: targetJenis,
    paketSoal: String(payload.Paket_Soal || payload.paket_soal || payload.Paket || ''),
    ids: deletedIds,
  };
}

function normalizeEvalAbsen_(raw) {
  var s = String(raw || '').trim();
  if (!s) return '';
  if (/^\\d+$/.test(s)) return String(Number(s));
  return s.toLowerCase();
}

function normalizeEvalJenis_(raw) {
  var j = String(raw || '').trim().toUpperCase();
  if (!j) return '';
  if (j === 'ULANGAN' || j.indexOf('UH') !== -1 || j.indexOf('HARIAN') !== -1) return 'UH';
  if (j.indexOf('STS') !== -1 || j.indexOf('PTS') !== -1 || j.indexOf('TENGAH') !== -1) return 'STS';
  if (j.indexOf('SAS') !== -1 || j.indexOf('PAS') !== -1 || j.indexOf('AKHIR SEMESTER') !== -1) return 'SAS';
  if (j.indexOf('SAT') !== -1 || j.indexOf('PAT') !== -1 || j.indexOf('AKHIR TAHUN') !== -1) return 'SAT';
  return j;
}

function normalizeEvalPaket_(raw) {
  var p = String(raw || '').trim().toLowerCase().replace(/\\s+/g, ' ');
  if (!p) return '';
  if (/^\\d+$/.test(p)) return 'paket ' + p;
  return p;
}

function parseEvalIsoSec_(waktuRaw) {
  if (waktuRaw instanceof Date && !isNaN(waktuRaw.getTime())) {
    return waktuRaw.toISOString().slice(0, 19);
  }
  var w = String(waktuRaw || '').trim();
  if (!w) return '';
  var d = new Date(w);
  if (!isNaN(d.getTime())) {
    return d.toISOString().slice(0, 19);
  }
  return w;
}

function buildEvalCompositeSig_(waktuRaw, absenRaw, namaRaw, jenisRaw, mapelRaw, paketRaw, includePaket) {
  var w = parseEvalIsoSec_(waktuRaw);
  var a = normalizeEvalAbsen_(absenRaw);
  var n = String(namaRaw || '').trim().toLowerCase().replace(/\\s+/g, ' ');
  var j = normalizeEvalJenis_(jenisRaw);
  var m = normalizeMapel_(mapelRaw || '');
  var p = includePaket === false ? '' : normalizeEvalPaket_(paketRaw);
  if (!w && !n) return '';
  return [w, a, n, j, m, p].join('::');
}

function findEvalMatchRows_(sheet, id, payload) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h || '').trim();
  });
  var lowerHeaders = headers.map(function (h) { return h.toLowerCase(); });
  var colIdxAny = function (names) {
    for (var ni = 0; ni < names.length; ni++) {
      var found = lowerHeaders.indexOf(String(names[ni]).toLowerCase());
      if (found !== -1) return found;
    }
    return -1;
  };

  var idColIndices = [];
  ['ID_Hasil', 'id_hasil', 'Kode_Hasil', 'kode_hasil', 'kode', 'ID', 'id'].forEach(function (name) {
    var idx = lowerHeaders.indexOf(name.toLowerCase());
    if (idx !== -1 && idColIndices.indexOf(idx) === -1) idColIndices.push(idx);
  });
  var cWaktu = colIdxAny(['Waktu', 'Tanggal', 'Timestamp']);
  var cAbsen = colIdxAny(['No_Absen', 'no_absen', 'Absen']);
  var cNama = colIdxAny(['Nama_Siswa', 'nama_siswa', 'Nama', 'Siswa']);
  var cJenis = colIdxAny(['Jenis_Tes', 'jenis_tes', 'Jenis', 'Kategori']);
  var cMapel = colIdxAny(['Mapel', 'Mata_Pelajaran', 'mata_pelajaran', 'mapel']);
  var cPaket = colIdxAny(['Paket_Soal', 'paket_soal', 'Paket']);
  var cSkor = colIdxAny(['Skor', 'Nilai', 'Score']);

  var targetIdSet = {};
  var cleanId = String(id || '').trim();
  if (cleanId) targetIdSet[cleanId.toLowerCase()] = true;
  if (payload && Array.isArray(payload.IDs)) {
    payload.IDs.forEach(function (extraId) {
      var cleanExtra = String(extraId || '').trim().toLowerCase();
      if (cleanExtra) targetIdSet[cleanExtra] = true;
    });
  }

  var safePayload = payload || {};
  var targetSig = buildEvalCompositeSig_(
    safePayload.Waktu,
    safePayload.No_Absen,
    safePayload.Nama_Siswa,
    safePayload.Jenis_Tes,
    safePayload.Mapel,
    safePayload.Paket_Soal,
    true
  );
  var targetSigNoPaket = buildEvalCompositeSig_(
    safePayload.Waktu,
    safePayload.No_Absen,
    safePayload.Nama_Siswa,
    safePayload.Jenis_Tes,
    safePayload.Mapel,
    '',
    false
  );
  var hasPayloadPaket = normalizeEvalPaket_(safePayload.Paket_Soal) !== '';
  var targetAbsen = normalizeEvalAbsen_(safePayload.No_Absen);
  var targetNama = String(safePayload.Nama_Siswa || '').trim().toLowerCase().replace(/\\s+/g, ' ');
  var targetJenis = normalizeEvalJenis_(safePayload.Jenis_Tes);
  var targetMapel = normalizeMapel_(safePayload.Mapel || '');
  var targetPaket = normalizeEvalPaket_(safePayload.Paket_Soal);
  var targetMs = safePayload.Waktu ? new Date(safePayload.Waktu).getTime() : NaN;
  var hasTargetSkor = safePayload.Skor !== undefined && safePayload.Skor !== '' && !isNaN(Number(safePayload.Skor));
  var targetSkor = hasTargetSkor ? Number(safePayload.Skor) : NaN;

  var data = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  var matchedRows = [];
  for (var i = 0; i < data.length; i++) {
    var row = data[i];
    var matchedById = false;
    var rowHasAnyId = false;
    for (var k = 0; k < idColIndices.length; k++) {
      var cellId = String(row[idColIndices[k]] || '').trim();
      if (cellId) {
        rowHasAnyId = true;
        if (targetIdSet[cellId.toLowerCase()]) {
          matchedById = true;
          break;
        }
      }
    }

    var rowWaktuRaw = cWaktu !== -1 ? row[cWaktu] : '';
    var rowAbsenRaw = cAbsen !== -1 ? row[cAbsen] : '';
    var rowNamaRaw = cNama !== -1 ? row[cNama] : '';
    var rowJenisRaw = cJenis !== -1 ? row[cJenis] : '';
    var rowMapelRaw = cMapel !== -1 ? row[cMapel] : '';
    var rowPaketRaw = cPaket !== -1 ? row[cPaket] : '';

    var rowSig = buildEvalCompositeSig_(
      rowWaktuRaw,
      rowAbsenRaw,
      rowNamaRaw,
      rowJenisRaw,
      rowMapelRaw,
      rowPaketRaw,
      true
    );
    var rowSigNoPaket = buildEvalCompositeSig_(
      rowWaktuRaw,
      rowAbsenRaw,
      rowNamaRaw,
      rowJenisRaw,
      rowMapelRaw,
      '',
      false
    );

    var matchedBySig =
      (targetSig && rowSig === targetSig) ||
      (!hasPayloadPaket && targetSigNoPaket && rowSigNoPaket === targetSigNoPaket);

    var matchedByTolerance = false;
    if (!matchedById && !matchedBySig && targetNama && targetMapel && targetJenis) {
      var rAbsen = normalizeEvalAbsen_(rowAbsenRaw);
      var rNama = String(rowNamaRaw || '').trim().toLowerCase().replace(/\\s+/g, ' ');
      var rJenis = normalizeEvalJenis_(rowJenisRaw);
      var rMapel = normalizeMapel_(rowMapelRaw || '');
      var rPaket = normalizeEvalPaket_(rowPaketRaw);
      var paketOk = !hasPayloadPaket || !rPaket || rPaket === targetPaket;
      if (rNama === targetNama && (!targetAbsen || !rAbsen || rAbsen === targetAbsen) && rJenis === targetJenis && rMapel === targetMapel && paketOk) {
        var rMs = rowWaktuRaw instanceof Date ? rowWaktuRaw.getTime() : (rowWaktuRaw ? new Date(String(rowWaktuRaw)).getTime() : NaN);
        if (!isNaN(targetMs) && !isNaN(rMs) && Math.abs(rMs - targetMs) <= 5000) {
          matchedByTolerance = true;
        } else if (!rowHasAnyId && hasTargetSkor && cSkor !== -1 && Number(row[cSkor]) === targetSkor) {
          matchedByTolerance = true;
        }
      }
    }

    if (matchedById || matchedBySig || matchedByTolerance) {
      matchedRows.push(i + 2);
    }
  }
  return matchedRows;
}

function handleSubmitEvaluasi_(ssMaster, payload) {
  var sheet = ensureSheetWithHeaders_(ssMaster, 'Log_Evaluasi', HEADERS.LOG_EVALUASI);
  var id = String(payload.ID_Hasil || ('EV-' + Date.now())).trim();
  var rowObj = {
    ID_Hasil: id,
    Waktu: String(payload.Waktu || new Date().toISOString()),
    Semester: String(payload.Semester || 'Semester 1'),
    Jenis_Tes: String(payload.Jenis_Tes || 'UH'),
    Mapel: normalizeMapel_(payload.Mapel || ''),
    Paket_Soal: String(payload.Paket_Soal || 'Paket 1'),
    Nama_Siswa: String(payload.Nama_Siswa || ''),
    No_Absen: String(payload.No_Absen || ''),
    NISN: String(payload.NISN || ''),
    Tanggal_Lahir: String(payload.Tanggal_Lahir || ''),
    Skor: Number(payload.Skor || 0),
    Pelanggaran_Tab: Number(payload.Pelanggaran_Tab || 0),
    Detail_Jawaban: String(payload.Detail_Jawaban || '[]'),
    Status_Koreksi: String(payload.Status_Koreksi || 'Selesai'),
    Catatan_Guru: String(payload.Catatan_Guru || payload.catatan_guru || ''),
  };

  var matchedRows = findEvalMatchRows_(sheet, id, rowObj);
  if (matchedRows.length > 0) {
    var keepRow = matchedRows[0];
    var headers = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 1)).getValues()[0].map(function (h) {
      return String(h || '').trim();
    });
    var rowValues = headers.map(function (h) {
      return rowObj[h] !== undefined ? rowObj[h] : '';
    });
    sheet.getRange(keepRow, 1, 1, headers.length).setValues([rowValues]);
    for (var d = matchedRows.length - 1; d >= 1; d--) {
      sheet.deleteRow(matchedRows[d]);
    }
  } else {
    upsertRowByKey_(sheet, ['ID_Hasil', 'id', 'kode'], id, rowObj);
  }
  handleRekapRaport_(ssMaster);
  return rowObj;
}

function handleGradeEvaluasi_(ssMaster, payload) {
  var sheet = ensureSheetWithHeaders_(ssMaster, 'Log_Evaluasi', HEADERS.LOG_EVALUASI);
  var id = String(payload.ID_Hasil || payload.id || '').trim();
  if (!id) throw new Error('ID_Hasil wajib diisi.');

  var patch = {
    Skor: Number(payload.Skor || 0),
    Detail_Jawaban: String(payload.Detail_Jawaban || '[]'),
    Status_Koreksi: String(payload.Status_Koreksi || 'Sudah Dikoreksi'),
    Catatan_Guru: String(payload.Catatan_Guru || payload.catatan_guru || ''),
  };

  var matchedRows = findEvalMatchRows_(sheet, id, payload);
  if (matchedRows.length === 0) {
    var updated = patchRowByKey_(sheet, ['ID_Hasil', 'id'], id, patch);
    if (!updated) throw new Error('Data evaluasi tidak ditemukan: ' + id);
  } else {
    var keepRow = matchedRows[0];
    var lastCol = Math.max(sheet.getLastColumn(), 1);
    var lowerHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
      return String(h || '').trim().toLowerCase();
    });
    Object.keys(patch).forEach(function (field) {
      var colIdx = lowerHeaders.indexOf(String(field).toLowerCase());
      if (colIdx !== -1) {
        sheet.getRange(keepRow, colIdx + 1).setValue(patch[field]);
      }
    });
    for (var d = matchedRows.length - 1; d >= 1; d--) {
      sheet.deleteRow(matchedRows[d]);
    }
  }
  handleRekapRaport_(ssMaster);
  return { id: id, updated: true };
}

function handleDeleteEvaluasi_(ssMaster, payload) {
  var sheet = ensureSheetWithHeaders_(ssMaster, 'Log_Evaluasi', HEADERS.LOG_EVALUASI);
  var safePayload = payload || {};
  var id = String(safePayload.ID_Hasil || safePayload.id || safePayload.kode || '').trim();
  var hasIdentity = Boolean(id || (safePayload.Nama_Siswa && (safePayload.Waktu || safePayload.Mapel)));
  if (!hasIdentity) throw new Error('ID_Hasil atau identitas hasil evaluasi tidak ditemukan.');

  var matchedRows = findEvalMatchRows_(sheet, id, safePayload);
  var deleted = 0;
  if (matchedRows.length > 0) {
    for (var d = matchedRows.length - 1; d >= 0; d--) {
      sheet.deleteRow(matchedRows[d]);
      deleted += 1;
    }
  } else if (id) {
    deleted = deleteRowByKeys_(
      sheet,
      ['ID_Hasil', 'id_hasil', 'Kode_Hasil', 'kode_hasil', 'kode', 'ID', 'id'],
      id
    );
  }

  if (deleted <= 0) {
    throw new Error(
      'Data evaluasi "' +
        (id || safePayload.Nama_Siswa || '') +
        '" tidak ditemukan di sheet Log_Evaluasi sehingga tidak dapat dihapus.'
    );
  }

  var rekap = handleRekapRaport_(ssMaster);
  return {
    deleted: deleted,
    id: id,
    remainingEvaluasiCount: Math.max(sheet.getLastRow() - 1, 0),
    rekap: rekap,
  };
}

function handleRekapRaport_(ssMaster) {
  var logs = sheetToObjects_(ssMaster.getSheetByName('Log_Evaluasi'));
  var siswaList = sheetToObjects_(ssMaster.getSheetByName('Siswa'));

  var sem1 = buildRaportRows_(logs, siswaList, 'Semester 1');
  var sem2 = buildRaportRows_(logs, siswaList, 'Semester 2');

  writeRaportSheet_(ensureSheetWithHeaders_(ssMaster, 'Raport_Sem1', HEADERS.RAPORT), sem1);
  writeRaportSheet_(ensureSheetWithHeaders_(ssMaster, 'Raport_Sem2', HEADERS.RAPORT), sem2);

  return { sem1Count: sem1.length, sem2Count: sem2.length };
}

function handleDeleteRaport_(ssMaster, payload) {
  var sem = String(payload.Semester || payload.semester || '').toLowerCase();
  var tab = String(payload.tab || payload.sheetName || '').trim();
  var targetTabs = [];
  if (tab) {
    targetTabs.push(tab);
  } else if (sem.indexOf('2') !== -1) {
    targetTabs.push('Raport_Sem2');
  } else if (sem.indexOf('1') !== -1) {
    targetTabs.push('Raport_Sem1');
  } else {
    targetTabs = ['Raport_Sem1', 'Raport_Sem2'];
  }

  targetTabs.forEach(function (name) {
    var sh = ssMaster.getSheetByName(name);
    if (sh && sh.getLastRow() > 1) {
      sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).clearContent();
    }
  });
  return { cleared: targetTabs };
}

function handleUpsertGasingSoal_(ssBankSoal, payload) {
  var sheet = ensureSheetWithHeaders_(ssBankSoal, 'Soal_GASING', HEADERS.SOAL_GASING);
  var lookupKey = String(
    payload.Original_ID_Paket || payload.ID_Soal || payload.ID_Paket || payload.id || payload.kode || ''
  ).trim();
  var id = String(payload.ID_Soal || payload.ID_Paket || payload.id || payload.kode || ('GSG-' + Date.now())).trim();

  var rowObj = {
    ID_Soal: id,
    Semester: String(payload.Semester || 'Umum'),
    Judul: String(payload.Judul || ''),
    Tahap: String(payload.Tahap || ''),
    Status: String(payload.Status || 'Aktif'),
    Instruksi_Soal: String(payload.Instruksi_Soal || payload.Instruksi || ''),
    Daftar_Soal_10_Plus_1: String(payload.Daftar_Soal_10_Plus_1 || payload.Daftar_Soal || ''),
  };

  upsertRowByKey_(sheet, ['ID_Soal', 'ID_Paket', 'id', 'kode'], lookupKey || id, rowObj);
  return rowObj;
}

function handleDeleteGasingSoal_(ssBankSoal, payload) {
  var sheet = ensureSheetWithHeaders_(ssBankSoal, 'Soal_GASING', HEADERS.SOAL_GASING);
  var targetId = String(payload.ID_Soal || payload.ID_Paket || payload.id || payload.kode || '').trim();
  if (!targetId) throw new Error('Parameter hapus paket GASING tidak lengkap.');
  var deleted = deleteRowByKeys_(sheet, ['ID_Soal', 'ID_Paket', 'id', 'kode'], targetId);
  return { deleted: deleted, id: targetId };
}

function handleSubmitGasingSiswa_(env, payload) {
  var sheet = ensureSheetWithHeaders_(env.ssBankSoal, 'Hasil_GASING', HEADERS.HASIL_GASING);
  var id = String(payload.ID_Gasing || payload.id || ('HG-' + Date.now())).trim();

  var rawPaket = String(payload.ID_Paket || '').trim();
  var rawAbsen = String(payload.No_Absen || '').trim();
  var normPaket = rawPaket.toUpperCase();
  var cleanAbsen = rawAbsen.replace(/^#/, '').trim();
  var normAbsen = /^\d+$/.test(cleanAbsen)
    ? String(parseInt(cleanAbsen, 10))
    : cleanAbsen.replace(/^0+(?=\d)/, '').toUpperCase();

  if (normPaket && normAbsen) {
    var existingRows = sheetToObjects_(sheet);
    for (var ri = 0; ri < existingRows.length; ri++) {
      var ex = existingRows[ri];
      var exId = String(ex.ID_Gasing || ex.id || ex.kode || '').trim();
      if (exId && exId === id) continue;
      var exPaket = String(ex.ID_Paket || ex.Paket_Soal || '').trim().toUpperCase();
      var exAbsenRaw = String(ex.No_Absen || ex.no_absen || '').trim().replace(/^#/, '').trim();
      var exAbsen = /^\d+$/.test(exAbsenRaw)
        ? String(parseInt(exAbsenRaw, 10))
        : exAbsenRaw.replace(/^0+(?=\d)/, '').toUpperCase();
      if (exPaket === normPaket && exAbsen === normAbsen) {
        throw new Error(
          'Nomor Absen ' +
            normAbsen +
            ' sudah mengirim pada paket ' +
            rawPaket +
            '. Hubungi guru agar kiriman lama dihapus terlebih dahulu sebelum mengirim ulang.'
        );
      }
    }
  }

  var targetFolder = resolveTargetFolder_(env, payload.targetFolder, env.folders.gasingSiswa);
  var fotoUrls = [];

  if (Array.isArray(payload.files) && payload.files.length > 0) {
    payload.files.forEach(function (f, idx) {
      var b64 = f && (f.fileBase64 || f.base64);
      if (b64) {
        var uploadedUrl = saveBase64ToDrive_(
          targetFolder,
          b64,
          f.fileName || ('GASING_Siswa_' + id + '_Lembar_' + (idx + 1) + '.jpg'),
          f.mimeType
        );
        if (uploadedUrl) fotoUrls.push(uploadedUrl);
      }
    });
  } else if (payload.fileBase64) {
    var singleUrl = saveBase64ToDrive_(
      targetFolder,
      payload.fileBase64,
      payload.fileName || ('GASING_Siswa_' + id + '.jpg'),
      payload.mimeType
    );
    if (singleUrl) fotoUrls.push(singleUrl);
  }

  var fotoUrl = fotoUrls.length > 0
    ? fotoUrls.join(' | ')
    : String(payload.Link_Foto_Drive || '').trim();

  var rowObj = {
    ID_Gasing: id,
    Waktu: new Date().toISOString(),
    Semester: String(payload.Semester || 'Umum'),
    ID_Paket: String(payload.ID_Paket || ''),
    No_Absen: String(payload.No_Absen || ''),
    Nama_Siswa: String(payload.Nama_Siswa || ''),
    Link_Foto_Drive: fotoUrl,
    Nilai_Guru: '',
    Catatan_Guru: '',
    Link_Foto_Koreksi: '',
    Status: String(payload.Status || 'Belum Dikoreksi'),
  };

  upsertRowByKey_(sheet, ['ID_Gasing', 'id', 'kode'], id, rowObj);
  return rowObj;
}

function handleGradeGasingGuru_(env, payload) {
  var sheet = ensureSheetWithHeaders_(env.ssBankSoal, 'Hasil_GASING', HEADERS.HASIL_GASING);
  var id = String(payload.ID_Gasing || payload.id || '').trim();
  if (!id) throw new Error('ID_Gasing wajib diisi.');

  var koreksiFolder = resolveTargetFolder_(env, payload.targetFolder, env.folders.gasingGuru);
  var koreksiUrls = [];
  if (Array.isArray(payload.files) && payload.files.length > 0) {
    payload.files.forEach(function (f, idx) {
      var b64 = f && (f.fileBase64 || f.base64);
      if (b64) {
        var u = saveBase64ToDrive_(
          koreksiFolder,
          b64,
          f.fileName || ('GASING_Koreksi_' + id + '_L' + (idx + 1) + '.png'),
          f.mimeType
        );
        if (u) koreksiUrls.push(u);
      }
    });
  } else if (payload.fileBase64) {
    var singleKoreksi = saveBase64ToDrive_(
      koreksiFolder,
      payload.fileBase64,
      payload.fileName || ('GASING_Koreksi_' + id + '.png'),
      payload.mimeType
    );
    if (singleKoreksi) koreksiUrls.push(singleKoreksi);
  }

  var koreksiUrl = koreksiUrls.length > 0
    ? koreksiUrls.join(' | ')
    : String(payload.Link_Foto_Koreksi || '').trim();

  var patch = {
    Nilai_Guru: String(payload.Nilai_Guru || ''),
    Catatan_Guru: String(payload.Catatan_Guru || ''),
    Status: String(payload.Status || 'Sudah Dikoreksi'),
  };
  if (koreksiUrl) {
    patch.Link_Foto_Koreksi = koreksiUrl;
  }

  var updated = patchRowByKey_(sheet, ['ID_Gasing', 'id'], id, patch);
  if (!updated) throw new Error('Kiriman GASING tidak ditemukan: ' + id);
  return {
    ID_Gasing: id,
    Link_Foto_Koreksi: koreksiUrl,
    Status: patch.Status,
  };
}

function handleDeleteGasingHasil_(ssBankSoal, payload) {
  var sheet = ensureSheetWithHeaders_(ssBankSoal, 'Hasil_GASING', HEADERS.HASIL_GASING);
  var id = String(payload.ID_Gasing || payload.id || payload.kode || '').trim();
  if (!id) throw new Error('ID_Gasing tidak ditemukan.');
  var deleted = deleteRowByKeys_(sheet, ['ID_Gasing', 'id', 'kode'], id);
  if (payload.trashDriveFile) {
    trashDriveFilesFromPayload_(payload);
  }
  return { deleted: deleted, id: id };
}

function handleUploadAdminDoc_(env, payload) {
  var sheet = ensureSheetWithHeaders_(env.ssAdmin, 'Administrasi_Guru', HEADERS.ADMINISTRASI);
  var id = String(payload.ID_Admin || ('ADM-' + Date.now())).trim();

  var tahun = String(payload.Tahun_Pelajaran || payload.tahun_pelajaran || 'Umum').trim() || 'Umum';
  var semester = String(payload.Semester || payload.semester || 'Semester 1').trim() || 'Semester 1';
  var kategori = String(payload.Kategori || payload.kategori || 'Lainnya').trim() || 'Lainnya';

  var fTahun = getOrCreateFolder_(env.folders.admin, tahun);
  var fSemester = getOrCreateFolder_(fTahun, semester);
  var fKategori = getOrCreateFolder_(fSemester, kategori);

  var fileUrl = String(payload.Link_Drive || payload.File_URL || '').trim();
  if (payload.fileBase64) {
    fileUrl = saveBase64ToDrive_(
      fKategori,
      payload.fileBase64,
      payload.fileName || ('Admin_' + id),
      payload.mimeType
    );
  }

  var rowObj = {
    ID_Admin: id,
    Waktu: new Date().toISOString(),
    Tahun_Pelajaran: tahun,
    Semester: semester,
    Kategori: kategori,
    Judul_Dokumen: String(payload.Judul_Dokumen || payload.Judul || ''),
    Link_Drive: fileUrl,
    Catatan: String(payload.Catatan || payload.Keterangan || ''),
  };

  upsertRowByKey_(sheet, ['ID_Admin', 'id', 'kode'], id, rowObj);
  return rowObj;
}

function handleDeleteAdminDoc_(ssAdmin, payload) {
  var sheet = ensureSheetWithHeaders_(ssAdmin, 'Administrasi_Guru', HEADERS.ADMINISTRASI);
  var id = String(payload.ID_Admin || payload.id || payload.kode || '').trim();
  if (!id) throw new Error('ID_Admin tidak ditemukan.');
  var deleted = deleteRowByKeys_(sheet, ['ID_Admin', 'id', 'kode'], id);
  if (payload.trashDriveFile) {
    trashDriveFilesFromPayload_(payload);
  }
  return { deleted: deleted, id: id };
}

/* ============================================================================
 * UTILITAS DRIVE, SHEET & REKAP RAPORT
 * ========================================================================== */

function resolveTargetFolder_(env, pathStr, fallbackFolder) {
  var p = String(pathStr || '');
  if (p.indexOf('GASING_01_Hasil_Siswa') !== -1) return env.folders.gasingSiswa;
  if (p.indexOf('GASING_02_Sudah_Dinilai_Guru') !== -1) return env.folders.gasingGuru;
  if (p.indexOf('Aset_Soal') !== -1) return env.folders.asetSoal;
  if (p.indexOf('03_Materi_Pembelajaran') !== -1) return env.folders.materi;
  if (p.indexOf('02_Administrasi_Guru') !== -1) return env.folders.admin;
  return fallbackFolder;
}

function saveBase64ToDrive_(folder, base64Data, fileName, mimeType) {
  var cleanBase64 = String(base64Data || '').replace(/^data:[^;]+;base64,/, '');
  var bytes = Utilities.base64Decode(cleanBase64);
  var blob = Utilities.newBlob(bytes, mimeType || 'application/octet-stream', fileName || ('file_' + Date.now()));
  var file = folder.createFile(blob);
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {}
  return 'https://drive.google.com/file/d/' + file.getId() + '/view?usp=sharing';
}

function trashDriveFilesFromPayload_(payload) {
  var ids = [];
  if (Array.isArray(payload.fileIds)) {
    payload.fileIds.forEach(function (id) {
      if (id) ids.push(String(id).trim());
    });
  }
  if (payload.fileId) ids.push(String(payload.fileId).trim());
  if (payload.koreksiFileId) ids.push(String(payload.koreksiFileId).trim());

  var linkCandidates = [];
  if (Array.isArray(payload.linkDrives)) {
    linkCandidates = linkCandidates.concat(payload.linkDrives);
  }
  ['linkDrive', 'Link_Drive', 'Link_Dokumen_Drive', 'Dokumen_URL', 'Gambar_URL', 'Link_Foto_Drive', 'Link_Foto_Koreksi', 'File_URL'].forEach(function (k) {
    if (payload[k]) linkCandidates.push(payload[k]);
  });

  linkCandidates.forEach(function (rawEntry) {
    String(rawEntry || '')
      .split(/\\s*\\|\\s*|\\r?\\n/)
      .forEach(function (url) {
        var extracted = extractDriveId_(url);
        if (extracted) ids.push(extracted);
      });
  });

  var seen = {};
  ids.forEach(function (id) {
    if (!id || seen[id]) return;
    seen[id] = true;
    try {
      DriveApp.getFileById(id).setTrashed(true);
    } catch (e) {}
  });
}

function extractDriveId_(url) {
  var s = String(url || '').trim();
  if (!s) return '';
  var m = s.match(/\\/file\\/d\\/([a-zA-Z0-9_-]{10,})/) || s.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (m && m[1]) return m[1];
  if (/^[a-zA-Z0-9_-]{15,80}$/.test(s)) return s;
  return '';
}

function isOfficialEvaluasiForRaport_(r) {
  var rawJenis = String(r.Jenis_Tes || '').trim().toUpperCase();
  var rawId = String(r.ID_Hasil || '').trim().toUpperCase();
  var rawPaket = String(r.Paket_Soal || '').trim().toUpperCase();
  var rawMapel = String(r.Mapel || '').trim().toUpperCase();

  if (
    rawJenis.indexOf('GASING') !== -1 ||
    rawId.indexOf('HG-') === 0 ||
    rawId.indexOf('GSG-') === 0 ||
    rawPaket.indexOf('GASING') !== -1 ||
    rawPaket.indexOf('GSG-') === 0 ||
    rawMapel.indexOf('GASING') !== -1
  ) {
    return false;
  }

  return (
    rawJenis === 'UH' ||
    rawJenis === 'STS' ||
    rawJenis === 'SAS' ||
    rawJenis === 'SAT' ||
    rawJenis === 'ULANGAN' ||
    rawJenis === 'ULANGAN HARIAN' ||
    rawJenis.indexOf('ULANGAN HARIAN') !== -1 ||
    rawJenis.indexOf('(UH)') !== -1 ||
    rawJenis.indexOf('TENGAH SEMESTER') !== -1 ||
    rawJenis.indexOf('(STS)') !== -1 ||
    rawJenis.indexOf('AKHIR SEMESTER') !== -1 ||
    rawJenis.indexOf('(SAS)') !== -1 ||
    rawJenis.indexOf('AKHIR TAHUN') !== -1 ||
    rawJenis.indexOf('(SAT)') !== -1
  );
}

function evalRankScore_(ev) {
  var score = 0;
  var st = String(ev.Status_Koreksi || '').trim().toLowerCase();
  if (st.indexOf('sudah dikoreksi') !== -1) score += 4;
  else if (st.indexOf('selesai') !== -1) score += 2;
  if (String(ev.Catatan_Guru || '').trim() !== '') score += 2;
  return score;
}

function evalTimeMs_(ev) {
  var w = String(ev.Waktu || '').trim();
  if (!w) return 0;
  var ms = Date.parse(w);
  return isNaN(ms) ? 0 : ms;
}

function normalizeJenisRaport_(val) {
  var raw = String(val || 'UH').trim().toUpperCase();
  if (raw === 'UH' || raw === 'ULANGAN' || raw.indexOf('ULANGAN HARIAN') !== -1 || raw.indexOf('(UH)') !== -1) return 'UH';
  if (raw === 'STS' || raw.indexOf('TENGAH SEMESTER') !== -1 || raw.indexOf('(STS)') !== -1) return 'STS';
  if (raw === 'SAS' || raw.indexOf('AKHIR SEMESTER') !== -1 || raw.indexOf('(SAS)') !== -1) return 'SAS';
  if (raw === 'SAT' || raw.indexOf('AKHIR TAHUN') !== -1 || raw.indexOf('(SAT)') !== -1) return 'SAT';
  return raw;
}

function isUngradedPureEssay_(ev) {
  var st = String(ev.Status_Koreksi || '').trim().toLowerCase();
  if (st.indexOf('menunggu') === -1) return false;
  try {
    var details = typeof ev.Detail_Jawaban === 'string' ? JSON.parse(ev.Detail_Jawaban) : ev.Detail_Jawaban;
    if (!Array.isArray(details) || details.length === 0) return false;
    var hasPg = details.some(function (d) {
      var t = String((d && d.tipe) || '').toLowerCase();
      return t.indexOf('uraian') === -1 && t.indexOf('isian') === -1 && t.indexOf('singkat') === -1 && t.indexOf('essay') === -1;
    });
    return !hasPg;
  } catch (e) {
    return false;
  }
}

function deduplicateEvalLogsForRaport_(logs) {
  var result = [];
  var idxById = {};
  var idxBySig = {};

  logs.forEach(function (r) {
    var id = String(r.ID_Hasil || '').trim();
    var sig = buildEvalCompositeSig_(
      r.Waktu,
      r.No_Absen,
      r.Nama_Siswa,
      r.Jenis_Tes,
      r.Mapel,
      r.Paket_Soal
    );

    var existingIdx = id && idxById[id] !== undefined ? idxById[id] : -1;
    if (existingIdx === -1 && sig && idxBySig[sig] !== undefined) {
      existingIdx = idxBySig[sig];
    }

    if (existingIdx === -1) {
      var nextIdx = result.length;
      result.push(r);
      if (id) idxById[id] = nextIdx;
      if (sig) idxBySig[sig] = nextIdx;
    } else {
      var prev = result[existingIdx];
      var prevRank = evalRankScore_(prev);
      var nextRank = evalRankScore_(r);
      if (nextRank > prevRank || (nextRank === prevRank && evalTimeMs_(r) >= evalTimeMs_(prev))) {
        result[existingIdx] = r;
        if (id) idxById[id] = existingIdx;
        if (sig) idxBySig[sig] = existingIdx;
      }
    }
  });

  return result;
}

function buildRaportRows_(logs, siswaList, targetSemester) {
  var map = {};
  var cleanLogs = deduplicateEvalLogsForRaport_(logs || []);

  cleanLogs.forEach(function (r) {
    if (!isOfficialEvaluasiForRaport_(r)) return;
    if (isUngradedPureEssay_(r)) return;

    var sem = String(r.Semester || 'Semester 1').trim();
    var isSem2 = sem === '2' || sem.toLowerCase().indexOf('2') !== -1 || sem.toLowerCase() === 'genap';
    var semNorm = isSem2 ? 'Semester 2' : 'Semester 1';
    if (semNorm !== targetSemester) return;

    if (r.Skor === '' || r.Skor === null || r.Skor === undefined) return;
    var skor = Number(r.Skor);
    if (isNaN(skor)) return;

    var absen = String(r.No_Absen || '').trim();
    var nama = String(r.Nama_Siswa || '').trim().replace(/\\s+/g, ' ');
    if (!nama && !absen) return;

    var mapel = normalizeMapel_(r.Mapel || '');
    if (!mapel || MAPEL_LIST.indexOf(mapel) === -1) return;

    var key = absen + '::' + nama.toLowerCase();
    if (!map[key]) {
      map[key] = { No_Absen: absen, Nama_Siswa: nama, tests: {} };
    }

    var testKey = mapel + '::' + normalizeJenisRaport_(r.Jenis_Tes) + '::' + String(r.Paket_Soal || 'Paket 1').trim();
    var rank = evalRankScore_(r);
    var timeMs = evalTimeMs_(r);
    var prevTest = map[key].tests[testKey];
    if (!prevTest || rank > prevTest.rank || (rank === prevTest.rank && timeMs >= prevTest.timeMs)) {
      map[key].tests[testKey] = { mapel: mapel, skor: skor, rank: rank, timeMs: timeMs };
    }
  });

  return Object.keys(map)
    .map(function (k) {
      var entry = map[k];
      var scoresByMapel = {};
      Object.keys(entry.tests).forEach(function (tk) {
        var t = entry.tests[tk];
        if (!scoresByMapel[t.mapel]) scoresByMapel[t.mapel] = [];
        scoresByMapel[t.mapel].push(t.skor);
      });

      var row = [entry.No_Absen, entry.Nama_Siswa];
      var total = 0;
      var count = 0;
      MAPEL_LIST.forEach(function (m) {
        var arr = scoresByMapel[m] || [];
        if (arr.length > 0) {
          var avg = Math.round(arr.reduce(function (a, b) { return a + b; }, 0) / arr.length);
          row.push(avg);
          total += avg;
          count += 1;
        } else {
          row.push('');
        }
      });
      if (count === 0) return null;
      row.push(Number((total / count).toFixed(1)));
      return row;
    })
    .filter(function (row) { return row !== null; })
    .sort(function (a, b) {
      return Number(a[0] || 999) - Number(b[0] || 999);
    });
}

function writeRaportSheet_(sheet, rows) {
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).clearContent();
  }
  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, HEADERS.RAPORT.length).setValues(rows);
  }
}

function sheetToObjects_(sheet) {
  if (!sheet || sheet.getLastRow() < 2) return [];
  var values = sheet.getDataRange().getValues();
  var headers = values[0].map(function (h) { return String(h || '').trim(); });
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    var hasValue = row.some(function (cell) { return cell !== '' && cell !== null; });
    if (!hasValue) continue;
    var obj = {};
    for (var c = 0; c < headers.length; c++) {
      if (headers[c]) obj[headers[c]] = row[c];
    }
    out.push(obj);
  }
  return out;
}

function upsertRowByKey_(sheet, keyFields, targetId, rowObj) {
  var cleanTargetId = String(targetId || '').trim();
  var lastRow = sheet.getLastRow();
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h || '').trim();
  });

  var matchedRowIdx = -1;
  if (cleanTargetId && lastRow > 1) {
    var data = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
    var lowerHeaders = headers.map(function (h) { return h.toLowerCase(); });
    var keyCols = keyFields
      .map(function (f) { return lowerHeaders.indexOf(String(f).toLowerCase()); })
      .filter(function (idx) { return idx !== -1; });

    for (var i = 0; i < data.length; i++) {
      for (var k = 0; k < keyCols.length; k++) {
        if (String(data[i][keyCols[k]] || '').trim() === cleanTargetId) {
          matchedRowIdx = i + 2;
          break;
        }
      }
      if (matchedRowIdx !== -1) break;
    }
  }

  var rowValues = headers.map(function (h) {
    return rowObj[h] !== undefined ? rowObj[h] : '';
  });

  if (matchedRowIdx !== -1) {
    sheet.getRange(matchedRowIdx, 1, 1, headers.length).setValues([rowValues]);
  } else {
    sheet.appendRow(rowValues);
  }
}

function patchRowByKey_(sheet, keyFields, targetId, patchObj) {
  var cleanTargetId = String(targetId || '').trim();
  var lastRow = sheet.getLastRow();
  if (lastRow < 2 || !cleanTargetId) return false;
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h || '').trim();
  });
  var lowerHeaders = headers.map(function (h) { return h.toLowerCase(); });
  var data = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  var keyCols = keyFields
    .map(function (f) { return lowerHeaders.indexOf(String(f).toLowerCase()); })
    .filter(function (idx) { return idx !== -1; });

  for (var i = 0; i < data.length; i++) {
    var matched = keyCols.some(function (col) {
      return String(data[i][col] || '').trim() === cleanTargetId;
    });
    if (matched) {
      Object.keys(patchObj).forEach(function (field) {
        var colIdx = lowerHeaders.indexOf(String(field).toLowerCase());
        if (colIdx !== -1) {
          sheet.getRange(i + 2, colIdx + 1).setValue(patchObj[field]);
        }
      });
      return true;
    }
  }
  return false;
}

function deleteRowByKeys_(sheet, keyFields, targetId) {
  var cleanTargetId = String(targetId || '').trim().toLowerCase();
  var lastRow = sheet.getLastRow();
  if (lastRow < 2 || !cleanTargetId) return 0;
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h || '').trim();
  });
  var lowerHeaders = headers.map(function (h) { return h.toLowerCase(); });
  var data = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  var keyCols = keyFields
    .map(function (f) { return lowerHeaders.indexOf(String(f).toLowerCase()); })
    .filter(function (idx) { return idx !== -1; });

  var deleted = 0;
  for (var i = data.length - 1; i >= 0; i--) {
    var matched = keyCols.some(function (col) {
      return String(data[i][col] || '').trim().toLowerCase() === cleanTargetId;
    });
    if (matched) {
      sheet.deleteRow(i + 2);
      deleted += 1;
    }
  }
  return deleted;
}

function normalizeMapel_(raw) {
  var s = String(raw || '').trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\\s+/g, ' ');
  if (!s) return '';
  if (s === 'bhs indonesia' || s === 'bahasa indonesia' || s === 'b indonesia' || s === 'b. indonesia' || s === 'bindo') return 'Bhs_Indonesia';
  if (s === 'matematika' || s === 'mtk' || s === 'mat') return 'Matematika';
  if (s === 'ipas' || s === 'ipa' || s === 'ips') return 'IPAS';
  if (s === 'pkn' || s === 'ppkn' || s.indexOf('pancasila') !== -1) return 'PKN';
  if (s === 'kka kls 5' || s === 'kka kelas 5' || s === 'kka 5') return 'KKA_Kls_5';
  if (s === 'kka kls 6' || s === 'kka kelas 6' || s === 'kka 6') return 'KKA_Kls_6';
  if (s === 'seni rupa' || s === 'seni' || s === 'sbdp') return 'Seni_Rupa';
  if (s === 'bahasa bali' || s === 'bhs bali' || s === 'b. bali' || s === 'basa bali' || s === 'bali') return 'Bahasa_Bali';
  return String(raw || '').trim();
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
`;

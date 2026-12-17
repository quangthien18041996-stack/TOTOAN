/**
 * CẦU NỐI LƯU TRỮ GOOGLE DRIVE - HỆ THỐNG DỰ GIỜ TỔ TOÁN
 * TRƯỜNG THCS PHAN VĂN TRỊ - PHƯỜNG HẠNH THÔNG
 * Thư mục gốc: https://drive.google.com/drive/folders/1VPlvxvPQZtg65wJu-h0FJl50atp2QttY
 */

const ROOT_FOLDER_ID = '1VPlvxvPQZtg65wJu-h0FJl50atp2QttY';
const DB_FILE_NAME = 'to_toan_database.json';

function getOrCreateSubFolder(parentFolder, name) {
  const it = parentFolder.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return parentFolder.createFolder(name);
}

function getSystemFolders() {
  const root = DriveApp.getFolderById(ROOT_FOLDER_ID);
  return {
    root: root,
    db: getOrCreateSubFolder(root, '0_Du_Lieu_He_Thong'),
    khbd: getOrCreateSubFolder(root, '1_KHBD_Giao_An'),
    phieu: getOrCreateSubFolder(root, '2_Phieu_Du_Gio_Ca_Nhan'),
    bienban: getOrCreateSubFolder(root, '3_Bien_Ban_Tong_Hop_To')
  };
}

function readDatabase(dbFolder) {
  const files = dbFolder.getFilesByName(DB_FILE_NAME);
  if (files.hasNext()) {
    try {
      const content = files.next().getBlob().getDataAsString('UTF-8');
      return JSON.parse(content);
    } catch (e) {}
  }
  return { sessions: [], observations: [], meetingMinutes: {}, users: null, updatedAt: 0 };
}

function writeDatabase(dbFolder, data) {
  const jsonStr = JSON.stringify(data, null, 2);
  const files = dbFolder.getFilesByName(DB_FILE_NAME);
  if (files.hasNext()) {
    const file = files.next();
    file.setContent(jsonStr);
    return file;
  }
  return dbFolder.createFile(DB_FILE_NAME, jsonStr, MimeType.PLAIN_TEXT);
}

function saveOrReplaceFile(folder, fileName, blob) {
  const existing = folder.getFilesByName(fileName);
  while (existing.hasNext()) {
    existing.next().setTrashed(true);
  }
  const file = folder.createFile(blob);
  file.setName(fileName);
  return file;
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) ? e.parameter.action : 'ping';
    if (action === 'load_db') {
      const folders = getSystemFolders();
      const db = readDatabase(folders.db);
      return jsonResponse({ ok: true, data: db });
    }
    return jsonResponse({
      ok: true,
      message: 'Ket noi Google Drive To Toan THCS Phan Van Tri thanh cong!'
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const body = JSON.parse(e.postData.contents || '{}');
    const action = body.action || '';
    const folders = getSystemFolders();

    if (action === 'upload_khbd') {
      const fileName = body.fileName || ('KHBD_' + Date.now() + '.docx');
      const mimeType = body.mimeType || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      const bytes = Utilities.base64Decode(body.base64Data || '');
      const blob = Utilities.newBlob(bytes, mimeType, fileName);
      const file = saveOrReplaceFile(folders.khbd, fileName, blob);
      return jsonResponse({
        ok: true,
        fileId: file.getId(),
        fileName: file.getName(),
        fileUrl: file.getUrl()
      });
    }

    if (action === 'save_observation') {
      const db = readDatabase(folders.db);
      db.observations = Array.isArray(db.observations) ? db.observations : [];
      const obs = body.observation;
      if (obs && obs.observerName) {
        const idx = db.observations.findIndex(function(o) {
          return (o.sessionId === obs.sessionId) && (o.observerName === obs.observerName);
        });
        if (idx >= 0) db.observations[idx] = obs;
        else db.observations.push(obs);
      }
      db.updatedAt = Date.now();
      writeDatabase(folders.db, db);

      let fileUrl = '';
      if (body.docHtml && body.fileName) {
        const blob = Utilities.newBlob('\ufeff' + body.docHtml, 'application/msword', body.fileName);
        const file = saveOrReplaceFile(folders.phieu, body.fileName, blob);
        fileUrl = file.getUrl();
      }
      return jsonResponse({ ok: true, fileUrl: fileUrl });
    }

    if (action === 'save_sessions') {
      const db = readDatabase(folders.db);
      db.sessions = Array.isArray(body.sessions) ? body.sessions : [];
      if (Array.isArray(body.observations)) {
        db.observations = body.observations;
      }
      db.updatedAt = Date.now();
      writeDatabase(folders.db, db);
      return jsonResponse({ ok: true });
    }

    if (action === 'save_minutes') {
      const db = readDatabase(folders.db);
      db.meetingMinutes = db.meetingMinutes || {};
      if (body.sessionId && body.minutes) {
        db.meetingMinutes[body.sessionId] = body.minutes;
      }
      db.updatedAt = Date.now();
      writeDatabase(folders.db, db);

      let fileUrl = '';
      if (body.docHtml && body.fileName) {
        const blob = Utilities.newBlob('\ufeff' + body.docHtml, 'application/msword', body.fileName);
        const file = saveOrReplaceFile(folders.bienban, body.fileName, blob);
        fileUrl = file.getUrl();
      }
      return jsonResponse({ ok: true, fileUrl: fileUrl });
    }

    if (action === 'save_users') {
      const db = readDatabase(folders.db);
      if (body.users && typeof body.users === 'object') {
        db.users = body.users;
        db.usersUpdatedAt = body.updatedAt || Date.now();
      }
      db.updatedAt = Date.now();
      writeDatabase(folders.db, db);
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}

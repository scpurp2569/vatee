const SPREADSHEET_ID = SpreadsheetApp.getActiveSpreadsheet().getId();
const SHEET_NAME = 'Bookings';
const ROOT_FOLDER_ID = '1WXV_r6hjIsEhrvNVHHitlSIUv1LwvKQn';
const ADMIN_PIN = '2569';

// ลิงก์เพิ่มเพื่อน LINE ของแอดมิน / ทีมคุมจอ LED (ใส่ลิงก์ https://line.me/... ของคุณ)
const ADMIN_LINE_ADD_FRIEND_URL = 'https://line.me/ti/p/v9h_yo86sa';

// ตั้งค่าการแจ้งเตือน Telegram
const TELEGRAM_BOT_TOKEN = '9281079172:AAGsDj8HVpPX2OeV-RESPj4Zc-1aoA6WK_c';
const TELEGRAM_CHAT_ID = '8678468705';

function doGet() {
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle('ระบบจองคิวเวทีหน้าเสาธง')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0');
}

function getOrCreateDateFolder(dateStr) {
  const rootFolder = DriveApp.getFolderById(ROOT_FOLDER_ID);
  const folders = rootFolder.getFoldersByName(dateStr);
  if (folders.hasNext()) {
    return folders.next();
  }
  return rootFolder.createFolder(dateStr);
}

function normalizeSlot(str) {
  return String(str || '').replace(/\s+/g, '').toLowerCase();
}

function parseTimeRangeToMinutes(slotStr) {
  const raw = String(slotStr || '').trim();
  if (!raw) return null;

  const timeMatches = raw.match(/(\d{1,2})[:.](\d{2})/g);
  if (!timeMatches || timeMatches.length === 0) {
    return null;
  }

  const toMins = token => {
    const parts = token.split(/[:.]/);
    const h = Number(parts[0]);
    const m = Number(parts[1]);
    if (h < 0 || h > 23 || m < 0 || m > 59) return null;
    return h * 60 + m;
  };

  const startMin = toMins(timeMatches[0]);
  if (startMin === null) return null;

  if (timeMatches.length >= 2) {
    const endMin = toMins(timeMatches[1]);
    if (endMin === null || endMin <= startMin) {
      return { start: startMin, end: startMin + 1, exactOnly: true };
    }
    return { start: startMin, end: endMin, exactOnly: false };
  }

  return { start: startMin, end: startMin + 1, exactOnly: true };
}

function isTimeSlotConflict(slotA, slotB) {
  const normA = normalizeSlot(slotA);
  const normB = normalizeSlot(slotB);
  if (!normA || !normB) return false;
  if (normA === normB) return true;

  const rangeA = parseTimeRangeToMinutes(slotA);
  const rangeB = parseTimeRangeToMinutes(slotB);

  if (rangeA && rangeB) {
    return rangeA.start < rangeB.end && rangeA.end > rangeB.start;
  }
  return false;
}

function sendTelegramNotification(bookingInfo) {
  if (!bookingInfo || typeof bookingInfo !== 'object') {
    Logger.log('No bookingInfo passed to sendTelegramNotification');
    return;
  }
  if (
    !TELEGRAM_BOT_TOKEN ||
    TELEGRAM_BOT_TOKEN.startsWith('ใส่_') ||
    !TELEGRAM_CHAT_ID ||
    TELEGRAM_CHAT_ID.startsWith('ใส่_')
  ) {
    return;
  }

  const lines = [
    '📣 <b>แจ้งเตือนการจองคิวเวทีหน้าเสาธง</b>',
    '────────────────────',
    `🆔 รหัสคิว: <code>${escapeHtml(bookingInfo.bookingId || '-')}</code>`,
    `👩‍🏫 ครูผู้จอง: <b>${escapeHtml(bookingInfo.teacherName || '-')}</b>`,
    `📅 วันที่: <b>${escapeHtml(bookingInfo.bookingDate || '-')}</b>`,
    `⏰ ช่วงเวลา: <b>${escapeHtml(bookingInfo.timeSlot || '-')}</b>`,
    `📝 กิจกรรม: ${escapeHtml(bookingInfo.activity || '-')}`,
    `👥 จำนวนคน: <b>${Number(bookingInfo.headcount || 0)}</b> คน`,
    `🖥️ จอ LED: <b>${escapeHtml(bookingInfo.useLED || '-')}</b>`
  ];

  if (bookingInfo.useLED === 'ใช้จอ LED') {
    if (bookingInfo.deliveryMethod === 'ส่งทาง LINE') {
      lines.push('💬 ช่องทางส่งไฟล์: <b>ส่งทาง LINE ส่วนตัว</b>');
      if (bookingInfo.lineUrl && /^https?:\/\//i.test(bookingInfo.lineUrl)) {
        lines.push(`🔗 ลิงก์ LINE ส่วนตัว: <a href="${escapeHtml(bookingInfo.lineUrl)}">เปิดลิงก์ LINE ส่วนตัว</a>`);
      } else if (bookingInfo.lineUrl) {
        lines.push(`🔗 ลิงก์/ไอดี LINE ส่วนตัว: <code>${escapeHtml(bookingInfo.lineUrl)}</code>`);
      }
    } else if (bookingInfo.fileUrl && bookingInfo.fileUrl !== '-') {
      lines.push(`📎 ไฟล์ LED: <a href="${bookingInfo.fileUrl}">${escapeHtml(bookingInfo.fileName || 'เปิดไฟล์')}</a>`);
    }
  }

  const payload = {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      chat_id: String(TELEGRAM_CHAT_ID).trim(),
      text: lines.join('\n'),
      parse_mode: 'HTML',
      disable_web_page_preview: true
    }),
    muteHttpExceptions: true
  };

  try {
    const res = UrlFetchApp.fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, payload);
    Logger.log('Telegram response: ' + res.getContentText());
  } catch (tgErr) {
    Logger.log('Telegram notify error: ' + tgErr.message);
  }
}

function testTelegram() {
  const url = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`;
  const payload = {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      chat_id: String(TELEGRAM_CHAT_ID).trim(),
      text: '✅ ทดสอบการแจ้งเตือนระบบจองคิวเวทีหน้าเสาธงสำเร็จ!',
      parse_mode: 'HTML'
    }),
    muteHttpExceptions: true
  };

  const res = UrlFetchApp.fetch(url, payload);
  Logger.log('HTTP Code: ' + res.getResponseCode());
  Logger.log('Telegram response: ' + res.getContentText());
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function submitBooking(formData) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    const sheet = ss.getSheetByName(SHEET_NAME);
    const rows = sheet.getDataRange().getValues();
    const timeSlotClean = String(formData.timeSlot || '').trim();

    if (!timeSlotClean) {
      return {
        success: false,
        message: 'กรุณากรอกช่วงเวลาก่อนครับ'
      };
    }

    for (let i = 1; i < rows.length; i++) {
      const existingDate = formatDateValue(rows[i][3]);
      const existingSlot = String(rows[i][4] || '').trim();
      const existingStatus = String(rows[i][10] || '').trim();

      if (
        existingDate === formData.bookingDate &&
        existingStatus !== 'ยกเลิก' &&
        isTimeSlotConflict(existingSlot, timeSlotClean)
      ) {
        return {
          success: false,
          message: 'ช่วงเวลานี้มีคนจองแล้ว'
        };
      }
    }

    const teacherNameClean = String(formData.teacherName || '').trim();
    const activityClean = String(formData.activity || '').trim();

    let fileName = '-';
    let fileUrl = '-';
    const deliveryMethod = formData.deliveryMethod || 'อัปโหลดไฟล์';
    const lineUrlClean = String(formData.lineUrl || '').trim();

    if (formData.useLED === 'ใช้จอ LED') {
      if (deliveryMethod === 'ส่งทาง LINE') {
        fileName = 'ส่งทาง LINE ส่วนตัว';
        fileUrl = lineUrlClean || '-';
      } else if (formData.fileBase64 && formData.fileName) {
        const targetFolder = getOrCreateDateFolder(formData.bookingDate);
        const decoded = Utilities.base64Decode(formData.fileBase64);
        const cleanTime = timeSlotClean.replace(/[^0-9a-zA-Zก-๙_-]/g, '-');
        const cleanTeacher = teacherNameClean.replace(/\s+/g, '_');
        const finalFileName = `${formData.bookingDate}_${cleanTime}_${cleanTeacher}_${formData.fileName}`;

        const blob = Utilities.newBlob(decoded, formData.mimeType, finalFileName);
        const file = targetFolder.createFile(blob);

        try {
          file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        } catch (shareErr) {
          Logger.log('Set sharing skipped: ' + shareErr.message);
        }

        fileName = finalFileName;
        fileUrl = `https://drive.google.com/file/d/${file.getId()}/view`;
      }
    }

    const bookingId = 'BK-' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd-HHmmss');
    const nowStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
    const headcountNum = Number(formData.headcount);

    sheet.appendRow([
      nowStr,
      bookingId,
      teacherNameClean,
      formData.bookingDate,
      timeSlotClean,
      activityClean,
      headcountNum,
      formData.useLED,
      fileName,
      fileUrl,
      'รออนุมัติ'
    ]);

    sendTelegramNotification({
      bookingId: bookingId,
      teacherName: teacherNameClean,
      bookingDate: formData.bookingDate,
      timeSlot: timeSlotClean,
      activity: activityClean,
      headcount: headcountNum,
      useLED: formData.useLED,
      deliveryMethod: deliveryMethod,
      lineUrl: lineUrlClean,
      fileName: fileName,
      fileUrl: fileUrl
    });

    return {
      success: true,
      message: 'บันทึกการจองเรียบร้อยแล้วครับ',
      bookingId: bookingId
    };
  } catch (err) {
    return {
      success: false,
      message: 'เกิดข้อผิดพลาด: ' + err.message
    };
  } finally {
    lock.releaseLock();
  }
}

function getSlotStartSortValue(slotStr) {
  const parsed = parseTimeRangeToMinutes(slotStr);
  return parsed ? parsed.start : 9999;
}

function getBookings(pin) {
  const isAdmin = pin && String(pin) === String(ADMIN_PIN);
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sheet = ss.getSheetByName(SHEET_NAME);
  const data = sheet.getDataRange().getValues();
  const list = [];

  for (let i = 1; i < data.length; i++) {
    const item = {
      rowIndex: i + 1,
      bookingId: String(data[i][1]),
      teacherName: String(data[i][2]),
      bookingDate: formatDateValue(data[i][3]),
      timeSlot: String(data[i][4]),
      activity: String(data[i][5]),
      headcount: Number(data[i][6] || 0),
      useLED: String(data[i][7]),
      fileName: String(data[i][8]),
      fileUrl: isAdmin ? String(data[i][9]) : '',
      status: String(data[i][10])
    };
    list.push(item);
  }

  list.sort((a, b) => {
    if (a.bookingDate !== b.bookingDate) {
      return a.bookingDate.localeCompare(b.bookingDate);
    }
    const startA = getSlotStartSortValue(a.timeSlot);
    const startB = getSlotStartSortValue(b.timeSlot);
    if (startA !== startB) return startA - startB;
    return a.timeSlot.localeCompare(b.timeSlot);
  });

  return { isAdmin: isAdmin, bookings: list };
}

function updateBookingStatus(pin, rowIndex, newStatus) {
  if (String(pin) !== String(ADMIN_PIN)) {
    return { success: false, message: 'รหัส PIN แอดมินไม่ถูกต้อง' };
  }
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sheet = ss.getSheetByName(SHEET_NAME);
  sheet.getRange(Number(rowIndex), 11).setValue(newStatus);
  return { success: true, message: 'อัปเดตสถานะเรียบร้อยแล้ว' };
}

function formatDateValue(val) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val)) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return String(val).slice(0, 10);
}

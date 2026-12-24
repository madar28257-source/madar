// إعدادات اتصال الصوت. الملف ده عام (أي حد يقدر يقراه) فمتحطش فيه أي مفتاح أو كلمة مرور.
export const STUN_SERVERS = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];

// اختياري: رابط الـ Worker اللي بيدّي بيانات TURN مؤقتة للمستخدم المسجّل دخوله (server/turn-worker.js).
// سيبه فاضي للاتصال المباشر بس (STUN).
export const TURN_CREDENTIALS_URL = 'https://madar-turn.mw190874.workers.dev';

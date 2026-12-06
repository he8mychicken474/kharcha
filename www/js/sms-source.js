// Reads the SMS inbox through the native Android plugin (android/.../SmsReaderPlugin.java).
// In a normal browser this is unavailable and the app falls back to paste / file import.

const cap = () => globalThis.Capacitor;

export function canReadSms() {
  const c = cap();
  return !!(c && c.isNativePlatform && c.isNativePlatform() && c.getPlatform() === 'android');
}

function plugin() {
  const c = cap();
  return c.Plugins?.SmsReader || c.registerPlugin('SmsReader');
}

/**
 * @param {number} since epoch ms; only messages received after this are returned
 * @returns {Promise<{body:string,date:number,address:string}[]>}
 */
export async function readSms(since = 0) {
  if (!canReadSms()) throw new Error('Reading SMS needs the Android app');
  const res = await plugin().read({ since, limit: 5000 });
  return res.messages || [];
}

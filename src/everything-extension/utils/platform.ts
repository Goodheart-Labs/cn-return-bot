/** Whether the extension runs in a phone's or tablet's browser. Firefox,
 *  Vivaldi and a few others run extensions on Android. */
export const ON_ANDROID = /Android/i.test(navigator.userAgent);

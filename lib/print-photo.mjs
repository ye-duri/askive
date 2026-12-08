// Earlier uploads rely on the helper to draw the QR over image 8.
// New event uploads provide a finished print JPEG in private slot 9.
export function printPhotoKey(id, meta) {
  return id + (meta.printQrEmbedded ? '/9' : '/8');
}

export function printOverlayUrl(id, meta, base) {
  return meta.consent === true && !meta.printQrEmbedded ? new URL('/gallery.html#' + id, base).href : '';
}

// The Christmas kiosk has already composited both 600 × 1776 strips and their QR codes.
export function isChristmasPair(meta) {
  return meta.policyVersion === '2026-12-09-christmas-qr' && meta.printQrEmbedded === true;
}

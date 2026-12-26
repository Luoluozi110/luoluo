// FHQS2 使用 UTF-8 字节和标准 Base64。微信逻辑层没有 DOM，也不需要 Node Buffer。
// 只在显式导入和导出时转换；分块解码，避免一次展开整个存档。
export function toB64(text) {
  const encoded = encodeURIComponent(text);
  const bytes = new Uint8Array(encoded.length);
  let n = 0;
  for (let i = 0; i < encoded.length; i++) {
    if (encoded[i] === '%') {
      bytes[n++] = parseInt(encoded.slice(i + 1, i + 3), 16);
      i += 2;
    } else bytes[n++] = encoded.charCodeAt(i);
  }
  if (typeof wx !== 'undefined' && wx.arrayBufferToBase64) {
    return wx.arrayBufferToBase64(bytes.slice(0, n).buffer);
  }
  let binary = '';
  for (let i = 0; i < n; i += 4096) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(n, i + 4096)));
  }
  return btoa(binary);
}

export function fromB64(code) {
  const bytes = typeof wx !== 'undefined' && wx.base64ToArrayBuffer
    ? new Uint8Array(wx.base64ToArrayBuffer(code))
    : Uint8Array.from(atob(code), ch => ch.charCodeAt(0));
  const hex = '0123456789ABCDEF';
  let part = '';
  const chunks = [];
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    part += '%' + hex[b >> 4] + hex[b & 15];
    if (i % 4096 === 4095) { chunks.push(part); part = ''; }
  }
  return decodeURIComponent(chunks.join('') + part);
}

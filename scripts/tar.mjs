// Tiny tar filter for YoWASP's resource tarballs (used by copy-engines.mjs).
/** Keep only the tar entries `keep` accepts. Works on YoWASP's split resource tarballs. */
export function filterTar(buf, keep) {
  const parts = [];
  let off = 0;
  while (off + 512 <= buf.length) {
    const hdr = buf.subarray(off, off + 512);
    const name = hdr.subarray(0, 100).toString('latin1').replace(/\0.*$/s, '');
    if (!name) break;
    const size = parseInt(hdr.subarray(124, 136).toString('latin1').replace(/\0.*$/s, '').trim() || '0', 8);
    const len = 512 + Math.ceil(size / 512) * 512;
    if (keep(name)) parts.push(buf.subarray(off, off + len));
    off += len;
  }
  parts.push(Buffer.alloc(1024));
  return Buffer.concat(parts);
}


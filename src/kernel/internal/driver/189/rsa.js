export const utf8Bytes = (value) => {
  const text = unescape(encodeURIComponent(String(value || "")));
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) out[i] = text.charCodeAt(i);
  return out;
};

const base64ToBytes = (value) => {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const clean = String(value || "").replace(/[\r\n\s]/g, "");
  const out = [];
  for (let i = 0; i < clean.length; i += 4) {
    const a = chars.indexOf(clean[i]);
    const b = chars.indexOf(clean[i + 1]);
    const c = clean[i + 2] === "=" ? -1 : chars.indexOf(clean[i + 2]);
    const d = clean[i + 3] === "=" ? -1 : chars.indexOf(clean[i + 3]);
    if (a < 0 || b < 0) continue;
    out.push((a << 2) | (b >> 4));
    if (c >= 0) out.push(((b & 15) << 4) | (c >> 2));
    if (d >= 0) out.push(((c & 3) << 6) | d);
  }
  return Uint8Array.from(out);
};

const bytesToBase64 = (bytes) => {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    out += chars[a >> 2];
    out += chars[((a & 3) << 4) | ((b || 0) >> 4)];
    out += i + 1 < bytes.length ? chars[((b & 15) << 2) | ((c || 0) >> 6)] : "=";
    out += i + 2 < bytes.length ? chars[c & 63] : "=";
  }
  return out;
};

const hex = (input) => Array.from(input, (b) => b.toString(16).padStart(2, "0")).join("");

const randomNonZeroByte = () => {
  let value = 0;
  while (value === 0) value = Math.floor(Math.random() * 256);
  return value;
};
const bytesToBigInt = (input) => BigInt(`0x${hex(input) || "0"}`);
const bigIntToBytes = (value, length) => {
  let clean = value.toString(16);
  if (clean.length % 2) clean = `0${clean}`;
  const out = new Uint8Array(length);
  const start = Math.max(0, length - clean.length / 2);
  for (let i = 0; i < Math.min(length, clean.length / 2); i += 1) {
    out[start + i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
};
const modPow = (base, exponent, modulus) => {
  let result = 1n;
  let b = base % modulus;
  let e = exponent;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % modulus;
    e >>= 1n;
    b = (b * b) % modulus;
  }
  return result;
};
const readDerLength = (bytes, cursor) => {
  let length = bytes[cursor.index];
  cursor.index += 1;
  if (length < 0x80) return length;
  const count = length & 0x7f;
  length = 0;
  for (let i = 0; i < count; i += 1) {
    length = (length << 8) | bytes[cursor.index];
    cursor.index += 1;
  }
  return length;
};
const readDer = (bytes, cursor, tag) => {
  if (bytes[cursor.index] !== tag) throw new Error("invalid 189Cloud RSA public key");
  cursor.index += 1;
  const length = readDerLength(bytes, cursor);
  const start = cursor.index;
  cursor.index += length;
  return bytes.slice(start, start + length);
};
const parseRsaPublicKey = (jRsakey) => {
  const der = base64ToBytes(String(jRsakey || "").replace(/-----[^-]+-----/g, "").replace(/\s+/g, ""));
  const outerCursor = { index: 0 };
  const spki = readDer(der, outerCursor, 0x30);
  const spkiCursor = { index: 0 };
  readDer(spki, spkiCursor, 0x30);
  const bitString = readDer(spki, spkiCursor, 0x03);
  const rsaDer = bitString.slice(1);
  const rsaCursor = { index: 0 };
  const sequence = readDer(rsaDer, rsaCursor, 0x30);
  const seqCursor = { index: 0 };
  let modulus = readDer(sequence, seqCursor, 0x02);
  const exponent = readDer(sequence, seqCursor, 0x02);
  while (modulus.length > 1 && modulus[0] === 0) modulus = modulus.slice(1);
  return { exponent: bytesToBigInt(exponent), modulus: bytesToBigInt(modulus), size: modulus.length };
};
const b64map = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const biRm = "0123456789abcdefghijklmnopqrstuvwxyz";
const int2char = (value) => biRm[value];
const b64tohex = (value) => {
  let out = "";
  let e = 0;
  let c = 0;
  for (const item of String(value || "")) {
    if (item === "=") continue;
    const v = b64map.indexOf(item);
    if (v < 0) continue;
    if (e === 0) {
      e = 1;
      out += int2char(v >> 2);
      c = 3 & v;
    } else if (e === 1) {
      e = 2;
      out += int2char((c << 2) | (v >> 4));
      c = 15 & v;
    } else if (e === 2) {
      e = 3;
      out += int2char(c);
      out += int2char(v >> 2);
      c = 3 & v;
    } else {
      e = 0;
      out += int2char((c << 2) | (v >> 4));
      out += int2char(15 & v);
    }
  }
  if (e === 1) out += int2char(c << 2);
  return out;
};
export const rsaEncode = (origData, jRsakey, hexOutput) => {
  const { exponent, modulus, size } = parseRsaPublicKey(jRsakey);
  if (origData.length > size - 11) throw new Error("189Cloud RSA payload too large");
  const encoded = new Uint8Array(size);
  encoded[0] = 0x00;
  encoded[1] = 0x02;
  const padEnd = size - origData.length - 1;
  for (let i = 2; i < padEnd; i += 1) encoded[i] = randomNonZeroByte();
  encoded[padEnd] = 0x00;
  encoded.set(origData, padEnd + 1);
  const encrypted = bigIntToBytes(modPow(bytesToBigInt(encoded), exponent, modulus), size);
  const b64 = bytesToBase64(encrypted);
  return hexOutput ? b64tohex(b64) : b64;
};

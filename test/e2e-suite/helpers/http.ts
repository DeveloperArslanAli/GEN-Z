import request, { Response } from 'supertest';
import * as zlib from 'zlib';
import { getEnvConfig } from './env';

export interface AuthUserPayload {
  id: string;
  email: string;
  fullName: string;
  role: 'ADMIN' | 'TUTOR';
  tutorProfileId: string | null;
}

export interface LoginResult {
  user: AuthUserPayload;
  redirectTo: string;
  cookie: string;
  token: string;
  setCookieHeaders: string[];
}

export function getBaseUrl(): string {
  return process.env.E2E_BASE_URL || `http://127.0.0.1:${getEnvConfig().e2ePort}`;
}

export function api(baseUrl: string = getBaseUrl()) {
  return request(baseUrl);
}

export function extractSetCookies(res: Response): string[] {
  const raw = res.headers['set-cookie'];
  if (!raw) return [];
  return Array.isArray(raw) ? raw : [String(raw)];
}

export function extractAuthCookie(res: Response): string {
  const cookies = extractSetCookies(res);
  const found = cookies.find((c) => c.startsWith('genz_token='));
  if (!found) {
    throw new Error(`Expected genz_token cookie in response headers, got: ${JSON.stringify(cookies)}`);
  }
  return found.split(';')[0];
}

export async function loginAs(
  email: string,
  password: string,
  baseUrl: string = getBaseUrl(),
  next?: string,
): Promise<LoginResult> {
  const payload: Record<string, string> = { email, password };
  if (next !== undefined) {
    payload.next = next;
  }

  const res = await api(baseUrl)
    .post('/api/auth/login')
    .send(payload)
    .expect(200);

  const setCookieHeaders = extractSetCookies(res);
  const cookie = extractAuthCookie(res);
  const token = cookie.replace(/^genz_token=/, '');

  return {
    user: res.body.user as AuthUserPayload,
    redirectTo: res.body.redirectTo as string,
    cookie,
    token,
    setCookieHeaders,
  };
}

export async function loginAsAdmin(baseUrl: string = getBaseUrl()): Promise<LoginResult> {
  return loginAs('admin@genz.test', 'Admin@123456', baseUrl);
}

export async function loginAsTutor1(baseUrl: string = getBaseUrl()): Promise<LoginResult> {
  return loginAs('tutor1@genz.test', 'Tutor@123456', baseUrl);
}

export async function loginAsTutor2(baseUrl: string = getBaseUrl()): Promise<LoginResult> {
  return loginAs('tutor2@genz.test', 'Tutor@123456', baseUrl);
}

// --- Binary Fixture Builders ---

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

export function createValidPngBuffer(): Buffer {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0); // width = 1
  ihdr.writeUInt32BE(1, 4); // height = 1
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const rawPixel = Buffer.from([0x00, 0x25, 0x63, 0xeb]); // filter 0 + 1 RGB pixel
  const compressed = zlib.deflateSync(rawPixel);
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export function createValidJpegBuffer(): Buffer {
  return Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
  ]);
}

export function createValidWebpBuffer(): Buffer {
  const payload = Buffer.from([
    0x56, 0x50, 0x38, 0x20, 0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  ]);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 4, 'ascii');
  header.writeUInt32LE(4 + payload.length, 4);
  header.write('WEBP', 8, 4, 'ascii');
  return Buffer.concat([header, payload]);
}

export function createValidMp4Buffer(): Buffer {
  // Valid ftyp + free + mdat MP4 container (>64 bytes for Range 0-63 testing)
  const ftypBody = Buffer.concat([
    Buffer.from('isom', 'ascii'),
    Buffer.from([0x00, 0x00, 0x02, 0x00]),
    Buffer.from('isomiso2avc1mp41', 'ascii'),
  ]);
  const ftyp = Buffer.alloc(8 + ftypBody.length);
  ftyp.writeUInt32BE(ftyp.length, 0);
  ftyp.write('ftyp', 4, 4, 'ascii');
  ftypBody.copy(ftyp, 8);

  const mdatBody = Buffer.alloc(128, 0x42);
  const mdat = Buffer.alloc(8 + mdatBody.length);
  mdat.writeUInt32BE(mdat.length, 0);
  mdat.write('mdat', 4, 4, 'ascii');
  mdatBody.copy(mdat, 8);

  return Buffer.concat([ftyp, mdat]);
}

export function createValidWebmBuffer(): Buffer {
  return Buffer.from([
    0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81,
    0x01, 0x42, 0xf2, 0x81, 0x04, 0x42, 0xf3, 0x81, 0x08, 0x42, 0x82, 0x84,
    0x77, 0x65, 0x62, 0x6d,
  ]);
}

export function createFakePngBuffer(): Buffer {
  return Buffer.from('NOT_A_REAL_PNG_HEADER_PLAINTEXT_PAYLOAD', 'utf8');
}

export function createSvgPayloadBuffer(): Buffer {
  return Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    'utf8',
  );
}

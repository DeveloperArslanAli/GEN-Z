import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  AttendanceStatus,
  ClassStatus,
  InquiryRegion,
  InquiryStatus,
  MediaType,
  PrismaClient,
  ProjectTier,
  Region,
  Role,
  ServiceLine,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as fs from 'fs';
import * as path from 'path';
import { Pool } from 'pg';
import * as zlib from 'zlib';

// Deterministic UUID v4 filenames for seeded media (matches StorageController regex)
const MEDIA_IDS = {
  FYP1_PNG: '00000000-0000-4000-8000-000000000101.png',
  FYP1_MP4: '00000000-0000-4000-8000-000000000102.mp4',
  FYP2_PNG: '00000000-0000-4000-8000-000000000103.png',
  FYP2_MP4: '00000000-0000-4000-8000-000000000104.mp4',
  SEM1_PNG: '00000000-0000-4000-8000-000000000105.png',
  SEM2_PNG: '00000000-0000-4000-8000-000000000106.png',
} as const;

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
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function createSamplePngBuffer(
  width = 320,
  height = 180,
  accentRgb: [number, number, number] = [37, 99, 235],
): Buffer {
  const signature = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = 1 + width * 3;
  const raw = Buffer.alloc(height * stride);
  const [ar, ag, ab] = accentRgb;

  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter None
    for (let x = 0; x < width; x += 1) {
      const px = rowStart + 1 + x * 3;
      const isBorder = x === 0 || x === width - 1 || y === 0 || y === height - 1;
      const isHeader = y >= 1 && y < 32 && x >= 1 && x < width - 1;
      const isCardBand =
        y >= 52 && y < 140 && x >= 24 && x < width - 24;

      if (isBorder) {
        raw[px] = 226;
        raw[px + 1] = 232;
        raw[px + 2] = 240; // #E2E8F0
      } else if (isHeader) {
        raw[px] = ar;
        raw[px + 1] = ag;
        raw[px + 2] = ab;
      } else if (isCardBand) {
        raw[px] = 248;
        raw[px + 1] = 250;
        raw[px + 2] = 252; // #F8FAFC
      } else {
        raw[px] = 255;
        raw[px + 1] = 255;
        raw[px + 2] = 255; // #FFFFFF
      }
    }
  }

  const compressed = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function mp4Box(type: string, ...payloads: Buffer[]): Buffer {
  const body = Buffer.concat(payloads);
  const header = Buffer.alloc(8);
  header.writeUInt32BE(8 + body.length, 0);
  header.write(type, 4, 4, 'ascii');
  return Buffer.concat([header, body]);
}

function fullBox(type: string, version: number, flags: number, ...payloads: Buffer[]): Buffer {
  const vf = Buffer.alloc(4);
  vf.writeUInt32BE(((version & 0xff) << 24) | (flags & 0xffffff), 0);
  return mp4Box(type, vf, ...payloads);
}

function buildBitWriter() {
  const bytes: number[] = [];
  let cur = 0;
  let bitCount = 0;

  function writeBit(bit: number) {
    cur = (cur << 1) | (bit & 1);
    bitCount += 1;
    if (bitCount === 8) {
      bytes.push(cur);
      cur = 0;
      bitCount = 0;
    }
  }

  function writeBits(val: number, len: number) {
    for (let i = len - 1; i >= 0; i -= 1) {
      writeBit((val >>> i) & 1);
    }
  }

  function writeUe(val: number) {
    const codeNum = val + 1;
    const bitLen = Math.floor(Math.log2(codeNum)) + 1;
    for (let i = 0; i < bitLen - 1; i += 1) {
      writeBit(0);
    }
    writeBits(codeNum, bitLen);
  }

  function alignZero() {
    while (bitCount !== 0) {
      writeBit(0);
    }
  }

  function toBuffer(): Buffer {
    alignZero();
    return Buffer.from(bytes);
  }

  return { writeBit, writeBits, writeUe, alignZero, toBuffer };
}

function createSampleMp4Buffer(lumaVal = 0x40): Buffer {
  // H.264 Baseline Profile Level 1.0 (16x16, 1 frame I_PCM)
  const sps = Buffer.from([0x67, 0x42, 0xc0, 0x0a, 0xfb, 0x88]);
  const pps = Buffer.from([0x68, 0xce, 0x38, 0x80]);

  const bw = buildBitWriter();
  bw.writeUe(0); // first_mb_in_slice = 0
  bw.writeUe(2); // slice_type = I (2)
  bw.writeUe(0); // pic_parameter_set_id = 0
  bw.writeBits(0, 4); // frame_num = 0 (log2_max_frame_num_minus4 + 4 = 4)
  bw.writeUe(0); // idr_pic_id = 0
  bw.writeBits(0, 4); // pic_order_cnt_lsb = 0
  bw.writeBit(0); // no_output_of_prior_pics_flag = 0
  bw.writeBit(0); // long_term_reference_flag = 0
  bw.writeUe(0); // slice_qp_delta = 0 (se(0) = 0 -> ue code 0)
  bw.writeUe(25); // mb_type = I_PCM (25)
  bw.alignZero();

  const sliceHeader = bw.toBuffer();
  const yPlane = Buffer.alloc(256, lumaVal);
  const cbPlane = Buffer.alloc(64, 0x80);
  const crPlane = Buffer.alloc(64, 0x80);
  const rbspTail = Buffer.from([0x80]);
  const idrNal = Buffer.concat([
    Buffer.from([0x65]),
    sliceHeader,
    yPlane,
    cbPlane,
    crPlane,
    rbspTail,
  ]);

  const sampleLenBuf = Buffer.alloc(4);
  sampleLenBuf.writeUInt32BE(idrNal.length, 0);
  const mdatPayload = Buffer.concat([sampleLenBuf, idrNal]);

  // ftyp
  const ftyp = mp4Box(
    'ftyp',
    Buffer.from('isom', 'ascii'),
    Buffer.from([0x00, 0x00, 0x02, 0x00]),
    Buffer.from('isomiso2avc1mp41', 'ascii'),
  );

  // mvhd (version 0: 96 bytes payload after fullBox header)
  const mvhdPayload = Buffer.alloc(96);
  mvhdPayload.writeUInt32BE(1000, 12); // timescale
  mvhdPayload.writeUInt32BE(1000, 16); // duration (1s)
  mvhdPayload.writeUInt32BE(0x00010000, 20); // rate 1.0
  mvhdPayload.writeUInt16BE(0x0100, 24); // volume 1.0
  // identity matrix at offset 36
  mvhdPayload.writeUInt32BE(0x00010000, 36);
  mvhdPayload.writeUInt32BE(0x00010000, 52);
  mvhdPayload.writeUInt32BE(0x40000000, 68);
  mvhdPayload.writeUInt32BE(2, 92); // next_track_ID
  const mvhd = fullBox('mvhd', 0, 0, mvhdPayload);

  // tkhd (version 0: 80 bytes payload)
  const tkhdPayload = Buffer.alloc(80);
  tkhdPayload.writeUInt32BE(1, 8); // track_ID
  tkhdPayload.writeUInt32BE(1000, 16); // duration
  // identity matrix at offset 36
  tkhdPayload.writeUInt32BE(0x00010000, 36);
  tkhdPayload.writeUInt32BE(0x00010000, 52);
  tkhdPayload.writeUInt32BE(0x40000000, 68);
  tkhdPayload.writeUInt32BE(16 << 16, 72); // width 16.0
  tkhdPayload.writeUInt32BE(16 << 16, 76); // height 16.0
  const tkhd = fullBox('tkhd', 0, 0x000003, tkhdPayload);

  // mdhd (version 0: 20 bytes payload)
  const mdhdPayload = Buffer.alloc(20);
  mdhdPayload.writeUInt32BE(1000, 8); // timescale
  mdhdPayload.writeUInt32BE(1000, 12); // duration
  mdhdPayload.writeUInt16BE(0x55c4, 16); // 'und'
  const mdhd = fullBox('mdhd', 0, 0, mdhdPayload);

  // hdlr
  const hdlrPayload = Buffer.alloc(25);
  hdlrPayload.write('vide', 4, 4, 'ascii');
  hdlrPayload.write('VideoHandler\0', 12, 13, 'ascii');
  const hdlr = fullBox('hdlr', 0, 0, hdlrPayload);

  // vmhd
  const vmhd = fullBox('vmhd', 0, 1, Buffer.alloc(8));

  // dinf -> dref -> url
  const urlBox = fullBox('url ', 0, 1);
  const drefCount = Buffer.alloc(4);
  drefCount.writeUInt32BE(1, 0);
  const dref = fullBox('dref', 0, 0, drefCount, urlBox);
  const dinf = mp4Box('dinf', dref);

  // stsd -> avc1 -> avcC
  const avcCBody = Buffer.concat([
    Buffer.from([
      0x01, // configurationVersion
      sps[1],
      sps[2],
      sps[3],
      0xff, // lengthSizeMinusOne = 3 (4-byte NAL length)
      0xe1, // 1 SPS
    ]),
    (() => {
      const b = Buffer.alloc(2);
      b.writeUInt16BE(sps.length, 0);
      return b;
    })(),
    sps,
    Buffer.from([0x01]), // 1 PPS
    (() => {
      const b = Buffer.alloc(2);
      b.writeUInt16BE(pps.length, 0);
      return b;
    })(),
    pps,
  ]);
  const avcC = mp4Box('avcC', avcCBody);

  const avc1Header = Buffer.alloc(78);
  avc1Header.writeUInt16BE(1, 6); // data_reference_index
  avc1Header.writeUInt16BE(16, 24); // width
  avc1Header.writeUInt16BE(16, 26); // height
  avc1Header.writeUInt32BE(0x00480000, 28); // horizresolution 72 dpi
  avc1Header.writeUInt32BE(0x00480000, 32); // vertresolution 72 dpi
  avc1Header.writeUInt16BE(1, 40); // frame_count
  avc1Header.writeUInt16BE(0x0018, 74); // depth 24
  avc1Header.writeInt16BE(-1, 76); // pre_defined -1
  const avc1 = mp4Box('avc1', avc1Header, avcC);

  const stsdCount = Buffer.alloc(4);
  stsdCount.writeUInt32BE(1, 0);
  const stsd = fullBox('stsd', 0, 0, stsdCount, avc1);

  const sttsPayload = Buffer.alloc(12);
  sttsPayload.writeUInt32BE(1, 0);
  sttsPayload.writeUInt32BE(1, 4);
  sttsPayload.writeUInt32BE(1000, 8);
  const stts = fullBox('stts', 0, 0, sttsPayload);

  const stscPayload = Buffer.alloc(16);
  stscPayload.writeUInt32BE(1, 0);
  stscPayload.writeUInt32BE(1, 4);
  stscPayload.writeUInt32BE(1, 8);
  stscPayload.writeUInt32BE(1, 12);
  const stsc = fullBox('stsc', 0, 0, stscPayload);

  const stszPayload = Buffer.alloc(12);
  stszPayload.writeUInt32BE(mdatPayload.length, 0);
  stszPayload.writeUInt32BE(1, 4);
  stszPayload.writeUInt32BE(mdatPayload.length, 8);
  const stsz = fullBox('stsz', 0, 0, stszPayload);

  const stssPayload = Buffer.alloc(8);
  stssPayload.writeUInt32BE(1, 0);
  stssPayload.writeUInt32BE(1, 4);
  const stss = fullBox('stss', 0, 0, stssPayload);

  // Placeholder stco (entry_count=1, chunk_offset=0 -> patched below)
  const stcoPlaceholder = Buffer.alloc(8);
  stcoPlaceholder.writeUInt32BE(1, 0);
  const stco = fullBox('stco', 0, 0, stcoPlaceholder);

  const stbl = mp4Box('stbl', stsd, stts, stsc, stsz, stss, stco);
  const minf = mp4Box('minf', vmhd, dinf, stbl);
  const mdia = mp4Box('mdia', mdhd, hdlr, minf);
  const trak = mp4Box('trak', tkhd, mdia);
  const moov = mp4Box('moov', mvhd, trak);

  // Patch stco chunk offset at the end of moov
  const chunkOffset = ftyp.length + moov.length + 8;
  moov.writeUInt32BE(chunkOffset, moov.length - 4);

  const mdat = mp4Box('mdat', mdatPayload);
  return Buffer.concat([ftyp, moov, mdat]);
}

function writeSeedMediaFiles(uploadDir: string): Record<string, number> {
  fs.mkdirSync(uploadDir, { recursive: true });

  const files: Array<{ name: string; content: Buffer }> = [
    { name: MEDIA_IDS.FYP1_PNG, content: createSamplePngBuffer(320, 180, [37, 99, 235]) },
    { name: MEDIA_IDS.FYP1_MP4, content: createSampleMp4Buffer(0x40) },
    { name: MEDIA_IDS.FYP2_PNG, content: createSamplePngBuffer(320, 180, [21, 128, 61]) },
    { name: MEDIA_IDS.FYP2_MP4, content: createSampleMp4Buffer(0x55) },
    { name: MEDIA_IDS.SEM1_PNG, content: createSamplePngBuffer(320, 180, [30, 64, 175]) },
    { name: MEDIA_IDS.SEM2_PNG, content: createSamplePngBuffer(320, 180, [71, 85, 105]) },
  ];

  const sizes: Record<string, number> = {};
  for (const file of files) {
    const filePath = path.join(uploadDir, file.name);
    fs.writeFileSync(filePath, file.content);
    sizes[file.name] = file.content.length;
  }
  return sizes;
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is required for seeding.');
  }

  const pool = new Pool({ connectionString });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  try {
    const uploadDir = path.resolve(
      process.cwd(),
      process.env.UPLOAD_DIR || './uploads/projects',
    );
    const mediaSizes = writeSeedMediaFiles(uploadDir);

    const adminHash = await bcrypt.hash('Admin@123456', 10);
    const tutorHash = await bcrypt.hash('Tutor@123456', 10);

    // 1. Users & TutorProfiles
    const adminUser = await prisma.user.upsert({
      where: { email: 'admin@genz.test' },
      update: {
        fullName: 'GENZ Platform Administrator',
        role: Role.ADMIN,
        isActive: true,
        passwordHash: adminHash,
      },
      create: {
        id: 'seed-user-admin',
        email: 'admin@genz.test',
        passwordHash: adminHash,
        fullName: 'GENZ Platform Administrator',
        role: Role.ADMIN,
        isActive: true,
      },
    });

    const tutor1User = await prisma.user.upsert({
      where: { email: 'tutor1@genz.test' },
      update: {
        fullName: 'Dr. Tariq Mahmood',
        role: Role.TUTOR,
        isActive: true,
        passwordHash: tutorHash,
      },
      create: {
        id: 'seed-user-tutor-1',
        email: 'tutor1@genz.test',
        passwordHash: tutorHash,
        fullName: 'Dr. Tariq Mahmood',
        role: Role.TUTOR,
        isActive: true,
      },
    });

    const tutor2User = await prisma.user.upsert({
      where: { email: 'tutor2@genz.test' },
      update: {
        fullName: 'Ustadha Fatima Zahra',
        role: Role.TUTOR,
        isActive: true,
        passwordHash: tutorHash,
      },
      create: {
        id: 'seed-user-tutor-2',
        email: 'tutor2@genz.test',
        passwordHash: tutorHash,
        fullName: 'Ustadha Fatima Zahra',
        role: Role.TUTOR,
        isActive: true,
      },
    });

    const tutorProfile1 = await prisma.tutorProfile.upsert({
      where: { userId: tutor1User.id },
      update: {
        specialization: 'Quranic Tajweed & Hifz',
        bio: 'Certified Qari with 12 years of experience teaching European and Gulf students online.',
        languages: ['English', 'Arabic', 'Urdu'],
        timezone: 'Asia/Karachi',
        isActive: true,
      },
      create: {
        id: 'seed-tutor-profile-1',
        userId: tutor1User.id,
        specialization: 'Quranic Tajweed & Hifz',
        bio: 'Certified Qari with 12 years of experience teaching European and Gulf students online.',
        languages: ['English', 'Arabic', 'Urdu'],
        timezone: 'Asia/Karachi',
        isActive: true,
      },
    });

    const tutorProfile2 = await prisma.tutorProfile.upsert({
      where: { userId: tutor2User.id },
      update: {
        specialization: 'Arabic Grammar & Islamic Studies',
        bio: 'Classical Arabic and Fiqh instructor supporting learners across Asia and Europe.',
        languages: ['English', 'Arabic'],
        timezone: 'Europe/London',
        isActive: true,
      },
      create: {
        id: 'seed-tutor-profile-2',
        userId: tutor2User.id,
        specialization: 'Arabic Grammar & Islamic Studies',
        bio: 'Classical Arabic and Fiqh instructor supporting learners across Asia and Europe.',
        languages: ['English', 'Arabic'],
        timezone: 'Europe/London',
        isActive: true,
      },
    });

    // 2. Students
    const studentsData = [
      {
        id: 'seed-student-1',
        fullName: 'Amina Khan',
        email: 'amina.khan@student.genz.test',
        guardianContact: '+447700900111',
        country: 'United Kingdom',
        region: Region.EUROPE,
        timezone: 'Europe/London',
        programTrack: 'Tajweed Foundations',
      },
      {
        id: 'seed-student-2',
        fullName: 'Yusuf Rahman',
        email: 'yusuf.rahman@student.genz.test',
        guardianContact: '+4915123456789',
        country: 'Germany',
        region: Region.EUROPE,
        timezone: 'Europe/Berlin',
        programTrack: 'Quran Memorization',
      },
      {
        id: 'seed-student-3',
        fullName: 'Zayd Al-Mansoor',
        email: 'zayd.mansoor@student.genz.test',
        guardianContact: '+971501234567',
        country: 'United Arab Emirates',
        region: Region.GULF,
        timezone: 'Asia/Dubai',
        programTrack: 'Bilingual Islamic Studies',
      },
      {
        id: 'seed-student-4',
        fullName: 'Hana Binti Ahmad',
        email: 'hana.ahmad@student.genz.test',
        guardianContact: '+60123456789',
        country: 'Malaysia',
        region: Region.ASIA,
        timezone: 'Asia/Kuala_Lumpur',
        programTrack: 'Classical Arabic & Fiqh',
      },
    ];

    for (const s of studentsData) {
      await prisma.student.upsert({
        where: { id: s.id },
        update: {
          fullName: s.fullName,
          email: s.email,
          guardianContact: s.guardianContact,
          country: s.country,
          region: s.region,
          timezone: s.timezone,
          programTrack: s.programTrack,
          isActive: true,
        },
        create: s,
      });
    }

    // 3. TuitionClasses
    const classesData = [
      {
        id: 'seed-class-1',
        title: 'Tajweed Foundations — Europe',
        subject: 'Quranic Tajweed',
        region: Region.EUROPE,
        tutorProfileId: tutorProfile1.id,
        meetingUrl: 'https://meet.google.com/genz-tajweed-eu',
        status: ClassStatus.ACTIVE,
      },
      {
        id: 'seed-class-2',
        title: 'Quran & Fiqh — Gulf',
        subject: 'Quran & Essential Fiqh',
        region: Region.GULF,
        tutorProfileId: tutorProfile1.id,
        meetingUrl: 'https://zoom.us/j/99100223344',
        status: ClassStatus.ACTIVE,
      },
      {
        id: 'seed-class-3',
        title: 'Arabic & Islamic Studies — Asia',
        subject: 'Classical Arabic & Seerah',
        region: Region.ASIA,
        tutorProfileId: tutorProfile2.id,
        meetingUrl: 'https://meet.google.com/genz-arabic-asia',
        status: ClassStatus.ACTIVE,
      },
    ];

    for (const c of classesData) {
      await prisma.tuitionClass.upsert({
        where: { id: c.id },
        update: {
          title: c.title,
          subject: c.subject,
          region: c.region,
          tutorProfileId: c.tutorProfileId,
          meetingUrl: c.meetingUrl,
          status: c.status,
        },
        create: c,
      });
    }

    // 4. ClassEnrollments
    const enrollmentsData = [
      { tuitionClassId: 'seed-class-1', studentId: 'seed-student-1' },
      { tuitionClassId: 'seed-class-1', studentId: 'seed-student-2' },
      { tuitionClassId: 'seed-class-2', studentId: 'seed-student-3' },
      { tuitionClassId: 'seed-class-3', studentId: 'seed-student-4' },
    ];

    for (const e of enrollmentsData) {
      await prisma.classEnrollment.upsert({
        where: {
          tuitionClassId_studentId: {
            tuitionClassId: e.tuitionClassId,
            studentId: e.studentId,
          },
        },
        update: { isActive: true },
        create: e,
      });
    }

    // 5. ClassSchedules
    const effectiveFrom = new Date('2026-10-01T00:00:00.000Z');
    const schedulesData = [
      {
        id: 'seed-sched-1',
        tuitionClassId: 'seed-class-1',
        dayOfWeek: 1,
        startTimeUtc: '17:00',
        durationMinutes: 60,
        tutorTimezone: 'Asia/Karachi',
        studentTimezone: 'Europe/London',
        isRecurring: true,
        effectiveFrom,
      },
      {
        id: 'seed-sched-2',
        tuitionClassId: 'seed-class-1',
        dayOfWeek: 4,
        startTimeUtc: '17:00',
        durationMinutes: 60,
        tutorTimezone: 'Asia/Karachi',
        studentTimezone: 'Europe/Berlin',
        isRecurring: true,
        effectiveFrom,
      },
      {
        id: 'seed-sched-3',
        tuitionClassId: 'seed-class-2',
        dayOfWeek: 2,
        startTimeUtc: '15:00',
        durationMinutes: 45,
        tutorTimezone: 'Asia/Karachi',
        studentTimezone: 'Asia/Dubai',
        isRecurring: true,
        effectiveFrom,
      },
      {
        id: 'seed-sched-4',
        tuitionClassId: 'seed-class-3',
        dayOfWeek: 6,
        startTimeUtc: '10:00',
        durationMinutes: 60,
        tutorTimezone: 'Europe/London',
        studentTimezone: 'Asia/Kuala_Lumpur',
        isRecurring: true,
        effectiveFrom,
      },
    ];

    for (const sch of schedulesData) {
      await prisma.classSchedule.upsert({
        where: { id: sch.id },
        update: {
          tuitionClassId: sch.tuitionClassId,
          dayOfWeek: sch.dayOfWeek,
          startTimeUtc: sch.startTimeUtc,
          durationMinutes: sch.durationMinutes,
          tutorTimezone: sch.tutorTimezone,
          studentTimezone: sch.studentTimezone,
          isRecurring: sch.isRecurring,
          effectiveFrom: sch.effectiveFrom,
        },
        create: sch,
      });
    }

    // 6. SessionNotes
    const sessionNotesData = [
      {
        id: 'seed-note-1',
        tuitionClassId: 'seed-class-1',
        tutorProfileId: tutorProfile1.id,
        sessionDate: new Date('2026-11-16T17:00:00.000Z'),
        attendanceStatus: AttendanceStatus.COMPLETED,
        topicsCovered: 'Makharij Al-Huruf & Noon Sakinah Rules (Idgham)',
        homework: 'Practice Surah Al-Mulk verses 1-10 with Tajweed markings.',
        notes: 'Strong progress from both students on articulation points.',
      },
      {
        id: 'seed-note-2',
        tuitionClassId: 'seed-class-1',
        tutorProfileId: tutorProfile1.id,
        sessionDate: new Date('2026-11-19T17:00:00.000Z'),
        attendanceStatus: AttendanceStatus.RESCHEDULED,
        topicsCovered: 'Meem Sakinah Revision (Moved to Saturday slot)',
        homework: 'Review Ikhfa Shafawi examples.',
        notes: 'Rescheduled due to school exam week in Berlin.',
      },
      {
        id: 'seed-note-3',
        tuitionClassId: 'seed-class-2',
        tutorProfileId: tutorProfile1.id,
        sessionDate: new Date('2026-11-17T15:00:00.000Z'),
        attendanceStatus: AttendanceStatus.STUDENT_ABSENT,
        topicsCovered: 'Pillars of Wudu & Surah Al-Kahf Revision',
        homework: 'Complete Wudu checklist before next lesson.',
        notes: 'Guardian notified via WhatsApp; makeup slot scheduled.',
      },
      {
        id: 'seed-note-4',
        tuitionClassId: 'seed-class-3',
        tutorProfileId: tutorProfile2.id,
        sessionDate: new Date('2026-11-21T10:00:00.000Z'),
        attendanceStatus: AttendanceStatus.COMPLETED,
        topicsCovered: 'Nominal Sentence (Al-Jumlah Al-Ismiyyah) & Seerah Timeline',
        homework: 'Write 8 Arabic nominal sentences with vowel markings.',
        notes: 'Excellent comprehension and active participation.',
      },
    ];

    for (const note of sessionNotesData) {
      await prisma.sessionNote.upsert({
        where: { id: note.id },
        update: {
          tuitionClassId: note.tuitionClassId,
          tutorProfileId: note.tutorProfileId,
          sessionDate: note.sessionDate,
          attendanceStatus: note.attendanceStatus,
          topicsCovered: note.topicsCovered,
          homework: note.homework,
          notes: note.notes,
        },
        create: note,
      });
    }

    // 7. ResearchArticles
    const articlesData = [
      {
        slug: 'federated-edge-anomaly-detection',
        title: 'Federated Edge Anomaly Detection for Industrial Telemetry',
        category: 'AI & Edge Computing',
        authors: 'GENZ Applied AI Lab, Dr. S. Karim',
        abstract:
          'A privacy-preserving federated learning architecture enabling sub-50ms anomaly detection across distributed industrial microcontrollers without centralizing raw sensor streams.',
        publishedDate: new Date('2026-09-15T00:00:00.000Z'),
        externalLinks: [
          { label: 'IEEE Xplore Reference', url: 'https://ieeexplore.ieee.org/' },
          { label: 'arXiv Preprint', url: 'https://arxiv.org/' },
        ],
      },
      {
        slug: 'low-latency-smart-grid-forecasting',
        title: 'Low-Latency Smart Grid Load Forecasting with Transformer Hybrids',
        category: 'Energy Informatics',
        authors: 'GENZ Energy Systems Group, A. Raza',
        abstract:
          'Evaluates lightweight temporal fusion transformers for 24-hour regional substation demand forecasting under volatile rooftop solar generation.',
        publishedDate: new Date('2026-08-10T00:00:00.000Z'),
        externalLinks: [
          { label: 'ScienceDirect Overview', url: 'https://www.sciencedirect.com/' },
        ],
      },
      {
        slug: 'arabic-nlp-diacritization-benchmark',
        title: 'Cross-Dialectal Benchmark for Classical & Modern Arabic Diacritization',
        category: 'Computational Linguistics',
        authors: 'GENZ NLP & Pedagogy Research Team',
        abstract:
          'Introduces a multi-domain evaluation benchmark comparing transformer sequence taggers on Quranic, classical Fiqh, and modern educational Arabic corpora.',
        publishedDate: new Date('2026-07-02T00:00:00.000Z'),
        externalLinks: [
          { label: 'ACL Anthology Archive', url: 'https://aclanthology.org/' },
        ],
      },
      {
        slug: 'zero-trust-microservices-governance',
        title: 'Zero-Trust Identity Governance in Multi-Tenant Academic Portals',
        category: 'Cloud Security',
        authors: 'GENZ Systems Security Group',
        abstract:
          'Defines deterministic anti-IDOR ownership patterns, signed token lifecycle validation, and immutable audit trails for educational web platforms.',
        publishedDate: new Date('2026-06-18T00:00:00.000Z'),
        externalLinks: [
          { label: 'OWASP Reference Guide', url: 'https://owasp.org/' },
        ],
      },
    ];

    for (const article of articlesData) {
      await prisma.researchArticle.upsert({
        where: { slug: article.slug },
        update: {
          title: article.title,
          category: article.category,
          authors: article.authors,
          abstract: article.abstract,
          publishedDate: article.publishedDate,
          externalLinks: article.externalLinks,
          isPublished: true,
        },
        create: article,
      });
    }

    // 8. AcademicProjects & ProjectMedia
    const projectsData = [
      {
        slug: 'fyp-smart-grid-load-forecaster',
        title: 'Smart Grid Load Forecaster & Outage Simulator',
        tier: ProjectTier.FYP,
        domain: 'Energy & Machine Learning',
        techStack: ['Python', 'TensorFlow', 'FastAPI', 'PostgreSQL'],
        summary:
          'Final Year Project predicting regional transformer load curves 24 hours ahead with interactive feeder-switching simulation.',
        deliverables:
          'Trained LSTM-Transformer model, REST prediction API, technical thesis report, and live simulation dashboard.',
        media: [
          {
            id: 'seed-media-1',
            mediaType: MediaType.IMAGE,
            fileName: MEDIA_IDS.FYP1_PNG,
            originalName: 'smart-grid-dashboard.png',
            mimeType: 'image/png',
            sizeBytes: mediaSizes[MEDIA_IDS.FYP1_PNG],
            publicUrl: `/uploads/projects/${MEDIA_IDS.FYP1_PNG}`,
            caption: 'Smart Grid Load Forecasting Architecture Preview',
            sortOrder: 1,
          },
          {
            id: 'seed-media-2',
            mediaType: MediaType.VIDEO,
            fileName: MEDIA_IDS.FYP1_MP4,
            originalName: 'smart-grid-demo.mp4',
            mimeType: 'video/mp4',
            sizeBytes: mediaSizes[MEDIA_IDS.FYP1_MP4],
            publicUrl: `/uploads/projects/${MEDIA_IDS.FYP1_MP4}`,
            caption: 'Smart Grid Simulator Demo Walkthrough',
            sortOrder: 2,
          },
        ],
      },
      {
        slug: 'fyp-telemedicine-triage-platform',
        title: 'Telemedicine Triage & Clinical Queue Platform',
        tier: ProjectTier.FYP,
        domain: 'Healthcare Systems',
        techStack: ['NestJS', 'TypeScript', 'PostgreSQL', 'Docker'],
        summary:
          'Full-stack FYP enabling rural clinic intake, urgency scoring, and specialist video triage scheduling.',
        deliverables:
          'RBAC backend API, patient intake workflow, deployment compose stack, and system verification suite.',
        media: [
          {
            id: 'seed-media-3',
            mediaType: MediaType.IMAGE,
            fileName: MEDIA_IDS.FYP2_PNG,
            originalName: 'telemedicine-triage.png',
            mimeType: 'image/png',
            sizeBytes: mediaSizes[MEDIA_IDS.FYP2_PNG],
            publicUrl: `/uploads/projects/${MEDIA_IDS.FYP2_PNG}`,
            caption: 'Telemedicine Triage Workflow Overview',
            sortOrder: 1,
          },
          {
            id: 'seed-media-4',
            mediaType: MediaType.VIDEO,
            fileName: MEDIA_IDS.FYP2_MP4,
            originalName: 'telemedicine-demo.mp4',
            mimeType: 'video/mp4',
            sizeBytes: mediaSizes[MEDIA_IDS.FYP2_MP4],
            publicUrl: `/uploads/projects/${MEDIA_IDS.FYP2_MP4}`,
            caption: 'Clinical Triage Queue Demo Recording',
            sortOrder: 2,
          },
        ],
      },
      {
        slug: 'semester-clinic-queue-scheduler',
        title: 'University Clinic Queue & Appointment Scheduler',
        tier: ProjectTier.SEMESTER_PROJECT,
        domain: 'Web Engineering',
        techStack: ['Node.js', 'Express', 'PostgreSQL', 'Handlebars'],
        summary:
          'Semester software engineering project managing walk-in clinic token queues and physician slot reservations.',
        deliverables:
          'Relational schema, appointment booking UI, and automated unit test suite.',
        media: [
          {
            id: 'seed-media-5',
            mediaType: MediaType.IMAGE,
            fileName: MEDIA_IDS.SEM1_PNG,
            originalName: 'clinic-queue-screen.png',
            mimeType: 'image/png',
            sizeBytes: mediaSizes[MEDIA_IDS.SEM1_PNG],
            publicUrl: `/uploads/projects/${MEDIA_IDS.SEM1_PNG}`,
            caption: 'Clinic Queue Scheduler Interface',
            sortOrder: 1,
          },
        ],
      },
      {
        slug: 'semester-campus-inventory-ledger',
        title: 'Campus Lab Equipment Inventory & Checkout Ledger',
        tier: ProjectTier.SEMESTER_PROJECT,
        domain: 'Database Systems',
        techStack: ['TypeScript', 'NestJS', 'Prisma', 'PostgreSQL'],
        summary:
          'Semester database systems project tracking electronics lab kits, borrower checkouts, and calibration history.',
        deliverables:
          'Normalized ERD, audit log ledger, and barcode checkout workflow.',
        media: [
          {
            id: 'seed-media-6',
            mediaType: MediaType.IMAGE,
            fileName: MEDIA_IDS.SEM2_PNG,
            originalName: 'inventory-ledger.png',
            mimeType: 'image/png',
            sizeBytes: mediaSizes[MEDIA_IDS.SEM2_PNG],
            publicUrl: `/uploads/projects/${MEDIA_IDS.SEM2_PNG}`,
            caption: 'Lab Equipment Checkout Ledger Preview',
            sortOrder: 1,
          },
        ],
      },
    ];

    for (const proj of projectsData) {
      const savedProj = await prisma.academicProject.upsert({
        where: { slug: proj.slug },
        update: {
          title: proj.title,
          tier: proj.tier,
          domain: proj.domain,
          techStack: proj.techStack,
          summary: proj.summary,
          deliverables: proj.deliverables,
          isPublished: true,
        },
        create: {
          slug: proj.slug,
          title: proj.title,
          tier: proj.tier,
          domain: proj.domain,
          techStack: proj.techStack,
          summary: proj.summary,
          deliverables: proj.deliverables,
          isPublished: true,
        },
      });

      for (const m of proj.media) {
        await prisma.projectMedia.upsert({
          where: { id: m.id },
          update: {
            academicProjectId: savedProj.id,
            mediaType: m.mediaType,
            fileName: m.fileName,
            originalName: m.originalName,
            mimeType: m.mimeType,
            sizeBytes: m.sizeBytes,
            publicUrl: m.publicUrl,
            caption: m.caption,
            sortOrder: m.sortOrder,
          },
          create: {
            id: m.id,
            academicProjectId: savedProj.id,
            mediaType: m.mediaType,
            fileName: m.fileName,
            originalName: m.originalName,
            mimeType: m.mimeType,
            sizeBytes: m.sizeBytes,
            publicUrl: m.publicUrl,
            caption: m.caption,
            sortOrder: m.sortOrder,
          },
        });
      }
    }

    // 9. IslamicPrograms (EUROPE, ASIA, GULF)
    const islamicProgramsData = [
      {
        slug: 'islamic-europe-track',
        title: 'European Evening Quran, Tajweed & Islamic Studies',
        region: Region.EUROPE,
        timezoneWindow: '16:00 - 21:00 GMT / CET',
        ageGroup: 'Ages 6–17 & Adults',
        languages: ['English', 'Arabic', 'Urdu'],
        curriculumSummary:
          'Structured Noorani Qaida, applied Tajweed, Juz Amma memorization, and foundational Aqeedah & Seerah aligned with UK and EU school schedules.',
        trialCtaLabel: 'Book Free Trial',
      },
      {
        slug: 'islamic-asia-track',
        title: 'Asia-Pacific Structured Hifz, Arabic & Fiqh Track',
        region: Region.ASIA,
        timezoneWindow: '15:00 - 21:30 PKT / SGT / MYT',
        ageGroup: 'Ages 7–18 & University Learners',
        languages: ['English', 'Urdu', 'Arabic'],
        curriculumSummary:
          'Progressive Quranic recitation, daily Hifz revision plans, classical Arabic grammar fundamentals, and practical Fiqh modules.',
        trialCtaLabel: 'Book Free Trial',
      },
      {
        slug: 'islamic-gulf-track',
        title: 'Gulf Bilingual Quranic Mastery & Islamic Ethics Track',
        region: Region.GULF,
        timezoneWindow: '16:00 - 22:00 AST / GST',
        ageGroup: 'Ages 5–18 & Families',
        languages: ['Arabic', 'English'],
        curriculumSummary:
          'Arabic-first and bilingual Tajweed mastery, Ijazah-oriented recitation coaching, and Islamic manners designed for GCC international school families.',
        trialCtaLabel: 'Book Free Trial',
      },
    ];

    for (const prog of islamicProgramsData) {
      await prisma.islamicProgram.upsert({
        where: { slug: prog.slug },
        update: {
          title: prog.title,
          region: prog.region,
          timezoneWindow: prog.timezoneWindow,
          ageGroup: prog.ageGroup,
          languages: prog.languages,
          curriculumSummary: prog.curriculumSummary,
          trialCtaLabel: prog.trialCtaLabel,
          isPublished: true,
        },
        create: prog,
      });
    }

    // 10. ContactInquiries
    const waBase = (process.env.WHATSAPP_BUSINESS_NUMBER || '923001234567').replace(
      /\D/g,
      '',
    );
    const inquiriesData = [
      {
        id: 'seed-inquiry-1',
        fullName: 'Omar Siddiqui',
        phone: '+447700900222',
        email: 'omar.siddiqui@example.com',
        country: 'United Kingdom',
        region: InquiryRegion.EUROPE,
        serviceLine: ServiceLine.ACADEMIC_HELP,
        referenceTitle: 'Smart Grid Load Forecaster & Outage Simulator',
        message:
          'Interested in similar FYP mentorship for an energy forecasting capstone.',
        status: InquiryStatus.NEW,
        whatsappUrl: `https://wa.me/${waBase}?text=${encodeURIComponent(
          'GENZ Inquiry - Academic Help: Smart Grid Load Forecaster & Outage Simulator',
        )}`,
        channelSummary: [
          { channel: 'whatsapp', status: 'READY' },
          { channel: 'email', status: 'SKIPPED' },
        ],
      },
      {
        id: 'seed-inquiry-2',
        fullName: 'Mariam Al-Qasimi',
        phone: '+971509876543',
        email: 'mariam.qasimi@example.com',
        country: 'United Arab Emirates',
        region: InquiryRegion.GULF,
        serviceLine: ServiceLine.ISLAMIC_TEACHING,
        referenceTitle: 'Gulf Bilingual Quranic Mastery & Islamic Ethics Track',
        message:
          'Looking for evening GST bilingual Tajweed classes for two children.',
        status: InquiryStatus.CONTACTED,
        whatsappUrl: `https://wa.me/${waBase}?text=${encodeURIComponent(
          'GENZ Inquiry - Islamic Teaching (GULF): Gulf Bilingual Quranic Mastery',
        )}`,
        channelSummary: [
          { channel: 'whatsapp', status: 'READY' },
          { channel: 'email', status: 'SKIPPED' },
        ],
      },
    ];

    for (const inq of inquiriesData) {
      await prisma.contactInquiry.upsert({
        where: { id: inq.id },
        update: {
          fullName: inq.fullName,
          phone: inq.phone,
          email: inq.email,
          country: inq.country,
          region: inq.region,
          serviceLine: inq.serviceLine,
          referenceTitle: inq.referenceTitle,
          message: inq.message,
          status: inq.status,
          whatsappUrl: inq.whatsappUrl,
          channelSummary: inq.channelSummary,
        },
        create: inq,
      });
    }

    // 11. AuditLogs
    const auditLogsData = [
      {
        id: 'seed-audit-1',
        actorUserId: adminUser.id,
        actorEmail: adminUser.email,
        actorRole: Role.ADMIN,
        action: 'CREATE_TUTOR',
        entityType: 'TutorProfile',
        entityId: tutorProfile1.id,
        summary: 'Seeded tutor profile for Dr. Tariq Mahmood (Asia/Karachi)',
        metadata: { timezone: 'Asia/Karachi' },
      },
      {
        id: 'seed-audit-2',
        actorUserId: adminUser.id,
        actorEmail: adminUser.email,
        actorRole: Role.ADMIN,
        action: 'UPLOAD_PROJECT_MEDIA',
        entityType: 'AcademicProject',
        entityId: 'fyp-smart-grid-load-forecaster',
        summary: 'Attached local PNG and MP4 demo assets to Smart Grid Load Forecaster',
        metadata: { files: [MEDIA_IDS.FYP1_PNG, MEDIA_IDS.FYP1_MP4] },
      },
      {
        id: 'seed-audit-3',
        actorUserId: tutor1User.id,
        actorEmail: tutor1User.email,
        actorRole: Role.TUTOR,
        action: 'CREATE_SESSION_NOTE',
        entityType: 'SessionNote',
        entityId: 'seed-note-1',
        summary: 'Logged COMPLETED session note for Tajweed Foundations — Europe',
        metadata: { attendanceStatus: 'COMPLETED' },
      },
    ];

    for (const log of auditLogsData) {
      await prisma.auditLog.upsert({
        where: { id: log.id },
        update: {
          actorUserId: log.actorUserId,
          actorEmail: log.actorEmail,
          actorRole: log.actorRole,
          action: log.action,
          entityType: log.entityType,
          entityId: log.entityId,
          summary: log.summary,
          metadata: log.metadata,
        },
        create: log,
      });
    }

    console.log('Seed completed idempotently.');
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});

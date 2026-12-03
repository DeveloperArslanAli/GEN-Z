import {
  BadRequestException,
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { EventEmitter } from 'events';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Request, Response } from 'express';
import { AuthService } from '../../src/auth/auth.service';
import { JwtAuthGuard } from '../../src/common/guards/jwt-auth.guard';
import { RolesGuard } from '../../src/common/guards/roles.guard';
import {
  assertCanAuthorSessionNote,
  assertTutorOwnership,
  resolveEffectiveTutorProfileId,
} from '../../src/common/helpers/ownership.helper';
import { sanitizeNextPath } from '../../src/common/helpers/url.helper';
import { AuthenticatedUser } from '../../src/common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../src/prisma/prisma.service';
import { StorageController } from '../../src/storage/storage.controller';
import { StorageService } from '../../src/storage/storage.service';

describe('M2 Auth, RBAC, Ownership & Storage Unit Tests', () => {
  describe('AuthService', () => {
    let authService: AuthService;
    let prismaMock: { user: { findUnique: jest.Mock } };
    let jwtService: JwtService;

    beforeEach(() => {
      prismaMock = {
        user: {
          findUnique: jest.fn(),
        },
      };
      jwtService = new JwtService({
        secret: 'unit-test-secret-32-chars-minimum',
        signOptions: { expiresIn: '1h' },
      });
      authService = new AuthService(
        prismaMock as unknown as PrismaService,
        jwtService,
      );
    });

    it('validateUser accepts active user with valid password and normalizes email', async () => {
      const passwordHash = await bcrypt.hash('Secret@123', 10);
      prismaMock.user.findUnique.mockResolvedValue({
        id: 'u1',
        email: 'admin@genz.test',
        fullName: 'Admin User',
        role: Role.ADMIN,
        isActive: true,
        passwordHash,
        tutorProfile: null,
      });

      const user = await authService.validateUser(
        '  ADMIN@genz.test  ',
        'Secret@123',
      );

      expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'admin@genz.test' },
        include: { tutorProfile: { select: { id: true, isActive: true } } },
      });
      expect(user).toEqual({
        id: 'u1',
        email: 'admin@genz.test',
        fullName: 'Admin User',
        role: Role.ADMIN,
        tutorProfileId: null,
      });
    });

    it('validateUser rejects unknown email, wrong password, and inactive user with 401', async () => {
      prismaMock.user.findUnique.mockResolvedValueOnce(null);
      await expect(
        authService.validateUser('missing@genz.test', 'Secret@123'),
      ).rejects.toThrow(UnauthorizedException);

      const passwordHash = await bcrypt.hash('Secret@123', 10);
      prismaMock.user.findUnique.mockResolvedValueOnce({
        id: 'u2',
        email: 'tutor@genz.test',
        fullName: 'Inactive Tutor',
        role: Role.TUTOR,
        isActive: false,
        passwordHash,
        tutorProfile: { id: 'tp-1' },
      });
      await expect(
        authService.validateUser('tutor@genz.test', 'Secret@123'),
      ).rejects.toThrow(UnauthorizedException);

      prismaMock.user.findUnique.mockResolvedValueOnce({
        id: 'u3',
        email: 'tutor@genz.test',
        fullName: 'Active Tutor',
        role: Role.TUTOR,
        isActive: true,
        passwordHash,
        tutorProfile: { id: 'tp-1', isActive: true },
      });
      await expect(
        authService.validateUser('tutor@genz.test', 'WrongPass'),
      ).rejects.toThrow(UnauthorizedException);

      prismaMock.user.findUnique.mockResolvedValueOnce({
        id: 'u4',
        email: 'tutor-deactivated@genz.test',
        fullName: 'Deactivated Tutor Profile',
        role: Role.TUTOR,
        isActive: true,
        passwordHash,
        tutorProfile: { id: 'tp-2', isActive: false },
      });
      await expect(
        authService.validateUser('tutor-deactivated@genz.test', 'Secret@123'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('login issues JWT and enforces safe relative ?next= validation', async () => {
      const adminUser: AuthenticatedUser = {
        id: 'u1',
        email: 'admin@genz.test',
        fullName: 'Admin',
        role: Role.ADMIN,
        tutorProfileId: null,
      };
      const tutorUser: AuthenticatedUser = {
        id: 'u2',
        email: 'tutor1@genz.test',
        fullName: 'Tutor 1',
        role: Role.TUTOR,
        tutorProfileId: 'tp-1',
      };

      const safeRes = await authService.login(adminUser, '/admin?tab=monitoring');
      expect(safeRes.redirectTo).toBe('/admin?tab=monitoring');
      const decoded = jwtService.verify(safeRes.accessToken, {
        secret: 'unit-test-secret-32-chars-minimum',
      });
      expect(decoded).toMatchObject({
        sub: 'u1',
        email: 'admin@genz.test',
        role: Role.ADMIN,
        tutorProfileId: null,
      });

      const unsafeInputs = [
        'https://evil.com',
        'http://evil.com',
        '//evil.com',
        '/\\evil.com',
        '\\/evil.com',
        '\\evil.com',
        'javascript:alert(1)',
        'tutor',
        '/\t/evil.com',
        '/\n/evil.com',
        '/\r/evil.com',
        '/\x00/evil.com',
        '/\x1f/evil.com',
        '/\x7f/evil.com',
        '/tutor evil',
      ];
      for (const badNext of unsafeInputs) {
        const resAdmin = await authService.login(adminUser, badNext);
        expect(resAdmin.redirectTo).toBe('/admin');

        const resTutor = await authService.login(tutorUser, badNext);
        expect(resTutor.redirectTo).toBe('/tutor');
      }

      expect(sanitizeNextPath('/tutor', '/')).toBe('/tutor');
      expect(sanitizeNextPath('/tutor?tab=1', '/')).toBe('/tutor?tab=1');
      expect(sanitizeNextPath('/admin', '/')).toBe('/admin');
      expect(sanitizeNextPath('/', '/fallback')).toBe('/');
      expect(sanitizeNextPath('  /tutor?tab=1  ', '/')).toBe('/tutor?tab=1');
      expect(sanitizeNextPath('/\t/evil.com', '/fallback')).toBe('/fallback');
      expect(sanitizeNextPath('/\n/evil.com', '/fallback')).toBe('/fallback');
      expect(sanitizeNextPath('/\r/evil.com', '/fallback')).toBe('/fallback');
      expect(sanitizeNextPath('/\x00/evil.com', '/fallback')).toBe('/fallback');
      expect(sanitizeNextPath('//evil.com', '/fallback')).toBe('/fallback');
      expect(sanitizeNextPath('/\\evil.com', '/fallback')).toBe('/fallback');
      expect(sanitizeNextPath('https://evil.com', '/fallback')).toBe('/fallback');
      expect(sanitizeNextPath('javascript:alert(1)', '/fallback')).toBe(
        '/fallback',
      );
      expect(sanitizeNextPath('', '/fallback')).toBe('/fallback');
      expect(sanitizeNextPath('   ', '/fallback')).toBe('/fallback');
      expect(sanitizeNextPath(null, '/fallback')).toBe('/fallback');
      expect(sanitizeNextPath(undefined, '/fallback')).toBe('/fallback');
    });
  });

  describe('JwtAuthGuard & RolesGuard', () => {
    let guard: JwtAuthGuard;
    let reflector: Reflector;
    let jwtService: JwtService;
    let configService: ConfigService;
    let prismaMock: { user: { findUnique: jest.Mock } };

    const secret = 'guard-test-secret-32-chars-minimum';

    beforeEach(() => {
      reflector = new Reflector();
      jwtService = new JwtService({ secret });
      configService = new ConfigService({ JWT_SECRET: secret });
      prismaMock = {
        user: {
          findUnique: jest.fn(),
        },
      };
      guard = new JwtAuthGuard(
        reflector,
        jwtService,
        configService,
        prismaMock as unknown as PrismaService,
      );
    });

    function createMockContext(
      headers: Record<string, string> = {},
      cookies: Record<string, string> = {},
      user?: AuthenticatedUser,
    ): { ctx: ExecutionContext; req: Record<string, unknown> } {
      const req: Record<string, unknown> = { headers, cookies, user };
      const ctx = {
        getHandler: () => ({}),
        getClass: () => ({}),
        switchToHttp: () => ({
          getRequest: () => req,
        }),
      } as unknown as ExecutionContext;
      return { ctx, req };
    }

    it('prefers Authorization Bearer over genz_token cookie and falls back to cookie', async () => {
      const bearerToken = await jwtService.signAsync({
        sub: 'u-bearer',
        email: 'admin@genz.test',
        role: Role.ADMIN,
        tutorProfileId: null,
      });
      const cookieToken = await jwtService.signAsync({
        sub: 'u-cookie',
        email: 'tutor1@genz.test',
        role: Role.TUTOR,
        tutorProfileId: 'tp-1',
      });

      prismaMock.user.findUnique.mockImplementation(
        async ({ where }: { where: { id: string } }) => {
          if (where.id === 'u-bearer') {
            return {
              id: 'u-bearer',
              email: 'admin@genz.test',
              fullName: 'Bearer Admin',
              role: Role.ADMIN,
              isActive: true,
              tutorProfile: null,
            };
          }
          return {
            id: 'u-cookie',
            email: 'tutor1@genz.test',
            fullName: 'Cookie Tutor',
            role: Role.TUTOR,
            isActive: true,
            tutorProfile: { id: 'tp-1', isActive: true },
          };
        },
      );

      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);

      const both = createMockContext(
        { authorization: `Bearer ${bearerToken}` },
        { genz_token: cookieToken },
      );
      await expect(guard.canActivate(both.ctx)).resolves.toBe(true);
      expect((both.req.user as AuthenticatedUser).id).toBe('u-bearer');

      const cookieOnly = createMockContext({}, { genz_token: cookieToken });
      await expect(guard.canActivate(cookieOnly.ctx)).resolves.toBe(true);
      expect((cookieOnly.req.user as AuthenticatedUser).id).toBe('u-cookie');
    });

    it('rejects missing, tampered, or inactive user tokens with 401 and allows @Public()', async () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);

      await expect(
        guard.canActivate(createMockContext().ctx),
      ).rejects.toThrow(UnauthorizedException);

      await expect(
        guard.canActivate(
          createMockContext({ authorization: 'Bearer invalid.jwt.token' }).ctx,
        ),
      ).rejects.toThrow(UnauthorizedException);

      const token = await jwtService.signAsync({
        sub: 'u-inactive',
        email: 'inactive@genz.test',
        role: Role.TUTOR,
        tutorProfileId: 'tp-1',
      });
      prismaMock.user.findUnique.mockResolvedValue({
        id: 'u-inactive',
        email: 'inactive@genz.test',
        fullName: 'Inactive',
        role: Role.TUTOR,
        isActive: false,
        tutorProfile: { id: 'tp-1', isActive: false },
      });
      await expect(
        guard.canActivate(
          createMockContext({ authorization: `Bearer ${token}` }).ctx,
        ),
      ).rejects.toThrow(UnauthorizedException);

      prismaMock.user.findUnique.mockResolvedValueOnce({
        id: 'u-inactive-profile',
        email: 'inactive-profile@genz.test',
        fullName: 'Inactive Tutor Profile',
        role: Role.TUTOR,
        isActive: true,
        tutorProfile: { id: 'tp-1', isActive: false },
      });
      await expect(
        guard.canActivate(
          createMockContext({ authorization: `Bearer ${token}` }).ctx,
        ),
      ).rejects.toThrow(UnauthorizedException);

      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(true);
      await expect(
        guard.canActivate(createMockContext().ctx),
      ).resolves.toBe(true);
    });

    it('RolesGuard rejects TUTOR on @Roles(Role.ADMIN) with 403', () => {
      const rolesGuard = new RolesGuard(reflector);
      jest
        .spyOn(reflector, 'getAllAndOverride')
        .mockReturnValue([Role.ADMIN]);

      const { ctx } = createMockContext({}, {}, {
        id: 'u-t',
        email: 'tutor1@genz.test',
        fullName: 'Tutor 1',
        role: Role.TUTOR,
        tutorProfileId: 'tp-1',
      });

      expect(() => rolesGuard.canActivate(ctx)).toThrow(ForbiddenException);
    });
  });

  describe('ownership.helper.ts', () => {
    const tutor1: AuthenticatedUser = {
      id: 'u-t1',
      email: 'tutor1@genz.test',
      fullName: 'Tutor 1',
      role: Role.TUTOR,
      tutorProfileId: 'tp-1',
    };
    const tutorNoProfile: AuthenticatedUser = {
      id: 'u-t0',
      email: 'broken@genz.test',
      fullName: 'Broken Tutor',
      role: Role.TUTOR,
      tutorProfileId: null,
    };
    const adminNoProfile: AuthenticatedUser = {
      id: 'u-a',
      email: 'admin@genz.test',
      fullName: 'Admin',
      role: Role.ADMIN,
      tutorProfileId: null,
    };

    it('resolveEffectiveTutorProfileId ignores spoofed param for TUTOR and throws 403 if null', () => {
      expect(resolveEffectiveTutorProfileId(tutor1, 'tp-2')).toBe('tp-1');
      expect(() => resolveEffectiveTutorProfileId(tutorNoProfile)).toThrow(
        ForbiddenException,
      );
      expect(resolveEffectiveTutorProfileId(adminNoProfile, 'tp-2')).toBe('tp-2');
      expect(resolveEffectiveTutorProfileId(adminNoProfile)).toBeNull();
    });

    it('assertTutorOwnership blocks foreign tutorProfileId for TUTOR with 403', () => {
      expect(() => assertTutorOwnership(tutor1, 'tp-1')).not.toThrow();
      expect(() => assertTutorOwnership(tutor1, 'tp-2')).toThrow(
        ForbiddenException,
      );
      expect(() => assertTutorOwnership(adminNoProfile, 'tp-2')).not.toThrow();
    });

    it('assertCanAuthorSessionNote blocks ADMIN without tutorProfileId and foreign tutors with 403', () => {
      expect(() => assertCanAuthorSessionNote(tutor1, 'tp-1')).not.toThrow();
      expect(() => assertCanAuthorSessionNote(tutor1, 'tp-2')).toThrow(
        ForbiddenException,
      );
      expect(() => assertCanAuthorSessionNote(adminNoProfile, 'tp-1')).toThrow(
        ForbiddenException,
      );
    });
  });

  describe('StorageService', () => {
    let storageService: StorageService;
    let tempUploadDir: string;

    beforeEach(() => {
      tempUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'genz-storage-'));
      storageService = new StorageService(
        new ConfigService({ UPLOAD_DIR: tempUploadDir }),
      );
      storageService.onModuleInit();
    });

    afterEach(() => {
      fs.rmSync(tempUploadDir, { recursive: true, force: true });
    });

    it('rejects .svg uploads and path traversal filenames with 400', () => {
      expect(() =>
        storageService.validateExtensionAndMime('evil.svg', 'image/svg+xml'),
      ).toThrow(BadRequestException);

      expect(() =>
        storageService.resolveSafeFilePath('../00000000-0000-4000-8000-000000000101.png'),
      ).toThrow(BadRequestException);

      expect(() =>
        storageService.resolveSafeFilePath('not-a-uuid.png'),
      ).toThrow(BadRequestException);
    });

    it('rejects PNG and MP4 magic-byte mismatches with 400 and cleans up file', async () => {
      const fakePngPath = path.join(
        tempUploadDir,
        '00000000-0000-4000-8000-000000000991.png',
      );
      fs.writeFileSync(fakePngPath, Buffer.from('<svg>not a png</svg>'));

      await expect(
        storageService.validateMagicAndSize({
          originalname: 'fake.png',
          filename: '00000000-0000-4000-8000-000000000991.png',
          mimetype: 'image/png',
          size: 23,
          path: fakePngPath,
        } as Express.Multer.File),
      ).rejects.toThrow(BadRequestException);
      expect(fs.existsSync(fakePngPath)).toBe(false);

      const fakeMp4Path = path.join(
        tempUploadDir,
        '00000000-0000-4000-8000-000000000992.mp4',
      );
      fs.writeFileSync(fakeMp4Path, Buffer.from('not-an-mp4-header-payload'));

      await expect(
        storageService.validateMagicAndSize({
          originalname: 'fake.mp4',
          filename: '00000000-0000-4000-8000-000000000992.mp4',
          mimetype: 'video/mp4',
          size: 25,
          path: fakeMp4Path,
        } as Express.Multer.File),
      ).rejects.toThrow(BadRequestException);
      expect(fs.existsSync(fakeMp4Path)).toBe(false);
    });

    it('StorageController rejects malformed Range tokens with 416 and handles stream errors cleanly', async () => {
      const controller = new StorageController(storageService);
      const validFileName = '00000000-0000-4000-8000-000000000993.png';
      const validFilePath = path.join(tempUploadDir, validFileName);
      fs.writeFileSync(
        validFilePath,
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 1, 2]),
      );

      const makeRes = () => {
        const resEmitter = new EventEmitter() as EventEmitter & {
          headersSent: boolean;
          writableEnded: boolean;
          statusCode: number;
          headers: Record<string, unknown>;
          setHeader: jest.Mock;
          status: jest.Mock;
          end: jest.Mock;
          destroy: jest.Mock;
        };
        resEmitter.headersSent = false;
        resEmitter.writableEnded = false;
        resEmitter.statusCode = 200;
        resEmitter.headers = {};
        resEmitter.setHeader = jest.fn((k: string, v: unknown) => {
          resEmitter.headers[k] = v;
        });
        resEmitter.status = jest.fn((code: number) => {
          resEmitter.statusCode = code;
          return resEmitter;
        });
        resEmitter.end = jest.fn(() => {
          resEmitter.writableEnded = true;
          return resEmitter;
        });
        resEmitter.destroy = jest.fn();
        return resEmitter;
      };

      const badRangeRes = makeRes();
      await controller.serveMedia(
        validFileName,
        { headers: { range: 'bytes=0abc-5def' } } as unknown as Request,
        badRangeRes as unknown as Response,
      );
      expect(badRangeRes.status).toHaveBeenCalledWith(416);
      expect(badRangeRes.end).toHaveBeenCalled();

      const badSuffixRes = makeRes();
      await controller.serveMedia(
        validFileName,
        { headers: { range: 'bytes=-5def' } } as unknown as Request,
        badSuffixRes as unknown as Response,
      );
      expect(badSuffixRes.status).toHaveBeenCalledWith(416);
      expect(badSuffixRes.end).toHaveBeenCalled();

      const makeFakeStream = () => {
        const fakeStream = new EventEmitter() as EventEmitter & {
          destroyed: boolean;
          pipe: jest.Mock;
          destroy: jest.Mock;
        };
        fakeStream.destroyed = false;
        fakeStream.pipe = jest.fn();
        fakeStream.destroy = jest.fn(() => {
          fakeStream.destroyed = true;
        });
        return fakeStream;
      };

      const pipeFileStream = (
        controller as unknown as {
          pipeFileStream: (stream: fs.ReadStream, res: Response) => void;
        }
      ).pipeFileStream.bind(controller);

      const fakeStream1 = makeFakeStream();
      const errResBeforeHeaders = makeRes();
      pipeFileStream(
        fakeStream1 as unknown as fs.ReadStream,
        errResBeforeHeaders as unknown as Response,
      );
      expect(fakeStream1.listenerCount('error')).toBeGreaterThanOrEqual(1);
      expect(fakeStream1.pipe).toHaveBeenCalledWith(errResBeforeHeaders);
      expect(() =>
        fakeStream1.emit('error', new Error('Disk read error')),
      ).not.toThrow();
      expect(fakeStream1.destroy).toHaveBeenCalled();
      expect(errResBeforeHeaders.status).toHaveBeenCalledWith(500);
      expect(errResBeforeHeaders.end).toHaveBeenCalled();

      const fakeStream2 = makeFakeStream();
      const errResAfterHeaders = makeRes();
      errResAfterHeaders.headersSent = true;
      pipeFileStream(
        fakeStream2 as unknown as fs.ReadStream,
        errResAfterHeaders as unknown as Response,
      );
      expect(() =>
        fakeStream2.emit('error', new Error('Mid-stream I/O error')),
      ).not.toThrow();
      expect(fakeStream2.destroy).toHaveBeenCalled();
      expect(errResAfterHeaders.destroy).toHaveBeenCalled();
    });
  });
});

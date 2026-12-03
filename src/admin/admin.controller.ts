import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Render,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Role } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { AdminService } from './admin.service';
import {
  AdminInquiryQueryDto,
  AdminMonitoringQueryDto,
} from './dto/admin-query.dto';
import {
  CreateClassDto,
  CreateScheduleDto,
  UpdateClassDto,
  UpdateInquiryStatusDto,
} from './dto/create-class.dto';
import {
  CreateIslamicProgramDto,
  UpdateIslamicProgramDto,
} from './dto/create-islamic-program.dto';
import {
  CreateAcademicProjectDto,
  UpdateAcademicProjectDto,
  UploadProjectMediaDto,
} from './dto/create-project.dto';
import {
  CreateResearchArticleDto,
  UpdateResearchArticleDto,
} from './dto/create-research.dto';
import { CreateStudentDto, UpdateStudentDto } from './dto/create-student.dto';
import { CreateTutorDto, UpdateTutorDto } from './dto/create-tutor.dto';

@Controller()
@Roles(Role.ADMIN)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  // ─── SSR Dashboard ───────────────────────────────────────────────────────────

  @Get('admin')
  @Render('admin/dashboard')
  async adminDashboard(@CurrentUser() currentUser: AuthenticatedUser) {
    return this.adminService.getAdminDashboardViewModel(currentUser);
  }

  // ─── Analytics ───────────────────────────────────────────────────────────────

  @Get('api/admin/analytics')
  async getAnalytics() {
    return this.adminService.getAnalytics();
  }

  // ─── Projects ────────────────────────────────────────────────────────────────

  @Get('api/admin/projects')
  async listProjects() {
    return this.adminService.listProjects();
  }

  @Post('api/admin/projects')
  async createProject(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateAcademicProjectDto,
  ) {
    return this.adminService.createProject(actor, dto);
  }

  @Patch('api/admin/projects/:id')
  async updateProject(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateAcademicProjectDto,
  ) {
    return this.adminService.updateProject(actor, id, dto);
  }

  @Delete('api/admin/projects/:id')
  async deleteProject(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.adminService.deleteProject(actor, id);
  }

  @Post('api/admin/projects/:id/media')
  @UseInterceptors(FileInterceptor('file'))
  async uploadProjectMedia(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') projectId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: UploadProjectMediaDto,
  ) {
    return this.adminService.uploadProjectMedia(
      actor,
      projectId,
      file,
      body?.caption,
      body?.sortOrder,
    );
  }

  @Delete('api/admin/projects/:id/media/:mediaId')
  async deleteProjectMedia(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') projectId: string,
    @Param('mediaId') mediaId: string,
  ) {
    return this.adminService.deleteProjectMedia(actor, projectId, mediaId);
  }

  // ─── Research Articles ────────────────────────────────────────────────────────

  @Get('api/admin/research')
  async listResearch() {
    return this.adminService.listResearch();
  }

  @Post('api/admin/research')
  async createResearch(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateResearchArticleDto,
  ) {
    return this.adminService.createResearch(actor, dto);
  }

  @Patch('api/admin/research/:id')
  async updateResearch(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateResearchArticleDto,
  ) {
    return this.adminService.updateResearch(actor, id, dto);
  }

  @Delete('api/admin/research/:id')
  async deleteResearch(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.adminService.deleteResearch(actor, id);
  }

  // ─── Islamic Programs ────────────────────────────────────────────────────────

  @Get('api/admin/islamic-programs')
  async listIslamicPrograms() {
    return this.adminService.listIslamicPrograms();
  }

  @Post('api/admin/islamic-programs')
  async createIslamicProgram(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateIslamicProgramDto,
  ) {
    return this.adminService.createIslamicProgram(actor, dto);
  }

  @Patch('api/admin/islamic-programs/:id')
  async updateIslamicProgram(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateIslamicProgramDto,
  ) {
    return this.adminService.updateIslamicProgram(actor, id, dto);
  }

  // ─── Tutors ──────────────────────────────────────────────────────────────────

  @Get('api/admin/tutors')
  async listTutors() {
    return this.adminService.listTutors();
  }

  @Post('api/admin/tutors')
  async createTutor(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateTutorDto,
  ) {
    return this.adminService.createTutor(actor, dto);
  }

  @Patch('api/admin/tutors/:id')
  async updateTutor(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateTutorDto,
  ) {
    return this.adminService.updateTutor(actor, id, dto);
  }

  // ─── Students ────────────────────────────────────────────────────────────────

  @Get('api/admin/students')
  async listStudents() {
    return this.adminService.listStudents();
  }

  @Post('api/admin/students')
  async createStudent(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateStudentDto,
  ) {
    return this.adminService.createStudent(actor, dto);
  }

  @Patch('api/admin/students/:id')
  async updateStudent(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateStudentDto,
  ) {
    return this.adminService.updateStudent(actor, id, dto);
  }

  // ─── Classes & Schedules ─────────────────────────────────────────────────────

  @Get('api/admin/classes')
  async listClasses() {
    return this.adminService.listClasses();
  }

  @Post('api/admin/classes')
  async createClass(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateClassDto,
  ) {
    return this.adminService.createClass(actor, dto);
  }

  @Patch('api/admin/classes/:id')
  async updateClass(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateClassDto,
  ) {
    return this.adminService.updateClass(actor, id, dto);
  }

  @Delete('api/admin/classes/:id')
  async deleteClass(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.adminService.deleteClass(actor, id);
  }

  @Post('api/admin/classes/:id/schedules')
  async createSchedule(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') classId: string,
    @Body() dto: CreateScheduleDto,
  ) {
    return this.adminService.createSchedule(actor, classId, dto);
  }

  // ─── Monitoring ──────────────────────────────────────────────────────────────

  @Get('api/admin/monitoring')
  async getMonitoring(@Query() query: AdminMonitoringQueryDto) {
    return this.adminService.getMonitoring(query);
  }

  // ─── Inquiries ───────────────────────────────────────────────────────────────

  @Get('api/admin/inquiries')
  async listInquiries(@Query() query: AdminInquiryQueryDto) {
    return this.adminService.listInquiries(query);
  }

  @Patch('api/admin/inquiries/:id')
  async updateInquiryStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateInquiryStatusDto,
  ) {
    return this.adminService.updateInquiryStatus(actor, id, dto);
  }
}

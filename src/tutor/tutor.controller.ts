import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Render,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { CreateSessionNoteDto } from './dto/create-session-note.dto';
import {
  SessionNotesQueryDto,
  TutorScopeQueryDto,
} from './dto/tutor-query.dto';
import { UpdateSessionNoteDto } from './dto/update-session-note.dto';
import { TutorService } from './tutor.service';

@Controller()
@Roles(Role.TUTOR, Role.ADMIN)
export class TutorController {
  constructor(private readonly tutorService: TutorService) {}

  @Get('tutor')
  @Render('tutor/dashboard')
  async getTutorPortal(
    @CurrentUser() user: AuthenticatedUser,
    @Query('tutorProfileId') tutorProfileId?: string,
  ) {
    return this.tutorService.getSsrDashboardViewModel(user, tutorProfileId);
  }

  @Get('api/tutor/dashboard')
  async getDashboardApi(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: TutorScopeQueryDto,
  ) {
    return this.tutorService.getDashboard(user, query.tutorProfileId);
  }

  @Get('api/tutor/classes')
  async listClassesApi(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: TutorScopeQueryDto,
  ) {
    return this.tutorService.listClasses(user, query.tutorProfileId);
  }

  @Get('api/tutor/classes/:classId/students')
  async listClassStudentsApi(
    @CurrentUser() user: AuthenticatedUser,
    @Param('classId') classId: string,
  ) {
    return this.tutorService.listClassStudents(user, classId);
  }

  @Get('api/tutor/schedules')
  async listSchedulesApi(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: TutorScopeQueryDto,
  ) {
    return this.tutorService.listSchedules(user, query.tutorProfileId);
  }

  @Get('api/tutor/session-notes')
  async listSessionNotesApi(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: SessionNotesQueryDto,
  ) {
    return this.tutorService.listSessionNotes(user, query);
  }

  @Post('api/tutor/session-notes')
  @HttpCode(HttpStatus.CREATED)
  async createSessionNoteApi(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSessionNoteDto,
  ) {
    return this.tutorService.createSessionNote(user, dto);
  }

  @Patch('api/tutor/session-notes/:id')
  async updateSessionNoteApi(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateSessionNoteDto,
  ) {
    return this.tutorService.updateSessionNote(user, id, dto);
  }
}

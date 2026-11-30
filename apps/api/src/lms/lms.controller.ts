import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { LmsService } from './lms.service';
import type { CoreRequest } from '../core/request-context';

const need = (r: CoreRequest) => { if (!r.tenantSlug || !r.principal) throw new BadRequestException('tenant required'); return { slug: r.tenantSlug, p: r.principal }; };

/** Online learning: /lms/courses, /lms/virtual-classes, /lms/assignments, /lms/questions, /lms/exams. */
@Controller('lms')
export class LmsController {
  constructor(private readonly svc: LmsService) {}
  @Get('courses') courses(@Req() r: CoreRequest) { const { slug, p } = need(r); return this.svc.listCourses(slug, p); }
  @Post('courses') addCourse(@Req() r: CoreRequest, @Body() b: any) { const { slug, p } = need(r); return this.svc.createCourse(slug, p, b); }
  @Get('courses/:id') course(@Req() r: CoreRequest, @Param('id') id: string) { const { slug, p } = need(r); return this.svc.getCourse(slug, p, id); }
  @Patch('courses/:id') editCourse(@Req() r: CoreRequest, @Param('id') id: string, @Body() b: any) { const { slug, p } = need(r); return this.svc.updateCourse(slug, p, id, b); }
  @Delete('courses/:id') rmCourse(@Req() r: CoreRequest, @Param('id') id: string) { const { slug, p } = need(r); return this.svc.deleteCourse(slug, p, id); }
  @Get('courses/:id/students') courseStudents(@Req() r: CoreRequest, @Param('id') id: string) { const { slug, p } = need(r); return this.svc.courseStudents(slug, p, id); }
  @Post('courses/:id/items') addItem(@Req() r: CoreRequest, @Param('id') id: string, @Body() b: any) { const { slug, p } = need(r); return this.svc.addItem(slug, p, id, b); }
  @Patch('items/:id') editItem(@Req() r: CoreRequest, @Param('id') id: string, @Body() b: any) { const { slug, p } = need(r); return this.svc.updateItem(slug, p, id, b); }
  @Delete('items/:id') rmItem(@Req() r: CoreRequest, @Param('id') id: string) { const { slug, p } = need(r); return this.svc.deleteItem(slug, p, id); }
  @Post('items/:id/complete') complete(@Req() r: CoreRequest, @Param('id') id: string) { const { slug, p } = need(r); return this.svc.completeItem(slug, p, id); }

  @Get('virtual-classes') virtual(@Req() r: CoreRequest) { const { slug, p } = need(r); return this.svc.listVirtual(slug, p); }
  @Post('virtual-classes') addVirtual(@Req() r: CoreRequest, @Body() b: any) { const { slug, p } = need(r); return this.svc.createVirtual(slug, p, b); }
  @Delete('virtual-classes/:id') rmVirtual(@Req() r: CoreRequest, @Param('id') id: string) { const { slug, p } = need(r); return this.svc.deleteVirtual(slug, p, id); }

  @Get('assignments') assignments(@Req() r: CoreRequest) { const { slug, p } = need(r); return this.svc.listAssignments(slug, p); }
  @Post('assignments') addAssignment(@Req() r: CoreRequest, @Body() b: any) { const { slug, p } = need(r); return this.svc.createAssignment(slug, p, b); }
  @Delete('assignments/:id') rmAssignment(@Req() r: CoreRequest, @Param('id') id: string) { const { slug, p } = need(r); return this.svc.deleteAssignment(slug, p, id); }
  @Post('assignments/:id/submit') submit(@Req() r: CoreRequest, @Param('id') id: string, @Body() b: any) { const { slug, p } = need(r); return this.svc.submit(slug, p, id, b); }
  @Get('assignments/:id/submissions') submissions(@Req() r: CoreRequest, @Param('id') id: string) { const { slug, p } = need(r); return this.svc.submissions(slug, p, id); }
  @Patch('submissions/:id/grade') grade(@Req() r: CoreRequest, @Param('id') id: string, @Body() b: any) { const { slug, p } = need(r); return this.svc.grade(slug, p, id, b); }

  @Get('questions') questions(@Req() r: CoreRequest, @Query() f: Record<string, string>) { const { slug, p } = need(r); return this.svc.listQuestions(slug, p, f); }
  @Post('questions') addQuestion(@Req() r: CoreRequest, @Body() b: any) { const { slug, p } = need(r); return this.svc.createQuestion(slug, p, b); }
  @Delete('questions/:id') rmQuestion(@Req() r: CoreRequest, @Param('id') id: string) { const { slug, p } = need(r); return this.svc.deleteQuestion(slug, p, id); }

  @Get('exams') exams(@Req() r: CoreRequest) { const { slug, p } = need(r); return this.svc.listExams(slug, p); }
  @Post('exams') addExam(@Req() r: CoreRequest, @Body() b: any) { const { slug, p } = need(r); return this.svc.createExam(slug, p, b); }
  @Post('exams/:id/publish') publish(@Req() r: CoreRequest, @Param('id') id: string) { const { slug, p } = need(r); return this.svc.setExamStatus(slug, p, id, 'published'); }
  @Post('exams/:id/close') close(@Req() r: CoreRequest, @Param('id') id: string) { const { slug, p } = need(r); return this.svc.setExamStatus(slug, p, id, 'closed'); }
  @Delete('exams/:id') rmExam(@Req() r: CoreRequest, @Param('id') id: string) { const { slug, p } = need(r); return this.svc.deleteExam(slug, p, id); }
  @Post('exams/:id/start') start(@Req() r: CoreRequest, @Param('id') id: string) { const { slug, p } = need(r); return this.svc.start(slug, p, id); }
  @Get('exams/:id/results') results(@Req() r: CoreRequest, @Param('id') id: string) { const { slug, p } = need(r); return this.svc.results(slug, p, id); }
  @Post('attempts/:id/events') event(@Req() r: CoreRequest, @Param('id') id: string, @Body() b: any) { const { slug, p } = need(r); return this.svc.event(slug, p, id, b); }
  @Post('attempts/:id/finish') finish(@Req() r: CoreRequest, @Param('id') id: string, @Body() b: any) { const { slug, p } = need(r); return this.svc.finish(slug, p, id, b); }
}

import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Query, Req } from '@nestjs/common';
import { AttendanceService } from './attendance.service';
import type { CoreRequest } from '../core/request-context';

const need = (r: CoreRequest) => { if (!r.tenantSlug || !r.principal) throw new BadRequestException('tenant required'); return { slug: r.tenantSlug, p: r.principal }; };

/** Attendance by badge: /attendance/badges, /attendance/scan, /attendance/close, /attendance/roll. */
@Controller('attendance')
export class AttendanceController {
  constructor(private readonly svc: AttendanceService) {}
  @Post('badges') issue(@Req() r: CoreRequest, @Body() b: any) { const { slug, p } = need(r); return this.svc.issueBadge(slug, p, b); }
  @Get('badges') badges(@Req() r: CoreRequest, @Query('student_id') sid: string) { const { slug, p } = need(r); return this.svc.listBadges(slug, p, sid); }
  @Get('badges/:id/qr') qr(@Req() r: CoreRequest, @Param('id') id: string) { const { slug, p } = need(r); return this.svc.badgeQr(slug, p, id); }
  @Delete('badges/:id') revoke(@Req() r: CoreRequest, @Param('id') id: string) { const { slug, p } = need(r); return this.svc.revokeBadge(slug, p, id); }
  @Post('scan') scan(@Req() r: CoreRequest, @Body() b: any) { const { slug, p } = need(r); return this.svc.scan(slug, p, b); }
  @Post('close') close(@Req() r: CoreRequest, @Body() b: any) { const { slug, p } = need(r); return this.svc.closeRoll(slug, p, b); }
  @Get('roll') roll(@Req() r: CoreRequest, @Query('class_id') c: string, @Query('date') d: string) { const { slug, p } = need(r); return this.svc.roll(slug, p, c, d); }
}

import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Put, Query, Req } from '@nestjs/common';
import { VisitorService } from './visitor.service';
import { FormationsService } from './formations.service';
import { Public, RequirePermission } from '../core/auth.guard';
import type { CoreRequest } from '../core/request-context';

const need = (r: CoreRequest) => { if (!r.tenantSlug || !r.principal) throw new BadRequestException('tenant required'); return { slug: r.tenantSlug, p: r.principal }; };
const ip = (r: CoreRequest) => r.ip ?? r.socket?.remoteAddress ?? 'unknown';

/** Public space: the school is in the path (visitors have no token, no subdomain guarantee). */
@Controller('public/:school')
export class PublicController {
  constructor(private readonly svc: VisitorService, private readonly formations: FormationsService) {}
  @Public() @Get('formations') catalogue(@Param('school') s: string) { return this.formations.catalogue(s); }
  @Public() @Post('info-request') info(@Param('school') s: string, @Req() r: CoreRequest, @Body() b: any) { return this.formations.infoRequest(s, ip(r), b); }
  @Public() @Get('site') site(@Param('school') s: string) { return this.svc.site(s); }
  @Public() @Get('news') news(@Param('school') s: string) { return this.svc.publicNews(s); }
  @Public() @Get('events') events(@Param('school') s: string) { return this.svc.publicEvents(s); }
  @Public() @Get('stats') stats(@Param('school') s: string) { return this.svc.stats(s); }
  @Public() @Get('levels') levels(@Param('school') s: string) { return this.svc.levels(s); }
  @Public() @Post('apply') apply(@Param('school') s: string, @Req() r: CoreRequest, @Body() b: any) { return this.svc.apply(s, ip(r), b); }
  @Public() @Post('contact') contact(@Param('school') s: string, @Req() r: CoreRequest, @Body() b: any) { return this.svc.contact(s, ip(r), b); }
}

@Controller('visitor')
export class VisitorAdminController {
  constructor(private readonly svc: VisitorService) {}
  @Get('site/sample') sample(@Req() r: CoreRequest) { const { slug, p } = need(r); return this.svc.sampleSite(slug, p); }
  @Put('site/:key') site(@Req() r: CoreRequest, @Param('key') k: string, @Body() b: any) { const { slug, p } = need(r); return this.svc.putSite(slug, p, k, b?.value); }
  @Get('applications') apps(@Req() r: CoreRequest, @Query('status') s?: string) { const { slug, p } = need(r); return this.svc.applications(slug, p, s); }
  @Post('applications/:id/decision') decide(@Req() r: CoreRequest, @Param('id') id: string, @Body() b: any) { const { slug, p } = need(r); return this.svc.decide(slug, p, id, b); }
  @Get('contact') contact(@Req() r: CoreRequest) { const { slug, p } = need(r); return this.svc.contactMessages(slug, p); }
  @Post('contact/:id/handled') handled(@Req() r: CoreRequest, @Param('id') id: string) { const { slug, p } = need(r); return this.svc.handleContact(slug, p, id); }
}

/** Formations and information requests, for the school's admissions staff. */
@Controller('formations')
export class FormationsController {
  constructor(private readonly svc: FormationsService) {}
  @Get() @RequirePermission('applications:manage') list(@Req() r: CoreRequest) { const { slug, p } = need(r); return this.svc.list(slug, p); }
  @Post() @RequirePermission('applications:manage') create(@Req() r: CoreRequest, @Body() b: any) { const { slug, p } = need(r); return this.svc.create(slug, p, b); }
  @Get('info-requests') @RequirePermission('applications:manage') requests(@Req() r: CoreRequest, @Query('status') st?: string) { const { slug, p } = need(r); return this.svc.infoRequests(slug, p, st); }
  @Post('info-requests/:id/handled') @RequirePermission('applications:manage') handled(@Req() r: CoreRequest, @Param('id') id: string) { const { slug, p } = need(r); return this.svc.handle(slug, p, id); }
  @Put(':id') @RequirePermission('applications:manage') update(@Req() r: CoreRequest, @Param('id') id: string, @Body() b: any) { const { slug, p } = need(r); return this.svc.update(slug, p, id, b); }
  @Delete(':id') @RequirePermission('applications:manage') remove(@Req() r: CoreRequest, @Param('id') id: string) { const { slug, p } = need(r); return this.svc.remove(slug, p, id); }
}

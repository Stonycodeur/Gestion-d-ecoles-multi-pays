import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Put, Query, Req, Res } from '@nestjs/common';
import { VisitorService } from './visitor.service';
import { FormationsService } from './formations.service';
import { Public, RequirePermission } from '../core/auth.guard';
import type { CoreRequest } from '../core/request-context';
import type { Response } from 'express';

const need = (r: CoreRequest) => { if (!r.tenantSlug || !r.principal) throw new BadRequestException('tenant required'); return { slug: r.tenantSlug, p: r.principal }; };
const ip = (r: CoreRequest) => r.ip ?? r.socket?.remoteAddress ?? 'unknown';

/** Public space: the school is in the path (visitors have no token, no subdomain guarantee). */
@Controller('public/:school')
export class PublicController {
  constructor(private readonly svc: VisitorService, private readonly formations: FormationsService) {}
  @Public() @Get('formations') catalogue(@Param('school') s: string) { return this.formations.catalogue(s); }
  @Public() @Post('info-request') info(@Param('school') s: string, @Req() r: CoreRequest, @Body() b: any) { return this.formations.infoRequest(s, ip(r), b); }
  @Public() @Get('site') site(@Param('school') s: string) { return this.svc.site(s); }
  /** Streams an uploaded picture or video; supports Range so videos can be played and skipped through. */
  @Public() @Get('media/:file') async media(@Param('school') s: string, @Param('file') f: string, @Req() r: CoreRequest, @Res() res: Response) {
    const { data, type } = await this.svc.readMedia(s, f); const size = data.length;
    res.setHeader('content-type', type); res.setHeader('accept-ranges', 'bytes'); res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('cache-control', 'public, max-age=86400'); res.setHeader('cross-origin-resource-policy', 'cross-origin');
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(r.headers.range ?? ''));
    if (m && (m[1] || m[2])) {
      const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])); const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      if (start > end || start >= size) { res.status(416).setHeader('content-range', `bytes */${size}`); res.end(); return; }
      res.status(206).setHeader('content-range', `bytes ${start}-${end}/${size}`); res.setHeader('content-length', String(end - start + 1)); res.end(data.subarray(start, end + 1)); return;
    }
    res.setHeader('content-length', String(size)); res.end(data);
  }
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
  @Post('site/media') media(@Req() r: CoreRequest, @Body() b: unknown) { const { slug, p } = need(r); return this.svc.uploadMedia(slug, p, b, String(r.headers['content-type'] ?? '')); }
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

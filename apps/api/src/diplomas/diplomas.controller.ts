import { BadRequestException, Body, Controller, Get, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { DiplomasService } from './diplomas.service';
import { Public } from '../core/auth.guard';
import type { CoreRequest } from '../core/request-context';

const need = (r: CoreRequest) => { if (!r.tenantSlug || !r.principal) throw new BadRequestException('tenant required'); return { slug: r.tenantSlug, p: r.principal }; };

@Controller('diplomas')
export class DiplomasController {
  constructor(private readonly svc: DiplomasService) {}
  @Post() issue(@Req() r: CoreRequest, @Body() b: any) { const { slug, p } = need(r); return this.svc.issue(slug, p, b); }
  @Get() list(@Req() r: CoreRequest, @Query('student_id') s?: string) { const { slug, p } = need(r); return this.svc.list(slug, p, s); }
  @Post(':id/revoke') revoke(@Req() r: CoreRequest, @Param('id') id: string, @Body() b: any) { const { slug, p } = need(r); return this.svc.revoke(slug, p, id, b?.reason); }
  @Get(':id/pdf') async pdf(@Req() r: CoreRequest, @Param('id') id: string, @Res() res: Response, @Query('locale') l?: string) {
    const { slug, p } = need(r); const file = await this.svc.pdf(slug, p, id, l);
    res.setHeader('content-type', 'application/pdf'); res.send(file);
  }
}

/** Public verification (the QR code opens the web page /verify/<school>/<token>, which calls this). */
@Controller('public/:school/diplomas')
export class DiplomasPublicController {
  constructor(private readonly svc: DiplomasService) {}
  @Public() @Get('verify/:token') verify(@Param('school') s: string, @Param('token') t: string) { return this.svc.verify(s, t); }
}

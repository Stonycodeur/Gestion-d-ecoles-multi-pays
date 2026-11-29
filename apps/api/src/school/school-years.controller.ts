import { BadRequestException, Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { SchoolYearsService } from './school-years.service';
import { RequirePermission } from '../core/auth.guard';
import type { CoreRequest } from '../core/request-context';

const need = (r: CoreRequest) => { if (!r.tenantSlug || !r.principal) throw new BadRequestException('tenant required'); return { slug: r.tenantSlug, p: r.principal }; };

@Controller('school/years')
export class SchoolYearsController {
  constructor(private readonly years: SchoolYearsService) {}
  @Get() @RequirePermission('schedule:read') async list(@Req() r: CoreRequest) { const { slug } = need(r); return { current: await this.years.current(slug), years: await this.years.list(slug) }; }
  @Get('current') @RequirePermission('schedule:read') current(@Req() r: CoreRequest) { return this.years.current(need(r).slug); }
  @Post() @RequirePermission('school:configure') open(@Req() r: CoreRequest, @Body() b: any) { const { slug, p } = need(r); return this.years.open(slug, p.id, b); }
  @Post(':label/current') @RequirePermission('school:configure') setCurrent(@Req() r: CoreRequest, @Param('label') label: string) { const { slug, p } = need(r); return this.years.setCurrent(slug, p.id, label); }
}

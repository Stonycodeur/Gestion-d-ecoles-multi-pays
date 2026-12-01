import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Put, Query, Req } from '@nestjs/common';
import { BrandingService } from './branding.service';
import { Public, RequirePermission } from '../core/auth.guard';
import type { CoreRequest } from '../core/request-context';

const need = (r: CoreRequest) => { if (!r.tenantSlug || !r.principal) throw new BadRequestException('tenant required'); return { slug: r.tenantSlug, p: r.principal }; };
const actor = (r: CoreRequest) => { if (!r.principal) throw new BadRequestException('sign-in required'); return r.principal.id; };

/** Public brand lookups: by school code, or by the custom domain the visitor arrived on (the web app calls this before sign-in). */
@Controller('public')
export class BrandingPublicController {
  constructor(private readonly svc: BrandingService) {}
  @Public() @Get('branding') byHost(@Query('host') host: string) { return this.svc.publicByHost(host); }
  @Public() @Get(':school/branding') bySlug(@Param('school') s: string) { return this.svc.publicBySlug(s); }
}

/** School administrators: own brand and rules. */
@Controller('branding')
export class BrandingController {
  constructor(private readonly svc: BrandingService) {}
  @Get() @RequirePermission('branding:manage') own(@Req() r: CoreRequest) { return this.svc.own(need(r).slug); }
  @Put() @RequirePermission('branding:manage') set(@Req() r: CoreRequest, @Body() b: any) { const { slug, p } = need(r); return this.svc.setBranding(slug, p.id, b); }
  @Put('rules') @RequirePermission('branding:manage') rules(@Req() r: CoreRequest, @Body() b: any) { const { slug, p } = need(r); return this.svc.setRules(slug, p.id, b); }
}

/** Platform: groups of schools and custom domains (root super-admin only). */
@Controller()
export class PlatformBrandingController {
  constructor(private readonly svc: BrandingService) {}
  @Get('school-groups') @RequirePermission('tenants:manage') groups() { return this.svc.listGroups(); }
  @Post('school-groups') @RequirePermission('tenants:manage') create(@Req() r: CoreRequest, @Body() b: any) { return this.svc.createGroup(actor(r), b); }
  @Put('school-groups/:slug') @RequirePermission('tenants:manage') update(@Req() r: CoreRequest, @Param('slug') s: string, @Body() b: any) { return this.svc.updateGroup(actor(r), s, b); }
  @Put('school-groups/:slug/members/:school') @RequirePermission('tenants:manage') add(@Req() r: CoreRequest, @Param('slug') g: string, @Param('school') s: string) { return this.svc.setMember(actor(r), s, g); }
  @Delete('school-groups/:slug/members/:school') @RequirePermission('tenants:manage') remove(@Req() r: CoreRequest, @Param('school') s: string) { return this.svc.setMember(actor(r), s, null); }
  @Put('tenants/:school/domain') @RequirePermission('tenants:manage') domain(@Req() r: CoreRequest, @Param('school') s: string, @Body() b: any) { return this.svc.setDomain(actor(r), s, b?.domain ?? null); }
}

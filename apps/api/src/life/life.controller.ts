import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { LifeService } from './life.service';
import type { CoreRequest } from '../core/request-context';

const need = (r: CoreRequest) => { if (!r.tenantSlug || !r.principal) throw new BadRequestException('tenant required'); return { slug: r.tenantSlug, p: r.principal }; };

/** School life: /life/:resource where resource is incidents, councils, decisions, menus, canteen-subscriptions, canteen-meals, routes, transport-subscriptions, books, loans or visits. */
@Controller('life')
export class LifeController {
  constructor(private readonly svc: LifeService) {}
  @Get(':res') list(@Req() r: CoreRequest, @Param('res') res: string, @Query() q: Record<string, string>) { const { slug, p } = need(r); return this.svc.list(slug, p, res, q); }
  @Post(':res') create(@Req() r: CoreRequest, @Param('res') res: string, @Body() b: any) { const { slug, p } = need(r); return this.svc.create(slug, p, res, b); }
  @Patch(':res/:id') update(@Req() r: CoreRequest, @Param('res') res: string, @Param('id') id: string, @Body() b: any) { const { slug, p } = need(r); return this.svc.update(slug, p, res, id, b); }
  @Delete(':res/:id') remove(@Req() r: CoreRequest, @Param('res') res: string, @Param('id') id: string) { const { slug, p } = need(r); return this.svc.remove(slug, p, res, id); }
}

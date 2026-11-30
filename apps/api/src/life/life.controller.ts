import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { LifeService } from './life.service';
import type { CoreRequest } from '../core/request-context';

const need = (r: CoreRequest) => { if (!r.tenantSlug || !r.principal) throw new BadRequestException('tenant required'); return { slug: r.tenantSlug, p: r.principal }; };

/** School life: /life/:resource where resource is incidents, councils, decisions, menus, canteen-subscriptions, canteen-meals, routes, transport-subscriptions, books, loans or visits. */
@Controller('life')
export class LifeController {
  constructor(private readonly svc: LifeService) {}
  @Get('councils/:id/pv') async pv(@Req() r: CoreRequest, @Param('id') id: string, @Res() res: Response, @Query('locale') l?: string) {
    const { slug, p } = need(r); const pdf = await this.svc.councilPv(slug, p, id, l);
    res.setHeader('content-type', 'application/pdf'); res.send(pdf);
  }
  @Post('loans/remind') remind(@Req() r: CoreRequest) { const { slug, p } = need(r); return this.svc.remindOverdueLoans(slug, p); }
  @Post('canteen-subscriptions/:id/invoice') invoiceCanteen(@Req() r: CoreRequest, @Param('id') id: string, @Body() b: any) { const { slug, p } = need(r); return this.svc.invoiceSubscription(slug, p, 'canteen-subscriptions', id, b); }
  @Post('transport-subscriptions/:id/invoice') invoiceTransport(@Req() r: CoreRequest, @Param('id') id: string, @Body() b: any) { const { slug, p } = need(r); return this.svc.invoiceSubscription(slug, p, 'transport-subscriptions', id, b); }
  @Get(':res') list(@Req() r: CoreRequest, @Param('res') res: string, @Query() q: Record<string, string>) { const { slug, p } = need(r); return this.svc.list(slug, p, res, q); }
  @Post(':res') create(@Req() r: CoreRequest, @Param('res') res: string, @Body() b: any) { const { slug, p } = need(r); return this.svc.create(slug, p, res, b); }
  @Patch(':res/:id') update(@Req() r: CoreRequest, @Param('res') res: string, @Param('id') id: string, @Body() b: any) { const { slug, p } = need(r); return this.svc.update(slug, p, res, id, b); }
  @Delete(':res/:id') remove(@Req() r: CoreRequest, @Param('res') res: string, @Param('id') id: string) { const { slug, p } = need(r); return this.svc.remove(slug, p, res, id); }
}

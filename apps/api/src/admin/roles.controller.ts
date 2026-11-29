import { Body, Controller, Delete, ForbiddenException, Get, Param, Post, Put, Query, Req } from '@nestjs/common';
import { PermissionsService } from '../core/permissions.service';
import { RequirePermission } from '../core/auth.guard';
import type { CoreRequest } from '../core/request-context';
import { AccountsAdminService } from './accounts.service';

/** Roles and permissions. The root edits the platform-wide rules, or those of any one country (?country=GA); a country super-admin edits only the rules of his own country. */
@Controller('roles')
export class RolesController {
  constructor(private readonly perms: PermissionsService, private readonly accounts: AccountsAdminService) {}
  /** The country this call works on: the country super-admin's own; the root's choice ('' = every country). */
  private scope(r: CoreRequest, asked?: string): string {
    const p = r.principal!;
    if (p.isRoot) return (asked ?? '').toUpperCase();
    if (!p.countryCode) throw new ForbiddenException('country super-admin only');
    if (asked && asked.toUpperCase() !== p.countryCode) throw new ForbiddenException('this country is not yours');
    return p.countryCode;
  }
  @Get('matrix') @RequirePermission('roles:manage') matrix(@Req() r: CoreRequest, @Query('country') c?: string) { return this.perms.matrix(this.scope(r, c)); }
  @Put(':code/permissions') @RequirePermission('roles:manage') set(@Req() r: CoreRequest, @Param('code') code: string, @Body() b: any, @Query('country') c?: string) { return this.perms.setRole(r.principal!, code, b?.permissions, this.scope(r, c)); }
  @Post(':code/reset') @RequirePermission('roles:manage') reset(@Req() r: CoreRequest, @Param('code') code: string, @Query('country') c?: string) { return this.perms.reset(r.principal!.id, code, this.scope(r, c)); }

  @Post('custom') @RequirePermission('roles:manage') create(@Req() r: CoreRequest, @Body() b: any, @Query('country') c?: string) { return this.perms.createCustom(r.principal!, this.scope(r, c), b); }
  @Put('custom/:code/permissions') @RequirePermission('roles:manage') setCustom(@Req() r: CoreRequest, @Param('code') code: string, @Body() b: any, @Query('country') c?: string) { return this.perms.setCustom(r.principal!, this.scope(r, c), code, b?.permissions); }
  @Delete('custom/:code') @RequirePermission('roles:manage') del(@Req() r: CoreRequest, @Param('code') code: string, @Query('country') c?: string) { return this.perms.deleteCustom(r.principal!.id, this.scope(r, c), code); }
  /** Gives (or with custom_role: null removes) a custom role to a person of a school of the country. */
  @Put('custom/assign/:tenant/:userId') @RequirePermission('roles:manage') async assign(@Req() r: CoreRequest, @Param('tenant') tenant: string, @Param('userId') userId: string, @Body() b: any, @Query('country') c?: string) {
    const rows = await this.accounts.list(tenant);
    if (!rows.some((u: any) => u.id === userId)) throw new ForbiddenException('unknown account in this school');
    return this.perms.assignCustom(r.principal!.id, this.scope(r, c), tenant, userId, typeof b?.custom_role === 'string' ? b.custom_role : null);
  }
}

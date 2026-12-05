import { Body, Controller, Get, HttpCode, Param, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard, AuthedRequest } from './auth';
import { Devices } from './devices';

// Semua pakai GET/POST, sama dengan CORS dan pola API yang lain.
@Controller('v1')
@UseGuards(AuthGuard)
export class DevicesController {
  constructor(private devices: Devices) {}

  @Get('devices') list(@Req() req: AuthedRequest) { return this.devices.list(req.user.id, req.sessionId); }
  @Post('devices/current') @HttpCode(200) describe(@Req() req: AuthedRequest, @Body() body: { device?: unknown; location?: unknown }) { return this.devices.describe(req.user.id, req.sessionId, body || {}); }
  @Post('devices/sign-out-others') @HttpCode(200) others(@Req() req: AuthedRequest) { return this.devices.signOutOthers(req.user.id, req.sessionId); }
  @Post('devices/:id/sign-out') @HttpCode(204) signOut(@Req() req: AuthedRequest, @Param('id') id: string) { this.devices.signOut(req.user.id, id); }
  @Post('devices/:id/report') @HttpCode(200) reportDevice(@Req() req: AuthedRequest, @Param('id') id: string) { return this.devices.report(req.user.id, { sessionId: id }, req.sessionId); }

  @Get('logins') history(@Req() req: AuthedRequest) { return this.devices.history(req.user.id, req.sessionId); }
  @Post('logins/:id/remove') @HttpCode(204) forget(@Req() req: AuthedRequest, @Param('id') id: string) { this.devices.forget(req.user.id, id); }
  @Post('logins/:id/report') @HttpCode(200) reportLogin(@Req() req: AuthedRequest, @Param('id') id: string) { return this.devices.report(req.user.id, { loginId: id }, req.sessionId); }
}

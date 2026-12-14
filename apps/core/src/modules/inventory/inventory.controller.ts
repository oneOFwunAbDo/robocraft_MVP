import { StockItemInput, StockItemPatch } from '@friday/contracts';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { UuidPipe, ZodPipe } from '../../platform/http.js';
import { AuthGuard, CurrentPrincipal, type Principal, Roles } from '../tenancy/auth.guard.js';
import { InventoryService } from './inventory.service.js';

const UpsertBody = z.object({ items: z.array(StockItemInput).min(1).max(100) });
const OrderBody = z.object({ sku: z.string().min(1), qty: z.number().positive().max(1_000_000) });

const actor = (p: Principal) => `member:${p.member.id}`;

/** The Stock screen. Owners and managers edit; everyone can look. */
@Controller('inventory')
@UseGuards(AuthGuard)
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get()
  snapshot() {
    return this.inventory.snapshot();
  }

  @Post('items')
  @Roles('owner', 'manager')
  upsert(
    @Body(new ZodPipe(UpsertBody)) body: z.infer<typeof UpsertBody>,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.inventory.upsert(body.items, actor(p));
  }

  @Patch('items/:id')
  @HttpCode(204)
  @Roles('owner', 'manager')
  async patch(
    @Param('id', UuidPipe) id: string,
    @Body(new ZodPipe(StockItemPatch)) body: StockItemPatch,
    @CurrentPrincipal() p: Principal,
  ) {
    await this.inventory.patch(id, body, actor(p));
  }

  @Delete('items/:id')
  @HttpCode(204)
  @Roles('owner', 'manager')
  async remove(@Param('id', UuidPipe) id: string, @CurrentPrincipal() p: Principal) {
    await this.inventory.archive(id, actor(p));
  }

  /** The owner orders directly: they are the authority, so no approval is needed. */
  @Post('orders')
  @Roles('owner', 'manager')
  order(
    @Body(new ZodPipe(OrderBody)) body: z.infer<typeof OrderBody>,
    @CurrentPrincipal() p: Principal,
  ) {
    return this.inventory.placeOrder(body.sku, body.qty, actor(p));
  }

  @Post('orders/:id/receive')
  @Roles('owner', 'manager', 'staff')
  receive(@Param('id', UuidPipe) id: string, @CurrentPrincipal() p: Principal) {
    return this.inventory.receive(id, actor(p));
  }

  @Post('orders/:id/cancel')
  @HttpCode(204)
  @Roles('owner', 'manager')
  async cancel(@Param('id', UuidPipe) id: string, @CurrentPrincipal() p: Principal) {
    await this.inventory.cancelOrder(id, actor(p));
  }
}

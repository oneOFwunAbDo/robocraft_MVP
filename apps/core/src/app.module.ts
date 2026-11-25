import { LlmPort } from '@friday/adapter-kit';
import { Controller, type DynamicModule, Get, Module } from '@nestjs/common';
import { FEATURE_MODULES } from './modules/modules.js';
import type { Composition, Ports } from './platform/adapters.js';
import type { Clock } from './platform/clock.js';
import type { AppConfig } from './platform/config.js';
import { PlatformModule } from './platform/platform.module.js';

@Controller('health')
class HealthController {
  constructor(private readonly ports: Ports) {}

  /** Liveness plus each adapter's health check, for /health and the settings UI. */
  @Get()
  async health() {
    const llm = await this.ports.resolver
      .health(LlmPort)
      .catch((e: unknown) => [
        { adapterId: 'none', health: { status: 'down', reason: String(e) } },
      ]);
    return { status: 'ok', adapters: { llm } };
  }
}

@Module({})
export class AppModule {
  static create(config: AppConfig, composition: Composition, clock?: Clock): DynamicModule {
    return {
      module: AppModule,
      imports: [PlatformModule.forRoot(config, composition, clock), ...FEATURE_MODULES],
      controllers: [HealthController],
    };
  }
}

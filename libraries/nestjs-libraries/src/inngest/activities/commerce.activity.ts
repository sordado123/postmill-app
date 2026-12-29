import { Injectable } from '@nestjs/common';
import { CommerceAutomationService } from '../../commerce/commerce-automation.service';
import { CommerceRepository } from '../../database/prisma/commerce/commerce.repository';

@Injectable()
export class CommerceActivity {
  constructor(private repo: CommerceRepository, private automation: CommerceAutomationService) {}
  async due(cursor?: string) {
    const rows = await this.repo.activeSocialRules(cursor);
    return {
      next: rows.length === 100 ? rows[99].id : null,
      brands: Array.from(new Map(rows.map(row => [row.brandId + ':' + row.authorizedById, row])).values()),
    };
  }
  async process(org: string, brand: string, actor: string) {
    return this.automation.process(org, brand, actor);
  }
}

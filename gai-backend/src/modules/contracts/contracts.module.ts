import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ProjectsModule } from '../projects/projects.module';
import { FinanceSettingsModule } from '../finance-settings/finance-settings.module';
import { ContractController } from './contract.controller';
import { ContractOptionsController } from './contract-options';
import { ContractService } from './contract.service';
import {
  ProjectWithContractController,
  ProjectWithContractService,
} from './project-with-contract';
@Module({
  imports: [AuthModule, ProjectsModule, FinanceSettingsModule],
  controllers: [
    ContractController,
    ContractOptionsController,
    ProjectWithContractController,
  ],
  providers: [ContractService, ProjectWithContractService],
})
export class ContractsModule {}

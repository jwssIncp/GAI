import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CompaniesModule } from '../companies/companies.module';
import { ProjectsModule } from '../projects/projects.module';
import { FinanceSettingsModule } from '../finance-settings/finance-settings.module';
import { ContractController } from './contract.controller';
import { ContractOptionsController } from './contract-options';
import { ContractService } from './contract.service';
import {
  ProjectWithContractController,
  ProjectWithContractService,
} from './project-with-contract';
import {
  ProjectRegistrationEditController,
  ProjectRegistrationEditService,
} from './project-registration-edit';
@Module({
  imports: [AuthModule, ProjectsModule, FinanceSettingsModule, CompaniesModule],
  controllers: [
    ContractController,
    ContractOptionsController,
    ProjectWithContractController,
    ProjectRegistrationEditController,
  ],
  providers: [
    ContractService,
    ProjectWithContractService,
    ProjectRegistrationEditService,
  ],
})
export class ContractsModule {}

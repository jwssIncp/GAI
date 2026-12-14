import {
  Body,
  Controller,
  HttpCode,
  Injectable,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { OmitType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import type { Request } from 'express';
import { DataSource } from 'typeorm';
import {
  AuthenticatedUser,
  SessionAuthGuard,
} from '../auth/presentation/guards/session-auth.guard';
import { PermissionsGuard } from '../auth/presentation/guards/permissions.guard';
import { RequirePermissions } from '../auth/presentation/decorators/require-permissions.decorator';
import { CreateProjectDto } from '../projects/application/dto/create-project.dto';
import { CreateProjectUseCase } from '../projects/application/use-cases/create-project.use-case';
import type { ProjectActorContext } from '../projects/application/services/project-scope.service';
import { ContractDataDto } from './contract.dto';
import { ContractService } from './contract.service';

/**
 * Dados comerciais informados no cadastro do projeto. A empresa é a do projeto,
 * o número sugerido é o código do projeto e a vigência, sem valor próprio, segue as
 * datas previstas do projeto. O contrato nasce ativo quando está completo.
 */
export class ProjectContractDraftDto extends OmitType(ContractDataDto, [
  'number',
  'company_id',
  'currency',
  'status',
] as const) {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(100) number?: string;
  @IsOptional() @IsIn(['BRL', 'USD', 'EUR']) currency?: string;
}

export class CreateProjectWithContractDto {
  @ValidateNested() @Type(() => CreateProjectDto) project!: CreateProjectDto;
  @ValidateNested()
  @Type(() => ProjectContractDraftDto)
  contract!: ProjectContractDraftDto;
}

/** Cria o projeto e o contrato numa única transação: ou os dois, ou nenhum. */
@Injectable()
export class ProjectWithContractService {
  constructor(
    private readonly ds: DataSource,
    private readonly createProject: CreateProjectUseCase,
    private readonly contracts: ContractService,
  ) {}

  create(dto: CreateProjectWithContractDto, actor: ProjectActorContext) {
    return this.ds.transaction(async (m) => {
      const project = await this.createProject.execute(dto.project, actor, m);
      const { number, currency, ...data } = dto.contract;
      // Sem vigência própria, o contrato acompanha as datas previstas do projeto.
      const starts_on = data.starts_on || project.start_date || null;
      const ends_on = data.ends_on || project.end_date || null;
      // Nasce ativo quando já tem o que um contrato ativo exige; senão, rascunho.
      const complete = Boolean(
        data.contracted_on && starts_on && ends_on && data.original_value,
      );
      const contract = await this.contracts.create(
        project.id,
        {
          ...data,
          starts_on,
          ends_on,
          number: number?.trim() || project.code || `PRJ-${project.id}`,
          company_id: project.company_id!,
          currency: currency ?? 'BRL',
          status: complete ? 'active' : 'draft',
        },
        actor,
        m,
      );
      return { project, contract_id: contract.id };
    });
  }
}

@Controller('projects')
@UseGuards(SessionAuthGuard, PermissionsGuard)
export class ProjectWithContractController {
  constructor(private readonly service: ProjectWithContractService) {}

  @Post('with-contract')
  @HttpCode(201)
  @RequirePermissions(
    'projects:create',
    'projects:read',
    'contracts:read',
    'contracts:edit',
  )
  create(@Body() dto: CreateProjectWithContractDto, @Req() req: Request) {
    const user = (req as Request & { user: AuthenticatedUser }).user;
    return this.service.create(dto, user);
  }
}

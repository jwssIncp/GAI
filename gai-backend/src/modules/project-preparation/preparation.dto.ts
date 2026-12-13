import { IsCivilDate } from '../../common/validation/civil-date';
import { Type } from 'class-transformer';
import {
  Allow,
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  MinLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ANSWER_STATES,
  PREFILL_SOURCES,
  type PrefillSource,
  type AnswerState,
  PREPARATION_KINDS,
  type PreparationKind,
  type PreparationValue,
  QUESTION_TYPES,
  type QuestionCondition,
  type QuestionType,
  type Scalar,
} from './domain/preparation.types';

export class ConditionDto implements QuestionCondition {
  @ApiProperty() @IsString() @MaxLength(80) question_id!: string;
  @ApiProperty({ enum: ['equals', 'not_equals', 'in', 'answered', 'contains'] })
  @IsIn(['equals', 'not_equals', 'in', 'answered', 'contains'])
  operator!: QuestionCondition['operator'];
  @ApiPropertyOptional() @Allow() value?: Scalar | Scalar[];
}
export class QuestionDto {
  @ApiProperty() @Matches(/^[a-z][a-z0-9_-]{1,79}$/) id!: string;
  @ApiProperty() @IsString() @MaxLength(100) category!: string;
  @ApiProperty() @IsString() @MaxLength(500) label!: string;
  @ApiProperty({ enum: QUESTION_TYPES })
  @IsIn(QUESTION_TYPES)
  type!: QuestionType;
  @ApiProperty() @IsInt() @Min(0) @Max(10000) order!: number;
  @ApiProperty() @IsBoolean() required!: boolean;
  @ApiProperty() @IsBoolean() visible!: boolean;
  @ApiProperty() @IsBoolean() allow_not_applicable!: boolean;
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  options?: string[];
  @ApiPropertyOptional({ type: [ConditionDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => ConditionDto)
  enabled_when?: ConditionDto[];
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  quantity_question_id?: string;
  /** "inline": complemento exibido na linha da pergunta da qual depende (ex.: "QUAL SISTEMA?"). */
  @ApiPropertyOptional({ enum: ['row', 'inline'] })
  @IsOptional()
  @IsIn(['row', 'inline'])
  display?: 'row' | 'inline';
  @ApiPropertyOptional({ enum: PREFILL_SOURCES })
  @IsOptional()
  @IsIn(PREFILL_SOURCES)
  prefill?: PrefillSource;
}
export class TemplateContentDto {
  @ApiProperty() @IsString() @MaxLength(200) name!: string;
  @ApiProperty({ type: [QuestionDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(120)
  @ValidateNested({ each: true })
  @Type(() => QuestionDto)
  questions!: QuestionDto[];
  /**
   * E-mail ao cliente (tópicos, textos e pendências), validado por completo no servidor.
   * Ao editar o modelo sem enviar o campo, a versão nova mantém o e-mail da anterior; null remove.
   */
  @ApiPropertyOptional({ type: Object, nullable: true })
  @IsOptional()
  @IsObject()
  email?: Record<string, unknown> | null;
  /** Mensagem ao técnico (WhatsApp), no mesmo formato e com as mesmas regras do e-mail. */
  @ApiPropertyOptional({ type: Object, nullable: true })
  @IsOptional()
  @IsObject()
  guidance?: Record<string, unknown> | null;
  /** Mensagem do grupo de WhatsApp, no mesmo formato. */
  @ApiPropertyOptional({ type: Object, nullable: true })
  @IsOptional()
  @IsObject()
  group_message?: Record<string, unknown> | null;
}
export class CreateTemplateDto extends TemplateContentDto {
  @ApiProperty({ enum: PREPARATION_KINDS })
  @IsIn(PREPARATION_KINDS)
  kind!: PreparationKind;
}
export class UpdateTemplateDto extends TemplateContentDto {
  @ApiProperty() @IsInt() @Min(1) expected_version!: number;
}
export class RevisionDto {
  @ApiProperty() @IsInt() @Min(1) revision!: number;
}
/** Concluir, reabrir ou excluir (arquivar). Reabrir e excluir exigem motivo, registrado no histórico. */
export class TransitionDto extends RevisionDto {
  @ApiPropertyOptional({ minLength: 5, maxLength: 500 })
  @IsOptional()
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  reason?: string;
}
export class CreatePreparationDto {
  @ApiProperty() @IsInt() @Min(1) template_id!: number;
  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  template_version?: number;
  @ApiProperty() @IsString() @MaxLength(200) title!: string;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  responsible_user_id?: number | null;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsCivilDate()
  scheduled_date?: string | null;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsCivilDate()
  due_date?: string | null;
}
export class UpdatePreparationDto extends RevisionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  responsible_user_id?: number | null;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsCivilDate()
  scheduled_date?: string | null;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsCivilDate()
  due_date?: string | null;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  notes?: string | null;
}
export class AnswerDto {
  @ApiProperty() @IsString() @MaxLength(80) question_id!: string;
  @ApiProperty({ enum: ANSWER_STATES })
  @IsIn(ANSWER_STATES)
  state!: AnswerState;
  @ApiProperty({
    nullable: true,
    description:
      'Typed value defined by the immutable question snapshot; pending and not_applicable require null',
  })
  @Allow()
  value!: PreparationValue;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  notes?: string | null;
  /** Marca/desmarca o item como realizado. Omitido: mantém o valor atual. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  realized?: boolean;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  responsible_user_id?: number | null;
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsCivilDate()
  due_date?: string | null;
}
export class SaveAnswersDto extends RevisionDto {
  @ApiProperty({ type: [AnswerDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(120)
  @ValidateNested({ each: true })
  @Type(() => AnswerDto)
  answers!: AnswerDto[];
}
export class HistoryQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  before_id?: number;
}
/** Versão editada do e-mail ao cliente (texto simples; a formatação é aplicada na tela). */
export class SaveEmailDto {
  @ApiProperty({
    description: 'Versão do e-mail editado lida (0 quando não há edição)',
  })
  @IsInt()
  @Min(0)
  email_version!: number;
  @ApiProperty({
    description: 'Revisão das respostas em que o texto gerado se baseou',
  })
  @IsInt()
  @Min(1)
  source_revision!: number;
  @ApiProperty({ maxLength: 15000 })
  @IsString()
  @MinLength(1)
  @MaxLength(15000)
  text!: string;
}
export class RestoreEmailDto {
  @ApiProperty() @IsInt() @Min(1) email_version!: number;
}
/** Edição de uma mensagem de WhatsApp do kick-off (técnico ou grupo). */
export class SaveMessageDto {
  @ApiProperty({
    description: 'Versão da mensagem editada lida (0 quando não há edição)',
  })
  @IsInt()
  @Min(0)
  version!: number;
  @ApiProperty({
    description: 'Revisão das respostas em que o texto gerado se baseou',
  })
  @IsInt()
  @Min(1)
  source_revision!: number;
  @ApiProperty({ maxLength: 15000 })
  @IsString()
  @MinLength(1)
  @MaxLength(15000)
  text!: string;
}
export class RestoreMessageDto {
  @ApiProperty() @IsInt() @Min(1) version!: number;
}
/** Lista geral de kick-offs da organização (entrada da aba Kick-off). */
export class ListOrganizationPreparationsQueryDto {
  @ApiPropertyOptional({ enum: PREPARATION_KINDS, default: 'kickoff' })
  @IsOptional()
  @IsIn(PREPARATION_KINDS)
  kind: PreparationKind = 'kickoff';
  @ApiPropertyOptional({
    description: 'Cliente ou projeto (sem diferenciar acentos e maiúsculas)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;
  @ApiPropertyOptional({ enum: ['open', 'approved'] })
  @IsOptional()
  @IsIn(['open', 'approved'])
  status?: 'open' | 'approved';
  @ApiPropertyOptional({ description: 'Só para administradores da plataforma' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  organization_id?: number;
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;
  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  page_size = 20;
}
export class CommunicationQueryDto {
  @ApiPropertyOptional({ enum: ['email', 'guidance'], default: 'email' })
  @IsOptional()
  @IsIn(['email', 'guidance'])
  channel: 'email' | 'guidance' = 'email';
}
/** Nome de um item editado na tela do kick-off: publica nova versão do modelo. */
export class RenameQuestionDto {
  @ApiProperty({
    description: 'Versão atual do modelo lida antes da edição (concorrência)',
  })
  @IsInt()
  @Min(1)
  template_version!: number;
  @ApiProperty({ maxLength: 500 })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  label!: string;
}

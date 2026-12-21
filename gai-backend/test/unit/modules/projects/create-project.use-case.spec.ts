import { PinoLogger } from 'nestjs-pino';
import { CreateProjectUseCase } from '../../../../src/modules/projects/application/use-cases/create-project.use-case';
import { ProjectScopeService } from '../../../../src/modules/projects/application/services/project-scope.service';
import { Project } from '../../../../src/modules/projects/domain/entities/project';
import { ProjectCodeCollisionError } from '../../../../src/modules/projects/domain/errors/project-code-collision.error';

describe('CreateProjectUseCase: código gerado pelo sistema', () => {
  const actor = { id: 2, organizationId: 1, systemRoles: [] };
  const dto = { company_id: 3, name: 'Projeto novo' };

  const build = (saveWithAudit: jest.Mock) => {
    const logger = {
      setContext: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
    } as unknown as PinoLogger;
    const useCase = new CreateProjectUseCase(
      { saveWithAudit } as never,
      {
        findById: jest.fn().mockResolvedValue({ isActive: () => true }),
      } as never,
      { assertCompanyCanReceiveProject: jest.fn() } as never,
      new ProjectScopeService(),
      { validateUsers: jest.fn().mockResolvedValue(undefined) } as never,
      logger,
      {} as never,
      {} as never,
    );
    return useCase;
  };

  const codeOf = (call: unknown[]) => (call[0] as Project).code;

  it('gera outro código e tenta de novo quando o código já existe', async () => {
    const saveWithAudit = jest
      .fn()
      .mockRejectedValueOnce(new ProjectCodeCollisionError())
      .mockImplementation((project: Project) =>
        Promise.resolve(new Project({ ...project.toProps(), id: 10 })),
      );

    const result = await build(saveWithAudit).execute(dto, actor);

    expect(saveWithAudit).toHaveBeenCalledTimes(2);
    const [first, second] = saveWithAudit.mock.calls.map(codeOf);
    expect(first).toMatch(/^PRJ-[A-F0-9]{12}$/);
    expect(second).toMatch(/^PRJ-[A-F0-9]{12}$/);
    expect(second).not.toBe(first);
    expect(result.code).toBe(second);
  });

  it('desiste após 3 colisões com uma mensagem que não pede o código ao usuário', async () => {
    const saveWithAudit = jest
      .fn()
      .mockRejectedValue(new ProjectCodeCollisionError());

    await expect(
      build(saveWithAudit).execute(dto, actor),
    ).rejects.toMatchObject({
      response: {
        code: 'PROJECT_CODE_GENERATION_FAILED',
        message: 'Não foi possível gerar o código do projeto. Tente novamente.',
      },
    });
    expect(saveWithAudit).toHaveBeenCalledTimes(3);
  });

  it('não tenta de novo em outros erros', async () => {
    const saveWithAudit = jest.fn().mockRejectedValue(new Error('falhou'));

    await expect(build(saveWithAudit).execute(dto, actor)).rejects.toThrow(
      'falhou',
    );
    expect(saveWithAudit).toHaveBeenCalledTimes(1);
  });
});

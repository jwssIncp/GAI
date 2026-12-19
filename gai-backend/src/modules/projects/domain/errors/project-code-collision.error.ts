/**
 * O código gerado para o projeto já existe na organização. Quem cria o projeto
 * gera outro código e tenta de novo; o usuário nunca informa o código.
 */
export class ProjectCodeCollisionError extends Error {
  readonly code = 'PROJECT_CODE_COLLISION';

  constructor() {
    super('O código gerado para o projeto já existe na organização.');
    this.name = ProjectCodeCollisionError.name;
  }
}

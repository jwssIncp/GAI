import type { EmailCondition, EmailLine, EmailTemplate, Scalar } from './preparationTypes';
import { ORGANIZATION_OPTION } from './preparationTypes';

// Mensagem ao técnico do sistema anterior (14 tópicos + 16 orientações), como texto do modelo
// da organização, revisável e versionado. Correções aplicadas:
// - período de campo pelo PRAZO CAMPO (o anterior lia um campo antigo e saía vazio);
// - "Equipe" sem resposta de outra pergunta (o anterior mostrava a do reporte semanal);
// - diárias e dias de pagamento pelos Parâmetros financeiros (eram valores fixos no texto);
// - "Investor" vira o nome da organização dona do projeto.

const eq = (question_id: string, value: Scalar): EmailCondition => ({ question_id, operator: 'equals', value });
const ne = (question_id: string, value: Scalar): EmailCondition => ({ question_id, operator: 'not_equals', value });
const missing = (question_id: string): EmailCondition => ({ question_id, operator: 'not_answered' });
const line = (text: string, ...when: EmailCondition[]): EmailLine => (when.length ? { text, when } : { text });

/** Contato: FOCAL CAMPO e, sem ele, FOCAL PROJETO (como no sistema anterior). */
const contact = (id: string) => [
  line(`{q:${id}.name} - {q:${id}.phone}`),
  line(`{q:${id}.name}`),
  line(`{q:${id}.phone}`),
];

export function kickoffGuidance(): EmailTemplate {
  return {
    subject: 'Mensagem ao técnico — {client}',
    compact: true,
    header: [{ lines: [line('03- TÉCNICO: (WHATSAPP INDIVIDUAL) – (À DEFINIR)')] }],
    topics: [
      { title: 'Empresa', inline: true, empty: '—', lines: [line('{client}')] },
      { title: 'Quantidade de itens', inline: true, empty: '—', lines: [line('{q:item-count}')] },
      { title: 'Equipe', inline: true, empty: 'a definir', lines: [] },
      { title: 'Endereços', empty: ' • —', lines: [line('{addresses:unit-allocation}')] },
      {
        title: 'Etiquetas',
        lines: [
          line('* Retirar placa antiga.', eq('remove-labels', 'SIM')),
          line('* Não retirar placa antiga.', eq('remove-labels', 'NÃO')),
          line('* Fornecidas pelo cliente.', eq('label-supplier', 'CLIENTE')),
          line('* Fornecidas pela {organization}.', eq('label-supplier', ORGANIZATION_OPTION)),
          line('* {q:label-quantity} sequenciais autoadesivas.', ne('label-supplier', 'N/A')),
          line('* xx sequenciais autoadesivas.', ne('label-supplier', 'N/A'), missing('label-quantity')),
          line('* Possuem etiquetas afixadas.', ne('old-label-models', 0)),
          line('* Não possuem etiquetas afixadas.', eq('old-label-models', 0)),
          line('* Não possuem etiquetas afixadas.', missing('old-label-models')),
          line('* Colar em todos os ativos com cola de junta de motor.'),
          line('* Foto item e da placa e nº série.'),
        ],
      },
      {
        title: 'Contrato',
        lines: [
          line('* Campo: '),
          line('- {q:field-period.start} a {q:field-period.end}'),
          line('- — a —', missing('field-period')),
          line('* Ida: à definir'),
          line('* Volta: à definir'),
          line(
            '* Ao final da etapa de campo serão utilizados os dias remanescentes do contrato para tarefas de escritório ou novos projetos caso apareçam oportunidades.',
          ),
        ],
      },
      { title: 'Pagamento', inline: true, empty: 'a definir', lines: [line('{payment:field-period}')] },
      {
        title: 'Valor',
        inline: true,
        lines: [
          line('R$ {daily_rate}'),
          line(
            '* Diárias adicionais acordadas entre ambas as partes, serão pagas na mesma proporção Valor Contrato/Dia útil trabalhado adicional.',
          ),
          line(
            ' * O valor acordado não se alterará no decorrer do projeto em função das dificuldades e peculiaridades de cada um. os riscos devem ser mensurados antes do aceite do projeto.',
          ),
        ],
      },
      {
        title: 'Horário',
        inline: true,
        lines: [
          line('{q:field-hours}. 8:30 as 18h. (1 Hora de almoço + 30 minutos de Lanche)', eq('field-hours', 'COMERCIAL')),
          line('{q:field-hours} - {q:field-hours-detail}', eq('field-hours', 'ESPECIAL')),
          line('{q:field-hours}', eq('field-hours', 'ESPECIAL'), missing('field-hours-detail')),
          line('—', missing('field-hours')),
          line(
            ' * Horário pode alterar em comum acordo com o cliente, considerando a disponibilidade e melhor horário para produtividade na realização do inventário.',
          ),
        ],
      },
      {
        title: 'Alimentação, transporte, hospedagem',
        inline: true,
        lines: [
          line('Sob responsabilidade do cliente.', eq('travel-guidance', 'CLIENTE')),
          line(
            'Sob responsabilidade da {organization}. Será encaminhada em breve a política de despesas.',
            ne('travel-guidance', 'CLIENTE'),
          ),
          line(
            'Sob responsabilidade da {organization}. Será encaminhada em breve a política de despesas.',
            missing('travel-guidance'),
          ),
        ],
      },
      {
        lines: [
          line(
            'Faltas ou ausências de qualquer natureza, quando residirem no local de trabalho não serão remuneradas.',
          ),
        ],
      },
      { lines: [line('As vagas serão preenchidas conforme disponibilidade dos técnicos.')] },
      { title: 'Coordenador', inline: true, lines: [line('À definir')] },
      {
        title: 'Contato',
        inline: true,
        first: true,
        lines: [...contact('field-contact'), ...contact('project-contact'), line('À definir')],
      },
    ],
    footer: [],
    pending_title: 'ORIENTAÇÕES BÁSICAS',
    pendings: [
      line('Projetos com placa antiga, procurar a placa assim como número de série para viabilizar a conciliação.'),
      line(
        'Não utilizar celular próprio. A {organization} não se responsabilizará em caso de danos sem o uso autorizado pela {organization}.',
      ),
      line('Fotos da tela devem ser enviados diariamente assim que sair da Unidade.'),
      line(
        'Atenção com os prazos do projeto.\nA proporção itens dia está mais do que suficiente para não onerar o projeto com horas extras e sábados prejudicando a imagem da equipe.\nDevemos estabelecer estratégias de otimização do tempo para atendimento ao prazo estabelecido.',
      ),
      line(
        'Evite ligações desnecessárias ao escritório para pedidos de natureza extra ao projeto ou assuntos que não sejam inerentes a execução do inventário.',
      ),
      line('Atenção com: Uniforme, Crachá, Tablet, Etiqueta Verde)'),
      line('Em hipótese alguma deve-se utilizar recursos próprios para despesas do projeto salvo com autorização da {organization}.'),
      line(
        'Atenção com horário acordado com o cliente. As despesas são sob responsabilidade do cliente e por isso ficam extremamente insatisfeitos quando ocorrem atrasos que trazem prejuízos ao orçamento.',
      ),
      line(
        'Não serão aceitas Notas Fiscais que possam criar desconfiança por parte do cliente, ficando sob responsabilidade dos técnicos o eventual não reembolso do cliente por descumprimento das regras. Ex. NF com valor fechado, bebidas alcóolicas etc.',
      ),
      line('Não pedir brindes, presentes, cortesias ou produtos de qualquer natureza para o cliente.'),
      line(
        'Faltas ou ausências de qualquer natureza (inclusive com apresentação de atestados), quando residirem no local de trabalho não serão remuneradas.',
      ),
      line(
        'Caso haja cancelamento do projeto ou mesmo dias avulsos por parte do cliente por qualquer motivo, o presente contrato será imediatamente suspenso e não remunerado.',
      ),
      line(
        'No caso de o técnico cancelar a ida ao projeto, e a {organization} tiver realizado gastos com passagens aéreas, transporte ou hospedagem antecipadamente sob aprovação prévia do técnico contratado, os valores deverão ser reembolsados à {organization} integralmente para cobrir os prejuízos.',
      ),
      line(
        'Em casos excepcionais em que for necessário trabalhos sábados, domingo ou feriado, será pago o valor de R$ {weekend_rate} pela diária, independente do cargo ou função desempenhada.',
      ),
      line(
        'Diárias adicionais necessárias em dias úteis após o previsto nesse contrato, serão calculadas com base na mesma proporção do valor do contrato dividido pelos dias úteis previstos inicialmente.',
      ),
      line('Sempre permitir acesso ao armazenamento ao instalar o app.'),
    ],
  };
}

import type { EmailCondition, EmailLine, EmailTemplate, Scalar } from './preparationTypes';
import { ORGANIZATION_OPTION } from './preparationTypes';

// Mensagem do grupo de WhatsApp do projeto, do sistema anterior (descrição do grupo e primeira
// mensagem, com os padrões de fotos e de digitação), como texto do modelo da organização.
// Os dados vêm do kick-off do projeto. Correções aplicadas: período pelo PRAZO CAMPO (o anterior
// lia um campo antigo e saía "XX/XX a XX/XX"); "Equipe" sem a resposta do reporte semanal;
// kick-off do projeto pelo ID, nunca pelo nome; "Investor" vira o nome da organização.

const eq = (question_id: string, value: Scalar): EmailCondition => ({ question_id, operator: 'equals', value });
const ne = (question_id: string, value: Scalar): EmailCondition => ({ question_id, operator: 'not_equals', value });
const missing = (question_id: string): EmailCondition => ({ question_id, operator: 'not_answered' });
const line = (text: string, ...when: EmailCondition[]): EmailLine => (when.length ? { text, when } : { text });

const labels = ne('label-supplier', 'N/A');
const oldLabels = ne('old-label-models', 0);

/** Despesas: "Reembolso" quando o cliente paga, o nome da organização quando é ela. */
const expenses = ['Hospedagem', 'Alimentação', 'Transporte', 'Translado'].flatMap((item) => [
  line(`* ${item}: Reembolso`, eq('travel-guidance', 'CLIENTE')),
  line(`* ${item}: {organization}`, eq('travel-guidance', ORGANIZATION_OPTION)),
  line(`* ${item}:`, eq('travel-guidance', 'N/A')),
  line(`* ${item}:`, missing('travel-guidance')),
]);

export function kickoffGroupMessage(): EmailTemplate {
  return {
    subject: 'Grupo do projeto — {client}',
    compact: true,
    header: [{ lines: [line('*DESCRIÇÃO DO GRUPO*')] }],
    topics: [
      { title: 'Empresa', inline: true, lines: [line('{client}')] },
      { title: 'Endereços', empty: '—', lines: [line('{addresses:unit-allocation}')] },
      {
        title: 'Período',
        inline: true,
        first: true,
        lines: [
          line('{q:field-period.start} a {q:field-period.end}'),
          line('{q:field-period.start}'),
          line('{q:field-period.end}'),
          line('XX/XX a XX/XX'),
        ],
      },
      { lines: [line('Despesas – '), ...expenses] },
      { title: 'Quantidade de itens', inline: true, empty: 'XX', lines: [line('{q:item-count}')] },
      { title: 'Equipe', lines: [line('* XX (Coordenador)'), line('* XX')] },
      { lines: [line('Sequência recebida:')] },
      { lines: [line('Sequência devolvida.')] },
    ],
    footer: [
      {
        lines: [
          line(
            '\n\n*PRIMEIRA MENSAGEM DO GRUPO*\n\nINFORMAÇÕES IMPORTANTES:\n01- FOTO INDIVIDUAL, MESMO QUANDO FOR O MESMO ITEM\n02- Etiquetas: ',
          ),
        ],
      },
      {
        lines: [
          line('* Não serão afixadas etiquetas.', eq('label-supplier', 'N/A')),
          line('* Fornecimento a definir.', missing('label-supplier')),
          line('* Fornecidas pelo cliente.', eq('label-supplier', 'CLIENTE')),
          line('* Fornecidas pela {organization}.', eq('label-supplier', ORGANIZATION_OPTION)),
          line('* Autoadesivas', labels),
          line('* Quantidade: {q:label-quantity} ({q:label-sequence}).', labels),
          line('* Quantidade: {q:label-quantity}.', labels, missing('label-sequence')),
          line('* Quantidade: XX.', labels, missing('label-quantity')),
          line('* Possuem etiquetas antigas.\n* Colar em itens sem etiquetas.', labels, oldLabels),
          line('* Anotar e retirar antigas.', labels, oldLabels, eq('remove-labels', 'SIM')),
          line('* Anotar e não retirar antigas.', labels, oldLabels, ne('remove-labels', 'SIM')),
          line('* Anotar e não retirar antigas.', labels, oldLabels, missing('remove-labels')),
          line('* Não possuem etiquetas antigas.', labels, eq('old-label-models', 0)),
          line('* Não possuem etiquetas antigas.', labels, missing('old-label-models')),
          line('* Usar cola de junta de motor', labels),
        ],
      },
      {
        lines: [
          line(
            '03- Revisão final obrigatória.\n04- Print da tela ao final do dia, mesmo que não sincronizados os itens. Quando sincronizar, verificar se todos os bens estão verdes.',
          ),
        ],
      },
      {
        first: true,
        lines: [
          line('05- Focal: {q:project-contact.name} - {q:project-contact.phone}'),
          line('05- Focal: {q:project-contact.name}'),
          line('05- Focal: {q:project-contact.phone}'),
          line('05- Focal: '),
        ],
      },
      {
        lines: [
          line(
            '06- Coordenador: \n\n⚠ MUITA ATENÇÃO ⚠:\n\n01- PADRÃO DAS FOTOS:\n*Foto 01: Item / Foto 02: Placa Sequencia Nova / Foto 03: Nº Série.\n02- PADRÃO DA DIGITAÇÃO DA PLACA NO APP:\nPlaca antiga: Placa que já está colada nos ativos com sequencia anterior.\nPlaca nova: Placa que vamos colar nos bens com a sequencia nova.\nPlaca virtual = Placa Nova “0”',
          ),
          line(
            '03- PADRÃO DA DIGITAÇÃO DA LOCALIZAÇÃO NO APP: “PREDIO (ADM OU FABRICA) - X ANDAR - LOCALIZAÇÃO (CASO SEJA UMA LINHA DE PRODUÇÃO, INSERIR O NOME DA MÁQUINAS. EX.: FÁBRICA – 1 ANDAR – EXTRUSORA 01)\n04- PADRÃO DA DIGITAÇÃO DA UNIDADE NO APP: - Verificar o que é cada endereço com o cliente e padronizar.',
          ),
          line(
            '\n05- PADRÃO DA DIGITAÇÃO DA DESCRIÇÃO NO APP:\n\n* AR CONDICIONADO SPLIT \n* AR CONDICIONADO JANELA \n* AR CONDICIONADO CASSETE \n* AR CONDICIONADO PISO TETO  \n\n* ARMARIO + BAIXO / ALTO + MDF/ACO + X PORTAS\n* ARMARIO VESTIARIO X PORTAS  \n\n* CADEIRA + GIRATORIA / FIXA + COM/SEM BRACO + COURVIN\n\n* ESTRUTURA METALICA + X COLUNAS + X ANDARES\n\n* DESKTOP\n\n* ESCADA (PLATAFORMA) 8 DEGRAUS ACO/MDF  \n\n* ESTACAO DE TRABALHO 4 LUGARES MDF \n* ESTACAO DE TRABALHO EM L 1 LUGAR MDF ESTRUTURA METALICA  ',
          ),
          line(
            '\n* ESTANTE + MDF/ACO + X PRATELEIRAS\n\n* GAVETEIRO + VOLANTE/FIXO + MDF/ACO + X GAVETAS \n\n* MESA DE REUNIAO REDONDA 9 LUGARES MDF \n* MESA DE JANTAR RETANGULAR 3 LUGARES MDF ESTEUTURA METALICA \n* MESA DE CANTO REDONDA MDF ESTRUTURA METALICA TAMPO VIDRO \n* MESA DE CENTRO ACO\n\n* MONITOR DE VIDEO\n\n* POLTRONA + X LUGARES + COURVIN + ESTRUTURA METALICA + COMPLEMENTO',
          ),
          line(
            '\n\nOBS.: \n01- ARMARIO - FECHADO \n01- ESTANTE - ABERTO \n\n02- MESA: QUANDO É DE SENTAR SEM FINALIDADE ESPECÍFICA \n02- ESTACAO DE TRABALHO: QUANDO É UMA MESA PARA ESCRITORIO, OU TRABALHO \n02- BANCADA: QUANDO NÃO É PARA SENTAR.',
          ),
        ],
      },
    ],
    pending_title: '—',
    pendings: [],
  };
}

# Cadastro e edição de projetos: Netlify × GAI

Data: 19/12/2026. Só análise; nada implementado.

**Fontes**
- Netlify: deploy `deploy-6b1c70120e8346b6c0f104d7.zip`, arquivo `paineis/painel_projetos_inventario_ativos.html`. O modal "Novo/Editar projeto" está nas linhas 1218-1410, a lógica em 3420-3700 e a forma de pagamento em 6858-6905. As regras usadas pelo Fluxo de Caixa estão em `paineis/fluxo_caixa.html`.
- GAI: branch `feat/visual-netlify` (até `645dd690`), módulos `projects` e `contracts` do backend, e `features/projects` do frontend.
- Complementa `cadastro-projeto-simplificado-2026-12-14.md`, cujas decisões 1 a 3 já foram implementadas (tela única, janela lateral, dados comerciais na criação). As decisões já tomadas lá não são reabertas aqui.

---

## 1. Campos do Netlify (modal "Novo projeto" / "Editar projeto")

Os dados ficam num único objeto JSON por projeto, gravado no `localStorage` e no armazenamento compartilhado (`projetos-inventario-v1`). Não há banco, chave estrangeira nem permissão por campo. Criação e edição usam o mesmo modal; na edição aparece também o botão **Excluir projeto** (exclusão física, com `confirm()`).

| # | Label | Chave | Tipo / controle | Obrig. | Comportamento |
|---|---|---|---|---|---|
| 1 | Nome do projeto | `projeto` | texto | **sim** | Sem unicidade. Após salvar, `padronizarHomonimos()` **renomeia** projetos com o mesmo nome para `NOME AAAA_N` e move lançamentos de outras abas |
| 2 | Empresa | `empresa` | texto + sugestões | não | Salvo em MAIÚSCULAS; só serve para agrupar |
| 3 | Ano | `ano` | número 2010-2100 | **sim** | Padrão: ano atual. Duplica o ano da data do contrato |
| 4 | Segmento | `segmento` | texto + sugestões | **sim** | Salvo em MAIÚSCULAS ("SAUDE" e "SAÚDE" viram dois) |
| 5 | UF | `uf` | texto, 2 caracteres | não | Sem lista de UFs |
| 6 | Tipo | `tipo` | Privado / Público | não | Padrão Privado. Natureza do **cliente**, não do serviço |
| 7 | Origem | `origem` | Em branco, Recorrente, Inbound, Outbound Novo, Diretoria | não | Define a % da comissão comercial no Fluxo de Caixa (4/6/8/4%) |
| 8 | Comissão parceiro | `comissaoParceiro` | Em branco / Sim / Não | não | "Sim" abre o nome do parceiro (obrigatório), a empresa e o %. Ao salvar, grava em `comissoes_v1` com previsão = contrato + 3 meses |
| 9 | Local da vistoria | `localVistoria` | texto "Cidade/UF" | não | |
| 10 | Data do contrato | `dataContrato` | data | não | |
| 11 | Valor do contrato | `valorContrato` | moeda R$ com máscara | **sim** | Aceita zero |
| 12 | Início do inventário | `dataInventarioInicio` | data | não | Período **real** de campo; gera "Dias em campo". Sem validação início ≤ fim |
| 13 | Fim do inventário | `dataInventarioFim` | data | não | |
| 14 | Data de conclusão | `conclusao` | data | não | **Define o status**: vazio = Em aberto, preenchido = Concluído |
| 15 | Motivo (se em aberto) | `motivoAberto` | Planejamento campo, Campo, Conciliação/Avaliação, Cliente/Saneamento, Laudo minuta, Laudo final | não | Também editável na lista |
| 16 | Qtde de itens no contrato | `qtdeItensContrato` | número | não | |
| 17 | Custo por placa | `custoPorPlaca` | calculado, só leitura | — | Valor ÷ itens, **gravado** no registro |
| 18 | Despesas por conta de | `despesasCliente` | Cliente / Investor | não | "Investor" ativa o "Orçado Despesas" (20% do valor) |
| 19 | Plaqueta por conta de | `plaquetaPor` | Investor / Cliente | não | |
| 20 | Forma de pagamento | `formaPgtoParcelas`, `formaPgtoPcts[]` | parcelas 1-24 e % por parcela | não | Sugestão automática: 100 / 50-50 / 50-30-20 / 50% e o resto dividido. Mostra a soma em vermelho se ≠ 100%, mas **salva mesmo assim** |
| 21 | Serviços e conformidade | `vistoria`, `inventario`, `conciliacao`, `cpc27`, `cpc46`, `cpc01` | checkboxes | não | |
| 22 | Cliente recorrente | `recorrente` | checkbox | não | Independe da Origem "Recorrente" |
| 23 | Endereços | `enderecos[]` | lista unidade / endereço / qtde de itens | não | Texto livre por linha, dentro do projeto |
| 24 | Responsável pelo lançamento | `autor` | texto | não | Nome digitado |
| 25 | Aditivo de 30 dias: valor adicional | `valorAdicional` | moeda | não | Soma ao valor do contrato nos indicadores |
| 26 | Aditivo: data do lançamento | `dataAdicional` | data | não | |
| 27 | Aditivo: parcelas | `parcelasAdicional` | número 1-24 | não | 1ª parcela 30 dias após a data |
| — | (oculto) | `id`, `cadastradoEm` | gerados | — | `cadastradoEm` é a base das parcelas quando não há data do contrato |

**Comportamentos implícitos do Netlify**
- A 1ª parcela do contrato vence 30 dias depois da data do contrato. Para projetos cadastrados até 01/10/2026 vence na própria data; sem data do contrato, 30 dias após o cadastro.
- Edição na própria célula da lista. Campos de gestão que **não estão no modal**: `valorJusto`, `qtdeItensLocalizados`, `qtdeMesesOrcado`, `despesasNaoReemb`, `orcInvManual`, `orcDespManual`, `motivoAberto`.

---

## 2. Onde ficam esses dados no GAI

Padrões do GAI que balizam este relatório:
- colunas em inglês e snake_case, FK com sufixo `_id`, enums em minúsculas gravados como `VARCHAR`;
- `organization_id` em toda tabela, `created_by_id`/`updated_by_id`, soft delete, auditoria por campo;
- concorrência por `expected_updated_at`;
- datas civis `DATE`;
- dados comerciais versionados no contrato (`project_contracts.data` JSON + `project_contract_versions`);
- tipos portáveis entre SQLite (testes) e MySQL (produção).

**`projects`**: `name`, `company_id` (FK obrigatória na API), `code` (gerado `PRJ-` + 12 hex, único por organização), `project_type` (inventory, valuation, inventory_valuation, reconciliation, regularization, other), `responsible_user_id`, `planning_responsible_user_id`, `description`, `planning_notes`, `start_date`/`end_date` (previstos; término ≥ início), `status` (draft → active → paused/finished/cancelled → archived), `finished_at` (pela transição `finish`) e `settings`/`metadata` (JSON, só API).

**`project_contracts.data`**: `number`, `contracted_on`, `starts_on`/`ends_on`, `original_value` (decimal em string) e `currency`; `segment`, `commercial_origin_code` (lista dos parâmetros financeiros), `recurring`, `expenses_paid_by` e `tags_paid_by` (client/company), `payment_plan` (`equal` | `percentages`, 1-60 parcelas, % somando 100 obrigatoriamente), `services[]`, `estimated_assets`, `scope`, `commercial_terms` e `status`. Valores derivados: `current_value`, `current_ends_on`, `company_state`. Aditivos ficam em `project_contract_amendments` (valor, prazo, escopo).

**Outras tabelas**
- `companies` (cadastro completo com UF e endereço);
- `company_units` e `project_units` (vínculo do projeto com unidades da empresa, no Resumo);
- `commissions` (parceiro, %, previsão e pagamento);
- `project_audit_logs`.

---

## 3. Comparação

### 3.1 Equivalentes (existem nos dois)

| Netlify | GAI | Diferenças |
|---|---|---|
| Nome do projeto* | `projects.name`* | GAI: 2-255 caracteres, trim, sem renomeação automática; a unicidade fica no `code` |
| Empresa (texto) | `projects.company_id`* → `companies` | GAI: FK obrigatória a empresa **ativa**, fixa após a criação, com atalho "+ Nova empresa". Melhor que o Netlify |
| Origem | `data.commercial_origin_code` | GAI: lista parametrizável (finance-settings) com os mesmos 4 valores padrão. Equivalente |
| Data do contrato | `data.contracted_on` | Equivalente |
| Valor do contrato* | `data.original_value` | GAI: **opcional** na criação; obrigatório só para o contrato nascer `active`. Moeda BRL/USD/EUR |
| Segmento* | `data.segment` | GAI: **opcional**, texto livre até 120, **sem sugestões** |
| Qtde de itens no contrato | `data.estimated_assets` | Equivalente |
| Custo por placa | dica "Valor por item" | GAI calcula na tela e **não grava**. Correto |
| Despesas por conta de | `data.expenses_paid_by` | "Investor" no Netlify é "Empresa (não reembolsável)" no GAI |
| Plaqueta por conta de | `data.tags_paid_by` | Idem |
| Forma de pagamento | `data.payment_plan` | GAI: modo iguais/percentuais, até 60 parcelas, soma 100% **obrigatória**. Sem sugestão 50/30/20 |
| Serviços e conformidade | `data.services[]` | Mesmos 6 itens |
| Cliente recorrente | `data.recurring` | Equivalente. Nos dois sistemas fica independente da origem "Recorrente" |
| Aditivo (valor, data, parcelas) | `project_contract_amendments` | GAI: aditivo versionado com tipo, motivo e valor vigente, na aba Contratos e não no cadastro. Melhor que o Netlify |
| Comissão parceiro | `commissions` | GAI: módulo próprio, **não ligado ao cadastro** |
| Data de conclusão | `projects.finished_at` | GAI: gravado pela ação "Finalizar", que bloqueia com operações abertas. Não é campo digitado |
| Início/fim do inventário | **parcial**: `start_date`/`end_date` | **Semântica diferente**: no Netlify é o período *real* de campo; no GAI são datas *previstas* do projeto, que também viram a vigência do contrato na criação (ver 3.4) |
| Responsável pelo lançamento | `created_by_id` + auditoria | GAI: automático, pelo usuário logado |
| Endereços | `company_units` + `project_units` | GAI: unidades cadastradas na empresa e vinculadas no Resumo, sem qtde de itens por unidade |
| UF | `data.company_state` (derivado) / `companies.state` | GAI: vem da empresa, não é digitado |
| Ano | derivado de `contracted_on` | Filtros do Painel usam `contract_year` |
| Excluir projeto | Cancelar / Arquivar (soft delete) | GAI não tem exclusão física. Correto |

### 3.2 No Netlify e ausentes no GAI

| Campo | Avaliação |
|---|---|
| **Tipo Privado/Público** | Ausente. Pior: o filtro "Tipo" do Painel Geral (`PainelFilterBar.tsx:365`), que imita o filtro do Netlify, usa `project_type`, que é outro conceito. **Recomendado** (R4) |
| Local da vistoria | Coberto pelas unidades vinculadas; não precisa de campo |
| Motivo (se em aberto) | Já decidido não trazer (doc de 14/12, decisão 4): a situação vem das etapas |
| Qtde de itens por endereço | Sem equivalente em `project_units`. Baixo valor; a estimativa fica no contrato |
| Comissão de parceiro no cadastro | Ausente no fluxo de criação. **Recomendado em forma leve** (R6) |
| Sugestão de percentuais 50/30/20 | Ausente. Não trazer (R8 descartada) |
| Ano / UF digitados | Não trazer (derivados) |

### 3.3 No GAI e ausentes no Netlify

`code`, `project_type` (natureza do serviço), responsável pelo projeto, responsável pelo planejamento, observações de planejamento, descrição, ciclo de vida completo com permissões por ação, número e moeda do contrato, vigência do contrato, escopo e condições comerciais, versões e aditivos do contrato, unidades estruturadas, auditoria por campo, controle de concorrência, multi-organização. Todos se mantêm.

### 3.4 Diferenças de comportamento que merecem atenção

1. **Edição comercial.** No Netlify tudo se edita no mesmo modal. No GAI a edição do projeto mostra só o link "Abrir contratos do projeto". Isso é correto (o contrato tem versão e motivo), mas o usuário perde a visão do contrato. O doc de 14/12 previa "o resumo do contrato com o link"; foi implementado só o link (R1).
2. **Segmento sem sugestões.** No Netlify ele é a principal dimensão de agrupamento, e o Painel do GAI já filtra por ele. Texto livre sem sugestões fragmenta os valores ("Saúde", "SAUDE", "saúde") e estraga filtros e indicadores (R2).
3. **Datas previstas viram vigência do contrato.** Em `project-with-contract.ts`, `starts_on`/`ends_on` herdam `start_date`/`end_date`, que são previsões de execução do projeto. Na prática, vigência contratual e período de campo raramente coincidem (R5).
4. **Obrigatoriedade.** No Netlify, Segmento e Valor são obrigatórios. No GAI os dois são opcionais: o projeto nasce rascunho e o contrato vira `active` só com data, vigência e valor. **Manter assim**: o rascunho existe para isso. O que falta é deixar claro, no Resumo, o que impede o contrato de ficar ativo (coberto por R1).
5. **Recorrente × Origem "Recorrente".** São campos independentes nos dois sistemas e podem se contradizer (R7).

### 3.5 Problemas encontrados no próprio GAI

| # | Problema | Onde |
|---|---|---|
| a | A colisão do código gerado devolve "Informe um código único", mas o usuário não informa mais o código, e não há nova tentativa | `typeorm-project.repository.ts:699-715`, `create-project.use-case.ts:86` |
| b | `Project.updateFields` ainda aceita `code`, embora nenhum caminho o envie | `domain/entities/project.ts` |
| c | `projects.company_id` é NULL no banco e obrigatório na API | migration `1740700000001` |
| d | O histórico do cadastro não tem rótulo para DEACTIVATE/REACTIVATE | `ProjectRegistrationDetails.tsx:174-183` |
| e | `commercial_origin` (texto livre) existe no contrato, mas a UI usa só `commercial_origin_code`. *Conferido depois: é a origem dos contratos antigos, exibida como "Origem registrada anteriormente" quando não há código; contratos novos a gravam vazia. Não é problema.* | `contract.dto.ts`, `ProjectContractsPage.tsx:464` |
| f | O doc de 14/12 (§5) ainda põe "código" em "Mais detalhes" | `docs/cadastro-projeto-simplificado-2026-12-14.md` |

---

## 4. Recomendações

### Prioridade 1: alto valor, baixa complexidade

**R1. Resumo do contrato na edição do projeto (só leitura)**
- Na janela "Editar projeto", trocar o link solto por um bloco "Dados comerciais" com: número, situação do contrato, data, valor vigente (`current_value`), origem, segmento, serviços e forma de pagamento resumida, mais "Abrir contratos do projeto".
- Se o contrato estiver em rascunho, listar o que falta para ativar (data, vigência, valor), usando a mesma regra de `contract.policy.ts`.
- Sem contrato: botão "Adicionar dados comerciais", que abre a aba Contratos.
- Com essa leitura em um lugar só, o usuário não precisa de edição comercial no projeto. A versão e o motivo continuam só no contrato.
- Sem mudança de banco. Os dados já vêm no resumo `contract` da listagem; na edição basta reutilizar o endpoint de contratos do projeto. Exige `contracts:read`; sem a permissão, o bloco não aparece.

**R2. Sugestões de Segmento**
- `GET /projects/creation-options?resource=segments` (ou junto de `/organization-overview/filter-options`, que já existe) devolve os segmentos distintos dos contratos da organização. Agrupa sem diferenciar maiúsculas e acentos e devolve a grafia mais usada.
- No formulário, um campo com sugestões (combobox no padrão de `ProjectRegistrationSelect`) que **aceita valor novo**.
- Não forçar maiúsculas: é legado do Netlify.
- Sem tabela nova. Se no futuro a lista precisar de curadoria, o lugar natural é `finance-settings`, ao lado das origens; agora não é necessário.

**R3. Correções de higiene (3.5)**
- a: gerar o código com até 3 tentativas antes de falhar e trocar a mensagem para "Não foi possível gerar o código do projeto. Tente novamente."
- b: remover `code` de `updateFields`.
- c: migration `company_id NOT NULL`, depois de confirmar que não há nulos em produção. Usar `TableColumn`/`changeColumn` portável e testar em SQLite e MySQL. Se houver projetos antigos sem empresa, adiar e registrar.
- d: rótulos "Desativado" / "Reativado" no histórico.
- e: preencher `commercial_origin` no servidor com o rótulo da origem escolhida, ou parar de expô-lo no DTO. Recomendo a primeira opção: guarda o nome vigente no histórico do contrato.
- f: atualizar o doc de 14/12.

### Prioridade 2: valor médio

**R4. Natureza do cliente: pública ou privada, no contrato** *(decidido em 19/12: fica no contrato)*
- Nova chave em `project_contracts.data`: `client_sector`, opcional, com os valores `public` ou `private`. Validar com `@IsOptional() @IsIn(['public','private'])` no `ContractDataDto` e normalizar em `contract.policy.ts`; vazio vira `null`.
- Por ficar no JSON versionado do contrato, entra no histórico e nas versões sem migration de banco.
- Na tela:
  - "Dados comerciais" da criação e formulário do contrato: select "Natureza do cliente: Não informada / Pública / Privada";
  - resumo do contrato na edição do projeto (R1).
- No Painel Geral, o filtro "Tipo" vira dois selects:
  - "Tipo de projeto" (`project_type`);
  - "Natureza do cliente", com o novo filtro `client_sector` em `commercial-filters.ts`, ao lado de `segment`.
  
  Isso corrige a troca de conceito descrita no 3.2. O filtro lê o JSON da mesma forma que os filtros comerciais existentes, que já funcionam em SQLite e MySQL.
- Contratos existentes ficam sem valor ("Não informada"). Não inferir a natureza pelo CNPJ.

**R5. Separar vigência contratual de datas do projeto**
- Na seção "Dados comerciais" da criação, mostrar "Vigência do contrato", com início e fim **pré-preenchidos** pelas datas previstas do projeto e editáveis. Hoje são copiadas sem o usuário ver.
- É uma mudança só de tela e DTO: `ProjectContractDraftDto` passa a aceitar `starts_on`/`ends_on`, e o default continua sendo as datas previstas.
- O período **real** de campo (Início/Fim do inventário do Netlify) não deve virar campo do projeto: deve vir do cronograma e da coordenação de campo (`inventory-schedule`, `field-coordination`), onde a execução é registrada. Se a métrica "Dias em campo" for necessária no Painel, ela é calculada de lá, não digitada.

**R6. Comissão de parceiro a partir do cadastro, sem campo no projeto**
- Depois de criar o projeto com contrato, se o usuário tiver `commissions:create` (ou a permissão equivalente), o aviso de sucesso e o Resumo oferecem "Registrar comissão de parceiro". O link abre Comissões já com projeto, contrato e valor preenchidos.
- Mantém um só lugar para comissões (parceiro, %, previsão, pagamento) e recupera o "não esquecer" do Netlify sem duplicar regras.
- *(Decidido em 19/12: não existe regra de previsão.)* A previsão de pagamento da comissão (`expected_payment_on`) fica **vazia** e é informada à mão em Comissões. Não trazer o "contrato + 3 meses" do Netlify.

**R7. Recorrente coerente com a origem**
- Ao escolher a origem `recurring`, marcar "Cliente recorrente" automaticamente; o usuário pode desmarcar.
- Só regra de tela, sem mudança de banco nem de validação.

### Prioridade 3: opcional

**R8. Sugestão de percentuais na forma de pagamento: descartada** *(decidido em 19/12: não é prática da empresa)*
- A forma de pagamento continua como está, sem a sugestão 50/30/20 do Netlify.

**R9. Unidades na criação**
- Se a empresa já tiver unidades, oferecer na criação um multi-select "Unidades atendidas", gravado em `project_units` na mesma transação.
- Hoje o usuário faz isso no Resumo logo depois de criar, então o ganho é pequeno. Só implementar se a equipe pedir.

### Não trazer do Netlify

| Item | Motivo |
|---|---|
| Ano digitado | Derivado de `contracted_on` |
| UF e Local da vistoria em texto | Vêm da empresa e das unidades |
| Endereços como lista livre dentro do projeto | Duplicam `company_units` sem cadastro nem auditoria |
| Data de conclusão digitada / status pela data | O ciclo de vida tem regras e bloqueios |
| Motivo (se em aberto) | Já decidido em 14/12 |
| Responsável pelo lançamento | `created_by_id` + auditoria |
| Custo por placa gravado | Valor derivado; calcular na leitura |
| Renomear homônimos (`NOME AAAA_N`) | O `code` identifica; renomear quebra referências |
| Exclusão física | Cancelar e arquivar preservam histórico |
| MAIÚSCULAS forçadas | Normalizar na comparação (R2), não no dado |
| Segmento e Valor obrigatórios na criação | O rascunho permite cadastrar antes de fechar o comercial |
| Soma dos percentuais ≠ 100% aceita | O GAI já recusa; manter |
| Aditivo "30 dias" no cadastro | Aditivos versionados do contrato |
| Campos de gestão editados na célula (valor justo, itens localizados, meses orçados, orçados manuais, despesas não reembolsáveis) | Fora do escopo do cadastro; tratados em `analise-aba-projetos-netlify-2026-11-23.md` §2.1 |

---

## 5. Ordem sugerida

1. **R3** (higiene): um PR pequeno com testes.
2. **R1 + R2**: um PR de "Cadastro de projetos: visão comercial na edição e sugestões de segmento".
3. **R4**: chave nova no contrato, formulários e filtro do Painel, sem migration.
4. **R5, R6, R7**: ajustes de tela, que podem ir juntos.
5. R9 só sob demanda. R8 foi descartada.

## 6. Decisões (19/12/2026)

| Item | Decisão |
|---|---|
| R4 | Natureza pública/privada fica **no contrato** (`data.client_sector`) |
| R6 | Não há regra para a previsão da comissão: o campo fica vazio e é preenchido à mão |
| R8 | Descartada: a sugestão de percentuais não é prática da empresa |

## 7. R3 executada (19/12/2026)

| Item | Resultado |
|---|---|
| a | **Feito.** O repositório transforma a colisão do índice `uq_projects_organization_code` em `ProjectCodeCollisionError` (domínio). `CreateProjectUseCase` gera outro código e tenta até 3 vezes; depois devolve 409 `PROJECT_CODE_GENERATION_FAILED`, "Não foi possível gerar o código do projeto. Tente novamente.". O erro `PROJECT_CODE_ALREADY_EXISTS` deixou de existir. Testes em `test/unit/modules/projects/create-project.use-case.spec.ts` |
| b | **Feito.** `code` saiu de `Project.updateFields`, de `ProjectEditableFields` e do `update` do repositório |
| c | **Adiado.** Ver abaixo |
| d | **Feito.** "Desativação" e "Reativação" no histórico do cadastro |
| e | **Sem mudança.** O campo é legado e está correto (ver 3.5) |
| f | **Feito.** Doc de 14/12 atualizado |

**Por que (c) foi adiado.**
- A migration precisa falhar se houver projetos sem empresa, no padrão de `1794300000001-harden-field-agent-identity.ts`. Não dá para saber daqui se a base de homologação ou produção tem projetos anteriores à `1740700000001` sem empresa; se tiver, o deploy para.
- Uns 15 arquivos de teste de integração criam projetos sem `companyId` e teriam de ser ajustados.

Fazer quando alguém confirmar na base que a consulta abaixo devolve zero:

```sql
SELECT COUNT(*) FROM projects WHERE company_id IS NULL;
```

## 8. R1 e R2 executadas (19/12/2026)

**R1: resumo do contrato na edição**
- `ProjectContractSummary.tsx` substitui o link solto na janela "Editar projeto" por um bloco "Dados comerciais", só para leitura, com:
  - número, situação, data e valor vigente;
  - origem, segmento e quantidade estimada de itens;
  - forma de pagamento resumida, despesas por conta de e serviços.
- Contrato em rascunho mostra o que falta para ficar ativo, com a mesma regra de `contract.policy.ts` (`contractActivation.ts`).
- Mais de um contrato: mostra o mais recente não arquivado e avisa quantos há.
- Sem contrato: "Cadastrar contrato", para quem tem `contracts:edit`.
- Sem `contracts:read`: o bloco não aparece e o contrato não é buscado.

**R2: sugestões de Segmento**
- Rota `GET /contracts/segment-options` (`contracts:read`; o administrador da plataforma informa `organization_id`), em `contracts/contract-options.ts`.
- Junta grafias que diferem só em acento, caixa ou espaço e devolve a mais usada; no empate, a acentuada. Os contratos não são alterados.
- A leitura do JSON é feita em memória, para funcionar igual em SQLite e MySQL.
- `SegmentInput.tsx`: campo com lista de sugestões (`datalist`) que aceita segmento novo, usado na criação do projeto e no formulário do contrato. O placeholder deixou de sugerir MAIÚSCULAS.

**Testes**
- Backend: `test/unit/modules/contracts/segment-suggestions.spec.ts` e o caso novo em `test/integration/contracts/project-with-contract.e2e-spec.ts`, que cobre agrupamento, ordem, 403 e 401.
- Frontend: 3 casos novos em `ProjectsPage.test.tsx`: resumo do contrato, projeto sem contrato, usuário sem permissão. Também foi acrescentada a verificação das sugestões no caso de criação com dados comerciais.

## 9. R4 executada (19/12/2026)

**Natureza do cliente no contrato**
- Nova chave opcional `client_sector` em `project_contracts.data`, com os valores `public` ou `private`. É validada em `ContractDataDto` (`CLIENT_SECTORS`) e normalizada em `contract.policy.ts`, onde vazio vira nulo.
- Como fica no JSON versionado, entra no histórico e nas versões do contrato, sem migration. Contratos antigos ficam "Não informada".
- Na tela:
  - select "Natureza do cliente" nos dados comerciais da criação do projeto e no formulário do contrato;
  - linha no resumo do contrato na edição do projeto.

**Filtro no Painel Geral**
- Novo filtro `client_sector` em `commercial-filters`, com a mesma permissão dos demais (`commercial-indicators:read`). Vale para a lista, os indicadores e o dashboard.
- Em "Mais filtros", o antigo "Tipo" virou "Tipo de projeto" (`project_type`), ao lado de "Natureza do cliente". O valor fica no endereço (`client_sector=public`).

**Testes**
- Backend:
  - `contract-finance-fields.spec.ts`: validação e normalização;
  - `project-with-contract.e2e-spec.ts`: gravação e recusa de valor inválido;
  - `painel-geral-filters.e2e-spec.ts`: filtro, 400 e 403.
- Frontend: `PainelFilterBar.test.tsx` (leitura do endereço e seleção) e `ProjectsPage.test.tsx` (envio na criação e exibição no resumo).

**Não verificado aqui**
- `painel-geral-filters.e2e-spec.ts` só roda em MySQL (a pasta `contracts` é ignorada na configuração SQLite) e não havia MySQL nem Docker nesta máquina. Ele fica para o CI.
- No servidor local de navegador (SQLite), todos os filtros comerciais do Painel dão 500, inclusive os que já existiam (Segmento, UF), porque usam `JSON_UNQUOTE`/`DATE_FORMAT`. É anterior a esta mudança.

## 10. R5, R6 e R7 executadas (19/12/2026)

Só frontend: a API já aceitava tudo o que estas três precisam.

**R5: vigência do contrato na criação**
- "Dados comerciais" do novo projeto ganhou "Início da vigência" e "Fim da vigência", opcionais.
- Vazios, o servidor continua usando as datas previstas do projeto (regra de `ProjectWithContractService`), e a dica de cada campo diz isso.
- O fim não aceita data anterior ao início: o seletor limita a data mínima, e o formulário mostra "O fim da vigência do contrato não pode ser anterior ao início." sem enviar.

**R6: atalho para a comissão do parceiro**
- O resumo do contrato na edição do projeto mostra "Registrar comissão de parceiro" a quem tem `commissions:read` e `commissions:edit`.
- O link abre Comissões com `?project_id=…&new=1`: a página filtra pelo projeto e já abre "Nova comissão" com o projeto e o valor do contrato.
- A data prevista de pagamento fica vazia, como decidido (sem a regra "contrato + 3 meses" do Netlify).
- Sem `commissions:edit`, o endereço só filtra. Ao fechar o diálogo, `new=1` sai do endereço para não reabrir ao recarregar.
- Nenhum campo novo no projeto.

**R7: cliente recorrente pela origem**
- Escolher a origem "Recorrente" (código `recurring`) marca "Cliente recorrente".
- Quem digita pode desmarcar, e trocar para outra origem não desmarca sozinho.

**Testes**
- `ProjectsPage.test.tsx`: vigência enviada, fim antes do início recusado, origem marcando o recorrente, e o atalho com e sem permissão.
- `Commissions.test.tsx`: abertura pelo atalho, já preenchida, fechamento, e sem permissão de edição.

**Não verificado aqui**
- O seletor de origem não apareceu no servidor local de navegador porque a base de teste não tem parâmetros financeiros publicados. A R7 foi conferida só pelos testes.

## 11. R9 executada (19/12/2026)

**Unidades atendidas na criação**
- `CreateProjectDto` ganhou `unit_ids` (opcional, sem repetição, até 500). Vale para `POST /projects` e `POST /projects/with-contract`.
- Os vínculos em `project_units` são gravados na mesma transação do projeto, com o histórico de vínculo de sempre. Se uma unidade for recusada, nada é gravado: nem o projeto, nem o contrato, nem os vínculos.
- As regras são as mesmas do vínculo avulso, porque `assignProjectUnitWithAudit` passou a aceitar a transação de quem chama, e `CompaniesService.assignUnitsToNewProject` reaproveita o mapeamento de erros:
  - unidade ativa, do mesmo cliente e da mesma organização;
  - permissão `project-units:assign`. Sem ela, a criação com `unit_ids` dá 403.
- Na tela, o novo projeto mostra "Unidades atendidas", com caixas de marcar, logo abaixo da empresa. Só aparece:
  - para quem tem `project-units:assign` e `company-units:read`;
  - quando a empresa tem unidade ativa.
- Trocar a empresa limpa a escolha. Acima de 10 unidades aparece busca, e a lista mostra até 100.
- O vínculo e a remoção posteriores continuam no Resumo do projeto.

**Testes**
- Integração (`project-registration.e2e-spec.ts`):
  - vínculo na criação;
  - unidade inativa e de outro cliente desfazem tudo (409);
  - ids repetidos (400);
  - perfil sem permissão (403).
- O caso antigo que recusava `unit_ids` como campo desconhecido virou recusa de valores inválidos.
- Tela (`ProjectsPage.test.tsx`): escolha enviada na criação; sem permissão, nada é mostrado nem buscado.
- Conferido no navegador com o servidor local: Matriz e Filial Sul vinculadas ao criar o projeto.

## 12. R3 (c) executada: empresa obrigatória no banco (19/12/2026)

**Migration `1796900000001-projects-company-required`**
- Torna `projects.company_id` obrigatório (`NOT NULL`). No MySQL usa `MODIFY`, que mantém o índice e a chave estrangeira; nos demais bancos, `changeColumn`.
- Antes de alterar, conta os projetos sem empresa, inclusive os excluídos. Se houver algum, a migration **para sem mudar nada**, com a mensagem "Há N projeto(s) sem empresa contratante…".
- Nenhum dado é preenchido automaticamente, porque escolher a empresa é decisão de negócio.
- O `down` volta a aceitar nulo.
- **Antes do deploy**, rodar em produção `SELECT COUNT(*) FROM projects WHERE company_id IS NULL;`. Se não der zero, a migration vai parar o deploy até esses projetos receberem empresa.

**Código**
- `ProjectEntity.companyId` e `Project.companyId` passaram a ser `number`. A API já exigia a empresa na criação e não a altera depois.
- As checagens defensivas de "projeto sem cliente" em `CompaniesService` continuam, mas na prática não ocorrem mais.

**Testes**
- Os testes que montavam projetos sem empresa agora criam uma empresa na organização do projeto:
  - RBAC multi-organização;
  - mobile (autenticação e itens);
  - painel do projeto;
  - seed de navegação.
- O teste "projeto legado sem empresa" (`companies.e2e-spec.ts`) foi removido, porque o banco não aceita mais esse caso.
- Novo teste unitário da migration: trava com projeto sem empresa, `ALTER` quando não há nenhum e `down`.
- Resultado:
  - suíte de integração completa em SQLite: 80 arquivos;
  - a única falha (painel do projeto) foi corrigida e conferida;
  - 696 unitários.
- O caminho MySQL da migration foi conferido só pelo teste unitário. Não havia MySQL nesta máquina; o CI vai rodá-la de verdade.

## 13. Telas alinhadas campo a campo ao Netlify (20/12/2026)

Pedido: as telas de cadastro e de edição passam a ter exatamente os campos do modal do Netlify, na mesma sequência, sem mudar a segurança nem o padrão visual do GAI. Isso revê, a pedido, parte do que a seção 4 deixava de fora (ano, UF, local da vistoria, motivo em aberto, endereços, responsável pelo lançamento, aditivo e comissão no próprio cadastro).

**Decisões (20/12/2026)**
- Campos que só o GAI tem (tipo de projeto, responsáveis, descrição, observações, número do contrato, vigência) ficam no fim, em "Mais detalhes", recolhidos.
- "Data de conclusão" é só leitura: vem da ação Finalizar, que continua com permissão e verificações próprias.
- "Endereços" são as unidades da empresa contratante, com a quantidade de itens de cada uma no projeto.
- Na edição, os dados comerciais e o aditivo são editáveis na própria tela; qualquer alteração do contrato pede "Motivo da alteração" e gera versão do contrato. Aditivo exige também `contracts:amend`, como a rota própria de aditivos.

**Sequência dos campos (criação e edição)**

| # | Netlify | GAI |
|---|---|---|
| 1 | Nome do projeto * | `projects.name` |
| 2 | Empresa | `projects.company_id` (obrigatória; na edição só leitura) |
| 3 | Ano * | `data.year` (2010-2100; padrão: ano atual) |
| 4 | Segmento * | `data.segment`, com sugestões |
| 5 | UF | `data.state` (lista das 27 UFs) |
| 6 | Tipo | `data.client_sector` (Privado/Público; padrão Privado) |
| 7 | Origem | `data.commercial_origin_code` (parâmetros financeiros) |
| 8 | Comissão parceiro (+ nome, empresa, %) | `data.partner_commission`; "Sim" registra a comissão em Comissões |
| 9 | Local da vistoria | `data.survey_location` |
| 10 | Data do contrato | `data.contracted_on` (contrato ativo: só por aditivo) |
| 11 | Valor do contrato (R$) * | `data.original_value` (contrato ativo: só por aditivo) |
| 12-13 | Início/Fim do inventário | `projects.start_date` / `end_date` |
| 14 | Data de conclusão | `projects.finished_at`, só leitura |
| 15 | Motivo (se em aberto) | `projects.open_reason` (coluna nova) |
| 16 | Qtde de itens no contrato | `data.estimated_assets` |
| 17 | Custo por placa | calculado na tela, não gravado |
| 18-19 | Despesas / Plaqueta por conta de | `data.expenses_paid_by` / `tags_paid_by` |
| 20 | Forma de pagamento | `data.payment_plan` |
| 21 | Serviços e conformidade + Cliente recorrente | `data.services` / `recurring` |
| 22 | Endereços | `project_units` + `estimated_assets` (coluna nova) |
| 23 | Responsável pelo lançamento | usuário logado / `created_by_name`, só leitura |
| 24 | Aditivo — 30 dias | aditivo de valor do contrato (`Aditivo N`), na edição com contrato ativo ou suspenso |

**Segurança mantida**
- Dados comerciais só aparecem com `contracts:read`; só são editáveis com `contracts:edit`.
- Endereços exigem `project-units:assign`; remover unidade já vinculada exige `project-units:remove`.
- Comissão exige `commissions:read` e `commissions:edit`; parceiro novo exige `commission-partners:edit`. Se a comissão falhar, o projeto continua salvo e um aviso explica.
- A edição grava projeto, contrato, aditivo e unidades numa única transação (`PATCH /projects/:id/registration`); as regras de imutabilidade do contrato e de aditivo continuam as mesmas.

**Banco**
- Migration `1797000000001-project-open-reason-unit-assets`: `projects.open_reason` VARCHAR(40) NULL e `project_units.estimated_assets` INT NULL. Só acrescenta colunas que aceitam nulo; nenhum dado existente muda.

**Verificação**
- Frontend: 774 testes (suíte inteira), tipos e lint sem erros.
- Backend: 703 unitários; integração em SQLite (projetos, empresas, contratos) e em MySQL descartável (contratos, cadastro, edição, orçamentos: 78 testes, com as migrations rodando de verdade).
- No navegador (servidor local de teste): projeto criado com contrato em uma gravação; edição reabre todos os campos; aditivo de R$ 2.000,00 com motivo levou o contrato de R$ 48.000,00 a R$ 50.000,00 (versão 2). Salvar aditivo sem motivo é bloqueado na tela.
- Corrigido durante a verificação: o bloco "Forma de pagamento" era recriado a cada tecla em outro campo; o aditivo não enviava o contrato quando nada mais mudava (o servidor recusava com 400).

## 14. Resumo do projeto simplificado (21/12/2026)

Pedido: a tela aberta ao clicar num projeto no Painel Geral (aba Resumo) passa a mostrar só os dados cadastrais, no padrão da aba **Projetos** do Netlify (linha do projeto + detalhe expandido).

**O que a tela mostra, nesta ordem**
- Cabeçalho: nome, "Editar projeto" e as ações de ciclo de vida (mesmas permissões de antes).
- Bloco **Projeto**, com a situação: Motivo (se em aberto, só para projeto não concluído), Empresa, Segmento, UF, Ano, Data do contrato, Valor do contrato (vigente; com aditivo, mostra "Contrato + adicional"), Qtde de itens no contrato, Conclusão, Início e Fim do inventário, Custo por placa, Despesas por conta de, Cliente recorrente, Tipo, Origem, Local da vistoria e Serviços e conformidade (contratados destacados).
- **Endereços**: unidades vinculadas, com a quantidade de itens de cada uma e o total.
- **Mais detalhes** (recolhido): código, tipo de projeto, responsáveis, número e vigência do contrato, responsável pelo lançamento, criação/atualização, descrição e observações.
- Atalhos para Contratos, Remuneração, Financeiro e Prestação de contas, que não estão nas abas do projeto (com o aviso de aprovação pendente).
- **Histórico do cadastro** (recolhido; só busca as alterações quando é aberto).

**O que saiu**: painel "Pulso do projeto", cartões de indicadores, progresso, alertas operacionais, ações rápidas, resumo por módulo, atividades recentes e "Configurações operacionais". Os indicadores continuam na aba Dashboard; cada operação, no seu módulo.

**Fora do Netlify, de propósito**: colunas calculadas e operacionais da tabela do Netlify (% concluído, despesas com técnicos, orçados, valor justo, itens localizados) não entram: são indicadores, não cadastro.

**Segurança**: dados comerciais só com `contracts:read` (sem a permissão, nem são buscados); endereços com `project-units:read`; atalhos só aparecem com a permissão do módulo. A aba "Equipe de campo" (`summary#inventariantes`) continua igual e mostra só os inventariantes.

**Verificação**: frontend 773 testes, lint e tipos sem erros; conferido no navegador com servidor de teste e projeto fictício.

## 15. Indicadores do Resumo do projeto (21/12/2026)

Pedido: incluir no Resumo todas as colunas da aba Projetos do Netlify, calculando o que for derivado. Os 28 campos ficaram assim:

| Campo do Netlify | No GAI | Origem |
|---|---|---|
| Status, Motivo, Projeto | Selo de situação, "Motivo (se em aberto)", título da página | cadastro do projeto |
| Segmento, UF, Ano, Data Contrato, Valor Contrato, Qtde Itens Contrato | bloco "Projeto" | contrato principal |
| Custo Por Placa | bloco "Projeto" | valor do contrato ÷ itens do contrato |
| Despesas Cliente | "Despesas por conta de" (Cliente/Empresa) | contrato |
| Recorrente | "Cliente recorrente" | contrato |
| Conclusão, Data Inventário Inic./Fim | bloco "Execução" | cadastro do projeto |
| Qtde Endereços | "Qtde de endereços" | unidades vinculadas ao projeto |
| Qtde Itens localizados | calculado | itens do inventário, sem não encontrados, duplicados, removidos e inativos |
| % Concluído | calculado | itens localizados ÷ itens do contrato × 100; acima de 100% fica em vermelho com aviso |
| Dias em campo (d) | calculado | fim − início do inventário + 1 |
| Tempo Conclusão/Contrato (m) | calculado | dias entre data do contrato e conclusão ÷ 30,4375 |
| Tempo Conclusão/Início Invent. (m) | calculado | dias entre início do inventário e conclusão ÷ 30,4375 |
| Despesas com Técnicos | calculado | soma das diárias lançadas, sem as canceladas (mesma fórmula da Remuneração) |
| % Despesas com Técnicos | calculado | ÷ valor vigente do contrato; vermelho acima do limite dos parâmetros financeiros |
| Despesas não Reembolsáveis | calculado | despesas do tipo "não reembolsável", sem canceladas ou recusadas |
| Valor Justo | calculado | soma do valor usado dos itens avaliados (sem duplicados e fora da base) |
| Orçado Inventariante | calculado | itens do contrato ÷ produtividade × diária dos parâmetros financeiros |
| Orçado Despesas | calculado | % orçado dos parâmetros × valor do contrato, só quando as despesas são da empresa |
| Qtde. meses orçado | campo novo no contrato | informado em "Editar projeto › Mais detalhes" (1 a 120) |

**Diferenças em relação ao Netlify, de propósito**
- Itens localizados, valor justo e despesas não reembolsáveis eram digitados à mão no Netlify; no GAI vêm do inventário e das despesas lançadas, então não ficam desatualizados.
- Os orçados do Netlify aceitavam valor digitado por cima da fórmula. No GAI a fórmula usa os parâmetros financeiros da organização (diária, produtividade e %), que já são configuráveis e versionados; por isso não há valor manual por projeto. Sem parâmetros vigentes, os orçados ficam em branco com aviso, em vez de usar números fixos.
- % despesas com técnicos usa o valor vigente do contrato (com aditivos), como a tela de Remuneração.
- Qtde. meses orçado não existia no GAI. Entrou no contrato como campo opcional, sem migration (o contrato guarda os dados em JSON versionado). Alternativa futura: derivar do orçamento ligado ao projeto (dias disponíveis), quando houver.

**Segurança**: uma rota nova, `GET /projects/:id/registration-indicators` (`projects:read` e escopo do projeto). Cada grupo só é calculado com a permissão do módulo de origem: endereços (`project-units:read`), inventário (`inventory-items:read`), técnicos (`payments:read`), despesas (`expenses:read`) e orçado (`contracts:read`). Sem a permissão, o grupo vem nulo e a tela não mostra os campos dele.

**Organização da tela**: o bloco "Projeto" continua com o cadastro; abaixo vêm "Execução" (endereços, itens localizados, % concluído, datas, dias em campo e tempos) e "Custos e orçado". Cada número calculado tem uma linha curta explicando a conta.

**Código**: a fórmula de custos por projeto saiu da Remuneração para `payments-expenses/domain/project-cost.formulas.ts` e passou a ser usada pelos dois lugares, para os números baterem.

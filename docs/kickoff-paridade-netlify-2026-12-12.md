# Kick-off: varredura do deploy Netlify e proposta de paridade no GAI

Data: 12/12/2026 · Branch: `feat/visual-netlify`

Este documento continua a análise de 24/11, `docs/kickoff-netlify-x-gai-2026-11-24.md`. As etapas K1 a K8 daquele plano já estão implementadas no GAI. Aqui ficam:

- o que o deploy atual do Netlify faz no kick-off;
- o que mudou desde a análise anterior;
- o que ainda falta para a paridade;
- os erros do Netlify encontrados nesta varredura.

## 1. Fonte analisada

**Pacote:** `deploy-6b1c70120e8346b6c0f104d7.zip`, com 122 arquivos. Contém o site estático (`index.html`, `paineis/*.html`, que são idênticos a `dashboards/*.html`, mais `proposta/` e `app/`).

**Lido por inteiro:** `paineis/kickoff.html` (1.703 linhas).

**Lido nas partes que usam o kick-off:**
- `index.html`: menu, permissões e alerta da aba;
- `paineis/pendencias_campo.html`: mensagem ao técnico e mensagem do grupo;
- `paineis/inventario.html`: cronograma;
- `paineis/checklist_cliente.html`;
- `paineis/historico_versoes.html`;
- `paineis/sync-remoto.js`.

**O que o pacote não traz:** as funções do servidor (`/.netlify/functions/dados`). Os dados do Netlify ficam no `localStorage`, numa lista sob a chave `checklist_kickoff_v1`, e são sincronizados com o servidor por esse endpoint.

**Não aberto de propósito:** `usuarios.json`, que tem credenciais. Ele não é necessário para o kick-off.

**Comparação com a cópia de 23/11 (`../referencia-netlify/`):** o `kickoff.html` mudou só na regra de mescla da sincronização. "Concluído/Reaberto" passou a valer pela data do próprio clique (`KO_STATUS_PROPRIO_V1`). No GAI isso não se aplica, porque a situação fica no servidor com controle de revisão.

**Pendências de campo:** a "mensagem ao técnico" passou a usar o **FOCAL CAMPO** como contato e, quando ele está vazio, o FOCAL PROJETO (`FOCAL_CAMPO_PRIMEIRO_V1`).

**Sem mudança desde 23/11:** perguntas, opções, regras, e-mail, exportação e menu.

## 2. O kick-off do Netlify, completo

### 2.1 Tela e lista

**Onde fica:**
- Menu Projetos › Kick-off.
- O acesso é por usuário: `dashes` contém `kickoff`.
- **Não existem perfis dentro da tela:** quem abre pode fazer tudo.

**Painel "Kick-offs":**
- Lista **todos os kick-offs de todos os projetos**, sem escolher projeto antes.
- Contador "N kick-off(s)".
- Busca "Buscar cliente…", que procura no nome do cliente e diferencia acentos.
- Botão Ocultar/Mostrar.
- Colunas: **Cliente · Data · Check list "X de Y (Z%)" · Situação**, mais o botão na linha.
- Ordem: "Em andamento" primeiro e "Concluída" depois, mantendo a ordem de criação dentro de cada grupo.
- Linha concluída fica verde. Clicar na linha abre o kick-off embaixo, e a escolha fica lembrada no navegador.
- Na linha:
  - **✓ Concluir**, com confirmação: grava `concluido`, `concluidoEm` e `statusEm`;
  - **Reabrir**, sem confirmação.

**Barra de cima:**
- filtro **Situação**: Todos, Realizado, Pendente;
- **Gerar e-mail cliente**;
- **+ Novo kick-off**, que pede só o "Nome do cliente", com Enter para criar e Esc para cancelar;
- **Excluir**, com confirmação: a exclusão é registrada numa lista para não voltar na sincronização;
- **Imprimir**, que esconde a lista e a barra;
- **Exportar Excel**.

**Criação automática:** todo projeto **em aberto** do Painel Geral (com nome e sem data de conclusão) ganha um kick-off em branco. O vínculo é feito pelo **nome** normalizado. A rotina roda no navegador, depois que os dados do servidor chegam e sempre que um projeto novo aparece.

**Um kick-off por projeto:** a mescla remove o kick-off em branco quando já existe outro do mesmo nome.

**Alerta no menu:** a aba Kick-off fica vermelha com ⚠ enquanto houver **algum** kick-off não concluído. A verificação roda a cada 5 s.

**Sincronização:**
- O servidor é consultado a cada 12 s.
- Quando chega dado novo, aparece o aviso "Dados atualizados por outro usuário."
- Não há conflito explícito: a mescla escolhe o registro mais recente, ou o que tem mais respostas.

### 2.2 Detalhe do kick-off

**Blocos:** RESUMO PROJETO, ETIQUETAS (itens 21 a 27 do RESUMO, mostrados num bloco próprio) e VIDA ÚTIL. Cada bloco tem:
- o contador "X de Y verificado(s)";
- Ocultar/Mostrar, que não fica gravado.

**Colunas:** Nº · Realizado · Item · Grupo (só na VIDA ÚTIL) · Resposta · Observações.
- Dá para **arrastar as colunas**. A ordem fica gravada no navegador e é compartilhada com o Check list - Cliente.

**Realizado:**
- O botão **PENDENTE ⇄ REALIZADO** é independente da resposta.
- Cores da linha: pendente em rosa; realizado em verde e riscado; "Solicitar no kick-off" realizado em azul.

**Editar o nome do item:**
- Clicar no texto do item abre "Editar item do check list".
- O novo texto vale **para todos os check lists**, inclusive os já existentes e os do Check list - Cliente.
- Tem "Restaurar original".

**Gravação:** cada campo salva sozinho; não há botão Salvar.

**Pré-preenchimento (Painel Geral):** a cada redesenho, o Netlify preenche só o que está vazio:
- escopo, a partir das marcações do projeto;
- quantidade de itens do contrato;
- endereços (unidade - endereço, itens);
- despesas.

### 2.3 Itens, tipos e regras

Numeração como na tela. Os itens 16 e 36 do código estão ocultos.

| Nº | Item | Tipo no Netlify | Opções / regra |
|---|---|---|---|
| 01 | APRESENTAÇÃO PARTICIPANTES CALL | sem resposta | só Realizado e observação |
| 02 | ORIGEM CLIENTE | seleção | CURSO, INBOUND, OUTBOUND, INDICAÇÃO, RECORRENTE, OUTROS |
| 03 | OBJETIVO DO PROJETO | seleção | CONTÁBIL, GERENCIAL, REGULATÓRIO, OUTROS |
| 04 | ESCOPO | chips (vários) | VISTORIA, INVENTARIO, CONCILIAÇÃO, VIDA ÚTIL, VALOR JUSTO, IMPAIRMENT |
| 05 | JÁ FOI REALIZADO ANTERIORMENTE? … LAUDO ANTERIOR? | seleção SIM/NÃO | SIM → "QUAIS ERROS OCORRERAM?" |
| 06 | QUANTIDADE DE ITENS. COBRANÇA ITEM ADICIONAL. | número com milhar | |
| 07 | ENDEREÇOS | composto | Endereços (contagem), Quantidade de Estados (só leitura), Cidades; lista de endereços com qtde e % calculada; adicionar/remover; colar várias linhas; 27 chips de UF |
| 08 | AVALIAÇÃO - FINALIDADE | seleção | CONTÁBIL, GERENCIAL, SEGUROS, N/A |
| 09 | SISTEMA UTILIZADO | seleção | NÃO INFORMADO, OUTRO (digitar) → "QUAL SISTEMA?" |
| 10 | CENTROS DE CUSTO | seleção | SIM, N/A |
| 11 | Nº SERIE | seleção | SIM, N/A |
| 12 | PERFIL DOS BENS | chips (vários) | 6 opções; OUTROS pede o texto (vira "OUTROS: …") |
| 13 | VEICULOS | seleção | SIM, NÃO |
| 14 | DATA-BASE | data | |
| 15 | BASE CONTÁBIL COMPLETA | seleção | POSSUI, NÃO POSSUI, N/A |
| 16 | QUAIS OS PRINCIPAIS EQUIPAMENTOS PARA VISTORIA? | seleção | N/A, PENDENTE |
| 17 | A PLACA NA BASE CONVERSA COM A FISICA? | seleção | SIM, NÃO, N/A; SIM → "QUANTIDADE ESTIMADA" em % |
| 18 | BALANCETE. O SALDO É O MESMO DO PATRIMONIAL? | seleção | SIM, NÃO, N/A · **Solicitar no kick-off** |
| 19 | SÃO AUDITADOS? | seleção | SIM, NÃO; SIM → "POR QUAL?" |
| 20 | EPI / INTEGRAÇÃO / DOC SEGURANÇA DO TRABALHO | seleção | SIM, NÃO, N/A |
| 21 | PRAZO CAMPO | início e fim | aparece antes do PRAZO PROJETO |
| 22 | PRAZO PROJETO | data | |
| 23 | HORÁRIO CAMPO | seleção | COMERCIAL, ESPECIAL → Entrada, Saída, Finais de semana |
| 24 | DESPESAS HOSPEDAGEM, ALIMENTAÇÃO, TRANSLADO, TRANSPORTE | seleção | INVESTOR, CLIENTE, N/A |
| 25 | REUNIÕES DE REPORTE SEMANAL | seleção | SIM, NÃO, N/A · **Solicitar no kick-off** |
| 26 | FOCAL PROJETO | Nome + Telefone | |
| 27 | FOCAL CAMPO | Nome + Telefone | **Solicitar no kick-off** |
| 28 | ACOMPANHANTE COM EXPERIÊNCIA EM ATIVOS | sem resposta | |
| 29 | PLANTA DO LOCAL | sem resposta | **Solicitar no kick-off** |
| 30 | OUTRAS INFORMAÇÕES IMPORTANTES | texto longo | |
| ETIQUETAS 1 | ETIQUETAS NOVAS - FORNECEDOR | seleção | INVESTOR, CLIENTE, N/A; **N/A bloqueia os itens seguintes** ("Bloqueado — etiquetas não se aplicam (N/A)") |
| 2 | ETIQUETAS NOVAS - QUANTIDADE | número | |
| 3 | ETIQUETAS NOVAS - SEQUENCIA | Nº inicial / Nº final | |
| 4 | ETIQUETAS NOVAS - MODELO | seleção | AÇO, ALUMÍNIO, POLICARBONATO, OUTROS → "QUAL MODELO?" |
| 5 | ETIQUETAS ANTIGAS - QUANTIDADE DE MODELOS | contador − / + | |
| 6 | ETIQUETAS ANTIGAS - SEQUENCIAS ANTERIORES | N pares início/fim | um par por modelo do item 5 · **Solicitar no kick-off** |
| 7 | SERÃO RETIRADAS? | seleção | SIM, NÃO, N/A |
| VIDA ÚTIL 1–7 | Calendário de produção, Registro de turnos, Relatório de utilização (TURNOS); Registros de manutenção (MANUTENÇÃO); Manual do fabricante, Troca de componentes, Componentizar (VUE) | seleção | N/A, SOLICITADO |
| oculto | QUAIS OS MANUAIS DE FABRICANTE…, CRONOGRAMA | | excluídos da lista |

### 2.4 Saídas e comunicações

**Gerar e-mail cliente:**
- Saudação (bom dia, boa tarde ou boa noite) e 15 tópicos montados a partir das respostas.
- Com mais de 5 endereços, a lista vira um resumo por UF.
- Bloco "SEGUEM PENDÊNCIAS PARA INICIARMOS", com prazo na primeira sexta depois da data do kick-off.
- O texto pode ser editado e fica gravado no kick-off.
- Tem "Restaurar original" e "Copiar" com formatação (azul e vermelho).

**Exportar Excel:** `kick-off-<cliente>.xlsx`, com as colunas Nº, OK, Item, Situação, Resposta e Grupo.

**Imprimir:** pelo navegador.

**Mensagem ao técnico (WhatsApp):**
- O código também está no `kickoff.html`, mas lá não tem botão.
- O botão **"Gerar mensagem"** fica em **Pendências - Campo**, na tarefa "PASSAR INFS PROJETO PADRÃO VIA WHATSAPP PARA A LAK".
- Conteúdo, montado a partir do kick-off do projeto:
  - 14 tópicos: empresa, quantidade, equipe, endereços, etiquetas, contrato e período de campo, pagamento no próximo dia 10 ou 25 depois do fim do campo, valor **R$ 185,00**, horário, despesas, coordenador e contato;
  - 16 "ORIENTAÇÕES BÁSICAS", entre elas a diária de **R$ 200,00** em sábado, domingo ou feriado.
- A janela tem a mensagem editável e os botões Restaurar original, Copiar, **WhatsApp** (`wa.me/?text=`, sem destinatário) e Fechar.
- A edição fica gravada por kick-off.

**Mensagem do grupo (WhatsApp):**
- Também fica em **Pendências - Campo**, no botão da tarefa "CRIAR GRUPO WHATSAPP PROJETO".
- Conteúdo:
  - "DESCRIÇÃO DO GRUPO": empresa, endereços, período, despesas (Reembolso/Investor), quantidade, equipe e sequências;
  - "PRIMEIRA MENSAGEM DO GRUPO": etiquetas montadas a partir do kick-off, revisão, foco e coordenador;
  - padrões de fotos, placa, localização, unidade e descrição (lista fixa de descrições).
- A edição fica gravada **por projeto**.

**Cronograma do Inventário:** os endereços do item 07 entram como **sugestão de linhas**: endereço, UF e cidade deduzidas do texto, quantidade prevista, contato e telefone do FOCAL PROJETO. Cada endereço é sugerido uma única vez, e o que for excluído não volta.

**Histórico de versões:** a chave `checklist_kickoff_v1` aparece como "Kick-off" na tela de histórico (cópias da lista inteira).

**Check list - Cliente (menu Comercial):** é uma cópia do kick-off, sem o item PRAZO CAMPO, com dados próprios (`checklist_cliente_v1`). Ele divide com o kick-off os textos editados dos itens e a ordem das colunas.

## 3. GAI hoje × Netlify

Foi conferido no código: `gai-backend/src/modules/project-preparation/`, `gai-frontend/src/features/project-preparation/`, `field-coordination/` e `projects/ProjectAreaPicker.tsx`.

| Funcionalidade | GAI | Status |
|---|---|---|
| Perguntas, opções, condições, bloqueio por fornecedor N/A, "Solicitar no kick-off", itens ocultos | Modelo de referência versionado (`referenceTemplates.ts`), validado no servidor | Pronto |
| Tipos: chips, contato, intervalo de datas, horário especial, contador com N sequências, sem resposta, endereços | `multi_select`, `contact`, `date_range`, `schedule`, `sequence_list`, `none`, `unit_allocations` | Pronto (endereços pelas unidades do projeto, conforme decidido) |
| Realizado independente da resposta; progresso "X de Y (Z%)" | K2 | Pronto |
| Edição na linha com gravação automática e controle de revisão | K2 | Pronto |
| Lista dentro do projeto: busca, Concluir/Reabrir na linha, Novo kick-off só com o nome do cliente, Excluir | K1 | Pronto (reabrir e excluir pedem motivo, conforme decidido) |
| Filtro Todos/Pendentes/Realizados; Ocultar/Mostrar bloco; Imprimir | | Pronto |
| Exportar Excel (.xlsx) | K7, gerado no servidor e mais completo | Pronto |
| E-mail ao cliente: gerar, editar, restaurar, copiar | K6, com aviso quando fica desatualizado | Pronto |
| Pré-preenchimento (escopo, quantidade, endereços, despesas) | K5: uma vez, sem sobrescrever, mais o botão "Aplicar dados do projeto" | Pronto |
| Kick-off automático | K8: na ativação do projeto, pelo ID | Pronto |
| Alerta ⚠ no menu | K7 | Pronto |
| **Lista geral de todos os kick-offs** ao abrir a aba | A aba pede **primeiro o projeto** (`ProjectAreaPicker`) e mostra só os kick-offs dele | **Falta** |
| **Mensagem ao técnico** (modelo do Netlify, WhatsApp) | "Orientação técnica" é uma prévia **genérica** (lista de perguntas e respostas) só com Copiar | **Falta** |
| **Mensagem do grupo** | Pendências - Campo tem a tarefa "CRIAR GRUPO WHATSAPP PROJETO", sem mensagem | **Falta** |
| Pendências - Campo usando os dados do kick-off | Não lê o kick-off | **Falta** |
| Cronograma do Inventário sugerido pelos endereços do kick-off | O GAI ainda não tem a tela de cronograma | **Falta**, depende do cronograma |
| Editar o nome do item direto na linha | Só pelo gerenciador de modelos (nova versão) | Parcial |
| Arrastar colunas | — | Falta (antes registrado como "não portar") |
| Aviso "Dados atualizados por outro usuário" | Conflito de revisão só ao salvar | Parcial |
| Histórico | Histórico de alterações por kick-off (auditoria) | Pronto, de outro jeito (melhor que cópias da lista) |
| Check list - Cliente | Tipo `client_checklist` no mesmo módulo | Pronto |

**Resumo:** o formulário do kick-off já está em paridade. O que falta é:
- a entrada da aba, com a lista geral;
- as duas mensagens de WhatsApp;
- o uso dos dados do kick-off em Pendências - Campo e no Inventário;
- três comportamentos de tela: editar o item na linha, arrastar colunas e atualização automática.

## 4. Erros do Netlify encontrados nesta varredura

Estes erros são novos em relação à seção 10 do documento de 24/11.

| # | No Netlify | Problema | Correção proposta |
|---|---|---|---|
| N1 | A mensagem ao técnico e a mensagem do grupo de **Pendências - Campo** leem o período de campo da chave antiga `resumo-28:ini/fim`. O kick-off grava o PRAZO CAMPO em `resumo-38` desde a migração `_prazoV2`. | Kick-offs novos mostram o período "— a —" ou "XX/XX a XX/XX". | Usar sempre o **PRAZO CAMPO** do kick-off. |
| N2 | "03- Equipe" é preenchido com a resposta de **REUNIÕES DE REPORTE SEMANAL** (`resumo-31`). | Sai "Equipe: SIM". | Equipe vinda da coordenação de campo (técnicos do projeto) ou "a definir". |
| N3 | Há duas cópias da mensagem ao técnico (Kick-off e Pendências) com regras diferentes: equipe, ordem das etiquetas e chave do período. | O texto muda conforme a tela. | Um único gerador no servidor. |
| N4 | O kick-off do projeto é achado **pelo nome**, com casamento parcial ("contém"). | Um projeto pode pegar o kick-off de outro com nome parecido. | Vínculo pelo ID do projeto (o GAI já faz assim). |
| N5 | Valores fixos no texto: R$ 185,00, R$ 200,00, pagamento nos dias 10 e 25, horário 8:30–18h. | Regra financeira escondida. | A diária padrão já existe em Parâmetros financeiros (`default_daily_rate`). Acrescentar a diária de fim de semana/feriado e os dias de pagamento. |
| N6 | A edição das mensagens fica só no navegador de quem editou (`msg_tecnico_editada_v1`, `msg_grupo_editada_v1`). | Outro usuário não vê a versão editada. | Gravar no servidor, com revisão e histórico (como o e-mail). |
| N7 | O nome do item editado vale para kick-offs já concluídos e também para o Check list - Cliente. | Muda documentos fechados. | Mantém a decisão de 24/11 (I4): editar gera nova versão do modelo. |

## 5. Proposta de implementação (continuação do plano: K9 a K13)

Cada etapa é um commit, com testes no fim do lote. Os princípios da seção 0 do documento de 24/11 continuam valendo: isolamento por organização, uma permissão por ação, auditoria, revisão, validação no servidor, nada fixo de uma empresa no código e vínculo por ID.

### K9 — Lista geral de kick-offs na entrada da aba

**Back:** `GET /project-preparations?kind=kickoff`.
- Escopo: kick-offs da organização, só de projetos que o usuário pode ler.
- Busca por cliente ou projeto, sem diferenciar acentos.
- Filtro de situação e paginação.
- Ordem: em andamento primeiro.
- Campos: cliente, projeto, data, progresso de realizados "X de Y (Z%)" e situação.
- Permissão: `project-preparation:read`.

**Front:** a sub-aba Kick-off abre esta lista no lugar de "escolha o projeto".
- Painel "Kick-offs" com contador, busca e Ocultar/Mostrar.
- Colunas Cliente · Projeto · Data · Check list · Situação.
- ✓ Concluir e Reabrir na linha, com as regras atuais.
- A linha verde quando concluída.
- Clicar abre o kick-off do projeto.
- O alerta ⚠ leva a esta lista já filtrada em "Em andamento".

### K10 — Mensagem ao técnico

**Back:** texto da mensagem no **modelo versionado** da organização, como o e-mail.
- 14 tópicos e 16 orientações, com marcadores e condições.
- O servidor monta a mensagem a partir das respostas, sem as respostas fora de aplicabilidade.
- Valores tirados dos Parâmetros financeiros: diária padrão e os novos parâmetros da seção 4 (N5).
- Contato: FOCAL CAMPO e, sem ele, FOCAL PROJETO.
- Período: PRAZO CAMPO (N1). Equipe: N2.
- Edição gravada no kick-off (N6), com "Restaurar original" e aviso de desatualizada.
- Auditoria sem o texto, por causa dos dados pessoais.
- Permissões: `read` para gerar, `edit` para gravar a edição.

**Front:**
- Janela "Mensagem do projeto" com Restaurar original, Copiar, **WhatsApp** (`wa.me/?text=`, sem destinatário) e Fechar.
- O botão fica no kick-off, no lugar de "Orientação técnica", e em Pendências - Campo, na tarefa "PASSAR INFORMAÇÕES DO PROJETO PADRÃO VIA WHATSAPP".

### K11 — Mensagem do grupo

> **Como foi feito (12/12):** o texto ficou no modelo de **kick-off**, ao lado do e-mail e da mensagem ao técnico, e a edição é gravada no kick-off do projeto. Todos os dados da mensagem vêm do kick-off, e assim ela usa o mesmo mecanismo da K10.

**Back:**
- O texto (descrição do grupo, primeira mensagem e padrões de digitação) fica no modelo da coordenação de campo da organização.
- Os dados vêm do kick-off do projeto: empresa, endereços pelas unidades, período, despesas, quantidade, etiquetas e focal.
- Edição gravada por projeto, no servidor.

**Front:**
- Botão "Gerar mensagem do grupo" na tarefa "CRIAR GRUPO WHATSAPP PROJETO" de Pendências - Campo.
- Mesma janela da K10.

### K12 — Atalhos e comportamentos de tela

- **Editar item na linha:** clicar no texto do item abre a edição daquele item no modelo e publica uma nova versão. Ponto a decidir (D3): os kick-offs **em andamento** passam ou não para a nova versão.
- **Arrastar colunas:** a ordem fica gravada por usuário no navegador, como preferência de tela. O Netlify faz igual.
- **Atualização automática:** com a tela parada e nenhum campo em edição, recarregar a cada 15 s. Se a revisão mudou, mostrar "Dados atualizados por outro usuário." Nunca descartar o que está sendo digitado.

**Implementada em 13/12/2026:**
- **Editar item:** clicar no texto do item (com permissão de edição e kick-off em andamento) abre a janela "Editar item", com o texto original e "Restaurar texto original". Salvar publica uma nova versão do modelo. Os kick-offs em andamento desse modelo recebem o novo texto; os que estavam na versão anterior passam inteiros para a nova. Concluídos e excluídos não mudam. Cada kick-off alterado ganha um registro "Texto do item alterado no modelo" no histórico.
- **Arrastar colunas:** Nº, Realizado, Item, Grupo, Resposta e Observações; Ações fica sempre no fim. A ordem fica neste navegador, separada por usuário e organização.
- **Atualização automática:** a cada 15 s, só com a aba visível, sem campo com foco, sem janela aberta e sem gravação em andamento.

### K13 — Cronograma do Inventário (depende da tela de cronograma)

Entra quando o cronograma do Inventário for portado. As unidades do kick-off (item 07) viram as linhas sugeridas, com UF, cidade, quantidade prevista e contato do focal. Cada unidade é sugerida uma única vez, sem voltar depois de excluída. Fica registrado aqui para não ser esquecido.

## 6. Decisões para seguir

| # | Pergunta | Recomendação |
|---|---|---|
| D1 | A aba Kick-off abre a **lista geral** (como no Netlify) ou continua pedindo o projeto primeiro? | Lista geral (K9) |
| D2 | Mensagens: diária de fim de semana/feriado e dias de pagamento viram **Parâmetros financeiros**? | Sim (N5) |
| D3 | Ao editar o nome de um item, os kick-offs **em andamento** passam para a nova versão do modelo? Os concluídos nunca passam. | Sim, com aviso. Os concluídos continuam como foram fechados. |
| D4 | Ordem das etapas | K9 → K10 → K11 → K12. A K13 fica junto com o cronograma. |

**Decididas em 12/12/2026:** as três recomendações foram aceitas.
- **D1:** a aba abre a lista geral de kick-offs.
- **D2:** a diária de fim de semana/feriado e os dias de pagamento viram Parâmetros financeiros.
- **D3:** ao editar o nome de um item, os kick-offs em andamento passam para a nova versão, com aviso; os concluídos continuam como foram fechados.

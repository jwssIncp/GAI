# Validação do inventário: sistema antigo (Laravel) × GAI

**Data:** 30/11/2026

**Sistema antigo:** `C:\Users\Jonathan\Documents\Sistema Web Investor\investor`. É um Laravel com Blade e Livewire, e o código lido é o da branch em uso, igual a `main` no módulo GAI.

**GAI:** `gai-backend` (NestJS) e `gai-frontend` (React), na branch `feat/visual-netlify`.

**Como foi feito:** só leitura do código. Nada foi alterado e nenhum teste foi rodado nesta etapa. Os achados marcados como **confirmados** foram conferidos linha a linha.

Legenda:
- ✅ o GAI tem (igual ou melhor);
- ⚠️ o GAI tem em parte, ou com regra diferente;
- ❌ falta no GAI;
- 🚫 existe no antigo, mas **não deve ser copiado** (é bug ou falha de segurança).

---

## 1. Resumo

1. **O núcleo do inventário está no GAI, e mais robusto que no sistema antigo.** Itens, fotos, base contábil, conciliação por placa, exportação e API do app de campo funcionam com isolamento por organização, permissão por ação, auditoria e controle de versão no app. O sistema antigo não tinha nenhuma permissão na web, e a API do app era pública, sem login.
2. **Faltam no GAI as ferramentas de "limpeza" do inventário que o time usava na tela antiga:**
   - pendências de placa na web: furos, duplicadas e última placa por técnico;
   - edição e renomeação em massa;
   - filtros por coluna no estilo do Excel;
   - campo "Placa antiga 2" na web;
   - download das fotos em ZIP;
   - catálogo de descrições ligado aos itens;
   - vínculo manual livre entre item contábil e item físico.
3. **Há 12 erros confirmados no GAI.** Os mais graves:
   - a placa nova não é única no projeto em nenhum caminho de gravação;
   - salvar o formulário de um item registra como "alterados" todos os campos que não foram enviados;
   - a edição de pendência deixa resolver sem a permissão de resolver;
   - a conciliação e a avaliação não atualizam o status dos itens, então o "% avaliado" e os contadores do painel ficam errados.

---

## 2. Comparação funcionalidade a funcionalidade

### 2.1 Itens inventariados

| Funcionalidade (sistema antigo) | GAI | Situação |
|---|---|---|
| Lista de itens paginada, com miniatura e contagem de fotos | Projetos › Inventário › Itens inventariados, com colunas configuráveis e galeria no detalhe | ✅ |
| Busca livre (técnico, 3 placas, unidade, endereço, local, descrição, marca, modelo, série) | Busca por placas, descrição, marca, modelo e série. **Não busca em placa antiga 2, unidade, endereço, local, técnico nem ID externo** (o app busca) | ⚠️ |
| Filtro por coluna estilo Excel (valores distintos, vários valores, "(vazio)", datas por dia) | Só status, placa antiga, placa nova e descrição | ❌ |
| Ordenação por coluna, inclusive placa em ordem numérica | Ordenação parcial | ⚠️ |
| Destaque "Alterados" (editado depois de criado) | Não existe | ❌ |
| Coluna status: Conciliado, Conciliado placa ou Sobra física, vinda da conciliação | Status manual (`pending`, `evaluated`, ...); a conciliação não muda o status do item | ⚠️ (ver erro E9) |
| Criar item na web | ✅ com validação de valores e ano; bloqueado em projeto encerrado | ✅ |
| Editar item | ✅ todos os campos. No sistema antigo só 4 campos eram salvos | ✅ (ver erros E2, E4, E5 e E11) |
| **Placa antiga 2** (segundo modelo de plaqueta) | O banco e o app gravam, mas **a web não mostra, não edita e a API web não devolve** | ❌ |
| Aba Excluídos, com restauração individual e em lote | Desativar e reativar um item por vez; os desativados aparecem misturados na lista | ⚠️ |
| Edição em massa ("Alterar campo" nos selecionados) e exclusão em massa | Não existe | ❌ |
| Renomear valores em massa (ex.: unificar "SALA 1"/"Sala 01") | Não existe | ❌ |
| Autocomplete de descrição e unidade | Não existe | ❌ |
| Sequência (Investor_id) | Campo `sequence` existe | ✅ |
| Histórico de alterações | Auditoria gravada, **sem tela para consultar** | ⚠️ |

### 2.2 Fotos

| Sistema antigo | GAI | Situação |
|---|---|---|
| Fotos jpeg/png/gif até 2 MB, sem limite de quantidade | JPEG/PNG/WebP até 10 MB, **máximo de 3 por item**, envio direto ao S3 com verificação de hash e formato | ✅ (confirmar se o limite de 3 atende o campo) |
| Carrossel e preview | Galeria no detalhe do item | ✅ |
| **Download de todas as fotos do projeto em ZIP** | Não existe | ❌ |
| 🚫 Link público do ZIP sem login; o update pelo app apagava todas as fotos | Não copiar | — |

### 2.3 Pendências de placa (a aba "Pendências" do sistema antigo)

| Sistema antigo | GAI | Situação |
|---|---|---|
| **Furos de placa** (faixas faltantes na numeração da placa nova) | Só na API do app (`/mobile/.../plates/report`); **sem tela na web** | ❌ na web |
| Gerar "itens nulos" para preencher um furo | Não existe | ❌ (decisão de produto: ver seção 5) |
| Observação por faixa de furo | Não existe | ❌ |
| Placas novas duplicadas, com link para os itens | Só na API do app | ❌ na web |
| Placas antigas duplicadas (modelo 1 e 2) | Só na API do app | ❌ na web |
| Última placa por técnico | O relatório do app mostra o inventariante nas duplicadas, mas não a última placa por técnico | ❌ |
| — | **Pendências patrimoniais** (novo): cadastro, geração automática, severidade, resolver, ignorar e cancelar | ✅ só no GAI |

### 2.4 Avaliação

| Sistema antigo | GAI | Situação |
|---|---|---|
| "Avaliar" os selecionados: valor novo, valor usado e fonte | Avaliação individual e **em lote**, com prévia, confirmação idempotente e histórico | ✅ melhor |
| "% avaliado" = fonte preenchida e valor ≠ 0 | "% avaliado" = itens com status `evaluated`. **A avaliação não muda o status nem grava `new_value`/`used_value` no item** | ⚠️ (ver erro E9) |

### 2.5 Catálogo de ativos

| Sistema antigo | GAI | Situação |
|---|---|---|
| CRUD de descrições padronizadas | API completa por organização, com descrição única; **sem tela** | ⚠️ |
| Marcar na lista os itens com descrição fora do catálogo e adicionar com "+" | Catálogo não ligado aos itens | ❌ |

### 2.6 Base contábil e conciliação

No sistema antigo a aba "Conciliação" estava desligada na tela, mas o código funcionava.

| Sistema antigo | GAI | Situação |
|---|---|---|
| Importar base contábil (xlsx/xls/csv), com validação prévia de colunas | Importação de xlsx com lotes, erros por linha e reimportação que atualiza em vez de duplicar | ✅ melhor (não aceita xls/csv) |
| Modelo de planilha para download | Não existe | ❌ |
| Tabela contábil com busca, filtro de status, colunas por grupo e obs editáveis | ✅ com valor residual e classificação da sobra (NPI / ABRIR NF) | ✅ |
| Excluir linha / "limpar todos" | Desativar e reativar (sem exclusão física) | ✅ (mais seguro) |
| Vínculo manual pelo Código Investor, 1:1 | Só pelas sugestões da conciliação assistida, que propõe os pares | ⚠️ |
| Conciliação manual em lote, N contábeis × N físicos | Não existe | ❌ (no sistema antigo pareava pela ordem de clique: refazer com regra melhor) |
| Conciliação automática por placa, com prévia | Conciliação por placa em sessões, com execuções numeradas e guardadas, consolidação e conciliação assistida (série, descrição, local) | ✅ melhor |
| Exportar base contábil | `inventory_accounting_items_xlsx` e `reconciliation_xlsx` | ✅ |

### 2.7 Exportação e backup

| Sistema antigo | GAI | Situação |
|---|---|---|
| Exportar itens em Excel | Exportações em segundo plano (itens, itens com avaliação, conciliação, contábil, pendências, lotes, backup) | ✅ melhor |
| Exportação respeita os filtros da tela | Não respeita, nem no sistema antigo nem no GAI | ⚠️ (melhoria) |
| **Backup automático diário** de cada projeto | Só backup manual (`project_backup_xlsx`); o GAI não tem rotina agendada | ⚠️ |

### 2.8 App de campo (API)

| Sistema antigo | GAI | Situação |
|---|---|---|
| Login do inventariante (JWT) | Login, refresh com rotação e revogação, logout, `/me` | ✅ melhor |
| 🚫 `/api/gai/*` público: qualquer pessoa cria, altera e apaga itens | Tudo exige login, vínculo ativo e permissão | ✅ |
| Criar, atualizar e excluir item | Upsert por `external_item_id`, com controle de versão (409 em conflito), idempotente | ✅ melhor |
| Sincronização incremental | Cursor por versão, inclui excluídos | ✅ melhor (o antigo não devolvia exclusões) |
| `check_placa` | `plates/check` (o do sistema antigo sempre respondia "não existe") | ✅ |
| Pendências de placa (furos e duplicadas) | `plates/report` | ✅ |
| Autocomplete de descrições e localizações do projeto | Não existe | ⚠️ (o app pode tirar dos itens sincronizados; confirmar com quem mantém o app) |
| Despesa de campo com foto | Despesas pelo app | ✅ (fora do escopo) |

### 2.9 Projetos, inventariantes e indicadores

| Sistema antigo | GAI | Situação |
|---|---|---|
| Lista de projetos com nº de itens e % avaliado | Painel Geral e Resumo do projeto | ✅ |
| Dashboard: total, % avaliado, inventariantes do projeto | Resumo e Dashboard com status, imagens, contábil, conciliação, pendências, linha do tempo, unidades e produtividade | ✅ melhor |
| Cadastro de inventariantes e vínculo com o projeto | Inventariantes, com vínculo por período | ✅ |

---

## 3. O que só o GAI tem

Estas funcionalidades não existem no sistema antigo:

- **Segurança:** isolamento por organização, permissão por ação (inclusive no app), auditoria das alterações e controle de versão na sincronização.
- **Sessões e rodadas de inventário**, com observações de campo, evidências (fotos), reinventário de item e importação de observações por XLSX.
- **Conciliação:**
  - histórico de execuções guardado;
  - consolidação com decisão (aceitar, corrigir ou rejeitar);
  - **conciliação assistida** por placa, série e semelhança de descrição e local, com alertas e decisão auditada.
- **Base contábil:** valor residual, classificação de sobra contábil (NPI / ABRIR NF) e reimportação sem duplicar.
- **Avaliação:** avaliação patrimonial **em lote**, com prévia e histórico por item.
- **Pendências patrimoniais**, com tipos, severidade, geração automática e vínculo com o checklist de campo.
- **Histórico de placas** do item.
- **Sessões de importação pelo app**, com pacotes idempotentes, reprocessamento e erros por linha.
- **Exportações em segundo plano** com permissão por conteúdo, e o export da conciliação com uma aba por situação.
- **Pedidos de compra de placas**, no Financeiro.
- **Indicadores de produtividade** e de unidades que pedem atenção.

---

## 4. Erros e inconsistências no GAI

### Confirmados

| # | Gravidade | Problema | Onde | Correção proposta |
|---|---|---|---|---|
| E1 | **Alta** | **A placa nova não é única no projeto.** Nem a web, nem o app, nem a importação verificam. Dois inventariantes offline podem gravar a mesma placa em itens diferentes; as duplicadas só aparecem no relatório do app | `inventory-item.entity.ts:24` (índice não único e sem projeto); `create-`/`update-inventory-item.use-case.ts`; `mobile-items.service.ts` (`upsertTx`); `import-sessions.service.ts` (`applyItem`) | Validar a placa dentro da transação que já trava o projeto e devolver 409 "Placa já usada neste projeto". No banco: índice único por projeto e placa, desconsiderando itens desativados, com solução portável entre SQLite e MySQL. **Decidido em 30/11/2026: manter sem bloqueio, como no sistema antigo.** A correção sugerida não será feita. |
| E2 | **Alta** | **Salvar o item registra todos os campos não enviados como alterados.** A auditoria fica cheia de "valor → vazio", o atalho "nada mudou" nunca funciona e a resposta volta sem campos (inclusive `status`) | `inventory-items/domain/entities/inventory-item.ts:95` (`key in fields`), com o formulário removendo campos vazios | Ignorar campos `undefined` na entidade, como já faz o item contábil |
| E3 | **Alta** | **Pendências: o PATCH aceita `status: resolved/ignored/cancelled`.** Quem só tem `inventory-pending-issues:update` resolve sem a permissão `resolve` e sem as notas obrigatórias. Também permite editar pendência encerrada, e tem o mesmo defeito do E2 | `inventory-pending-issue.ts:87`; `inventory-pending-issues.service.ts:179`; `inventory-pending-issue-inputs.ts:85` | Aceitar no PATCH só `open`/`in_review`; recusar edição de pendência encerrada; corrigir como no E2 |
| E4 | Média | **O PATCH do item aceita status `inactive`/`removed` sem a permissão de desativar** e edita item já desativado. O item fica "inativo" mas continua vivo para o app | `inventory-item-inputs.ts:123`; `update-inventory-item.use-case.ts:43`; select do `InventoryItemForm.tsx:82` | Restringir o status do PATCH aos estados operacionais; 409 para item desativado; tirar as duas opções do formulário |
| E5 | Média | **Edição pela web sem controle de concorrência.** O escritório pode sobrescrever o que o app acabou de gravar. Vale para itens, itens contábeis, pendências e pedidos de placas | use cases e services de update | Enviar a versão esperada (`sync_seq` no item) e devolver 409 quando mudou |
| E6 | Média | **Reimportar a base contábil zera o status** dos itens (ex.: `ignored` volta a `pending`), mexe em itens desativados e aceita `status=inactive` na planilha sem a permissão de desativar | `accounting-import-parser.service.ts:231`; `inventory-accounting-items.service.ts:120`; repositório `findByNaturalKey` com `withDeleted()` | Não sobrescrever o status na reimportação; pular itens desativados com erro na linha; não aceitar `inactive`/`matched` da planilha |
| E7 | Média | **Uploads de XLSX sem limite de tamanho** (base contábil e observações físicas); a base contábil também não tem limite de linhas | `inventory-accounting-items.controller.ts:65`; `import-sessions.controller.ts:174` | `limits.fileSize` como nos outros módulos (`IMPORT_MAX_BYTES`) e limite de linhas |
| E8 | Média | **A consolidação manual permite vincular duas vezes** o mesmo item físico ou contábil, por exemplo rodando a conciliação de novo. A assistida já impede isso | `inventory-operations.service.ts:1142` (`recordConsolidation`) | Recusar quando já houver consolidação aceita para o mesmo item físico ou contábil no projeto |
| E9 | Média | **Os status nunca são atualizados pelos processos.** A conciliação não marca o contábil como `matched` e a avaliação não marca o físico como `evaluated` nem grava os valores no item. Resultado: o "% avaliado" e os contadores do painel ficam em zero, a lista não mostra se o item está conciliado, e **um item contábil já consolidado pode ser classificado como sobra** | `inventory-operations.service.ts` (consolidação), `valuation-batch.service.ts`; regra em `inventory-accounting-items.service.ts:295`; painel em `typeorm-project-summary.repository.ts:242` | Ao consolidar, marcar o contábil como `matched`, com auditoria. Ao avaliar, gravar valores e fonte e marcar `evaluated`, ou calcular o "% avaliado" pela existência de avaliação, como no sistema antigo. **Decisão sua: ver seção 5** |
| E10 | Baixa | **Textos em inglês visíveis:** "Invalid row", "N of M item(s) failed" e erros crus do banco na coluna Mensagem das importações | `inventory-accounting-items.service.ts:151`; `import-sessions.service.ts:738` e `:1548` | Mensagens em pt-BR e mensagem genérica para erro técnico |
| E11 | Baixa | **Não dá para apagar um campo do item:** esvaziar a placa nova e salvar não envia nada, e a placa antiga continua sem aviso | `InventoryItemForm.tsx:94` (`clean`) | Na edição, enviar `null` nos campos esvaziados |
| E12 | Baixa | **Pedido de placas: enviar `null`** em fornecedor ou data causa erro 500 | `asset-tags.service.ts:384` e `:396` | Validar `null` explicitamente |

### Prováveis (indício forte, não provado até o fim)

- **Lote contábil pode ficar "processando" para sempre** se a planilha estiver corrompida: não há try/finally (`inventory-accounting-items.service.ts:84`).
- **Trocar o ID externo pela web** faz o próximo envio do app criar um item duplicado. Sugestão: bloquear a troca em itens que vieram do app.
- **Limite de 3 fotos pode ser furado** com pedidos simultâneos. O reenvio do pedido pelo app cria outra imagem pendente.
- **A consolidação aceita sessão cancelada.**
- **A classificação de sobra contábil em lote não usa transação**: uma falha no meio grava só parte.
- **A geração de pendências usa a placa contábil**, e a conciliação usa a "placa nova do inventário" antes dela. Os dois podem discordar sobre o mesmo item.
- **Tipos de sessão de importação** (`accounting_items_import`, `images_import`, ...) são só rótulos: qualquer tipo grava itens físicos.
- **Perfil de campo** sem `inventory-pending-issues:read` e sem as chaves de despesas que o app declara usar. Isso já está no `docs/mapeamento-funcionalidades-ocultas-2026-11-25.md`.

### Verificado e correto

- **Sem vazamento entre organizações ou projetos:** todos os caminhos lidos conferem a organização e o projeto, inclusive o app.
- **Permissão no servidor:** cada endpoint de inventário exige a sua chave, e o frontend esconde as ações.
- **Fotos:** tipos permitidos, tamanho, caminho seguro e conferência de hash.
- **App:** a sincronização é idempotente e serializada por projeto, com conflito de versão. A conciliação assistida é idempotente e tem reservas únicas.

---

## 5. Decisões

### Registro de 30/11/2026

1. **Placa duplicada: decidido manter como hoje, sem bloqueio.** A sugestão de bloquear na web e na importação não foi aceita. O GAI continua aceitando placa repetida em todos os canais, e a duplicidade é tratada depois, pelas pendências.
   - **Como o sistema antigo trata hoje:** a duplicidade nunca é bloqueada.
     - A web grava sem conferir.
     - O app grava sem conferir. A consulta `check_placa` olha um campo antigo que sempre está vazio, então sempre responde "não existe".
   - As duplicadas só aparecem depois, na aba Pendências.
     - Na web, só as placas numéricas, e as antigas modelo 1 e 2 separadas.
     - No app, as duas placas antigas juntas, e as alfanuméricas também.
2. **"% avaliado": decidido e implementado.**
   - A avaliação (individual ou em lote) grava o valor novo e o valor usado no item. Grava só os valores informados.
   - O item que estava "pendente" passa para "avaliado". As situações de problema (divergente, não encontrado, duplicado) continuam como estão.
   - A fonte e a data ficam na avaliação, que é o histórico do item. A exportação "itens com avaliação" mostra as duas.
   - Tudo entra na auditoria do item (operação `VALUATION`) e sobe a versão de sincronização do app.
   - Consolidar um par físico × contábil, aceito ou corrigido, marca o item contábil como "conciliado", também com auditoria. Rejeitar não muda nada.
3. **Furos de placa: decidido e implementado.**
   - "Gerar pendências" agora também cria uma pendência **Furo de placa** para cada faixa sem uso entre duas placas novas numéricas de itens ativos. Nenhum item é criado.
   - A pendência só é resolvida com justificativa.
   - Uma faixa já registrada não é gerada de novo, nem quando o furo diminui depois.
   - Nesta mudança, os títulos gerados ganharam acento.
   - O tipo antigo `missing_plate` agora aparece como **"Item sem placa"**. A tela o chamava de "Furo de placa", o que estava errado.
4. **Limite de 3 fotos por item: mantido.**

### Texto original das decisões (antes da resposta)

1. **Placa duplicada (E1):** bloquear a gravação (409), ou aceitar e gerar automaticamente uma pendência "item duplicado"?
   - Bloquear é mais seguro para os dados.
   - Aceitar é mais tolerante ao trabalho offline: o app gravaria e o escritório resolveria depois.
   - Sugestão: **bloquear na web e na importação, e aceitar do app gerando pendência**, para não perder contagem feita offline.
2. **Status e "% avaliado" (E9):** voltar à regra do sistema antigo (avaliado = tem fonte e valor) calculada a partir das avaliações, ou fazer a avaliação marcar o item como `evaluated`?
   - Sugestão: a avaliação grava valores e fonte no item e marca `evaluated`. A consolidação marca o contábil como `matched`. A lista de itens mostra a situação da conciliação (Conciliado / Sobra física).
3. **"Gerar itens nulos" para furos de placa:** no sistema antigo, isso criava itens vazios só para fechar a numeração.
   - Sugestão: **não copiar.** No lugar, registrar o furo como pendência "sem placa / faixa não utilizada", com observação. Assim o furo fica justificado sem inventar bens.
4. **Limite de 3 fotos por item:** está adequado ao trabalho de campo? O sistema antigo não tinha limite.

---

## 6. Ordem sugerida das correções

1. **Erros (lote 1, só backend e formulário):** E2, E3, E4, E11, E10, E12 e E7. São pequenos e independentes. **Feito em 30/11/2026:**
   - **E2:** campo não enviado não conta como alteração, no item e na pendência.
   - **E3:** a edição de pendência só aceita aberta ou em análise e recusa (409) pendência encerrada. A tela desabilita o botão Editar nesses casos.
   - **E4:** cadastro e edição do item não aceitam inativo nem removido (400). Item desativado ou removido não é editado (409). A tela tirou as duas opções e desabilita o botão Editar.
   - **E7:** XLSX da base contábil e das observações físicas limitado a 20 MB, com mensagem em português. A base contábil aceita até 100.000 linhas. Arquivo corrompido é recusado antes de abrir o lote, o que também resolve o "lote processando para sempre".
   - **E10:** mensagens das importações em português. Erro técnico do banco vira uma mensagem genérica.
   - **E11:** na edição, um campo esvaziado vai como `null` e apaga o valor.
   - **E12:** `null` em projeto, data, fornecedor ou quantidade na edição do pedido de placas devolve 400.
2. **Integridade (lote 2):** E5 (versão nas edições da web), E6 (reimportação contábil) e E8 (consolidação duplicada). **Feito em 30/11/2026:**
   - **E5:** as edições de item, item contábil, pendência e pedido de placas enviam `expected_updated_at`. Se o registro mudou depois que a tela o abriu, a API devolve 409 e a tela mostra o aviso para recarregar. O campo é opcional, para não quebrar outros clientes.
   - **E6:** a reimportação contábil não muda a situação de um bem que já existe. Bem desativado vira erro na linha ("reative antes"). A planilha não pode trazer `matched` nem `inactive`, e célula vazia não força `pending`.
   - **E8:** a consolidação aceita ou corrigida é recusada (409) quando o mesmo bem físico ou contábil já está em outra consolidação aceita no projeto. Rejeitar continua permitido.
3. **Status e indicadores (lote 3):** E9, conforme a decisão 2.
4. **Funcionalidades que faltam (lote 4):**
   1. tela **Pendências de placa** na web: furos, duplicadas novas e antigas, última placa por técnico; reaproveitar o `plates/report` do app;
   2. **Placa antiga 2** na web: lista, filtro, busca, formulário e resposta da API;
   3. **filtros por coluna** com valores distintos, busca em unidade, endereço, local e técnico, e exportação respeitando os filtros;
   4. **edição em massa e renomear valores**, com lista fechada de campos, permissão própria, prévia do nº de itens afetados e auditoria;
   5. **download das fotos em ZIP**, como tipo de exportação em segundo plano e com link autenticado;
   6. **tela do catálogo** e aviso de "descrição fora do catálogo" na lista;
   7. **vínculo manual** entre item contábil e físico, 1:1, com auditoria;
   8. **modelo de planilha** contábil para download;
   9. **consulta da auditoria** (histórico de alterações) no detalhe do item;
   10. backup automático diário, se você quiser manter a rotina do sistema antigo.

   **Andamento em 30/11/2026:**
   - **Feito, item 1:** tela **Pendências de placa** em Inventário. Mostra furos na numeração (com faixa opcional), placas novas repetidas, placas antigas repetidas (modelo 1 e 2 juntas) e a última placa nova por técnico. O relatório agora é um serviço só, usado pelo app e pela web.
   - **Feito, item 2:** **placa antiga 2** na API, na lista (coluna opcional), no detalhe, no formulário, no filtro de placa antiga (procura nas duas) e na exportação de itens. A busca também procura em unidade, endereço e localização.
   - **Feito, item 6:** tela **Catálogo de bens** em Administração, para cadastrar, editar, desativar e reativar. A lista de itens marca **"Fora do catálogo"** quando a organização tem catálogo e a descrição não está nele (sem acento e sem diferenciar maiúsculas).
   - **Feito, item 7:** **vínculo manual** no detalhe do bem contábil. Grava a placa nova, a descrição e a localização do item físico, que são os campos usados pela conciliação. É 1 para 1 (409 se o item físico já está em outro bem), dá para desfazer, tem auditoria e a permissão nova `inventory-accounting-items:link`.
   - **Feito, item 8:** botão **Baixar modelo** na importação contábil. A planilha tem uma linha de exemplo e uma aba de instruções, e é aceita pela própria importação.
   - **Feito, item 9:** **histórico de alterações** no detalhe do item (quem, o quê antes e depois, quando), com a permissão nova `inventory-items:history`.
   - **Permissões novas:** o sync acrescenta as chaves ao catálogo, mas não as dá a nenhum perfil existente. Os administradores precisam marcá-las em Perfis e acessos.
   - **Feito, item 3:** filtros por coluna na lista de itens (unidade, endereço, localização, marca, modelo, fonte e técnico), com os valores existentes, a quantidade de cada um e a opção "(vazio)". A exportação de itens e o "todos do filtro" da avaliação em lote passaram a usar exatamente os mesmos filtros da lista. Antes, a avaliação em lote tinha filtros próprios que já divergiam da lista. O job de exportação guarda os filtros (migration aditiva `1796500000001`, coluna `item_filters`).
   - **Feito, item 4:** botão **Editar em massa** com dois modos: os itens do filtro atual, ou **Renomear valor** de uma coluna. Tem lista fechada de campos, prévia obrigatória com o número de itens, confirmação recusada se o número mudou, até 5.000 itens, itens desativados de fora, auditoria por item, nova versão para o app e a permissão nova `inventory-items:bulk-update`.
   - **Feito, item 5:** botão **Baixar fotos (ZIP)** com os filtros da lista. Uma pasta por item ("placa - descrição #id"), até 10.000 fotos e auditoria de cada foto. Tem a permissão nova `inventory-item-images:export-zip`, além da leitura e do download de imagens.
     - Mudança em relação à proposta: o ZIP não é uma exportação em segundo plano. As exportações ficam guardadas no banco, com limite de 16 MB, o que não serve para fotos. O ZIP é montado enquanto é baixado, lendo uma foto por vez do armazenamento, no mesmo padrão do ZIP de comprovantes das despesas.
   - **Feito, item 10:** backup diário dos projetos em rascunho, ativos ou pausados, a partir das 02:00 de Brasília (`PROJECT_BACKUP_HOUR`). Cria a exportação "backup do projeto" como Sistema, e o arquivo aparece em Exportações por 30 dias (`PROJECT_BACKUP_RETENTION_DAYS`). Desliga com `PROJECT_BACKUP_DAILY=false`. Não repete o mesmo projeto no mesmo dia, mesmo com várias instâncias da API.
     - Do sistema antigo não foi copiado o defeito em que só os últimos 500 itens ficavam no backup. Também não foi copiada a guarda sem prazo, que acumula arquivos para sempre.
     - **Atenção:** cada backup fica no banco, com limite de 16 MB por arquivo. Um projeto maior que isso falha no backup, que fica registrado como falha em Exportações.
   - **Permissões novas deste lote:** `inventory-items:history`, `inventory-accounting-items:link`, `inventory-items:bulk-update` e `inventory-item-images:export-zip`. O sync as acrescenta ao catálogo sem dar a nenhum perfil, então os administradores precisam marcá-las em Perfis e acessos.
   - **Não verificado:** a migration `1796500000001` só foi validada no SQLite dos testes, não no MySQL. Nada foi conferido no navegador.

---

## 7. O que **não** trazer do sistema antigo

- API do app sem autenticação, e busca de placa em todos os projetos.
- Edição e renomeação em massa aceitando qualquer coluna, sem lista de campos permitidos (risco de SQL injection).
- Download de arquivos sem sanitizar o caminho, e link público do ZIP de fotos.
- Update do app que apaga todas as fotos, e exclusão que apaga os arquivos (o item restaurado volta sem fotos).
- Valores gravados ora em centavos, ora em texto cru, e `sequence` calculado de três formas diferentes.
- Conciliação manual que pareia os itens pela ordem de clique, e um item físico recebendo vários contábeis.
- Rota de "pendências" que cria itens no servidor como efeito colateral.
- Backup diário que sobrescreve o arquivo a cada lote, ficando só com o último.

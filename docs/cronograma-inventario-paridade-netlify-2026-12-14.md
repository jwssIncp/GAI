# Cronograma do Inventário: análise do Netlify e proposta no GAI (inclui a K13)

Data: 14/12/2026 · Branch: `feat/visual-netlify`

Continua o documento `docs/kickoff-paridade-netlify-2026-12-12.md`. A etapa K13 do kick-off (as unidades do kick-off entram como sugestão no cronograma) dependia desta tela. Por isso o cronograma e a K13 são planejados juntos aqui.

## 1. Fonte analisada

- `paineis/inventario.html` do pacote `deploy-6b1c70120e8346b6c0f104d7.zip`, que é idêntico a `dashboards/inventario.html`. O trecho do cronograma fica nas linhas 425–470 (tela) e 4744–5240 (comportamento).
- `paineis/kickoff.html`: como o item 07 (endereços) e o FOCAL PROJETO são gravados.
- `paineis/historico_versoes.html`: o histórico de versões do cronograma.

## 2. Como o cronograma funciona no Netlify

### 2.1 Onde fica

É um painel "Cronograma" dentro da ferramenta de Inventário do projeto, na seção Consolidado. Mostra o contador de linhas e o nome do projeto. Os botões do topo são ↶ Desfazer, ↷ Refazer, Restaurar sugestão e Ocultar/Mostrar.

### 2.2 Colunas

| Coluna | Observação |
|---|---|
| Seleção | Caixa por linha, mais "marcar todas" no cabeçalho (marca só as linhas visíveis com o filtro; o 2º clique desmarca) |
| Código Investor | Número sequencial fixo da linha (01, 02…). Não muda ao mover nem ao excluir outras linhas. Embaixo, uma barrinha com a cor da situação. É também a alça para arrastar a linha |
| Código Cliente | Texto livre |
| Empresa | Texto livre |
| Endereço | Texto livre |
| UF | Texto, mostrado em maiúsculas |
| Cidade | Texto livre |
| Quantidade prevista | Texto alinhado à direita |
| Quantidade encontrada | Texto alinhado à direita |
| Data início | Campo de data |
| Data final | Campo de data |
| Contato | Texto livre |
| Telefone | Texto livre |
| Técnico Investor | Texto livre |
| Ações | Botão ✕ "Remover linha" |

Todas as células são editáveis direto na tabela.

### 2.3 Situação da linha

Quatro situações, cada uma com a sua cor de fundo:
- **Aguardando:** sem cor, barrinha cinza. É a situação das linhas novas.
- **Em andamento:** amarelo.
- **Concluído:** verde.
- **Cancelado:** vermelho claro.

A situação só muda em lote: ao selecionar linhas, aparece a faixa "N linha(s) selecionada(s) · Marcar como: Concluído / Em andamento / Aguardando / Cancelado". A faixa também tem "Limpar conteúdo", que apaga os campos das linhas e mantém a situação. As duas ações pedem confirmação.

### 2.4 Edição

- **Confirmação de cada alteração:** ao sair de uma célula alterada aparece "Confirmar alteração? De: … Para: …". Se a pessoa cancela, volta o valor anterior.
- **Limpar uma célula:** Esc (ou Ctrl+Delete/Backspace) limpa a célula, com a confirmação "Confirmar limpeza da célula?".
- **Colar em série:** colar várias linhas de texto (copiadas do Excel, por exemplo) numa célula preenche a mesma coluna para baixo, criando linhas se faltar. Nas colunas de data, aceita dd/mm/aaaa, aaaa-mm-dd e o número de data do Excel, e funciona mesmo com uma data só.
- **+ Adicionar linha:** cria uma linha vazia em Aguardando no fim.
- **Remover linha:** pede "Remover esta linha do cronograma?".
- **Arrastar linha:** pela coluna Código Investor; uma linha azul mostra onde ela vai cair. Arrastar desfaz a ordenação por coluna.

### 2.5 Busca, filtro, ordenação e layout

- **Busca:** "Buscar em qualquer coluna…", sem diferenciar acentos e maiúsculas.
- **Filtro:** "Status: todos / Aguardando / Em andamento / Concluído / Cancelado", com o botão Limpar filtros. Com filtro, o contador mostra "X de Y".
- **Ordenação:** clicar no título da coluna ordena (crescente, decrescente, sem ordem). As quantidades são ordenadas como número; o resto, como texto em português, com números em ordem natural.
- **Largura das colunas:** arrastando a borda do título (mínimo de 46 px). Fica guardada no navegador, valendo para todos os projetos.
- **Barra de rolagem horizontal também no topo** da tabela, sincronizada com a de baixo. A tabela tem altura máxima de 62% da tela e cabeçalho fixo.
- **Ocultar/Mostrar** esconde a tabela e os filtros.
- **Vazio:** "Nenhum endereço cadastrado no Kick-off deste projeto."

### 2.6 Desfazer e refazer

Desfazer/Refazer pelos botões ou Ctrl+Z / Ctrl+Y (Ctrl+Shift+Z), com o foco no painel. Guarda até 60 passos. A digitação seguida (pausas de até 500 ms) conta como um passo só.

### 2.7 Sugestão a partir do kick-off (é a K13)

Ao abrir o cronograma, os endereços do item 07 do kick-off do projeto entram como linhas:
- **Empresa:** o cliente do kick-off.
- **Endereço:** o texto do endereço.
- **UF:** a última sigla de estado encontrada no texto.
- **Cidade:** o trecho antes de "/UF" ou "- UF".
- **Quantidade prevista:** a quantidade do endereço.
- **Contato e Telefone:** o FOCAL PROJETO.
- **Situação:** Aguardando.

Cada endereço entra **uma única vez**: o Netlify guarda a lista do que já sugeriu, e o que foi apagado ou alterado no cronograma não volta. Endereços acrescentados depois ao kick-off entram na próxima abertura.

**Restaurar sugestão** apaga o cronograma inteiro e a lista do que já foi sugerido, e monta de novo a partir do kick-off. Não pede confirmação.

### 2.8 Compartilhamento

O cronograma inteiro é um bloco só por projeto (`crono_inv_v1::<projeto>`), guardado no navegador e enviado ao servidor 0,7 s depois de cada alteração. A cada 15 s, com a aba visível e sem foco no painel, a tela busca a versão do servidor. O "Histórico de versões" do Netlify mostra as versões desse bloco como "Cronograma · <projeto>".

## 3. Erros e riscos do Netlify que não devem ser copiados

1. **Uma alteração apaga a de outra pessoa.** O cronograma é gravado inteiro: se duas pessoas editam ao mesmo tempo, a última gravação substitui a outra, sem aviso. Desfazer também regrava o bloco inteiro e pode apagar o que outra pessoa fez nesse meio-tempo.
2. **Projeto achado pelo nome.** O kick-off é encontrado comparando o nome do projeto (ou do cliente). Dois projetos com nomes parecidos se misturam, e renomear o projeto desliga a sugestão.
3. **UF e cidade adivinhadas no texto.** Um endereço sem "/UF" fica sem cidade, e "SP" no meio do nome da rua vira a UF.
4. **"Limpar conteúdo" troca o Código Investor.** A linha limpa perde o número e recebe um novo, o maior + 1, embora o código devesse ser fixo.
5. **"Restaurar sugestão" apaga tudo sem perguntar**, inclusive as quantidades encontradas, as datas e as situações lançadas.
6. **Quantidades como texto.** "1.200", "1200" e "mil e duzentos" são aceitos igualmente.
7. **Sem registro de quem alterou o quê.** O histórico mostra só versões inteiras do bloco.

## 4. O que o GAI já tem

- **Não existe cronograma** no GAI: nem tabela, nem tela. A pergunta "CRONOGRAMA" do kick-off de referência é oculta, como no Netlify.
- **Inventário:** o grupo "Inventário" do projeto tem as abas Itens inventariados, Pendências de placa e Importações (`projectNavigation.ts`). A conciliação físico-contábil fica num grupo próprio.
- **Unidades:** o item 07 do kick-off do GAI ("ENDEREÇOS") é melhor que o do Netlify. Ele não é texto livre: é uma lista de **unidades da empresa do cliente** com a quantidade (`unit_allocations`: `{unit_id, quantity}`), pré-preenchida com as unidades do projeto. Cada unidade tem nome, endereço, número, cidade e UF em campos separados (`company_units`). Assim, UF e cidade não precisam ser adivinhadas.
- **FOCAL PROJETO:** pergunta do tipo contato (`{name, phone}`).
- **Padrão de edição com controle de concorrência:** Pendências - Campo e o kick-off usam uma coluna `revision`, e a gravação é recusada com 409 quando outra pessoa alterou antes.
- **Atualização automática de 15 s:** existe desde a K12 (`useAutoRefresh`).
- **Ordem de colunas por usuário:** `useViewState`, também da K12.
- **Permissões:** o catálogo fica em `permissions.seed.ts`. A sincronização só acrescenta chaves e nunca altera perfis.

## 5. Proposta de implementação

### 5.1 Onde fica

Uma aba nova **"Cronograma"** no grupo Inventário do projeto (`/app/projects/:projectId/inventory-schedule`), ao lado de Itens inventariados. No GAI o Inventário é dividido em abas, e o cronograma não depende das planilhas da conciliação.

### 5.2 Dados (backend: módulo novo `inventory-schedule`)

- **`inventory_schedules`:** um por projeto. Guarda a organização, o projeto, o próximo Código Investor, a revisão da ordem das linhas e a lista das unidades do kick-off já sugeridas.
- **`inventory_schedule_rows`:**
  - Código Investor: inteiro fixo, nunca reaproveitado;
  - posição;
  - Código Cliente, Empresa, Endereço, UF, Cidade, Contato, Telefone e Técnico: texto;
  - Quantidade prevista e encontrada: número inteiro;
  - Data início e Data final: data;
  - situação;
  - a unidade do kick-off de origem, quando houver;
  - `revision` **por linha**.
- **`inventory_schedule_audit_logs`:** quem fez, quando, o quê e o valor antes e depois.
- Tipos portáveis entre SQLite e MySQL, como no resto do sistema.

**Concorrência por linha.** Cada alteração grava só a linha mexida e confere a revisão dela. Duas pessoas editando linhas diferentes não se atrapalham. Na mesma linha, a segunda gravação é recusada com o aviso "Esta linha foi alterada por outro usuário" e a tela recarrega. Isso corrige o erro 1.

### 5.3 Rotas

| Rota | Faz |
|---|---|
| `GET /projects/:id/inventory-schedule` | Linhas, revisão e data da última alteração. Na primeira leitura de quem pode editar, acrescenta as unidades novas do kick-off (5.5) |
| `POST .../rows` | Adiciona linhas: uma vazia ou várias (colar em série) |
| `PATCH .../rows/:rowId` | Altera campos de uma linha, com a revisão da linha |
| `DELETE .../rows/:rowId` | Remove a linha, com a revisão |
| `POST .../rows/bulk` | Situação em lote ou Limpar conteúdo, com as revisões das linhas |
| `PUT .../order` | Nova ordem (arrastar), com a revisão da ordem |
| `POST .../restore-suggestion` | Restaurar sugestão (5.5) |
| `GET .../history` | Histórico de alterações |

Todas as rotas filtram pela organização do usuário e recusam projetos encerrados para edição, como as demais telas do projeto.

### 5.4 Tela (frontend)

Tudo o que está na seção 2, com a aparência do GAI:
- tabela com as 15 colunas, cores de situação, seleção e faixa de ações em lote;
- edição na célula com a confirmação "De/Para", Esc para limpar e colar em série (inclusive datas);
- adicionar, remover e arrastar linhas;
- busca, filtro de situação, ordenação por coluna, largura das colunas guardada por usuário, barra de rolagem no topo, Ocultar/Mostrar;
- Desfazer/Refazer com Ctrl+Z / Ctrl+Y (5.6);
- atualização automática a cada 15 s, com o aviso "Dados atualizados por outro usuário.";
- botão **Histórico**, que substitui o histórico de versões do Netlify.

As quantidades passam a aceitar só números inteiros (erro 6). O Código Investor nunca muda, nem em "Limpar conteúdo" (erro 4).

### 5.5 K13: sugestão a partir do kick-off

- O kick-off é achado pelo **id do projeto**, não pelo nome (erro 2).
- Cada unidade do item 07 vira uma linha:
  - **Empresa:** o cliente do projeto, como no Netlify;
  - **Endereço:** endereço e número da unidade;
  - **UF e Cidade:** os campos da unidade, sem adivinhar no texto (erro 3);
  - **Quantidade prevista:** a quantidade informada no kick-off;
  - **Contato e Telefone:** o FOCAL PROJETO;
  - **Situação:** Aguardando.
- **Uma única vez:** a unidade fica registrada como sugerida. Apagar a linha não a traz de volta, como no Netlify. Unidades acrescentadas depois ao kick-off entram na próxima abertura.
- **Restaurar sugestão:** pede confirmação dizendo quantas linhas serão apagadas (erro 5). Depois apaga as linhas e a lista do que já foi sugerido e monta de novo pelo kick-off. Fica no histórico.

### 5.6 Desfazer e refazer

Cada ação da pessoa (alterar, limpar, colar, adicionar, remover, mudar situação, arrastar) entra numa pilha no navegador, com até 60 passos. Desfazer envia ao servidor a ação contrária, com as revisões atuais. Se outra pessoa alterou a mesma linha depois, o desfazer é recusado com aviso, e nada do que ela fez se perde. A pilha vale enquanto a tela estiver aberta, como no Netlify.

### 5.7 Permissões

Duas permissões novas: **`inventory-schedule:read`** (ver) e **`inventory-schedule:edit`** (editar, restaurar sugestão).

### 5.8 Etapas

| Etapa | Entrega |
|---|---|
| **C1** | Backend: módulo, tabelas, migração, permissões, rotas, histórico e testes de integração (inclusive conflito na mesma linha e isolamento entre organizações) |
| **C2** | Tela: aba Cronograma com tabela, edição com confirmação, situação em lote, adicionar/remover, busca, filtro, ordenação, larguras, Ocultar e atualização automática |
| **C3 (K13)** | Sugestão pelas unidades do kick-off, "uma única vez" e Restaurar sugestão |
| **C4** | Colar em série, arrastar linhas, Desfazer/Refazer e Histórico |

Cada etapa termina com testes e conferência no navegador local, como na K9–K12.

## 6. Decisões para seguir

| # | Pergunta | Recomendação |
|---|---|---|
| D5 | Onde fica o cronograma? | Aba própria "Cronograma" no grupo Inventário (5.1) |
| D6 | Os perfis existentes ganham as permissões novas? | Uma migração dá `read` a quem já tem `inventory-items:read` e `edit` a quem já tem `inventory-items:update`. Assim ninguém perde acesso que tinha no Netlify. Só acrescenta, não tira nada, como a migração da permissão de exportar o kick-off (`1796300000001`). A sincronização de permissões do deploy continua sem mexer em perfis |
| D7 | Manter a confirmação "Confirmar alteração? De/Para" em toda célula editada? | Sim, como no Netlify |
| D8 | "Restaurar sugestão" | Manter, mas com confirmação e registro no histórico (erro 5) |

**Decididas em 14/12/2026:** as quatro recomendações foram aceitas.
- **D5:** aba própria "Cronograma" no grupo Inventário.
- **D6:** permissões `inventory-schedule:read` e `inventory-schedule:edit`, dadas por migração a quem já tem `inventory-items:read` e `inventory-items:update`.
- **D7:** a confirmação "De/Para" continua em toda célula editada.
- **D8:** "Restaurar sugestão" continua, com confirmação e registro no histórico.

## 7. Andamento

**C1 implementada em 14/12/2026** (módulo `gai-backend/src/modules/inventory-schedule`, migração `1796700000001`). A sugestão do kick-off (parte do backend da C3) entrou junto, porque a leitura do cronograma já a aplica. Detalhes:
- Adicionar e remover linhas não exigem a revisão da lista: duas pessoas podem fazer isso ao mesmo tempo. Reordenar e restaurar sugestão exigem.
- Uma linha removida pode voltar com o mesmo Código Investor e na mesma posição: é o que o Desfazer da C4 vai usar.
- Restaurar sugestão recomeça a numeração do Código Investor em 1, como no Netlify.

**C2 (14/12/2026):** tela "Cronograma" no grupo Inventário (`/app/projects/:id/inventory-schedule`), com:
- as 15 colunas, as cores de situação do Netlify e a situação escrita abaixo do Código Investor;
- edição na célula com "Confirmar alteração?" e De/Para; Esc ou Ctrl+Delete pedem "Confirmar limpeza da célula?";
- datas em dd/mm/aaaa, aaaa-mm-dd ou série do Excel; quantidades só inteiras;
- seleção, "Marcar como" e "Limpar conteúdo" com confirmação;
- "+ Adicionar linha" e ✕ com "Remover esta linha do cronograma?";
- busca sem acento, filtro de situação, "Limpar filtros", contador "X de Y", ordenação por coluna (asc, desc, nenhuma);
- largura das colunas (mínimo 46 px) e Ocultar/Mostrar guardados no navegador, por usuário e organização;
- barra de rolagem no topo, cabeçalho fixo e altura máxima de 62% da tela;
- atualização automática a cada 15 s com "Dados atualizados por outro usuário.";
- conflito de revisão: aviso e recarga, sem gravar por cima.

O botão "Restaurar sugestão" (lado da tela da C3) entrou junto, com a confirmação que diz quantas linhas serão apagadas. Ficam para a C4: colar em série, arrastar linhas, Desfazer/Refazer e o Histórico.

**C4 (14/12/2026):**
- **Colar em série:** um texto de várias linhas colado numa célula preenche a mesma coluna, daquela linha para baixo, na ordem exibida. As linhas que faltam são criadas no fim. Uma confirmação diz quantas linhas mudam e quantas são criadas. Datas e quantidades passam pela mesma validação da célula. Colar várias colunas de uma vez é recusado com aviso.
- **Arrastar linhas:** pela célula do Código Investor, com uma linha azul no ponto de soltar. A nova ordem é gravada com a revisão da lista, e a ordenação por coluna é desfeita, como no Netlify.
- **Desfazer/Refazer:** botões e Ctrl+Z, Ctrl+Y ou Ctrl+Shift+Z, até 60 passos. Cobre célula, colagem, adicionar, remover, situação em lote, limpar conteúdo e ordem. As linhas são achadas pelo Código Investor, então uma linha removida volta com o mesmo código e na mesma posição. Se outra pessoa mudou a linha, o passo é descartado com aviso. "Restaurar sugestão" zera a pilha. Enquanto há texto sendo digitado numa célula, Ctrl+Z fica com o próprio campo.
- **Histórico:** janela com quem alterou o quê e quando, em português e com valores antes e depois, paginada. Substitui as versões do Netlify.

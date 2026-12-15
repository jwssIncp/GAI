# Pendências - Campo: paridade com o Netlify (15/12/2026)

Análise da aba **Pendências - Campo** do sistema atual (Netlify, `paineis/pendencias_campo.html`)
e proposta para o GAI, com o vínculo a **Projeto** e **Kick-off**.

## 1. Como é no Netlify

A aba tem duas partes na mesma tela.

### 1.1 Lista "Pendências - Campo"
- **Origem:** todos os projetos do Painel Geral. Um projeto está **em aberto** enquanto não tem data de
  conclusão (mesma regra do Painel Geral). Projetos concluídos não aparecem na lista.
- **Indicadores:** Projetos em aberto · Etapas pendentes · Projetos concluídos.
- **Colunas:** Projeto, UF, Ano, Status (Em aberto/Concluído), Etapas de campo pendentes, Conclusão.
- **Conclusão:** "Check list 100%" e a data em que o check list ficou completo; senão "—".
- **Busca** por projeto, UF e ano; caixa **"Somente com pendência"**; botão **Ocultar/Mostrar**.
- **Ordem:** destacados em amarelo → destacados em roxo → demais. Dentro de cada faixa, check list
  incompleto primeiro (ordem alfabética), depois os completos.
- **Destaque por arraste:** arrastar a linha para o lado alterna normal → amarelo → roxo → normal.
  O destaque vale para toda a equipe (gravado no servidor compartilhado).
- **Clique na linha:** seleciona o projeto e mostra o check list dele logo abaixo.
- **Alerta no menu:** a aba fica em vermelho quando há projeto em aberto na lista.
- **Lista usada por outras telas:** os projetos em aberto **sem check list 100%** viram a lista
  `investor_pendcampo_lista`, que pinta de amarelo ("campo em planejamento") e sobe essas linhas no
  Inventário, em Despesas e na Remuneração.

### 1.2 "Check list - Campo" do projeto selecionado
- **Modelo único** para todos os projetos: 4 seções (Coordenação projeto, Coordenação campo ×2,
  Prioridade diária), 23 atividades. O administrador edita e publica o padrão.
- **Marcação:** uma caixa por atividade; contador por seção, total "x/y" e barra de progresso.
- **Conclusão automática:** o check list fica **100%** quando **todas as atividades das seções 1 e 2**
  estão marcadas (as seções 3 e 4 não contam). A data é gravada no dia; desmarcar apaga a data.
- **Limpar marcações** do projeto.
- **Vínculo com o Kick-off:** botões "Gerar mensagem" (mensagem ao técnico) e "Gerar mensagem grupo"
  usam os dados do kick-off do projeto (já portados nas etapas K10 e K11).
- **Instalador do aplicativo (APK):** WhatsApp, Copiar link, Baixar e trocar o arquivo.

### 1.3 Problemas do Netlify que não devem ser copiados
- **"Etapas de campo pendentes" está invertida.** A coluna lê as marcações **Vistoria** e
  **Inventário** de "Serviços e conformidade" do cadastro do projeto (serviços contratados) e mostra a
  etapa como pendente quando o serviço **não** foi contratado. Nos dados atuais: dos 5 projetos em
  aberto, 2 têm só Inventário e 3 só Vistoria; todos aparecem com a etapa que não contrataram.
- **Projeto achado pelo nome:** o check list e o kick-off são ligados pelo texto do nome, com
  comparação aproximada (sem acento, sem ano, prefixo). Renomear o projeto ou nomes parecidos trocam
  as marcações de projeto.
- **Gravação do conjunto inteiro:** as marcações de todos os projetos são um único texto; duas pessoas
  marcando ao mesmo tempo podem apagar o trabalho uma da outra (há uma mescla parcial, sem garantia).
- **Sem registro** de quem marcou o quê e quando.
- **Modelo publicado por perfil do navegador:** quem é "administrador" é decidido por valores no
  `localStorage`.

## 2. Como é no GAI hoje

- **Entrada da aba:** `/app/projects/field` pede para escolher um projeto (ou abre o último usado). Não
  existe lista geral de projetos com a situação de campo.
- **Check list do projeto:** completo e mais robusto que o Netlify:
  - modelos versionados por organização (`field_templates` / `field_template_versions`), com o modelo
    de referência do Netlify (4 seções, 23 atividades);
  - check list do projeto com foto do modelo (`field_checklists`), uma linha por tarefa
    (`field_tasks`), revisão por check list (conflito → 409), histórico (`field_audit_logs`) e
    comandos idempotentes (`field_commands`, chave + impressão digital);
  - responsável, prazo, prioridade, aprovação, pendência vinculada, "não se aplica";
  - projeto encerrado, cancelado ou arquivado: só consulta.
- **Criação:** só manual ("Iniciar checklist de campo", escolhendo o modelo). Um projeto pode ter vários.
- **Conclusão:** não é automática. Um coordenador usa "Validar conclusão", que confere **todas** as
  tarefas obrigatórias (no modelo de referência, as 23).
- **Kick-off:** as mensagens ao técnico e do grupo já usam o kick-off do projeto, pelo id.
- **Menu:** só o Kick-off tem o aviso ⚠ de pendentes.

## 3. Diferenças a resolver

| # | Netlify | GAI hoje | Proposta |
|---|---|---|---|
| 1 | Aba abre na lista de projetos em aberto | Pede o projeto | Lista geral, como foi feito no Kick-off (K9) |
| 2 | Todo projeto tem check list | Criação manual | Criação automática e idempotente (D9) |
| 3 | 100% = seções 1 e 2 marcadas, automático | Coordenador valida todas as obrigatórias | D10 |
| 4 | Alerta vermelho no menu | Não existe | Aviso ⚠ com a contagem, como o do Kick-off |
| 5 | Destaque amarelo/roxo da equipe | Não existe | D11 |
| 6 | Etapas de campo pendentes (invertida) | Não existe | D12 |
| 7 | Lista usada no Inventário, Despesas e Remuneração | Não existe | Fica para uma etapa seguinte |
| 8 | Instalador do aplicativo (APK) | Não existe | Fica de fora: depende de onde o APK será hospedado no GAI |

## 4. Proposta

### P1 — Lista geral da aba (backend + tela)
- **Backend:** `GET /field-coordination` (permissão `field-coordination:read`), na organização do
  usuário; administrador da plataforma escolhe a organização. Uma linha por **projeto operacional**
  (rascunho, ativo, pausado), com:
  - projeto, empresa, UF (da empresa contratante), ano (do início previsto ou da criação);
  - situação do campo: sem check list, em andamento, Check list 100% (com a data);
  - progresso "x de y" das tarefas que contam para a conclusão;
  - destaque (D11) e serviços de campo contratados (D12).
  - Busca sem acento por projeto, empresa e UF; filtro "Somente com pendência"; paginação.
  - Ordem do Netlify: amarelo → roxo → demais; incompletos primeiro, em ordem alfabética.
- **Indicadores:** Projetos em aberto · Check lists em andamento · Check lists 100%.
- `GET /field-coordination/open-summary` → contagem para o aviso ⚠ do menu.
- **Tela:** a aba abre nessa lista; clicar no projeto abre o Check list - Campo dele **dentro da aba**
  (sem trocar de área). "Abrir por projeto" continua para escolher qualquer projeto.

### P2 — Vínculo com Projeto e Kick-off
- Projeto pelo **id**, nunca pelo nome (corrige o Netlify).
- **Criação automática do check list (D9):** ao ativar o projeto e ao abrir a lista, cada projeto
  operacional sem check list recebe um, com o modelo de campo mais recente da organização. Idempotente:
  nunca cria um segundo; sem modelo na organização, não faz nada. Mesmo mecanismo do kick-off
  (`ProjectActivationHooks`).
- As mensagens do kick-off (K10/K11) seguem como estão.

### P3 — Segurança, idempotência e tabelas
- Tudo filtrado por organização; permissões existentes (`field-coordination:read/edit/coordinate`),
  nenhuma nova, salvo se D11 pedir.
- Criação automática idempotente por regra de banco (ver D9), sem depender de chave enviada pela tela.
- Destaque (D11): tabela própria `field_project_highlights` (organização, projeto, cor, revisão,
  quem alterou, quando), única por projeto, com histórico em `field_audit_logs`.

## 5. Decisões

- **D9 — Criação automática.** Recomendo: criar o check list automaticamente (ativação do projeto e
  primeira abertura na lista), no máximo um ativo por projeto.
- **D10 — Conclusão.** Recomendo manter a validação do GAI, mas fazer o modelo de referência marcar
  como obrigatórias só as seções 1 e 2 (como no Netlify) e concluir **automaticamente** quando a última
  obrigatória for marcada; desmarcar uma obrigatória reabre. A validação manual continua para quem
  usa aprovação e regras extras.
- **D11 — Destaque amarelo/roxo.** Recomendo trazer, gravado no servidor e compartilhado pela equipe,
  com um botão na linha (o arraste fica como atalho no computador).
- **D12 — "Etapas de campo pendentes".** Recomendo trocar pela coluna **"Serviços de campo"**, com
  Vistoria e Inventário vindos do contrato do projeto, sem dizer "pendente" (o GAI não tem hoje um
  marcador de etapa realizada).

**Decididas em 15/12/2026:** D9, D10 e D11 conforme a recomendação. D12: a coluna sai da lista
(nem "Etapas de campo pendentes", nem "Serviços de campo"); o filtro "Somente com pendência" passa a
significar "check list ainda não está 100%".

## 7. Implementado em 15/12/2026

- **Lista geral** (`/app/projects/field`), na entrada da aba: projetos em operação (rascunho, ativo,
  pausado) com Empresa, UF, Ano, Status, Check list "x de y", Conclusão ("Check list 100%" + data) e
  Destaque; indicadores (Projetos em aberto, Check lists em andamento, Check lists 100%); busca sem
  acento; "Somente com pendência" (ligado por padrão = check list ainda não 100%); Ocultar. Clicar no
  projeto abre o check list dele; "Abrir por projeto" fica em `/app/projects/field/projetos`.
- **Aviso ⚠ no menu** enquanto houver projeto em operação com check list não 100%
  (`GET /field-coordination/open-summary`).
- **D9 — check list automático:** criado ao ativar/reativar o projeto (gancho de ativação, como o
  kick-off) e ao abrir a lista por quem pode editar (`POST /field-coordination/ensure`). Usa o modelo
  de campo mais recente; sem modelo não faz nada; nunca cria um segundo (chave de comando
  `auto-field-checklist-v1` em `field_commands`, única por projeto).
- **D10 — conclusão automática:** a cada tarefa salva, o servidor recalcula; com todas as
  obrigatórias resolvidas o check list fica "Concluído" (registro `CHECKLIST_COMPLETE` automático) e
  volta a "Aberto" se uma obrigatória for desfeita. O check list 100% continua editável (só o
  arquivado é consulta). O modelo de referência passa a ter só as seções 1 e 2 obrigatórias.
- **D11 — destaque compartilhado:** tabela `field_project_highlights` (uma linha por projeto e
  organização, com revisão e chaves compostas), `PUT /projects/:id/field-highlight` com a revisão;
  revisão antiga é recusada (409); repetir a mesma cor não muda nada; cada troca vai para o histórico
  (`HIGHLIGHT_SET`). Linhas amarelas e roxas sobem na lista. O botão na linha faz o ciclo normal →
  amarelo → roxo → normal; o arraste do Netlify não foi trazido (o botão cobre o mesmo uso).
- **D12:** a coluna de etapas saiu.
- **Segurança:** leitura com `field-coordination:read`; criar check list e destacar exigem também
  `field-coordination:edit`; tudo filtrado pela organização do usuário; projeto encerrado não aceita
  mudança.

**Na homologação:** a migração `1796800000001` só cria a tabela do destaque. Os modelos de campo que
as organizações já têm continuam com todas as tarefas obrigatórias; para o 100% valer só com as seções
1 e 2, um administrador publica uma nova versão do modelo com as seções 3 e 4 como não obrigatórias.

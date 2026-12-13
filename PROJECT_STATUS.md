# PROJECT_STATUS.md

Status e mudanças recentes do projeto **pedidos-abastecimento**. Este arquivo registra apenas o que mudou recentemente e o que vem a seguir; o histórico completo fica no git e a arquitetura em `docs/`.

> Regra de manutenção: a cada mudança relevante, adicione/atualize uma linha em “Últimas alterações” e ajuste “Próximos passos”. Mantenha só a janela recente (ciclo atual ou últimos 5–10 itens); ao sair da janela, o item deixa de ser rastreado aqui.

## Últimas alterações

| Data | Área | Alteração |
| --- | --- | --- |
| 2026-12-13 | Docs | `AGENTS.md` enxugado de 231 para 101 linhas: removido inventário duplicado de módulos/telas/migrations, detalhes extensos de PWA/offline e estado transitório do repo. |
| 2026-12-13 | Meta | Aba Meta montada na primeira visita e mantida ao alternar abas (não recarrega ao voltar); rodapé fixo passou a aparecer também na aba Meta; loading “Carregando a meta da loja…” padronizado com `Spinner` e texto wine. |
| 2026-12-13 | Meta | Seção de **bônus** nos lançamentos: valores somam no total vendido sem contar como dia; chips removíveis, colagem em lote e persistência em `bonus_revenue`. |
| 2026-12-13 | Meta | Campo **Dias contados** ao lado de “Dias considerados” (vazio/0 usa os lançamentos; preenchido sobrepõe) e exibição dos **dias restantes** no card de parâmetros. |
| 2026-12-13 | UI | Diálogo de confirmação próprio do app (`ConfirmProvider`/`useConfirm`) substituindo todos os `window.confirm`, com título, mensagem, rótulos, tom de perigo, Escape/backdrop e testes. |
| 2026-12-13 | Meta | Campos monetários (Meta total do mês e Lançamento por dia) aceitam apenas dígitos e separadores `.,`. |
| 2026-12-13 | Meta | Gravações do painel serializadas, reset só após sucesso no banco, retry do autosave ao reconectar, espelho offline saneado, guardas contra respostas de outra loja e chips sem meta corrigidos. |
| 2026-12-13 | Banco | Migrations `20261003000700_meta_counted_days.sql` e `20261003000800_meta_bonus_revenue.sql` aplicadas no Supabase com sucesso. |

- Validação do último ciclo: `npm run typecheck`, `npm test` (**167 testes / 25 arquivos**) e `npm run build` OK; alterações recentes validadas manualmente.

## Próximos passos

- Checklist manual PWA: instalar A2HS e abrir standalone; recarregar offline (shell + espelho); contagem offline → fila → sync; banner de nova versão; deep links `/orders` e `/management`.
- Backlog: análises sobre `sales_records` (ranking de vendedores, evolução mensal, meta por período), RBAC da seção `/management` e script `pwa:icons` para regenerar ícones.

## Onde acompanhar

- Arquitetura e invariantes: `docs/architecture.md`.
- Schema e banco: `docs/data-model.md` e `src/types/database.ts`.
- Contexto para agentes e regras de trabalho: `AGENTS.md`.
- Histórico detalhado: `git log`.

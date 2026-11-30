# Status do StockFlow

Atualizado em 29/11/2026. Etapas 1 a 5 implementadas e aprovadas. Deploy pendente.

## Entregue

- Catálogo, fornecedores, usuários por papel, autenticação por sessão, estoque transacional e auditável, dashboard e relatórios CSV.
- Reposição determinística com aprovação humana, controle de duplicidade e fila n8n com retentativas e conferência de entregas incertas.
- Análise de estoque local com Ollama, cinco ferramentas MCP de leitura e recuperação textual de políticas fictícias no PostgreSQL. O motor determinístico é a fonte das quantidades.

## Arquitetura e configuração

- Frontend React, Vite, Tailwind, Lucide e Recharts. API Node.js 24, Express e TypeScript. Dados em PostgreSQL via Prisma, com migrações SQL.
- Desenvolvimento local com `npm start` na porta 3000 e `npm run dev:web` na 5173. Em instalação nova, copie `.env.example` para `.env`, configure o banco e execute `npm ci`, `npm run db:generate` e `npx prisma migrate deploy`.
- n8n local na porta 5679, broker na 5680 e MailDev na 1080, com SMTP de teste na 1025. Monitoramento e encaminhamento da Etapa 4 estão configurados. O workflow de IA foi importado e permanece inativo, com `STOCKFLOW_AI_AUTOMATICO=false`. A análise manual usa Ollama local com `qwen2.5:3b`.
- O banco local tem as quatro migrações aplicadas. Backups ficam em `%LOCALAPPDATA%\StockFlow\Backups`. Segredos e configuração real ficam no `.env` local ou nas credenciais do n8n.

## Validação e próximos passos

- Validação aprovada na Etapa 5: build, tipagem, nove testes, MCP HTTP, Ollama real, n8n e MailDev em ambiente local e fluxos no navegador. As falhas do LLM na suíte usaram um provedor simulado.
- A senha PostgreSQL exposta no histórico anterior foi mantida por solicitação. A rotação continua pendente.
- Quando autorizado, configurar Vercel, Render e Neon conforme o README, substituir o destino provisório de `vercel.json` e validar a sessão no domínio final. A publicação e a ativação da análise agendada dependem de aprovação.

<div align="center">StockFlow
Gestão inteligente de estoque, automação de processos e inteligência artificial.

Funcionalidades • Arquitetura • Tecnologias • Instalação • Automações • Inteligência artificial
</div>📌 Sobre o projeto
O StockFlow é uma aplicação full-stack de gestão de estoque que integra controle de produtos, fornecedores, movimentações e relatórios a um fluxo inteligente de reposição. O sistema combina regras de negócio verificáveis, automações com n8n e um agente de IA capaz de analisar evidências por meio de ferramentas MCP e recuperação documental (RAG).

O objetivo é apoiar decisões de abastecimento com rastreabilidade e aprovação humana, sem realizar compras automaticamente.
Status: funcionalidades validadas localmente. Publicação em produção pendente; análise automática de IA desativada por padrão. Consulte [STATUS.md](STATUS.md) para acompanhar o projeto.

✨ Funcionalidades
Módulo	Recursos
Dashboard	Indicadores de estoque, gráficos de movimentações e alertas
Catálogo	Produtos, categorias, fornecedores, SKU e estoque mínimo individual
Movimentações	Entradas, saídas, ajustes e histórico auditável
Segurança	Autenticação, sessões revogáveis e permissões por papel
Relatórios	Filtros, conciliação de saldo e exportação CSV
Reposição	Recomendações baseadas em consumo, saldo e prazo de entrega
Automação	Workflows n8n, aprovação humana, notificações SMTP de teste e novas tentativas
Agente de IA	Análise de riscos e recomendações com Ollama
MCP	Cinco ferramentas de consulta restritas ao domínio de estoque
RAG	Recuperação textual de políticas fictícias no PostgreSQL, com referências


🏗 Arquitetura
```mermaid
flowchart TD
    UI[React / TypeScript] --> API[Express API]
    API --> S[Serviços e regras de negócio]
    S --> DB[(PostgreSQL / Prisma)]
    S --> R[Motor determinístico de reposição]
    R --> A[Aprovação humana]
    N[n8n] -->|Monitoramento e fila| API
    A --> N
    N --> M[MailDev - SMTP de teste]
    S --> AI[Agente de estoque]
    AI --> MCP[Ferramentas MCP de leitura]
    MCP --> S
    MCP --> DOC[Recuperação documental PostgreSQL]
    AI --> LLM[Ollama / Qwen 2.5]
```
Fluxo de reposição
1. O sistema identifica risco de ruptura com regras determinísticas.
2. Uma solicitação de reposição é criada com evidências e justificativas.
3. Um gestor ou administrador aprova ou rejeita a solicitação.
4. O n8n encaminha a notificação aprovada e registra o resultado.
5. O agente de IA complementa a análise sem modificar o estoque nem aprovar compras.
🛠 Tecnologias
Camada	Tecnologias
Frontend	React, TypeScript, Vite, Tailwind CSS, Lucide, Recharts
Backend	Node.js 24, Express, TypeScript, Zod
Dados	PostgreSQL, Prisma, SQL parametrizado
Automação e integração	n8n, HTTP, SMTP, MailDev
Inteligência artificial	Ollama, Qwen 2.5 3B, MCP SDK, RAG textual
Publicação planejada	Vercel, Render, Neon


📚 Documentação técnica
- Instalação e acesso
- Banco existente e migrations
- API e permissões
- Preparação para publicação
- Reposição e n8n
- Inteligência de estoque
- Testes
Instalação e acesso
Pré-requisitos: Node.js 24 LTS, npm e PostgreSQL. Em PowerShell, com um banco novo e vazio:
npm ci
Copy-Item .env.example .env # Somente se ainda não houver .env
# Configure o banco no .env antes dos comandos abaixo.
npm run db:generate
npx prisma migrate deploy
npx prisma db seed # Opcional, apenas para a base de demonstração
$env:STOCKFLOW_ADMIN_EMAIL = Read-Host 'E-mail do administrador'
$env:STOCKFLOW_ADMIN_PASSWORD = Read-Host -MaskInput 'Senha inicial (mínimo 12 caracteres)'
try { npm run admin:create }
finally { Remove-Item Env:STOCKFLOW_ADMIN_PASSWORD, Env:STOCKFLOW_ADMIN_EMAIL }
npm start
Em outro terminal, execute npm run dev:web e abra http://127.0.0.1:5173. O Vite encaminha /api ao backend local. Para reiniciar a API automaticamente durante o desenvolvimento, use npm run dev no lugar de npm start. Para testar o build local, execute npm run build e npm run preview. O servidor aceita apenas conexões locais por padrão (HOST=127.0.0.1).

Defina DATABASE_URL no formato postgresql://USUARIO:SENHA@127.0.0.1:5432/stockflow_demo ou use as variáveis legadas DB_*. Ao usar URL, codifique caracteres especiais da senha. O limite de login é por IP em desenvolvimento e por conta em produção, sempre por instância. Antes de escalar horizontalmente, compartilhe esse limite entre as instâncias.
Banco existente
A [baseline](prisma/migrations/20261129000000_baseline/migration.sql) reproduz as tabelas, FKs, checks e sequências recuperados do PostgreSQL 18.6, inclusive as duas restrições únicas de nome da categoria. O [núcleo transacional](prisma/migrations/20261129010000_nucleo/migration.sql) adiciona usuários, sessões, fornecedores, SKU, estoque mínimo, arquivamento e campos de auditoria. O catálogo legado recebe SKU LEGADO-<id> e mínimo inicial de 10. A migração preserva os movimentos antigos e registra uma abertura com o saldo efetivamente existente de cada produto. Os movimentos anteriores à abertura mantêm saldo_apos=null e ficam fora da conciliação, pois o CRUD antigo permitia alterações sem histórico.

Para adotar migrations em um banco que já tem as tabelas, faça backup, compare o schema real com a baseline e ensaie em uma cópia. Se a baseline for equivalente e ainda não estiver registrada, marque-a como aplicada antes de executar as migrations pendentes:
npx prisma migrate resolve --applied 20261129000000_baseline
npx prisma migrate status
npx prisma migrate deploy
Use migrate deploy diretamente quando a baseline já estiver registrada. Use bases distintas para aplicação, demonstração e testes. O seed cria dados fictícios sem sobrescrever o catálogo existente.
Adoção no banco local e pendências
- A baseline e a migração do núcleo foram registradas no banco local após backup e ensaio de restauração. A primeira conta de administração foi criada. Para outra instalação, siga os passos de bootstrap acima.
- Credenciais anteriormente expostas devem ser rotacionadas onde ainda estiverem em uso, inclusive em caso de reutilização. Mantenha segredos fora do Git.
- Se houver timeout, confirme o serviço com pg_isready -h 127.0.0.1 -p 5432 e teste a autenticação com psql pelo terminal normal. Um sandbox pode bloquear o acesso mesmo com o serviço local ativo.
API e permissões
Recurso	Rotas	Permissões
Sessão	POST /auth/login, GET /auth/sessao, POST /auth/logout	Login aceita email e senha; logout revoga o cookie apresentado
Usuários	GET/POST /usuarios, PATCH /usuarios/:id/papel	Administrador lista, cria contas e altera papéis de outras contas. A troca revoga as sessões da conta afetada.
Categorias	GET/POST /categorias, PUT/DELETE /categorias/:id	Todos leem; administrador e gestor escrevem
Produtos	GET/POST /produtos, GET/PUT/DELETE /produtos/:id	Todos leem; administrador e gestor escrevem
Fornecedores	GET/POST /fornecedores, GET/PUT/DELETE /fornecedores/:id	Todos leem; administrador e gestor escrevem
Movimentações	GET/POST /movimentacoes	Todos leem e registram entrada/saída; administrador e gestor ajustam
Relatórios	GET /relatorios/estoque, /relatorios/resumo, /relatorios/estoque-baixo, /relatorios/dashboard, /relatorios/conciliacao/:id	Todos leem; conciliação exige administrador ou gestor


- Envie JSON em operações POST e PUT. Para logout, envie um objeto vazio. Erros têm o campo erro; falhas de validação também retornam detalhes.
- Produtos aceitam sku, estoque_minimo, categoria_id e fornecedor_id. Quando omitido no cadastro, o SKU é gerado. O fornecedor aceita nome, email, telefone e prazo_entrega_dias.
- O cadastro de produto registra o saldo inicial, inclusive zero. Para mudar saldo depois, envie produto_id, tipo e quantidade a /movimentacoes. Em entradas e saídas, a quantidade é o volume positivo. Em ajustes, é o saldo final contado, com motivo obrigatório. A operação grava autor, variação e saldo resultante na mesma transação. Saldo insuficiente retorna 409.
- DELETE /produtos/:id e DELETE /fornecedores/:id arquivam o registro. O histórico permanece acessível e o resumo só conta produtos ativos. Fornecedores arquivados mantêm vínculos anteriores e ficam indisponíveis para novos vínculos.
- Listagens retornam { dados, paginacao: { pagina, limite, total } }, com pagina a partir de 1, limite padrão 25 e máximo 100. Produtos aceitam busca por nome/SKU, categoria_id, fornecedor_id e estado=ativos|arquivados|todos. Categorias, fornecedores e relatórios de estoque aceitam busca por nome. Fornecedores também aceitam estado. Movimentações aceitam produto_id, tipo, de e ate em AAAA-MM-DD, com período inclusivo em UTC.
- O frontend consome os mesmos caminhos com prefixo /api. A rota /relatorios/dashboard?dias=7|30|90 consolida entradas e saídas diárias em UTC e classifica produtos ativos em regular, abaixo do mínimo com saldo e sem estoque. O CSV inclui todas as páginas correspondentes aos filtros ativos.
Preparação para publicação
1. Neon. Separe ambientes e configure no Render DATABASE_URL com a conexão com pool e TLS, e DIRECT_URL com a conexão direta e TLS para migrations. Use a mesma base nas duas URLs. Em banco existente, siga a seção de backup e baseline antes da migration. Em banco vazio, execute npx prisma migrate deploy pela conexão direta. Execute esse passo em terminal autorizado ou no comando de pré-deploy quando o plano Render permitir.
2. Render. Crie um Node Web Service na raiz do repositório. Use Node 24, build npm ci --include=dev && npm run db:generate, start npm start e health check /health. Configure HOST=0.0.0.0, NODE_ENV=production e APP_ORIGIN=https://<domínio-da-interface>. Use a porta atribuída pelo Render. Crie o primeiro administrador no servidor com o comando documentado acima e remova as variáveis temporárias de bootstrap.
3. Vercel. Importe também a raiz do repositório como projeto Vite com Node 24. Em [vercel.json](vercel.json), substitua https://example.invalid pelo endereço HTTPS do Render, preservando /api/:path* no destino. O build gera frontend/dist. O destino provisório impede envio acidental de requisições antes da configuração. Configure a origem canônica do frontend em APP_ORIGIN no Render. Previews que precisem de autenticação devem usar ambiente isolado com origem própria.
4. Sessão. O navegador chama /api na mesma origem da interface, e a Vercel encaminha ao Render. A API dispensa CORS entre domínios e exige Origin igual a APP_ORIGIN em escritas de produção, incluindo login e logout. Ela rejeita requisições cross-site e responde sem cache. O cookie __Host-stockflow_sessao usa HttpOnly, Secure, SameSite=Strict, Path=/ e nenhuma configuração de Domain. A sessão expira em oito horas e pode ser revogada no servidor. Depois da publicação aprovada, verifique login, recarga, logout e bloqueio de origem no domínio final.
Reposição e n8n
A migração 20261129020000_reposicao adiciona solicitações, eventos de auditoria e histórico de automação. Execute npm run db:generate e npx prisma migrate deploy no ambiente desejado após backup. Teste primeiro em base isolada. A migração não reclassifica nem altera o saldo de produtos existentes.
Regra e aprovação
- A média usa apenas saídas em uma janela de até 30 dias em UTC. Exige ao menos 14 dias observados desde o primeiro movimento e saídas em três datas distintas. Entradas, ajustes e a abertura não contam como consumo.
- Quando há histórico e prazo de fornecedor ativo, o ponto de reposição é o mínimo mais o consumo arredondado previsto até a entrega. A sugestão eleva o saldo ao mínimo mais o consumo previsto para o prazo e sete dias adicionais. Saldo zero ou saldo que não cobre o consumo até a entrega indica risco de ruptura. Sem histórico ou prazo, a meta é o mínimo, com sugestão de uma unidade para saldo zero e mínimo zero.
- Operadores, gestores e administradores podem solicitar. Gestores e administradores decidem com justificativa. A lista identifica o responsável e guarda os sinais que embasaram a solicitação. O monitor cria solicitações pendentes. O banco impede mais de uma pendência ou aprovação ativa por produto, além de impedir nova solicitação com sinais equivalentes.
- O encaminhamento envia uma notificação interna de teste, identificada por SF-<id>. Nenhum pedido é feito ao fornecedor. Falhas confirmadas de conexão SMTP têm duas novas tentativas, após 1 e 5 minutos. Ao esgotá-las, um gestor pode reenfileirar com justificativa. Erro ambíguo ou reserva expirada fica incerto até conferência do SMTP pela referência. Reenvie apenas se confirmar que a primeira mensagem não foi recebida.
Configuração local
1. Use um PostgreSQL de teste e inicie o StockFlow na porta 3000. Gere um segredo aleatório de pelo menos 32 caracteres e defina STOCKFLOW_N8N_TOKEN no .env local. Reinicie a API. Em acesso fora da máquina, use HTTPS.
2. Com Node.js 24, execute npx --yes --package=maildev@3.0.0 -- maildev --smtp 1025 --web 1080 --ip 127.0.0.1 em outro terminal. Use http://127.0.0.1:1080 para conferir a caixa de teste. Mantenha o capturador local sem encaminhamento externo.
3. Em outro terminal PowerShell, configure $env:N8N_USER_FOLDER = Join-Path $env:LOCALAPPDATA 'StockFlow\n8n-teste' e $env:N8N_LISTEN_ADDRESS = '127.0.0.1'. Inicie com npx --yes --package=n8n@2.49.8 -- n8n start e abra http://localhost:5678. Importe [Monitorar estoque](n8n/monitorar-estoque.json) e [Encaminhar aprovadas](n8n/encaminhar-aprovadas.json).
4. No n8n, crie a credencial Header Auth StockFlow API com nome do cabeçalho Authorization e valor Bearer <STOCKFLOW_N8N_TOKEN>. Selecione-a em todos os nós HTTP dos dois workflows. Os nós usam http://127.0.0.1:3000/api/integracoes/n8n. Ajuste a URL em todos eles se a porta ou o host do backend for diferente. Em contêineres, use o endereço do host alcançável pelo n8n.
5. Crie a credencial SMTP StockFlow SMTP teste, host 127.0.0.1, porta 1025, usuário/senha vazios, SSL/TLS desligado e STARTTLS desativado. Selecione-a em Enviar ao SMTP de teste. Remetente e destinatário usam o domínio reservado stockflow.test.
6. Execute o monitor manualmente, abra Reposições e aprove uma solicitação com a conta do gestor. Execute Encaminhar aprovadas e confira a mensagem no MailDev e a execução em Automações. Após o teste manual, publique os workflows no n8n local para rodar o monitor a cada 15 minutos e processar uma notificação por minuto.
O n8n inicia as chamadas; nenhum webhook público precisa ser aberto nele. Os três endpoints de integração exigem o Bearer exclusivo e não usam cookies. A mesma execução não obtém uma segunda autorização de envio. Se a notificação já tiver sido aceita e o retorno falhar, o sistema evita reenvio automático. Falhas de conexão em que o n8n não consegue alcançar a API aparecem nas execuções do próprio n8n.
Inteligência de estoque
Use Node.js 24, aplique as migrations e execute npm run db:generate. Inicie o Ollama local em 127.0.0.1:11434, confirme o modelo com ollama list e defina STOCKFLOW_AI_MODEL=qwen2.5:3b no .env do backend. A aplicação usa somente o endpoint local do Ollama. Nenhuma chave de serviço pago é necessária.
- Gestores e administradores podem iniciar análises por produto e consultar o histórico. O orquestrador chama cinco ferramentas MCP de leitura, limita o escopo ao produto selecionado e pede ao modelo uma síntese estruturada com referências às evidências. O cálculo de reposição continua no motor determinístico. O agente não altera estoque, aprova reposições, envia notificações ou inicia compras.
- O histórico registra ferramentas, evidências, modelo, resultado, erro e tokens informados pelo Ollama. Há no máximo uma execução simultânea, 12 chamadas ou falhas por 24 horas, cinco ferramentas e uma chamada ao LLM por execução, contexto de 3072 tokens, até 600 tokens gerados e 180 segundos para o Ollama. Evidências idênticas por produto e modelo podem reutilizar a análise por 30 minutos. Falhas recentes no provedor ativam uma pausa de dois minutos.
- A análise agendada permanece desativada. Mantenha STOCKFLOW_AI_AUTOMATICO=false e o workflow [Analisar estoque](n8n/analisar-estoque.json) inativo. Quando houver aprovação para habilitá-la, selecione a credencial StockFlow API, defina a variável como true, reinicie a API e ative o workflow. O agendamento analisa até um produto em risco a cada 30 minutos, sem repetir o mesmo produto por uma hora.
- O MCP usa o SDK oficial e transporte Streamable HTTP sem estado em POST /api/mcp. Clientes de serviço usam Authorization: Bearer <STOCKFLOW_MCP_TOKEN>, com segredo exclusivo de pelo menos 32 caracteres. A credencial dá acesso de leitura aos produtos ativos e deve ficar em servidor confiável. Requisições de origem de navegador são bloqueadas. Use listTools e callTool com { "produto_id": 1 } para conferir o acesso. O agente usa o mesmo servidor por transporte MCP em memória, sem precisar da credencial HTTP.
- O RAG recupera até dois trechos por busca textual do PostgreSQL, com título, versão e marca explícita de demonstração. Os exemplos cobrem política de reposição e conferência de prazo e condições comerciais. Os saldos e o histórico vêm das ferramentas estruturadas. O corpus pequeno usa índice textual, sem pgvector ou embeddings.
Para retomar o perfil n8n já configurado nesta máquina, inicie a API e o MailDev, e configure N8N_USER_FOLDER para %LOCALAPPDATA%\StockFlow\n8n-local, N8N_LISTEN_ADDRESS=127.0.0.1, N8N_PORT=5679 e N8N_RUNNERS_BROKER_PORT=5680 no terminal do n8n. Abra http://127.0.0.1:5679. Os workflows da Etapa 4 usam a API local na porta 3000.
Testes
Crie um banco isolado chamado stockflow_test_..., aplique nele as migrations com prisma migrate deploy e configure STOCKFLOW_TEST_DATABASE_URL com sua URL. Se DIRECT_URL estiver definida, aponte-a para a conexão direta do mesmo banco de teste antes das migrations. A suíte cria registros fictícios com identificadores únicos no banco de teste.
npm run typecheck
npm test
O override de effect em @prisma/config mantém a série 3 com a correção do alerta GHSA-7589-6fvf-x4pw. Revise o override quando o Prisma atualizar essa dependência.

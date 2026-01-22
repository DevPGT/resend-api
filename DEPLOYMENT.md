# 📦 Guia de Deploy - Abastecimentos API

## Opção 1: DigitalOcean App Platform (Recomendado) ⭐

### Passo 1: Preparar repositório GitHub
```bash
git init
git add .
git commit -m "Initial commit"
git push origin main
```

### Passo 2: Criar App no DigitalOcean
1. Acesse [digitalocean.com](https://digitalocean.com)
2. Faça login ou crie conta
3. Clique em **"Create"** → **"Apps"**
4. Conecte seu repositório GitHub
5. Selecione este repositório
6. Configure:
   - **Name**: `abastecimentos-api`
   - **Build Command**: (deixar vazio - automático)
   - **Run Command**: `node api.js`
   - **HTTP Port**: `3000`

### Passo 3: Adicionar Variáveis de Ambiente
No painel do DigitalOcean, adicione em **Environment**:
```
RESEND_API_KEY=re_7deBvTcQ_MeMU4droUAQvSvkWT2MHNETb
ORIGEM_EMAIL=faturamentoampapetro@tixpart.com.br
PORT=3000
NODE_ENV=production
```

### Passo 4: Deploy
Clique em **"Deploy"** e pronto! 🚀

---

## Opção 2: Railway.app (Mais fácil ainda)

### Passo 1: Criar conta
Acesse [railway.app](https://railway.app)

### Passo 2: Conectar GitHub
1. Clique em **"New Project"**
2. **"Deploy from GitHub"**
3. Autorize e selecione este repositório

### Passo 3: Adicionar Variáveis
Na aba **Variables**, adicione:
```
RESEND_API_KEY=re_7deBvTcQ_MeMU4droUAQvSvkWT2MHNETb
ORIGEM_EMAIL=faturamentoampapetro@tixpart.com.br
```

### Passo 4: Deploy automático
Pronto! A cada push no GitHub, deploy automático acontece.

---

## Verificação pós-deploy

Após o deploy, acesse sua URL e teste:

```bash
# Status da API
curl https://seu-dominio.com/

# Listar meses
curl https://seu-dominio.com/api/meses

# Consultar dados
curl https://seu-dominio.com/api/abastecimentos?mes=2026-01

# Atualizar dados
curl -X POST https://seu-dominio.com/api/update
```

---

## Custos estimados

| Plataforma | Custo/mês | Incluso |
|---|---|---|
| **DigitalOcean** | $12 | 256MB RAM, SSD |
| **Railway** | ~$10-15 | 512MB RAM, banco de dados |
| **VPS Windows** | $20-40 | Cheio de problemas |

---

## Troubleshooting

### Erro ao fazer deploy
- Verificar se `package.json` existe ✓
- Verificar se `api.js` está no root ✓
- Verificar variáveis de ambiente

### Dados não salvam
- Certifique-se de que `/dados_abastecimentos` existe
- Em produção, usar banco de dados (PostgreSQL) para persistência

---

## Próximos passos (Opcional)

Para maior profissionalismo, considere:
- ✅ Adicionar PostgreSQL como banco de dados
- ✅ Adicionar autenticação (JWT)
- ✅ Adicionar logs centralizados
- ✅ Adicionar monitoramento

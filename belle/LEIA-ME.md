# Rafa Joias — Projeto completo

## 1) Criar o banco `belle`
```bash
mysql -u root < database.sql
```

## 2) Instalar dependências
```bash
npm install
```

## 3) Rodar
```bash
npm start
```

Acesse: http://localhost:3000

## Rotas
- `/` — loja
- `/cadastro` — criar conta
- `/login` — entrar
- `/perfil` — perfil (logado)
- `/cadastro-produto` — **NOVO** cadastro de produtos (logado)

## .env
Já vem configurado para MySQL local, usuário `root`, sem senha, banco `belle`.
Troque `JWT_SECRET` antes de publicar.

# 🐶 Pet Clinic API

API REST e frontend estático para gestão de uma clínica veterinária, com cadastro de tutores (`Owner`), animais (`Pet`), autenticação stateless com **Spring Security + JWT**, migrações versionadas com **Flyway** e isolamento de dados por usuário (`USER` e `ADMIN`).

---

## 🏗️ Arquitetura e Tecnologias

| Camada | Tecnologia |
|---|---|
| **Linguagem & Runtime** | Java 21 |
| **Framework Backend** | Spring Boot 4.1.0 (Web MVC, Data JPA, Bean Validation) |
| **Segurança & Autenticação** | Spring Security + JWT (`jjwt` 0.11.5) + BCrypt |
| **Migrações de Banco** | Flyway (`flyway-core` + `flyway-database-postgresql`) |
| **Banco de Dados (Produção)** | Neon PostgreSQL (pool HikariCP otimizado) |
| **Banco de Dados (Testes)** | H2 em memória (`src/test/resources/application.properties`) |
| **Frontend Estático** | HTML5, CSS3 e JavaScript puro (`src/main/resources/static`) |
| **Container & Deploy Backend** | Docker (multi-stage build, 512 MB RAM) no **Render** |
| **Hospedagem Frontend** | **Cloudflare Pages** (consumindo a API via CORS) |

### Fluxo da Arquitetura

```text
[Cloudflare Pages (HTML/CSS/JS)]
        │  HTTPS + JWT (Bearer Token) + CORS
        ▼
[Render (Docker / Spring Boot API)]
   ├── SecurityConfig + JwtAuthenticationFilter
   ├── Controllers (/auth, /owners, /pets, /health)
   ├── Services (Regras de Negócio & Isolamento por Usuário)
   └── Repositories (Spring Data JPA) + Flyway Migrations
        │  SSL (sslmode=require)
        ▼
[Neon PostgreSQL]
```

### Controle de Acesso e Isolamento

| Funcionalidade | `USER` | `ADMIN` |
|---|---|---|
| Cadastro (`POST /auth/register`) | Sempre cria `USER` | — |
| Consultar / Cadastrar / Editar Tutores e Animais | Apenas os próprios | Todos |
| Excluir Tutores e Animais (`DELETE`) | Bloqueado (`403`) | Permitido (`204`) |

---

## ⚙️ Variáveis de Ambiente

A aplicação carrega automaticamente variáveis de um arquivo `.env` na raiz do projeto (via `spring.config.import=optional:file:.env[.properties]`).

### Obrigatórias

| Variável | Descrição | Exemplo |
|---|---|---|
| `DB_URL` | URL JDBC do Neon PostgreSQL | `jdbc:postgresql://ep-seu-endpoint.neon.tech/neondb?sslmode=require` |
| `DB_USER` | Usuário do banco PostgreSQL | `neondb_owner` |
| `DB_PASSWORD` | Senha do banco PostgreSQL | `sua-senha-segura` |
| `JWT_SECRET` | Chave HMAC-SHA256 para assinar tokens (mínimo **32 caracteres**) | `gere-uma-chave-aleatoria-longa-aqui` |

### Opcionais (possuem valor padrão)

| Variável | Descrição | Padrão |
|---|---|---|
| `SPRING_PROFILES_ACTIVE` | Ative `prod` no Render para usar `ddl-auto=validate` com Flyway | *(default)* |
| `JWT_EXPIRATION_MS` | Tempo de expiração do JWT em milissegundos | `3600000` (1 hora) |
| `ADMIN_EMAIL` | Usuário/e-mail do administrador criado no startup (`AdminSeedConfig`) | `admin@sistema.com` |
| `ADMIN_PASSWORD` | Senha do administrador inicial (se vazia, o seed é ignorado) | *(vazio)* |
| `CORS_ALLOWED_ORIGINS` | Origens permitidas para CORS separadas por vírgula | `http://localhost:8080,https://*.pages.dev` |
| `PORT` | Porta HTTP do servidor | `8080` |

---

## 🚀 Como Executar Localmente

1. **Clone o repositório e acesse a pasta:**
   ```bash
   git clone <url-do-repositorio>
   cd Pet-Clinic-API
   ```

2. **Crie o arquivo `.env` a partir do modelo:**
   ```bash
   cp .env.example .env
   ```
   Preencha `DB_URL`, `DB_USER`, `DB_PASSWORD`, `JWT_SECRET` (mínimo 32 caracteres) e, opcionalmente, `ADMIN_PASSWORD`.

3. **Execute a aplicação com o Maven Wrapper:**
   - **Windows (PowerShell / CMD):**
     ```powershell
     .\mvnw.cmd spring-boot:run
     ```
   - **Linux / macOS:**
     ```bash
     ./mvnw spring-boot:run
     ```

4. **Acesse no navegador:**
   `http://localhost:8080`

---

## 🐳 Empacotamento Docker (Render)

O projeto possui um `Dockerfile` multi-stage na raiz otimizado para containers com **512 MB de RAM**:
- **Stage `build`:** `maven:3.9.9-eclipse-temurin-21-alpine` executando `mvn clean package -DskipTests -B`.
- **Stage `runtime`:** `eclipse-temurin:21-jre-alpine` executando com usuário não-root (`appuser`), `HEALTHCHECK` apontando para `/health` e flags de memória `-Xmx384m -XX:+UseSerialGC`.

Para testar o build Docker localmente:

```bash
docker build -t pet-clinic-api .
docker run --rm -p 8080:8080 --env-file .env pet-clinic-api
```

### Deploy Frontend (Cloudflare Pages)
1. Publique o conteúdo de `src/main/resources/static` no **Cloudflare Pages**.
2. Em `src/main/resources/static/js/app.js`, atualize a constante `RENDER_API_URL` com a URL do seu serviço no Render (sem barra no final).
3. Configure `CORS_ALLOWED_ORIGINS` no Render incluindo o domínio do Cloudflare Pages (ex.: `https://seu-projeto.pages.dev`).

---

## 📌 Endpoints Principais

| Recurso | Método | Rota | Acesso |
|---|---|---|---|
| Healthcheck | `GET` | `/health` | Pública |
| Cadastro | `POST` | `/auth/register` | Pública (`Role.USER`) |
| Login | `POST` | `/auth/login` | Pública |
| Tutores | `GET`, `POST`, `PUT` | `/owners`, `/owners/{id}` | JWT (`USER` próprios / `ADMIN` todos) |
| Excluir Tutor | `DELETE` | `/owners/{id}` | JWT (`ADMIN`) |
| Animais | `GET`, `POST`, `PUT` | `/pets`, `/pets/{id}` | JWT (`USER` próprios / `ADMIN` todos) |
| Excluir Animal | `DELETE` | `/pets/{id}` | JWT (`ADMIN`) |

---

## 🧪 Testes Automatizados

Os testes de integração utilizam **H2 em memória** (`src/test/resources/application.properties`), cobrindo:
- Cadastro (`POST /auth/register`) e login (`POST /auth/login`) com geração de JWT válido (`200`).
- Rejeição de tokens ausentes, inválidos ou adulterados (`401`).
- Bloqueio de ações administrativas (`DELETE`) para `USER` (`403`) e isolamento de dados entre usuários distintos (`403`).
- Regras de negócio de domínio (e-mail duplicado `409`, tutor inexistente `404`, validação de campos `400`).

Para executar a verificação completa:

- **Windows:**
  ```powershell
  .\mvnw.cmd clean verify
  ```
- **Linux / macOS:**
  ```bash
  ./mvnw clean verify
  ```

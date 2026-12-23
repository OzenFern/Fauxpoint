# Fauxpoint

<p align="center">
  <strong>A developer-focused HTTP mock API platform.</strong><br>
  Create mock endpoints, configure responses, and test integrations without building a backend.
</p>

<p align="center">
  <a href="https://fauxpoint-production.up.railway.app/"><img src="https://img.shields.io/badge/Production-Railway-0B0D0E?style=for-the-badge&amp;logo=railway&amp;logoColor=white" alt="Production"></a>
  <a href="https://fauxpoint-production.up.railway.app/openapi"><img src="https://img.shields.io/badge/API-OpenAPI-85EA2D?style=for-the-badge&amp;logo=swagger&amp;logoColor=black" alt="OpenAPI"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Bun-Runtime-000000?style=flat-square&amp;logo=bun&amp;logoColor=white" alt="Bun">
  <img src="https://img.shields.io/badge/TypeScript-Language-3178C6?style=flat-square&amp;logo=typescript&amp;logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/Elysia-v2-9900FF?style=flat-square" alt="Elysia">
  <img src="https://img.shields.io/badge/PostgreSQL-Database-4169E1?style=flat-square&amp;logo=postgresql&amp;logoColor=white" alt="PostgreSQL">
  <img src="https://img.shields.io/badge/Drizzle%20ORM-RC-0C6EF0?style=flat-square" alt="Drizzle ORM">
  <img src="https://img.shields.io/badge/Better%20Auth-Authentication-000000?style=flat-square" alt="Better Auth">
  <img src="https://img.shields.io/badge/Docker-Containers-2496ED?style=flat-square&amp;logo=docker&amp;logoColor=white" alt="Docker">
  <img src="https://img.shields.io/badge/Railway-Deployment-0B0D0E?style=flat-square&amp;logo=railway&amp;logoColor=white" alt="Railway">
</p>

---

Fauxpoint lets developers create mock endpoints through an authenticated management API and consume them through workspace-specific public URLs.

```http
GET https://fauxpoint-production.up.railway.app/m/my-workspace/users/123
```

API-first by design. No frontend in v1.0.

## Tech Stack

| Technology                                    | Purpose                     |
| --------------------------------------------- | --------------------------- |
| [Bun](https://bun.sh/)                        | Runtime and package manager |
| [TypeScript](https://www.typescriptlang.org/) | Application language        |
| [Elysia](https://elysiajs.com/)               | HTTP framework              |
| [PostgreSQL](https://www.postgresql.org/)     | Database                    |
| [Drizzle ORM](https://orm.drizzle.team/)      | Database toolkit            |
| [Better Auth](https://www.better-auth.com/)   | Authentication and API keys |
| [Bun Test](https://bun.sh/docs/test)          | Testing                     |
| [Docker](https://www.docker.com/)             | Containerization            |
| [Railway](https://railway.com/)               | Deployment                  |

## Getting Started

### Prerequisites

- [Bun](https://bun.sh/) 1.5+
- [Docker](https://www.docker.com/) and Docker Compose
- Git

### Local Development

Clone the repository and install dependencies:

```bash
git clone https://github.com/OzenFern/Fauxpoint.git
cd Fauxpoint

bun install
```

Create your environment file:

```bash
cp .env.example .env
```

Configure the required environment variables in `.env`.

Start PostgreSQL:

```bash
docker compose up -d postgres
```

Apply database migrations:

```bash
bun run db:migrate
```

Start the development server:

```bash
bun run dev
```

The server will be available at:

- **API:** [http://localhost:3000](http://localhost:3000)
- **OpenAPI:** [http://localhost:3000/openapi](http://localhost:3000/openapi)

### Using Docker Compose

You can also start the entire stack, including PostgreSQL, migrations, and the application:

```bash
docker compose up -d --build
```

The application will be available at `http://localhost:3000` by default.

## Your First API Request

The quickest way to explore Fauxpoint is through the included HTTP client collection.

Open [`requests/getting-started.http`](requests/getting-started.http) in WebStorm or IntelliJ IDEA.

1. Select the `local` HTTP client environment.
2. Configure your credentials in `http-client.private.env.json`.
3. Execute the requests from top to bottom.

The collection walks you through registration, API key creation, and workspace management.

### Using cURL

**1. Register an account**

```bash
curl -c cookies.txt -X POST http://localhost:3000/api/auth/sign-up/email \
  -H "content-type: application/json" \
  -H "origin: http://localhost:3000" \
  -d '{"name":"You","username":"you","email":"you@example.com","password":"yourpassword"}'
```

**2. Create an API key**

```bash
curl -b cookies.txt -X POST http://localhost:3000/api/auth/api-key/create \
  -H "content-type: application/json" \
  -H "origin: http://localhost:3000" \
  -d '{"name":"my-first-key"}'
```

> **Important:** The API key secret is returned only once. Store it securely.

**3. Create a workspace**

```bash
curl -X POST http://localhost:3000/api/v1/workspaces \
  -H "content-type: application/json" \
  -H "x-api-key: fp_live_..." \
  -d '{"name":"My API","slug":"my-api"}'
```

You're ready to start managing your mock API.

## Documentation

Detailed documentation is available in [`docs/`](docs/) and mirrored in the [GitHub Wiki](https://github.com/OzenFern/Fauxpoint/wiki).

| Guide                                    | Description                                                  |
| ---------------------------------------- | ------------------------------------------------------------ |
| [Quickstart](docs/Quickstart.md)         | Get started with Fauxpoint                                   |
| [Authentication](docs/Authentication.md) | Sessions, API keys, runtime credentials, and common failures |
| [API Reference](docs/API-Reference.md)   | API endpoints and OpenAPI specification                      |
| [Mocks](docs/Mocks.md)                   | Mock routes, response headers, and limits                    |
| [Runtime](docs/Runtime.md)               | Runtime URLs, route matching, and access modes               |
| [Logs](docs/Logs.md)                     | Runtime request history                                      |
| [Errors](docs/Errors.md)                 | Error codes and response envelope                            |
| [Self-Hosting](docs/Self-Hosting.md)     | Configuration and deployment                                 |

Runnable HTTP request collections are available in [`requests/`](requests/).

## Development Commands

| Command              | Description                                                   |
| -------------------- | ------------------------------------------------------------- |
| `bun run dev`        | Start the development server                                  |
| `bun test`           | Run the test suite                                            |
| `bun run verify`     | Formatting checks, linting, and type checking                 |
| `bun run db:migrate` | Apply database migrations                                     |
| `bun run openapi`    | Regenerate `openapi.json` from the running development server |

## Production

Fauxpoint is deployed on Railway.

- **Production URL:** [https://fauxpoint-production.up.railway.app/](https://fauxpoint-production.up.railway.app/)
- **OpenAPI:** [https://fauxpoint-production.up.railway.app/openapi](https://fauxpoint-production.up.railway.app/openapi)

For self-hosting and deployment instructions, see the [Self-Hosting Guide](docs/Self-Hosting.md).

---

<p align="center">
  <sub>Built by <a href="https://github.com/OzenFern">OzenFern</a></sub>
</p>

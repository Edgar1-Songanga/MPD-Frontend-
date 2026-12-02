# Local infrastructure

The Compose file is for isolated local development only. All services are placed behind explicit profiles and bind their ports to localhost.

## Configure credentials

1. Copy `.env.docker.example` to `.env`.
2. Generate unique random passwords for PostgreSQL, Redis, Elasticsearch and RabbitMQ.
3. Do not commit `.env` or reuse production credentials.

## Start only the local data services

```bash
docker compose --profile local-infrastructure up -d
```

This starts PostgreSQL and Redis. Redis refuses to start without a password. PostgreSQL refuses an empty password through the official image entrypoint.

Optional services use separate profiles:

```bash
docker compose --profile search up -d
docker compose --profile messaging up -d
```

These optional services are not currently required by the web application. They are not a production deployment architecture.

## Production

Do not expose these local containers publicly. Use managed services, private networking, secret management, backups, monitoring and an approved deployment configuration for production.

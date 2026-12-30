# B2B Order Management Platform
Next.js, NestJS, PostgreSQL, Prisma, Docker.

## Run
    cp .env.example .env   # set a strong password (letters and numbers only)
    docker compose up --build

Web: http://localhost:3000 · API health: http://localhost:4000/health

Migrations run automatically when the API starts.

## Demo logins
super@demo.in, admin1@demo.in, admin2@demo.in, admin3@demo.in. Password: SEED_PASSWORD from .env.

## Status
Login, roles, dashboard, distributors, products, search, photos, settings. Buyers, cart, orders, invoices, stock, activity log. Buyer logins: buyer1-3@demo.in. Categories, sales insights, order filters, CSV export. Unit tests: `docker compose exec api node --test dist/rules.test.js`.

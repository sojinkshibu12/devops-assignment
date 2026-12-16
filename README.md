# Stillroom

Stillroom is a responsive homewares storefront. Shoppers can browse by category, search and sort, open product details, save favorites, and manage a shopping bag. The catalog and orders live in MySQL. Checkout creates a pay-on-delivery order and decrements inventory in the same transaction.

## Preview the storefront

From the project directory, run the preview with Node.js 22 or newer.

```powershell
node backend/server.js --preview
```

Open <http://127.0.0.1:8080>. The preview uses the sample catalog and supports browsing, favorites, and the bag. Connect the API and MySQL to place orders. If port 8080 is unavailable, set another port before running the command, for example `$env:PORT = '18761'` in PowerShell.

## Build the application images

```powershell
docker build -t stillroom-frontend:local ./frontend
docker build -t stillroom-api:local ./backend
```

| Component | Configuration |
| --- | --- |
| Storefront | Uses `nginx:latest` and listens on port 80. Set `API_UPSTREAM` to the API host and port. The default is `ecommerce-api:3000`. NGINX resolves this host at startup. |
| API | Listens on port 3000 by default. Set `DB_HOST`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD`. Set `DB_PORT` when MySQL uses a port other than 3306. |
| MySQL | Apply `database/001-schema.sql` and then `database/002-catalog.sql` to the store database. On the official MySQL image, mounting these files in `/docker-entrypoint-initdb.d/` applies them when the data directory is first initialized. |

For Kubernetes, point `API_UPSTREAM` at the API Service if its name differs from the default. Pass the database credentials to the API from a Secret. The API offers `GET /api/health` for liveness and `GET /api/ready` for readiness.

`GET /api/products` returns the active catalog. `POST /api/orders` validates inventory and the total on the server. Retrying the same request ID and payload returns the original order.

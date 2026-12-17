# Homelab Ledger

Homelab Ledger tracks servers, self-hosted applications and maintenance in a
shared homelab. A deployment records the installed version of an application on
a server. A label distinguishes instances such as production and staging. Each
task targets one server or deployment and can be assigned to a user. See the
[entity model](docs/ERD.md) for constraints and units.

## Milestone 4

The HTML, CSS and JavaScript SPA uses authenticated AJAX requests to a FlightPHP
REST API. Controllers coordinate actions, views fill native HTML templates and
frontend services handle requests. PHP services enforce record rules and call
the five PDO DAOs. MySQL persists changes across sessions. The local course
build uses synthetic records. Inventory is maintained manually. The application
does not monitor servers, deploy applications or install updates.

### Run locally

Use 64-bit PHP 8.1+ with ctype, curl, mbstring and pdo_mysql, Composer,
Node.js (tested with v24), npm and MySQL 8.0.16+ with enforced checks. From
the repository root run `composer install` and `npm ci`. Keep the npm development
dependencies installed locally for Swagger UI and browser testing.

1. Create an empty local schema with a MySQL administrator account.

   ```sql
   CREATE DATABASE homelab_ledger CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;
   ```

2. Import the [full export](database/homelab-ledger.sql) once into that empty
   database. Adjust the port and administrator username for your environment.

   ```sh
   mysql --host=127.0.0.1 --port=3306 --user=root --password homelab_ledger < database/homelab-ledger.sql
   ```

   **Existing M3 installation** — stop the application and back up the database.
   Rehearse on a disposable copy, then apply
   [migrate-m3-to-m4.sql](database/migrate-m3-to-m4.sql) once in place of the
   full export. Verify existing records, roles, timestamps, hashes and new
   defaults before restarting. MySQL commits each ALTER separately. Restore
   the backup before retrying a partial upgrade.

3. If `backend/config/local.php` does not exist, copy
   [config.example.php](backend/config/config.example.php) to that path.
   Use a dedicated MySQL user with SELECT, INSERT, UPDATE and DELETE on its
   own schema. Set the host, port, database name and credentials. Generate two
   independent secrets by running `openssl rand -hex 32` twice. Set
   `jwt_secret` and `test_jwt_secret` in the ignored config. The optional
   `github_token` stays on the server. Keep config and logs private.
   See [Testing](#testing) for the separate test database.

4. Start the loopback server with the public directory as the document root.

   ```sh
   php -S 127.0.0.1:8081 -t backend/public backend/public/index.php
   ```

   Open [Homelab Ledger](http://127.0.0.1:8081/),
   [Swagger UI](http://127.0.0.1:8081/docs) or the
   [OpenAPI document](http://127.0.0.1:8081/openapi.json). The PHP development
   server handles one request at a time by default. A slow GitHub lookup can
   delay another local API request. Keep the repository root private.

The [landing page](http://127.0.0.1:8081/#/home) includes an
[interactive demo](http://127.0.0.1:8081/#/home/demo). Its labeled examples
reset when you leave the page and never read or write shared records.
Guests can choose **Log in** or **Create account**. A returning user with
a valid session opens Overview directly. All five workspace collections
load through the API. Regular users receive only names and IDs for assignees.

### Sample accounts and permissions

| Role | Email | Password |
| --- | --- | --- |
| Admin | admin@homelab.example | ledger-admin |
| Regular user | user@homelab.example | ledger-user |

Use these accounts only with the local sample export. Anyone who registers
joins the shared workspace as a regular user and signs in immediately. That
includes access to inventory, notes, tasks and assignee names. Review
admission controls and replace demonstration credentials before real use.

- **Admins** manage inventory, tasks and users. Account creation, role changes,
  password resets, email changes and account deletion require the acting
  admin's current password. New accounts start as regular users. Admin-issued
  passwords must be changed at next login. Self-deletion and self-demotion
  are blocked.
- **Regular users** read inventory and tasks, create open tasks assigned to
  themselves and edit the title, description, status and outcome of assigned
  tasks. Only admins can change an existing target, assignment or due date.
  Completing a task requires an outcome. Reopening preserves the outcome
  and clears the UTC completion time.
- **Both roles** edit their own profile through Account. Email or password
  changes require the current password. Sessions use a one-hour JWT stored
  in sessionStorage. Ordinary logout clears this tab. Global logout, role,
  password and email changes invalidate existing tokens at the next request.

### Using the API

In Swagger, execute `POST /api/auth/login`, copy the returned token into
**Authorize** and use a protected operation. For PATCH and DELETE copy the
record's current `row_version` into `X-Record-Version`. A stale write returns
409. Review the newest record before retrying. Missing or expired credentials
give 401, insufficient permissions give 403 and incorrect password confirmation
gives 422. Per-minute limits for login, registration and confirmations are
configurable in local.php. The defaults are 20 logins, 10 registrations and
30 confirmations per minute per IP. Confirmations are also scoped to the
acting user. Excess attempts return 429 with a `Retry-After` header. Bodies
over 65,536 bytes return 413.

FlightPHP middleware and the request logger write readable UTC summaries to
`backend/logs/info.log` and failure events to `backend/logs/error.log`.
Match the request ID in the logs to the `X-Request-ID` response header.
For example, open **Deployments**, select the sample Immich deployment and
click **Refresh release**. Find the release request in the browser Network
panel. Its ID links the API request to the server's GitHub status entry.
The browser only contacts the local API.

### GitHub releases

The application and deployment views call
`GET /api/applications/{id}/release` to show a published GitHub tag, retrieval
time and a link to release notes alongside the installed version where available.
A different tag alone does not establish whether an update is needed.
Successful lookups are cached in memory for 15 minutes. Use **Refresh release**
to check again. Unlinked repositories, missing releases, unavailable GitHub
(502) and provider rate limits (503) have distinct states. Public repositories
work without a token. See the [GitHub releases API](https://docs.github.com/en/rest/releases/releases#get-the-latest-release).

### Testing

Install Chromium once. With the local app running, check the public demo,
account links, pending saves and deletes, keyboard navigation, filters,
responsive layouts and form errors. This suite intercepts API calls and
uses synthetic records. Only static asset requests reach the server.

```sh
node_modules/.bin/playwright install chromium --only-shell
node tests/interactions.mjs http://127.0.0.1:8081
```

Run these checks from the repository root after [local setup](#run-locally).
Use **only synthetic data**. Create an empty `homelab_ledger_test` database
with the same collation as the demo and import `database/homelab-ledger.sql`
once. Keep the original sample accounts and default rate limits.

In `backend/config/local.php`, point `test_database` at `127.0.0.1` and the
separate schema ending in `_test`. Use a dedicated account with SELECT, INSERT,
UPDATE and DELETE on that schema only. Use a different signing key for
`test_jwt_secret` than for `jwt_secret`.

```sh
composer validate
composer audit --locked
npm audit --audit-level=high
npm run format:check
find backend tests -name '*.php' -exec php -l {} \;
find frontend tests -type f \( -name '*.js' -o -name '*.mjs' \) -exec node --check {} \;
php tests/tokens.php
php tests/middleware.php
php tests/github-release.php
node tests/services.mjs
php tests/dao.php
php tests/revocation.php
node tests/http-boundaries.mjs
node tests/api-isolation.mjs
git diff --check
git diff --check origin/main...HEAD
```

The API, permissions and Chromium suites create and delete temporary records.
The browser suite also checks `/tests/templates.html`. Run the suites in
order with a separate server and run ID for each. These servers use the
test database and write logs under `test-results/`.

```sh
(
  set -e
  for suite in api access browser; do
    (
      export HOMELAB_API_TEST_RUN="$(openssl rand -hex 16)"
      php -S 127.0.0.1:18081 -t backend/public backend/public/index.php &
      server=$!
      trap 'kill "$server" 2>/dev/null || true; wait "$server" 2>/dev/null || true' EXIT
      curl --silent --retry 5 --retry-connrefused --retry-delay 1 \
        --output /dev/null http://127.0.0.1:18081/openapi.json
      kill -0 "$server"
      node "tests/$suite.mjs" http://127.0.0.1:18081
    )
  done
)
```

The readiness check expects a 403 because it omits the test header. To retry
a simulated GitHub outage against the live API, prefix the `node` command
inside the loop with `HOMELAB_LIVE_RELEASE=1`.

[AI assistance log](docs/AI_LOG.md)

Public deployment and the live application link are scheduled for M5.

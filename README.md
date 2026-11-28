# MovixZone — Arabic Entertainment Catalogue

An Arabic-first entertainment catalogue project with sections for movies, anime, cartoons, and series, supported by a Node.js server and a database-backed application structure.

> **Portfolio project:** developed as a hands-on web development project with assistance from AI tools. The repository contains application code and database schema/migrations. Configure your own services and only publish media or artwork that you own or are authorized to use.

## Live preview

[Open the MovixZone website](https://movixzone.wisp.uno/)

The live preview is separate from this source-code repository. Features available on the live site may depend on the deployed server, database, and external services.

## Project overview

MovixZone is organized around an entertainment catalogue and its supporting account and administration flows. The codebase includes server routes and controllers for catalogue categories, account features, and admin screens, together with browser-side JavaScript and HTML templates.

## Main areas in the codebase

- **Catalogue pages:** Arabic and English movie sections, anime, cartoons, and series.
- **Browse and watch interface:** catalogue, search, movie details, and watch-page templates.
- **Accounts:** login and registration pages and authentication-related modules.
- **Administration:** admin pages and routes for management tasks.
- **Server structure:** Express-style app/server entry points, routes, controllers, middleware, and services.
- **Database:** SQL schema and migration files, with connection configuration read from environment variables.
- **External catalogue integration:** TMDB-related service modules; an API key must be supplied in local configuration if the integration is used.
- **Frontend assets:** CSS, JavaScript, icons, and a web app manifest under `public/`.

> The presence of a route, page, or service module in the source code does not guarantee that every related feature or external integration is currently configured or production-ready.

## Technology

- Node.js
- Express-style server architecture
- MySQL-compatible database setup
- HTML, CSS, and browser-side JavaScript
- SQL schema and migration scripts
- TMDB service module (API key/configuration required)

## Repository structure

```text
config/         Database and application configuration
controllers/    Request handlers
middleware/     Authentication and error middleware
database/       Schema and migration SQL
models/         Data access modules
public/         CSS, JavaScript, icons, and static assets
routes/         Application routes
scripts/        Utility and maintenance scripts
services/       Authentication, catalogue, and source services
views/          HTML templates
```

## Local setup

1. Install Node.js and a MySQL-compatible database.
2. Clone this repository and install dependencies:

   ```bash
   git clone https://github.com/mazenans666-dotcom/movixzone.git
   cd movixzone
   npm install
   ```

3. Create your local environment file:

   **Windows PowerShell**

   ```powershell
   Copy-Item .env.example .env
   ```

4. Set your own database connection values and any required external API credentials in `.env`.
5. Review `database/schema.sql` and the migration files, then initialize your own development database.
6. Start the application using the command documented in `package.json` or `README-RUN_AR.txt` (if present in your local copy).

Never commit `.env`, database passwords, session secrets, API tokens, or private database exports. The repository intentionally excludes local environment files and large seed/data dumps.

## Database and data

The `database/` directory contains schema and migration files intended to describe the application's database structure. Large seed dumps and personal/local database exports are excluded from this repository. Review SQL scripts before running them against any database.

## Screenshots

Screenshots are intentionally not embedded yet. Add genuine screenshots of the running project (for example, the home page, catalogue, details/watch page, and admin screens) under `docs/screenshots/`, then link them here. Do not use mockups as proof of functionality.

## Content and rights

This repository is intended to demonstrate application development. It does not include movie or episode video files. Only use trailers, posters, metadata, streams, and other media that you own or are licensed/authorized to display. Follow the terms of any external API or content provider you integrate.

## Credits

Built as a learning and portfolio project by the repository owner, with assistance from AI development tools.
## Website Preview

![MovixZone Homepage](./movixzone-homepage.jpg)

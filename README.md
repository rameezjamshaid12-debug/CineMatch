# CineMatch – DSA Semester Project

CineMatch is a movie and TV-show discovery web application. This version preserves the supplied HTML/CSS interface and adds a Node.js backend, persistent user accounts, per-user watchlists, a recommendations API, and a responsive auto-sliding Suggested Films carousel.

## Requirements
- Node.js 18 or newer
- No third-party npm packages are required.

## Run locally
1. Extract the project folder.
2. Open a terminal in the `CineMatch_Project` folder.
3. Run `npm start` (or `node server.js`).
4. Open http://localhost:3000 in your browser.

The server creates `data/db.json` automatically on first run. User accounts and saved favourites are stored there.

## Features
- Home, Movies, TV Shows, and My List views.
- Search across title, genre, and description.
- Expanded movie/TV details modal with rating, cast list, and detailed overview for all 18 catalogue titles.
- User registration and login using password hashing (Node.js `crypto.scrypt`).
- Bearer-token sessions (sessions are held in memory and are cleared when the server restarts).
- Per-account saved favourites.
- Guest favourites stored in the browser.
- Suggested Films carousel with automatic horizontal sliding, previous/next controls, and pause-on-hover/focus.
- REST API for catalogue, authentication, favourites, and recommendations.

## API overview
- `GET /api/health`
- `GET /api/movies`
- `GET /api/movies?type=movie`
- `GET /api/movies?q=space`
- `GET /api/movies/:id`
- `GET /api/recommendations`
- `POST /api/auth/register` – `{ "name", "email", "password" }`
- `POST /api/auth/login` – `{ "email", "password" }`
- `POST /api/auth/logout`
- `GET /api/me` (Bearer token)
- `GET /api/favorites` (Bearer token)
- `POST /api/favorites/:movieId` (Bearer token)
- `DELETE /api/favorites/:movieId` (Bearer token)

## DSA concepts that are genuinely used
1. **Array** – the movie catalogue and filtered result collections.
2. **Set** – prevents duplicate favourite IDs and supports efficient membership checks.
3. **Map / Hash Map** – counts the genres represented in a user's favourites to calculate recommendation preferences.
4. **Linear Search / Filtering** – searches and filters catalogue records by type, genre, title, and description.
5. **Sorting** – recommendation candidates are ordered by a computed score and rating.
6. **Big-O discussion** – catalogue filtering and sorting costs are explained in the viva notes.

## Important project scope notes
- The supplied ZIP contained only `dist/index.html`, `dist/styles.css`, and `dist/app.js`; it did not include a pre-existing backend or a database. This project adds a backend around the supplied frontend.
- The catalogue currently contains the 18 titles supplied in the original frontend. It does not fetch live TMDB data and includes manually curated cast and overview fields for the supplied catalogue; these are static project data and are not fetched live.
- The Play button is intentionally labelled as unavailable; the application is a discovery/watchlist interface, not a streaming service.
- Recommendations are deterministic genre-and-rating recommendations, not an AI model.
- For a production deployment, use HTTPS, persistent session storage, CSRF/rate-limiting controls, backups, and a managed database. The included JSON file is appropriate for a small academic demonstration, not high-concurrency production use.

## Files
- `server.js` – HTTP server, REST API, authentication, favourites, recommendations.
- `public/index.html` – page structure.
- `public/styles.css` – existing theme and responsive styles, plus carousel styling.
- `public/app.js` – frontend behaviour and API integration.
- `data/movies.json` – supplied movie and TV-show catalogue.
- `data/db.json` – created automatically for account data.

## Featured hero slider

The Home page now rotates through featured movies automatically every 2 seconds. Use the left/right arrows or the indicator dots to change slides manually. The slider pauses while the pointer is over the hero or a control inside it has keyboard focus. The featured title, year, genre, rating, description, background artwork, and My List button update together.

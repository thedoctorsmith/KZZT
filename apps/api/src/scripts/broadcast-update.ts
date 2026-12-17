/**
 * Broadcasts a new version announcement to every connected client.
 * Run it inside the API container (the route only accepts local calls):
 *   docker exec kzzt_api_prod node apps/api/dist/scripts/broadcast-update.js <version> [notes]
 */
const [version, releaseNotes] = process.argv.slice(2);
const port = process.env.PORT || '4000';

if (!version) {
  console.error('Usage : broadcast-update.js <version> [notes]');
  process.exit(1);
}

const res = await fetch(`http://127.0.0.1:${port}/api/updates/broadcast`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ version, releaseNotes }),
});

if (!res.ok) {
  console.error(`Échec de la diffusion (HTTP ${res.status})`);
  process.exit(1);
}

console.log(await res.text());

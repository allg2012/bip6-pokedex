#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, '.cache', 'pokeapi-csv');
const OUTPUT = path.join(ROOT, 'assets', 'raw', 'pokedex');
const BASE = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/';
const MAX_DEX = 1025;
const CHUNK_SIZE = 50;
const FILES = [
  'pokemon.csv',
  'pokemon_species.csv',
  'pokemon_species_names.csv',
  'pokemon_species_flavor_text.csv',
  'versions.csv',
  'version_names.csv',
  'pokemon_types.csv',
  'types.csv',
  'type_names.csv',
  'pokemon_moves.csv',
  'pokemon_move_methods.csv',
  'moves.csv',
  'move_names.csv',
];

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field.replace(/\r$/, ''));
      if (row.some((value) => value !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (field.length || row.length) {
    row.push(field.replace(/\r$/, ''));
    rows.push(row);
  }
  const headers = rows.shift() || [];
  return rows.map((values) => Object.fromEntries(headers.map((key, index) => [key, values[index] ?? ''])));
}

function download(url, destination, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error(`Too many redirects for ${url}`));
    https.get(url, (response) => {
      if ([301, 302, 307, 308].includes(response.statusCode)) {
        response.resume();
        return download(response.headers.location, destination, redirects + 1).then(resolve, reject);
      }
      if (response.statusCode !== 200) {
        response.resume();
        return reject(new Error(`HTTP ${response.statusCode} downloading ${url}`));
      }
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => {
        try {
          fs.writeFileSync(destination, Buffer.concat(chunks));
          resolve();
        } catch (error) {
          reject(error);
        }
      });
      response.on('error', reject);
    }).on('error', reject);
  });
}

async function getCsv(filename) {
  const localPath = path.join(CACHE, filename);
  if (!fs.existsSync(localPath) || fs.statSync(localPath).size === 0) {
    console.log(`Downloading ${filename}`);
    await download(BASE + filename, localPath);
  }
  return parseCsv(fs.readFileSync(localPath, 'utf8'));
}

function englishName(rows, foreignKey, id, fallback) {
  const row = rows.find((item) => Number(item[foreignKey]) === id && Number(item.local_language_id) === 9);
  return row?.name || fallback;
}

function asciiJson(value) {
  return JSON.stringify(value).replace(/[\u007f-\uffff]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

async function main() {
  fs.mkdirSync(CACHE, { recursive: true });
  fs.mkdirSync(OUTPUT, { recursive: true });
  const tables = {};
  for (const filename of FILES) tables[filename] = await getCsv(filename);

  const pokemon = tables['pokemon.csv'];
  const speciesTable = new Map(tables['pokemon_species.csv'].map((row) => [Number(row.id), row]));
  const defaultPokemon = new Map(pokemon.filter((row) => row.is_default === '1').map((row) => [Number(row.species_id), row]));
  const speciesNames = tables['pokemon_species_names.csv'];
  const flavorRows = tables['pokemon_species_flavor_text.csv'];
  const versions = tables['versions.csv'];
  const versionNames = tables['version_names.csv'];
  const versionNameById = new Map(versions.map((row) => [Number(row.id), englishName(versionNames, 'version_id', Number(row.id), row.identifier)]));
  const typeNames = tables['type_names.csv'];
  const typeNamesById = new Map(tables['types.csv'].map((row) => [Number(row.id), englishName(typeNames, 'type_id', Number(row.id), row.identifier)]));
  const typesByPokemon = new Map();
  for (const row of tables['pokemon_types.csv']) {
    const pokemonId = Number(row.pokemon_id);
    if (!typesByPokemon.has(pokemonId)) typesByPokemon.set(pokemonId, []);
    typesByPokemon.get(pokemonId).push({ slot: Number(row.slot), name: typeNamesById.get(Number(row.type_id)) || 'Unknown' });
  }
  const moveMethodId = Number(tables['pokemon_move_methods'].find((row) => row.identifier === 'level-up')?.id || 1);
  const moveNames = tables['move_names.csv'];
  const moveNameById = new Map(tables['moves.csv'].map((row) => [Number(row.id), englishName(moveNames, 'move_id', Number(row.id), row.identifier.replaceAll('-', ' '))]));
  const movesByPokemon = new Map();
  for (const row of tables['pokemon_moves.csv']) {
    if (Number(row.version_group_id) !== 25 || Number(row.pokemon_move_method_id) !== moveMethodId) continue;
    const pokemonId = Number(row.pokemon_id);
    if (!movesByPokemon.has(pokemonId)) movesByPokemon.set(pokemonId, new Map());
    movesByPokemon.get(pokemonId).set(`${row.move_id}:${row.level}`, {
      name: moveNameById.get(Number(row.move_id)) || `Move ${row.move_id}`,
      level: Number(row.level),
    });
  }

  const dex = [];
  for (let id = 1; id <= MAX_DEX; id++) {
    const species = speciesTable.get(id);
    const mon = defaultPokemon.get(id);
    if (!species || !mon) {
      console.warn(`Skipping species #${id}: no default Pokémon row found`);
      continue;
    }
    const nameRow = speciesNames.find((row) => Number(row.pokemon_species_id) === id && Number(row.local_language_id) === 9);
    const flavors = flavorRows
      .filter((row) => Number(row.species_id) === id && Number(row.language_id) === 9)
      .sort((a, b) => Number(a.version_id) - Number(b.version_id));
    const flavor = flavors[0];
    const types = (typesByPokemon.get(Number(mon.id)) || []).sort((a, b) => a.slot - b.slot).map((item) => item.name);
    const moves = Array.from((movesByPokemon.get(Number(mon.id)) || new Map()).values())
      .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
    dex.push({
      id,
      name: nameRow?.name || species.identifier.replaceAll('-', ' '),
      types,
      heightM: Number(mon.height) / 10,
      weightKg: Number(mon.weight) / 10,
      description: flavor ? flavor.flavor_text.replace(/[\n\f]/g, ' ').replace(/\s+/g, ' ').trim() : '',
      entryVersion: flavor ? versionNameById.get(Number(flavor.version_id)) || '' : '',
      moves,
    });
  }

  for (const filename of fs.readdirSync(OUTPUT)) {
    if (/^(chunk-\d{3}\.json|catalog\.json)$/.test(filename)) fs.unlinkSync(path.join(OUTPUT, filename));
  }
  const chunks = [];
  for (let offset = 0; offset < dex.length; offset += CHUNK_SIZE) {
    const entries = dex.slice(offset, offset + CHUNK_SIZE);
    const filename = `chunk-${String(Math.floor(offset / CHUNK_SIZE) + 1).padStart(3, '0')}.json`;
    fs.writeFileSync(path.join(OUTPUT, filename), `${asciiJson(entries)}\n`);
    chunks.push({ file: filename, first: entries[0].id, last: entries.at(-1).id, count: entries.length });
  }
  fs.writeFileSync(path.join(OUTPUT, 'catalog.json'), `${asciiJson({ source: 'PokeAPI/pokeapi data/v2/csv', language: 'en', maxDex: MAX_DEX, chunkSize: CHUNK_SIZE, chunks })}\n`);
  console.log(`Built ${dex.length} Pokémon into ${chunks.length} chunks in ${OUTPUT}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

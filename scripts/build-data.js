#!/usr/bin/env node
'use strict';

// Fetches the PokéAPI repository's CSV exports and builds ASCII-only,
// 50-species JSON chunks in assets/raw/pokedex. Requires Node.js 18+.
const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');
const { promisify } = require('node:util');
const { pipeline } = require('node:stream');
const pipe = promisify(pipeline);

const BASE = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/';
const CACHE = path.resolve(__dirname, '../.cache/pokeapi-csv');
const OUTPUT = path.resolve(__dirname, '../assets/raw/pokedex');
const MAX_DEX = 1025;
const CHUNK_SIZE = 50;
const FILES = [
  'pokemon.csv', 'pokemon_species.csv', 'pokemon_species_names.csv',
  'pokemon_species_flavor_text.csv', 'versions.csv', 'version_names.csv',
  'pokemon_types.csv', 'types.csv', 'type_names.csv', 'pokemon_moves.csv',
  'pokemon_move_methods.csv', 'moves.csv', 'move_names.csv',
];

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
      const output = fs.createWriteStream(destination);
      pipe(response, output).then(resolve, reject);
    }).on('error', reject);
  });
}

async function getCsv(filename) {
  const local = path.join(CACHE, filename);
  if (!fs.existsSync(local) || fs.statSync(local).size === 0) {
    await download(BASE + filename, local);
  }
  return parseCsv(fs.readFileSync(local, 'utf8'));
}

// Parse standard comma-separated CSV, including escaped quotes and newlines.
function parseCsv(input) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"' && input[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n') {
      row.push(field.replace(/\r$/, '')); field = '';
      if (row.some((value) => value !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field.length || row.length) { row.push(field.replace(/\r$/, '')); rows.push(row); }
  const headers = rows.shift() || [];
  return rows.map((values) => Object.fromEntries(headers.map((header, i) => [header, values[i] ?? ''])));
}

function englishName(rows, idField, id, fallback) {
  const row = rows.find((item) => Number(item[idField]) === id && Number(item.local_language_id ?? item.language_id) === 9);
  return row ? row.name : fallback;
}

function asciiJson(value) {
  return JSON.stringify(value).replace(/[\u007f-\uffff]/g, (char) => {
    const code = char.charCodeAt(0);
    return `\\u${code.toString(16).padStart(4, '0')}`;
  });
}

async function main() {
  fs.mkdirSync(CACHE, { recursive: true });
  fs.mkdirSync(OUTPUT, { recursive: true });
  const data = {};
  for (const filename of FILES) {
    process.stdout.write(`Fetching ${filename}... `);
    data[filename] = await getCsv(filename);
    console.log(`${data[filename].length} rows`);
  }

  const pokemonRows = data['pokemon.csv'];
  const speciesRows = data['pokemon_species.csv'];
  const speciesNames = data['pokemon_species_names.csv'];
  const flavorRows = data['pokemon_species_flavor_text.csv'];
  const versionNames = data['version_names.csv'];
  const versions = data['versions.csv'];
  const typeNames = data['type_names.csv'];
  const typeRows = data['pokemon_types.csv'];
  const moveRows = data['pokemon_moves.csv'];
  const moveMethods = data['pokemon_move_methods.csv'];
  const moveNames = data['move_names.csv'];
  const moves = data['moves.csv'];

  const defaultPokemon = new Map(pokemonRows.filter((p) => p.is_default === '1').map((p) => [Number(p.species_id), p]));
  const speciesById = new Map(speciesRows.map((s) => [Number(s.id), s]));
  const typeIdsByPokemon = new Map();
  for (const row of typeRows) {
    const id = Number(row.pokemon_id);
    if (!typeIdsByPokemon.has(id)) typeIdsByPokemon.set(id, []);
    typeIdsByPokemon.get(id).push({ slot: Number(row.slot), type: Number(row.type_id) });
  }
  const englishTypes = new Map(data['types.csv'].map((t) => [Number(t.id), englishName(typeNames, 'type_id', Number(t.id), t.identifier)]));
  const levelUpMethod = Number((moveMethods.find((m) => m.identifier === 'level-up') || {}).id || 1);
  const moveNamesById = new Map(moves.map((move) => [Number(move.id), englishName(moveNames, 'move_id', Number(move.id), move.identifier.replaceAll('-', ' '))]));
  const movesByPokemon = new Map();
  for (const row of moveRows) {
    if (Number(row.version_group_id) !== 25 || Number(row.pokemon_move_method_id) !== levelUpMethod) continue;
    const id = Number(row.pokemon_id);
    if (!movesByPokemon.has(id)) movesByPokemon.set(id, new Map());
    movesByPokemon.get(id).set(`${row.move_id}:${row.level}`, {
      name: moveNamesById.get(Number(row.move_id)) || `Move ${row.move_id}`,
      level: Number(row.level),
    });
  }
  const versionNameById = new Map(versions.map((v) => [Number(v.id), englishName(versionNames, 'version_id', Number(v.id), v.identifier)]));
  const species = [];
  for (let id = 1; id <= MAX_DEX; id++) {
    const source = defaultPokemon.get(id);
    const record = speciesById.get(id);
    if (!source || !record) {
      console.warn(`Skipping #${id}: source row not found`);
      continue;
    }
    const fallbackName = record.identifier.replaceAll('-', ' ');
    const nameRow = speciesNames.find((item) => Number(item.pokemon_species_id) === id && Number(item.local_language_id ?? item.language_id) === 9);
    const flavor = flavorRows
      .filter((item) => Number(item.species_id) === id && Number(item.language_id) === 9)
      .sort((a, b) => Number(a.version_id) - Number(b.version_id))[0];
    const types = (typeIdsByPokemon.get(Number(source.id)) || [])
      .sort((a, b) => a.slot - b.slot)
      .map((item) => englishTypes.get(item.type) || 'Unknown');
    const learnset = Array.from((movesByPokemon.get(Number(source.id)) || new Map()).values())
      .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
    species.push({
      id,
      name: nameRow ? nameRow.name : fallbackName,
      types,
      heightM: Number(source.height) / 10,
      weightKg: Number(source.weight) / 10,
      description: flavor ? flavor.flavor_text.replace(/[\\n\\f]/g, ' ').replace(/\\s+/g, ' ').trim() : '',
      entryVersion: flavor ? (versionNameById.get(Number(flavor.version_id)) || '') : '',
      moves: learnset,
    });
  }

  // Remove generated chunks from older builds so the manifest only describes this build.
  for (const name of fs.readdirSync(OUTPUT)) {
    if (/^(chunk-\\d{3}\\.json|catalog\\.json)$/.test(name)) fs.unlinkSync(path.join(OUTPUT, name));
  }
  const catalog = [];
  for (let start = 0; start < species.length; start += CHUNK_SIZE) {
    const chunk = species.slice(start, start + CHUNK_SIZE);
    const chunkNumber = Math.floor(start / CHUNK_SIZE) + 1;
    const filename = `chunk-${String(chunkNumber).padStart(3, '0')}.json`;
    fs.writeFileSync(path.join(OUTPUT, filename), asciiJson(chunk) + '\n');
    catalog.push({ file: filename, first: chunk[0].id, last: chunk[chunk.length - 1].id, count: chunk.length });
  }
  fs.writeFileSync(path.join(OUTPUT, 'catalog.json'), asciiJson({ source: 'PokeAPI/pokeapi data/v2/csv', language: 'en', maxDex: MAX_DEX, chunkSize: CHUNK_SIZE, chunks: catalog }) + '\n');
  console.log(`Built ${species.length} species in ${catalog.length} chunks at ${OUTPUT}`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; });

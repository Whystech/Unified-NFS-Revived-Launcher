'use strict';

const entries = require('../config/games.json');

function httpsUrl(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Expected a plain HTTPS URL.');
  return url;
}

const games = new Map();
for (const game of entries) {
  if (!/^[a-z0-9]+$/.test(game.id) || games.has(game.id)) throw new Error('Invalid game ID in the catalogue.');
  const { origin, hostname } = httpsUrl(game.website);
  const choices = new Set();
  for (const choice of game.choices ?? []) {
    if (!/^[a-z0-9]+$/.test(choice.id) || choices.has(choice.id) || httpsUrl(choice.url).origin !== origin) {
      throw new Error(`Invalid launch choice for ${game.id}.`);
    }
    choices.add(choice.id);
  }
  if (httpsUrl(game.launch).origin !== origin) throw new Error(`Invalid launch origin for ${game.id}.`);
  games.set(game.id, { ...game, hostname });
}

function gameById(id) {
  const game = games.get(id);
  if (!game) throw new Error('Choose a game from the library.');
  return game;
}

function customLaunchUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) throw new Error('Enter a valid HTTPS game URL.');
  try {
    const url = httpsUrl(value.trim());
    if (navigation(url.href) !== 'allow') throw new Error('Not a game URL.');
    return url.href;
  } catch {
    throw new Error('Enter a game URL beginning with https://, without a username or password.');
  }
}

function launchUrl(game, choiceId, overrides = {}) {
  if (Object.hasOwn(overrides, game.id)) {
    if (choiceId !== '') throw new Error('Restore the original game URL to use its built-in choices.');
    return customLaunchUrl(overrides[game.id]);
  }
  if (choiceId === '') return game.launch;
  const choice = game.choices?.find(entry => entry.id === choiceId);
  if (!choice) throw new Error('Choose a listed game entry point.');
  return choice.url;
}

function navigation(value) {
  if (value === 'about:blank') return 'allow';
  try {
    const url = httpsUrl(value);
    if (['discord.gg', 'discord.com', 'ko-fi.com', 'github.com', 'www.youtube.com'].includes(url.hostname)) {
      return 'external';
    }
    return 'allow';
  } catch {
    return 'deny';
  }
}

module.exports = { catalogue: [...games.values()], gameById, launchUrl, customLaunchUrl, navigation };

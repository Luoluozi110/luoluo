// 工作区把网页放在 feihuaqi-playable/，发布仓库直接将它放在根目录。
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const mpRoot = fileURLToPath(new URL('../', import.meta.url));
export const h5Root = [resolve(mpRoot, '../feihuaqi-playable'), resolve(mpRoot, '..')]
  .find(dir => existsSync(resolve(dir, 'js/engine/game.js')) && existsSync(resolve(dir, 'config/attrs.json')));
if (!h5Root) throw new Error('未找到包含 js/engine 和 config 的网页游戏目录');

export function publishText(file, source) {
  const normalized = source.replace(/\r\n/g, '\n');
  if (existsSync(file) && readFileSync(file, 'utf8').replace(/\r\n/g, '\n') === normalized) return;
  if (process.argv.includes('--check')) throw new Error('小程序文件与源文件不一致 ' + file);
  mkdirSync(dirname(file), {recursive:true});
  writeFileSync(file, normalized, 'utf8');
}

export const MAIN_PKG = [
  'schools',
  'talents',
  'talent-upgrade',
  'synergies',
  'npcs',
  'npc-mechanics',
  'board',
  'questions',
  'events',
  'narrative',
  'grades',
  'attrs',
  'numeric',
  'inspiration',
  'affinity',
  'sky',
  'leaderboard',
  'album',
  'sidequests',
  'sidequest-npcs',
  'sidequest-talents',
];

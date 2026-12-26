import {existsSync} from 'node:fs';

// 发布目录以仓库根目录为网页根，本地工作区把网页放在 feihuaqi-playable 子目录。
const repo=new URL('../../../',import.meta.url);
export const webRoot=existsSync(new URL('feihuaqi-playable/tests/dom-fixture.mjs',repo))
  ? new URL('feihuaqi-playable/',repo) : repo;
export const {JSDOM}=await import(new URL('tests/dom-fixture.mjs',webRoot));

// 为每个实际文件生成一个 URL，旧 import 上的版本参数也映射到同一模块。
// 在网页根目录运行 node tests/build-web-map.mjs [--check]。保留未关联资源与页面内容。
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,join,posix} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const root=dirname(fileURLToPath(new URL('../index.html',import.meta.url)));
const read=p=>readFileSync(join(root,p),'utf8').replaceAll('\r\n','\n');
const commit=(name,input)=>{
  const path=join(root,name),before=readFileSync(path,'utf8');
  if(before.replaceAll('\r\n','\n')===input)return;
  if(process.argv.includes('--check'))throw Error(name+' 缓存版本已过期，请运行 node tests/build-web-map.mjs');
  writeFileSync(path,before.includes('\r\n')?input.replaceAll('\n','\r\n'):input);
};
const stamp=text=>'20261227-'+createHash('sha256').update(text).digest('hex').slice(0,12);
const version=(name,source=read(name))=>name+'?v='+stamp(source);
const modules=['js/engine','js/ui'].flatMap(dir=>readdirSync(join(root,dir)).filter(f=>f.endsWith('.js')).map(f=>'./'+dir+'/'+f)).sort();
const imports={};
for(const module of modules)imports[module]=version(module);
for(const module of modules){
  const matches=read(module).matchAll(/(?:from\s*|import\s*\(?\s*)['"](\.{1,2}\/[^'"?#]+\.js(?:\?[^'"]+)?)['"]/g);
  for(const [,url] of matches){
    const key='./'+posix.join(posix.dirname(module),url),target=key.split('?')[0];
    assert.ok(imports[target],module+' 引用了未收录模块 '+target);
    imports[key]=imports[target];
  }
}
const opening='assets/fonts/WenxinOpening-400.woff2';
const openingUrl=version(opening,readFileSync(join(root,opening)));
const withFont=source=>source.replace(/assets\/fonts\/WenxinOpening-400\.woff2(?:\?[^'"]+)?/g,openingUrl);
const styles={};
for(const sheet of ['base','board','ui']){
  const file='css/'+sheet+'.css';
  const text=withFont(read(file)).replace(/(@import\s+url\(['"]\.\/)([^?'"]+\.css)(?:\?[^'"]+)?(['"]\))/g,
    (_,head,css,tail)=>head+version('css/'+css).slice(4)+tail);
  if(sheet==='base')assert.ok(text.includes('../'+openingUrl),'样式缺少开局字体');
  commit(file,text);
  styles[file]=version(file,text);
}
const html=withFont(read('index.html')).replace(/(<script type="importmap" id="numeric-module-map">)[\s\S]*?(<\/script>)/,
  (_,open,close)=>open+JSON.stringify({imports})+close)
  .replace(/(href=")(css\/(?:base|board|ui)\.css)(?:\?[^"]+)?"/g,(_,a,k)=>a+styles[k]+'"')
  .replace(/((?:src|href)=")(js\/(?:ui|engine)\/[\w-]+\.js)(?:\?[^"]+)?"/g,(_,a,k)=>{
    assert.ok(imports['./'+k],k);
    return a+imports['./'+k].slice(2)+'"';
  });
assert.ok(html.includes(JSON.stringify({imports})));
assert.ok(html.includes('src="'+imports['./js/ui/app.js'].slice(2)+'"'));
assert.ok(html.includes('href="'+openingUrl+'"'),'缺少开局字体预载');
commit('index.html',html);
console.log(modules.length+' 个模块，'+(Object.keys(imports).length-modules.length)+' 个兼容地址，3 组样式已核对');

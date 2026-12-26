"""python tests/build-opening-font.py  (fontTools + brotli). Run from the Web root."""
import sys
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools import subset

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'fonts/noto-serif-sc/NotoSerifSC-400.woff2'
DEST = ROOT / 'assets/fonts/WenxinOpening-400.woff2'
app = (ROOT / 'js/ui/app.js').read_text(encoding='utf-8')
text = app[app.index('function buildMainMenu('):app.index('async function startGame(')]
text += app[app.index('function configSummary('):app.index('function updateConfigStatus(')]
text += app[app.index('function openCustomConfig('):app.index('async function loadGame(')]
for f in ['js/ui/sound-settings.js', 'config/schools.json', 'index.html']:
    text += (ROOT / f).read_text(encoding='utf-8')
# Keep the opening shell independent from subsequent game content.
text += '博闻辞宗奇士诗词联笔力思学慧才情文心灵感名篇空行囊桃花书院未读继续自动手动旧档主菜单自定义新手设置操作说明教学一场选流派配记录战绩与图鉴'
text += ''.join(chr(n) for n in range(32,127)) + '，。！？、·《》〈〉【】（）…「」—–－：；“”‘’＋％×→←↗'
font = TTFont(SOURCE, recalcTimestamp=False)
codes = set(map(ord,text)) & font.getBestCmap().keys()
# Preserve the known alternate wording used by the local guide and the release branch.
inventory=DEST.with_name('opening-characters.txt')
if inventory.exists():
    codes.update(set(map(ord,inventory.read_text(encoding='utf-8'))) & font.getBestCmap().keys())
if '--check' in sys.argv:
    actual = TTFont(DEST).getBestCmap()
    missing = sorted(codes-set(actual))
    if missing:
        raise SystemExit('Missing opening glyphs: '+ascii(''.join(map(chr,missing))))
    if DEST.stat().st_size > 180*1024:
        raise SystemExit('Opening font exceeds 180 KiB')
    print('Opening font OK:',len(actual),'characters,',DEST.stat().st_size,'bytes')
    sys.exit(0)
options = subset.Options()
options.layout_features = ['kern','liga','ccmp','locl']
options.name_IDs = [0,1,2,3,4,5,6,13,14]
tool = subset.Subsetter(options=options)
tool.populate(unicodes=codes)
tool.subset(font)
for name in font['name'].names:
    if name.nameID in (1,3,4,6):
        value = {1:'Wenxin Opening',3:'WenxinOpening-Regular-20261227',
                 4:'Wenxin Opening Regular',6:'WenxinOpening-Regular'}[name.nameID]
        name.string = value.encode(name.getEncoding())
font.flavor='woff2'
DEST.parent.mkdir(parents=True,exist_ok=True)
font.save(DEST)
inventory.write_bytes((''.join(map(chr,sorted(codes)))+'\n').encode('utf-8'))
print('Opening font:',len(codes),'characters,',DEST.stat().st_size,'bytes')

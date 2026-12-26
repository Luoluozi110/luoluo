// 纸上小景采用固定的四种图稿。配置只引用物件编号，不能注入 SVG 或样式。
const washes = `<path fill="#bb8243" opacity=".12" d="M11 68C-5 50 25 21 51 12S98 8 116 31C131 54 107 78 87 82S28 91 11 68Z"/>
  <circle cx="86" cy="29" r="20" fill="#c55944" opacity=".12"/>
  <path fill="#5d6753" opacity=".16" d="M12 79Q59 68 117 77L94 81 106 82Q48 86 12 79Z"/>`;
const rest = `<path fill="#566656" stroke="#304a44" stroke-width="1.6" d="M13 71C23 68 26 49 31 49S38 62 44 58 53 32 59 32 70 55 74 57 86 43 91 46 96 65 109 67L111 74Q60 79 14 76Z"/>
  <path d="M18 70L31 51 28 65 38 67 58 35 51 61 62 52 67 62 74 60 90 48 86 66 93 63 98 70Z" fill="#c8c9a3" opacity=".7"/>
  <path d="M18 73Q60 68 103 72M54 57L51 67M55 51L60 39" fill="none" stroke="#f4dfab" stroke-width="1.6"/>`;
const book = `<path d="M14 61L62 52 112 62 113 76 60 84 13 74Z" fill="#324e48"/>
  <path d="M17 64L59 72 110 64 110 73 59 80 17 72Z" fill="#ece0bd"/>
  <path d="M18 66L60 75 107 67M18 70L58 78 109 71" fill="none" stroke="#b7a581" stroke-width="1"/>
  <path d="M6 60Q20 46 56 59 88 43 117 60L63 71 56 70Z" fill="#f7ebca" stroke="#997b58"/>
  <path d="M18 57L50 64M25 55L49 60M64 62L92 56M72 64L103 58" fill="none" stroke="#89775a" stroke-dasharray="3 2"/>`;
const illustrations = new Map([
  ['empty_rest',rest+`<g fill="#ae4536"><path d="M23 26Q13 16 28 15 35 24 23 26M23 26Q38 18 38 28 32 36 23 26M23 26Q31 40 19 39 13 35 23 26M23 26Q10 37 9 27 10 21 23 26M23 26Q7 20 14 13 20 9 23 26"/>
    <path opacity=".65" d="M57 23Q43 26 46 16Q52 13 57 23M113 55Q96 58 102 46Q111 42 113 55"/></g>
    <circle cx="23" cy="26" r="3" fill="#e9bc6a"/>`],
  ['faded_pen',rest+`<g transform="rotate(-22 64 46)">
      <rect x="37" y="38" width="86" height="8" rx="3" fill="#723e2c"/>
      <path d="M44 40L117 40" stroke="#d79e5e" stroke-width="2"/>
      <path d="M33 37H52V47H33Z" fill="#293b36"/>
      <path d="M37 38V46M48 38V46M51 38V46M118 38V46" stroke="#d7af68" stroke-width="1.7"/>
      <path d="M33 37C21 32 15 47 1 46 8 49 27 54 33 46Z" fill="#a76a4e"/>
      <path d="M33 40Q24 38 4 47 18 53 33 44Z" fill="#42695c"/>
      <path d="M8 47L28 43" stroke="#daba7c" stroke-width="1.8"/>
    </g>`],
  ['lamp',book+`<path fill="#937036" stroke="#614227" d="M35 37Q63 42 89 36 81 48 66 49L69 59 81 63Q65 69 45 63L57 59 58 49Q43 48 35 37Z"/>
      <path d="M47 43Q61 47 79 43M61 51V60M52 63L72 63" fill="none" stroke="#edde9b" stroke-width="2.3"/>
      <path d="M68 39Q70 36 62 31" stroke="#423825" fill="none" stroke-width="2.8"/>
      <path d="M63 35C45 30 62 16 62 3Q86 27 63 35Z" fill="#c5652d"/>
      <path d="M63 34Q55 27 65 17 72 28 63 34Z" fill="#f8d884"/>`],
  ['leaf',book+`<path d="M58 61C25 48 53 27 86 12Q96 56 58 61Z" fill="#ae6b2b" stroke="#774727"/>
      <path d="M47 75L86 13M57 58L52 38M61 52L58 31M68 43L69 25M58 58L80 47M66 47L84 36M75 33L84 27" stroke="#f3c577" stroke-width="1.7" fill="none"/>
      <path d="M47 74L58 58" stroke-width="2.2" stroke="#664c28"/>`]
]);

export function echoArt(prop) {
  const drawing=illustrations.get(prop);
  return drawing ? `<svg class="echo-art" viewBox="0 0 128 94" focusable="false" aria-hidden="true">${washes}${drawing}</svg>` : '';
}
export function echoCue(echoes) {
  const first = (echoes || []).find(item=>illustrations.has(item.prop));
  if (!first) return '';
  return ['empty_rest','leaf'].includes(first.prop) ? 'paper' : 'brush';
}

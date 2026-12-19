// 第1層の道具絵。64角の原画を一覧と入手時に共用する。
const dark = '#342231', gold = '#ffc960', ivory = '#fff1cc', jade = '#56bca2';
const path = (d, fill, stroke = dark, width = 2) =>
  '<path d="' + d + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + width + '"/>';
const line = (d, color = gold, width = 2) => path(d, 'none', color, width);
const disk = (x, y, r, fill, stroke = dark) =>
  '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2"/>';
const tilt = (angle, shapes) => '<g transform="rotate(' + angle + ' 32 32)">' + shapes + '</g>';

function brush(color, band, tip) {
  return tilt(40,
    path('M28 6Q32 2 36 6V40H28Z', color) +
    line('M31 9V32', ivory, 1.7) +
    path('M26 33H38V41H26Z', band) +
    path('M27 41H37Q42 54 28 62Q31 57 27 52Q24 47 27 41', ivory) +
    path('M27 52Q32 53 37 49Q36 56 28 62Q31 57 27 52', tip, tip, 1));
}
function ink(color, motif) {
  return tilt(28, path('M20 7H40L45 12V55L40 59H20Z', '#211d29') +
    path('M20 7H40V54H20Z', color) + line('M23 12H37M23 49H37M23 15H37', gold, 1.5) +
    line(motif, gold, 2.2));
}
function paper(color, lines) {
  return tilt(15, path('M13 11H47Q54 11 54 19L50 52Q50 57 43 57H13Z', '#b77a41') +
    path('M11 7H47Q43 12 46 18L49 46Q49 52 43 52H15Q18 47 15 39Z', color) +
    line('M20 12V43M40 14L43 46', '#ca9151', 1.4) + line(lines, '#68412b'));
}
function seal(color, motif) {
  return path('M11 36L32 27L53 36V52L32 60L11 52Z', '#9e372b') +
    path('M11 34L32 25L53 34L32 43Z', gold) +
    path('M21 33L24 26Q15 5 32 5Q49 5 40 26L43 33L32 37Z', color) +
    line('M24 16Q25 9 32 9', ivory, 3) + disk(32, 18, 4, dark, gold) +
    line('M12 47L32 54L52 47', gold) + line(motif, ivory, 1.6);
}
function cup(drink, glaze) {
  return path('M5 48Q32 41 59 48Q57 58 32 58Q7 58 5 48', glaze) +
    path('M9 26Q11 50 32 52Q53 50 55 26', glaze) +
    path('M9 26C9 13 55 13 55 26C55 39 9 39 9 26', drink) +
    line('M16 27Q22 21 33 22', ivory, 2.5) + line('M15 38Q32 46 49 38', gold);
}

const art = {
  coins: disk(32, 35, 26, '#a65b22') + disk(32, 30, 26, gold) +
    disk(32, 30, 21, '#de8d2e', '#ffeb97') + path('M23 21H41V39H23Z', dark, '#ffda75', 3) +
    line('M14 30H19M45 30H50M32 12V17M32 43V48', '#874423', 3) + line('M12 17Q18 7 30 7', ivory, 3),
  tea: cup('#bf6827', ivory) + line('M24 16C18 11 29 9 23 4M37 13Q33 9 38 3', '#fff1cf', 3),
  longjing: cup('#b5cc4c', jade) + path('M32 18Q35 3 54 5Q49 18 32 18', '#84c656') +
    path('M31 18Q16 19 13 5Q28 5 31 18', jade),
  liangpi: cup('#fff0ab', '#81aace') + line('M15 25Q20 17 25 26T35 25T45 26', '#c14b27', 3) +
    line('M36 21L55 3M41 24L60 10', '#e6a465', 3),
  tanghulu: line('M12 60L52 5', '#ddb171', 4) +
    [[22,45],[33,30],[44,15]].map(([x,y]) => disk(x,y,11,'#ce352c') + line('M'+(x-6)+' '+y+'q1 -6 6 -6',ivory,3)).join(''),
  jiaguPian: path('M13 8L39 4L56 17L49 35L55 44L34 59L9 50L14 32L6 20Z', '#dfb77a') +
    path('M15 10L38 6L52 18L41 45L18 49Z', ivory, '#c99660') +
    line('M21 18L37 16L36 30L22 33ZM29 13L30 43M22 25L36 23M41 45L34 37', '#854427'),
  yinZhong: path('M32 19C10 26 9 58 32 58C56 58 54 28 32 19', '#bf7434') +
    path('M32 23Q32 5 55 5Q51 24 32 23M31 23Q10 25 7 9Q26 7 31 23', jade) +
    line('M34 43V29L42 34', ivory, 3) + disk(29,45,5,ivory,ivory),
  moDing: ink('#454355', 'M25 24H35V35H25ZM30 24V41M25 30H35M25 41H35'),
  qingtongPian: path('M6 22L22 6L46 10L58 30L44 56L22 52L10 40Z', '#39766b') +
    path('M9 21L21 8L46 11L53 29L42 49L22 45L14 37Z',jade) +
    line('M17 21H43V36H23V27H35V31H29M20 41L40 44', '#eed37c', 3),
  zhubi: brush('#dfae4c','#77a85a',dark),
  langhaobi: brush('#ac4534',gold,'#9a492d'),
  qingtongbi: brush(jade,'#427a77','#255168'),
  shiyan: tilt(20, path('M10 17Q10 4 32 4Q54 4 54 17V49Q54 59 32 59Q10 59 10 49Z','#514d63') +
    path('M16 18Q18 9 32 9Q46 9 48 18V46Q32 53 16 46Z','#242235') +
    line('M18 42Q32 30 46 42M20 19Q21 14 29 14','#9392ae',3)),
  zhumo: ink('#c53730','M30 19V42M23 28H37M24 24H36M23 39L30 29L37 39'),
  qingmo: ink('#267968','M24 22H36M30 18V30M23 29H37M26 41V33H34V41'),
  songyanmo: ink('#272638','M30 20L23 30H37L30 20M30 30L22 39H38L30 30V44'),
  qingyinmo: ink('#335c9b','M34 37V21L39 26M27 34H34V39H27ZM22 26H26'),
  zhuzhi: paper('#eaca83','M28 15L29 42M24 21L32 22M26 32L33 31M35 14L37 38'),
  xuanzhi: paper(ivory,'M23 36L29 23L33 30L36 26L41 36M24 41H39') + disk(36,17,4,'#ce4037'),
  lianzhuyin: seal(jade,'M16 40L26 44M16 44L26 48M38 45L47 41'),
  huixinyin: seal('#e4533e','M16 41L21 46L27 43M38 45L42 48L47 42'),
  letter: tilt(-12, path('M6 17H58V50H6Z', '#db9556') +
    path('M6 17L32 37L58 17Z', ivory) + line('M6 49L24 32M58 49L40 32', '#995b3c') +
    disk(32, 36, 7, '#ba5039') + line('M29 36H35', gold)),
  compass: disk(32, 32, 26, gold) + disk(32, 32, 21, '#225a63') +
    tilt(28, path('M32 13L40 32L32 51L24 32Z', ivory) + path('M32 13L40 32H24Z', '#ef714c')) +
    line('M32 12v3m20 17h-3M32 52v-3M12 32h3', gold),
  trainingTarget: path('M27 42H36L40 60H23Z', '#a06943') +
    disk(31, 27, 23, '#efb05f') + disk(31, 27, 16, '#b74835') +
    disk(31, 27, 8, ivory) + line('M31 27L56 9M46 10L56 9L55 18', '#275957', 3),
  chestClosed: path('M7 29L12 15Q32 7 52 15L57 29V50L32 60L7 50Z', '#a0613e') +
    path('M7 29L31 36L57 29L52 15Q32 7 12 15Z', '#d09454') +
    path('M10 29L17 30V51L10 48ZM48 30L55 28V49L48 52Z', gold) +
    path('M26 31H38V44H26Z', gold) + disk(32, 37, 2, dark) +
    line('M31 45V57M13 20Q32 12 50 20', '#72442b'),
  chestOpen: path('M8 29L12 8L49 7L57 28L32 42Z', '#a0613e') +
    path('M12 27L17 13H45L51 26L32 36Z', '#59342d') +
    path('M8 30L32 22L57 30L32 43Z', '#864528') +
    disk(22, 28, 7, gold) + disk(33, 26, 7, '#efb74d') + disk(43, 30, 7, gold) +
    path('M7 30L32 39L57 30V50L32 60L7 50Z', '#a0613e') +
    path('M8 31L32 39L56 31V36L32 44L8 36Z', gold) +
    path('M27 40H37V49H27Z', gold) + disk(32, 44, 2, dark) +
    line('M32 51V57M5 19L2 15M58 17L62 12', '#f9d37f', 2),
  hammer: tilt(35, path('M28 24H36L38 57H26Z', '#cd8d51') +
    path('M12 8H48L52 25H12Z', '#5a9f9e') +
    path('M12 8H21V25H12Z M44 8H49L53 25H44Z', gold) + line('M23 13H41', ivory)),
  satchel: path('M21 22V16Q21 7 32 7T43 16V22H37V16Q37 13 32 13T27 16V22Z', gold) +
    path('M13 24Q32 14 51 24L55 50Q54 58 32 58T9 50Z', '#a75b40') +
    path('M10 24Q32 13 54 24L47 37Q32 43 17 37Z', '#e3a861') +
    path('M27 32H37V47H27Z', '#28746c') + line('M29 38H35', gold),
  fieldBook: tilt(-12, path('M11 11H51V55H16Q11 55 11 49Z', '#dba973') +
    path('M11 7H53V46H17Q11 46 11 51Z', '#3e8a79') +
    line('M18 10V42M17 50H47', gold) + path('M25 15H46V33H25Z', ivory) +
    line('M29 27Q36 16 41 23Q38 29 29 27Z', '#337361')),
  settingsWheel: path('M27 5H37L39 12L45 15L52 13L58 21L53 27V35L58 41L52 49L45 47L39 51L37 58H27L25 51L19 47L12 49L6 41L11 35V27L6 21L12 13L19 15L25 12Z', gold) +
    disk(32, 32, 15, '#a6643e') + disk(32, 32, 8, '#38525a') + line('M24 22Q31 17 39 21', ivory),
  taskLedger: path('M12 8H53V56H12Z', '#a86543') + path('M16 6H49V52H16Z', ivory) +
    path('M24 5H42V14H24Z', gold) + line('M21 25L25 29L31 21M21 39L25 43L31 35', '#31785d', 3) +
    line('M35 26H44M35 40H44', '#a76b45'),
};

export const hasItemArt = id => Object.hasOwn(art, id);

export function itemIcon(id) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'item-art');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('stroke-linecap', 'round');
  // 固定の原画だけを挿入し、名前やセーブの値はマークアップに入れない。
  svg.innerHTML = hasItemArt(id) ? art[id] : disk(32,32,20,jade);
  return svg;
}

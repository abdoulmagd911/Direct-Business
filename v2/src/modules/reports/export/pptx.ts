// The PowerPoint of a report: a title slide, then one slide a section (a long table goes on to the next). Real text and
// real tables, so a slide can be edited; Arabic runs right to left. The colours are the kit's light theme.
import tokens from '@/ui/tokens.json';
import type { Outline, Part } from './outline';
import { zip } from './zip';

const colour = (name: keyof typeof tokens.colors) => tokens.colors[name].light.slice(1).toUpperCase();
const EMU = 12700; // one point
const WIDE = 960 * EMU; // 16:9
const HIGH = 540 * EMU;
const EDGE = 48 * EMU;
const ROWS_A_SLIDE = 12;
const LINES_A_SLIDE = 9;

const NS =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

/** Text safe inside XML; the control characters XML cannot hold are dropped. */
export const xml = (s: string) =>
  s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

type Look = { size: number; bold?: boolean; tone?: string; end?: boolean };
/** `end` puts a number at the end of its cell in either direction. */
function paragraph(text: string, rtl: boolean, { size, bold, tone = colour('text'), end }: Look): string {
  const align = rtl === !end ? 'r' : 'l';
  return `<a:p><a:pPr algn="${align}"${rtl ? ' rtl="1"' : ''}/><a:r><a:rPr lang="${rtl ? 'ar-SA' : 'en-GB'}" sz="${size * 100}"${bold ? ' b="1"' : ''} dirty="0"><a:solidFill><a:srgbClr val="${tone}"/></a:solidFill></a:rPr><a:t>${xml(text)}</a:t></a:r></a:p>`;
}

type Box = { x: number; y: number; w: number; h: number };
function textBox(id: number, name: string, box: Box, body: string): string {
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${box.x}" y="${box.y}"/><a:ext cx="${box.w}" cy="${box.h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0"><a:normAutofit/></a:bodyPr><a:lstStyle/>${body}</p:txBody></p:sp>`;
}

function bar(id: number, rtl: boolean): string {
  const w = 10 * EMU;
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Edge"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${rtl ? WIDE - w : 0}" y="0"/><a:ext cx="${w}" cy="${HIGH}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${colour('primary')}"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>`;
}

function table(id: number, head: string[], rows: string[][], rtl: boolean): string {
  const w = WIDE - 2 * EDGE;
  const first = head.length > 1 ? Math.round(w * 0.4) : w;
  const rest = head.length > 1 ? Math.floor((w - first) / (head.length - 1)) : 0;
  const line = (tag: string, tone: string) =>
    `<a:${tag} w="6350"><a:solidFill><a:srgbClr val="${tone}"/></a:solidFill></a:${tag}>`;
  const cell = (text: string, i: number, top: boolean) =>
    `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${paragraph(text, rtl, { size: 12, bold: top || i === 0, tone: top ? colour('muted') : colour('text'), end: i > 0 })}</a:txBody><a:tcPr anchor="ctr"><a:lnL w="0"><a:noFill/></a:lnL><a:lnR w="0"><a:noFill/></a:lnR><a:lnT w="0"><a:noFill/></a:lnT>${line('lnB', colour('border-strong'))}<a:noFill/></a:tcPr></a:tc>`;
  const row = (cells: string[], top: boolean) =>
    `<a:tr h="${28 * EMU}">${cells.map((c, i) => cell(c, i, top)).join('')}</a:tr>`;
  return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Table"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${EDGE}" y="${112 * EMU}"/><a:ext cx="${w}" cy="${28 * EMU * (rows.length + 1)}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1"${rtl ? ' rtl="1"' : ''}/><a:tblGrid><a:gridCol w="${first}"/>${head
    .slice(1)
    .map(() => `<a:gridCol w="${rest}"/>`)
    .join(
      '',
    )}</a:tblGrid>${row(head, true)}${rows.map((r) => row(r, false)).join('')}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
}

const slide = (shapes: string) =>
  `${XML}<p:sld ${NS}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${shapes}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;

const chunk = <T>(list: T[], by: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / by) }, (_, i) => list.slice(i * by, (i + 1) * by));

/** The slides of one section: its lines, then each table, `ROWS_A_SLIDE` rows at a time; the title stands on each. */
function slidesOf(part: Part, nth: number, foot: string, rtl: boolean): string[] {
  const top = (name?: string) =>
    bar(2, rtl) +
    textBox(
      3,
      'Title',
      { x: EDGE, y: 40 * EMU, w: WIDE - 2 * EDGE, h: 36 * EMU },
      paragraph(`${nth} · ${part.title}`, rtl, { size: 26, bold: true, tone: colour('strong') }),
    ) +
    (name
      ? textBox(
          4,
          'Name',
          { x: EDGE, y: 82 * EMU, w: WIDE - 2 * EDGE, h: 20 * EMU },
          paragraph(name, rtl, { size: 13, tone: colour('muted') }),
        )
      : '') +
    textBox(
      5,
      'Foot',
      { x: EDGE, y: 510 * EMU, w: WIDE - 2 * EDGE, h: 16 * EMU },
      paragraph(foot, rtl, { size: 10, tone: colour('muted') }),
    );
  const lines = chunk(part.lines, LINES_A_SLIDE).map((l) =>
    slide(
      top() +
        textBox(
          6,
          'Lines',
          { x: EDGE, y: 112 * EMU, w: WIDE - 2 * EDGE, h: 380 * EMU },
          l.map((x) => paragraph(x, rtl, { size: 16 })).join(''),
        ),
    ),
  );
  const tables = part.tables.flatMap((t) =>
    chunk(t.rows, ROWS_A_SLIDE).map((rows) =>
      slide(
        top(t.name) +
          table(
            6,
            t.head,
            rows.map((r) => r.map((c) => c.text)),
            rtl,
          ),
      ),
    ),
  );
  return [...lines, ...tables];
}

const THEME = () => {
  const c = (tag: string, name: keyof typeof tokens.colors) =>
    `<a:${tag}><a:srgbClr val="${colour(name)}"/></a:${tag}>`;
  const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const font = '<a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface="Arial"/>';
  return `${XML}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Direct"><a:themeElements><a:clrScheme name="Direct">${c('dk1', 'text')}${c('lt1', 'raised')}${c('dk2', 'strong')}${c('lt2', 'surface')}${c('accent1', 'primary')}${c('accent2', 'success')}${c('accent3', 'warning')}${c('accent4', 'danger')}${c('accent5', 'info')}${c('accent6', 'muted')}${c('hlink', 'link')}${c('folHlink', 'link')}</a:clrScheme><a:fontScheme name="Direct"><a:majorFont>${font}</a:majorFont><a:minorFont>${font}</a:minorFont></a:fontScheme><a:fmtScheme name="Direct"><a:fillStyleLst>${fill.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${`<a:ln w="6350">${fill}</a:ln>`.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${fill.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
};

const rels = (list: [type: string, target: string][]) =>
  `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([type, target], i) => `<Relationship Id="rId${i + 1}" Type="${REL}/${type}" Target="${target}"/>`).join('')}</Relationships>`;

const TREE =
  '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree>';

/** The files of the presentation, by their names inside it. */
export function deck(o: Outline): { name: string; text: string }[] {
  const { rtl } = o;
  const foot = [o.number, o.title, o.period].filter(Boolean).join(' · ');
  const box = (y: number, h: number) => ({ x: EDGE, y: y * EMU, w: WIDE - 2 * EDGE, h: h * EMU });
  const cover = slide(
    bar(2, rtl) +
      textBox(3, 'Kind', box(170, 26), paragraph(o.title, rtl, { size: 18, tone: colour('muted') })) +
      textBox(4, 'Title', box(200, 64), paragraph(o.period, rtl, { size: 44, bold: true, tone: colour('strong') })) +
      textBox(5, 'Facts', box(280, 200), o.facts.map(([k, v]) => paragraph(`${k}: ${v}`, rtl, { size: 14 })).join('')),
  );
  const slides = [cover, ...o.parts.flatMap((p, i) => slidesOf(p, i + 1, foot, rtl))];
  const type = 'application/vnd.openxmlformats-officedocument.presentationml';
  return [
    {
      name: '[Content_Types].xml',
      text: `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="${type}.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="${type}.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="${type}.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="${type}.slide+xml"/>`).join('')}</Types>`,
    },
    { name: '_rels/.rels', text: rels([['officeDocument', 'ppt/presentation.xml']]) },
    {
      name: 'ppt/presentation.xml',
      text: `${XML}<p:presentation ${NS}${rtl ? ' rtl="1"' : ''}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 3}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${WIDE}" cy="${HIGH}"/><p:notesSz cx="${HIGH}" cy="${WIDE}"/></p:presentation>`,
    },
    {
      name: 'ppt/_rels/presentation.xml.rels',
      text: rels([
        ['slideMaster', 'slideMasters/slideMaster1.xml'],
        ['theme', 'theme/theme1.xml'],
        ...slides.map((_, i): [string, string] => ['slide', `slides/slide${i + 1}.xml`]),
      ]),
    },
    {
      name: 'ppt/slideMasters/slideMaster1.xml',
      text: `${XML}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:schemeClr val="bg1"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>${TREE}</p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`,
    },
    {
      name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels',
      text: rels([
        ['slideLayout', '../slideLayouts/slideLayout1.xml'],
        ['theme', '../theme/theme1.xml'],
      ]),
    },
    {
      name: 'ppt/slideLayouts/slideLayout1.xml',
      text: `${XML}<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank">${TREE}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`,
    },
    {
      name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
      text: rels([['slideMaster', '../slideMasters/slideMaster1.xml']]),
    },
    { name: 'ppt/theme/theme1.xml', text: THEME() },
    ...slides.flatMap((s, i) => [
      { name: `ppt/slides/slide${i + 1}.xml`, text: s },
      {
        name: `ppt/slides/_rels/slide${i + 1}.xml.rels`,
        text: rels([['slideLayout', '../slideLayouts/slideLayout1.xml']]),
      },
    ]),
  ];
}

export const pptx = (o: Outline): Uint8Array<ArrayBuffer> => zip(deck(o));

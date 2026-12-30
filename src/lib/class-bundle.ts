import {sceneSheets} from './scene-sheets.mjs';
import {chapterBindings} from './chapter-bindings.mjs';
import arrivals from './chapter-arrivals.mjs?raw';
import {library} from './press';
import host from './class-motion.mjs?raw';
import baseStyle from '../class-motion.css?raw';
import bell from './school-bell.mjs?raw';
import bellStyle from '../school-bell.css?raw';
import coins from './hour-coins.mjs?raw';
import coinsStyle from '../hour-coins.css?raw';
import leadType from './lead-type.mjs?raw';
import leadTypeStyle from '../lead-type.css?raw';
import choices from './next-letter.mjs?raw';
import choicesStyle from '../next-letter.css?raw';
import windows from './window-track.mjs?raw';
import windowsStyle from '../window-track.css?raw';
import sheets from './five-sheets.mjs?raw';
import sheetsStyle from '../five-sheets.css?raw';
import inkPost from './ink-post.mjs?raw';
import inkPostStyle from '../ink-post.css?raw';
import noteAges from './note-ages.mjs?raw';
import noteAgesStyle from '../note-ages.css?raw';
import railVoices from './rail-voices.mjs?raw';
import railVoicesStyle from '../rail-voices.css?raw';
import valleyPrint from './valley-print.mjs?raw';
import valleyPrintStyle from '../valley-print.css?raw';
import museumWharf from './museum-wharf.mjs?raw';
import museumWharfStyle from '../museum-wharf.css?raw';
import housePack from './house-pack.mjs?raw';
import housePackStyle from '../house-pack.css?raw';
import verseLoom from './verse-loom.mjs?raw';
import verseLoomStyle from '../verse-loom.css?raw';
import replayPrism from './replay-prism.mjs?raw';
import replayPrismStyle from '../replay-prism.css?raw';
import workTide from './work-tide.mjs?raw';
import workTideStyle from '../work-tide.css?raw';
import afterHours from './after-hours.mjs?raw';
import afterHoursStyle from '../after-hours.css?raw';
import lampRooms from './lamp-rooms.mjs?raw';
import lampRoomsStyle from '../lamp-rooms.css?raw';
import glassTrace from './glass-trace.mjs?raw';
import glassTraceStyle from '../glass-trace.css?raw';
import inkDesk from './ink-desk.mjs?raw';
import inkDeskStyle from '../ink-desk.css?raw';
import leafPress from './leaf-press.mjs?raw';
import leafPressStyle from '../leaf-press.css?raw';
import swanRiver from './swan-river.mjs?raw';
import swanRiverStyle from '../swan-river.css?raw';
import fableDial from './fable-dial.mjs?raw';
import fableDialStyle from '../fable-dial.css?raw';
import dockCranes from './dock-cranes.mjs?raw';
import dockCranesStyle from '../dock-cranes.css?raw';
import bottleneckPress from './bottleneck-press.mjs?raw';
import bottleneckPressStyle from '../bottleneck-press.css?raw';
import frostPath from './frost-path.mjs?raw';
import frostPathStyle from '../frost-path.css?raw';
import nightDesk from './night-desk.mjs?raw';
import nightDeskStyle from '../night-desk.css?raw';
import ropeBridge from './rope-bridge.mjs?raw';
import ropeBridgeStyle from '../rope-bridge.css?raw';
import noonMeridian from './noon-meridian.mjs?raw';
import noonMeridianStyle from '../noon-meridian.css?raw';
import hearingHorn from './hearing-horn.mjs?raw';
import hearingHornStyle from '../hearing-horn.css?raw';
import paperSignal from './paper-signal.mjs?raw';
import paperSignalStyle from '../paper-signal.css?raw';
import parcelSlate from './parcel-slate.mjs?raw';
import parcelSlateStyle from '../parcel-slate.css?raw';
import pathHerbarium from './path-herbarium.mjs?raw';
import pathHerbariumStyle from '../path-herbarium.css?raw';

import leafRoute from './leaf-route.mjs?raw';
import leafSlip from './leaf-slip.mjs?raw';

const herbariumCode = [pathHerbarium,leafRoute,leafSlip,
  'export function mountLeafBook(root){const book=mountPathHerbarium(root),slip=mountLeafSlip(root,leafRoute); return {paint(t){book.paint(t)},destroy(){slip.destroy();book.destroy()}}}'
].join('\n');
import codeTeaWindow from './tea-window.mjs?raw';
import styleTeaWindow from '../tea-window.css?raw';
import codeNameDrawer from './name-drawer.mjs?raw';
import styleNameDrawer from '../name-drawer.css?raw';
import codePorcelainYear from './porcelain-year.mjs?raw';
import stylePorcelainYear from '../porcelain-year.css?raw';
import clockScene from './cafe-clock.mjs?raw';
import clockTrack from './dispatch-track.mjs?raw';
import cafeStyles from '../cafe.css?raw';
import lakeCode from './letters-to-lake.mjs?raw';
import lakeStyles from '../letters-to-lake.css?raw';
import codeGlassPetal from './glass-petal.mjs?raw';
import styleGlassPetal from '../glass-petal.css?raw';
import codePunctuationCase from './punctuation-case.mjs?raw';
import stylePunctuationCase from '../punctuation-case.css?raw';
import codeSeedRibbons from './seed-ribbons.mjs?raw';
import styleSeedRibbons from '../seed-ribbons.css?raw';
import codePaperWitness from './paper-witness.mjs?raw';
import stylePaperWitness from '../paper-witness.css?raw';
import codeReadingPress from './reading-press.mjs?raw';
import styleReadingPress from '../reading-press.css?raw';
import codeReturnPost from './return-post.mjs?raw';
import styleReturnPost from '../return-post.css?raw';
import codeSleevePress from './sleeve-press.mjs?raw';
import styleSleevePress from '../sleeve-press.css?raw';
import codeMarginFolio from './margin-folio.mjs?raw';
import styleMarginFolio from '../margin-folio.css?raw';
import waitCut from './wait-cut.mjs?raw';
import waitCutStyle from '../wait-cut.css?raw';
import lakeCut from './lake-cut.mjs?raw';
import lakeCutStyle from '../lake-cut.css?raw';
const scenes = {
  waitcut: {code:waitCut,mount:'mountWaitCut',style:waitCutStyle},
  lakecut: {code:lakeCut,mount:'mountLakeCut',style:lakeCutStyle},
  lakeclock: {code:lakeCut,mount:'mountLakeClock',style:''},
  lakeages: {code:lakeCut,mount:'mountLakeAges',style:''},
  laketraces: {code:lakeCut,mount:'mountLakeTraces',style:''},
  petalglass: {code:codeGlassPetal, mount:'mountGlassPetal', style:styleGlassPetal},
  signatures: {code:codePunctuationCase, mount:'mountPunctuationCase', style:stylePunctuationCase},
  ribbons: {code:codeSeedRibbons, mount:'mountSeedRibbons', style:styleSeedRibbons},
  witness: {code:codePaperWitness, mount:'mountPaperWitness', style:stylePaperWitness},
  seedbook: {code:codeReadingPress, mount:'mountReadingPress', style:styleReadingPress},
  petition: {code: lakeCode, mount:'mountPetition', style:lakeStyles},
  initials: {code: lakeCode, mount:'mountInitials', style:''},
  stitch: {code: lakeCode, mount:'mountStitch', style:''},
  rendezvous: {code: lakeCode, mount:'mountMeeting', style:''},
  address: {code:codeReturnPost, mount:'mountReturnPost', style:styleReturnPost},
  sleeves: {code:codeSleevePress, mount:'mountSleevePress', style:styleSleevePress},
  glosses: {code:codeMarginFolio, mount:'mountMarginFolio', style:styleMarginFolio},
  pear: {code: clockScene, mount:'mountPear', style:cafeStyles},
  cafeclock: {code: clockTrack+'\n'+clockScene, mount:'mountCafeClock', style:''},
  teahouse: {code: codeTeaWindow, mount:'mountTeaWindow', style:styleTeaWindow},
  calling: {code: codeNameDrawer, mount:'mountNameDrawer', style:styleNameDrawer},
  porcelain: {code: codePorcelainYear, mount:'mountPorcelainYear', style:stylePorcelainYear},
  school: {code: bell, mount: 'mountBell', style: bellStyle},
  coins: {code: coins, mount: 'mountCoins', style: coinsStyle},
  turn: {code: leadType, mount: 'mountType', style: leadTypeStyle},
  choices: {code: choices, mount: 'mountChoices', style: choicesStyle},
  windows: {code: windows, mount: 'mountWindows', style: windowsStyle},
  sheets: {code: sheets, mount: 'mountSheets', style: sheetsStyle},
  letters: {code: inkPost, mount: 'mountInkPost', style: inkPostStyle},
  notes: {code: noteAges, mount: 'mountNoteAges', style: noteAgesStyle},
  reviews: {code: railVoices, mount: 'mountRailVoices', style: railVoicesStyle},
  valley: {code: valleyPrint, mount: 'mountValleyPrint', style: valleyPrintStyle},
  harbour: {code: museumWharf, mount: 'mountMuseumWharf', style: museumWharfStyle},
  deck: {code: housePack, mount: 'mountHousePack', style: housePackStyle},
  stanzas: {code: verseLoom, mount: 'mountVerseLoom', style: verseLoomStyle},
  replay: {code: replayPrism, mount: 'mountReplayPrism', style: replayPrismStyle},
  messages: {code: workTide, mount: 'mountWorkTide', style: workTideStyle},
  duration: {code: afterHours, mount: 'mountAfterHours', style: afterHoursStyle},
  rooms: {code: lampRooms, mount: 'mountLampRooms', style: lampRoomsStyle},
  traces: {code: glassTrace, mount: 'mountGlassTrace', style: glassTraceStyle},
  drafts: {code: inkDesk, mount: 'mountInkDesk', style: inkDeskStyle},
  volumes: {code: leafPress, mount: 'mountLeafPress', style: leafPressStyle},
  swans: {code: swanRiver, mount: 'mountSwanRiver', style: swanRiverStyle},
  ticks: {code: fableDial, mount: 'mountFableDial', style: fableDialStyle},
  cranes: {code: dockCranes, mount: 'mountDockCranes', style: dockCranesStyle},
  bottleneck: {code: bottleneckPress, mount: 'mountBottleneckPress', style: bottleneckPressStyle},
  paths: {code: frostPath, mount: 'mountFrostPath', style: frostPathStyle},
  praise: {code: nightDesk, mount: 'mountNightDesk', style: nightDeskStyle},
  rope: {code: ropeBridge, mount: 'mountRopeBridge', style: ropeBridgeStyle},
  meridian: {code: noonMeridian, mount: 'mountNoonMeridian', style: noonMeridianStyle},
  listening: {code: hearingHorn, mount: 'mountHearingHorn', style: hearingHornStyle},
  signal: {code: paperSignal, mount: 'mountPaperSignal', style: paperSignalStyle},
  slate: {code: parcelSlate, mount: 'mountParcelSlate', style: parcelSlateStyle},
  herbarium: {code: herbariumCode, mount: 'mountLeafBook', style: pathHerbariumStyle}
};

// Order follows the printed book. The same chunks serve both languages.
export const chapterSheets = sceneSheets({
  ...scenes, borrowedtime: scenes.waitcut, inkecho: scenes.waitcut
}, {
  opening: ['rooms','traces','drafts','volumes'],
  letter: ['swans','ticks','cranes','bottleneck','paths','slate','herbarium'],
  voices: ['praise','rope','meridian','listening','signal'],
  names: ['pear','calling','porcelain','teahouse','cafeclock'],
  school: ['coins','school','turn','choices','sheets','windows'],
  waiting: ['address','borrowedtime','petition','waitcut','inkecho'],
  lake: ['lakeclock','glosses','initials','stitch','sleeves','lakecut','rendezvous','lakeages','laketraces'],
  readers: ['messages','duration','letters','notes','reviews','valley','harbour','deck','stanzas','replay'],
  afterword: ['petalglass','signatures','ribbons','seedbook','witness']
});

export const classCode = `
${library(host, 'mountClassMotion as __pressClassMotion')}
${chapterBindings(chapterSheets, arrivals)}
{
  const dispose = __pressStart(all('.class-trip[data-motion]'),
    (roots, mounts) => __pressClassMotion(roots, mounts, follow, screen));
  window.addEventListener('pagehide', event => { if (!event.persisted) dispose(); });
}
`;
export const classStyle = [baseStyle, ...Object.values(scenes).map(({style}) => style)].join('\n');

import view from './plate-view.mjs?raw';
import zoom from './loupe.mjs?raw';
import {library} from './press';
import dispatch from './dispatch-track.mjs?raw';
import relay from './ink-relay.mjs?raw';
import spool from './thread-spool.mjs?raw';
import reprise from './sonnet-return.mjs?raw';
import duet from './two-voices-drawing.mjs?raw';
import duetWriter from './duet-writer.mjs?raw';
import postal from './pocket-post.mjs?raw';
import player from './event-player.mjs?raw';
import events from './event-clock.mjs?raw';
import host from './letters.mjs?raw';
export const dispatchCode=[
  library(dispatch,'createDispatchTrack'),library(relay,'createRelay,arrangeMarks,nearestArrival'),
  library(spool,'mailFrame'),library(reprise,'createReturn'),
  library(duet,'createDuet'),library(duetWriter,'createDuetWriter'),
  library(postal,'createPostRun'),
  events,player,host,library(view,'createPlateView'),zoom
].join('\n');

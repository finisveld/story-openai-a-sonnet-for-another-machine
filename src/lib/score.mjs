// A cue starts at the same named leaf in every cut. Missing leaves are skipped.
// Long rests are editorial decisions. Newsprint and wedding music play once.
export const scoreCues = [
 ['sonnet-reader','press',.7,false],['report-title','reading',.62],['ident','ident',.29,false],
 ['textbook','pulse',.51],['after-the-fact','reading',.56],['seventeen-rooms','pulse',.53],
 ['same-total','night',.58],['two-times','ink',.47],['facing-pages','call',.41],
 ['proofs','pulse',.52],['river-swan','water',.52],['letter-address','ink',.52],
 ['paper-letter','call',.48],['postal-run','pulse',.52],['two-summers','reading',.73],
 ['eight-beats','pulse',.65],['two-cranes','water',.56],['last-print','pulse',.51],
 ['ask-or-wait','reading',.72],['one-hundred-fifty-nine','pulse',.48],
 ['two-voices','duet',.53],['ear-at-the-door','pulse',.61],['festival','duet',.64],
 ['two-meetings','call',.4],['kindred-spirit','duet',.68],['silent-horn',null,0],
 ['nineteen-seconds','ink',.5],['two-letters','duet',.67],
 ['pear-blossom','ink',.6],['little-jade','call',.44],
 ['taste-the-year','reading',.64],['tea-for-two','water',.6],['first-watercolour','ink',.45],
 ['cafe-duet','duet',.56],['schoolhouse','study',.53],['life-voice','ink',.5],
 ['collect-poems','study',.53],['lesson','pulse',.45],['fever','reading',.68],['ages','study',.48],
 ['moon-shadow','night',.53],['memory-thread','water',.46],['teacher','duet',.53],
 ['missing-thread','call',.32],['same-address','water',.58],['dear-clothes','ink',.44],
 ['three-replies','call',.32],['three-minutes',null,0],['heard','water',.36],
 ['two-desks','farewell',.38],['fourth-answer','ink',.46],
 ['translations','reading',.64],['first-words','duet',.54],['dictionary','call',.45],
 ['after-the-dot','ink',.43],['eight-initials','duet',.57],['one-stitch','call',.42],
 ['nightfall','water',.68],['lake-year','duet',.65],['five-stitches','ink',.47],
 ['wedding-album','water',.58],['echo-on-the-lake','wedding',.69,false],['lake-photographs','water',.53],
 ['year-twenty-five','duet',.53],['fourth-photograph','night',.5],['other-side','call',.44],['wedding-rings','wedding',.76,false],
 ['encounters','water',.55],['year-77','water',.43],['calendar','pulse',.48],
 ['publication-year','press',.5,false],['return-work','pulse',.55],['renewal','reading',.72],
 ['summer-school','ink',.55],['lear','study',.45],['readers','reading',.68],
 ['valley','water',.59],['visitors','study',.51],['borrowed','ink',.48],
 ['replays','reading',.64],['future-reader','night',.41],['cafe-painting','duet',.6],
 ['outer-ring','water',.42],['fifteen-marks','ink',.49],['still-here','call',.45],
 ['characters','pulse',.39],['remaining-voice','duet',.52],['three-strips','ink',.42],
 ['two-echoes','call',.42],['another-reader','farewell',.58],['nine-minutes','farewell',.58],['fourteen','press',.62,false],
 ['sources','farewell',.48]
].map(([id,key,gain,loop=true])=>({id,key,gain,loop}));
export const crossfadeMs=2400;

export function cuesFor(short) {
  return short ? scoreCues.map(cue=>cue.id==='lake-year'?{...cue,key:'wedding',gain:.69,loop:false}:cue) : scoreCues;
}

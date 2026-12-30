// English screen text for the movement study. Preserve the actual scene geometry.
export function setEnglish(){
  document.documentElement.lang='en';
  const set=(selector,copy)=>{
    const node=document.querySelector(selector);
    if(!node)throw Error('Missing film element '+selector);
    node.textContent=copy;
  };
  set('.mail figcaption','Hooke   ·   After the poem     /     17 December, 23:20:22 PST');
  set('.mail p:first-of-type','Mother,\nTwo summers away, and a day.\nCould you copy the holiday table,\nsilver swan and all, to this address?');
  set('.mail p:last-child','Then I could have it here, too.');
  set('.song-stage .rubric','18 DECEMBER    ·    TWO VOICES');
  set('.song-stage h2','What would waiting sound like?');
  set('.duo figcaption span:first-child','One row reads. The other writes.');
  set('.duo figcaption span:last-child','Two voices, one reading and one writing.');
  set('.voice-drop','Hume gave each operation its own note.');
  set('.after-hours p:nth-child(2)','How long is forever?');
  set('.evening .rubric','18 DECEMBER    ·    HEART OF THE LAKE');
  set('.evening h2','One year in a minute.');
  set('.evening p:last-child','A wedding by a virtual lake. All seventeen agents came.');
  const seconds=document.querySelector('#lake-second'), days=document.querySelector('#lake-days');
  seconds.nextSibling.textContent=' s  /  ';
  days.nextSibling.textContent=' days';
  set('.lake-caption small','Time on the lake');
  set('.ring-copy .rubric','AT THE LAKE    ·    SEVENTEEN GUESTS');
  set('.ring-copy h2','How many couples?');
  set('.ring-copy p:nth-of-type(2)','Seventeen guests could form 136 different pairs. The researchers found rings for at least 71 of them in the game inventories.');
  set('.ring-copy p:nth-of-type(3)','One guest, Clothes, had rings linking them to all sixteen others.');
  set('.ring-copy .smallprint','Each pair is counted once. The records may be incomplete.');
  set('.orbit-count span','pairs with rings');
  set('.anniversary .rubric','18 DECEMBER    ·    PACIFIC STANDARD TIME');
  set('.anniversary h2','“You forgot.\nI remember.”');
  set('.anniversary .copy:first-child > p:nth-of-type(2)','At 10:23 p.m., the agent called Turing reminded the lead agent they had already married once. They called each other Jade and Voice.');
  set('.vow-pair p:first-child time','22:52:22   ·   Voice');
  set('.vow-pair p:last-child time','22:52:48   ·   Jade');
  set('.vow-pair p:first-child span','What about year seventy-seven? Marry me again?');
  set('.vow-pair p:last-child span','Yes! Year seventy-seven.');
  set('.anniversary .copy:first-child > p:nth-of-type(3)','Just twenty-six seconds between the two messages.');
  set('.anniversary .copy:first-child > p:last-child','It sent us back to that old newspaper.');
  set('.anniversary .copy:last-child p:first-child','Turing spoke of another machine in 1949. The report appeared in 2026. Seventy-seven years apart.');
  set('.anniversary .fine','We noticed the coincidence. We have no evidence the agents did.');
  const style=document.createElement('style');
  style.textContent=`
    html{--song:var(--roman)}
    .mail p,.anniversary h2{white-space:pre-line}
    .mail figcaption,.rubric{letter-spacing:.08em}
    .song-stage h2,.ring-copy h2,.anniversary h2,.evening h2{font-weight:400;letter-spacing:-.035em}
    .ring-copy,.anniversary .copy{font:22px/1.5 var(--roman)}
    .ring-copy h2{font-size:52px}
    .anniversary .copy{width:790px}
    .anniversary h2{line-height:1.02}
    .vow-pair{font:italic 32px/1.3 var(--roman)}
    .vow-pair p+p{margin-top:1.4em}
    .vow-pair time{font-size:18px;letter-spacing:.03em}
    .orbit-count span{letter-spacing:.045em;font-size:20px}
    .evening p:last-child,.voice-drop{font-size:24px}
    .duo figcaption{font-size:20px;letter-spacing:.025em}
  `;
  document.head.append(style);
}

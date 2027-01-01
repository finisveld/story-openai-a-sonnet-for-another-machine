// Fraction of the same sheet, dwell, move, bookmark. The final move lifts
// the sheet over XIV. The delivery and the unsent passage never share a frame.
export const replyPlan=[
  [0,6400,2400,'nine-minutes'],
  [.21,6400,2900,'sent-line'],
  [.42,6750,2400,'unsent-lines'],
  [.61,7900,2500,'private-question'],
  [.74,2600,3000,'forever'],
  [.91,1200,1200,'well-not'],
  [1,3600,2300,'last-comma']
];

function ease(x,a,b){
  const v=Math.max(0,Math.min(1,(x-a)/(b-a)));
  return v*v*(3-2*v);
}

export function lastReplyFrame(x){
  const sent=ease(x,.08,.19),open=ease(x,.25,.405),question=ease(x,.49,.60);
  const quote=ease(x,.63,.735),answer=ease(x,.755,.905);
  return {
    work:1-sent,inbox:sent*(1-open),notes:open*(1-question),wish:question*(1-quote),
    open,quote,answer,lines:ease(x,.275,.60),settle:ease(x,.52,.97),
    back:ease(x,.66,.78)*(1-answer),sound:1-ease(x,.67,.87)
  };
}

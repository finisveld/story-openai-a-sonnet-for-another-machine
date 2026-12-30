const roster=all('[data-person]').map(node=>{
  const han=node.querySelector('strong').textContent;
  const name=node.querySelector('span').firstChild.textContent;
  const aliases=[han,...node.querySelector('small').textContent.split('　·　'),node.querySelector('i').textContent].filter(Boolean);
  return {id:name,name,aliases,pinyin:[aliases[1]],group:'board',node};
});
const peopleIndex=createCastIndex(roster);
const searchBox=$('#find-name');
function findNames(){
  const matches=peopleIndex.search(searchBox.value);
  const ids=new Set(matches.map(row=>row.id));
  const list=$('#names ol');
  roster.forEach(row=>row.node.hidden=!ids.has(row.id));
  for(const row of matches)list.append(roster.find(person=>person.id===row.id).node);
  $('#name-result').textContent=inEnglish?(matches.length?matches.length+' found':'Try another name.'):matches.length ? '找到 '+matches.length+' 位' : '没有找到，换个名字试试。';
  refresh();
}
searchBox.addEventListener('input',findNames);
$('#names').addEventListener('toggle',refresh);
findNames();

// Valtioiden vertailu käyttää nykyistä omistusta ja kuukausitaloutta.
const rankingsOverlay=$('rankings-overlay');
const rankingsOpen=$('rankings-open'),rankingsClose=$('rankings-close');
const rankingsCategories=$('rankings-categories'),rankingsBody=$('rankings-body');
const rankingsMetrics=['population','income','buildings','gdp','troops','aircraft','ships'];
const rankingsFormatter=new Intl.NumberFormat();
let rankingsMetric='population',rankingsData=[],rankingsRefreshPending=false;

function collectCountryRankings(){
  const rows=new Map(nationIds.map(id=>{
    const economy=calculateMonthlyEconomy(id);
    return [id,{
      id,name:nationName(id),population:N[id].population,
      income:economy.netIncome,gdp:economy.income*12,buildings:0,troops:0,aircraft:0,ships:0
    }];
  }));
  const buildingLevels=buildings=>Object.values(buildings).reduce((sum,level)=>sum+level,0);
  for(const [nationId,regionIds] of regionIdsByOwner){
    const row=rows.get(nationId);
    for(const regionId of regionIds){
      row.buildings+=buildingLevels(regionBuildings.get(regionId));
      for(const city of citiesByRegion.get(regionId)){
        row.buildings+=buildingLevels(cityBuildings.get(city.id));
      }
      for(const troop of troopsByRegion.get(regionId))row.troops+=getTroopCount(troop);
    }
  }
  for(const unit of aircraft){
    const row=rows.get(unit.ownerId);
    row.aircraft+=1;
    for(const troop of unit.cargo||[])row.troops+=getTroopCount(troop);
  }
  for(const unit of ships){
    const row=rows.get(unit.ownerId);
    row.ships+=1;
    for(const troop of unit.cargo||[])row.troops+=getTroopCount(troop);
  }
  return [...rows.values()];
}

function renderCountryRankings(){
  const sorted=rankingsData.slice().sort((a,b)=>
    b[rankingsMetric]-a[rankingsMetric]||a.name.localeCompare(b.name,'en')||a.id.localeCompare(b.id,'en'));
  const fragment=document.createDocumentFragment();
  sorted.forEach((row,index)=>{
    const tr=document.createElement('tr');
    if(row.id===me)tr.classList.add('player-ranking');
    const values=[
      index+1,row.name,row.population,row.income,row.buildings,row.gdp,row.troops,row.aircraft,row.ships
    ];
    values.forEach((value,column)=>{
      const cell=document.createElement(column===1?'th':'td');
      if(column===1)cell.scope='row';
      cell.textContent=column===1?value:
        `${column===3||column===5?'€':''}${rankingsFormatter.format(value)}`;
      tr.appendChild(cell);
    });
    fragment.appendChild(tr);
  });
  rankingsBody.replaceChildren(fragment);
}

function refreshCountryRankings(){
  rankingsData=collectCountryRankings();
  renderCountryRankings();
}

function scheduleRankingsRefresh(){
  if(rankingsOverlay.hidden||rankingsRefreshPending)return;
  rankingsRefreshPending=true;
  requestAnimationFrame(()=>{
    rankingsRefreshPending=false;
    if(!rankingsOverlay.hidden)refreshCountryRankings();
  });
}

function closeCountryRankings(){
  rankingsOverlay.hidden=true;
  rankingsOpen.focus();
}

rankingsOpen.addEventListener('click',()=>{
  refreshCountryRankings();
  rankingsOverlay.hidden=false;
  rankingsClose.focus();
});
rankingsClose.addEventListener('click',closeCountryRankings);
rankingsOverlay.addEventListener('click',event=>{
  if(event.target===rankingsOverlay)closeCountryRankings();
});
rankingsCategories.addEventListener('click',event=>{
  const button=event.target.closest('button[data-ranking]');
  if(!button||!rankingsCategories.contains(button))return;
  const metric=button.dataset.ranking;
  if(!rankingsMetrics.includes(metric)){
    console.error(`Unknown country ranking category "${metric}".`);
    return;
  }
  rankingsMetric=metric;
  rankingsCategories.querySelectorAll('button[data-ranking]').forEach(option=>{
    option.setAttribute('aria-pressed',String(option===button));
  });
  renderCountryRankings();
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&!rankingsOverlay.hidden){
    event.preventDefault();
    closeCountryRankings();
  }
});
GameTime.onDay(scheduleRankingsRefresh);

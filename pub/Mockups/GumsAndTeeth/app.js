'use strict';
const byId=id=>document.getElementById(id);
const products={
  tooth:{brand:'Sensodyne',variant:'Repair & Protect',area:'Na citlivé zuby',image:'sensodyne.jpg',detail:'cervical-detail.jpg',finding:'Obnažený zubní krček',point:[62,66]},
  gum:{brand:'parodontax',variant:'Kompletní ochrana Extra Fresh',area:'Pro péči o dásně',image:'parodontax.jpg',detail:'gingival-detail.jpg',finding:'Zarudlý okraj dásně',point:[42,23]}
};
const keys=Object.keys(products);
const questions=[
  ['Reagují vaše zuby citlivě na studené nápoje?', ['Ano','Občas','Ne']],
  ['Krvácejí vám někdy dásně při čištění?', ['Ano','Občas','Ne']],
  ['Které péči chcete dát přednost?', ['Citlivé zuby','Péče o dásně','Bez preference']]
];
const touchIcon='<svg aria-hidden="true" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 15V8a3 3 0 0 1 6 0v9-3a2 2 0 0 1 4 0v2a2 2 0 0 1 4 0v2a2 2 0 0 1 4 0v5c0 5-3 7-8 7h-2c-3 0-5-2-7-5l-5-7c-2-3 1-5 3-3l3 3"/><path d="M5 10a8 8 0 0 1 15-6"/></svg>';
const plate=byId('plate'),dock=byId('dock'),targets=byId('targets'),settings=byId('settings');
const inset=byId('detail').parentElement,mode=byId('mode'),quality=byId('quality');
const resultImage=document.createElement('img');
resultImage.className='result-pack';resultImage.hidden=true;plate.parentNode.append(resultImage);
let screen,round,selected,matched,answers,drag,timer,idle,model,atlasView;
function header(step,title,description=''){
  byId('copy').innerHTML='<div class="step">'+step+'</div><h1>'+title+'</h1>'+(description?'<p>'+description+'</p>':'');
}
function button(id,title){return '<button id="'+id+'" class="cta">'+touchIcon+title+'</button>';}
function stopDrag(){if(drag){drag.ghost.remove();drag=null;}}
function armIdle(){
  clearTimeout(idle);
  if(screen!=='intro'&&screen!=='result')idle=setTimeout(intro,60000);
}
function setScreen(next){
  clearInterval(timer);clearTimeout(idle);stopDrag();model?.hide();settings.open=false;
  screen=next;document.body.dataset.screen=next;
  plate.hidden=false;inset.hidden=true;resultImage.hidden=true;targets.replaceChildren();dock.replaceChildren();
  mode.hidden=next!=='intro';atlasView?.refresh();armIdle();
}
function intro(){
  setScreen('intro');header('Vyberte si vzorek péče','Prozkoumejte zuby a dásně');
  dock.innerHTML=button('start','Dotkněte se pro zahájení')+'<span class="hint">Přiřadíte dvě pasty a odpovíte na tři otázky.</span>';
  byId('start').onclick=startGame;
}
mode.onclick=()=>{
  setScreen('model');
  header('Řez zubem','Otočte zub tažením prstu');
  dock.innerHTML=button('back','Zpět na začátek');byId('back').onclick=intro;
  try{
    if(!model){model=new ToothStudy(byId('model'));model.configure(quality.value);}
    plate.hidden=true;model.show();
  }catch{header('Řez zubem','3D zobrazení není dostupné');}
};
try{const saved=localStorage.getItem('atlas-quality');if(['high','balanced','low'].includes(saved))quality.value=saved;}catch{}
function applyQuality(){
  document.body.dataset.quality=quality.value;model?.configure(quality.value);atlasView?.configure();
  try{localStorage.setItem('atlas-quality',quality.value);}catch{}
}
quality.onchange=applyQuality;applyQuality();
function showDetail(id){
  const p=products[id];byId('detail').src=p.detail;byId('detail').alt=p.finding;
  byId('specLabel').textContent=p.finding;inset.hidden=false;
}
function startGame(){round=0;showRound();}
function showRound(){
  setScreen('game');matched=false;selected=null;
  const id=keys[round],p=products[id];showDetail(id);
  header('Přiřazení pasty · '+(round+1)+' ze 2',round?'Která pasta pečuje o dásně?':'Která pasta je na citlivé zuby?');
  targets.innerHTML='<button class="pin" aria-label="'+(round?'Dáseň':'Zubní krček')+'" style="left:'+p.point[0]+'%;top:'+p.point[1]+'%">⌖</button>';
  dock.innerHTML='<div class="feedback" role="status">Přetáhněte pastu do kroužku nebo ji vyberte dotykem.</div><div class="choices">'+keys.map(k=>{
    const item=products[k];
    return '<button class="product" aria-pressed="false" data-id="'+k+'"><img src="'+item.image+'" alt=""><span><strong>'+item.brand+'</strong><small>'+item.area+'</small></span><span class="arrow" aria-hidden="true">↗</span></button>';
  }).join('')+'</div>';
  targets.querySelector('button').onclick=assign;
}
function feedback(message){dock.querySelector('.feedback').textContent=message;}
function select(id){
  if(matched)return;selected=id;
  dock.querySelectorAll('.product').forEach(b=>{
    const active=b.dataset.id===id;b.classList.toggle('selected',active);b.setAttribute('aria-pressed',String(active));
  });
  const pin=targets.firstElementChild;pin.className='pin ready';pin.textContent='↓';pin.setAttribute('aria-label','Položte sem');
  feedback('Nyní se dotkněte kroužku v ústech.');
}
function assign(){
  if(screen!=='game'||matched)return;
  if(!selected){feedback('Nejprve se dotkněte jedné z past dole.');return;}
  const pin=targets.firstElementChild;
  if(selected!==keys[round]){
    selected=null;pin.className='pin bad';pin.textContent='×';pin.setAttribute('aria-label','Zkuste znovu');
    dock.querySelectorAll('.product').forEach(b=>{b.classList.remove('selected');b.setAttribute('aria-pressed','false');});
    feedback('Tato pasta patří k druhému místu. Vyberte druhou pastu.');return;
  }
  matched=true;pin.className='pin ok';pin.textContent='✓';pin.setAttribute('aria-label','Správně');pin.disabled=true;
  dock.querySelectorAll('.product').forEach(b=>b.disabled=true);
  feedback('Správně! '+products[selected].brand+' · '+products[selected].area);
  timer=setTimeout(()=>{if(++round<keys.length)showRound();else{answers=[];quiz();}},1200);
}
dock.addEventListener('click',e=>{
  const product=e.target.closest('.product');
  if(product&&screen==='game'&&!matched&&selected!==product.dataset.id)select(product.dataset.id);
});
dock.onpointerdown=e=>{
  const product=e.target.closest('.product');
  if(!product||matched||drag||e.button!==0)return;
  product.setPointerCapture(e.pointerId);
  const ghost=document.createElement('span');ghost.className='ghost';ghost.hidden=true;ghost.textContent=products[product.dataset.id].brand;document.body.append(ghost);
  drag={ghost,x:e.clientX,y:e.clientY,id:e.pointerId,product:product.dataset.id};
};
dock.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId)return;
  if(drag.ghost.hidden&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>6){
    select(drag.product);drag.ghost.hidden=false;feedback('Pusťte pastu v kroužku.');
  }
  drag.ghost.style.left=e.clientX+'px';drag.ghost.style.top=e.clientY+'px';
};
dock.onpointerup=e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const moved=!drag.ghost.hidden;
  const hit=document.elementFromPoint(e.clientX,e.clientY)?.closest('.pin');
  stopDrag();
  if(moved){
    // A captured pointer generates a click on its source after release.
    dock.addEventListener('click',event=>event.stopImmediatePropagation(),{capture:true,once:true,signal:AbortSignal.timeout(250)});
    if(hit)assign();else feedback('Dotkněte se kroužku nebo pastu přetáhněte znovu.');
  }
};
dock.onpointercancel=stopDrag;
function quiz(){
  setScreen('quiz');const i=answers.length;
  header('Otázka '+(i+1)+' ze 3',questions[i][0]);
  if(i<2)showDetail(keys[i]);
  dock.innerHTML='<span class="hint">Dotkněte se své odpovědi.</span><div class="choices">'+questions[i][1].map((s,j)=>'<button class="answer" data-answer="'+j+'">'+s+'</button>').join('')+'</div>';
  dock.querySelector('.choices').onclick=e=>{
    const b=e.target.closest('.answer');if(!b)return;
    answers.push(Number(b.dataset.answer));if(answers.length===3)result();else quiz();
  };
  byId('live').textContent=questions[i][0];
}
function recommendation([tooth,gum,preference]){
  if(tooth<gum)return 'tooth';
  if(gum<tooth)return 'gum';
  return preference<2?keys[preference]:null;
}
function result(){
  setScreen('result');const p=products[recommendation(answers)];
  header('Výsledek pro obsluhu',p?'Předejte vzorek '+p.brand:'Vyberte vzorek s hygienistkou',p?p.variant:'Odpovědi nedaly přednost jedné oblasti péče.');
  if(p){plate.hidden=true;resultImage.src=p.image;resultImage.alt=p.brand+' '+p.variant;resultImage.hidden=false;}
  dock.innerHTML=button('done','Dokončit')+'<span class="hint" id="reset"></span>';byId('done').onclick=intro;
  const end=performance.now()+18000;
  function countdown(){const seconds=Math.ceil((end-performance.now())/1000);if(seconds<=0)intro();else byId('reset').textContent='Návrat na začátek za '+seconds+' s';}
  countdown();timer=setInterval(countdown,250);
}
['pointerdown','pointermove','keydown'].forEach(event=>document.addEventListener(event,armIdle,{passive:true}));
document.addEventListener('pointerdown',e=>{if(settings.open&&!settings.contains(e.target))settings.open=false;});
intro();
const anatomyImage=plate.querySelector('img');
function loadAtlas(){
  try{atlasView=new AtlasView(plate,anatomyImage);}catch(error){console.warn('Anatomická fotografie zůstává dostupná.',error);}
}
if(anatomyImage.complete&&anatomyImage.naturalWidth)loadAtlas();
else anatomyImage.addEventListener('load',loadAtlas,{once:true});

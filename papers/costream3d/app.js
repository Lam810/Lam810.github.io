const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
let cn=location.search.includes('lang=zh'),i=0,v=2,selected=-1;
const L=(en,zh)=>cn?zh:en;
const names=[['Position','相对位置'],['Heading','相对朝向'],['Direction','盲区方向'],['Distance','盲区距离'],['Current','当前位置'],['Last seen','最后所见']];
const Q=[
['Where is camera A relative to B?','从B看，相机A在哪个方向？'],
['Which way is A pointing relative to B’s forward direction?','以B的正前方为基准，相机A朝向哪里？'],
['A sees the parcel on visit 2. Where is it relative to B?','第2次观察时A看见了包裹。它在B的哪个方向？'],
['How far is the parcel’s center from B on visit 2?','第2次观察时，包裹中心离B有多远？'],
['After the move, where is the parcel now, in B’s frame?','移动之后，包裹现在位于B的哪个方向？'],
['Where did B last see the parcel before it moved?','移动之前，B最后一次看见包裹是在哪个方向？']];
const notes=[
['A stands 3 m to B’s right and 4 m ahead, beside the sofa.','A在B右侧3米、前方4米，靠近沙发。'],
['The window is ahead of B but on A’s right. A faces the wall to B’s left.','窗户在B的正前方，却在A的右边。A朝向B左侧的墙。'],
['The teal shelf blocks B’s view. A looks past its side at the parcel on the left pedestal.','青色书架挡住了B的视线。A从书架侧面看到包裹位于左侧台座上。'],
['The two offsets form a right triangle. The distance is √(3² + 4²) = 5 m.','两个方向的位移构成直角三角形，距离为√(3² + 4²) = 5米。'],
['Visit 2 shows the parcel on the left pedestal through A, even though B sees only the empty right pedestal.','第2次观察中，A看到包裹在左侧台座上。B只能看到空的右侧台座。'],
['On visit 1, B saw the parcel in front of the sofa, on the right. Its later position answers a different question.','第1次观察时，B看到包裹位于右前方的沙发前。新位置回答的是另一道题。']];
const dirs=[['Front left','左前方'],['Front right','右前方'],['Back left','左后方'],['Back right','右后方']];
const headings=[['Forward','同向'],['Right','向右'],['Opposite','反向'],['Left','向左']];
function btn(t,on,fn){const e=document.createElement('button');e.textContent=t;e.setAttribute('aria-pressed',on);e.onclick=fn;return e}
function view(){
 all('[data-v]').forEach(el=>el.setAttribute('aria-pressed',+el.dataset.v===v));
 for(let s of ['a','b']){
 let img=$('#'+s);img.src=s+(v===1?'old':'')+'.webp';img.alt=L('Camera '+s.toUpperCase()+', visit '+v,'相机'+s.toUpperCase()+'第'+v+'次观察')}
}
function task(){
 $('#tasks').replaceChildren(...names.map((n,j)=>btn('T'+(j+1)+'  '+L(...n),i===j,()=>{i=j;v=2;selected=-1;task();$('#tasks button[aria-pressed=true]').focus({preventScroll:true})})));
 $('#group').textContent=['L1 · '+L('Camera pose','相机位姿'),'L2 · '+L('Blind spots','盲区定位'),'L3 · '+L('Displacement','物体位移')][Math.floor(i/2)];
 view();$('#hint').textContent=i===3?L('Hint: the parcel is 3 m left and 4 m ahead of B at camera height.','提示：包裹在B左侧3米、前方4米，与相机等高。'):i>3?L('Compare both visits. Answer from B’s viewpoint.','切换两次观察，从B的视角回答。'):L('B faces the window. Use B’s left and right.','B面朝窗户。请以B的左右为准。');
 $('#question').textContent=L(...Q[i]);
 const options=i===1?headings:i===3?[3,4,5,7].map(x=>[x+' m',x+'米']):dirs;
 const answer=[1,3,0,2,0,1][i];
 $('#choices').replaceChildren(...options.map((o,j)=>{
 const e=btn(L(...o),selected===j,()=>{selected=j;task();$('#choices button[aria-pressed=true]').focus({preventScroll:true})});
 if(selected>=0)e.className=answer===j?'ok':selected===j?'miss':'';
 return e}));
 const el=$('#feedback');el.replaceChildren();
 if(selected>=0){
 const x=i===5?135:50;
 el.innerHTML='<svg viewBox="0 0 220 168" role="img" aria-label="'+L('Top view in B’s frame','以B为基准的俯视图')+'"><rect x="1" y="1" width="218" height="166" rx="10" fill="white" stroke="#bfcfe5"/><path d="M110 132V18M19 132H202" stroke="#b1c1d6" stroke-dasharray="4 4"/><rect x="63" y="87" width="34" height="10" fill="#67979c"/><path d="M110 132L'+(i<2?170:x)+' 52" stroke="#2455df" stroke-width="2" stroke-dasharray="5 4"/><path d="M110 112l-5 9h10z" fill="#2455df"/><circle cx="110" cy="132" r="11" fill="#2455df"/><text x="106" y="136" class="pin">B</text><path d="M150 52l9 -5v10z" fill="#007d70"/><circle cx="170" cy="52" r="11" fill="#007d70"/><text x="166" y="56" class="pin">A</text><rect x="'+(x-7)+'" y="45" width="14" height="14" fill="#ff5222"/><text x="110" y="21" text-anchor="middle" fill="#435470">'+L('Top view · Visit ','俯视图 · 第')+(i===5?1:2)+L('','次')+'</text></svg><p><strong>'+L('Answer: ','答案为')+L(...options[answer])+'</strong>'+L(...notes[i])+'</p>'
 }
}
all('[data-v]').forEach(e=>e.onclick=()=>{v=+e.dataset.v;view()});
$('#next').onclick=()=>{i=(i+1)%6;selected=-1;v=2;task();$('#tasks').scrollIntoView({block:'start'})};
$('#reset').onclick=()=>{selected=-1;task()};
const scores=[
['RGB LoRA',33.67,33.53,36.32,32.66,36.58,30.57,26.64],
['Rules',46.05,61.08,55.74,40.32,32.37,29.26,25.33],
['Geometry LoRA',46.68,60.78,55.15,40.52,36.05,29.69,28.38],
['Rules',54.10,68.11,66.18,44.96,39.21,32.31,43.67],
['Geometry LoRA',54.36,68.11,65.15,44.56,43.95,32.31,42.79]];
function chart(){
 let n=$('#metric').selectedIndex+1;
 $('#bars').innerHTML=scores.map((r,j)=>(j===0||j===3?'<h4>'+(j===0?L('4 frames per camera','每路4帧'):L('Full history for geometry','几何估计使用完整观测历史'))+'</h4>':'')+'<div class="row"><span>'+r[0]+'</span><div><i style="width:'+r[n]+'%"></i></div><b>'+r[n].toFixed(2)+'%</b></div>').join('')
}
$('#metric').onchange=chart;
function embedText(){$('#embed span').textContent=$('iframe')?L('Close leaderboard','关闭排行榜'):L('Load leaderboard','加载排行榜')}
$('#embed').onclick=()=>{if($('iframe'))$('#frame').replaceChildren();else{
 const fr=document.createElement('iframe');fr.title='CoStream3D-Bench · Hugging Face';fr.referrerPolicy='no-referrer';fr.sandbox='allow-scripts allow-same-origin';fr.src='https://darkunitlab-costream3d-bench.static.hf.space/'+(cn?'?lang=zh':'');$('#frame').append(fr)}embedText()};
function render(){
 document.documentElement.lang=cn?'zh-CN':'en';$('#lang').textContent=L('中文','EN');
 document.title=L('CoStream3D-Bench · Two cameras, six spatial tasks','CoStream3D-Bench · 双视角空间推理基准');
 $('.plan img').alt=L('Room with two cameras and an orange parcel','两台相机和橙色包裹的房间示意图');
 all('[data-c]').forEach(el=>{el.dataset.en??=el.textContent;el.textContent=cn?el.dataset.c:el.dataset.en});
 const n=Math.max(0,$('#metric').selectedIndex);
 $('#metric').replaceChildren(...[['Overall','总体'],...names].map((r,j)=>new Option((j?'T'+j+' · ':'')+L(...r),j)));
 all('a[href*="static.hf.space"]').forEach(a=>a.href=a.href.split('?')[0]+(cn?'?lang=zh':''));$('#metric').selectedIndex=n;task();chart();embedText()
}
$('#lang').onclick=()=>{cn=!cn;history.replaceState(null,'',location.pathname+(cn?'?lang=zh':'')+location.hash);render()};render()

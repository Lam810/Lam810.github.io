const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
let cn=location.search.includes('lang=zh'),i=0,v=3,selected=-1;
const L=(en,zh)=>cn?zh:en;
const names=[['Position','相对位置'],['Heading','相对朝向'],['Direction','盲区方向'],['Distance','盲区距离'],['Current','当前位置'],['Last seen','最后所见']];
const Q=[
['Where did A finish relative to B’s final viewpoint?','以B的最终视角为准，A的拍摄终点在哪个方向？'],
['Which heading best describes A at the end, relative to B?','以B的最终朝向为基准，A结束时的朝向最接近哪一项？'],
['B cannot see the globe. In which direction is its center from B’s last position?','B看不到地球仪。以B的最终视角为准，地球仪中心在哪个方向？'],
['Which distance is closest to the straight line from B’s final camera position to the globe center?','从B的最终相机位置到地球仪中心，直线距离最接近哪一项？'],
['Where is the pen mug in the later clip, in B’s final frame of reference?','装笔的杯子移动后，以B的最终视角为准，它现在在哪个方向？'],
['Where did B last see the pen mug, relative to B’s final viewpoint?','以B的最终视角为准，B上次看到装笔的杯子时，杯子在哪个方向？']];
const hints=[
['Match the monitor, bear and yellow die across the two clips.','对照两段录像里的显示器、小熊和黄色骰子。'],
['Which side of the monitor does each camera see?','两台相机各自拍到了显示器的哪一面？'],
['Look below the tabletop in A. Find the same desk from the plant side in B.','看A的桌面下方，再从B的绿植一侧找到同一张桌子。'],
['Use the desk width for scale. The measurement includes height.','以桌子的宽度估计尺度。直线距离包含高度差。'],
['A is the later clip. Follow the mug with the blue pen, not the other cups.','A拍摄较晚。请跟踪插着蓝笔的杯子，注意区分桌上的其他杯子。'],
['B stops before the move. Compare the mug with the keyboard and phone.','B在杯子移动前就停止了观察。对照键盘和电话的位置。']];
const notes=[
['The two viewpoints are on different sides of the desk. A ends about 32° to the right of B’s forward axis.','两个拍摄终点分处桌子的不同侧。A的终点位于B正前方偏右约32°。'],
['B sees the screen and A sees the back of the monitor. The estimated horizontal turn from B to A is about 115° to the left.','B看到屏幕，A看到显示器背面。按轨迹估算，从B的朝向转到A的朝向要向左转约115°。'],
['The globe sits beyond the desk on a box. Its center is about 23° to the right of B’s final heading.','地球仪放在桌子另一侧的箱子上。它的中心位于B正前方偏右约23°。'],
['Triangulating the globe from several views gives a distance of about 2.8 m from B’s endpoint.','从多个角度对地球仪中心做三角测量，估计它到B终点的距离约为2.8米。'],
['In A the mug is by the plant and lamp, to the left of the keyboard as seen from B.','A拍到杯子已移到绿植和台灯旁。从B看，这里位于键盘左边。'],
['In B’s last frame the mug is next to the mouse and phone, on the right. The later move is outside B’s observation.','B的最后一帧里，杯子在右侧的鼠标和电话旁。B没有看到后来的移动。']];
const dirs=[['Front left','左前方'],['Front right','右前方'],['Back left','左后方'],['Back right','右后方']];
const choices=[dirs,[['Same direction','基本同向'],['Opposite','相反方向'],['90° left','向左约90°'],['90° right','向右约90°']],dirs,[0.7,1.5,2.8,5].map(x=>[x+' m',x+'米']),dirs,dirs];
const answers=[1,2,1,2,0,1];
function btn(t,on,fn){const e=document.createElement('button');e.textContent=t;e.setAttribute('aria-pressed',on);e.onclick=fn;return e}
function view(){
 const scene=['pose','globe','cup'][Math.floor(i/2)];
 all('[data-v]').forEach(el=>el.setAttribute('aria-pressed',+el.dataset.v===v));
 for(const s of ['a','b']){
  const img=$('#'+s),fig=img.parentElement,first=(i===2||i===3)===(s==='a');
  const label=s.toUpperCase()+' · '+(first?L('Earlier clip','较早片段'):L('Later clip','较晚片段'));
  img.src='office/'+scene+'-'+s+v+'.jpg';
  fig.querySelector('figcaption').textContent=label;
  img.alt=label+' · '+L(...[['Desk and monitor','办公桌和显示器'],['Desk from opposite sides','办公桌两侧'],['Mug with a pen','插笔的杯子']][Math.floor(i/2)])+' · '+v;
  const dot=fig.querySelector('.dot');
  dot.hidden=v!==3||i<2||(i<4&&s==='b');
  const [x,y]=i<4?[54.5,70]:s==='a'?[47,62]:[77,71];
  dot.style.left=x+'%';dot.style.top=y+'%';
 }
 $('#hint').textContent=v===3?L(...hints[i]):L('Select End to answer from B’s final viewpoint.','选择“终点”，以B的最终视角作答。');
}
function task(){
 $('#tasks').replaceChildren(...names.map((n,j)=>btn('T'+(j+1)+'  '+L(...n),i===j,()=>{i=j;v=3;selected=-1;task();$('#tasks button[aria-pressed=true]').focus({preventScroll:true})})));
 $('#group').textContent=['L1 · '+L('Camera pose','相机位姿'),'L2 · '+L('Blind spots','盲区定位'),'L3 · '+L('Displacement','物体位移')][Math.floor(i/2)];
 view();
 $('#question').textContent=L(...Q[i]);
 const options=choices[i],answer=answers[i];
 $('#choices').replaceChildren(...options.map((o,j)=>{
 const e=btn(L(...o),selected===j,()=>{selected=j;v=3;task();$('#choices button[aria-pressed=true]').focus({preventScroll:true})});
 if(selected>=0)e.className=answer===j?'ok':selected===j?'miss':'';
 return e}));
 const el=$('#feedback');el.replaceChildren();
 if(selected>=0){
 const p=document.createElement('p'),title=document.createElement('strong');
 title.textContent=(selected===answer?L('Correct · ','答对了 · '):L('Demo answer · ','演示答案 · '))+L(...options[answer]);
 p.append(title,L(...notes[i]));el.append(p)
 }
}
all('[data-v]').forEach(e=>e.onclick=()=>{v=+e.dataset.v;view()});
$('#next').onclick=()=>{i=(i+1)%6;selected=-1;v=3;task();$('#tasks').scrollIntoView({block:'start'})};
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

 all('[data-c]').forEach(el=>{el.dataset.en??=el.textContent;el.textContent=cn?el.dataset.c:el.dataset.en});
 const n=Math.max(0,$('#metric').selectedIndex);
 $('#metric').replaceChildren(...[['Overall','总体'],...names].map((r,j)=>new Option((j?'T'+j+' · ':'')+L(...r),j)));
 all('a[href*="static.hf.space"]').forEach(a=>a.href=a.href.split('?')[0]+(cn?'?lang=zh':''));$('#metric').selectedIndex=n;task();chart();embedText()
}
$('#lang').onclick=()=>{cn=!cn;history.replaceState(null,'',location.pathname+(cn?'?lang=zh':'')+location.hash);render()};render()

const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
let cn=location.search.includes('lang=zh'),i=0,v=2,selected=-1;
const L=(en,zh)=>cn?zh:en;
const names=[['Position','相对位置'],['Heading','相对朝向'],['Direction','盲区方向'],['Distance','盲区距离'],['Current','当前位置'],['Last seen','最后所见']];
const Q=[
['On which side of B is camera A mounted?','相机A装在B的哪一侧？'],
['How do the two cameras face relative to one another?','两台相机的镜头朝向有什么关系？'],
['From B, in which direction is the marked corner of the whiteboard?','以B为基准，白板上标出的角位于哪个方向？'],
['How far is that corner from B, in camera spacings?','从B到白板上标出的角，距离约为两台相机间距的多少倍？'],
['At the second capture, where is the center of the checkerboard relative to B?','第二次拍摄时，棋盘中心在B的哪个方向？'],
['Where was the center of the checkerboard when B last saw it?','B最后一次看到棋盘时，棋盘中心在B的哪个方向？']];
const notes=[
['The near checkerboard shifts left in A relative to the distant wall. That shift places A on the right of the stereo rig.','与远处墙面相比，近处棋盘在A的画面中偏左。这说明A位于双目相机的右侧。'],
['The monitor, checkerboard and whiteboard stay in the same left-to-right order. Calibration puts the two optical axes about 0.5° apart.','显示器、棋盘和白板从左到右的顺序不变。双目标定测得两条光轴的夹角约为0.5°。'],
['A looks past the checkerboard. In B, the board covers the whiteboard’s upper-left corner. The corner projects to the right of B’s optical axis.','A能看到白板左上角。它在B的画面中被棋盘挡住，投影位置在B的光轴右侧。'],
['A separate stereo pair shows the corner in both views. Triangulation puts it about 21 camera spacings forward and 7 to the right, or roughly 22 in a straight line.','另一组实拍里，两台相机都能看到这个角。双目三角测量估计它在B前方约21个相机间距、右侧约7个间距，直线距离约22个间距。'],
['The newer view from A puts the center to the left of B’s optical axis. B’s frozen image still shows the earlier position.','A的新画面对应的棋盘中心在B光轴左侧。B停留在第一次拍摄，显示的仍是原位置。'],
['In B’s only observation, the center was right of the optical axis. The later view belongs to A alone.','B只看到第一次拍摄，棋盘中心在其光轴右侧。之后只有A获得了新画面。']];
const dirs=[['Front left','左前方'],['Front right','右前方'],['Back left','左后方'],['Back right','右后方']];
const choices=[
[['Left','左侧'],['Right','右侧'],['Above','上方'],['Below','下方']],
[['Same direction','基本同向'],['90° right','右转90°'],['Opposite','相反方向'],['90° left','左转90°']],
dirs,[4,10,22,50].map(n=>[n+' × baseline',n+'倍间距']),dirs,dirs];
const answers=[1,0,1,2,0,1];
function btn(t,on,fn){const e=document.createElement('button');e.textContent=t;e.setAttribute('aria-pressed',on);e.onclick=fn;return e}
function view(){
 const late=i>=4,blind=i===2||i===3;
 $('#visits').hidden=!late;
 all('[data-v]').forEach(el=>el.setAttribute('aria-pressed',+el.dataset.v===v));
 for(const s of ['a','b']){
  const partner=s==='a',img=$('#'+s),fig=img.parentElement,second=late&&partner&&v===2;
  const num=late?(second?'07':'03'):['01','04','05','05'][i];
  img.src='stereo/'+(partner?'right':'left')+num+'.jpg';
  const label=partner?L('A · Partner','A · 同伴'):L('B · Observer','B · 观察者');
  const title=label+(late?L(' · Capture ',' · 第')+(second?2:1)+L('','次'):'');

  fig.querySelector('figcaption').textContent=title;
  img.alt=title+L(', stereo photograph of the checkerboard', '，棋盘双目实拍');
  const dot=fig.querySelector('.dot');
  dot.hidden=!(blind&&partner||late);
  const [x,y]=blind?[488,194]:second?[135,255]:partner?[227,225]:[398,212];
  dot.style.left=(x/640*100)+'%';dot.style.top=(y/480*100)+'%';
 }
}
function task(){
 $('#tasks').replaceChildren(...names.map((n,j)=>btn('T'+(j+1)+'  '+L(...n),i===j,()=>{i=j;v=2;selected=-1;task();$('#tasks button[aria-pressed=true]').focus({preventScroll:true})})));
 $('#group').textContent=['L1 · '+L('Camera pose','相机位姿'),'L2 · '+L('Blind spots','盲区定位'),'L3 · '+L('Displacement','物体位移')][Math.floor(i/2)];
 view();
 $('#hint').textContent=[
 L('Compare the checkerboard against the distant wall.','对照远处的墙面，观察棋盘的偏移。'),
 L('The board tilts. Do the cameras turn?','棋盘倾斜了。两台相机的朝向呢？'),
 L('The ring marks the whiteboard corner in A. Use B’s left and right.','圆环标出A看到的白板角。请以B的左右为准。'),
 L('One baseline is the gap between the lenses. The checkerboard is about 3.3 baselines from B.','以两镜头的间距为单位。作为参照，棋盘中心距B约3.3个间距。'),
 L('Switch captures. Only A updates. The rings mark the board center.','切换拍摄时点，只有A更新。圆环标出棋盘中心。'),
 L('B stops at the first capture. Compare it with A’s later view.','B的观察截止于第一次拍摄。试着对照A的新画面。')][i];
 $('#question').textContent=L(...Q[i]);
 const options=choices[i],answer=answers[i];
 $('#choices').replaceChildren(...options.map((o,j)=>{
 const e=btn(L(...o),selected===j,()=>{selected=j;task();$('#choices button[aria-pressed=true]').focus({preventScroll:true})});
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

 all('[data-c]').forEach(el=>{el.dataset.en??=el.textContent;el.textContent=cn?el.dataset.c:el.dataset.en});
 const n=Math.max(0,$('#metric').selectedIndex);
 $('#metric').replaceChildren(...[['Overall','总体'],...names].map((r,j)=>new Option((j?'T'+j+' · ':'')+L(...r),j)));
 all('a[href*="static.hf.space"]').forEach(a=>a.href=a.href.split('?')[0]+(cn?'?lang=zh':''));$('#metric').selectedIndex=n;task();chart();embedText()
}
$('#lang').onclick=()=>{cn=!cn;history.replaceState(null,'',location.pathname+(cn?'?lang=zh':'')+location.hash);render()};render()

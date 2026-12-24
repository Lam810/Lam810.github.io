(() => {
  'use strict';
  const data = window.GEOMO_RESULTS;
  const panel = document.getElementById('benchmark-panel');
  const tabs = document.querySelector('.benchmark-tabs');
  const names = {shotbench:'ShotBench',acam_synthetic:'ACaM synthetic',acam_real:'ACaM real',cinetech:'CineTech',camerabench:'CameraBench',cj_synth:'CJ-Synth'};
  const sequence = ['shotbench','acam_real','acam_synthetic','cinetech','camerabench','cj_synth'];
  let selected = 'shotbench', column = 0, ascending = false;
  const create = (tag, text, className) => { const n=document.createElement(tag); if(text!==undefined)n.textContent=text; if(className)n.className=className; return n; };
  sequence.forEach(slug => {
    const button=create('button',names[slug]); button.type='button';button.id='tab-'+slug;button.setAttribute('role','tab');button.setAttribute('aria-controls','benchmark-panel');button.dataset.slug=slug;
    button.addEventListener('click',()=>{selected=slug;column=0;ascending=false;render();});
    tabs.append(button);
  });
  tabs.addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
    e.preventDefault(); const index=sequence.indexOf(selected);
    const next=e.key==='Home'?0:e.key==='End'?sequence.length-1:(index+(e.key==='ArrowRight'?1:-1)+sequence.length)%sequence.length;
    document.getElementById('tab-'+sequence[next]).click();document.getElementById('tab-'+sequence[next]).focus();
  });
  function render(){
    const d=data.find(d=>d.slug===selected);
    tabs.querySelectorAll('button').forEach(b=>{const active=b.dataset.slug===selected;b.setAttribute('aria-selected',active);b.tabIndex=active?0:-1;});
    panel.setAttribute('aria-labelledby','tab-'+selected);panel.replaceChildren();
    const title=create('div',undefined,'table-heading'),left=create('div');left.append(create('h3',d.title),create('p',d.subtitle));title.append(left,create('span',d.slug==='camerabench'?'Mean AP (%)':d.slug==='cj_synth'?'Accuracy / confusion (%)':'Accuracy (%)','metric-pill'));panel.append(title);
    const scroll=create('div',undefined,'table-scroll');scroll.tabIndex=0;scroll.setAttribute('aria-label',d.title+' comparison table, scroll for more columns');
    const table=create('table',undefined,d.headers.length===1?'single':'');const caption=create('caption',d.title+' — '+d.subtitle);caption.style.cssText='position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)';table.append(caption);
    const head=create('thead'),tr=create('tr');const model=create('th','Model');model.scope='col';tr.append(model);
    d.headers.forEach((h,j)=>{const th=create('th');th.scope='col';th.setAttribute('aria-sort',column===j?(ascending?'ascending':'descending'):'none');const button=create('button');button.type='button';button.append(create('span',h),create('span',column===j?(ascending?'▲':'▼'):'↕','sort'));button.setAttribute('aria-label','Sort by '+h.replaceAll('\n',' '));button.addEventListener('click',()=>{if(column===j)ascending=!ascending;else{column=j;ascending=!!d.lower[j];}render();});th.append(button);tr.append(th);});head.append(tr);table.append(head);
    const best=d.headers.map((_,j)=>{const values=d.rows.map(r=>r[1][j]).filter(v=>v!==null);return d.lower[j]?Math.min(...values):Math.max(...values);});
    const rows=[...d.rows].sort((a,b)=>{const av=a[1][column],bv=b[1][column];if(av===null)return bv===null?0:1;if(bv===null)return -1;return ascending?av-bv:bv-av;});
    const body=create('tbody');
    rows.forEach(([name,values])=>{const row=create('tr',undefined,name==='GeoMo'?'ours':'');const label=create('td',name);if(name==='GeoMo')label.append(create('span','ours','method-label'));row.append(label);
      values.forEach((v,j)=>{const td=create('td',undefined,'numeric'+(v===best[j]?' best':''));if(v===null){td.textContent='—';td.setAttribute('aria-label','Not reported');}else{if(d.headers.length===1){const bar=create('span',undefined,'score-bar'),fill=create('i');fill.style.setProperty('--score',v+'%');bar.append(fill);bar.setAttribute('aria-hidden','true');td.append(bar);td.append(create('span',v.toFixed(1),'value'));}else{const colors=selected==='acam_real'?['224,231,242','218,236,225','236,225,243','222,233,246','246,234,211','220,240,235','231,230,247']:['224,235,245','224,239,229','235,227,245','224,238,240','246,235,214'];td.style.setProperty('--cell','rgba('+colors[j%colors.length]+','+(0.25+v/100*0.55)+')');td.textContent=v.toFixed(1);}}row.append(td);});body.append(row);});
    table.append(body);scroll.append(table);panel.append(scroll,create('p',d.note,'table-note'));
  }
  render();
  document.getElementById('copy-citation').addEventListener('click',async e=>{const b=e.currentTarget;try{await navigator.clipboard.writeText(document.getElementById('bibtex').textContent);b.textContent='Copied';}catch{const r=document.createRange();r.selectNodeContents(document.getElementById('bibtex'));const s=window.getSelection();s.removeAllRanges();s.addRange(r);b.textContent='Selected — copy to clipboard';}});
})();

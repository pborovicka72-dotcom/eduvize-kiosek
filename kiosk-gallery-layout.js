/* Keep album category cards in step with the Documents folder layout policy. */
(function(root){'use strict';
 const grid=document.getElementById('tiles');
 if(!grid)return;
 const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
 let queued=false;
 function layout(){
  queued=false;
  if(!document.body.classList.contains('gallery-album-index'))return;
  const parentStyle=getComputedStyle(grid.parentElement);
  const width=grid.parentElement.clientWidth-parseFloat(parentStyle.paddingLeft)-parseFloat(parentStyle.paddingRight);
  const height=grid.clientHeight||grid.parentElement.clientHeight;
  if(!width||!height)return;
  const count=grid.querySelectorAll('.tile').length;
  if(!count)return;
  const gap=clamp(Math.min(width,height)*.018,12,24);
  const preferredWidth=640;
  let columns=clamp(Math.floor((width+gap)/(preferredWidth+gap)),1,Math.min(count,6));
  if(count>4&&width>=616+gap&&columns===1)columns=2;
  const rows=clamp(Math.floor((height+gap)/(260+gap)),1,Math.min(4,Math.ceil(count/columns)));
  const slotWidth=(width-gap*(columns-1))/columns;
  const slotHeight=(height-gap*(rows-1))/rows;
  const cardWidth=Math.min(slotWidth,width<height*.9?Math.max(preferredWidth,Math.min(width,1000)):preferredWidth);
  const cardHeight=Math.min(slotHeight,Math.max(270,cardWidth*.7),420);
  const heading=parseFloat(getComputedStyle(document.getElementById('sectionTitle')).fontSize)||64;
  const title=Math.min(clamp(heading*.75,30,48),Math.max(height<540?22:28,cardHeight*.17));
  const values={columns,rows,gap:gap+'px',pad:clamp(title*.46,12,28)+'px',title:title+'px',label:clamp(title*.6,16,30)+'px',icon:clamp(title*1.12,38,64)+'px','card-width':cardWidth+'px','card-height':cardHeight+'px','grid-width':Math.min(width,columns*cardWidth+gap*(columns-1))+'px'};
  for(const [name,value] of Object.entries(values))grid.style.setProperty('--docs-'+name,value);
 }
 function queue(){if(!queued){queued=true;requestAnimationFrame(layout);}}
 new ResizeObserver(queue).observe(grid.parentElement);
 document.fonts?.ready.then(queue);
 root.addEventListener('resize',queue);
 root.EduvizeKioskGalleryLayout=Object.freeze({queue});
})(window);

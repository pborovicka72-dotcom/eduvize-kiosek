/* Gallery album cards use the Documents catalogue component and its geometry. */
(function(root){'use strict';
 const grid=document.getElementById('tiles');
 if(!grid)return;
 let queued=false;
 function layout(){
  queued=false;
  if(!document.body.classList.contains('gallery-album-index'))return;
  const parentStyle=getComputedStyle(grid.parentElement);
  const width=grid.parentElement.clientWidth-parseFloat(parentStyle.paddingLeft)-parseFloat(parentStyle.paddingRight);
  const height=grid.clientHeight,count=grid.querySelectorAll('.edu-catalog-card').length;
  if(!width||!height||!count||!root.EduvizeCatalogLayout)return;
  const heading=parseFloat(getComputedStyle(document.getElementById('navigationTitle')).fontSize)||64;
  const mode=document.documentElement.dataset.outputMode||root.EduvizeOutputModes?.mode?.()||'kiosk';
  const geometry=root.EduvizeSegmentProfile;
  const referenceHeading=mode==='kiosk'&&geometry?geometry.header(geometry.resolve(innerWidth,innerHeight),'nsp').title:heading;
  const policy=root.EduvizeCatalogLayout.calculate(width,height,{heading,count,folder:true,mode,referenceHeading});
  root.EduvizeCatalogLayout.apply(grid,policy,Math.min(policy.rows,Math.ceil(count/policy.columns)));
 }
 function queue(){if(!queued){queued=true;requestAnimationFrame(layout);}}
 new ResizeObserver(queue).observe(grid.parentElement);
 document.fonts?.ready.then(queue);
 root.addEventListener('resize',queue);
 root.EduvizeKioskGalleryLayout=Object.freeze({queue});
})(window);

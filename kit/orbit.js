// A vertical gesture is still a native page scroll. Reserve a dominant
// horizontal gesture for a turn, leaving browser pinch and zoom intact.
export function orbitInput(sheet,enabled,turn){
  let drag,suppress=false;
  const halfTurn=()=>Math.min(540,sheet.clientWidth*.76);
  sheet.addEventListener('wheel',event=>{
    if(!enabled()||event.ctrlKey||event.metaKey||event.altKey)return;
    const unit=event.deltaMode===1?16:event.deltaMode===2?halfTurn():1;
    const dx=event.deltaX||(event.shiftKey?event.deltaY:0);
    if(!dx||(!event.shiftKey&&Math.abs(dx)<Math.abs(event.deltaY)))return;
    event.preventDefault();
    turn(180*dx*unit/halfTurn());
  },{passive:false});

  sheet.addEventListener('pointerdown',event=>{
    suppress=false;
    if(!event.isPrimary){
      sheet.classList.remove('turning');
      drag=null;
      return;
    }
    if(!enabled()||event.button!==0||event.target.closest('button,input,select,.draft-footer'))return;
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,moving:false};
  });
  sheet.addEventListener('pointermove',event=>{
    if(!drag||drag.id!==event.pointerId||!enabled())return;
    const dx=event.clientX-drag.x;
    if(!drag.moving){
      const dy=event.clientY-drag.y;
      if(Math.max(Math.abs(dx),Math.abs(dy))<6)return;
      if(Math.abs(dx)<Math.abs(dy)){drag=null;return;}
      sheet.setPointerCapture(event.pointerId);
      sheet.classList.add('turning');
      drag.moving=suppress=true;
    }
    turn(180*dx/halfTurn());
    drag.x=event.clientX;
  });
  function end(event){
    if(drag?.id!==event.pointerId)return;
    sheet.classList.remove('turning');
    drag=null;
  }
  sheet.addEventListener('pointerup',end);
  sheet.addEventListener('pointercancel',end);
  // On touch, the old target loses its implicit capture when the sheet
  // takes over. That event bubbles and must not cancel the new capture.
  sheet.addEventListener('lostpointercapture',event=>{if(event.target===sheet)end(event);});
  // Releasing a drag over an accessory must not start a second trip.
  sheet.addEventListener('click',event=>{
    if(!suppress||!event.detail)return;
    suppress=false;
    event.stopPropagation();
    event.preventDefault();
  },true);
}

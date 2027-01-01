/* Native teaching UI. No automatic track actions from the teaching buttons. */
function createTrainingWindowMotor(engines,registerInitializer){
    "use strict";
    var win=null,fit=null,rides=[],selected=0,message='';
    function ride(){return rides[selected]&&engines.assetOwnership.findRide(rides[selected].id);}
    function update(){
        if(!win)return;
        var a=engines.trainingAcademy.active(),r=ride(),queued=engines.trainingAcademy.queuedStatus();
        var rows=['Context: '+engines.trainingAcademy.environment(),a?'TEACHING ride #'+a.rideId+' | '+(a.resumeAfter?'auto-resume after finish':'AI paused'):'No active teaching session',r?'Selected: '+r.name+' (#'+r.id+')':'Select a tested coaster',a?'Baseline E/I/N: '+a.before.ratings.map(function(v){return (v/100).toFixed(2);}).join(' / '):'',queued,queued&&(message===queued||message.indexOf('Queued #')===0)?'':message,
            'Learn design: save an existing tested ride, even when open. No edits required. Begin teaching: pause for renovation only. Finish compares fresh test; finish/cancel restore prior AI state.'];
        var cancel=win.findWidget('cancel');if(cancel)cancel.text=!a&&queued.indexOf('Lessons waiting:')===0?'Cancel queued':'Cancel teaching';
        engines.panelFramework.updateList(win,'trainingList',engines.panelFramework.wrapText(rows,fit.width));
    }
    function close(){if(win)win.close();}
    function open(){
        if(win){engines.panelFramework.showExisting(win);update();return;}
        rides=map.rides.filter(function(r){var k=engines.inventory.catalogKind(r.type);return k&&k.cat==='rollercoaster';});
        var a=engines.trainingAcademy.active();selected=Math.max(0,rides.findIndex(function(r){return a&&r.id===a.rideId;}));
        fit=engines.panelFramework.fitPanel(312);
        var b=fit.height-32,button=engines.mainWindow.button;
        var ws=[{type:'dropdown',name:'trainingRide',x:8,y:22,width:304,height:18,items:rides.length?rides.map(function(r){return r.name+' #'+r.id;}):['No coasters'],selectedIndex:selected,onChange:function(i){selected=i;update();}},
            engines.panelFramework.listView('trainingList',46,Math.max(20,b-116),fit),
            button('learn','Learn design',8,b-65,148,function(){message=engines.trainingAcademy.mark(ride(),'learn');update();}),
            button('reject','Reject family',164,b-65,148,function(){message=engines.trainingAcademy.mark(ride(),'reject');update();}),
            button('begin','Begin teaching',8,b-33,148,function(){message=engines.trainingAcademy.begin(ride());update();}),
            button('finish','Finish + learn',164,b-33,148,function(){message=engines.trainingAcademy.finish(ride());update();}),
            button('cancel','Cancel teaching',8,b,148,function(){message=engines.trainingAcademy.cancel();update();}),
            button('refresh','Refresh rides',164,b,148,function(){close();open();})];
        delete engines.panelFramework.panelInfo.trainingListList;
        win=ui.openWindow({classification:engines.mainWindow.WINDOW+'-training',title:'AI Training Academy',width:fit.width,height:fit.height,x:fit.x,y:fit.y,widgets:ws.map(function(w){return engines.panelFramework.scalePanelWidget(w,fit);}),onClose:function(){win=null;delete engines.panelFramework.panelInfo.trainingListList;}});
        update();
    }
    return Object.freeze({open:open,close:close,refresh:update});
}

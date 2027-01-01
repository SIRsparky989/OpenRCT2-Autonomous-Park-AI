/* Native, touch-sized learning dashboard, independent of automation and R&D. */
function createKnowledgeWindowMotor(engines,registerInitializer){
    "use strict";
    var win=null,fit=null,view=0,index=0,data=null,last=-999;
    function refresh(){
        if(!win)return;
        var entries=engines.knowledgeReport.entries(data,view);index=Math.max(0,Math.min(index,entries.length-1));
        win.findWidget('knowledgePosition').text=entries.length?(index+1)+' / '+entries.length:'0 records';
        win.findWidget('knowledgePrev').isDisabled=index===0;
        win.findWidget('knowledgeNext').isDisabled=index>=entries.length-1;
        engines.panelFramework.updateList(win,'knowledgeList',engines.panelFramework.wrapText(engines.knowledgeReport.detail(data,view,entries[index]),fit.width));
    }
    function reload(){data=engines.knowledgeReport.read();last=date.ticksElapsed;refresh();}
    function refreshThrottled(){if(win&&(date.ticksElapsed-last>=512||date.ticksElapsed<last))reload();}
    function close(){if(win)win.close();}
    function open(){
        if(win){engines.panelFramework.showExisting(win);reload();return;}
        fit=engines.panelFramework.fitPanel(312);var b=fit.height-32;
        var ws=[{type:'dropdown',name:'knowledgeView',x:8,y:20,width:304,height:18,items:['Overview','Live telemetry (global)','Named runs (this park)','Learned layouts','Track combinations','Renovation lessons','AI use / build traces','Park intelligence','Ride type coverage'],selectedIndex:0,onChange:function(i){if(i<0||i>8)return;view=i;index=0;refresh();}},
            engines.mainWindow.label('knowledgePosition',43),engines.panelFramework.listView('knowledgeList',57,Math.max(20,b-91),fit),
            engines.mainWindow.button('trainingAcademy','Training Academy',8,b-27,304,engines.trainingWindow.open),
            engines.mainWindow.button('knowledgePrev','Previous',8,b,96,function(){index--;refresh();}),
            engines.mainWindow.button('knowledgeReload','Refresh',112,b,96,reload),
            engines.mainWindow.button('knowledgeNext','Next',216,b,96,function(){index++;refresh();})];
        view=0;index=0;delete engines.panelFramework.panelInfo.knowledgeListList;
        win=ui.openWindow({classification:engines.mainWindow.WINDOW+'-knowledge',title:'AI learning & telemetry',width:fit.width,height:fit.height,x:fit.x,y:fit.y,widgets:ws.map(function(w){return engines.panelFramework.scalePanelWidget(w,fit);}),onClose:function(){win=null;data=null;delete engines.panelFramework.panelInfo.knowledgeListList;}});
        reload();
    }
    function openIntelligence(){open();if(!win)return;view=7;index=0;win.findWidget('knowledgeView').selectedIndex=7;refresh();}
    return Object.freeze({open:open,close:close,refreshThrottled:refreshThrottled,openIntelligence:openIntelligence});
}

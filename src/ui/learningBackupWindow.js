/* Owns the touch-friendly knowledge transfer controls. */
function createLearningBackupWindowMotor(engines, registerInitializer) {
    "use strict";
    var state, notice='';
    registerInitializer(7.5,function(){state=engines.parkState.state;});
    function close(){
        if(state.memoryBackupWindow){state.memoryBackupWindow.close();state.memoryBackupWindow=null;}
        notice='';
    }
    function refresh(){
        var w=state.memoryBackupWindow;
        if(!w)return;
        var list=w.findWidget('backupInfo');
        if(list){
            var fit=engines.panelFramework.fitPanel(292),
                lines=[notice||'Stop AI; disable Analyse only.'].concat(engines.learningBackup.describe());
            list.items=engines.panelFramework.wrapText(lines,fit.width).map(function(x){return [x];});
        }
    }
    function invoke(fn){
        try{notice=fn();}catch(e){notice=String(e);}
        engines.roundMonitor.log('KNOWLEDGE: '+notice);
        refresh();
    }
    function open(){
        if(state.memoryBackupWindow){engines.panelFramework.showExisting(state.memoryBackupWindow);refresh();return;}
        var fit=engines.panelFramework.fitPanel(292),top=24,bottom=fit.height-37;
        function button(name,text,fn){return [engines.mainWindow.button(name,text,8,0,304,function(){invoke(fn);})];}
        var b=engines.learningBackup, groups=[
            {title:'Transfer via park',rows:[
                button('exportKnowledge','Export to current park',b.portableExport),
                button('importKnowledge','Import from current park',b.portableImport),
                [{type:'label',name:'saveHint',x:8,y:0,width:304,height:12,text:'Export, then save a separate .park file.'}],
                [{type:'label',name:'importHint',x:8,y:0,width:304,height:12,text:'Open that .park on the other device.'}]
            ]},
            {title:'Local backups',rows:[
                button('createLearningBackup','Create local backup',b.localBackup),
                button('restoreLearningBackup','Merge local backup',function(){return b.restoreLocal('manual');}),
                button('restoreBeforeImport','Merge pre-import backup',function(){return b.restoreLocal('preImport');}),
                button('restoreUpgradeBackup','Merge upgrade backup',function(){return b.restoreLocal('upgrade');})
            ]}
        ];
        // Fixed result list stays accessible on every page, even on mobile.
        var listHeight=Math.max(32,Math.min(96,Math.floor((bottom-top)*.44)));
        var list=engines.panelFramework.listView('backupInfo',top,listHeight,fit);
        var pages=engines.panelFramework.groupedPages(groups,top+listHeight+5,bottom);
        engines.panelFramework.openPaged('memoryBackupWindow',engines.mainWindow.WINDOW+'-knowledge','AI knowledge backup',fit,[list],pages);
        refresh();
    }
    return Object.freeze({open:open,close:close});
}

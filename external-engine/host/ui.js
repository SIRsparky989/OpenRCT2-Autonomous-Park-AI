/* Native descriptor and event adapter. Original GUI motors run in the APK.
 * Never sends executable code. Every callback stays in the external runtime. */
(function(G){
    "use strict";
    var windows={},sent={},menu=null,serial=0,mode=0,training=null,notice='',connected=false,ready=false;
    var unsupported={building:1,m_building:1,selfReview:1,autoDemolish:1,pathCleanup:1,terrainWork:1,legacyTracks:1,m_legacyTracks:1,m_terrainWork:1,m_landExpansion:1,m_pathCleanup:1,m_adaptiveQueues:1,m_selfReview:1,m_autoDemolish:1,m_autoRepair:1,m_incidentRecoveryEnabled:1,m_preventiveMaintenance:1,m_liveTelemetry:1,m_observeTracks:1,m_renovationLearning:1,m_guestAwareness:1,m_guestStatistics:1,m_atm:1,m_parkHeatmap:1,exportKnowledge:1,importKnowledge:1,dry:1};
    var props=['text','isDisabled','isVisible','isChecked','selectedIndex','items'];
    function clone(o){return JSON.parse(JSON.stringify(o));}
    function clean(d){
        var r={};Object.keys(d).forEach(function(k){if(typeof d[k]!=='function'&&d[k]!==undefined&&k!=='__proto__')r[k]=clone(d[k]);});
        return r;
    }
    function isTraining(w,k){return w.classification.indexOf('-training')>=0&&['learn','reject','begin','finish'].indexOf(k)>=0;}
    function disabled(w,d){return !!(unsupported[d.name]||(d.name==='m_globalLearning'&&mode===0)||(isTraining(w,d.name)&&(mode!==1||training)));}
    function widget(w,d){
        var r=clean(d);r.eventTypes=['onClick','onChange','onMouseDown','onMouseUp','onHighlight'].filter(function(k){return typeof d[k]==='function';});
        if(disabled(w,d))r.isDisabled=true;
        if(!ready&&(d.name==='analyse'||isTraining(w,d.name)))r.isDisabled=true;
        if(w.classification==='autonomous-park-ai'&&d.name==='status'&&!ready)r.text='SYNCHRONISING / '+['AUTONOMOUS','PLAYER TRAINING','OBSERVE ONLY'][G.parkExternalControl.status().operation];
        if(w.classification==='autonomous-park-ai'&&d.name==='decision'&&!ready)r.text='Synchronising park; settings available';
        if(w.classification==='autonomous-park-ai'&&d.name==='park'&&String(r.text).indexOf('Guests: -')===0)r.text='Guests: '+G.park.guests+' | Rating: '+G.park.rating+'/999';
        if(w.classification==='autonomous-park-ai'&&d.name==='cash'&&String(r.text).indexOf('Cash: -')===0)r.text='Cash: '+G.park.cash/10+' | Loan: '+G.park.bankLoan/10;
        if(d.name==='moduleHint')r.text='External: management/Academy; building not migrated';
        if(d.name==='operationMode'&&r.items)r.items=['Autonomous (management)','Player training','Observe only'];
        if(d.name==='update'){r.type='button';r.localConnection=true;r.text='External v0.48.2 | Connection';}
        return r;
    }
    function open(d){
        var id=++serial,w={id:id,width:d.width,height:d.height,classification:d.classification,descriptor:d,widgets:d.widgets||[],findWidget:function(n){return w.widgets.filter(function(a){return a.name===n;})[0]||null;},
            bringToFront:function(){w.focus=(w.focus||0)+1;},close:function(){if(!windows[id])return;delete windows[id];if(d.onClose)d.onClose();}};
        // Native widget defaults are emulated here; actual values remain in the original descriptors.
        w.widgets.forEach(function(a){if(a.isVisible===undefined)a.isVisible=true;if(a.isDisabled===undefined)a.isDisabled=false;});
        windows[id]=w;return w;
    }
    G.ui={width:1024,height:768,registerMenuItem:function(name,fn){menu=fn;},openWindow:open,getWindow:function(){return null;},showError:function(a,b){notice=String(a)+': '+String(b);}};
    function collect(){
        var out=[],size=0;
        function push(e,commit){var s=JSON.stringify(e).length;if(s>45000){notice='GUI window too large';return false;}if(size+s>45000)return false;out.push(e);size+=s;commit();return true;}
        Object.keys(sent).forEach(function(id){if(!windows[id])push({op:'close',id:+id},function(){delete sent[id];});});
        Object.keys(windows).forEach(function(id){
            var w=windows[id],d=w.descriptor,list=w.widgets.map(function(a){return widget(w,a);}),old=sent[id];
            if(!old){var desc=clean(d);desc.widgets=list;desc.title=String(desc.title).replace(/v0\.47\.2\s*-\s*ACE/,'v0.48.2 - External');
                push({op:'open',id:+id,descriptor:desc},function(){sent[id]={widgets:list,focus:w.focus||0};});return;}
            if((w.focus||0)!==old.focus)push({op:'focus',id:+id},function(){old.focus=w.focus||0;});
            var patches=[];list.forEach(function(a,i){var oldW=old.widgets[i],p={index:i};props.forEach(function(k){if(a[k]!==undefined&&JSON.stringify(a[k])!==JSON.stringify(oldW[k]))p[k]=a[k];});if(Object.keys(p).length>1)patches.push(p);});
            if(patches.length)push({op:'patch',id:+id,widgets:patches},function(){old.widgets=list;});
        });
        return out;
    }
    function event(e){
        if(!e||!connected)return;
        if(e.kind==='menu'){if(menu)menu();return;}
        var w=windows[e.window];if(!w)return;
        if(e.kind==='close'){w.close();return;}
        var d=w.widgets[e.index];if(!d||d.name!==e.name||d.isVisible===false||d.isDisabled||disabled(w,d)||typeof d[e.kind]!=='function')return;
        if(['onClick','onChange','onMouseDown','onMouseUp','onHighlight'].indexOf(e.kind)<0)return;
        if(!ready&&(d.name==='toggle'||d.name==='analyse'||isTraining(w,d.name)))return;
        if(e.kind==='onChange'){
            if(d.type==='dropdown'){if(!Number.isInteger(e.value)||e.value<0||e.value>=d.items.length)return;d.selectedIndex=e.value;}
            else if(d.type==='checkbox'){if(typeof e.value!=='boolean')return;d.isChecked=e.value;}
            else return;
        }
        if(isTraining(w,d.name)){
            if(G.parkExternalControl.status().busy){notice='AI busy; wait for current management operation or stop AI, then retry lesson';return;}
            var sel=w.findWidget('trainingRide'),item=sel&&sel.items[sel.selectedIndex],match=typeof item==='string'&&item.match(/ #(\d+)$/);
            if(!match){notice='Select a tested coaster first';return;}
            training={ride:+match[1],window:w.id,index:e.index,name:d.name,nonce:++serial};
            notice='Reading native track for explicit lesson...';return;
        }
        var priorOperation=G.parkExternalControl.status().operation;
        d[e.kind](e.value);
        G.parkExternalControl.enforce(mode,priorOperation);
    }
    function complete(data){
        if(!training||!data||data.nonce!==training.nonce)return;
        var t=training;training=null;
        if(data.error){notice=String(data.error);return;}
        var w=windows[t.window],d=w&&w.widgets[t.index],sel=w&&w.findWidget('trainingRide');
        if(G.parkExternalControl.status().busy||!d||!sel||!String(sel.items[sel.selectedIndex]).endsWith(' #'+t.ride)){notice='Ride selection changed; retry lesson';return;}
        try{G.externalInstallTrack(data,t.ride);d.onClick();notice='Native evidence processed; see Academy result';}catch(e){notice='Lesson refused: '+String(e);}
        finally{G.externalClearTrack();}
        G.parkExternalControl.enforce(mode);
    }
    G.externalUI={setup:function(m,w,h){mode=m;G.ui.width=Number.isFinite(w)?Math.max(180,Math.min(w,4096)):1024;G.ui.height=Number.isFinite(h)?Math.max(145,Math.min(h,4096)):768;connected=true;},
        setReady:function(){ready=true;},menu:function(){if(menu)menu();},collect:collect,event:event,complete:complete,capture:function(){return training;},notice:function(){return notice;},setNotice:function(v){notice=String(v);},importKnowledge:function(data){try{if(mode!==1)throw Error('Live management mode required');notice=G.parkExternalControl.importKnowledge(data);}catch(e){notice='Import refused: '+String(e);}},refresh:function(){if(G.parkExternalControl)G.parkExternalControl.refresh();}};
})(globalThis);
